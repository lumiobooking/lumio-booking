import { BadRequestException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { GrowthService } from './growth.service';
import { withOverrides as withOverridesForTest } from './growth.service';
import { applyPatch, cleanOverrides, emptyOverrides, mergeRollout, publicOverrides, type RolloutRow } from './report-overrides';

const now = new Date('2026-12-19T09:00:00Z');
let n = 0;
const id = () => `abc${(n++).toString().padStart(3, '0')}`;

const step = (key: string, no: number): RolloutRow => ({ key, no, name: key.toUpperCase(), work: 'w', when: 'Tháng 1', see: null, status: 'todo', auto: false, evidence: '', note: '', markedAt: null, markedBy: null });

describe('rt527 report overrides (pure)', () => {
  it('rewrites the summary line and clears it again', () => {
    let ov = applyPatch(emptyOverrides(), { kind: 'headline', text: '  Tháng đầu dựng nền.  ' }, 'Lan', now, id);
    expect(ov.headline).toEqual({ text: 'Tháng đầu dựng nền.', at: now.toISOString(), by: 'Lan' });
    ov = applyPatch(ov, { kind: 'headline', text: '' }, 'Lan', now, id);
    expect(ov.headline).toBeNull();
  });

  it('notes only on known sections; hides only number sections', () => {
    const ov = applyPatch(emptyOverrides(), { kind: 'note', id: 'hien-trang', text: 'Nút đặt lịch mới gắn 15/12' }, 'Lan', now, id);
    expect(ov.notes['hien-trang'].text).toBe('Nút đặt lịch mới gắn 15/12');
    expect(() => applyPatch(ov, { kind: 'note', id: 'x', text: 'a' }, 'Lan', now, id)).toThrow();
    expect(applyPatch(ov, { kind: 'hide', id: 'roi-o-dau', hidden: true }, 'Lan', now, id).hidden).toEqual(['roi-o-dau']);
    expect(() => applyPatch(ov, { kind: 'hide', id: 'chien-luoc', hidden: true }, 'Lan', now, id)).toThrow();
  });

  it('renames and moves a step, adds a step of its own, and the client never sees internal notes', () => {
    let ov = applyPatch(emptyOverrides(), { kind: 'step', key: 'gads', name: 'Quảng cáo Google khu vực 5 km', when: 'Tháng 3', internal: '$10/ngày' }, 'Huy', now, id);
    ov = applyPatch(ov, { kind: 'custom', name: 'Chụp ảnh menu mới', when: 'Tháng 2', status: 'client', note: 'Chờ chị gửi giá', internal: 'gọi lại thứ 2' }, 'Huy', now, id);
    const rows = mergeRollout([step('maps', 1), step('gads', 2)], ov);
    expect(rows.map((r) => [r.name, r.when])).toEqual([['MAPS', 'Tháng 1'], ['Quảng cáo Google khu vực 5 km', 'Tháng 3'], ['Chụp ảnh menu mới', 'Tháng 2']]);
    expect(rows[2]).toMatchObject({ custom: true, status: 'client', note: 'Chờ chị gửi giá', no: 3 });
    const pub = publicOverrides(ov);
    const pubRows = mergeRollout([step('maps', 1), step('gads', 2)], pub);
    expect(JSON.stringify(pub)).not.toContain('$10/ngày');
    expect(JSON.stringify(pubRows)).not.toContain('gọi lại thứ 2');
    expect(JSON.stringify(pub)).not.toContain('Huy');
  });

  it('cleans junk from storage', () => {
    const ov = cleanOverrides({ headline: { text: 5 }, notes: { evil: { text: 'x' } }, hidden: ['chien-luoc', 'tien-do'], custom: [{ id: '../x', name: 'a' }] });
    expect(ov).toEqual({ headline: null, notes: {}, hidden: ['tien-do', 'hien-trang'], shown: [], steps: {}, custom: [] });
  });

  it('on the client link the summary is replaced; inside it stays the machine line', () => {
    const ov = applyPatch(emptyOverrides(), { kind: 'headline', text: 'Viết tay' }, 'Lan', now, id);
    expect(withOverridesForTest({ headline: 'Máy viết' }, ov, true)).toMatchObject({ headline: 'Viết tay', headlineAuto: 'Máy viết' });
    expect(withOverridesForTest({ headline: 'Máy viết' }, ov, false)).toMatchObject({ headline: 'Máy viết' });
  });
});

describe('rt527 overrides are per salon', () => {
  function fake() {
    const rows = new Map<string, unknown>();
    const k = (w: any) => `${w.tenantId_key.tenantId}|${w.tenantId_key.key}`;
    return {
      setting: {
        findUnique: jest.fn(async ({ where }: any) => (rows.has(k(where)) ? { value: rows.get(k(where)) } : null)),
        upsert: jest.fn(async ({ where, create, update }: any) => { rows.set(k(where), rows.has(k(where)) ? update.value : create.value); return {}; }),
      },
    };
  }
  const user = (tenantId: string) => ({ userId: 'u', email: 'x@lumio.test', role: UserRole.SALON_ADMIN, tenantId }) as any;

  it('salon A edits never show for salon B, and undo goes one step back', async () => {
    const svc = new GrowthService(fake() as never);
    await svc.patchOverrides(user('A'), { kind: 'headline', text: 'Của A' });
    await svc.patchOverrides(user('A'), { kind: 'headline', text: 'Của A lần 2' });
    expect((await svc.overridesOf('B')).headline).toBeNull();
    expect((await svc.overridesOf('A')).headline?.text).toBe('Của A lần 2');
    await svc.undoOverrides(user('A'));
    expect((await svc.overridesOf('A')).headline?.text).toBe('Của A');
    await expect(svc.undoOverrides(user('B'))).rejects.toBeInstanceOf(BadRequestException);
  });

  it('a bad change is refused with a plain message', async () => {
    const svc = new GrowthService(fake() as never);
    await expect(svc.patchOverrides(user('A'), { kind: 'hide', id: 'chien-luoc', hidden: true })).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('rt588: the graded "Tiệm đang ở đâu" is hidden until the team turns it on', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const m = require('./report-overrides') as typeof import('./report-overrides');
  it('is hidden on a report nobody has touched', () => {
    expect(m.cleanOverrides(undefined).hidden).toContain('hien-trang');
    expect(m.publicOverrides(m.cleanOverrides({})).hidden).toContain('hien-trang');
  });
  it('shows once the team ticks it on, and hides again when they untick it', () => {
    const on = m.cleanOverrides(m.applyPatch(m.cleanOverrides(undefined), { kind: 'hide', id: 'hien-trang', hidden: false }, 'Thanh', new Date(), () => 'x'));
    expect(on.hidden).not.toContain('hien-trang');
    const off = m.cleanOverrides(m.applyPatch(on, { kind: 'hide', id: 'hien-trang', hidden: true }, 'Thanh', new Date(), () => 'x'));
    expect(off.hidden).toContain('hien-trang');
  });
  it('leaves the other sections shown by default', () => {
    expect(m.cleanOverrides(undefined).hidden).toEqual(['hien-trang']);
  });
});
