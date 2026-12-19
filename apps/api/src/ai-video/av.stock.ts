/**
 * rt524 — CẢNH KHO MIỄN PHÍ cho Video AI.
 *
 * When a salon's footage is too short for the video, or the sample calls for
 * scenes it does not have (the room, a transition), Ngọc fills in with free
 * stock footage licensed for commercial use (Pexels). Rules:
 *  - only atmosphere / transition / background shots, chosen by trade — never
 *    another studio's nails, brows or dishes passed off as this salon's work;
 *  - every stock file is named "Cảnh kho · Pexels · …" so staff see it on the
 *    timeline and can drop it, and the director is told it is NOT the salon's;
 *  - downloaded once into the salon's own storage (no hot-linking, no CORS
 *    surprises when the browser encodes the MP4);
 *  - only with PEXELS_API_KEY on the server; the salon can turn it off.
 */

export const STOCK_PREFIX = 'Cảnh kho · Pexels · ';
export const STOCK_SETTING_KEY = 'ai_video_stock';
export const STOCK_MAX_PER_VIDEO = 4;
const MAX_BYTES = 30 * 1024 * 1024;

export const isStockName = (name: unknown) => String(name ?? '').startsWith(STOCK_PREFIX);

/** What the director is told about a stock clip, ahead of what the vision pass saw. */
export const STOCK_NOTE = 'CẢNH KHO miễn phí (Pexels) — KHÔNG phải tiệm, thợ hay sản phẩm của tiệm. Chỉ dùng làm cảnh không khí, chuyển đoạn hoặc nền cho chữ; KHÔNG đặt dưới lời khoe kết quả, trước/sau hay lời khách review.';

/**
 * Atmosphere searches per trade. Deliberately no close-ups of finished work
 * (a nail set, brows, a plated dish): those must be the salon's own.
 */
export function stockQueries(trade: string | null | undefined): string[] {
  const t = String(trade ?? '').toUpperCase();
  if (/RESTAURANT|FOOD|CAFE|BAKERY|BUBBLE|PHO|BAR/.test(t)) return ['restaurant ambience', 'city street night', 'coffee steam', 'kitchen fire flame'];
  if (/MASSAGE|SPA|WELLNESS/.test(t)) return ['spa candles', 'relaxing spa stones', 'calm water ripple', 'green leaves sunlight'];
  if (/DENTAL|CLINIC|MED/.test(t)) return ['modern clinic interior', 'bright office window', 'city skyline day', 'smiling people walking'];
  if (/BROW|LASH|PMU|BEAUTY|HAIR|SALON|NAIL/.test(t)) return ['beauty salon interior', 'pastel flowers', 'makeup brushes', 'soft light window'];
  return ['bright interior', 'city street day', 'soft light window', 'flowers close up'];
}

export type StockClip = { id: number; link: string; width: number; height: number; durationMs: number; author: string; page: string; query: string };

type PexelsFile = { link?: string; width?: number; height?: number; file_type?: string; quality?: string };
type PexelsVideo = { id?: number; duration?: number; url?: string; user?: { name?: string }; video_files?: PexelsFile[] };

/** The best file of one Pexels video for a 9:16 (or other) edit: an MP4 near 720p, never 4K. */
export function pickFile(v: PexelsVideo, tall: boolean): PexelsFile | null {
  const files = (v.video_files ?? []).filter((f) => f.link && /^https:\/\//.test(f.link) && (f.file_type ?? '').includes('mp4') && (f.width ?? 0) > 0 && (f.height ?? 0) > 0);
  const ok = files.filter((f) => (tall ? (f.height ?? 0) >= (f.width ?? 0) : (f.width ?? 0) >= (f.height ?? 0)) && Math.max(f.width ?? 0, f.height ?? 0) <= 1920);
  const pool = ok.length ? ok : [];
  pool.sort((a, b) => Math.abs(Math.max(a.width ?? 0, a.height ?? 0) - 1280) - Math.abs(Math.max(b.width ?? 0, b.height ?? 0) - 1280));
  return pool[0] ?? null;
}

/** Search Pexels videos; [] when there is no key or the call fails. */
export async function searchStock(query: string, opts: { tall: boolean; perPage?: number; skip?: Set<number> }, fetchFn: typeof fetch = fetch, env: Record<string, string | undefined> = process.env): Promise<StockClip[]> {
  const key = String(env.PEXELS_API_KEY ?? '').trim();
  if (!key) return [];
  const u = new URL('https://api.pexels.com/videos/search');
  u.searchParams.set('query', query);
  u.searchParams.set('orientation', opts.tall ? 'portrait' : 'landscape');
  u.searchParams.set('size', 'medium');
  u.searchParams.set('per_page', String(Math.min(15, Math.max(3, opts.perPage ?? 8))));
  try {
    const r = await fetchFn(u.toString(), { headers: { Authorization: key }, signal: AbortSignal.timeout(15_000) });
    if (!r.ok) return [];
    const j = (await r.json().catch(() => ({}))) as { videos?: PexelsVideo[] };
    const out: StockClip[] = [];
    for (const v of j.videos ?? []) {
      if (!v.id || opts.skip?.has(v.id)) continue;
      const dur = Math.round((v.duration ?? 0) * 1000);
      if (dur < 3000 || dur > 60_000) continue;
      const f = pickFile(v, opts.tall);
      if (!f?.link) continue;
      out.push({ id: v.id, link: f.link, width: f.width ?? 0, height: f.height ?? 0, durationMs: dur, author: String(v.user?.name ?? '').slice(0, 80), page: String(v.url ?? ''), query });
    }
    return out;
  } catch {
    return [];
  }
}

/** Download one stock file (Pexels CDN only, size-capped). */
export async function downloadStock(link: string, fetchFn: typeof fetch = fetch): Promise<Buffer | null> {
  let host = '';
  try { host = new URL(link).hostname; } catch { return null; }
  if (!/(^|\.)pexels\.com$/i.test(host)) return null;
  try {
    const r = await fetchFn(link, { signal: AbortSignal.timeout(60_000), redirect: 'follow' });
    if (!r.ok) return null;
    const len = Number(r.headers.get('content-length') || 0);
    if (len > MAX_BYTES) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    return buf.length > 0 && buf.length <= MAX_BYTES ? buf : null;
  } catch {
    return null;
  }
}

/** The Pexels video id written into a stock file's name ("… #12345"), to skip repeats. */
export const stockIdOf = (name: unknown): number | null => {
  const m = String(name ?? '').match(/#(\d{3,})\b/);
  return m ? Number(m[1]) : null;
};

/** How many stock clips this video should get: none if footage already covers the length. */
export function stockNeeded(footageMs: number, targetSec: number, have: number): number {
  const gap = targetSec * 1000 - footageMs;
  if (gap <= 0) return 0;
  return Math.max(0, Math.min(STOCK_MAX_PER_VIDEO - have, Math.ceil(gap / 6000)));
}

// ---------------------------------------------------------------- manual search (the "Stock" box in the setup screen)

export type StockItem = { type: 'photo' | 'video'; id: number; thumb: string; author: string; durationMs: number };

/** Search videos AND photos for the picker; [] without a key. */
export async function searchPicker(q: string, tall: boolean, fetchFn: typeof fetch = fetch, env: Record<string, string | undefined> = process.env): Promise<StockItem[]> {
  const key = String(env.PEXELS_API_KEY ?? '').trim();
  if (!key || q.trim().length < 2) return [];
  const o = tall ? 'portrait' : 'landscape';
  const get = async (url: string) => {
    try {
      const r = await fetchFn(url, { headers: { Authorization: key }, signal: AbortSignal.timeout(15_000) });
      return r.ok ? ((await r.json().catch(() => ({}))) as Record<string, unknown>) : {};
    } catch { return {}; }
  };
  const qs = `query=${encodeURIComponent(q.trim().slice(0, 60))}&orientation=${o}&per_page=9`;
  const [v, p] = await Promise.all([get(`https://api.pexels.com/videos/search?${qs}&size=medium`), get(`https://api.pexels.com/v1/search?${qs}`)]);
  const vids = ((v.videos as PexelsVideo[] | undefined) ?? []).filter((x) => x.id && (x.duration ?? 0) >= 3 && (x.duration ?? 0) <= 60 && pickFile(x, tall))
    .map((x) => ({ type: 'video' as const, id: x.id as number, thumb: String((x as { image?: string }).image ?? ''), author: String(x.user?.name ?? ''), durationMs: Math.round((x.duration ?? 0) * 1000) }));
  const pics = ((p.photos as Array<{ id?: number; photographer?: string; src?: { medium?: string } }> | undefined) ?? []).filter((x) => x.id && x.src?.medium)
    .map((x) => ({ type: 'photo' as const, id: x.id as number, thumb: String(x.src?.medium ?? ''), author: String(x.photographer ?? ''), durationMs: 0 }));
  return [...vids.slice(0, 6), ...pics.slice(0, 6)].filter((x) => /^https:\/\//.test(x.thumb));
}

/** One picked item, resolved to a downloadable file. */
export async function resolvePick(type: 'photo' | 'video', id: number, tall: boolean, fetchFn: typeof fetch = fetch, env: Record<string, string | undefined> = process.env): Promise<{ link: string; width: number; height: number; durationMs: number; author: string; mime: string } | null> {
  const key = String(env.PEXELS_API_KEY ?? '').trim();
  if (!key || !Number.isInteger(id) || id <= 0) return null;
  try {
    if (type === 'video') {
      const r = await fetchFn(`https://api.pexels.com/videos/videos/${id}`, { headers: { Authorization: key }, signal: AbortSignal.timeout(15_000) });
      if (!r.ok) return null;
      const v = (await r.json()) as PexelsVideo;
      const f = pickFile(v, tall) ?? pickFile(v, !tall);
      if (!f?.link) return null;
      return { link: f.link, width: f.width ?? 0, height: f.height ?? 0, durationMs: Math.round((v.duration ?? 0) * 1000), author: String(v.user?.name ?? ''), mime: 'video/mp4' };
    }
    const r = await fetchFn(`https://api.pexels.com/v1/photos/${id}`, { headers: { Authorization: key }, signal: AbortSignal.timeout(15_000) });
    if (!r.ok) return null;
    const p = (await r.json()) as { width?: number; height?: number; photographer?: string; src?: { large2x?: string; large?: string } };
    const link = p.src?.large2x || p.src?.large;
    if (!link) return null;
    return { link, width: p.width ?? 0, height: p.height ?? 0, durationMs: 0, author: String(p.photographer ?? ''), mime: 'image/jpeg' };
  } catch {
    return null;
  }
}
