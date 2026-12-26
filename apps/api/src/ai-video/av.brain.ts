import { randomUUID } from 'crypto';
import { browserHeaders } from '../common/browser-headers';

/**
 * Ngọc's memory of ONE salon (rt340) — ported from the agency tool's "bộ não
 * theo khách". What the AI must remember every time it cuts a video for this
 * salon: names and services spelled right, the owner's standing rules, style
 * recipes learned from sample videos, a house style so this salon's videos do
 * not look like the shop next door's, and what it learned from approved videos.
 *
 * Kept in the salon's own settings row (settings.key = 'ai_video_brain',
 * fenced by tenantId) — never shared, never read across salons.
 */

export const BRAIN_KEY = 'ai_video_brain';
/**
 * rt518 — the house style in numbers, so the AUTOMATIC posts (photo designs
 * and reels, ../content/autopilot) follow this salon's samples too, not only
 * the AI video editor. Each sample carries what it showed; newer samples win.
 */
export type StyleKnobs = {
  layout?: 'card' | 'scrim' | 'band' | 'editorial';
  type?: 'modern' | 'editorial' | 'friendly' | 'clinical';
  transition?: 'fade' | 'slide' | 'zoom';
  pace?: 'slow' | 'medium' | 'fast';
  mood?: 'soft' | 'calm' | 'warm' | 'upbeat' | 'elegant';
  accent?: string;
  fx?: Array<'sparkle' | 'grain' | 'scribble'>;
  /** rt688: which of the designers' compositions a photo post should wear first (design-style Compose) */
  compose?: (typeof HOUSE_COMPOSES)[number];
  /** how the captions are written: tone, length, emoji — one short line */
  voice?: string;
  /** rt522: how a sample VIDEO is cut and captioned — applied by the AI video editor on the first build */
  video?: HouseVideo;
};
/** rt688: the compositions the photo designer can draw (the same names as content/design-style Compose). */
export const HOUSE_COMPOSES = ['poster', 'grid', 'ticket', 'label', 'swatch', 'ritual', 'smile', 'tag'] as const;
/** rt688: a hint the team gave while asking for a design again is filed under this title, so it can be told from a taught sample. */
export const HINT_TITLE = 'Gợi ý thiết kế';
export const HOUSE_CAPTIONS = ['bold_pop', 'karaoke', 'clean', 'pill', 'highlight'] as const;
export const HOUSE_TRANSITIONS = ['none', 'fade', 'flash', 'punch', 'slide', 'zoom', 'whip', 'glitch', 'shake', 'light', 'spin', 'blur', 'burn', 'bounce', 'rgb'] as const;
export type HouseVideo = {
  caption?: (typeof HOUSE_CAPTIONS)[number];
  position?: 'bottom' | 'middle' | 'top';
  uppercase?: boolean;
  /** the three faces the renderer draws: clean sans, tall condensed display, handwritten */
  font?: 'sans' | 'display' | 'hand';
  color?: string;
  highlight?: string;
  transitions?: Array<(typeof HOUSE_TRANSITIONS)[number]>;
  /** zoom in a little at every cut (jump-cut look) */
  jumpZoom?: boolean;
  /** rt523: the sample puts the picture in a framed card on a light board, captions in a black band below */
  board?: boolean;
};
export type AvBrainSample = { id: string; title: string; recipe: string; createdAt: string; kind?: 'video' | 'photo' | 'link' | 'text'; source?: string; knobs?: StyleKnobs };
export type AvBrain = { terms: string[]; notes: string[]; samples: AvBrainSample[]; signature: string; learned: string[] };
export const BRAIN_LIMITS = { terms: 80, termLen: 60, notes: 30, noteLen: 240, samples: 8, recipeLen: 1800, learned: 24, signatureLen: 400 } as const;

/** Starting house styles. A salon gets one picked from its own id, so neighbours rarely share one; the owner can rewrite it. */
export const SIGNATURES = [
  'Phụ đề hộp kem ở giữa, chữ thường; cụm từ khoá chữ hẹp viền đen và vàng nổi đặt ngang ngực; nhịp nhanh, cắt thẳng; hiệu ứng âm thanh tiết chế.',
  'Phụ đề chữ to viền đen ở dưới, VIẾT HOA; cụm từ khoá đỏ viền trắng và trắng đậm; chuyển cảnh giật phóng ở chỗ đổi ý; năng động, mạnh mẽ.',
  'Phụ đề karaoke ở dưới; cụm từ khoá vàng nổi đặt trên đầu; dùng thẻ giấy ghi chú cho ý chính; nhịp vừa, thân thiện.',
  'Phụ đề nền mờ ở dưới, chữ thường; cụm từ khoá trắng đậm ngang ngực, thưa (8-10 giây một cụm); ít hiệu ứng, chuyển cảnh mờ dần; sang trọng, chậm rãi.',
  'Phụ đề hộp kem ở trên; cụm từ khoá đỏ viền trắng và vàng nổi ngang ngực; chuyển cảnh loé sáng; có tiếng ting cho ưu đãi; trẻ trung, vui.',
  'Phụ đề chữ to viền đen ở giữa, chữ thường; cụm từ khoá chữ hẹp viền đen đặt dưới cằm; chuyển cảnh trượt; phóng gần xen kẽ mỗi cảnh; nhịp rất nhanh.',
  'Phụ đề hộp kem ở dưới; thẻ giấy ghi chú là điểm nhấn chính (2-3 thẻ), cụm từ khoá trắng đậm bổ trợ; nhịp vừa, kiểu chia sẻ kiến thức.',
  'Phụ đề karaoke ở giữa, VIẾT HOA; cụm từ khoá vàng nổi và đỏ viền trắng xen kẽ, dày (5 giây một cụm); giật phóng + tiếng bụp; kiểu bán hàng sôi nổi.',
] as const;

export const signatureFor = (tenantId: string) => SIGNATURES[Array.from(tenantId).reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7) % SIGNATURES.length];

const lines = (v: unknown, max: number, len: number): string[] =>
  Array.isArray(v) ? Array.from(new Set(v.filter((x): x is string => typeof x === 'string').map((x) => x.trim().replace(/\s+/g, ' ').slice(0, len)).filter(Boolean))).slice(0, max) : [];

export function readBrain(raw: unknown): AvBrain {
  const j = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const samples = (Array.isArray(j.samples) ? j.samples : [])
    .map((s): AvBrainSample | null => {
      const o = (s ?? {}) as Record<string, unknown>;
      return typeof o.id === 'string' && typeof o.recipe === 'string' && o.recipe.trim()
        ? {
          id: o.id, title: String(o.title ?? '').slice(0, 120), recipe: o.recipe.slice(0, BRAIN_LIMITS.recipeLen), createdAt: String(o.createdAt ?? ''),
          ...(o.kind === 'photo' || o.kind === 'link' || o.kind === 'video' || o.kind === 'text' ? { kind: o.kind } : {}),
          ...(typeof o.source === 'string' && /^https:\/\//.test(o.source) ? { source: o.source.slice(0, 400) } : {}),
          ...(o.knobs ? { knobs: cleanKnobs(o.knobs) } : {}),
        }
        : null;
    })
    .filter((s): s is AvBrainSample => s !== null)
    .slice(0, BRAIN_LIMITS.samples);
  return {
    terms: lines(j.terms, BRAIN_LIMITS.terms, BRAIN_LIMITS.termLen),
    notes: lines(j.notes, BRAIN_LIMITS.notes, BRAIN_LIMITS.noteLen),
    samples,
    signature: typeof j.signature === 'string' ? j.signature.trim().slice(0, BRAIN_LIMITS.signatureLen) : '',
    learned: lines(j.learned, BRAIN_LIMITS.learned, BRAIN_LIMITS.noteLen),
  };
}

export type BrainPatch = { terms?: string[]; notes?: string[]; removeSampleId?: string; addSample?: AvBrainSample; signature?: string; learned?: string[]; addLearned?: string[] };

export function patchBrain(cur: AvBrain, patch: BrainPatch): AvBrain {
  return {
    terms: patch.terms ? lines(patch.terms, BRAIN_LIMITS.terms, BRAIN_LIMITS.termLen) : cur.terms,
    notes: patch.notes ? lines(patch.notes, BRAIN_LIMITS.notes, BRAIN_LIMITS.noteLen) : cur.notes,
    samples: [...(patch.addSample ? [patch.addSample] : []), ...cur.samples.filter((s) => s.id !== patch.removeSampleId)].slice(0, BRAIN_LIMITS.samples),
    signature: patch.signature !== undefined ? patch.signature.trim().slice(0, BRAIN_LIMITS.signatureLen) : cur.signature,
    // newest first; when full, the oldest falls off
    learned: lines([...(patch.addLearned ?? []), ...(patch.learned ?? cur.learned)], BRAIN_LIMITS.learned, BRAIN_LIMITS.noteLen),
  };
}

/** What goes into every request to the AI. Empty when there is nothing yet. */
export function brainPrompt(b: AvBrain): string {
  const parts: string[] = [];
  if (b.signature) parts.push(`PHONG CÁCH RIÊNG CỦA TIỆM NÀY (giữ nhất quán giữa các video của tiệm, để không giống tiệm khác — coi như yêu cầu nêu rõ kiểu):\n${b.signature}`);
  if (b.learned.length) parts.push(`ĐIỀU ĐÃ GHI NHẬN TỪ CÁC VIDEO TRƯỚC CỦA TIỆM (ưu tiên làm theo):\n${b.learned.map((t) => `- ${t}`).join('\n')}`);
  if (b.terms.length) parts.push(`TỪ ĐIỂN RIÊNG (cách viết đúng của tên riêng / tên dịch vụ):\n${b.terms.map((t) => `- ${t}`).join('\n')}`);
  if (b.notes.length) parts.push(`GHI NHỚ CỦA TIỆM (bắt buộc tuân theo):\n${b.notes.map((t) => `- ${t}`).join('\n')}`);
  if (b.samples.length) parts.push(`CÔNG THỨC TỪ VIDEO MẪU CỦA TIỆM — BẮT BUỘC làm theo, thay cho mặc định của mẫu dựng (kiểu phụ đề, vị trí, chữ hoa, chuyển cảnh, nhịp cắt); chỉ bắt chước phong cách, không chép nội dung:\n${b.samples.map((s) => `• ${s.title || 'Video mẫu'}: ${s.recipe}`).join('\n')}`);
  return parts.join('\n\n');
}

/** A standing instruction in chat ("lần sau…", "luôn…", "đừng bao giờ…") is remembered at once. */
const STANDING = /(lần sau|từ nay|từ giờ|luôn luôn|\bluôn\b|đừng bao giờ|không bao giờ|mặc định|video nào cũng|các video sau|from now on|always|never|next time)/i;
export const standingNote = (message: string): string | null => (STANDING.test(message) ? message.trim().replace(/\s+/g, ' ').slice(0, BRAIN_LIMITS.noteLen) : null);

type FetchFn = typeof fetch;

export const LEARN_SYSTEM = `Bạn là biên tập viên dựng video ngắn 9:16. Bạn nhận các khung hình chụp cách đều từ MỘT video mẫu (theo thứ tự thời gian) và phải rút ra "công thức dựng" để một AI khác bắt chước phong cách đó.
AI kia chỉ có các công cụ sau: cắt lời; bố cục cảnh (người nói toàn khung / cảnh minh hoạ + người nói trong vòng tròn / BẢNG TRẮNG: hình trong khung ảnh viền đen trên nền sáng + phụ đề IN HOA ở dải đen dưới); phụ đề (hộp kem gõ kiểu máy chữ / chữ to viền đen / karaoke / nền mờ; vị trí trên - giữa - dưới); cụm từ khoá 3 tầng (nhãn nhỏ + chữ to + dòng viết tay; kiểu chữ to: viền đen, trắng đậm, vàng nổi, đỏ viền trắng; vị trí ngang ngực / dưới cằm / trên đầu); phóng gần theo cảnh; chuyển cảnh (cắt thẳng, giật phóng, loé sáng, trượt, mờ dần); hiệu ứng âm thanh ngắn; nhạc nền; màn kêu gọi cuối.
Viết công thức bằng tiếng Việt, tối đa 1200 ký tự, dạng các ý ngắn cách nhau bằng dấu chấm phẩy, gồm: kiểu phụ đề và vị trí; có dùng cụm từ khoá lớn không, mật độ (mấy giây một cụm), kiểu chữ và màu chủ đạo, vị trí hay dùng; chữ hoa hay thường; nhịp đổi khung hình / phóng gần; có màn mở đầu và màn kết thế nào; cảm giác chung (trẻ trung, sang, nghiêm túc…). Chỉ mô tả điều THẤY được trong khung hình; không đoán nội dung lời nói; hiệu ứng nào nằm ngoài bộ công cụ thì ghi "ngoài khả năng: …" ở cuối. Chỉ trả về công thức, không mở đầu, không giải thích.`;

/** The AI looks at frames of a sample video → a style recipe. frames = base64 JPEG without the data: prefix. */
export async function learnFromFrames(
  model: string, title: string, note: string, frames: Array<string | { data: string; type: string }>, fetchFn: FetchFn = fetch, env: Record<string, string | undefined> = process.env,
  opts: { kind?: 'video' | 'photo' | 'link' | 'text'; source?: string } = {},
): Promise<{ sample: AvBrainSample; tokensIn: number; tokensOut: number; model: string }> {
  const apiKey = String(env.ANTHROPIC_API_KEY ?? '').trim();
  if (!apiKey) throw new Error('Máy chủ chưa có khoá AI — báo Lumio.');
  const kind = opts.kind ?? 'video';
  const content: Array<Record<string, unknown>> = frames.map((f) => ({ type: 'image', source: { type: 'base64', media_type: typeof f === 'string' ? 'image/jpeg' : f.type, data: typeof f === 'string' ? f : f.data } }));
  const what = kind === 'text' ? 'một gợi ý bằng chữ của nhân viên thiết kế' : kind === 'photo' ? `${frames.length} ảnh mẫu` : kind === 'link' ? `ảnh bìa của bài mẫu (link)` : `${frames.length} khung hình của video mẫu`;
  content.push({ type: 'text', text: `Đây là ${what} "${title || 'không tên'}".${note ? ` Ghi chú: ${note}` : ''}\nHãy viết công thức.` });
  const system = (kind === 'text' ? LEARN_TEXT_SYSTEM : kind === 'photo' ? LEARN_PHOTO_SYSTEM : LEARN_SYSTEM) + KNOBS_ASK;
  const res = await fetchFn('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    signal: AbortSignal.timeout(110_000),
    headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model, max_tokens: 1800, system, messages: [{ role: 'user', content }] }),
  }).catch((e) => {
    throw new Error(e instanceof Error && /abort|timeout/i.test(e.name + e.message) ? 'AI phân tích quá lâu — thử lại với mẫu ngắn hơn.' : 'Không gọi được AI — thử lại sau.');
  });
  const j = (await res.json().catch(() => ({}))) as { content?: Array<{ type?: string; text?: string }>; usage?: { input_tokens?: number; output_tokens?: number }; model?: string; error?: { message?: string } };
  if (!res.ok) throw new Error(`AI không phân tích được mẫu: ${j.error?.message || `HTTP ${res.status}`}`);
  const raw = (j.content ?? []).filter((c) => c.type === 'text' && typeof c.text === 'string').map((c) => c.text as string).join('').trim();
  const { recipe: text, knobs } = splitRecipe(raw);
  const recipe = text.slice(0, BRAIN_LIMITS.recipeLen);
  if (recipe.length < 40) throw new Error('AI không rút ra được công thức từ mẫu này — thử mẫu khác hoặc ghi chú rõ hơn.');
  return {
    sample: { id: randomUUID(), title: title.trim().slice(0, 120), recipe, createdAt: new Date().toISOString(), kind, ...(opts.source ? { source: opts.source } : {}), knobs },
    tokensIn: j.usage?.input_tokens ?? 0, tokensOut: j.usage?.output_tokens ?? 0, model: j.model || model,
  };
}

const REFLECT_SYSTEM = `Bạn giúp ghi nhớ sở thích dựng video của MỘT tiệm. Bạn nhận: các yêu cầu sửa chủ tiệm đã gõ cho 1 video vừa được duyệt, tóm tắt bản cuối cùng, và những điều đã ghi nhớ trước đó.
Hãy rút ra tối đa 3 điều MỚI, bền vững, áp dụng được cho các video SAU của tiệm này (kiểu chữ, vị trí, màu, nhịp, độ dài, cách kêu gọi, điều tiệm không thích…). Bỏ qua yêu cầu chỉ đúng cho riêng video này (cắt giây X, sửa một chữ cụ thể) và điều đã có trong phần đã ghi nhớ.
Mỗi điều 1 dòng tiếng Việt, tối đa 160 ký tự, viết như một quy tắc. Không có gì đáng ghi thì trả đúng chữ KHONG. Không đánh số, không giải thích.`;

/** After a video is approved: what the edit requests teach for next time. Null on any failure — it never blocks anything. */
export async function reflect(model: string, brain: AvBrain, requests: string[], finalSummary: string, fetchFn: FetchFn = fetch, env: Record<string, string | undefined> = process.env): Promise<{ added: string[]; tokensIn: number; tokensOut: number; model: string } | null> {
  if (!requests.length) return null;
  const apiKey = String(env.ANTHROPIC_API_KEY ?? '').trim();
  if (!apiKey) return null;
  const user = `YÊU CẦU SỬA CỦA CHỦ TIỆM (theo thứ tự):\n${requests.slice(-20).map((r) => `- ${r.slice(0, 300)}`).join('\n')}\n\nBẢN CUỐI ĐƯỢC DUYỆT: ${finalSummary}\n\nĐÃ GHI NHỚ TRƯỚC ĐÓ:\n${[...brain.notes, ...brain.learned].map((t) => `- ${t}`).join('\n') || '(chưa có)'}`;
  try {
    const res = await fetchFn('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal: AbortSignal.timeout(40_000),
      headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model, max_tokens: 500, system: REFLECT_SYSTEM, messages: [{ role: 'user', content: user }] }),
    });
    const j = (await res.json().catch(() => ({}))) as { content?: Array<{ type?: string; text?: string }>; usage?: { input_tokens?: number; output_tokens?: number }; model?: string };
    if (!res.ok) return null;
    const text = (j.content ?? []).map((c) => (c.type === 'text' && typeof c.text === 'string' ? c.text : '')).join('');
    const added = text.split('\n').map((l) => l.replace(/^[-•*\d.\s]+/, '').trim()).filter((l) => l.length >= 8 && !/^KHONG$/i.test(l)).slice(0, 3);
    return { added, tokensIn: j.usage?.input_tokens ?? 0, tokensOut: j.usage?.output_tokens ?? 0, model: j.model || model };
  } catch {
    return null;
  }
}


// ------------------------------------------------------------------ rt518

const ONE = <T extends string>(v: unknown, list: readonly T[]): T | undefined => (list as readonly string[]).includes(String(v)) ? (v as T) : undefined;

/** Only values the designers know; anything else is dropped. */
export function cleanKnobs(raw: unknown): StyleKnobs {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: StyleKnobs = {};
  const layout = ONE(r.layout, ['card', 'scrim', 'band', 'editorial'] as const); if (layout) out.layout = layout;
  const type = ONE(r.type, ['modern', 'editorial', 'friendly', 'clinical'] as const); if (type) out.type = type;
  const transition = ONE(r.transition, ['fade', 'slide', 'zoom'] as const); if (transition) out.transition = transition;
  const pace = ONE(r.pace, ['slow', 'medium', 'fast'] as const); if (pace) out.pace = pace;
  const mood = ONE(r.mood, ['soft', 'calm', 'warm', 'upbeat', 'elegant'] as const); if (mood) out.mood = mood;
  if (typeof r.accent === 'string' && /^#[0-9a-f]{6}$/i.test(r.accent.trim())) out.accent = r.accent.trim().toUpperCase();
  if (Array.isArray(r.fx)) {
    const fx = [...new Set(r.fx.map((x) => ONE(x, ['sparkle', 'grain', 'scribble'] as const)).filter((x): x is 'sparkle' | 'grain' | 'scribble' => !!x))];
    out.fx = fx;
  }
  const compose = ONE(r.compose, HOUSE_COMPOSES); if (compose) out.compose = compose;
  if (typeof r.voice === 'string' && r.voice.trim()) out.voice = r.voice.trim().replace(/\s+/g, ' ').slice(0, 200);
  const video = cleanHouseVideo(r.video);
  if (video) out.video = video;
  return out;
}

/** rt522: the video part of a sample's knobs, values the renderer knows only. */
export function cleanHouseVideo(raw: unknown): HouseVideo | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const out: HouseVideo = {};
  const cap = ONE(r.caption, HOUSE_CAPTIONS); if (cap) out.caption = cap;
  const pos = ONE(r.position, ['bottom', 'middle', 'top'] as const); if (pos) out.position = pos;
  if (typeof r.uppercase === 'boolean') out.uppercase = r.uppercase;
  const font = ONE(r.font, ['sans', 'display', 'hand'] as const); if (font) out.font = font;
  const hex = (v: unknown) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim().toUpperCase() : undefined);
  const color = hex(r.color); if (color) out.color = color;
  const hi = hex(r.highlight); if (hi) out.highlight = hi;
  if (Array.isArray(r.transitions)) {
    const t = [...new Set(r.transitions.map((x) => ONE(x, HOUSE_TRANSITIONS)).filter((x): x is (typeof HOUSE_TRANSITIONS)[number] => !!x))].slice(0, 6);
    if (t.length) out.transitions = t;
  }
  if (typeof r.jumpZoom === 'boolean') out.jumpZoom = r.jumpZoom;
  if (typeof r.board === 'boolean') out.board = r.board;
  return Object.keys(out).length ? out : undefined;
}

/** The salon's style in numbers: oldest sample first, so the newest wins key by key. */
export function brainKnobs(b: AvBrain): StyleKnobs {
  const out: StyleKnobs = {};
  for (const s of [...b.samples].reverse()) Object.assign(out, s.knobs ?? {});
  return out;
}

/**
 * The AI's answer: the recipe text, then one line "KNOBS: {json}". The line is
 * taken off the recipe the owner reads and kept as numbers for the designers.
 */
export function splitRecipe(text: string): { recipe: string; knobs: StyleKnobs } {
  const m = text.match(/\n?\s*KNOBS\s*:\s*(\{[\s\S]*\})\s*$/);
  if (!m) return { recipe: text.trim(), knobs: {} };
  let knobs: StyleKnobs = {};
  try { knobs = cleanKnobs(JSON.parse(m[1])); } catch { knobs = {}; }
  return { recipe: text.slice(0, m.index).trim(), knobs };
}

export const KNOBS_ASK = `\nCuối cùng, thêm MỘT dòng riêng bắt đầu bằng "KNOBS:" rồi một JSON (không giải thích) mô tả phong cách cho máy thiết kế ảnh và video tự động: {"layout": "card"|"scrim"|"band"|"editorial", "type": "modern"|"editorial"|"friendly"|"clinical", "transition": "fade"|"slide"|"zoom", "pace": "slow"|"medium"|"fast", "mood": "soft"|"calm"|"warm"|"upbeat"|"elegant", "accent": "#RRGGBB" (màu nhấn chủ đạo thấy được), "fx": mảng gồm "sparkle"/"grain"/"scribble" nếu thấy, "compose": bố cục ảnh gần nhất trong "poster" (ảnh tràn khung, chữ rất lớn) | "grid" (ghép 2–4 ảnh) | "ticket" (phiếu, hoá đơn) | "label" (nhãn tròn) | "swatch" (bảng màu, ô mẫu) | "ritual" (ảnh cắt dải lệch, chữ thanh) | "smile" (số lớn, chữ cong) | "tag" (thẻ treo, khung vòm), "voice": một câu tiếng Việt ngắn tả giọng chữ (trang trọng/thân mật, ngắn/dài, có emoji không)}. Bỏ khoá nào không thấy rõ.\nVới VIDEO mẫu, thêm vào JSON khoá "video": {"caption": "bold_pop"|"karaoke"|"clean"|"pill"|"highlight", "position": "bottom"|"middle"|"top", "uppercase": true|false, "font": "sans"|"display"|"hand", "color": "#RRGGBB" (màu chữ phụ đề), "highlight": "#RRGGBB" (màu từ nhấn), "transitions": [tối đa 4 trong "none","fade","flash","punch","slide","zoom","whip","glitch","shake","light","spin","blur","burn","bounce","rgb" — kiểu chuyển cảnh mẫu dùng; "none" nếu cắt thẳng], "jumpZoom": true|false (phóng nhẹ ở mỗi chỗ cắt), "board": true|false (có cảnh hình nằm trong KHUNG ẢNH trên nền trắng/sáng và phụ đề ở DẢI ĐEN riêng phía dưới, xen với cảnh người nói toàn khung)}. pill = hộp bo tròn chữ nhỏ; bold_pop = chữ to viền đen; karaoke = tô từ đang nói; highlight = khung màu trượt theo từ; clean = chữ gọn không viền. display = chữ cao hẹp kiểu Anton; hand = chữ viết tay; sans = chữ hiện đại thường.`;

/** rt688: a hint in words only — what the team wants the designs of this shop to look like from now on. */
export const LEARN_TEXT_SYSTEM = `Bạn là nhà thiết kế bài đăng mạng xã hội. Bạn nhận MỘT GỢI Ý BẰNG CHỮ của nhân viên về cách thiết kế ảnh và video cho một tiệm. Viết lại thành "công thức thiết kế" ngắn, bằng tiếng Việt, tối đa 600 ký tự, các ý cách nhau bằng dấu chấm phẩy: bố cục, vị trí và kiểu chữ, màu, nhịp và chuyển cảnh của video, cảm xúc. Chỉ ghi điều gợi ý thật sự nói; không tự thêm điều không có.`;

export const LEARN_PHOTO_SYSTEM = `Bạn là nhà thiết kế bài đăng mạng xã hội. Bạn nhận 1–6 ẢNH MẪU (bài đăng đã thiết kế, ảnh bìa, poster) mà một tiệm muốn bài của mình giống theo. Rút ra "công thức thiết kế" để máy thiết kế bắt chước phong cách, KHÔNG chép nội dung, logo hay chữ của người khác.
Viết bằng tiếng Việt, tối đa 1000 ký tự, các ý ngắn cách nhau bằng dấu chấm phẩy: bố cục (chữ trên ảnh, khung thẻ, dải màu, kiểu tạp chí); vị trí chữ; kiểu chữ (hiện đại, có chân, tròn thân thiện, gọn gàng y tế); chữ hoa hay thường; lượng chữ (không chữ / 2–5 chữ / câu dài); màu chủ đạo và màu nhấn; độ sáng (sáng, tối, tương phản); chi tiết trang trí (lấp lánh, hạt phim, nét vẽ tay); cảm giác chung. Chỉ mô tả điều THẤY được. Chỉ trả về công thức.`;

const LINK_HOSTS = /(^|\.)(tiktok\.com|youtube\.com|youtu\.be|instagram\.com|facebook\.com|fb\.watch|pinterest\.com|pin\.it|canva\.com|behance\.net|dribbble\.com)$/i;

/** A link a person pasted as a style sample: only well-known social and design sites, https only. */
export function sampleLinkOk(raw: string): URL | null {
  try {
    const u = new URL(String(raw ?? '').trim());
    if (u.protocol !== 'https:') return null;
    if (!LINK_HOSTS.test(u.hostname)) return null;
    return u;
  } catch { return null; }
}

/** A picture URL the server may download: https, a public host name (no IP literal, no localhost). */
export function publicImageUrl(raw: string): string | null {
  try {
    const u = new URL(String(raw ?? '').replace(/&amp;/g, '&').trim());
    if (u.protocol !== 'https:') return null;
    const h = u.hostname.toLowerCase();
    if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') || /^[\d.]+$/.test(h) || h.includes(':') || !h.includes('.')) return null;
    return u.toString();
  } catch { return null; }
}

/** From a pasted link: its cover picture and title (oEmbed where the site has one, else the page's og: tags). */
export async function linkPreview(link: URL, fetchFn: FetchFn = fetch): Promise<{ image: string | null; title: string }> {
  const host = link.hostname.toLowerCase();
  const oembed = /tiktok\.com$/.test(host) ? `https://www.tiktok.com/oembed?url=${encodeURIComponent(link.toString())}`
    : /(youtube\.com|youtu\.be)$/.test(host) ? `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(link.toString())}`
    : null;
  if (oembed) {
    const r = await fetchFn(oembed, { signal: AbortSignal.timeout(12_000) }).catch(() => null);
    const j = r && r.ok ? (await r.json().catch(() => null)) as { thumbnail_url?: string; title?: string } | null : null;
    if (j?.thumbnail_url) return { image: publicImageUrl(j.thumbnail_url), title: String(j.title ?? '').slice(0, 120) };
  }
  const r = await fetchFn(link.toString(), { signal: AbortSignal.timeout(12_000), headers: browserHeaders(), redirect: 'follow' }).catch(() => null);
  const html = r && r.ok ? (await r.text().catch(() => '')).slice(0, 400_000) : '';
  const meta = (prop: string) => html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*content=["']([^"']+)["']`, 'i'))?.[1]
    ?? html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${prop}["']`, 'i'))?.[1] ?? '';
  return { image: publicImageUrl(meta('og:image')), title: meta('og:title').slice(0, 120) };
}

/** Downloads one picture (≤ 6 MB, image/*) as base64 for the AI. */
export async function imageAsBase64(url: string, fetchFn: FetchFn = fetch): Promise<{ data: string; type: string } | null> {
  const ok = publicImageUrl(url);
  if (!ok) return null;
  const r = await fetchFn(ok, { signal: AbortSignal.timeout(15_000) }).catch(() => null);
  if (!r || !r.ok) return null;
  const type = String(r.headers.get('content-type') ?? '').split(';')[0].trim();
  if (!/^image\/(jpeg|png|webp|gif)$/.test(type)) return null;
  const buf = Buffer.from(await r.arrayBuffer());
  if (!buf.length || buf.length > 6 * 1024 * 1024) return null;
  return { data: buf.toString('base64'), type };
}
