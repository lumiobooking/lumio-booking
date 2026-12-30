/** rt607 — every recipe the browser can draw, by key. A trade's library is added here. */
import type { Recipe } from './design-recipe';
import { NAIL_RECIPES } from './design-recipes-nail';
import { MORE_RECIPES } from './design-recipes-more';
import { CRAFT_RECIPES } from './design-recipes-craft';
import { PRO_RECIPES } from './design-recipes-pro';
import { TOPIC_RECIPES } from './design-recipes-topic';

export const ALL_RECIPES: readonly Recipe[] = [...NAIL_RECIPES, ...MORE_RECIPES, ...CRAFT_RECIPES, ...PRO_RECIPES, ...TOPIC_RECIPES];
const BY_KEY = new Map(ALL_RECIPES.map((r) => [r.key, r]));
/** The recipe with this key, or null — an unknown key falls back to the post's composition. Pure. */
export function recipeOf(key: unknown): Recipe | null { return BY_KEY.get(String(key ?? '')) ?? null; }

/**
 * rt613: the recipe of one design option. A built-in look is named by its key;
 * a look the monthly refresh added travels WITH the option (`data`), checked
 * by the API before it was ever offered — here only its shape is looked at,
 * so a broken one falls back to the composition instead of throwing. Pure.
 */
export function recipeFrom(o: { recipe?: unknown; data?: unknown } | null | undefined): Recipe | null {
  const known = recipeOf(o?.recipe);
  if (known) return known;
  const d = o?.data as Partial<Recipe> | null | undefined;
  const sheet = (l: unknown) => Array.isArray(l) && l.length > 0 && l.length <= 24 && l.every((x) => x && typeof x === 'object' && typeof (x as { k?: unknown }).k === 'string');
  const pair = (v: unknown) => Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === 'number' && Number.isFinite(n));
  if (!d || typeof d !== 'object' || typeof d.key !== 'string' || d.key !== String(o?.recipe ?? '') || !sheet(d.layers) || !sheet(d.wide) || !pair(d.photos) || !pair(d.seal) || !pair(d.sealWide)) return null;
  return d as Recipe;
}
