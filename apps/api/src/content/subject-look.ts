/**
 * rt767 — WHERE THE PRODUCT IS IN A PICTURE.
 *
 * The CEO (02/01/2027): words lay over the nails, and the magnifying glass and the close-ups enlarged a sleeve, a wall, a
 * thumb. The reading a file gets when it arrives gives ONE point, guessed from one still — too rough to enlarge anything by,
 * and a clip moves. So the files a design is really made from are looked at once more, with a grid of lettered squares laid
 * over them: naming squares is something a picture model does reliably, giving coordinates is not. For a clip the page that
 * renders it sends a few of its moments. The answer stays on the file (framing.subject / framing.path), so it is asked once.
 * Pure rules; the service is subject-look.service.ts.
 */
export type Box4 = [number, number, number, number];
export interface Subject { box: Box4; best: [number, number]; spots?: [number, number][] }
export interface Moment extends Subject { t: number }
export interface Look { /** has this file been looked at in this way? */ done: boolean; subject: Subject | null; path: Moment[] | null }

export const LOOKED = 2; export const MAX_FRAMES = 8;
/** looks by the clock and by pages, the whole platform a day: a stop, not a target (each file is asked about once) */
export const LOOKS_A_DAY = 1500;

/** What "the product" is, trade by trade: the thing a customer pays for, never what carries it. English: it is said to a model. */
const PRODUCT: Record<string, string> = {
  NAIL: 'the painted or done NAILS themselves (fingernails or toenails) — not the hand, the fingers, rings, sleeves or the background',
  LASH: 'the eyelashes, brows or lips that were done — not the cheek, the hair or the background',
  HAIR: 'the styled, coloured or cut HAIR — not the clothes, the chair or the room',
  SPA: 'the place being cared for and the hands or tool at work on it (the face in a facial, the foot in a foot bath) — not the towels, the wall or the bed',
  MASSAGE: 'the place being massaged and the hands at work on it — not the towels, the wall or the bed',
  RESTAURANT: 'the FOOD on the plate or in the bowl — not the table, the hands or the wall', FAST_FOOD: 'the FOOD — not the table, the hands or the wrapper', CAFE: 'the drink or the cake — not the table or the wall',
  DENTAL: 'the smile and the teeth, or the instrument at work — not the clothes or the room', REAL_ESTATE: 'the house or the room being shown', SERVICE: 'the thing being made, repaired or sold, or the hands at work on it — not the background',
};

/** The grid laid over a picture of this shape: ten squares across, as many down as keep them square. Pure. */
export function gridOf(w: number, h: number): { cols: number; rows: number } { return { cols: 10, rows: Math.max(5, Math.min(20, Math.round((10 * h) / Math.max(1, w)))) }; }
export const colName = (i: number): string => String.fromCharCode(65 + i);

export function subjectAsk(o: { trade: string; brief: string; n: number; rows: number[]; video: boolean }): string {
  return [
    `${o.n === 1 ? 'This is a picture' : `These are ${o.n} ${o.video ? 'moments of ONE video clip, in order' : 'pictures'}`} from ${o.brief}. A grid is drawn over ${o.n === 1 ? 'it' : 'each'}: columns A to J from left to right, rows from 1 at the top${o.n === 1 ? ` to ${o.rows[0]}` : ''}. Each square carries its name in its top left corner.`,
    `Find the PRODUCT: ${PRODUCT[o.trade] ?? PRODUCT.SERVICE}. If a picture shows none of it, take the one thing a viewer is meant to look at.`,
    'For each picture give: "cells" = every square that shows a good part of the product (at most 30); "best" = the ONE square where a single piece of it (one nail, one dish, one eye) is seen largest and sharpest: this square will be enlarged, so it must be full of the product itself; "seen" = false when neither the product nor anything else worth looking at is there.',
    `Look at the squares again before you answer: a square that shows only skin, cloth or background is not one. Reply with JSON only: {"pictures":[{"n":1,"seen":true,"cells":["C4","D4","D5"],"best":"D4"}${o.n > 1 ? ', …' : ''}]}.`,
  ].join('\n');
}

const round = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 1000) / 1000;
/** One picture's answer as places in the picture. A square far from all the others is a slip and is left out. Pure. */
export function subjectFrom(cells: unknown, best: unknown, rows: number, cols = 10): Subject | null {
  const at = (v: unknown): [number, number] | null => { const m = /^\s*([A-Ja-j])\s*-?\s*(\d{1,2})\s*$/.exec(String(v ?? '')); if (!m) return null; const c = m[1].toUpperCase().charCodeAt(0) - 65; const r = Number(m[2]) - 1; return c < cols && r >= 0 && r < rows ? [c, r] : null; };
  const seen = new Set<string>(); let list = (Array.isArray(cells) ? cells : []).map(at).filter((c): c is [number, number] => { if (!c || seen.has(c.join())) return false; seen.add(c.join()); return true; }).slice(0, 40);
  const b = at(best); if (b && !seen.has(b.join())) list.push(b); if (!list.length) return null;
  if (list.length >= 5) { const near = (c: [number, number]) => list.some((d) => d !== c && Math.max(Math.abs(d[0] - c[0]), Math.abs(d[1] - c[1])) <= 2); const kept = list.filter((c) => near(c) || (b && c[0] === b[0] && c[1] === b[1])); if (kept.length >= 3) list = kept; }
  const mid = ([c, r]: [number, number]): [number, number] => [round((c + 0.5) / cols), round((r + 0.5) / rows)];
  const xs = list.map((c) => c[0]); const ys = list.map((c) => c[1]); const box: Box4 = [round(Math.min(...xs) / cols), round(Math.min(...ys) / rows), round((Math.max(...xs) + 1) / cols), round((Math.max(...ys) + 1) / rows)];
  const c = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2]; const middle = [...list].map(mid).sort((p, q) => Math.hypot(p[0] - c[0], p[1] - c[1]) - Math.hypot(q[0] - c[0], q[1] - c[1]))[0];
  return { box, best: b ? mid(b) : middle, spots: list.map(mid) };
}
/** The model's reply, one entry a picture (null: not seen, or not answered). null as a whole: no answer at all. Pure. */
export function readSubjects(text: string, rows: number[]): (Subject | null)[] | null {
  const m = /\{[\s\S]*\}/.exec(text); if (!m) return null;
  try {
    const list = (JSON.parse(m[0]) as { pictures?: unknown }).pictures; if (!Array.isArray(list) || !list.length) return null; const out: (Subject | null)[] = rows.map(() => null);
    for (const p of list as { n?: unknown; seen?: unknown; cells?: unknown; best?: unknown }[]) { const i = Math.round(Number(p?.n)) - 1; if (i >= 0 && i < rows.length && p.seen !== false) out[i] = subjectFrom(p.cells, p.best, rows[i]); }
    return out;
  } catch { return null; }
}

const ok01 = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
const pair = (v: unknown): v is [number, number] => Array.isArray(v) && v.length === 2 && v.every(ok01);
export function cleanSubject(v: unknown): Subject | null {
  const o = (v && typeof v === 'object' ? v : {}) as { box?: unknown; best?: unknown; spots?: unknown }; const b = o.box;
  if (!Array.isArray(b) || b.length !== 4 || !b.every(ok01) || b[2] - b[0] < 0.03 || b[3] - b[1] < 0.03 || !pair(o.best)) return null;
  const spots = (Array.isArray(o.spots) ? o.spots : []).filter(pair).slice(0, 40); return { box: [b[0], b[1], b[2], b[3]] as Box4, best: [o.best[0], o.best[1]], ...(spots.length ? { spots } : {}) };
}
/** What is known of a file from its stored framing. Pure. */
export function lookOf(framing: unknown): Look {
  const f = (framing && typeof framing === 'object' ? framing : {}) as { subject?: unknown; path?: unknown; looked?: unknown };
  const path = (Array.isArray(f.path) ? f.path : []).flatMap((p): Moment[] => { const s = cleanSubject(p); const t = Number((p as { t?: unknown } | null)?.t); return s && Number.isFinite(t) && t >= 0 ? [{ t, box: s.box, best: s.best }] : []; }).slice(0, MAX_FRAMES);
  return { done: f.looked === LOOKED, subject: cleanSubject(f.subject), path: path.length ? path : null };
}
/** The stored framing with what was found added; the older single point follows it, so everything framed by that point is right too. Pure. */
export function withLook(framing: unknown, found: { subject?: Subject | null; path?: Moment[] | null; size?: [number, number] }): Record<string, unknown> {
  const old = (framing && typeof framing === 'object' ? framing : { tone: 'light', shot: 'other' }) as Record<string, unknown>; const s = found.subject ?? found.path?.[0] ?? null;
  const at = s ? { fx: round((s.box[0] + s.box[2]) / 2), fy: round((s.box[1] + s.box[3]) / 2) } : old.fx === undefined ? { fx: 0.5, fy: 0.5 } : {};
  return { ...old, ...at, looked: LOOKED, ...(found.subject ? { subject: found.subject } : {}), ...(found.path?.length ? { path: found.path } : {}), ...(found.size ? { size: found.size } : {}) };
}
export function sizeOf(framing: unknown, w?: unknown, h?: unknown): { w: number; h: number } {
  const s = (framing as { size?: unknown } | null)?.size; if (Array.isArray(s) && Number(s[0]) > 0 && Number(s[1]) > 0) return { w: Number(s[0]), h: Number(s[1]) };
  return Number(w) > 0 && Number(h) > 0 ? { w: Number(w), h: Number(h) } : { w: 3, h: 4 };
}

/** A look must show at least this much of the work to be offered. */
export const SHOWN_LEAST = 0.82;
/**
 * The looks a post is offered, when what each would cover is known: the ones chosen, those that hide the work replaced by
 * others of the same shop's walk that do not; if too few do, those that show the most. Order is kept. Pure.
 */
export async function pickClear<T extends { key: string }>(chosen: readonly T[], more: readonly T[], share: (r: T) => number | Promise<number>, n = 3, tries = 14): Promise<T[]> {
  const seen = new Set<string>(); const good: T[] = []; const rest: { r: T; s: number }[] = []; let asked = 0;
  for (const r of [...chosen, ...more]) { if (good.length >= n || asked >= tries) break; if (seen.has(r.key)) continue; seen.add(r.key); asked += 1; const s = await share(r); if (s >= SHOWN_LEAST) good.push(r); else rest.push({ r, s }); }
  return [...good, ...rest.sort((a, b) => b.s - a.s).map((x) => x.r)].slice(0, n);
}
