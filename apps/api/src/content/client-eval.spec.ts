/**
 * rt421 — the assessment and plan in the client's link: the model only
 * rewrites what the expert wrote, nothing promises a result, nothing reaches
 * the link before someone publishes, and one salon never sees another's.
 */
import { EMPTY_EVAL, cleanEval, cleanPrices, cleanState, evalProblems, evalPrompt, grounded, publicEval, quoted } from './client-eval';
import { ClientEvalService } from './client-eval.service';

type Row = Record<string, any>;
const NOTES = '2 tiệm nhìn map khá ổn. tập trung Tiktok và Facebook tốt nữa là mọi thứ sẽ ổn. xây dựng hệ thống website để các nền tảng đọc dữ liệu và đề xuất. Đặc biệt là giá đang đứng ở đâu so với mặt bằng chung quanh khu vực.';
const ai = (over: Row = {}) => ({
  summary: 'Hai tiệm đang có nền tốt trên Google Maps. Việc cần làm ngay là đẩy TikTok và Facebook.',
  channels: [
    { name: 'Google Maps', level: 'good', note: 'Hồ sơ ổn.', action: 'Giữ nhịp.', source: '2 tiệm nhìn map khá ổn' },
    { name: 'Website', level: 'missing', note: 'Chưa có.', action: 'Dựng website.', source: 'Xây dựng hệ thống website' },
    { name: 'Instagram', level: 'push', note: 'Ít bài.', action: 'Đăng thêm.', source: 'instagram cần đăng thêm bài' },
    { name: 'Email', level: 'push', note: 'x', action: 'y' },
  ],
  problems: [{ title: 'Chưa rõ giá so với khu vực', detail: 'Khó quyết định ưu đãi.', source: 'giá đang đứng ở đâu so với mặt bằng chung' }, { title: 'Thợ ít', detail: 'x', source: 'tiệm thiếu thợ giỏi' }],
  plan: [{ when: 'Tuần 1', task: 'Rà hồ sơ Google Maps', effect: 'Khách đặt lịch được ngay.', status: 'weird' }],
  prepare: [{ item: 'Bảng giá', purpose: 'Đưa lên website', status: 'have' }],
  asks: ['Chất lượng dịch vụ tốt hay cần cải thiện?'], ...over,
});

describe('rt421 the model only rewrites the expert', () => {
  it('a quote counts only if the expert wrote those words (case, accents and punctuation aside), three words or more', () => {
    expect(quoted('2 tiệm nhìn map khá ổn', NOTES)).toBe(true);
    expect(quoted('TIEM NHIN MAP KHA ON!', NOTES)).toBe(true);
    expect(quoted('khá ổn', NOTES)).toBe(false);
    expect(quoted('tiệm thiếu thợ giỏi', NOTES)).toBe(false);
    expect(quoted(undefined, NOTES)).toBe(false);
  });
  it('findings without the expert’s words are dropped; plan and preparation stay as proposals', () => {
    const g = grounded(cleanEval(ai())!, NOTES);
    expect(g.channels.map((c) => c.name)).toEqual(['Google Maps', 'Website']);
    expect(g.problems.map((p) => p.title)).toEqual(['Chưa rõ giá so với khu vực']);
    expect(g.plan).toHaveLength(1);
    expect(g.plan[0].status).toBe('next');
    expect(g.prepare[0].status).toBe('have');
  });
  it('junk is not an assessment; the prompt carries the notes and only facts Lumio has', () => {
    expect(cleanEval({})).toBeNull();
    expect(cleanEval('x')).toBeNull();
    expect(cleanState(null)).toEqual(EMPTY_EVAL);
    const p = evalPrompt(NOTES, { name: 'Nail A', kind: 'salon', services: ['Gel'], rating: null, ratingCount: null, hasSite: false });
    expect(p).toContain(NOTES);
    expect(p).toContain('Website connected to Lumio: no');
    expect(p).not.toContain('Google rating');
  });
});

describe('rt421 nothing published promises a result', () => {
  it.each(['Chúng tôi cam kết tăng khách.', 'Đảm bảo lên top 1 Google.', 'Sẽ có 30 khách mới mỗi tháng.', 'Tăng 50% doanh thu sau 3 tháng.', 'We guarantee results.'])('refuses: %s', (t) => {
    expect(evalProblems(cleanEval(ai({ summary: t }))!).length).toBeGreaterThan(0);
  });
  it('plain statements of work pass, in every section', () => {
    expect(evalProblems(cleanEval(ai())!)).toEqual([]);
    expect(evalProblems(cleanEval(ai({ plan: [{ when: 'T1', task: 'Chạy quảng cáo', effect: 'Cam kết ra khách' }] }))!)[0]).toContain('Kế hoạch');
  });
});

describe('rt421 prices are typed in, and what the link shows', () => {
  it('a price row needs the salon’s price and a real range; low and high are put in order', () => {
    expect(cleanPrices([{ service: 'Gel manicure', ours: '35', low: 45, high: 30, salons: 8 }, { service: 'x', ours: 0, low: 1, high: 2 }, { service: '', ours: 3, low: 1, high: 2 }])).toEqual([{ service: 'Gel manicure', ours: 35, low: 30, high: 45, salons: 8 }]);
  });
  it('the link gets the published text without the expert’s quotes or the model’s questions; unpublished → nothing', () => {
    const e = grounded(cleanEval(ai())!, NOTES);
    expect(publicEval({ ...EMPTY_EVAL, draft: e })).toBeNull();
    const pub = publicEval({ ...EMPTY_EVAL, published: e, publishedAt: '2026-12-14T09:00:00Z', prices: [], priceNote: '' })!;
    expect(JSON.stringify(pub)).not.toContain('source');
    expect(JSON.stringify(pub)).not.toContain('Chất lượng dịch vụ tốt hay');
    expect(pub.eval.channels[0]).toEqual({ name: 'Google Maps', level: 'good', note: 'Hồ sơ ổn.', action: 'Giữ nhịp.' });
  });
});

function harness() {
  const t: Record<string, Row[]> = { setting: [] };
  const audits: Row[] = [];
  const prisma: Row = { setting: {
    findFirst: async ({ where }: Row) => t.setting.find((r) => r.tenantId === where.tenantId && r.key === where.key) ?? null,
    upsert: async ({ where, update, create }: Row) => { const w = where.tenantId_key; const hit = t.setting.find((r) => r.tenantId === w.tenantId && r.key === w.key); if (hit) { Object.assign(hit, update); return hit; } t.setting.push({ ...create }); return create; },
  } };
  const svc: Row = new ClientEvalService(prisma as never, { log: async (a: Row) => { audits.push(a); } } as never, { factsOf: async () => ({ salon: 'Nail A', food: false, services: [{ name: 'Gel', priceCents: 3500 }], rating: 4.8, ratingCount: 120, currency: 'USD' }) } as never);
  svc.ask = async () => ai();
  const user = (tenantId: string, role = 'SALON_ADMIN') => ({ userId: `u-${tenantId}`, tenantId, role, email: 'o@x.co' });
  return { t, svc, audits, user };
}

describe('rt421 one salon’s assessment, published by a person', () => {
  it('notes → draft (ungrounded findings dropped) → nothing in the link until published', async () => {
    const h = harness();
    await expect(h.svc.rewrite(h.user('t1'), { notes: 'ngắn' })).rejects.toThrow(/nhận xét/);
    await expect(h.svc.rewrite(h.user('t1', 'MANAGER'), { notes: NOTES })).rejects.toThrow();
    const v = await h.svc.rewrite(h.user('t1'), { notes: NOTES });
    expect(v.draft.channels).toHaveLength(2);
    expect(v.dropped).toBe(3);
    expect(v.menu).toEqual([{ name: 'Gel', price: 35 }]);
    expect((await h.svc.forLink('t1')).eval).toBeNull();
    await h.svc.publish(h.user('t1'));
    const link = await h.svc.forLink('t1');
    expect(link.eval.eval.channels.map((c: Row) => c.name)).toEqual(['Google Maps', 'Website']);
    expect((await h.svc.forLink('t2')).eval).toBeNull();
    expect((await h.svc.view(h.user('t2'))).notes).toBe('');
    expect(h.audits.map((a) => a.action)).toEqual(['client_eval.rewritten', 'client_eval.published']);
  });
  it('the expert’s edit is saved; a promise blocks publishing; unpublish empties the link', async () => {
    const h = harness();
    await h.svc.rewrite(h.user('t1'), { notes: NOTES });
    const d = (await h.svc.view(h.user('t1'))).draft;
    await h.svc.saveDraft(h.user('t1'), { draft: { ...d, summary: 'Cam kết tăng khách trong 30 ngày.' }, prices: [{ service: 'Gel', ours: 35, low: 30, high: 45, salons: 8 }], priceNote: '8 tiệm trong 5 dặm' });
    await expect(h.svc.publish(h.user('t1'))).rejects.toThrow(/hứa kết quả|không hứa/);
    await h.svc.saveDraft(h.user('t1'), { draft: { ...d, summary: 'Tiệm có nền tốt trên Google Maps.' } });
    const v = await h.svc.publish(h.user('t1'));
    expect(v.changed).toBe(false);
    expect((await h.svc.forLink('t1')).eval.prices).toHaveLength(1);
    await expect(h.svc.unpublish(h.user('t1', 'MANAGER'))).rejects.toThrow();
    await h.svc.unpublish(h.user('t1'));
    expect((await h.svc.forLink('t1')).eval).toBeNull();
    await expect(h.svc.publish(h.user('t2'))).rejects.toThrow(/Chưa có nội dung/);
  });
});

describe('rt422 the link’s routes do not collide with the staff review page', () => {
  it('every route added to public/review has three path segments (public/review/:slug/:staffId owns the two-segment ones)', () => {
    const src = require('fs').readFileSync(require('path').join(__dirname, 'client-eval.controller.ts'), 'utf8') as string;
    const link = src.slice(src.indexOf('export class ClientEvalLinkController'));
    const routes = [...link.matchAll(/@(?:Get|Post)\('([^']+)'\)/g)].map((m) => m[1]);
    expect(routes.length).toBeGreaterThanOrEqual(2);
    expect(routes.every((r) => r.split('/').length >= 3)).toBe(true);
  });
});
