'use client';

import { useSyncExternalStore } from 'react';

/**
 * Returns true when the viewport is at or below `breakpoint` (px).
 * Used to switch inline-style layouts between desktop and mobile.
 *
 * useSyncExternalStore makes the FIRST client render already correct (matchMedia)
 * instead of defaulting to false and flipping after mount — that flip was the
 * visible flicker on load (desktop grid -> mobile agenda). The server snapshot is
 * false so SSR/hydration stays consistent.
 */
type ViewportWin = {
  matchMedia?: (q: string) => { matches: boolean; addEventListener?: (t: 'change', f: () => void) => void; removeEventListener?: (t: 'change', f: () => void) => void };
  addEventListener: (t: string, f: () => void) => void;
  removeEventListener: (t: string, f: () => void) => void;
  visualViewport?: { addEventListener: (t: string, f: () => void) => void; removeEventListener: (t: string, f: () => void) => void } | null;
  setTimeout: (f: () => void, ms: number) => unknown;
  clearTimeout: (t: never) => void;
};

/**
 * rt290: listen for EVERY way the viewport can change, not only the media
 * query's own "change" event. On an iPhone, turning the phone to landscape
 * (844 px wide → desktop layout) and back to portrait sometimes never fires
 * that event, so the page stayed in the two-column desktop grid on a 390 px
 * screen: the left column was squeezed to ~30 px and every time button became
 * a tall box of one letter per line. A resize / orientation change / visual
 * viewport resize also re-reads the query, again a moment later once Safari
 * has finished laying out the rotated page.
 */
export function subscribeViewport(win: ViewportWin, query: string, onChange: () => void): () => void {
  const mq = win.matchMedia?.(query);
  const timers: unknown[] = [];
  const later = () => {
    onChange();
    for (const ms of [120, 400]) timers.push(win.setTimeout(onChange, ms));
  };
  mq?.addEventListener?.('change', onChange);
  win.addEventListener('resize', onChange);
  win.addEventListener('orientationchange', later);
  win.visualViewport?.addEventListener('resize', onChange);
  return () => {
    mq?.removeEventListener?.('change', onChange);
    win.removeEventListener('resize', onChange);
    win.removeEventListener('orientationchange', later);
    win.visualViewport?.removeEventListener('resize', onChange);
    for (const t of timers) win.clearTimeout(t as never);
  };
}

export function useIsMobile(breakpoint = 768): boolean {
  const query = `(max-width: ${breakpoint}px)`;
  return useSyncExternalStore(
    (onChange) => {
      if (typeof window === 'undefined' || !window.matchMedia) return () => undefined;
      return subscribeViewport(window as unknown as ViewportWin, query, onChange);
    },
    () => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(query).matches,
    () => false,
  );
}

/**
 * Up to this width a data list shows as CARDS instead of a table.
 *
 * It used to be the phone breakpoint (768). An iPad — 810 to 1080 wide —
 * then got the desktop table with half the room, and every column was
 * squeezed until words broke letter by letter ("Inacti / ve"). Cards hold
 * every field at any width; from here up the tables have space to breathe
 * (and scroll inside their frame if they still do not fit).
 */
export const CARD_LIST_MAX = 1100;
