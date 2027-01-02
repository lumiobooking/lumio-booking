/**
 * rt770 — HOW LONG A REEL RUNS, BY WHAT IT IS FOR. Every reel ran 8 to 12 seconds. The CEO (02/01/2027): an offer, a holiday or
 * an invitation stays as it is; finished work runs 15–20 s; a process, a question or the shop's own story 20–30 s — and only
 * when there is enough to show: the page that draws it (web reel-chapter) adds looks at the work, one source each, never the
 * same one again. Two or three files from the library were enough for ten seconds, so a longer reel may take more of them.
 */
import type { ReelStory } from './reel-story';
import type { SlotKey } from './plan-folders';

export type ReelLength = 'short' | 'show' | 'tell';
const BY_SLOT: Record<SlotKey, ReelLength> = {
  offer: 'short', book: 'short', hero: 'show', result: 'show', new: 'show', review: 'show', engage: 'show',
  process: 'tell', faq: 'tell', problem: 'tell', tips: 'tell', home: 'tell', brand: 'tell', team: 'tell', space: 'tell',
};
/** The length of a reel. A holiday or a promotion is short whatever day it stands on. Pure. */
export function reelLength(o: { slot?: SlotKey | null; occasion?: unknown; promo?: boolean; story?: Pick<ReelStory, 'kind' | 'lines'> | null; category?: string | null }): ReelLength {
  if (o.occasion || o.promo) return 'short'; if (o.story?.kind === 'ba') return 'show'; if (o.slot) return BY_SLOT[o.slot] ?? 'show';
  const k = o.story?.kind; if ((k === 'steps' || k === 'tips' || k === 'ask') && (o.story?.lines.length ?? 0) >= 2) return 'tell';
  return o.category === 'interior' || o.category === 'team' || o.category === 'process' ? 'tell' : 'show';
}

/** How many files a reel takes at most. A fourth clip, a fourth and fifth photo only from a library that can spare them for the days to come. Pure. */
export function reelFiles(len: ReelLength, spare: { clips: number; photos: number }): { clips: number; photos: number } {
  if (len === 'short') return { clips: 3, photos: 3 }; return { clips: spare.clips >= 8 ? 4 : 3, photos: spare.photos >= 14 ? 5 : spare.photos >= 9 ? 4 : 3 };
}
