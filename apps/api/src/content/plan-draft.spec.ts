import { UserRole } from '@prisma/client';
import { designKindFor, draftDays, pickBin, stepOf, channelsOf, briefOf, wantedCategories, type BinItem } from './plan-draft';
import { PlanDraftService } from './plan-draft.service';
import type { PlanEntry } from './plan-sheet';

const entry = (day: string, o: Partial<PlanEntry> = {}): PlanEntry => ({ day, pillar: 'inspiration', topic: 'Mẫu Valentine', detail: 'Cần thể hiện:\n- 3 mẫu\nĐo bằng: lượt lưu', mediaUrl: '', air: ['facebook', 'instagram'], format: 'photo', postId: null, updatedAt: null, updatedBy: null, ...o });
const item = (id: string, o: Partial<BinItem> = {}): BinItem => ({ id, url: `https://m/${id}.jpg`, posterUrl: null, mediaType: 'photo', category: 'result', subject: id, quality: 7, flags: [], faceOk: false, createdAt: new Date('2026-12-01'), ...o });

describe('rt504 — the plan makes its own drafts', () => {
  it('drafts only the coming two weeks’ subjects that have no post yet (rt654: 14 days by the owner’s decision, was 7)', () => {
    const sheet = {
      '2026-12-17': entry('2026-12-17'),
      '2026-12-19': entry('2026-12-19'),
      '2026-12-21': entry('2026-12-21', { postId: 'p1' }),
      '2026-12-23': entry('2026-12-23', { topic: '', detail: '' }),
      '2026-12-24': entry('2026-12-24'),
      '2026-12-27': entry('2026-12-27'),
    };
    expect(draftDays(sheet, '2026-12-18')).toEqual(['2026-12-19', '2026-12-24', '2026-12-27']);
    expect(draftDays(sheet, '2026-12-18', 7)).toEqual(['2026-12-19', '2026-12-24']);
    expect(draftDays(sheet, '2026-12-12')).toEqual(['2026-12-17', '2026-12-19', '2026-12-24']); // the 27th is a day too far
  });

  it('picks from the bin: the subject’s kind first, the best one, never a face or a picture another post holds', () => {
    const bin = [item('a', { category: 'interior', quality: 9 }), item('b', { quality: 6 }), item('c', { quality: 8 }), item('d', { quality: 10, flags: ['face'] }), item('e', { quality: 9, url: 'https://m/taken.jpg' })];
    expect(pickBin(bin, entry('x'), new Set(['https://m/taken.jpg'])).map((a) => a.id)).toEqual(['c']);
    expect(pickBin(bin, entry('x', { format: 'album' }), new Set()).map((a) => a.id)).toEqual(['e', 'c', 'b']);
    expect(pickBin(bin, entry('x', { topic: 'Không gian tiệm' }), new Set()).map((a) => a.id)).toEqual(['a']);
    expect(pickBin([...bin, item('v', { mediaType: 'video' })], entry('x', { format: 'video' }), new Set()).map((a) => a.id)).toEqual(['v']);
    expect(pickBin([item('f', { flags: ['face'], faceOk: true })], entry('x'), new Set()).map((a) => a.id)).toEqual(['f']);
    expect(wantedCategories({ pillar: 'behind', topic: 'x', detail: '' })[0]).toBe('process');
  });

  it('reads where a post stands', () => {
    expect(stepOf(null)).toBe('none');
    expect(stepOf({ status: 'draft', stage: 'writing' })).toBe('writing');
    expect(stepOf({ status: 'draft', stage: 'design' })).toBe('design');
    expect(stepOf({ status: 'scheduled', reviewRequestedAt: new Date(), approvedAt: null })).toBe('review');
    expect(stepOf({ status: 'scheduled', reviewRequestedAt: new Date(), approvedAt: new Date() })).toBe('scheduled');
    expect(stepOf({ status: 'posted' })).toBe('posted');
    expect(channelsOf([])).toEqual(['facebook', 'instagram']);
    expect(channelsOf(['tiktok', 'x'])).toEqual(['tiktok']);
    expect(briefOf('Cần thể hiện:\n- a\nĐo bằng: lượt lưu')).not.toContain('Đo bằng');
  });
});

describe('rt504 — PlanDraftService fences', () => {
  const make = () => {
    const calls: Record<string, unknown[]> = {};
    const rec = (name: string) => jest.fn(async (a: unknown) => { (calls[name] ??= []).push(a); return null; });
    const prisma = {
      setting: { findFirst: rec('setting.findFirst'), update: rec('setting.update'), create: rec('setting.create'), findMany: jest.fn(async () => []) },
      scheduledPost: { findFirst: rec('post.findFirst'), findMany: jest.fn(async () => []), deleteMany: rec('post.deleteMany') },
      autopilotAsset: { findMany: jest.fn(async () => []) },
      tenant: { findUnique: jest.fn(async () => null) },
    };
    const publisher = { save: jest.fn(), requestReview: jest.fn() };
    return { svc: new PlanDraftService(prisma as never, publisher as never), calls, publisher };
  };
  const owner = { userId: 'u1', tenantId: 'tA', role: UserRole.SALON_ADMIN, email: 'o@a' } as never;
  const support = { userId: 'u2', tenantId: 'tA', role: UserRole.SALON_ADMIN, supportSession: true, email: 's@lumio' } as never;

  it('the salon itself cannot make or send drafts — the plan is the team’s', async () => {
    const { svc } = make();
    await expect(svc.view(owner, '2026-12-19')).rejects.toThrow(/team Lumio/);
    await expect(svc.draft(owner, '2026-12-19')).rejects.toThrow(/team Lumio/);
    await expect(svc.finish(owner, '2026-12-19', { action: 'send' })).rejects.toThrow(/team Lumio/);
  });

  it('reads only the caller’s own salon', async () => {
    const { svc, calls } = make();
    await svc.view(support, '2026-12-19');
    for (const a of calls['setting.findFirst'] ?? []) expect((a as { where: { tenantId: string } }).where.tenantId).toBe('tA');
    await expect(svc.finish(support, '2026-12-19', { action: 'send' })).rejects.toThrow(/chưa có bài nháp/);
  });

  it('rt544: a plan post is not sent to the client with another business\'s phone in it', async () => {
    const { svc, publisher } = make();
    const x = svc as unknown as Record<string, unknown>;
    x.sheetOf = async () => ({ '2026-12-21': { day: '2026-12-21', topic: 'How often', detail: '', postId: 'p1', air: 'feed' } });
    x.viewOf = async () => ({});
    publisher.requestReview.mockResolvedValue(null);
    (publisher as Record<string, unknown>).kitForTenant = async () => ({ kit: { starter: '' }, shop: { name: 'Vy Vy Nails', phone: '(512) 886-8189' } });
    const prisma = (svc as unknown as { prisma: { scheduledPost: { findFirst: jest.Mock } } }).prisma;
    prisma.scheduledPost.findFirst.mockImplementation(async () => ({ id: 'p1', status: 'draft', channels: ['facebook'], media: [], message: '' }));
    await expect(svc.finish(support, '2026-12-21', { action: 'send', message: 'Call us at (702) 555-0199 to book!', media: [{ url: 'https://x.test/a.jpg', kind: 'image' }] }))
      .rejects.toThrow(/không thuộc về tiệm này/);
    expect(publisher.save).not.toHaveBeenCalled();
    await svc.finish(support, '2026-12-21', { action: 'send', message: 'Call us at (512) 886-8189 to book!', media: [{ url: 'https://x.test/a.jpg', kind: 'image' }] });
    expect(publisher.save).toHaveBeenCalledTimes(1);
  });

  it('rt710: "Duyệt" in the post window locks THAT post at the day and hour it has, through the same checks', async () => {
    const { svc, publisher } = make(); const x = svc as unknown as Record<string, unknown>; const when = new Date(Date.now() + 3 * 86_400_000); when.setUTCHours(18, 30, 0, 0);
    x.sheetOf = async () => ({}); x.viewOf = async () => { throw new Error('no plan day needed'); }; x.info = async () => ({ tz: 'UTC', lang: 'en', name: 'Vy Vy Nails' });
    publisher.requestReview.mockResolvedValue(null); (publisher as Record<string, unknown>).kitForTenant = async () => ({ kit: { starter: '' }, shop: { name: 'Vy Vy Nails', phone: '(512) 886-8189' } });
    const prisma = (svc as unknown as { prisma: { scheduledPost: { findFirst: jest.Mock } } }).prisma; let row: Record<string, unknown> | null = { id: 'p1', status: 'draft', channels: ['facebook', 'tiktok'], media: [{ url: 'https://x.test/a.mp4', kind: 'video' }], message: 'Fresh set today', designState: 'done', scheduledAt: when };
    prisma.scheduledPost.findFirst.mockImplementation(async () => row);
    await expect(svc.approvePost(owner, 'p1')).rejects.toThrow(/team Lumio/);
    await svc.approvePost(support, 'p1');
    expect(publisher.save).toHaveBeenCalledTimes(1); const [, body, o] = publisher.save.mock.calls[0] as unknown as [unknown, Record<string, unknown>, unknown];
    expect(body).toMatchObject({ id: 'p1', status: 'scheduled', stage: 'ready', scheduledAt: `${when.toISOString().slice(0, 10)}T18:30` }); expect(o).toEqual({ unattended: true });
    for (const c of prisma.scheduledPost.findFirst.mock.calls) expect((c[0] as { where: { tenantId: string } }).where.tenantId).toBe('tA');
    const good = row!;
    for (const [bad, why] of [[{ designState: 'todo' }, /đang dựng/], [{ media: [] }, /chưa có ảnh/], [{ scheduledAt: new Date(Date.now() - 1000) }, /đã qua/], [{ status: 'scheduled' }, /đã duyệt/], [{ message: 'Call (702) 555-0199' }, /không thuộc về tiệm/]] as const) { row = { ...good, ...bad }; await expect(svc.approvePost(support, 'p1')).rejects.toThrow(why); }
    row = null; await expect(svc.approvePost(support, 'of-another-salon')).rejects.toThrow(/Không tìm thấy/); expect(publisher.save).toHaveBeenCalledTimes(1);
  });

  it('refuses a day that is not a date', async () => {
    const { svc } = make();
    await expect(svc.draft(support, '../x')).rejects.toThrow(/YYYY-MM-DD/);
  });
});

describe('rt633 a reel from several clips, and never an album of two', () => {
  it('a reel takes up to three clips of the same subject, the best first', () => {
    const bin = [item('v1', { mediaType: 'video', category: 'process', quality: 8 }), item('v2', { mediaType: 'video', category: 'process', quality: 7 }), item('v3', { mediaType: 'video', category: 'process', quality: 6 }), item('v4', { mediaType: 'video', category: 'process', quality: 5 }), item('v5', { mediaType: 'video', category: 'interior', quality: 9 })];
    const got = pickBin(bin, entry('x', { format: 'video', topic: 'Quy trình làm móng' }), new Set()).map((a) => a.id);
    expect(got.length).toBe(3); expect(new Set(got).size).toBe(3);
    const cats = new Set(got.map((id) => bin.find((b) => b.id === id)!.category)); expect(cats.size).toBe(1); // one subject, not a mix
  });
  it('one clip is still a reel of one clip', () => {
    expect(pickBin([item('v', { mediaType: 'video' })], entry('x', { format: 'video' }), new Set()).map((a) => a.id)).toEqual(['v']);
  });
  it('with only two pictures an album becomes one picture; with three or more it is unchanged', () => {
    expect(pickBin([item('a'), item('b')], entry('x', { format: 'album' }), new Set()).length).toBe(1);
    expect(pickBin([item('a'), item('b'), item('c')], entry('x', { format: 'album' }), new Set()).length).toBe(3);
  });
});

describe('rt642 the shop\'s "before" picture', () => {
  it('is never a post\'s own picture', () => {
    expect(pickBin([item('b', { flags: ['before'], quality: 10 }), item('r', { quality: 5 })], entry('x', { format: 'photo' }), new Set()).map((a) => a.id)).toEqual(['r']);
    expect(pickBin([item('b', { flags: ['before'] })], entry('x', { format: 'photo' }), new Set())).toEqual([]);
  });
  it('opens a before/after day, followed by finished work', () => {
    const bin = [item('r1', { category: 'result', quality: 9 }), item('b', { flags: ['before'], category: 'result' }), item('r2', { category: 'result', quality: 8 }), item('r3', { category: 'result', quality: 7 })];
    expect(pickBin(bin, entry('x', { format: 'video', topic: 'Trước và sau khi làm gel' }), new Set()).map((a) => a.id)).toEqual(['b', 'r1', 'r2']);
  });
  it('without a real "before" picture the day is cut as any other — never faked', () => {
    const got = pickBin([item('r1', { category: 'result' }), item('r2', { category: 'result' })], entry('x', { format: 'video', topic: 'Before and after' }), new Set());
    expect(got.every((a) => !a.flags.includes('before'))).toBe(true); expect(got.length).toBeGreaterThan(0);
  });
});

describe('rt643 the day\'s own folder comes before the kind of file', () => {
  const { foldersFor } = require('./plan-folders');
  const defs = foldersFor('NAIL');
  const tips = (o: Partial<PlanEntry> = {}) => entry('2027-01-05', { topic: 'Phân biệt Gel và Acrylic', detail: 'Chủ đề: Kiến thức chuyên môn · Mục tiêu: Chuyên môn', ...o });
  it('a photo day whose folder holds only clips is cut from those clips, not from another folder\'s photo', () => {
    const bin = [item('r', { category: 'result', quality: 10 }), item('c1', { mediaType: 'video', category: 'process' }), item('c2', { mediaType: 'video', category: 'process' })];
    const got = pickBin(bin, tips({ format: 'photo' }), new Set(), defs);
    expect(got.every((a) => a.mediaType === 'video' && a.category === 'process')).toBe(true); expect(got.length).toBe(2);
    expect(designKindFor('photo', got)?.kind).toBe('video');
  });
  it('a photo in the day\'s own folder still wins on a photo day', () => {
    const bin = [item('p', { category: 'process' }), item('c1', { mediaType: 'video', category: 'process' })];
    expect(pickBin(bin, tips({ format: 'photo' }), new Set(), defs).map((a) => a.id)).toEqual(['p']);
  });
  it('a reel day takes its own folder\'s photos before a clip borrowed from the stand-in folder', () => {
    const bin = [item('p1', { category: 'process' }), item('p2', { category: 'process' }), item('v', { mediaType: 'video', category: 'result' })];
    expect(pickBin(bin, tips({ format: 'video' }), new Set(), defs).every((a) => a.category === 'process')).toBe(true);
  });
  it('a day the team wrote itself (no route subject) is unchanged', () => {
    const bin = [item('r', { category: 'result' }), item('c1', { mediaType: 'video', category: 'process' })];
    expect(pickBin(bin, entry('x', { format: 'photo' }), new Set(), defs).map((a) => a.id)).toEqual(['r']);
  });
});
