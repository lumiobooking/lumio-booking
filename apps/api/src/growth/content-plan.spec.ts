import { contentPlan, phaseOf, type PlanInput } from './content-plan';

const base: PlanInput = { trade: 'NAIL', services: ['Gel-X Full Set', 'Spa Pedicure', 'Dip Powder'], city: 'Fremantle', phase: 'nen-tang', leak: null, monthStart: '2026-12-01', daysInMonth: 31 };

describe('rt477 content plan', () => {
  it('the first month follows the rollout: booking, past clients, Google Maps, one small ad', () => {
    const p = contentPlan(base);
    expect(p.weeks.map((w) => w.focus)).toEqual(['Khách đặt lịch được ngay', 'Mời khách cũ quay lại', 'Google Maps đủ và đẹp', 'Quảng cáo nhỏ cho 1 dịch vụ']);
    expect(p.weeks[3].to).toBe('2026-12-31');
  });
  it('every item says what it is, what it is about, what it must show, why it matters and how it is measured', () => {
    for (const w of contentPlan(base).weeks) for (const it of w.items) {
      expect(it.kind).toBeTruthy(); expect(it.title).toBeTruthy(); expect(it.value).toBeTruthy(); expect(it.measure).toBeTruthy();
      expect(it.show.length).toBeGreaterThan(0);
    }
  });
  it("uses the salon's own services and city, and never invents a price", () => {
    const txt = JSON.stringify(contentPlan(base));
    expect(txt).toContain('Gel-X Full Set');
    expect(txt).toContain('Fremantle');
    expect(txt).not.toMatch(/\$\d/);
  });
  it('speaks the trade: massage never shows bodies or before/after, food talks about dishes and tables', () => {
    const m = JSON.stringify(contentPlan({ ...base, trade: 'MASSAGE', services: [] }));
    expect(m).toContain('không quay cơ thể khách');
    expect(m).not.toMatch(/trước–sau|before/i);
    const f = contentPlan({ ...base, trade: 'RESTAURANT', services: ['Phở bò'] });
    expect(f.weeks[0].focus).toContain('đặt bàn');
    expect(JSON.stringify(f)).toContain('Phở bò');
  });
  it('falls back to the trade’s usual services when the menu says nothing', () => {
    expect(JSON.stringify(contentPlan({ ...base, services: [] }))).toContain('Pedicure');
  });
  it('leans towards the step where the salon loses most clients', () => {
    expect(contentPlan({ ...base, leak: { key: 'return', label: 'x' } }).lean).toContain('khách cũ');
    expect(contentPlan(base).lean).toBeNull();
  });
  it('the phase comes from the rollout', () => {
    expect(phaseOf([{ no: 2, status: 'done' }])).toBe('nen-tang');
    expect(phaseOf([2, 3, 4, 6].map((no) => ({ no, status: 'done' })))).toBe('tim-thay');
    expect(phaseOf([2, 3, 4, 5, 6, 7].map((no) => ({ no, status: 'done' })))).toBe('giu-khach');
    expect(contentPlan({ ...base, phase: 'giu-khach' }).weeks.length).toBe(4);
  });
});
