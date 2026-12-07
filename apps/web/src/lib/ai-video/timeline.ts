import { AV_FPS, TIME_TOLERANCE_MS, type EditScript } from "@/lib/ai-video/script";

// =====================================================================
// DÒNG THỜI GIAN XUẤT RA — suy từ kịch bản dựng (hàm thuần, dùng chung cho xem thử, xuất file, giao diện, máy chủ).
// Mọi thứ quy về KHUNG HÌNH để Player và bản xuất khớp nhau tuyệt đối.
// =====================================================================

export const msToFrames = (ms: number, fps: number = AV_FPS) => Math.round((ms * fps) / 1000);
export const framesToMs = (frames: number, fps: number = AV_FPS) => Math.round((frames * 1000) / fps);

export type Segment = {
  index: number;
  sceneId: string;
  sceneIndex: number;
  sourceId: string;
  /** trên footage gốc */
  inMs: number;
  outMs: number;
  /** trên dòng thời gian xuất ra */
  startFrame: number;
  frames: number;
  outStartMs: number;
  /** phóng gần hình của cảnh chứa đoạn này (1 = giữ nguyên) */
  zoom: number;
  /** hình lấy từ footage khác (cảnh minh hoạ); null = hình của chính footage có lời */
  visual: { sourceId: string; inMs: number } | null;
};

export type SceneSpan = { id: string; role: string; label: string; startFrame: number; frames: number; startMs: number; durationMs: number; transition: NonNullable<EditScript["scenes"][number]["transition"]> };

export type Timeline = {
  fps: number;
  segments: Segment[];
  scenes: SceneSpan[];
  /** phần có lời nói (các đoạn footage) */
  speechFrames: number;
  ctaFrames: number;
  totalFrames: number;
  totalMs: number;
};

export function buildTimeline(script: EditScript): Timeline {
  const fps = script.meta.fps;
  const segments: Segment[] = [];
  const scenes: SceneSpan[] = [];
  let frame = 0;
  script.scenes.forEach((sc, sceneIndex) => {
    const start = frame;
    for (const c of sc.clips) {
      const frames = Math.max(1, msToFrames(c.outMs - c.inMs, fps));
      segments.push({ index: segments.length, sceneId: sc.id, sceneIndex, sourceId: c.sourceId, inMs: c.inMs, outMs: c.outMs, startFrame: frame, frames, outStartMs: framesToMs(frame, fps), zoom: sc.zoom ?? 1, visual: c.visual ?? null });
      frame += frames;
    }
    scenes.push({ id: sc.id, role: sc.role, label: sc.label, startFrame: start, frames: frame - start, startMs: framesToMs(start, fps), durationMs: framesToMs(frame - start, fps), transition: sc.transition ?? "none" });
  });
  const speechFrames = frame;
  const ctaFrames = script.cta.enabled ? Math.max(1, msToFrames(script.cta.durationMs, fps)) : 0;
  const totalFrames = Math.max(1, speechFrames + ctaFrames);
  return { fps, segments, scenes, speechFrames, ctaFrames, totalFrames, totalMs: framesToMs(totalFrames, fps) };
}

/** Đoạn footage đang hiện ở 1 khung hình (null nếu khung hình thuộc màn kêu gọi). */
export function segmentAt(tl: Timeline, frame: number): Segment | null {
  for (const s of tl.segments) if (frame >= s.startFrame && frame < s.startFrame + s.frames) return s;
  return null;
}

/** Mốc trên footage gốc -> mốc trên dòng thời gian xuất ra (null nếu nằm trong đoạn đã cắt). */
export function outputMsOf(tl: Timeline, sourceId: string, srcMs: number): number | null {
  for (const s of tl.segments) {
    if (s.sourceId !== sourceId) continue;
    if (srcMs >= s.inMs - TIME_TOLERANCE_MS && srcMs < s.outMs) return s.outStartMs + Math.max(0, srcMs - s.inMs);
  }
  return null;
}

export type CaptionChunkWord = { text: string; startMs: number; endMs: number; emphasis: boolean };
export type CaptionChunk = { startMs: number; endMs: number; words: CaptionChunkWord[] };

const ENDS_SENTENCE = /[.!?…]$/;
/** Chữ hiện trên phụ đề: bỏ dấu câu ở đầu/cuối (giữ dấu trong số như 3.5, 10%). */
export const captionText = (t: string) => t.replace(/^[\s"'“”‘’([{]+/u, "").replace(/[\s"'“”‘’)\]},.;:!?…]+$/u, "");

/**
 * Gom từ thành từng DÒNG phụ đề theo thời gian xuất ra.
 * Ngắt dòng khi: đủ số từ, quá dài, hết câu, hoặc có khoảng lặng / chỗ cắt giữa 2 từ.
 */
export function buildCaptionChunks(script: EditScript, tl: Timeline = buildTimeline(script)): CaptionChunk[] {
  if (!script.captions.enabled) return [];
  const max = script.captions.style.maxWordsPerLine;
  const maxChars = 26;
  const out: CaptionChunk[] = [];
  let cur: CaptionChunk | null = null;
  let chars = 0;
  let prevRaw = "";
  const push = () => {
    if (cur && cur.words.length) out.push(cur);
    cur = null;
    chars = 0;
  };
  for (const seg of tl.segments) {
    const words = script.captions.words
      .filter((w) => w.sourceId === seg.sourceId && w.startMs >= seg.inMs - TIME_TOLERANCE_MS && w.startMs < seg.outMs)
      .sort((a, b) => a.startMs - b.startMs);
    const segEnd = seg.outStartMs + (seg.outMs - seg.inMs);
    for (const w of words) {
      const text = captionText(w.text);
      if (!text) continue;
      const startMs = seg.outStartMs + Math.max(0, w.startMs - seg.inMs);
      const endMs = Math.min(segEnd, Math.max(startMs + 60, seg.outStartMs + (w.endMs - seg.inMs)));
      const gap: number = cur ? startMs - cur.endMs : 0;
      if (cur && (cur.words.length >= max || chars + text.length + 1 > maxChars || gap > 380 || ENDS_SENTENCE.test(prevRaw))) push();
      if (!cur) cur = { startMs, endMs, words: [] };
      cur.words.push({ text, startMs, endMs, emphasis: w.emphasis });
      cur.endMs = endMs;
      chars += text.length + 1;
      prevRaw = w.text.trim();
    }
  }
  push();
  // giữ dòng trên màn hình thêm một chút cho dễ đọc, nhưng không đè dòng sau
  for (let i = 0; i < out.length; i++) {
    const next = out[i + 1]?.startMs ?? tl.totalMs;
    out[i].endMs = Math.min(Math.max(out[i].endMs + 180, out[i].startMs + 350), next);
  }
  return out;
}

export type CalloutSpan = { id: string; startMs: number; endMs: number; kicker: string; main: string; sub: string; style: NonNullable<EditScript["callouts"]>[number]["style"]; position: NonNullable<EditScript["callouts"]>[number]["position"]; behind?: boolean; /** chữ sau người: đáy chữ đặt theo đỉnh đầu (px khung chuẩn) */ bottomAt?: number };

/**
 * Cụm từ khoá theo thời gian XUẤT RA (đã sắp theo thời gian, không chồng nhau).
 * Cụm có mốc bắt đầu nằm trong đoạn đã cắt thì bị bỏ.
 */
export function buildCallouts(script: EditScript, tl: Timeline = buildTimeline(script)): CalloutSpan[] {
  const out: CalloutSpan[] = [];
  const speechMs = framesToMs(tl.speechFrames, tl.fps);
  for (const c of script.callouts ?? []) {
    const startMs = outputMsOf(tl, c.sourceId, c.startMs);
    if (startMs === null) continue;
    const want = Math.max(300, c.endMs - c.startMs);
    // mốc tắt: theo footage nếu vẫn nằm trong đoạn giữ phía sau, nếu không thì giữ đúng thời lượng mong muốn
    const mapped = outputMsOf(tl, c.sourceId, c.endMs - 1);
    const endMs = mapped !== null && mapped > startMs && mapped - startMs <= want + 50 ? mapped : startMs + want;
    out.push({ id: c.id, startMs, endMs: Math.min(speechMs, endMs), kicker: c.kicker, main: c.main, sub: c.sub, style: c.style, position: c.position, ...(c.behind ? { behind: true } : {}) });
  }
  out.sort((a, b) => a.startMs - b.startMs);
  for (let i = 0; i < out.length - 1; i++) out[i].endMs = Math.min(out[i].endMs, out[i + 1].startMs);
  return out.filter((c) => c.endMs - c.startMs >= 250);
}

/**
 * Lớp phủ gắn mốc footage gốc (sticker, hạt hiệu ứng) -> mốc trên dòng thời gian XUẤT RA.
 * Không gộp / cắt chồng nhau (nhiều sticker được hiện cùng lúc).
 */
export function buildOverlaySpans<T extends { sourceId: string; startMs: number; endMs: number }>(items: readonly T[], tl: Timeline): Array<T & { outStartMs: number; outEndMs: number }> {
  const speechMs = framesToMs(tl.speechFrames, tl.fps);
  const out: Array<T & { outStartMs: number; outEndMs: number }> = [];
  for (const it of items) {
    const startMs = outputMsOf(tl, it.sourceId, it.startMs);
    if (startMs === null) continue;
    const want = Math.max(300, it.endMs - it.startMs);
    const mapped = outputMsOf(tl, it.sourceId, it.endMs - 1);
    const endMs = Math.min(speechMs, mapped !== null && mapped > startMs && mapped - startMs <= want + 50 ? mapped : startMs + want);
    if (endMs - startMs >= 250) out.push({ ...it, outStartMs: startMs, outEndMs: endMs });
  }
  return out.sort((a, b) => a.outStartMs - b.outStartMs);
}

export type SecondLine = { startMs: number; endMs: number; text: string };
/** Dòng phụ đề ngôn ngữ thứ hai theo thời gian XUẤT RA (bỏ dòng rơi vào đoạn đã cắt, không chồng nhau). */
export function buildSecondLines(script: EditScript, tl: Timeline = buildTimeline(script)): SecondLine[] {
  if (!script.captions.enabled || script.captions.translated) return [];
  const out: SecondLine[] = [];
  for (const l of script.captions.second ?? []) {
    const startMs = outputMsOf(tl, l.sourceId, l.startMs);
    if (startMs === null) continue;
    const want = Math.max(200, l.endMs - l.startMs);
    const mapped = outputMsOf(tl, l.sourceId, l.endMs - 1);
    out.push({ startMs, endMs: mapped !== null && mapped > startMs && mapped - startMs <= want + 50 ? mapped : startMs + want, text: l.text });
  }
  out.sort((a, b) => a.startMs - b.startMs);
  for (let i = 0; i < out.length - 1; i++) out[i].endMs = Math.min(out[i].endMs, out[i + 1].startMs);
  return out.filter((l) => l.endMs - l.startMs >= 150);
}

/** Âm lượng nhạc tại 1 khung hình: nhỏ lại khi có lời nói, to lên ở màn kêu gọi, có fade đầu / cuối. */
export function musicVolumeAt(frame: number, tl: Timeline, music: { volume: number; duckVolume: number; fadeInMs: number; fadeOutMs: number }): number {
  const ramp = Math.max(1, Math.round(tl.fps * 0.3));
  let v = music.duckVolume;
  if (tl.ctaFrames > 0 && frame >= tl.speechFrames - ramp) {
    const k = Math.min(1, Math.max(0, (frame - (tl.speechFrames - ramp)) / ramp));
    v = music.duckVolume + (music.volume - music.duckVolume) * k;
  }
  const fin = msToFrames(music.fadeInMs, tl.fps);
  const fout = msToFrames(music.fadeOutMs, tl.fps);
  if (fin > 0) v *= Math.min(1, Math.max(0, frame / fin));
  if (fout > 0) v *= Math.min(1, Math.max(0, (tl.totalFrames - frame) / fout));
  return Math.min(1, Math.max(0, v));
}

export const fmtClock = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
