/**
 * rt651 — THE WORDS OF AN ALBUM MADE OF WORDS.
 *
 * A knowledge day (a tip, a common question, care at home) with nothing fitting in the library is drawn as a few
 * sheets of type instead of waiting for a photo (web lib/design-text-album draws them; the API runs that same file).
 * This is the other half: what the sheets SAY. It is asked for in the same request that writes the caption — no
 * second call — and trusted only as far as its shape: every line is length-checked, nothing with a price, a number,
 * a link or a promise of a result is kept, and an album that comes back short is no album (the draft then goes out
 * as before, with no picture, for a person to finish). All pure.
 */
import type { SlotKey } from './plan-folders';

export interface TextAlbum {
  kicker: string; title: string; sub: string;
  panels: { label: string; word: string; points: string[] }[];
  close: string; cta: string; turn?: number;
}

/** The subjects that can be told in words alone. A team, a room or a result needs the real picture: never those. */
export const ALBUM_SLOTS: readonly SlotKey[] = ['tips', 'faq', 'home'];
export const isAlbumSlot = (slot: SlotKey | null | undefined): boolean => !!slot && ALBUM_SLOTS.includes(slot);

/** Where to book, in the shop's language — fixed words, so no link, price or promise can ride in on them. */
export const ALBUM_CTA: Record<'vi' | 'en' | 'fr', string> = { vi: 'Đặt lịch online · link ở trang', en: 'Book online · link in bio', fr: 'Réservez en ligne · lien en bio' };

/** The ask, added after the caption's own. */
export function albumAsk(): string {
  return [
    'After the caption, on its own line write SLIDES: and then exactly these six lines, in the same language as the caption. They are printed on a swipe-through set of four pictures made only of words, so each must stand alone and be short:',
    'KICKER: two or three words naming what kind of advice this is',
    'TITLE: the question this answers or the idea in at most 5 words',
    'SUB: one line of at most 11 words saying what the reader gets from swiping',
    'A: a heading of one or two words | a point | a point | a point',
    'B: a heading of one or two words | a point | a point | a point',
    'CLOSE: one sentence of at most 14 words inviting the reader to ask the shop or to book',
    'A and B are the two halves of the answer (two options, do and avoid, before and after a visit…). Each point is 3 to 7 words, plain and true of this trade in general. No prices, no figures, no time spans, no promise of a result, no medical claims, no emoji, no hashtags, no links.',
  ].join('\n');
}

const BAD = /[#@%$€£₫<>{}]|https?:|www\./i;
const clean = (t: string) => t.replace(/[*_`"“”]/g, '').replace(/\s+/g, ' ').trim();
const words = (t: string) => t.split(/\s+/).filter(Boolean).length;
const ok = (t: string, maxChars: number, maxWords: number, digits = false) => t.length >= 2 && t.length <= maxChars && words(t) <= maxWords && !BAD.test(t) && (digits || !/\d/.test(t));

/** The reply, split into the caption and the album (null when it is missing or not sound). */
export function splitAlbum(text: string, lang: 'vi' | 'en' | 'fr'): { body: string; album: TextAlbum | null } {
  const t = String(text ?? '').replace(/\r/g, '');
  const m = /\n\s*\**\s*SLIDES\s*\**\s*:\s*\**\s*\n?([\s\S]*)$/i.exec(t);
  if (!m) return { body: t.trim(), album: null };
  const body = t.slice(0, m.index).trim();
  const got: Record<string, string> = {};
  for (const line of m[1].split('\n')) {
    const x = /^\s*[-–•*]*\s*\**\s*(KICKER|TITLE|SUB|A|B|CLOSE)\s*\**\s*:\s*\**\s*(.+)$/i.exec(line);
    if (x && !got[x[1].toUpperCase()]) got[x[1].toUpperCase()] = x[2];
  }
  const panel = (raw: string | undefined) => {
    const parts = String(raw ?? '').split('|').map(clean).map((p) => p.replace(/[.;,]+$/, ''));
    const [word, ...points] = parts;
    const good = points.filter((p) => ok(p, 60, 9)).slice(0, 3);
    return word && ok(word, 18, 2) && good.length === 3 ? { word, points: good } : null;
  };
  const kicker = clean(got.KICKER ?? ''); const title = clean(got.TITLE ?? ''); const sub = clean(got.SUB ?? ''); const close = clean(got.CLOSE ?? '');
  const a = panel(got.A); const b = panel(got.B);
  // the kicker may carry a figure ("101"); nothing else may
  if (!a || !b || !ok(kicker, 28, 4, true) || !ok(title, 44, 7) || !ok(sub, 90, 14) || !ok(close, 110, 18)) return { body, album: null };
  return { body, album: { kicker, title, sub, panels: [{ label: a.word, ...a }, { label: b.word, ...b }], close, cta: ALBUM_CTA[lang] } };
}

/** A stored album, trusted only as far as its shape (what the API hands the drawer). */
export function cleanAlbum(raw: unknown): TextAlbum | null {
  const r = raw as Partial<TextAlbum> | null;
  if (!r || typeof r !== 'object' || !Array.isArray(r.panels)) return null;
  const s = (v: unknown, n: number) => (typeof v === 'string' ? clean(v).slice(0, n) : '');
  const panels = r.panels.map((p) => ({ label: s(p?.label, 28), word: s(p?.word, 18), points: (Array.isArray(p?.points) ? p.points : []).map((x) => s(x, 60)).filter(Boolean).slice(0, 3) })).filter((p) => p.word && p.points.length >= 2).slice(0, 3);
  const title = s(r.title, 44); const close = s(r.close, 110);
  if (!title || !close || panels.length < 2) return null;
  return { kicker: s(r.kicker, 28), title, sub: s(r.sub, 90), panels, close, cta: s(r.cta, 40), turn: Number.isInteger(r.turn) ? Number(r.turn) : 0 };
}
