/**
 * rt590 — drawing a post into a designer's template: the template picture
 * stays exactly as the designer made it; the machine only fills the boxes the
 * team marked — the photo (cover-cropped, around the subject), the headline
 * and short line (fitted to the box in the template's face and colour), the
 * shop and its booking link. 1080×1350 JPEG, like the other covers.
 *
 * The template picture and the photo come from our own API as blobs, so the
 * canvas can always be exported.
 */
import { coverRect } from './design-layout';
import { fontsReady, headFont, bodyFont } from './design-draw';
import { designComposed, isCompose } from './design-compose';
import { designRecipe, recipeFits } from './design-recipe';
import type { Subject } from './design-clear';
import { recipeFrom } from './design-recipes';

export type SlotKind = 'photo' | 'headline' | 'sub' | 'brand';
export interface TemplateSlot {
  kind: SlotKind; x: number; y: number; w: number; h: number;
  color?: string; font?: 'sans' | 'serif'; align?: 'left' | 'center' | 'right'; weight?: number; upper?: boolean; radius?: number;
}
export interface DrawTemplate { id: string; name: string; image: string; slots: TemplateSlot[] }
export interface TemplateWords { headline: string; sub: string; salon: string; link: string; focus?: [number, number] }

export const W = 1080;
export const H = 1350;

function loadImg(url: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('image')); i.src = url; });
}

/**
 * The largest font size (px) at which `text` fits the box in at most `maxLines`
 * lines, and those lines. Pure apart from the measuring function. Tested.
 */
export function fitText(measure: (s: string, px: number) => number, text: string, boxW: number, boxH: number, maxLines: number, lineH = 1.12, minPx = 14): { px: number; lines: string[] } {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return { px: minPx, lines: [] };
  for (let px = Math.floor(Math.min(boxH, 200)); px >= minPx; px -= 2) {
    const lines: string[] = []; let cur = '';
    for (const w of words) {
      const t = cur ? `${cur} ${w}` : w;
      if (measure(t, px) > boxW && cur) { lines.push(cur); cur = w; } else cur = t;
    }
    if (cur) lines.push(cur);
    const tooWide = lines.some((l) => measure(l, px) > boxW);
    if (!tooWide && lines.length <= maxLines && lines.length * px * lineH <= boxH) return { px, lines };
  }
  return { px: minPx, lines: [words.join(' ')] };
}

function roundedClip(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); ctx.clip();
}

function drawWords(ctx: CanvasRenderingContext2D, s: TemplateSlot, text: string, maxLines: number) {
  const bx = s.x * W, by = s.y * H, bw = s.w * W, bh = s.h * H;
  const t = s.upper ? text.toUpperCase() : text;
  const weight = s.weight ?? (s.kind === 'headline' ? 700 : 500);
  const face = (px: number) => (s.font === 'serif' ? headFont('editorial', px) : s.kind === 'headline' ? headFont('modern', px).replace(/^\d+/, String(weight)) : bodyFont(px, weight));
  const measure = (str: string, px: number) => { ctx.font = face(px); return ctx.measureText(str).width; };
  const { px, lines } = fitText(measure, t, bw, bh, maxLines, 1.12, s.kind === 'headline' ? 22 : 14);
  ctx.font = face(px);
  ctx.fillStyle = s.color ?? '#111111';
  ctx.textBaseline = 'top';
  const align = s.align ?? 'left';
  ctx.textAlign = align;
  const ax = align === 'center' ? bx + bw / 2 : align === 'right' ? bx + bw : bx;
  const total = lines.length * px * 1.12;
  let y = by + Math.max(0, (bh - total) / 2);
  for (const l of lines) { ctx.fillText(l, ax, y); y += px * 1.12; }
}

/** The post drawn into the template. */
export async function designWithTemplate(photo: Blob | null, templatePic: Blob, tpl: DrawTemplate, words: TemplateWords): Promise<Blob> {
  const urls: string[] = [];
  try {
    await fontsReady();
    const tu = URL.createObjectURL(templatePic); urls.push(tu);
    const base = await loadImg(tu);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d')!;
    // The photo goes UNDER the template (a template with a see-through window shows it through),
    // and again inside its box on top (a flat template has a placeholder there to cover).
    let img: HTMLImageElement | null = null;
    if (photo) { const pu = URL.createObjectURL(photo); urls.push(pu); img = await loadImg(pu); }
    const photos = tpl.slots.filter((s) => s.kind === 'photo');
    const drawPhoto = (s: TemplateSlot) => {
      if (!img) return;
      const bx = s.x * W, by = s.y * H, bw = s.w * W, bh = s.h * H;
      ctx.save();
      roundedClip(ctx, bx, by, bw, bh, Math.min(bw, bh) * (s.radius ?? 0));
      const r = coverRect(img.naturalWidth, img.naturalHeight, bw, bh, 1, words.focus?.[0] ?? 0.5, words.focus?.[1] ?? 0.5);
      ctx.drawImage(img, bx + r.x, by + r.y, r.dw, r.dh);
      ctx.restore();
    };
    for (const s of photos) drawPhoto(s);
    ctx.drawImage(base, 0, 0, W, H);
    for (const s of photos) drawPhoto(s);
    for (const s of tpl.slots) {
      if (s.kind === 'headline') drawWords(ctx, s, words.headline, 3);
      else if (s.kind === 'sub') drawWords(ctx, s, words.sub, 2);
      else if (s.kind === 'brand') drawWords(ctx, s, [words.salon, words.link].filter(Boolean).join(' · '), 1);
    }
    return await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('export'))), 'image/jpeg', 0.92));
  } finally { for (const u of urls) URL.revokeObjectURL(u); }
}

/**
 * Every version a post wants drawn: one per template option, or the single
 * house-style design. `templatePic` fetches a template picture from our own API.
 */
export async function designAllOptions<S extends { kind: string; headline: string; sub: string; salon: string; link: string; accent?: string; place?: 'top' | 'bottom'; focus?: [number, number]; options?: { template?: DrawTemplate; compose?: string; recipe?: string; data?: unknown }[] }>(
  spec: S,
  assets: { mediaType: string; blob: Blob; subject?: Subject | null; focus?: [number, number] | null }[],
  templatePic: (url: string) => Promise<Blob>,
  single: () => Promise<{ blob: Blob; name: string; kind: 'image' | 'video'; cut?: string }>,
): Promise<{ blob: Blob; name: string; kind: 'image' | 'video'; opt?: number; cut?: string }[]> {
  // rt592: an option is either a designer's uploaded template or one of the built-in compositions
  const opts = (spec.options ?? []).filter((o) => (!!o?.template && !!o.template.image) || isCompose(o?.compose));
  if (spec.kind !== 'photo' || opts.length < 1) return [await single()];
  const photos = assets.filter((a) => a.mediaType !== 'video').map((a) => a.blob);
  const out: { blob: Blob; name: string; kind: 'image'; opt?: number }[] = [];
  for (const [i, o] of opts.entries()) {
    // rt607: a recipe (a layout that is data) is drawn when this browser knows it and the post has the photos; else the composition
    const rec = recipeFrom(o);
    const words = { headline: spec.headline, sub: spec.sub, salon: spec.salon, link: spec.link, accent: spec.accent ?? '#5B3FD9', place: spec.place, focus: spec.focus, occasion: (spec as { occasion?: string }).occasion, lang: (spec as { lang?: string }).lang , sig: (spec as { sig?: { voice?: string; paper?: string } }).sig, subjects: assets.filter((a) => a.mediaType !== 'video').map((a) => a.subject ?? null), foci: assets.filter((a) => a.mediaType !== 'video').map((a) => a.focus ?? null) };
    const blob = rec && recipeFits(rec, photos.length) ? await designRecipe(photos, words, rec)
      : isCompose(o.compose)
      ? await designComposed(photos, { headline: spec.headline, sub: spec.sub, salon: spec.salon, link: spec.link, accent: spec.accent ?? '#5B3FD9', place: spec.place, focus: spec.focus, occasion: (spec as { occasion?: string }).occasion, lang: (spec as { lang?: string }).lang }, o.compose)
      : await designWithTemplate(photos[0] ?? null, await templatePic(o.template!.image), o.template!, { headline: spec.headline, sub: spec.sub, salon: spec.salon, link: spec.link, focus: spec.focus });
    out.push({ blob, name: `cover-${i + 1}.jpg`, kind: 'image', ...(opts.length > 1 ? { opt: i } : {}) });
  }
  return out;
}
