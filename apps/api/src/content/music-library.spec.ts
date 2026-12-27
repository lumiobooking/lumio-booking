/**
 * rt655 — Lumio's music library. What must hold: a track with no licence note is not taken; a Meta Sound Collection
 * track is NEVER handed to a post that also goes outside Facebook and Instagram; a video with no fitting track keeps
 * its made music; only a track in the library can be read or removed, and removing touches only the library's folder.
 */
import { NotFoundException, BadRequestException } from '@nestjs/common';
import { builtinTracks, checkNewTrack, chooseTune, cleanLibrary, cleanTune, trackAllowed, tuneName, MOODS, MUSIC_KEY, MUSIC_OFF_KEY, type Track } from './music-library';
import { MusicLibraryService } from './music-library.service';
import { styleFor } from './design-style';
import { OCCASIONS } from '../../../web/src/lib/design-occasion';
import { existsSync, statSync } from 'fs';
import { join } from 'path';

const t = (id: string, o: Partial<Track> = {}): Track => ({ id: `track-${id}-0000`, name: id, mood: 'any', url: `https://cdn/lumio-music/${id}.mp3`, source: 'pixabay', license: 'https://pixabay.com/music/x', metaOnly: false, on: true, addedBy: 'a', addedAt: '', ...o });

const TRADES = ['NAIL', 'LASH', 'HAIR', 'SPA', 'MASSAGE', 'DENTAL', 'RESTAURANT', 'FAST_FOOD', 'CAFE', 'REAL_ESTATE', 'SERVICE'];

describe('rt655 — the rules', () => {
  it('a new track needs a name, a source and a licence note; Meta\'s source is Meta-only whatever was ticked', () => {
    expect(checkNewTrack({ name: 'Soft morning', source: 'pixabay', license: '' })).toMatchObject({ ok: false });
    expect(checkNewTrack({ name: '', source: 'pixabay', license: 'https://pixabay.com/x' })).toMatchObject({ ok: false });
    expect(checkNewTrack({ name: 'Soft morning', source: 'spotify', license: 'https://x.example/abc' })).toMatchObject({ ok: false });
    expect(checkNewTrack({ name: 'Soft morning', source: 'pixabay', license: 'https://pixabay.com/x', mood: 'soft' })).toMatchObject({ ok: true, mood: 'soft', metaOnly: false });
    expect(checkNewTrack({ name: 'Glow', source: 'meta', license: 'Meta Sound Collection', metaOnly: 'false' })).toMatchObject({ ok: true, metaOnly: true });
    expect(checkNewTrack({ name: 'Glow', source: 'other', license: 'FB/IG only licence', metaOnly: 'true' })).toMatchObject({ ok: true, metaOnly: true });
  });
  it('a stored list is trusted only as far as its shape', () => {
    expect(cleanLibrary('x')).toEqual([]);
    const got = cleanLibrary([t('a'), { ...t('b'), url: 'http://plain/x.mp3' }, { ...t('c'), source: 'meta', metaOnly: false }, t('a'), { id: '!!', url: 'https://x/y.mp3' }]);
    expect(got.map((x) => x.name)).toEqual(['a', 'c']);
    expect(got[1].metaOnly).toBe(true);
  });
  it('a Meta-only track goes only on posts for Facebook and/or Instagram — never with TikTok, Google or no channel named', () => {
    const m = t('m', { metaOnly: true });
    expect(trackAllowed(m, ['facebook', 'instagram'])).toBe(true);
    expect(trackAllowed(m, ['Instagram'])).toBe(true);
    expect(trackAllowed(m, ['facebook', 'tiktok'])).toBe(false);
    expect(trackAllowed(m, ['google'])).toBe(false);
    expect(trackAllowed(m, [])).toBe(false);
    expect(trackAllowed(t('p'), ['facebook', 'tiktok'])).toBe(true);
    expect(trackAllowed(t('off', { on: false }), ['facebook'])).toBe(false);
  });
  it('a track goes only where its licence lets it; the mood\u2019s own and the any-mood ones are offered, another mood\u2019s never', () => {
    const lib = [t('soft1', { mood: 'soft' }), t('any1'), t('up', { mood: 'upbeat' }), t('meta', { mood: 'soft', metaOnly: true }), t('off', { mood: 'soft', on: false })];
    const all = (channels: string[]) => { const got: string[] = []; for (let n = 0; n < 8; n += 1) got.push(chooseTune(lib, { mood: 'soft', channels, near: [...got].reverse(), seed: 1 }).id); return new Set(got); };
    expect(all(['facebook', 'instagram'])).toEqual(new Set([t('soft1').id, t('any1').id, t('meta').id, 'made'])); expect(all(['facebook', 'tiktok'])).toEqual(new Set([t('soft1').id, t('any1').id, 'made']));
    expect(chooseTune([], { mood: 'soft', channels: ['facebook'] })).toEqual({ id: 'made' });
  });
});

describe('rt655 — the service', () => {
  const make = (tracks: Track[] = []) => {
    let stored = JSON.stringify(tracks); let off = '[]';
    const db = { platformConfig: { findUnique: jest.fn(async (q: { where: { key: string } }) => (q.where.key === MUSIC_KEY ? { value: stored } : q.where.key === MUSIC_OFF_KEY ? { value: off } : null)), upsert: jest.fn(async (q: { where: { key: string }; update: { value: string } }) => { if (q.where.key === MUSIC_OFF_KEY) off = q.update.value; else stored = q.update.value; return null; }) } };
    const uploads = { uploadAudio: jest.fn(async (folder: string) => ({ url: `https://cdn/${folder}/new.mp3` })), publicBase: jest.fn(async () => 'https://cdn'), deletePaths: jest.fn(async () => ({ deleted: 1, failed: 0 })) };
    const audit = { log: jest.fn(async () => undefined) };
    const svc = new MusicLibraryService(db as never, audit as never, uploads as never);
    return { svc, db, uploads, audit, read: () => JSON.parse(stored) as Track[] };
  };
  const user = { userId: 'u1', email: 'team@lumio' } as never;
  const file = { buffer: Buffer.from('x'), mimetype: 'audio/mpeg', originalname: 'a.mp3' };

  it('adds a track into Lumio\'s own folder, with who added it, and writes the audit line', async () => {
    const m = make();
    const r = await m.svc.add(user, file, { name: 'Soft morning', mood: 'soft', source: 'pixabay', license: 'https://pixabay.com/music/x' });
    expect(m.uploads.uploadAudio).toHaveBeenCalledWith('lumio-music', file);
    expect(m.read()[0]).toMatchObject({ name: 'Soft morning', mood: 'soft', addedBy: 'team@lumio', on: true, url: 'https://cdn/lumio-music/new.mp3' });
    expect(m.audit.log).toHaveBeenCalledWith(expect.objectContaining({ tenantId: null, action: 'music.track_added', resourceId: r.track.id }));
  });
  it('refuses a track with no licence note or no file — nothing is uploaded', async () => {
    const m = make();
    await expect(m.svc.add(user, file, { name: 'X track', source: 'pixabay', license: '' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(m.svc.add(user, undefined, { name: 'X track', source: 'pixabay', license: 'https://pixabay.com/x' })).rejects.toBeInstanceOf(BadRequestException);
    expect(m.uploads.uploadAudio).not.toHaveBeenCalled();
  });
  it('removing takes the track out and deletes only a file in the library\'s own folder', async () => {
    const m = make([t('a'), { ...t('b'), url: 'https://cdn/some-shop/photo.jpg' }]);
    await m.svc.remove(user, t('a').id);
    expect(m.uploads.deletePaths).toHaveBeenCalledWith(['lumio-music/a.mp3']);
    await m.svc.remove(user, t('b').id);
    expect(m.uploads.deletePaths).toHaveBeenCalledTimes(1); // a file outside the folder is never touched
    expect(m.read()).toEqual([]);
    await expect(m.svc.remove(user, 'nope')).rejects.toBeInstanceOf(NotFoundException);
  });
  it('only a track in the library can be read; a switched-off track is not handed to a video', async () => {
    const m = make([t('a', { mood: 'soft', on: false }), t('b', { mood: 'soft' })]);
    await expect(m.svc.bytes('not-in-library')).rejects.toBeInstanceOf(NotFoundException);
    const heard = async () => { const got: string[] = []; for (let n = 0; n < 14; n += 1) got.push(chooseTune((await m.svc.view()).tracks, { mood: 'soft', channels: ['facebook'], near: [...got].reverse(), seed: 3 }).id); return got; };
    expect(await heard()).toContain(t('b').id); expect(await heard()).not.toContain(t('a').id);
    await m.svc.update(user, t('b').id, { on: false }); expect(await heard()).not.toContain(t('b').id);
  });
  it('rt706: a built-in track can be switched off and on, never deleted, and does not count as one of the team\u2019s 200', async () => {
    const m = make([t('a')]); const v = await m.svc.view(); expect(v.tracks.length).toBe(201); expect(v.tracks.filter((x) => x.builtin).length).toBe(200);
    await m.svc.update(user, 'lumio-calm-01', { on: false }); expect((await m.svc.view()).tracks.filter((x) => !x.on).map((x) => x.id)).toEqual(['lumio-calm-01']);
    const got: string[] = []; for (let i = 0; i < 20; i += 1) got.push(chooseTune((await m.svc.view()).tracks, { mood: 'calm', channels: ['tiktok'], near: [...got].reverse(), seed: 5 }).id); const ids = new Set(got);
    expect(ids.has('lumio-calm-01')).toBe(false); expect(ids.has('lumio-calm-02')).toBe(true);
    await m.svc.update(user, 'lumio-calm-01', { on: true }); expect((await m.svc.view()).tracks.every((x) => x.on)).toBe(true);
    await expect(m.svc.remove(user, 'lumio-calm-01')).rejects.toBeInstanceOf(BadRequestException); expect(m.read().map((x) => x.name)).toEqual(['a']);
  });
});

describe('rt706 — the built-in tracks', () => {
  it('two hundred: eight a mood, nine a trade, seven or eight an occasion, each with its own id and name, and its file is in the web app', () => {
    const list = builtinTracks([]); expect(new Set(list.map((x) => x.id)).size).toBe(200); expect(new Set(list.map((x) => x.name)).size).toBe(200);
    for (const mood of MOODS) expect(list.filter((x) => x.mood === mood).length).toBe(8);
    for (const o of OCCASIONS) expect([7, 8]).toContain(list.filter((x) => x.occasion === o).length);
    for (const trade of TRADES) expect(list.filter((x) => x.trade === trade).length).toBe(9); expect(list.every((x) => !x.trade || TRADES.includes(x.trade))).toBe(true);
    for (const x of list) { const f = join(__dirname, '../../../web/public', x.url); expect(existsSync(f)).toBe(true); expect(statSync(f).size).toBeLessThan(600_000); }
  });
});

describe('rt707 — the music is right for the subject, and the one the shop has gone longest without', () => {
  const DAY = 86_400_000; const T0 = Date.parse('2027-01-01T15:00:00Z');
  type P = { id: string; tenantId: string; status: string; designState: string; scheduledAt: Date; updatedAt: number; channels: string[]; designSpec: Record<string, unknown> };
  function world() {
    const posts: P[] = [];
    const db = {
      platformConfig: { findUnique: async () => null },
      scheduledPost: {
        findMany: async ({ where: w }: { where: { tenantId: string; id: { not: string }; scheduledAt: { gte: Date; lte: Date } } }) => posts.filter((p) => p.tenantId === w.tenantId && p.id !== w.id.not && p.status !== 'cancelled' && p.scheduledAt >= w.scheduledAt.gte && p.scheduledAt <= w.scheduledAt.lte),
        updateMany: async ({ where: w, data }: { where: { id: string; tenantId: string; designState: string; updatedAt?: number }; data: { designSpec: Record<string, unknown> } }) => { const m = posts.filter((p) => p.id === w.id && p.tenantId === w.tenantId && p.designState === w.designState && (w.updatedAt === undefined || p.updatedAt === w.updatedAt)); m.forEach((p) => { p.designSpec = data.designSpec; }); return { count: m.length }; },
      },
    };
    const svc = new MusicLibraryService(db as never, { log: async () => undefined } as never);
    const add = (tenantId: string, n: number, every: number, spec: Record<string, unknown>) => { const p: P = { id: `${tenantId}-${posts.length}`, tenantId, status: 'draft', designState: 'todo', scheduledAt: new Date(T0 + n * every * DAY), updatedAt: 1, channels: ['facebook', 'tiktok'], designSpec: { kind: 'reel', mood: 'soft', ...spec } }; posts.push(p); return p; };
    const draw = async (p: P, seed: number) => { const tune = await svc.tuneFor(p, p.tenantId, p.designSpec, seed); await svc.keepTune(p, p.tenantId, tune); return tune; };
    return { posts, svc, add, draw };
  }
  const seedOf = (shop: number, day: number) => 1 + shop + day * 101;

  it('whatever the gap between a shop\u2019s videos, all eight tracks and the made music are heard before one comes back', async () => {
    for (const every of [1, 2, 3, 5, 7, 9, 10]) for (const mood of MOODS) {
      const w = world(); const got: string[] = [];
      for (let n = 0; n < 18; n += 1) got.push((await w.draw(w.add('shop-a', n, every, { mood }), seedOf(38, n * every))).id);
      for (let i = 0; i + 9 <= got.length; i += 1) expect(new Set(got.slice(i, i + 9)).size).toBe(9);
      expect(w.posts.map((p) => cleanTune(p.designSpec.tune)!.turn)).toEqual(Array.from({ length: 18 }, (_, n) => n));
    }
  });
  it('rt708: each trade goes through seventeen tracks and the made music before one comes back, and never plays another trade\u2019s', async () => {
    const all = new Map(builtinTracks([]).map((x) => [x.id, x])); const heard = new Map<string, Set<string>>();
    for (const trade of TRADES) for (const every of [1, 3, 5]) {
      const w = world(); const got: string[] = []; const mood = styleFor(trade).mood;
      for (let n = 0; n < 36; n += 1) got.push((await w.draw(w.add('s', n, every, { mood, industry: trade }), seedOf(21, n * every))).id);
      for (let i = 0; i + 18 <= got.length; i += 1) expect(new Set(got.slice(i, i + 18)).size).toBe(18);
      for (const id of got) { const x = all.get(id); if (x) { expect(x.occasion).toBeUndefined(); expect(x.trade === undefined ? x.mood === mood : x.trade === trade).toBe(true); } }
      heard.set(trade, new Set(got));
    }
    for (const trade of TRADES) expect(styleFor(trade).key).toBe(trade); // the catalog's trades are the design's own keys
    const both = [...heard.get('NAIL')!].filter((x) => heard.get('DENTAL')!.has(x)); expect(both.length).toBe(9); // the shared eight and the made music; the other nine are each trade's own
  });
  it('a post for an occasion takes that occasion\u2019s music, in any trade; no other post ever does', async () => {
    const feast = new Map(builtinTracks([]).map((x) => [x.id, x.occasion]));
    for (const occasion of OCCASIONS) { const w = world(); const got: string[] = []; for (let n = 0; n < 9; n += 1) got.push((await w.draw(w.add('s', n, 3, { mood: 'calm', occasion }), seedOf(5, n * 3))).id); for (const id of got) expect(feast.get(id)).toBe(occasion); expect(new Set(got.slice(0, 7)).size).toBe(7); }
    const w = world(); for (let n = 0; n < 30; n += 1) expect(feast.get((await w.draw(w.add('s', n, 1, { mood: 'warm' }), seedOf(5, n))).id)).toBeUndefined();
  });
  it('a promotion gets the lively half of its mood, a lesson the quiet half; both keep turning', async () => {
    const pace = new Map(builtinTracks([]).map((x) => [x.id, x.pace]));
    for (const [pillar, no] of [['promotion', 'quiet'], ['cta', 'quiet'], ['education', 'lively'], ['feedback', 'lively']]) for (const mood of MOODS) {
      const w = world(); const got: string[] = []; for (let n = 0; n < 12; n += 1) got.push((await w.draw(w.add('s', n, 2, { mood, pillar }), seedOf(9, n * 2))).id);
      for (const id of got) expect(pace.get(id)).not.toBe(no); expect(new Set(got).size).toBeGreaterThanOrEqual(5); for (let i = 1; i < got.length; i += 1) expect(got[i]).not.toBe(got[i - 1]);
    }
  });
  it('"design again" takes another piece every time; asking the queue again keeps the same one', async () => {
    const w = world(); const p = w.add('s', 0, 1, {}); const got = [(await w.draw(p, 50)).id];
    expect((await w.draw(p, 50)).id).toBe(got[0]);
    for (let k = 1; k < 9; k += 1) got.push((await w.draw(p, 50 + k * 101)).id); expect(new Set(got).size).toBe(9);
  });
  it('one shop\u2019s music never depends on, or writes to, another shop\u2019s posts', async () => {
    const alone = world(); const mixed = world(); const run = async (w: ReturnType<typeof world>, noise: boolean) => { const got: string[] = []; for (let n = 0; n < 10; n += 1) { if (noise) await w.draw(w.add('shop-b', n, 1, {}), seedOf(70, n)); got.push((await w.draw(w.add('shop-a', n, 1, {}), seedOf(3, n))).id); } return got; };
    expect(await run(mixed, true)).toEqual(await run(alone, false));
    const b = mixed.posts.find((p) => p.tenantId === 'shop-b')!; const before = JSON.stringify(b.designSpec); await mixed.svc.keepTune(b, 'shop-a', { id: 'x', for: 1, turn: 0 }); expect(JSON.stringify(b.designSpec)).toBe(before);
  });
  it('a post redesigned in the meantime is not written over', async () => {
    const w = world(); const p = w.add('s', 0, 1, {}); const seen = { ...p }; p.updatedAt = 2; p.designSpec = { kind: 'reel', mood: 'soft', reel: 'board' };
    await w.svc.keepTune(seen, 's', { id: 'x', for: 1, turn: 0 }); expect(p.designSpec).toEqual({ kind: 'reel', mood: 'soft', reel: 'board' });
  });
  it('the post window is told the track by name', () => {
    expect(tuneName({ id: 'lumio-soft-01', name: 'Nắng sớm', for: 1, turn: 0 })).toBe('Nắng sớm'); expect(tuneName({ id: 'made', for: 1, turn: 0 })).toBe('made');
    expect(tuneName({ id: 'lumio-soft-01', name: 'Nắng sớm', for: 1, turn: 0 }, false)).toBeUndefined(); expect(tuneName(undefined)).toBeUndefined();
  });
});
