/** rt765 — Pedi N Nails West, 01/01/2027: fifteen clips of the shop's own room and table, none usable. What was wrong, and what must stay refused. */
import { ForbiddenException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { AutopilotService } from './autopilot.service';
import { PlanDraftService } from './plan-draft.service';
import { anotherShop, judgeAsset, parseAssetReading, type Asset } from './autopilot';
import { wantedCategories } from './plan-draft';

const asset = (o: Partial<Asset> = {}): Asset => ({ id: 'a', mediaType: 'photo', width: 1080, height: 1350, durationSec: null, phash: null, sharpness: 300, category: 'result', subject: '', quality: 8, flags: [], faceOk: false, status: 'new', createdAt: new Date(), ...o });
const clip = (o: Partial<Asset> = {}) => asset({ mediaType: 'video', durationSec: 29, sharpness: null, category: 'process', ...o });
const SHOP = 'Pedi N Nails West';

describe('the gate', () => {
  it('a clip is not turned away for one blurred or plain still; a hopeless, endless or doubled one still is', () => {
    for (const q of [3, 4, 5, 6]) expect(judgeAsset(clip({ quality: q, flags: ['blurry'] }), []).status).toBe('ready');
    expect(judgeAsset(clip({ quality: 2 }), []).status).toBe('rejected'); expect(judgeAsset(clip({ durationSec: 140 }), []).status).toBe('rejected');
    expect(judgeAsset(clip({ id: 'b', phash: 'ffffffffffffffff' }), [{ id: 'a', phash: 'ffffffffffffffff', status: 'ready', createdAt: new Date(0) }]).reason).toMatch(/Trùng/);
  });
  it('a photo is still held to more', () => { expect(judgeAsset(asset({ quality: 4 }), []).status).toBe('rejected'); expect(judgeAsset(asset({ quality: 5 }), []).status).toBe('ready'); expect(judgeAsset(asset({ flags: ['blurry'] }), []).status).toBe('rejected'); });
  it('"use it" by the team passes the looks, never a customer\'s face or a duplicate', () => {
    expect(judgeAsset(asset({ quality: 2, sharpness: 5, flags: ['other_shop', 'logo_only', 'blurry', 'kept'] }), []).status).toBe('ready');
    expect(judgeAsset(asset({ flags: ['kept', 'face'] }), []).status).toBe('wait');
  });
});

describe('the reading', () => {
  const read = (o: Record<string, unknown>, k: { video?: boolean; shop?: string } = { shop: SHOP }) => parseAssetReading(JSON.stringify({ category: 'result', subject: 'x', quality: 6, flags: [], ...o }), k)!.flags;
  it.each(['', 'none', 'Không có', 'PEDI N NAILS', 'pedi n nails west salon', 'OPI', 'DND gel', 'Kiara Sky', 'iPhone', 'Nails Spa', 'ab'])('not another shop: "%s"', (n) => expect(anotherShop(n, SHOP)).toBe(false));
  it.each(['Luxury Nails & Spa', 'Happy Nails Houston', '@topcoat_studio'])('another shop: "%s"', (n) => expect(anotherShop(n, SHOP)).toBe(true));
  it('another shop is a name that was read; a feeling about a logo is not enough', () => {
    expect(read({ flags: ['other_shop'], other_name: '' })).toEqual([]); expect(read({ flags: [], other_name: 'Happy Nails Houston' })).toEqual(['other_shop']);
  });
  it('finished nails with a watermark are not "only a logo"; a business card is', () => {
    expect(read({ flags: ['logo_only'] })).toEqual([]); expect(read({ category: 'other', flags: ['logo_only'] })).toEqual(['logo_only']);
  });
  it('blur counts for a poor photo only', () => {
    expect(read({ flags: ['blurry'] }, { video: true })).toEqual([]); expect(read({ flags: ['blurry'], quality: 9 })).toEqual([]); expect(read({ flags: ['blurry'], quality: 4 })).toEqual(['blurry']);
  });
});

describe('"món" is not "móng"', () => {
  const w = (topic: string, pillar = 'showcase') => wantedCategories({ topic, detail: '', pillar } as never)[0];
  it('a nail day goes to the finished work, a dish to the food', () => {
    expect(w('tổng hợp mẫu móng của khách')).toBe('result'); expect(w('Video mẫu móng của khách')).toBe('result'); expect(w('3 Signs It\'s Time for a Nail Fill')).toBe('result');
    expect(w('Món mới tuần này')).toBe('food'); expect(w('Bún bò, món ngon ngày mưa')).toBe('food'); expect(w('Our new dishes')).toBe('food');
  });
});

describe('the second look, and the button', () => {
  const env = { ...process.env }; afterEach(() => { process.env = { ...env }; });
  const make = (rows: Record<string, unknown>[]) => {
    const updates: { where: Record<string, unknown>; data: Record<string, unknown> }[] = []; const finds: Record<string, unknown>[] = [];
    const db = { autopilotAsset: {
      findMany: jest.fn(async (a: { where: Record<string, unknown> }) => { finds.push(a.where); return rows; }), findFirst: jest.fn(async (a: { where: Record<string, unknown> }) => { finds.push(a.where); return rows.find((r) => r.id === a.where.id && r.tenantId === a.where.tenantId) ?? null; }),
      updateMany: jest.fn(async (a: { where: Record<string, unknown>; data: Record<string, unknown> }) => { updates.push(a); const r = rows.find((x) => x.id === a.where.id && x.tenantId === a.where.tenantId); if (r) Object.assign(r, a.data); return { count: r ? 1 : 0 }; }), count: jest.fn(async () => 0),
    } };
    const svc = Object.create(AutopilotService.prototype) as AutopilotService; Object.assign(svc, { prisma: db, audit: { log: jest.fn(async () => undefined) }, log: { warn: jest.fn(), log: jest.fn() } });
    return { svc, updates, finds, db };
  };
  it('reads again only what the older reading refused for its looks, each under its own shop', async () => {
    process.env.ANTHROPIC_API_KEY = 'x'; const rows = [{ id: '1', tenantId: 'A', status: 'rejected', flags: [] }, { id: '2', tenantId: 'B', status: 'rejected', flags: [] }];
    const m = make(rows); const seen: string[][] = []; (m.svc as unknown as { readAsset: unknown }).readAsset = async (t: string, id: string) => { seen.push([t, id]); const r = rows.find((x) => x.id === id)! as Record<string, unknown>; r.readAt = new Date(); if (id === '1') r.status = 'ready'; };
    expect(await m.svc.secondLook()).toBe(1); expect(seen).toEqual([['A', '1'], ['B', '2']]); expect(m.updates.every((u) => u.where.tenantId)).toBe(true);
    const q = m.finds[0] as { status: string; NOT: unknown; OR: { reason: { startsWith: string } }[] }; expect(q.status).toBe('rejected'); expect(JSON.stringify(q.NOT)).toMatch(/v2/); expect(q.OR.some((x) => /mặt|Trùng/.test(x.reason.startsWith))).toBe(false);
  });
  it('nobody answered → the file keeps the answer it had', async () => {
    process.env.ANTHROPIC_API_KEY = 'x'; const rows = [{ id: '1', tenantId: 'A', status: 'rejected', flags: [], readAt: new Date(0) as Date | null }]; const m = make(rows); (m.svc as unknown as { readAsset: unknown }).readAsset = async () => undefined;
    expect(await m.svc.secondLook()).toBe(0); expect(rows[0].readAt).toBeTruthy(); expect(rows[0].status).toBe('rejected');
  });
  it('the shop cannot overrule the machine, Lumio\'s team can, and only on the token\'s shop', async () => {
    const m = make([{ id: '1', tenantId: 'A', status: 'rejected', flags: ['other_shop', 'dir:Quá trình'], readAt: new Date(), mediaType: 'video', durationSec: 20, quality: 5, createdAt: new Date() }]); (m.svc as unknown as { scope: unknown }).scope = (u: { tenantId: string }) => u.tenantId;
    await expect(m.svc.updateAsset({ tenantId: 'A', role: UserRole.SALON_ADMIN } as never, '1', { keep: true })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(m.svc.updateAsset({ tenantId: 'B', role: UserRole.SALON_ADMIN, supportSession: true } as never, '1', { keep: true })).rejects.toThrow(/Không tìm thấy/);
    await m.svc.updateAsset({ tenantId: 'A', role: UserRole.SALON_ADMIN, supportSession: true } as never, '1', { keep: true });
    expect(m.updates[0].data.flags).toEqual(['dir:Quá trình', 'kept']); expect(m.updates[m.updates.length - 1].data).toMatchObject({ status: 'ready' });
  });
});

describe('a day about the shop itself', () => {
  const own = (slot: string, cat: string) => { const svc = new PlanDraftService({} as never, {} as never) as unknown as { ownAny: (...a: unknown[]) => { id: string }[] }; return svc.ownAny([{ id: 'c', url: 'https://x/c.mp4', posterUrl: null, mediaType: 'video', category: cat, subject: 'tay thợ', quality: 5, flags: [], faceOk: false, createdAt: new Date() }], { day: '2027-01-11', topic: 'Giới thiệu chủ tiệm', detail: `Chủ đề: ${slot} · Mục tiêu: Niềm tin`, format: 'Video', pillar: 'behind' }, new Set(), [], {}); };
  it('is shown by the shop\'s own people at work when its folder is empty; another kind of day is not', () => {
    expect(own('Giới thiệu đội ngũ', 'process').map((x) => x.id)).toEqual(['c']); expect(own('Giới thiệu đội ngũ', 'promo')).toEqual([]); expect(own('Hình ảnh kết quả thực tế', 'process')).toEqual([]);
  });
});
