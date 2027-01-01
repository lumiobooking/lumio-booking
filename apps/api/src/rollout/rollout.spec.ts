import { UserRole } from '@prisma/client';
import { NotificationsService } from '../notifications/notifications.service';
import { RolloutService } from './rollout.service';
import { CODES_HOUR, cleanCall, codeText, dayOf, readShop, revOf, spread, type Ev } from './rollout';
import { readWork, workOf } from './steps';
import { smsSegments } from '../notifications/sms-text';

/* eslint-disable @typescript-eslint/no-explicit-any */
const old = process.env.JWT_SECRET; beforeAll(() => { process.env.JWT_SECRET = 'rollout-test-secret'; }); afterAll(() => { if (old === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = old; });
beforeEach(() => jest.useFakeTimers({ now: new Date('2027-01-01T05:00:00Z'), doNotFake: ['nextTick', 'setImmediate'] })); afterEach(() => jest.useRealTimers());
const at = (h: number) => new Date(Date.now() - h * 3_600_000);
let seq = 0; const ev = (kind: string, h: number, x: Partial<Ev> = {}): Ev => ({ id: `e${(seq += 1)}`, tenantId: 'A', kind, createdAt: at(h), ...x });
const talk = (h: number, x: Partial<Ev> = {}) => ev('contact', h, { result: 'talk', media: 'send', programs: 'run', userId: 'u1', byName: 'Thảo', ...x });

describe('rt755 where a shop stands', () => {
  it('a call is never a yes: only the owner closes a shop', () => {
    const c = talk(5); const r = readShop([c]); expect([r.media, r.programs, r.all]).toEqual(['wait', 'wait', 'wait']); expect(r.asks).toEqual(['media', 'programs']);
    const one = readShop([c, ev('confirm', 4, { refId: c.id, data: { items: ['media'] } })]); expect([one.media, one.programs, one.all]).toEqual(['done', 'wait', 'wait']);
    expect(readShop([c, ev('confirm', 4, { refId: c.id, data: { items: ['media', 'programs'] } })]).all).toBe('done');
  });
  it('no answer and "call me later" leave the shop where it was', () => { const r = readShop([ev('contact', 3, { result: 'noanswer' }), ev('contact', 2, { result: 'later' })]); expect(r.all).toBe('none'); expect(r.last!.result).toBe('later'); });
  it('"nobody called me" takes the call away and waits for the boss', () => {
    const c = talk(5); const no = ev('denied', 4, { refId: c.id }); const r = readShop([c, no]); expect(r.all).toBe('none'); expect(r.ask).toBeNull(); expect(r.denied!.contact!.id).toBe(c.id);
    expect(readShop([c, no, talk(1)]).denied).not.toBeNull(); // a new call does not wipe the trace
    expect(readShop([c, no, ev('settled', 2)]).denied).toBeNull();
  });
  it('other words wanted: the link stops asking until the next call', () => {
    const c = talk(5); const ch = ev('change', 4, { refId: c.id, note: 'không giảm cuối tuần' }); const r = readShop([c, ch]); expect(r.all).toBe('talk'); expect(r.asks).toEqual([]); expect(r.change!.note).toContain('cuối tuần');
    expect(readShop([c, ch, talk(1)]).asks).toEqual(['media', 'programs']);
  });
  it('a call after it that speaks of one part keeps the other part asked', () => { const r = readShop([talk(9), talk(2, { media: null, programs: 'run' })]); expect(r.asks).toEqual(['media', 'programs']); });
  it('a call older than thirty days is asked again by a person', () => expect(readShop([talk(31 * 24)]).all).toBe('talk'));
});

describe('rt755 an employee\'s day', () => {
  it('counts shops, not clicks; a denied call is not a shop reached', () => {
    const from = at(12); const to = new Date(Date.now() + 1000); const a = talk(5); const b = talk(4, { tenantId: 'B' });
    const list = [a, talk(3), b, ev('denied', 2, { tenantId: 'B', refId: b.id }), ev('contact', 2, { tenantId: 'C', result: 'noanswer', userId: 'u1' }), talk(30, { tenantId: 'D' }), ev('confirm', 1, { refId: a.id, data: { items: ['media'] } })];
    expect(dayOf(list, 'u1', from, to)).toEqual({ contacted: 1, missed: 1, confirmed: 1, denied: 1 }); expect(dayOf(list, 'u2', from, to)).toEqual({ contacted: 0, missed: 0, confirmed: 0, denied: 0 });
  });
  it('shares shops out evenly, to the shop\'s own team first', () => {
    const m = spread([{ id: '1', team: 'X' }, { id: '2', team: 'X' }, { id: '3', team: '' }, { id: '4', team: '' }], [{ id: 'a', team: 'X', has: 0 }, { id: 'b', team: 'Y', has: 1 }]);
    expect([m.get('1'), m.get('2')]).toEqual(['a', 'a']); expect([m.get('3'), m.get('4')].sort()).toEqual(['a', 'b'].sort()); expect(spread([{ id: '1', team: '' }], []).size).toBe(0);
  });
});

describe('rt755 what is written down', () => {
  const T = '2027-01-01';
  it('needs a result, something said, and a date where one was promised', () => {
    for (const bad of [{}, { result: 'done' }, { result: 'talk' }, { result: 'talk', media: 'send' }, { result: 'talk', media: 'send', dueOn: '2026-12-30' }, { result: 'later' }, { result: 'talk', note: 'x', dueOn: '2027-02-31' }]) expect('error' in cleanCall(bad, T)).toBe(true);
    expect(cleanCall({ result: 'talk', media: 'send', programs: 'nope', dueOn: '2027-01-03', note: ' a ' }, T)).toEqual({ form: { result: 'talk', media: 'send', programs: null, note: 'a', dueOn: '2027-01-03' } });
    expect(cleanCall({ result: 'noanswer', media: 'send', note: '' }, T)).toEqual({ form: { result: 'noanswer', media: null, programs: null, note: '', dueOn: null } });
  });
  it('the code text is one segment', () => expect(smsSegments(codeText('123456')).segments).toBe(1));
  it('a yes is for exactly what was read', () => { const c = talk(1); const p = [{ key: 'a', title: 'A', terms: '10%' }]; expect(revOf(c, ['programs'], p)).not.toBe(revOf(c, ['programs'], [{ ...p[0], terms: '20%' }])); expect(revOf(c, ['media'], p)).toBe(revOf(c, ['media'], [])); });
});

// ---- the service, over a small in-memory database that really applies every `where`

const match = (r: any, w: any): boolean => Object.entries(w ?? {}).every(([k, v]: [string, any]) => {
  if (k === 'OR') return v.some((x: any) => match(r, x)); if (k === 'tenantId_key') return r.tenantId === v.tenantId && r.key === v.key;
  const x = r[k]; if (v && typeof v === 'object' && !(v instanceof Date)) { if ('is' in v) return !!x && match(x, v.is); if ('in' in v) return v.in.includes(x); if ('not' in v) return (x ?? null) !== v.not; if ('lt' in v) return x < v.lt; if ('gt' in v) return x > v.gt; }
  return (x ?? null) === (v ?? null);
});
function world() {
  const rows: Record<string, any[]> = { tenant: [], user: [], setting: [], autopilotAsset: [], scheduledPost: [], rolloutShop: [], rolloutEvent: [], platformConfig: [] }; let n = 0; let clock = Date.now() - 100_000;
  const put = (r: any, d: any) => { for (const [k, v] of Object.entries(d) as [string, any][]) r[k] = v && typeof v === 'object' && 'increment' in v ? (r[k] ?? 0) + v.increment : v; };
  const table = (t: string) => ({
    findMany: async ({ where }: any = {}) => rows[t].map((r) => (t === 'tenant' ? { ...r, rolloutShop: rows.rolloutShop.find((x) => x.tenantId === r.id) } : r)).filter((r) => match(r, where)).map((r) => ({ ...r })),
    findUnique: async ({ where }: any) => { const r = rows[t].find((x) => match(x, where)); return r ? { ...r } : null; },
    create: async ({ data }: any) => { const r = { id: `${t}${(n += 1)}`, createdAt: new Date((clock += 10)), codeTries: 0, ...data }; rows[t].push(r); return { ...r }; },
    createMany: async ({ data }: any) => { for (const d of data) if (!rows[t].some((x) => x.tenantId === d.tenantId)) rows[t].push({ id: `${t}${(n += 1)}`, codeTries: 0, off: false, contactBy: 'system', contactAt: new Date(), ...d }); return {}; },
    update: async ({ where, data }: any) => { const r = rows[t].find((x) => match(x, where)); if (!r) throw new Error('missing'); put(r, data); return { ...r }; },
    updateMany: async ({ where, data }: any) => { const hit = rows[t].filter((x) => match(x, where)); hit.forEach((r) => put(r, data)); return { count: hit.length }; },
    upsert: async ({ where, create, update }: any) => { const r = rows[t].find((x) => match(x, where)); if (r) put(r, update); else rows[t].push({ ...create }); return {}; }, groupBy: async () => [], count: async ({ where }: any) => rows[t].filter((r) => match(r, where)).length,
  });
  const prisma: any = new Proxy({}, { get: (_x, t: string) => table(t) }); const out: { way: string; to: string; body: string; tenantId: string }[] = []; const sms = { ok: true };
  const notes: any = { sendLumioSms: async (i: any) => { out.push({ way: 'sms', to: i.recipient, body: i.body, tenantId: i.tenantId }); return sms.ok ? { success: true } : { success: false, error: 'x' }; }, sendEmailRaw: async (i: any) => { out.push({ way: 'email', to: i.recipient, body: i.body, tenantId: i.tenantId }); return { success: true, provider: 'gmail' }; } };
  const logs: any[] = []; const svc = new RolloutService(prisma, notes, { getNotificationSettings: async () => ({ twilio: {} }) } as any, { log: async (x: any) => { logs.push(x); } } as any);
  for (const [id, team, tz, market] of [['A', 'X', 'America/Chicago', 'US'], ['B', 'Y', 'America/Chicago', 'US'], ['V', '', 'Asia/Ho_Chi_Minh', 'VN']]) { rows.tenant.push({ id, name: `Shop ${id}`, supportTeam: team, timezone: tz, market, businessType: 'SALON', status: 'ACTIVE', deletedAt: null, contactPhone: '(312) 555-0000' }); rows.user.push({ id: `o${id}`, tenantId: id, role: 'SALON_ADMIN', isActive: true, email: `owner-${id}@x.test`.toLowerCase(), phone: id === 'V' ? '0912345678' : `31255501${id === 'A' ? '11' : '22'}` }); }
  for (const [id, team, level] of [['u1', 'X', 'content'], ['u2', 'Y', 'content'], ['lead', 'Z', 'full']]) rows.user.push({ id, tenantId: null, role: 'SUPPORT', isActive: true, firstName: id === 'u1' ? 'Thảo' : id === 'u2' ? 'Huy' : 'Lan', email: `${id}@lumio.test`, phone: null, supportTeam: team, supportLevel: level, supportCaps: [] });
  rows.user.push({ id: 'boss', tenantId: null, role: 'SUPER_ADMIN', isActive: true, firstName: 'Anh', email: 'boss@lumio.test' });
  const as = (id: string, role = 'SUPPORT') => ({ userId: id, role: role as UserRole, tenantId: null, email: `${id}@lumio.test` }) as any;
  const code = (id: string) => rows.rolloutShop.find((r) => r.tenantId === id).code as string; const six = () => /\b(\d{6})\b/.exec(out[out.length - 1].body)![1];
  return { rows, svc, out, sms, logs, code, six, u1: as('u1'), u2: as('u2'), lead: as('lead'), boss: as('boss', 'SUPER_ADMIN'), owner: { ...as('oA', 'SALON_ADMIN'), tenantId: 'A' } };
}
const tomorrow = () => new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
const call = { result: 'talk', media: 'send', dueOn: tomorrow(), note: 'Chị sẽ gửi thêm hình' };

describe('rt755 one shop never reaches another', () => {
  it('a team sees its own shops and the unclaimed ones; another team\'s shop reads as not found, on every route', async () => {
    const w = world(); expect((await w.svc.mine(w.u1)).shops.map((s) => s.id).sort()).toEqual(['A', 'V']);
    for (const f of [() => w.svc.one(w.u1, 'B'), () => w.svc.call(w.u1, 'B', call), () => w.svc.remind(w.u1, 'B'), () => w.svc.setOwner(w.u1, 'B', { phone: '3125559999' })]) await expect(f()).rejects.toThrow('Không tìm thấy tiệm');
    expect(w.rows.rolloutEvent).toHaveLength(0); expect(w.rows.rolloutShop.find((r) => r.tenantId === 'B')).toBeUndefined();
  });
  it('a salon\'s own login gets nothing here, and the boss\'s buttons are the boss\'s', async () => {
    const w = world(); await expect(w.svc.mine(w.owner)).rejects.toThrow('đội Lumio'); await expect(w.svc.board(w.owner)).rejects.toThrow('đội Lumio');
    for (const f of [() => w.svc.board(w.u1), () => w.svc.assign(w.u1, 'A', 'u1'), () => w.svc.decideOwner(w.u1, 'A', true), () => w.svc.settle(w.u1, 'A'), () => w.svc.setOff(w.u1, 'A', true), () => w.svc.spreadAll(w.u1), () => w.svc.setTarget(w.u1, 3)]) await expect(f()).rejects.toThrow('quản lý');
  });
  it('a code of shop A says nothing for shop B, and the link shows no ids and no full contact', async () => {
    const w = world(); await w.svc.call(w.u1, 'A', call); await w.svc.call(w.u2, 'B', call);
    const a: any = await w.svc.view(w.code('A')); const b: any = await w.svc.view(w.code('B')); await w.svc.sendCode(w.code('A'), { rev: a.rev }); const six = w.six();
    await expect(w.svc.confirm(w.code('B'), { rev: b.rev, code: six })).rejects.toThrow(); await expect(w.svc.confirm(w.code('B'), { rev: a.rev, code: six })).rejects.toThrow('vừa được cập nhật');
    const shown = JSON.stringify(a); for (const no of ['tenantId', '"A"', '3125550111', 'owner-a@', 'u1']) expect(shown).not.toContain(no);
    await expect(w.svc.view('x'.repeat(16))).rejects.toThrow('không còn hiệu lực');
  });
});

describe('rt755 the owner\'s yes', () => {
  it('goes to the owner\'s own number, works once, and is credited to the employee who called', async () => {
    const w = world(); const r = await w.svc.call(w.u1, 'A', call); expect(r.asks).toEqual(['media']); expect(r.mailed).toBe(true); expect(w.out[0]).toMatchObject({ way: 'email', to: 'owner-a@x.test' });
    const v: any = await w.svc.view(w.code('A')); const sent = await w.svc.sendCode(w.code('A'), { rev: v.rev }); expect(sent).toEqual({ ok: true, via: 'sms', to: '•••• 0111' }); expect(w.out[w.out.length - 1].to).toBe('+13125550111');
    const six = w.six(); expect(JSON.stringify(w.rows.rolloutShop) + JSON.stringify(w.rows.rolloutEvent) + JSON.stringify(w.logs)).not.toContain(six);
    await expect(w.svc.confirm(w.code('A'), { rev: v.rev, code: six === '000000' ? '111111' : '000000' })).rejects.toThrow('chưa đúng'); await w.svc.confirm(w.code('A'), { rev: v.rev, code: six });
    await expect(w.svc.confirm(w.code('A'), { rev: v.rev, code: six })).rejects.toThrow();
    const b = await w.svc.board(w.boss); expect(b.shops.find((s) => s.id === 'A')!.media).toBe('done'); expect(b.totals.media.done).toBe(1); expect(b.staff.find((p) => p.id === 'u1')).toMatchObject({ contacted: 1, confirmed: 1, done: 0, total: 1 }); expect(b.staff.find((p) => p.id === 'u2')).toMatchObject({ contacted: 0, confirmed: 0 }); expect(b.texts).toBe(1);
  });
  it('five wrong guesses burn the code', async () => {
    const w = world(); await w.svc.call(w.u1, 'A', call); const v: any = await w.svc.view(w.code('A')); await w.svc.sendCode(w.code('A'), { rev: v.rev }); const six = w.six(); const bad = six === '123123' ? '321321' : '123123';
    for (let i = 0; i < 5; i += 1) await expect(w.svc.confirm(w.code('A'), { rev: v.rev, code: bad })).rejects.toThrow('chưa đúng'); await expect(w.svc.confirm(w.code('A'), { rev: v.rev, code: six })).rejects.toThrow('quá nhiều lần'); expect(w.rows.rolloutEvent.some((e) => e.kind === 'confirm')).toBe(false);
  });
  it('one shop cannot be sent codes without end, delivered or not', async () => {
    const w = world(); await w.svc.call(w.u1, 'A', call); const v: any = await w.svc.view(w.code('A')); w.sms.ok = false; w.rows.rolloutShop[0].email = null;
    let n = 0; for (let i = 0; i < 9; i += 1) { await w.svc.sendCode(w.code('A'), { rev: v.rev }).then(() => undefined, () => undefined); w.rows.rolloutEvent.filter((e) => e.kind === 'code').forEach((e, k) => { e.createdAt = new Date(Date.now() - 60_000 * (k + 1)); }); n = w.out.filter((x) => x.way === 'sms').length; }
    expect(n).toBe(CODES_HOUR);
  });
  it('falls back to email when the text fails, and in Vietnam uses email', async () => {
    const w = world(); await w.svc.call(w.u1, 'A', call); const v: any = await w.svc.view(w.code('A')); w.sms.ok = false; expect(await w.svc.sendCode(w.code('A'), { rev: v.rev })).toMatchObject({ via: 'email', to: 'o•••@x.test' }); await w.svc.confirm(w.code('A'), { rev: v.rev, code: w.six() });
    await w.svc.call(w.u1, 'V', call); const vn: any = await w.svc.view(w.code('V')); expect(vn.to.sms).toBeNull(); expect(await w.svc.sendCode(w.code('V'), { rev: vn.rev })).toMatchObject({ via: 'email' });
  });
  it('what changed after the code was sent has to be read again', async () => {
    const w = world(); await w.svc.call(w.u1, 'A', call); const v: any = await w.svc.view(w.code('A')); await w.svc.sendCode(w.code('A'), { rev: v.rev }); const six = w.six(); await w.svc.call(w.u1, 'A', { ...call, note: 'Nội dung khác' });
    await expect(w.svc.confirm(w.code('A'), { rev: v.rev, code: six })).rejects.toThrow('vừa được cập nhật'); const now: any = await w.svc.view(w.code('A')); await expect(w.svc.confirm(w.code('A'), { rev: now.rev, code: six })).rejects.toThrow('chưa đúng');
  });
});

describe('rt757 managing from a support account', () => {
  it('a full-level account sees the whole team and hands out shops; the checks on fraud stay a Super Admin\'s', async () => {
    const w = world(); await w.svc.call(w.u1, 'A', call); await w.svc.deny(w.code('A')); await w.svc.setOwner(w.u1, 'A', { phone: '3125559999' });
    const b = await w.svc.board(w.lead); expect([b.boss, b.shops.length]).toEqual([false, 3]); expect((await w.svc.mine(w.lead)).lead).toBe(true); expect((await w.svc.mine(w.u1)).lead).toBe(false);
    await w.svc.assign(w.lead, 'A', 'u2'); expect((await w.svc.board(w.boss)).todo.denied).toHaveLength(1); // moving the shop does not wipe the trace
    for (const f of [() => w.svc.decideOwner(w.lead, 'A', true), () => w.svc.settle(w.lead, 'A'), () => w.svc.setTarget(w.lead, 3)]) await expect(f()).rejects.toThrow('quản lý'); expect((await w.svc.setOwner(w.lead, 'A', { phone: '3125559998' })).waits).toBe(true);
    await w.svc.assign(w.boss, 'A', 'u1'); expect((await w.svc.board(w.boss)).todo.denied).toEqual([]);
  });
});

describe('rt756 sharing the shops out', () => {
  it('only among the people ticked, and never a shop somebody already has', async () => {
    const w = world(); await w.svc.mine(w.u1); await w.svc.assign(w.boss, 'B', 'u2'); expect(await w.svc.spreadAll(w.boss, ['u1'])).toEqual({ ok: true, shops: 2 });
    const b = await w.svc.board(w.boss); expect(Object.fromEntries(b.shops.map((s) => [s.id, s.assigneeId]))).toEqual({ A: 'u1', B: 'u2', V: 'u1' }); await expect(w.svc.spreadAll(w.boss, ['nobody'])).rejects.toThrow('ít nhất một');
  });
});

describe('rt755 a report nobody can back up', () => {
  it('"nobody called me" is not counted for the employee and lands on the boss\'s list until it is dealt with', async () => {
    const w = world(); await w.svc.call(w.u1, 'A', call); await w.svc.deny(w.code('A')); let b = await w.svc.board(w.boss);
    expect(b.todo.denied).toMatchObject([{ id: 'A', by: 'Thảo' }]); expect(b.staff.find((p) => p.id === 'u1')).toMatchObject({ contacted: 0, denied: 1 }); expect(b.shops.find((s) => s.id === 'A')!.all).toBe('none');
    await w.svc.assign(w.boss, 'A', 'u2'); b = await w.svc.board(w.boss); expect(b.todo.denied).toEqual([]); expect((await w.svc.mine(w.u2)).shops.map((s) => s.id)).toContain('A'); expect(w.logs.some((l) => l.action === 'rollout.denied' && l.tenantId === 'A')).toBe(true);
  });
  it('an employee cannot point the codes at a number of their own', async () => {
    const w = world(); await w.svc.call(w.u1, 'A', call); w.rows.user.find((u) => u.id === 'u1').phone = '3125557777'; expect(await w.svc.setOwner(w.u1, 'A', { phone: '312-555-7777' })).toEqual({ ok: true, waits: true });
    const v: any = await w.svc.view(w.code('A')); await w.svc.sendCode(w.code('A'), { rev: v.rev }); expect(w.out[w.out.length - 1].to).toBe('+13125550111');
    expect((await w.svc.board(w.boss)).todo.asks).toMatchObject([{ id: 'A', by: 'Thảo', staff: 'Thảo' }]); await w.svc.decideOwner(w.boss, 'A', false); expect((await w.svc.one(w.u1, 'A')).owner).toMatchObject({ phone: '3125550111', ask: null });
    // the shop's own settings changed by a support session do not move it either
    w.rows.tenant[0].contactPhone = '3125557777'; w.rows.user.find((u) => u.id === 'oA').phone = '3125557777'; expect((await w.svc.one(w.boss, 'A')).owner.phone).toBe('3125550111');
  });
  it('a code already sent dies when the boss changes the number', async () => {
    const w = world(); await w.svc.call(w.u1, 'A', call); const v: any = await w.svc.view(w.code('A')); await w.svc.sendCode(w.code('A'), { rev: v.rev }); const six = w.six(); await w.svc.setOwner(w.boss, 'A', { phone: '3125558888' }); await expect(w.svc.confirm(w.code('A'), { rev: v.rev, code: six })).rejects.toThrow('hết hạn');
  });
  it('programs cannot be reported before they were sent to the shop', async () => { const w = world(); await expect(w.svc.call(w.u1, 'A', { result: 'talk', programs: 'run' })).rejects.toThrow('chưa được gửi chương trình'); });
});

describe('rt755 the code text is Lumio\'s own', () => {
  const sid = (n: string) => `A${'C'}${n.repeat(32)}`; const mine = { accountSid: sid('a'), authToken: 't', fromNumber: '+18005550100' }; const theirs = { ...mine, accountSid: sid('b') };
  const make = () => { const row = jest.fn(); const prisma: any = { tenant: { findUnique: async () => ({ timezone: 'America/Chicago', market: 'US' }) }, notification: { create: row }, setting: { findFirst: async () => null, findMany: async () => [1, 2, 3].map((n) => ({ tenantId: `t${n}`, value: { twilio: { accountSid: mine.accountSid } } })).concat([{ tenantId: 'A', value: { twilio: { accountSid: theirs.accountSid } } }]) } }; return { row, svc: new NotificationsService(prisma) }; };
  const real = global.fetch; afterEach(() => { global.fetch = real; });
  it('goes out on Lumio\'s account only, to countries Lumio texts, and leaves no row a shop\'s log could show', async () => {
    const f = jest.fn(async () => ({ ok: true, json: async () => ({ sid: 'x' }) })); global.fetch = f as never; const { svc, row } = make(); const send = (recipient: string, twilio: any) => svc.sendLumioSms({ tenantId: 'A', recipient, body: codeText('123456'), twilio });
    expect((await send('312 555 0111', theirs)).success).toBe(false); expect((await send('+84912345678', mine)).success).toBe(false); expect(f).not.toHaveBeenCalled();
    expect((await send('312 555 0111', mine)).success).toBe(true); expect(f).toHaveBeenCalledTimes(1); expect(row).not.toHaveBeenCalled();
  });
});

describe('rt759 the steps after the owner\'s yes', () => {
  const yes = (h: number, items: string[], ref = 'x') => ev('confirm', h, { refId: ref, data: { items } });
  const tick = (h: number, step: string, x: Partial<Ev> = {}) => ev('step', h, { result: 'done', data: { step }, userId: 'u1', byName: 'Thảo', note: 'đã làm', ...x });
  const work = (l: Ev[]) => readWork(l, readShop(l)); const state = (l: Ev[]) => Object.fromEntries(work(l).steps.map((s) => [s.key, s.state]));
  it('nothing opens before the yes, and a yes to one part opens that part only', () => {
    const c = talk(9); expect(new Set(Object.values(state([c])))).toEqual(new Set(['lock'])); expect(work([c]).all).toBe('wait');
    const s = state([c, yes(8, ['media'])]); expect([s.guide, s.files, s.setup, s.hand]).toEqual(['next', 'lock', 'lock', 'lock']); expect(work([c, yes(8, ['media'])])).toMatchObject({ all: 'doing', media: 'doing', programs: 'wait', done: 1, total: 11 });
  });
  it('goes one step at a time, and the hand-over comes last', () => {
    const l = [talk(99), yes(98, ['media', 'programs']), ...['guide', 'files', 'sort', 'posts'].map((k, i) => tick(50 - i, k))]; expect(work(l)).toMatchObject({ media: 'finish', programs: 'doing', all: 'doing', done: 6 }); expect(state(l).hand).toBe('lock');
    l.push(...['setup', 'switch', 'teach', 'tell'].map((k, i) => tick(40 - i, k))); expect(state(l).hand).toBe('next'); l.push(tick(1, 'hand')); expect(work(l)).toMatchObject({ all: 'finish', done: 11, total: 11 });
  });
  it('a part the shop does not take leaves the list, until the owner agrees to it after all', () => {
    const off = ev('skip', 7, { result: 'on', data: { item: 'programs' }, userId: 'boss' }); const l = [talk(9), yes(8, ['media']), off]; expect(work(l)).toMatchObject({ total: 7, skip: ['programs'] }); expect(work([...l, yes(1, ['programs'])])).toMatchObject({ total: 11, skip: [] });
    expect(work([...l, ...['guide', 'files', 'sort', 'posts', 'hand'].map((k, i) => tick(5 - i, k))]).all).toBe('finish');
  });
  it('stuck shows until the step is done', () => { const l = [talk(9), yes(8, ['media']), ev('step', 7, { result: 'stuck', data: { step: 'guide' }, note: 'Khách đổi số', userId: 'u1' })]; expect(work(l).stuck).toMatchObject({ step: 'guide', note: 'Khách đổi số' }); expect(work([...l, tick(6, 'guide')]).stuck).toBeNull(); });
  it('a day: un-ticked work and denied calls do not count, ticking twice is one step', () => {
    const c = talk(9); const from = at(20); const to = new Date(Date.now() + 1000); const l = [c, yes(8, ['media']), tick(7, 'guide'), ev('step', 6, { result: 'undo', data: { step: 'guide' }, userId: 'u1' })]; expect(workOf(l, 'u1', from, to)).toMatchObject({ worked: 1, calls: 1, steps: 0, jobs: 1 });
    expect(workOf([...l, tick(5, 'guide')], 'u1', from, to)).toMatchObject({ steps: 1, jobs: 2, last: at(5) }); expect(workOf([c, ev('denied', 1, { refId: c.id })], 'u1', from, to)).toMatchObject({ worked: 0, jobs: 0, first: null }); expect(workOf(l, 'u2', from, to).jobs).toBe(0);
  });
});

describe('rt759 ticking a step', () => {
  const agreed = async (w: ReturnType<typeof world>, id = 'A', u = w.u1) => { await w.svc.call(u, id, call); const v: any = await w.svc.view(w.code(id)); await w.svc.sendCode(w.code(id), { rev: v.rev }); await w.svc.confirm(w.code(id), { rev: v.rev, code: w.six() }); };
  const did = (step: string, note = 'Đã gửi qua Zalo') => ({ step, act: 'done', note });
  it('is refused before the owner\'s yes, without a note, and out of turn', async () => {
    const w = world(); await w.svc.call(w.u1, 'A', call); await expect(w.svc.step(w.u1, 'A', did('guide'))).rejects.toThrow('chưa xác nhận'); await agreed(w);
    await expect(w.svc.step(w.u1, 'A', did('guide', ''))).rejects.toThrow('đã làm gì'); await expect(w.svc.step(w.u1, 'A', did('sort'))).rejects.toThrow('bước trước'); await expect(w.svc.step(w.u1, 'A', did('setup'))).rejects.toThrow('chưa xác nhận'); await expect(w.svc.step(w.u1, 'A', { step: 'guide', act: 'stuck' })).rejects.toThrow('vướng gì'); await expect(w.svc.step(w.u1, 'A', did('nope'))).rejects.toThrow('Không tìm thấy');
    await w.svc.step(w.u1, 'A', did('guide')); await expect(w.svc.step(w.u1, 'A', did('guide'))).rejects.toThrow('đã xong rồi');
  });
  it('"the photos are in" needs photos in that shop\'s own store; another shop\'s do not count', async () => {
    const w = world(); await agreed(w); await w.svc.step(w.u1, 'A', did('guide')); w.rows.autopilotAsset.push({ id: 'f', tenantId: 'B', status: 'ready', purgedAt: null, createdAt: new Date(Date.now() + 1000) });
    await expect(w.svc.step(w.u1, 'A', did('files'))).rejects.toThrow('chưa có file nào'); w.rows.autopilotAsset.push({ id: 'g', tenantId: 'A', status: 'new', purgedAt: null, createdAt: new Date(Date.now() + 1000) }); await w.svc.step(w.u1, 'A', { step: 'files', act: 'done' });
    await w.svc.step(w.u1, 'A', did('sort')); await expect(w.svc.step(w.u1, 'A', did('posts'))).rejects.toThrow('chưa có bài'); expect(w.logs.some((l) => l.action === 'rollout.step_done' && l.tenantId === 'A' && l.userId === 'u1')).toBe(true);
  });
  it('another team\'s shop cannot be ticked or read, a salon login gets nothing, and nobody un-ticks a colleague\'s step', async () => {
    const w = world(); await agreed(w, 'B', w.u2); await expect(w.svc.step(w.u1, 'B', did('guide'))).rejects.toThrow('Không tìm thấy tiệm'); await expect(w.svc.step(w.owner, 'A', did('guide'))).rejects.toThrow('đội Lumio'); await expect(w.svc.skip(w.u2, 'B', { item: 'programs', on: true })).rejects.toThrow('quản lý');
    await w.svc.step(w.u2, 'B', did('guide')); w.rows.rolloutShop.find((r) => r.tenantId === 'B').assigneeId = 'u1'; await expect(w.svc.step(w.u1, 'B', { step: 'guide', act: 'undo' })).rejects.toThrow('Chỉ người đã'); await w.svc.step(w.lead, 'B', { step: 'guide', act: 'undo' }); expect((await w.svc.mine(w.u1)).log.some((e) => e.by === 'Huy')).toBe(false);
  });
  it('the lead sees who worked that day, seven days back, what is stuck and every line written', async () => {
    const w = world(); await agreed(w); await w.svc.step(w.u1, 'A', did('guide')); await w.svc.step(w.u1, 'A', { step: 'files', act: 'stuck', note: 'Khách chưa rảnh' }); const b = await w.svc.board(w.lead);
    const p = b.staff.find((x) => x.id === 'u1')!; expect(p.work).toMatchObject({ worked: 1, calls: 1, steps: 1, jobs: 3 }); expect(p.week).toEqual([0, 0, 0, 0, 0, 0, 3]); expect(b.staff.find((x) => x.id === 'u2')!.week).toEqual([0, 0, 0, 0, 0, 0, 0]); expect(b.week[6]).toBe(b.today); expect(b.staff.some((x) => x.id === 'lead')).toBe(false);
    expect(b.todo.stuck).toMatchObject([{ id: 'A', note: 'Khách chưa rảnh' }]); expect(b.log).toHaveLength(3); expect(b.stages.all.doing).toBe(1); expect(b.shops.find((s) => s.id === 'A')).toMatchObject({ stage: 'doing', did: 2, of: 11, stuck: { note: 'Khách chưa rảnh' } });
    await w.svc.skip(w.lead, 'A', { item: 'programs', on: true }); expect((await w.svc.board(w.lead)).shops.find((s) => s.id === 'A')!.of).toBe(7); await expect(w.svc.skip(w.lead, 'A', { item: 'media', on: true })).rejects.toThrow('đã xác nhận');
  });
});
