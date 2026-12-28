/**
 * rt730 — iPhone photos (HEIC) in any browser. CEO 28/12: "cho phép tải được đuôi này".
 *
 * Safari opens them by itself; Chrome, Edge and Firefox on a computer do not.
 * There the photo is turned into a JPEG on the person's own machine, before
 * anything is sent, with the decoder in public/vendor (fetched only then).
 */
const DIR = '/vendor/libheif-1.23.5';
/** Longest side kept: everything a phone photo has that a post can use. */
const MAX_SIDE = 4096;

/** By name or type: Windows gives these files no type at all. */
export function isHeic(f: { name: string; type: string }): boolean {
  return /\.(heic|heif)$/i.test(f.name) || /image\/hei[cf]/i.test(f.type);
}
/** By the first bytes: a photo renamed to .jpg on its way through a chat app is still a HEIC. */
export function heicBytes(b: Uint8Array): boolean {
  const s = String.fromCharCode(...b.slice(4, 12)); return s.startsWith('ftyp') && /^(heic|heix|heim|heis|hevc|hevx|mif1|msf1)$/.test(s.slice(4));
}
/** iPhones save in Display P3, a wider set of colours. Read as plain sRGB, a red polish comes out dull. */
export function wideColour(b: Uint8Array): boolean {
  const s = String.fromCharCode(...b.slice(0, 16_384)); const n = s.indexOf('nclx');
  return s.includes('Display P3') || s.includes('D\0i\0s\0p\0l\0a\0y\0 \0P\x003') || (n > 0 && s.charCodeAt(n + 4) === 0 && s.charCodeAt(n + 5) === 12);
}
export const jpegName = (name: string): string => `${name.replace(/\.(heic|heif|jpe?g)$/i, '')}.jpg`;

/** This photo needs turning into a JPEG here: it is a HEIC, and this browser cannot open it. */
export async function needsHeic(f: File): Promise<boolean> {
  if (!isHeic(f) && !(/^image\/jpe?g$/i.test(f.type) || /\.jpe?g$/i.test(f.name))) return false;
  try { if (!heicBytes(new Uint8Array(await f.slice(0, 12).arrayBuffer()))) return false; } catch { return false; }
  try { const b = await createImageBitmap(f); b.close?.(); return false; } catch { return true; }
}

let worker: Worker | null = null; let idle = 0; let n = 0; let line: Promise<unknown> = Promise.resolve();
function done() { window.clearTimeout(idle); idle = window.setTimeout(() => { worker?.terminate(); worker = null; }, 60_000); }
function pixelsOf(bytes: ArrayBuffer): Promise<{ width: number; height: number; pixels: ArrayBuffer }> {
  return new Promise((resolve, reject) => {
    window.clearTimeout(idle); const w = (worker ??= new Worker(`${DIR}/worker.js`)); const id = ++n;
    const end = () => { w.removeEventListener('message', on); w.removeEventListener('error', bad); window.clearTimeout(late); done(); };
    // a worker that failed to load, or hangs on one photo, is replaced for the next one
    const drop = (why: string) => { end(); w.terminate(); if (worker === w) worker = null; reject(new Error(why)); };
    const on = (e: MessageEvent) => { if (e.data?.id !== id) return; end(); if (e.data.error) reject(new Error(e.data.error)); else resolve(e.data); };
    const bad = () => drop('worker'); const late = window.setTimeout(() => drop('timeout'), 60_000);
    w.addEventListener('message', on); w.addEventListener('error', bad); w.postMessage({ id, bytes }, [bytes]);
  });
}
async function convert(f: File): Promise<File> {
  const bytes = await f.arrayBuffer(); const colorSpace: PredefinedColorSpace = wideColour(new Uint8Array(bytes)) ? 'display-p3' : 'srgb';
  const p = await pixelsOf(bytes);
  const full = document.createElement('canvas'); full.width = p.width; full.height = p.height;
  const g = full.getContext('2d'); if (!g) throw new Error('canvas');
  g.putImageData(new ImageData(new Uint8ClampedArray(p.pixels), p.width, p.height, { colorSpace }), 0, 0);
  const k = Math.min(1, MAX_SIDE / Math.max(p.width, p.height)); let c = full;
  if (k < 1) { c = document.createElement('canvas'); c.width = Math.round(p.width * k); c.height = Math.round(p.height * k); c.getContext('2d')!.drawImage(full, 0, 0, c.width, c.height); full.width = 0; }
  const blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/jpeg', 0.92)); c.width = 0;
  if (!blob) throw new Error('jpeg');
  return new File([blob], jpegName(f.name), { type: 'image/jpeg', lastModified: f.lastModified });
}
/** The JPEG of a HEIC this browser cannot open; any other file comes back as it is. One at a time: a 48 MP photo is 190 MB of pixels. Throws when the photo itself is broken. */
export async function openable(f: File): Promise<File> {
  if (!(await needsHeic(f))) return f;
  const run = line.then(() => convert(f), () => convert(f)); line = run.catch(() => undefined); return run;
}
/** As `openable`, and never in the way: a photo that cannot be opened comes back untouched, for the screen to say so. */
export const openableOr = (f: File): Promise<File> => openable(f).catch(() => f);

/** The file dialog on a computer hides .heic behind "image/*". Safari is left alone: it turns them into JPEG by itself when a page asks for JPEG. */
export function widerAccept(accept: string): string {
  if (!accept || /heic/i.test(accept) || !/image\/(\*|jpe?g)|\.jpe?g/i.test(accept)) return accept;
  return `${accept},.heic,.heif`;
}
