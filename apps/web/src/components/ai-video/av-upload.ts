'use client';

import type { UploadTicketDto } from '@/lib/ai-video/types';

/**
 * rt350 — the agency editor's upload, on Lumio's own door.
 *
 * The agency tool asks for a storage "ticket", streams the file straight to
 * Supabase (TUS), then tells the server "done" with the clip's size and length.
 * Lumio has no direct-to-storage tickets: the file goes through the API in one
 * multipart request that already carries those numbers. So the ticket here is
 * only a local handle — uploadFile() parks the file against it, and the
 * adapter (av-shared avFetch, on the "done" PUT) sends file + numbers together,
 * reporting progress through the callback parked with it.
 */

type Parked = { blob: Blob; onProgress?: (uploaded: number, total: number) => void; signal?: AbortSignal };
const parked = new Map<string, Parked>();

export function newTicket(kind: UploadTicketDto['kind'], extra: Partial<UploadTicketDto> = {}): UploadTicketDto {
  const id = `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return { id, kind, path: id, tusEndpoint: '', putUrl: '', apikey: '', token: '', bucket: 'lumio', contentType: '', ...extra };
}
export function takeParked(id: string): Parked | undefined {
  const p = parked.get(id);
  parked.delete(id);
  return p;
}

export type UploadOpts = {
  file: Blob;
  getTicket: () => Promise<UploadTicketDto>;
  onProgress?: (uploaded: number, total: number) => void;
  signal?: AbortSignal;
};

/** Parks the file; the real upload happens on the "done" call (see above). */
export async function uploadFile(o: UploadOpts): Promise<void> {
  const t = await o.getTicket();
  parked.set(t.id, { blob: o.file, onProgress: o.onProgress, signal: o.signal });
  o.onProgress?.(0, o.file.size);
}

/** Đọc thời lượng + kích thước video ngay trên trình duyệt (không cần máy chủ). */
export function probeVideo(file: File): Promise<{ durationMs: number; width: number; height: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    const done = (r: { durationMs: number; width: number; height: number }) => {
      URL.revokeObjectURL(url);
      resolve(r);
    };
    v.preload = 'metadata';
    v.muted = true;
    v.onloadedmetadata = () => done({ durationMs: Number.isFinite(v.duration) ? Math.round(v.duration * 1000) : 0, width: v.videoWidth || 0, height: v.videoHeight || 0 });
    v.onerror = () => done({ durationMs: 0, width: 0, height: 0 });
    setTimeout(() => done({ durationMs: 0, width: 0, height: 0 }), 15_000);
    v.src = url;
  });
}

/** Đọc thời lượng file âm thanh. */
export function probeAudio(file: File): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const a = document.createElement('audio');
    const done = (ms: number) => {
      URL.revokeObjectURL(url);
      resolve(ms);
    };
    a.preload = 'metadata';
    a.onloadedmetadata = () => done(Number.isFinite(a.duration) ? Math.round(a.duration * 1000) : 0);
    a.onerror = () => done(0);
    setTimeout(() => done(0), 10_000);
    a.src = url;
  });
}

/** Ảnh tĩnh: lấy kích thước; thời lượng quy ước 5 giây. */
export function probeImage(file: File): Promise<{ durationMs: number; width: number; height: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    const done = (r: { durationMs: number; width: number; height: number }) => {
      URL.revokeObjectURL(url);
      resolve(r);
    };
    img.onload = () => done({ durationMs: img.naturalWidth > 0 ? 5000 : 0, width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => done({ durationMs: 0, width: 0, height: 0 });
    img.src = url;
  });
}
