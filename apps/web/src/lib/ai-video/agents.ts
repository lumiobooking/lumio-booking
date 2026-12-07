// =====================================================================
// BẦY AI AGENT (Studio) — hàm THUẦN.
// AI lập 1 kế hoạch dựng; các "agent" chia nhau áp từng phần lên timeline và TỰ KIỂM TRA (QA thật, không trang trí):
//   razor  cắt / giữ đoạn, bỏ im lặng & từ đệm      caps  phụ đề theo từng từ, tô từ khoá
//   gfx    chữ mở đầu + cụm từ khoá nổi bật           broll cảnh minh hoạ thay hình, giữ tiếng
//   grade  nhịp hình: phóng gần, chuyển cảnh         mix   nhạc nền, nhỏ lại khi có lời, SFX
//   qa     kiểm tra tổng: độ dài, vùng an toàn chữ, nhạc lấn giọng, SFX dồn dập…
// Giao diện phát lại danh sách thao tác này: con trỏ màu từng agent chạy trên timeline, bảng "Swarm activity".
// =====================================================================

import type { EditScript } from "@/lib/ai-video/script";
import { buildCallouts, buildCaptionChunks, buildTimeline, framesToMs, outputMsOf, type Timeline } from "@/lib/ai-video/timeline";
import type { TrackKey } from "@/lib/ai-video/tracks";

export type AgentKey = "razor" | "caps" | "gfx" | "broll" | "grade" | "mix" | "qa";
export const AGENTS: Record<AgentKey, { name: string; vi: string; color: string }> = {
  razor: { name: "razor-01", vi: "Cắt dựng", color: "#f97316" },
  caps: { name: "caps-01", vi: "Phụ đề", color: "#eab308" },
  gfx: { name: "gfx-01", vi: "Chữ nổi bật", color: "#e879f9" },
  broll: { name: "broll-01", vi: "B-roll", color: "#22d3ee" },
  grade: { name: "grade-01", vi: "Nhịp hình", color: "#60a5fa" },
  mix: { name: "mix-01", vi: "Âm thanh", color: "#a78bfa" },
  qa: { name: "qa-01", vi: "Kiểm tra", color: "#a3e635" },
};

/**
 * ĐỘI AI THEO NHÓM (như phòng dựng thật): 3 trưởng nhóm + AI hỗ trợ.
 *  Đạo diễn (Leader) lo màu & duyệt · Dựng (Editor) lo cắt, chữ, B-roll · Âm thanh (Editor) lo nhạc, SFX, độ to.
 * Mỗi agent thuộc 1 nhóm, mang màu của nhóm; nhãn con trỏ 2 dòng: "AI 02 · hỗ trợ Dựng" + việc đang làm.
 */
export type LeadKey = "director" | "editor" | "sound";
export const LEADS: Record<LeadKey, { name: string; role: string; color: string; ink: string }> = {
  director: { name: "Đạo diễn", role: "Leader", color: "#f59e0b", ink: "#2b1a00" },
  editor: { name: "Dựng", role: "Editor", color: "#4f8cff", ink: "#04122e" },
  sound: { name: "Âm thanh", role: "Editor", color: "#22c55e", ink: "#032010" },
};
export const AGENT_TEAM: Record<AgentKey, { lead: LeadKey; leader: boolean; no: number }> = {
  grade: { lead: "director", leader: true, no: 0 },
  qa: { lead: "director", leader: false, no: 1 },
  razor: { lead: "editor", leader: true, no: 0 },
  broll: { lead: "editor", leader: false, no: 2 },
  caps: { lead: "editor", leader: false, no: 3 },
  gfx: { lead: "editor", leader: false, no: 4 },
  mix: { lead: "sound", leader: true, no: 0 },
};
/** Nhãn dòng 1 + màu nhóm của 1 agent. */
export function agentTag(agent: AgentKey): { title: string; color: string; ink: string } {
  const t = AGENT_TEAM[agent];
  const l = LEADS[t.lead];
  return { title: t.leader ? `${l.name} · ${l.role}` : `AI 0${t.no} · hỗ trợ ${l.name}`, color: l.color, ink: l.ink };
}
export const SUPPORT_COUNT = Object.values(AGENT_TEAM).filter((t) => !t.leader).length;

export type AgentOp = {
  agent: AgentKey;
  /** việc đã làm (1 dòng) */
  text: string;
  track: TrackKey;
  /** vị trí trên dòng thời gian XUẤT RA */
  atMs: number;
  endMs: number;
  /** kết quả tự kiểm tra của chính thao tác */
  qa: { ok: boolean; note: string };
  /** phần của bản dựng mà thao tác này ĐẶT VÀO (để dựng dần bản xem trước theo từng bước) */
  ref?: { seg?: number; broll?: number; cut?: boolean; zoom?: string; transition?: string; cta?: boolean; chunk?: number; hook?: boolean; callout?: string; music?: boolean; sfx?: number };
};

const s1 = (ms: number) => `${(ms / 1000).toFixed(1)}s`;
const REASON: Record<string, string> = { silence: "im lặng", filler: "từ đệm", stutter: "nói vấp", content: "ý thừa", manual: "cắt tay" };

/** Kiểm tra tổng (QA thật) — trả về danh sách lỗi / cảnh báo; rỗng = đạt. */
export function qaReport(script: EditScript, tl: Timeline = buildTimeline(script)): Array<{ ok: boolean; note: string }> {
  const out: Array<{ ok: boolean; note: string }> = [];
  const speechMs = framesToMs(tl.speechFrames, tl.fps);
  const target = script.meta.targetSec * 1000;
  out.push(Math.abs(speechMs - target) <= target * 0.35 ? { ok: true, note: `độ dài ${s1(speechMs)} sát mục tiêu ${script.meta.targetSec}s` } : { ok: false, note: `độ dài ${s1(speechMs)} lệch mục tiêu ${script.meta.targetSec}s` });
  const short = tl.segments.filter((s) => s.outMs - s.inMs < 400).length;
  out.push(short ? { ok: false, note: `${short} đoạn ngắn dưới 0,4s (dễ giật hình)` } : { ok: true, note: "không có đoạn quá ngắn" });
  if (script.captions.enabled) {
    const chunks = buildCaptionChunks(script, tl);
    const long = chunks.filter((c) => c.words.map((w) => w.text).join(" ").length > 30).length;
    out.push(long ? { ok: false, note: `${long} dòng phụ đề dài quá 30 ký tự` } : { ok: true, note: `${chunks.length} dòng phụ đề vừa khung` });
    out.push(script.captions.style.position === "bottom" && script.captions.style.sizeScale > 1.5 ? { ok: false, note: "phụ đề to + nằm sát đáy dễ bị nút TikTok che" } : { ok: true, note: "phụ đề trong vùng an toàn" });
  }
  const m = script.audio.music;
  if (script.meta.montage) out.push(m ? { ok: true, note: "video ghép cảnh: nhạc là tiếng chính" } : { ok: false, note: "video ghép cảnh chưa có nhạc nền" });
  else if (m) out.push(m.duckVolume <= 0.35 ? { ok: true, note: `nhạc nhỏ lại ${Math.round(m.duckVolume * 100)}% khi có lời` } : { ok: false, note: `nhạc ${Math.round(m.duckVolume * 100)}% khi có lời — dễ lấn giọng` });
  const sfx = [...script.audio.sfx].sort((a, b) => a.atMs - b.atMs);
  const crowded = sfx.filter((x, i) => i > 0 && x.atMs - sfx[i - 1].atMs < 600).length;
  out.push(crowded ? { ok: false, note: `${crowded} SFX dồn sát nhau (< 0,6s)` } : { ok: true, note: `${sfx.length} SFX giãn đều` });
  const callouts = buildCallouts(script, tl);
  out.push(callouts.length <= Math.max(2, Math.ceil(speechMs / 3500)) ? { ok: true, note: `${callouts.length} cụm chữ nổi bật, không dày đặc` } : { ok: false, note: `${callouts.length} cụm chữ nổi bật — hơi dày` });
  if (script.overlays.hook) out.push(script.overlays.hook.text.length <= 60 ? { ok: true, note: "chữ mở đầu ngắn gọn" } : { ok: false, note: "chữ mở đầu dài quá 60 ký tự" });
  return out;
}

/** Tách bản dựng thành danh sách thao tác theo agent, xếp theo thứ tự làm việc (cắt -> hình -> chữ -> âm thanh -> kiểm tra). */
export function buildAgentOps(script: EditScript, names: Record<string, string> = {}, tl: Timeline = buildTimeline(script)): AgentOp[] {
  const ops: AgentOp[] = [];
  const speechMs = framesToMs(tl.speechFrames, tl.fps);
  const segEnd = (i: number) => framesToMs(tl.segments[i].startFrame + tl.segments[i].frames, tl.fps);

  // razor: đoạn đã cắt bỏ (theo footage) + đoạn giữ lại (theo timeline)
  const removedBy = new Map<string, number>();
  for (const r of script.removed) removedBy.set(r.reason, (removedBy.get(r.reason) ?? 0) + 1);
  for (const r of script.removed.slice(0, 30)) {
    // chỗ cắt nằm ngay trước đoạn giữ kế tiếp của cùng footage
    const next = tl.segments.find((s) => s.sourceId === r.sourceId && s.inMs >= r.outMs - 5);
    const at = next ? next.outStartMs : speechMs;
    ops.push({ agent: "razor", text: `cắt ${REASON[r.reason] ?? r.reason} ${s1(r.outMs - r.inMs)} (${names[r.sourceId] ?? r.sourceId} @${s1(r.inMs)})`, track: "video", atMs: at, endMs: at + 200, qa: { ok: r.outMs > r.inMs, note: "đoạn cắt hợp lệ" }, ref: { cut: true } });
  }
  tl.segments.forEach((s, i) => {
    const len = s.outMs - s.inMs;
    ops.push({ agent: "razor", text: `giữ ${s1(len)} · ${script.scenes[s.sceneIndex]?.label || `cảnh ${s.sceneIndex + 1}`}`, track: "video", atMs: s.outStartMs, endMs: segEnd(i), qa: len >= 400 ? { ok: true, note: "đủ dài" } : { ok: false, note: "đoạn rất ngắn" }, ref: { seg: i } });
  });
  // broll
  tl.segments.forEach((s, i) => {
    if (!s.visual) return;
    const d = script.sources.find((x) => x.id === s.visual!.sourceId)?.durationMs ?? 0;
    ops.push({ agent: "broll", text: `chèn ${names[s.visual.sourceId] ?? s.visual.sourceId} @${s1(s.visual.inMs)}`, track: "broll", atMs: s.outStartMs, endMs: segEnd(i), qa: s.visual.inMs + (s.outMs - s.inMs) <= d + 100 ? { ok: true, note: "đủ hình, không lố cuối clip" } : { ok: false, note: "lố cuối clip minh hoạ" }, ref: { broll: i } });
  });
  // grade: phóng gần + chuyển cảnh
  for (const sc of tl.scenes) {
    const src = script.scenes.find((x) => x.id === sc.id);
    if (src?.zoom && src.zoom > 1.005) ops.push({ agent: "grade", text: `phóng gần ${Math.round((src.zoom - 1) * 100)}% · ${sc.label || "cảnh"}`, track: "video", atMs: sc.startMs, endMs: sc.startMs + sc.durationMs, qa: { ok: src.zoom <= 1.25, note: src.zoom <= 1.25 ? "giữ nét" : "phóng nhiều, có thể vỡ hình" }, ref: { zoom: sc.id } });
    if (sc.transition !== "none") ops.push({ agent: "grade", text: `chuyển cảnh ${sc.transition}`, track: "video", atMs: sc.startMs, endMs: sc.startMs + 300, qa: { ok: true, note: "đúng mép cảnh" }, ref: { transition: sc.id } });
  }
  if (script.cta.enabled) ops.push({ agent: "grade", text: `màn kêu gọi ${script.cta.layout ?? "plain"} · ${script.cta.headline || "—"}`, track: "video", atMs: speechMs, endMs: tl.totalMs, qa: { ok: script.cta.headline.length <= 22, note: script.cta.headline.length <= 22 ? "chữ vừa khung" : "câu kêu gọi hơi dài" }, ref: { cta: true } });
  // caps: phụ đề theo dòng
  if (script.captions.enabled) {
    for (const [ci, c] of buildCaptionChunks(script, tl).entries()) {
      const text = c.words.map((w) => w.text).join(" ");
      const kw = c.words.filter((w) => w.emphasis).map((w) => w.text);
      ops.push({ agent: "caps", text: `"${text}"${kw.length ? ` · tô ${kw.join(" ")}` : ""}`, track: "caption", atMs: c.startMs, endMs: c.endMs, qa: text.length <= 30 ? { ok: true, note: "vừa 1 dòng" } : { ok: false, note: "dòng dài" }, ref: { chunk: ci } });
    }
  }
  // gfx: chữ mở đầu + cụm từ khoá
  if (script.overlays.hook) ops.push({ agent: "gfx", text: `chữ mở đầu "${script.overlays.hook.text}"`, track: "text", atMs: 0, endMs: Math.min(speechMs, script.overlays.hook.durationMs), qa: { ok: script.overlays.hook.text.length <= 60, note: "3 giây đầu giữ người xem" }, ref: { hook: true } });
  for (const c of buildCallouts(script, tl)) ops.push({ agent: "gfx", text: `${c.style} "${[c.kicker, c.main, c.sub].filter(Boolean).join(" · ")}"`, track: "text", atMs: c.startMs, endMs: c.endMs, qa: { ok: c.endMs - c.startMs >= 700, note: c.endMs - c.startMs >= 700 ? "đủ thời gian đọc" : "hiện hơi nhanh" }, ref: { callout: c.id } });
  // mix
  if (script.audio.music) ops.push({ agent: "mix", text: `nhạc ${names[script.audio.music.assetId] ?? script.audio.music.assetId} · ${Math.round(script.audio.music.volume * 100)}% → ${Math.round(script.audio.music.duckVolume * 100)}% khi có lời`, track: "music", atMs: 0, endMs: tl.totalMs, qa: { ok: script.audio.music.duckVolume <= 0.35, note: script.audio.music.duckVolume <= 0.35 ? "không lấn giọng" : "nhạc to khi có lời" }, ref: { music: true } });
  script.audio.sfx.forEach((x, xi) => ops.push({ agent: "mix", text: `${names[x.assetId] ?? x.assetId.replace(/^builtin:/, "")} ${Math.round(x.volume * 100)}%`, track: "sfx", atMs: x.atMs, endMs: Math.min(tl.totalMs, x.atMs + 400), qa: { ok: x.atMs <= tl.totalMs, note: "trong video" }, ref: { sfx: xi } }));

  // thứ tự làm việc: theo nhóm agent, trong nhóm theo thời gian
  const order: AgentKey[] = ["razor", "broll", "grade", "caps", "gfx", "mix"];
  ops.sort((a, b) => order.indexOf(a.agent) - order.indexOf(b.agent) || a.atMs - b.atMs);
  // qa: kiểm tra tổng ở cuối
  for (const r of qaReport(script, tl)) ops.push({ agent: "qa", text: r.note, track: "video", atMs: tl.totalMs, endMs: tl.totalMs, qa: r });
  return ops;
}

/** Thứ tự PHÁT LẠI kiểu "bầy": các agent làm song song (xen kẽ từng thao tác), qa chạy cuối. */
export function swarmOrder(ops: AgentOp[]): AgentOp[] {
  const lanes = new Map<AgentKey, AgentOp[]>();
  for (const o of ops) if (o.agent !== "qa") lanes.set(o.agent, [...(lanes.get(o.agent) ?? []), o]);
  const out: AgentOp[] = [];
  // razor đi trước một nhịp để các agent khác có chỗ đặt
  const razor = lanes.get("razor") ?? [];
  out.push(...razor.splice(0, Math.min(razor.length, 3)));
  for (let more = true; more; ) {
    more = false;
    for (const list of lanes.values()) {
      const o = list.shift();
      if (o) {
        out.push(o);
        more = true;
      }
    }
  }
  return [...out, ...ops.filter((o) => o.agent === "qa")];
}

/**
 * BẢN DỰNG DỞ DANG tại bước phát lại `step`: chỉ gồm những gì các agent ĐÃ ĐẶT VÀO tới bước đó
 * (đoạn video, cảnh minh hoạ, phóng / chuyển cảnh, phụ đề, chữ nổi bật, nhạc, SFX, màu, màn kêu gọi).
 * Khung xem dựng lại theo bản này ở mỗi bước -> thấy video "lớn dần" đúng như đang được dựng.
 * Hàm thuần — kiểm thử được.
 */
export function partialScript(script: EditScript, ops: AgentOp[], step: number): EditScript {
  if (step >= ops.length - 1) return script;
  const tl = buildTimeline(script);
  const done = ops.slice(0, Math.max(0, step) + 1);
  const segs = new Set<number>();
  const brolls = new Set<number>();
  const zooms = new Set<string>();
  const trans = new Set<string>();
  const chunks = new Set<number>();
  const callouts = new Set<string>();
  const sfx = new Set<number>();
  let hook = false;
  let music = false;
  let cta = false;
  let grade = 0;
  const gradeTotal = ops.filter((o) => o.agent === "grade").length;
  let gfx = 0;
  const gfxTotal = ops.filter((o) => o.agent === "gfx").length;
  for (const o of done) {
    const r = o.ref ?? {};
    if (r.seg !== undefined) segs.add(r.seg);
    if (r.broll !== undefined) brolls.add(r.broll);
    if (r.zoom) zooms.add(r.zoom);
    if (r.transition) trans.add(r.transition);
    if (r.chunk !== undefined) chunks.add(r.chunk);
    if (r.callout) callouts.add(r.callout);
    if (r.sfx !== undefined) sfx.add(r.sfx);
    if (r.hook) hook = true;
    if (r.music) music = true;
    if (r.cta) cta = true;
    if (o.agent === "grade") grade++;
    if (o.agent === "gfx") gfx++;
  }
  // luôn có ít nhất đoạn đầu để khung xem có hình
  if (!segs.size) segs.add(0);
  const keep = new Set(tl.segments.filter((s) => segs.has(s.index)).map((s) => s.index));
  let segIdx = 0;
  const scenes = script.scenes
    .map((sc) => {
      const clips = sc.clips.flatMap((c) => {
        const i = segIdx++;
        if (!keep.has(i)) return [];
        if (c.visual && !brolls.has(i)) {
          const { visual: _v, ...plain } = c;
          void _v;
          return [plain];
        }
        return [c];
      });
      const out: EditScript["scenes"][number] = { ...sc, clips };
      if (!zooms.has(sc.id)) delete out.zoom;
      if (!trans.has(sc.id)) delete out.transition;
      return out;
    })
    .filter((sc) => sc.clips.length);
  const chunkList = buildCaptionChunks(script, tl);
  const ranges = chunkList.filter((_, i) => chunks.has(i)).map((c) => [c.startMs, c.endMs] as const);
  const wordOn = (w: EditScript["captions"]["words"][number]) => {
    const at = outputMsOf(tl, w.sourceId, w.startMs);
    return at !== null && ranges.some(([a, b]) => at >= a - 1 && at < b);
  };
  const gradeDone = gradeTotal ? grade / gradeTotal : 1;
  const gfxDone = gfxTotal ? gfx / gfxTotal : 1;
  return {
    ...script,
    scenes,
    captions: { ...script.captions, words: ranges.length ? script.captions.words.filter(wordOn) : [] },
    callouts: (script.callouts ?? []).filter((c) => callouts.has(c.id)),
    overlays: { ...script.overlays, hook: hook ? script.overlays.hook : null },
    audio: { ...script.audio, music: music ? script.audio.music : null, sfx: script.audio.sfx.filter((_, i) => sfx.has(i)) },
    cta: { ...script.cta, enabled: script.cta.enabled && cta },
    // màu / làm đẹp hiện khi đội "nhịp hình" làm được nửa; sticker / hạt theo tiến độ đội chữ
    ...(gradeDone >= 0.5 ? {} : { look: undefined, enhance: undefined }),
    stickers: gfxDone >= 0.6 ? script.stickers : [],
    particles: gfxDone >= 0.6 ? script.particles : [],
  };
}
