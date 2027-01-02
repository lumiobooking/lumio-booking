/**
 * rt596 — EVERYTHING ONE POST NEEDS DRAWN, IN THE ORDER IT IS SENT.
 *
 * Both designer pages (the render station and a salon's own autopilot page)
 * call this. It puts each photo right first (photo-fix), then draws:
 *   1. the album's other pictures, cut to the cover's 4:5;
 *   2. the cover again, wide, when the post goes to Google;
 *   3. the cover(s) — last, because the cover is what marks the post designed.
 * A part that fails is left out; only the cover failing fails the post.
 */
import { designAny, type DesignSpec } from './autopilot-design';
import { designAllOptions, type DrawTemplate } from './design-template';
import { isCompose, type Compose } from './design-compose';
import type { Subject } from './design-clear';
import type { Moment } from './subject-look';
import { designRecipe, recipeFits } from './design-recipe';
import { recipeFrom } from './design-recipes';
import { designSlide, designWide } from './design-wide';
import { fixPhoto } from './photo-fix';
import { loadSfx, setLibraryTrack, type CaptionWord } from './reel-audio';
import { TRACK_KEYS } from './track-keys';
import { drawLogoSeal } from './design-seal';

export interface PartsWant { sizes?: string[]; slides?: { at: number; asset: string; focus?: [number, number] }[] }
export interface Part { blob: Blob; name: string; kind: 'image' | 'video'; opt?: number; slide?: number; size?: 'wide'; cut?: string }
type Spec = DesignSpec & { options?: { template?: DrawTemplate; compose?: string; recipe?: string; data?: unknown }[] };

/**
 * Which wide covers to draw: one per built-in composition on offer (a
 * designer's uploaded template has no wide form and is skipped), or one for a
 * single design — in its own composition, else the poster. `opt` is the
 * option's number as the cover uploads use it. Pure.
 */
export function widePlan(spec: { kind: string; compose?: string; options?: { template?: { image?: string }; compose?: string; recipe?: string; data?: unknown }[] }): { key: Compose; opt?: number; recipe?: string; data?: unknown }[] {
  if (spec.kind !== 'photo') return [];
  const opts = (spec.options ?? []).filter((o) => (!!o?.template && !!o.template.image) || isCompose(o?.compose));
  if (!opts.length) return [{ key: isCompose(spec.compose) ? spec.compose : 'poster' }];
  // rt608: an option drawn from a recipe keeps its recipe for the wide cover too, so Google shows the same look
  return opts.flatMap((o, i) => (isCompose(o.compose) ? [{ key: o.compose, ...(opts.length > 1 ? { opt: i } : {}), ...(o.recipe ? { recipe: String(o.recipe) } : {}), ...(o.data ? { data: o.data } : {}) }] : []));
}

export async function designParts(
  spec: Spec,
  assets: { id: string; mediaType: string; blob: Blob; words?: CaptionWord[]; focus?: [number, number] | null; /** rt767 */ subject?: Subject | null; path?: Moment[] | null; guess?: Moment[] | null }[],
  want: PartsWant | undefined,
  templatePic: (url: string) => Promise<Blob>,
  /** rt654: the shop's logo (a data: address from the API, or a file) — laid as a faint seal on every cover; none → no seal */
  logo?: string | Blob | null,
  /** rt655: the library track the queue chose for this video (its file); none → the machine-made music as before */
  track?: Blob | null,
  /** rt706: that track's id — a built-in one has a known key, and the sounds over it are played in it */
  trackId?: string | null,
): Promise<Part[]> {
  // the photos, put right once, for every drawing that follows (clips are left as shot)
  const fixed = spec.kind === 'photo'
    ? await Promise.all(assets.map(async (a) => (a.mediaType === 'video' ? a : { ...a, blob: (await fixPhoto(a.blob)).blob })))
    : assets;
  const out: Part[] = [];
  if (spec.kind === 'photo') {
    for (const s of want?.slides ?? []) {
      const a = fixed.find((x) => x.id === s.asset && x.mediaType !== 'video');
      if (!a) continue;
      try { out.push({ blob: await designSlide(a.blob, s.focus, spec.salon), name: `slide-${s.at + 1}.jpg`, kind: 'image', slide: s.at }); } catch { /* the album keeps the original */ }
    }
    if (want?.sizes?.includes('wide')) {
      const photos = fixed.filter((a) => a.mediaType !== 'video').map((a) => a.blob);
      const words = { headline: spec.headline, sub: spec.sub, salon: spec.salon, link: spec.link, accent: spec.accent || '#5B3FD9', place: spec.place, focus: spec.focus, occasion: spec.occasion, lang: spec.lang, sig: (spec as { sig?: { voice?: string; paper?: string } }).sig, subjects: fixed.filter((a) => a.mediaType !== 'video').map((a) => a.subject ?? null), foci: fixed.filter((a) => a.mediaType !== 'video').map((a) => a.focus ?? null) };
      for (const w of photos.length ? widePlan(spec) : []) {
        try {
          const rec = recipeFrom(w);
          out.push({ blob: rec && recipeFits(rec, photos.length) ? await designRecipe(photos, words, rec, 'wide') : await designWide(photos, words, w.key), name: `wide${w.opt !== undefined ? `-${w.opt + 1}` : ''}.jpg`, kind: 'image', size: 'wide', ...(w.opt !== undefined ? { opt: w.opt } : {}) });
        } catch { /* Google gets the cover as it is */ }
      }
    }
  }
  // rt655: a video with a library track has it decoded once and set for this one drawing; a file that will not decode is no track
  const music = spec.kind === 'reel' && track ? await decodeTrack(track).catch(() => null) : null;
  setLibraryTrack(music, trackId ? TRACK_KEYS[trackId] : undefined);
  if (spec.kind === 'reel') await loadSfx().catch(() => undefined); // rt706: the recorded sounds, once a page; missing → the made ones
  let covers: Awaited<ReturnType<typeof designAllOptions>>;
  try { covers = await designAllOptions(spec, fixed, templatePic, () => designAny(spec, fixed)); }
  finally { setLibraryTrack(null); }
  const all: Part[] = [...out, ...covers];
  // rt654: the shop's seal goes on the finished covers (feed and wide) — never on a video, never on an album's inner pictures
  const mark = logo ? await logoPic(logo).catch(() => null) : null;
  if (!mark) return all;
  return Promise.all(all.map(async (p) => (p.kind === 'image' && p.slide === undefined ? { ...p, blob: await sealed(p.blob, mark).catch(() => p.blob) } : p)));
}

/** The logo, ready to draw. A data: address is decoded here (no network), a file is read as it is. */
async function logoPic(logo: string | Blob): Promise<ImageBitmap> {
  if (typeof logo !== 'string') return createImageBitmap(logo);
  const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(logo);
  if (!m) throw new Error('not a logo');
  const bin = atob(m[2]); const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return createImageBitmap(new Blob([bytes], { type: m[1] }));
}
/** A finished cover with the shop's seal laid on it (design-seal picks the calm corner). */
async function sealed(blob: Blob, logo: ImageBitmap): Promise<Blob> {
  const pic = await createImageBitmap(blob);
  const c = document.createElement('canvas'); c.width = pic.width; c.height = pic.height;
  const ctx = c.getContext('2d'); if (!ctx) return blob;
  ctx.drawImage(pic, 0, 0);
  drawLogoSeal(ctx, c.width, c.height, { el: logo, w: logo.width, h: logo.height });
  return new Promise<Blob>((res) => c.toBlob((b) => res(b ?? blob), 'image/jpeg', 0.92));
}

/** A music file as sound the audio graph can play. */
async function decodeTrack(file: Blob): Promise<AudioBuffer> {
  const AC = (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) throw new Error('no audio');
  const ctx = new AC();
  try { return await ctx.decodeAudioData(await file.arrayBuffer()); }
  finally { void ctx.close().catch(() => undefined); }
}
