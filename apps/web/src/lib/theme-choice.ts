/**
 * rt736 — LIGHT for everyone; dark only for the person who pressed the moon, on the device where they pressed it.
 *
 * The choice used to be kept on the account and copied to each device it opened, and from a device on to the next
 * account that signed in there. One press on a shared Lumio account turned every computer dark, and salon accounts
 * opened on one of those computers after it. Nothing is copied any more: the key carries the person's id.
 */
export const THEME_KEY = 'lumio.theme.v3';
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const own = (userId: string) => `${THEME_KEY}:${userId}`;

/** What the page opens in: dark only when the last person here chose it. Storage blocked = light. */
export function wantsDark(store: Store): boolean {
  try { return store.getItem(THEME_KEY) === 'dark'; } catch { return false; }
}
/** This person's look on this device, kept as what the next page opens in. Nobody signed in = light. */
export function settleTheme(store: Store, userId: string | null): boolean {
  try {
    const dark = !!userId && store.getItem(own(userId)) === 'dark';
    if (dark) store.setItem(THEME_KEY, 'dark'); else store.removeItem(THEME_KEY);
    return dark;
  } catch { return false; }
}
export function chooseTheme(store: Store, userId: string | null, dark: boolean): void {
  try {
    if (userId) { if (dark) store.setItem(own(userId), 'dark'); else store.removeItem(own(userId)); }
    if (dark) store.setItem(THEME_KEY, 'dark'); else store.removeItem(THEME_KEY);
  } catch { /* private mode: this page only */ }
}
/** One attribute on <html>: light has it, dark is the bare :root palette. */
export function paintTheme(dark: boolean): void {
  const el = document.documentElement;
  if (dark) { if (el.dataset.theme) delete el.dataset.theme; } else if (el.dataset.theme !== 'light') el.dataset.theme = 'light';
}
