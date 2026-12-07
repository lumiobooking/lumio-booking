import 'reflect-metadata';
import { ForbiddenException, NotFoundException, BadRequestException } from '@nestjs/common';
import { AiOfficeService } from './ai-office.service';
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
