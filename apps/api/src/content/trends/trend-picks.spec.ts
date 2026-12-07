import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { TrendPicksService } from './trend-picks.service';
import type { AuthenticatedUser } from '../../common/tenant/tenant-context';

/**
 * rt344: the client picks trending samples through the plan link. A pick must
 * name a card in THIS salon's feed; every query carries the salon's tenantId;
 * only the Lumio team moves a pick along.
 */
type Q = { model: string; op: string; args: Record<string, unknown> };
const A = 'tenant-A';
const card = { id: 'yt:abc', source: 'youtube', title: 'Press-on test', url: 'https://youtube.com/shorts/abc', thumbUrl: null, durationSec: 14, countLabel: '7.4M', perDayLabel: null, ageLabel: null, matchesService: null };

function db(q: Q[], deleted = 1) {
  const model = (name: string) => new Proxy({}, {
    get: (_t, op: string) => (args: Record<string, unknown> = {}) => {
      q.push({ model: name, op, args });
      if (op === 'findMany') return Promise.resolve([{ trendId: 'yt:abc', status: 'picked', note: 'màu đỏ', byName: 'Linh', id: 'p1', source: 'youtube', title: 't', url: 'u', createdAt: new Date() }]);
      if (op === 'upsert') return Promise.resolve({ id: 'p1' });
      if (op === 'deleteMany') return Promise.resolve({ count: deleted });
      if (op === 'updateMany') return Promise.resolve({ count: (args.where as Record<string, unknown>).tenantId === A ? 1 : 0 });
      return Promise.resolve(null);
    },
  });
  return new Proxy({}, { get: (_t, n: string) => model(n) }) as never;
}
const trends = { samplesForTenant: jest.fn(async (t: string) => (t === A ? [card] : [])) } as never;
const chat = { alertTeam: jest.fn(async () => undefined) } as never;
const owner = { userId: 'u1', tenantId: A, role: 'SALON_ADMIN' } as unknown as AuthenticatedUser;
const support = { ...owner, supportSession: true } as AuthenticatedUser;

function fenced(q: Q[]) {
  for (const x of q.filter((y) => y.model === 'contentTrendPick')) {
    const w = (x.args.where ?? {}) as Record<string, unknown>;
    const t = (w.tenantId ?? (w.tenantId_trendId as Record<string, unknown> | undefined)?.tenantId);
    expect(t).toBe(A);
    if (x.op === 'upsert') expect((x.args.create as Record<string, unknown>).tenantId).toBe(A);
  }
}

describe('rt344 — trending samples through the plan link', () => {
  it('shows the salon\'s own cards with its own picks', async () => {
    const q: Q[] = [];
    const r = await new TrendPicksService(db(q), trends, chat).samplesForLink(A);
    expect(r.items[0].pick).toEqual({ status: 'picked', note: 'màu đỏ', by: 'Linh' });
    fenced(q);
  });
  it('a pick needs a name and a card that is in this salon\'s feed', async () => {
    const s = new TrendPicksService(db([]), trends, chat);
    await expect(s.pickFromLink(A, 'yt:abc', ' ', '')).rejects.toBeInstanceOf(BadRequestException);
    await expect(s.pickFromLink(A, 'https://evil.test', 'Linh', '')).rejects.toBeInstanceOf(NotFoundException);
    await expect(s.pickFromLink('tenant-B', 'yt:abc', 'Linh', '')).rejects.toBeInstanceOf(NotFoundException);
  });
  it('picking files the card\'s own address, fenced, and tells the team', async () => {
    const q: Q[] = [];
    await new TrendPicksService(db(q), trends, chat).pickFromLink(A, 'yt:abc', 'Linh', 'làm màu đỏ nhung');
    const up = q.find((x) => x.op === 'upsert')!;
    expect((up.args.create as Record<string, unknown>).url).toBe(card.url);
    expect((chat as unknown as { alertTeam: jest.Mock }).alertTeam).toHaveBeenCalledWith(A, 'general', expect.stringContaining('Press-on'), 'Linh');
    fenced(q);
  });
  it('unpick only while the team has not started', async () => {
    await expect(new TrendPicksService(db([], 0), trends, chat).unpickFromLink(A, 'yt:abc')).rejects.toBeInstanceOf(NotFoundException);
    const q: Q[] = [];
    await new TrendPicksService(db(q, 1), trends, chat).unpickFromLink(A, 'yt:abc');
    expect((q[0].args.where as Record<string, unknown>).status).toBe('picked');
    fenced(q);
  });
  it('only the Lumio team moves a pick; another salon\'s pick is not found', async () => {
    const s = new TrendPicksService(db([]), trends, chat);
    await expect(s.setStatus(owner, 'p1', 'done')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(s.setStatus(support, 'p1', 'nope')).rejects.toBeInstanceOf(BadRequestException);
    await expect(s.setStatus({ ...support, tenantId: 'tenant-B' } as AuthenticatedUser, 'p1', 'done')).rejects.toBeInstanceOf(NotFoundException);
    await expect(s.setStatus(support, 'p1', 'doing')).resolves.toEqual({ ok: true });
  });
  it('inside the app: the login is the salon and the name; staff only look', async () => {
    const staff = { ...owner, role: 'STAFF' } as unknown as AuthenticatedUser;
    await expect(new TrendPicksService(db([]), trends, chat).pickForUser(staff, 'yt:abc', '')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(new TrendPicksService(db([]), trends, chat).unpickForUser(staff, 'yt:abc')).rejects.toBeInstanceOf(ForbiddenException);
    const q: Q[] = [];
    const s = new TrendPicksService(db(q), trends, chat);
    await s.pickForUser({ ...owner, email: 'hang@zb.test' } as AuthenticatedUser, 'yt:abc', 'màu đỏ');
    const up = q.find((x) => x.op === 'upsert')!;
    expect((up.args.create as Record<string, unknown>).byName).toBe('hang');
    fenced(q);
    await expect(s.pickForUser({ ...owner, tenantId: 'tenant-B' } as AuthenticatedUser, 'yt:abc', '')).rejects.toBeInstanceOf(NotFoundException);
  });
});
