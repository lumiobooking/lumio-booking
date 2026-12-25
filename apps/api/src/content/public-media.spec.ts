/**
 * rt659 — the shop sends its photos from the plan link. What must hold: a dead link opens nothing; the tenant is the
 * token's and never the body's; the gate (a plan with Lumio) comes before any file is taken; a file that is not a
 * photo or a clip is refused; two links never reach each other's library.
 */
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { PublicMediaController, linkOwner } from './public-media.controller';
import { PlanPinGuard } from './plan-pin.guard';

const make = (o: { open?: boolean } = {}) => {
  const order: string[] = [];
  const review = { resolveToken: jest.fn(async (t: string) => (t === 'tok-A' ? 'tenant-A' : t === 'tok-B' ? 'tenant-B' : null)) };
  const drafts = {
    inbox: jest.fn(async (u: { tenantId: string }) => ({ open: true, asks: [], folders: [], faces: 0, _t: u.tenantId })),
    inboxGate: jest.fn(async () => { order.push('gate'); if (o.open === false) throw new ForbiddenException('Tiệm chưa có kế hoạch đăng bài với Lumio.'); }),
  };
  const bin = { addAssets: jest.fn(async () => { order.push('add'); return { added: 1 }; }) };
  const uploads = { uploadFile: jest.fn(async () => { order.push('upload'); return { url: 'https://cdn.test/x.jpg', kind: 'image' }; }) };
  return { c: new PublicMediaController(review as never, drafts as never, bin as never, uploads as never), review, drafts, bin, uploads, order };
};
const jpg = { buffer: Buffer.from('x'), mimetype: 'image/jpeg', originalname: 'a.jpg' };
const mp4 = { buffer: Buffer.from('x'), mimetype: 'video/mp4', originalname: 'a.mp4' };

describe('rt659 — sending from the plan link', () => {
  it('sits behind the link\'s PIN guard and under the link\'s own path', () => {
    expect(Reflect.getMetadata('__guards__', PublicMediaController)).toContain(PlanPinGuard);
    expect(Reflect.getMetadata('path', PublicMediaController)).toBe('public/review');
  });

  it('no GET here has two segments: `public/review/:slug/:staffId` (the customer review page) would answer it first', () => {
    const proto = PublicMediaController.prototype as unknown as Record<string, unknown>;
    const gets = Object.getOwnPropertyNames(proto)
      .filter((k) => k !== 'constructor' && Reflect.getMetadata('method', proto[k] as object) === 0)
      .map((k) => String(Reflect.getMetadata('path', proto[k] as object)));
    expect(gets.sort()).toEqual([':token/media/video/import/:jobId', ':token/media/view']);
    for (const g of gets) expect(g.split('/').length).toBeGreaterThanOrEqual(3);
  });

  it('a dead or unknown link opens nothing and takes nothing', async () => {
    const { c, drafts, uploads, bin } = make();
    await expect(c.view('nope')).rejects.toBeInstanceOf(NotFoundException);
    await expect(c.photo('nope', jpg, {})).rejects.toBeInstanceOf(NotFoundException);
    await expect(c.video('nope', mp4, {})).rejects.toBeInstanceOf(NotFoundException);
    await expect(c.add('nope', { items: [] })).rejects.toBeInstanceOf(NotFoundException);
    expect(drafts.inbox).not.toHaveBeenCalled();
    expect(uploads.uploadFile).not.toHaveBeenCalled();
    expect(bin.addAssets).not.toHaveBeenCalled();
  });

  it('the tenant is the token\'s — a tenantId in the body is not read', async () => {
    const { c, bin, uploads } = make();
    await c.add('tok-A', { items: [{ url: 'https://cdn.test/1.jpg' }], folder: 'Thành phẩm', tenantId: 'tenant-B' } as never);
    const [user, body] = (bin.addAssets.mock.calls as unknown as [{ tenantId: string; role: string }, Record<string, unknown>][])[0];
    expect(user.tenantId).toBe('tenant-A');
    expect(user.role).toBe('SALON_ADMIN');
    expect(Object.keys(body).sort()).toEqual(['before', 'folder', 'inDrive', 'items']);
    await c.photo('tok-A', jpg, { tenantId: 'tenant-B' } as never);
    expect((uploads.uploadFile.mock.calls as unknown as unknown[][])[0][0]).toBe('tenant-A');
  });

  it('two links never reach each other\'s library', async () => {
    const { c, bin, drafts } = make();
    await c.add('tok-A', { items: [] });
    await c.add('tok-B', { items: [] });
    await c.view('tok-B');
    const users = (bin.addAssets.mock.calls as unknown as [{ tenantId: string }][]).map((x) => x[0].tenantId);
    expect(users).toEqual(['tenant-A', 'tenant-B']);
    expect((drafts.inbox.mock.calls as unknown as [{ tenantId: string }][])[0][0].tenantId).toBe('tenant-B');
  });

  it('the gate comes first: a shop with no plan cannot upload or add', async () => {
    const shut = make({ open: false });
    await expect(shut.c.photo('tok-A', jpg, {})).rejects.toBeInstanceOf(ForbiddenException);
    await expect(shut.c.video('tok-A', mp4, {})).rejects.toBeInstanceOf(ForbiddenException);
    await expect(shut.c.add('tok-A', { items: [] })).rejects.toBeInstanceOf(ForbiddenException);
    expect(shut.uploads.uploadFile).not.toHaveBeenCalled();
    expect(shut.bin.addAssets).not.toHaveBeenCalled();
    const open = make();
    await open.c.photo('tok-A', jpg, {});
    await open.c.add('tok-A', { items: [] });
    expect(open.order).toEqual(['gate', 'upload', 'gate', 'add']);
  });

  it('only photos on the photo door and clips on the video door', async () => {
    const { c } = make();
    await expect(c.photo('tok-A', { buffer: Buffer.from('x'), mimetype: 'application/pdf', originalname: 'a.pdf' }, {})).rejects.toBeInstanceOf(BadRequestException);
    await expect(c.video('tok-A', jpg, {})).rejects.toBeInstanceOf(BadRequestException);
    await expect(c.photo('tok-A', undefined, {})).rejects.toBeInstanceOf(BadRequestException);
    expect((await c.photo('tok-A', jpg, {})).url).toBe('https://cdn.test/x.jpg');
  });

  it('rt661: the clip-to-Drive doors resolve the token, pass the gate, and hand on the token\'s tenant only', async () => {
    const direct = { session: jest.fn(async () => ({ direct: true, sessionUrl: 'u' })), import: jest.fn(async () => ({ jobId: 'j' })), status: jest.fn(() => ({ state: 'done' })) };
    const base = make();
    const c = new PublicMediaController(base.review as never, base.drafts as never, base.bin as never, base.uploads as never, direct as never);
    await c.session('tok-A', { mime: 'video/mp4', size: 5, tenantId: 'tenant-B' } as never, 'https://lumiobooking.com');
    await c.importClip('tok-B', { fileId: 'x' });
    await c.importStatus('tok-A', 'j');
    expect((direct.session.mock.calls as unknown as unknown[][])[0][0]).toBe('tenant-A');
    expect((direct.import.mock.calls as unknown as unknown[][])[0][0]).toBe('tenant-B');
    expect((direct.status.mock.calls as unknown as unknown[][])[0]).toEqual(['tenant-A', 'j']);
    await expect(c.session('nope', {}, '')).rejects.toBeInstanceOf(NotFoundException);
    await expect(c.importClip('nope', {})).rejects.toBeInstanceOf(NotFoundException);
    const shut = make({ open: false });
    const c2 = new PublicMediaController(shut.review as never, shut.drafts as never, shut.bin as never, shut.uploads as never, direct as never);
    await expect(c2.session('tok-A', {}, '')).rejects.toBeInstanceOf(ForbiddenException);
    expect(await base.c.session('tok-A', {}, '')).toEqual({ direct: false });
  });

  it('rt676: the QR link handed to the staff is the token\'s own shop\'s, and absent where sending is closed', async () => {
    const review = { resolveToken: jest.fn(async (t: string) => (t === 'tok-A' ? 'tenant-A' : t === 'tok-B' ? 'tenant-B' : null)) };
    const open = { inbox: jest.fn(async () => ({ open: true, asks: [], folders: [], faces: 0 })) };
    const drop = { linkFor: jest.fn(async (tenantId: string) => ({ url: `https://lumiobooking.com/gui-anh/code-of-${tenantId}`, enabled: true })) };
    const c = new PublicMediaController(review as never, open as never, {} as never, {} as never, undefined, drop as never);
    expect((await c.view('tok-A')).drop).toEqual({ url: 'https://lumiobooking.com/gui-anh/code-of-tenant-A', enabled: true });
    expect((await c.view('tok-B')).drop?.url).toContain('tenant-B');
    expect(drop.linkFor.mock.calls.map((x) => x[0])).toEqual(['tenant-A', 'tenant-B']);
    await expect(c.view('nope')).rejects.toBeInstanceOf(NotFoundException);
    const closed = { inbox: jest.fn(async () => ({ open: false, asks: [], folders: [], faces: 0 })) };
    const c2 = new PublicMediaController(review as never, closed as never, {} as never, {} as never, undefined, drop as never);
    expect((await c2.view('tok-A')).drop).toBeNull();
    expect(drop.linkFor).toHaveBeenCalledTimes(2);
  });

  it('the link stands in for the owner of its own shop only', () => {
    expect(linkOwner('t9')).toMatchObject({ tenantId: 't9', role: 'SALON_ADMIN' });
    expect((linkOwner('t9') as { supportSession?: boolean }).supportSession).toBeUndefined();
  });
});
