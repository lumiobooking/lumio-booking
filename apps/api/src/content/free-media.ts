/**
 * rt764 — A SHOP THAT SENDS NOTHING STILL GETS REAL PICTURES.
 *
 * "Nhiều dự án khách không có thời gian chụp hình quay video … tôi không muốn text không. Tôi muốn hình ảnh và video thật
 * trên các nguồn miễn phí" (the CEO, 02/01/2027). When the library has nothing for a day's subject, real photos and clips
 * of THAT subject are taken from the free libraries (Pexels, Pixabay: commercial use, no credit asked), and the post is
 * designed from them like any other. Rules kept here, pure:
 *  • the shop's own files always come first, and replace a free one as long as nobody has taken the post over;
 *  • what is searched for is the day's subject in this trade, never the trade in general;
 *  • a person-like look at the results (one call on small previews) throws out what is off the subject, AI-made, drawn,
 *    branded, carries writing or a flag, or is a portrait of somebody;
 *  • the words may never say or imply that the picture shows this shop, its staff, its customer or its work;
 *  • one shop never shows a picture twice, and no two shops show the same one while another is to be had.
 * Free files keep a status of their own ('free'), so nothing that counts or picks the shop's own library ever sees them.
 */
import type { SlotKey } from './plan-folders';
import type { PicCount } from './picture-count';

export const FREE_STATUS = 'free';
export const FREE_SOURCE = 'free';
export const FREE_KEY = 'plan_free_media';
export const FREE_NOTE = 'Ảnh/video từ nguồn miễn phí';
/** the files looked at by the picking model for one post */
export const LOOK_AT = 8;
/** a file another shop wore within this many days is left alone while there is anything else */
export const APART_DAYS = 120;
/** waiting drafts given pictures by the clock: a pass, a shop a day, the platform a day. rt766: 3 and 80 only kept level with the days coming up (101 posts short on 02/01/2027); 6 and 200, as the CEO agreed */
export const FREE_A_PASS = 6;
export const FREE_SHOP_DAY = 5;
export const FREE_A_DAY = 200;
export const PHOTO_MAX = 10_000_000;
export const CLIP_MAX = 40_000_000;
const CACHE_MS = 24 * 3_600_000;

export type Kind = 'photo' | 'video';
export interface FreeHit { ref: string; kind: Kind; thumb: string; link: string; width: number; height: number; sec: number | null; author: string; words: string }

type Env = Record<string, string | undefined>;
export function freeSources(env: Env = process.env): ('pexels' | 'pixabay')[] {
  return [String(env.PEXELS_API_KEY ?? '').trim() ? 'pexels' as const : null, String(env.PIXABAY_API_KEY ?? '').trim() ? 'pixabay' as const : null].filter((x): x is 'pexels' | 'pixabay' => !!x);
}
export const freeOn = (value: unknown): boolean => (value as { enabled?: unknown } | null)?.enabled !== false;

/** What to look for when the picking model cannot be asked: the trade's own scenes, by the kind of day. English, as the libraries are. */
const SCENES: Record<string, { main: string[]; care: string[]; place: string[] }> = {
  NAIL: { main: ['manicure nails closeup', 'gel nails hands', 'pedicure feet nail polish'], care: ['nail care cuticle oil', 'hand cream care'], place: ['nail polish bottles', 'nail technician manicure'] },
  LASH: { main: ['eyelash extensions closeup', 'eyebrow shaping closeup', 'eye makeup lashes'], care: ['eyelash brush', 'eye skincare'], place: ['lash extension tools', 'eyelash technician working'] },
  HAIR: { main: ['hair styling back view', 'hair coloring salon', 'shiny long hair'], care: ['washing hair', 'hair brush care'], place: ['hairdresser scissors comb', 'hairdresser working'] },
  SPA: { main: ['facial treatment spa', 'spa massage oil', 'spa towels candles'], care: ['skincare routine', 'herbal tea relax'], place: ['spa stones candles', 'aromatherapy oil'] },
  MASSAGE: { main: ['back massage hands', 'foot massage', 'hot stone massage'], care: ['stretching neck', 'herbal tea relax'], place: ['massage oil towels', 'spa candles'] },
  RESTAURANT: { main: ['restaurant dish closeup', 'chef plating food', 'friends eating dinner table'], care: ['fresh ingredients kitchen', 'cooking vegetables'], place: ['kitchen cooking fire', 'restaurant table setting'] },
  FAST_FOOD: { main: ['street food closeup', 'burger fries closeup', 'hands holding food'], care: ['fresh ingredients kitchen', 'cooking grill'], place: ['grill cooking flames', 'food counter cooking'] },
  CAFE: { main: ['coffee latte art', 'iced coffee pouring', 'cake and coffee table'], care: ['coffee beans', 'tea leaves'], place: ['barista making coffee', 'espresso machine'] },
  DENTAL: { main: ['dental checkup', 'dentist tools', 'healthy smile teeth closeup'], care: ['brushing teeth', 'dental floss'], place: ['dental instruments', 'dentist gloves working'] },
  REAL_ESTATE: { main: ['modern house exterior', 'bright living room interior', 'house keys hand'], care: ['moving boxes home', 'home planning documents'], place: ['neighborhood houses', 'modern kitchen interior'] },
  SERVICE: { main: ['worker tools closeup', 'home repair hands', 'customer service handshake'], care: ['home maintenance', 'checklist clipboard'], place: ['tools workbench', 'worker hands'] },
};
const CARE: readonly string[] = ['tips', 'home', 'faq', 'problem'];
/** days that are about this shop itself: shown by its tools and its craft, never by somebody else's room or team */
export const OWN_DAYS: readonly string[] = ['brand', 'team', 'space', 'review'];
export function fallbackSearch(trade: string, slot: SlotKey | null): string[] {
  const s = SCENES[String(trade).toUpperCase()] ?? SCENES.SERVICE;
  return OWN_DAYS.includes(String(slot)) ? [...s.place, s.main[0]] : CARE.includes(String(slot)) ? [...s.care, s.main[0]] : s.main;
}

/** The ask that turns a plan day into what to search for. */
export function searchAsk(o: { trade: string; sells?: string; country: string | null; topic: string; brief: string; slot: SlotKey | null; date: string }): string {
  return [
    `Business: ${o.trade}.${o.sells ? ` It offers: ${o.sells}.` : ''} Country: ${o.country ?? 'US'}.`,
    `Its next social post is about: ${o.topic}.`, o.brief ? `Brief: ${o.brief.slice(0, 500)}` : '', `It goes out on ${o.date}.`,
    'The business has no photo for it, so free stock photos and clips will be used. Give three short English searches (2 to 5 words each) for a stock library such as Pexels, from the most exact to the broadest, that show THE SUBJECT OF THIS POST: the service, dish, product, problem or habit it talks about. Concrete things a camera sees, no abstract words, no brand names, no place names.',
    OWN_DAYS.includes(String(o.slot)) ? 'This post is about the business itself. Do not look for a room, a storefront, a team or a customer that could be taken for theirs: search for the craft and its tools seen close.' : '',
    'Never look for a holiday unless the post is about it.',
    'Reply with JSON only: {"searches":["…","…","…"]}',
  ].filter(Boolean).join('\n');
}
export function readSearches(text: string): string[] {
  const m = /\{[\s\S]*\}/.exec(text); if (!m) return [];
  try {
    const a = (JSON.parse(m[0]) as { searches?: unknown }).searches;
    return Array.isArray(a) ? [...new Set(a.map((x) => String(x ?? '').toLowerCase().replace(/[^a-z0-9 '-]+/g, ' ').replace(/\s+/g, ' ').trim()).filter((x) => x.length >= 3 && x.length <= 60))].slice(0, 3) : [];
  } catch { return []; }
}

// ---- the libraries

type J = Record<string, unknown>; const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0); const str = (v: unknown) => String(v ?? '');
const okUrl = (v: unknown) => /^https:\/\/([\w-]+\.)*(pexels|pixabay)\.com\//i.test(str(v));
/** pictures made by a machine or drawn say so in their words more often than not: not even looked at */
const DRAWN = /\b(ai[ -]?generated|generative|midjourney|stable diffusion|illustration|vector|clip ?art|3d render|cartoon|drawing)\b/i;

/** Of a video's files, an upright one near 1080 wide if there is one; a lying one is cut to fit by the editor. Never 4K. */
export function bestFile(files: { link: string; width: number; height: number; size?: number }[]): { link: string; width: number; height: number } | null {
  const ok = files.filter((f) => okUrl(f.link) && f.width > 0 && f.height > 0 && Math.max(f.width, f.height) <= 2000 && Math.min(f.width, f.height) >= 540 && !(f.size && f.size > CLIP_MAX));
  const far = (f: { width: number; height: number }) => Math.abs(Math.min(f.width, f.height) - 1080);
  return [...ok].sort((a, b) => Number(b.height > b.width) - Number(a.height > a.width) || far(a) - far(b))[0] ?? null;
}

export function readPexels(kind: Kind, j: J): FreeHit[] {
  if (kind === 'photo') return ((j.photos as J[] | undefined) ?? []).map((p): FreeHit => { const s = (p.src ?? {}) as J; return { ref: `pexels:photo:${num(p.id)}`, kind, thumb: str(s.medium), link: str(s.large2x || s.large), width: num(p.width), height: num(p.height), sec: null, author: str(p.photographer).slice(0, 80), words: str(p.alt).slice(0, 200) }; });
  return ((j.videos as J[] | undefined) ?? []).flatMap((v): FreeHit[] => {
    const f = bestFile(((v.video_files as J[] | undefined) ?? []).filter((x) => str(x.file_type).includes('mp4')).map((x) => ({ link: str(x.link), width: num(x.width), height: num(x.height), size: num(x.size) })));
    return f ? [{ ref: `pexels:video:${num(v.id)}`, kind, thumb: str(v.image), link: f.link, width: f.width, height: f.height, sec: num(v.duration), author: str((v.user as J | undefined)?.name).slice(0, 80), words: str(v.url).split('/').filter(Boolean).pop()?.replace(/[-\d]+/g, ' ').trim() ?? '' }] : [];
  });
}
export function readPixabay(kind: Kind, j: J): FreeHit[] {
  return ((j.hits as J[] | undefined) ?? []).flatMap((h): FreeHit[] => {
    if (kind === 'photo') return [{ ref: `pixabay:photo:${num(h.id)}`, kind, thumb: str(h.webformatURL), link: str(h.largeImageURL), width: num(h.imageWidth), height: num(h.imageHeight), sec: null, author: str(h.user).slice(0, 80), words: str(h.tags).slice(0, 200) }];
    const v = (h.videos ?? {}) as Record<string, J | undefined>; const all = ['large', 'medium', 'small', 'tiny'].map((k) => v[k]).filter((x): x is J => !!x);
    const f = bestFile(all.map((x) => ({ link: str(x.url), width: num(x.width), height: num(x.height), size: num(x.size) })));
    const t = all.map((x) => str(x.thumbnail)).find(okUrl) ?? '';
    return f ? [{ ref: `pixabay:video:${num(h.id)}`, kind, thumb: t, link: f.link, width: f.width, height: f.height, sec: num(h.duration), author: str(h.user).slice(0, 80), words: str(h.tags).slice(0, 200) }] : [];
  });
}
/** Big enough to be designed, short enough to be fetched, and not drawn by a machine. */
export function usable(h: FreeHit): boolean {
  if (!okUrl(h.thumb) || !okUrl(h.link) || /:0$/.test(h.ref) || DRAWN.test(h.words)) return false;
  return h.kind === 'photo' ? Math.min(h.width, h.height) >= 1000 : (h.sec ?? 0) >= 4 && (h.sec ?? 0) <= 45;
}

const cache = new Map<string, { at: number; hits: FreeHit[] }>();
export const clearFreeCache = () => cache.clear();
/** One search in every library the server has a key for. Kept a day, as the libraries ask; a failed call is not kept. */
export async function searchFree(query: string, kind: Kind, env: Env = process.env, fetchFn: typeof fetch = fetch, now = Date.now()): Promise<FreeHit[]> {
  const out: FreeHit[] = [];
  for (const src of freeSources(env)) {
    const key = `${src}|${kind}|${query}`; const had = cache.get(key);
    if (had && now - had.at < CACHE_MS) { out.push(...had.hits); continue; }
    const q = encodeURIComponent(query.slice(0, 90)); const k = String((src === 'pexels' ? env.PEXELS_API_KEY : env.PIXABAY_API_KEY) ?? '').trim();
    const url = src === 'pexels' ? `https://api.pexels.com/${kind === 'photo' ? 'v1' : 'videos'}/search?query=${q}&orientation=portrait&per_page=40`
      : `https://pixabay.com/api/${kind === 'photo' ? '' : 'videos/'}?key=${encodeURIComponent(k)}&q=${q}&safesearch=true&per_page=40${kind === 'photo' ? '&image_type=photo&orientation=vertical' : '&video_type=film'}`;
    const r = await fetchFn(url, { ...(src === 'pexels' ? { headers: { Authorization: k } } : {}), signal: AbortSignal.timeout(15_000) }).catch(() => null);
    if (!r?.ok) continue;
    const j = (await r.json().catch(() => null)) as J | null; if (!j) continue;
    const hits = (src === 'pexels' ? readPexels(kind, j) : readPixabay(kind, j)).filter(usable);
    cache.set(key, { at: now, hits }); while (cache.size > 300) cache.delete(cache.keys().next().value as string);
    out.push(...hits);
  }
  return out;
}

/** The ones worth looking at: the exact search before the broad one, never what this shop wore, what other shops wear only when nothing else is left. */
export function shortlist(lists: readonly FreeHit[][], mine: ReadonlySet<string>, others: ReadonlySet<string>, n = LOOK_AT): FreeHit[] {
  const seen = new Set<string>(); const all: FreeHit[] = [];
  for (const l of lists) for (const h of l) if (!seen.has(h.ref) && !mine.has(h.ref)) { seen.add(h.ref); all.push(h); }
  return [...all.filter((h) => !others.has(h.ref)), ...all.filter((h) => others.has(h.ref))].slice(0, n);
}

/** What the picking model is asked about the previews. */
export function lookAsk(o: { trade: string; topic: string; slot: SlotKey | null; n: number; want: number; kind: Kind; market: string | null }): string {
  return [
    `These are ${o.n} previews of free stock ${o.kind === 'photo' ? 'photos' : 'video clips'}, numbered from 1 in the order shown. A ${o.trade} (country: ${o.market ?? 'US'}) needs ${o.want} for a post about: ${o.topic}.`,
    'Choose like a careful picture editor. Keep a preview only if it clearly shows the subject of this post and looks like a real, well lit, modern photograph.',
    'Leave out: anything off the subject or from another trade; AI-made, drawn or 3D pictures; readable brand names, logos, shop signs, watermarks or large writing; any national flag; a person looking at the camera or whose face is the main thing; children; nudity; blood or illness shown closely; dated or cheap-looking pictures; a holiday the post is not about.',
    OWN_DAYS.includes(String(o.slot)) ? 'This post is about the business itself: also leave out rooms, storefronts and groups of staff that a reader would take for theirs.' : '',
    `The ones you keep must go together and differ from each other: never two shots of the same scene, the same hands or feet in the same pose, or two frames of one series. Best first, at most ${o.want}. None is a fine answer.`,
    'Reply with JSON only: {"keep":[{"n":1,"see":"what it shows, in Vietnamese, at most 10 words","cat":"result|process|interior|product|food|other","focus":[0.5,0.5],"tone":"light|dark","shot":"closeup|wide|person|flatlay|process|ambience|other"}]}. "focus" is the centre of the main thing, 0 to 1 from the top left; "tone" is the largest empty area.',
  ].filter(Boolean).join('\n');
}
export interface Kept { i: number; see: string; cat: string; framing: { focus: unknown; tone: unknown; shot: unknown } }
export function readLook(text: string, n: number, want: number): Kept[] {
  const m = /\{[\s\S]*\}/.exec(text); if (!m) return [];
  try {
    const a = (JSON.parse(m[0]) as { keep?: unknown }).keep; if (!Array.isArray(a)) return []; const seen = new Set<number>();
    return (a as J[]).flatMap((x): Kept[] => { const i = Math.round(num(x?.n)) - 1; if (i < 0 || i >= n || seen.has(i)) return []; seen.add(i); const c = str(x.cat); return [{ i, see: str(x.see).replace(/\s+/g, ' ').trim().slice(0, 90), cat: ['result', 'process', 'interior', 'product', 'food'].includes(c) ? c : 'other', framing: { focus: x.focus, tone: x.tone, shot: x.shot } }]; }).slice(0, want);
  } catch { return []; }
}

// ---- the post

/** How many files a post of free pictures is made from: clips for a video day, else the photos its number of pictures takes, four at most. */
export const freeWant = (video: boolean, photos: number): number => (video ? 3 : Math.max(1, Math.min(4, photos)));
/** a free library is never short, so the number of pictures follows the subject alone */
export const FREE_HAVE = 40;
export const capFree = (n: PicCount): PicCount => (n > 5 ? 5 : n);

/** What the caption writer is told about them. */
export const FREE_ASK = 'The pictures are free stock pictures, used only to illustrate the subject. Never say or suggest that they show this business, its room, its staff, its customer or its work: no "our work", "done today", "fresh from our chair", "look at this set we did", "our client". Write about the service, the idea or the advice itself, and invite the reader to ask for it.';
const OWN_WORK = [
  /\b(our|my)\s+(work|client|guest|customer|results|creations?|masterpiece)\b/i, /\b(our|my)\s+(latest|recent|newest|own|fresh|finished)\s+(work|clients?|guests?|customers?|results?|creations?|sets?|looks?|designs?|dish|dishes)\b/i,
  /\b(we|our (team|techs?|technicians?|staff|artists?|chefs?|stylists?))\s+(just\s+|recently\s+)?(did|made|created|finished|completed|painted|cooked|styled)\b/i,
  /\b(fresh|straight|hot)\s+(from|off|out of)\s+(our|the)\s+(chair|salon|studio|kitchen|table|oven|grill)\b/i, /\b(done|made|created|finished)\s+(today|yesterday|this (morning|afternoon|week))\b/i,
  /(khách|thành phẩm|bộ móng|kiểu tóc|món)[^.!?\n]{0,30}(tiệm|quán|bên em|nhà em|tụi em)[^.!?\n]{0,16}(vừa|mới)\s+(làm|hoàn thành|nấu|ra lò)/i, /(tiệm|quán|bên em|nhà em|tụi em)\s+(vừa|mới)\s+(làm|hoàn thành|hoàn thiện)\s+(xong|cho)/i, /(hình|ảnh|clip)\s+(thật|chụp)[^.!?\n]{0,20}(tại|của)\s+(tiệm|quán|bên em)/i,
  /\b(notre|nos)\s+(travail|client|cliente|clients|clientes|réalisations?|créations?)\b/i, /\b(réalisé|fait|terminé)e?s?\s+(aujourd['’]hui|hier|ce matin)\b/i,
];
/** Do these words pass a stock picture off as the shop's own? Pure. */
export const claimsOwnWork = (text: string): boolean => OWN_WORK.some((re) => re.test(String(text ?? '').normalize('NFC')));

export interface FreePost { status?: unknown; stage?: unknown; writerName?: unknown; designerName?: unknown; approvedAt?: unknown; reviewRequestedAt?: unknown; scheduledAt?: unknown; designState?: unknown; designSpec?: unknown; media?: unknown }
const LEAD_MS = 2 * 3_600_000;
/** still the machine's own draft, nobody's name on it, not with the shop, two hours off or more */
function untouched(p: FreePost, now: Date): boolean {
  const at = new Date(p.scheduledAt as string).getTime();
  return p.status === 'draft' && (!p.stage || p.stage === 'writing') && !p.writerName && !p.designerName && !p.approvedAt && !p.reviewRequestedAt && Number.isFinite(at) && at > now.getTime() + LEAD_MS;
}
const specOf = (p: FreePost) => ((p.designSpec && typeof p.designSpec === 'object' ? p.designSpec : {}) as Record<string, unknown>);
const byHand = (s: Record<string, unknown>) => !!(s.promo || s.ba || s.template || s.fixes || Number.isInteger(s.pin) || s.pickedBy === 'team' || s.redo);
/** A waiting draft of words only — bare, or drawn as an album of words — that free pictures may be found for. Pure. */
export function wordsOnly(p: FreePost, now: Date): boolean {
  if (!untouched(p, now)) return false; const s = specOf(p); const media = Array.isArray(p.media) ? p.media.length : 0;
  return s.text ? !byHand(s) : !media && !p.designState && !byHand(s);
}
/** A waiting draft made from free pictures, still as the machine left it: the shop's own file takes its place. Pure. */
export function freeDraft(p: FreePost, now: Date): boolean { const s = specOf(p); return !!s.free && !byHand(s) && untouched(p, now); }
/** Does the post show free pictures (now)? */
export const isFreeSpec = (spec: unknown): boolean => !!(spec as { free?: unknown } | null)?.free;
