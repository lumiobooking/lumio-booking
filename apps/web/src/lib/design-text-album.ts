/**
 * rt651 — AN ALBUM MADE OF WORDS. A knowledge post (a tip, a common question, care at home) whose folder in the
 * library is empty used to be drafted with no picture at all and wait for a person. This draws it as a designer would
 * when there is no photo to hand: a cover that asks the question, one sheet per part of the answer (a big word, three
 * numbered points between rules), and a closing sheet that invites the reader to book. No photo of the shop is
 * needed, and none is faked.
 *
 * It is the shop's own, not one look for every shop: the colours come from the shop's accent and paper, the headline
 * face from its voice (rt621), and the order of the grounds turns with `turn` — so "Thiết kế lại" gives something new
 * and two shops with the same subject do not post the same sheets.
 *
 * Drawn by the API (content/design-server) from this very file. Pure drawing: no network, no DOM beyond a 2D context.
 */
import { balancedLines, bodyFont, displayFont, fineFont, roundRect, softFont } from './design-draw';
import { paletteOf } from './design-recipe';

export interface TextAlbum {
  kicker: string; title: string; sub: string;
  panels: { label: string; word: string; points: string[] }[];
  close: string; cta: string;
  /** which of the looks this drawing wears; turned by the day and by each "design again" */
  turn?: number;
}
export interface AlbumWords { salon: string; accent: string; sig?: { voice?: string; paper?: string }; industry?: string }

/** How many sheets the album has: cover, one per part, the close. Pure. */
export const albumSheets = (a: Pick<TextAlbum, 'panels'>): number => 2 + Math.min(3, a.panels.length);

type Ctx = CanvasRenderingContext2D;
interface Ground { bg: string; ink: string; soft: string; hot: string }

/** The four grounds an album is cut from, from the shop's own colours. Pure. */
export function albumGrounds(words: AlbumWords): { deep: Ground; tint: Ground; paper: Ground; hot: Ground } {
  const p = paletteOf(/^#[0-9a-f]{6}$/i.test(words.accent) ? words.accent : '#A8324B', null, words.sig?.paper);
  return {
    deep: { bg: p.accentDeep, ink: p.cream, soft: p.accentSoft, hot: p.accentSoft },
    tint: { bg: p.accentSoft, ink: p.ink, soft: p.accentDeep, hot: p.accentDeep },
    paper: { bg: p.paper, ink: p.ink, soft: p.accentDeep, hot: p.accent },
    hot: { bg: p.accent, ink: p.onAccent, soft: p.onAccent, hot: p.onAccent },
  };
}
/** Which ground each sheet sits on; three orders, so a redesign (or the next shop) does not repeat the last. Pure. */
export function albumOrder(sheets: number, turn = 0): ('deep' | 'tint' | 'paper' | 'hot')[] {
  const covers = ['deep', 'hot', 'paper'] as const; const closes = ['hot', 'deep', 'hot'] as const;
  const t = ((Math.floor(turn) % 3) + 3) % 3;
  const mid = t === 2 ? (['tint', 'deep', 'tint'] as const) : (['tint', 'paper', 'tint'] as const);
  return [covers[t], ...Array.from({ length: sheets - 2 }, (_, i) => mid[i % 3]), closes[t]];
}

const headFace = (voice: string | undefined) => (px: number) => (voice === 'soft' ? softFont(px) : voice === 'fine' ? fineFont(px) : voice === 'bold' ? displayFont(px) : bodyFont(px, 700));
/** The largest size (from `from` down to `min`) at which the text sets in at most `lines` lines of width `max`. */
function fit(ctx: Ctx, font: (px: number) => string, text: string, max: number, lines: number, from: number, min: number): { px: number; lines: string[] } {
  for (let px = from; px > min; px -= Math.max(2, Math.round(from / 40))) {
    ctx.font = font(px);
    const all = balancedLines((t) => ctx.measureText(t).width, text, max, 99);
    if (all.length <= lines && all.every((l) => ctx.measureText(l).width <= max)) return { px, lines: all };
  }
  ctx.font = font(min);
  return { px: min, lines: balancedLines((t) => ctx.measureText(t).width, text, max, lines) };
}
/** Small capitals with air between the letters (a canvas has no tracking of its own everywhere). */
function tracked(ctx: Ctx, text: string, x: number, y: number, gap: number, align: 'left' | 'right' = 'left') {
  const chars = [...text.toUpperCase()];
  const width = chars.reduce((w, c) => w + ctx.measureText(c).width + gap, -gap);
  let at = align === 'right' ? x - width : x;
  ctx.textAlign = 'left';
  for (const c of chars) { ctx.fillText(c, at, y); at += ctx.measureText(c).width + gap; }
}

/**
 * One sheet of the album, `i` from 0. W×H is the feed sheet (1080×1350); every measure below is in that sheet's
 * units and scaled, so a preview at another size draws the same thing.
 */
export function drawTextAlbumSlide(ctx: Ctx, W: number, H: number, album: TextAlbum, i: number, words: AlbumWords): void {
  const k = W / 1080; const u = (n: number) => n * k;
  const panels = album.panels.slice(0, 3);
  const n = 2 + panels.length;
  const g = albumGrounds(words)[albumOrder(n, album.turn)[Math.min(i, n - 1)]];
  const head = headFace(words.sig?.voice);
  // Anton is narrow and tall, the serifs are wide: the same words need a different size to carry the same weight
  const big = words.sig?.voice === 'bold' ? 1.22 : words.sig?.voice === 'fine' ? 1.08 : 1;
  const pad = u(90); const inner = W - pad * 2;
  ctx.save();
  ctx.fillStyle = g.bg; ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'alphabetic';

  // the running head: what series this is, and which sheet
  ctx.fillStyle = g.ink; ctx.font = bodyFont(u(28), 700);
  const kick = i === 0 ? album.kicker : i === n - 1 ? '' : panels[i - 1].label;
  if (kick) tracked(ctx, kick.slice(0, 28), pad, pad + u(22), u(4.5));
  tracked(ctx, `${i + 1} / ${n}`, W - pad, pad + u(22), u(4.5), 'right');
  // the shop signs every sheet
  const sign = () => { ctx.fillStyle = g.ink; ctx.font = bodyFont(u(32), 700); ctx.textAlign = 'left'; ctx.fillText(words.salon.slice(0, 40), pad, H - pad); };

  if (i === 0) {
    // a quiet mark above the title: three shapes in the shop's tints (nails for a nail shop, plain discs otherwise)
    const nail = String(words.industry ?? '').toUpperCase() === 'NAIL';
    ctx.save(); ctx.translate(W - u(520), u(210)); ctx.rotate(0.22);
    const shapes: [number, number, string, boolean][] = [[0, u(36), g.hot, false], [u(170), 0, g.soft, false], [u(340), u(36), g.soft, true]];
    for (const [x, y, c, line] of shapes) {
      if (nail) roundRect(ctx, x - u(70), y, u(140), u(300), u(70)); else { ctx.beginPath(); ctx.arc(x, y + u(150), u(96), 0, Math.PI * 2); ctx.closePath(); }
      if (line) { ctx.lineWidth = u(7); ctx.strokeStyle = c; ctx.stroke(); } else { ctx.globalAlpha = c === g.hot ? 0.9 : 1; ctx.fillStyle = c; ctx.fill(); ctx.globalAlpha = 1; }
    }
    ctx.restore();
    const sub = (() => { ctx.font = bodyFont(u(44)); return balancedLines((t) => ctx.measureText(t).width, album.sub, inner * 0.86, 3); })();
    const subH = sub.length * u(60);
    const t = fit(ctx, head, album.title, inner, 3, u(190 * big), u(96));
    const lh = t.px * (words.sig?.voice === 'bold' ? 1.02 : 0.98);
    let y = H - pad - u(96) - subH - u(34) - (t.lines.length - 1) * lh;
    ctx.fillStyle = g.ink; ctx.font = head(t.px); ctx.textAlign = 'left';
    for (const l of t.lines) { ctx.fillText(l, pad, y); y += lh; }
    y += u(34) - lh + u(56);
    ctx.font = bodyFont(u(44)); ctx.globalAlpha = 0.86;
    for (const l of sub) { ctx.fillText(l, pad, y); y += u(60); }
    ctx.globalAlpha = 1;
    sign();
  } else if (i < n - 1) {
    const p = panels[i - 1];
    // the part's one word, as large as the sheet takes
    const w = fit(ctx, head, p.word, inner, 2, u(300 * big), u(120));
    ctx.fillStyle = g.hot; ctx.font = head(w.px); ctx.textAlign = 'left';
    let y = pad + u(110) + w.px * 0.8;
    for (const l of w.lines) { ctx.fillText(l, pad, y); y += w.px * 0.94; }
    y += u(40) - w.px * 0.94 + u(40);
    // its points, numbered, each under a rule
    const pts = p.points.slice(0, 3);
    // the list takes the room the sheet has: three short points do not sit in a corner of an empty page
    const room = H - pad - u(110) - y;
    const row = Math.min(room / Math.max(1, pts.length), u(240));
    const size = Math.min(u(62), row * 0.27);
    for (const [j, text] of pts.entries()) {
      const top = y + j * row;
      ctx.fillStyle = g.ink; ctx.fillRect(pad, top, inner, u(5));
      ctx.font = bodyFont(size);
      const lines = balancedLines((t) => ctx.measureText(t).width, text, inner - u(120), 2);
      const base = top + (row - (lines.length - 1) * size * 1.28) / 2 + size * 0.34;
      ctx.font = bodyFont(size * 0.78, 700); ctx.fillText(`0${j + 1}`, pad, base);
      ctx.font = bodyFont(size);
      for (const [li, l] of lines.entries()) ctx.fillText(l, pad + u(120), base + li * size * 1.28);
    }
    sign();
  } else {
    // the close: one sentence, and where to book
    ctx.font = bodyFont(u(42), 700);
    const cta = album.cta.slice(0, 40); const pillW = ctx.measureText(cta).width + u(110); const pillH = u(100);
    const t = fit(ctx, head, album.close, inner, 6, u(140 * big), u(72));
    const lh = t.px * (words.sig?.voice === 'bold' ? 1.04 : 1.02);
    let y = H - pad - u(96) - pillH - u(70) - (t.lines.length - 1) * lh;
    ctx.fillStyle = g.ink; ctx.font = head(t.px); ctx.textAlign = 'left';
    for (const l of t.lines) { ctx.fillText(l, pad, y); y += lh; }
    const py = H - pad - u(96) - pillH;
    ctx.fillStyle = g.ink; roundRect(ctx, pad, py, pillW, pillH, pillH / 2); ctx.fill();
    ctx.fillStyle = g.bg; ctx.font = bodyFont(u(42), 700); ctx.fillText(cta, pad + u(55), py + pillH / 2 + u(15));
    sign();
  }
  ctx.restore();
}
