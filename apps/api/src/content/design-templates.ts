/**
 * rt590 — KHO MẪU THIẾT KẾ THEO DỰ ÁN.
 *
 * "tất cả thiết kế và edit phải giống như 1 nhân viên thiết kế chuyên nghiệp
 * chứ không được đơn giản và basic như AI làm … mỗi dự án tạo cho nhân viên 1
 * kho template mẫu trước để họ chọn … hoặc họ đưa mẫu vào cho bạn lựa sau đó
 * bạn tự thiết kế theo chủ đề" (CEO, 24/12).
 *
 * The machine does not draw a design from nothing: it fills a template a real
 * designer made (a 1080×1350 picture from Canva / Photoshop) in the boxes the
 * team marked on it — the photo, the headline, a short line, the shop and its
 * booking link. Everything else on the template stays as the designer drew it.
 *
 * Two shelves: Lumio's library (platform, made by Lumio's designers, by trade)
 * and each salon's own (templates the salon sent). A salon uses only the
 * templates its team picked for it. Pure: shapes, cleaning, which template
 * fits a plan day, which three go to the team as options.
 */

export const LIBRARY_KEY = 'design_templates_library';
export const TENANT_KEY = 'design_templates';

/** The subject a template is drawn for — the plan's pillars, in the team's words. */
export const TEMPLATE_USES = ['offer', 'new', 'review', 'holiday', 'process', 'clean', 'intro', 'any'] as const;
export type TemplateUse = (typeof TEMPLATE_USES)[number];
export const USE_LABEL: Record<TemplateUse, string> = {
  offer: 'Ưu đãi', new: 'Mẫu mới / sản phẩm', review: 'Cảm nhận khách', holiday: 'Ngày lễ',
  process: 'Quy trình', clean: 'Vệ sinh', intro: 'Giới thiệu tiệm', any: 'Dùng chung',
};

export const SLOT_KINDS = ['photo', 'headline', 'sub', 'brand'] as const;
export type SlotKind = (typeof SLOT_KINDS)[number];

/** A box on the template, in fractions of the picture (0–1), so any export size works. */
export interface TemplateSlot {
  kind: SlotKind;
  x: number; y: number; w: number; h: number;
  /** text boxes: the designer's colour, face and alignment */
  color?: string; font?: 'sans' | 'serif'; align?: 'left' | 'center' | 'right'; weight?: number; upper?: boolean;
  /** photo box: rounded corners in fractions of its width (0 = square) */
  radius?: number;
}

export interface DesignTemplate {
  id: string; name: string; use: TemplateUse;
  /** the trade it was made for ('' = any trade) */
  trade: string;
  /** the designer's picture, 4:5 */
  image: string;
  slots: TemplateSlot[];
  source: 'lumio' | 'salon';
  by: string; at: string;
}

export interface TenantTemplates { picked: string[]; own: DesignTemplate[]; used: Record<string, number> }

const HTTPS = /^https:\/\/[^\s"'<>]+$/i;
const HEX = /^#[0-9a-f]{6}$/i;
const clamp01 = (n: unknown) => Math.max(0, Math.min(1, Number(n) || 0));
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

export function cleanSlot(raw: unknown): TemplateSlot | null {
  const s = (raw ?? {}) as Record<string, unknown>;
  if (!(SLOT_KINDS as readonly string[]).includes(String(s.kind))) return null;
  const x = clamp01(s.x), y = clamp01(s.y);
  const w = Math.min(1 - x, clamp01(s.w)), h = Math.min(1 - y, clamp01(s.h));
  if (w < 0.03 || h < 0.02) return null;
  const out: TemplateSlot = { kind: s.kind as SlotKind, x, y, w, h };
  if (out.kind === 'photo') { if (Number(s.radius) > 0) out.radius = Math.min(0.5, Number(s.radius)); return out; }
  if (typeof s.color === 'string' && HEX.test(s.color)) out.color = s.color;
  if (s.font === 'serif' || s.font === 'sans') out.font = s.font;
  if (s.align === 'left' || s.align === 'center' || s.align === 'right') out.align = s.align;
  if ([400, 500, 600, 700, 800].includes(Number(s.weight))) out.weight = Number(s.weight);
  if (s.upper === true) out.upper = true;
  return out;
}

/** A template from storage or from the editor; null when it cannot be drawn. */
export function cleanTemplate(raw: unknown, source: 'lumio' | 'salon', newId?: () => string): DesignTemplate | null {
  const t = (raw ?? {}) as Record<string, unknown>;
  const image = String(t.image ?? '');
  if (!HTTPS.test(image)) return null;
  const slots = (Array.isArray(t.slots) ? t.slots : []).map(cleanSlot).filter((s): s is TemplateSlot => !!s).slice(0, 8);
  if (!slots.some((s) => s.kind === 'photo') && !slots.some((s) => s.kind === 'headline')) return null;
  const id = /^[a-z0-9-]{6,40}$/i.test(String(t.id ?? '')) ? String(t.id) : newId?.() ?? '';
  if (!id) return null;
  return {
    id, name: str(t.name, 60) || 'Mẫu', use: (TEMPLATE_USES as readonly string[]).includes(String(t.use)) ? (t.use as TemplateUse) : 'any',
    trade: str(t.trade, 20).toUpperCase(), image, slots, source,
    by: str(t.by, 80), at: typeof t.at === 'string' ? t.at : '',
  };
}

export function cleanLibrary(raw: unknown): DesignTemplate[] {
  return (Array.isArray(raw) ? raw : []).map((t) => cleanTemplate(t, 'lumio')).filter((t): t is DesignTemplate => !!t).slice(0, 400);
}

export function cleanTenant(raw: unknown): TenantTemplates {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const own = (Array.isArray(o.own) ? o.own : []).map((t) => cleanTemplate(t, 'salon')).filter((t): t is DesignTemplate => !!t).slice(0, 60);
  const picked = [...new Set((Array.isArray(o.picked) ? o.picked : []).filter((x): x is string => typeof x === 'string'))].slice(0, 80);
  const used: Record<string, number> = {};
  for (const [k, v] of Object.entries((o.used ?? {}) as Record<string, unknown>)) if (Number.isFinite(Number(v))) used[k] = Number(v);
  return { picked, own, used };
}

/** What a plan day is about, from its pillar, topic and brief. */
export function useOf(e: { pillar?: string; topic?: string; detail?: string }): TemplateUse {
  const t = `${e.pillar ?? ''} ${e.topic ?? ''} ${(e.detail ?? '').slice(0, 300)}`.toLowerCase();
  if (/tết|valentine|christmas|giáng sinh|noel|halloween|thanksgiving|mother'?s day|ngày của mẹ|lễ|holiday|new year|năm mới|4th of july|black friday|trung thu/.test(t)) return 'holiday';
  if (/ưu đãi|giảm|khuyến mãi|special|deal|offer|promo|gift card|thẻ quà|happy hour|combo|ngày vắng|weekday/.test(t)) return 'offer';
  if (/đánh giá|review|cảm nhận|khách khen|feedback|testimonial/.test(t)) return 'review';
  if (/vệ sinh|sạch|clean|sanit|steril|dụng cụ/.test(t)) return 'clean';
  if (/quy trình|từng bước|process|how we|before|trước|hướng dẫn|mẹo|tip/.test(t)) return 'process';
  if (/không gian|giới thiệu|chủ tiệm|thợ|meet|team|about|tiệm mình/.test(t)) return 'intro';
  if (/mẫu|màu|collection|new|mới|trend|bộ sưu tập|món(?!g)|menu/.test(t)) return 'new';
  return 'any';
}

/**
 * Up to `n` templates for one post: the salon's chosen ones (own + picked from
 * Lumio's library) that fit the day's subject, least used first; then the
 * general ones; nothing chosen → none (the house style draws it, as before).
 */
export function pickFor(chosen: DesignTemplate[], use: TemplateUse, used: Record<string, number>, n = 3): DesignTemplate[] {
  const by = (a: DesignTemplate, b: DesignTemplate) => (used[a.id] ?? 0) - (used[b.id] ?? 0) || a.id.localeCompare(b.id);
  const fit = chosen.filter((t) => t.use === use).sort(by);
  const general = chosen.filter((t) => t.use === 'any').sort(by);
  const rest = chosen.filter((t) => t.use !== use && t.use !== 'any').sort(by);
  const out: DesignTemplate[] = [];
  for (const t of [...fit, ...general, ...(fit.length + general.length ? [] : rest)]) { if (out.length >= n) break; if (!out.includes(t)) out.push(t); }
  return out;
}

/** The salon's chosen templates: its own, then the library ones its team picked (and still in the library). */
export function chosenOf(t: TenantTemplates, library: DesignTemplate[]): DesignTemplate[] {
  const lib = new Map(library.map((x) => [x.id, x]));
  return [...t.own, ...t.picked.map((id) => lib.get(id)).filter((x): x is DesignTemplate => !!x)];
}

/** The template as the drawing needs it (no who/when). */
export function forDrawing(t: DesignTemplate): { id: string; name: string; image: string; slots: TemplateSlot[] } {
  return { id: t.id, name: t.name, image: t.image, slots: t.slots };
}
