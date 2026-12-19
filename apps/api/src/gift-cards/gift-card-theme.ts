/**
 * rt526 — how the salon's gift card looks. One of four finishes; the same face
 * shows on the client's wallet, the salon's gift card page and the issue
 * preview. Stored per tenant (setting row), so one salon's choice never
 * touches another's.
 */
export const GIFT_THEME_KEY = 'gift_card_theme';
export const GIFT_THEMES = ['noir', 'champ', 'rose', 'emer'] as const;
export type GiftTheme = (typeof GIFT_THEMES)[number];
export const DEFAULT_GIFT_THEME: GiftTheme = 'noir';

/** Anything stored or sent → a known finish (unknown → the default). */
export function cleanGiftTheme(v: unknown): GiftTheme {
  const s = typeof v === 'object' && v !== null ? (v as { theme?: unknown }).theme : v;
  return (GIFT_THEMES as readonly string[]).includes(String(s)) ? (s as GiftTheme) : DEFAULT_GIFT_THEME;
}
