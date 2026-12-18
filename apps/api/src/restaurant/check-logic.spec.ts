import {
  bankCredits, cleanBank, cleanGuestOrder, payCodeIn, payCodeOf, serviceChargeOf, vatInside, vietQrUrl,
  checkLabel, chosenOf, cleanOptionGroups, dayIn, optionsKey, pickOptions, soldOutNow,
  DEFAULT_SETTINGS, checkTotals, cleanNote, cleanSettings, groupForSend, langFor, moneyText, prebillText, qty, stationFor,
  stationsCooking, tablesLabel, ticketText, LineLike,
} from './check-logic';

const line = (id: string, over: Partial<LineLike> = {}): LineLike => ({ id, name: 'Phở bò', unitPriceCents: 85000, quantity: 1, station: 'KITCHEN', state: 'UNSENT', ...over });

describe('restaurant settings', () => {
  it('falls back to kitchen + bar and sane timers', () => {
    const s = cleanSettings(null);
    expect(s.stations.map((x) => x.key)).toEqual(['KITCHEN', 'BAR']);
    expect(s.defaultStation).toBe('KITCHEN');
    expect(s.voidNeedsApproval).toBe(true);
    expect(s.warnMinutes).toBe(60);
    expect(s.lateMinutes).toBe(90);
  });

  it('keeps only valid stations, drops mappings to unknown stations, normalises categories', () => {
    const s = cleanSettings({
      stations: [{ key: 'grill', name: 'Bếp nướng' }, { key: 'GRILL', name: 'dup' }, { key: 'x', name: 'too short' }, { key: 'BAR', name: 'Bar' }],
      byCategory: { '  Đồ  Uống ': 'bar', 'Nướng': 'GRILL', 'Lẩu': 'KITCHEN' },
      defaultStation: 'nope', warnMinutes: 1, lateMinutes: 2, printVoid: 'yes',
    });
    expect(s.stations).toEqual([{ key: 'GRILL', name: 'Bếp nướng' }, { key: 'BAR', name: 'Bar' }]);
    expect(s.byCategory).toEqual({ 'đồ uống': 'BAR', 'nướng': 'GRILL' });
    expect(s.defaultStation).toBe('GRILL');
    expect(s.warnMinutes).toBe(60);
    expect(s.lateMinutes).toBeGreaterThan(s.warnMinutes);
    expect(s.printVoid).toBe(true);
  });
});

describe('which station makes a dish', () => {
  it('owner mapping first, then drinks to the bar, then the default', () => {
    const s = cleanSettings({ ...DEFAULT_SETTINGS, byCategory: { 'Tráng miệng': 'BAR' } });
    expect(stationFor('tráng miệng', s)).toBe('BAR');
    expect(stationFor('Đồ uống', s)).toBe('BAR');
    expect(stationFor('Beer & Wine', s)).toBe('BAR');
    expect(stationFor('Phở', s)).toBe('KITCHEN');
    expect(stationFor(null, s)).toBe('KITCHEN');
  });
  it('no bar station → drinks go to the default', () => {
    const s = cleanSettings({ stations: [{ key: 'KITCHEN', name: 'Bếp' }] });
    expect(stationFor('Đồ uống', s)).toBe('KITCHEN');
  });
});

describe('bill totals', () => {
  it('counts every line not taken back, and what is still unsent', () => {
    const t = checkTotals([
      line('a', { quantity: 2, state: 'SENT' }),
      line('b', { unitPriceCents: 30000, quantity: 2 }),
      line('c', { unitPriceCents: 55000, state: 'VOID' }),
    ]);
    expect(t.subtotalCents).toBe(230000);
    expect(t.itemCount).toBe(4);
    expect(t.unsentCount).toBe(2);
    expect(t.sentCount).toBe(2);
    expect(t.voidedCents).toBe(55000);
  });
});

describe('send to kitchen', () => {
  const s = cleanSettings(null);
  it('sends only unsent lines, grouped by station in station order', () => {
    const g = groupForSend([
      line('beer', { station: 'BAR' }),
      line('sent', { state: 'SENT' }),
      line('pho'),
      line('void', { state: 'VOID' }),
    ], s);
    expect(g.map((x) => x.station)).toEqual(['KITCHEN', 'BAR']);
    expect(g[0].lines.map((l) => l.id)).toEqual(['pho']);
    expect(g[1].lines.map((l) => l.id)).toEqual(['beer']);
  });
  it('nothing new → nothing to print (pressing twice prints once)', () => {
    expect(groupForSend([line('a', { state: 'SENT' })], s)).toEqual([]);
  });
  it('a moved table only tells stations still cooking', () => {
    expect(stationsCooking([line('a', { state: 'SENT' }), line('b', { station: 'BAR' }), line('c', { station: 'BAR', state: 'VOID' })])).toEqual(['KITCHEN']);
  });
});

describe('input cleaning', () => {
  it('quantity is whole 1–999', () => {
    expect(qty('3')).toBe(3);
    expect(qty(0)).toBeNull();
    expect(qty(0, 0)).toBe(0);
    expect(qty(100)).toBe(100);
    expect(qty(1000)).toBeNull();
    expect(qty('x')).toBeNull();
  });
  it('notes are one short line', () => {
    expect(cleanNote('  ít   hành\n không giá ')).toBe('ít hành không giá');
    expect(cleanNote('')).toBeNull();
    expect((cleanNote('x'.repeat(500)) ?? '').length).toBe(140);
  });
});

describe('printed tickets', () => {
  it('kitchen ticket: station, big table, send number, quantities, notes', () => {
    const t = ticketText({ kind: 'NEW', lang: 'vi', stationName: 'Bếp', tables: 'A3', checkNumber: 57, batch: 3, guests: 4, server: 'Lan', at: '22/10 19:24', lines: [{ quantity: 2, name: 'Phở bò tái nạm', note: 'Ít hành' }] });
    expect(t).toContain('BẾP · MÓN MỚI');
    expect(t).toContain('BÀN A3');
    expect(t).toContain('Bill bàn #57 · Lần gửi 3');
    expect(t).toContain('2 x Phở bò tái nạm');
    expect(t).toContain('- Ít hành');
    for (const row of t.split('\n')) expect(row.length).toBeLessThanOrEqual(32);
  });
  it('cancel ticket carries the reason and who approved', () => {
    const t = ticketText({ kind: 'VOID', lang: 'en', stationName: 'Kitchen', tables: 'T4', checkNumber: 9, at: '10/22 7:31 PM', reason: 'Guest changed mind', by: 'Phong', approver: 'Quan', lines: [{ quantity: 1, name: 'Pho', sentAt: '7:02 PM' }] });
    expect(t).toContain('*** CANCEL ***');
    expect(t).toContain('Reason: Guest changed mind');
    expect(t).toContain('Approved: Quan');
  });
  it('move ticket names both tables', () => {
    const t = ticketText({ kind: 'MOVE', lang: 'vi', stationName: 'Bar', tables: 'S3', fromTables: 'A3', checkNumber: 5, at: 'x', lines: [{ quantity: 2, name: 'Bia' }] });
    expect(t).toContain('A3 -> S3');
  });
  it('guest check says it is not a receipt, with the total', () => {
    const p = prebillText({ lang: 'vi', business: 'Phở Lumio', tables: 'A3', checkNumber: 57, count: 1, at: '22/10 19:45', lines: [{ quantity: 2, name: 'Bia Saigon', amountCents: 60000 }], totalCents: 60000, money: (c) => moneyText(c, 'VND') });
    expect(p).toContain('PHIẾU TẠM TÍNH');
    expect(p).toContain('(Chưa phải hoá đơn)');
    expect(p).toContain('[[ROW!:Tổng cộng:\t60.000]]');
  });
});

describe('formats', () => {
  it('money in the restaurant currency', () => {
    expect(moneyText(415000, 'VND')).toBe('415.000 đ');
    expect(moneyText(1250, 'USD')).toBe('$12.50');
    expect(langFor('VND')).toBe('vi');
    expect(langFor('USD')).toBe('en');
  });
  it('tables label for a bill on joined tables', () => {
    expect(tablesLabel(['a', 'b'], new Map([['a', 'A7'], ['b', 'A8']]))).toBe('A7 + A8');
  });
});

describe('dish options', () => {
  const groups = cleanOptionGroups([
    { id: 'size', name: 'Cỡ tô', required: true, max: 1, choices: [{ id: 'n', name: 'Thường' }, { id: 'l', name: 'Lớn', priceCents: 15000 }] },
    { id: 'add', name: 'Thêm', max: 3, choices: [{ id: 'egg', name: 'Trứng', priceCents: 10000 }, { id: 'q', name: 'Quẩy', priceCents: -5 }] },
    { name: '', choices: [{ name: 'x' }] },
    { name: 'Empty', choices: [] },
  ]);
  it('keeps named groups with named choices, never a negative price', () => {
    expect(groups.map((g) => g.id)).toEqual(['size', 'add']);
    expect(groups[1].choices[1].priceCents).toBe(0);
    expect(groups[1].max).toBe(2);
  });
  it('prices the picks and refuses a missing required group, too many, or an invented choice', () => {
    const p = pickOptions(groups, [{ groupId: 'size', choiceIds: ['l'] }, { groupId: 'add', choiceIds: ['egg'] }]);
    expect(p.extraCents).toBe(25000);
    expect(p.chosen.map((c) => c.name)).toEqual(['Lớn', 'Trứng']);
    expect(() => pickOptions(groups, [])).toThrow('OPTION_REQUIRED:Cỡ tô');
    expect(() => pickOptions(groups, [{ groupId: 'size', choiceIds: ['n', 'l'] }])).toThrow('OPTION_TOO_MANY');
    expect(() => pickOptions(groups, [{ groupId: 'size', choiceIds: ['zz'] }])).toThrow('OPTION_UNKNOWN');
    expect(() => pickOptions(groups, [{ groupId: 'other', choiceIds: ['n'] }])).toThrow('OPTION_UNKNOWN');
    expect(pickOptions([], undefined)).toEqual({ chosen: [], extraCents: 0 });
  });
  it('reads stored options back safely and keys them for merging lines', () => {
    expect(chosenOf([{ group: 'A', name: 'B', priceCents: '5' }, null, { name: '' }])).toEqual([{ group: 'A', name: 'B', priceCents: 5 }]);
    expect(optionsKey([{ group: 'A', name: 'B', priceCents: 0 }])).toBe('A:B');
  });
  it('prints options on the kitchen ticket', () => {
    const t = ticketText({ kind: 'NEW', lang: 'vi', stationName: 'Bếp', tables: 'A1', checkNumber: 1, at: 'x', lines: [{ quantity: 1, name: 'Phở', options: ['Lớn', 'Trứng'] }] });
    expect(t).toContain('+ Lớn');
    expect(t).toContain('+ Trứng');
  });
});

describe('sold out, to-go bills, cashiers', () => {
  it('a dish sold out yesterday is back today when the daily reset is on', () => {
    const tz = 'Asia/Ho_Chi_Minh';
    const now = new Date('2026-10-22T05:00:00Z'); // 12:00 in Saigon
    expect(soldOutNow(new Date('2026-10-22T01:00:00Z'), true, tz, now)).toBe(true);
    expect(soldOutNow(new Date('2026-10-21T17:30:00Z'), true, tz, now)).toBe(true); // 00:30 on the 22nd in Saigon
    expect(soldOutNow(new Date('2026-10-21T10:00:00Z'), true, tz, now)).toBe(false);
    expect(soldOutNow(new Date('2026-10-01T10:00:00Z'), false, tz, now)).toBe(true);
    expect(soldOutNow(null, true, tz, now)).toBe(false);
    expect(dayIn(now, tz)).toBe('2026-10-22');
  });
  it('a to-go bill is named by its number', () => {
    expect(checkLabel([], new Map(), 12, 'vi')).toBe('Mang về #12');
    expect(checkLabel([], new Map(), 12, 'en')).toBe('To go #12');
    expect(checkLabel(['a'], new Map([['a', 'A1']]), 12, 'vi')).toBe('A1');
    expect(ticketText({ kind: 'NEW', lang: 'vi', stationName: 'Bếp', tables: 'Mang về #12', takeaway: true, checkNumber: 12, at: 'x', lines: [] })).toContain('MANG VỀ #12');
  });
  it('cashier list keeps only plausible user ids', () => {
    const s = cleanSettings({ cashierUserIds: ['3f2a9c1e-1111-2222-3333-444455556666', 'x', 42, '3f2a9c1e-1111-2222-3333-444455556666'] });
    expect(s.cashierUserIds).toEqual(['3f2a9c1e-1111-2222-3333-444455556666']);
    expect(s.soldOutReset).toBe(true);
  });
});

describe('phase 3: hold & fire, QR orders, money, bank feed', () => {
  const s0 = cleanSettings(null);
  it('a normal send leaves held dishes; fire sends exactly those', () => {
    const lines = [line('a'), line('b', { held: true }), line('c', { held: true, station: 'BAR' })];
    expect(groupForSend(lines, s0).flatMap((g) => g.lines.map((l) => l.id))).toEqual(['a']);
    expect(groupForSend(lines, s0, true).flatMap((g) => g.lines.map((l) => l.id))).toEqual(['b', 'c']);
    const t = checkTotals(lines);
    expect(t.unsentCount).toBe(1);
    expect(t.heldCount).toBe(2);
    expect(ticketText({ kind: 'FIRE', lang: 'vi', stationName: 'Bếp', tables: 'A1', checkNumber: 3, batch: 2, at: 'x', lines: [{ quantity: 1, name: 'Lẩu' }] })).toContain('LÀM MÓN ĐANG GIỮ');
  });
  it('a guest QR order waits off the bill until staff accept it', () => {
    const t = checkTotals([line('a', { state: 'SENT' }), line('q', { state: 'PENDING', quantity: 3 })]);
    expect(t.subtotalCents).toBe(85000);
    expect(t.pendingCount).toBe(3);
    expect(groupForSend([line('q', { state: 'PENDING' })], s0)).toEqual([]);
  });
  it('guest baskets keep only real ids, whole quantities and short notes', () => {
    const g = cleanGuestOrder([{ menuItemId: '3f2a9c1e-1111-2222-3333-444455556666', quantity: 50, note: ' ít  cay ', priceCents: 1 }, { menuItemId: 'x' }, { menuItemId: 'a b' }, null]);
    expect(g).toEqual([{ menuItemId: '3f2a9c1e-1111-2222-3333-444455556666', quantity: 20, note: 'ít cay', options: [] }]);
    expect(cleanGuestOrder('nope')).toEqual([]);
  });
  it('service charge and VAT included', () => {
    expect(serviceChargeOf(500000, 5)).toBe(25000);
    expect(serviceChargeOf(500000, 0)).toBe(0);
    expect(vatInside(108000, 8)).toBe(8000);
    expect(vatInside(110000, 10)).toBe(10000);
    const s = cleanSettings({ serviceChargePercent: 50, vatPercent: 7, qrOrdering: 'auto' });
    expect(s.serviceChargePercent).toBe(0);
    expect(s.vatPercent).toBe(0);
    expect(s.qrOrdering).toBe('auto');
    expect(cleanSettings({ serviceChargePercent: 5, vatPercent: 8 }).vatPercent).toBe(8);
    const p = prebillText({ lang: 'vi', business: 'X', tables: 'A1', checkNumber: 7, count: 1, at: 'x', lines: [{ quantity: 1, name: 'Phở', amountCents: 100000 }], serviceCents: 5000, servicePercent: 5, vatPercent: 8, vatCents: 7778, vatIncluded: true, payCode: 'LM7', totalCents: 105000, money: (c) => moneyText(c, 'VND') });
    expect(p).toMatch(/Phí phục vụ 5%:\s+5\.000/);
    expect(p).toContain('Đã gồm VAT 8%');
    expect(p).toContain('LM7');
  });
  it('bill codes are found in a bank description and a VietQR carries amount and code', () => {
    expect(payCodeOf(57)).toBe('LM57');
    expect(payCodeIn('NGUYEN VAN A CK LM57 an toi')).toBe(57);
    expect(payCodeIn('MBVCB.1234.lm 57.CT')).toBe(57);
    expect(payCodeIn('FILM57')).toBeNull();
    expect(payCodeIn('LM5712345678')).toBeNull();
    expect(payCodeIn(null)).toBeNull();
    const bank = cleanBank({ bin: '970436', accountNo: '0123 456 789', accountName: 'Phở Lumio Đặc biệt' });
    expect(bank).toEqual({ bin: '970436', accountNo: '0123456789', accountName: 'PHO LUMIO DAC BIET' });
    expect(cleanBank({ bin: '12', accountNo: '1' })).toBeNull();
    const url = vietQrUrl(bank, 415000, 'LM57')!;
    expect(url).toContain('970436-0123456789-compact2.png');
    expect(url).toContain('amount=415000');
    expect(url).toContain('addInfo=LM57');
    expect(vietQrUrl(null, 1, 'x')).toBeNull();
  });
  it('reads SePay and Casso webhooks, keeps money in only', () => {
    expect(bankCredits({ id: 92704, gateway: 'Vietcombank', transferType: 'in', transferAmount: 415000, content: 'LM57', accountNumber: '0123' })).toEqual([{ id: '92704', amount: 415000, description: 'LM57', accountNo: '0123', at: null }]);
    expect(bankCredits({ id: 1, transferType: 'out', transferAmount: 5000, content: 'x' })).toEqual([]);
    expect(bankCredits({ error: 0, data: [{ id: 7, tid: 'TF1', amount: 200000, description: 'CK LM3', when: '2026-10-23 10:00:00' }, { id: 8, amount: -5 }] }).map((c) => [c.id, c.amount])).toEqual([['7', 200000]]);
    expect(bankCredits(null)).toEqual([]);
  });
});

import { cleanPriceRules, rulesOn, billOf, ymdIn } from './check-logic';

describe('price rules: event discount and holiday surcharge (Nẩu Chill, 10/11/2026)', () => {
  const rules = cleanPriceRules([
    { kind: 'discount', name: 'Khai trương', percent: 10, from: '2026-11-15', to: '2026-11-20' },
    { kind: 'surcharge', name: 'Phụ thu Tết', percent: 20, from: '2027-02-05', to: '2027-02-10' },
    { kind: 'discount', name: 'Black Friday', percent: 15, from: '2026-11-20', to: '2026-11-20' },
    { kind: 'surcharge', name: 'Bad', percent: 80, from: '2026-01-01', to: '2026-01-02' }, // over 50 %: dropped
    { kind: 'discount', name: '', percent: 10, from: '2026-01-01' }, // no name: dropped
    { kind: 'discount', name: 'Tắt', percent: 50, from: '2026-11-16', to: '2026-11-16', on: false },
  ]);
  it('keeps only well-formed rules', () => {
    expect(rules.map((r) => r.name)).toEqual(['Khai trương', 'Phụ thu Tết', 'Black Friday', 'Tắt']);
  });
  it('applies the rule of the day; overlapping discounts never stack — the larger wins', () => {
    expect(rulesOn(rules, '2026-11-14')).toEqual({ discount: null, surcharge: null });
    expect(rulesOn(rules, '2026-11-16').discount?.name).toBe('Khai trương'); // the switched-off 50 % is ignored
    expect(rulesOn(rules, '2026-11-20').discount?.name).toBe('Black Friday');
    expect(rulesOn(rules, '2027-02-07').surcharge?.percent).toBe(20);
  });
  it('one bill: service, surcharge and discount each a % of the dishes', () => {
    const s = { serviceChargePercent: 5, priceRules: rules };
    expect(billOf(200_000, s, '2026-11-14')).toEqual({ serviceCents: 10_000, surcharge: null, promo: null, billCents: 210_000 });
    expect(billOf(200_000, s, '2026-11-16')).toMatchObject({ promo: { cents: 20_000 }, billCents: 190_000 });
    expect(billOf(200_000, s, '2027-02-07')).toMatchObject({ surcharge: { name: 'Phụ thu Tết', cents: 40_000 }, billCents: 250_000 });
    expect(billOf(200_000, { serviceChargePercent: 0, priceRules: [] }, '2026-11-16').billCents).toBe(200_000);
  });
  it('the day is the salon’s own day', () => {
    // 23:30 UTC on the 14th is already the 15th in Ho Chi Minh City.
    expect(ymdIn('Asia/Ho_Chi_Minh', new Date('2026-11-14T23:30:00Z'))).toBe('2026-11-15');
    expect(ymdIn('Not/AZone', new Date('2026-11-14T23:30:00Z'))).toBe('2026-11-14');
  });
});

describe('the guest check prints the day’s surcharge and discount', () => {
  it('as their own lines, the dishes subtotal kept apart', () => {
    const p = prebillText({ lang: 'vi', business: 'Nẩu Chill', tables: 'B2', checkNumber: 9, count: 1, at: 'x',
      lines: [{ quantity: 1, name: 'Lẩu', amountCents: 200000 }], subtotalCents: 200000,
      surcharge: { name: 'Phụ thu Tết', percent: 20, cents: 40000 }, promo: { name: 'Khai trương', percent: 10, cents: 20000 },
      totalCents: 220000, money: (c) => moneyText(c, 'VND') });
    expect(p).toContain('[[ROW:Tổng tiền hàng:\t200.000]]');
    expect(p).toMatch(/Phụ thu Tết \+20%:\s+40\.000/);
    expect(p).toMatch(/\(Khai tr\S+ng 10%\):\s+-20\.000/);
    expect(p).toContain('[[ROW!:Tổng cộng:\t220.000]]');
  });
});

describe('rt512 — things that are never cooked print nowhere', () => {
  const { cleanSettings: cs, stationFor: sf, groupForSend: gfs, silentForSend: sfs, stationsCooking: sc, NO_PRINT: NP, stationName: sn } = jest.requireActual('./check-logic');
  const s = cs({ stations: [{ key: 'KITCHEN', name: 'Bếp' }, { key: 'BAR', name: 'Bar' }], byCategory: { 'Bia': 'NONE', 'Món chính': 'KITCHEN' } });
  const L = (id: string, station: string, state = 'UNSENT') => ({ id, name: id, unitPriceCents: 1000, quantity: 1, station, state, held: false });

  it('the owner can set a group to "no ticket"; towels and cigarettes are known by name', () => {
    expect(s.byCategory['bia']).toBe(NP);
    expect(sf('Bia', s, 'Tiger lon')).toBe(NP);
    expect(sf('Khác', s, 'Khăn lạnh')).toBe(NP);
    expect(sf('Khác', s, 'Thuốc lá 555')).toBe(NP);
    expect(sf('Món chính', s, 'Phở bò')).toBe('KITCHEN');
    expect(sf('Đồ uống', s, 'Trà đá')).toBe('BAR');
    expect(sn(NP, s)).toMatch(/Không in/);
    expect(cs({ byCategory: { x: 'NOPE' } }).byCategory).toEqual({});
  });

  it('a send marks them sent but prints only the cooked dishes; nothing cooks at "no ticket"', () => {
    const lines = [L('pho', 'KITCHEN'), L('bia', NP), L('khan', NP), L('tra', 'BAR')];
    expect(gfs(lines, s).map((g: { station: string }) => g.station)).toEqual(['KITCHEN', 'BAR']);
    expect(sfs(lines).map((l: { id: string }) => l.id)).toEqual(['bia', 'khan']);
    expect(sc([L('bia', NP, 'SENT'), L('pho', 'KITCHEN', 'SENT')])).toEqual(['KITCHEN']);
  });
});
