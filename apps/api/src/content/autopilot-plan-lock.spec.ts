import { AutopilotService } from './autopilot.service';

/**
 * rt366: saving settings starts a planning run and "Lên lịch" starts another;
 * run together they gave the same photos to two posts. One run per salon now.
 */
describe('autopilot planning — one run per salon at a time', () => {
  function make() {
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const calls: string[] = [];
    const svc = new AutopilotService({} as never, {} as never, {} as never);
    (svc as unknown as { planTenantOnce: (t: string) => Promise<unknown> }).planTenantOnce = async (t: string) => {
      calls.push(t);
      await gate;
      return { planned: 3, short: 0 };
    };
    return { svc, calls, release };
  }

  it('a second run for the same salon while one is going plans nothing', async () => {
    const { svc, calls, release } = make();
    const a = svc.planTenant('tenant-a');
    const b = await svc.planTenant('tenant-a');
    expect(b).toEqual({ planned: 0, short: 0 });
    release();
    expect(await a).toEqual({ planned: 3, short: 0 });
    expect(calls).toEqual(['tenant-a']);
  });

  it('another salon is not held up by it (tenant isolation)', async () => {
    const { svc, calls, release } = make();
    const a = svc.planTenant('tenant-a');
    const b = svc.planTenant('tenant-b');
    release();
    await Promise.all([a, b]);
    expect(calls).toEqual(['tenant-a', 'tenant-b']);
  });

  it('the lock is let go after a run, even a failed one', async () => {
    const svc = new AutopilotService({} as never, {} as never, {} as never);
    let n = 0;
    (svc as unknown as { planTenantOnce: () => Promise<unknown> }).planTenantOnce = async () => {
      n += 1;
      if (n === 1) throw new Error('db down');
      return { planned: 1, short: 0 };
    };
    await expect(svc.planTenant('tenant-a')).rejects.toThrow('db down');
    expect(await svc.planTenant('tenant-a')).toEqual({ planned: 1, short: 0 });
  });
});
