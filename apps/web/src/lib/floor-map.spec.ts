import { planFloor, planScale, tableShape } from './floor-map';

const T = (id: string, seats: number, area: string) => ({ id, name: id.toUpperCase(), seats, area });

describe('the drawn floor plan', () => {
  it('sizes tables and chairs by seats and shape', () => {
    expect(tableShape(2)).toMatchObject({ round: true, top: 1, bottom: 1 });
    expect(tableShape(4)).toMatchObject({ round: false, w: 116, top: 2, bottom: 2 });
    expect(tableShape(10)).toMatchObject({ round: false, top: 5, bottom: 5 });
    expect(tableShape(6, 'round')).toMatchObject({ round: true, top: 3, bottom: 3 });
  });

  it('lays out a restaurant that never arranged its floor, one zone per area, nothing overlapping', () => {
    const tables = [T('v1', 10, 'Phòng VIP'), T('q1', 2, 'Quầy bar'), T('q2', 2, 'Quầy bar'), T('t1', 2, 'Trong nhà'), T('t2', 4, 'Trong nhà'), T('t3', 6, 'Trong nhà')];
    const p = planFloor(tables, null);
    expect(p.tables).toHaveLength(6);
    expect(p.zones.map((z) => z.area)).toEqual(['Phòng VIP', 'Quầy bar', 'Trong nhà']);
    for (const a of p.tables) for (const b of p.tables) {
      if (a.id >= b.id) continue;
      const apart = a.x + a.boxW <= b.x || b.x + b.boxW <= a.x || a.y + a.boxH <= b.y || b.y + b.boxH <= a.y;
      expect(apart).toBe(true);
    }
    for (const t of p.tables) {
      const z = p.zones.find((x) => x.area === t.area)!;
      expect(t.x >= z.x && t.y >= z.y && t.x + t.boxW <= z.x + z.w && t.y + t.boxH <= z.y + z.h).toBe(true);
    }
  });

  it('keeps the owner’s spots and puts unplaced tables underneath', () => {
    const p = planFloor([T('a', 2, 'A'), T('b', 4, 'A'), T('c', 2, 'B')], { a: { x: 10, y: 6, shape: 'round' }, b: { x: 40, y: 6, shape: 'square' } });
    const a = p.tables.find((t) => t.id === 'a')!;
    const b = p.tables.find((t) => t.id === 'b')!;
    const c = p.tables.find((t) => t.id === 'c')!;
    expect(a.x).toBe(120);
    expect(b.x).toBe(480);
    expect(a.y).toBe(b.y);
    expect(c.y).toBeGreaterThan(Math.max(a.y + a.boxH, b.y + b.boxH));
  });

  it('shrinks to fit but keeps phone tables tappable', () => {
    expect(planScale(1200, 900, false)).toBe(0.75);
    expect(planScale(1200, 1600, false)).toBe(1);
    expect(planScale(1200, 360, true)).toBe(0.62);
  });
});

describe('area zones never cover each other (iPad, 5 Nov 2026)', () => {
  it('owner rows of different areas one row apart: every zone and its name stay clear', () => {
    const t = (id: string, area: string, seats: number) => ({ id, name: id, seats, area });
    const tables = [t('Q1', 'Quầy bar', 2), t('Q2', 'Quầy bar', 2), t('S1', 'Sân vườn', 4), t('S2', 'Sân vườn', 4),
      t('T1', 'Trong nhà', 2), t('T2', 'Trong nhà', 2), t('T3', 'Trong nhà', 4), t('T4', 'Trong nhà', 4), t('T5', 'Trong nhà', 6), t('V1', 'Phòng VIP', 10)];
    const at = (x: number, y: number) => ({ x, y, shape: undefined as never });
    const layout = { Q1: at(4, 6), Q2: at(22, 6), S1: at(4, 24), S2: at(22, 24), T1: at(4, 42), T2: at(22, 42), T3: at(40, 42), T4: at(58, 42), T5: at(80, 42), V1: at(4, 60) };
    const plan = planFloor(tables, layout);
    const z = plan.zones;
    for (let i = 0; i < z.length; i++) for (let j = i + 1; j < z.length; j++) {
      const a = z[i], b = z[j];
      const hit = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      expect(hit ? `${a.area} × ${b.area}` : null).toBeNull();
    }
    // Order on the floor is kept: bar above garden above inside above VIP.
    const top = (a: string) => z.find((x) => x.area === a)!.y;
    expect(top('Quầy bar') < top('Sân vườn') && top('Sân vườn') < top('Trong nhà') && top('Trong nhà') < top('Phòng VIP')).toBe(true);
    // Left-to-right placement inside an area is the owner's.
    const x = (id: string) => plan.tables.find((p) => p.id === id)!.x;
    expect(x('T1') < x('T2') && x('T2') < x('T3') && x('T4') < x('T5')).toBe(true);
  });
});

describe('a big table never covers its neighbour (Nẫu Chill Đêm, Bàn 10 over Bàn 11)', () => {
  it('a 10-seat table on the owner grid pushes the next table right, same row', () => {
    const { planFloor } = require('./floor-map');
    const tables = [
      { id: 'b9', name: 'Bàn 9', seats: 6, area: null },
      { id: 'b10', name: 'Bàn 10', seats: 10, area: null },
      { id: 'b11', name: 'Bàn 11', seats: 4, area: null },
      { id: 'b12', name: 'Bàn 12', seats: 4, area: null },
    ];
    const layout = { b9: { x: 2, y: 30, shape: null }, b10: { x: 14, y: 30, shape: null }, b11: { x: 26, y: 30, shape: null }, b12: { x: 38, y: 30, shape: null } };
    const plan = planFloor(tables, layout as never);
    const ps = plan.tables;
    for (const a of ps) for (const b of ps) {
      if (a === b) continue;
      const cover = a.x < b.x + b.boxW && b.x < a.x + a.boxW && a.y < b.y + b.boxH && b.y < a.y + a.boxH;
      expect(cover).toBe(false);
    }
    const y = (id: string) => ps.find((p: { id: string }) => p.id === id)!.y;
    expect(y('b10')).toBe(y('b11'));
  });
});

describe('rt297 a second row dragged only a little lower stays a row (Cá Ngừ Đại Dương)', () => {
  const { planFloor, planScale, PLAN_W } = require('./floor-map');
  // Row 1: Bàn 1–8 across; row 2: Bàn 9–17 just 6 % lower; row 3: Bàn 18–19.
  const tables = Array.from({ length: 19 }, (_, i) => ({ id: `b${i + 1}`, name: `Bàn ${i + 1}`, seats: 4, area: 'Tầng 1' }));
  const layout: Record<string, { x: number; y: number; shape: null }> = {};
  for (let i = 0; i < 8; i++) layout[`b${i + 1}`] = { x: 2 + i * 11, y: 6, shape: null };
  for (let i = 0; i < 9; i++) layout[`b${i + 9}`] = { x: 2 + i * 10, y: 12, shape: null };
  layout.b18 = { x: 2, y: 30, shape: null }; layout.b19 = { x: 10, y: 30, shape: null };
  const plan = planFloor(tables, layout as never);
  const at = (id: string) => plan.tables.find((p: { id: string }) => p.id === id)!;
  it('nothing leaves the plan, so tables keep their size', () => {
    expect(plan.width).toBeLessThanOrEqual(PLAN_W + 8);
    expect(planScale(plan.width, 1120, false)).toBeGreaterThan(0.9);
  });
  it('the second row sits under the first, in its own order', () => {
    expect(at('b9').y).toBeGreaterThan(at('b1').y);
    expect(at('b9').x).toBeLessThan(at('b10').x);
    expect(at('b9').x).toBeLessThan(at('b2').x + 10);
  });
  it('no two tables cover each other', () => {
    const ps = plan.tables;
    for (const a of ps) for (const b of ps) {
      if (a === b) continue;
      expect(a.x < b.x + b.boxW && b.x < a.x + a.boxW && a.y < b.y + b.boxH && b.y < a.y + a.boxH).toBe(false);
    }
  });
});

describe('rt297b a table with no room left on its row starts the next row', () => {
  const { planFloor } = require('./floor-map');
  const tables = Array.from({ length: 19 }, (_, i) => ({ id: `b${i + 1}`, name: `Bàn ${i + 1}`, seats: 4, area: 'Tầng 1' }));
  const layout: Record<string, { x: number; y: number; shape: null }> = {};
  for (let i = 0; i < 8; i++) layout[`b${i + 1}`] = { x: 2 + i * 11, y: 6, shape: null };
  for (let i = 0; i < 9; i++) layout[`b${i + 9}`] = { x: 2 + i * 10, y: 12, shape: null };
  layout.b18 = { x: 2, y: 30, shape: null }; layout.b19 = { x: 10, y: 30, shape: null };
  it('Bàn 17 starts the row of Bàn 18 and 19 — 17, 18, 19 side by side, not alone on the far right', () => {
    const plan = planFloor(tables, layout as never);
    const at = (id: string) => plan.tables.find((p: { id: string }) => p.id === id)!;
    expect(at('b17').y).toBe(at('b18').y);
    expect(at('b18').y).toBe(at('b19').y);
    expect(at('b17').x).toBe(at('b9').x);
    expect(at('b17').x).toBeLessThan(at('b18').x);
    expect(at('b18').x).toBeLessThan(at('b19').x);
    expect(at('b19').x - at('b17').x).toBeLessThan(3 * (at('b17').boxW + 40));
  });
});
