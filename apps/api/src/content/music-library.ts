/**
 * rt655 — LUMIO'S MUSIC LIBRARY (pure part).
 *
 * A reel's music was always made by the machine (reel-audio's little synthesiser). The owner asked that the team be
 * able to add real tracks from free sources. The library is ONE list for the whole platform — music is Lumio's, not
 * a shop's; it holds no shop's data — kept by the Lumio team only. Each track says where it came from and under what
 * licence, because that is what the team will be asked the day a platform questions a video.
 *
 * The one rule a machine must not get wrong is in the licence: a track from Meta's Sound Collection may be used ONLY
 * in videos for Facebook and Instagram. Such a track is marked `metaOnly`, and is never chosen for a post that also
 * goes anywhere else. Everything here is pure; the service stores the list and the files.
 */
export const MUSIC_KEY = 'music_library';
export const MUSIC_MAX = 200;
export const MOODS = ['soft', 'calm', 'warm', 'upbeat', 'elegant'] as const;
export type MusicMood = (typeof MOODS)[number] | 'any';
/** Where a track came from. `meta` is Meta's Sound Collection: Facebook and Instagram only, by its terms. */
export const SOURCES = ['meta', 'pixabay', 'mixkit', 'youtube_cc', 'own', 'other'] as const;
export type MusicSource = (typeof SOURCES)[number];

export interface Track {
  id: string; name: string; mood: MusicMood; url: string; source: MusicSource;
  /** what the team wrote about the licence: the track's page, the licence's name, the credit it asks for */
  license: string; metaOnly: boolean; on: boolean; addedBy: string; addedAt: string;
  /** rt706: one of the tracks that ship with the web app (its file is /music/<id>.mp3 there) */
  builtin?: boolean;
  /** rt707: for this occasion only */
  occasion?: string;
  /** rt707: what kind of post it suits within its mood (absent: any) */
  pace?: 'lively' | 'quiet' | 'both';
}

const HTTPS = /^https:\/\/[^\s"'<>]+$/i;
const text = (v: unknown, n: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

/** A stored list, trusted only as far as its shape. */
export function cleanLibrary(raw: unknown): Track[] {
  if (!Array.isArray(raw)) return [];
  const out: Track[] = [];
  for (const r of raw as Partial<Track>[]) {
    const id = text(r?.id, 40); const url = String(r?.url ?? '');
    if (!/^[a-z0-9-]{8,40}$/i.test(id) || !HTTPS.test(url) || out.some((t) => t.id === id)) continue;
    const source = (SOURCES as readonly string[]).includes(String(r?.source)) ? (r!.source as MusicSource) : 'other';
    out.push({
      id, url, name: text(r?.name, 80) || 'Track', mood: ([...MOODS, 'any'] as readonly string[]).includes(String(r?.mood)) ? (r!.mood as MusicMood) : 'any',
      source, license: text(r?.license, 300),
      // a Sound Collection track is Meta-only whatever was ticked: the licence says so, not the person adding it
      metaOnly: source === 'meta' || r?.metaOnly === true, on: r?.on !== false, addedBy: text(r?.addedBy, 80), addedAt: text(r?.addedAt, 30),
    });
  }
  return out.slice(0, MUSIC_MAX);
}

/** What a person fills in for a new track, checked. Returns the reason when it cannot be taken. */
export function checkNewTrack(body: { name?: unknown; mood?: unknown; source?: unknown; license?: unknown; metaOnly?: unknown }): { ok: true; name: string; mood: MusicMood; source: MusicSource; license: string; metaOnly: boolean } | { ok: false; why: string } {
  const name = text(body?.name, 80);
  if (name.length < 2) return { ok: false, why: 'Ghi tên bài nhạc (ít nhất 2 ký tự).' };
  if (!(SOURCES as readonly string[]).includes(String(body?.source))) return { ok: false, why: 'Chọn nguồn của bài nhạc.' };
  const source = body.source as MusicSource;
  const license = text(body?.license, 300);
  // no licence note, no track: this line is the team's only record of the right to use it
  if (license.length < 8) return { ok: false, why: 'Ghi giấy phép: link trang của bài nhạc hoặc tên giấy phép (ít nhất 8 ký tự).' };
  const mood = ([...MOODS, 'any'] as readonly string[]).includes(String(body?.mood)) ? (body.mood as MusicMood) : 'any';
  return { ok: true, name, mood, source, license, metaOnly: source === 'meta' || body?.metaOnly === true || body?.metaOnly === 'true' };
}

const META = new Set(['facebook', 'instagram']);
/** May this track go on a post for these channels? A Meta-only track needs every channel to be Meta's, and at least one. Pure. */
export function trackAllowed(t: Pick<Track, 'metaOnly' | 'on'>, channels: readonly string[]): boolean {
  if (!t.on) return false;
  if (!t.metaOnly) return true;
  return channels.length > 0 && channels.every((c) => META.has(String(c).toLowerCase()));
}

/** The built-in tracks the team switched off: a list of ids, kept apart from the team's own tracks. */
export const MUSIC_OFF_KEY = 'music_builtin_off';
/**
 * rt706 — FORTY TRACKS THAT ARE LUMIO'S OWN, eight a mood, each with its own instruments, tempo and melody: composed for
 * Lumio and played with the instrument samples of the FluidR3 soundfont (MIT licence; web/public/music/LICENSE.txt).
 * No artist, no label and no credit line, so they may go under any shop's video on any channel.
 */
const BUILTIN: readonly [string, string, MusicMood, 'lively' | 'quiet' | 'both'][] = [
  ['lumio-soft-01', 'Nắng sớm', 'soft', 'both'],
  ['lumio-soft-02', 'Cánh hồng', 'soft', 'quiet'],
  ['lumio-soft-03', 'Tay ngọc', 'soft', 'both'],
  ['lumio-soft-04', 'Hẹn cuối tuần', 'soft', 'lively'],
  ['lumio-soft-05', 'Kẹo bông', 'soft', 'lively'],
  ['lumio-soft-06', 'Sơn hồng nude', 'soft', 'quiet'],
  ['lumio-soft-07', 'Bướm trắng', 'soft', 'quiet'],
  ['lumio-soft-08', 'Dạo phố', 'soft', 'lively'],
  ['lumio-calm-01', 'Suối sớm', 'calm', 'both'],
  ['lumio-calm-02', 'Hương sả', 'calm', 'lively'],
  ['lumio-calm-03', 'Đá ấm', 'calm', 'quiet'],
  ['lumio-calm-04', 'Vườn thiền', 'calm', 'both'],
  ['lumio-calm-05', 'Mưa ngoài hiên', 'calm', 'lively'],
  ['lumio-calm-06', 'Nến thơm', 'calm', 'quiet'],
  ['lumio-calm-07', 'Lụa trắng', 'calm', 'lively'],
  ['lumio-calm-08', 'Trăng nước', 'calm', 'quiet'],
  ['lumio-warm-01', 'Bếp nhà', 'warm', 'both'],
  ['lumio-warm-02', 'Phin đầu ngày', 'warm', 'quiet'],
  ['lumio-warm-03', 'Bossa góc phố', 'warm', 'both'],
  ['lumio-warm-04', 'Lửa than', 'warm', 'lively'],
  ['lumio-warm-05', 'Bánh mì nóng', 'warm', 'lively'],
  ['lumio-warm-06', 'Chiều hiên quán', 'warm', 'quiet'],
  ['lumio-warm-07', 'Chợ sớm', 'warm', 'lively'],
  ['lumio-warm-08', 'Bữa tối gia đình', 'warm', 'quiet'],
  ['lumio-upbeat-01', 'Phố đêm', 'upbeat', 'lively'],
  ['lumio-upbeat-02', 'Kéo và lược', 'upbeat', 'quiet'],
  ['lumio-upbeat-03', 'Giòn tan', 'upbeat', 'lively'],
  ['lumio-upbeat-04', 'Garage hai bước', 'upbeat', 'lively'],
  ['lumio-upbeat-05', 'Disco quầy bar', 'upbeat', 'both'],
  ['lumio-upbeat-06', 'Vỉa hè', 'upbeat', 'quiet'],
  ['lumio-upbeat-07', 'Nắng hè', 'upbeat', 'quiet'],
  ['lumio-upbeat-08', 'Kèn đồng', 'upbeat', 'both'],
  ['lumio-elegant-01', 'Pha lê', 'elegant', 'quiet'],
  ['lumio-elegant-02', 'Jazz tầng mái', 'elegant', 'lively'],
  ['lumio-elegant-03', 'Hàng mi cong', 'elegant', 'both'],
  ['lumio-elegant-04', 'Khung cửa lớn', 'elegant', 'quiet'],
  ['lumio-elegant-05', 'Nhung đen', 'elegant', 'quiet'],
  ['lumio-elegant-06', 'Điệu vanxơ', 'elegant', 'lively'],
  ['lumio-elegant-07', 'Ngọc trai', 'elegant', 'both'],
  ['lumio-elegant-08', 'Đêm phòng triển lãm', 'elegant', 'lively'],
];
/** rt707: two for each occasion the machine dresses a post for (design-occasion); played for that occasion only, in every trade. */
const FEASTS: readonly [string, string, string][] = [
  ['lumio-christmas-01', 'Tuyết đầu mùa', 'christmas'],
  ['lumio-christmas-02', 'Bên lò sưởi', 'christmas'],
  ['lumio-newyear-01', 'Đếm ngược', 'newyear'],
  ['lumio-newyear-02', 'Trang đầu tiên', 'newyear'],
  ['lumio-tet-01', 'Hoa mai', 'tet'],
  ['lumio-tet-02', 'Sum vầy', 'tet'],
  ['lumio-valentine-01', 'Thư tay', 'valentine'],
  ['lumio-valentine-02', 'Hai ly vang', 'valentine'],
  ['lumio-mothers-01', 'Tay mẹ', 'mothers'],
  ['lumio-mothers-02', 'Bữa sáng cho mẹ', 'mothers'],
  ['lumio-halloween-01', 'Đèn bí ngô', 'halloween'],
  ['lumio-halloween-02', 'Mặt nạ', 'halloween'],
  ['lumio-thanksgiving-01', 'Bàn dài', 'thanksgiving'],
  ['lumio-thanksgiving-02', 'Lá phong', 'thanksgiving'],
  ['lumio-blackfriday-01', 'Mở cửa sớm', 'blackfriday'],
  ['lumio-blackfriday-02', 'Giỏ đầy', 'blackfriday'],
];
export function builtinTracks(off: unknown): Track[] {
  const no = new Set(Array.isArray(off) ? off.map(String) : []);
  const one = (id: string, name: string, mood: MusicMood, more: Partial<Track>): Track => ({ id, name, mood, url: `/music/${id}.mp3`, source: 'own', license: 'Nhạc của Lumio, dùng được mọi kênh', metaOnly: false, on: !no.has(id), addedBy: 'Lumio', addedAt: '', builtin: true, ...more });
  return [...BUILTIN.map(([id, name, mood, pace]) => one(id, name, mood, { pace })), ...FEASTS.map(([id, name, occasion]) => one(id, name, 'any', { occasion }))];
}

/** The machine-made music, as one more choice beside the tracks (it is different every time; see the web's reel-sound). */
export const MADE = 'made';
/** What a video's design keeps about its music: which, for which drawing (`for` = the design's seed), what it had before, and its number among the shop's videos. */
export interface Tune { id: string; name?: string; for: number; was?: string[]; turn: number }
export function cleanTune(v: unknown): Tune | null {
  const t = v as Partial<Tune> | null;
  if (!t || typeof t !== 'object' || typeof t.id !== 'string' || !t.id || !Number.isFinite(t.for)) return null;
  return { id: t.id.slice(0, 40), ...(typeof t.name === 'string' ? { name: t.name.slice(0, 80) } : {}), for: Number(t.for), was: (Array.isArray(t.was) ? t.was : []).map(String).slice(0, 12), turn: Number.isInteger(t.turn) && Number(t.turn) >= 0 ? Number(t.turn) : 0 };
}

/** What the post is for → the pace its music should have. A promotion or an invitation is lively; a lesson or a customer's words are quiet; the rest take any. */
const PACE_OF: Record<string, 'lively' | 'quiet'> = { promotion: 'lively', cta: 'lively', education: 'quiet', feedback: 'quiet' };

/**
 * rt707 — THE MUSIC FOR ONE VIDEO: RIGHT FOR ITS SUBJECT, AND THE ONE THIS SHOP HAS GONE LONGEST WITHOUT.
 *
 * It used to follow the calendar day, so a shop with a video every five days heard two pieces in turn out of eight.
 * Now it follows what the shop's own videos really carry:
 *   1. SUBJECT — a post for an occasion (Christmas, Tết, Valentine's…) takes that occasion's tracks. Any other takes
 *      its trade's mood, and within it the pace of what the post is for (PACE_OF). The team's own tracks (mood, or any
 *      mood) stand beside Lumio's; the machine-made music is one more choice.
 *   2. TURN — `own` is what this very post had before (newest first), `near` what the shop's other videos carry, the
 *      nearest on the calendar first. The choice is the one never used, else the one used furthest away; `seed` settles
 *      a tie, so two shops of one trade do not start on the same piece.
 * A track is never offered to a channel its licence does not cover. Pure.
 */
export function chooseTune(list: readonly Track[], o: { mood?: string | null; occasion?: string | null; pillar?: string | null; channels: readonly string[]; near?: readonly string[]; own?: readonly string[]; seed?: number }): { id: string; name?: string } {
  const ok = list.filter((t) => trackAllowed(t, o.channels));
  const feast = o.occasion ? ok.filter((t) => t.occasion === o.occasion) : [];
  let pool: { id: string; name?: string }[] = feast;
  if (!feast.length) {
    const mine = ok.filter((t) => !t.occasion && (t.mood === o.mood || t.mood === 'any')); const pace = PACE_OF[String(o.pillar ?? '')];
    const paced = pace ? mine.filter((t) => !t.pace || t.pace === 'both' || t.pace === pace) : mine;
    pool = [...(paced.length ? paced : mine), { id: MADE }];
  }
  const worn = [...(o.own ?? []), ...(o.near ?? [])]; const far = (id: string) => { const i = worn.indexOf(id); return i < 0 ? Infinity : i; };
  const n = Math.abs(Math.floor(Number(o.seed) || 0)); const from = (Math.floor(n / 101) + (n % 101)) % pool.length;
  let best = pool[from];
  for (let k = 1; k < pool.length; k += 1) { const c = pool[(from + k) % pool.length]; if (far(c.id) > far(best.id)) best = c; }
  return best.name ? { id: best.id, name: best.name } : { id: best.id };
}

/** What the post window says about a video's music; undefined when it is not known (drawn before rt707) or switched off. Pure. */
export function tuneName(tune: unknown, music?: unknown): string | undefined {
  const t = cleanTune(tune); if (!t || music === false) return undefined;
  return t.id === MADE ? MADE : t.name || undefined;
}
