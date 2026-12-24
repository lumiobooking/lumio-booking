/**
 * rt596 — EACH NETWORK GETS THE PICTURE IN ITS OWN SHAPE.
 *
 * A designed post is drawn 4:5 for the feed (Facebook, Instagram). Google
 * Business shows a post's picture landscape — 4:3, about 16:9 on a phone — so
 * the 4:5 cover loses its top and bottom there. The designer machine therefore
 * draws the cover a second time, wide, and this file keeps track of it: which
 * shapes a post needs, where the drawn ones are recorded, and which file each
 * network is sent.
 *
 * The wide file is recorded on the post's own designSpec (no new table), tied
 * to the cover it was drawn for. If the team swaps the cover for another
 * picture, the wide one no longer matches and is simply not used — Google then
 * gets the post's picture as it is, exactly as before this change.
 *
 * TikTok is not here on purpose: Lumio sends TikTok video only, and a reel is
 * already 9:16. There is no story publishing, so no 9:16 photo is drawn.
 *
 * All pure.
 */

export type SizeKey = 'wide';
export const SIZE_KEYS: readonly SizeKey[] = ['wide'];
/** What each shape measures, in pixels. `feed` is the cover itself. */
export const SIZES = { feed: { w: 1080, h: 1350 }, wide: { w: 1200, h: 900 } } as const;
/** Which network is sent which extra shape. */
const CHANNEL_SIZE: Record<string, SizeKey | undefined> = { google: 'wide' };

const HTTPS = /^https:\/\/\S+$/i;
type Media = { url: string; kind: string };
interface Sized { rendered?: unknown; cover?: unknown; sized?: unknown }

export function isSizeKey(v: unknown): v is SizeKey { return (SIZE_KEYS as readonly string[]).includes(String(v)); }

/** The extra shapes a photo post needs drawn: only those a chosen network shows. Pure. */
export function sizesWanted(channels: readonly string[] | unknown, kind: unknown): SizeKey[] {
  if (kind !== 'photo' || !Array.isArray(channels)) return [];
  return SIZE_KEYS.filter((s) => (channels as unknown[]).some((c) => CHANNEL_SIZE[String(c)] === s));
}

/**
 * The album pictures still to be cut to the cover's shape: every picture
 * after the cover that is still one of the shop's own originals. One already
 * cut no longer matches its original's address, so it is never done twice. Pure.
 */
export function slidesWanted(media: unknown, assets: readonly { id: string; url: string; focus?: [number, number] | null }[]): { at: number; asset: string; focus?: [number, number] }[] {
  if (!Array.isArray(media)) return [];
  const out: { at: number; asset: string; focus?: [number, number] }[] = [];
  (media as Media[]).forEach((m, i) => {
    if (i === 0 || !m || m.kind !== 'image') return;
    const a = assets.find((x) => x.url === m.url);
    if (a) out.push({ at: i, asset: a.id, ...(a.focus ? { focus: a.focus } : {}) });
  });
  return out;
}

/**
 * rt615: before a post is designed again, its album pictures (not the cover)
 * go back to the bin originals, so they are cut afresh — with whatever the
 * cut now carries (the shop's signature). Only when the album still lines up
 * with the post's photos one to one; otherwise nothing is touched. Pure.
 */
export function slidesToOriginals(media: unknown, originals: readonly (string | null | undefined)[]): Media[] | null {
  if (!Array.isArray(media) || media.length < 2 || media.length !== originals.length) return null;
  const list = media as Media[];
  let changed = false;
  const out = list.map((m, i) => {
    const o = originals[i];
    if (i === 0 || !m || m.kind !== 'image' || !o || !HTTPS.test(o) || m.url === o) return m;
    changed = true; return { url: o, kind: 'image' as const };
  });
  return changed ? out : null;
}

/** The media with one album picture replaced by its cut version, or null when `at` is not an album picture. Pure. */
export function withSlide(media: unknown, at: number, url: string): Media[] | null {
  if (!Array.isArray(media) || !Number.isInteger(at) || at < 1 || at >= media.length || !HTTPS.test(url)) return null;
  const list = media as Media[];
  if (list[at]?.kind !== 'image') return null;
  return list.map((m, i) => (i === at ? { url, kind: 'image' } : m));
}

/** The spec with one drawn shape recorded for one option (0 when the post has a single design). Pure. */
export function withSized<T extends Sized>(spec: T, size: SizeKey, opt: number, url: string): T {
  const i = Number.isInteger(opt) && opt >= 0 && opt < 12 ? opt : 0;
  const all = (spec.sized && typeof spec.sized === 'object' ? spec.sized : {}) as Record<string, unknown>;
  const list = Array.isArray(all[size]) ? [...(all[size] as (string | null)[])] : [];
  while (list.length <= i) list.push(null);
  list[i] = HTTPS.test(url) ? url : null;
  return { ...spec, sized: { ...all, [size]: list } };
}

/**
 * The drawn `size` that belongs to the cover the post carries now, or null.
 * A post with options matches its cover against the drawn options; a single
 * design against the cover recorded when it was drawn. Pure.
 */
export function sizedUrl(spec: unknown, coverUrl: string | null | undefined, size: SizeKey): string | null {
  const s = (spec && typeof spec === 'object' ? spec : {}) as Sized;
  const list = (s.sized as Record<string, unknown> | undefined)?.[size];
  if (!Array.isArray(list) || !coverUrl) return null;
  const rendered = Array.isArray(s.rendered) ? (s.rendered as unknown[]) : [];
  const i = rendered.length > 1 ? rendered.indexOf(coverUrl) : (s.cover === coverUrl || rendered[0] === coverUrl ? 0 : -1);
  const url = i >= 0 ? list[i] : null;
  return typeof url === 'string' && HTTPS.test(url) ? url : null;
}

/**
 * What one network is sent: the post's media, with the cover swapped for the
 * shape that network shows when one was drawn for this very cover. Anything
 * else — another network, a video post, a cover the team replaced — comes back
 * untouched. Pure.
 */
export function mediaForChannel<M extends Media>(channel: string, media: readonly M[], spec: unknown): M[] {
  const size = CHANNEL_SIZE[channel];
  const first = media[0];
  if (!size || !first || first.kind !== 'image') return [...media];
  const url = sizedUrl(spec, first.url, size);
  return url ? [{ ...first, url }, ...media.slice(1)] : [...media];
}

/** Every extra file recorded on a post, so the clean-up removes them with the post's own pictures. Pure. */
export function sizedUrls(spec: unknown): string[] {
  const all = ((spec && typeof spec === 'object' ? spec : {}) as Sized).sized;
  if (!all || typeof all !== 'object') return [];
  return Object.values(all as Record<string, unknown>).flatMap((l) => (Array.isArray(l) ? l : [])).filter((u): u is string => typeof u === 'string' && HTTPS.test(u));
}

/**
 * rt606: the design options drawn for a post — each with its name, its
 * picture, and whether it is the one the post carries now. Empty when the
 * post has a single design. Pure.
 */
export function designOptionsOf(spec: unknown, coverUrl: string | null): { opt: number; name: string; url: string; on: boolean; ai?: boolean }[] {
  const s = (spec && typeof spec === 'object' ? spec : {}) as { options?: unknown; rendered?: unknown; judge?: { pick?: unknown } };
  // rt609: the look the second look picked is marked, so the team sees what the machine chose and can still take another
  const ai = Number.isInteger(s.judge?.pick) ? Number(s.judge?.pick) : -1;
  const opts = Array.isArray(s.options) ? (s.options as { name?: unknown; template?: { name?: unknown } }[]) : [];
  const rendered = Array.isArray(s.rendered) ? (s.rendered as unknown[]) : [];
  if (opts.length < 2) return [];
  return opts.map((o, i) => ({ opt: i, name: String(o?.template?.name ?? o?.name ?? `Mẫu ${i + 1}`).slice(0, 40), url: rendered[i] })).filter((o): o is { opt: number; name: string; url: string } => typeof o.url === 'string' && HTTPS.test(o.url))
    .map((o) => ({ ...o, on: o.url === coverUrl, ...(o.opt === ai ? { ai: true } : {}) }));
}
