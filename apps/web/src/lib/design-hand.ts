/**
 * rt741 — THE WORKBENCH. What tells a designer's sheet from a generated one is not the layout, it is the hand: an edge
 * cut with scissors is never straight, ink sits unevenly on paper, a pen line swells and thins, big letters are set as
 * a lock-up where one word shouts and the others whisper. These are those things, drawn from a seeded stream so the
 * browser and the API print the same sheet — and seeded with the post itself, so no two posts are cut the same way.
 *
 *   paper   the sheet: fibres, a fold, a crumple, halftone dots
 *   window  coloured paper with a shape cut out of it, the photo showing through
 *   burst   a sticker with a cut star edge;  rays  a hand-painted sunburst
 *   pen     loose marks with a brush pen
 *   stamp   the shop's name run round a rubber stamp
 *   scan    the light a finished collage picks up when it is photographed
 * …and the lock-up (`setLock`) for headlines, the uneven print for cut-paper art, the scissor edge for photos and cards.
 */
import { ART, trace } from './design-art';
import { stream } from './design-occasion';

type Ctx = CanvasRenderingContext2D;
type Maker = (w: number, h: number) => HTMLCanvasElement;
export type PenShape = 'loop' | 'burst' | 'squiggle' | 'arrow' | 'curl' | 'under' | 'ring' | 'spark' | 'cross' | 'tick' | 'dash' | 'scratch' | 'heart' | 'crown' | 'grid' | 'string';

const TAU = Math.PI * 2;
/** A steady number from words (FNV-1a). Pure. */
export function seedOf(text: string): number { let h = 0x811c9dc5; for (const ch of text) { h ^= ch.codePointAt(0)!; h = Math.imul(h, 0x01000193); } return h >>> 0; }

// ------------------------------------------------------------------ edges

/** A rectangle cut with scissors: the corners wander, each side has a kink or two. Pure. */
export function cutEdge(x: number, y: number, w: number, h: number, seed: number, play = 0.012): [number, number][] {
  const r = stream(seed * 97 + 13); r(); const j = Math.min(w, h) * play; const o = () => (r() - 0.5) * 2 * j; const pts: [number, number][] = [];
  const side = (x0: number, y0: number, x1: number, y1: number) => {
    pts.push([x0 + o(), y0 + o()]); const n = 1 + Math.floor(r() * 2);
    for (let i = 1; i <= n; i += 1) { const t = (i + (r() - 0.5) * 0.5) / (n + 1); pts.push([x0 + (x1 - x0) * t + o() * 0.55, y0 + (y1 - y0) * t + o() * 0.55]); }
  };
  side(x, y, x + w, y); side(x + w, y, x + w, y + h); side(x + w, y + h, x, y + h); side(x, y + h, x, y); return pts;
}
/** The same rectangle torn by hand: a fine ragged edge that wanders. Pure. */
export function tornEdge(x: number, y: number, w: number, h: number, seed: number, rough: number): [number, number][] {
  const r = stream(seed * 131 + 7); r(); const pts: [number, number][] = []; let drift = 0;
  const side = (x0: number, y0: number, x1: number, y1: number, nx: number, ny: number) => {
    const n = Math.max(12, Math.round(Math.hypot(x1 - x0, y1 - y0) / (rough * 1.1)));
    for (let i = 0; i < n; i += 1) { drift = drift * 0.86 + (r() - 0.5) * rough * 0.9; const k = drift + (r() - 0.5) * rough * 0.7; pts.push([x0 + ((x1 - x0) * i) / n + nx * k, y0 + ((y1 - y0) * i) / n + ny * k]); }
  };
  side(x, y, x + w, y, 0, 1); side(x + w, y, x + w, y + h, 1, 0); side(x + w, y + h, x, y + h, 0, 1); side(x, y + h, x, y, 1, 0); return pts;
}
export function poly(ctx: Ctx, pts: readonly (readonly [number, number])[]) { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); }
/** Paper lies on paper: a tight dark line where it touches, and a soft fall of shade away from the light. */
export function lay(ctx: Ctx, s: number, path: () => void, fill: string, lift = 1) {
  ctx.save(); ctx.fillStyle = fill;
  ctx.shadowColor = 'rgba(28,18,10,.30)'; ctx.shadowBlur = 34 * s * lift; ctx.shadowOffsetX = 7 * s * lift; ctx.shadowOffsetY = 16 * s * lift; path(); ctx.fill();
  ctx.shadowColor = 'rgba(28,18,10,.34)'; ctx.shadowBlur = 5 * s; ctx.shadowOffsetX = 1.5 * s; ctx.shadowOffsetY = 3 * s; path(); ctx.fill(); ctx.restore();
}

// ------------------------------------------------------------------ ink

/** Worn print: specks and dry streaks knocked out of what is on `c`. */
function wear(c: HTMLCanvasElement, s: number, seed: number, amount = 1) {
  const x = c.getContext('2d')!; const r = stream(seed * 7 + 3); r(); x.save(); x.globalCompositeOperation = 'destination-out'; const area = (c.width * c.height) / (s * s);
  for (let i = 0; i < (area / 520) * amount; i += 1) { x.globalAlpha = 0.25 + r() * 0.65; const q = (0.7 + r() * r() * 3.4) * s; x.beginPath(); x.ellipse(r() * c.width, r() * c.height, q * (0.6 + r()), q * 0.6, r() * 3, 0, TAU); x.fill(); }
  x.lineCap = 'round';
  for (let i = 0; i < (area / 9000) * amount; i += 1) { x.globalAlpha = 0.18 + r() * 0.3; x.lineWidth = (0.6 + r() * 1.6) * s; const a = r() * c.width; const b = r() * c.height; const l = (18 + r() * 70) * s; x.beginPath(); x.moveTo(a, b); x.lineTo(a + l, b - l * 0.16 + (r() - 0.5) * 8 * s); x.stroke(); }
  x.restore();
}
/** Put a drawn scratch sheet down with an edge that is not ruler-clean: thin bands, each a hair out of place. */
function press(ctx: Ctx, c: HTMLCanvasElement, x: number, y: number, s: number, seed: number) {
  const r = stream(seed * 11 + 5); r(); const step = Math.max(2, Math.round(2.6 * s)); let d = 0;
  for (let yy = 0; yy < c.height; yy += step) { d = d * 0.7 + (r() - 0.5) * 1.5 * s; const h = Math.min(step, c.height - yy); ctx.drawImage(c, 0, yy, c.width, h, x + d, y + yy, c.width, h); }
}

/**
 * Cut-paper art printed as a linocut: each ink goes down on its own pass, the second a touch out of register, both worn
 * and with a carved edge.
 */
export function printArt(ctx: Ctx, make: Maker, name: string, x: number, y: number, w: number, h: number, tones: [string, string, string], o: { turn?: number; flip?: boolean; seed: number; s: number; lift?: boolean }) {
  const cuts = ART[name]; if (!cuts) return; const s = o.s; const m = Math.ceil(10 * s);
  ctx.save(); ctx.translate(x + w / 2, y + h / 2); if (o.turn) ctx.rotate((o.turn * Math.PI) / 180); if (o.flip) ctx.scale(-1, 1);
  // each run of cuts of one colour is a pass of its own, in the order they lie
  const runs: [string, string][][] = []; for (const c of cuts) { const last = runs[runs.length - 1]; if (last && last[0][0][0] === c[0][0]) last.push(c); else runs.push([c]); }
  runs.forEach((run, k) => {
    const c = make(Math.ceil(w) + m * 2, Math.ceil(h) + m * 2); const q = c.getContext('2d')!; q.translate(m, m); q.scale(w / 100, h / 100); q.lineCap = 'round'; q.lineJoin = 'round';
    for (const [tone, d] of run) { q.beginPath(); trace(q, d); const col = tones[Number(tone[0]) - 1] ?? tones[0]; if (tone[1] === 's') { q.lineWidth = Number(tone.slice(2)) * 1.15; q.strokeStyle = col; q.stroke(); } else { q.fillStyle = col; q.fill(); } }
    q.setTransform(1, 0, 0, 1, 0, 0); wear(c, s, o.seed + k, 0.8); const [dx, dy] = k === 0 ? [0, 0] : k % 2 ? [3, -2.2] : [-1.5, 2];
    if (o.lift && k === 0) { ctx.shadowColor = 'rgba(28,18,10,.3)'; ctx.shadowBlur = 12 * s; ctx.shadowOffsetX = 3 * s; ctx.shadowOffsetY = 6 * s; ctx.drawImage(c, -w / 2 - m, -h / 2 - m); ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0; }
    press(ctx, c, -w / 2 - m + dx * s, -h / 2 - m + dy * s, s, o.seed + k);
  });
  ctx.restore();
}

// ------------------------------------------------------------------ the pen

const curve = (p: [number, number][], n = 14): [number, number][] => { // through the points (Catmull–Rom)
  const out: [number, number][] = []; const g = (i: number) => p[Math.max(0, Math.min(p.length - 1, i))];
  for (let i = 0; i < p.length - 1; i += 1) for (let k = 0; k < n; k += 1) { const t = k / n; const [a, b, c, d] = [g(i - 1), g(i), g(i + 1), g(i + 2)]; const f = (q: 0 | 1) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t); out.push([f(0), f(1)]); }
  out.push(p[p.length - 1]); return out;
};
/** The strokes of a mark, in a unit box. */
export function strokesOf(shape: PenShape, r: () => number): [number, number][][] {
  const j = (v: number, a = 0.03) => v + (r() - 0.5) * 2 * a; const P = (...p: number[]) => { const o: [number, number][] = []; for (let i = 0; i < p.length; i += 2) o.push([j(p[i]), j(p[i + 1])]); return o; };
  const oval = (turns: number, start: number, grow = 0): [number, number][] => Array.from({ length: Math.round(turns * 26) }, (_, i) => { const a = start + (i / 26) * TAU; const k = 0.46 + grow * (i / 26); return [0.5 + Math.cos(a) * k * j(1, 0.015), 0.5 + Math.sin(a) * k * j(1, 0.015)] as [number, number]; });
  switch (shape) {
    case 'ring': return [oval(1.22, -2.5, 0.035)];
    case 'loop': return [oval(2.15, -2.3, 0.025)];
    case 'burst': return Array.from({ length: 15 }, (_, i) => { const a = (i / 15) * TAU + (r() - 0.5) * 0.14; const a0 = 0.17 + r() * 0.05; const b0 = (i % 2 ? 0.36 : 0.48) + (r() - 0.5) * 0.06; return [[0.5 + Math.cos(a) * a0, 0.5 + Math.sin(a) * a0], [0.5 + Math.cos(a) * b0, 0.5 + Math.sin(a) * b0]] as [number, number][]; });
    case 'spark': return [P(0.5, 0.02, 0.5, 0.36), P(0.14, 0.2, 0.32, 0.46), P(0.88, 0.18, 0.7, 0.44)].map((s) => curve(s, 6));
    case 'squiggle': return [curve(Array.from({ length: 9 }, (_, i) => [i / 8, i % 2 ? j(0.12, 0.08) : j(0.88, 0.08)] as [number, number]))];
    case 'arrow': return [curve(P(0.02, 0.2, 0.3, 0.02, 0.66, 0.2, 0.9, 0.86)), curve(P(0.58, 0.72, 0.76, 0.8, 0.92, 0.9), 6), curve(P(0.92, 0.9, 0.95, 0.68, 1, 0.5), 6)];
    case 'curl': return [curve(P(0.02, 0.12, 0.34, 0.12, 0.56, 0.36, 0.44, 0.62, 0.26, 0.5, 0.4, 0.26, 0.72, 0.36, 0.92, 0.9)), curve(P(0.66, 0.8, 0.8, 0.84, 0.93, 0.92), 6), curve(P(0.93, 0.92, 0.95, 0.74, 1, 0.6), 6)];
    case 'under': return [curve(P(0, 0.4, 0.34, 0.2, 0.7, 0.24, 1, 0.12)), curve(P(0.96, 0.4, 0.6, 0.5, 0.3, 0.62, 0.1, 0.86))];
    case 'cross': return [curve(P(0.06, 0.06, 0.5, 0.48, 0.95, 0.94)), curve(P(0.92, 0.04, 0.48, 0.52, 0.06, 0.95))];
    case 'tick': return [curve(P(0.02, 0.56, 0.2, 0.7, 0.34, 0.94, 0.6, 0.42, 1, 0.02))];
    case 'dash': return Array.from({ length: 5 }, (_, i) => curve(P(0.02 + i * 0.2, 0.5, 0.12 + i * 0.2, 0.44), 4));
    case 'scratch': return [curve(Array.from({ length: 15 }, (_, i) => [i % 2 ? j(0.98, 0.03) : j(0.02, 0.03), i / 14] as [number, number]), 8)];
    case 'heart': return [curve([[0.5, 0.3], [0.34, 0.04], [0.06, 0.12], [0.08, 0.46], [0.5, 0.96], [0.92, 0.5], [0.96, 0.14], [0.68, 0.02], [0.47, 0.34]].map(([a, b]) => [j(a, 0.015), j(b, 0.015)] as [number, number]))];
    case 'crown': return [curve(P(0.04, 0.92, 0.02, 0.2), 6), P(0.02, 0.2, 0.28, 0.62, 0.5, 0.04, 0.72, 0.62, 0.98, 0.18, 0.94, 0.92, 0.04, 0.9)];
    case 'grid': return [...[0, 0.25, 0.5, 0.75, 1].map((v) => curve(P(0, v, 0.5, v, 1, v), 4)), ...[0, 0.1429, 0.2857, 0.4286, 0.5714, 0.7143, 0.8571, 1].map((v) => curve(P(v, 0, v, 0.5, v, 1), 4))].map((s) => s.map(([a, b]) => [a, b] as [number, number]));
    default: return [curve(P(0, 0.1, 0.24, 0.5, 0.5, 0.62, 0.78, 0.5, 1, 0.06))]; // string
  }
}
/** Loose marks with a brush pen: the line swells, thins and runs a little dry. */
export function drawPen(ctx: Ctx, shape: PenShape, x: number, y: number, w: number, h: number, c: string, t: number, seed: number, o: { turn?: number; flip?: boolean } = {}) {
  const r = stream(seed * 17 + 9); r(); ctx.save(); ctx.translate(x + w / 2, y + h / 2); if (o.turn) ctx.rotate((o.turn * Math.PI) / 180); if (o.flip) ctx.scale(-1, 1); ctx.translate(-w / 2, -h / 2);
  ctx.strokeStyle = c; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; const thin = shape === 'grid' || shape === 'string';
  for (const st of strokesOf(shape, r)) {
    let v = 0.7 + r() * 0.3; const n = st.length;
    for (let i = 1; i < n; i += 1) { v = v * 0.8 + (0.62 + r() * 0.62) * 0.2; const u = i / n; const taper = thin ? 1 : Math.min(1, 0.45 + u * 5) * Math.min(1, 0.3 + (1 - u) * 4.5); ctx.lineWidth = Math.max(0.6, t * v * taper * (thin ? 1 : 1.2)); ctx.beginPath(); ctx.moveTo(st[i - 1][0] * w, st[i - 1][1] * h); ctx.lineTo(st[i][0] * w, st[i][1] * h); ctx.stroke(); }
  }
  ctx.restore();
}

// ------------------------------------------------------------------ paper, windows, stickers, the stamp

export function drawPaper(ctx: Ctx, kind: string, x: number, y: number, w: number, h: number, s: number, seed: number, c: string, a = 1) {
  const r = stream(seed * 23 + 1); r(); ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  if (kind === 'halftone') { // dots growing toward the lower corner
    const g = 17 * s; ctx.fillStyle = c; ctx.globalAlpha = a; for (let i = 0, yy = y; yy < y + h + g; yy += g * 0.87, i += 1) for (let xx = x + (i % 2 ? g / 2 : 0); xx < x + w + g; xx += g) { const k = ((xx - x) / w + (yy - y) / h) / 2; const q = g * 0.62 * Math.max(0, k * 1.25 - 0.32); if (q > 0.7) { ctx.beginPath(); ctx.arc(xx, yy, q, 0, TAU); ctx.fill(); } }
  } else if (kind === 'fold') {
    for (const [v, up] of [[0.5, true], [0.34, false], [0.67, false]] as const) { const at = (up ? x + w * v : y + h * v) + (r() - 0.5) * 12 * s; for (const [d, col] of [[-1, `rgba(255,255,255,${0.34 * a})`], [1, `rgba(40,25,10,${0.2 * a})`]] as const) { const z = 26 * s; const g = up ? ctx.createLinearGradient(at, 0, at + d * z, 0) : ctx.createLinearGradient(0, at, 0, at + d * z); g.addColorStop(0, col); g.addColorStop(1, 'rgba(128,128,128,0)'); ctx.fillStyle = g; if (up) ctx.fillRect(Math.min(at, at + d * z), y, z, h); else ctx.fillRect(x, Math.min(at, at + d * z), w, z); } }
  } else if (kind === 'crumple') {
    for (let i = 0; i < 90; i += 1) { const px = x + r() * w; const py = y + r() * h; const q = (90 + r() * 260) * s; const t = r() * TAU; ctx.fillStyle = r() > 0.5 ? `rgba(255,255,255,${0.07 * a})` : `rgba(0,0,0,${0.09 * a})`; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + Math.cos(t) * q, py + Math.sin(t) * q); ctx.lineTo(px + Math.cos(t + 0.7 + r()) * q * 0.8, py + Math.sin(t + 0.7 + r()) * q * 0.8); ctx.closePath(); ctx.fill(); }
  } else { // fibre
    ctx.lineCap = 'round';
    for (let i = 0; i < 520; i += 1) { const px = x + r() * w; const py = y + r() * h; const l = (8 + r() * 34) * s; const t = r() * TAU; ctx.globalAlpha = (0.05 + r() * 0.13) * a; ctx.strokeStyle = r() > 0.42 ? '#5B4630' : '#FFFFFF'; ctx.lineWidth = (0.7 + r() * 1.1) * s; ctx.beginPath(); ctx.moveTo(px, py); ctx.quadraticCurveTo(px + Math.cos(t) * l * 0.5 + (r() - 0.5) * 12 * s, py + Math.sin(t) * l * 0.5 + (r() - 0.5) * 12 * s, px + Math.cos(t) * l, py + Math.sin(t) * l); ctx.stroke(); }
    for (let i = 0; i < 2400; i += 1) { ctx.globalAlpha = (0.03 + r() * 0.06) * a; ctx.fillStyle = r() > 0.5 ? '#2A1A0A' : '#FFFFFF'; const q = (0.8 + r() * 1.9) * s; ctx.fillRect(x + r() * w, y + r() * h, q, q); }
  }
  ctx.restore();
}

/** Shapes a window can be cut to: the outline of a piece of art, or a plain one. */
function holePath(ctx: Ctx, shape: string, x: number, y: number, w: number, h: number, seed: number) {
  ctx.beginPath();
  if (shape === 'round') { const r = stream(seed + 5); r(); for (let i = 0; i <= 40; i += 1) { const a = (i / 40) * TAU; const k = 1 + (i % 40 ? (r() - 0.5) * 0.012 : 0); const p: [number, number] = [x + w / 2 + (Math.cos(a) * w * k) / 2, y + h / 2 + (Math.sin(a) * h * k) / 2]; if (i) ctx.lineTo(...p); else ctx.moveTo(...p); } ctx.closePath(); return; }
  if (shape === 'arch') { const q = w / 2; ctx.moveTo(x, y + h); ctx.lineTo(x + 4, y + q); ctx.bezierCurveTo(x, y + q * 0.42, x + q * 0.46, y, x + q, y); ctx.bezierCurveTo(x + q * 1.5, y, x + w, y + q * 0.4, x + w, y + q); ctx.lineTo(x + w - 5, y + h); ctx.closePath(); return; }
  if (shape === 'torn') { poly(ctx, tornEdge(x, y, w, h, seed, Math.min(w, h) * 0.028)); return; }
  if (shape === 'petals') { const n = 9; for (let i = 0; i < n; i += 1) { const a = (i / n) * TAU; ctx.moveTo(x + w / 2 + Math.cos(a) * w * 0.33 + w * 0.18, y + h / 2 + Math.sin(a) * h * 0.33); ctx.ellipse(x + w / 2 + Math.cos(a) * w * 0.33, y + h / 2 + Math.sin(a) * h * 0.33, w * 0.18, h * 0.18, 0, 0, TAU); } ctx.moveTo(x + w * 0.86, y + h / 2); ctx.ellipse(x + w / 2, y + h / 2, w * 0.36, h * 0.36, 0, 0, TAU); return; }
  ctx.save(); ctx.translate(x, y); ctx.scale(w / 100, h / 100);
  for (const [tone, d] of ART[shape] ?? []) if (tone === '1') trace(ctx, d); else if (shape === 'pumpkin' && tone === '2') trace(ctx, d);
  ctx.restore();
}
/** A sheet of coloured paper laid over the photo with a shape cut out of it: a white core at the cut, a shade inside. */
export function drawWindow(ctx: Ctx, make: Maker, W: number, H: number, l: { x: number; y: number; w: number; h: number }, shape: string, c: string, s: number, seed: number, texture?: string) {
  const sheet = make(W, H); const q = sheet.getContext('2d')!; q.fillStyle = c; q.fillRect(0, 0, W, H); drawPaper(q, texture ?? 'fibre', 0, 0, W, H, s, seed, c, 1);
  q.save(); q.lineJoin = 'round'; q.strokeStyle = 'rgba(255,253,246,.94)'; q.lineWidth = 13 * s; holePath(q, shape, l.x, l.y, l.w, l.h, seed); q.stroke(); q.restore();
  q.globalCompositeOperation = 'destination-out'; q.fillStyle = '#000'; holePath(q, shape, l.x, l.y, l.w, l.h, seed); q.fill(); 
  ctx.save(); ctx.shadowColor = 'rgba(20,12,6,.5)'; ctx.shadowBlur = 30 * s; ctx.shadowOffsetX = 9 * s; ctx.shadowOffsetY = 15 * s; ctx.drawImage(sheet, 0, 0); ctx.restore();
}
export function drawBurst(ctx: Ctx, x: number, y: number, r0: number, n: number, c: string, s: number, seed: number, deep = 0.13) {
  const r = stream(seed * 31 + 2); r(); const pts = Array.from({ length: n * 2 }, (_, i) => { const a = (i / (n * 2)) * TAU + (r() - 0.5) * 0.03; const k = r0 * (i % 2 ? 1 - deep : 1) * (1 + (r() - 0.5) * 0.045); return [x + Math.cos(a) * k, y + Math.sin(a) * k] as [number, number]; });
  lay(ctx, s, () => poly(ctx, pts), c, 0.8);
}
export function drawRays(ctx: Ctx, x: number, y: number, R: number, n: number, c: string, seed: number, a = 1) {
  const r = stream(seed * 37 + 4); r(); ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = c; for (let i = 0; i < n; i += 1) { const t = (i / n) * TAU + (r() - 0.5) * 0.05; const h = (TAU / n) * (0.2 + r() * 0.09); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(t - h) * R, y + Math.sin(t - h) * R); ctx.lineTo(x + Math.cos(t + h) * R, y + Math.sin(t + h) * R); ctx.closePath(); ctx.fill(); } ctx.restore();
}

/** The shop's name run round a rubber stamp, its trade's piece in the middle; printed a little unevenly. */
export function drawStamp(ctx: Ctx, make: Maker, name: string, piece: string, x: number, y: number, R: number, c: string, s: number, seed: number, font: (px: number) => string, turn = -10, ground?: string) {
  const z = Math.ceil(R * 2.24); const sheet = make(z, z); const q = sheet.getContext('2d')!; const m = z / 2; q.translate(m, m);
  q.strokeStyle = c; q.fillStyle = c; q.lineWidth = R * 0.042; q.beginPath(); q.arc(0, 0, R, 0, TAU); q.stroke(); q.lineWidth = R * 0.018; q.beginPath(); q.arc(0, 0, R * 0.63, 0, TAU); q.stroke();
  const unit = `${name.trim().toLocaleUpperCase('vi')}  •  `; const at = R * 0.735; const round = TAU * at; let px = R * 0.225; q.font = font(px); q.textAlign = 'center'; q.textBaseline = 'alphabetic';
  let times = Math.max(1, Math.round(round / Math.max(1, q.measureText(unit).width))); if (q.measureText(unit).width > round) { px *= round / q.measureText(unit).width; times = 1; } q.font = font(px);
  const text = Array.from(unit.repeat(times)); const widths = text.map((ch) => q.measureText(ch).width); const gap = (round - widths.reduce((p, v) => p + v, 0)) / text.length; let run = 0;
  text.forEach((ch, i) => { const a = ((run + (widths[i] + gap) / 2) / round) * TAU - Math.PI / 2; run += widths[i] + gap; q.save(); q.rotate(a + Math.PI / 2); q.fillText(ch, 0, -at + px * 0.06); q.restore(); });
  q.save(); const k = (R * 0.74) / 100; q.scale(k, k); q.translate(-50, -50); q.lineCap = 'round'; q.lineJoin = 'round'; for (const [tone, d] of ART[piece] ?? []) { if (tone[0] === '3') continue; q.beginPath(); trace(q, d); if (tone[1] === 's') { q.lineWidth = Number(tone.slice(2)) * 1.2; q.stroke(); } else q.fill(); } q.restore();
  q.setTransform(1, 0, 0, 1, 0, 0); wear(sheet, s, seed, 1.1);
  ctx.save(); ctx.translate(x, y); ctx.rotate((turn * Math.PI) / 180); if (ground) { ctx.save(); lay(ctx, s, () => { ctx.beginPath(); ctx.arc(0, 0, R * 1.09, 0, TAU); }, ground, 0.6); ctx.restore(); } press(ctx, sheet, -m, -m, s, seed); ctx.restore();
}

/** Strip of paper tape: jagged ends, a little see-through, with the streaks of its paper. */
export function drawTape(ctx: Ctx, x: number, y: number, w: number, c: string, s: number, seed: number, turn = 0) {
  const r = stream(seed * 41 + 6); r(); const h = Math.min(w * 0.34, 74 * s); ctx.save(); ctx.translate(x, y); ctx.rotate((turn * Math.PI) / 180);
  const pts: [number, number][] = []; const n = 7; for (let i = 0; i <= n; i += 1) pts.push([-w / 2 + (i % 2 ? 0 : 7 * s) + r() * 4 * s, -h / 2 + (h * i) / n]); for (let i = n; i >= 0; i -= 1) pts.push([w / 2 - (i % 2 ? 0 : 7 * s) - r() * 4 * s, -h / 2 + (h * i) / n]);
  ctx.save(); ctx.shadowColor = 'rgba(30,20,10,.28)'; ctx.shadowBlur = 7 * s; ctx.shadowOffsetX = 2 * s; ctx.shadowOffsetY = 4 * s; ctx.globalAlpha = 0.86; ctx.fillStyle = c; poly(ctx, pts); ctx.fill(); ctx.restore();
  poly(ctx, pts); ctx.clip(); for (let i = 0; i < 13; i += 1) { ctx.globalAlpha = 0.05 + r() * 0.1; ctx.fillStyle = r() > 0.5 ? '#FFFFFF' : '#5A3E1E'; ctx.fillRect(-w / 2, -h / 2 + r() * h, w, (0.8 + r() * 3) * s); } for (let i = 0; i < 4; i += 1) { ctx.globalAlpha = 0.08; ctx.fillStyle = '#000'; ctx.fillRect(-w / 2 + r() * w, -h / 2, 1.6 * s, h); } ctx.restore();
}
/** The light a collage picks up when it is photographed: brighter up left, deeper at the far corner, dust on the glass. */
export function drawScan(ctx: Ctx, W: number, H: number, s: number, seed: number) {
  ctx.save(); const g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, 'rgba(255,248,230,.10)'); g.addColorStop(0.45, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(38,20,8,.13)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const r = stream(seed * 43 + 8); r(); for (let i = 0; i < 1500; i += 1) { ctx.globalAlpha = 0.03 + r() * 0.06; ctx.fillStyle = r() > 0.5 ? '#FFFFFF' : '#000000'; const q = (0.8 + r() * 1.7) * s; ctx.fillRect(r() * W, r() * H, q, q); } ctx.restore();
}

// ------------------------------------------------------------------ the lock-up

const SMALL = new Set(('a an the of to for in on at by and or but with from your you we our us is are be it its this that these those as so if when how why what which who would will can do does did not no one than then there here her his she he they them my me very just only '
  + 'và của cho với tại từ đến trong ngoài trên dưới là có không một những các này đó khi thì mà nên để vì sao như cũng đã đang sẽ được bị bởi hay hoặc nào gì ai đâu bao nhiêu mấy rất hơn nhất cùng về ra vào lên xuống lại đi theo sau trước giữa còn chỉ '
  + 'le la les un une des du de et ou pour avec dans sur au aux en ce cette ces votre vos notre nos vous nous est sont qui que quoi comment pourquoi').split(' '));
/** Vietnamese words that finish the word before them ("tuần này", "quay lại", "kiểu nào"): they take its size, and never start a line alone */
const CLING = new Set('này đó nào gì lại hơn nhất lên ra'.split(' '));
const bare = (w: string) => w.toLocaleLowerCase('vi').replace(/[^\p{L}\p{N}]/gu, '');
export interface LockLine { t: string; big: boolean }
/** Vietnamese pairs that are one word: a line never breaks inside them */
const PAIRS = new Set(('cảm ơn|mùa xuân|mùa hè|mùa thu|mùa đông|khuyến mãi|ưu đãi|dịch vụ|khách hàng|thư giãn|chăm sóc|giảm giá|sản phẩm|trải nghiệm|làm đẹp|móng tay|móng chân|nối mi|làn da|mái tóc|đầu tiên|sinh nhật|quà tặng|giáng sinh|năm mới|trung thu|cuối tuần|hôm nay|ngày mai|buổi sáng|buổi tối|sáng nay|gia đình|bạn bè|món ăn|thực đơn|cà phê|trà sữa|ngôi nhà|căn hộ|nha khoa|nụ cười|răng miệng|gội đầu|dưỡng sinh|đặt lịch|đặt bàn|giữ chỗ|người làm|kỹ thuật|tay nghề|không gian|câu hỏi|quy trình|kết quả|thực tế|tự nhiên|nhẹ nhàng|thoải mái|hoá trang|hóa trang|quây quần|đêm rằm|yêu thích|yêu thương|ghé thăm|hẹn hò|bí quyết|mẹo nhỏ|phụ nữ').split('|'));
const pair = (x: string, y: string) => PAIRS.has(`${bare(x)} ${bare(y)}`);
const halved = (list: string[]): [string, string] => {
  let k = 1; let d = Infinity;
  for (let i = 1; i < list.length; i += 1) { const q = Math.abs(list.slice(0, i).join(' ').length - list.slice(i).join(' ').length) + (pair(list[i - 1], list[i]) ? 100 : 0) + (CLING.has(bare(list[i])) ? 40 : 0); if (q < d) { d = q; k = i; } }
  return [list.slice(0, k).join(' '), list.slice(k).join(' ')];
};
/**
 * How a line of copy may be set as a lock-up: the words that carry it stand together and large, the small words sit
 * around them. In Vietnamese one word is often two syllables, so a whole run between small words is kept together —
 * never a word split from its half. Two settings are given when the large words can also be stacked; the setter takes
 * the one that fills its place better. Pure.
 */
/** rt770: a shop's name is one thing ("Pedi N Nails West" was set as "Pedi" in script and "N Nails West" in capitals): inside `name` no line breaks and no face changes. Pure. */
const TIE = '\uE000'; const untie = (x: string) => x.split(TIE).join(' ');
export function tied(text: string, name?: string | null): string {
  const n = String(name ?? '').trim().split(/\s+/).filter(Boolean); if (n.length < 2) return text; const rx = new RegExp(n.map((v) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'), 'giu'); return text.replace(rx, (m) => m.trim().split(/\s+/).join(TIE));
}
/** The words of a text with the shop's name as one of them. Pure. */
export const wordsOf = (text: string, name?: string | null): string[] => tied(text, name).split(/\s+/).filter(Boolean).map(untie);
export function lockSettings(text: string, /** the shop's name, kept whole */ name?: string | null): LockLine[][] {
  const w = tied(text, name).trim().split(/\s+/).filter(Boolean); const k = name ? w.findIndex((v) => v.includes(TIE)) : -1; if (k < 0) return settingsOf(w);
  // the name on a line of its own and the rest on theirs, all in the heavy face: a name in script cannot be read, and set large
  // alone it would leave what the post is about in small letters
  const line = (list: string[]): LockLine[] => { const t = list.map(untie).join(' '); return !t ? [] : (t.length <= 20 || list.length < 2 ? [t] : halved(list)).map((v) => ({ t: untie(v), big: true })); };
  return [[...line(w.slice(0, k)), { t: untie(w[k]), big: true }, ...line(w.slice(k + 1))]];
}
function settingsOf(w: string[]): LockLine[][] {
  const text = w.join(' '); if (!w.length) return [];
  const vi = /[ăâđêôơưàáạảãèéẹẻẽìíịỉĩòóọỏõùúụủũỳýỵỷỹếềệểễốồộổỗớờợởỡứừựửữấầậẩẫắằặẳẵ]/i.test(text.normalize('NFC')); const stop = (x: string) => /[,.:;!?]$/.test(x);
  const tiny: boolean[] = []; w.forEach((x, i) => tiny.push(vi && i > 0 && CLING.has(bare(x)) && !stop(w[i - 1]) ? tiny[i - 1] : SMALL.has(bare(x)) || !bare(x)));
  let a = 0; let b = w.length - 1; let best = -1;
  for (let i = 0; i < w.length; i += 1) {
    if (tiny[i]) continue;
    for (let j = i; j < w.length && !tiny[j] && (j === i || !stop(w[j - 1])); j += 1) {
      if (vi && ((i > 0 && !tiny[i - 1] && !stop(w[i - 1])) || (j + 1 < w.length && !tiny[j + 1] && !stop(w[j])))) continue; // the whole run, or nothing
      const len = w.slice(i, j + 1).join(' ').length; const score = Math.min(len, 13) - Math.max(0, len - 13) * (vi ? 0.4 : 1.2) + (j === w.length - 1 ? 0.6 : 0); if (score > best) { best = score; a = i; b = j; }
    }
  }
  while (a > 0 && w.slice(0, a).join(' ').length <= 3) a -= 1; // no "A" left standing on a line of its own
  if (w.length - 1 - b > 0 && w.slice(b + 1).join(' ').length <= 3) b = w.length - 1;
  const around = (list: string[]): LockLine[] => { const t = list.join(' '); return !t ? [] : (t.length <= 24 || list.length < 2 ? [t] : halved(list)).map((x) => ({ t: x, big: false })); };
  const run = w.slice(a, b + 1); const one = run.join(' '); const before = around(w.slice(0, a)); const after = around(w.slice(b + 1)); const out: LockLine[][] = [];
  if (one.length <= 16 || run.length < 2) out.push([...before, { t: one, big: true }, ...after]);
  if (run.length >= 2 && !(run.length === 2 && one.length <= 16 && pair(run[0], run[1]))) out.push([...before, ...halved(run).map((t) => ({ t, big: true })), ...after]);
  // one short word would stand alone and small ("Chỉ một NGÀY trong năm"): the whole line, in two, may read better
  const all = w.join(' '); if (vi && w.length >= 3 && all.length <= 26 && one.length <= all.length * 0.4) out.push(halved(w).map((t) => ({ t, big: true })));
  return out;
}

export interface LockStyle { /** the shop's name, kept whole */ name?: string; big: (px: number) => string; small: (px: number) => string; bigCaps: boolean; smallCaps: boolean; c: string; c2: string; /** the second impression, a touch out of register */ off?: string; align: 'left' | 'center' | 'right'; mark?: 'under' | 'ring' | 'swipe'; markC?: string; worn?: boolean; smallScale?: number; /** a thin script gets a little more ink */ fatBig?: number; fatSmall?: number }
/** Set a lock-up in a box: every line measured by its real ink, stacked tight, the whole brought to the size the box takes. */
export function setLock(ctx: Ctx, make: Maker, text: string, x: number, y: number, w: number, h: number, maxPx: number, st: LockStyle, s: number, seed: number, valign: 'top' | 'middle' | 'bottom') {
  const settings = lockSettings(text, st.name); if (!settings.length) return; const q = make(8, 8).getContext('2d')!;
  const at = (l: LockLine, px: number) => { q.font = (l.big ? st.big : st.small)(px); const t = (l.big ? st.bigCaps : st.smallCaps) ? l.t.toLocaleUpperCase('vi') : l.t; const m = q.measureText(t); return { t, w: m.width, up: m.actualBoundingBoxAscent, down: m.actualBoundingBoxDescent }; };
  const k = st.smallScale ?? 0.42; const gap = 0.13; type Set = { m: ReturnType<typeof at>; px: number; big: boolean }[];
  const fit = (lines: LockLine[]): { set: Set; total: number; ink: number } => {
    // the large lines run to the full measure when they can; the small ones stay a set step below the largest
    const bigPx = lines.map((l) => (l.big ? Math.min(maxPx, (w * 0.985 * 100) / Math.max(1, at(l, 100).w)) : 0)); const top = Math.max(...bigPx);
    const px = lines.map((l, i) => (l.big ? Math.max(Math.min(bigPx[i], top), Math.min(bigPx[i], top * 0.62)) : Math.min(top * k, maxPx * k, (w * 0.94 * 100) / Math.max(1, at(l, 100).w))));
    let scale = 1; let set: Set = []; let total = 0;
    for (let i = 0; i < 7; i += 1) { set = lines.map((l, n) => ({ m: at(l, px[n] * scale), px: px[n] * scale, big: l.big })); total = set.reduce((p, l, n) => p + l.m.up + l.m.down + (n ? gap * Math.min(l.px, set[n - 1].px) + 4 * s : 0), 0); if (total <= h) break; scale *= Math.max(0.55, (h / total) * 0.995); }
    return { set, total, ink: set.reduce((p, l) => p + l.m.w * (l.m.up + l.m.down) * (l.big ? 1 : 0.7), 0) };
  };
  const { set, total } = settings.map(fit).sort((a, b) => b.ink - a.ink)[0];
  const pad = Math.ceil(40 * s); const sheet = make(Math.ceil(w) + pad * 2, Math.ceil(total) + pad * 2); const d = sheet.getContext('2d')!; const under = make(sheet.width, sheet.height); const u = under.getContext('2d')!; d.textBaseline = 'alphabetic'; d.textAlign = 'left'; u.textBaseline = 'alphabetic'; let yy = pad;
  const oy = valign === 'top' ? y : valign === 'bottom' ? y + h - total : y + (h - total) / 2; const marks: (() => void)[] = []; const swipes: (() => void)[] = [];
  set.forEach((l, i) => {
    if (i) yy += gap * Math.min(l.px, set[i - 1].px) + 4 * s; const base = yy + l.m.up; const slack = Math.max(0, w - l.m.w);
    // small words do not all start at the margin: the ones above lean in, the ones below run out to the far side
    const lean = l.big || st.align !== 'left' ? 0 : i === 0 ? Math.min(slack, l.px * 0.18) : Math.min(slack, slack * (set.slice(0, i).some((b) => b.big) ? 0.62 : 0.1));
    const xx = pad + (st.align === 'center' ? slack / 2 : st.align === 'right' ? slack - lean : lean);
    d.font = (l.big ? st.big : st.small)(l.px); if (l.big && st.off) { u.font = d.font; u.fillStyle = st.off; u.fillText(l.m.t, xx + 7 * s, base + 7 * s); } d.fillStyle = l.big ? st.c : st.c2; d.fillText(l.m.t, xx, base); const fat = (l.big ? st.fatBig : st.fatSmall) ?? 0; if (fat) { d.lineWidth = l.px * fat; d.lineJoin = 'round'; d.strokeStyle = d.fillStyle; d.strokeText(l.m.t, xx, base); }
    // (a stroke under a line that has another right beneath it reads as that line struck out: it is left off)
    if (l.big && st.mark && !(st.mark === 'under' && i < set.length - 1) && i === set.map((v) => v.big).lastIndexOf(true)) { const X = x - pad + xx; const Y = oy - pad + base; const mc = st.markC ?? st.c2; if (st.mark === 'swipe') swipes.push(() => { ctx.save(); ctx.globalAlpha = 0.9; drawPen(ctx, 'string', X - l.px * 0.1, Y - l.px * 0.34, l.m.w + l.px * 0.2, l.px * 0.16, mc, l.px * 0.4, seed + 3); ctx.restore(); }); else marks.push(() => (st.mark === 'ring' ? drawPen(ctx, 'ring', X - l.px * 0.28, Y - l.m.up - l.px * 0.16, l.m.w + l.px * 0.56, l.m.up + l.m.down + l.px * 0.32, mc, Math.max(5 * s, l.px * 0.045), seed + 4) : drawPen(ctx, 'under', X, Y + Math.max(l.m.down, l.px * 0.05), l.m.w, l.px * 0.2, mc, Math.max(6 * s, l.px * 0.06), seed + 5))); }
    yy = base + l.m.down;
  });
  swipes.forEach((f) => f()); if (st.worn) { wear(sheet, s, seed, 0.55); wear(under, s, seed + 1, 0.9); }
  if (st.off) ctx.drawImage(under, x - pad, oy - pad); if (st.worn) press(ctx, sheet, x - pad, oy - pad, s, seed); else ctx.drawImage(sheet, x - pad, oy - pad); marks.forEach((f) => f());
}
