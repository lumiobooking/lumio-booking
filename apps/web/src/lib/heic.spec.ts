import { existsSync, readFileSync, statSync } from 'fs';
import { join } from 'path';
import { heicBytes, isHeic, jpegName, needsHeic, openable, openableOr, widerAccept, wideColour } from './heic';

const head = (brand: string) => new Uint8Array([0, 0, 0, 24, ...Array.from(`ftyp${brand}`).map((c) => c.charCodeAt(0))]);
const file = (name: string, bytes: Uint8Array, type = '') => ({ name, type, slice: () => ({ arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) }) }) as unknown as File;
describe('rt730 iPhone photos in any browser', () => {
  const g = globalThis as { createImageBitmap?: unknown }; const was = g.createImageBitmap; afterEach(() => { g.createImageBitmap = was; });
  it('knows one by name, by type and by its first bytes', () => {
    expect([isHeic({ name: 'IMG_1092.HEIC', type: '' }), isHeic({ name: 'IMG_1327.heic', type: '' }), isHeic({ name: 'a.jpg', type: 'image/jpeg' })]).toEqual([true, true, false]);
    expect(['heic', 'heix', 'mif1'].map((b) => heicBytes(head(b)))).toEqual([true, true, true]); expect(['avif', 'qt  ', 'isom'].map((b) => heicBytes(head(b)))).toEqual([false, false, false]);
    expect([jpegName('IMG_1092.HEIC'), jpegName('zalo.jpg'), jpegName('no')]).toEqual(['IMG_1092.jpg', 'zalo.jpg', 'no.jpg']);
  });
  it('is turned into a JPEG only where the browser cannot open it', async () => {
    const f = file('IMG_1.HEIC', head('heic')); g.createImageBitmap = async () => { throw new Error('no'); }; expect(await needsHeic(f)).toBe(true); expect(await needsHeic(file('from-zalo.jpg', head('heic'), 'image/jpeg'))).toBe(true);
    g.createImageBitmap = async () => ({ close() {} }); expect(await needsHeic(f)).toBe(false); expect(await openable(f)).toBe(f);
  });
  it('keeps the colours of an iPhone photo', () => {
    const at = (t: string) => new Uint8Array(Array.from(`....colr${t}`).map((c) => c.charCodeAt(0)));
    expect([at('prof' + Array.from('Display P3').join('\0')), at('nclx\0\x0c\0\x0d'), at('nclx\0\x01\0\x0d'), at('profsRGB')].map(wideColour)).toEqual([true, true, false, false]);
  });
  it('a clip, a PNG and a real JPEG are left alone', async () => { g.createImageBitmap = async () => { throw new Error('no'); }; for (const f of [file('a.mov', head('qt  '), 'video/quicktime'), file('a.png', new Uint8Array(12), 'image/png'), file('a.jpg', new Uint8Array([255, 216, 255, 224, 0, 0, 0, 0, 0, 0, 0, 0]), 'image/jpeg')]) expect(await openableOr(f)).toBe(f); });
  it('the file dialog shows them wherever photos are asked for', () => {
    expect(widerAccept('image/*,video/*')).toBe('image/*,video/*,.heic,.heif'); expect(widerAccept('image/jpeg,image/png,image/webp')).toContain('.heic');
    for (const a of ['', 'video/*', '.csv,.xlsx', 'image/*,.heic']) expect(widerAccept(a)).toBe(a);
  });
  it('the decoder is served by us, with its licence', () => {
    const dir = /const DIR = '([^']+)'/.exec(readFileSync(join(__dirname, 'heic.ts'), 'utf8'))![1]; const at = join(__dirname, '../../public', dir);
    for (const f of ['libheif.js', 'libheif.wasm', 'worker.js', 'LICENSE.txt']) expect([f, existsSync(join(at, f))]).toEqual([f, true]);
    expect(statSync(join(at, 'libheif.wasm')).size).toBeGreaterThan(1_000_000);
  });
});
