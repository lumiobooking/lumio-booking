/**
 * rt655 — Lumio's music library. What must hold: a track with no licence note is not taken; a Meta Sound Collection
 * track is NEVER handed to a post that also goes outside Facebook and Instagram; a video with no fitting track keeps
 * its made music; only a track in the library can be read or removed, and removing touches only the library's folder.
 */
import { NotFoundException, BadRequestException } from '@nestjs/common';
import { builtinTracks, checkNewTrack, cleanLibrary, pickTrack, trackAllowed, MOODS, MUSIC_KEY, MUSIC_OFF_KEY, type Track } from './music-library';
import { MusicLibraryService } from './music-library.service';
import { existsSync, statSync } from 'fs';
import { join } from 'path';

const t = (id: string, o: Partial<Track> = {}): Track => ({ id: `track-${id}-0000`, name: id, mood: 'any', url: `https://cdn/lumio-music/${id}.mp3`, source: 'pixabay', license: 'https://pixabay.com/music/x', metaOnly: false, on: true, addedBy: 'a', addedAt: '', ...o });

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
  it('picks by the video\'s mood, else an any-mood track, turns through them by the seed, and gives none when nothing fits', () => {
    const lib = [t('soft1', { mood: 'soft' }), t('soft2', { mood: 'soft' }), t('any1'), t('calm', { mood: 'calm' }), t('meta', { mood: 'upbeat', metaOnly: true })];
    expect(pickTrack(lib, { mood: 'soft', channels: ['facebook'], seed: 0 })!.name).toBe('soft1');
    expect(pickTrack(lib, { mood: 'soft', channels: ['facebook'], seed: 1 })!.name).toBe('soft2');
    expect(pickTrack(lib, { mood: 'elegant', channels: ['facebook'], seed: 5 })!.name).toBe('any1');
    expect(pickTrack(lib, { mood: 'upbeat', channels: ['facebook', 'instagram'], seed: 0 })!.name).toBe('meta');
    expect(pickTrack(lib, { mood: 'upbeat', channels: ['facebook', 'tiktok'], seed: 0 })!.name).toBe('any1');
    expect(pickTrack([t('meta', { mood: 'upbeat', metaOnly: true })], { mood: 'upbeat', channels: ['tiktok'] })).toBeNull();
    expect(pickTrack([], { mood: 'soft', channels: ['facebook'] })).toBeNull();
  });
});

describe('rt705 — one track in the library is not the song of every video', () => {
  const seed = (shop: number, turn: number) => 1 + shop + turn * 101;
  it('one fitting track plays on one video in five; the others keep the made music', () => {
    const got = Array.from({ length: 20 }, (_, turn) => pickTrack([t('only')], { mood: 'soft', channels: ['facebook'], seed: seed(38, turn) }));
    expect(got.filter(Boolean).length).toBe(4); for (let i = 1; i < got.length; i += 1) expect(got[i] && got[i - 1]).toBeFalsy();
  });
  it('with many tracks every one is used and none twice running; the mood\u2019s own and the any-mood ones both take turns, another mood\u2019s never', () => {
    const lib = [t('a', { mood: 'soft' }), t('b', { mood: 'soft' }), t('c'), t('d'), t('e'), t('f'), t('no', { mood: 'upbeat' })];
    for (const shop of [0, 38, 9000]) {
      const got = Array.from({ length: 12 }, (_, turn) => pickTrack(lib, { mood: 'soft', channels: ['facebook'], seed: seed(shop, turn) })?.name ?? null);
      expect([...new Set(got.filter(Boolean))].sort()).toEqual(['a', 'b', 'c', 'd', 'e', 'f']); for (let i = 1; i < got.length; i += 1) if (got[i]) expect(got[i]).not.toBe(got[i - 1]);
      expect(got.slice(0, 8).filter((x) => !x).length).toBe(2); // rt706: the made music keeps two turns
    }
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
    expect(await m.svc.forVideo({ mood: 'soft', channels: ['facebook'], seed: 0 })).toEqual({ id: t('b').id, name: 'b' });
    await m.svc.update(user, t('b').id, { on: false });
    expect((await m.svc.forVideo({ mood: 'soft', channels: ['facebook'], seed: 0 }))!.id).toBe('lumio-soft-01'); // the team's own are off: Lumio's take the turn
  });
  it('rt706: a built-in track can be switched off and on, never deleted, and does not count as one of the team\u2019s 200', async () => {
    const m = make([t('a')]); const v = await m.svc.view(); expect(v.tracks.length).toBe(41); expect(v.tracks.filter((x) => x.builtin).length).toBe(40);
    await m.svc.update(user, 'lumio-calm-01', { on: false }); expect((await m.svc.view()).tracks.filter((x) => !x.on).map((x) => x.id)).toEqual(['lumio-calm-01']);
    const ids = new Set<string | undefined>(); for (let i = 0; i < 30; i += 1) ids.add((await m.svc.forVideo({ mood: 'calm', channels: ['tiktok'], seed: 1 + i * 101 }))?.id);
    expect(ids.has('lumio-calm-01')).toBe(false); expect(ids.has('lumio-calm-02')).toBe(true);
    await m.svc.update(user, 'lumio-calm-01', { on: true }); expect((await m.svc.view()).tracks.every((x) => x.on)).toBe(true);
    await expect(m.svc.remove(user, 'lumio-calm-01')).rejects.toBeInstanceOf(BadRequestException); expect(m.read().map((x) => x.name)).toEqual(['a']);
  });
});

describe('rt706 — the built-in tracks', () => {
  it('eight a mood, each with its own id and name, and its file is in the web app', () => {
    const list = builtinTracks([]); expect(new Set(list.map((x) => x.id)).size).toBe(40); expect(new Set(list.map((x) => x.name)).size).toBe(40);
    for (const mood of MOODS) expect(list.filter((x) => x.mood === mood).length).toBe(8);
    for (const x of list) { const f = join(__dirname, '../../../web/public', x.url); expect(existsSync(f)).toBe(true); expect(statSync(f).size).toBeLessThan(600_000); }
  });
  it('every shop hears all eight of its mood before one returns, whatever the channel', () => {
    for (const mood of MOODS) for (const shop of [3, 777]) {
      const got = Array.from({ length: 10 }, (_, turn) => pickTrack(builtinTracks([]), { mood, channels: ['tiktok', 'google'], seed: 1 + shop + turn * 101 })?.id);
      expect(new Set(got.filter(Boolean)).size).toBe(8); expect(got.filter((x) => !x).length).toBe(2);
    }
  });
});
