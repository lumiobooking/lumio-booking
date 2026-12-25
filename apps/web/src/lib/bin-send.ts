/**
 * rt647 — ONE WAY TO SEND A FILE INTO THE LIBRARY.
 *
 * The team's library page and the shop's own "Gửi ảnh, video cho Lumio" page send files the same way: measured in the
 * browser (size, sharpness, a fingerprint for duplicates), uploaded, then put in the library with the folder the
 * person chose and — for a photo — whether it was taken BEFORE the service. Only the last step's address differs
 * (`/autopilot/assets` for the team's page, `/media-inbox/assets` for the shop's). Returns a line the person can
 * read when the file was not taken, null when it went in; throws on a network failure so the caller may retry.
 */
import { apiFetch, apiUploadForm } from './api';
import { VIDEO_MAX_SEC, preparePhoto, prepareVideo } from './autopilot-media';

/** rt659: the plan link has no login — it brings its own way to upload a file and to put it in the library. */
export interface BinIo {
  upload(kind: 'photo' | 'video', form: FormData, timeoutMs: number): Promise<{ url: string }>;
  add(body: Record<string, unknown>): Promise<unknown>;
}
export interface BinSend { token: string | null; L: (vi: string, en: string) => string; path?: string; folder?: string; before?: boolean; faceOk?: boolean; io?: BinIo }

export async function sendToBin(f: File, o: BinSend): Promise<string | null> {
  const { token, L } = o;
  const io: BinIo = o.io ?? {
    upload: (kind, form, timeoutMs) => apiUploadForm<{ url: string }>(kind === 'video' ? '/uploads/post-video' : '/uploads/post-image', form, token, undefined, undefined, timeoutMs),
    add: (body) => apiFetch(o.path ?? '/autopilot/assets', { token, method: 'POST', body }),
  };
  const faceOk = o.faceOk === true;
  const isVideo = f.type.startsWith('video/') || /\.(mp4|mov|m4v|webm)$/i.test(f.name);
  const isPhoto = f.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name);
  let item: Record<string, unknown>;
  if (isVideo) {
    const v = await prepareVideo(f);
    if (v.durationSec > VIDEO_MAX_SEC) {
      return L(`${f.name}: dài ${Math.round(v.durationSec)} giây — Reels tối đa ${VIDEO_MAX_SEC} giây, chưa tải lên.`, `${f.name}: ${Math.round(v.durationSec)}s — Reels take up to ${VIDEO_MAX_SEC}s, not uploaded.`);
    }
    let posterUrl: string | null = null;
    if (v.poster) {
      const pf = new FormData(); pf.append('file', v.poster, 'poster.jpg');
      posterUrl = (await io.upload('photo', pf, 120_000)).url;
    }
    const vf = new FormData(); vf.append('file', v.file, v.file.name);
    const up = await io.upload('video', vf, 10 * 60_000);
    item = { url: up.url, mediaType: 'video', posterUrl, width: v.width, height: v.height, durationSec: v.durationSec, sharpness: v.sharpness, phash: v.phash, faceOk };
  } else if (isPhoto) {
    const p = await preparePhoto(f);
    const pf = new FormData(); pf.append('file', p.file, f.name.replace(/\.[^.]+$/, '') + '.jpg');
    const up = await io.upload('photo', pf, 120_000);
    item = { url: up.url, mediaType: 'photo', width: p.width, height: p.height, sharpness: p.sharpness, phash: p.phash, faceOk };
  } else {
    return L(`${f.name}: không phải ảnh hay video.`, `${f.name}: not a photo or video.`);
  }
  // Into the library at once: a dropped connection later loses nothing already sent.
  await io.add({ items: [item], ...(o.folder ? { folder: o.folder } : {}), ...(o.before ? { before: true } : {}) });
  return null;
}
