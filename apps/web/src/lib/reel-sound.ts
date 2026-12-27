/**
 * rt705 — MANY TUNES, MANY SOUNDS (pure part).
 *
 * The CEO: "the system uses one piece of music and one sound effect — I want it more flexible." It was true: a
 * trade has one mood, a mood had one made tune (one tempo, one chord loop, one pattern), and every reel marked its
 * cuts with the same whoosh. Nothing here costs anything — the music and every sound are still made in the browser,
 * no file, no licence, no AI call — there are simply many of them now, and each video takes ITS OWN:
 *
 *   · THE TUNE — per mood three feels (e.g. warm: lo-fi house / chill pop with dust / slower swung lo-fi), five
 *     chord loops, seven keys, three keyboard patterns, two drum patterns, a lead line or none. A shop's videos turn
 *     through them one step each (the steps are 3, 5, 7 and 2 long: 210 videos before one comes back whole), and two
 *     shops start at different places.
 *   · THE SOUNDS — seventeen small sounds instead of three, chosen by WHAT HAPPENS on screen (the hook lands, the
 *     screen becomes something else, the reveal, the invitation) and by the TRADE's dress: a spa never gets a hard
 *     whoosh (water drop, bowl, air), a café gets paper, tape and a stamp, a kitchen a sizzle, nails a shutter and a
 *     sparkle. Never the same sound twice running; a board reel sounds like paper being handled.
 *
 * Everything here is pure (no Web Audio): reel-audio plays what this decides.
 */
import { musicPlan } from './design-layout';
import type { ReelDress } from './reel-dress';

export type MusicPlan = ReturnType<typeof musicPlan>;
export type Chord = [number, number[]];

const M7 = [0, 4, 7, 11]; const m7 = [0, 3, 7, 10]; const add9 = [0, 4, 7, 14]; const m9 = [0, 3, 7, 10, 14]; const dom = [0, 4, 7, 10]; const sus = [0, 5, 7, 14];
/** The first three are the loops the reels always had (keyed by look); two more in the same idiom. One chord a bar. */
export const LOOPS: readonly Chord[][] = [
  [[220.0, m9], [174.61, M7], [261.63, add9], [196.0, dom]], // Am9 Fmaj7 Cadd9 G7
  [[146.83, m9], [196.0, dom], [261.63, M7], [220.0, m7]], // Dm9 G7 Cmaj7 Am7
  [[164.81, m7], [130.81, M7], [196.0, add9], [146.83, m9]], // Em7 Cmaj7 Gadd9 Dm9
  [[130.81, add9], [196.0, sus], [220.0, m7], [174.61, M7]], // Cadd9 Gsus Am7 Fmaj7
  [[174.61, M7], [196.0, dom], [164.81, m7], [220.0, m9]], // Fmaj7 G7 Em7 Am9
];
const LOOK_LOOP: Record<string, number> = { clean: 0, dark: 1, bold: 2 };
/** Semitones the whole tune is moved by: seven keys, none far enough to turn muddy or shrill. */
export const KEY_SHIFTS: readonly number[] = [0, 2, -2, 3, -3, 5, -4];

type Feel = Partial<MusicPlan>;
/** Three feels a mood may take. The first is the tune the mood always had. */
const FEELS: Record<string, Feel[]> = {
  calm: [{}, { genre: 'dreamy', bpm: 70, hat: false, crackle: false, arp: 0.026, cutoff: 1300 }, { bpm: 58, arp: 0.03, cutoff: 1250 }],
  elegant: [{}, { bpm: 84, crackle: false, cutoff: 1700 }, { genre: 'chill_pop', bpm: 88, kick: false, hat: true, pump: 0, cutoff: 1600 }],
  warm: [{}, { genre: 'chill_pop', bpm: 96, crackle: true, pump: 0.35, cutoff: 1900 }, { bpm: 108, swing: 0.13, cutoff: 1700 }],
  upbeat: [{}, { genre: 'lofi_house', bpm: 124, pump: 0.6, swing: 0.08, cutoff: 2300 }, { genre: 'chill_pop', bpm: 112, pump: 0.4, swing: 0.06, cutoff: 2400 }],
  soft: [{}, { genre: 'lofi_house', bpm: 110, pump: 0.45, crackle: true, cutoff: 1800 }, { genre: 'dreamy', bpm: 90, kick: false, hat: true, pump: 0, cutoff: 1700 }],
};

/** When the keyboard plays in a bar (sixteenths), per genre: three patterns each; the first is the old one. */
const KEY_HITS: Record<string, number[][]> = {
  garage: [[0, 3, 6, 10, 14], [0, 3, 8, 11, 14], [2, 6, 9, 12]],
  lofi_house: [[2, 6, 10, 14], [0, 6, 10], [2, 5, 10, 13]],
  chill_pop: [[0, 4, 8, 12], [0, 6, 8, 14], [0, 3, 6, 12]],
  dreamy: [[0, 8], [0, 6, 12], [4, 12]],
  ambient: [[0], [0, 10], [6]],
};
/** Where the kick falls (sixteenths), per genre: two patterns each; the first is the old one. */
const KICKS: Record<string, number[][]> = {
  garage: [[0, 10], [0, 7, 10]], chill_pop: [[0, 8], [0, 6, 8]], lofi_house: [[0, 4, 8, 12], [0, 4, 8, 11, 12]], dreamy: [[0, 8], [0]], ambient: [[0], [0]],
};

export interface MusicTake {
  plan: MusicPlan; chords: Chord[]; keys: number[]; kicks: number[];
  /** a line over the chords: 0 none, 1 a few bell notes, 2 a plucked figure in the second half of the bar */
  lead: 0 | 1 | 2;
  /** which of each was taken, for the tests and for telling two tunes apart */
  id: string;
}

/**
 * The tune for one video. `seed` is the video's own (reelSeed: 1 + the shop's number + turn×101), so the shop's part
 * (seed mod 101) says where the shop starts and the turn (seed div 101) steps every part on by one. No seed → the
 * tune the mood and look always had, so anything that does not pass one sounds as before. Pure.
 */
export function musicTake(mood: string | undefined, look: string | undefined, seed?: number): MusicTake {
  const base = musicPlan(mood); const home = LOOK_LOOP[String(look)] ?? 0;
  if (!Number.isFinite(seed)) return { plan: base, chords: LOOPS[home], keys: KEY_HITS[base.genre][0], kicks: KICKS[base.genre][0], lead: base.genre === 'ambient' || base.genre === 'dreamy' ? 1 : 0, id: 'old' };
  const s = Math.abs(Math.floor(seed as number)); const shop = s % 101; const turn = Math.floor(s / 101);
  const feels = FEELS[String(mood)] ?? FEELS.soft; const fi = (turn + shop) % feels.length;
  const plan = { ...base, ...feels[fi] } as MusicPlan;
  const li = (home + turn + shop * 2) % LOOPS.length; const ki = (turn + shop * 3) % KEY_SHIFTS.length;
  const up = 2 ** (KEY_SHIFTS[ki] / 12);
  const pi = (turn + shop) % 3; const di = (turn + (shop >> 1)) % 2;
  // the quiet genres always carry their bells; the others take a lead two videos in three
  const quiet = plan.genre === 'ambient' || plan.genre === 'dreamy'; const lead = (quiet ? 1 : ([0, 2, 1] as const)[(turn + shop) % 3]) as 0 | 1 | 2;
  return {
    plan, chords: LOOPS[li].map(([root, iv]) => [Math.round(root * up * 100) / 100, iv] as Chord),
    keys: KEY_HITS[plan.genre][pi], kicks: KICKS[plan.genre][di], lead, id: `${fi}.${li}.${ki}.${pi}.${di}.${lead}`,
  };
}

/** Every small sound the reels can make. All generated (reel-audio's `sfx`). */
export const SFX_KINDS = ['whoosh', 'whooshDown', 'air', 'pop', 'bloop', 'sparkle', 'chime', 'ding', 'tick', 'shutter', 'paper', 'tape', 'stamp', 'thump', 'sizzle', 'drop', 'bowl'] as const;
export type SfxKind = (typeof SFX_KINDS)[number];
/** What happened on screen. */
export type SfxEvent = 'open' | 'cut' | 'reveal' | 'end';

/** Which sounds a trade may use for which moment. A spa has no hard whoosh; a café is paper and ink. */
export const SFX_BY_DRESS: Record<ReelDress, Record<SfxEvent, readonly SfxKind[]>> = {
  craft: { open: ['pop', 'shutter', 'bloop'], cut: ['whoosh', 'shutter', 'whooshDown', 'tick'], reveal: ['sparkle', 'chime'], end: ['ding', 'chime'] },
  dish: { open: ['thump', 'pop'], cut: ['whoosh', 'sizzle', 'tick', 'whooshDown'], reveal: ['sizzle', 'ding'], end: ['ding', 'bloop'] },
  calm: { open: ['drop', 'bowl'], cut: ['air', 'drop'], reveal: ['chime', 'bowl'], end: ['bowl', 'chime'] },
  steps: { open: ['tick', 'pop'], cut: ['tick', 'whoosh', 'bloop', 'air'], reveal: ['ding', 'chime'], end: ['ding', 'bloop'] },
  print: { open: ['paper', 'stamp'], cut: ['paper', 'tape', 'tick', 'air'], reveal: ['stamp', 'chime'], end: ['stamp', 'ding'] },
};
/** A board reel is cards being laid on paper: its cuts sound like that, whatever the trade. */
const BOARD_CUTS: readonly SfxKind[] = ['paper', 'tape', 'shutter', 'tick'];
/** …and in a quiet trade the cards are laid down softly: no click, no shutter. */
const BOARD_CUTS_CALM: readonly SfxKind[] = ['paper', 'air'];
const isDress = (d: unknown): d is ReelDress => typeof d === 'string' && d in SFX_BY_DRESS;

export interface SoundShot { mode?: string; scene?: unknown; flash?: boolean; at?: number }
export interface Cue { i: number; event: SfxEvent; kind: SfxKind }

/**
 * The sounds of one reel, one for each moment worth marking — the hook landing, the screen becoming something else
 * (another kind of shot, another board scene), the reveal — and one more as the invitation comes (`end`, index =
 * shots.length). The same moments as before; what changed is WHICH sound: from the trade's own, turned by the
 * video's seed, never the one just heard. No seed and no dress → the three old sounds. Pure.
 */
export function reelCues(shots: readonly SoundShot[], o: { dress?: string; seed?: number; board?: boolean; end?: boolean } = {}): Cue[] {
  const out: Cue[] = []; const old = !Number.isFinite(o.seed) && !isDress(o.dress);
  const set = SFX_BY_DRESS[isDress(o.dress) ? o.dress : 'craft']; const s = Math.abs(Math.floor(Number(o.seed) || 0)); const step = Math.floor(s / 101) + (s % 101);
  let last: SfxKind | null = null; let n = 0;
  const take = (event: SfxEvent): SfxKind => {
    if (old) return event === 'open' ? 'pop' : event === 'cut' ? 'whoosh' : event === 'reveal' ? 'sparkle' : 'chime';
    const pool = event === 'cut' && o.board ? (o.dress === 'calm' ? BOARD_CUTS_CALM : BOARD_CUTS) : set[event];
    let k = pool[(step + n) % pool.length]; if (k === last && pool.length > 1) k = pool[(step + n + 1) % pool.length];
    n += 1; last = k; return k;
  };
  shots.forEach((sh, i) => {
    const event: SfxEvent | null = i === 0 ? 'open' : sh.flash ? 'reveal' : sh.mode !== shots[i - 1].mode || sh.scene !== shots[i - 1].scene ? 'cut' : null;
    if (event) out.push({ i, event, kind: take(event) });
  });
  if (o.end && !old) out.push({ i: shots.length, event: 'end', kind: take('end') });
  return out;
}

/**
 * One sound for the older cuts (a plain run of clips, a speaking clip), which mark their moments as they come: the
 * n-th `event` of this video, from the trade's own, turned by the seed. No seed and no dress → the old three. Pure.
 */
export function sfxFor(event: SfxEvent, n: number, o: { dress?: string; seed?: number } = {}): SfxKind {
  if (!Number.isFinite(o.seed) && !isDress(o.dress)) return event === 'open' ? 'pop' : event === 'cut' ? 'whoosh' : event === 'reveal' ? 'sparkle' : 'chime';
  const pool = SFX_BY_DRESS[isDress(o.dress) ? o.dress : 'craft'][event]; const s = Math.abs(Math.floor(Number(o.seed) || 0));
  return pool[(Math.floor(s / 101) + (s % 101) + Math.max(0, Math.floor(n))) % pool.length];
}

/**
 * How much to lift a finished music-only sound so it is heard on a phone: up to a peak of 0.85, eight times at most,
 * and never turned down below what it was unless it would clip. The made music sat near −35 LUFS, and one tune was
 * 6 dB under another; lifted to the same peak they sit together. Silence is left alone. Pure.
 */
export function liftFor(peak: number): number {
  if (!Number.isFinite(peak) || peak < 0.001) return 1;
  return Math.min(8, 0.85 / peak);
}
