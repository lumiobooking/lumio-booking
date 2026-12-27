import { soundSeed, SAMPLES, isSample, tuneShift, KEY_SHIFTS, LOOPS, SFX_BY_DRESS, SFX_KINDS, liftFor, musicTake, reelCues, sfxFor } from './reel-sound';
import { musicPlan } from './design-layout';
import { REEL_DRESSES } from './reel-dress';
import { existsSync, readFileSync } from 'fs';
import { TRACK_KEYS } from './track-keys';
import { join } from 'path';

/** the seed a shop's n-th video carries (reelSeed on the API: 1 + the shop's number + turn×101) */
const seedOf = (shop: number, turn: number) => 1 + shop + turn * 101;
const MOODS = ['calm', 'elegant', 'warm', 'upbeat', 'soft'];

describe('rt705 — each video takes its own tune', () => {
  it('without a seed it is the tune the mood and look always had', () => {
    for (const mood of MOODS) { const t = musicTake(mood, 'clean'); expect(t.plan).toEqual(musicPlan(mood)); expect(t.chords).toBe(LOOPS[0]); expect(t.id).toBe('old'); }
    expect(musicTake('warm', 'dark').chords).toBe(LOOPS[1]); expect(musicTake('warm', 'bold').chords).toBe(LOOPS[2]);
  });
  it('a shop’s videos in a row never carry the same tune, in any mood', () => {
    for (const mood of MOODS) for (const shop of [0, 37, 4821, 9972]) {
      const ids = Array.from({ length: 40 }, (_, turn) => musicTake(mood, 'clean', seedOf(shop, turn)).id);
      for (let i = 1; i < ids.length; i += 1) expect(ids[i]).not.toBe(ids[i - 1]);
      expect(new Set(ids).size).toBeGreaterThanOrEqual(30); // forty videos, at least thirty different tunes
    }
  });
  it('the feel, the chord loop and the key all change from one video to the next', () => {
    for (const mood of MOODS) for (let turn = 0; turn < 12; turn += 1) {
      const a = musicTake(mood, 'clean', seedOf(500, turn)).id.split('.'); const b = musicTake(mood, 'clean', seedOf(500, turn + 1)).id.split('.');
      expect(a[0]).not.toBe(b[0]); expect(a[1]).not.toBe(b[1]); expect(a[2]).not.toBe(b[2]);
    }
  });
  it('every feel, loop and key gets used; two shops do not start on the same tune', () => {
    const ids = Array.from({ length: 105 }, (_, turn) => musicTake('warm', 'clean', seedOf(12, turn)).id.split('.'));
    expect(new Set(ids.map((x) => x[0])).size).toBe(3); expect(new Set(ids.map((x) => x[1])).size).toBe(LOOPS.length); expect(new Set(ids.map((x) => x[2])).size).toBe(KEY_SHIFTS.length);
    const starts = new Set(Array.from({ length: 30 }, (_, shop) => musicTake('warm', 'clean', seedOf(shop, 0)).id)); expect(starts.size).toBeGreaterThanOrEqual(15);
  });
  it('a tune stays in a comfortable range: tempo 55–135, no chord root below 100 Hz or above 360 Hz, a calm mood never gets a kick', () => {
    for (const mood of MOODS) for (let turn = 0; turn < 60; turn += 1) {
      const t = musicTake(mood, 'bold', seedOf(77, turn));
      expect(t.plan.bpm).toBeGreaterThanOrEqual(55); expect(t.plan.bpm).toBeLessThanOrEqual(135);
      for (const [root] of t.chords) { expect(root).toBeGreaterThan(100); expect(root).toBeLessThan(360); }
      for (const k of [...t.keys, ...t.kicks]) { expect(k).toBeGreaterThanOrEqual(0); expect(k).toBeLessThan(16); }
      if (mood === 'calm') { expect(t.plan.kick).toBe(false); expect(t.plan.pump).toBe(0); }
    }
  });
});

describe('rt705 — the sounds are the trade’s own, and turn', () => {
  const shots = [{ mode: 'a' }, { mode: 'b' }, { mode: 'b' }, { mode: 'c' }, { mode: 'c', flash: true }, { mode: 'd' }];
  it('without a seed or a dress, the three old sounds at the same moments', () => {
    expect(reelCues(shots)).toEqual([{ i: 0, event: 'open', kind: 'pop' }, { i: 1, event: 'cut', kind: 'whoosh' }, { i: 3, event: 'cut', kind: 'whoosh' }, { i: 4, event: 'reveal', kind: 'sparkle' }, { i: 5, event: 'cut', kind: 'whoosh' }]);
  });
  it('the moments marked do not change with the dress or the seed — only which sound, plus one for the invitation', () => {
    for (const dress of REEL_DRESSES) for (let turn = 0; turn < 8; turn += 1) {
      const c = reelCues(shots, { dress, seed: seedOf(3, turn), end: true });
      expect(c.map((x) => [x.i, x.event])).toEqual([[0, 'open'], [1, 'cut'], [3, 'cut'], [4, 'reveal'], [5, 'cut'], [6, 'end']]);
      for (const x of c) expect(SFX_BY_DRESS[dress][x.event]).toContain(x.kind);
      for (let i = 1; i < c.length; i += 1) expect(c[i].kind).not.toBe(c[i - 1].kind); // never the sound just heard
    }
  });
  it('a quiet trade never gets a hard whoosh or a thud; a café sounds like paper', () => {
    const calm = new Set(Object.values(SFX_BY_DRESS.calm).flat()); for (const k of ['whoosh', 'whooshDown', 'thump', 'stamp', 'shutter', 'sizzle', 'snap', 'clapHand', 'taiko', 'rim', 'castanet']) expect(calm.has(k as never)).toBe(false);
    expect(SFX_BY_DRESS.print.cut).toEqual(expect.arrayContaining(['paper', 'tape']));
  });
  it('a shop’s videos in a row do not open with the same sound, and every sound of its trade comes up', () => {
    for (const dress of REEL_DRESSES) {
      const runs = Array.from({ length: 80 }, (_, turn) => reelCues(shots, { dress, seed: seedOf(40, turn), end: true }));
      for (let i = 1; i < runs.length; i += 1) expect(runs[i][0].kind).not.toBe(runs[i - 1][0].kind);
      const heard = new Set(runs.flat().map((x) => x.kind)); for (const k of Object.values(SFX_BY_DRESS[dress]).flat()) expect(heard.has(k)).toBe(true);
    }
  });
  it('a board reel’s cuts sound like cards on paper, in any trade', () => {
    const board = Array.from({ length: 4 }, (_, i) => ({ mode: 'board', scene: i }));
    for (const dress of REEL_DRESSES) for (let turn = 0; turn < 6; turn += 1) for (const x of reelCues(board, { dress, seed: seedOf(9, turn), board: true })) if (x.event === 'cut') expect(dress === 'calm' ? ['paper', 'air', 'kScratch'] : ['paper', 'tape', 'shutter', 'tick', 'kScratch', 'brushHit']).toContain(x.kind);
  });
  it('every sound named is one the trades use and one reel-audio can make; the older cuts take from the same sets', () => {
    const used = new Set(Object.values(SFX_BY_DRESS).flatMap((d) => Object.values(d).flat())); for (const k of SFX_KINDS) expect(used.has(k)).toBe(true);
    const audio = readFileSync(join(__dirname, 'reel-audio.ts'), 'utf8'); for (const k of SFX_KINDS) expect(audio).toContain(`case '${k}':`);
    expect(sfxFor('cut', 1)).toBe('whoosh'); expect(sfxFor('open', 0)).toBe('pop');
    for (const dress of REEL_DRESSES) for (let n = 0; n < 5; n += 1) expect(SFX_BY_DRESS[dress].cut).toContain(sfxFor('cut', n, { dress, seed: seedOf(5, 2) }));
  });
  it('the reels pass their own seed to the music and take their sounds from here', () => {
    const src = readFileSync(join(__dirname, 'autopilot-design.ts'), 'utf8');
    expect(src).not.toContain('spec.look, spec.mood)'); expect((src.match(/spec\.look, spec\.mood, soundSeed\(spec\)\)/g) ?? []).length).toBe(5); expect(src).not.toContain('seed: spec.vary');
    expect(src).not.toMatch(/cue\([^)]*, '(whoosh|pop|sparkle)'\)/);
  });
  it('a finished sound is lifted to be heard, never into clipping, and silence is left alone', () => {
    for (const p of [0.08, 0.12, 0.2, 0.5, 1.4]) expect(p * liftFor(p)).toBeLessThanOrEqual(0.8501);
    expect(0.12 * liftFor(0.12)).toBeCloseTo(0.85); expect(liftFor(0.01)).toBe(8); expect(liftFor(0)).toBe(1); expect(liftFor(NaN)).toBe(1);
  });
  it('rt706: every recorded sound is used somewhere, has its file, a made cousin to fall back on, and a quiet level', () => {
    const used = new Set<string>(['sleigh', ...Object.values(SFX_BY_DRESS).flatMap((d) => Object.values(d).flat())]);
    for (const [k, v] of Object.entries(SAMPLES)) { expect(used.has(k)).toBe(true); expect(existsSync(join(__dirname, '../../public/sfx', `${k}.mp3`))).toBe(true); expect(SFX_KINDS).toContain(v.like); expect(v.vol).toBeLessThanOrEqual(0.22); }
    for (const k of used) expect(isSample(k) || (SFX_KINDS as readonly string[]).includes(k)).toBe(true); expect(isSample('constructor')).toBe(false);
  });
  it('rt706: a pitched sound moves to the music\u2019s key by the shortest way; every built-in track has a key', () => {
    expect([0, 2, 6, 7, 10, -4].map(tuneShift)).toEqual([0, 2, 6, -5, -2, -4]); expect(Object.keys(TRACK_KEYS).length).toBe(200);
    for (const id of Object.keys(TRACK_KEYS)) expect(existsSync(join(__dirname, '../../public/music', `${id}.mp3`))).toBe(true);
  });
  it('rt706: a Christmas video rings its reveal; any other day it does not', () => {
    for (let turn = 0; turn < 6; turn += 1) expect(['sleigh', 'bellTree', 'musicBox']).toContain(reelCues(shots, { dress: 'dish', seed: seedOf(1, turn), occasion: 'christmas' }).find((x) => x.event === 'reveal')!.kind);
    for (let turn = 0; turn < 20; turn += 1) expect(reelCues(shots, { dress: 'craft', seed: seedOf(1, turn) }).some((x) => x.kind === 'sleigh')).toBe(false);
  });
  it('rt707: a shop with a video every N days still turns through its sounds and made tunes: they follow the video\u2019s number, not the day', () => {
    for (const every of [1, 2, 3, 5, 7, 10, 14, 15]) for (const dress of REEL_DRESSES) {
      const runs = Array.from({ length: 30 }, (_, n) => soundSeed({ vary: seedOf(40, 20000 + n * every), tune: { turn: n } }));
      const opens = runs.map((seed) => reelCues(shots, { dress, seed })[0].kind); for (let i = 1; i < opens.length; i += 1) expect(opens[i]).not.toBe(opens[i - 1]);
      expect(new Set(opens).size).toBe(SFX_BY_DRESS[dress].open.length); expect(new Set(runs.map((seed) => musicTake('soft', 'clean', seed).id)).size).toBe(30);
    }
    expect(soundSeed({ vary: 77 })).toBe(77); expect(soundSeed({})).toBeUndefined();
  });
});
