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
let fonts = { sans: FALLBACK_SANS, serif: FALLBACK_SERIF };

/** The page hands over the families next/font loaded (their real, hashed names). */
export function setDesignFonts(f: { sans?: string; serif?: string }) {
  fonts = { sans: f.sans ? `${f.sans}, ${FALLBACK_SANS}` : fonts.sans, serif: f.serif ? `${f.serif}, ${FALLBACK_SERIF}` : fonts.serif };
}

/** Wait (briefly) for the faces a canvas needs; a canvas draws in a fallback face if they are not loaded yet. */
export async function fontsReady(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  const probe = (fam: string, w: number) => document.fonts.load(`${w} 48px ${fam}`, 'ĐẶT LỊCH ặ').catch(() => undefined);
  await Promise.race([
    Promise.all([probe(fonts.sans, 700), probe(fonts.sans, 500), probe(fonts.serif, 700)]),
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
export function bodyFont(px: number, weight = 500): string { return `${weight} ${px}px ${fonts.sans}`; }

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

/** The salon's name, small, at the corner away from the words. */
function salonTag(ctx: CanvasRenderingContext2D, W: number, H: number, s: number, spec: DrawSpec, place: Place, reel: boolean) {
  if (!spec.salon) return;
  ctx.save();
  ctx.font = bodyFont(Math.round(30 * s), 700);
  const tw = ctx.measureText(spec.salon).width;
  const pad = 22 * s; const h = 60 * s; const x = 40 * s;
  const y = place === 'bottom' ? (reel ? H * 0.12 : 40 * s) : (reel ? H * 0.78 - h : H - 40 * s - h);
  ctx.fillStyle = 'rgba(255,255,255,.93)';
  roundRect(ctx, x, y, tw + pad * 2 + 24 * s, h, h / 2); ctx.fill();
  ctx.fillStyle = spec.accent; ctx.beginPath(); ctx.arc(x + pad + 7 * s, y + h / 2, 7 * s, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#1F2430'; ctx.textBaseline = 'middle';
  ctx.fillText(spec.salon, x + pad + 24 * s, y + h / 2 + 1);
  ctx.restore();
}

// ------------------------------------------------------------------ the words

/**
 * The headline, the call to action and the booking link, laid out in the
 * spec's layout and place. `alpha` fades them; `rise` slides them in. With no
 * layout (older posts) the panel layout at the bottom is used.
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

  // rt368: type leads — a reel opens on oversized words, one idea at a time
  const headPx = Math.round((spec.type === 'editorial' ? (reel ? 104 : 86) : (reel ? 96 : 76)) * s);
  const lh = headPx * 1.12;
  const inner = W - 2 * 80 * s;
  ctx.font = headFont(spec.type, headPx);
  const lines = wrapLines(ctx, spec.headline, inner, 3);
  const subPx = Math.round(36 * s);
  const linkPx = Math.round(30 * s);
  const blockH = lines.length * lh + 18 * s + subPx * 1.3 + (showLink ? 18 * s + linkPx * 1.6 : 0);
  const pad = 44 * s;
  const panelH = blockH + pad * 2;
  const y0 = place === 'bottom' ? zone.bottom - panelH : zone.top;
  const tx = 80 * s;
  const words = lines.flatMap((l) => l.split(' '));
  const times = wordTimes(words.length);
  const kinetic = o.reveal !== undefined;
  const after = kinetic ? Math.max(0, Math.min(1, ((o.reveal as number) - (times[times.length - 1] ?? 0) - 0.15) / 0.3)) : 1;

  let ink = '#FFFFFF'; let soft = 'rgba(255,255,255,.9)'; let linkInk = '#FFFFFF';
  if (layout === 'card') {
    // rt368: frosted glass — the picture shows through, blurred, under a milky pane with a lit edge
    const x = 40 * s; const w = W - 80 * s; const r = 36 * s;
    ctx.save();
    roundRect(ctx, x, y0, w, panelH, r); ctx.clip();
    ctx.filter = `blur(${Math.round(26 * s)}px) saturate(1.35)`;
    ctx.drawImage(ctx.canvas, 0, -(o.rise ?? 0));
    ctx.filter = 'none';
    ctx.fillStyle = 'rgba(255,255,255,.66)'; ctx.fillRect(x, y0, w, panelH);
    const sheen = ctx.createLinearGradient(0, y0, 0, y0 + panelH);
    sheen.addColorStop(0, 'rgba(255,255,255,.35)'); sheen.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sheen; ctx.fillRect(x, y0, w, panelH * 0.5);
    ctx.restore();
    ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 2 * s; roundRect(ctx, x + s, y0 + s, w - 2 * s, panelH - 2 * s, r); ctx.stroke(); ctx.restore();
    ink = '#14171F'; soft = '#3D4452'; linkInk = '#14171F';
  } else if (layout === 'band') {
    const bandTop = place === 'bottom' ? y0 - 10 * s : (reel ? y0 : 0);
    const bandH = place === 'bottom' ? (reel ? panelH + 10 * s : H - bandTop) : (reel ? panelH : y0 + panelH);
    ctx.fillStyle = hexA(spec.accent, 0.94); ctx.fillRect(0, bandTop, W, bandH);
  } else if (layout === 'scrim') {
    const g0 = place === 'bottom' ? y0 - 260 * s : (reel ? y0 - 120 * s : 0);
    const g1 = place === 'bottom' ? (reel ? zone.bottom + 120 * s : H) : y0 + panelH + 260 * s;
    const g = ctx.createLinearGradient(0, g0, 0, g1);
    if (place === 'bottom') { g.addColorStop(0, 'rgba(8,10,18,0)'); g.addColorStop(0.55, 'rgba(8,10,18,.62)'); g.addColorStop(1, 'rgba(8,10,18,.86)'); }
    else { g.addColorStop(0, 'rgba(8,10,18,.86)'); g.addColorStop(0.45, 'rgba(8,10,18,.62)'); g.addColorStop(1, 'rgba(8,10,18,0)'); }
    ctx.fillStyle = g; ctx.fillRect(0, g0, W, g1 - g0);
  } else {
    // editorial: loose type; the ink follows the light actually behind it
    const l = regionLuma(ctx, tx, y0, inner, panelH);
    const k = inkOn(l);
    if (k.veil) {
      const g = ctx.createLinearGradient(0, y0 - 80 * s, 0, y0 + panelH + 80 * s);
      const c = k.ink === 'dark' ? '255,255,255' : '8,10,18';
      g.addColorStop(0, `rgba(${c},0)`); g.addColorStop(0.5, `rgba(${c},.55)`); g.addColorStop(1, `rgba(${c},0)`);
      ctx.fillStyle = g; ctx.fillRect(0, y0 - 80 * s, W, panelH + 160 * s);
    }
    if (k.ink === 'dark') { ink = '#15171E'; soft = '#2E3440'; linkInk = '#15171E'; }
    else { ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 14 * s; }
    ctx.fillStyle = spec.accent; ctx.fillRect(tx, y0 + pad - 26 * s, 72 * s, 6 * s);
  }

  // the headline, word by word when kinetic
  let y = y0 + pad + headPx * 0.86;
  ctx.fillStyle = ink; ctx.font = headFont(spec.type, headPx);
  let wi = 0; let lastW = 0;
  const base = ctx.globalAlpha;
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
  if (spec.fx?.includes('scribble') && lines.length) {
    const prog = kinetic ? ease(((o.reveal as number) - (times[times.length - 1] ?? 0)) / 0.45) : 1;
    if (prog > 0) scribble(ctx, tx - 6 * s, tx + Math.min(lastW, inner) + 6 * s, y - lh + headPx * 0.3, layout === 'band' ? 'rgba(255,255,255,.9)' : hexA(spec.accent, 0.9), 10 * s, prog);
  }
  ctx.globalAlpha = base * after;
  y += 18 * s - lh + subPx * 1.3;
  ctx.fillStyle = layout === 'card' ? spec.accent : soft; ctx.font = bodyFont(subPx, 700);
  ctx.fillText(spec.sub, tx, y);
  if (showLink) {
    y += 18 * s + linkPx * 1.4;
    ctx.font = bodyFont(linkPx, 600); ctx.fillStyle = linkInk;
    ctx.fillText(`→ ${spec.link}`, tx, y);
  }
  ctx.globalAlpha = base;
  ctx.shadowColor = 'transparent';
  salonTag(ctx, W, H, s, spec, place, reel);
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
