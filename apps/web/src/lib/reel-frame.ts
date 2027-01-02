/**
 * rt763 — what every drawn video template shares (reel-topic, reel-craft): the canvas it is measured on, the words it is
 * given, and how a source — a photo, or a clip at this very moment — is laid into a box, framed on the work in it.
 */
import type { Pic } from './design-compose';
import type { Hand } from './reel-hand';

type Ctx = CanvasRenderingContext2D;
export const W = 1080; export const Ht = 1920;

export interface TopicText { headline: string; title: string; lines: string[]; num: boolean; quoted: boolean; ba: [string, string]; sub: string; salon: string; day: string; lang?: string }
export interface View { z?: number; fx?: number; fy?: number; /** how far down the box the work should sit: a little above the middle where the invitation lies under it */ ay?: number; ax?: number;
  /** rt767: the share of the box's height the work may take before something lies over it (words, a card); default 0.8 */ room?: number;
  /** rt767: when the work stands too low in the picture to be brought up to `ay`, the picture is moved up past its own edge and the gap under it filled with its own last colours — only where words or paper lie there */ lift?: boolean }
/** where the work is in a source at this moment: its box (left, top, right, bottom, 0–1) */
export type Box = readonly [number, number, number, number];
export interface Env { hand: Hand; pics: (Pic | undefined)[]; foci?: readonly (readonly [number, number] | null | undefined)[]; /** rt767 */ boxes?: readonly (Box | null | undefined)[]; w: TopicText; trade?: string; occasion?: string }

const clip01 = (v: number) => Math.min(1, Math.max(0, v));
/** The box of the work in source k: as it was read, or a modest one round its point. Pure. */
export function boxOf(e: Pick<Env, 'boxes' | 'foci'>, k: number): Box | null {
  const b = e.boxes?.[k]; if (b && b.every((v) => Number.isFinite(v)) && b[2] - b[0] > 0.02 && b[3] - b[1] > 0.02) return [clip01(b[0]), clip01(b[1]), clip01(b[2]), clip01(b[3])];
  const f = e.foci?.[k]; return f && Number.isFinite(f[0]) && Number.isFinite(f[1]) ? [clip01(f[0] - 0.16), clip01(f[1] - 0.1), clip01(f[0] + 0.16), clip01(f[1] + 0.1)] : null;
}
/** How much closer a picture may be brought only to move the work where it can be seen. */
export const CLOSER = 1.4;
/** The most of a picture's height it may be lifted past its own lower edge. */
export const LIFT_MOST = 0.42;
/**
 * rt767 — THE WORK IS PUT WHERE IT CAN BE SEEN. A picture of pw×pH fills a box of bw×bh; `box` is the work in it.
 *   1. it is not brought so close that the work runs out of the box (never smaller than filling it);
 *   2. the work is moved to (ax, ay); where the picture has no room to slide that far it is brought closer, to CLOSER at most;
 *   3. still short, and something lies over the lower part (`lift`): the picture goes up past its edge.
 * No box known: as before, round the middle. Pure.
 */
export function frameOn(pw: number, pH: number, bw: number, bh: number, box: Box | null, o: View = {}): { x: number; y: number; w: number; h: number; gap: number } {
  const cover = Math.max(bw / pw, bh / pH); let z = Math.max(1, o.z ?? 1); const ax = o.ax ?? 0.5; const ay = o.ay ?? 0.5;
  const cx = o.fx ?? (box ? (box[0] + box[2]) / 2 : 0.5); const cy = o.fy ?? (box ? (box[1] + box[3]) / 2 : 0.52);
  if (box) { const fit = Math.min((bw * 0.94) / ((box[2] - box[0]) * pw * cover), (bh * (o.room ?? 0.8)) / ((box[3] - box[1]) * pH * cover)); if (z > fit) z = Math.max(1, fit); }
  const lay = (k: number) => { const w = pw * cover * k; const h = pH * cover * k; const x0 = bw * ax - w * cx; const y0 = bh * ay - h * cy; return { w, h, x: Math.min(0, Math.max(bw - w, x0)), y: Math.min(0, Math.max(bh - h, y0)), x0, y0 }; };
  let v = lay(z); const off = (q: typeof v) => Math.max(Math.abs(q.x - q.x0) / bw, Math.abs(q.y - q.y0) / bh);
  if (box) { const most = Math.max(z, Math.min(z * CLOSER, (bw * 0.94) / ((box[2] - box[0]) * pw * cover), (bh * (o.room ?? 0.8)) / ((box[3] - box[1]) * pH * cover))); for (let n = 0; n < 8 && off(v) > 0.05 && z < most; n += 1) { z = Math.min(most, z * 1.06); v = lay(z); } }
  let y = v.y; if (o.lift && box && v.y0 < v.y) y = Math.max(v.y0, bh - v.h - bh * LIFT_MOST);
  return { x: v.x, y, w: v.w, h: v.h, gap: Math.max(0, bh - (y + v.h)) };
}

/** rt767: what was framed, for a test that measures how much of the work can be seen (null: nothing is noted) */
export const noted: { to: ((m: { k: number; at: DOMMatrix; box: Box; win: Box; pic: Box }) => void) | null } = { to: null };

/** The grade a rendered reel gives its footage (reel-format turns it on for a render). */
let grade = '';
export function topicGrade(filter: string) { grade = filter; }
export const gradeNow = () => grade;

/** a source filling a box, framed on the work in it */
export function ph(x: Ctx, e: Env, i: number, bx: number, by: number, bw: number, bh: number, o: View = {}) {
  const n = e.pics.length; const k = n ? ((i % n) + n) % n : 0; const p = e.pics[k]; x.save(); x.beginPath(); x.rect(bx, by, bw, bh); x.clip();
  if (!p || !p.w || !p.h) { x.fillStyle = '#111'; x.fillRect(bx, by, bw, bh); x.restore(); return; }
  const box = boxOf(e, k); const f = e.foci?.[k]; const c = Math.max(bw / p.w, bh / p.h);
  // the work too large for this box: it is framed on its clearest point, not on the gap in its middle
  const big = !!box && !!f && o.fx === undefined && Number.isFinite(f[0]) && Number.isFinite(f[1]) && ((box[2] - box[0]) * p.w * c > bw * 1.02 || (box[3] - box[1]) * p.h * c > bh * (o.room ?? 0.8) * 1.08);
  const v = frameOn(p.w, p.h, bw, bh, box, big ? { ...o, fx: box![0] + (box![2] - box![0]) * 0.25 + (f![0] - box![0]) * 0.5, fy: f![1] * 0.6 + ((box![1] + box![3]) / 2) * 0.4 } : o);
  if (noted.to) noted.to({ k, at: x.getTransform(), box: box ?? [0.4, 0.4, 0.6, 0.6], win: [bx, by, bw, bh], pic: [bx + v.x, by + v.y, v.w, v.h] });
  const had = x.filter; if (grade) x.filter = had && had !== 'none' ? `${had} ${grade}` : grade;
  x.drawImage(p.el, bx + v.x, by + v.y, v.w, v.h);
  if (v.gap > 1 && typeof document !== 'undefined') { // what lay at the picture's foot, far out of focus, rising softly over its last part: a quiet ground for the words
    const soft = Math.min(v.h * 0.3, 340); const top = by + v.y + v.h - soft; const c = (foot ??= document.createElement('canvas')); c.width = 9; c.height = 24; const q = c.getContext('2d')!;
    q.drawImage(p.el, 0, p.h * 0.72, p.w, p.h * 0.28, 0, 0, 3, 2); q.imageSmoothingEnabled = true; q.drawImage(c, 0, 0, 3, 2, 0, 0, 9, 24); q.fillStyle = 'rgba(18,11,8,.34)'; q.fillRect(0, 0, 9, 24);
    q.globalCompositeOperation = 'destination-in'; const g = q.createLinearGradient(0, 0, 0, 24); const e1 = (soft / (soft + v.gap)) * 0.92; g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(e1 * 0.5, 'rgba(0,0,0,.5)'); g.addColorStop(e1, '#000'); g.addColorStop(1, '#000'); q.fillStyle = g; q.fillRect(0, 0, 9, 24); q.globalCompositeOperation = 'source-over';
    x.imageSmoothingEnabled = true; x.drawImage(c, 1, 0.5, 7, 22.5, bx - 2, top, bw + 4, soft + v.gap + 4);
  }
  if (grade) x.filter = had || 'none'; x.restore();
}
let foot: HTMLCanvasElement | null = null;
