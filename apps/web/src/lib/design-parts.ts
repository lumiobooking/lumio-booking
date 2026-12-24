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
import { designRecipe, recipeFits } from './design-recipe';
import { recipeFrom } from './design-recipes';
import { designSlide, designWide } from './design-wide';
import { fixPhoto } from './photo-fix';
import type { CaptionWord } from './reel-audio';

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
  assets: { id: string; mediaType: string; blob: Blob; words?: CaptionWord[] }[],
  want: PartsWant | undefined,
  templatePic: (url: string) => Promise<Blob>,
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
      const words = { headline: spec.headline, sub: spec.sub, salon: spec.salon, link: spec.link, accent: spec.accent || '#5B3FD9', place: spec.place, focus: spec.focus, occasion: spec.occasion, lang: spec.lang, sig: (spec as { sig?: { voice?: string; paper?: string } }).sig };
      for (const w of photos.length ? widePlan(spec) : []) {
        try {
          const rec = recipeFrom(w);
          out.push({ blob: rec && recipeFits(rec, photos.length) ? await designRecipe(photos, words, rec, 'wide') : await designWide(photos, words, w.key), name: `wide${w.opt !== undefined ? `-${w.opt + 1}` : ''}.jpg`, kind: 'image', size: 'wide', ...(w.opt !== undefined ? { opt: w.opt } : {}) });
        } catch { /* Google gets the cover as it is */ }
      }
    }
  }
  const covers = await designAllOptions(spec, fixed, templatePic, () => designAny(spec, fixed));
  return [...out, ...covers];
}
