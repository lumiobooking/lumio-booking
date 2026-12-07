import { drawFrame, imageFrame, type FrameSource, type RenderModel } from "@/components/ai-video/av-draw";
import { playBuiltinSfx } from "@/components/ai-video/av-sfx";
import { AV_WIDTH, builtinSfxName } from "@/lib/ai-video/script";
import { msToFrames, musicVolumeAt, segmentAt } from "@/lib/ai-video/timeline";
import type { AvAssetUrls } from "@/lib/ai-video/types";

// =====================================================================
// MÁY XEM THỬ — phát kịch bản dựng ngay trên trình duyệt, không dựng lại file.
//  - Hình + tiếng người nói: thẻ <video> ẩn; khung vẽ (canvas) lấy hình từ đó rồi phủ chữ bằng drawFrame.
//  - Đồng hồ chính = thời gian của video đang phát -> chữ luôn khớp lời nói.
//  - Chỗ cắt: mỗi footage có 2 thẻ video luân phiên; thẻ dự bị tua sẵn tới đoạn kế tiếp nên qua chỗ cắt không khựng.
//  - Màn kêu gọi (không có footage) chạy theo đồng hồ máy.
// =====================================================================

export type EngineState = { frame: number; playing: boolean; waiting: boolean; error: string | null; muted: boolean };

type Slot = { seg: number; el: HTMLVideoElement | null };

export class AvEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly onState: (s: EngineState) => void;
  private model: RenderModel | null = null;
  private assets: AvAssetUrls | null = null;
  private readonly pool = new Map<string, HTMLVideoElement[]>();
  private cur: Slot | null = null;
  private next: Slot | null = null;
  /** đoạn SAU NỮA đã tua sẵn (thẻ thứ 3) -> các chỗ cắt sát nhau vẫn kịp, không khựng */
  private next2: Slot | null = null;
  /** thẻ video đã được cho chạy trước (tắt tiếng) để nối đoạn mượt */
  private readonly rolled = new WeakSet<HTMLVideoElement>();
  /** thẻ video chỉ lấy HÌNH (cảnh minh hoạ) của đoạn đang phát — tắt tiếng, chạy song song với thẻ có lời */
  private pic: HTMLVideoElement | null = null;
  private frame = 0;
  private playing = false;
  private muted = false;
  private error: string | null = null;
  private raf = 0;
  private timer = 0;
  private lastStep = 0;
  private wallFrom = 0;
  private wallClock = 0;
  private music: HTMLAudioElement | null = null;
  private musicId = "";
  private readonly sfxFired = new Set<number>();
  private readonly sfxCache = new Map<string, HTMLAudioElement>();
  private drewOnce = false;
  private readonly sfxLive = new Set<HTMLAudioElement>();
  private audioCtx: AudioContext | null = null;
  private dead = false;
  private sent = "";

  constructor(canvas: HTMLCanvasElement, onState: (s: EngineState) => void) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: false });
    this.onState = onState;
    document.addEventListener("visibilitychange", this.onVisibility);
  }

  // ------------------------------------------------------------ điều khiển
  /** Nạp kịch bản mới (phiên bản mới / chỉnh tay). Giữ nguyên vị trí đang xem. */
  setModel(model: RenderModel, assets: AvAssetUrls): void {
    if (this.dead) return;
    // đang phát mà đổi bản (kéo cần trộn âm, sửa chữ…) -> phát tiếp, không bị dừng
    const wasPlaying = this.playing;
    this.halt();
    this.model = model;
    this.assets = assets;
    this.error = null;
    const mu = model.script.audio.music;
    const wantId = mu && assets.music ? mu.assetId : "";
    if (wantId !== this.musicId) {
      this.dropMusic();
      if (wantId && assets.music) {
        const a = new Audio();
        // cần CORS để đi qua Web Audio (chỉnh nhỏ nhạc khi có lời trên mọi máy)
        a.crossOrigin = "anonymous";
        a.src = assets.music;
        a.loop = true;
        a.preload = "auto";
        this.music = a;
      }
      this.musicId = wantId;
    }
    // nạp sẵn hiệu ứng âm thanh của thư viện -> phát đúng lúc, không trễ vì tải
    for (const x of model.script.audio.sfx) {
      const url = assets.sfx[x.assetId];
      if (url && !this.sfxCache.has(url)) {
        const a = new Audio(url);
        a.preload = "auto";
        this.sfxCache.set(url, a);
      }
    }
    this.locate(Math.min(this.frame, model.tl.totalFrames - 1));
    if (wasPlaying) this.play();
    else this.emit(false);
  }

  /** So sánh trước / sau (chỉ xem thử): null = tắt. Vẽ lại ngay khung hiện tại. */
  setCompare(v: number | null): void {
    if (!this.model || this.dead) return;
    this.model.compare = v;
    if (!this.playing) this.draw();
  }

  play(): void {
    const m = this.model;
    if (!m || this.playing || this.dead) return;
    if (this.frame >= m.tl.totalFrames - 1) this.locate(0);
    this.playing = true;
    // mở thiết bị âm thanh NGAY trong lúc bấm (Safari / iPhone chỉ cho mở khi người dùng bấm)
    const ac = this.ensureCtx();
    if (ac?.state === "suspended") void ac.resume().catch(() => undefined);
    this.wallFrom = this.frame;
    this.wallClock = performance.now();
    const el = this.cur?.el;
    if (el) this.start(el);
    if (this.pic) void this.pic.play().catch(() => undefined);
    // ĐANG TRONG LẦN BẤM: mở khoá mọi thẻ video đã tạo (iPhone chỉ cho phát có tiếng với thẻ đã được phát trong 1 lần bấm)
    for (const list of this.pool.values())
      for (const v of list) {
        if (v === el || v === this.pic || !v.paused) continue;
        const was = v.muted;
        v.muted = true;
        void v
          .play()
          .then(() => {
            if (v === this.cur?.el || v === this.pic) return; // đã thành thẻ đang phát -> để nguyên
            v.pause();
            v.muted = was;
          })
          .catch(() => {
            if (v !== this.cur?.el) v.muted = was;
          });
      }
    this.syncMusic(true);
    cancelAnimationFrame(this.raf);
    window.clearInterval(this.timer);
    this.raf = requestAnimationFrame(this.tick);
    this.timer = window.setInterval(this.pulse, 40);
    this.emit(false);
  }

  pause(): void {
    if (!this.playing) return;
    this.halt();
    this.draw();
    this.emit(false);
  }

  toggle(): void {
    if (this.playing) this.pause();
    else this.play();
  }

  seek(frame: number): void {
    const m = this.model;
    if (!m || this.dead) return;
    this.locate(Math.max(0, Math.min(m.tl.totalFrames - 1, Math.round(frame))));
    if (this.playing) this.syncMusic(true);
    this.emit(false);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    const el = this.cur?.el;
    if (el) this.applyVolume(el);
    this.syncMusic(false);
    this.emit(false);
  }

  destroy(): void {
    this.dead = true;
    this.halt();
    document.removeEventListener("visibilitychange", this.onVisibility);
    for (const list of this.pool.values())
      for (const el of list) {
        el.removeAttribute("src");
        el.load();
      }
    this.pool.clear();
    this.dropMusic();
    this.sfxCache.clear();
    void this.audioCtx?.close().catch(() => undefined);
    this.audioCtx = null;
    this.voiceBus = null;
    this.musicGain = null;
    this.musicRouted = null;
  }

  // ------------------------------------------------------------ bên trong
  private readonly onVisibility = (): void => {
    // tab bị ẩn thì trình duyệt ngừng gọi vòng vẽ -> không phát hiện được chỗ cắt -> dừng lại cho chắc
    if (document.hidden && this.playing) this.pause();
  };

  private halt(): void {
    this.playing = false;
    cancelAnimationFrame(this.raf);
    window.clearInterval(this.timer);
    this.pic?.pause();
    this.cur?.el?.pause();
    this.music?.pause();
    // tắt các hiệu ứng âm thanh đang kêu (trước đây dừng video rồi vẫn còn tiếng)
    for (const a of this.sfxLive) a.pause();
    this.sfxLive.clear();
  }

  private dropMusic(): void {
    if (!this.music) return;
    this.music.pause();
    this.music.removeAttribute("src");
    this.music.load();
    this.music = null;
  }

  private makeVideo(url: string): HTMLVideoElement {
    const el = document.createElement("video");
    el.crossOrigin = "anonymous";
    el.playsInline = true;
    el.preload = "auto";
    el.src = url;
    const redraw = () => {
      if ((this.cur?.el === el || this.pic === el) && !this.playing) this.draw();
    };
    el.addEventListener("seeked", redraw);
    el.addEventListener("loadeddata", redraw);
    el.addEventListener("canplay", redraw);
    el.addEventListener("error", () => {
      if (this.dead) return;
      this.error = "Máy này không phát được video gốc (định dạng không hỗ trợ, hoặc link đã hết hạn — hãy tải lại trang).";
      this.halt();
      this.emit(false);
    });
    return el;
  }

  /** Thẻ video cho 1 footage; `exclude` = thẻ đang phát (cần thẻ còn lại để tua sẵn). */
  private elFor(sourceId: string, exclude: HTMLVideoElement | null | Array<HTMLVideoElement | null>): HTMLVideoElement | null {
    const url = this.assets?.sources[sourceId];
    if (!url || this.model?.images.has(sourceId)) return null; // ảnh tĩnh không cần thẻ video
    const list = this.pool.get(sourceId) ?? [];
    const ex = Array.isArray(exclude) ? exclude : [exclude];
    let el = list.find((x) => !ex.includes(x) && !x.error);
    if (!el) {
      el = this.makeVideo(url);
      this.pool.set(sourceId, [...list.filter((x) => !x.error), el]);
    }
    return el;
  }

  // ÂM THANH XEM THỬ = ĐÚNG CHUỖI CỦA BẢN XUẤT MP4: tiếng gốc -> âm lượng giọng (tới 200%) -> [làm trong giọng] -> bộ nén
  // (cùng thông số) -> tăng 1,25 -> loa. Chỉnh âm lượng bằng Web Audio (iPhone không cho đổi el.volume) -> xem thử nghe giống file xuất.
  private voiceBus: { comp: DynamicsCompressorNode; makeup: GainNode } | null = null;
  private readonly voiceNodes = new WeakMap<HTMLVideoElement, { vol: GainNode; wet: GainNode; dry: GainNode }>();
  private ensureCtx(): AudioContext | null {
    try {
      this.audioCtx ??= new AudioContext();
      return this.audioCtx;
    } catch {
      return null;
    }
  }
  private bus(ac: AudioContext): { comp: DynamicsCompressorNode; makeup: GainNode } {
    if (this.voiceBus) return this.voiceBus;
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -20;
    comp.knee.value = 12;
    comp.ratio.value = 3;
    comp.attack.value = 0.005;
    comp.release.value = 0.18;
    const makeup = ac.createGain();
    makeup.gain.value = 1.25;
    comp.connect(makeup);
    makeup.connect(ac.destination);
    this.voiceBus = { comp, makeup };
    return this.voiceBus;
  }
  private routeVoice(el: HTMLVideoElement): { vol: GainNode; wet: GainNode; dry: GainNode } | null {
    const hit = this.voiceNodes.get(el);
    if (hit) return hit;
    const ac = this.ensureCtx();
    if (!ac) return null;
    try {
      const src = ac.createMediaElementSource(el);
      const { comp } = this.bus(ac);
      const eq = (type: BiquadFilterType, freq: number, gain = 0, q = 0.8) => {
        const f = ac.createBiquadFilter();
        f.type = type;
        f.frequency.value = freq;
        f.gain.value = gain;
        f.Q.value = q;
        return f;
      };
      const vol = ac.createGain();
      const wet = ac.createGain();
      const dry = ac.createGain();
      src.connect(vol);
      // nhánh LÀM TRONG GIỌNG (bật / tắt bằng wet / dry — không phải nối lại, đổi được nhiều lần)
      const chain = [eq("highpass", 90, 0, 0.7), eq("peaking", 280, -2.5, 1), eq("peaking", 3200, 4, 0.9), eq("highshelf", 9500, -3)];
      let node: AudioNode = vol;
      for (const f of chain) {
        node.connect(f);
        node = f;
      }
      node.connect(wet);
      vol.connect(dry);
      wet.connect(comp);
      dry.connect(comp);
      const nodes = { vol, wet, dry };
      this.voiceNodes.set(el, nodes);
      return nodes;
    } catch {
      return null;
    }
  }

  private applyVolume(el: HTMLVideoElement): void {
    const vol = Math.min(2, Math.max(0, this.model?.script.audio.voiceVolume ?? 1));
    const n = this.routeVoice(el);
    if (n) {
      if (this.audioCtx?.state === "suspended") void this.audioCtx.resume();
      el.muted = false;
      el.volume = 1;
      const enh = Boolean(this.model?.script.enhance?.voice);
      // vào đoạn mới: tăng tiếng trong 25ms (không nghe "tách" ở chỗ cắt)
      const target = this.muted ? 0 : vol;
      const ac = this.audioCtx;
      if (ac && Math.abs(n.vol.gain.value - target) > 0.01) {
        n.vol.gain.cancelScheduledValues(ac.currentTime);
        n.vol.gain.setValueAtTime(target > 0 && el.paused ? 0 : n.vol.gain.value, ac.currentTime);
        n.vol.gain.linearRampToValueAtTime(target, ac.currentTime + 0.025);
      } else n.vol.gain.value = target;
      n.wet.gain.value = enh ? 1 : 0;
      n.dry.gain.value = enh ? 0 : 1;
      return;
    }
    // máy không có Web Audio: dùng âm lượng của thẻ video (tối đa 100%)
    el.muted = this.muted;
    el.volume = Math.min(1, vol);
  }

  /** Nhạc nền qua Web Audio để tự nhỏ lại khi có lời cả trên iPhone. */
  private musicGain: GainNode | null = null;
  private musicRouted: HTMLAudioElement | null = null;
  private setMusicLevel(a: HTMLAudioElement, level: number): void {
    if (this.musicRouted !== a) {
      this.musicGain = null;
      this.musicRouted = a;
      const ac = this.ensureCtx();
      if (ac) {
        try {
          const src = ac.createMediaElementSource(a);
          const g = ac.createGain();
          src.connect(g);
          g.connect(ac.destination);
          this.musicGain = g;
        } catch {
          this.musicGain = null;
        }
      }
    }
    if (this.musicGain && this.audioCtx) {
      a.volume = 1;
      this.musicGain.gain.setTargetAtTime(level, this.audioCtx.currentTime, 0.05);
    } else a.volume = Math.min(1, Math.max(0, level));
  }

  private start(el: HTMLVideoElement): void {
    this.applyVolume(el);
    void el.play().catch((e: unknown) => {
      // iPhone / Safari chặn phát CÓ TIẾNG với thẻ video mới (chưa được "mở khoá" bằng 1 lần bấm) -> trước đây hình đứng im mãi.
      // Phát TẮT TIẾNG để hình vẫn chạy; lần bấm ▶ kế tiếp sẽ mở khoá tiếng.
      if (e instanceof DOMException && e.name === "NotAllowedError" && this.playing) {
        el.muted = true;
        void el.play().catch(() => undefined);
      }
    });
  }

  private syncMusic(reposition: boolean): void {
    const m = this.model;
    const a = this.music;
    const mu = m?.script.audio.music;
    if (!m || !a || !mu) return;
    this.setMusicLevel(a, this.muted ? 0 : musicVolumeAt(this.frame, m.tl, mu));
    const want = () => {
      const t = this.frame / m.tl.fps;
      return Number.isFinite(a.duration) && a.duration > 0 ? t % a.duration : 0;
    };
    if (reposition) {
      a.currentTime = want();
      // nhạc chưa nạp xong thời lượng -> đợi nạp rồi tua lại đúng chỗ (trước đây luôn phát từ đầu bài)
      if (!(Number.isFinite(a.duration) && a.duration > 0)) a.addEventListener("loadedmetadata", () => (a.currentTime = want()), { once: true });
    } else if (this.playing && !a.paused && Number.isFinite(a.duration) && a.duration > 0) {
      // lệch quá 0,3 giây so với hình (video đang đợi tải, máy chậm) -> chỉnh lại
      const diff = Math.abs(a.currentTime - want());
      if (diff > 0.3 && diff < a.duration - 0.3) a.currentTime = want();
    }
    if (this.playing && a.paused) void a.play().catch(() => undefined);
  }

  private fireSfx(): void {
    const m = this.model;
    if (!m || this.muted) return;
    m.script.audio.sfx.forEach((x, i) => {
      const at = msToFrames(x.atMs, m.tl.fps);
      if (this.sfxFired.has(i) || this.frame < at || this.frame - at > 4) return;
      this.sfxFired.add(i);
      const builtin = builtinSfxName(x.assetId);
      if (builtin) {
        try {
          const ac = this.ensureCtx();
          if (!ac) return;
          if (ac.state === "suspended") void ac.resume();
          playBuiltinSfx(ac, ac.destination, builtin, ac.currentTime + 0.01, x.volume);
        } catch {
          // máy không mở được thiết bị âm thanh — bỏ qua hiệu ứng, không làm hỏng việc xem thử
        }
        return;
      }
      const url = this.assets?.sfx[x.assetId];
      if (!url) return;
      const cached = this.sfxCache.get(url);
      const a = cached ? (cached.cloneNode(true) as HTMLAudioElement) : new Audio(url);
      a.volume = x.volume;
      this.sfxLive.add(a);
      a.onended = () => this.sfxLive.delete(a);
      void a.play().catch(() => this.sfxLive.delete(a));
    });
  }

  /** Đưa máy tới 1 khung hình: chọn đoạn footage, tua thẻ video, tua sẵn đoạn kế tiếp. */
  private locate(frame: number): void {
    const m = this.model;
    if (!m) return;
    this.frame = Math.max(0, frame);
    this.sfxFired.clear();
    this.wallFrom = this.frame;
    this.wallClock = performance.now();
    const seg = segmentAt(m.tl, this.frame);
    if (!seg) {
      this.cur?.el?.pause();
      this.cur = null;
      this.next = null;
      this.next2 = null;
      this.setupCtaPic();
      this.draw();
      return;
    }
    const el = this.elFor(seg.sourceId, null);
    if (this.cur?.el && this.cur.el !== el) this.cur.el.pause();
    this.cur = { seg: seg.index, el };
    if (el) {
      const t = (seg.inMs + ((this.frame - seg.startFrame) * 1000) / m.tl.fps) / 1000;
      if (Math.abs(el.currentTime - t) > 0.02) el.currentTime = t;
      if (this.playing) this.start(el);
    }
    this.setupPic();
    this.prepareNext();
    this.draw();
  }

  /** Chuẩn bị thẻ hình cho đoạn đang phát (nếu đoạn có ghép cảnh minh hoạ). */
  private setupPic(): void {
    const m = this.model;
    const seg = m && this.cur ? m.tl.segments[this.cur.seg] : undefined;
    const want = seg?.visual ? this.elFor(seg.visual.sourceId, this.cur?.el ?? null) : null;
    if (this.pic && this.pic !== want) this.pic.pause();
    this.pic = want;
    if (!m || !seg?.visual || !want) return;
    want.muted = true;
    const t = (seg.visual.inMs + ((this.frame - seg.startFrame) * 1000) / m.tl.fps) / 1000;
    if (Math.abs(want.currentTime - t) > 0.08) want.currentTime = t;
    if (this.playing) void want.play().catch(() => undefined);
    else want.pause();
  }

  /** Màn kêu gọi có hình nền: phát thẻ hình (tắt tiếng) từ mốc đã chọn. */
  private setupCtaPic(): void {
    const m = this.model;
    const cta = m?.script.cta;
    const v = m && cta?.enabled && (cta.layout ?? "plain") !== "plain" ? (cta.visual ?? null) : null;
    const want = v ? this.elFor(v.sourceId, null) : null;
    if (this.pic && this.pic !== want) this.pic.pause();
    this.pic = want;
    if (!m || !v || !want) return;
    want.muted = true;
    const t = (v.inMs + ((Math.max(this.frame, m.tl.speechFrames) - m.tl.speechFrames) * 1000) / m.tl.fps) / 1000;
    if (Math.abs(want.currentTime - t) > 0.08) want.currentTime = t;
    if (this.playing) void want.play().catch(() => undefined);
    else want.pause();
  }

  private prepareNext(): void {
    const m = this.model;
    const cur = this.cur;
    this.next = null;
    if (!m || !cur) return;
    const c = m.tl.segments[cur.seg];
    const n = m.tl.segments[cur.seg + 1];
    if (!c || !n) return;
    if (n.sourceId === c.sourceId && Math.abs(n.inMs - c.outMs) <= 2) {
      // hai đoạn nối liền nhau trên footage — phát tiếp, không cần đổi thẻ
      this.next = { seg: n.index, el: cur.el };
      return;
    }
    // đã tua sẵn từ trước (đoạn "sau nữa" của lần trước) -> dùng luôn, không tua lại
    const pre = this.next2 && this.next2.seg === n.index && this.next2.el && this.next2.el !== cur.el ? this.next2.el : null;
    const el = pre ?? this.elFor(n.sourceId, cur.el);
    if (el && !pre) {
      this.rolled.delete(el);
      el.pause();
      el.currentTime = n.inMs / 1000;
    }
    this.next = { seg: n.index, el };
    // TUA SẴN ĐOẠN SAU NỮA bằng thẻ thứ 3 (video người nói có nhiều chỗ cắt sát nhau: tua kịp trước khi tới)
    this.next2 = null;
    const n2 = m.tl.segments[cur.seg + 2];
    if (n2 && !(n2.sourceId === n.sourceId && Math.abs(n2.inMs - n.outMs) <= 2)) {
      const el2 = this.elFor(n2.sourceId, [cur.el, el]);
      if (el2 && el2 !== cur.el && el2 !== el) {
        this.rolled.delete(el2);
        el2.pause();
        el2.currentTime = n2.inMs / 1000;
        this.next2 = { seg: n2.index, el: el2 };
      }
    }
  }

  /** Hết 1 đoạn: sang đoạn kế tiếp, màn kêu gọi, hoặc dừng ở cuối. */
  private advance(): void {
    const m = this.model;
    const cur = this.cur;
    if (!m || !cur) return;
    const tl = m.tl;
    const n = tl.segments[cur.seg + 1];
    if (!n) {
      cur.el?.pause();
      this.pic?.pause();
      this.pic = null;
      this.cur = null;
      this.next = null;
      if (tl.ctaFrames <= 0) {
        this.frame = tl.totalFrames - 1;
        this.halt();
        this.draw();
        this.emit(false);
        return;
      }
      this.frame = tl.speechFrames;
      this.wallFrom = this.frame;
      this.wallClock = performance.now();
      this.setupCtaPic();
      this.syncMusic(false);
      this.draw();
      return;
    }
    const el = this.next && this.next.seg === n.index ? this.next.el : this.elFor(n.sourceId, cur.el);
    if (el !== cur.el) {
      cur.el?.pause();
      // đã chạy trước thì chỉ chỉnh lại khi lệch nhiều (tua lại sẽ gây khựng)
      const rolled = el ? this.rolled.has(el) && !el.paused : false;
      if (el && Math.abs(el.currentTime - n.inMs / 1000) > (rolled ? 0.12 : 0.03)) el.currentTime = n.inMs / 1000;
      if (el) this.rolled.delete(el);
    }
    this.cur = { seg: n.index, el };
    this.frame = n.startFrame;
    this.wallFrom = this.frame;
    this.wallClock = performance.now();
    if (el) this.start(el);
    this.setupPic();
    this.prepareNext();
    this.draw();
  }

  private readonly tick = (): void => {
    if (this.dead || !this.playing) return;
    this.raf = requestAnimationFrame(this.tick);
    this.step();
  };

  /**
   * Nhịp dự phòng: khi cửa sổ bị che / máy bận, trình duyệt gọi vòng vẽ rất thưa (có khi 1 lần / giây)
   * -> không kịp nhận ra chỗ cắt, video sẽ phát lố sang đoạn đã bỏ. Bộ hẹn giờ này bù vào lúc vòng vẽ bị chậm.
   */
  private readonly pulse = (): void => {
    if (!this.dead && this.playing && performance.now() - this.lastStep > 70) this.step();
  };

  private step(): void {
    this.lastStep = performance.now();
    const m = this.model;
    if (!m) return;
    const tl = m.tl;
    const cur = this.cur;
    const wall = Math.floor(this.wallFrom + ((performance.now() - this.wallClock) * tl.fps) / 1000);
    let frame = this.frame;
    if (cur && this.frame < tl.speechFrames) {
      const seg = tl.segments[cur.seg];
      const el = cur.el;
      if (el) {
        if (el.readyState < 2 || el.seeking) {
          this.emit(true);
          return;
        }
        if (el.paused) this.start(el);
        const t = el.currentTime * 1000;
        // CHẠY TRƯỚC đoạn kế (tắt tiếng) ~0,25 giây trước chỗ cắt -> lúc chuyển đoạn hình đã chạy sẵn, không bị khựng chờ tua
        const nx = this.next;
        const nSeg = nx ? tl.segments[nx.seg] : undefined;
        const left = seg.outMs - t;
        if (nx && nSeg && nx.el && nx.el !== el && !this.rolled.has(nx.el) && left < 650 && left > 0 && nx.el.readyState >= 2 && !nx.el.seeking) {
          this.rolled.add(nx.el);
          nx.el.muted = true;
          nx.el.currentTime = Math.max(0, (nSeg.inMs - left) / 1000);
          void nx.el.play().catch(() => undefined);
        }
        if (t >= seg.outMs - 18 || el.ended) {
          this.advance();
          this.emit(false);
          return;
        }
        frame = Math.min(seg.startFrame + seg.frames - 1, Math.max(seg.startFrame, seg.startFrame + Math.floor(((t - seg.inMs) * tl.fps) / 1000)));
      } else {
        // footage không còn: chạy theo đồng hồ máy để vẫn xem được chữ và nhịp
        if (wall >= seg.startFrame + seg.frames) {
          this.advance();
          this.emit(false);
          return;
        }
        frame = Math.max(seg.startFrame, wall);
      }
    } else {
      if (wall >= tl.totalFrames) {
        this.frame = tl.totalFrames - 1;
        this.halt();
        this.draw();
        this.emit(false);
        return;
      }
      frame = Math.max(this.frame, wall);
    }
    this.frame = frame;
    this.syncMusic(false);
    this.fireSfx();
    this.draw();
    this.emit(false);
  }

  private draw(): void {
    const m = this.model;
    if (!m || !this.ctx || this.dead) return;
    const el = this.pic ?? this.cur?.el ?? null;
    const ready = el !== null && el.readyState >= 2 && el.videoWidth > 0;
    // đoạn đang hiện dùng ẢNH tĩnh làm hình (cảnh minh hoạ hoặc nền màn kêu gọi)?
    const seg = segmentAt(m.tl, this.frame);
    const cta = m.script.cta;
    const still = seg
      ? imageFrame(m, seg.visual?.sourceId ?? seg.sourceId, seg.frames > 1 ? (this.frame - seg.startFrame) / (seg.frames - 1) : 0, seg.index)
      : imageFrame(m, cta.enabled && (cta.layout ?? "plain") !== "plain" ? cta.visual?.sourceId : undefined, m.tl.ctaFrames > 1 ? (this.frame - m.tl.speechFrames) / (m.tl.ctaFrames - 1) : 0);
    // ĐANG PHÁT mà thẻ hình (cảnh minh hoạ) còn đang tua -> GIỮ khung trước, không chớp nền màu thương hiệu ở mỗi chỗ chèn cảnh
    if (!still && !ready && el && this.playing && this.drewOnce) return;
    const source: FrameSource | null = still ? still : ready ? { width: el.videoWidth, height: el.videoHeight, draw: (c, dx, dy, dw, dh) => c.drawImage(el, dx, dy, dw, dh) } : null;
    const missing = this.frame < m.tl.speechFrames && this.cur?.el === null;
    // CAMERA TRÒN: đang hiện cảnh minh hoạ -> thẻ của người nói (đang phát tiếng) làm hình trong vòng tròn
    const spk = seg?.visual && m.script.scenes[seg.sceneIndex]?.layout === "circle_cam" ? (this.cur?.el ?? null) : null;
    const cam: FrameSource | null = spk && spk.readyState >= 2 && spk.videoWidth > 0 ? { width: spk.videoWidth, height: spk.videoHeight, draw: (c, dx, dy, dw, dh) => c.drawImage(spk, dx, dy, dw, dh) } : null;
    drawFrame(this.ctx, m, this.frame, source, this.canvas.width / (m.script.meta.width || AV_WIDTH), missing, cam);
    this.drewOnce = true;
  }

  private emit(waiting: boolean): void {
    if (this.dead) return;
    const key = `${this.frame}|${this.playing}|${waiting}|${this.muted}|${this.error ?? ""}`;
    if (key === this.sent) return;
    this.sent = key;
    this.onState({ frame: this.frame, playing: this.playing, waiting, error: this.error, muted: this.muted });
  }
}
