import { drawFrame, imageFrame, type Ctx2D, type FrameSource, type RenderModel } from "@/components/ai-video/av-draw";
import { playBuiltinSfx } from "@/components/ai-video/av-sfx";
import { AV_HEIGHT, AV_WIDTH, builtinSfxName } from "@/lib/ai-video/script";
import { musicVolumeAt } from "@/lib/ai-video/timeline";
import type { AvAssetUrls } from "@/lib/ai-video/types";

// =====================================================================
// XUẤT MP4 1080 × 1920 NGAY TRÊN TRÌNH DUYỆT — bộ dựng riêng của hệ thống:
//   đọc footage bằng Mediabunny (mã nguồn mở, MPL-2.0) -> vẽ từng khung bằng drawFrame (cùng hàm với xem thử)
//   -> mã hoá H.264 + AAC bằng WebCodecs của trình duyệt -> ghép thành file MP4 trong bộ nhớ.
// Không render trên Vercel, không tốn phí giấy phép. Cần Chrome / Edge mới trên máy tính; để tab mở trong lúc xuất.
// =====================================================================

import { loadMediabunny } from "@/components/ai-video/av-mediabunny";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
type Opened = { input: Any; video: Any | null; audio: Any | null };

const SAMPLE_RATE = 48_000;

async function fetchAudio(ctx: BaseAudioContext, url: string): Promise<AudioBuffer | null> {
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    return await ctx.decodeAudioData(await r.arrayBuffer());
  } catch {
    return null;
  }
}

/** Trộn tiếng: lời nói theo đúng các đoạn giữ lại + nhạc (tự nhỏ khi có lời) + hiệu ứng âm thanh. */
async function mixAudio(model: RenderModel, assets: AvAssetUrls, opened: Map<string, Opened>, check: () => void): Promise<AudioBuffer | null> {
  const { tl, script } = model;
  const fps = tl.fps;
  const totalSec = tl.totalFrames / fps;
  const off = new OfflineAudioContext(2, Math.max(1, Math.ceil(totalSec * SAMPLE_RATE)), SAMPLE_RATE);
  let any = false;

  // lời nói đi qua bộ nén nhẹ để tiếng đều, rõ hơn (chỗ nói nhỏ được nâng, chỗ nói to không bị chói)
  const comp = off.createDynamicsCompressor();
  comp.threshold.value = -20;
  comp.knee.value = 12;
  comp.ratio.value = 3;
  comp.attack.value = 0.005;
  comp.release.value = 0.18;
  const makeup = off.createGain();
  makeup.gain.value = 1.25;
  comp.connect(makeup);
  makeup.connect(off.destination);
  const voice = off.createGain();
  voice.gain.value = script.audio.voiceVolume;
  if (script.enhance?.voice) {
    // LÀM TRONG GIỌNG: cắt ù trầm, giảm "đục", nổi rõ vùng giọng, bớt xì
    const chain: BiquadFilterNode[] = [];
    const eq = (type: BiquadFilterType, freq: number, gain = 0, q = 0.8) => {
      const f = off.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.gain.value = gain;
      f.Q.value = q;
      chain.push(f);
    };
    eq("highpass", 90, 0, 0.7);
    eq("peaking", 280, -2.5, 1);
    eq("peaking", 3200, 4, 0.9);
    eq("highshelf", 9500, -3);
    voice.connect(chain[0]);
    for (let i = 0; i < chain.length - 1; i++) chain[i].connect(chain[i + 1]);
    chain[chain.length - 1].connect(comp);
  } else voice.connect(comp);
  for (const seg of tl.segments) {
    const sink = opened.get(seg.sourceId)?.audio;
    if (!sink) continue;
    const a = seg.inMs / 1000;
    const at = seg.startFrame / fps;
    // độ dài tính theo số khung hình để tiếng luôn khớp hình
    const len = seg.frames / fps;
    let buf: AudioBuffer | null = null;
    for await (const { buffer, timestamp } of sink.buffers(a, a + len)) {
      if (!buf) buf = off.createBuffer(buffer.numberOfChannels, Math.max(1, Math.ceil(len * buffer.sampleRate)), buffer.sampleRate);
      const start = Math.round((timestamp - a) * buffer.sampleRate);
      for (let ch = 0; ch < buf.numberOfChannels; ch++) {
        const data = buffer.getChannelData(Math.min(ch, buffer.numberOfChannels - 1));
        const from = Math.max(0, -start);
        const to = Math.min(data.length, buf.length - start);
        if (to > from) buf.copyToChannel(data.subarray(from, to), ch, Math.max(0, start));
      }
    }
    check();
    if (!buf) continue;
    // mờ dần 6ms ở hai đầu đoạn để chỗ cắt không bị lụp bụp
    const fade = Math.min(0.006, len / 4);
    const g = off.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(1, at + fade);
    g.gain.setValueAtTime(1, at + len - fade);
    g.gain.linearRampToValueAtTime(0, at + len);
    g.connect(voice);
    const node = off.createBufferSource();
    node.buffer = buf;
    node.connect(g);
    node.start(at, 0, len);
    any = true;
  }

  const mu = script.audio.music;
  if (mu && assets.music) {
    const buf = await fetchAudio(off, assets.music);
    if (buf) {
      const curve = new Float32Array(tl.totalFrames + 1);
      for (let f = 0; f <= tl.totalFrames; f++) curve[f] = musicVolumeAt(Math.min(f, tl.totalFrames - 1), tl, mu);
      const g = off.createGain();
      g.gain.setValueCurveAtTime(curve, 0, totalSec);
      g.connect(off.destination);
      const node = off.createBufferSource();
      node.buffer = buf;
      node.loop = true;
      node.connect(g);
      node.start(0);
      any = true;
    }
  }
  for (const x of script.audio.sfx) {
    const builtin = builtinSfxName(x.assetId);
    if (builtin) {
      playBuiltinSfx(off, off.destination, builtin, Math.min(x.atMs / 1000, Math.max(0, totalSec - 0.05)), x.volume);
      any = true;
      continue;
    }
    const url = assets.sfx[x.assetId];
    const buf = url ? await fetchAudio(off, url) : null;
    if (!buf) continue;
    const g = off.createGain();
    g.gain.value = x.volume;
    g.connect(off.destination);
    const node = off.createBufferSource();
    node.buffer = buf;
    node.connect(g);
    node.start(Math.max(0, Math.min(x.atMs / 1000, totalSec - 0.05)));
    any = true;
  }
  check();
  return any ? off.startRendering() : null;
}

function sliceAudio(src: AudioBuffer, startSec: number, lenSec: number): AudioBuffer {
  const from = Math.round(startSec * src.sampleRate);
  const to = Math.min(src.length, Math.round((startSec + lenSec) * src.sampleRate));
  const out = new AudioBuffer({ length: Math.max(1, to - from), numberOfChannels: src.numberOfChannels, sampleRate: src.sampleRate });
  for (let ch = 0; ch < src.numberOfChannels; ch++) out.copyToChannel(src.getChannelData(ch).subarray(from, to), ch);
  return out;
}

export async function renderToMp4(o: { model: RenderModel; assets: AvAssetUrls; onProgress: (ratio: number) => void; signal?: AbortSignal }): Promise<{ blob: Blob; durationMs: number }> {
  if (typeof window === "undefined" || !("VideoEncoder" in window)) throw new Error("Trình duyệt này chưa hỗ trợ xuất video (cần Chrome hoặc Edge bản mới trên máy tính).");
  const mb = await loadMediabunny();
  const { model, assets } = o;
  const { tl } = model;
  const fps = tl.fps;
  const check = () => {
    if (o.signal?.aborted) throw new DOMException("Đã dừng xuất file", "AbortError");
  };

  // KIỂM TRA TRƯỚC máy có mã hoá được hình + tiếng không (Safari hay thiếu) -> báo ngay, không đợi mở hết footage rồi mới lỗi
  {
    const sz = { width: model.script.meta.width || AV_WIDTH, height: model.script.meta.height || AV_HEIGHT };
    const vOk = await mb.canEncodeVideo("avc", sz).catch(() => true);
    if (!vOk) throw new Error("Trình duyệt này không mã hoá được video MP4 (H.264). Hãy xuất bằng Chrome hoặc Edge trên máy tính.");
    const aOk = await mb.getFirstEncodableAudioCodec(["aac", "opus"], { numberOfChannels: 2, sampleRate: 48000 }).catch(() => "aac");
    if (!aOk) throw new Error("Trình duyệt này không mã hoá được âm thanh. Hãy xuất bằng Chrome hoặc Edge trên máy tính.");
  }
  const opened = new Map<string, Opened>();
  const inputs: Array<Opened["input"]> = [];
  let output: Any | null = null;
  let finished = false;
  try {
    // 1) mở footage gốc (đọc từng phần qua mạng, không tải cả file vào bộ nhớ)
    const ctaVisual = model.script.cta.enabled && (model.script.cta.layout ?? "plain") !== "plain" ? (model.script.cta.visual ?? null) : null;
    for (const id of new Set([...tl.segments.flatMap((s) => (s.visual ? [s.sourceId, s.visual.sourceId] : [s.sourceId])), ...(ctaVisual ? [ctaVisual.sourceId] : [])])) {
      if (model.images.has(id)) continue; // ảnh tĩnh đã nạp sẵn, không cần mở như clip
      const url = assets.sources[id];
      if (!url) throw new Error("Footage gốc đã bị xoá theo hạn lưu trữ nên không xuất lại được.");
      const input = new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.UrlSource(url) });
      inputs.push(input);
      const vt = await input.getPrimaryVideoTrack();
      // file chỉ có tiếng (giọng đọc AI) -> không có hình, bộ vẽ tự dùng nền thương hiệu
      if (vt && !(await vt.canDecode())) throw new Error("Máy này không giải mã được video gốc (thường là video HEVC của iPhone). Hãy xuất trên máy khác, hoặc quay lại với Cài đặt → Camera → Định dạng → “Tương thích nhất”.");
      const at = await input.getPrimaryAudioTrack();
      opened.set(id, { input, video: vt ? new mb.VideoSampleSink(vt) : null, audio: at && (await at.canDecode()) ? new mb.AudioBufferSink(at) : null });
      check();
    }

    // 2) trộn tiếng trước (nhanh) rồi mới vẽ hình
    o.onProgress(0.01);
    const mixed = await mixAudio(model, assets, opened, check);
    o.onProgress(0.05);

    // 3) file MP4 đầu ra
    const canvas = document.createElement("canvas");
    // đúng khung hình của video: dọc 1080×1920 · ngang 1920×1080 · vuông 1080×1080
    canvas.width = model.script.meta.width || AV_WIDTH;
    canvas.height = model.script.meta.height || AV_HEIGHT;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("Trình duyệt không tạo được khung vẽ để xuất video.");
    const target = new mb.BufferTarget();
    // video DÀI (> 5 phút): không dồn lại đầu file lúc kết thúc (bước đó cần thêm 1 bản sao cả file trong bộ nhớ -> máy yếu bị tràn bộ nhớ)
    output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: tl.totalMs > 300_000 ? false : "in-memory" }), target });
    const videoSource = new mb.CanvasSource(canvas, { codec: "avc", quality: tl.totalMs <= 180_000 ? mb.QUALITY_VERY_HIGH : tl.totalMs <= 480_000 ? mb.QUALITY_HIGH : mb.QUALITY_MEDIUM, keyFrameInterval: tl.totalMs <= 180_000 ? 1 : 2 });
    output.addVideoTrack(videoSource, { frameRate: fps });
    let audioSource: Any | null = null;
    if (mixed) {
      const codec = await mb.getFirstEncodableAudioCodec(["aac", "opus"], { numberOfChannels: mixed.numberOfChannels, sampleRate: mixed.sampleRate });
      if (!codec) throw new Error("Trình duyệt này không mã hoá được âm thanh (cần Chrome hoặc Edge bản mới).");
      audioSource = new mb.AudioBufferSource({ codec, quality: new mb.Quality("high") });
      output.addAudioTrack(audioSource);
    }
    await output.start();

    // 4) vẽ + mã hoá từng khung; tiếng được thêm xen kẽ mỗi giây để file ghép gọn
    let audioSec = 0;
    const addAudioUntil = async (sec: number) => {
      if (!audioSource || !mixed) return;
      while (audioSec < Math.min(sec, mixed.duration) - 1e-6) {
        const len = Math.min(1, mixed.duration - audioSec);
        await audioSource.add(sliceAudio(mixed, audioSec, len));
        audioSec += len;
      }
    };
    let done = 0;
    const step = async (frame: number, source: FrameSource | null, cam: FrameSource | null = null) => {
      drawFrame(ctx, model, frame, source, 1, false, cam);
      await videoSource.add(frame / fps, 1 / fps);
      done++;
      if (done % fps === 0) {
        await addAudioUntil(done / fps + 1);
        o.onProgress(0.05 + 0.94 * (done / tl.totalFrames));
      }
      check();
    };
    type Sample = { displayWidth: number; displayHeight: number; draw: (c: Ctx2D, dx: number, dy: number, dw: number, dh: number) => void; close: () => void };
    const asCam = (x: Sample | null): FrameSource | null => (x ? { width: x.displayWidth, height: x.displayHeight, draw: (c, dx, dy, dw, dh) => x.draw(c, dx, dy, dw, dh) } : null);
    for (const seg of tl.segments) {
      // hình lấy từ cảnh minh hoạ nếu đoạn này có ghép cảnh; tiếng vẫn theo footage có lời (đã trộn ở bước 2)
      const picId = seg.visual?.sourceId ?? seg.sourceId;
      // CAMERA TRÒN: song song lấy khung của NGƯỜI NÓI (cùng thời điểm lời nói) để vẽ trong vòng tròn
      const camSink = seg.visual && model.script.scenes[seg.sceneIndex]?.layout === "circle_cam" && !model.images.has(seg.sourceId) ? (opened.get(seg.sourceId)?.video ?? null) : null;
      const camIt = camSink ? camSink.samplesAtTimestamps(Array.from({ length: seg.frames }, (_, i) => (seg.inMs + (i * 1000) / fps) / 1000))[Symbol.asyncIterator]() : null;
      const nextCam = async (): Promise<Sample | null> => {
        if (!camIt) return null;
        const r = await camIt.next();
        return r.done ? null : ((r.value as Sample | null) ?? null);
      };
      try {
      if (model.images.has(picId)) {
        for (let k = 0; k < seg.frames; k++) {
          const cs = await nextCam();
          try {
            await step(seg.startFrame + k, imageFrame(model, picId, seg.frames > 1 ? k / (seg.frames - 1) : 0, seg.index), asCam(cs));
          } finally {
            cs?.close();
          }
        }
        continue;
      }
      const src = opened.get(picId);
      const baseMs = seg.visual ? seg.visual.inMs : seg.inMs;
      if (!src) continue;
      if (!src.video) {
        for (let k = 0; k < seg.frames; k++) await step(seg.startFrame + k, null);
        continue;
      }
      // mỗi khung xuất ra lấy đúng khung footage đang hiện ở thời điểm đó (footage 24 / 30 / 60 hình/giây đều được)
      const times = Array.from({ length: seg.frames }, (_, i) => (baseMs + (i * 1000) / fps) / 1000);
      let i = 0;
      for await (const sample of src.video.samplesAtTimestamps(times)) {
        const cs = await nextCam();
        try {
          const source: FrameSource | null = sample ? { width: sample.displayWidth, height: sample.displayHeight, draw: (c, dx, dy, dw, dh) => sample.draw(c, dx, dy, dw, dh) } : null;
          await step(seg.startFrame + i, source, asCam(cs));
        } finally {
          sample?.close();
          cs?.close();
        }
        i++;
      }
      } finally {
        // đóng bộ đọc khung người nói (giải phóng bộ giải mã)
        await camIt?.return?.(undefined).catch(() => undefined);
      }
    }
    // màn kêu gọi: có hình nền thì lấy hình từ footage được chọn, không thì nền màu
    const ctaSink = ctaVisual ? (opened.get(ctaVisual.sourceId)?.video ?? null) : null;
    if (ctaVisual && model.images.has(ctaVisual.sourceId)) {
      for (let k = 0; k < tl.ctaFrames; k++) await step(tl.speechFrames + k, imageFrame(model, ctaVisual.sourceId, tl.ctaFrames > 1 ? k / (tl.ctaFrames - 1) : 0));
    } else if (ctaVisual && ctaSink && tl.ctaFrames > 0) {
      const times = Array.from({ length: tl.ctaFrames }, (_, i) => (ctaVisual.inMs + (i * 1000) / fps) / 1000);
      let i = 0;
      for await (const sample of ctaSink.samplesAtTimestamps(times)) {
        try {
          const source: FrameSource | null = sample ? { width: sample.displayWidth, height: sample.displayHeight, draw: (c, dx, dy, dw, dh) => sample.draw(c, dx, dy, dw, dh) } : null;
          await step(tl.speechFrames + i, source);
        } finally {
          sample?.close();
        }
        i++;
      }
    } else for (let f = tl.speechFrames; f < tl.totalFrames; f++) await step(f, null);
    await addAudioUntil(Number.POSITIVE_INFINITY);
    await output.finalize();
    finished = true;
    o.onProgress(1);
    if (!target.buffer) throw new Error("Không ghép được file MP4.");
    return { blob: new Blob([target.buffer], { type: "video/mp4" }), durationMs: tl.totalMs };
  } finally {
    if (output && !finished) await output.cancel().catch(() => undefined);
    for (const input of inputs) input.dispose();
  }
}
