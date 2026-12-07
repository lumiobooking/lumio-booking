'use client';

import { useEffect, useRef } from 'react';

/**
 * rt350: the agency editor's live hook, on Lumio. The agency pushes changes
 * over Supabase Realtime; Lumio's editor polls instead — every 30 s while the
 * tab is visible, and at once when the tab comes back. The editor already
 * refreshes itself every 5 s while a cut is being made.
 */
export function useLive(_topics: string[], onChange: (topic: string, payload: Record<string, unknown>) => void, opts: { pollMs?: number } = {}): boolean {
  const cb = useRef(onChange);
  useEffect(() => { cb.current = onChange; });
  useEffect(() => {
    const poll = window.setInterval(() => { if (document.visibilityState === 'visible') cb.current('poll', {}); }, Math.max(30_000, opts.pollMs ?? 30_000));
    const onVis = () => { if (document.visibilityState === 'visible') cb.current('focus', {}); };
    document.addEventListener('visibilitychange', onVis);
    return () => { window.clearInterval(poll); document.removeEventListener('visibilitychange', onVis); };
  }, [opts.pollMs]);
  return false;
}
