/**
 * rt618 — A REEL IS EDITED, NOT JUST PLAYED.
 *
 * The first reels were every clip in turn with a slow push-in, a cross-fade
 * and the headline over the opening: correct, and exactly what a machine does
 * when nobody tells it how an editor works. An editor does four things this
 * file does:
 *   1. opens on the hook — the words are on the first frame, on the most
 *      telling shot, because most people watch muted and decide in a second;
 *   2. changes what the screen IS every couple of seconds (full frame → a
 *      framed card → a split screen → a close detail), so there is always a
 *      reason to keep looking;
 *   3. cuts hard and on purpose — a transition marks the reveal, it is not
 *      sprinkled on every cut;
 *   4. keeps every word inside the part of the screen the apps do not cover,
 *      and ends on who it was and how to book.
 * A FORMAT is one such way of editing. Each trade wears the ones that suit it.
 *
 * This file is the plan (pure, tested) and the painters (canvas only — a frame
 * at time T from whatever the sources show at that moment). The recorder that
 * plays clips and photos through it lives in autopilot-design.ts.
 * Only the post's own words are drawn: headline, invitation, shop, link.
 */
import { coverRect, ease, popIn } from './design-layout';
import { bodyFont, displayFont, fineFont, monoFont, softFont } from './design-draw';
import { dressEnd, dressHook, dressInvite, isReelDress, printWipe } from './reel-dress';
import { fitBlock, type Pic } from './design-compose';
import { handAsk, handClear, handEnd, handHook, handLine, handNote, handOf, handTag } from './reel-hand';
import { boardRich, boardScenes, paintBoard, paintBoardEnd, paintBoardWords, BOARD_SCENES, type BoardScene } from './reel-board';
import { inkOn, paletteOf } from './design-recipe';
import { craftClear } from './reel-craft';
import { PACE, paintTopic, seamOf, topicCut, topicGrade, writesLines, type ReelTpl, type TopicStory } from './reel-topic';
import { chapterSources, chaptersLong, chaptersOf, type Chapters, type ReelLength } from './reel-chapter';

type Ctx = CanvasRenderingContext2D;

export type ReelFormat = 'reveal' | 'beats' | 'editorial' | 'explain' | 'board';
export const REEL_FORMATS: readonly ReelFormat[] = ['reveal', 'beats', 'editorial', 'explain', 'board'];
export function isReelFormat(v: unknown): v is ReelFormat { return (REEL_FORMATS as readonly string[]).includes(String(v)); }
export const REEL_NAMES: Record<ReelFormat, { vi: string; en: string }> = {
  reveal: { vi: 'Mở bằng câu hook, kết bằng thành phẩm', en: 'Hook, then the reveal' },
  beats: { vi: 'Cắt nhanh theo nhịp', en: 'Fast cuts on the beat' },
  editorial: { vi: 'Chậm, sang, kiểu tạp chí', en: 'Slow editorial' },
  explain: { vi: 'Khung giải thích gọn', en: 'Clean explainer' },
  // rt696: the reel is laid out by hand on a sheet of paper — cards, tape and labels (reel-board.ts)
  board: { vi: 'Bảng dán ảnh làm tay', en: 'Hand-laid board' },
};

/** The part of a 9:16 frame TikTok and Reels do not cover: tabs on top, caption below, buttons on the right. */
export const SAFE = { x0: 0.08, x1: 0.86, y0: 0.13, y1: 0.75 } as const;

export type ShotMode = 'full' | 'card' | 'split' | 'inset' | 'panel' | 'board' | 'topic';
export interface ReelShot {
  /** which source (clip or photo) fills it, and for a split screen the second one */
  src: number; src2?: number;
  /** when it starts and how long it holds, in seconds */
  at: number; len: number;
  mode: ShotMode;
  /** how the source is framed: zoom from → to, around this point of it */
  zoom: [number, number]; focus: [number, number];
  tilt: number;
  /** the one marked cut of the reel (a flash) — the reveal */
  flash?: boolean;
  /** melts in from the shot before (the editorial format); every other cut is hard */
  dissolve?: boolean;
  /** rt622: how fast the clip plays in this shot — the pay-off and the calm formats run a little slow, as an editor would */
  rate: number;
  /** rt622: the shot opens fast and settles to `rate` (a speed ramp) — the beat format's cuts */
  ramp?: boolean;
  /** rt622: which TAKE of its source this is (0 = its first). A new take is another moment of the clip, not the same second reframed. */
  take: number;
  /** rt622: this take is the one the reel is about — it gets the clip's best moment */
  hero?: boolean;
  /** rt696: a board shot — which scene it is, the source in each of its slots, its sheet of paper and which way its cards lean */
  scene?: BoardScene; srcs?: number[]; paper?: number; lean?: number;
}
export interface ReelPlan { format: ReelFormat; shots: ReelShot[]; body: number; end: number; total: number; hookUntil: number; payoffFrom: number;
  /** rt638: which of the format's ways of setting its words this reel uses (0 = the first; only a reel with a seed has another) */
  alt: number;
  /** rt701: which MAKE of its trade's dress this reel wears (0–2): the same materials put together another way, so a reel designed again does not come back with the same hook and invitation */
  make: number;
  /** rt762: this reel is one of the templates made for a subject or a day (reel-topic.ts): it draws its own words and its own ending, and says itself which moments are worth a sound */
  tpl?: ReelTpl; beats?: { at: number; mode: string; flash?: boolean }[]; /** rt770: the looks at the work opened between its body and its ending */ chap?: Chapters | null }

export const END_CARD = 2.4;

/** Four ways to look at one source, so even a single clip gives an editor something to cut between. */
const VIEWS: { zoom: [number, number]; focus: [number, number] }[] = [
  { zoom: [1, 1.07], focus: [0.5, 0.5] },
  // close, but never closer than a phone clip stays sharp at
  { zoom: [1.34, 1.4], focus: [0.42, 0.46] },
  { zoom: [1.2, 1.12], focus: [0.5, 0.52] },
  { zoom: [1.5, 1.42], focus: [0.58, 0.54] },
];

/**
 * The edit of a reel in one format, for `n` sources (the first is the lead —
 * the best picture). Between four and six shots whatever `n` is; a source is
 * looked at again in a different framing rather than held too long. Pure.
 */
export function reelPlan(format: ReelFormat, n: number, seed = 0, story = false, shape?: 'ba' | 'clips', dress?: unknown, /** rt699: the shop's turn through its board scenes */ boardTurn?: number): ReelPlan {
  const srcs = Math.max(1, Math.min(5, Math.floor(n) || 1));
  if (shape === 'ba' && srcs >= 2) return baPlan(srcs, Math.floor(seed) > 0 ? pick(seeded(Math.floor(seed)), 3) : 0);
  if (format === 'board') return boardPlan(srcs, Math.max(0, Math.floor(seed)), story, dress, boardTurn);
  // rt638 — NO TWO REELS CUT ALIKE. A format used to be one fixed edit: the same shots, the same lengths, the same place
  // for the words, so two reels in one format differed only in their footage and "design again" came back to a reel
  // already seen. A reel now carries a seed (its post and how many times it was designed again); from it come which
  // source opens, how long each shot holds, how each is framed, where the framed and split shots fall, which way the
  // cards lean and how the words are set. Seed 0 is the edit as it always was.
  const vary = Math.floor(seed) > 0; const rnd = seeded(Math.floor(seed));
  // (rt642: a reel whose lines belong to its clips keeps the clips in their given order — the order the service happens)
  const rot = vary && shape !== 'clips' ? pick(rnd, srcs) : pick(rnd, 1); const vshift = vary ? pick(rnd, VIEWS.length) : 0; const par = vary ? pick(rnd, 2) : 0;
  const lean = vary && pick(rnd, 2) ? -1 : 1; // (never on the shot the hook is still over: words across a framed card or a split read as a mistake)
  const splitAt = vary ? 2 + pick(rnd, 2) : 2; const cardAt = vary ? 2 + pick(rnd, 3) : -1;
  const alt = vary ? pick(rnd, 3) : 0;
  const count = format === 'editorial' ? Math.max(3, Math.min(4, srcs + 1)) : Math.max(4, Math.min(format === 'explain' ? 5 : 6, srcs * 2));
  const shots: ReelShot[] = []; const takes = new Array(srcs).fill(0) as number[];
  let at = 0;
  for (let i = 0; i < count; i += 1) {
    const last = i === count - 1;
    let src = i % srcs; let view = VIEWS[Math.floor(i / srcs) % VIEWS.length];
    let mode: ShotMode = 'full'; let len = 1.8; let tilt = 0; let src2: number | undefined; let flash = false; let dissolve = false;
    if (format === 'reveal') {
      // tease the lead up close, show the rest, and come back to the lead whole — that return is the reveal
      if (i === 0) { src = 0; view = VIEWS[3]; len = 2.2; }
      else if (last) { src = 0; view = VIEWS[0]; len = 2.8; flash = true; }
      else { const m = srcs - 1; const idx = m > 0 ? (i - 1) % (2 * m) : 0; src = m > 0 ? 1 + (idx < m ? idx : 2 * m - 1 - idx) : 0; view = VIEWS[(i % 2) + 1]; mode = (i + par) % 2 ? 'card' : 'full'; len = 1.7; tilt = (i % 4 === 1 ? -2.5 : 2.5) * lean; }
    } else if (format === 'beats') {
      len = i === 0 ? 1.6 : last ? 2 : 1.2;
      if (i === splitAt && srcs > 1 && !last) { mode = 'split'; src2 = (src + 1) % srcs; len = 1.8; }
      else if (i === cardAt && i > 0 && !last) { mode = 'card'; tilt = 2 * lean; len = 1.5; }
    } else if (format === 'editorial') {
      mode = (i + par) % 2 ? 'inset' : 'full'; len = 3; dissolve = i > 0;
      view = { zoom: (i + par) % 2 ? [1.02, 1.08] : [1.1, 1.02], focus: [0.5, 0.5] };
    } else { mode = 'panel'; len = 2.4; view = VIEWS[[0, 2, 1][i % 3]]; }
    if (vary) {
      // another source leads, the framings turn, and no shot holds exactly as long as it did last time
      src = (src + rot) % srcs; if (src2 !== undefined) src2 = (src2 + rot) % srcs;
      const vi = VIEWS.indexOf(view); if (vi >= 0 && !(format === 'reveal' && (i === 0 || last))) view = VIEWS[(vi + vshift) % VIEWS.length];
      len = Math.round(len * (0.86 + rnd() * 0.3) * 10) / 10;
    }
    const hero = format === 'reveal' ? last : i === 0;
    // every clip plays at its own speed: a browser slowing a 30 fps phone clip, or changing its speed mid-shot, judders
    const rate = 1; const ramp = false;
    const take = takes[src]; takes[src] += 1;
    shots.push({ src, ...(src2 !== undefined ? { src2 } : {}), at: Math.round(at * 100) / 100, len, mode, zoom: view.zoom, focus: view.focus, tilt, ...(flash ? { flash } : {}), ...(dissolve ? { dissolve } : {}), rate, ...(ramp ? { ramp } : {}), take, ...(hero ? { hero } : {}) });
    at += len;
  }
  // rt642: with a line waiting for each clip, the hook leaves early and the opening shot stays long enough for the first
  // clip's own line to be read on it
  const lead = shape === 'clips' ? 1.8 : 0;
  if (lead) {
    // …and no later shot is too short for a line to be read on it
    shots[0].len = Math.max(shots[0].len, lead + 1.5);
    at = 0; for (const sh of shots) { if (sh !== shots[0]) sh.len = Math.max(sh.len, 1.6); sh.at = Math.round(at * 100) / 100; sh.len = Math.round(sh.len * 10) / 10; at += sh.len; }
  }
  const body = Math.round(at * 100) / 100;
  const lastShot = shots[shots.length - 1];
  if (lead) return { format, shots, body, end: END_CARD, total: Math.round((body + END_CARD) * 100) / 100, hookUntil: lead, payoffFrom: Math.round((lastShot.at + 0.5) * 100) / 100, alt, make: makeOf(seed) };
  return { format, shots, body, end: END_CARD, total: Math.round((body + END_CARD) * 100) / 100, // the hook leaves with the first cut in the reveal (it must not ride onto the next shot); elsewhere it holds across it
    // (rt639: with lines to show after it, the slow format's headline leaves sooner)
    hookUntil: Math.min(body, format === 'editorial' ? (story ? 3.2 : 5.4) : format === 'reveal' ? shots[0].len : 2.6), payoffFrom: Math.round((lastShot.at + 0.5) * 100) / 100, alt, make: makeOf(seed) };
}

/**
 * rt762: the plan of a template reel. Its stretches are shots (so each clip is played from its own best moments); it has
 * no end card, the template's last beat is its ending. Pure.
 */
export function topicPlan(tpl: ReelTpl, n: number, lines = 0, /** rt770: how long it is to run, the clips' lengths (photos: none), the video's seed */ o: { len?: ReelLength; durs?: readonly number[] | null; seed?: number } = {}): ReelPlan {
  const c = topicCut(tpl, n, lines); const takes = new Map<number, number>(); const m = Math.max(1, Math.min(5, Math.floor(n) || 1)); const want = o.len ?? 'short'; const at = seamOf(tpl, lines);
  // (a before/after shows its "before" once: the chapters are looks at the finished work)
  const srcs = chapterSources(want, c.total, Array.from({ length: m }, (_, i) => c.shots.filter((s) => s.srcs.includes(i)).length), o.durs ?? null, tpl === 'before' ? [0] : []);
  const chap = chaptersOf(srcs, want, at, writesLines(tpl, lines) ? 0 : lines, o.seed ?? 0, c.total); const long = chaptersLong(chap); const r2 = (v: number) => Math.round(v * 100) / 100;
  const cut = !chap ? c.shots : c.shots.flatMap((s) => { const to = r2(s.at + s.len); if (to <= at + 0.02) return [s]; if (s.at >= at - 0.02) return [{ ...s, at: r2(s.at + long) }]; return [{ ...s, len: r2(at - s.at) }, { ...s, at: r2(at + long), len: r2(to - at), hero: false }]; });
  if (chap) { let t = at; const list = chap.list.map((h) => { const s = { src: h.src, srcs: [h.src], at: r2(t), len: h.len, hero: false }; t += h.len; return s; }); cut.push(...list); cut.sort((a, b) => a.at - b.at); }
  const late = (t: number) => (chap && t >= at ? r2(t + long) : t); const beats = [...c.beats.map((b) => ({ ...b, at: late(b.at) })), ...(chap ? cut.filter((s) => s.at >= at - 0.01 && s.at < at + long - 0.01).map((s) => ({ at: s.at, flash: false })) : [])].sort((a, b) => a.at - b.at);
  const total = r2(c.total + long);
  const shots: ReelShot[] = cut.map((s) => { const take = takes.get(s.src) ?? 0; for (const u of s.srcs) takes.set(u, (takes.get(u) ?? 0) + 1); return { src: s.src, srcs: s.srcs, at: s.at, len: s.len, mode: 'topic', zoom: [1, 1], focus: [0.5, 0.5], tilt: 0, rate: 1, take, ...(s.hero ? { hero: true } : {}) }; });
  return { format: 'board', shots, body: total, end: 0, total, hookUntil: Math.min(c.total, 2 * PACE), payoffFrom: late(c.ask), alt: 0, make: 0, tpl, chap, beats: beats.map((b, i) => ({ at: b.at, mode: `b${i}`, ...(b.flash ? { flash: true } : {}) })) };
}

/**
 * rt701: the make a reel wears, from its seed. The seed is 1 + the shop's part + its turn × 101 (API reelSeed), so each
 * turn — the next day's reel, or one more press of "design again" — moves to the NEXT make; three turns come round. Pure.
 */
export function makeOf(seed: number): number { const s = Math.max(0, Math.floor(seed)); return s > 0 ? (Math.floor((s - 1) / 101) + ((s - 1) % 101)) % 3 : 0; }

/**
 * rt642 — BEFORE / AFTER, cut as one: the shop's "before" picture held and looked at closely, the finished work arriving
 * on the reel's one marked cut, then seen again from nearer. Source 0 is the "before"; 1 (and 2) the finished work. Pure.
 */
function baPlan(srcs: number, alt: number): ReelPlan {
  const more = srcs > 2 ? 2 : 1;
  const rows: [number, number, ShotMode, number, number, boolean][] = [ // src, len, mode, view, tilt, flash
    [0, 2.8, 'full', 0, 0, false], [0, 1.6, 'card', 1, -2.5, false], [1, 2.6, 'full', 0, 0, true], [more, 1.7, 'card', 2, 2.5, false], [1, 2.6, 'full', 1, 0, false],
  ];
  const shots: ReelShot[] = []; let at = 0; const takes = [0, 0, 0];
  for (const [src, len, mode, v, tilt, flash] of rows) {
    shots.push({ src, at: Math.round(at * 100) / 100, len, mode, zoom: VIEWS[v].zoom, focus: VIEWS[v].focus, tilt, ...(flash ? { flash, hero: true } : {}), rate: 1, take: takes[src] });
    takes[src] += 1; at += len;
  }
  const body = Math.round(at * 100) / 100;
  return { format: 'reveal', shots, body, end: END_CARD, total: Math.round((body + END_CARD) * 100) / 100, hookUntil: 2.2, payoffFrom: Math.round((shots[4].at + 0.5) * 100) / 100, alt, make: alt };
}

/**
 * rt697 → rt703: how many sources a board needs. It was three (with fewer, every card of a scene showed the same picture);
 * now a board made from one or two sources lays only scenes with one or two windows (reel-board), so ONE is enough —
 * and a one-clip post gets a really different structure when it is designed again: cards on paper, not only full screen.
 */
export const BOARD_MIN = 1;
const BOARD_ELSE: Record<string, ReelFormat> = { craft: 'reveal', dish: 'beats', calm: 'editorial', steps: 'explain', print: 'beats' };
/**
 * rt697: the format a reel is really cut in. A board asked for with fewer than three sources is cut in its dress's
 * own first edit instead (which shows different moments of the one clip); every other request stands. Pure.
 */
export function cutFor(format: ReelFormat, sources: number, dress?: unknown): ReelFormat {
  return format === 'board' && sources < BOARD_MIN ? BOARD_ELSE[String(dress)] ?? 'explain' : format;
}

/**
 * rt696 — THE BOARD: four scenes on one sheet of paper (reel-board.ts picks them from the trade's twenty by what the
 * post has to show and to say). Each scene holds long enough for its cards to land and be looked at; a scene with
 * more cards holds a little longer. The seed picks the scenes, the paper and the lean. Pure.
 */
function boardPlan(srcs: number, seed: number, story: boolean, dress: unknown, turn?: number): ReelPlan {
  const scenes = boardScenes(dress, srcs, seed, story, 4, turn); const rnd = seeded(seed + 3);
  const paper = seed % 4; const lean = seed % 2 ? -1 : 1; const shots: ReelShot[] = []; const takes = new Array(srcs).fill(0) as number[]; let at = 0;
  scenes.forEach((sc, i) => {
    const slots = BOARD_SCENES[sc.scene].slots; let len = Math.min(3, 2.6 + slots * 0.08); if (seed > 0) len *= 0.94 + rnd() * 0.06; len = Math.round(len * 10) / 10; // (never past three seconds: the cards land in turn, so the screen keeps changing inside a scene)
    const take = takes[sc.srcs[0]]; for (const u of new Set(sc.srcs)) takes[u] += 1;
    shots.push({ src: sc.srcs[0], at: Math.round(at * 100) / 100, len, mode: 'board', zoom: [1, 1], focus: [0.5, 0.5], tilt: 0, rate: 1, take, ...(i === 0 ? { hero: true } : {}), scene: sc.scene, srcs: sc.srcs, paper, lean });
    at += len;
  });
  const body = Math.round(at * 100) / 100; const last = shots[shots.length - 1];
  return { format: 'board', shots, body, end: END_CARD, total: Math.round((body + END_CARD) * 100) / 100, hookUntil: shots[0].len, payoffFrom: Math.round((last.at + 0.5) * 100) / 100, alt: paper % 3, make: 0 };
}

/** A small repeatable generator: the same seed always gives the same reel (the three drawers must agree). Pure. */
function seeded(seed: number): () => number {
  let a = (seed * 2654435761) >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const pick = (rnd: () => number, n: number) => Math.min(n - 1, Math.floor(rnd() * n));

/** Which shot is on screen at T, and how far into it. Pure. */
export function shotAt(plan: ReelPlan, T: number): { i: number; t: number } {
  let i = plan.shots.length - 1;
  for (let k = 0; k < plan.shots.length; k += 1) if (T < plan.shots[k].at + plan.shots[k].len) { i = k; break; }
  return { i, t: Math.max(0, T - plan.shots[i].at) };
}

/**
 * rt622: where in a clip each take of it starts. One clip cut into four shots
 * used to be the same seconds reframed — it read as a zoom, not an edit. Now
 * every take is another moment: the takes are spread along the clip, and the
 * hero take sits on the clip's best stretch (`best`). `lens` is how much of
 * the clip each take plays (seconds of source, after its speed). A clip too
 * short to give the takes different moments keeps them where it can. Pure.
 */
export function takeStarts(duration: number, lens: readonly number[], hero: number, best: number): number[] {
  const m = lens.length; const D = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const cap = (s: number, len: number) => Math.round(Math.max(0, Math.min(s, Math.max(0, D - len - 0.05))) * 100) / 100;
  if (m <= 1 || D <= 0) return lens.map((len) => cap(best, len));
  // slots along the clip, one per take; the hero takes the slot nearest the best moment and sits exactly on it
  const slots = lens.map((_, j) => (D * (j + 0.5)) / m);
  let near = 0; for (let j = 1; j < m; j += 1) if (Math.abs(slots[j] - best) < Math.abs(slots[near] - best)) near = j;
  const rest = slots.map((_, j) => j).filter((j) => j !== near); const out: number[] = [];
  for (let k = 0; k < m; k += 1) out.push(k === hero ? cap(best, lens[k]) : cap(slots[rest.shift() ?? near] - lens[k] / 2, lens[k]));
  return out;
}

/** The speed a shot's clip plays at `t` seconds into it: a ramp opens at nearly double and settles in a third of a second. Pure. */
export function rateAt(shot: ReelShot, t: number): number {
  if (!shot.ramp || t >= 0.34) return shot.rate;
  return Math.round((shot.rate + 0.9 * (1 - ease(t / 0.34))) * 100) / 100;
}

/** Which sources must be running while a shot shows (a split screen plays two). Pure. */
export function sourcesOf(shot: ReelShot): number[] { if (shot.srcs?.length) return [...new Set(shot.srcs)]; return shot.src2 !== undefined && shot.src2 !== shot.src ? [shot.src, shot.src2] : [shot.src]; }

// ------------------------------------------------------------------ painting

interface Words { headline: string; sub: string; salon: string; link: string; accent: string; /** rt621: the shop's lettering */ voice?: string; /** rt640: the service this reel is about and how long it takes, from the shop's own menu */ tag?: string; /** rt641: the shop's own Google rating line */ proof?: string; /** rt693: what the reel is made of — its trade's dress (reel-dress.ts) */ dress?: string; /** rt743: whose trade this is — the reel is then made by the same hand as the shop's photo posts (reel-hand.ts) */ trade?: string; /** rt699: the occasion the post is for, and the shop's language (a board's seal names the day) */ occasion?: string; lang?: string; /** rt701: the last shot is framed on the work, so the craft dress may ring it */ ring?: boolean; /** rt762: the post's own lines, for a template reel */ story?: TopicStory | null }
type Pal = Record<string, string>;
const up = (t: string) => String(t || '').toLocaleUpperCase('vi');
const track = (ctx: Ctx, px: number) => { try { (ctx as Ctx & { letterSpacing?: string }).letterSpacing = `${px}px`; } catch { /* no tracking */ } };
const rr = (ctx: Ctx, x: number, y: number, w: number, h: number, r: number) => { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); };

/** The colours of a reel: the shop's accent and the tones of its lead picture. `avg` is that picture's average colour. */
export function reelPalette(accent: string, avg: [number, number, number] | null, paper?: string): Pal { return paletteOf(/^#[0-9a-f]{6}$/i.test(accent) ? accent : '#5B3FD9', avg, paper); }

/**
 * rt621: the face a reel's big words are set in for this shop — the format's
 * own face unless the shop's voice is a serif one. Pure.
 */
export function reelFace(own: (px: number) => string, voice?: string, italic = false): (px: number) => string {
  if (voice === 'soft') return (px) => softFont(px, italic);
  if (voice === 'fine') return (px) => fineFont(px, italic);
  return own;
}

const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);
const isStill = (p: Pic) => !('videoWidth' in (p.el as object));

/**
 * rt628 — WHAT A RENDER CAN AFFORD. A reel drawn frame by frame (rt625) is not
 * racing a clock, so each frame may cost what it costs: a real grade on the
 * footage, real blur through a cut and behind a card. The recorder (the
 * fallback for a browser that cannot encode) still draws in real time and
 * keeps the cheap versions. The renderer turns this on for its run.
 */
let rich = false;
export function reelRich(on: boolean) { rich = on; boardRich(on); topicGrade(on ? GRADE : ''); handClear(); craftClear(); }
/** The grade: a little contrast and colour, a touch of warmth — phone footage under salon light comes out flat and cold. */
const GRADE = 'contrast(1.08) saturate(1.14) brightness(1.02) sepia(0.06)';
const backOut = (x: number) => { const q = Math.max(0, Math.min(1, x)) - 1; return 1 + 2.2 * q * q * q + 1.2 * q * q; };
function source(ctx: Ctx, p: Pic | undefined, x: number, y: number, w: number, h: number, zoom: number, focus: [number, number], r = 0, T = 0, blur = 0) {
  ctx.save(); rr(ctx, x, y, w, h, r); ctx.clip();
  ctx.fillStyle = '#111'; ctx.fillRect(x, y, w, h);
  if (p && p.w && p.h) {
    // rt622: a photo is never dead still — it breathes the way a hand-held shot does (a clip already moves by itself)
    const still = isStill(p); const z = still ? zoom * 1.035 : zoom;
    const c = coverRect(p.w, p.h, w, h, z, focus[0], focus[1]);
    const dx = still ? Math.sin(T * 0.83) * w * 0.006 : 0; const dy = still ? Math.cos(T * 0.61) * h * 0.005 : 0;
    // graded, and blurred through a cut, when the reel is rendered; plain when it is recorded in real time (a filter there costs frames)
    if (rich) ctx.filter = blur > 0.5 ? `blur(${blur.toFixed(1)}px) ${GRADE}` : GRADE;
    ctx.drawImage(p.el, x + c.x + dx, y + c.y + dy, c.dw, c.dh); ctx.filter = 'none';
  }
  ctx.restore();
}

/**
 * rt622: the ground behind a framed shot is the footage itself, far out of
 * focus and dimmed — not a flat colour. It is what an editor does so a card
 * sits in the scene instead of on a slide. Drawn small and scaled up (a blur
 * filter on a full frame, sixty times a second, would drop frames).
 */
let soft: HTMLCanvasElement | null = null; let softer: HTMLCanvasElement | null = null;
function backdrop(ctx: Ctx, p: Pic | undefined, W: number, H: number, tint: string, dim: number) {
  ctx.fillStyle = tint; ctx.fillRect(0, 0, W, H);
  if (!p || !p.w || !p.h || typeof document === 'undefined') return;
  if (rich) { // a true out-of-focus copy of the footage
    const c = coverRect(p.w, p.h, W, H, 1.3, 0.5, 0.5); ctx.save(); ctx.filter = `blur(${Math.round(W * 0.034)}px) saturate(1.2)`; ctx.drawImage(p.el, c.x, c.y, c.dw, c.dh); ctx.filter = 'none';
    ctx.globalAlpha = dim; ctx.fillStyle = '#0C0A08'; ctx.fillRect(0, 0, W, H); ctx.restore(); return;
  }
  // down in two steps and up in two: each step averages, so no blocks or bands show when it fills the frame
  soft ??= Object.assign(document.createElement('canvas'), { width: 144, height: 256 }); softer ??= Object.assign(document.createElement('canvas'), { width: 144, height: 256 });
  const a = soft.getContext('2d')!; a.imageSmoothingEnabled = true; a.imageSmoothingQuality = 'high';
  const c = coverRect(p.w, p.h, soft.width, soft.height, 1.25, 0.5, 0.5); a.drawImage(p.el, c.x, c.y, c.dw, c.dh);
  const b = softer.getContext('2d')!; b.imageSmoothingEnabled = true; b.imageSmoothingQuality = 'high';
  b.drawImage(soft, 0, 0, 144, 256, 0, 0, 18, 32); b.drawImage(softer, 0, 0, 18, 32, 0, 0, 72, 128); b.drawImage(softer, 0, 0, 72, 128, 0, 0, 144, 256);
  ctx.save(); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(softer, -W * 0.04, -H * 0.04, W * 1.08, H * 1.08);
  ctx.globalAlpha = dim; ctx.fillStyle = '#0C0A08'; ctx.fillRect(0, 0, W, H); ctx.restore();
}

/**
 * A filled plate with its soft shadow, drawn ONCE and reused: a 50-pixel
 * shadow blur recomputed on every frame is what makes a recording stutter.
 */
const plates = new Map<string, HTMLCanvasElement>();
function plate(ctx: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string, blur: number, dy: number, alpha: number) {
  if (typeof document === 'undefined') { ctx.fillStyle = fill; rr(ctx, x, y, w, h, r); ctx.fill(); return; }
  const m = Math.ceil(blur * 2 + dy); const key = [Math.round(w), Math.round(h), Math.round(r), fill, blur, dy, alpha].join('|');
  let c = plates.get(key);
  if (!c) {
    if (plates.size > 12) plates.clear();
    c = Object.assign(document.createElement('canvas'), { width: Math.ceil(w + m * 2), height: Math.ceil(h + m * 2) });
    const p = c.getContext('2d')!; p.shadowColor = `rgba(20,14,10,${alpha})`; p.shadowBlur = blur; p.shadowOffsetY = dy; p.fillStyle = fill; rr(p, m, m, w, h, r); p.fill();
    plates.set(key, c);
  }
  ctx.drawImage(c, x - m, y - m);
}

/** rt622: the corners fall off a little, as through a lens — the eye goes to the middle and a flat phone clip gets depth. */
function vignette(ctx: Ctx, W: number, H: number, a = 0.3) {
  const g = ctx.createRadialGradient(W / 2, H * 0.48, H * 0.3, W / 2, H * 0.48, H * 0.78);
  g.addColorStop(0, 'rgba(8,6,4,0)'); g.addColorStop(1, `rgba(8,6,4,${a})`); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
}

/** One shot at `t` seconds into it. `prev` is the frame before the cut, for the format that dissolves. */
/**
 * rt695 — EVERY SHOT LOOKS AT THE WORK. The cut used to frame each source about fixed points near the middle of the
 * picture, whatever was there: a clip of a pedicure with the technician's head in the middle gave a reel — and an end
 * card — of the back of a head (the CEO's review of 26/12/2026). The reading of each file already says where the work
 * is; `at` is that point. The framing's own small drift is kept around it, and where the picture has no room to slide
 * (a phone clip is the shape of the frame) the shot steps in just far enough to bring the work toward the middle —
 * never past what a phone clip stays sharp at. No point known → the framing as it was. Pure.
 */
export const AIM_MAX_ZOOM = 1.5;
export function aimAt(zoom: number, focus: [number, number], at: readonly [number, number] | null | undefined): { zoom: number; focus: [number, number] } {
  if (!at || !Number.isFinite(at[0]) || !Number.isFinite(at[1])) return { zoom, focus };
  const c = (v: number) => Math.max(0.06, Math.min(0.94, v));
  const off = Math.max(Math.abs(at[0] - 0.5), Math.abs(at[1] - 0.5));
  const need = off > 0.06 ? Math.min(AIM_MAX_ZOOM, 1 / Math.max(0.4, 1 - 2 * off * 0.85)) : 1;
  return { zoom: Math.max(zoom, need), focus: [c(at[0] + (focus[0] - 0.5) * 0.3), c(at[1] + (focus[1] - 0.5) * 0.3)] };
}

export function paintShot(ctx: Ctx, W: number, H: number, plan: ReelPlan, i: number, t: number, srcs: (Pic | undefined)[], pal: Pal, prev?: CanvasImageSource | null, dress?: unknown, foci?: readonly (readonly [number, number] | null | undefined)[], /** rt743 */ by?: { headline?: string; sub?: string; salon?: string; trade?: unknown; occasion?: unknown; lang?: string; story?: TopicStory | null } | null, /** rt767 */ boxes?: readonly (readonly [number, number, number, number] | null | undefined)[]) {
  const s = plan.shots[i]; const k = W / 1080; const p = Math.min(1, t / s.len); const T = s.at + t;
  // rt762: a template reel draws everything here — the sources, its words and its ending
  if (plan.tpl) { paintTopic(ctx, W, plan.tpl, T, srcs, { headline: by?.headline ?? '', sub: by?.sub ?? '', salon: by?.salon ?? '', lang: by?.lang, occasion: str(by?.occasion), trade: str(by?.trade), story: by?.story }, pal, foci, boxes, plan.chap); return; }
  // rt696: a board shot is a sheet of paper with the sources laid on it as cards
  if (s.mode === 'board' && s.scene) { paintBoard(ctx, W, H, { scene: s.scene, srcs: s.srcs ?? [s.src], len: s.len, paper: s.paper ?? 0, lean: s.lean ?? 1, stay: i === plan.shots.length - 1, opens: i === 0 }, t, srcs, pal, dress, foci, by); return; }
  // rt622: the move eases out of the cut and into the next one — a hand on the lens, not a motor
  const move = s.zoom[0] + (s.zoom[1] - s.zoom[0]) * (p * p * (3 - 2 * p));
  // rt695: the shot is framed on the work in its source (and a split's second source on its own)
  const at = foci?.[s.src]; const aimed = aimAt(move, s.focus, at); const zoom = aimed.zoom; const focus = aimed.focus;
  const second = aimAt(move * 1.1, [0.5, 0.5], foci?.[s.src2 ?? s.src]);
  // rt628: the camera goes THROUGH a cut — it rushes in as a shot ends and lands, settling, as the next begins, with
  // the picture smeared for those few frames. It is the cut an editor makes by hand; a bare jump reads as a slideshow.
  const through = plan.format === 'beats' || plan.format === 'reveal'; const D = 0.2;
  const zin = through && i > 0 ? 1 - ease(t / D) : 0;
  const zout = through && i < plan.shots.length - 1 && s.len - t < D ? ((D - (s.len - t)) / D) ** 2 : 0;
  const punch = 1 + 0.2 * zin + 0.16 * zout; const smear = (zin + zout) * 18 * k;
  ctx.save(); ctx.textBaseline = 'alphabetic';
  if (s.mode === 'full') { source(ctx, srcs[s.src], 0, 0, W, H, zoom * punch, focus, 0, T, smear); vignette(ctx, W, H); }
  else if (s.mode === 'split') {
    const gap = 12 * k; const hh = (H - gap) / 2; const e = ease(t / 0.28);
    ctx.fillStyle = pal.tone; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.translate(-W * (1 - e), 0); source(ctx, srcs[s.src], 0, 0, W, hh, zoom, focus); ctx.restore();
    ctx.save(); ctx.translate(W * (1 - e), 0); source(ctx, srcs[s.src2 ?? s.src], 0, hh + gap, W, hh, second.zoom, second.focus); ctx.restore();
  } else if (s.mode === 'card') {
    backdrop(ctx, srcs[s.src], W, H, pal.toneDeep, 0.46); vignette(ctx, W, H, 0.36);
    // the card fills the frame's working height — a small card on a big dark field reads as an empty screen
    const cw = W * 0.84; const ch = H * 0.6; const cx = (W - cw) / 2; const cy = H * 0.19; const e = ease(t / 0.32);
    ctx.translate(W / 2, cy + ch / 2); ctx.rotate(((s.tilt + (1 - e) * (s.tilt > 0 ? 4 : -4)) * Math.PI) / 180); ctx.translate(-W / 2, -(cy + ch / 2) + (1 - e) * 60 * k);
    plate(ctx, cx - 14 * k, cy - 14 * k, cw + 28 * k, ch + 28 * k, 26 * k, '#FDFBF7', 50 * k, 22 * k, 0.45);
    source(ctx, srcs[s.src], cx, cy, cw, ch, zoom, focus, 14 * k, T);
  } else if (s.mode === 'inset') {
    // rt693: the slow format's second look is the same footage seen CLOSE, filling the frame. It used to be a small
    // print on an empty page — half the screen was blank paper (the CEO's review of 26/12/2026).
    // (rt695: close ON THE WORK when the file's reading says where it is; else to one side, as before)
    source(ctx, srcs[s.src], 0, 0, W, H, at ? Math.max(zoom, AIM_MAX_ZOOM) : move * 1.5, at ? focus : [i % 4 === 1 ? 0.34 : 0.66, 0.56], 0, T); vignette(ctx, W, H, 0.4);
  } else {
    // rt693: the explainer's picture fills the frame (its subject kept in the upper half) and the words ride on a card
    // over it. It used to be a picture and a panel on a flat field with the lower half of the screen empty.
    // (rt695: the work is brought into the upper half, clear of the card: the crop is centred a little BELOW it)
    source(ctx, srcs[s.src], 0, 0, W, H, at ? Math.max(zoom, 1.3) : move * 1.12, at ? [focus[0], Math.min(0.94, focus[1] + 0.16)] : [s.focus[0], Math.min(s.focus[1], 0.34)], 0, T); vignette(ctx, W, H, 0.3);
    scrim(ctx, W, H, 0.62, 0.4);
  }
  ctx.restore();
  // rt693: a café's reel opens printed in two inks, and the colour is wiped in as the first shot ends
  if (dress === 'print' && i === 0 && s.mode === 'full') printWipe(ctx, W, H, k, (t - (s.len - 0.9)) / 0.6, pal);
  if (s.dissolve && prev && t < 0.55) { ctx.save(); ctx.globalAlpha = 1 - ease(t / 0.55); ctx.drawImage(prev, 0, 0, W, H); ctx.restore(); }
  // rt622: the reveal arrives on a sweep of warm light across the frame (a lens catching the sun), not a white-out
  if (s.flash && t < 0.6) {
    ctx.save(); ctx.globalCompositeOperation = 'screen';
    if (t < 0.26) { ctx.globalAlpha = 0.5 * (1 - t / 0.26); ctx.fillStyle = '#FFF4E2'; ctx.fillRect(0, 0, W, H); }
    const x = -W * 0.6 + (W * 2.2) * ease(t / 0.6); const g = ctx.createLinearGradient(x - W * 0.5, 0, x + W * 0.5, H * 0.5);
    g.addColorStop(0, 'rgba(255,214,160,0)'); g.addColorStop(0.5, 'rgba(255,222,176,.55)'); g.addColorStop(1, 'rgba(255,214,160,0)');
    ctx.globalAlpha = 1 - t / 0.6; ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.restore();
  }
}

function fitted(ctx: Ctx, face: (px: number) => string, text: string, maxW: number, lines: number, maxPx: number, minPx: number, maxH: number, lh: number) {
  return fitBlock((t, px) => { ctx.font = face(px); return ctx.measureText(t).width; }, text, maxW, lines, maxPx, minPx, maxH, lh);
}
function scrim(ctx: Ctx, W: number, H: number, from: number, a: number) {
  const g = ctx.createLinearGradient(0, H * from, 0, H); g.addColorStop(0, 'rgba(10,8,6,0)'); g.addColorStop(0.55, `rgba(10,8,6,${a})`); g.addColorStop(1, `rgba(10,8,6,${a})`);
  ctx.fillStyle = g; ctx.fillRect(0, H * from, W, H * (1 - from));
}
function chipLine(ctx: Ctx, text: string, x: number, base: number, px: number, fill: string, ink: string, padX = 0.34) {
  const w = ctx.measureText(text).width; ctx.fillStyle = fill; ctx.fillRect(x - px * padX, base - px * 0.9, w + px * padX * 2, px * 1.22);
  ctx.fillStyle = ink; ctx.fillText(text, x, base);
}

/**
 * rt622 — THE ACCENT. One mark in the shop's colour that the eye lands on: a
 * brush stroke drawn under the hook as it lands (a hand underlining the point).
 * `p` 0→1 draws it on.
 */
function stroke(ctx: Ctx, x: number, y: number, w: number, k: number, colour: string, p: number) {
  if (p <= 0) return; const n = 22; const upTo = Math.max(1, Math.round(n * Math.min(1, p)));
  ctx.save(); ctx.strokeStyle = colour; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = 16 * k; ctx.beginPath();
  for (let j = 0; j <= upTo; j += 1) { const q = j / n; const px = x + w * q; const py = y + Math.sin(q * Math.PI * 1.15) * -9 * k + q * 6 * k; if (j) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
  ctx.stroke(); ctx.restore();
}

/** The invitation at the pay-off: it lands with a small overshoot and then breathes once a second, so it is seen without shouting. */
function invite(ctx: Ctx, text: string, x: number, base: number, px: number, fill: string, ink: string, since: number) {
  const land = popIn(since); const beat = since > 0.5 ? 1 + 0.035 * Math.max(0, Math.sin((since - 0.5) * Math.PI * 2 / 1.1)) : 1;
  const w = ctx.measureText(text).width; const s = land.scale * beat;
  ctx.save(); ctx.globalAlpha *= land.alpha; ctx.translate(x + w / 2, base - px * 0.3); ctx.scale(s, s); ctx.translate(-(x + w / 2), -(base - px * 0.3));
  const padX = px * 0.5; ctx.fillStyle = fill; rr(ctx, x - padX, base - px * 1.02, w + padX * 2, px * 1.5, px * 0.75); ctx.fill();
  ctx.fillStyle = ink; ctx.fillText(text, x, base); ctx.restore();
}

/** Small four-point glints that open and close around the pay-off — the catch-light of a finished piece. */
function glints(ctx: Ctx, W: number, H: number, k: number, t: number, colour: string) {
  if (t < 0 || t > 1.1) return;
  const at: [number, number, number, number][] = [[0.78, 0.2, 34, 0], [0.16, 0.3, 22, 0.16], [0.7, 0.56, 26, 0.3]];
  ctx.save(); ctx.fillStyle = colour;
  for (const [fx, fy, r0, d] of at) {
    const q = (t - d) / 0.7; if (q <= 0 || q >= 1) continue; const r = r0 * k * Math.sin(q * Math.PI); const cx = W * fx; const cy = H * fy;
    ctx.globalAlpha = Math.sin(q * Math.PI); ctx.beginPath();
    for (let j = 0; j < 8; j += 1) { const an = (j / 8) * Math.PI * 2 + q * 0.6; const rad = j % 2 ? r * 0.18 : r; ctx.lineTo(cx + Math.cos(an) * rad, cy + Math.sin(an) * rad); }
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

/**
 * rt628: where the reel is, as the bars at the top of a story — one per shot,
 * filling as it plays. It gives the eye a rhythm to follow and says the reel
 * is short, which keeps a viewer to the end.
 */
function bars(ctx: Ctx, W: number, H: number, plan: ReelPlan, T: number, ink: string) {
  const k = W / 1080; const x0 = W * SAFE.x0; const wide = W * (SAFE.x1 - SAFE.x0); const n = plan.shots.length; const gap = 8 * k; const bw = (wide - gap * (n - 1)) / n; const y = H * SAFE.y0; const h = 6 * k;
  ctx.save();
  plan.shots.forEach((sh, j) => {
    const x = x0 + j * (bw + gap); const done = Math.max(0, Math.min(1, (T - sh.at) / sh.len));
    ctx.globalAlpha = 0.38; ctx.fillStyle = ink; rr(ctx, x, y, bw, h, h / 2); ctx.fill();
    if (done > 0) { ctx.globalAlpha = 1; rr(ctx, x, y, Math.max(h, bw * done), h, h / 2); ctx.fill(); }
  });
  ctx.restore();
}

/**
 * rt628: a round stamp that turns slowly — the invitation and the shop's name
 * set around a disc in the shop's colour. It lands at the pay-off in the
 * corner farthest from what the shot is about, so it never sits on the work.
 */
function stamp(ctx: Ctx, W: number, H: number, k: number, since: number, text: string, focus: [number, number], fill: string, ink: string) {
  if (since <= 0 || !text.trim()) return;
  const spots: [number, number][] = [[0.27, 0.27], [0.69, 0.27], [0.69, 0.56]]; // (the lower left belongs to the invitation)
  let at = spots[0]; let far = -1; for (const sp of spots) { const d = Math.hypot(sp[0] - focus[0], sp[1] - focus[1]); if (d > far) { far = d; at = sp; } }
  const land = backOut(since / 0.45); const R = 134 * k * land; if (R < 2) return;
  ctx.save(); ctx.translate(W * at[0], H * at[1]); ctx.rotate(-0.25 + since * 0.5);
  ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 24 * k; ctx.shadowOffsetY = 8 * k; ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill();
  ctx.shadowColor = 'transparent'; ctx.strokeStyle = ink; ctx.globalAlpha = 0.55; ctx.lineWidth = 2 * k; ctx.beginPath(); ctx.arc(0, 0, R * 0.56, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
  // the words, letter by letter, round the rim
  const px = R * 0.2; ctx.font = bodyFont(px, 700); ctx.fillStyle = ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const ring = `${text.toLocaleUpperCase('vi')} \u2022 `; let line = ring; while (ctx.measureText(line + ring).width < 2 * Math.PI * R * 0.78 * 0.98) line += ring;
  const chars = [...line]; const step = (Math.PI * 2) / chars.length;
  chars.forEach((ch, j) => { ctx.save(); ctx.rotate(j * step); ctx.translate(0, -R * 0.78); ctx.fillText(ch, 0, 0); ctx.restore(); });
  // an arrow at the heart of it, which does not turn with the rim
  ctx.rotate(-(-0.25 + since * 0.5)); ctx.font = bodyFont(R * 0.62, 700); ctx.fillText('\u2192', 0, R * 0.03);
  ctx.restore();
}

/** The shop's name, small, at the top of the safe area — on every frame, so a reel shared on its own still says whose it is. */
function kicker(ctx: Ctx, W: number, H: number, w: Words, ink: string, shadow: boolean, a = 1) {
  const text = up(w.salon).slice(0, 30); if (!text) return;
  const k = W / 1080; const px = 38 * k; const x = W * SAFE.x0; const y = H * (SAFE.y0 + 0.036);
  // over footage the name sits on a soft fall of shade from the top, so it reads on a white towel as on a dark table
  if (shadow) { const g = ctx.createLinearGradient(0, 0, 0, H * 0.24); g.addColorStop(0, `rgba(10,8,6,${0.5 * a})`); g.addColorStop(1, 'rgba(10,8,6,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H * 0.24); }
  ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = ink; if (shadow) { ctx.shadowColor = 'rgba(0,0,0,.7)'; ctx.shadowBlur = 14 * k; }
  ctx.fillRect(x, y - px * 0.34, 36 * k, Math.max(2, 2.5 * k));
  ctx.font = bodyFont(px * 0.82, 700); track(ctx, px * 0.2); ctx.textAlign = 'left'; ctx.fillText(text, x + 50 * k, y); track(ctx, 0);
  ctx.restore();
}

/** rt693: the explainer's card — from the middle of the frame down to where the apps' own text begins. */
function cardBox(W: number, H: number) { return { x: W * 0.05, y: H * 0.47, w: W * 0.83, h: H * 0.28 }; }
/** rt693: a hairline frame drawn round the working area, corner to corner, as the slow format opens. `p` 0→1 draws it. */
function hairline(ctx: Ctx, W: number, H: number, k: number, p: number) {
  if (p <= 0) return; const x = W * 0.065; const y = H * 0.12; const w = W * 0.805; const h = H * 0.66; let left = Math.min(1, p) * 2 * (w + h); let cx = x; let cy = y;
  ctx.save(); ctx.strokeStyle = 'rgba(255,248,236,.9)'; ctx.lineWidth = Math.max(1.5, 3 * k); ctx.beginPath(); ctx.moveTo(x, y);
  for (const [dx, dy] of [[w, 0], [0, h], [-w, 0], [0, -h]] as const) { const L = Math.abs(dx) + Math.abs(dy); const q = Math.min(1, left / L); cx += dx * q; cy += dy * q; ctx.lineTo(cx, cy); left -= L * q; if (left <= 0) break; }
  ctx.stroke(); ctx.restore();
}

/** Everything written over the body of the reel at time T: the hook, the shop, the invitation at the pay-off. */
export function paintWords(ctx: Ctx, W: number, H: number, plan: ReelPlan, T: number, w: Words, pal: Pal) {
  if (plan.tpl) return; // rt762: a template has written its own
  if (plan.format === 'board') return; // rt696: a board sets its own words (paintStory), as labels on the sheet
  const k = W / 1080; const { i } = shotAt(plan, T); const shot = plan.shots[i];
  const x0 = W * SAFE.x0; const wide = W * (SAFE.x1 - SAFE.x0);
  const lightBg = false; // rt693: every shot is footage now (the framed page and the flat panel are gone)
  const cta = w.sub ? `${w.sub} →` : '';
  const dress = isReelDress(w.dress) ? w.dress : null;
  // rt743: the hook, the shop and the invitation in the photo posts' own materials (the explainer's note is painted with its lines, in paintStory)
  const hand = handOf(w, pal);
  if (hand) {
    const away = Math.max(0, Math.min(1, (plan.hookUntil - T) / 0.25)); handTag(ctx, W, hand, w.salon);
    if (plan.format === 'explain') return;
    if (T < plan.hookUntil) handHook(ctx, W, hand, T, away, plan.make + plan.alt + (plan.format === 'beats' ? 1 : plan.format === 'editorial' ? 2 : 0), w);
    if (T > plan.payoffFrom) handAsk(ctx, W, hand, T - plan.payoffFrom, w.sub);
    return;
  }
  ctx.save(); ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  const out = Math.max(0, Math.min(1, (plan.hookUntil - T) / 0.25));
  const payoff = Math.max(0, Math.min(1, (T - plan.payoffFrom) / 0.3));

  if (plan.format === 'reveal') {
    kicker(ctx, W, H, w, pal.cream, shot.mode === 'full');
    if (T < plan.hookUntil && dress && dressHook(ctx, W, H, dress, T, out, plan.alt, w, pal, x0, wide, plan.make)) { /* rt693: the hook in the trade's own material */ }
    else if (T < plan.hookUntil) {
      // the hook: capitals on blocks of the shop's colour, set a little off level, each line landing in turn
      const head = reelFace(displayFont, w.voice); const f = fitted(ctx, head, up(w.headline), wide * 0.9, 3, 124 * k, 60 * k, H * 0.26, 1.3);
      // rt638: set high and leaning left, lower and leaning right, or level in the middle — by the reel's own seed
      const [hy, hr] = ([[0.24, -3], [0.46, 3], [0.35, 0]] as const)[plan.alt % 3];
      ctx.save(); ctx.translate(x0, H * hy); ctx.rotate((hr * Math.PI) / 180); ctx.translate(-(1 - out) * W * 0.9, 0); ctx.globalAlpha = out;
      ctx.font = head(f.px);
      f.lines.forEach((line, n) => {
        const a = popIn(T - 0.1 - n * 0.14); if (a.alpha <= 0) return;
        ctx.save(); ctx.globalAlpha = out * a.alpha; ctx.translate(f.px * 0.34, n * f.px * 1.3 + f.px); ctx.scale(a.scale, a.scale);
        chipLine(ctx, line, 0, 0, f.px, pal.accent, pal.onAccent); ctx.restore();
      });
      ctx.restore();
    }
    const own = payoff > 0 && cta && dress ? (scrim(ctx, W, H, 0.5, 0.4 * payoff), dressInvite(ctx, W, H, dress, T - plan.payoffFrom, w, pal, x0, wide, plan.make)) : false;
    if (payoff > 0 && cta && !own) {
      scrim(ctx, W, H, 0.5, 0.55 * payoff);
      const px = 60 * k; ctx.globalAlpha = payoff; ctx.font = bodyFont(px, 700);
      invite(ctx, cta, x0 + px * 0.5, H * 0.7, px, pal.accent, pal.onAccent, T - plan.payoffFrom);
    }
    glints(ctx, W, H, k, T - plan.shots[plan.shots.length - 1].at - 0.15, pal.cream);
    ctx.globalAlpha = 1; bars(ctx, W, H, plan, T, pal.cream);
    // (a dress that brings its own invitation does not also get the turning stamp — except the café, whose stamp it is)
    if (!own || dress === 'print') stamp(ctx, W, H, k, T - plan.payoffFrom - 0.35, [w.sub, w.salon].filter(Boolean).join(' \u2022 '), plan.shots[plan.shots.length - 1].focus, pal.cream, pal.ink);
  } else if (plan.format === 'beats') {
    kicker(ctx, W, H, w, pal.cream, true);
    bars(ctx, W, H, plan, T, pal.cream);
    if (T < plan.hookUntil && dress && dressHook(ctx, W, H, dress, T, out, plan.alt, w, pal, x0, wide, plan.make)) { /* rt693 */ }
    else if (T < plan.hookUntil) {
      scrim(ctx, W, H, 0.36, 0.7 * out);
      const head = reelFace(displayFont, w.voice); const f = fitted(ctx, head, up(w.headline), wide, 4, 158 * k, 70 * k, H * 0.3, 1.02);
      // rt638: low on the left (as before), high under the kicker, or low and centred — by the reel's own seed
      const high = plan.alt % 3 === 1; const mid = plan.alt % 3 === 2;
      const top = high ? H * 0.2 : H * 0.735 - f.lines.length * f.px * 1.02;
      if (high) { const g = ctx.createLinearGradient(0, 0, 0, H * 0.6); g.addColorStop(0, `rgba(0,0,0,${0.62 * out})`); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H * 0.6); }
      const hx = mid ? x0 + wide / 2 : x0; ctx.textAlign = mid ? 'center' : 'left';
      ctx.font = head(f.px); ctx.fillStyle = pal.cream;
      // each line rises out of its own slot, like type pushed up through a gap — set motion, not a pop
      f.lines.forEach((line, n) => {
        const q = (T - 0.06 - n * 0.1) / 0.38; if (q <= 0) return;
        const base = top + f.px * 0.86 + n * f.px * 1.02; const rise = (1 - backOut(q)) * f.px * 1.1;
        ctx.save(); ctx.globalAlpha = out; ctx.beginPath(); ctx.rect(0, base - f.px * 0.95, W, f.px * 1.12); ctx.clip(); ctx.fillText(line, hx, base + rise); ctx.restore();
      });
      // the accent: a stroke of the shop's colour under the last line, drawn as the hook finishes landing
      const lastLine = f.lines[f.lines.length - 1] ?? ''; ctx.globalAlpha = out;
      const sw = Math.min(wide, ctx.measureText(lastLine).width);
      stroke(ctx, mid ? hx - sw / 2 : x0, top + f.lines.length * f.px * 1.02 + 26 * k, sw, k, pal.accent, (T - 0.3 - f.lines.length * 0.11) / 0.35);
      ctx.globalAlpha = 1; ctx.textAlign = 'left';
    }
    if (payoff > 0 && cta && dress && (scrim(ctx, W, H, 0.5, 0.4 * payoff), dressInvite(ctx, W, H, dress, T - plan.payoffFrom, w, pal, x0, wide, plan.make))) {
      if (dress === 'print') stamp(ctx, W, H, k, T - plan.payoffFrom - 0.3, [w.sub, w.salon].filter(Boolean).join(' \u2022 '), plan.shots[plan.shots.length - 1].focus, pal.cream, pal.ink);
    } else if (payoff > 0 && cta) { scrim(ctx, W, H, 0.5, 0.5 * payoff); const px = 60 * k; ctx.globalAlpha = payoff; ctx.font = bodyFont(px, 700); invite(ctx, cta, x0 + px * 0.5, H * 0.7, px, pal.accent, pal.onAccent, T - plan.payoffFrom); ctx.globalAlpha = 1;
      stamp(ctx, W, H, k, T - plan.payoffFrom - 0.3, [w.sub, w.salon].filter(Boolean).join(' \u2022 '), plan.shots[plan.shots.length - 1].focus, pal.cream, pal.ink); }
  } else if (plan.format === 'editorial') {
    // rt693 — the slow format, rebuilt: the footage fills the frame, a hairline frame is drawn round it as the reel
    // opens, and the headline arrives large in the middle, a line at a time. (It was a small headline low on the
    // frame over a picture that half the time sat on an empty page.)
    kicker(ctx, W, H, w, pal.cream, true);
    hairline(ctx, W, H, k, ease((T - 0.2) / 1.6));
    if (T < plan.hookUntil) {
      const f = fitted(ctx, (px) => fineFont(px, true), w.headline, wide, 4, 150 * k, 60 * k, H * 0.3, 1.06);
      const block = f.lines.length * f.px * 1.06; const top = H * 0.44 - block / 2;
      const g = ctx.createLinearGradient(0, top - H * 0.1, 0, top + block + H * 0.1); g.addColorStop(0, 'rgba(10,8,6,0)'); g.addColorStop(0.3, `rgba(10,8,6,${0.42 * out})`); g.addColorStop(0.7, `rgba(10,8,6,${0.42 * out})`); g.addColorStop(1, 'rgba(10,8,6,0)');
      ctx.fillStyle = g; ctx.fillRect(0, top - H * 0.1, W, block + H * 0.2);
      ctx.fillStyle = pal.cream; ctx.textAlign = 'center'; ctx.font = fineFont(f.px, true); ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 18 * k; ctx.shadowOffsetY = 3 * k;
      f.lines.forEach((line, n) => { const a = ease((T - 0.6 - n * 0.5) / 0.7); ctx.globalAlpha = Math.max(0, Math.min(a, out)); ctx.fillText(line, W / 2, top + f.px * 0.86 + n * f.px * 1.06 + (1 - a) * 20 * k); });
      ctx.shadowColor = 'transparent'; ctx.globalAlpha = 1;
    }
    if (payoff > 0 && cta) {
      scrim(ctx, W, H, 0.5, 0.5 * payoff);
      const px = 34 * k; ctx.globalAlpha = payoff; ctx.fillStyle = pal.cream; ctx.textAlign = 'center'; ctx.fillRect(W / 2 - 40 * k, H * 0.672, 80 * k, 2 * k); ctx.font = bodyFont(px, 500); track(ctx, px * 0.2); ctx.fillText(up(cta), W / 2, H * 0.712); track(ctx, 0);
    }
  } else {
    // the explainer: a white panel under the picture carries the words the whole way through
    // (rt693: the card is larger and so is its type — it fills the working height down to where the apps' own text begins)
    const { x: px0, y: py, w: pw, h: ph } = cardBox(W, H); const a = ease(T / 0.35);
    ctx.save(); ctx.translate(0, (1 - a) * 60 * k); ctx.globalAlpha = a;
    ctx.shadowColor = 'rgba(0,0,0,.18)'; ctx.shadowBlur = 40 * k; ctx.shadowOffsetY = 14 * k; ctx.fillStyle = '#FFFFFF'; rr(ctx, px0, py, pw, ph, 36 * k); ctx.fill(); ctx.shadowColor = 'transparent';
    ctx.fillStyle = pal.accent; ctx.beginPath(); ctx.arc(px0 + 52 * k, py + 62 * k, 13 * k, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = pal.accentDeep; ctx.font = monoFont(26 * k, true); track(ctx, 26 * k * 0.14); ctx.fillText(up(w.salon).slice(0, 26), px0 + 80 * k, py + 71 * k); track(ctx, 0);
    const room = ph - 110 * k - (payoff > 0 && cta ? 96 * k : 24 * k);
    const f = fitted(ctx, (px) => bodyFont(px, 700), w.headline, pw - 96 * k, 3, 100 * k, 44 * k, room, 1.12);
    ctx.fillStyle = pal.ink; ctx.font = bodyFont(f.px, 700);
    f.lines.forEach((line, n) => ctx.fillText(line, px0 + 48 * k, py + 110 * k + f.px * 0.84 + n * f.px * 1.12));
    if (payoff > 0 && cta) { const px = 40 * k; ctx.globalAlpha = a * payoff; ctx.font = bodyFont(px, 700); chipLine(ctx, cta, px0 + 48 * k + px * 0.34, py + ph - 42 * k, px, pal.accent, pal.onAccent); }
    ctx.restore();
  }
  ctx.restore();
}

export type StoryKind = 'steps' | 'tips' | 'ask' | 'detail' | 'pov' | 'ba';
export interface ReelStory { kind: StoryKind; lines: string[]; /** rt642: line N belongs to the Nth clip */ by?: 'clip' }
/** The shape of plan a story calls for (before/after is its own cut; lines per clip keep the clips in order). */
export const storyShape = (s: ReelStory | null | undefined): 'ba' | 'clips' | undefined => (s?.kind === 'ba' ? 'ba' : s?.by === 'clip' ? 'clips' : undefined);
export function isStory(v: unknown): v is ReelStory {
  const r = v as ReelStory | null;
  return !!r && typeof r === 'object' && ['steps', 'tips', 'ask', 'detail', 'pov', 'ba'].includes(String(r.kind)) && Array.isArray(r.lines) && r.lines.length >= 2 && r.lines.every((l) => typeof l === 'string');
}

/**
 * rt639: when each on-screen line of the story is up. The lines share the stretch between the hook leaving and the
 * invitation arriving; a line needs at least 1.3 s to be read, so a short reel shows the first few and drops the rest
 * rather than flashing them all. Pure.
 */
export function storySlots(plan: ReelPlan, n: number): { from: number; len: number }[] {
  const from = plan.hookUntil + 0.15; const to = plan.payoffFrom - 0.1; const room = to - from;
  const count = Math.max(0, Math.min(Math.floor(n), Math.floor(room / 1.3)));
  if (count < 1) return [];
  const len = Math.round((room / count) * 100) / 100;
  return Array.from({ length: count }, (_, i) => ({ from: Math.round((from + i * len) * 100) / 100, len }));
}

/**
 * rt640: the picture pushes in a touch as each line of the story lands and settles back — the small "punch" an editor
 * puts on a point being made. 1 = no push. Pure.
 */
export function storyPunch(plan: ReelPlan, T: number, story: ReelStory): number {
  if (plan.tpl || plan.format === 'board') return 1; // (a sheet of paper is not pushed in on)
  for (const s of storyWindows(plan, story)) { if (!s) continue; const q = T - s.from; if (q >= 0 && q < 0.5) return 1 + 0.045 * (1 - ease(q / 0.5)); }
  return 1;
}

/**
 * rt642: when each line is up. A story whose lines belong to the clips shows line N on the first shot of clip N that
 * comes after the line before it, for as long as that shot holds (a line needs 1.1 s clear of the hook); a line whose
 * clip never gets such a shot is left out. Fewer than two placed → the lines simply share the time, as before. A
 * before/after has no timed lines (its two words follow the picture). Pure.
 */
export function storyWindows(plan: ReelPlan, story: ReelStory): ({ from: number; len: number } | null)[] {
  if (story.kind === 'ba') return [];
  if (story.by === 'clip') {
    const clear = plan.hookUntil + 0.1; const out: ({ from: number; len: number } | null)[] = []; let ptr = 0;
    for (let k = 0; k < story.lines.length; k += 1) {
      let hit: { from: number; len: number } | null = null;
      for (let i = ptr; i < plan.shots.length; i += 1) {
        const sh = plan.shots[i]; if (sh.src !== k) continue;
        const from = Math.max(sh.at + 0.05, clear); const to = Math.min(sh.at + sh.len, plan.payoffFrom - 0.05);
        if (to - from >= 1.1) { hit = { from: Math.round(from * 100) / 100, len: Math.round((to - from) * 100) / 100 }; ptr = i + 1; break; }
      }
      out.push(hit);
    }
    if (out.filter(Boolean).length >= 2) return out;
  }
  return storySlots(plan, story.lines.length);
}

/** rt642: the two words of a before/after, each on the picture it names: the first on a dark plate, the second on the shop's colour. */
function paintBeforeAfter(ctx: Ctx, W: number, H: number, plan: ReelPlan, T: number, story: ReelStory, w: Words, pal: Pal) {
  if (T < plan.hookUntil + 0.1 || T >= plan.body) return;
  const { i, t } = shotAt(plan, T); const sh = plan.shots[i]; const after = sh.src !== 0; const k = W / 1080;
  // how long this word has been up: since the hook left, or since the picture changed sides
  let since = t; for (let j = i - 1; j >= 0 && (plan.shots[j].src !== 0) === after; j -= 1) since += plan.shots[j].len;
  if (!after) since = Math.min(since, T - plan.hookUntil - 0.1);
  const pop = popIn(since); if (pop.alpha <= 0) return;
  const text = up(story.lines[after ? 1 : 0] ?? ''); const px = 92 * k; const head = reelFace(displayFont, w.voice);
  ctx.save(); ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left'; ctx.font = head(px);
  const tw = ctx.measureText(text).width; const x = W * SAFE.x0; const y = H * 0.262; // clear below the shop's name
  ctx.globalAlpha = pop.alpha; ctx.translate(x, y); ctx.scale(pop.scale, pop.scale);
  ctx.fillStyle = after ? pal.accent : 'rgba(18,14,12,.86)'; ctx.fillRect(0, -px * 0.92, tw + px * 0.7, px * 1.24);
  ctx.fillStyle = after ? pal.onAccent : pal.cream; ctx.fillText(text, px * 0.35, 0);
  ctx.restore();
}

/**
 * rt639 — THE STORY ON THE SCREEN. Between the hook and the invitation a reel now says something every couple of
 * seconds, in the way its story calls for: a numbered step with the row of steps under it, a large numeral beside a
 * tip, a question on a light plate and its answer on the shop's colour, or a fine line naming the detail in view with
 * a ring drawn round it. Each line slides in, holds and leaves before the next. Only the post's own lines are drawn.
 */
export function paintStory(ctx: Ctx, W: number, H: number, plan: ReelPlan, T: number, story: ReelStory | null | undefined, w: Words, pal: Pal) {
  if (plan.tpl) return;
  if (plan.format === 'board') { // rt696: the board's words — the shop, the link and this scene's labels, with the story's lines where the scene is built on them
    const { i, t } = shotAt(plan, T); const s = plan.shots[i];
    if (s?.scene) paintBoardWords(ctx, W, H, { scene: s.scene, srcs: s.srcs ?? [s.src], len: s.len, paper: s.paper ?? 0, lean: s.lean ?? 1, stay: i === plan.shots.length - 1, opens: i === 0 }, t, w, story && isStory(story) ? story.lines : [], pal, w.dress);
    return;
  }
  const hand = handOf(w, pal); const note = hand && plan.format === 'explain' ? hand : null; const ask = T > plan.payoffFrom ? { cta: w.sub, t: T - plan.payoffFrom } : null;
  if (!story || !isStory(story)) { if (note) handNote(ctx, W, note, T, w.headline, null, ask); return; }
  if (story.kind === 'ba') { paintBeforeAfter(ctx, W, H, plan, T, story, w, pal); return; }
  const wins = storyWindows(plan, story); const slots = wins.filter((x): x is { from: number; len: number } => !!x); if (!slots.length) { if (note) handNote(ctx, W, note, T, w.headline, null, ask); return; }
  let n = -1; for (let i = 0; i < wins.length; i += 1) { const x = wins[i]; if (x && T >= x.from && T < x.from + x.len) { n = i; break; } }
  if (n < 0) { if (note) handNote(ctx, W, note, T, w.headline, null, ask); return; }
  const q = T - wins[n]!.from; const len = wins[n]!.len; const k = W / 1080;
  if (note) { handNote(ctx, W, note, T, w.headline, { text: story.lines[n], n, num: story.kind === 'steps' || story.kind === 'tips', q }, null); return; }
  const a = Math.max(0, Math.min(ease(q / 0.24), 1 - ease((q - (len - 0.2)) / 0.2))); if (a <= 0) return;
  if (hand) { handLine(ctx, W, hand, q, a, story.lines[n], n, story.kind); return; }
  const light = false; // rt693: every shot is footage now
  const ink = light ? pal.ink : pal.cream; const x0 = W * SAFE.x0; const wide = W * (SAFE.x1 - SAFE.x0); const slide = (1 - ease(q / 0.3)) * 46 * k;
  const line = story.lines[n]; const head = reelFace(displayFont, w.voice);
  ctx.save(); ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  if (plan.format === 'explain') {
    // the explainer's card carries the words: while a line is up it takes the headline's place there — a large numeral
    // in the shop's colour, the line beside it, and a row of dots saying which point this is (rt693: larger throughout)
    const { x: px0, y: py, w: pw, h: ph } = cardBox(W, H);
    ctx.fillStyle = '#FFFFFF'; ctx.fillRect(px0 + 24 * k, py + 96 * k, pw - 48 * k, ph - 120 * k);
    const here = wins.slice(0, n + 1).filter(Boolean).length - 1;
    for (let d = 0; d < slots.length; d += 1) { ctx.fillStyle = d <= here ? pal.accent : pal.accentSoft; ctx.beginPath(); ctx.arc(px0 + pw - 52 * k - (slots.length - 1 - d) * 36 * k, py + 62 * k, (d === here ? 12 : 8) * k, 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha = a;
    const tag = story.kind === 'steps' || story.kind === 'tips' ? String(n + 1) : story.kind === 'ask' ? (n === 0 ? 'Q' : 'A') : '';
    let tx = px0 + 48 * k; const floor = py + ph - 44 * k;
    if (tag) { const tp = Math.min(300 * k, ph * 0.62); ctx.font = head(tp); ctx.fillStyle = pal.accent; ctx.fillText(tag, tx, floor + slide * 0.6); tx += ctx.measureText(tag).width + 34 * k; }
    const body = (px: number) => bodyFont(px, 700);
    const f = fitted(ctx, body, line, px0 + pw - 48 * k - tx, 3, 84 * k, 40 * k, ph - 150 * k, 1.12);
    const top = py + 110 * k + Math.max(0, (floor - (py + 110 * k) - f.lines.length * f.px * 1.12) / 2);
    ctx.fillStyle = pal.ink; ctx.font = body(f.px);
    f.lines.forEach((l, r) => ctx.fillText(l, tx + slide * 0.5, top + f.px * 0.84 + r * f.px * 1.12));
    ctx.restore(); return;
  }
  if (!light) scrim(ctx, W, H, 0.44, 0.52 * a);
  ctx.globalAlpha = a;
  const shade = () => { if (!light) { ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 16 * k; ctx.shadowOffsetY = 3 * k; } };
  // on a page (the framed picture ends at 0.62 of the height) the line sits clear below the picture
  const base = H * (light ? 0.745 : 0.705);
  if (story.kind === 'steps') {
    const f = fitted(ctx, head, up(line), wide * 0.94, 2, 104 * k, 56 * k, H * 0.12, 1.04);
    const top = base - f.lines.length * f.px * 1.04;
    // the step's number on the shop's colour, set just above its name
    const npx = 40 * k; ctx.font = monoFont(npx); const num = String(n + 1).padStart(2, '0'); const nw = ctx.measureText(num).width;
    ctx.fillStyle = pal.accent; ctx.fillRect(x0 - slide, top - npx * 1.75, nw + npx * 0.9, npx * 1.4);
    ctx.fillStyle = pal.onAccent; ctx.fillText(num, x0 - slide + npx * 0.45, top - npx * 0.72);
    ctx.font = head(f.px); ctx.fillStyle = ink; shade();
    f.lines.forEach((l, r) => ctx.fillText(l, x0 - slide, top + f.px * 0.86 + r * f.px * 1.04));
    ctx.shadowColor = 'transparent';
    // the row of steps: where this one sits among them
    const dw = 46 * k; const gap = 12 * k; const y = base + 30 * k;
    const here = wins.slice(0, n + 1).filter(Boolean).length - 1;
    for (let d = 0; d < slots.length; d += 1) {
      ctx.globalAlpha = a * (d <= here ? 1 : 0.4); ctx.fillStyle = d === here ? pal.accent : ink;
      ctx.fillRect(x0 + d * (dw + gap), y, d === here ? dw * Math.min(1, q / Math.max(0.3, len - 0.3)) : dw, 5 * k);
      if (d === here) { ctx.globalAlpha = a * 0.4; ctx.fillStyle = ink; ctx.fillRect(x0 + d * (dw + gap), y, dw, 5 * k); }
    }
  } else if (story.kind === 'tips') {
    // a large numeral in the shop's colour, the tip beside it
    const npx = 300 * k; ctx.font = head(npx); const num = String(n + 1); const nw = ctx.measureText(num).width;
    const pop = popIn(q); ctx.save(); ctx.translate(x0 + nw / 2, base); ctx.scale(pop.scale, pop.scale); ctx.fillStyle = pal.accent; shade(); ctx.textAlign = 'center'; ctx.fillText(num, 0, 0); ctx.restore();
    const tx = x0 + nw + 34 * k; const body = (px: number) => bodyFont(px, 700);
    const f = fitted(ctx, body, line, wide - nw - 34 * k, 3, 70 * k, 40 * k, H * 0.14, 1.12);
    const top = base - npx * 0.36 - (f.lines.length * f.px * 1.12) / 2;
    ctx.font = body(f.px); ctx.fillStyle = ink; shade();
    f.lines.forEach((l, r) => ctx.fillText(l, tx + slide, top + f.px * 0.86 + r * f.px * 1.12));
  } else if (story.kind === 'ask' || (story.kind === 'pov' && n === 0)) {
    // the question on a light plate, the answer on the shop's colour (a POV opens on the same light plate, untagged)
    const isQ = n === 0; const body = (px: number) => bodyFont(px, 700);
    const f = fitted(ctx, body, line, wide * 0.86, 3, 66 * k, 40 * k, H * 0.15, 1.34);
    const top = base - f.lines.length * f.px * 1.34; ctx.font = body(f.px);
    const tag = story.kind === 'pov' ? '' : isQ ? 'Q' : 'A'; ctx.save(); ctx.font = monoFont(34 * k); ctx.fillStyle = isQ ? ink : pal.accent; shade(); ctx.fillText(tag, x0 - slide, top - 22 * k); ctx.restore();
    f.lines.forEach((l, r) => { ctx.font = body(f.px); chipLine(ctx, l, x0 + f.px * 0.34 - slide, top + f.px + r * f.px * 1.34, f.px, isQ ? (light ? pal.ink : pal.cream) : pal.accent, isQ ? (light ? pal.cream : pal.ink) : pal.onAccent); });
  } else {
    // a fine line naming what is in view, a short rule of the shop's colour before it, and a ring drawn round the detail
    const fine = (px: number) => fineFont(px, true);
    const f = fitted(ctx, fine, line, wide * 0.9, 2, 88 * k, 50 * k, H * 0.11, 1.08);
    const top = base - f.lines.length * f.px * 1.08;
    ctx.fillStyle = pal.accent; ctx.fillRect(x0, top - 24 * k, 96 * k * ease(q / 0.4), 6 * k);
    ctx.font = fine(f.px); ctx.fillStyle = ink; shade();
    f.lines.forEach((l, r) => ctx.fillText(l, x0, top + f.px * 0.86 + r * f.px * 1.08 + slide * 0.4));
    ctx.shadowColor = 'transparent';
    if (!light && q < 1.1) {
      const g = q / 1.1; ctx.globalAlpha = a * (1 - g) * 0.9; ctx.strokeStyle = pal.cream; ctx.lineWidth = 4 * k;
      ctx.beginPath(); ctx.arc(W * 0.5, H * 0.4, (70 + 90 * ease(g)) * k, 0, Math.PI * 2); ctx.stroke();
    }
  }
  ctx.restore();
}

/** The end card, `t` seconds in: who it was and how to book, built up over the last frame gone soft. */
export function paintEnd(ctx: Ctx, W: number, H: number, plan: ReelPlan, t: number, last: CanvasImageSource | null, w: Words, pal: Pal) {
  const k = W / 1080; const calm = plan.format === 'editorial'; const clean = plan.format === 'explain';
  // rt696: a board reel ends on its own sheet — the last scene stays and a booking ticket lands on it
  if (plan.format === 'board') { const ls = plan.shots[plan.shots.length - 1]; paintBoardEnd(ctx, W, H, ls?.paper ?? 0, ls?.lean ?? 1, t, last, w, pal, w.dress); return; }
  const hand = handOf(w, pal); if (hand) { handEnd(ctx, W, hand, plan.alt + plan.make, t, last, w); return; }
  // rt693: a reel that wears its trade's dress ends on that dress's own card
  if (isReelDress(w.dress)) { dressEnd(ctx, W, H, w.dress, t, last, w, pal, () => backdrop(ctx, last ? { el: last, w: W, h: H } : undefined, W, H, pal.toneDeep, 0.58)); return; }
  ctx.save(); ctx.textBaseline = 'alphabetic';
  if (clean) { ctx.fillStyle = pal.accentSoft; ctx.fillRect(0, 0, W, H); }
  else {
    // the last frame, far out of focus and dimmed (drawn small and scaled up — a blur filter on every frame costs frames)
    backdrop(ctx, last ? { el: last, w: W, h: H } : undefined, W, H, pal.toneDeep, 0.58);
  }
  const ink = clean ? pal.ink : pal.cream; const wide = W * (SAFE.x1 - SAFE.x0); const cx = W * ((SAFE.x0 + SAFE.x1) / 2);
  const face = calm ? (px: number) => fineFont(px) : clean ? (px: number) => bodyFont(px, 700) : reelFace(displayFont, w.voice);
  const name = calm || !clean ? up(w.salon) : w.salon;
  const f = fitted(ctx, face, name, wide, 2, (calm ? 120 : clean ? 104 : 170) * k, 56 * k, H * 0.2, 1.04);
  const a1 = popIn(t - 0.05); const top = H * 0.36;
  // rt640: the end card is set centred, or ranged left on the safe margin with a bar of the shop's colour — by the reel's seed
  const left = plan.alt % 3 === 1; const ax = left ? W * SAFE.x0 : cx; const side: CanvasTextAlign = left ? 'left' : 'center';
  if (left) { ctx.save(); ctx.globalAlpha = ease(t / 0.4); ctx.fillStyle = pal.accent; ctx.fillRect(ax - 34 * k, top - 10 * k, 10 * k, (f.lines.length * f.px * 1.04 + 20 * k) * ease(t / 0.5)); ctx.restore(); }
  if (w.tag) { const px = 30 * k; ctx.save(); ctx.globalAlpha = ease((t - 0.2) / 0.35); ctx.textAlign = side; ctx.fillStyle = clean ? pal.accentDeep : pal.cream; ctx.font = monoFont(px, true); track(ctx, px * 0.16); ctx.fillText(up(w.tag).slice(0, 34), ax, top - 44 * k); track(ctx, 0); ctx.restore(); }
  ctx.textAlign = side; ctx.fillStyle = ink; ctx.font = face(f.px); if (calm) track(ctx, f.px * 0.12);
  ctx.save(); ctx.globalAlpha = a1.alpha; ctx.translate(ax, top); ctx.scale(a1.scale, a1.scale);
  f.lines.forEach((line, n) => ctx.fillText(line, 0, f.px * 0.86 + n * f.px * 1.04)); ctx.restore(); track(ctx, 0);
  const below = top + f.lines.length * f.px * 1.04;
  const a2 = ease((t - 0.3) / 0.35);
  ctx.globalAlpha = a2; ctx.fillRect(left ? ax : cx - 50 * k * a2, below + 34 * k, 100 * k * a2, 3 * k);
  const a3 = popIn(t - 0.5);
  if (w.sub && a3.alpha > 0) {
    const px = 56 * k; ctx.font = bodyFont(px, 700); const text = `${w.sub} →`; const tw = ctx.measureText(text).width;
    ctx.save(); ctx.globalAlpha = a3.alpha; ctx.textAlign = 'left';
    invite(ctx, text, left ? ax + px * 0.5 : cx - tw / 2, below + 150 * k, px, clean || !calm ? pal.accent : pal.cream, clean || !calm ? pal.onAccent : pal.ink, t - 0.5); ctx.restore();
  }
  const a4 = ease((t - 0.75) / 0.4);
  if (w.link && a4 > 0) { const px = 30 * k; ctx.globalAlpha = a4; ctx.fillStyle = ink; ctx.textAlign = side; ctx.font = monoFont(px); ctx.fillText(w.link.slice(0, 44), ax, below + 262 * k); }
  // rt641: the shop's own Google number, last and quietly
  const a5 = ease((t - 1) / 0.4);
  if (w.proof && a5 > 0) { const px = 34 * k; ctx.globalAlpha = a5 * 0.92; ctx.fillStyle = ink; ctx.textAlign = side; ctx.font = bodyFont(px, 600); ctx.fillText(w.proof.slice(0, 48), ax, below + 340 * k); }
  ctx.restore();
}

/** Ink that reads on a colour — re-exported for the recorder's own touches. */
export { inkOn };
