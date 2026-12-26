import { UserRole } from '@prisma/client';
import { STAFF_ASK, REQUESTS_PER_DAY, adhocEntry, cleanDayRequest, withStaffAsk } from './plan-draft';
import { slotOfEntry } from './plan-folders';
import { MONTH_SLOTS } from '../growth/content-calendar';
import { PlanDraftService } from './plan-draft.service';

/** rt681 — "Làm bài trong ngày": the team asks the machine for a post on any day from today on. */
describe('rt681 the request, as pure rules', () => {
  it('a day outside the plan gets a row whose subject still names its library box', () => {
    for (const s of MONTH_SLOTS) expect(slotOfEntry(adhocEntry(s, 'Bộ sơn chrome mới về')!)).toBe(s.slot);
    const e = adhocEntry(MONTH_SLOTS.find((x) => x.slot === 'new')!, 'Bộ sơn chrome mới về, chiều nay còn 4 chỗ')!;
    expect(e.topic).toBe('Bộ sơn chrome mới về, chiều nay còn 4 chỗ');
    expect(e.detail).toContain(`${STAFF_ASK} Bộ sơn chrome mới về`);
    expect(adhocEntry(null, 'Tiệm nghỉ ngày 1/1')!.detail).toBe(`${STAFF_ASK} Tiệm nghỉ ngày 1/1`);
    expect(adhocEntry(null, '  ')).toBeNull();
  });
  it('a new sentence replaces the earlier one and leaves the plan brief alone', () => {
    const d = withStaffAsk('Chủ đề: Review khách hàng · Mục tiêu: Niềm tin\nCần thể hiện:\n- lời khách', 'nhấn vào khách quen');
    const again = withStaffAsk(d, 'nhấn mạnh còn 4 chỗ');
    expect(again.split('\n').filter((l) => l.startsWith(STAFF_ASK))).toEqual([`${STAFF_ASK} nhấn mạnh còn 4 chỗ`]);
    expect(again).toContain('- lời khách');
    expect(withStaffAsk(d, '')).toBe(d);
  });
  it('takes only what the form may send', () => {
    const r = cleanDayRequest({ slot: 'new; drop', brief: ' a \n b ', assetIds: ['a1', 'a1', '../x', 5], time: '25:00', message: ' Hi ', media: [{ url: 'http://x/a.jpg' }, { url: 'https://x/a.mp4', kind: 'video', poster: 'javascript:1' }], tenantId: 'tB' });
    expect(r).toEqual({ slot: null, brief: 'a b', assetIds: ['a1'], time: null, message: 'Hi', media: [{ url: 'https://x/a.mp4', kind: 'video' }] });
    expect(cleanDayRequest({ slot: 'offer', time: '18:30' })).toMatchObject({ slot: 'offer', time: '18:30' });
  });
});

describe('rt681 PlanDraftService.request', () => {
  const far = '2099-06-10';
  const make = (o: { sheet?: Record<string, unknown>; post?: Record<string, unknown> | null; used?: number } = {}) => {
    const seen: { tenantIds: string[]; written: unknown[]; drafted: unknown[]; deleted: unknown[] } = { tenantIds: [], written: [], drafted: [], deleted: [] };
    const note = (a: { where?: { tenantId?: string } }) => { if (a?.where?.tenantId) seen.tenantIds.push(a.where.tenantId); };
    const prisma = {
      setting: { findFirst: jest.fn(async (a) => { note(a); return null; }), update: jest.fn(), create: jest.fn() },
      scheduledPost: { findFirst: jest.fn(async (a) => { note(a); return o.post ?? null; }), deleteMany: jest.fn(async (a) => { note(a); seen.deleted.push(a); return null; }) },
      auditLog: { count: jest.fn(async (a) => { note(a); return o.used ?? 0; }) },
      tenant: { findUnique: jest.fn(async () => ({ name: 'Lumio Salon', timezone: 'America/Chicago' })) },
    };
    const svc = new PlanDraftService(prisma as never, {} as never);
    const x = svc as unknown as Record<string, unknown>;
    x.sheetOf = async (t: string) => { seen.tenantIds.push(t); return { ...(o.sheet ?? {}) }; };
    x.writeSheet = async (t: string, _m: string, sheet: unknown) => { seen.tenantIds.push(t); seen.written.push(sheet); };
    x.draftFor = async (t: string, day: string, _who: unknown, ask: unknown) => { seen.tenantIds.push(t); seen.drafted.push({ day, ask }); return { id: 'p9', created: true }; };
    x.viewOf = async (t: string) => { seen.tenantIds.push(t); return {}; };
    return { svc, seen };
  };
  const owner = { userId: 'u1', tenantId: 'tA', role: UserRole.SALON_ADMIN, email: 'o@a' } as never;
  const support = { userId: 'u2', tenantId: 'tA', role: UserRole.SALON_ADMIN, supportSession: true, email: 's@lumio' } as never;

  it('is the team\'s only, and never for a day gone by', async () => {
    const { svc } = make();
    await expect(svc.request(owner, far, { slot: 'new' })).rejects.toThrow(/team Lumio/);
    await expect(svc.request(support, '2020-01-01', { slot: 'new' })).rejects.toThrow(/đã qua/);
    await expect(svc.request(support, far, {})).rejects.toThrow(/ý chính/);
  });
  it('a day the plan does not have: the row is written, then the machine drafts it with the staff\'s files', async () => {
    const { svc, seen } = make();
    await svc.request(support, far, { slot: 'new', brief: 'Bộ sơn chrome mới về', assetIds: ['a1'], time: '18:30' });
    const row = (seen.written[0] as Record<string, { topic: string; detail: string }>)[far];
    expect(row.topic).toBe('Bộ sơn chrome mới về');
    expect(slotOfEntry(row)).toBe('new');
    expect(seen.drafted).toEqual([{ day: far, ask: expect.objectContaining({ assetIds: ['a1'], time: '18:30' }) }]);
  });
  it('a draft in the team\'s hands is made again; a post the shop has been shown is never replaced', async () => {
    const sheet = { [far]: { day: far, topic: 'Review', detail: 'Chủ đề: Review khách hàng · Mục tiêu: Niềm tin', postId: 'p1', air: [], pillar: '', format: '', mediaUrl: '' } };
    const a = make({ sheet, post: { id: 'p1', status: 'draft' } });
    await a.svc.request(support, far, { brief: 'nhấn vào khách quen' });
    expect(a.seen.deleted).toEqual([{ where: { id: 'p1', tenantId: 'tA', status: 'draft' } }]);
    expect((a.seen.written[0] as Record<string, { detail: string }>)[far].detail).toContain('nhấn vào khách quen');
    const b = make({ sheet, post: { id: 'p1', status: 'scheduled' } });
    await expect(b.svc.request(support, far, { brief: 'x' })).rejects.toThrow(/đã gửi duyệt/);
    expect(b.seen.drafted).toEqual([]);
  });
  it('stops at the daily limit, so it cannot run on and spend the budget', async () => {
    const { svc, seen } = make({ used: REQUESTS_PER_DAY });
    await expect(svc.request(support, far, { slot: 'new' })).rejects.toThrow(/tối đa/);
    expect(seen.drafted).toEqual([]);
  });
  it('touches the caller\'s shop only: every read and write is for tA, whatever the body says', async () => {
    const { svc, seen } = make({ sheet: {}, post: null });
    await svc.request(support, far, { slot: 'offer', tenantId: 'tB' });
    expect(seen.tenantIds.length).toBeGreaterThan(3);
    expect(new Set(seen.tenantIds)).toEqual(new Set(['tA']));
  });
});
