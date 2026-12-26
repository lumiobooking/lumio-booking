/**
 * rt679 — ONE POST, WRITTEN FOR EACH PLACE IT GOES.
 *
 * A post is stored as one text: the words, a rule, the shop's contact block and a row of hashtags. Until now that one
 * text went out everywhere, and it showed: a single paragraph, the shop's Instagram handle printed on its Facebook post,
 * and the same ten trade hashtags under every post whatever it was about — "#chromenails #nailsoftiktok" under a photo
 * of pedicure chairs, ten of them on a network that allows five.
 *
 * `channelCaption` reads the stored text and gives back what ONE channel should carry. Nothing is rewritten by a model
 * and nothing is saved: the same stored post yields the same four texts every time, so a post drafted last week is
 * sent in the new shape today (the owner asked for the posts already made to follow too).
 *
 *   facebook   hook · body · one invitation / rule / address, phone, site / 3 hashtags
 *   instagram  hook · body · invitation / the address line / 5 hashtags (the network's limit since December 2025)
 *   tiktok     the first sentences, about 150 characters / 3–5 hashtags; no phone, no address, no link
 *   google     the words only — Google rejects posts carrying phone numbers and ignores hashtags (gbp-policy strips again)
 *
 * Hashtags follow the POST, not the trade: the service the words name ("pedicure"), joined to the shop's city, then
 * the kind of place, then the shop's own name. Tags a person typed by hand are kept, in their order, and only trimmed
 * to what the channel takes. Pure: one shop's facts in, text out; no other shop is ever read.
 */
import { DIVIDER, hashtagsFor, type ShopFacts } from './post-kit';
import { queriesFor } from './trends/trend-feed';

export type CaptionChannel = 'facebook' | 'instagram' | 'tiktok' | 'google';

/** What a channel takes. Instagram's five is the network's own hard limit; the others are what reads as a person's post. */
export const TAG_LIMIT: Record<CaptionChannel, number> = { facebook: 3, instagram: 5, tiktok: 5, google: 0 };
/** About what TikTok shows over the video before it cuts the text. */
export const TIKTOK_WORDS_MAX = 150;

export interface CaptionContext { industry: string | null | undefined; market: string | null | undefined; shop: ShopFacts }

const slug = (v: unknown) => String(v ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]/g, '');
const TAG_LINE = /^(?:\s*#[\p{L}\p{N}_]+)+\s*$/u;

/** The stored post, taken apart: the words, the contact lines under the rule, the hashtags. */
export function splitPost(message: string): { body: string; contact: string[]; tags: string[] } {
  const lines = String(message ?? '').replace(/\r\n?/g, '\n').split('\n');
  const tags: string[] = [];
  while (lines.length && (!lines[lines.length - 1].trim() || TAG_LINE.test(lines[lines.length - 1]))) {
    const l = lines.pop()!;
    if (l.trim()) tags.unshift(...(l.match(/#[\p{L}\p{N}_]+/gu) ?? []));
  }
  const at = lines.findIndex((l) => l.trim() === DIVIDER || /^[─—_-]{6,}$/.test(l.trim()));
  const body = (at >= 0 ? lines.slice(0, at) : lines).join('\n').trim();
  const contact = at >= 0 ? lines.slice(at + 1).map((l) => l.trim()).filter(Boolean) : [];
  return { body, contact, tags };
}

const ASK = /\b(book|booking|reserve|call us|call now|order|visit us|stop by|come in|message us|dm us|link in|rendez-vous|réserve[zr]|appelez)\b|đặt lịch|đặt bàn|đặt hẹn|gọi ngay|nhắn tin|inbox|ghé tiệm|ghé quán|liên hệ/i;
/** Sentences of one paragraph. A closing emoji stays with the sentence it ends. */
function sentences(text: string): string[] {
  const out = text.replace(/\s+/g, ' ').trim().match(/[^.!?…]+(?:[.!?…]+(?:\s*\p{Extended_Pictographic}\uFE0F?)*|$)/gu) ?? [];
  return out.map((x) => x.trim()).filter(Boolean);
}

/** A paragraph longer than this, or of more than two sentences, is a wall of text on a phone. */
const PARA_MAX = 220;

/** Sentences gathered two at a time (fewer when they are long), so no paragraph is a wall. */
function chunks(ss: string[]): string[] {
  const out: string[] = [];
  let cur: string[] = [];
  for (const x of ss) {
    if (cur.length && (cur.length >= 2 || cur.join(' ').length + x.length + 1 > PARA_MAX)) { out.push(cur.join(' ')); cur = []; }
    cur.push(x);
  }
  if (cur.length) out.push(cur.join(' '));
  return out;
}

/**
 * The words laid out to be read on a phone: the opening line on its own, the middle in short paragraphs (two
 * sentences at most), the invitation on its own line — a blank line between each.
 *
 * rt685: a text that came with paragraphs used to be left exactly as it was, so a post whose middle was one long
 * block (most of those written before rt679) still read as a wall of text. Now only a text whose paragraphs are ALL
 * short, or one the writer laid out as a list, is left alone; anything else is laid out again. No word is changed.
 */
export function reflow(body: string): string {
  const text = String(body ?? '').trim();
  if (!text) return text;
  if (/^\s*(?:[-•✓✔▪◦*]|\d+[.)])\s+\S/m.test(text)) return text;   // a list is the writer's own layout
  const paras = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  let parts: string[];
  if (paras.length > 1) {
    if (paras.every((p) => p.length <= PARA_MAX && sentences(p.replace(/\n/g, ' ')).length <= 2)) return text;
    parts = [];
    paras.forEach((p, i) => {
      const ss = sentences(p.replace(/\n/g, ' '));
      if (i === 0 && ss.length > 1 && ss[0].length <= 90) parts.push(ss.shift()!);
      parts.push(...chunks(ss));
    });
  } else {
    const rows = text.split('\n').map((l) => l.trim()).filter(Boolean);
    // "Title\nthe rest…" — a first line with no full stop is already a hook
    const titled = rows.length >= 2 && rows[0].length <= 80 && !/[.!?…]$/.test(rows[0].replace(/\p{Extended_Pictographic}|\uFE0F|\s/gu, ''));
    const hookLine = titled ? rows[0] : null;
    const rest = sentences((titled ? rows.slice(1) : rows).join(' '));
    if (!hookLine && rest.length < 3) return text;
    const hook = hookLine ?? rest.shift()!;
    parts = [hook, ...chunks(rest)];
  }
  // the invitation stands alone: lifted off the end of the last paragraph when it shares it
  const last = sentences(parts[parts.length - 1] ?? '');
  if (parts.length >= 2 && last.length >= 2 && ASK.test(last[last.length - 1])) parts.splice(parts.length - 1, 1, last.slice(0, -1).join(' '), last[last.length - 1]);
  return parts.filter(Boolean).join('\n\n');
}

/** The kind of place, as people tag it — English, and the Vietnamese tag where the market is Vietnam. */
const PLACE: Record<string, { en: string; vi: string; broad: string[] }> = {
  SALON: { en: 'beautysalon', vi: 'lamdep', broad: ['selfcare', 'beauty'] },
  NAIL: { en: 'nailsalon', vi: 'tiemnail', broad: ['nails', 'nailtech'] },
  HAIR: { en: 'hairsalon', vi: 'salontoc', broad: ['hair', 'hairstylist'] },
  LASH: { en: 'lashstudio', vi: 'noimi', broad: ['lashes', 'lashartist'] },
  BROW: { en: 'browstudio', vi: 'chanmay', broad: ['brows', 'browartist'] },
  SPA: { en: 'dayspa', vi: 'spa', broad: ['skincare', 'selfcare'] },
  MASSAGE: { en: 'massagetherapy', vi: 'massage', broad: ['massage', 'selfcare'] },
  PMU: { en: 'permanentmakeup', vi: 'phunxam', broad: ['pmu', 'pmuartist'] },
  RESTAURANT: { en: 'restaurant', vi: 'nhahang', broad: ['foodie', 'eatlocal'] },
  CAFE: { en: 'coffeeshop', vi: 'quancafe', broad: ['coffee', 'cafe'] },
  BAKERY: { en: 'bakery', vi: 'tiembanh', broad: ['baking', 'freshbaked'] },
  BUBBLE_TEA: { en: 'bubbletea', vi: 'trasua', broad: ['boba', 'milktea'] },
  FAST_FOOD: { en: 'takeout', vi: 'doan', broad: ['foodie', 'eatlocal'] },
  REAL_ESTATE: { en: 'realestate', vi: 'batdongsan', broad: ['realtor', 'hometour'] },
  SERVICE: { en: 'localbusiness', vi: 'dichvu', broad: ['smallbusiness', 'shoplocal'] },
};
const tradeKey = (industry: unknown): string => {
  const k = String(industry ?? '').toUpperCase().replace(/[^A-Z_]/g, '_');
  if (PLACE[k]) return k;
  if (/NAIL/.test(k)) return 'NAIL';
  if (/HAIR|BARBER/.test(k)) return 'HAIR';
  if (/LASH/.test(k)) return 'LASH';
  if (/BROW/.test(k)) return 'BROW';
  if (/MASSAGE|SHIATSU/.test(k)) return 'MASSAGE';
  if (/SPA|SKIN|ESTHET|WELLNESS/.test(k)) return 'SPA';
  if (/CAFE|COFFEE/.test(k)) return 'CAFE';
  if (/TEA|BOBA/.test(k)) return 'BUBBLE_TEA';
  if (/BAKERY/.test(k)) return 'BAKERY';
  if (/RESTAURANT|FOOD|F_B|FNB/.test(k)) return 'RESTAURANT';
  return 'SALON';
};

/** What a post can be about, as the words say it → the tag people search. First match in the text wins. */
const SERVICES: [RegExp, string][] = [
  [/\bpedicures?\b/i, 'pedicure'], [/\bmanicures?\b/i, 'manicure'], [/\bgel[- ]?x\b/i, 'gelxnails'], [/\bacrylics?\b/i, 'acrylicnails'],
  [/\bdip(?:ping)? powder\b/i, 'dippowdernails'], [/\bfrench tips?\b/i, 'frenchtipnails'], [/\bchrome\b/i, 'chromenails'],
  [/\bnail art\b|\bhand-?painted\b/i, 'nailart'], [/\bgel (?:nails?|polish|manicure)\b/i, 'gelnails'],
  [/\blash lift\b/i, 'lashlift'], [/\blash(?:es)? extensions?\b|\bvolume lashes\b/i, 'lashextensions'],
  [/\bbrow lamination\b/i, 'browlamination'], [/\bmicroblading\b/i, 'microblading'], [/\blip blush\b/i, 'lipblush'],
  [/\bhydrafacial\b/i, 'hydrafacial'], [/\bfacials?\b/i, 'facial'], [/\bwax(?:ing)?\b/i, 'waxing'],
  [/\bshiatsu\b/i, 'shiatsu'], [/\bdeep[- ]tissue\b/i, 'deeptissuemassage'], [/\bhot stones?\b/i, 'hotstonemassage'], [/\bfoot massage\b|\breflexology\b/i, 'footmassage'], [/\bmassages?\b/i, 'massage'],
  [/\bbalayage\b/i, 'balayage'], [/\bhair ?colou?r\b|\bhighlights\b/i, 'haircolor'], [/\bhaircuts?\b/i, 'haircut'], [/\bkeratin\b/i, 'keratintreatment'], [/\bblowouts?\b/i, 'blowout'],
  [/\bph[oở]\b/i, 'pho'], [/\bbanh mi\b|bánh mì/i, 'banhmi'], [/\bbrunch\b/i, 'brunch'], [/\bhappy hour\b/i, 'happyhour'],
  [/\blattes?\b/i, 'latte'], [/\bmatcha\b/i, 'matcha'], [/\bcold brew\b/i, 'coldbrew'], [/\bcoffee\b/i, 'coffee'],
  [/\bboba\b|\bbubble tea\b|\bmilk tea\b/i, 'boba'], [/\bcakes?\b/i, 'cake'], [/\bcroissants?\b/i, 'croissant'],
  [/\bteeth whitening\b/i, 'teethwhitening'], [/\bbraces\b|\binvisalign\b/i, 'braces'], [/\bdental (?:cleaning|check-?up)\b/i, 'dentalcare'],
  // Vietnamese, as the shop's customers type it
  [/sơn gel/i, 'songel'], [/làm móng|bộ móng|mẫu móng/i, 'naildep'], [/nối mi/i, 'noimi'], [/uốn mi|nâng mi/i, 'nangmi'],
  [/gội đầu/i, 'goidauduongsinh'], [/chăm sóc da|da mặt/i, 'chamsocda'], [/bấm huyệt/i, 'bamhuyet'], [/phun môi/i, 'phunmoi'], [/phun mày|điêu khắc/i, 'phunmay'],
  [/nhuộm tóc/i, 'nhuomtoc'], [/uốn tóc/i, 'uontoc'], [/trà sữa/i, 'trasua'], [/cà phê/i, 'caphe'], [/trà trái cây|trà đào|trà vải/i, 'tratraicay'], [/tẩy trắng răng/i, 'taytrangrang'], [/niềng răng/i, 'niengrang'],
];

/**
 * The hashtags of THIS post, most useful first: service + city, place + city, the service, the place, the shop,
 * then a second service and two broad tags of the trade to fill a network that takes five.
 */
export function topicTags(body: string, ctx: CaptionContext): string[] {
  const out: string[] = [];
  const push = (t: string) => { const v = slug(t); if (v.length >= 3 && v.length <= 30 && !out.includes(`#${v}`)) out.push(`#${v}`); };
  const text = String(body ?? '');
  const found: string[] = [];
  for (const [re, tag] of SERVICES) { const m = re.exec(text); if (m && !found.some((f) => f === tag)) found.push(tag); if (found.length >= 2) break; }
  const key = tradeKey(ctx.industry);
  const vn = String(ctx.market ?? '').toUpperCase() === 'VN';
  const place = vn ? PLACE[key].vi : PLACE[key].en;
  const city = slug(ctx.shop.city);
  if (city.length >= 3 && found[0]) push(`${city}${found[0]}`);
  if (city.length >= 3) push(`${city}${place}`);
  if (found[0]) push(found[0]);
  push(place);
  push(ctx.shop.name);
  if (found[1]) push(found[1]);
  for (const t of vn ? queriesFor(ctx.industry, ctx.market).hashtags.slice(0, 2) : PLACE[key].broad) push(t);
  return out;
}

/** The first `n`, and always the shop's own name among them when it is a tag at all. */
function pick(tags: string[], n: number, brand: string): string[] {
  if (n <= 0) return [];
  const head = tags.slice(0, n);
  const b = brand.length >= 3 ? `#${brand}` : '';
  if (b && tags.includes(b) && !head.includes(b)) head[head.length - 1] = b;
  return head;
}

/** Tags the automatic kit put there (the same row under every post) are not a person's choice; anything else is. */
function handPicked(tags: string[], ctx: CaptionContext): boolean {
  if (!tags.length) return false;
  const kit = new Set(hashtagsFor(ctx.industry, ctx.market, ctx.shop, 40).map((t) => t.toLowerCase()));
  return tags.some((t) => !kit.has(t.toLowerCase()));
}

/** The text ONE channel carries for this stored post. */
export function channelCaption(channel: CaptionChannel, message: string, ctx: CaptionContext): string {
  const { body, contact, tags } = splitPost(message);
  if (!body) return String(message ?? '').trim();
  const words = reflow(body);
  const all = handPicked(tags, ctx) ? tags : topicTags(body, ctx);
  const chosen = pick(all, TAG_LIMIT[channel], slug(ctx.shop.name)).join(' ');
  // Google asks for plain words: no pictographs or decoration in a post that people read while choosing where to go
  if (channel === 'google') return words.replace(/\s*(?:\p{Extended_Pictographic}\uFE0F?)+/gu, '').replace(/[ \t]+\n/g, '\n').trim();
  if (channel === 'tiktok') {
    // a title line with no full stop gets one, so it does not run into the next sentence
    const s = sentences(words.split(/\n+/).map((l) => l.trim()).filter(Boolean).map((l) => (/[.!?…:]$/.test(l.replace(/(?:\s*\p{Extended_Pictographic}\uFE0F?)+$/u, '')) ? l : `${l}.`)).join(' '));
    let short = '';
    for (const x of s) { if (short && `${short} ${x}`.length > TIKTOK_WORDS_MAX) break; short = short ? `${short} ${x}` : x; }
    return [short || words, chosen].filter(Boolean).join('\n\n');
  }
  if (channel === 'instagram') {
    // a caption's link cannot be pressed there and the handle is the account itself: only the place is worth a line
    const where = contact.find((l) => l.startsWith('📍')) ?? '';
    return [words, where, chosen].filter(Boolean).join('\n\n');
  }
  const fb = contact.filter((l) => !/^📷|instagram\.com/i.test(l));
  return [words, fb.length ? `${DIVIDER}\n${fb.join('\n')}` : '', chosen].filter(Boolean).join('\n\n');
}

/** All four at once, for a screen that shows what will go out. */
export function channelCaptions(message: string, ctx: CaptionContext): Record<CaptionChannel, string> {
  return { facebook: channelCaption('facebook', message, ctx), instagram: channelCaption('instagram', message, ctx), tiktok: channelCaption('tiktok', message, ctx), google: channelCaption('google', message, ctx) };
}
