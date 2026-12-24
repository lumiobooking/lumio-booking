/** rt607 — every recipe the browser can draw, by key. A trade's library is added here. */
import type { Recipe } from './design-recipe';
import { NAIL_RECIPES } from './design-recipes-nail';
import { MORE_RECIPES } from './design-recipes-more';

export const ALL_RECIPES: readonly Recipe[] = [...NAIL_RECIPES, ...MORE_RECIPES];
/** The recipe with this key, or null — an unknown key falls back to the post's composition. Pure. */
export function recipeOf(key: unknown): Recipe | null { return ALL_RECIPES.find((r) => r.key === String(key ?? '')) ?? null; }
