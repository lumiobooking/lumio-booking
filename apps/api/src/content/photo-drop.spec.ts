import { UserRole } from '@prisma/client';
import { PhotoDropService } from './photo-drop.service';
import { CODE_LEN, DROP_PER_DAY, cleanDrop, isCode, makeCode } from './photo-drop';

describe('rt482 photo drop code', () => {
  it('a code is 16 unambiguous characters; anything else is not a code', () => {
    const c = makeCode(Uint8Array.from({ length: CODE_LEN }, (_, i) => i * 7));
    expect(c).toHaveLength(16);
    expect(isCode(c)).toBe(true);
    expect(isCode('short')).toBe(false);
    expect(isCode(c.slice(0, 15) + 'O')).toBe(false);
    expect(cleanDrop({ code: 'nope' })).toBeNull();
    expect(cleanDrop({ code: c })).toMatchObject({ code: c, enabled: true });
  });
});

describe('rt482 — a counter QR sends photos to its own salon only', () => {
  function make() {
    const settings = new Map<string, any>();
    const assets: any[] = [];
    const db: any = {
      setting: {
        findUnique: jest.fn(async ({ where }: any) => { const k = `${where.tenantId_key.tenantId}|${where.tenantId_key.key}`; return settings.has(k) ? { value: settings.get(k) } : null; }),
        upsert: jest.fn(async ({ where, create }: any) => { settings.set(`${where.tenantId_key.tenantId}|${where.tenantId_key.key}`, create.value); return {}; }),
        findFirst: jest.fn(async ({ where }: any) => { for (const [k, v] of settings) { const [tenantId, key] = k.split('|'); if (key === where.key && v.code === where.value.equals) return { tenantId, value: v }; } return null; }),
      },
      autopilotAsset: {
        count: jest.fn(async ({ where }: any) => assets.filter((a) => a.tenantId === where.tenantId && (!where.sourceRef || a.sourceRef === where.sourceRef)).length),
        create: jest.fn(async ({ data }: any) => { const row = { id: `a${assets.length + 1}`, status: 'new', ...data }; assets.push(row); return row; }),
      },
      tenant: { findUnique: jest.fn(async ({ where }: any) => ({ name: where.id === 'tA' ? 'Salon A' : 'Salon B' })) },
    };
    const audit = { log: jest.fn(async () => undefined) };
    const uploads = { uploadDataUrl: jest.fn(async (tenantId: string) => `https://cdn.example/${tenantId}/x.jpg`) };
    const autopilot = { readAsset: jest.fn(async () => undefined) };
    return { svc: new PhotoDropService(db as never, audit as never, uploads as never, autopilot as never), assets, audit, uploads };
  }
  const A = { userId: 'u1', tenantId: 'tA', role: UserRole.SALON_ADMIN } as never;
  const B = { userId: 'u2', tenantId: 'tB', role: UserRole.SALON_ADMIN } as never;
  const codeOf = (url: string) => url.split('/').pop()!;

  it('each salon has its own code; a photo lands in the bin of the salon whose QR was scanned', async () => {
    const { svc, assets, audit, uploads } = make();
    const a = codeOf((await svc.view(A)).url);
    const b = codeOf((await svc.view(B)).url);
    expect(a).not.toBe(b);
    expect((await svc.info(a)).salon).toBe('Salon A');
    await svc.receive(a, 'data:image/jpeg;base64,AAAA');
    expect(uploads.uploadDataUrl).toHaveBeenCalledWith('tA', expect.any(String));
    expect(assets).toEqual([expect.objectContaining({ tenantId: 'tA', sourceRef: 'drop', mediaType: 'photo' })]);
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ tenantId: 'tA', action: 'photo_drop.received' }));
    expect(assets.some((x) => x.tenantId === 'tB')).toBe(false);
  });

  it('an unknown, switched-off or replaced code opens nothing', async () => {
    const { svc } = make();
    const a = codeOf((await svc.view(A)).url);
    await expect(svc.receive('zzzzzzzzzzzzzzzz', 'data:image/jpeg;base64,AAAA')).rejects.toThrow('Mã không còn dùng được');
    await svc.update(A, { enabled: false });
    await expect(svc.info(a)).rejects.toThrow('Mã không còn dùng được');
    await svc.update(A, { enabled: true, rotate: true });
    await expect(svc.receive(a, 'data:image/jpeg;base64,AAAA')).rejects.toThrow('Mã không còn dùng được');
    await expect(svc.info(codeOf((await svc.view(A)).url))).resolves.toMatchObject({ salon: 'Salon A' });
  });

  it('stops at the daily cap', async () => {
    const { svc, assets } = make();
    const a = codeOf((await svc.view(A)).url);
    for (let i = 0; i < DROP_PER_DAY; i++) assets.push({ tenantId: 'tA', sourceRef: 'drop' });
    await expect(svc.receive(a, 'data:image/jpeg;base64,AAAA')).rejects.toThrow('đã gửi đủ ảnh');
  });
});
