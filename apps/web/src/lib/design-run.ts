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
    const blobs = await Promise.all(it.assets.map(async (a) => ({ id: a.id, mediaType: a.mediaType, words: a.words ?? [], blob: await apiBlob(`/autopilot/assets/${a.id}/bytes`, token, 300_000) })));
    const outs = await designParts(it.spec, blobs, it.want, (url) => apiBlob(`/content/design-templates/image?url=${encodeURIComponent(url)}`, token, 120_000));
    for (const out of outs) {
      const f = new FormData(); f.append('file', out.blob, out.name);
      const up = await apiUploadForm<{ url: string }>(out.kind === 'image' ? '/uploads/post-image' : '/uploads/post-video', f, token, undefined, undefined, 10 * 60_000);
      await apiFetch(`/autopilot/design/${it.id}`, { token, method: 'POST', body: { url: up.url, ...(out.opt !== undefined ? { opt: out.opt } : {}), ...(out.slide !== undefined ? { slide: out.slide } : {}), ...(out.size ? { size: out.size } : {}) } });
    }
    return null;
  } catch (e) {
    return `Chưa dựng được ở đây (${e instanceof Error ? e.message : 'lỗi'}). Bài vẫn xếp hàng cho máy dựng.`;
  }
}
