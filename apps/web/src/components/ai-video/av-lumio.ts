'use client';

/**
 * rt350 — THE AGENCY EDITOR ON LUMIO'S API.
 *
 * The AI Video editor is the agency tool's own code (lumioagency.work), kept
 * as close to the original as possible so it looks and works the same. It
 * calls Next routes under /api/ai-video/…; Lumio serves the same work from
 * its NestJS API under /ai-video/… with a bearer token, per salon. avFetch()
 * takes the agency call, makes the Lumio one, and hands back a Response the
 * ported code reads unchanged. Tenant is never sent: the token carries it.
 */
import { apiFetch, apiUploadForm } from '@/lib/api';
import type { AvDetail } from '@/lib/ai-video/types';
import { newTicket, takeParked } from '@/components/ai-video/av-upload';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8005/api';
let token: string | null = null;
/** The page sets the signed-in token once (and again when it changes). */
export function setAvToken(t: string | null) { token = t; }

/** API-relative file addresses (/ai-video/file?t=…) → absolute, for <video>, canvas and downloads. */
export const absUrl = (u: string | null | undefined): string | null => (u ? (u.startsWith('/') ? `${API}${u}` : u) : null);

export function fixDetail(d: AvDetail): AvDetail {
  const map = (r: Record<string, string>) => Object.fromEntries(Object.entries(r ?? {}).map(([k, v]) => [k, absUrl(v) ?? v]));
  const lib = (xs: AvDetail['library']['music']) => (xs ?? []).map((x) => ({ ...x, url: absUrl(x.url) }));
  return {
    ...d,
    users: d.users ?? [],
    footage: (d.footage ?? []).map((f) => ({ ...f, url: absUrl(f.url) })),
    renders: (d.renders ?? []).map((r) => ({ ...r, url: absUrl(r.url) })),
    assets: { ...d.assets, sources: map(d.assets?.sources), sfx: map(d.assets?.sfx), music: absUrl(d.assets?.music), logo: absUrl(d.assets?.logo) },
    library: { music: lib(d.library?.music), sfx: lib(d.library?.sfx) },
    project: { ...d.project, clientName: d.project.clientName || d.project.brand?.name || '' },
  };
}

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data ?? {}), { status, headers: { 'content-type': 'application/json' } });
const fail = (e: unknown, status = 400) => json({ error: e instanceof Error ? e.message : String(e || 'Lỗi') }, status);

async function call<T>(path: string, method: 'GET' | 'POST' | 'PATCH' | 'DELETE' = 'GET', body?: unknown): Promise<T> {
  return apiFetch<T>(path, { method, token, body, quiet: true });
}
const detailOf = async (id: string) => fixDetail(await call<AvDetail>(`/ai-video/projects/${id}`));

/** Agency URL + init → Lumio API → Response. */
export async function avFetch(input: string, init: { method?: string; body?: BodyInit | null; headers?: HeadersInit } = {}): Promise<Response> {
  const method = (init.method ?? 'GET').toUpperCase();
  let body: Record<string, unknown> = {};
  try { body = typeof init.body === 'string' && init.body ? JSON.parse(init.body) : {}; } catch { body = {}; }
  const u = new URL(input, 'http://x');
  const parts = u.pathname.replace(/^\/api\/ai-video\/?/, '').split('/').filter(Boolean);
  const q = u.searchParams;
  try {
    // ---- /projects/:id[/sub]
    if (parts[0] === 'projects' && parts[1]) {
      const id = encodeURIComponent(parts[1]);
      const sub = parts[2] ?? '';
      if (!sub) {
        if (method === 'GET') return json(await detailOf(id));
        if (method === 'PATCH') return json(fixDetail(await call<AvDetail>(`/ai-video/projects/${id}/act`, 'POST', body)));
        if (method === 'DELETE') return json(await call(`/ai-video/projects/${id}`, 'DELETE'));
      }
      if (sub === 'chat') {
        const r = await call<{ ok: boolean; error?: string }>(`/ai-video/projects/${id}/chat`, 'POST', body);
        return json({ ok: r.ok, error: r.ok ? '' : r.error ?? '', detail: await detailOf(id) });
      }
      if (sub === 'analyze') {
        if (method === 'PATCH') return json({ ok: true }); // "keep in the client's store" — the salon's media host keeps everything
        return json(await call(`/ai-video/projects/${id}/analyze`, 'POST', body));
      }
      if (sub === 'upload') {
        if (method === 'POST') {
          const kind = body.kind === 'render' ? 'render' : 'footage';
          const t = newTicket(kind, { contentType: kind === 'render' ? 'video/mp4' : '' });
          return json({ footageId: t.id, ticket: t });
        }
        if (method === 'PUT') {
          const tid = String(body.footageId ?? body.path ?? '');
          const pk = takeParked(tid);
          if (!pk) return fail('Tệp tải lên đã hết hạn — chọn lại tệp.');
          const form = new FormData();
          if (body.kind === 'render') {
            form.append('file', pk.blob, 'video.mp4');
            form.append('version', String(body.version ?? ''));
            form.append('durationMs', String(body.durationMs ?? 0));
            await apiUploadForm(`/ai-video/projects/${id}/render`, form, token, (lo, to) => pk.onProgress?.(lo, to), pk.signal, 15 * 60_000);
          } else {
            const name = (pk.blob as File).name || 'clip.mp4';
            form.append('file', pk.blob, name);
            form.append('durationMs', String(body.durationMs ?? 0));
            form.append('width', String(body.width ?? 0));
            form.append('height', String(body.height ?? 0));
            await apiUploadForm(`/ai-video/projects/${id}/footage`, form, token, (lo, to) => pk.onProgress?.(lo, to), pk.signal, 15 * 60_000);
          }
          return json({ ok: true });
        }
        if (method === 'DELETE') return json(await call(`/ai-video/projects/${id}/footage/${encodeURIComponent(q.get('footageId') ?? '')}`, 'DELETE'));
      }
      if (sub === 'brain') {
        if (method === 'GET') return json({ ...(await call<Record<string, unknown>>('/ai-video/brain')), shared: false, clientName: '' });
        if (method === 'PUT') return json({ ...(await call<Record<string, unknown>>('/ai-video/brain', 'PATCH', body)), shared: false, clientName: '' });
        if (method === 'POST') return json({ ...(await call<Record<string, unknown>>('/ai-video/brain/learn', 'POST', body)), shared: false, clientName: '' });
      }
      if (sub === 'voice') {
        if (method === 'GET') return json(await call('/ai-video/voices'));
        const f = await call<{ durationMs?: number }>(`/ai-video/projects/${id}/voice`, 'POST', body);
        return json({ durationMs: f?.durationMs ?? 0 });
      }
      if (sub === 'stats') return json(await call(`/ai-video/projects/${id}/stats`, 'PATCH', body));
      if (sub === 'library') {
        // the agency's "this client's saved footage" shelf — on Lumio every salon's media lives in its own library
        if (method === 'GET') return json({ items: [] });
        return fail('Kho footage của khách chưa có trên Lumio — tải file trực tiếp ở ô Footage.');
      }
      if (sub === 'media') {
        if (method === 'GET') return json({ items: [] });
        return fail('Ảnh kho / ảnh AI / video AI có phí chưa bật trên Lumio.');
      }
      if (sub === 'grow') return fail('Bộ đăng bài & ý tưởng chưa có trên Lumio — dùng Phòng Marketing (Mây) để đăng.');
    }
    // ---- shared
    if (parts[0] === 'ideas') return json(await call('/ai-video/ideas', 'POST', body));
    if (parts[0] === 'templates') return json({ templates: [] });
    if (parts[0] === 'library') {
      if (method === 'GET') {
        const r = await call<{ canEdit: boolean; items: Array<Record<string, unknown>> }>('/ai-video/library');
        return json({ manage: r.canEdit, assets: (r.items ?? []).map((x) => ({ ...x, url: absUrl(x.url as string | null) })) });
      }
      if (method === 'POST') {
        const t = newTicket('library');
        libraryMeta.set(t.id, body);
        return json({ id: t.id, ticket: t });
      }
      if (method === 'PUT') {
        const tid = String(body.id ?? '');
        const pk = takeParked(tid);
        const meta = libraryMeta.get(tid) ?? {};
        libraryMeta.delete(tid);
        if (!pk) return fail('Tệp tải lên đã hết hạn — chọn lại tệp.');
        const form = new FormData();
        form.append('file', pk.blob, String(meta.fileName ?? 'audio.mp3'));
        form.append('kind', String(meta.kind ?? 'music'));
        form.append('title', String(meta.title ?? 'Nhạc'));
        form.append('licenseSource', String(meta.licenseSource ?? ''));
        form.append('rights', 'true');
        form.append('durationMs', String((body.uploaded as { durationMs?: number } | undefined)?.durationMs ?? 0));
        const row = await apiUploadForm<{ id: string }>('/ai-video/library', form, token, (lo, to) => pk.onProgress?.(lo, to), pk.signal);
        return json({ ok: true, id: row?.id ?? tid });
      }
      if (method === 'DELETE') return json(await call(`/ai-video/library/${encodeURIComponent(q.get('id') ?? '')}`, 'DELETE'));
    }
    return fail(`Chưa hỗ trợ trên Lumio: ${method} ${u.pathname}`, 404);
  } catch (e) {
    return fail(e);
  }
}
const libraryMeta = new Map<string, Record<string, unknown>>();
