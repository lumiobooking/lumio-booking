/**
 * rt410 — A LIBRARY PICTURE'S BYTES, THROUGH LUMIO.
 *
 * The owner picks a library picture in "Ảnh, video — bàn của Ngọc" and the
 * browser must draw it on a canvas and export it. A browser only allows that
 * when the picture's host answers with CORS headers; a salon's pictures live
 * on a storage bucket, a Facebook CDN, a service image somewhere — most do
 * not. The thumbnail shows, the canvas refuses: "Không mở được ảnh này để dựng".
 *
 * So the API hands over the bytes of the salon's OWN library item. These pure
 * rules decide what the server may fetch and what it may hand back.
 */
export const PHOTO_MAX_BYTES = 12_000_000;
export const PHOTO_MAX_HOPS = 3;

/** Only a public https address: no IP literals, no localhost, no internal names, no credentials, no odd ports. */
export function fetchablePhotoUrl(raw: unknown): string | null {
  let u: URL;
  try { u = new URL(String(raw ?? '')); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password) return null;
  if (u.port && u.port !== '443') return null;
  const h = u.hostname.toLowerCase();
  if (!h.includes('.') || h.endsWith('.')) return null;
  if (/^[\d.]+$/.test(h) || h.includes(':') || h.startsWith('[')) return null;
  if (/(^|\.)(localhost|local|internal|lan|home|corp|intranet|test|invalid|onion)$/.test(h)) return null;
  return u.toString();
}

/** The picture's real type from its first bytes; null = not a picture a canvas draws. */
export function sniffImage(b: Uint8Array): 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif' | null {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return 'image/gif';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return null;
}
