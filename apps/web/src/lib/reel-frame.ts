/**
 * rt763 — what every drawn video template shares (reel-topic, reel-craft): the canvas it is measured on, the words it is
 * given, and how a source — a photo, or a clip at this very moment — is laid into a box, framed on the work in it.
 */
import type { Pic } from './design-compose';
import type { Hand } from './reel-hand';

type Ctx = CanvasRenderingContext2D;
export const W = 1080; export const Ht = 1920;

export interface TopicText { headline: string; title: string; lines: string[]; num: boolean; quoted: boolean; ba: [string, string]; sub: string; salon: string; day: string; lang?: string }
export interface View { z?: number; fx?: number; fy?: number; /** how far down the box the work should sit: a little above the middle where the invitation lies under it */ ay?: number }
export interface Env { hand: Hand; pics: (Pic | undefined)[]; foci?: readonly (readonly [number, number] | null | undefined)[]; w: TopicText; trade?: string; occasion?: string }

/** The grade a rendered reel gives its footage (reel-format turns it on for a render). */
let grade = '';
export function topicGrade(filter: string) { grade = filter; }
export const gradeNow = () => grade;

/** a source filling a box, framed on the work in it */
export function ph(x: Ctx, e: Env, i: number, bx: number, by: number, bw: number, bh: number, o: View = {}) {
  const n = e.pics.length; const k = n ? ((i % n) + n) % n : 0; const p = e.pics[k]; x.save(); x.beginPath(); x.rect(bx, by, bw, bh); x.clip();
  if (!p || !p.w || !p.h) { x.fillStyle = '#111'; x.fillRect(bx, by, bw, bh); x.restore(); return; }
  const at = e.foci?.[k]; const s = Math.max(bw / p.w, bh / p.h) * (o.z ?? 1); const dw = p.w * s; const dh = p.h * s; const fx = o.fx ?? at?.[0] ?? 0.5; const fy = o.fy ?? at?.[1] ?? 0.52;
  const ox = Math.min(0, Math.max(bw - dw, bw / 2 - dw * fx)); const oy = Math.min(0, Math.max(bh - dh, bh * (o.ay ?? 0.5) - dh * fy));
  const had = x.filter; if (grade) x.filter = had && had !== 'none' ? `${had} ${grade}` : grade; x.drawImage(p.el, bx + ox, by + oy, dw, dh); if (grade) x.filter = had || 'none'; x.restore();
}
