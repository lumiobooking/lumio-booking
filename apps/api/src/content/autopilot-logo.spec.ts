/**
 * rt654 — the shop's logo for the seal. What must hold: it is read from THAT shop's branding only; only a small
 * https PNG/JPEG/WebP is taken (an SVG, a huge file or a plain-http address is no seal); it is fetched once, not
 * on every poll of the design queue; the render station never gets one shop's logo on another shop's item, and
 * never gets the two albums that only the API draws.
 */
import { AutopilotService } from './autopilot.service';

const make = (o: { branding?: Record<string, unknown>; rows?: Record<string, unknown>[] }) => {
  const wheres: Record<string, unknown>[] = [];
  const db = {
    tenant: { findUnique: jest.fn(async (q: { where: { id: string } }) => { wheres.push(q.where); return { name: `shop ${q.where.id}`, branding: typeof o.branding === 'function' ? (o.branding as (id: string) => unknown)(q.where.id) : o.branding ?? {} }; }) },
    scheduledPost: { findMany: jest.fn(async () => o.rows ?? []) },
    autopilotAsset: { findMany: jest.fn(async (q: { where: { tenantId: string; id: { in: string[] } } }) => q.where.id.in.map((id) => ({ id, mediaType: 'photo', transcript: null, url: 'https://cdn/x.jpg', framing: null }))) },
  };
  const svc = Object.create(AutopilotService.prototype) as AutopilotService;
  Object.assign(svc as unknown as Record<string, unknown>, { logos: new Map(), log: { warn: jest.fn(), log: jest.fn() } });
  Object.defineProperty(svc, 'db', { get: () => db });
  return { svc, db, wheres, logoOf: (t: string) => (svc as unknown as { logoOf(t: string): Promise<{ buf: Buffer; type: string } | null> }).logoOf(t) };
};
const reply = (type: string, bytes: number, ok = true) => ({ ok, headers: { get: (k: string) => (k === 'content-type' ? type : null) }, arrayBuffer: async () => new Uint8Array(bytes).buffer });

describe('rt654 — the shop\'s logo', () => {
  const real = global.fetch;
  afterEach(() => { global.fetch = real; });

  it('a small https PNG is taken, once: a second ask does not fetch again', async () => {
    global.fetch = jest.fn(async () => reply('image/png', 5000)) as never;
    const m = make({ branding: { logoUrl: 'https://cdn/logo.png' } });
    expect((await m.logoOf('t1'))!.type).toBe('image/png');
    await m.logoOf('t1');
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(m.wheres).toEqual([{ id: 't1' }]);
  });
  it('no logo, plain http, an SVG, a huge file or a failed fetch → no seal', async () => {
    global.fetch = jest.fn(async () => reply('image/png', 5000)) as never;
    expect(await make({ branding: {} }).logoOf('t')).toBeNull();
    expect(await make({ branding: { logoUrl: 'http://cdn/logo.png' } }).logoOf('t')).toBeNull();
    expect(global.fetch).not.toHaveBeenCalled();
    global.fetch = jest.fn(async () => reply('image/svg+xml', 5000)) as never;
    expect(await make({ branding: { logoUrl: 'https://cdn/logo.svg' } }).logoOf('t')).toBeNull();
    global.fetch = jest.fn(async () => reply('image/png', 700_000)) as never;
    expect(await make({ branding: { logoUrl: 'https://cdn/big.png' } }).logoOf('t')).toBeNull();
    global.fetch = jest.fn(async () => { throw new Error('down'); }) as never;
    expect(await make({ branding: { logoUrl: 'https://cdn/logo.png' } }).logoOf('t')).toBeNull();
  });
  it('the render station gets each item its OWN shop\'s logo, and never the albums only the API draws', async () => {
    global.fetch = jest.fn(async (url: string) => reply('image/png', url.includes('A') ? 10 : 20)) as never;
    const future = new Date(Date.now() + 3600_000);
    const m = make({
      branding: ((id: string) => ({ logoUrl: `https://cdn/logo-${id}.png` })) as never,
      rows: [
        { id: 'p1', tenantId: 'A', designSpec: { kind: 'photo', assetIds: ['a1'] }, media: [], channels: [], scheduledAt: future },
        { id: 'p2', tenantId: 'B', designSpec: { kind: 'photo', assetIds: ['b1'] }, media: [], channels: [], scheduledAt: future },
        { id: 'p3', tenantId: 'A', designSpec: { kind: 'photo', assetIds: ['a2', 'a3'], ba: { question: 'q' } }, media: [], channels: [], scheduledAt: future },
        { id: 'p4', tenantId: 'A', designSpec: { kind: 'reel', assetIds: ['a4'] }, media: [], channels: [], scheduledAt: future },
      ],
    });
    Object.assign(m.svc as unknown as Record<string, unknown>, { partsWanted: () => ({ sizes: [], slides: [] }) });
    const { items } = await m.svc.stationTodo(10) as { items: { id: string; logo: string | null }[] };
    expect(items.map((i) => i.id)).toEqual(['p1', 'p2', 'p4']);
    const size = (d: string | null) => (d ? Buffer.from(d.split(',')[1], 'base64').length : 0);
    expect([size(items[0].logo), size(items[1].logo), items[2].logo]).toEqual([10, 20, null]);
  });
});
