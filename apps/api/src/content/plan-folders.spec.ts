import { SLOT_FOLDERS, coverPlan, dueFor, familyOf, fitOf, folderOfItem, foldersFor, slotOfEntry, type SlotKey } from './plan-folders';
import { pickBin, wantedFolders, type BinItem } from './plan-draft';
import { PlanDraftService } from './plan-draft.service';
import { StaffRole, UserRole } from '@prisma/client';

const nail = foldersFor('NAIL');
const brief = (topic: string, goal = 'Uy tín') => `Chủ đề: ${topic} · Mục tiêu: ${goal}\nCần thể hiện:\n- …`;
let n = 0;
const item = (category: string, more: Partial<BinItem> = {}): BinItem => ({ id: `a${++n}`, url: `https://m/${n}.jpg`, posterUrl: null, mediaType: 'photo', category, subject: '', quality: 7, flags: [], faceOk: true, createdAt: new Date('2026-12-20T00:00:00Z'), ...more } as BinItem);
const entry = (day: string, topic: string, format = 'photo') => ({ day, pillar: 'showcase', topic: 'Three looks for the season', detail: brief(topic), format });

describe('rt597 — the plan\'s fifteen subjects are read off the day\'s brief', () => {
  const cases: [string, SlotKey][] = [
    ['Giới thiệu thương hiệu', 'brand'], ['Dịch vụ nổi bật', 'hero'], ['Kiến thức hữu ích', 'tips'], ['Hình ảnh kết quả thực tế', 'result'],
    ['Hình ảnh thực tế (không trước–sau)', 'result'], ['Vấn đề và giải pháp', 'problem'], ['Giới thiệu đội ngũ', 'team'], ['Review khách hàng', 'review'],
    ['Sản phẩm hoặc dịch vụ mới', 'new'], ['Quy trình thực hiện dịch vụ', 'process'], ['Mẹo chăm sóc tại nhà', 'home'], ['Câu hỏi thường gặp', 'faq'],
    ['Không gian và trải nghiệm', 'space'], ['Chủ đề tương tác', 'engage'], ['Ưu đãi hoặc dịch vụ nổi bật', 'offer'], ['Mời đặt lịch hoặc quay lại', 'book'],
  ];
  it.each(cases)('"%s" → %s', (topic, slot) => { expect(slotOfEntry({ detail: brief(topic) })).toBe(slot); });
  it('every one of the fifteen has a folder, and the stand-in is never the folder itself', () => {
    for (const [, slot] of cases) { const w = SLOT_FOLDERS[slot]; expect(nail.some((f) => f.key === w.first)).toBe(true); expect(w.alt).not.toBe(w.first); }
  });
  it('a day the team wrote itself has no subject line: null', () => {
    expect(slotOfEntry({ detail: 'Ảnh bộ móng Noel, nhắc khách đặt lịch sớm' })).toBeNull();
    expect(slotOfEntry(null)).toBeNull();
  });
});

describe('rt597 — each trade has its own folders', () => {
  it('a nail salon, a kitchen and a clinic name the same seven places their own way', () => {
    expect(foldersFor('NAIL').map((f) => f.name)).toEqual(['Thành phẩm', 'Quá trình', 'Không gian', 'Đội ngũ', 'Sản phẩm', 'Khuyến mãi', 'Khách hàng']);
    expect(foldersFor('RESTAURANT')[0].name).toBe('Món ăn');
    expect(foldersFor('DENTAL')[0].name).toBe('Kết quả điều trị');
    for (const k of ['NAIL', 'RESTAURANT', 'CAFE', 'DENTAL', 'SERVICE', '']) expect(foldersFor(k).map((f) => f.key)).toEqual(['main', 'process', 'space', 'team', 'product', 'promo', 'customer']);
    expect(familyOf('unknown')).toBe('service');
  });
  it('a dish sits in the kitchen\'s main folder; a "Khách hàng" Drive folder is its own place', () => {
    expect(folderOfItem({ category: 'food' }, foldersFor('RESTAURANT'))).toBe('main');
    expect(folderOfItem({ category: 'result', flags: ['in:result', 'dir:Khách hàng'] }, nail)).toBe('customer');
    expect(folderOfItem({ category: 'other' }, nail)).toBeNull();
  });
});

describe('rt597 — the picker follows the table', () => {
  it('"Giới thiệu thương hiệu" takes a picture of the shop, not of the team or a set of nails (the old guess)', () => {
    const space = item('interior'); const pool = [item('result', { quality: 10 }), item('team', { quality: 9 }), space];
    expect(pickBin(pool, entry('2027-01-01', 'Giới thiệu thương hiệu'), new Set(), nail)[0].id).toBe(space.id);
  });
  it('an English title no longer falls back to "any finished result": the subject line decides', () => {
    const proc = item('process'); const pool = [item('result', { quality: 10 }), proc];
    expect(pickBin(pool, entry('2027-01-17', 'Quy trình thực hiện dịch vụ'), new Set(), nail)[0].id).toBe(proc.id);
  });
  it('the stand-in folder is used when the day\'s own is empty', () => {
    const team = item('team'); const pool = [item('result', { quality: 10 }), team];
    const got = pickBin(pool, entry('2027-01-01', 'Giới thiệu thương hiệu'), new Set(), nail)[0];
    expect(got.id).toBe(team.id);
    expect(fitOf(got, wantedFolders(entry('2027-01-01', 'Giới thiệu thương hiệu'), nail), nail)).toBe('alt');
  });
  it('a subject with NO stand-in gets no picture at all rather than a wrong one', () => {
    const pool = [item('result', { quality: 10 }), item('interior'), item('process')];
    expect(pickBin(pool, entry('2027-01-11', 'Giới thiệu đội ngũ'), new Set(), nail)).toEqual([]);
  });
  it('…unless a picture was put in a folder dated for that very day', () => {
    const shot = item('other', { flags: ['day:01-11', 'dir:11-01 đội ngũ'] });
    expect(pickBin([item('result'), shot], entry('2027-01-11', 'Giới thiệu đội ngũ'), new Set(), nail)[0].id).toBe(shot.id);
  });
  it('a day the team wrote itself may still take anything, best guess first', () => {
    const e = { day: '2027-01-02', pillar: 'showcase', topic: 'Bộ móng Noel', detail: 'tự viết', format: 'photo' };
    expect(pickBin([item('interior')], e, new Set(), nail)).toHaveLength(1);
  });
  it('without the folders (older callers) the picker behaves as before', () => {
    expect(pickBin([item('result'), item('interior')], entry('2027-01-11', 'Giới thiệu đội ngũ'), new Set())).toHaveLength(1);
  });
});

describe('rt597 — does the library cover the plan', () => {
  const run = (pool: BinItem[], days: [string, string][], done: string[] = []) => {
    const es = days.map(([day, topic]) => entry(day, topic));
    const entries = es.map((e) => ({ day: e.day, topic: e.topic, ...wantedFolders(e, nail), done: done.includes(e.day) }));
    return coverPlan(entries, pool, nail, (day, tk) => pickBin(pool, es.find((e) => e.day === day)!, tk, nail)[0] ?? null, new Set());
  };
  it('counts what each folder holds against what the coming days want, and names the days that are short', () => {
    const c = run([item('result'), item('result'), item('interior')], [['2027-01-07', 'Hình ảnh kết quả thực tế'], ['2027-01-11', 'Giới thiệu đội ngũ'], ['2027-01-23', 'Không gian và trải nghiệm']]);
    expect([c.covered, c.total, c.short]).toEqual([2, 3, 1]);
    const f = (k: string) => c.folders.find((x) => x.key === k)!;
    expect(f('main')).toMatchObject({ have: 2, need: 1, short: 0, state: 'ok' });
    expect(f('space')).toMatchObject({ have: 1, need: 1, short: 0, state: 'tight' });
    expect(f('team')).toMatchObject({ have: 0, need: 1, short: 1, state: 'short', days: ['2027-01-11'], due: '2027-01-08' });
    expect(f('promo').state).toBe('idle');
    expect(c.firstDue).toBe('2027-01-08');
  });
  it('one picture is never counted for two days', () => {
    const c = run([item('result')], [['2027-01-07', 'Hình ảnh kết quả thực tế'], ['2027-01-15', 'Hình ảnh kết quả thực tế']]);
    expect(c.days.map((d) => d.state)).toEqual(['ok', 'missing']);
  });
  it('a stand-in picture is reported as one, and the folder still counts as short', () => {
    const c = run([item('team')], [['2027-01-01', 'Giới thiệu thương hiệu']]);
    expect(c.days[0]).toMatchObject({ state: 'alt', folder: 'space' });
    expect(c.days[0].note).toContain('Đội ngũ');
    expect(c.folders.find((x) => x.key === 'space')).toMatchObject({ short: 1, state: 'short' });
  });
  it('a day that already has its post needs nothing and takes nothing', () => {
    const c = run([], [['2027-01-11', 'Giới thiệu đội ngũ']], ['2027-01-11']);
    expect(c.days[0].state).toBe('done'); expect(c.short).toBe(0);
    expect(c.folders.find((x) => x.key === 'team')!.state).toBe('idle');
  });
  it('the deadline is three days before the post, across a month edge', () => { expect(dueFor('2027-01-02')).toBe('2026-12-30'); });
});

/** The folder view reads one salon only. A tiny table that honours `where` stands in for the database. */
describe('rt597 — the folder view shows a salon its own library and plan only (tenant isolation)', () => {
  function make() {
    const day = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
    const month = day.slice(0, 7); // the plan day's own month — on the 30th that is next month's sheet
    const sheet = (topic: string) => ({ [day]: { day, pillar: 'showcase', topic, detail: brief('Hình ảnh kết quả thực tế', 'Niềm tin'), mediaUrl: '', air: ['facebook'], format: 'photo', postId: null, updatedAt: null, updatedBy: null } });
    const settings = [
      { tenantId: 'tenant-a', key: `content_plan_sheet:${month}`, value: sheet('Bài của tiệm A') },
      { tenantId: 'tenant-b', key: `content_plan_sheet:${month}`, value: sheet('Bài của tiệm B') },
    ];
    const assets = [
      { id: 'a1', tenantId: 'tenant-a', url: 'https://m/a1.jpg', status: 'ready', purgedAt: null, mediaType: 'photo', category: 'result', subject: 'Móng của A', quality: 8, flags: [], faceOk: true, createdAt: new Date() },
      { id: 'b1', tenantId: 'tenant-b', url: 'https://m/b1.jpg', status: 'ready', purgedAt: null, mediaType: 'photo', category: 'team', subject: 'Thợ của B', quality: 8, flags: [], faceOk: true, createdAt: new Date() },
      { id: 'a2', tenantId: 'tenant-a', url: 'https://m/a2.jpg', status: 'ready', purgedAt: null, mediaType: 'photo', category: 'no-such-box', subject: 'Chưa rõ của A', quality: 8, flags: [], faceOk: true, createdAt: new Date() },
      { id: 'b2', tenantId: 'tenant-b', url: 'https://m/b2.jpg', status: 'ready', purgedAt: null, mediaType: 'photo', category: 'no-such-box', subject: 'Chưa rõ của B', quality: 8, flags: [], faceOk: true, createdAt: new Date() },
    ];
    const seen: string[] = [];
    const hit = (w: Record<string, unknown>) => (r: Record<string, unknown>) => Object.entries(w).every(([k, v]) => (v && typeof v === 'object' && !(v instanceof Date) ? true : r[k] === v));
    const table = (rows: Record<string, unknown>[]) => ({
      findFirst: async ({ where }: { where: Record<string, unknown> }) => { seen.push(String(where.tenantId ?? where.id)); return rows.find(hit(where)) ?? null; },
      findMany: async ({ where }: { where: Record<string, unknown> }) => { seen.push(String(where.tenantId)); return rows.filter(hit(where)); },
      findUnique: async ({ where }: { where: Record<string, unknown> }) => { seen.push(String(where.id)); return rows.find((r) => r.id === where.id) ?? null; },
    });
    const db = { setting: table(settings), autopilotAsset: table(assets), scheduledPost: table([]), tenant: table([{ id: 'tenant-a', name: 'A', timezone: 'UTC', businessType: 'NAIL_SALON' }, { id: 'tenant-b', name: 'B', timezone: 'UTC', businessType: 'NAIL_SALON' }]) };
    const svc = new PlanDraftService(db as never, {} as never);
    return { svc, seen, month };
  }
  const owner = (tenantId: string) => ({ userId: 'u', role: UserRole.SALON_ADMIN, tenantId } as never);

  it('salon A sees its own picture and plan day; nothing of salon B', async () => {
    const { svc, seen } = make();
    const v = await svc.folders(owner('tenant-a'));
    const text = JSON.stringify(v);
    expect(text).toContain('Móng của A'); expect(text).toContain('Bài của tiệm A');
    expect(text).not.toContain('Thợ của B'); expect(text).not.toContain('Bài của tiệm B'); expect(text).not.toContain('b1');
    expect(seen.every((t) => t === 'tenant-a')).toBe(true);
    expect(v.summary).toMatchObject({ total: 1, covered: 1, short: 0 });
  });
  it('rt671: files in no box are counted and listed for their own salon only', async () => {
    const { svc } = make();
    const a = await svc.folders(owner('tenant-a'));
    expect(a.unsorted.count).toBe(1);
    expect(a.unsorted.items.map((i) => i.id)).toEqual(['a2']);
    expect(JSON.stringify(a)).not.toContain('Chưa rõ của B');
    const b = await svc.folders(owner('tenant-b'));
    expect(b.unsorted.items.map((i) => i.id)).toEqual(['b2']);
  });
  it('rt672: bookings by subject read one shop\'s plan, posts and appointments only', async () => {
    const month = new Date().toISOString().slice(0, 7);
    const day = `${month}-07`;
    const entry = (postId: string) => ({ [day]: { day, pillar: 'showcase', topic: 'Kết quả', detail: '', mediaUrl: '', air: ['facebook'], format: 'photo', postId, updatedAt: null, updatedBy: null } });
    const code = (id: string) => `p${id.slice(0, 8)}`;
    const log = (id: string) => [{ text: `Đặt lịch: https://lumiobooking.com/x?utm_content=${code(id)}` }];
    const settings = [{ tenantId: 'tenant-a', key: `content_plan_sheet:${month}`, value: entry('aaaaaaaa1') }, { tenantId: 'tenant-b', key: `content_plan_sheet:${month}`, value: entry('bbbbbbbb1') }];
    const posts = [{ id: 'aaaaaaaa1', tenantId: 'tenant-a', status: 'posted', commentLog: log('aaaaaaaa1') }, { id: 'bbbbbbbb1', tenantId: 'tenant-b', status: 'posted', commentLog: log('bbbbbbbb1') }];
    const appts = [{ tenantId: 'tenant-a', utmContent: code('aaaaaaaa1') }, { tenantId: 'tenant-a', utmContent: code('aaaaaaaa1') }, { tenantId: 'tenant-b', utmContent: code('aaaaaaaa1') }, { tenantId: 'tenant-b', utmContent: code('bbbbbbbb1') }];
    const seen: string[] = [];
    const db = {
      setting: { findFirst: async ({ where }: { where: { tenantId: string; key: string } }) => { seen.push(where.tenantId); return settings.find((r) => r.tenantId === where.tenantId && r.key === where.key) ?? null; } },
      scheduledPost: { findMany: async ({ where }: { where: { tenantId: string; id: { in: string[] } } }) => { seen.push(where.tenantId); return posts.filter((r) => r.tenantId === where.tenantId && where.id.in.includes(r.id)); } },
      appointment: { groupBy: async ({ where }: { where: { tenantId: string; utmContent: { in: string[] } } }) => { seen.push(where.tenantId); const mine = appts.filter((r) => r.tenantId === where.tenantId && where.utmContent.in.includes(r.utmContent)); return [...new Set(mine.map((r) => r.utmContent))].map((u) => ({ utmContent: u, _count: { _all: mine.filter((r) => r.utmContent === u).length } })); } },
      tenant: { findUnique: async ({ where }: { where: { id: string } }) => { seen.push(where.id); return { id: where.id, name: 'X', timezone: 'UTC', businessType: 'NAIL_SALON' }; } },
    };
    const svc = new PlanDraftService(db as never, {} as never);
    const a = await svc.topicResults(owner('tenant-a'));
    expect(a).toMatchObject({ posted: 1, measured: 1, bookings: 2, best: 'result' });
    expect(seen.every((t) => t === 'tenant-a')).toBe(true);
    const b = await svc.topicResults(owner('tenant-b'));
    expect(b).toMatchObject({ posted: 1, bookings: 1 });
    await expect(svc.topicResults({ userId: 'u', role: UserRole.STAFF, staffRole: StaffRole.TECHNICIAN, tenantId: 'tenant-a' } as never)).rejects.toThrow();
  });
  it('a technician cannot open it; a manager can', async () => {
    const { svc } = make();
    await expect(svc.folders({ userId: 'u', role: UserRole.STAFF, staffRole: StaffRole.TECHNICIAN, tenantId: 'tenant-a' } as never)).rejects.toThrow();
    await expect(svc.folders({ userId: 'u', role: UserRole.STAFF, staffRole: StaffRole.MANAGER, tenantId: 'tenant-a' } as never)).resolves.toBeTruthy();
  });
});
