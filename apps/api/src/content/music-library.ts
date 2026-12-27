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
const BUILTIN: readonly [string, string, MusicMood][] = [
  ['lumio-soft-01', 'Nắng sớm', 'soft'],
  ['lumio-soft-02', 'Cánh hồng', 'soft'],
  ['lumio-soft-03', 'Tay ngọc', 'soft'],
  ['lumio-soft-04', 'Hẹn cuối tuần', 'soft'],
  ['lumio-soft-05', 'Kẹo bông', 'soft'],
  ['lumio-soft-06', 'Sơn hồng nude', 'soft'],
  ['lumio-soft-07', 'Bướm trắng', 'soft'],
  ['lumio-soft-08', 'Dạo phố', 'soft'],
  ['lumio-calm-01', 'Suối sớm', 'calm'],
  ['lumio-calm-02', 'Hương sả', 'calm'],
  ['lumio-calm-03', 'Đá ấm', 'calm'],
  ['lumio-calm-04', 'Vườn thiền', 'calm'],
  ['lumio-calm-05', 'Mưa ngoài hiên', 'calm'],
  ['lumio-calm-06', 'Nến thơm', 'calm'],
  ['lumio-calm-07', 'Lụa trắng', 'calm'],
  ['lumio-calm-08', 'Trăng nước', 'calm'],
  ['lumio-warm-01', 'Bếp nhà', 'warm'],
  ['lumio-warm-02', 'Phin đầu ngày', 'warm'],
  ['lumio-warm-03', 'Bossa góc phố', 'warm'],
  ['lumio-warm-04', 'Lửa than', 'warm'],
  ['lumio-warm-05', 'Bánh mì nóng', 'warm'],
  ['lumio-warm-06', 'Chiều hiên quán', 'warm'],
  ['lumio-warm-07', 'Chợ sớm', 'warm'],
  ['lumio-warm-08', 'Bữa tối gia đình', 'warm'],
  ['lumio-upbeat-01', 'Phố đêm', 'upbeat'],
  ['lumio-upbeat-02', 'Kéo và lược', 'upbeat'],
  ['lumio-upbeat-03', 'Giòn tan', 'upbeat'],
  ['lumio-upbeat-04', 'Garage hai bước', 'upbeat'],
  ['lumio-upbeat-05', 'Disco quầy bar', 'upbeat'],
  ['lumio-upbeat-06', 'Vỉa hè', 'upbeat'],
  ['lumio-upbeat-07', 'Nắng hè', 'upbeat'],
  ['lumio-upbeat-08', 'Kèn đồng', 'upbeat'],
  ['lumio-elegant-01', 'Pha lê', 'elegant'],
  ['lumio-elegant-02', 'Jazz tầng mái', 'elegant'],
  ['lumio-elegant-03', 'Hàng mi cong', 'elegant'],
  ['lumio-elegant-04', 'Khung cửa lớn', 'elegant'],
  ['lumio-elegant-05', 'Nhung đen', 'elegant'],
  ['lumio-elegant-06', 'Điệu vanxơ', 'elegant'],
  ['lumio-elegant-07', 'Ngọc trai', 'elegant'],
  ['lumio-elegant-08', 'Đêm phòng triển lãm', 'elegant'],
];
export function builtinTracks(off: unknown): Track[] {
  const no = new Set(Array.isArray(off) ? off.map(String) : []);
  return BUILTIN.map(([id, name, mood]) => ({ id, name, mood, url: `/music/${id}.mp3`, source: 'own', license: 'Nhạc của Lumio, dùng được mọi kênh', metaOnly: false, on: !no.has(id), addedBy: 'Lumio', addedAt: '', builtin: true }));
}

/** Turns the machine-made music always keeps among the tracks, so it stays in the rotation too. */
export const MADE_TURNS = 2;
/** With fewer fitting tracks than this, the made music (many tunes, see the web's reel-sound) takes the empty turns. */
export const TRACK_TURNS = 5;
/**
 * The track for one video: of those allowed on its channels, the ones in the video's mood and those marked for any
 * mood; `seed` turns through them one by one (its parts are the shop's place and the turn, 101 apart — see reelSeed).
 * rt705: a library with ONE fitting track used to put that one song under every video. Now each track gets its turn
 * and the turns left over are null: the video keeps the machine-made music, which is different every time (always
 * MADE_TURNS of them, more while there are fewer than TRACK_TURNS turns). None fitting → null. Pure.
 */
export function pickTrack(list: readonly Track[], o: { mood?: string | null; channels: readonly string[]; seed?: number }): Track | null {
  const ok = list.filter((t) => trackAllowed(t, o.channels));
  const pool = [...ok.filter((t) => t.mood === o.mood && t.mood !== 'any'), ...ok.filter((t) => t.mood === 'any')];
  if (!pool.length) return null;
  const n = Math.abs(Math.floor(Number(o.seed) || 0));
  return pool[(Math.floor(n / 101) + (n % 101)) % Math.max(pool.length + MADE_TURNS, TRACK_TURNS)] ?? null;
}
