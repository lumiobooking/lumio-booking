/**
 * rt605 — DRAW ONE POST RIGHT HERE, RIGHT NOW.
 *
 * "Thiết kế lại" used to only queue the post for the designer machine — a
 * page that has to be open on some Lumio computer. When it was not, the post
 * just sat there saying "being designed". The person who pressed the button
 * is looking at a browser that can draw: so it draws, in this tab, at once.
 * The same parts in the same order as the machine (design-parts): the album's
 * other pictures cut to the cover's shape, the wide cover for Google, then
 * the cover(s).
 */
import { trackBlob } from './library-track';
import { withLooks, type Look } from './subject-look';
import { apiBlob, apiFetch, apiUploadForm } from './api';
import { designParts, type PartsWant } from './design-parts';
import type { DesignSpec } from './autopilot-design';
import type { DrawTemplate } from './design-template';
import { clipFormat } from '../components/office/studio-render';

interface Todo { id: string; want?: PartsWant; spec: DesignSpec & { options?: { template?: DrawTemplate }[] }; assets: { id: string; mediaType: string; words?: { t: string; s: number; e: number }[] }[] }

/** Draws the queued design of one post in this browser and saves it. `null` = done; otherwise the reason, in Vietnamese. */
export async function drawPostNow(token: string | null, postId: string): Promise<string | null> {
  if (!token) return 'Chưa đăng nhập.';
  try {
    const { items } = await apiFetch<{ items: Todo[] }>(`/autopilot/design/todo?id=${encodeURIComponent(postId)}`, { token, quiet: true });
    const it = items.find((x) => x.id === postId);
    if (!it) return 'Bài sắp tới giờ đăng hoặc không còn chờ thiết kế.';
    if (it.spec.kind !== 'photo' && clipFormat()?.ext !== 'mp4') return 'Trình duyệt này không dựng được video. Bài đã xếp hàng cho máy dựng (trang Máy dựng ảnh, video).';
    const blobs = await withLooks(await Promise.all(it.assets.map(async (a) => ({ id: a.id, mediaType: a.mediaType, words: a.words ?? [], focus: (a as { focus?: [number, number] | null }).focus ?? null, blob: await apiBlob(`/autopilot/assets/${a.id}/bytes`, token, 300_000) }))), it.assets, (id, frames) => apiFetch<Look>(`/autopilot/assets/${id}/look`, { token, method: 'POST', body: { frames }, quiet: true }));
    const outs = await designParts(it.spec, blobs, it.want, (url) => apiBlob(`/content/design-templates/image?url=${encodeURIComponent(url)}`, token, 120_000), (it as { logo?: string | null }).logo ?? null,
            await trackBlob((it as { track?: { id: string } | null }).track, token), (it as { track?: { id: string } | null }).track?.id ?? null);
    for (const out of outs) {
      const f = new FormData(); f.append('file', out.blob, out.name);
      const up = await apiUploadForm<{ url: string }>(out.kind === 'image' ? '/uploads/post-image' : '/uploads/post-video', f, token, undefined, undefined, 10 * 60_000);
      await apiFetch(`/autopilot/design/${it.id}`, { token, method: 'POST', body: { url: up.url, ...(out.opt !== undefined ? { opt: out.opt } : {}), ...(out.slide !== undefined ? { slide: out.slide } : {}), ...(out.cut ? { cut: out.cut } : {}), ...(out.size ? { size: out.size } : {}) } });
    }
    return null;
  } catch (e) {
    return `Chưa dựng được ở đây (${e instanceof Error ? e.message : 'lỗi'}). Bài vẫn xếp hàng cho máy dựng.`;
  }
}

/** rt611: which waiting posts this tab draws now — photo posts only (a reel is the machine's job), a few at a time, and none another tab took in the last few minutes. Pure. */
export function waitingToDraw(items: { id: string; spec: { kind?: string } }[], taken: Record<string, number>, now: number, max = 3): string[] {
  return items.filter((x) => x.spec?.kind === 'photo' && !(now - (taken[x.id] ?? 0) < TAKEN_MS)).slice(0, max).map((x) => x.id);
}
const TAKEN_MS = 5 * 60_000; const TAKEN_KEY = 'lumio_design_taken';
let running = false;

/**
 * rt611 — NOBODY HAS TO KEEP A MACHINE OPEN. The designer machine is a page
 * somebody must leave open; when it is closed, drawn-by-plan posts sit waiting.
 * Any time someone on the team looks at the salon's calendar, their browser
 * quietly draws that salon's waiting photo posts (up to three), the same way
 * the machine would. Returns how many it drew. Never throws.
 */
export async function drawWaiting(token: string | null): Promise<number> {
  if (!token || running || typeof window === 'undefined') return 0;
  running = true; let done = 0;
  try {
    const { items } = await apiFetch<{ items: Todo[] }>('/autopilot/design/todo', { token, quiet: true });
    let taken: Record<string, number> = {};
    try { taken = JSON.parse(window.localStorage.getItem(TAKEN_KEY) || '{}') as Record<string, number>; } catch { /* no storage: just draw */ }
    for (const id of waitingToDraw(items, taken, Date.now())) {
      try { taken = { ...Object.fromEntries(Object.entries(taken).filter(([, t]) => Date.now() - t < TAKEN_MS)), [id]: Date.now() }; window.localStorage.setItem(TAKEN_KEY, JSON.stringify(taken)); } catch { /* fine */ }
      if ((await drawPostNow(token, id)) === null) done += 1;
    }
  } catch { /* not allowed, or offline: the machine still has the queue */ } finally { running = false; }
  return done;
}
