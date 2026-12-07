import 'reflect-metadata';

// The model is never called from a unit test: by default it is "unreachable".
const llmReply: { text: string | null } = { text: null };
jest.mock('../common/llm', () => ({
  chat: jest.fn(async () => (llmReply.text === null ? { ok: false, status: null, body: '', kind: 'network', provider: 'anthropic', fellBack: false } : { ok: true, reply: { stop_reason: 'end_turn', content: [{ type: 'text', text: llmReply.text }], provider: 'anthropic' } })),
}));
import { ForbiddenException, NotFoundException, BadRequestException } from '@nestjs/common';
import { AiOfficeService, sourceKey } from './ai-office.service';
import { AiOfficeController } from './ai-office.controller';
import { AGENTS, AGENT_KEYS, clampAutonomy } from './agents';
import { FEATURE_DEFS, OPEN_BY_DEFAULT, resolvePolicy, planFeatureDefaults } from '../feature-policy/feature-policy.constants';
import { FEATURE_KEY_META } from '../feature-policy/requires-feature.decorator';
import type { AuthenticatedUser } from '../common/tenant/tenant-context';

/**
 * The AI office reads from more tables than almost any screen — posts,
 * reviews, callbacks, payments, appointments, stock, the audit log — so a
 * missing tenant fence would hide here first. Every query is recorded and
 * every one must carry the caller's own tenantId.
 */

type Query = { model: string; op: string; args: Record<string, unknown> };

function recordingPrisma(queries: Query[], rows: Record<string, unknown[]> = {}) {
  const model = (name: string) =>
    new Proxy({}, {
      get: (_t, op: string) => (args: Record<string, unknown> = {}) => {
        queries.push({ model: name, op, args });
        if (op === 'findMany') return Promise.resolve(rows[name] ?? []);
        if (op === 'count') return Promise.resolve(0);
        if (name === 'aiTask' && op === 'findFirst') {
          const w = (args.where ?? {}) as Record<string, unknown>;
          return Promise.resolve(w.tenantId === 'tenant-A' && w.id === 'own' ? { id: 'own', kind: 'post', payload: { draft: 'Noel này tiệm có mẫu mới, đặt lịch nhé.' } } : null);
        }
        if (op === 'findUnique' || op === 'findFirst') {
          return Promise.resolve(name === 'tenant' ? { name: 'Salon A', timezone: 'America/Los_Angeles', market: 'US', businessType: 'SALON' } : null);
        }
        if (op === 'updateMany') {
          // Only a row in the caller's own salon matches.
          const w = (args.where ?? {}) as Record<string, unknown>;
          return Promise.resolve({ count: w.tenantId === 'tenant-A' && w.id === 'own' ? 1 : 0 });
        }
        if (op === 'upsert' || op === 'create') return Promise.resolve({ id: 'r1', autonomy: 'ask', on: true, title: 'x', ...((args.create ?? args.data) as object) });
        return Promise.resolve(null);
      },
    });
  return new Proxy({}, { get: (_t, name: string) => model(name) }) as never;
}

const audits: unknown[] = [];
const audit = { log: async (x: unknown) => { audits.push(x); } } as never;
const svc = (q: Query[], rows?: Record<string, unknown[]>) => new AiOfficeService(recordingPrisma(q, rows), audit);

const owner = (tenantId: string): AuthenticatedUser => ({ userId: 'u1', tenantId, role: 'SALON_ADMIN', email: 'a@b.c' } as unknown as AuthenticatedUser);
const staff = (tenantId: string, staffRole: string): AuthenticatedUser => ({ userId: 'u2', tenantId, role: 'STAFF', staffRole, email: 's@b.c' } as unknown as AuthenticatedUser);

function wheres(args: unknown): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  const walk = (v: unknown) => {
    if (!v || typeof v !== 'object') return;
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      if (k === 'where' && val && typeof val === 'object') out.push(val as Record<string, unknown>);
      else walk(val);
    }
  };
  walk(args);
  return out;
}

function expectFenced(queries: Query[], tenantId: string) {
  expect(queries.length).toBeGreaterThan(0);
  for (const q of queries) {
    if (q.model === 'tenant') {
      expect((q.args.where as Record<string, unknown>).id).toBe(tenantId);
      continue;
    }
    const ws = wheres(q.args);
    if (q.op === 'create') {
      expect((q.args.data as Record<string, unknown>).tenantId).toBe(tenantId);
      continue;
    }
    if (q.op === 'upsert') {
      expect(JSON.stringify(q.args.where)).toContain(tenantId);
      expect((q.args.create as Record<string, unknown>).tenantId).toBe(tenantId);
      continue;
    }
    expect(ws.length).toBeGreaterThan(0);
    expect(ws[0].tenantId).toBe(tenantId);
  }
}

describe('AI office — every query stays inside the caller\'s salon', () => {
  it('team, approvals, brief and activity all fence by tenantId', async () => {
    const q: Query[] = [];
    const s = svc(q);
    await s.agents(owner('tenant-A'));
    await s.approvals(owner('tenant-A'));
    await s.brief(owner('tenant-A'));
    await s.activity(owner('tenant-A'));
    expectFenced(q, 'tenant-A');
    expect(q.some((x) => x.model === 'scheduledPost')).toBe(true);
    expect(q.some((x) => x.model === 'payment')).toBe(true);
    expect(q.some((x) => x.model === 'auditLog')).toBe(true);
  });

  it('writes are fenced too', async () => {
    const q: Query[] = [];
    const s = svc(q);
    await s.setAgent(owner('tenant-A'), 'may', { autonomy: 'small' });
    await s.assign(owner('tenant-A'), { agent: 'thu', text: 'Lên bài cho tuần sau' });
    await s.decide(owner('tenant-A'), 'task:own', 'approve');
    await s.decide(owner('tenant-A'), 'callback:own', 'done');
    expectFenced(q, 'tenant-A');
  });

  it('salon B cannot approve or close salon A\'s work (no row matches → 404)', async () => {
    const q: Query[] = [];
    const s = svc(q);
    await expect(s.decide(owner('tenant-B'), 'task:own', 'approve')).rejects.toBeInstanceOf(NotFoundException);
    await expect(s.decide(owner('tenant-B'), 'callback:own', 'done')).rejects.toBeInstanceOf(NotFoundException);
    for (const x of q) expect(wheres(x.args)[0].tenantId).toBe('tenant-B');
  });

  it('the tenant comes from the token, never from the request', async () => {
    const q: Query[] = [];
    await svc(q).approvals({ ...owner('tenant-A'), tenantId: 'tenant-A' } as AuthenticatedUser);
    expect(q.every((x) => JSON.stringify(x.args).includes('tenant-A'))).toBe(true);
    expect(q.some((x) => JSON.stringify(x.args).includes('tenant-B'))).toBe(false);
  });
});

describe('AI office — who may open it', () => {
  it('owner and manager yes; technician, receptionist and chat staff no', async () => {
    const s = svc([]);
    await expect(s.agents(staff('tenant-A', 'MANAGER'))).resolves.toBeTruthy();
    for (const r of ['TECHNICIAN', 'RECEPTIONIST', 'CHAT', 'WAITER', 'KITCHEN']) {
      await expect(s.agents(staff('tenant-A', r))).rejects.toBeInstanceOf(ForbiddenException);
    }
  });

  it('only the owner changes how much an assistant may do alone', async () => {
    await expect(svc([]).setAgent(staff('tenant-A', 'MANAGER'), 'may', { autonomy: 'auto' })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('bad input is refused', async () => {
    const s = svc([]);
    await expect(s.setAgent(owner('tenant-A'), 'nobody', { autonomy: 'ask' })).rejects.toBeInstanceOf(NotFoundException);
    await expect(s.setAgent(owner('tenant-A'), 'may', { autonomy: 'everything' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(s.decide(owner('tenant-A'), 'post:own', 'approve')).rejects.toBeInstanceOf(BadRequestException);
    await expect(s.assign(owner('tenant-A'), { agent: 'thu', text: '   ' })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('important actions are audited with tenant and user', async () => {
    audits.length = 0;
    await svc([]).setAgent(owner('tenant-A'), 'kim', { on: false });
    expect(audits).toEqual([expect.objectContaining({ tenantId: 'tenant-A', userId: 'u1', action: 'ai_office.agent_updated' })]);
  });
});

describe('AI office — hidden until launch', () => {
  it('is a platform-managed switch, off for every salon by default', () => {
    const def = FEATURE_DEFS.find((f) => f.key === 'aiOffice');
    expect(def).toBeDefined();
    expect(def!.default).toBe('platform');
    expect(def!.hrefs).toEqual(['/salon/office']);
    expect(OPEN_BY_DEFAULT).not.toContain('aiOffice');
    expect(resolvePolicy({}).aiOffice).toBe('platform');
  });

  it('no plan opens it before launch', () => {
    for (const plan of ['Basic', 'Pro', 'Premium', 'Enterprise', null]) {
      expect(planFeatureDefaults(plan, { hotlineLive: true }).has('aiOffice')).toBe(false);
      expect(resolvePolicy({}, () => true, planFeatureDefaults(plan, { hotlineLive: true })).aiOffice).toBe('platform');
    }
  });

  it('every route is behind the switch', () => {
    expect(Reflect.getMetadata(FEATURE_KEY_META, AiOfficeController)).toEqual(['aiOffice']);
  });
});

describe('AI office — the team', () => {
  it('ten assistants, unique keys, everyone starts at "always ask"', async () => {
    expect(AGENTS.map((a) => a.key)).toEqual([...AGENT_KEYS]);
    const r = await svc([]).agents(owner('tenant-A'));
    expect(r.agents).toHaveLength(10);
    expect(r.agents.every((a) => a.autonomy === 'ask')).toBe(true);
  });

  it('spending money never goes past "small"', () => {
    expect(clampAutonomy('khoa', 'auto')).toBe('small');
    expect(clampAutonomy('ha', 'auto')).toBe('auto');
  });
});

describe('AI office GĐ2–4 — marketing room, proposals, sources, segments, strips', () => {
  it('every new read is fenced by tenantId', async () => {
    const q: Query[] = [];
    const s = svc(q);
    await s.marketing(owner('tenant-A'));
    await s.sources(owner('tenant-A'), 30);
    await s.segments(owner('tenant-A'));
    await s.strip(owner('tenant-A'), 'calendar');
    await s.strip(owner('tenant-A'), 'inbox');
    await s.strip(owner('tenant-A'), 'posts');
    expectFenced(q, 'tenant-A');
    expect(q.some((x) => x.model === 'marketingSpend')).toBe(true);
    expect(q.some((x) => x.model === 'customer')).toBe(true);
  });

  it('a proposal is written into the caller\'s salon only, and audited', async () => {
    const q: Query[] = [];
    audits.length = 0;
    await svc(q).propose(owner('tenant-A'), { kind: 'ad_budget', title: 'Quảng cáo combo tháng 12', dailyCents: 1500, days: 14 });
    expectFenced(q, 'tenant-A');
    const created = q.find((x) => x.op === 'create')!;
    expect((created.args.data as Record<string, unknown>).agentKey).toBe('khoa');
    expect((created.args.data as Record<string, unknown>).status).toBe('pending');
    expect((created.args.data as { payload: { totalCents: number } }).payload.totalCents).toBe(21000);
    expect(audits).toEqual([expect.objectContaining({ tenantId: 'tenant-A', action: 'ai_office.proposed' })]);
  });

  it('an ad budget must be a real amount over 1–90 days; staff cannot file proposals', async () => {
    const s = svc([]);
    await expect(s.propose(owner('tenant-A'), { kind: 'ad_budget', title: 'x', dailyCents: 0, days: 7 })).rejects.toBeInstanceOf(BadRequestException);
    await expect(s.propose(owner('tenant-A'), { kind: 'ad_budget', title: 'x', dailyCents: 1000, days: 365 })).rejects.toBeInstanceOf(BadRequestException);
    await expect(s.propose(owner('tenant-A'), { kind: 'callback', title: 'x' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(s.propose(staff('tenant-A', 'MANAGER'), { kind: 'note', title: 'x' })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('media proposals keep only public https links', async () => {
    const q: Query[] = [];
    await svc(q).propose(owner('tenant-A'), { kind: 'media', title: 'Video combo', media: ['https://cdn.x/a.mp4', 'http://evil/b.jpg', 'javascript:alert(1)'] });
    const created = q.find((x) => x.op === 'create')!;
    expect((created.args.data as { payload: { media: string[] } }).payload.media).toEqual(['https://cdn.x/a.mp4']);
  });

  it('unknown strip page is refused', async () => {
    await expect(svc([]).strip(owner('tenant-A'), 'pos')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('booking channels read in plain groups', () => {
    expect(sourceKey('plugin')).toBe('website');
    expect(sourceKey('hosted')).toBe('booking_link');
    expect(sourceKey('hotline')).toBe('hotline');
    expect(sourceKey(null)).toBe('unknown');
    expect(sourceKey('weird')).toBe('other');
  });
});

describe('AI office — assistant profiles (rt332)', () => {
  it('every profile read is fenced by tenantId, for every assistant', async () => {
    for (const k of ['thu', 'lan', 'ha', 'vy', 'may', 'ngoc', 'khoa', 'tu', 'nam', 'kim']) {
      const q: Query[] = [];
      const r = await svc(q).profile(owner('tenant-A'), k);
      expect(r.key).toBe(k);
      expectFenced(q, 'tenant-A');
    }
  });
  it('unknown assistant → 404', async () => {
    await expect(svc([]).profile(owner('tenant-A'), 'x')).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('AI office — Thư turns a job into a draft (rt335)', () => {
  afterEach(() => { llmReply.text = null; });

  it('model unreachable: the job still lands in the tray, word for word, in the caller\'s salon', async () => {
    const q: Query[] = [];
    const r = await svc(q).assign(owner('tenant-A'), { agent: 'thu', text: 'Lên bài Noel' });
    expect(r.drafted).toBe(false);
    const c = q.find((x) => x.op === 'create')!;
    expect((c.args.data as Record<string, unknown>).tenantId).toBe('tenant-A');
    expect((c.args.data as Record<string, unknown>).status).toBe('pending');
  });

  it('a post draft goes to the tray for Mây, never straight out', async () => {
    llmReply.text = '{"kind":"post","title":"Bài Noel","draft":"Noel này tiệm có mẫu móng đỏ nhung, đặt lịch trên trang của tiệm nhé.","segment":null,"reply":"Em đã soạn bài."}';
    const q: Query[] = [];
    const r = await svc(q).assign(owner('tenant-A'), { agent: 'thu', text: 'Lên bài Noel' });
    expect(r).toEqual(expect.objectContaining({ drafted: true, kind: 'post', agent: 'may', status: 'pending' }));
    expect(q.some((x) => x.model === 'scheduledPost')).toBe(false); // nothing on the board until approved
    expectFenced(q, 'tenant-A');
  });

  it('approving the draft puts it on the team board as a DRAFT, in the same salon', async () => {
    const q: Query[] = [];
    const r = await svc(q).decide(owner('tenant-A'), 'task:own', 'approve');
    expect(r.status).toBe('approved');
    const post = q.find((x) => x.model === 'scheduledPost' && x.op === 'create')!;
    expect(post.args.data).toEqual(expect.objectContaining({ tenantId: 'tenant-A', status: 'draft', stage: 'writing' }));
    expectFenced(q, 'tenant-A');
  });
});

describe('AI office — client photos (rt336)', () => {
  it('reads and hands over only the caller\'s own photos', async () => {
    const q: Query[] = [];
    await svc(q).clientPhotos(owner('tenant-A'));
    await expect(svc(q).useClientPhoto(owner('tenant-A'), { feedbackId: 'f1', consent: true })).rejects.toBeInstanceOf(NotFoundException);
    expectFenced(q, 'tenant-A');
  });
  it('never without the owner\'s word that the client agreed', async () => {
    await expect(svc([]).useClientPhoto(owner('tenant-A'), { feedbackId: 'f1' })).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('AI office — Khoa reads only the caller\'s ad account (rt338)', () => {
  it('every read names the caller\'s salon; no account = nothing invented', async () => {
    const q: Query[] = [];
    const r = await svc(q).ads(owner('tenant-A'));
    expect(r.connected).toBe(false);
    expect(r.campaigns).toEqual([]);
    expect(q.length).toBeGreaterThan(0);
    for (const x of q) expect(JSON.stringify(x.args)).toContain('tenant-A');
    expect(q.some((x) => JSON.stringify(x.args).includes('tenant-B'))).toBe(false);
  });
  it('an ads alert cannot be filed by hand', async () => {
    await expect(svc([]).propose(owner('tenant-A'), { kind: 'ads_alert', title: 'x' })).rejects.toBeInstanceOf(BadRequestException);
  });
});

