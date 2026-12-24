import { RecipeLearnService } from './recipe-learn.service';
import { EXAMPLE, LEARNED_KEY, LEARN_ACTION, LEARN_RUN_KEY } from './recipe-learn';

/** rt613: the monthly refresh — two model calls a month at most, nothing of any salon sent, only marked-up looks kept. */
describe('rt613 — the library\'s monthly refresh', () => {
  const proposal = (key: string, groups = ['NAIL']) => ({ ...JSON.parse(JSON.stringify(EXAMPLE)), key, groups });
  function make(opts: { proposals?: unknown[]; marks?: string; canDraw?: boolean } = {}) {
    const store = new Map<string, string>(); const audits: Record<string, any>[] = []; const calls: any[] = []; const drawn: string[] = [];
    const db = { platformConfig: {
      findUnique: async ({ where }: any) => (store.has(where.key) ? { key: where.key, value: store.get(where.key) } : null),
      upsert: async ({ where, create, update }: any) => { store.set(where.key, String((store.has(where.key) ? update : create).value)); return {}; },
    } };
    const drawer = { has: () => true, slide: async () => Buffer.from('s'), draw: async (r: any) => { drawn.push(typeof r === 'string' ? r : r.key); return Buffer.from('jpg'); } };
    const autopilot = { getDrawer: () => (opts.canDraw === false ? null : drawer) };
    const svc = new RecipeLearnService(db as never, { log: async (a: Record<string, any>) => { audits.push(a); } } as never, autopilot as never);
    const proposals = opts.proposals ?? [proposal('paper-fold'), proposal('ribbon-edge', ['FOOD', 'CAFE']), proposal('weak-one')];
    (svc as any).ask = async (req: any) => {
      calls.push(req);
      const text = calls.length === 1 ? JSON.stringify(proposals) : (opts.marks ?? '{"designs":[{"score":9,"bad":false},{"score":8,"bad":false},{"score":6,"bad":false}]}');
      return { ok: true, reply: { content: [{ type: 'text', text }], usage: {} } };
    };
    (svc as any).samples = require('path').join(__dirname, '..', '..', 'assets', 'design-samples');
    return { svc, store, audits, calls, drawn };
  }
  const env = process.env.ANTHROPIC_API_KEY;
  beforeAll(() => { process.env.ANTHROPIC_API_KEY = 'test'; });
  afterAll(() => { if (env === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = env; });
  const DEC = new Date('2026-12-24T10:00:00Z');

  it('asks, checks, draws, has them marked, and keeps only the looks marked 8 or more', async () => {
    const { svc, store, audits, calls, drawn } = make();
    expect(await svc.runMonthly(DEC)).toEqual({ ran: true, kept: ['paper-fold', 'ribbon-edge'] });
    expect(drawn).toEqual(['paper-fold', 'ribbon-edge', 'weak-one']); expect(calls).toHaveLength(2);
    expect(JSON.parse(store.get(LEARNED_KEY)!).map((l: any) => [l.recipe.key, l.month, l.score])).toEqual([['paper-fold', '2026-12', 9], ['ribbon-edge', '2026-12', 8]]);
    expect(audits[0]).toMatchObject({ tenantId: null, action: LEARN_ACTION, resourceId: '2026-12', metadata: { kept: ['paper-fold', 'ribbon-edge'] } });
    expect((await svc.list()).looks.map((l) => l.key)).toEqual(['paper-fold', 'ribbon-edge']);
  });
  it('runs once a calendar month: a second run in the month makes no call; the next month runs again', async () => {
    const { svc, calls, store } = make();
    await svc.runMonthly(DEC);
    expect(await svc.runMonthly(new Date('2026-12-30T10:00:00Z'))).toEqual({ ran: false, kept: [] }); expect(calls).toHaveLength(2);
    expect(store.get(LEARN_RUN_KEY)).toBe('2026-12');
    // January asks again — and, offered the same keys it already has, keeps none of them and does not even draw
    expect(await svc.runMonthly(new Date('2027-01-02T10:00:00Z'))).toEqual({ ran: true, kept: [] }); expect(calls).toHaveLength(3);
  });
  it('sends the model no salon\'s data: only the brief, and drawings of bundled sample photos with sample words', async () => {
    const { svc, calls } = make(); await svc.runMonthly(DEC);
    const all = JSON.stringify(calls);
    expect(all).not.toMatch(/tenant|Lumio Salon|lumiobooking/i);
    expect(calls[1].messages[0].content.filter((b: any) => b.type === 'image')).toHaveLength(3);
  });
  it('where the API cannot draw nothing runs and the month is not used up', async () => {
    const { svc, calls, store } = make({ canDraw: false });
    expect(await svc.runMonthly(DEC)).toEqual({ ran: false, kept: [] }); expect(calls).toHaveLength(0); expect(store.has(LEARN_RUN_KEY)).toBe(false);
  });
  it('a reply with nothing usable costs one call, keeps nothing, and still counts as this month\'s run', async () => {
    const { svc, calls, store } = make({ proposals: [{ key: 'x' }, 'junk'] });
    expect(await svc.runMonthly(DEC)).toEqual({ ran: true, kept: [] }); expect(calls).toHaveLength(1); expect(store.has(LEARNED_KEY)).toBe(false);
  });
  it('marks that cannot be read keep nothing', async () => {
    const { svc, store } = make({ marks: 'they all look fine' });
    expect((await svc.runMonthly(DEC)).kept).toEqual([]); expect(store.has(LEARNED_KEY)).toBe(false);
  });
  it('a learned look can be taken out again, and the act is logged', async () => {
    const { svc, audits } = make(); await svc.runMonthly(DEC);
    await svc.remove({ userId: 'u1' } as never, 'paper-fold');
    expect((await svc.list()).looks.map((l) => l.key)).toEqual(['ribbon-edge']);
    expect(audits.at(-1)).toMatchObject({ action: 'design.recipe_removed', resourceId: 'paper-fold', userId: 'u1' });
    await expect(svc.remove({ userId: 'u1' } as never, 'nope')).rejects.toThrow();
  });
});
