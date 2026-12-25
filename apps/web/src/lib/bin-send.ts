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
  /** rt661: a clip straight to Google Drive — the server opens the upload, the phone sends the bytes to Google. */
  direct?: BinDirect;
}
export interface BinDirect {
  session(body: { mime: string; size: number; folder?: string }): Promise<{ direct: boolean; sessionUrl?: string }>;
  import(body: { fileId: string; folder?: string }): Promise<{ jobId: string }>;
  status(jobId: string): Promise<{ state: string; url: string | null; error?: string | null }>;
}

/** The bytes of one clip to the address Google gave for it. Resolves with the file's id in Drive. */
function putToDrive(sessionUrl: string, file: File, onProgress?: (f: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', sessionUrl);
    xhr.timeout = 30 * 60_000;
    xhr.upload.onprogress = (e) => { if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total); };
    xhr.onload = () => {
      let id = '';
      try { id = String((JSON.parse(xhr.responseText) as { id?: string }).id ?? ''); } catch { /* no JSON */ }
      if (xhr.status >= 200 && xhr.status < 300 && id) resolve(id); else reject(new Error(`drive ${xhr.status}`));
    };
    xhr.onerror = () => reject(new Error('drive network'));
    xhr.ontimeout = () => reject(new Error('drive timeout'));
    xhr.send(file);
  });
}

/**
 * A clip through Drive: null when this door has no Drive (the caller then uses the old door). Once the bytes are
 * in Drive a failure is thrown, not swallowed — sending the same clip again by the old door would double it.
 */
async function videoThroughDrive(d: BinDirect, file: File, folder: string | undefined, onProgress?: (f: number) => void): Promise<string | null> {
  let fileId: string;
  try {
    const mime = file.type || (/\.mov$/i.test(file.name) ? 'video/quicktime' : /\.webm$/i.test(file.name) ? 'video/webm' : 'video/mp4');
    const s = await d.session({ mime, size: file.size, ...(folder ? { folder } : {}) });
    if (!s.direct || !s.sessionUrl) return null;
    fileId = await putToDrive(s.sessionUrl, file, onProgress);
  } catch { return null; }
  const { jobId } = await d.import({ fileId, ...(folder ? { folder } : {}) });
  for (let i = 0; i < 450; i += 1) {
    await new Promise((r) => setTimeout(r, i < 5 ? 1000 : 2000));
    const j = await d.status(jobId);
    if (j.state === 'done' && j.url) return j.url;
    if (j.state === 'error') throw new Error(j.error || 'Không chuyển được clip.');
  }
  throw new Error('Clip đã gửi nhưng xử lý quá lâu. Báo Lumio giúp em.');
}

/** Clips that must go through our own server are held whole in its memory: those go one at a time, whoever calls. */
let ownDoor: Promise<unknown> = Promise.resolve();
function oneAtATime<T>(work: () => Promise<T>): Promise<T> {
  const run = ownDoor.then(work, work);
  ownDoor = run.catch(() => undefined);
  return run;
}

/** The signed-in doors (the shop's page and the team's library page) share these. */
export function signedInDirect(token: string | null): BinDirect {
  return {
    session: (body) => apiFetch('/media-inbox/video/session', { token, method: 'POST', body, quiet: true }),
    import: (body) => apiFetch('/media-inbox/video/import', { token, method: 'POST', body, quiet: true }),
    status: (jobId) => apiFetch(`/media-inbox/video/import/${encodeURIComponent(jobId)}`, { token, quiet: true }),
  };
}
export interface BinSend { token: string | null; L: (vi: string, en: string) => string; path?: string; folder?: string; before?: boolean; faceOk?: boolean; io?: BinIo; /** 0..1 while a clip's bytes are going up */ onProgress?: (f: number) => void }

export async function sendToBin(f: File, o: BinSend): Promise<string | null> {
  const { token, L } = o;
  const io: BinIo = o.io ?? {
    upload: (kind, form, timeoutMs) => apiUploadForm<{ url: string }>(kind === 'video' ? '/uploads/post-video' : '/uploads/post-image', form, token, undefined, undefined, timeoutMs),
    add: (body) => apiFetch(o.path ?? '/autopilot/assets', { token, method: 'POST', body }),
    direct: signedInDirect(token),
  };
  let inDrive = false;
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
    // rt661: straight to Drive when this door has it; else through our server, one clip at a time
    let url = io.direct ? await videoThroughDrive(io.direct, v.file, o.folder, o.onProgress) : null;
    if (url) inDrive = true;
    else url = (await oneAtATime(() => { const vf = new FormData(); vf.append('file', v.file, v.file.name); return io.upload('video', vf, 10 * 60_000); })).url;
    const up = { url };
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
  await io.add({ items: [item], ...(o.folder ? { folder: o.folder } : {}), ...(o.before ? { before: true } : {}), ...(inDrive ? { inDrive: true } : {}) });
  return null;
}
