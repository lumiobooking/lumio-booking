// =====================================================================
// TIMELINE NHIỀU LỚP (Studio) — hàm THUẦN, dùng chung giao diện / kiểm thử.
//  - buildTracks: kịch bản dựng -> các lớp hiển thị (Video, B-roll, Chữ, Phụ đề, Giọng, Nhạc, SFX).
//  - editScenes: thao tác dựng trên lớp Video (cắt đôi, xén đầu/cuối, xoá, đổi B-roll) -> danh sách cảnh MỚI.
//    Máy chủ dựng lại phụ đề / chữ nhấn / đoạn đã cắt từ bản ghi lời (không mất chữ khi kéo dài đoạn).
// =====================================================================

import { TRANSITIONS_VI, type EditScene, type EditScript } from "@/lib/ai-video/script";
import { buildCallouts, buildCaptionChunks, buildTimeline, framesToMs, type Timeline } from "@/lib/ai-video/timeline";

export type TrackKey = "video" | "broll" | "text" | "caption" | "voice" | "music" | "sfx";
export type TrackItem = {
  id: string;
  track: TrackKey;
  startMs: number;
  endMs: number;
  label: string;
  /** màu khối (theo cảnh / loại) */
  color: string;
  /** trỏ về dữ liệu gốc để sửa */
  ref: { scene?: number; clip?: number; callout?: string; sfx?: number; hook?: boolean };
};
export type Track = { key: TrackKey; label: string; short: string; items: TrackItem[] };

export const TRACK_META: Record<TrackKey, { label: string; short: string; color: string }> = {
  video: { label: "Video chính", short: "V1", color: "#2563eb" },
  broll: { label: "B-roll / cảnh minh hoạ", short: "V2", color: "#0891b2" },
  text: { label: "Chữ nổi bật", short: "T1", color: "#c026d3" },
  caption: { label: "Phụ đề", short: "T2", color: "#ca8a04" },
  voice: { label: "Giọng nói", short: "A1", color: "#16a34a" },
  music: { label: "Nhạc nền", short: "A2", color: "#7c3aed" },
  sfx: { label: "Hiệu ứng âm thanh", short: "A3", color: "#db2777" },
};
const SCENE_COLORS = ["#2563eb", "#4f46e5", "#0284c7", "#7c3aed", "#0d9488", "#9333ea"];

const segEndMs = (tl: Timeline, i: number) => framesToMs(tl.segments[i].startFrame + tl.segments[i].frames, tl.fps);

export function buildTracks(script: EditScript, names: Record<string, string> = {}, tl: Timeline = buildTimeline(script)): Track[] {
  const T = (key: TrackKey, items: TrackItem[]): Track => ({ key, label: TRACK_META[key].label, short: TRACK_META[key].short, items });
  const clipIdx = new Map<number, number>();
  const video: TrackItem[] = tl.segments.map((s) => {
    const k = clipIdx.get(s.sceneIndex) ?? 0;
    clipIdx.set(s.sceneIndex, k + 1);
    return { id: `v${s.index}`, track: "video", startMs: s.outStartMs, endMs: segEndMs(tl, s.index), label: `${script.scenes[s.sceneIndex]?.label || `Cảnh ${s.sceneIndex + 1}`} · ${names[s.sourceId] ?? s.sourceId}`, color: SCENE_COLORS[s.sceneIndex % SCENE_COLORS.length], ref: { scene: s.sceneIndex, clip: k } };
  });
  if (tl.ctaFrames > 0) video.push({ id: "cta", track: "video", startMs: framesToMs(tl.speechFrames, tl.fps), endMs: tl.totalMs, label: `Kêu gọi · ${script.cta.headline || "màn cuối"}`, color: "#16a34a", ref: {} });
  const broll: TrackItem[] = tl.segments.filter((s) => s.visual).map((s) => ({ id: `b${s.index}`, track: "broll", startMs: s.outStartMs, endMs: segEndMs(tl, s.index), label: names[s.visual!.sourceId] ?? s.visual!.sourceId, color: TRACK_META.broll.color, ref: { scene: s.sceneIndex, clip: video[s.index]?.ref.clip } }));
  const speechMs = framesToMs(tl.speechFrames, tl.fps);
  const text: TrackItem[] = [
    ...(script.overlays.hook ? [{ id: "hook", track: "text" as const, startMs: 0, endMs: Math.min(speechMs, script.overlays.hook.durationMs), label: `Mở đầu: ${script.overlays.hook.text}`, color: "#be185d", ref: { hook: true } }] : []),
    ...buildCallouts(script, tl).map((c) => ({ id: `c:${c.id}`, track: "text" as const, startMs: c.startMs, endMs: c.endMs, label: [c.kicker, c.main, c.sub].filter(Boolean).join(" · "), color: TRACK_META.text.color, ref: { callout: c.id } })),
  ];
  const caption: TrackItem[] = buildCaptionChunks(script, tl).map((c, i) => ({ id: `cap${i}`, track: "caption", startMs: c.startMs, endMs: c.endMs, label: c.words.map((w) => w.text).join(" "), color: c.words.some((w) => w.emphasis) ? "#ca8a04" : "#a16207", ref: {} }));
  // giọng nói: mỗi từ là 1 vạch (thay cho sóng âm) — thấy rõ chỗ nói / chỗ lặng
  const voice: TrackItem[] = [];
  for (const s of tl.segments) {
    for (const w of script.captions.words) {
      if (w.sourceId !== s.sourceId || w.startMs < s.inMs || w.startMs >= s.outMs) continue;
      const st = s.outStartMs + (w.startMs - s.inMs);
      voice.push({ id: `w${voice.length}`, track: "voice", startMs: st, endMs: Math.min(segEndMs(tl, s.index), st + Math.max(80, w.endMs - w.startMs)), label: w.text, color: w.emphasis ? "#22c55e" : TRACK_META.voice.color, ref: {} });
    }
  }
  const music: TrackItem[] = script.audio.music ? [{ id: "music", track: "music", startMs: 0, endMs: tl.totalMs, label: `${names[script.audio.music.assetId] ?? "Nhạc nền"} · ${Math.round(script.audio.music.volume * 100)}%`, color: TRACK_META.music.color, ref: {} }] : [];
  const sfx: TrackItem[] = script.audio.sfx.map((x, i) => ({ id: `s${i}`, track: "sfx", startMs: x.atMs, endMs: Math.min(tl.totalMs, x.atMs + 450), label: names[x.assetId] ?? x.assetId.replace(/^builtin:/, ""), color: TRACK_META.sfx.color, ref: { sfx: i } }));
  return [T("video", video), T("broll", broll), T("text", text), T("caption", caption), T("voice", voice), T("music", music), T("sfx", sfx)];
}

// ---------------------------------------------------------------- thao tác dựng trên lớp Video

export type SceneOp =
  | { kind: "split"; atMs: number }
  | { kind: "trim"; scene: number; clip: number; edge: "in" | "out"; deltaMs: number }
  | { kind: "delete"; scene: number; clip: number }
  | { kind: "broll"; scene: number; clip: number; visual: { sourceId: string; inMs: number } | null }
  | { kind: "transition"; scene: number; transition: NonNullable<EditScene["transition"]> }
  | { kind: "layout"; scene: number; layout: EditScene["layout"] };

export type SceneOpResult = { ok: true; scenes: EditScene[]; note: string } | { ok: false; error: string };

const MIN_CLIP_MS = 300;
const clone = (s: EditScene[]): EditScene[] => s.map((sc) => ({ ...sc, clips: sc.clips.map((c) => ({ ...c, ...(c.visual ? { visual: { ...c.visual } } : {}) })) }));

/** Áp 1 thao tác dựng -> danh sách cảnh mới (đã kiểm tra: không chồng đoạn, không vượt footage, đủ dài). */
export function editScenes(script: EditScript, op: SceneOp): SceneOpResult {
  const scenes = clone(script.scenes);
  const dur = new Map(script.sources.map((s) => [s.id, s.durationMs] as const));
  const fmt = (ms: number) => `${(ms / 1000).toFixed(1)}s`;
  if (op.kind === "split") {
    const tl = buildTimeline(script);
    const seg = tl.segments.find((s) => op.atMs > s.outStartMs && op.atMs < segEndMs(tl, s.index));
    if (!seg) return { ok: false, error: "Đặt đầu phát vào giữa một đoạn video để cắt đôi." };
    const at = Math.round(seg.inMs + (op.atMs - seg.outStartMs));
    if (at - seg.inMs < MIN_CLIP_MS || seg.outMs - at < MIN_CLIP_MS) return { ok: false, error: "Chỗ cắt quá sát đầu / cuối đoạn (mỗi phần cần ≥ 0,3 giây)." };
    const sc = scenes[seg.sceneIndex];
    const ci = sc.clips.findIndex((c) => c.sourceId === seg.sourceId && c.inMs === seg.inMs && c.outMs === seg.outMs);
    if (ci < 0) return { ok: false, error: "Không tìm thấy đoạn cần cắt — tải lại trang." };
    const c = sc.clips[ci];
    const a = { ...c, outMs: at };
    const b = { ...c, inMs: at, ...(c.visual ? { visual: { ...c.visual, inMs: c.visual.inMs + (at - c.inMs) } } : {}) };
    sc.clips.splice(ci, 1, a, b);
    return { ok: true, scenes, note: `Cắt đôi đoạn tại ${fmt(op.atMs)}` };
  }
  if (op.kind === "layout") {
    const t = scenes[op.scene];
    if (!t) return { ok: false, error: "Không tìm thấy cảnh — tải lại trang." };
    if (op.layout === "circle_cam" && !t.clips.some((c) => c.visual)) return { ok: false, error: "Cảnh này chưa có cảnh minh hoạ — chèn cảnh minh hoạ cho đoạn trước rồi mới bật camera tròn." };
    t.layout = op.layout;
    return { ok: true, scenes, note: `Bố cục ${t.label || `cảnh ${op.scene + 1}`}: ${op.layout === "circle_cam" ? "cảnh minh hoạ + người nói trong vòng tròn" : op.layout === "board" ? "bảng trắng, hình trong khung + dải phụ đề" : "toàn khung"}` };
  }
  if (op.kind === "transition") {
    const t = scenes[op.scene];
    if (!t) return { ok: false, error: "Không tìm thấy cảnh — tải lại trang." };
    if (op.scene === 0) return { ok: false, error: "Cảnh đầu tiên không có hiệu ứng chuyển cảnh." };
    if (op.transition === "none") delete t.transition;
    else t.transition = op.transition;
    return { ok: true, scenes, note: `Chuyển cảnh vào ${t.label || `cảnh ${op.scene + 1}`}: ${TRANSITIONS_VI[op.transition]}` };
  }
  const sc = scenes[op.scene];
  const c = sc?.clips[op.clip];
  if (!sc || !c) return { ok: false, error: "Không tìm thấy đoạn — tải lại trang." };
  if (op.kind === "delete") {
    sc.clips.splice(op.clip, 1);
    const rest = sc.clips.length ? scenes : scenes.filter((_, i) => i !== op.scene);
    const total = rest.reduce((n, s) => n + s.clips.reduce((m, x) => m + (x.outMs - x.inMs), 0), 0);
    if (!rest.length || total < 1000) return { ok: false, error: "Không xoá được — video sẽ còn dưới 1 giây." };
    return { ok: true, scenes: rest, note: `Xoá đoạn ${fmt(c.outMs - c.inMs)} của ${sc.label || `cảnh ${op.scene + 1}`}` };
  }
  if (op.kind === "broll") {
    if (op.visual) {
      const vd = dur.get(op.visual.sourceId);
      if (vd === undefined) return { ok: false, error: "Không có footage này." };
      if (op.visual.sourceId === c.sourceId) return { ok: false, error: "Chọn một footage khác làm cảnh minh hoạ." };
      sc.clips[op.clip] = { ...c, visual: { sourceId: op.visual.sourceId, inMs: Math.max(0, Math.min(Math.round(op.visual.inMs), Math.max(0, vd - (c.outMs - c.inMs)))) } };
      return { ok: true, scenes, note: "Đặt cảnh minh hoạ (B-roll) cho đoạn" };
    }
    const { visual: _drop, ...plain } = c;
    void _drop;
    sc.clips[op.clip] = plain;
    return { ok: true, scenes, note: "Bỏ cảnh minh hoạ, dùng lại hình gốc" };
  }
  // trim: kéo mép đầu / cuối; không được chồng lên đoạn khác của cùng footage
  const d = dur.get(c.sourceId) ?? c.outMs;
  const others = scenes.flatMap((s, si) => s.clips.filter((x, xi) => x.sourceId === c.sourceId && !(si === op.scene && xi === op.clip)));
  const delta = Math.round(op.deltaMs);
  if (op.edge === "in") {
    const lo = Math.max(0, ...others.filter((x) => x.outMs <= c.inMs).map((x) => x.outMs));
    const inMs = Math.min(c.outMs - MIN_CLIP_MS, Math.max(lo, c.inMs + delta));
    if (inMs === c.inMs) return { ok: false, error: "Không xén thêm được (chạm đoạn khác hoặc đầu footage)." };
    sc.clips[op.clip] = { ...c, inMs, ...(c.visual ? { visual: { ...c.visual, inMs: Math.max(0, c.visual.inMs + (inMs - c.inMs)) } } : {}) };
    return { ok: true, scenes, note: `${inMs > c.inMs ? "Xén bớt" : "Kéo dài"} đầu đoạn ${fmt(Math.abs(inMs - c.inMs))}` };
  }
  const hi = Math.min(d, ...others.filter((x) => x.inMs >= c.outMs).map((x) => x.inMs));
  const outMs = Math.max(c.inMs + MIN_CLIP_MS, Math.min(hi, c.outMs + delta));
  if (outMs === c.outMs) return { ok: false, error: "Không xén thêm được (chạm đoạn khác hoặc cuối footage)." };
  sc.clips[op.clip] = { ...c, outMs };
  return { ok: true, scenes, note: `${outMs < c.outMs ? "Xén bớt" : "Kéo dài"} cuối đoạn ${fmt(Math.abs(outMs - c.outMs))}` };
}

/**
 * CẮT THEO NHỊP NHẠC (video ghép cảnh): kéo mép cuối từng đoạn về phách nhạc gần nhất để mỗi lần đổi hình rơi đúng phách.
 * Chỉ đổi điểm KẾT THÚC mỗi đoạn (chữ / sticker gắn ở đầu đoạn giữ nguyên); đoạn video không được vượt footage hay chồng đoạn khác.
 * imageIds = các nguồn là ảnh tĩnh (dài bao nhiêu cũng được — máy chủ tự xếp lại khoảng trên ảnh).
 */
export function snapToBeats(script: EditScript, beats: readonly number[], imageIds: ReadonlySet<string>): SceneOpResult {
  if (beats.length < 4) return { ok: false, error: "Chưa đo được nhịp của bài nhạc." };
  const scenes = clone(script.scenes);
  const dur = new Map(script.sources.map((s) => [s.id, s.durationMs] as const));
  const MIN = 600;
  let cursor = 0;
  let moved = 0;
  for (const sc of scenes) {
    for (let ci = 0; ci < sc.clips.length; ci++) {
      const c = sc.clips[ci];
      const len = c.outMs - c.inMs;
      const want = cursor + len;
      const candidates = beats.filter((b) => b - cursor >= MIN && Math.abs(b - want) <= Math.max(700, len * 0.45)).sort((a, b) => Math.abs(a - want) - Math.abs(b - want));
      let chosen = len;
      for (const b of candidates) {
        const L = b - cursor;
        if (imageIds.has(c.sourceId)) {
          chosen = L;
          break;
        }
        const outMs = c.inMs + L;
        const d = dur.get(c.sourceId) ?? 0;
        const clash = scenes.some((s2) => s2.clips.some((x) => x !== c && x.sourceId === c.sourceId && x.inMs < outMs && x.outMs > c.inMs));
        if (outMs <= d && !clash) {
          chosen = L;
          break;
        }
      }
      if (chosen !== len) {
        sc.clips[ci] = { ...c, outMs: c.inMs + chosen };
        moved++;
      }
      cursor += chosen;
    }
  }
  if (!moved) return { ok: false, error: "Các đoạn đã khớp nhịp nhạc (hoặc không kéo được thêm)." };
  return { ok: true, scenes, note: `Cắt theo nhịp nhạc: chỉnh ${moved} đoạn cho đổi hình đúng phách` };
}
