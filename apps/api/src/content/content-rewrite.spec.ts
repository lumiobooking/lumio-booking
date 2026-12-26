import { UserRole } from '@prisma/client';
import { channelCaption, reflow } from './channel-caption';
import { PlanDraftService } from './plan-draft.service';

/** rt685 — content that reads like a professional wrote it: no wall of text, and "Viết lại content" for a draft. */
const OLD = [
  'Gel or acrylic: which one is right for you? Gel is a soft, flexible polish cured under a lamp with a glossy, natural finish, which is why many clients love it for everyday wear. Acrylic is a powder-and-liquid mix that hardens on the nail and suits longer, sculpted extensions. Your technician can recommend the right one for your nails, your lifestyle and the look you want.',
  'Book Now and let us help you choose. 💅',
].join('\n\n');

describe('rt685 a caption written as one long block is laid out to be read', () => {
  it('the opening line stands alone, the middle is short paragraphs, the invitation is its own line — and no word changes', () => {
    const parts = reflow(OLD).split('\n\n');
    expect(parts[0]).toBe('Gel or acrylic: which one is right for you?');
    expect(parts[parts.length - 1]).toBe('Book Now and let us help you choose. 💅');
    expect(parts.length).toBeGreaterThanOrEqual(4);
    for (const p of parts) expect(p.length).toBeLessThanOrEqual(260);
    expect(reflow(OLD).replace(/\s+/g, ' ')).toBe(OLD.replace(/\s+/g, ' '));
  });
  it('a text already in short paragraphs, or laid out as a list, is the writer\'s own and is left alone', () => {
    const own = 'Fresh year, fresh feet. ✨\n\nOur pedicure room is ready for your next visit.\n\nBook online in 30 seconds.';
    expect(reflow(own)).toBe(own);
    const list = 'Three reasons to try gel:\n- lasts two weeks\n- high shine\n- gentle removal\n\nBook online today.';
    expect(reflow(list)).toBe(list);
  });
  it('every channel gets the laid-out words (Facebook shown)', () => {
    const fb = channelCaption('facebook', `${OLD}\n\n─────────────\n📍 5900 Balcones Drive STE 100, Austin, TX 78731\n📞 (512) 523-5123`, { industry: 'NAIL', market: 'US', shop: { name: 'Lumio Salon', city: 'Austin' } } as never);
    expect(fb.startsWith('Gel or acrylic: which one is right for you?\n\n')).toBe(true);
  });
});

describe('rt685 PlanDraftService.rewrite — "Viết lại content"', () => {
  const make = (post: Record<string, unknown> | null, used = 0) => {
    const seen: { tenantIds: string[]; updates: { where: Record<string, unknown>; data: { message: string } }[]; briefs: string[] } = { tenantIds: [], updates: [], briefs: [] };
    const note = (a: { where?: { tenantId?: string } }) => { if (a?.where?.tenantId) seen.tenantIds.push(a.where.tenantId); };
    const prisma = {
      setting: { findFirst: jest.fn(async (a) => { note(a); return null; }) },
      scheduledPost: { findFirst: jest.fn(async (a) => { note(a); return post; }), updateMany: jest.fn(async (a) => { note(a); seen.updates.push(a); return null; }) },
      autopilotAsset: { findMany: jest.fn(async (a) => { note(a); return []; }) },
      auditLog: { count: jest.fn(async (a) => { note(a); return used; }) },
      tenant: { findUnique: jest.fn(async () => ({ name: 'Lumio Salon', timezone: 'America/Chicago', market: 'US' })) },
    };
    const svc = new PlanDraftService(prisma as never, { kitForTenant: async () => ({ kit: { starter: '\n\n─────────────\n📞 (512) 523-5123' }, shop: null }) } as never);
    const x = svc as unknown as Record<string, unknown>;
    x.sheetOf = async (t: string) => { seen.tenantIds.push(t); return { '2099-06-11': { day: '2099-06-11', topic: 'Gel vs Acrylic', detail: 'Cần thể hiện:\n- khác nhau thế nào', postId: 'p1', air: [] } }; };
    x.caption = async (t: string, _i: unknown, _d: string, _topic: string, brief: string) => { seen.tenantIds.push(t); seen.briefs.push(brief); return { text: 'Not sure which to pick?\n\nGel bends with your nail. Acrylic builds length.\n\nBook online and ask your technician.', headline: null, story: null }; };
    x.viewOf = async (t: string) => { seen.tenantIds.push(t); return {}; };
    return { svc, seen };
  };
  const draft = { id: 'p1', status: 'draft', message: `${OLD}\n\n─────────────\n📞 (512) 523-5123`, scheduledAt: new Date('2099-06-11T17:00:00Z'), assetIds: [], designSpec: {} };
  const owner = { userId: 'u1', tenantId: 'tA', role: UserRole.SALON_ADMIN, email: 'o@a' } as never;
  const support = { userId: 'u2', tenantId: 'tA', role: UserRole.SALON_ADMIN, supportSession: true, email: 's@lumio' } as never;

  it('writes the words again, keeps the shop\'s footer, and tells the writer what the earlier version said and what the staff asked', async () => {
    const { svc, seen } = make(draft);
    const r = await svc.rewrite(support, 'p1', { ask: 'ngắn hơn, nhấn vào tư vấn miễn phí' });
    expect(r.message.startsWith('Not sure which to pick?')).toBe(true);
    expect(r.message).toContain('(512) 523-5123');
    expect(seen.updates).toEqual([{ where: { id: 'p1', tenantId: 'tA', status: 'draft' }, data: { message: r.message } }]);
    expect(seen.briefs[0]).toContain('ngắn hơn, nhấn vào tư vấn miễn phí');
    expect(seen.briefs[0]).toContain('Gel or acrylic: which one is right for you?');
    expect(seen.briefs[0]).not.toContain('(512) 523-5123');   // the old footer is not handed back as "wording"
  });
  it('is the team\'s only; a post the shop has been shown is not rewritten; the daily limit holds', async () => {
    await expect(make(draft).svc.rewrite(owner, 'p1', {})).rejects.toThrow(/team Lumio/);
    const sent = make({ ...draft, status: 'scheduled' });
    await expect(sent.svc.rewrite(support, 'p1', {})).rejects.toThrow(/đã gửi duyệt/);
    expect(sent.seen.updates).toEqual([]);
    const capped = make(draft, 12);
    await expect(capped.svc.rewrite(support, 'p1', {})).rejects.toThrow(/tối đa/);
    expect(capped.seen.briefs).toEqual([]);
  });
  it('touches the caller\'s shop only — another shop\'s post id finds nothing', async () => {
    const { svc, seen } = make(draft);
    await svc.rewrite(support, 'p1', {});
    expect(new Set(seen.tenantIds)).toEqual(new Set(['tA']));
    await expect(make(null).svc.rewrite(support, 'post-of-shop-B', {})).rejects.toThrow(/Không tìm thấy/);
  });
});

describe('rt686 PlanDraftService.designBare — "Máy thiết kế bài này" for a draft with words only', () => {
  const make = (post: Record<string, unknown> | null, linked = true) => {
    const seen: { tenantIds: string[]; deleted: unknown[]; drafted: unknown[] } = { tenantIds: [], deleted: [], drafted: [] };
    const note = (a: { where?: { tenantId?: string } }) => { if (a?.where?.tenantId) seen.tenantIds.push(a.where.tenantId); };
    const prisma = {
      setting: { findFirst: jest.fn(async (a) => { note(a); return null; }) },
      scheduledPost: { findFirst: jest.fn(async (a) => { note(a); return post; }), deleteMany: jest.fn(async (a) => { note(a); seen.deleted.push(a.where); return null; }) },
      auditLog: { count: jest.fn(async (a) => { note(a); return 0; }) },
      tenant: { findUnique: jest.fn(async () => ({ name: 'Resort Nail Salon', timezone: 'America/Chicago', market: 'US' })) },
    };
    const svc = new PlanDraftService(prisma as never, {} as never);
    const x = svc as unknown as Record<string, unknown>;
    x.sheetOf = async (t: string) => { seen.tenantIds.push(t); return linked ? { '2099-06-11': { day: '2099-06-11', topic: 'Video mẫu móng gợi ý 2027', detail: '', postId: 'p1', air: [] } } : {}; };
    x.draftFor = async (t: string, day: string, _w: unknown, ask: unknown, albumAny: boolean) => { seen.tenantIds.push(t); seen.drafted.push({ day, ask, albumAny }); return { id: 'p2', created: true }; };
    x.viewOf = async (t: string) => { seen.tenantIds.push(t); return {}; };
    return { svc, seen };
  };
  const bare = { id: 'p1', status: 'draft', scheduledAt: new Date('2099-06-11T15:00:00Z'), media: [] };
  const support = { userId: 'u2', tenantId: 'tA', role: UserRole.SALON_ADMIN, supportSession: true, email: 's@lumio' } as never;
  const owner = { userId: 'u1', tenantId: 'tA', role: UserRole.SALON_ADMIN, email: 'o@a' } as never;

  it('makes the draft again WITH a design: word pictures are allowed whatever the subject', async () => {
    const { svc, seen } = make(bare);
    const r = await svc.designBare(support, 'p1');
    expect(r).toMatchObject({ id: 'p2', day: '2099-06-11' });
    expect(seen.deleted).toEqual([{ id: 'p1', tenantId: 'tA', status: 'draft' }]);
    expect(seen.drafted).toEqual([{ day: '2099-06-11', ask: null, albumAny: true }]);
    expect(new Set(seen.tenantIds)).toEqual(new Set(['tA']));
  });
  it('never replaces a post that has pictures, one the shop has seen, or one outside the plan — and is the team\'s only', async () => {
    for (const [post, linked, why] of [[{ ...bare, media: [{ url: 'https://x/a.jpg', kind: 'image' }] }, true, /đã có ảnh/], [{ ...bare, status: 'scheduled' }, true, /đã gửi duyệt/], [bare, false, /không nằm trong Plan/], [null, true, /Không tìm thấy/]] as const) {
      const { svc, seen } = make(post as never, linked);
      await expect(svc.designBare(support, 'p1')).rejects.toThrow(why);
      expect(seen.deleted).toEqual([]);
    }
    await expect(make(bare).svc.designBare(owner, 'p1')).rejects.toThrow(/team Lumio/);
  });
});
