/**
 * rt748 — the picture to show for a file a shop sent. One kept on Google Drive is known by the address of its PAGE there
 * (…/file/d/<id>/view), which an <img> cannot show: Zb nails' photos stood as broken pictures (30/12/2026). Drive makes a
 * small picture of any photo or clip, so that is what is asked for. Null: nothing to show, the film icon stands. Pure.
 */
export interface ThumbItem { url: string; kind: 'image' | 'video'; driveUrl?: string; driveFileId?: string; thumbUrl?: string }
const driveId = (u: string | undefined): string | null => {
  try { const x = new URL(String(u ?? '')); if (!/^(drive|docs)\.google\.com$/.test(x.hostname)) return null; const id = /\/d\/([\w-]{10,})/.exec(x.pathname)?.[1] ?? x.searchParams.get('id'); return id && /^[\w-]{10,}$/.test(id) ? id : null; } catch { return null; }
};
export function thumbOf(m: ThumbItem): string | null {
  if (m.thumbUrl) return m.thumbUrl;
  const id = driveId(m.url) ?? (m.kind === 'video' ? m.driveFileId || driveId(m.driveUrl) : null);
  return id ? `https://drive.google.com/thumbnail?id=${id}&sz=w800` : m.kind === 'image' ? m.url : null;
}
