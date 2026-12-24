import { UserRole } from '@prisma/client';
import { chosenOf, cleanTemplate, cleanTenant, pickFor, useOf, type DesignTemplate } from './design-templates';
import { DesignTemplatesService } from './design-templates.service';

const tpl = (id: string, use: DesignTemplate['use'], extra: Partial<DesignTemplate> = {}): DesignTemplate => ({
  id, name: id, use, trade: '', image: `https://cdn.example.com/${id}.png`, slots: [{ kind: 'photo', x: 0.1, y: 0.1, w: 0.8, h: 0.5 }], source: 'lumio', by: '', at: '', ...extra,
});

describe('rt590 template rules (pure)', () => {
  it('a template needs an https picture and a photo or headline box; boxes stay inside the picture', () => {
    expect(cleanTemplate({ image: 'http://x/a.png', slots: [{ kind: 'photo', x: 0, y: 0, w: 1, h: 1 }] }, 'salon', () => 'abcdef12')).toBeNull();
    expect(cleanTemplate({ image: 'https://x/a.png', slots: [{ kind: 'brand', x: 0, y: 0, w: 0.5, h: 0.1 }] }, 'salon', () => 'abcdef12')).toBeNull();
    const t = cleanTemplate({ image: 'https://x/a.png', use: 'offer', slots: [{ kind: 'headline', x: 0.8, y: 0.9, w: 0.5, h: 0.5, color: '#ffffff', align: 'center' }, { kind: 'evil' }] }, 'salon', () => 'abcdef12')!;
    expect(t.slots).toHaveLength(1);
    expect(t.slots[0].x + t.slots[0].w).toBeLessThanOrEqual(1);
    expect(t.slots[0].y + t.slots[0].h).toBeLessThanOrEqual(1);
    expect(t.use).toBe('offer');
  });

  it('reads the plan day subject', () => {
    expect(useOf({ topic: 'Mở đặt lịch Valentine' })).toBe('holiday');
    expect(useOf({ topic: 'Weekday Special' })).toBe('offer');
    expect(useOf({ topic: 'Vệ sinh dụng cụ' })).toBe('clean');
    expect(useOf({ topic: 'Mẫu mùa đông' })).toBe('new');
    expect(useOf({ topic: 'Xin chào' })).toBe('any');
  });

  it('picks the templates for the subject first, least used first, then the general ones', () => {
    const list = [tpl('o1', 'offer'), tpl('o2', 'offer'), tpl('g1', 'any'), tpl('h1', 'holiday')];
    expect(pickFor(list, 'offer', { o1: 3 }).map((t) => t.id)).toEqual(['o2', 'o1', 'g1']);
    // nothing fits the subject and nothing general: any chosen template, rather than none
    expect(pickFor([tpl('h1', 'holiday')], 'offer', {}).map((t) => t.id)).toEqual(['h1']);
    expect(pickFor([], 'offer', {})).toEqual([]);
  });

  it('uses only the library templates the salon picked, and its own', () => {
    const shelf = cleanTenant({ picked: ['a', 'gone'], own: [tpl('mine-01', 'any', { source: 'salon' })] });
    expect(chosenOf(shelf, [tpl('a', 'offer'), tpl('b', 'offer')]).map((t) => t.id)).toEqual(['mine-01', 'a']);
  });
});

describe('rt590 shelves are per salon', () => {
  function fake() {
    const settings = new Map<string, unknown>();
    let lib = '[]';
    const prisma = {
      platformConfig: {
        findUnique: async () => ({ value: lib }),
        upsert: async ({ create }: { create: { value: string } }) => { lib = create.value; },
      },
      setting: {
        findUnique: async ({ where }: { where: { tenantId_key: { tenantId: string; key: string } } }) => {
          const v = settings.get(`${where.tenantId_key.tenantId}:${where.tenantId_key.key}`);
          return v === undefined ? null : { value: v };
        },
        findFirst: async () => null,
        upsert: async ({ create }: { create: { tenantId: string; key: string; value: unknown } }) => { settings.set(`${create.tenantId}:${create.key}`, create.value); },
      },
      tenant: { findUnique: async () => ({ businessType: 'NAIL' }) },
    };
    return new DesignTemplatesService(prisma as never);
  }
  const owner = (tenantId: string) => ({ userId: `u-${tenantId}`, tenantId, role: UserRole.SALON_ADMIN, email: `${tenantId}@x` }) as never;
  const lumio = (tenantId: string) => ({ userId: 'lumio', tenantId, role: UserRole.SALON_ADMIN, supportSession: true, email: 'team@lumio' }) as never;
  const body = { template: { image: 'https://cdn.example.com/own.png', name: 'Thẻ quà', use: 'offer', slots: [{ kind: 'photo', x: 0.1, y: 0.1, w: 0.8, h: 0.5 }] } };

  it("one salon's own templates and picks never show in another salon", async () => {
    const svc = fake();
    await svc.save(owner('A'), body);
    expect((await svc.view(owner('A'))).own).toHaveLength(1);
    expect((await svc.view(owner('B'))).own).toHaveLength(0);
    expect(await svc.optionsFor('B', 'offer')).toEqual([]);
    expect((await svc.optionsFor('A', 'offer')).map((t) => t.name)).toEqual(['Thẻ quà']);
  });

  it("a salon's template picture cannot be fetched through another salon", async () => {
    const svc = fake();
    await svc.save(owner('A'), body);
    await expect(svc.imageBytes('B', 'https://cdn.example.com/own.png')).rejects.toThrow();
  });

  it("only Lumio staff write Lumio's library", async () => {
    const svc = fake();
    await expect(svc.save(owner('A'), { ...body, library: true })).rejects.toThrow('Chỉ team Lumio');
    await svc.save(lumio('A'), { ...body, library: true });
    const lib = (await svc.view(owner('B'))).library;
    expect(lib).toHaveLength(1);
    // a library template counts for a salon only once its team picks it
    expect(await svc.optionsFor('B', 'offer')).toEqual([]);
    await svc.pick(owner('B'), lib[0].id, true);
    expect(await svc.optionsFor('B', 'offer')).toHaveLength(1);
  });
});
