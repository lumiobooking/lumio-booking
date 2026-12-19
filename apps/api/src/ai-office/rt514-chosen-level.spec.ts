import { AiAutonomyService } from './ai-autonomy.service';
import { reviewAutoMinStars } from './autonomy';

/**
 * rt514 — Google review replies stopped posting for every salon that had the
 * AI office open but had never set Vy's level: levelFor() fell back to 'ask'.
 * chosenLevelFor() only answers when the owner actually picked a level.
 */
function svc(open: boolean, rows: Array<{ key: string; autonomy: string; on: boolean }>) {
  const prisma = { aiAgent: { findMany: jest.fn().mockResolvedValue(rows) } };
  const policy = { resolve: jest.fn().mockResolvedValue({ aiOffice: open ? 'salon' : 'off' }) };
  return new AiAutonomyService(prisma as never, policy as never);
}

describe('rt514 chosenLevelFor', () => {
  it('office closed: null, the reviews switch decides', async () => {
    expect(await svc(false, []).chosenLevelFor('t1', 'vy')).toBeNull();
  });
  it('office open, Vy never set: null — not the default "ask"', async () => {
    const s = svc(true, []);
    expect(await s.levelFor('t1', 'vy')).toBe('ask');
    expect(await s.chosenLevelFor('t1', 'vy')).toBeNull();
    expect(reviewAutoMinStars(null, 4, false)).toBe(4);
  });
  it('owner chose "ask": replies wait', async () => {
    const lvl = await svc(true, [{ key: 'vy', autonomy: 'ask', on: true }]).chosenLevelFor('t1', 'vy');
    expect(lvl).toBe('ask');
    expect(reviewAutoMinStars(lvl, 4, false)).toBeNull();
  });
  it('owner switched Vy off: replies wait', async () => {
    expect(await svc(true, [{ key: 'vy', autonomy: 'auto', on: false }]).chosenLevelFor('t1', 'vy')).toBe('ask');
  });
  it('owner chose "auto": posts from 4 stars even if the old switch said approve first', async () => {
    const lvl = await svc(true, [{ key: 'vy', autonomy: 'auto', on: true }]).chosenLevelFor('t1', 'vy');
    expect(reviewAutoMinStars(lvl, 4, true)).toBe(4);
  });
  it('is per tenant: another salon\'s choice does not leak', async () => {
    const prisma = { aiAgent: { findMany: jest.fn().mockImplementation(({ where }: { where: { tenantId: string } }) => Promise.resolve(where.tenantId === 'a' ? [{ key: 'vy', autonomy: 'ask', on: true }] : [])) } };
    const policy = { resolve: jest.fn().mockResolvedValue({ aiOffice: 'salon' }) };
    const s = new AiAutonomyService(prisma as never, policy as never);
    expect(await s.chosenLevelFor('a', 'vy')).toBe('ask');
    expect(await s.chosenLevelFor('b', 'vy')).toBeNull();
  });
});
