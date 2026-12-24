/**
 * rt631 — WHICH POST BROUGHT A BOOKING.
 *
 * The owner's point (24/12/2026): shops leave because months of posts bring
 * no customers — and nobody could say which post, or which topic, ever did.
 * The booking page already keeps the marks a link carries (utm_*) on the
 * appointment. So the booking link written under a post — in the comments
 * Lumio adds after it goes out, the one place a link can be tapped — now
 * carries that post's own mark, and a booking made through it is counted for
 * that post.
 *
 * Only a link to the shop's Lumio booking page is marked: a shop's own
 * booking site would not hand the mark back to us. Nothing about the customer
 * is in the link — only which post and which network. Pure.
 */
export const POST_CAMPAIGN = 'lumio_post';

/** The post's mark: a letter and the first eight characters of its id — enough to tell a shop's posts apart, and no id is exposed whole. */
export function postCode(postId: string): string {
  const s = String(postId ?? '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toLowerCase();
  return s ? `p${s}` : '';
}

const LUMIO_HOST = /(^|\.)lumiobooking\.com$/i;

/** The booking link as it is written under this post on this network. Anything but a Lumio booking page is returned untouched. */
export function taggedBooking(url: string | null | undefined, channel: string, postId: string): string | null {
  const raw = String(url ?? '').trim(); if (!raw) return null;
  const code = postCode(postId); if (!code) return raw;
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`); } catch { return raw; }
  if (!LUMIO_HOST.test(u.hostname)) return raw;
  u.searchParams.set('utm_source', channel === 'instagram' ? 'instagram' : 'facebook');
  u.searchParams.set('utm_medium', 'social');
  u.searchParams.set('utm_campaign', POST_CAMPAIGN);
  u.searchParams.set('utm_content', code);
  return u.toString();
}

/** Was this post's link marked when its comments were written? (Older posts were not, and their count would read as a false zero.) */
export function wasTagged(commentLog: unknown, postId: string): boolean {
  const code = postCode(postId); if (!code || !Array.isArray(commentLog)) return false;
  return commentLog.some((j) => typeof (j as { text?: unknown })?.text === 'string' && (j as { text: string }).text.includes(`utm_content=${code}`));
}
