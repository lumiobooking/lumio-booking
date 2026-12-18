/**
 * rt486 — one client, more than one phone or email.
 *
 * A profile has one phone and one email. A person often has more: an old
 * number, a work email, the number the desk typed versus the one they typed
 * online. When two profiles are merged, the contacts of the removed profile
 * are kept on the remaining one as "other contacts", so signing in, gift cards
 * made out to that contact and the next booking with it all land on the same
 * person.
 *
 * Stored as keys, so a lookup is one exact match whatever the formatting:
 *   e:<email, lower case>
 *   p:<last 9 digits of the phone>   (+1 (865) 554-2803, 0865542803 … → p:865542803)
 */
export type ContactKey = string;

export function contactKey(v: unknown): ContactKey | null {
  const s = String(v ?? '').trim();
  if (!s) return null;
  if (s.includes('@')) return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? `e:${s.toLowerCase()}` : null;
  const d = s.replace(/\D/g, '');
  return d.length >= 7 ? `p:${d.slice(-9)}` : null;
}

export const MAX_OTHER_CONTACTS = 20;

/** The other contacts the kept profile carries after a merge. */
export function mergedContacts(
  into: { phone: string | null; email: string | null; otherContacts?: string[] | null },
  from: { phone: string | null; email: string | null; otherContacts?: string[] | null },
): ContactKey[] {
  const keptPhone = contactKey(into.phone || from.phone);
  const keptEmail = contactKey(into.email || from.email);
  const all = [
    ...(into.otherContacts ?? []), ...(from.otherContacts ?? []),
    contactKey(into.phone), contactKey(into.email), contactKey(from.phone), contactKey(from.email),
  ];
  const out: ContactKey[] = [];
  for (const k of all) {
    if (!k || k === keptPhone || k === keptEmail || out.includes(k)) continue;
    if (!/^(e:|p:)/.test(k)) continue;
    out.push(k);
  }
  return out.slice(0, MAX_OTHER_CONTACTS);
}

/** Every key of one profile: its phone, its email and its other contacts. */
export function keysOf(c: { phone?: string | null; email?: string | null; otherContacts?: string[] | null }): ContactKey[] {
  return [...new Set([contactKey(c.phone), contactKey(c.email), ...(c.otherContacts ?? [])].filter((k): k is string => !!k))];
}

/** What a key reads as on screen. */
export function showKey(k: ContactKey): string {
  return k.startsWith('e:') ? k.slice(2) : k.startsWith('p:') ? `…${k.slice(-4)}` : k;
}

/** "Lê Thị Mai Quỳnh" and "le thi mai  quynh" are the same name. */
export function nameKey(first: string | null | undefined, last: string | null | undefined): string {
  return `${first ?? ''} ${last ?? ''}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/\s+/g, ' ').trim();
}
