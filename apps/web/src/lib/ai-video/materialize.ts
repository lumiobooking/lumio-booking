import { isFiller, normToken, type TWord } from "@/lib/ai-video/analyze";
import { cleanKeeps, cleanScenes, type CleanLevel } from "@/lib/ai-video/clean";
import { ICON_NAMES, AV_FPS, AV_SIZE, aspectOf, type AvAspect, DEFAULT_CAPTION_STYLE, MAX_CALLOUTS, SCRIPT_VERSION, TIME_TOLERANCE_MS, builtinSfxName, parseEditScript, type AiPlan, type Callout, type CaptionWord, type EditScript } from "@/lib/ai-video/script";

// =====================================================================
// KẾ HOẠCH GỌN của AI  ->  KỊCH BẢN DỰNG đầy đủ (đã kiểm tra schema).
// Máy chủ tự dựng: phụ đề theo từng từ, danh sách đoạn đã cắt + lý do, giá trị an toàn cho thông số.
// Không hợp lệ -> trả danh sách lỗi để AI sửa; KHÔNG trả bản hỏng.
// =====================================================================

export type MaterializeSource = {
  id: string;
  footageId: string;
  durationMs: number;
  words: TWord[];
  /** tên file — để AI đoán nội dung cảnh minh hoạ (intro, outro, không gian…) */
  name?: string;
  /** file chỉ có tiếng (giọng đọc AI) — không có hình, phải ghép cảnh minh hoạ */
  audioOnly?: boolean;
  /** ảnh tĩnh (không phải clip) — dùng dài bao nhiêu cũng được, hệ thống tự thêm chuyển động */
  image?: boolean;
  /** AI đã xem hình: bảng phân cảnh dạng chữ (loại cảnh, chất lượng, khúc đẹp / lỗi, vùng mặt người…) */
  vision?: string;
};
export type MaterializeCtx = {
  sources: MaterializeSource[];
  language: "vi" | "en";
  targetSec: number;
  brand: { name: string; primary: string; secondary: string; font: string; logoRef: string | null; phone: string; address: string; cta: string };
  library: { music: ReadonlySet<string>; sfx: ReadonlySet<string> };
  /** kịch bản trước đó — giữ lại các thông số AI không quản (màu phụ đề, mức nhạc nhỏ…) */
  base?: EditScript | null;
  /** CHẾ ĐỘ LÀM SẠCH (chỉ khi dựng lần đầu): máy tự cắt theo mốc từng chữ, bỏ qua cảnh AI đề xuất */
  clean?: CleanLevel;
  /** khung hình (mặc định giữ của bản trước, không có thì dọc 9:16) */
  aspect?: AvAspect;
  /** rt522: phong cách học từ video mẫu của tiệm — áp khi dựng lần đầu (sửa sau đó do nhân viên quyết) */
  house?: {
    caption?: "bold_pop" | "karaoke" | "clean" | "pill" | "highlight";
    position?: "bottom" | "middle" | "top";
    uppercase?: boolean;
    font?: "sans" | "display" | "hand";
    color?: string;
    highlight?: string;
    transitions?: string[];
    jumpZoom?: boolean;
    /** rt523: mẫu dùng bố cục bảng trắng (hình trong khung + dải phụ đề đen) */
    board?: boolean;
  };
  /** rt523: "Dựng lại theo mẫu" — áp phong cách mẫu cả khi đã có bản trước */
  applyHouse?: boolean;
};

/** rt522: tên font cho từng mặt chữ trình dựng vẽ được. */
export const HOUSE_FONT: Record<"sans" | "display" | "hand", string> = { sans: "Be Vietnam Pro", display: "Anton", hand: "Patrick Hand" };

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(n) ? n : lo));
const HEX = /^#[0-9a-fA-F]{6}$/;
const safeHex = (v: string, fallback: string) => (HEX.test(v) ? v : fallback);

type Kept = { sourceId: string; inMs: number; outMs: number };

/** Đánh dấu từ khoá: khớp cả cụm nhiều từ liền nhau. */
function markKeywords(words: CaptionWord[], keywords: string[]): void {
  const toks = words.map((w) => normToken(w.text));
  for (const kw of keywords) {
    const parts = kw.split(/\s+/).map(normToken).filter(Boolean);
    if (!parts.length) continue;
    for (let i = 0; i + parts.length <= toks.length; i++) {
      if (parts.every((p, k) => toks[i + k] === p)) for (let k = 0; k < parts.length; k++) words[i + k].emphasis = true;
    }
  }
}

/** Dựng lại phụ đề + đoạn cắt từ danh sách đoạn giữ. */
function derive(kept: Kept[], sources: MaterializeSource[], keywords: string[], fixes: Array<{ from: string; to: string }>, edits: NonNullable<EditScript["captions"]["edits"]> = []) {
  const editMap = new Map(edits.map((e) => [`${e.sourceId}:${e.startMs}`, e.text.trim()] as const));
  const fixMap = new Map(fixes.map((f) => [normToken(f.from), f.to.trim()] as const).filter(([k, v]) => k && v));
  const words: CaptionWord[] = [];
  const removed: EditScript["removed"] = [];
  for (const src of sources) {
    const mine = kept.filter((k) => k.sourceId === src.id).sort((a, b) => a.inMs - b.inMs);
    if (!mine.length) continue;
    // phụ đề: từ nằm trong đoạn giữ, bỏ từ đệm
    for (const k of mine) {
      for (const w of src.words) {
        if (w.startMs < k.inMs - TIME_TOLERANCE_MS || w.startMs >= k.outMs) continue;
        if (isFiller(w.text) || !normToken(w.text)) continue;
        const startMs = Math.max(k.inMs, Math.round(w.startMs));
        // chữ nhân viên đã sửa tay được ưu tiên hơn mọi thứ (text rỗng = nhân viên đã bỏ từ này)
        const manual = editMap.get(`${src.id}:${startMs}`) ?? editMap.get(`${src.id}:${Math.round(w.startMs)}`);
        if (manual === "") continue;
        const text = (manual ?? fixMap.get(normToken(w.text)) ?? w.text).trim().slice(0, 80);
        if (!text) continue;
        words.push({ text, sourceId: src.id, startMs, endMs: Math.max(startMs + 40, Math.min(k.outMs, Math.round(w.endMs))), emphasis: false });
      }
    }
    // đoạn cắt = phần bù của đoạn giữ, kèm lý do
    let cursor = 0;
    const gaps: Array<{ inMs: number; outMs: number }> = [];
    for (const k of mine) {
      if (k.inMs - cursor >= 120) gaps.push({ inMs: cursor, outMs: k.inMs });
      cursor = Math.max(cursor, k.outMs);
    }
    if (src.durationMs - cursor >= 120) gaps.push({ inMs: cursor, outMs: src.durationMs });
    for (const g of gaps) {
      const inside = src.words.filter((w) => w.startMs >= g.inMs && w.endMs <= g.outMs + TIME_TOLERANCE_MS);
      const real = inside.filter((w) => !isFiller(w.text));
      let reason: EditScript["removed"][number]["reason"] = "content";
      if (!inside.length) reason = "silence";
      else if (!real.length) reason = "filler";
      else if (real.length <= 3) {
        const after = src.words.find((w) => w.startMs >= g.outMs - TIME_TOLERANCE_MS);
        if (after && real.every((w) => normToken(w.text) === normToken(after.text))) reason = "stutter";
      }
      removed.push({ sourceId: src.id, inMs: g.inMs, outMs: g.outMs, reason });
    }
  }
  // sửa cả cụm nhiều từ (vd "đặc lịch" -> "đặt lịch"): thay từng từ khi số từ hai bên bằng nhau
  for (const f of fixes) {
    const from = f.from.split(/\s+/).map(normToken).filter(Boolean);
    const to = f.to.trim().split(/\s+/).filter(Boolean);
    if (from.length < 2 || from.length !== to.length) continue;
    for (let i = 0; i + from.length <= words.length; i++) {
      if (from.every((t, k) => normToken(words[i + k].text) === t)) for (let k = 0; k < from.length; k++) words[i + k].text = to[k].slice(0, 80);
    }
  }
  markKeywords(words, keywords);
  return { words: words.slice(0, 6000), removed: removed.slice(0, 600) };
}

/**
 * Cụm từ khoá của AI -> cụm hợp lệ: bỏ cụm rơi vào đoạn đã cắt, cụm trống, cụm quá ngắn; cắt bớt cụm chồng nhau.
 * Cụm từ khoá chỉ là trang trí nên sai thì BỎ (không bắt AI làm lại cả kế hoạch).
 */
function deriveCallouts(plan: AiPlan["callouts"], kept: Kept[], sources: MaterializeSource[], montage = false): Callout[] {
  const list: Callout[] = [];
  for (const c of plan) {
    const src = sources[c.source];
    const main = c.main.trim().replace(/\s+/g, " ").slice(0, 40);
    if (!src || !main) continue;
    const k = kept.find((x) => x.sourceId === src.id && c.startMs >= x.inMs - TIME_TOLERANCE_MS && c.startMs < x.outMs);
    if (!k) continue;
    const startMs = Math.max(k.inMs, Math.round(c.startMs));
    // montage: chữ kịch bản không kéo sang clip kế (clip kế có thể là cảnh khác)
    const endMs = Math.min(src.durationMs, montage ? k.outMs : Number.POSITIVE_INFINITY, Math.round(clamp(c.endMs, startMs + 900, startMs + 6000)));
    if (endMs - startMs < 300) continue;
    list.push({ id: "", sourceId: src.id, startMs, endMs, kicker: c.kicker.trim().replace(/\s+/g, " ").slice(0, 40), main, sub: c.sub.trim().replace(/\s+/g, " ").slice(0, 50), style: c.style, position: c.position, ...(c.behind ? { behind: true } : {}) });
  }
  list.sort((a, b) => (a.sourceId === b.sourceId ? a.startMs - b.startMs : a.sourceId < b.sourceId ? -1 : 1));
  const out: Callout[] = [];
  for (const c of list) {
    const prev = out[out.length - 1];
    if (prev && prev.sourceId === c.sourceId && c.startMs < prev.endMs) {
      // chồng nhau: rút ngắn cụm trước; nếu cụm trước còn quá ngắn thì bỏ cụm sau
      if (c.startMs - prev.startMs >= 700) prev.endMs = c.startMs;
      else continue;
    }
    out.push(c);
  }
  return out.slice(0, MAX_CALLOUTS).map((c, i) => ({ ...c, id: `k${i + 1}` }));
}

/** Phụ đề ngôn ngữ thứ hai: bỏ dòng rơi vào đoạn đã cắt / dòng trống, không cho chồng nhau. */
function deriveSecond(plan: AiPlan["subtitles2"], kept: Kept[], sources: MaterializeSource[]): NonNullable<EditScript["captions"]["second"]> {
  const list: NonNullable<EditScript["captions"]["second"]> = [];
  for (const l of plan) {
    const src = sources[l.source];
    const text = l.text.trim().replace(/\s+/g, " ").slice(0, 160);
    if (!src || !text) continue;
    const k = kept.find((x) => x.sourceId === src.id && l.startMs >= x.inMs - TIME_TOLERANCE_MS && l.startMs < x.outMs);
    if (!k) continue;
    const startMs = Math.max(k.inMs, Math.round(l.startMs));
    const endMs = Math.min(src.durationMs, Math.round(clamp(l.endMs, startMs + 400, startMs + 8000)));
    if (endMs - startMs < 200) continue;
    list.push({ sourceId: src.id, startMs, endMs, text });
  }
  list.sort((a, b) => (a.sourceId === b.sourceId ? a.startMs - b.startMs : a.sourceId < b.sourceId ? -1 : 1));
  const out: typeof list = [];
  for (const l of list) {
    const prev = out[out.length - 1];
    if (prev && prev.sourceId === l.sourceId && l.startMs < prev.endMs) {
      if (l.startMs - prev.startMs >= 300) prev.endMs = l.startMs;
      else continue;
    }
    out.push(l);
  }
  return out.slice(0, 400);
}

export type MaterializeResult = { ok: true; script: EditScript } | { ok: false; issues: string[] };

// ---------------------------------------------------------------- NGÔN NGỮ LỜI NÓI ≠ NGÔN NGỮ VIDEO
const VI_CHARS = /[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/i;
/** Lời nói là tiếng gì (đoán theo dấu tiếng Việt). null = quá ít lời để biết. */
export function spokenLang(words: Array<{ text: string }>): "vi" | "en" | null {
  if (words.length < 5) return null;
  const vi = words.filter((w) => VI_CHARS.test(w.text)).length;
  return vi / words.length >= 0.2 ? "vi" : "en";
}
/** Footage nói tiếng Việt mà video làm cho khách Mỹ (hoặc ngược lại) -> phụ đề chính phải là BẢN DỊCH. */
export function needsTranslation(ctx: Pick<MaterializeCtx, "sources" | "language">): "vi" | "en" | null {
  for (const s of ctx.sources) {
    const l = spokenLang(s.words);
    if (l && l !== ctx.language) return l;
  }
  return null;
}
/** Bản dịch từng câu -> "từ" phụ đề: chia đều thời gian câu cho từng chữ, không vượt đoạn giữ. */
function wordsFromLines(lines: NonNullable<EditScript["captions"]["second"]>, kept: Kept[]): CaptionWord[] {
  const out: CaptionWord[] = [];
  for (const l of lines) {
    const k = kept.find((x) => x.sourceId === l.sourceId && l.startMs >= x.inMs - TIME_TOLERANCE_MS && l.startMs < x.outMs);
    if (!k) continue;
    const start = Math.max(k.inMs, l.startMs);
    const end = Math.min(k.outMs, Math.max(start + 300, l.endMs));
    const toks = l.text.split(/\s+/).filter(Boolean).slice(0, 30);
    const step = (end - start) / Math.max(1, toks.length);
    toks.forEach((t, i) => {
      const st = Math.round(start + i * step);
      if (st >= k.outMs) return;
      out.push({ text: t.slice(0, 80), sourceId: l.sourceId, startMs: st, endMs: Math.max(st + 40, Math.round(start + (i + 1) * step) - 10), emphasis: false });
    });
  }
  return out;
}
const COUNTRY_EN: Array<[RegExp, string]> = [[/Hoa Kỳ|Mỹ/g, "USA"], [/Việt Nam/g, "Vietnam"], [/Úc/g, "Australia"], [/Ca-na-đa|Canada/g, "Canada"]];
const addressFor = (a: string, lang: "vi" | "en") => (lang === "en" ? COUNTRY_EN.reduce((x, [re, to]) => x.replace(re, to), a) : a);

/** Sticker của AI -> sticker hợp lệ (emoji hoặc ẢNH có thật, nằm trong đoạn giữ, trong khung). Sai thì BỎ. */
function deriveStickers(plan: AiPlan["stickers"], kept: Kept[], sources: MaterializeSource[]): NonNullable<EditScript["stickers"]> {
  const out: NonNullable<EditScript["stickers"]> = [];
  for (const st of plan) {
    const src = sources[st.source];
    if (!src) continue;
    const photo = st.photo >= 0 ? sources[st.photo] : undefined;
    const emoji = st.emoji.trim();
    const icon = (ICON_NAMES as readonly string[]).includes(st.icon) ? st.icon : "";
    if (!photo && !emoji && !icon) continue;
    if (photo && !photo.image) continue;
    const k = kept.find((x) => x.sourceId === src.id && st.startMs >= x.inMs - TIME_TOLERANCE_MS && st.startMs < x.outMs);
    if (!k) continue;
    const startMs = Math.max(k.inMs, Math.round(st.startMs));
    const endMs = Math.round(clamp(st.endMs, startMs + 600, startMs + 8000));
    const label = st.label.trim().replace(/\s+/g, " ").slice(0, 40);
    out.push({ id: `st${out.length + 1}`, sourceId: src.id, startMs, endMs, kind: photo ? "photo" : icon ? "icon" : "emoji", value: photo ? photo.id : icon || Array.from(emoji).slice(0, 4).join(""), ...(icon && label ? { label } : {}), x: Math.round(clamp(st.x, 0.08, 0.82) * 1000) / 1000, y: Math.round(clamp(st.y, 0.1, 0.85) * 1000) / 1000, size: Math.round(clamp(st.size, photo ? 0.2 : 0.06, photo ? 0.65 : 0.3) * 1000) / 1000, anim: st.anim });
  }
  return out.slice(0, 40);
}

function deriveParticles(plan: AiPlan["particles"], kept: Kept[], sources: MaterializeSource[]): NonNullable<EditScript["particles"]> {
  const out: NonNullable<EditScript["particles"]> = [];
  for (const pt of plan) {
    const src = sources[pt.source];
    const k = src ? kept.find((x) => x.sourceId === src.id && pt.startMs >= x.inMs - TIME_TOLERANCE_MS && pt.startMs < x.outMs) : undefined;
    if (!src || !k) continue;
    const startMs = Math.max(k.inMs, Math.round(pt.startMs));
    out.push({ id: `pt${out.length + 1}`, sourceId: src.id, startMs, endMs: Math.round(clamp(pt.endMs, startMs + 800, startMs + 8000)), kind: pt.kind });
  }
  return out.slice(0, 20);
}

/** Làm đẹp hình / tiếng -> giá trị an toàn; tất cả tắt thì bỏ hẳn. */
export function enhanceOf(e: AiPlan["enhance"] | undefined): EditScript["enhance"] | null {
  if (!e) return null;
  const out = { sharpen: Math.round(clamp(e.sharpen, 0, 1) * 100) / 100, denoise: Math.round(clamp(e.denoise, 0, 1) * 100) / 100, stabilize: Boolean(e.stabilize) || Boolean(e.strong), voice: Boolean(e.voice), ...(e.strong ? { strong: true } : {}) };
  return out.sharpen || out.denoise || out.stabilize || out.voice ? out : null;
}

/** Chỉnh màu của AI -> giá trị an toàn; "giữ màu gốc" với mọi thông số = 1 thì bỏ hẳn (null). */
export function lookOf(l: AiPlan["look"] | undefined): EditScript["look"] | null {
  if (!l) return null;
  const r = (n: number, lo: number, hi: number) => Math.round(clamp(n, lo, hi) * 100) / 100;
  const out = { preset: l.preset, brightness: r(l.brightness, 0.8, 1.3), contrast: r(l.contrast, 0.8, 1.3), saturation: r(l.saturation, 0, 1.6) };
  return out.preset === "none" && out.brightness === 1 && out.contrast === 1 && out.saturation === 1 ? null : out;
}

export function materialize(plan: AiPlan, ctx: MaterializeCtx): MaterializeResult {
  const issues: string[] = [];
  const base = ctx.base ?? null;
  // rt523: phong cách video mẫu áp khi dựng lần đầu, hoặc khi nhân viên bấm "Dựng lại theo mẫu"
  const houseOn = !base || ctx.applyHouse === true;
  // bảng trắng chỉ có ở khung dọc 9:16
  const tall = (ctx.aspect ?? (base ? aspectOf(base.meta) : "9:16")) === "9:16";
  const kept: Kept[] = [];
  // VIDEO GHÉP CẢNH (montage): không có lời nói nào, hoặc AI chọn ghép cảnh theo kịch bản chữ -> không phụ đề theo lời
  const montage = plan.montage || !ctx.sources.some((s) => s.words.length);
  // montage dùng 1 ảnh tĩnh nhiều lần: mỗi lần dời sang khoảng riêng trên "dòng thời gian" của ảnh để các đoạn không chồng nhau
  // (ảnh hiện giống nhau ở mọi khoảng). Ghi lại để dời cụm chữ theo.
  const shifts: Array<{ sourceId: string; aiIn: number; aiOut: number; delta: number; used: boolean }> = [];
  const imageCursor = new Map<string, number>();
  // cảnh minh hoạ = footage có hình nhưng không có lời. Đoạn nào lấy tiếng từ file chỉ-có-tiếng mà AI quên gán hình -> tự xếp lần lượt.
  const silent = ctx.sources.filter((s) => !s.audioOnly && !s.words.length);
  const cursor = new Map<string, number>();
  let turn = 0;
  const pickVisual = (src: MaterializeSource, c: AiPlan["scenes"][number]["clips"][number], lenMs: number): { sourceId: string; inMs: number } | null => {
    const asked = c.visual !== undefined && c.visual >= 0 ? ctx.sources[c.visual] : undefined;
    let v = asked && asked.id !== src.id && !asked.audioOnly ? asked : undefined;
    let inMs = Math.round(c.visualStartMs ?? 0);
    if (!v && src.audioOnly && silent.length) {
      v = silent[turn++ % silent.length];
      inMs = cursor.get(v.id) ?? 0;
    }
    if (!v) return null;
    // không lấy lố cuối clip hình; hết hình thì quay lại đầu
    if (v.image) inMs = 0;
    else if (inMs + lenMs > v.durationMs) inMs = Math.max(0, Math.min(inMs, v.durationMs - lenMs));
    cursor.set(v.id, v.image || inMs + lenMs >= v.durationMs - 200 ? 0 : inMs + lenMs);
    return { sourceId: v.id, inMs: Math.max(0, inMs) };
  };
  // LÀM SẠCH: máy tự cắt (im lặng + tiếng đệm + các khúc AI chỉ ra), giữ ĐỦ nội dung theo thứ tự gốc
  const planScenes: AiPlan["scenes"] = ctx.clean
    ? (() => {
        const per = ctx.sources
          .map((src, index) => ({ index, src }))
          .filter((x) => x.src.words.length && !x.src.audioOnly)
          .map(({ index, src }) => {
            const drops = plan.dropRanges.filter((d) => d.source === index && d.endMs > d.startMs).map((d) => ({ inMs: Math.round(d.startMs), outMs: Math.round(d.endMs) }));
            return { index, words: src.words, keeps: cleanKeeps(src.words, src.durationMs, ctx.clean ?? "normal", drops) };
          });
        const built = cleanScenes(per);
        return built.length ? built : plan.scenes;
      })()
    : plan.scenes;
  // TỰ SỬA thay vì đánh hỏng cả video: ghi lại để báo trong ghi chú
  const autoFixed: string[] = [];
  const scenes0: EditScript["scenes"] = planScenes.map((sc, i) => ({
    id: `s${i + 1}`,
    role: sc.role,
    label: sc.label.trim().slice(0, 240),
    // camera tròn chỉ có nghĩa khi đoạn có cảnh minh hoạ VÀ footage người nói có hình (không phải file giọng / ảnh)
    layout: sc.layout === "circle_cam" && sc.clips.some((c) => c.visual !== undefined && c.visual >= 0 && ctx.sources[c.source] && !ctx.sources[c.source].audioOnly && !ctx.sources[c.source].image)
      ? ("circle_cam" as const)
      // rt523: bảng trắng — hình trong khung + dải phụ đề đen; dựng lần đầu theo video mẫu thì xen kẽ với người nói toàn khung
      : tall && (sc.layout === "board" || (houseOn && ctx.house?.board && i % 2 === 0 && sc.layout !== "circle_cam")) ? ("board" as const) : ("full" as const),
    ...(sc.zoom !== undefined && Number.isFinite(sc.zoom) && sc.zoom > 1.005 ? { zoom: Math.round(clamp(sc.zoom, 1, 1.5) * 100) / 100 } : {}),
    ...(() => {
      if (i === 0) return {};
      // rt522: dựng lần đầu theo kiểu chuyển cảnh của video mẫu
      const house = houseOn && ctx.house?.transitions?.length ? ctx.house.transitions : null;
      const t = house ? (house.includes(String(sc.transition)) ? sc.transition : house[(i - 1) % house.length]) : sc.transition;
      return t && t !== "none" ? { transition: t as NonNullable<typeof sc.transition> } : {};
    })(),
    clips: sc.clips.flatMap((c, ci) => {
      const src = ctx.sources[c.source];
      // AI chỉ tới footage không có -> bỏ đoạn đó (không hỏng cả video)
      if (!src) {
        autoFixed.push(`bỏ 1 đoạn chỉ tới footage ${c.source} không có`);
        return [{ sourceId: "?", inMs: 0, outMs: 0 }];
      }
      let inMs = Math.max(0, Math.round(c.startMs));
      // AI lấy mốc lố thời lượng file -> kéo về cuối file
      let outMs = Math.min(src.durationMs, Math.round(c.endMs));
      if (src.image && outMs > inMs) {
        const len = Math.min(outMs - inMs, 8000);
        const at = imageCursor.get(src.id) ?? 0;
        if (at + len <= src.durationMs) {
          shifts.push({ sourceId: src.id, aiIn: inMs, aiOut: outMs, delta: at - inMs, used: false });
          inMs = at;
          outMs = at + len;
          imageCursor.set(src.id, at + len);
        }
      }
      kept.push({ sourceId: src.id, inMs, outMs });
      const visual = pickVisual(src, c, Math.max(0, outMs - inMs));
      // CẢNH MINH HOẠ NGẮN HƠN CÂU NÓI: trước đây hình đứng yên ở phần còn lại -> chia câu thành nhiều đoạn,
      // mỗi đoạn 1 cảnh (giọng đọc tự động: lần lượt các cảnh khác; AI chọn sẵn: chạy lại cảnh đó từ đầu)
      const vSrc = visual ? ctx.sources.find((x) => x.id === visual.sourceId) : undefined;
      const len = outMs - inMs;
      if (visual && vSrc && !vSrc.image && vSrc.durationMs >= 800 && len > vSrc.durationMs - visual.inMs + 300) {
        const out: Array<{ sourceId: string; inMs: number; outMs: number; visual: { sourceId: string; inMs: number } }> = [];
        let at = inMs;
        let v: { sourceId: string; inMs: number } = visual;
        let guard = 0;
        while (at < outMs - 150 && guard++ < 40) {
          const vs = ctx.sources.find((x) => x.id === v.sourceId);
          const room = Math.max(800, (vs?.durationMs ?? 0) - v.inMs);
          const end = Math.min(outMs, at + room);
          out.push({ sourceId: src.id, inMs: at, outMs: end, visual: v });
          at = end;
          const auto = src.audioOnly && silent.length > 1;
          const next = auto ? silent[turn++ % silent.length] : vs;
          v = { sourceId: (next ?? vs)?.id ?? v.sourceId, inMs: 0 };
        }
        // phần đuôi quá ngắn -> gộp vào đoạn trước
        const last = out[out.length - 1];
        if (last && last.outMs < outMs) last.outMs = outMs;
        if (out.length > 1) return out;
      }
      return [{ sourceId: src.id, inMs, outMs, ...(visual ? { visual } : {}) }];
    }),
  }));
  // bỏ đoạn hỏng (nguồn không có / quá ngắn / ngược) và cảnh rỗng
  const scenes: EditScript["scenes"] = scenes0
    .map((sc) => ({ ...sc, clips: sc.clips.filter((c) => c.sourceId !== "?" && c.outMs - c.inMs >= 150) }))
    .filter((sc) => sc.clips.length);
  if (!scenes.length) issues.push("Kế hoạch không còn đoạn hợp lệ nào (mốc thời gian ngoài thời lượng footage) — chọn lại đoạn theo đúng mốc trong LỜI NÓI / mô tả cảnh.");
  if (issues.length) return { ok: false, issues };
  // CHỒNG ĐOẠN: AI nới mỗi đoạn 60-150ms nên 2 đoạn sát nhau hay chồng lên -> chia đôi chỗ chồng (chồng nhiều thì đoạn sau bắt đầu khi đoạn trước kết thúc)
  {
    const imgIds = new Set(ctx.sources.filter((x) => x.image).map((x) => x.id));
    const bySrc = new Map<string, Array<{ inMs: number; outMs: number }>>();
    for (const sc of scenes) for (const c of sc.clips) if (!imgIds.has(c.sourceId)) bySrc.set(c.sourceId, [...(bySrc.get(c.sourceId) ?? []), c]);
    let fixed = 0;
    for (const list of bySrc.values()) {
      list.sort((a, b) => a.inMs - b.inMs);
      for (let k = 1; k < list.length; k++) {
        const prev = list[k - 1];
        const cur = list[k];
        const ov = prev.outMs - cur.inMs;
        if (ov <= 1) continue;
        fixed++;
        if (ov <= 400 && cur.inMs > prev.inMs) {
          const mid = Math.round((prev.outMs + cur.inMs) / 2);
          prev.outMs = mid;
          cur.inMs = mid;
        } else cur.inMs = prev.outMs;
        if (cur.outMs < cur.inMs) cur.outMs = cur.inMs;
      }
    }
    if (fixed) {
      for (const sc of scenes) sc.clips = sc.clips.filter((c) => c.outMs - c.inMs >= 150);
      scenes.splice(0, scenes.length, ...scenes.filter((sc) => sc.clips.length));
      autoFixed.push(`chỉnh ${fixed} chỗ 2 đoạn chồng nhau`);
    }
    if (!scenes.length) return { ok: false, issues: ["Các đoạn chọn chồng lên nhau hết — chọn lại các đoạn không trùng nhau."] };
  }
  // CẮT MƯỢT: 2 đoạn liền kề cùng clip mà chỉ hở < 120ms -> nối thành 1 (chỗ cắt vô nghĩa chỉ làm hình khựng / giật)
  for (const sc of scenes) {
    const merged: typeof sc.clips = [];
    for (const c of sc.clips) {
      const prev = merged[merged.length - 1];
      if (prev && prev.sourceId === c.sourceId && !prev.visual && !c.visual && c.inMs > prev.outMs && c.inMs - prev.outMs < 120) prev.outMs = c.outMs;
      else merged.push({ ...c });
    }
    sc.clips = merged;
  }
  kept.splice(0, kept.length, ...scenes.flatMap((sc) => sc.clips.map((c) => ({ sourceId: c.sourceId, inMs: c.inMs, outMs: c.outMs }))));

  const keywords = plan.keywords.map((k) => k.trim()).filter(Boolean).slice(0, 20);
  const fixes = plan.captionFixes.map((f) => ({ from: f.from.trim(), to: f.to.trim() })).filter((f) => f.from && f.to).slice(0, 60);
  const edits = base?.captions.edits ?? [];
  const derived = derive(kept, ctx.sources, keywords, fixes, edits);
  // ảnh tĩnh không có gì để "cắt" -> không liệt kê vào danh sách đoạn đã cắt
  const imageIds = new Set(ctx.sources.filter((x) => x.image).map((x) => x.id));
  const removed = derived.removed.filter((r) => !imageIds.has(r.sourceId));
  let words = montage ? [] : derived.words;
  const second = montage ? [] : deriveSecond(plan.subtitles2, kept, ctx.sources);
  const captionsOn = plan.caption.enabled && !montage;
  // lời nói khác ngôn ngữ video (vd tiệm nói tiếng Việt, khách Mỹ): phụ đề CHÍNH = bản dịch, không hiện lời gốc
  const spoken = montage ? null : needsTranslation(ctx);
  if (spoken && captionsOn) {
    if (!second.length) return { ok: false, issues: [`LỜI NÓI là ${spoken === "vi" ? "tiếng Việt" : "tiếng Anh"} nhưng chữ trên video phải là ${ctx.language === "en" ? "ENGLISH" : "tiếng Việt"}: subtitles2 BẮT BUỘC chứa bản dịch ${ctx.language === "en" ? "English" : "tiếng Việt"} của TOÀN BỘ các câu trong các đoạn giữ (hệ thống dùng làm phụ đề chính); keywords lấy từ bản dịch.`] };
    // chữ nhân viên đã sửa tay (theo mốc) vẫn được giữ qua các lần dựng lại
    const editMap = new Map(edits.map((e) => [`${e.sourceId}:${e.startMs}`, e.text.trim()] as const));
    // DỊCH THEO TỪNG FOOTAGE: chỉ footage nói KHÁC ngôn ngữ video mới dùng bản dịch; footage nói đúng ngôn ngữ giữ lời gốc
    // (trước đây 1 clip tiếng Anh làm cả video tiếng Việt mất phụ đề lời gốc)
    const foreign = new Set(ctx.sources.filter((x) => { const l = spokenLang(x.words); return l !== null && l !== ctx.language; }).map((x) => x.id));
    const translated = wordsFromLines(second.filter((l) => foreign.has(l.sourceId)), kept).flatMap((w) => {
      const m = editMap.get(`${w.sourceId}:${w.startMs}`);
      return m === undefined ? [w] : m ? [{ ...w, text: m.slice(0, 80) }] : [];
    });
    const native = derived.words.filter((w) => !foreign.has(w.sourceId));
    // xếp lại theo đúng thứ tự trên video xuất ra (thứ tự các đoạn giữ, rồi theo mốc)
    const order = (w: CaptionWord) => kept.findIndex((k) => k.sourceId === w.sourceId && w.startMs >= k.inMs - TIME_TOLERANCE_MS && w.startMs < k.outMs);
    words = [...native, ...translated].sort((x, y) => order(x) - order(y) || x.startMs - y.startMs);
    markKeywords(words, keywords);
  }
  // cụm chữ đặt trên ảnh tĩnh đã bị dời -> dời theo (mỗi lần dùng ảnh nhận 1 cụm trước, rồi mới tới cụm tiếp)
  // lớp phủ (cụm chữ / sticker / hạt) đặt trên ảnh tĩnh đã bị dời -> dời theo (mỗi lần dùng ảnh nhận lớp phủ của nó trước)
  const remap = <T extends { source: number; startMs: number; endMs: number }>(list: T[]): T[] => {
    if (!shifts.length) return list;
    shifts.forEach((x) => (x.used = false));
    return list.map((c) => {
      const src = ctx.sources[c.source];
      const hit = (free: boolean) => shifts.find((x) => x.sourceId === src?.id && (!free || !x.used) && c.startMs >= x.aiIn - TIME_TOLERANCE_MS && c.startMs < x.aiOut);
      const sh = hit(true) ?? hit(false);
      if (!sh) return c;
      sh.used = true;
      return { ...c, startMs: Math.max(0, c.startMs + sh.delta), endMs: Math.max(0, c.endMs + sh.delta) };
    });
  };
  const planCallouts = remap(plan.callouts);
  const callouts = deriveCallouts(planCallouts, kept, ctx.sources, montage);
  const stickers = deriveStickers(remap(plan.stickers), kept, ctx.sources);
  const particles = deriveParticles(remap(plan.particles), kept, ctx.sources);
  const enhance = enhanceOf(plan.enhance);

  const speechMs = kept.reduce((n, k) => n + Math.max(0, k.outMs - k.inMs), 0);
  const ctaEnabled = plan.cta.enabled;
  const ctaMs = Math.round(clamp(plan.cta.durationMs, 1500, 8000));
  const totalMs = speechMs + (ctaEnabled ? ctaMs : 0);

  // màn kêu gọi có hình: AI chỉ định footage, không thì lấy tiếp hình của đoạn cuối (hoặc cảnh minh hoạ cuối)
  const ctaLayout = plan.cta.layout ?? base?.cta.layout ?? "plain";
  let ctaVisual: { sourceId: string; inMs: number } | undefined;
  if (ctaEnabled && ctaLayout !== "plain") {
    const asked = plan.cta.visual !== undefined && plan.cta.visual >= 0 ? ctx.sources[plan.cta.visual] : undefined;
    const lastClip = scenes[scenes.length - 1]?.clips.slice(-1)[0];
    const lastSrc = lastClip ? ctx.sources.find((s) => s.id === (lastClip.visual?.sourceId ?? lastClip.sourceId)) : undefined;
    const v = asked && !asked.audioOnly ? asked : lastSrc && !lastSrc.audioOnly ? lastSrc : undefined;
    if (v) {
      const want = asked && !asked.audioOnly ? Math.round(plan.cta.visualStartMs ?? 0) : lastClip?.visual ? lastClip.visual.inMs + (lastClip.outMs - lastClip.inMs) : (lastClip?.outMs ?? 0);
      ctaVisual = { sourceId: v.id, inMs: Math.max(0, Math.min(want, v.durationMs - ctaMs)) };
    }
  }

  // âm lượng tiếng gốc theo kế hoạch của AI (AI làm theo yêu cầu "tắt / giảm tiếng gốc"); kế hoạch cũ không có trường này -> giữ như cũ
  const voiceVolume = Math.round(clamp(Number.isFinite(plan.voiceVolume) ? plan.voiceVolume : (base?.audio.voiceVolume ?? 1), 0, 1.5) * 100) / 100;
  let music: EditScript["audio"]["music"] = null;
  const musicId = plan.music.assetId.trim();
  if (musicId) {
    // AI bịa mã nhạc -> bỏ nhạc, báo trong ghi chú (không hỏng cả video)
    if (!ctx.library.music.has(musicId)) autoFixed.push("bỏ nhạc nền vì mã nhạc AI chọn không có trong thư viện — chọn nhạc ở Bàn trộn");
    else {
      const volume = clamp(plan.music.volume, 0, 1);
      const prev = base?.audio.music;
      // tiếng gốc đã tắt (hoặc rất nhỏ) -> nhạc là tiếng chính, KHÔNG nhỏ lại khi có lời
      const duck = voiceVolume < 0.15 ? volume : Math.min(volume, prev && prev.volume > 0 && prev.duckVolume < prev.volume ? clamp((prev.duckVolume / prev.volume) * volume, 0, 1) : volume * 0.3);
      music = { assetId: musicId, volume, duckVolume: Math.round(duck * 1000) / 1000, fadeInMs: prev?.fadeInMs ?? 400, fadeOutMs: prev?.fadeOutMs ?? 900 };
    }
  }
  const sfx: EditScript["audio"]["sfx"] = [];
  for (const x of plan.sfx.slice(0, 40)) {
    if (!ctx.library.sfx.has(x.assetId) && !builtinSfxName(x.assetId)) continue; // mã hiệu ứng không có -> bỏ qua
    else sfx.push({ assetId: x.assetId, atMs: Math.round(clamp(x.atMs, 0, Math.max(0, totalMs - 100))), volume: builtinSfxName(x.assetId) ? 0.6 : 0.8 });
  }
  if (issues.length) return { ok: false, issues };

  const firstSceneMs = scenes[0].clips.reduce((n, c) => n + Math.max(0, c.outMs - c.inMs), 0);
  const hookText = plan.hookText.trim().slice(0, 120);
  const style = base?.captions.style ?? { ...DEFAULT_CAPTION_STYLE, font: ctx.brand.font || DEFAULT_CAPTION_STYLE.font };

  const candidate = {
    meta: { schemaVersion: SCRIPT_VERSION, fps: AV_FPS, width: AV_SIZE[ctx.aspect ?? (base ? aspectOf(base.meta) : "9:16")].w as 1080 | 1920, height: AV_SIZE[ctx.aspect ?? (base ? aspectOf(base.meta) : "9:16")].h as 1080 | 1920, language: ctx.language, targetSec: Math.round(clamp(ctx.clean ? Math.min(900, ctx.targetSec) : ctx.targetSec, 5, 900)), title: plan.title.trim().slice(0, 200), ...(montage ? { montage: true } : {}), ...(ctx.clean || base?.meta.clean ? { clean: ctx.clean ?? base?.meta.clean, jumpZoom: true } : houseOn && ctx.house?.jumpZoom ? { jumpZoom: true } : base?.meta.jumpZoom ? { jumpZoom: true } : {}) },
    sources: ctx.sources.map((s) => ({ id: s.id, footageId: s.footageId, kind: "footage" as const, durationMs: Math.round(s.durationMs) })),
    scenes,
    removed,
    captions: {
      enabled: captionsOn,
      style: {
        ...style,
        preset: plan.caption.preset,
        position: plan.caption.position,
        sizeScale: clamp(plan.caption.sizeScale, 0.6, 1.8),
        uppercase: plan.caption.uppercase,
        maxWordsPerLine: Math.round(clamp(plan.caption.maxWordsPerLine, 1, 7)),
        // rt522: dựng lần đầu theo phụ đề của video mẫu (nhân viên vẫn đổi được sau)
        ...(houseOn && ctx.house ? {
          ...(ctx.house.caption ? { preset: ctx.house.caption } : {}),
          ...(ctx.house.position ? { position: ctx.house.position } : {}),
          ...(ctx.house.uppercase !== undefined ? { uppercase: ctx.house.uppercase } : {}),
          ...(ctx.house.font ? { font: HOUSE_FONT[ctx.house.font] } : {}),
          ...(ctx.house.color && HEX.test(ctx.house.color) ? { color: ctx.house.color } : {}),
          ...(ctx.house.highlight && HEX.test(ctx.house.highlight) ? { highlightColor: ctx.house.highlight } : {}),
        } : {}),
      },
      keywords,
      fixes,
      words,
      ...(edits.length ? { edits } : {}),
      ...(second.length ? { second } : {}),
      // phụ đề chính là bản dịch (giữ bản dịch ở "second" để sửa / dựng lại, nhưng không vẽ thêm dòng thứ hai)
      ...(spoken && captionsOn ? { translated: true } : {}),
    },
    audio: {
      voiceVolume,
      music,
      sfx,
      // nhịp nhạc đã đo giữ nguyên khi vẫn cùng bài nhạc
      ...(base?.audio.beats?.length && base.audio.music?.assetId === music?.assetId ? { beats: base.audio.beats, ...(base.audio.beatPulse ? { beatPulse: true } : {}) } : {}),
    },
    overlays: {
      logo: plan.logo.show && ctx.brand.logoRef ? { ref: ctx.brand.logoRef, position: plan.logo.position, scale: clamp(plan.logo.scale, 0.06, 0.5), opacity: base?.overlays.logo?.opacity ?? 0.95 } : null,
      hook: hookText ? { text: hookText, durationMs: Math.round(clamp(Math.min(3200, firstSceneMs), 800, 8000)) } : null,
    },
    cta: {
      enabled: ctaEnabled,
      headline: (plan.cta.headline.trim() || ctx.brand.cta).slice(0, 120),
      subline: plan.cta.subline.trim().slice(0, 160),
      phone: ctx.brand.phone.slice(0, 40),
      address: addressFor(ctx.brand.address, ctx.language).slice(0, 200),
      durationMs: ctaMs,
      ...(ctaLayout !== "plain" ? { layout: ctaLayout } : {}),
      ...(ctaVisual ? { visual: ctaVisual } : {}),
    },
    brand: { name: ctx.brand.name.slice(0, 120), primary: safeHex(ctx.brand.primary, "#1E77D8"), secondary: safeHex(ctx.brand.secondary, "#FDE047"), font: ctx.brand.font || DEFAULT_CAPTION_STYLE.font },
    ...(callouts.length ? { callouts } : {}),
    ...(lookOf(plan.look) ? { look: lookOf(plan.look) } : {}),
    ...(stickers.length ? { stickers } : {}),
    ...(particles.length ? { particles } : {}),
    ...(enhance ? { enhance } : {}),
    notes: [plan.notes.trim(), autoFixed.length ? `Hệ thống tự sửa: ${[...new Set(autoFixed)].join("; ")}.` : ""].filter(Boolean).join(" ").slice(0, 1200),
  };
  const parsed = parseEditScript(candidate);
  return parsed.ok ? { ok: true, script: parsed.script } : { ok: false, issues: parsed.issues };
}

/** Kịch bản đầy đủ -> kế hoạch gọn (đưa cho AI khi chat sửa). */
export function scriptToPlan(script: EditScript): AiPlan {
  const index = new Map(script.sources.map((s, i) => [s.id, i] as const));
  return {
    title: script.meta.title,
    hookText: script.overlays.hook?.text ?? "",
    scenes: script.scenes.map((sc) => ({ role: sc.role, label: sc.label, zoom: sc.zoom ?? 1, transition: sc.transition ?? "none", layout: sc.layout ?? "full", clips: sc.clips.map((c) => ({ source: index.get(c.sourceId) ?? 0, startMs: c.inMs, endMs: c.outMs, visual: c.visual ? (index.get(c.visual.sourceId) ?? -1) : -1, visualStartMs: c.visual?.inMs ?? 0 })) })),
    keywords: script.captions.keywords,
    captionFixes: script.captions.fixes,
    caption: {
      enabled: script.captions.enabled,
      preset: script.captions.style.preset,
      position: script.captions.style.position,
      sizeScale: script.captions.style.sizeScale,
      uppercase: script.captions.style.uppercase,
      maxWordsPerLine: script.captions.style.maxWordsPerLine,
    },
    music: { assetId: script.audio.music?.assetId ?? "", volume: script.audio.music?.volume ?? 0.6 },
    sfx: script.audio.sfx.map((x) => ({ assetId: x.assetId, atMs: x.atMs })),
    logo: { show: Boolean(script.overlays.logo), position: script.overlays.logo?.position ?? "tr", scale: script.overlays.logo?.scale ?? 0.16 },
    cta: { enabled: script.cta.enabled, headline: script.cta.headline, subline: script.cta.subline, durationMs: script.cta.durationMs, layout: script.cta.layout ?? "plain", visual: script.cta.visual ? (index.get(script.cta.visual.sourceId) ?? -1) : -1, visualStartMs: script.cta.visual?.inMs ?? 0 },
    callouts: (script.callouts ?? []).map((c) => ({ source: index.get(c.sourceId) ?? 0, startMs: c.startMs, endMs: c.endMs, kicker: c.kicker, main: c.main, sub: c.sub, style: c.style, position: c.position, behind: Boolean(c.behind) })),
    stickers: (script.stickers ?? []).map((x) => ({ source: index.get(x.sourceId) ?? 0, startMs: x.startMs, endMs: x.endMs, emoji: x.kind === "emoji" ? x.value : "", photo: x.kind === "photo" ? (index.get(x.value) ?? -1) : -1, icon: x.kind === "icon" ? x.value : "", label: x.label ?? "", x: x.x, y: x.y, size: x.size, anim: x.anim })),
    particles: (script.particles ?? []).map((x) => ({ source: index.get(x.sourceId) ?? 0, startMs: x.startMs, endMs: x.endMs, kind: x.kind })),
    enhance: { sharpen: script.enhance?.sharpen ?? 0, denoise: script.enhance?.denoise ?? 0, stabilize: Boolean(script.enhance?.stabilize), voice: Boolean(script.enhance?.voice), strong: Boolean(script.enhance?.strong) },
    subtitles2: (script.captions.second ?? []).map((l) => ({ source: index.get(l.sourceId) ?? 0, startMs: l.startMs, endMs: l.endMs, text: l.text })),
    montage: Boolean(script.meta.montage),
    dropRanges: [],
    voiceVolume: script.audio.voiceVolume,
    look: script.look ?? { preset: "none", brightness: 1, contrast: 1, saturation: 1 },
    notes: "",
  };
}

/** Chỉnh tay từ giao diện (nhạc, logo, kiểu phụ đề, màn kêu gọi…): gộp rồi kiểm tra lại toàn bộ schema. */
export type ScriptTweak = {
  captionStyle?: Partial<EditScript["captions"]["style"]>;
  captionsEnabled?: boolean;
  music?: EditScript["audio"]["music"];
  voiceVolume?: number;
  logo?: EditScript["overlays"]["logo"];
  hook?: EditScript["overlays"]["hook"];
  cta?: Partial<EditScript["cta"]>;
  title?: string;
  /** thay toàn bộ danh sách cụm từ khoá (sửa chữ / xoá cụm từ giao diện) */
  callouts?: Callout[];
  /** sửa chữ phụ đề: index = vị trí của từ trong captions.words; text rỗng = bỏ từ */
  wordEdits?: Array<{ index: number; text: string }>;
  /** bỏ toàn bộ dòng phụ đề ngôn ngữ thứ hai */
  clearSecond?: boolean;
  /** thứ tự cảnh mới (kéo thả trên dòng thời gian): đủ mã của mọi cảnh, mỗi mã 1 lần */
  sceneOrder?: string[];
  /** thay toàn bộ danh sách hiệu ứng âm thanh (kéo thả đổi thời điểm) */
  sfx?: EditScript["audio"]["sfx"];
  /** chỉnh màu toàn video; null = về màu gốc */
  look?: EditScript["look"] | null;
  /** làm nét / khử nhiễu / chống rung / làm trong giọng; null = tắt hết */
  enhance?: EditScript["enhance"] | null;
  /** thay toàn bộ danh sách sticker / hạt hiệu ứng (xoá từ giao diện) */
  stickers?: NonNullable<EditScript["stickers"]>;
  particles?: NonNullable<EditScript["particles"]>;
  /** mốc phách nhạc đã đo + bật / tắt hình đập theo nhạc */
  beats?: number[];
  beatPulse?: boolean;
};
export function applyTweak(script: EditScript, t: ScriptTweak): MaterializeResult {
  let words = script.captions.words;
  let edits = script.captions.edits ?? [];
  if (t.wordEdits?.length) {
    const map = new Map(t.wordEdits.map((e) => [e.index, e.text.trim().replace(/\s+/g, " ").slice(0, 80)] as const));
    const touched = script.captions.words.flatMap((w, i) => (map.has(i) ? [{ sourceId: w.sourceId, startMs: w.startMs, text: map.get(i) ?? "" }] : []));
    const key = (e: { sourceId: string; startMs: number }) => `${e.sourceId}:${e.startMs}`;
    const hit = new Set(touched.map(key));
    edits = [...edits.filter((e) => !hit.has(key(e))), ...touched].slice(-600);
    words = script.captions.words.flatMap((w, i) => {
      const text = map.get(i);
      return text === undefined ? [w] : text ? [{ ...w, text }] : [];
    });
  }
  let scenes = script.scenes;
  if (t.sceneOrder) {
    const byId = new Map(script.scenes.map((sc) => [sc.id, sc] as const));
    const picked = t.sceneOrder.map((id) => byId.get(id));
    if (picked.length !== script.scenes.length || new Set(t.sceneOrder).size !== picked.length || picked.some((sc) => !sc)) return { ok: false, issues: ["Thứ tự cảnh không hợp lệ — tải lại trang rồi thử lại."] };
    // cảnh đứng đầu luôn cắt thẳng (không có hiệu ứng vào cảnh)
    scenes = (picked as EditScript["scenes"]).map((sc, i) => {
      if (i > 0 || !sc.transition) return sc;
      const { transition: _drop, ...rest } = sc;
      void _drop;
      return rest;
    });
  }
  const mu = t.music !== undefined ? t.music : script.audio.music;
  const { second: prevSecond, edits: _prevEdits, ...captionRest } = script.captions;
  void _prevEdits;
  const next = {
    ...script,
    scenes,
    meta: { ...script.meta, ...(t.title !== undefined ? { title: t.title } : {}) },
    captions: {
      ...captionRest,
      ...(t.captionsEnabled !== undefined ? { enabled: t.captionsEnabled } : {}),
      style: { ...script.captions.style, ...(t.captionStyle ?? {}) },
      words,
      ...(edits.length ? { edits } : {}),
      ...(prevSecond && !t.clearSecond ? { second: prevSecond } : {}),
    },
    audio: {
      ...script.audio,
      ...(t.music !== undefined ? { music: t.music } : {}),
      // tắt tiếng gốc bằng tay -> nhạc không nhỏ lại khi có lời nữa
      ...(t.voiceVolume !== undefined && t.voiceVolume < 0.15 && mu ? { music: { ...mu, duckVolume: mu.volume } } : {}),
      ...(t.voiceVolume !== undefined ? { voiceVolume: t.voiceVolume } : {}),
      ...(t.sfx !== undefined ? { sfx: t.sfx } : {}),
      ...(t.beats !== undefined ? { beats: t.beats.map((x) => Math.max(0, Math.round(x))).slice(0, 800) } : {}),
      ...(t.beatPulse !== undefined ? { beatPulse: t.beatPulse } : {}),
    },
    overlays: { ...script.overlays, ...(t.logo !== undefined ? { logo: t.logo } : {}), ...(t.hook !== undefined ? { hook: t.hook } : {}) },
    cta: { ...script.cta, ...(t.cta ?? {}) },
    ...(t.callouts !== undefined ? { callouts: t.callouts } : {}),
    ...(t.look !== undefined ? { look: t.look ?? undefined } : {}),
    ...(t.enhance !== undefined ? { enhance: t.enhance ?? undefined } : {}),
    ...(t.stickers !== undefined ? { stickers: t.stickers } : {}),
    ...(t.particles !== undefined ? { particles: t.particles } : {}),
    notes: "",
  };
  const parsed = parseEditScript(next);
  return parsed.ok ? { ok: true, script: parsed.script } : { ok: false, issues: parsed.issues };
}
