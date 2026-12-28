import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { autoRows, autoConfig, blockers, buildPlays, changedSince, cleanAnswer, cleanPlays, clientView, guessFrom, lockedPlays, menuTrade, playGroup, tradeShown, tradeState, withUsual, type PlaysConfig } from './program-plays';
import { ProgramPlaysService } from './program-plays.service';
import { programsWaiting } from '../growth/today-board.service';
import { linkFor } from '../support/team-notices';

const TRADES = ['NAIL', 'HAIR', 'LASH', 'SPA', 'MASSAGE', 'RESTAURANT', 'FAST_FOOD', 'CAFE', 'DENTAL'];
const main = (cents: number, min = 60) => ({ name: 'Main', cents, min });
const cfg = (trade: string, cur: string, nums: object = {}): PlaysConfig => cleanPlays({ board: false, ready: true, nums: { main: cur === 'VND' ? main(400_000) : main(8000), side: cur === 'VND' ? main(trade === 'NAIL' ? 120_000 : 300_000) : main(trade === 'NAIL' ? 2500 : 7500), ...nums } }, trade, cur);
const plays = (trade: string, cur = 'USD', nums: object = {}) => buildPlays(trade, cur, cfg(trade, cur, nums).nums);

describe('rt712 the two kinds of programs', () => {
  it('every trade has one main play of each kind; other trades have no set', () => {
    for (const t of TRADES) {
      const p = plays(t);
      expect([t, p.filter((x) => x.kind === 'main').map((x) => x.type)]).toEqual([t, [1, 2]]);
      expect(new Set(p.map((x) => x.key)).size).toBe(p.length);
      expect(p.every((x) => x.tasks.length > 0 && x.say && x.why && x.worst && x.rules)).toBe(true);
    }
    expect(playGroup('GARDEN')).toBeNull(); // rt732: services and real estate have the board only
    for (const t of ['SERVICE', 'REAL_ESTATE']) { expect(buildPlays(t, 'USD', cfg(t, 'USD').nums)).toEqual([]); expect(cleanPlays({ board: false }, t, 'USD').board).toBe(true); }
  });

  it('works the numbers out from the shop\'s own price and split (the approved nail example)', () => {
    const p = plays('NAIL', 'USD', { main: main(7500, 75), pct: 60, gift: 1500 });
    expect(p.find((x) => x.key === 'try')!.worst).toContain('$9 ');
    expect(p.find((x) => x.key === 'wait')!.worst).toContain('thu $60, trả thợ $45, còn $15');
    expect(p.find((x) => x.key === 'group')!.worst).toContain('thu $270, trả thợ $180, còn $90');
    const lash = buildPlays('LASH', 'USD', cfg('LASH', 'USD', { side: main(7500), pct: 50, gift: 1500 }).nums);
    expect(lash.find((x) => x.key === 'fill')!.worst).toContain('thu $60, trả thợ $37.50, còn $22.50');
  });

  it('a second visit that loses money stops the send', () => {
    const c = cfg('NAIL', 'USD', { main: main(3000), pct: 60, gift: 1500 });
    expect(blockers('NAIL', 'USD', c).join(' ')).toMatch(/đang lỗ/);
    expect(blockers('NAIL', 'USD', cfg('NAIL', 'USD'))).toEqual([]);
  });

  it('no price chosen, nothing goes out; a clinic needs none', () => {
    expect(blockers('NAIL', 'USD', cleanPlays({ board: false }, 'NAIL', 'USD'))[0]).toMatch(/Chọn giá/);
    expect(blockers('DENTAL', 'USD', cleanPlays({}, 'DENTAL', 'USD'))).toEqual([]);
  });

  it('what clients read is English outside Vietnam and Vietnamese with đồng in Vietnam', () => {
    const vi = /[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i;
    for (const t of TRADES) {
      for (const x of plays(t)) expect([t, x.key, vi.test(`${x.head} ${x.big} ${x.sub} ${x.cta}`)]).toEqual([t, x.key, false]);
      for (const x of plays(t, 'VND')) { expect([t, x.key, vi.test(x.head)]).toEqual([t, x.key, true]); expect(JSON.stringify(x)).not.toContain('$'); }
    }
  });

  it('a clinic has no gift, no gift card, no birthday, no referral; nobody trades a gift for a review', () => {
    expect(plays('DENTAL').map((x) => x.key)).toEqual(['now', 'duo', 'fix', 'try', 'plan', 'family']);
    expect(autoRows('DENTAL', {}).map((r) => r.key)).not.toEqual(expect.arrayContaining(['birthday']));
    expect(autoRows('DENTAL', {}).some((r) => ['referral', 'points', 'giftshop', 'birthday'].includes(r.key))).toBe(false);
    for (const t of TRADES) for (const cur of ['USD', 'VND']) expect(blockers(t, cur, { ...cfg(t, cur) }).filter((b) => /hứa|đánh giá/.test(b))).toEqual([]);
  });

  it('a promise of results or a gift for a review, typed by the team, cannot go out', () => {
    const c = (sub: string) => ({ ...cfg('NAIL', 'USD'), text: { try: { sub } } });
    expect(blockers('NAIL', 'USD', c('Đảm bảo 30 khách mới mỗi tháng')).join()).toMatch(/hứa/);
    expect(blockers('NAIL', 'USD', c('Leave a review, get a free gift')).join()).toMatch(/Google cấm/);
  });

  it('nail words never reach another trade', () => {
    for (const t of TRADES.filter((x) => x !== 'NAIL')) expect(JSON.stringify([plays(t), plays(t, 'VND')])).not.toMatch(/\bnails?\b|móng|ngón/i);
  });

  it('keeps what the owner agreed to: a changed price needs a new yes', () => {
    const c = cfg('NAIL', 'USD'); const p = buildPlays('NAIL', 'USD', c.nums);
    const a = cleanAnswer(p, { choice: 'yes', name: 'Chị Hoa', first: 'try', keep: 'wait', card: true, auto: true }, new Date('2026-12-28T03:00:00Z'));
    if (!('yes' in a)) throw new Error('yes');
    expect(changedSince(p, a.yes)).toEqual([]);
    expect(changedSince(buildPlays('NAIL', 'USD', { ...c.nums, gift: 1000 }), a.yes)).toEqual(['wait']);
    expect(() => cleanAnswer(p, { choice: 'yes', name: 'Hoa', first: 'wait', keep: 'wait' }, new Date())).toThrow(/khách mới/);
    expect(() => cleanAnswer(p, { choice: 'yes', name: '', first: 'try', keep: 'wait' }, new Date())).toThrow(/tên/);
  });

  it('guesses the price from the shop\'s own menu', () => {
    const g = guessFrom('LASH', [{ name: 'Lash refill', cents: 6000, min: 60 }, { name: 'Classic full set', cents: 11000, min: 120 }]);
    expect([g.main?.name, g.side?.name]).toEqual(['Classic full set', 'Lash refill']);
    expect(guessFrom('NAIL', []).main).toBeNull();
  });

  it('what cannot run yet is told to the team and never to the client', () => {
    expect(lockedPlays('NAIL')).toHaveLength(2);
    const c = { ...cfg('NAIL', 'USD'), sent: true };
    const v = clientView('NAIL', 'USD', c, autoRows('NAIL', { rebook: true }), null, '2026-12-28')!;
    expect(JSON.stringify(v)).not.toMatch(/Thành viên tháng|"say"|"tasks"|\/salon\//);
    expect(v.auto.find((a) => a.when === 'Đến kỳ làm lại')?.on).toBe(true);
    expect(clientView('NAIL', 'USD', { ...c, sent: false }, [], null, '2026-12-28')).toBeNull();
  });
});

describe('rt713 clients in the first 7 days', () => {
  it('every trade has three, quickest first, with their own cost and setup', () => {
    for (const t of TRADES) for (const cur of ['USD', 'VND']) {
      const r = plays(t, cur).filter((p) => p.kind === 'rush');
      expect([t, r.map((p) => p.key), r.map((p) => p.when)]).toEqual([t, ['now', 'duo', 'fix'], ['Ngay hôm nay', 'Trong 3 ngày', 'Trong 7 ngày']]);
      expect(r.every((p) => p.tasks.length > 1 && p.worst && p.rules && new Set(p.tasks.map((x) => x.key)).size === p.tasks.length)).toBe(true);
      expect(r.every((p) => p.head.length <= 70 && p.title.length <= 80 && p.rules.length <= 320)).toBe(true);
    }
  });
  it('the approved nail numbers: a free manicure for the friend still pays both technicians', () => {
    const p = plays('NAIL', 'USD', { main: main(7500, 75), side: main(2500, 30), pct: 60, ads: 2000 });
    expect(p.find((x) => x.key === 'duo')!.worst).toContain('thu $75, trả thợ $60, còn $15');
    expect(p.find((x) => x.key === 'fix')!.worst).toContain('thu $10, trả thợ $6, còn $4');
    expect(p.find((x) => x.key === 'now')!.worst).toContain('tối đa $20 một ngày, 7 ngày là $140. Khoảng 5 khách là đủ bù');
  });
  it('a gift that costs more than the visit brings cannot go out; no ads means no ads sentence and no ads task', () => {
    expect(blockers('NAIL', 'USD', cfg('NAIL', 'USD', { side: main(7000) })).join()).toMatch(/rủ bạn đang lỗ/);
    const now = plays('HAIR').find((x) => x.key === 'now')!; // rt715: nobody has agreed to an ad yet, so none is the start
    expect([now.worst.includes('Chưa tính quảng cáo trả tiền'), now.tasks.some((x) => x.key === 'ads')]).toEqual([true, false]);
  });
  it('a clinic\'s three give nothing away and promise nothing', () => {
    const r = plays('DENTAL').filter((p) => p.kind === 'rush');
    expect(JSON.stringify(r.map((p) => [p.title, p.head, p.sub, p.rules]))).not.toMatch(/miễn phí|\bfree\b|half price|\boff\b|tặng/i);
  });
  it('the owner takes the 7 days or leaves them; type 1 is never one of the three', () => {
    const p = plays('NAIL'); const say = (o: object) => { const a = cleanAnswer(p, { choice: 'yes', name: 'Chị Hoa', first: 'try', keep: 'wait', ...o }, new Date()); return 'yes' in a ? a.yes.rush : null; };
    expect(say({ rush: true })).toEqual(['now', 'duo', 'fix']);
    expect(say({})).toEqual([]);
    expect(() => cleanAnswer(p, { choice: 'yes', name: 'Chị Hoa', first: 'now', keep: 'wait' }, new Date())).toThrow(/khách mới/);
    expect(cleanPlays({ group: 'NAIL', decision: { at: 'x', rush: ['now', 'x', 'card'], terms: {} } }, 'NAIL', 'USD').decision!.rush).toEqual(['now']);
  });
  it('during those 7 days the offer for new clients is not called late', () => {
    const d = { rush: ['now'], first: 'try', keep: 'wait', card: false, by: 'Hoa', at: '2026-12-28T00:00:00Z' }; const today = new Date().toISOString().slice(0, 10);
    expect(programsWaiting({ sent: true, decision: d, run: { now: { from: today, to: null }, wait: { from: today, to: null } } })).toBeNull();
    expect(programsWaiting({ sent: true, decision: d, run: { now: { from: '2026-01-01', to: null }, wait: { from: today, to: null } } })?.kind).toBe('agreed');
    expect(programsWaiting({ sent: true, decision: d, run: { wait: { from: today, to: null } } })?.kind).toBe('agreed');
  });
});

describe('rt712 one polite voice', () => {
  it('no slang, no "máy", no dish-counter word for a program — in every trade and both markets', () => {
    // CEO 28/12: "sửa lại cho đúng văn phong". "món" stays only where food is meant.
    const slang = /khỏi|giùm|không ưng|dặn quầy|tệ nhất|khách lạ|\bhay bỏ\b|(?<!điện thoại.*)\bmáy\b/i;
    for (const t of TRADES) for (const cur of ['USD', 'VND']) {
      const v = clientView(t, cur, { ...cfg(t, cur), sent: true }, autoRows(t, {}), null, '2026-12-28')!;
      const all = [v.advice, ...plays(t, cur).flatMap((p) => [p.title, p.head, p.sub, p.why, p.worst, p.rules, p.say, ...p.tasks.map((x) => x.text)]), ...v.auto.flatMap((a) => [a.when, a.does])];
      expect([t, all.filter((x) => slang.test(x))]).toEqual([t, []]);
      if (!['RESTAURANT', 'FAST_FOOD', 'CAFE'].includes(t)) expect([t, all.filter((x) => /(^|\s)món(\s|$)/i.test(x) && !/món quà/i.test(x))]).toEqual([t, []]);
      if (t === 'DENTAL') expect(all.filter((x) => /(^|\s)(tiệm|thợ)(\s|$)/i.test(x))).toEqual([]);
      if (['RESTAURANT', 'FAST_FOOD', 'CAFE'].includes(t)) expect([t, all.filter((x) => /(^|\s)(tiệm|thợ)(\s|$)/i.test(x))]).toEqual([t, []]);
    }
  });
});

describe('rt712 one link, one trade', () => {
  const HAIR = ['Women haircut', 'Root touch up', 'Balayage', 'Blowout'];
  it('the menu says what the shop is', () => {
    expect(menuTrade(HAIR)).toBe('HAIR');
    expect(menuTrade(['Classic full set lashes', 'Lash fill 2 weeks', 'Brow lamination'])).toBe('LASH');
    expect(menuTrade(['Gel manicure', 'Dip powder', 'Spa pedicure', 'Eyelash full set'])).toBe('NAIL');
    expect(menuTrade(['Haircut', 'Gel manicure', 'Facial', 'Lash fill'])).toBeNull();
    expect(menuTrade([])).toBeNull();
  });
  it('sure only when somebody chose it and the menu does not disagree, or a person confirmed', () => {
    expect(tradeState('NAIL', false, [], null).sure).toBe(false);
    expect(tradeState('NAIL', true, HAIR, null)).toMatchObject({ sure: false, menuSays: 'HAIR' });
    expect(tradeState('NAIL', true, HAIR, 'NAIL')).toMatchObject({ sure: true, menuSays: null });
    expect(tradeState('MASSAGE', true, ['Facial', 'Body scrub', 'Spa day'], null).sure).toBe(true);
    expect(tradeState('SERVICE', false, [], null).options.map((o) => o.key)).toEqual(['DENTAL', 'SERVICE']);
  });
  it('the link names the shop\'s own trade and holds that one set only', () => {
    const own: Record<string, RegExp> = { NAIL: /móng|ngón/, HAIR: /màu trên một lọn|nhuộm/, LASH: /nối mi/, DENTAL: /nha sĩ/ };
    for (const t of TRADES) {
      const v = clientView(t, 'USD', { ...cfg(t, 'USD'), sent: true }, autoRows(t, {}), null, '2026-12-28')!;
      expect(v.advice.length).toBeGreaterThan(40);
      for (const [k, re] of Object.entries(own)) if (k !== t) expect([t, k, re.test(JSON.stringify(v))]).toEqual([t, k, false]);
    }
  });
});

/** rt722: a nail shop still on the set it agreed to before the board. The board has its own spec. */
const OLDER = () => ({ group: 'NAIL', board: false });
describe('rt712 service', () => {
  const store = new Map<string, any>(); const audits: any[] = []; const alerts: any[] = [];
  const k = (w: any) => `${w.tenantId_key.tenantId}:${w.tenantId_key.key}`;
  const prisma: any = {
    tenant: { update: async () => ({}), findUnique: async ({ where }: any) => ({ name: where.id, timezone: 'America/Chicago', market: where.id === 'vn' ? 'VN' : 'US', businessType: 'SALON' }) },
    setting: {
      findUnique: async ({ where }: any) => (store.has(k(where)) ? { value: store.get(k(where)) } : null),
      findMany: async ({ where }: any) => [...store].filter(([key]) => where.key.in.some((x: string) => key === `${where.tenantId}:${x}`)).map(([key, value]) => ({ key: key.split(':')[1], value })),
      upsert: async ({ where, create }: any) => { store.set(k(where), create.value); },
      updateMany: async ({ where, data }: any) => { store.set(`${where.tenantId}:${where.key}`, data.value); },
    },
    service: { findMany: async ({ where }: any) => (where.tenantId === 'a' ? [{ name: 'Gel X full set', priceCents: 7000, durationMinutes: 75 }, { name: 'Classic manicure', priceCents: 2500, durationMinutes: 30 }] : []), findFirst: async () => null }, menuItem: { findMany: async () => [], findFirst: async () => null },
    autopilotAsset: { findFirst: async ({ where }: any) => ({ url: `https://cdn.test/${where.tenantId}.jpg` }) },
    auditLog: { create: async ({ data }: any) => { audits.push(data); } },
    $executeRaw: async () => 1,
    $transaction: async (fn: any) => fn(prisma),
  };
  const svc = new ProgramPlaysService(prisma, { alertTeam: async (...a: any[]) => { alerts.push(a); } } as any);
  const team = (tenantId: string): any => ({ userId: 'u1', email: 'team@lumio', role: UserRole.SALON_ADMIN, tenantId, supportSession: { level: 'full' } });
  const owner = (tenantId: string): any => ({ userId: 'o1', role: UserRole.SALON_ADMIN, tenantId });
  const yes = { choice: 'yes', name: 'Chị Hoa', first: 'try', keep: 'wait', card: false, auto: true };
  beforeEach(() => { store.clear(); audits.length = 0; alerts.length = 0; for (const t of ['a', 'b']) store.set(`${t}:industry`, { key: 'NAIL' }); store.set('a:client_plays', OLDER()); });
  const ready = async (t: string) => { await svc.save(team(t), { nums: { ...((await svc.getForUser(team(t))) as any).nums, main: { name: 'Set', cents: 7000, min: 75 }, side: { name: 'Side', cents: 2500, min: 45 } } }); await svc.send(team(t), true); };

  it('only the Lumio team reads or writes it', async () => {
    await expect(svc.getForUser(owner('a'))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.save(owner('a'), {})).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.tick(owner('a'), {})).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.runPlay({ ...owner('a'), role: UserRole.STAFF }, {})).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('the price comes from the menu; nothing is shown before a person presses, and one press saves and shows (rt734)', async () => {
    const p: any = await svc.getForUser(team('a'));
    expect(p.nums.main).toMatchObject({ name: 'Gel X full set', cents: 7000 });
    expect(await svc.viewForLink('a')).toBeNull(); const kept = store.get('a:client_plays');
    await svc.send(team('a'), true, { nums: { ...p.nums, pct: 55 } }); expect(store.get('a:client_plays')).toMatchObject({ sent: true, ready: true, nums: { pct: 55, main: { cents: 7000 } } }); expect((await svc.viewForLink('a'))!.plays.length).toBeGreaterThan(5);
    if (kept) store.set('a:client_plays', kept); else store.delete('a:client_plays');
  });

  it('save → send → the owner says yes → setup → run; the old table steps aside', async () => {
    store.set('a:client_programs', { enabled: true, rows: [{ name: 'Old' }] });
    const first: any = await svc.getForUser(team('a'));
    await svc.save(team('a'), { nums: first.nums });
    await svc.send(team('a'), true);
    expect(store.get('a:client_programs').enabled).toBe(false);
    await svc.answerFromLink('a', yes);
    let p: any = await svc.getForUser(team('a'));
    expect(p.stage).toBe('setup');
    expect(alerts[0]).toEqual(['a', 'programs', expect.stringContaining('Làm thử một ngón'), 'Chị Hoa']);
    await expect(svc.runPlay(team('a'), { play: 'try', on: true })).rejects.toThrow(/chưa xong/);
    for (const t of p.plays.find((x: any) => x.key === 'try').tasks) await svc.tick(team('a'), { play: 'try', task: t.key, done: true });
    p = await svc.runPlay(team('a'), { play: 'try', on: true });
    expect(p.stage).toBe('running'); expect(p.run.try.day).toBe(1);
    await expect(svc.tick(team('a'), { play: 'group', task: 'group', done: true })).rejects.toThrow(/chưa chốt/);
    expect(audits.map((x) => x.action)).toEqual(expect.arrayContaining(['client_plays.saved', 'client_plays.sent', 'client_plays.agreed', 'client_plays.task_done', 'client_plays.started']));
    expect(audits.every((x) => x.tenantId === 'a')).toBe(true);
  });

  it('one shop never sees or changes another', async () => {
    await svc.save(team('a'), { nums: ((await svc.getForUser(team('a'))) as any).nums }); await svc.send(team('a'), true);
    expect(await svc.viewForLink('b')).toBeNull();
    await expect(svc.answerFromLink('b', yes)).rejects.toThrow(/không còn/);
    await svc.answerFromLink('a', yes);
    expect(((await svc.getForUser(team('b'))) as any).decision).toBeNull();
    expect((await svc.viewForLink('a'))!.photo).toBe('https://cdn.test/a.jpg');
    expect([...store.keys()].filter((x) => x.startsWith('b:'))).toEqual(['b:industry']);
  });

  it('a price changed after the yes asks again and cannot run; "Muốn đổi" keeps the yes', async () => {
    const n = ((await svc.getForUser(team('a'))) as any).nums;
    await svc.save(team('a'), { nums: n }); await svc.send(team('a'), true); await svc.answerFromLink('a', yes);
    await svc.answerFromLink('a', { choice: 'ask', name: 'Chị Hoa', note: 'Quà $10 thôi' });
    let p: any = await svc.getForUser(team('a'));
    expect([p.stage, p.decision.first]).toEqual(['ask', 'try']);
    p = await svc.save(team('a'), { nums: { ...n, gift: 1000 } });
    expect([p.stage, p.ask, p.changed]).toEqual(['sent', null, ['wait']]);
    expect((await svc.viewForLink('a'))!.changed).toBe(true);
    await expect(svc.tick(team('a'), { play: 'wait', task: 'desk', done: true })).rejects.toThrow(/chốt lại/);
  });

  it('a shop that never chose a trade is not sent nail offers: a person says which trade first', async () => {
    store.delete('a:industry');
    expect(((await svc.getForUser(team('a'))) as any).tradeInfo.sure).toBe(false);
    await expect(ready('a')).rejects.toThrow(/Xác nhận ngành/);
    await svc.setTrade(team('a'), 'HAIR');
    expect(store.get('a:industry')).toEqual({ key: 'HAIR' });
    await ready('a');
    const v: any = await svc.viewForLink('a');
    expect([v.group, v.shopKind.vi]).toEqual(['HAIR', 'tiệm tóc']);
    expect(JSON.stringify(v)).not.toMatch(/\bnails?\b|móng|ngón/i);
    expect(audits.map((x) => x.action)).toContain('settings.industry_updated');
    expect(store.get('b:industry')).toEqual({ key: 'NAIL' });
    await expect(svc.setTrade(team('a'), 'RESTAURANT')).rejects.toThrow(/Cài đặt/);
    await expect(svc.setTrade(owner('a'), 'NAIL')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('a shop that changes trade: the old offers, words and yes leave the link at once', async () => {
    await ready('a'); await svc.answerFromLink('a', yes);
    store.set('a:industry', { key: 'LASH' });
    expect(await svc.viewForLink('a')).toBeNull();
    const p: any = await svc.getForUser(team('a'));
    expect([p.group, p.sent, p.decision]).toEqual(['LASH', false, null]);
  });

  it('while the client is looking, a save that would lose money is refused', async () => {
    const n = ((await svc.getForUser(team('a'))) as any).nums;
    await svc.save(team('a'), { nums: n }); await svc.send(team('a'), true);
    await expect(svc.save(team('a'), { nums: { ...n, gift: 5000 } })).rejects.toThrow(/lỗ/);
  });

  describe('rt714 in the place of the old table', () => {
    const old = (t: string) => store.set(`${t}:client_programs`, { enabled: true, rows: [{ name: 'Old' }] });
    it('a client who reads the old table gets the new page by itself, marked as menu prices', async () => {
      old('a'); const v: any = await svc.viewForLink('a');
      expect([v.plays[0].key, v.estimate, v.decision]).toEqual(['now', { pct: 60 }, null]);
      expect(v.plays.find((p: any) => p.key === 'try').sub).toContain('$70');
      expect(((await svc.getForUser(team('a'))) as any).link).toBe('auto');
      expect(store.get('a:client_plays')).toEqual(OLDER());
    });
    it('a table the team never switched on, or took off, shows nothing', async () => {
      expect(await svc.viewForLink('a')).toBeNull();
      old('a'); await svc.send(team('a'), false);
      expect([await svc.viewForLink('a'), store.get('a:client_programs').enabled]).toEqual([null, false]);
    });
    it('rt733 no price in the menu: the program at a usual price that says so and is never kept as the shop\'s own', async () => {
      const mine = store.get('a:client_plays'); old('b'); const v: any = await svc.viewForLink('b'); expect([v.board, v.estimate.usual, v.plays.length > 20]).toEqual([true, '$60', true]);
      const p: any = await svc.getForUser(team('b')); expect([p.link, p.usual, p.nums.main, p.blockers[0]]).toEqual(['auto', true, null, 'Chọn giá “Bộ móng hay bán nhất”.']);
      await svc.answerFromLink('b', { choice: 'yes', name: 'Hoa', picks: v.plays.map((x: any) => x.key) });
      const c = store.get('b:client_plays'); expect([c.sent, c.nums.main, c.decision.picks.length]).toEqual([true, null, v.plays.length]);
      const again: any = await svc.viewForLink('b'); expect([again.changed, again.estimate.usual, again.plays.length]).toEqual([false, '$60', v.plays.length]);
      await expect(svc.switchLine(team('b'), { key: 'soon', on: true })).rejects.toThrow(/nhập giá thật/);
      // the real price moves the numbers: the owner looks again
      const q: any = await svc.getForUser(team('b')); await svc.save(team('b'), { nums: { ...q.nums, main: { name: 'SNS', cents: 7500, min: 60 } } });
      const now: any = await svc.viewForLink('b'); expect([now.changed, now.estimate]).toEqual([true, null]); await expect(svc.switchLine(team('b'), { key: 'soon', on: true })).rejects.toThrow(/đã thay đổi/); expect(store.get('a:client_plays')).toEqual(mine);
    });
    it('rt733 a trade the name or the menu speaks against waits for a person; the old table is not shown meanwhile', async () => {
      const t = (salon: string, names: string[] = [], picked = false) => tradeShown(tradeState('NAIL', picked, names, null), salon);
      expect([t('Fremantle Nail Spa'), t('Fremantle Nail Spa', ['Swedish Massage', 'Hot Stone Massage', 'Deep Tissue Massage']), t('Annie Beauty Room')]).toEqual([true, true, true]);
      expect([t('Visage Salon & Day Spa West'), t('Annie Beauty Room', ['Haircut', 'Root touch up', 'Balayage']), t('Kim Hair Studio')]).toEqual([false, false, false]); expect(t('Kim Hair Studio', [], true)).toBe(true);
      expect(autoConfig('NAIL', 'USD', cleanPlays({ board: false }, 'NAIL', 'USD'), [{ name: 'Gel X full set', cents: 7000, min: 75 }], false).why).toMatch(/xác nhận ngành/); expect(await svc.covers('a')).toBe(true);
    });
    it('rt733 a menu that says it another way is still the shop\'s own price', () => {
      const m = (name: string, cents: number, cat = '') => ({ name, cents, min: 60, cat });
      expect(guessFrom('NAIL', [m('Shellac Pedicure', 5500), m('SNS Natural Nails', 5500)]).main?.name).toBe('SNS Natural Nails'); expect(guessFrom('HAIR', [m('Balayage', 18_000)]).main?.name).toBe('Balayage'); expect(guessFrom('FOOD', [m('Iced tea', 900, 'Drinks'), m('Grilled salmon', 2400, 'Mains')]).main?.name).toBe('Grilled salmon');
      expect(guessFrom('NAIL', [m('Dip removal', 4500), m('Dip pedicure', 6000)]).main).toBeNull();
    });
    it('rt733 every trade has its program with nothing on the menu, and no line is hidden for want of a menu', () => {
      for (const t of ['NAIL', 'HAIR', 'LASH', 'SPA', 'MASSAGE', 'RESTAURANT', 'FAST_FOOD', 'CAFE', 'DENTAL', 'SERVICE', 'REAL_ESTATE']) for (const cur of ['USD', 'VND']) {
        const u = withUsual(cleanPlays(null, t, cur), t, cur); const a = autoConfig(t, cur, u.config, [], true); expect([t, cur, a.why]).toEqual([t, cur, null]);
        const v = clientView(t, cur, a.config!, [], null, '2026-12-28')!; expect([t, cur, v.board, v.plays.length > 10, /\$0(?![.\d])|NaN/.test(JSON.stringify(v.plays))]).toEqual([t, cur, true, true, false]);
      }
    });
    it('a removal, a fill, a kid\'s line or a misread price is never taken for the service itself', () => {
      const m = (name: string, cents: number, min = 60) => ({ name, cents, min });
      const nail = guessFrom('NAIL', [m('Gel X removal', 1500), m('Acrylic fill', 4500), m('Kids manicure', 1500), m('Gel manicure', 4500), m('Acrylic full set', 6500), m('Manicure', 2500), m('Mani & Pedi combo', 6500)]);
      expect([nail.main?.name, nail.side?.name]).toEqual(['Acrylic full set', 'Manicure']);
      expect(guessFrom('NAIL', [m('Gel X removal', 1500), m('Acrylic', 500)]).main).toBeNull();
      expect(guessFrom('NAIL', [{ ...m('Kids Ombre', 5000), cat: 'Full Set' }, { ...m('Ombre', 6500), cat: 'Full Set' }]).main).toEqual(m('Ombre', 6500));
      const lash = guessFrom('LASH', [m('Classic fill', 6500), m('Lash removal', 3000), m('Classic full set', 13000)]);
      expect([lash.main?.name, lash.side?.name]).toEqual(['Classic full set', 'Classic fill']);
      expect(guessFrom('SPA', [m('Massage 30', 5000, 30), m('Massage 60', 8500, 60)]).main?.name).toBe('Massage 60');
      expect(guessFrom('CAFE', [m('Trà sữa', 45_000)], 'VND').main?.name).toBe('Trà sữa');
    });
    it('one price missing hides only the offers that need it', () => {
      for (const [t, name, gone] of [['NAIL', 'Gel X full set', ['duo']], ['HAIR', 'Root touch up color', ['duo', 'fix']]] as const) {
        const a = autoConfig(t, 'USD', cleanPlays({ board: false }, t, 'USD'), [{ name, cents: 9900, min: 90 }], true);
        const v = clientView(t, 'USD', a.config!, [], null, '2026-12-28')!;
        for (const k of gone) expect([t, k, v.plays.some((p) => p.key === k)]).toEqual([t, k, false]);
        expect(JSON.stringify(v.plays)).not.toMatch(/\$0\b/);
        expect(v.plays.some((p) => p.type === 1 && p.kind === 'main') && v.plays.some((p) => p.type === 2)).toBe(true);
      }
    });
    it('the yes keeps the prices on the screen, closes the old table and leaves the other shop alone', async () => {
      old('a'); old('b'); await svc.answerFromLink('a', { ...yes, rush: true });
      const c = store.get('a:client_plays');
      expect([c.sent, c.nums.main.cents, c.decision.rush, store.get('a:client_programs').enabled]).toEqual([true, 7000, ['now', 'duo', 'fix'], false]);
      expect([store.has('b:client_plays'), store.get('b:client_programs').enabled]).toEqual([false, true]);
    });
  });

  it('a save cannot forge the owner\'s yes', async () => {
    const p: any = await svc.save(team('a'), { nums: ((await svc.getForUser(team('a'))) as any).nums, sent: true, decision: { first: 'try', keep: 'wait', at: 'x', terms: {} }, run: { try: { from: '2026-01-01' } } });
    expect([p.sent, p.decision, p.run]).toEqual([false, null, {}]);
  });
});

describe('rt712 the team is told', () => {
  it('the notice opens the programs page and "Hôm nay" lists it until it runs', () => {
    expect(linkFor('programs')).toBe('/salon/marketing/programs');
    const d = { first: 'try', keep: 'wait', card: false, by: 'Hoa', at: '2026-12-28T00:00:00Z' };
    expect(programsWaiting({ sent: true, decision: d, run: {} })?.kind).toBe('agreed');
    expect(programsWaiting({ sent: true, decision: d, run: { try: { from: 'x' }, wait: { from: 'x' } } })).toBeNull();
    expect(programsWaiting({ sent: true, ask: { note: 'đổi', by: 'Hoa', at: 'x' } })?.kind).toBe('ask');
    expect(programsWaiting(null)).toBeNull();
  });
});
