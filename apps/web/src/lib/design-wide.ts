/**
 * rt596 — THE SAME DESIGN IN THE SHAPE EACH NETWORK SHOWS.
 *
 * The feed cover is 4:5 (Facebook, Instagram). Google Business shows a post's
 * picture landscape — 4:3, cut to about 16:9 on a phone — so a 4:5 cover loses
 * its top and bottom there, and with them the headline. This draws the post
 * again at 1200×900 in the same trade's manner: the same words, colours and
 * type, laid out for a wide frame, with every word inside the middle band a
 * phone keeps (SAFE).
 *
 * It also cuts an album's other pictures to the cover's 4:5, around what each
 * one shows, so the set swipes as one piece.
 */
import { coverRect } from './design-layout';
import { bodyFont, displayFont, fineFont, fontsReady, inkForFill, monoFont, softFont } from './design-draw';
import { drawOccasion, occasionAccent } from './design-occasion';
import { kit, leadingNumber, shade, slipTitle, tint, type Compose, type ComposeWords, type Pic } from './design-compose';

type Ctx = CanvasRenderingContext2D;
export const WIDE = { w: 1200, h: 900 } as const;
export const FEED = { w: 1080, h: 1350 } as const;

/** The band of a w×h picture a 16:9 phone crop keeps: its top and bottom edge. Pure. */
export function safeBand(w: number, h: number): { top: number; bottom: number } {
  const kept = Math.min(h, (w * 9) / 16);
  return { top: (h - kept) / 2, bottom: (h + kept) / 2 };
}

/**
 * How an album picture goes into the cover's shape: cut to fill ('crop'), or
 * — when filling would throw away more than half of it, as with a wide
 * panorama or a before/after pair — set whole on a soft copy of itself
 * ('whole'). Pure.
 */
export function slideFit(sw: number, sh: number, w: number = FEED.w, h: number = FEED.h): 'crop' | 'whole' {
  if (!sw || !sh) return 'crop';
  const r = Math.max(w / sw, h / sh);
  const kept = (w * h) / (sw * r * sh * r);
  return kept < 0.5 ? 'whole' : 'crop';
}

function loadImg(url: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('image')); i.src = url; });
}
async function picsOf(photos: Blob[], max: number, urls: string[]): Promise<Pic[]> {
  const out: Pic[] = [];
  for (const b of photos.slice(0, max)) {
    const u = URL.createObjectURL(b); urls.push(u);
    const img = await loadImg(u); out.push({ el: img, w: img.naturalWidth, h: img.naturalHeight });
  }
  return out;
}
const jpeg = (c: HTMLCanvasElement, q = 0.92) => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('export'))), 'image/jpeg', q));

// ------------------------------------------------------------------ the album picture

/** One album picture in the cover's 4:5, 1080×1350, no words on it. */
export async function designSlide(photo: Blob, focus?: [number, number], brand?: string): Promise<Blob> {
  const urls: string[] = [];
  try {
    const [p] = await picsOf([photo], 1, urls);
    const c = document.createElement('canvas'); c.width = FEED.w; c.height = FEED.h;
    await fontsReady();
    drawSlide(c.getContext('2d')!, c.width, c.height, p, focus, brand);
    return await jpeg(c);
  } finally { for (const u of urls) URL.revokeObjectURL(u); }
}

/** rt613: the album picture, drawn on a canvas that is already there — the browser's or the server's. */
export function drawSlide(ctx: Ctx, W: number, H: number, p: Pic, focus?: [number, number], brand?: string) {
  slidePicture(ctx, W, H, p, focus);
  drawBrandMark(ctx, W, H, brand, focus);
}

/**
 * rt615: which corner the shop's signature goes in — the one farthest from
 * what the photo is about, the bottom ones first when it is a tie (a
 * signature reads as one at the foot of a picture). Pure.
 */
export function markCorner(focus?: [number, number]): 'br' | 'bl' | 'tr' | 'tl' {
  const [fx, fy] = focus ?? [0.5, 0.42];
  const at: Record<'br' | 'bl' | 'tr' | 'tl', [number, number]> = { br: [0.82, 0.93], bl: [0.18, 0.93], tr: [0.82, 0.07], tl: [0.18, 0.07] };
  let best: 'br' | 'bl' | 'tr' | 'tl' = 'br'; let far = -1;
  for (const k of ['br', 'bl', 'tr', 'tl'] as const) { const d = Math.hypot(at[k][0] - fx, at[k][1] - fy); if (d > far + 0.04) { far = d; best = k; } }
  return best;
}

/** The signature as it is set: capitals, at most 28 characters (a longer name is cut at a word). Pure. */
export function markText(brand?: string): string {
  const t = String(brand ?? '').replace(/\s+/g, ' ').trim().toLocaleUpperCase('vi');
  if (t.length <= 28) return t;
  const cut = t.slice(0, 28); const sp = cut.lastIndexOf(' ');
  return (sp > 12 ? cut.slice(0, sp) : cut).trim();
}

/**
 * rt615 — THE SHOP'S SIGNATURE on a picture that carries no other words: its
 * name, small, in spaced capitals of the fine serif with a short rule beside
 * it, in the quietest corner. It takes its ink from what is under it (cream on
 * a dark corner, near-black on a light one), so it is always readable and
 * never a sticker. A picture saved or shared on its own still says whose work it is.
 */
export function drawBrandMark(ctx: Ctx, W: number, H: number, brand?: string, focus?: [number, number]) {
  const text = markText(brand); if (!text) return;
  // rt627: Facebook's photo grid cuts each tile from the middle of its picture (a sixth of the width in the three-picture
  // grid, a fifth of the height in the square ones) — the signature sits an eighth in from the edges, so it is never cut
  // rt719: a square picture is shown whole (four squares), so there it sits in the corner, off the work itself
  const inset = Math.abs(W - H) < 2 ? 0.05 : 0.125;
  const s = W / 1080; const m = W * inset; const my = H * inset; const corner = markCorner(focus);
  const right = corner === 'br' || corner === 'tr'; const top = corner === 'tr' || corner === 'tl';
  ctx.save();
  let px = 30 * s; const track = 0.3; const rule = 34 * s; const gap = 14 * s;
  const width = () => { ctx.font = fineFont(px); kit.spacing(ctx, px * track); return ctx.measureText(text).width; };
  while (px > 17 * s && width() + rule + gap > W * 0.56) px -= s;
  const tw = width(); const full = tw + rule + gap;
  const x0 = right ? W - m - full : m; const base = top ? my + px * 0.8 : H - my;
  // what is under it: light or dark?
  let dark = true;
  try {
    const d = ctx.getImageData(Math.max(0, Math.round(x0)), Math.max(0, Math.round(base - px)), Math.max(1, Math.round(full)), Math.max(1, Math.round(px * 1.3))).data;
    let sum = 0; for (let i = 0; i < d.length; i += 16) sum += d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
    dark = sum / Math.ceil(d.length / 16) < 150;
  } catch { /* cannot read the canvas: assume a dark corner (the shadow below keeps it readable) */ }
  const ink = dark ? '#FFF6E6' : '#1B1917';
  ctx.globalAlpha = 0.94; ctx.fillStyle = ink; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.shadowColor = dark ? 'rgba(0,0,0,.45)' : 'rgba(255,255,255,.5)'; ctx.shadowBlur = 10 * s;
  // the rule sits on the outer side, the name toward the picture's edge it belongs to
  const ruleX = right ? x0 : x0 + tw + gap; const textX = right ? x0 + rule + gap : x0;
  ctx.fillRect(ruleX, base - px * 0.33, rule, Math.max(1.5, 2 * s));
  ctx.font = fineFont(px); kit.spacing(ctx, px * track); ctx.fillText(text, textX, base);
  kit.spacing(ctx, 0);
  ctx.restore();
}

function slidePicture(ctx: Ctx, W: number, H: number, p: Pic, focus?: [number, number]) {
  if (slideFit(p.w, p.h, W, H) === 'crop') { kit.pic(ctx, p, 0, 0, W, H, focus); return; }
  ctx.save(); ctx.filter = 'blur(36px) brightness(0.6) saturate(1.1)';
  const b = coverRect(p.w, p.h, W, H, 1.2); ctx.drawImage(p.el, b.x, b.y, b.dw, b.dh); ctx.restore();
  const r = Math.min(W / p.w, H / p.h); const dw = p.w * r; const dh = p.h * r;
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 40; ctx.filter = 'contrast(1.05) saturate(1.06)';
  ctx.drawImage(p.el, (W - dw) / 2, (H - dh) / 2, dw, dh); ctx.restore();
}

// ------------------------------------------------------------------ the wide designs

type Draw = (ctx: Ctx, W: number, H: number, s: number, p: Pic[], w: ComposeWords) => void;
const cream = '#FFF4E0';

/** Full-bleed photo, the headline across it, the shop on a strip of its colour. */
const poster: Draw = (ctx, W, H, s, p, w) => {
  const { top, bottom } = safeBand(W, H);
  kit.pic(ctx, p[0], 0, 0, W, H, w.focus);
  const g = ctx.createLinearGradient(0, 0, W * 0.7, 0); g.addColorStop(0, 'rgba(20,10,4,.5)'); g.addColorStop(1, 'rgba(20,10,4,.05)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const stripY = bottom - 132 * s; const ink = inkForFill(w.accent);
  ctx.fillStyle = w.accent; ctx.fillRect(0, stripY, W, H - stripY);
  const f = kit.fit(ctx, displayFont, kit.up(w.headline), W * 0.62, 3, 230 * s, 84 * s, stripY - top - 36 * s);
  ctx.save(); ctx.font = displayFont(f.px); ctx.fillStyle = cream; ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 24 * s;
  kit.lines(ctx, f.lines, 48 * s, top + 8 * s + f.px, f.px * 1.1); ctx.restore();
  const sf = kit.fit(ctx, displayFont, kit.up(w.salon), W * 0.5, 1, 64 * s, 34 * s);
  ctx.fillStyle = ink; ctx.font = displayFont(sf.px); kit.lines(ctx, [sf.lines[0] ?? ''], 48 * s, stripY + 74 * s, 0);
  ctx.font = bodyFont(24 * s, 600); kit.lines(ctx, kit.wrap(ctx, w.sub, W * 0.5, 1), 48 * s, stripY + 112 * s, 0);
  ctx.font = bodyFont(24 * s, 700); kit.lines(ctx, kit.wrap(ctx, w.link ? `${w.link} →` : '', W * 0.4, 1), W - 48 * s, stripY + 112 * s, 0, 'right');
};

/** Full-bleed dish, the headline at the right, the order slip at the left. */
const ticket: Draw = (ctx, W, H, s, p, w) => {
  const { top, bottom } = safeBand(W, H);
  kit.pic(ctx, p[0], 0, 0, W, H, w.focus);
  ctx.fillStyle = 'rgba(24,12,4,.2)'; ctx.fillRect(0, 0, W, H);
  ctx.font = bodyFont(22 * s, 700); kit.spacing(ctx, 22 * s * 0.16);
  const tw = ctx.measureText(kit.up(w.salon)).width; kit.spacing(ctx, 0);
  ctx.fillStyle = w.accent; ctx.fillRect(0, top + 8 * s, tw + 80 * s, 56 * s);
  kit.label(ctx, w.salon, 44 * s, top + 45 * s, 22 * s, inkForFill(w.accent));
  const f = kit.fit(ctx, displayFont, kit.up(w.headline), W * 0.5, 2, 250 * s, 90 * s, (bottom - top) * 0.62);
  ctx.save(); ctx.font = displayFont(f.px); ctx.fillStyle = cream; ctx.shadowColor = 'rgba(0,0,0,.4)'; ctx.shadowBlur = 26 * s;
  kit.lines(ctx, f.lines, W - 48 * s, top + 4 * s + f.px, f.px * 1.1, 'right'); ctx.restore();
  // the slip is drawn on the 1080 scale it was made for
  kit.slip(ctx, s * 0.9, 48 * s, bottom - 44 * s, 470 * s, -4, '#FFFDF5', '#1E1206', [
    { text: slipTitle(w.lang), bold: true }, { text: '', rule: true },
    { text: `1 x ${kit.up(w.headline)}`, bold: true, px: 32 }, { text: `  + ${w.sub}` }, { text: '', rule: true },
    { text: w.link ? `${w.link} →` : '', px: 24 },
  ]);
};

/** The shop's colour down the left with the words; the photos fill the right. */
const grid: Draw = (ctx, W, H, s, p, w) => {
  const { top, bottom } = safeBand(W, H);
  const band = 440 * s; const g = 8 * s; const x0 = band + g; const rw = W - x0; const ink = inkForFill(w.accent);
  ctx.fillStyle = '#F3EFE9'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = w.accent; ctx.fillRect(0, 0, band, H);
  const n = Math.min(4, p.length); const hw = (rw - g) / 2; const hh = (H - g) / 2;
  if (n >= 4) { kit.pic(ctx, p[0], x0, 0, hw, hh); kit.pic(ctx, p[1], x0 + hw + g, 0, hw, hh); kit.pic(ctx, p[2], x0, hh + g, hw, hh); kit.pic(ctx, p[3], x0 + hw + g, hh + g, hw, hh); }
  else if (n === 3) { kit.pic(ctx, p[0], x0, 0, hw, H, w.focus); kit.pic(ctx, p[1], x0 + hw + g, 0, hw, hh); kit.pic(ctx, p[2], x0 + hw + g, hh + g, hw, hh); }
  else { kit.pic(ctx, p[0], x0, 0, hw, H, w.focus); kit.pic(ctx, p[1] ?? p[0], x0 + hw + g, 0, hw, H); }
  kit.label(ctx, w.salon, 44 * s, top + 40 * s, 22 * s, ink);
  const f = kit.fit(ctx, displayFont, kit.up(w.headline), band - 84 * s, 4, 150 * s, 60 * s, bottom - top - 190 * s);
  ctx.fillStyle = ink; ctx.font = displayFont(f.px);
  kit.lines(ctx, f.lines, 44 * s, top + 92 * s + f.px, f.px * 1.1);
  ctx.font = bodyFont(24 * s, 700); kit.lines(ctx, kit.wrap(ctx, `${w.sub} →`, band - 84 * s, 2), 44 * s, bottom - 36 * s, 30 * s);
};

/** Words on the left, the photo in the trade's own shape on the right. */
function split(o: {
  bg: (a: string) => string; ink: (a: string) => string; head: (px: number) => string; headInk?: (a: string) => string;
  upper?: boolean; lower?: boolean; lh?: number; maxPx: number;
  shape: (ctx: Ctx, W: number, H: number, s: number, p: Pic[], w: ComposeWords) => void;
  foot?: 'slip' | 'chip' | 'plain';
}): Draw {
  return (ctx, W, H, s, p, w) => {
    const { top, bottom } = safeBand(W, H);
    const ink = o.ink(w.accent); const colW = 500 * s; const x = 56 * s;
    ctx.fillStyle = o.bg(w.accent); ctx.fillRect(0, 0, W, H);
    o.shape(ctx, W, H, s, p, w);
    const foot = o.foot ?? 'plain';
    const footH = (foot === 'slip' ? 210 : foot === 'chip' ? 150 : 132) * s;
    kit.label(ctx, w.salon, x, top + 34 * s, 22 * s, ink);
    const lead = foot === 'chip' ? leadingNumber(w.headline) : null;
    const text = lead ? lead.rest : w.headline;
    const shown = o.upper ? kit.up(text) : o.lower ? String(text || '').toLocaleLowerCase('vi') : text;
    const lh = o.lh ?? 1.08;
    let hx = x;
    if (lead) {
      // the count set very large in the shop's colour, the rest beside it
      ctx.save(); ctx.font = displayFont(330 * s); ctx.fillStyle = w.accent; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      ctx.fillText(lead.n, x - 8 * s, top + 372 * s); hx = x + ctx.measureText(lead.n).width + 20 * s; ctx.restore();
    }
    const f = kit.fitFew(ctx, o.head, shown, colW - (hx - x), o.maxPx * s, [[2, o.maxPx * 0.62 * s], [3, o.maxPx * 0.46 * s], [5, 44 * s]], lh);
    const room = bottom - top - 80 * s - footH; const px = Math.min(f.px, room / Math.max(1, f.lines.length * lh));
    ctx.save(); ctx.fillStyle = (o.headInk ?? o.ink)(w.accent); ctx.font = o.head(px);
    kit.lines(ctx, f.lines, hx, top + 84 * s + px * 0.86, px * lh); ctx.restore();
    if (foot === 'slip') {
      kit.slip(ctx, s * 0.82, x, bottom - 10 * s, 430 * s, 3, '#FFFDF5', ink, [
        { text: w.sub, bold: true, px: 32 }, { text: '', rule: true }, { text: w.link ? `${w.link} →` : '', px: 24 },
      ]);
      return;
    }
    if (foot === 'chip') {
      const chip = `${w.sub} →`;
      ctx.font = bodyFont(26 * s, 700); const cw = Math.min(colW, ctx.measureText(chip).width + 56 * s);
      ctx.fillStyle = '#FFD84A'; ctx.fillRect(x, bottom - 118 * s, cw, 64 * s);
      ctx.fillStyle = ink; kit.lines(ctx, kit.wrap(ctx, chip, cw - 40 * s, 1), x + 28 * s, bottom - 76 * s, 0);
      ctx.font = bodyFont(22 * s, 600); kit.lines(ctx, kit.wrap(ctx, w.link, colW, 1), x, bottom - 22 * s, 0);
      return;
    }
    ctx.fillStyle = ink; ctx.fillRect(x, bottom - 118 * s, colW - 40 * s, 2 * s);
    const sf = kit.fit(ctx, (q) => fineFont(q, true), w.sub, colW - 40 * s, 1, 44 * s, 28 * s);
    ctx.font = fineFont(sf.px, true); kit.lines(ctx, [sf.lines[0] ?? ''], x, bottom - 66 * s, 0);
    ctx.font = bodyFont(22 * s, 700); kit.lines(ctx, kit.wrap(ctx, w.link ? `${w.link} →` : '', colW, 1), x, bottom - 22 * s, 0);
  };
}

const arch = (ctx: Ctx, x: number, y: number, bw: number, bh: number, r: number) => {
  ctx.moveTo(x, y + r); ctx.arc(x + bw / 2, y + r, bw / 2, Math.PI, 0); ctx.lineTo(x + bw, y + bh); ctx.lineTo(x, y + bh); ctx.closePath();
};

const labelCup = split({
  bg: (a) => tint(a, 0.72), ink: (a) => shade(a, 0.62), head: (px) => softFont(px), lower: true, lh: 1, maxPx: 170, foot: 'slip',
  shape: (ctx, W, H, s, p, w) => { const cx = 880 * s; const cy = H / 2; const r = 318 * s; kit.pic(ctx, p[0], cx - r, cy - r, r * 2, r * 2, w.focus, () => ctx.arc(cx, cy, r, 0, Math.PI * 2)); },
});

const swatch = split({
  bg: () => '#F6EFE7', ink: () => '#1B1917', headInk: (a) => a, head: displayFont, upper: true, lh: 1.1, maxPx: 190,
  shape: (ctx, W, H, s, p, w) => {
    const n = Math.min(3, p.length); const { top, bottom } = safeBand(W, H);
    const x0 = 600 * s; const gap = 22 * s; const bw = (W - x0 - 48 * s - gap * (n - 1)) / n;
    for (let i = 0; i < n; i += 1) {
      const x = x0 + i * (bw + gap); const y = top - 60 * s + (i % 2 ? 44 * s : 0); const bh = bottom - 8 * s - y;
      kit.pic(ctx, p[i], x, y, bw, bh, i === 0 ? w.focus : undefined, () => arch(ctx, x, y, bw, bh, bw / 2));
      if (n > 1) {
        const t = `N°0${i + 1}`; ctx.font = monoFont(20 * s, true); const lw = ctx.measureText(t).width + 24 * s;
        ctx.fillStyle = '#FFFDF8'; ctx.fillRect(x + 12 * s, bottom - 70 * s, lw, 38 * s);
        ctx.fillStyle = '#1B1917'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillText(t, x + 24 * s, bottom - 44 * s);
      }
    }
  },
});

const ritual = split({
  bg: () => '#E7DCCB', ink: () => '#2B2118', head: (px) => fineFont(px), lh: 0.98, maxPx: 170,
  shape: (ctx, W, H, s, p, w) => {
    if (!p[0]) return;
    // one photo in two strips that have slipped past each other
    const bx = 640 * s; const bw = W - bx; const bh = H + 100 * s;
    const strip = (x: number, y: number, sw: number, sh: number, dy: number) => {
      ctx.save(); ctx.beginPath(); ctx.rect(x, y, sw, sh); ctx.clip();
      const r = coverRect(p[0].w, p[0].h, bw, bh, 1, w.focus?.[0] ?? 0.5, w.focus?.[1] ?? 0.5);
      ctx.filter = 'contrast(1.05) saturate(1.06)'; ctx.drawImage(p[0].el, bx + r.x, dy + r.y, r.dw, r.dh); ctx.restore();
    };
    strip(bx, 0, 262 * s, H - 96 * s, -50 * s);
    strip(bx + 276 * s, 96 * s, bw - 276 * s, H - 96 * s, 46 * s);
  },
});

const smile = split({
  bg: () => '#F2F6FB', ink: () => '#0D1F33', headInk: (a) => a, head: displayFont, upper: true, lh: 1.1, maxPx: 180, foot: 'chip',
  shape: (ctx, W, H, s, p, w) => {
    const x = 640 * s; const y = 70 * s; const bw = 500 * s; const bh = H - 140 * s; const r = bw / 2;
    kit.pic(ctx, p[0], x, y, bw, bh, w.focus, () => { ctx.moveTo(x, y + r); ctx.arc(x + r, y + r, r, Math.PI, 0); ctx.lineTo(x + bw, y + bh - r); ctx.arc(x + r, y + bh - r, r, 0, Math.PI); ctx.closePath(); });
  },
});

const tag = split({
  bg: () => '#EFE6D2', ink: (a) => shade(a, 0.6), head: (px) => softFont(px, true), lh: 0.98, maxPx: 170,
  shape: (ctx, W, H, s, p, w) => {
    const x = 610 * s; const y = 60 * s; const bw = 540 * s; const bh = H - y;
    kit.pic(ctx, p[0], x, y, bw, bh, w.focus, () => arch(ctx, x, y, bw, bh, bw / 2));
  },
});

const DRAW: Record<Compose, Draw> = { poster, grid, ticket, label: labelCup, swatch, ritual, smile, tag };

/** Draw one composition wide. One short of photos falls back to the poster. */
export function drawWide(ctx: Ctx, W: number, H: number, key: Compose, pics: Pic[], words: ComposeWords) {
  const k: Compose = key === 'grid' && pics.length < 2 ? 'poster' : key;
  ctx.save(); ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  DRAW[k](ctx, W, H, W / WIDE.w, pics, { ...words, accent: occasionAccent(words.occasion, words.accent) });
  ctx.restore();
  drawOccasion(ctx, W, H, words.occasion, { compose: k, shape: 'wide', place: words.place, headline: words.headline, focus: words.focus, lang: words.lang });
}

/** The wide cover: 1200×900 JPEG, for Google Business. */
export async function designWide(photos: Blob[], words: ComposeWords, key: Compose): Promise<Blob> {
  const urls: string[] = [];
  try {
    await fontsReady();
    const pics = await picsOf(photos, 4, urls);
    const c = document.createElement('canvas'); c.width = WIDE.w; c.height = WIDE.h;
    drawWide(c.getContext('2d')!, c.width, c.height, key, pics, words);
    return await jpeg(c);
  } finally { for (const u of urls) URL.revokeObjectURL(u); }
}
