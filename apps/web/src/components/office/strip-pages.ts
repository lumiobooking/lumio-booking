/** rt329: the screens that carry the AI strip. Pure, so it is tested directly. */
export type StripPage = 'calendar' | 'inbox' | 'posts';

/** Which screens carry a strip. The till and everything else: none. */
export function stripPageFor(pathname: string): StripPage | null {
  const p = String(pathname ?? '').split('?')[0];
  if (p === '/salon/calendar') return 'calendar';
  if (p === '/salon/inbox') return 'inbox';
  if (p === '/salon/approve-posts' || p === '/salon/content') return 'posts';
  return null;
}
