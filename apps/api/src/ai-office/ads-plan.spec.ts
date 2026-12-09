import 'reflect-metadata';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { fillIds, metaCalls, planProblems, shouldPause, withUtm, writesEnabled, type PlanInput } from './ads-plan';
import { AdsPlanService } from './ads-plan.service';
import { AdsPlanController } from './ads-plan.controller';
import { FEATURE_KEY_META } from '../feature-policy/requires-feature.decorator';
import type { AuthenticatedUser } from '../common/tenant/tenant-context';

const plan = (o: Partial<PlanInput> = {}): PlanInput => ({
  name: 'Holiday booking', dailyCents: 1000, days: 8, startDay: '2026-12-09', address: '3929 E Main St, Mesa, AZ 85205',
  radiusMi: 6, ageMin: 20, ageMax: 60, gender: 'women', destination: 'https://vyvynailsaz.com/booking/',
  message: 'Holiday nails in Mesa — new clients $5 off $35+. Book online in a minute.', headline: 'Holiday nails', imageUrl: 'https://m/a.jpg', ...o,
});
const approved = { dailyCents: 1000, until: '2026-12-20', title: 'Ads $10/day' };

describe('rt363 the rails on a plan', () => {
  it('a plan inside the approved budget passes', () => {
    expect(planProblems(plan(), approved)).toEqual([]);
  });
  it('no approved budget, over the daily cap, past its end date: refused, never trimmed', () => {
    expect(planProblems(plan(), null).join()).toMatch(/chưa duyệt ngân sách/);
    expect(planProblems(plan({ dailyCents: 1500 }), approved).join()).toMatch(/vượt mức chủ đã duyệt/);
    expect(planProblems(plan({ days: 20 }), approved).join()).toMatch(/quá hạn ngân sách/);
  });
  it('targeting, link and content are checked', () => {
    expect(planProblems(plan({ radiusMi: 60 }), approved).join()).toMatch(/Bán kính/);
    expect(planProblems(plan({ ageMin: 16 }), approved).join()).toMatch(/18–65/);
    expect(planProblems(plan({ destination: 'http://x' }), approved).join()).toMatch(/https/);
    expect(planProblems(plan({ address: ' ' }), approved).join()).toMatch(/địa chỉ/);
  });
});

describe('rt363 what is sent to Meta', () => {
  const calls = metaCalls(plan(), { act: 'act_1', pageId: 'pg1', startIso: '2026-12-09T07:00:00.000Z', endIso: '2026-12-17T06:59:00.000Z' });
  it('everything is created PAUSED', () => {
    expect(calls.map((c) => c.step)).toEqual(['campaign', 'adset', 'creative', 'ad']);
    expect(calls[0].body.status).toBe('PAUSED');
    expect(calls[1].body.status).toBe('PAUSED');
    expect(calls[3].body.status).toBe('PAUSED');
  });
  it('a lifetime budget with an end date: Meta cannot spend more than daily × days', () => {
    expect(calls[1].body).toMatchObject({ lifetime_budget: 8000, end_time: '2026-12-17T06:59:00.000Z', optimization_goal: 'LANDING_PAGE_VIEWS' });
    expect(calls[1].body).not.toHaveProperty('daily_budget');
  });
  it('the salon’s address and radius, women only, no Audience Network, Advantage audience off', () => {
    const t = calls[1].body.targeting as Record<string, unknown>;
    expect(t.geo_locations).toEqual({ custom_locations: [{ address_string: '3929 E Main St, Mesa, AZ 85205', radius: 6, distance_unit: 'mile' }], location_types: ['home', 'recent'] });
    expect(t.genders).toEqual([2]);
    expect(t.publisher_platforms).toEqual(['facebook', 'instagram']);
    expect(t.targeting_automation).toEqual({ advantage_audience: 0 });
  });
  it('the booking link carries Lumio’s source marks', () => {
    expect(withUtm('https://vyvynailsaz.com/booking/', 'Holiday booking')).toBe('https://vyvynailsaz.com/booking/?utm_source=facebook&utm_medium=paid&utm_campaign=holiday-booking');
    const link = ((calls[2].body.object_story_spec as { link_data: { link: string } }).link_data.link);
    expect(link).toMatch(/utm_medium=paid/);
  });
  it('fills the ids from earlier answers', () => {
    expect(fillIds(calls[3].body, { adset_id: '77', creative_id: '88' })).toMatchObject({ adset_id: '77', creative: { creative_id: '88' } });
  });
});

describe('rt363 when writes may go to Meta', () => {
  it('needs both Lumio’s switch and Meta’s ads_management grant', () => {
    expect(writesEnabled({}, ['ads_management']).ok).toBe(false);
    expect(writesEnabled({ META_ADS_WRITE_ENABLED: 'true' }, ['ads_read']).ok).toBe(false);
    expect(writesEnabled({ META_ADS_WRITE_ENABLED: 'true' }, ['ads_management']).ok).toBe(true);
  });
  it('the daily rail pauses only a live plan that overspent', () => {
    expect(shouldPause({ status: 'live', dailyCents: 1000 }, 1200)).toBe(true);
    expect(shouldPause({ status: 'live', dailyCents: 1000 }, 1100)).toBe(false);
    expect(shouldPause({ status: 'paused', dailyCents: 1000 }, 5000)).toBe(false);
  });
});

// ---------------------------------------------------------------- service

type Q = { model: string; op: string; args: Record<string, unknown> };
function db(log: Q[], planRow: Record<string, unknown> | null) {
  return new Proxy({}, { get: (_t, model: string) => new Proxy({}, { get: (_x, op: string) => async (args: Record<string, unknown> = {}) => {
    log.push({ model, op, args });
    const w = (args.where ?? {}) as Record<string, unknown>;
    if (model === 'tenant') return { timezone: 'America/Phoenix', name: 'Vy Vy', slug: 'vy-vy-nails' };
    if (model === 'aiTask' && op === 'findMany') return [{ title: 'Ads', payload: { dailyCents: 1000, days: 12 }, decidedAt: new Date('2026-12-08T12:00:00Z') }];
    if (model === 'adPlan' && op === 'findFirst') return w.tenantId === 'tenant-A' && planRow && w.id === 'p1' ? planRow : null;
    if (model === 'marketingChannelConnection') return null; // not connected
    if (model === 'messengerPage') return { pageId: 'pg1' };
    if (model === 'setting') return { value: { address: '3929 E Main St, Mesa, AZ' } };
    if (op === 'findMany') return [];
    if (op === 'updateMany') return { count: 1 };
    if (op === 'create') return { id: 'p1' };
    return null;
  } }) }) as never;
}
const audit = { log: async () => undefined } as never;
const owner = (t: string) => ({ userId: 'u1', tenantId: t, role: 'SALON_ADMIN', email: 'o@x' } as unknown as AuthenticatedUser);
const manager = (t: string) => ({ userId: 'u2', tenantId: t, role: 'STAFF', staffRole: 'MANAGER' } as unknown as AuthenticatedUser);
const tech = (t: string) => ({ userId: 'u3', tenantId: t, role: 'STAFF', staffRole: 'TECHNICIAN' } as unknown as AuthenticatedUser);

describe('rt363 the service', () => {
  const fetchSpy = jest.spyOn(global, 'fetch');
  afterEach(() => fetchSpy.mockClear());

  it('is behind the AI office switch', () => {
    expect(Reflect.getMetadata(FEATURE_KEY_META, AdsPlanController)).toEqual(['aiOffice']);
  });

  it('a launch with nothing connected is a DRY RUN: the requests are stored, nothing is sent', async () => {
    const log: Q[] = [];
    const s = new AdsPlanService(db(log, { id: 'p1', status: 'approved', input: { ...plan(), startDay: '2026-12-10' } }), audit);
    const r = await s.launch(owner('tenant-A'), 'p1');
    expect(r).toMatchObject({ dryRun: true });
    expect(fetchSpy).not.toHaveBeenCalled();
    const up = log.find((x) => x.model === 'adPlan' && x.op === 'updateMany')!.args as { where: Record<string, unknown>; data: { status: string; calls: unknown[] } };
    expect(up.where).toMatchObject({ id: 'p1', tenantId: 'tenant-A' });
    expect(up.data.status).toBe('dry_run');
    expect(up.data.calls).toHaveLength(4);
  });

  it('only the owner approves, starts or stops; a manager drafts; a technician is out', async () => {
    const s = new AdsPlanService(db([], { id: 'p1', status: 'draft', input: plan() }), audit);
    await expect(s.approve(manager('tenant-A'), 'p1')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(s.launch(manager('tenant-A'), 'p1')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(s.create(manager('tenant-A'), plan() as never)).resolves.toEqual({ id: 'p1' });
    await expect(s.list(tech('tenant-A'))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('an unapproved plan cannot start, and a plan over budget cannot be approved', async () => {
    const s = new AdsPlanService(db([], { id: 'p1', status: 'draft', input: plan() }), audit);
    await expect(s.launch(owner('tenant-A'), 'p1')).rejects.toBeInstanceOf(BadRequestException);
    const s2 = new AdsPlanService(db([], { id: 'p1', status: 'draft', input: plan({ dailyCents: 5000 }) }), audit);
    await expect(s2.approve(owner('tenant-A'), 'p1')).rejects.toThrow(/vượt mức/);
  });

  it('another salon’s plan is "not found"; every plan query carries the caller’s tenant', async () => {
    const log: Q[] = [];
    const s = new AdsPlanService(db(log, { id: 'p1', status: 'approved', input: plan() }), audit);
    await expect(s.approve(owner('tenant-B'), 'p1')).rejects.toBeInstanceOf(NotFoundException);
    await expect(s.stop(owner('tenant-B'), 'p1')).rejects.toBeInstanceOf(NotFoundException);
    await s.list(owner('tenant-A'));
    for (const x of log.filter((q) => ['adPlan', 'aiTask', 'marketingChannelConnection', 'setting', 'messengerPage'].includes(q.model))) {
      expect(JSON.stringify(x.args)).toMatch(/"tenantId":"tenant-[AB]"/);
    }
  });

  it('the list never carries the token', async () => {
    const s = new AdsPlanService(db([], null), audit);
    const r = await s.list(owner('tenant-A'));
    expect(JSON.stringify(r)).not.toMatch(/token|credential/i);
  });
});
