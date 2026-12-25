/**
 * rt658 — NOBODY MAKES A FOLDER BY HAND.
 *
 * The team and the shop work in one place: the library page and the shop's "Gửi ảnh cho Lumio" page. A file put in a
 * box there is kept where posts are published from, and a copy is filed in Lumio's Google Drive by the machine:
 *   Lumio Booking / <salon> / Kho ảnh video / <box name> / 2026-12-25_ab12cd34.jpg
 * The folders are made by the app the first time a file needs them (the Drive login may only see folders it made
 * itself — see uploads/google-drive.service.ts), per salon, so one shop's files never sit in another's folder.
 *
 * Pure: names only. The copy itself is AutopilotService.archive.
 */
export const LIBRARY_ROOT = 'Kho ảnh video';
export const UNSORTED = 'Chưa phân loại';
export const BEFORE = 'Trước khi làm';

/** A folder name Drive takes and a person reads: no slashes, no control characters, 60 characters at most. */
function tidy(s: string): string {
  return s.replace(/[\\/\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
}

/** Which Drive folder a file sent to this box is filed in. A "before" photo has its own, whatever box was tapped. */
export function archiveFolder(box: unknown, before: boolean, mediaType: string): string {
  if (before && mediaType === 'photo') return BEFORE;
  const name = typeof box === 'string' ? tidy(box) : '';
  return name || UNSORTED;
}

/** "2026-12-25_ab12cd34.jpg": the day it was sent (UTC) and the start of its id, so two files never share a name. */
export function archiveFileName(o: { id: string; url: string; mediaType: string }, now: Date): string {
  const ext = (/\.([a-z0-9]{2,5})(?:\?|#|$)/i.exec(o.url)?.[1] ?? '').toLowerCase();
  const ok = o.mediaType === 'video' ? ['mp4', 'mov', 'm4v', 'webm'] : ['jpg', 'jpeg', 'png', 'webp'];
  return `${now.toISOString().slice(0, 10)}_${o.id.replace(/[^A-Za-z0-9]/g, '').slice(0, 8)}.${ok.includes(ext) ? ext : o.mediaType === 'video' ? 'mp4' : 'jpg'}`;
}
