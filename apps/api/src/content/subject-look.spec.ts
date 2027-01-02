/** rt767 — where the product is: asked once a file, kept on it, under its own shop; and a look that would hide it gives way. */
import { NotFoundException } from '@nestjs/common';
import * as llm from '../common/llm';
import { SubjectLookService } from './subject-look.service';
import { AutopilotService } from './autopilot.service';
import { SHOWN_LEAST, gridOf, lookOf, pickClear, readSubjects, subjectAsk, subjectFrom, withLook } from './subject-look';

describe('the lettered squares', () => {
  it('squares become places; a lone square far off is a slip', () => {
    expect(gridOf(1080, 1920)).toEqual({ cols: 10, rows: 18 }); expect(gridOf(1000, 1000).rows).toBe(10);
    const s = subjectFrom(['C4', 'd4', 'D5', 'C5', 'E5', 'J10'], 'D5', 10)!; expect(s.box).toEqual([0.2, 0.3, 0.5, 0.5]); expect(s.best).toEqual([0.35, 0.45]);
    expect(subjectFrom(['Z9', 'A99', 4], 'x', 10)).toBeNull(); expect(subjectFrom([], 'B2', 10)!.best).toEqual([0.15, 0.15]);
  });
  it('one answer a picture, whatever surrounds it; not seen stays not seen', () => {
    expect(readSubjects('ok {"pictures":[{"n":2,"cells":["A1","B1"],"best":"A1"},{"n":1,"seen":false,"cells":["C3"]},{"n":7}]}', [10, 10])!.map((x) => !!x)).toEqual([false, true]); expect(readSubjects('sorry', [10])).toBeNull();
  });
  it('asks for what the trade sells, never for what carries it', () => { expect(subjectAsk({ trade: 'NAIL', brief: 'x', n: 1, rows: [12], video: false })).toMatch(/NAILS themselves.*not the hand/); expect(subjectAsk({ trade: 'RESTAURANT', brief: 'x', n: 3, rows: [12, 12, 12], video: true })).toMatch(/FOOD[\s\S]*not the table/); expect(subjectAsk({ trade: 'NEW', brief: 'x', n: 1, rows: [9], video: false })).toMatch(/made, repaired or sold/); });
  it('what is kept can be read back; the older single point follows it; the rest of the reading stays', () => {
    const subject = { box: [0.2, 0.4, 0.4, 0.6] as [number, number, number, number], best: [0.25, 0.5] as [number, number] }; const f = withLook({ fx: 0.9, fy: 0.9, tone: 'dark', shot: 'closeup' }, { subject, size: [800, 1000] });
    expect(f).toMatchObject({ fx: 0.3, fy: 0.5, tone: 'dark', shot: 'closeup', size: [800, 1000] }); expect(lookOf(f)).toMatchObject({ done: true, subject }); expect(lookOf(withLook(null, { subject: null }))).toEqual({ done: true, subject: null, path: null }); expect(lookOf(null).done).toBe(false);
  });
});

describe('the looks a post is offered', () => {
  const r = (key: string) => ({ key }); const shares: Record<string, number> = { a: 0.5, b: 1, c: 0.3, d: 0.95, e: 0.9, f: 0.6 };
  it('one that hides the product gives way; if too few show it, those that show the most', async () => {
    expect((await pickClear([r('a'), r('b'), r('c')], [r('b'), r('d'), r('e')], (x) => shares[x.key])).map((x) => x.key)).toEqual(['b', 'd', 'e']);
    expect((await pickClear([r('a'), r('b'), r('c')], [r('f')], (x) => shares[x.key])).map((x) => x.key)).toEqual(['b', 'f', 'a']); expect(SHOWN_LEAST).toBeGreaterThan(0.75);
  });
});

describe('one file, once, its own shop', () => {
  type R = Record<string, unknown>; const px = `data:image/jpeg;base64,${Buffer.alloc(600, 1).toString('base64')}`;
  const world = () => {
    const files: R[] = [{ id: 'a1', tenantId: 'A', mediaType: 'video', framing: { fx: 0.5, fy: 0.5, tone: 'dark', shot: 'closeup' }, url: 'https://cdn/a1.mp4' }, { id: 'b1', tenantId: 'B', mediaType: 'photo', framing: null, url: 'https://cdn/b1.jpg' }]; const writes: R[] = [];
    const hit = (w: R) => (f: R) => Object.entries(w).every(([k, v]) => f[k] === v);
    const db = { tenant: { findUnique: async () => ({ businessType: 'NAIL' }) }, setting: { findFirst: async () => null }, scheduledPost: { findFirst: async ({ where }: { where: R }) => (where.tenantId === 'A' ? { id: 'p' } : null) },
      autopilotAsset: { findFirst: async ({ where }: { where: R }) => files.find(hit(where)) ?? null, updateMany: async (a: { where: R; data: R }) => { writes.push(a as unknown as R); files.filter(hit(a.where)).forEach((f) => Object.assign(f, a.data)); return { count: 1 }; } } };
    const svc = new SubjectLookService(db as never); const draw = { drawImage: () => 0, beginPath: () => 0, moveTo: () => 0, lineTo: () => 0, stroke: () => 0, strokeText: () => 0, fillText: () => 0 };
    (svc as unknown as { canvas: unknown }).canvas = { loadImage: async () => ({ width: 900, height: 1600 }), createCanvas: () => ({ getContext: () => draw, toBuffer: () => Buffer.from('x') }) }; return { svc, files, writes, db };
  };
  const key = process.env.ANTHROPIC_API_KEY; beforeEach(() => { process.env.ANTHROPIC_API_KEY = 'x'; }); afterEach(() => { if (key === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = key; jest.restoreAllMocks(); });
  const says = (text: string) => jest.spyOn(llm, 'chat').mockImplementation(async () => ({ ok: true, reply: { content: [{ type: 'text', text }], usage: {} } }) as never);

  it('a clip is asked about once; a moment without the product is left out of its way', async () => {
    const w = world(); const ask = says('{"pictures":[{"n":1,"cells":["B2","C2"],"best":"B2"},{"n":2,"seen":false},{"n":3,"cells":["H9","H10"],"best":"H9"}]}'); const body = { frames: [0.5, 1.5, 2.5].map((t) => ({ t, data: px })) };
    const l = await w.svc.frames('A', 'a1', body); expect(l.done).toBe(true); expect(l.path!.map((p) => p.t)).toEqual([0.5, 2.5]); expect(w.writes[0].where).toEqual({ id: 'a1', tenantId: 'A' }); expect(w.files[0].framing).toMatchObject({ tone: 'dark' });
    await w.svc.frames('A', 'a1', body); expect(ask).toHaveBeenCalledTimes(1);
  });
  it('another shop\'s file is not found, by the shop\'s route or by the station\'s', async () => {
    const w = world(); says('{}'); await expect(w.svc.frames('B', 'a1', { frames: [{ t: 0, data: px }] })).rejects.toThrow(NotFoundException); expect(w.writes).toHaveLength(0);
    const auto = Object.assign(Object.create(AutopilotService.prototype) as AutopilotService, { prisma: w.db, looks: w.svc }); await expect(auto.stationLook('b1', { frames: [{ t: 0, data: px }] })).rejects.toThrow(NotFoundException); // no post of shop B is waiting for it
  });
  it('no answer: nothing is written, and it is not asked again at once', async () => { const w = world(); const ask = says('I cannot tell'); const body = { frames: [{ t: 0, data: px }] }; expect((await w.svc.frames('A', 'a1', body)).done).toBe(false); await w.svc.frames('A', 'a1', body); expect(ask).toHaveBeenCalledTimes(1); expect(w.writes).toHaveLength(0); });
  it('only small JPEG frames are taken', async () => { const w = world(); for (const frames of [[], [{ t: 0, data: 'https://x/y.jpg' }], [{ t: -1, data: px }], Array.from({ length: 9 }, () => ({ t: 0, data: px }))]) await expect(w.svc.frames('A', 'a1', { frames })).rejects.toThrow(); });
});
