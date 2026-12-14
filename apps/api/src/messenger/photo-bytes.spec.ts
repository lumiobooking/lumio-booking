/**
 * rt410 — a library picture's bytes through Lumio, so the studio's canvas can
 * draw a picture whose host sends no CORS headers. Own salon only; only a
 * public https address is fetched; only a real picture is handed back.
 */
import { fetchablePhotoUrl, sniffImage } from './photo-bytes';
import { PhotoLibraryService } from './photo-library.service';

const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 1)]);
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(64, 1)]);

describe('rt410 what the server may fetch', () => {
  it.each([
    'https://cdn.lumiobooking.com/t1/a.jpg', 'https://scontent.xx.fbcdn.net/v/a.jpg?x=1', 'https://files.example.com:443/a.png',
  ])('fetches %s', (u) => expect(fetchablePhotoUrl(u)).toBeTruthy());
  it.each([
    '', 'not a url', 'http://cdn.lumiobooking.com/a.jpg', 'https://localhost/a.jpg', 'https://127.0.0.1/a.jpg', 'https://10.0.0.5/a.jpg', 'https://169.254.169.254/latest/meta-data',
    'https://[::1]/a.jpg', 'https://intranet/a.jpg', 'https://db.internal/a.jpg', 'https://printer.local/a.jpg', 'https://user:pw@cdn.example.com/a.jpg', 'https://cdn.example.com:8443/a.jpg',
    'file:///etc/passwd', 'javascript:alert(1)', 'data:image/png;base64,AAAA',
  ])('refuses %s', (u) => expect(fetchablePhotoUrl(u)).toBeNull());
});

describe('rt410 what counts as a picture', () => {
  it('reads the type from the bytes, not from a name or a header', () => {
    expect(sniffImage(jpeg)).toBe('image/jpeg');
    expect(sniffImage(png)).toBe('image/png');
    expect(sniffImage(Buffer.from('RIFFxxxxWEBPVP8 ....'))).toBe('image/webp');
    expect(sniffImage(Buffer.from('<html><script>alert(1)</script></html>'))).toBeNull();
    expect(sniffImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBeNull();
    expect(sniffImage(Buffer.alloc(3))).toBeNull();
  });
});

describe('rt410 the bytes of the caller’s own picture', () => {
  const rows = [
    { id: 'a', tenantId: 't1', url: 'https://cdn.example.com/t1/a.jpg' },
    { id: 'b', tenantId: 't2', url: 'https://cdn.example.com/t2/b.jpg' },
    { id: 'c', tenantId: 't1', url: 'https://169.254.169.254/x' },
    { id: 'd', tenantId: 't1', url: 'https://cdn.example.com/t1/hop.jpg' },
    { id: 'e', tenantId: 't1', url: 'https://cdn.example.com/t1/page.html' },
  ];
  const svc = () => new PhotoLibraryService({ mediaLibraryItem: { findFirst: async ({ where }: { where: { id: string; tenantId: string } }) => rows.find((r) => r.id === where.id && r.tenantId === where.tenantId) ?? null } } as never);
  const user = (tenantId: string) => ({ userId: 'u', tenantId, role: 'SALON_ADMIN' }) as never;
  const real = global.fetch;
  const asked: string[] = [];
  beforeEach(() => {
    asked.length = 0;
    global.fetch = (async (u: string) => {
      asked.push(String(u));
      if (String(u).endsWith('hop.jpg')) return new Response(null, { status: 302, headers: { location: 'https://10.0.0.1/secret' } });
      if (String(u).endsWith('.html')) return new Response('<html></html>', { status: 200, headers: { 'content-type': 'image/jpeg' } });
      return new Response(jpeg, { status: 200 });
    }) as never;
  });
  afterEach(() => { global.fetch = real; });

  it('hands back the salon’s own picture', async () => {
    const f = await svc().fileOf(user('t1'), 'a');
    expect(f.type).toBe('image/jpeg');
    expect(f.bytes.length).toBe(jpeg.length);
  });
  it('another salon’s picture does not exist for this caller, and nothing is fetched', async () => {
    await expect(svc().fileOf(user('t1'), 'b')).rejects.toThrow(/Không tìm thấy/);
    expect(asked).toEqual([]);
  });
  it('an internal address is never fetched, not even through a redirect', async () => {
    await expect(svc().fileOf(user('t1'), 'c')).rejects.toThrow(/Không mở được/);
    await expect(svc().fileOf(user('t1'), 'd')).rejects.toThrow(/Không mở được/);
    expect(asked).toEqual(['https://cdn.example.com/t1/hop.jpg']);
  });
  it('a page that calls itself a picture is not handed back', async () => {
    await expect(svc().fileOf(user('t1'), 'e')).rejects.toThrow(/Không mở được/);
  });
});
