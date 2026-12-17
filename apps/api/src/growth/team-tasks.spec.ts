import { cleanTask, doneInMonth, suggestTasks, weekStart, type TeamTask } from './team-tasks';

const T = (o: Partial<TeamTask>): TeamTask => cleanTask({ title: 'x', ...o }, { id: o.id ?? 'a', createdAt: '2026-12-01T00:00:00Z', ...o }) as TeamTask;

describe('rt475 — the team\'s week', () => {
  it('cleans a task; no title, no task', () => {
    expect(cleanTask({ title: '  ' })).toBeNull();
    const t = cleanTask({ title: ' Đăng 3 ảnh  dịch vụ ', due: '2026-12-19T10:00', owner: 'Hằng', status: 'nope' }, { id: 'a' })!;
    expect(t).toMatchObject({ title: 'Đăng 3 ảnh dịch vụ', due: '2026-12-19', owner: 'Hằng', status: 'todo', client: true, doneAt: null });
  });

  it('reopening clears the done stamp', () => {
    const done = T({ status: 'done', doneAt: '2026-12-10T00:00:00Z', doneBy: 'Hằng' });
    expect(cleanTask({ status: 'todo' }, done)).toMatchObject({ status: 'todo', doneAt: null, doneBy: null });
  });

  it('rt481: the open tasks of the plan stage the salon is in come first; what waits on the salon becomes a reminder', () => {
    const s = suggestTasks({ stage: { no: 2, name: 'Khách nhanh', tasks: [{ t: 'Nhắn mời khách cũ quay lại', state: 'todo' }, { t: 'Trả lời mọi đánh giá', state: 'done' }, { t: 'Ảnh thật lên Google Maps', state: 'client' }] } }, []);
    expect(s.map((x) => [x.title, x.source])).toEqual([['Nhắn mời khách cũ quay lại', 'stage:2:0'], ['Nhắc tiệm: Ảnh thật lên Google Maps', 'stage:2:2']]);
  });

  it('week starts on Monday', () => {
    expect(weekStart('2026-12-17')).toBe('2026-12-14');
    expect(weekStart('2026-12-14')).toBe('2026-12-14');
    expect(weekStart('2026-12-20')).toBe('2026-12-14');
  });

  it('the client sees only done, client-visible tasks of the month', () => {
    const list = [
      T({ id: '1', title: 'A', status: 'done', doneAt: '2026-12-16T09:00:00Z', owner: 'Hằng' }),
      T({ id: '2', title: 'Nội bộ', status: 'done', doneAt: '2026-12-16T09:00:00Z', client: false }),
      T({ id: '3', title: 'Chưa xong' }),
      T({ id: '4', title: 'Tháng trước', status: 'done', doneAt: '2026-11-30T09:00:00Z' }),
    ];
    expect(doneInMonth(list, '2026-12')).toEqual([{ title: 'A', detail: '', owner: 'Hằng', at: '2026-12-16' }]);
  });

  it('suggests from the report, not twice', () => {
    const s = suggestTasks({
      worstLeak: { key: 'chat', symptom: 'Nhiều tin nhắn nhưng không đặt lịch', lumio: 'Cho AI gửi link đặt lịch' },
      rollout: [{ key: 'maps', no: 2, name: 'Google Maps', work: 'Danh mục', status: 'client' }, { key: 'area', no: 1, name: 'Nghiên cứu khu vực', work: 'Đối thủ', status: 'todo' }],
      owe: [{ item: 'Google Maps', detail: 'Cấp quyền' }],
      checks: [{ key: 'menu', state: 'warn', title: 'Dịch vụ', fix: 'Nhập dịch vụ' }],
    }, [T({ source: 'step:area' })]);
    expect(s.map((x) => x.source)).toEqual(['leak:chat', 'owe:Google Maps', 'check:menu']);
    expect(s[0].title).toBe('Sửa chỗ mất khách: nhiều tin nhắn nhưng không đặt lịch');
  });
});

// ------------------------------------------------------------- isolation
import { UserRole } from '@prisma/client';
import { GrowthService } from './growth.service';

describe('rt475 — one salon\'s list never touches another\'s', () => {
  function make() {
    const rows = new Map<string, unknown>();
    const db: any = {
      setting: {
        findUnique: jest.fn(async ({ where }: any) => (rows.has(`${where.tenantId_key.tenantId}|${where.tenantId_key.key}`) ? { value: rows.get(`${where.tenantId_key.tenantId}|${where.tenantId_key.key}`) } : null)),
        upsert: jest.fn(async ({ where, create }: any) => { rows.set(`${where.tenantId_key.tenantId}|${where.tenantId_key.key}`, create.value); return {}; }),
      },
      user: { findUnique: jest.fn(async () => ({ firstName: 'Hằng', email: 'h@lumio.com' })) },
    };
    return { svc: new GrowthService(db as never), rows };
  }
  const A = { userId: 'u1', role: UserRole.SALON_ADMIN, tenantId: 'tA' } as never;
  const B = { userId: 'u2', role: UserRole.SALON_ADMIN, tenantId: 'tB' } as never;

  it('adds to its own row; the other salon cannot tick or delete it', async () => {
    const { svc, rows } = make();
    const t = await svc.addTask(A, { title: 'Đăng 3 ảnh dịch vụ' });
    expect(t.owner).toBe('Hằng');
    expect([...rows.keys()]).toEqual(['tA|team_tasks']);
    await expect(svc.updateTask(B, t.id, { status: 'done' })).rejects.toThrow('Không tìm thấy');
    await expect(svc.removeTask(B, t.id)).rejects.toThrow('Không tìm thấy');
    const done = await svc.updateTask(A, t.id, { status: 'done' });
    expect(done).toMatchObject({ status: 'done', doneBy: 'Hằng' });
    expect(done.doneAt).toBeTruthy();
  });
});
