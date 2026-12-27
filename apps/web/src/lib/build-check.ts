/**
 * rt703 — IS THIS PAGE THE BUILD THE SERVER IS RUNNING?
 *
 * Videos are drawn by the page that is open, with the drawing code that page loaded. After a deploy a page left
 * open still draws the OLD way — so someone presses "Thiết kế lại", sees the same design, and has no way to know
 * why. The page knows its own build (NEXT_PUBLIC_BUILD_ID, the commit) and the API says which commit it runs
 * (/health); when both are commits and they differ, the page says so and offers to reload. Pure.
 */
export function staleBuild(pageBuild: string | null | undefined, apiCommit: string | null | undefined): boolean {
  const page = String(pageBuild ?? '').trim().toLowerCase(); const api = String(apiCommit ?? '').trim().toLowerCase();
  // (a local build's id is a timestamp and the API's is "dev": nothing can be said then)
  if (!/^[0-9a-f]{7,40}$/.test(page) || !/^[0-9a-f]{7,40}$/.test(api)) return false;
  if (!/[a-f]/.test(page) && page.length !== 40) return false; // (digits only and not a full hash: a timestamp)
  return !(page.startsWith(api) || api.startsWith(page));
}
