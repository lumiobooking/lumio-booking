/**
 * rt367 — drawing a trade-aware design on a canvas: four layouts (a panel, a
 * scrim, a colour band, loose editorial type), each placed clear of the
 * subject, in the trade's typeface, with ink chosen from the light actually
 * behind the words. Used for the 4:5 cover and over the opening of a reel.
 */
import { ease, inkOn, luma, popIn, textZone, wordTimes, type Layout, type Place, type TypeFace } from './design-layout';
import { scribble } from './design-fx';

export interface DrawSpec {
  headline: string; sub: string; salon: string; link: string; accent: string;
  look: 'clean' | 'bold' | 'dark';
  layout?: Layout; place?: Place; type?: TypeFace;
  /** rt368: trend-pack touches ('scribble', 'grain', 'sparkle') */
  fx?: string[];
}

// ------------------------------------------------------------------ fonts

const FALLBACK_SANS = "'Segoe UI', system-ui, -apple-system, Roboto, sans-serif";
const FALLBACK_SERIF = "Georgia, 'Times New Roman', serif";
const FALLBACK_DISPLAY = "Impact, 'Arial Narrow', 'Segoe UI', sans-serif";
const FALLBACK_MONO = "'Courier New', ui-monospace, monospace";
const FALLBACK_HAND = "'Segoe Print', 'Bradley Hand', cursive";
let fonts = { sans: FALLBACK_SANS, serif: FALLBACK_SERIF, display: FALLBACK_DISPLAY, soft: FALLBACK_SERIF, fine: FALLBACK_SERIF, mono: FALLBACK_MONO, hand: FALLBACK_HAND, sign: FALLBACK_DISPLAY, brush: FALLBACK_HAND, swash: FALLBACK_SERIF, marker: FALLBACK_HAND, grand: FALLBACK_SERIF };

/** The page hands over the families next/font loaded (their real, hashed names). */
export function setDesignFonts(f: { sans?: string; serif?: string; display?: string; soft?: string; fine?: string; mono?: string; hand?: string; sign?: string; brush?: string; swash?: string; marker?: string; grand?: string }) {
  fonts = {
    sans: f.sans ? `${f.sans}, ${FALLBACK_SANS}` : fonts.sans, serif: f.serif ? `${f.serif}, ${FALLBACK_SERIF}` : fonts.serif,
    // rt592: the faces of the composed designs — a condensed poster face, a soft serif, a fine serif, a typewriter
    display: f.display ? `${f.display}, ${FALLBACK_DISPLAY}` : fonts.display, soft: f.soft ? `${f.soft}, ${FALLBACK_SERIF}` : fonts.soft,
    fine: f.fine ? `${f.fine}, ${FALLBACK_SERIF}` : fonts.fine, mono: f.mono ? `${f.mono}, ${FALLBACK_MONO}` : fonts.mono,
    // rt607: a handwriting face, for the notes and captions of the recipe designs
    hand: f.hand ? `${f.hand}, ${FALLBACK_HAND}` : fonts.hand,
    // rt741: the faces of the hand-made sheets — a sign painter's capitals, a brush script, a swashed italic, a marker, a tall display serif
    sign: f.sign ? `${f.sign}, ${FALLBACK_DISPLAY}` : fonts.sign, brush: f.brush ? `${f.brush}, ${FALLBACK_HAND}` : fonts.brush, swash: f.swash ? `${f.swash}, ${FALLBACK_SERIF}` : fonts.swash,
    marker: f.marker ? `${f.marker}, ${FALLBACK_HAND}` : fonts.marker, grand: f.grand ? `${f.grand}, ${FALLBACK_SERIF}` : fonts.grand,
  };
}

/**
 * rt612: where the drawing runs on the server, a family holds ONE face — its canvas cannot pick the italic or the bold
 * out of a family the way a browser does. So the server names a family per face, and these are used when given.
 */
let faces: { softItalic?: string; fineItalic?: string; sansBold?: string; monoBold?: string } = {};
export function setDesignFaces(f: typeof faces) { faces = { ...f }; }
export function displayFont(px: number): string { return `400 ${px}px ${fonts.display}`; }
export function softFont(px: number, italic = false): string { return italic && faces.softItalic ? `400 ${px}px ${faces.softItalic}, ${FALLBACK_SERIF}` : `${italic ? 'italic ' : ''}400 ${px}px ${fonts.soft}`; }
export function fineFont(px: number, italic = false): string { return italic && faces.fineItalic ? `400 ${px}px ${faces.fineItalic}, ${FALLBACK_SERIF}` : `${italic ? 'italic ' : ''}400 ${px}px ${fonts.fine}`; }
export function monoFont(px: number, bold = false): string { return bold && faces.monoBold ? `700 ${px}px ${faces.monoBold}, ${FALLBACK_MONO}` : `${bold ? 700 : 400} ${px}px ${fonts.mono}`; }
export function handFont(px: number): string { return `400 ${px}px ${fonts.hand}`; }
export function signFont(px: number): string { return `900 ${px}px ${fonts.sign}`; }
export function brushFont(px: number): string { return `400 ${px}px ${fonts.brush}`; }
export function swashFont(px: number): string { return `800 ${px}px ${fonts.swash}`; }
export function markerFont(px: number): string { return `400 ${px}px ${fonts.marker}`; }
export function grandFont(px: number): string { return `400 ${px}px ${fonts.grand}`; }

/** Wait (briefly) for the faces a canvas needs; a canvas draws in a fallback face if they are not loaded yet. */
export async function fontsReady(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  const probe = (fam: string, w: number) => document.fonts.load(`${w} 48px ${fam}`, 'ĐẶT LỊCH ặ').catch(() => undefined);
  await Promise.race([
    Promise.all([
      probe(fonts.hand, 400), probe(fonts.sans, 700), probe(fonts.sans, 500), probe(fonts.serif, 700),
      probe(fonts.display, 400), probe(fonts.soft, 400), probe(fonts.fine, 400), probe(fonts.mono, 400), probe(fonts.mono, 700),
      probe(fonts.sign, 900), probe(fonts.brush, 400), probe(fonts.swash, 800), probe(fonts.marker, 400), probe(fonts.grand, 400),
      document.fonts.load(`italic 400 48px ${fonts.soft}`, 'ĐẶT ặ').catch(() => undefined),
      document.fonts.load(`italic 400 48px ${fonts.fine}`, 'ĐẶT ặ').catch(() => undefined),
    ]),
    new Promise((r) => setTimeout(r, 2500)),
  ]);
}

/** Headline face, weight and tracking for each trade's type. */
export function headFont(type: TypeFace | undefined, px: number): string {
  switch (type) {
    case 'editorial': return `700 ${px}px ${fonts.serif}`;
    case 'clinical': return `600 ${px}px ${fonts.sans}`;
    case 'friendly': return `700 ${px}px ${fonts.sans}`;
    default: return `700 ${px}px ${fonts.sans}`;
  }
}
export function bodyFont(px: number, weight = 500): string { return weight >= 600 && faces.sansBold ? `700 ${px}px ${faces.sansBold}, ${FALLBACK_SANS}` : `${weight} ${px}px ${fonts.sans}`; }

// ------------------------------------------------------------------ helpers

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

export function wrapLines(ctx: CanvasRenderingContext2D, text: string, max: number, limit = 3): string[] {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines: string[] = []; let cur = '';
  for (const w of words) { const t = cur ? `${cur} ${w}` : w; if (ctx.measureText(t).width > max && cur) { lines.push(cur); cur = w; } else cur = t; }
  if (cur) lines.push(cur);
  return lines.slice(0, limit);
}

/** Average luminance of a region of what is already drawn (sampled sparsely). */
export function regionLuma(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): number {
  try {
    const sx = Math.max(0, Math.round(x)); const sy = Math.max(0, Math.round(y));
    const d = ctx.getImageData(sx, sy, Math.max(1, Math.round(w)), Math.max(1, Math.round(h))).data;
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < d.length; i += 4 * 37) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n += 1; }
    return n ? luma(r / n, g / n, b / n) : 0.5;
  } catch { return 0.5; }
}

function hexA(hex: string, a: number): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return `rgba(0,0,0,${a})`;
  return `rgba(${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)},${a})`;
}

// ------------------------------------------------------------------ the words

/**
 * rt591 — lines set the way a designer sets them: as many words per line as
 * fit, then the measure narrowed until the last line is as full as the others
 * (no lone word left on its own line), same number of lines. Pure apart from
 * the measuring function. Tested.
 */
export function balancedLines(measure: (t: string) => number, text: string, max: number, limit = 3): string[] {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const wrap = (w: number) => {
    const out: string[] = []; let cur = '';
    for (const x of words) { const t = cur ? `${cur} ${x}` : x; if (measure(t) > w && cur) { out.push(cur); cur = x; } else cur = t; }
    if (cur) out.push(cur);
    return out;
  };
  const first = wrap(max);
  if (first.length <= 1) return first.slice(0, limit);
  let lo = max * 0.5, hi = max, best = first;
  for (let k = 0; k < 14; k++) {
    const mid = (lo + hi) / 2;
    const t = wrap(mid);
    if (t.length === first.length) { best = t; hi = mid; } else lo = mid;
  }
  return best.slice(0, limit);
}

/** White or near-black ink on a colour, whichever reads (WCAG contrast). Pure. */
export function inkForFill(hex: string): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return '#FFFFFF';
  const l = luma(parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16));
  const onWhite = 1.05 / (l + 0.05), onDark = (l + 0.05) / 0.06;
  return onWhite >= onDark ? '#FFFFFF' : '#14171F';
}

/**
 * The headline, the line under it and the booking link, laid out in the
 * spec's layout and place, on an 8-point grid: the salon's name as a small
 * tracked kicker, a headline sized to its length (a short one large, a long
 * one smaller, never more than three balanced lines), the offer line, then the
 * link set quietly. `alpha` fades them; `rise` slides them in; `reveal` pops
 * the headline in word by word (reels). With no layout (older posts) the panel
 * layout at the bottom is used.
 */
export function drawDesignWords(ctx: CanvasRenderingContext2D, W: number, H: number, spec: DrawSpec, o: { alpha?: number; rise?: number; reel?: boolean; link?: boolean; reveal?: number } = {}) {
  const reel = !!o.reel; const s = W / 1080;
  const layout: Layout = spec.layout ?? (spec.look === 'bold' ? 'band' : spec.look === 'dark' ? 'scrim' : 'card');
  const place: Place = spec.place ?? 'bottom';
  const zone = textZone(W, H, place, reel);
  const showLink = o.link !== false && !!spec.link;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, o.alpha ?? 1));
  ctx.translate(0, o.rise ?? 0);
  ctx.textBaseline = 'alphabetic';

  const margin = 72 * s;
  const cardIn = layout === 'card' ? 48 * s : 0;
  const inner = W - 2 * (margin + cardIn);
  const tx = margin + cardIn;

  // Headline size from its length: a few words get display size, a sentence comes down.
  const serif = spec.type === 'editorial';
  const maxPx = Math.round((serif ? (reel ? 124 : 112) : (reel ? 112 : 100)) * s);
  const minPx = Math.round((reel ? 64 : 56) * s);
  let headPx = maxPx; let lines: string[] = [];
  for (; headPx >= minPx; headPx -= Math.max(2, Math.round(4 * s))) {
    ctx.font = headFont(spec.type, headPx);
    lines = balancedLines((t) => ctx.measureText(t).width, spec.headline, inner, 9);
    if (lines.length <= (headPx > maxPx * 0.8 ? 2 : 3)) break;
  }
  headPx = Math.max(minPx, headPx);
  ctx.font = headFont(spec.type, headPx);
  lines = balancedLines((t) => ctx.measureText(t).width, spec.headline, inner, 3);
  const lh = headPx * (serif ? 1.06 : 1.04);
  const kickPx = Math.round(26 * s);
  const subPx = Math.round(38 * s);
  const linkPx = Math.round(28 * s);
  const kicker = spec.salon ? spec.salon.toUpperCase() : '';
  const gapKick = 24 * s, gapSub = 44 * s, gapLink = 20 * s;
  const blockH = (kicker ? kickPx + gapKick : 0) + lines.length * lh + gapSub + subPx + (showLink ? gapLink + linkPx : 0);
  const pad = (layout === 'card' ? 56 : 64) * s;
  const panelH = blockH + pad * 2;
  const y0 = place === 'bottom' ? zone.bottom - panelH : zone.top;
  const words = lines.flatMap((l) => l.split(' '));
  const times = wordTimes(words.length);
  const kinetic = o.reveal !== undefined;
  const after = kinetic ? Math.max(0, Math.min(1, ((o.reveal as number) - (times[times.length - 1] ?? 0) - 0.15) / 0.3)) : 1;

  let ink = '#FFFFFF'; let soft = 'rgba(255,255,255,.86)'; let kickInk = 'rgba(255,255,255,.8)'; let linkInk = 'rgba(255,255,255,.78)';
  if (layout === 'card') {
    // A paper card on the picture — solid, a soft long shadow, one accent rule. No glass.
    const x = 48 * s; const w = W - 96 * s; const r = 18 * s;
    ctx.save();
    ctx.shadowColor = 'rgba(15,18,28,.28)'; ctx.shadowBlur = 48 * s; ctx.shadowOffsetY = 18 * s;
    ctx.fillStyle = '#FBF8F3'; roundRect(ctx, x, y0, w, panelH, r); ctx.fill();
    ctx.restore();
    ink = '#16181F'; soft = '#4A4F5C'; kickInk = spec.accent; linkInk = '#6B7080';
  } else if (layout === 'band') {
    // A block of the salon's colour that holds the words, with room to breathe; the ink is whichever reads on it.
    const bandTop = place === 'bottom' ? y0 : (reel ? y0 : 0);
    const bandH = place === 'bottom' ? (reel ? panelH : H - bandTop) : (reel ? panelH : y0 + panelH);
    ctx.fillStyle = spec.accent; ctx.fillRect(0, bandTop, W, bandH);
    ink = inkForFill(spec.accent);
    const light = ink === '#FFFFFF';
    soft = light ? 'rgba(255,255,255,.86)' : 'rgba(20,23,31,.78)'; kickInk = light ? 'rgba(255,255,255,.72)' : 'rgba(20,23,31,.62)'; linkInk = soft;
  } else if (layout === 'scrim') {
    const g0 = place === 'bottom' ? y0 - 320 * s : (reel ? y0 - 120 * s : 0);
    const g1 = place === 'bottom' ? (reel ? zone.bottom + 120 * s : H) : y0 + panelH + 320 * s;
    const g = ctx.createLinearGradient(0, g0, 0, g1);
    // an eased ramp (several stops) so the dark comes in like a lens, not a stripe
    const stops = place === 'bottom' ? [[0, 0], [0.3, 0.18], [0.6, 0.55], [1, 0.82]] : [[0, 0.82], [0.4, 0.55], [0.7, 0.18], [1, 0]];
    for (const [at, a] of stops) g.addColorStop(at, `rgba(10,11,16,${a})`);
    ctx.fillStyle = g; ctx.fillRect(0, g0, W, g1 - g0);
  } else {
    // editorial: loose type; the ink follows the light actually behind it
    const l = regionLuma(ctx, tx, y0, inner, panelH);
    const k = inkOn(l);
    {
      // always a soft veil behind loose type: a busy picture (food, a full set) breaks letters even when its average light is fine
      const g = ctx.createLinearGradient(0, y0 - 140 * s, 0, y0 + panelH + 140 * s);
      const c = k.ink === 'dark' ? '251,248,243' : '10,11,16';
      const a = k.veil ? 0.72 : 0.5;
      g.addColorStop(0, `rgba(${c},0)`); g.addColorStop(0.25, `rgba(${c},${a})`); g.addColorStop(0.75, `rgba(${c},${a})`); g.addColorStop(1, `rgba(${c},0)`);
      ctx.fillStyle = g; ctx.fillRect(0, y0 - 140 * s, W, panelH + 280 * s);
    }
    if (k.ink === 'dark') { ink = '#16181F'; soft = '#3A3F4B'; kickInk = spec.accent; linkInk = '#4A4F5C'; }
    else { ctx.shadowColor = 'rgba(0,0,0,.32)'; ctx.shadowBlur = 18 * s; }
  }

  let y = y0 + pad;
  const base = ctx.globalAlpha;
  // the kicker: the salon's name, small and tracked
  if (kicker) {
    ctx.save();
    ctx.globalAlpha = base * after;
    ctx.font = bodyFont(kickPx, 700); ctx.fillStyle = kickInk;
    try { (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${Math.round(4 * s)}px`; } catch { /* older canvas: no tracking */ }
    ctx.fillText(kicker, tx, y + kickPx * 0.8);
    ctx.restore();
    y += kickPx + gapKick;
  }
  // the headline, word by word when kinetic
  y += headPx * 0.82;
  ctx.fillStyle = ink; ctx.font = headFont(spec.type, headPx);
  try { (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${serif ? 0 : -Math.round(headPx * 0.012)}px`; } catch { /* no tracking */ }
  let wi = 0; let lastW = 0;
  for (const line of lines) {
    let x = tx;
    for (const w of line.split(' ')) {
      const ww = ctx.measureText(w).width;
      const pop = kinetic ? popIn((o.reveal as number) - times[wi]) : { scale: 1, alpha: 1 };
      if (pop.alpha > 0) {
        ctx.save();
        ctx.globalAlpha = base * pop.alpha;
        ctx.translate(x + ww / 2, y - headPx * 0.35); ctx.scale(pop.scale, pop.scale); ctx.translate(-(x + ww / 2), -(y - headPx * 0.35));
        ctx.fillText(w, x, y);
        ctx.restore();
      }
      x += ww + ctx.measureText(' ').width; wi += 1;
    }
    lastW = x - tx - ctx.measureText(' ').width;
    y += lh;
  }
  try { (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = '0px'; } catch { /* no tracking */ }
  y -= lh;
  if (spec.fx?.includes('scribble') && lines.length) {
    // the underline sits under the last line's descenders, never through them
    const prog = kinetic ? ease(((o.reveal as number) - (times[times.length - 1] ?? 0)) / 0.45) : 1;
    if (prog > 0) scribble(ctx, tx - 4 * s, tx + Math.min(lastW, inner) + 4 * s, y + headPx * 0.3, layout === 'band' ? (ink === '#FFFFFF' ? 'rgba(255,255,255,.9)' : 'rgba(20,23,31,.7)') : hexA(spec.accent, 0.9), 8 * s, prog);
  }
  ctx.globalAlpha = base * after;
  y += gapSub + subPx * 0.95;
  ctx.fillStyle = soft; ctx.font = bodyFont(subPx, 500);
  ctx.fillText(spec.sub, tx, y);
  if (showLink) {
    y += gapLink + linkPx;
    ctx.font = bodyFont(linkPx, 600); ctx.fillStyle = linkInk;
    ctx.fillText(spec.link, tx, y);
  }
  ctx.globalAlpha = base;
  ctx.shadowColor = 'transparent';
  ctx.restore();
}

/** The closing card of a reel: the salon, the call to action, the link — in the trade's type. */
export function drawEndCard(ctx: CanvasRenderingContext2D, W: number, H: number, spec: DrawSpec, t: number) {
  const a = Math.min(1, t / 0.35);
  const s = W / 1080;
  ctx.save();
  ctx.globalAlpha = a;
  const g = ctx.createLinearGradient(0, 0, W, H);
  if (spec.type === 'editorial' || spec.type === 'clinical') { g.addColorStop(0, '#101318'); g.addColorStop(1, hexA(spec.accent, 1)); }
  else { g.addColorStop(0, spec.accent); g.addColorStop(1, '#0b1020'); }
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center';
  const rise = (1 - a) * 40 * s;
  const px = Math.round((spec.type === 'editorial' ? 96 : 88) * s);
  ctx.font = headFont(spec.type, px);
  const lines = wrapLines(ctx, spec.salon || spec.headline, W * 0.84, 3);
  const top = H * 0.42 - ((lines.length - 1) * px * 1.14) / 2 + rise;
  lines.forEach((l, i) => ctx.fillText(l, W / 2, top + i * px * 1.14));
  ctx.fillStyle = hexA('#ffffff', 0.85); ctx.fillRect(W / 2 - 40 * s, H * 0.52 + rise, 80 * s, 4 * s);
  ctx.font = bodyFont(Math.round(48 * s), 700);
  ctx.fillText(spec.sub, W / 2, H * 0.58 + rise);
  if (spec.link) {
    const pad = 40 * s; ctx.font = bodyFont(Math.round(36 * s), 600);
    const tw = ctx.measureText(spec.link).width;
    ctx.fillStyle = 'rgba(255,255,255,.16)';
    roundRect(ctx, W / 2 - tw / 2 - pad, H * 0.635 + rise, tw + pad * 2, 86 * s, 43 * s); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.fillText(spec.link, W / 2, H * 0.635 + rise + 56 * s);
  }
  ctx.restore();
}

/**
 * A subtitle line in the lower safe band of a reel — rt368: kinetic, the word
 * being said lit in the salon's colour, so the video reads with the sound off.
 */
export function drawSubtitle(ctx: CanvasRenderingContext2D, W: number, H: number, text: string, active?: string, accent = '#FFD43B') {
  const s = W / 1080;
  ctx.save();
  ctx.font = bodyFont(Math.round(62 * s), 700);
  const words = text.split(' ');
  const space = ctx.measureText(' ').width;
  const widths = words.map((w) => ctx.measureText(w).width);
  const total = Math.min(widths.reduce((a, b) => a + b, 0) + space * (words.length - 1), W * 0.88);
  const y = H * 0.7; const pad = 30 * s; const h = 98 * s;
  ctx.fillStyle = 'rgba(0,0,0,.55)';
  roundRect(ctx, W / 2 - total / 2 - pad, y - h * 0.72, total + pad * 2, h, 24 * s); ctx.fill();
  let x = W / 2 - total / 2; let lit = false;
  words.forEach((w, i) => {
    const on = !lit && active !== undefined && w.replace(/[.,!?…]/g, '').toLowerCase() === active.replace(/[.,!?…]/g, '').toLowerCase();
    if (on) { lit = true; ctx.fillStyle = hexA(accent, 1); roundRect(ctx, x - 10 * s, y - h * 0.6, widths[i] + 20 * s, h * 0.78, 14 * s); ctx.fill(); }
    ctx.fillStyle = on ? '#111111' : '#FFFFFF';
    ctx.fillText(w, x, y);
    x += widths[i] + space;
  });
  ctx.restore();
}
