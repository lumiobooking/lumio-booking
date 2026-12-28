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
function fit(ctx: Ctx, font: (px: number) => string, text: string, max: number, lines: number, from: number, min: number, /** the height the set lines may take, and the line height as a share of the size */ maxH = Infinity, lhK = 1): { px: number; lines: string[] } {
  for (let px = from; px > min; px -= Math.max(2, Math.round(from / 40))) {
    ctx.font = font(px);
    const all = balancedLines((t) => ctx.measureText(t).width, text, max, 99);
    if (all.length <= lines && all.length * px * lhK <= maxH && all.every((l) => ctx.measureText(l).width <= max)) return { px, lines: all };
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
  // rt717: on a square sheet (a tile of Facebook's four-picture grid) the big word gives its room to the points under it
  const short = H < W * 1.1;
  // lines of a headline sit far enough apart for the marks of Vietnamese (ộ, ắ, ể) not to touch the line above
  const LH = words.sig?.voice === 'bold' ? 1.16 : 1.1;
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
    ctx.save(); ctx.translate(W - u(short ? 360 : 520), u(160)); ctx.rotate(0.22); if (short) ctx.scale(0.62, 0.62);
    const shapes: [number, number, string, boolean][] = [[0, u(36), g.hot, false], [u(170), 0, g.soft, false], [u(340), u(36), g.soft, true]];
    for (const [x, y, c, line] of shapes) {
      if (nail) roundRect(ctx, x - u(70), y, u(140), u(300), u(70)); else { ctx.beginPath(); ctx.arc(x, y + u(150), u(96), 0, Math.PI * 2); ctx.closePath(); }
      if (line) { ctx.lineWidth = u(7); ctx.strokeStyle = c; ctx.stroke(); } else { ctx.globalAlpha = c === g.hot ? 0.9 : 1; ctx.fillStyle = c; ctx.fill(); ctx.globalAlpha = 1; }
    }
    ctx.restore();
    const sub = (() => { ctx.font = bodyFont(u(44)); return balancedLines((t) => ctx.measureText(t).width, album.sub, inner * 0.86, 3); })();
    const subH = sub.length * u(60);
    const t = fit(ctx, head, album.title, inner, 3, u((short ? 170 : 190) * big), u(96), H * 0.34, LH);
    const lh = t.px * LH;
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
    // on ONE line when it can be (two words set small beat two lines that push the points off the sheet); the points
    // always keep at least half the sheet
    const one = fit(ctx, head, p.word, inner, 1, u((short ? 180 : 300) * big), u(short ? 110 : 150));
    ctx.font = head(one.px);
    const w = one.lines.length === 1 && ctx.measureText(one.lines[0]).width <= inner ? one : fit(ctx, head, p.word, inner, 2, u((short ? 130 : 200) * big), u(short ? 80 : 110), H * 0.3, LH);
    ctx.fillStyle = g.hot; ctx.font = head(w.px); ctx.textAlign = 'left';
    let y = pad + u(short ? 70 : 110) + w.px * 0.86;
    for (const l of w.lines) { ctx.fillText(l, pad, y); y += w.px * LH; }
    y += u(short ? 46 : 70) - w.px * LH + w.px * 0.12;
    // its points, numbered, each under a rule
    const pts = p.points.slice(0, 3);
    // the list takes the room the sheet has: three short points do not sit in a corner of an empty page
    const room = H - pad - u(short ? 60 : 110) - y;
    const row = Math.min(room / Math.max(1, pts.length), u(240));
    const size = Math.min(u(62), row * (short ? 0.32 : 0.27));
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
    const t = fit(ctx, head, album.close, inner, 7, u(140 * big), u(64), H - pad * 2 - u(96) - pillH - u(70) - u(120), LH);
    const lh = t.px * LH;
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

// ------------------------------------------------------------------ rt653: the before/after album

export interface BeforeAfterAlbum { kicker: string; question: string; lead: string; steps: { head: string; line: string }[]; before: string; after: string; credit: string; how: string; cta: string; turn?: number }
export interface AlbumPic { el: unknown; w: number; h: number }
export const BA_SHEETS = 3;

/** A photo filling a box, cut from its middle (a canvas has no object-fit). */
function cover(ctx: Ctx, pic: AlbumPic, x: number, y: number, w: number, h: number) {
  const k = Math.max(w / pic.w, h / pic.h); const sw = w / k; const sh = h / k;
  ctx.drawImage(pic.el as CanvasImageSource, (pic.w - sw) / 2, (pic.h - sh) / 2, sw, sh, x, y, w, h);
}

/**
 * One sheet of the before/after album, `i` from 0: the problem in a customer's words; the shop's own two photos,
 * each plainly labelled; how the shop handles it. Same grounds, faces and turning as the album of words, so a shop's
 * two kinds of album read as one hand.
 */
export function drawBeforeAfterSlide(ctx: Ctx, W: number, H: number, ba: BeforeAfterAlbum, i: number, words: AlbumWords, pics: { before: AlbumPic; after: AlbumPic }, /** rt719: no "2 / 3" on the sheets — they go out as four pictures there */ uncounted = false): void {
  const k = W / 1080; const u = (n: number) => n * k;
  const all = albumGrounds(words); const t = ((Math.floor(ba.turn ?? 0) % 3) + 3) % 3;
  const g = i === 0 ? [all.paper, all.deep, all.tint][t] : i === 2 ? [all.tint, all.paper, all.hot][t] : all.deep;
  const head = headFace(words.sig?.voice);
  const big = words.sig?.voice === 'bold' ? 1.22 : words.sig?.voice === 'fine' ? 1.08 : 1;
  const LH = words.sig?.voice === 'bold' ? 1.16 : 1.1;
  const pad = u(90); const inner = W - pad * 2;
  ctx.save(); ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  const count = (ink: string) => { if (uncounted) return; ctx.fillStyle = ink; ctx.font = bodyFont(u(28), 700); tracked(ctx, `${i + 1} / ${BA_SHEETS}`, W - pad, pad + u(22), u(4.5), 'right'); };
  const plate = (text: string, x: number, y: number, bg: string, ink: string, px: number, font: (n: number) => string) => {
    ctx.font = font(px); const w = ctx.measureText(text).width + px * 1.1; const h = px * 1.7;
    ctx.fillStyle = bg; roundRect(ctx, x, y, w, h, u(14)); ctx.fill();
    ctx.fillStyle = ink; ctx.textAlign = 'left'; ctx.fillText(text, x + px * 0.55, y + h / 2 + px * 0.34);
  };

  if (i === 1) {
    // the two photos fill the sheet, one above the other, with a clean line between; nothing covers the work itself
    const gap = u(14); const half = (H - gap) / 2;
    ctx.fillStyle = all.paper.bg; ctx.fillRect(0, 0, W, H);
    cover(ctx, pics.before, 0, 0, W, half); cover(ctx, pics.after, 0, half + gap, W, half);
    plate(ba.before.slice(0, 14), u(50), u(50), all.paper.bg, all.paper.ink, u(54), head);
    plate(ba.after.slice(0, 14), u(50), half + gap + u(50), all.hot.bg, all.hot.ink, u(54), head);
    const credit = `${ba.credit}${ba.credit && words.salon ? ' · ' : ''}${words.salon}`.slice(0, 60);
    plate(credit, u(50), H - u(50) - u(32) * 1.7, all.deep.bg, all.deep.ink, u(32), (n) => bodyFont(n, 700));
    if (uncounted) { ctx.restore(); return; }
    ctx.font = bodyFont(u(28), 700); const c = `${i + 1} / ${BA_SHEETS}`; const cw = ctx.measureText(c).width + u(40);
    ctx.fillStyle = all.deep.bg; roundRect(ctx, W - u(50) - cw, u(50), cw, u(56), u(14)); ctx.fill();
    ctx.fillStyle = all.deep.ink; ctx.fillText(c, W - u(50) - cw + u(20), u(50) + u(38));
    ctx.restore(); return;
  }

  ctx.fillStyle = g.bg; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = g.ink; ctx.font = bodyFont(u(28), 700);
  tracked(ctx, (i === 0 ? ba.kicker : ba.how).slice(0, 28), pad, pad + u(22), u(4.5));
  count(g.ink);
  const sign = () => { ctx.fillStyle = g.ink; ctx.font = bodyFont(u(32), 700); ctx.textAlign = 'left'; ctx.fillText(words.salon.slice(0, 40), pad, H - pad); };

  if (i === 0) {
    // the customer's own words, in quotation marks, as large as the sheet takes; then what the next sheets show
    ctx.font = bodyFont(u(44));
    const lead = balancedLines((x) => ctx.measureText(x).width, ba.lead, inner, 2);
    const top = pad + u(150); const bottom = H - pad - u(110) - lead.length * u(60);
    const q = fit(ctx, head, `“${ba.question}”`, inner, 7, u(150 * big), u(64), bottom - top - u(40), LH);
    ctx.fillStyle = g.ink; ctx.font = head(q.px);
    let y = top + q.px * 0.86;
    for (const l of q.lines) { ctx.fillText(l, pad, y); y += q.px * LH; }
    ctx.fillStyle = g.hot; ctx.font = bodyFont(u(44), 700);
    let ly = H - pad - u(110) - (lead.length - 1) * u(60);
    for (const l of lead) { ctx.fillText(l, pad, ly); ly += u(60); }
    sign();
  } else {
    // three steps between rules, then where to book
    ctx.font = bodyFont(u(42), 700);
    const cta = ba.cta.slice(0, 40); const pillW = ctx.measureText(cta).width + u(110); const pillH = u(100);
    const steps = ba.steps.slice(0, 3);
    const top = pad + u(120); const room = H - pad - u(96) - pillH - u(60) - top;
    const row = Math.min(room / Math.max(1, steps.length), u(300));
    for (const [j, st] of steps.entries()) {
      const y0 = top + j * row;
      ctx.fillStyle = g.ink; ctx.fillRect(pad, y0, inner, u(5));
      const h = fit(ctx, head, st.head, inner, 1, Math.min(u(84 * big), row * 0.34), u(44));
      ctx.fillStyle = g.ink; ctx.font = head(h.px); ctx.fillText(h.lines[0] ?? '', pad, y0 + u(34) + h.px * 0.86);
      ctx.font = bodyFont(u(42));
      const lines = balancedLines((x) => ctx.measureText(x).width, st.line, inner, 2);
      for (const [li, l] of lines.entries()) ctx.fillText(l, pad, y0 + u(34) + h.px * LH + u(46) + li * u(56));
    }
    const py = H - pad - u(96) - pillH;
    ctx.fillStyle = g.ink; roundRect(ctx, pad, py, pillW, pillH, pillH / 2); ctx.fill();
    ctx.fillStyle = g.bg; ctx.font = bodyFont(u(42), 700); ctx.fillText(cta, pad + u(55), py + pillH / 2 + u(15));
    sign();
  }
  ctx.restore();
}
