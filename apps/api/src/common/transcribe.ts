/**
 * Speech → text for audio the AI cannot hear: a voicemail (rt308), a voice
 * note sent on Messenger / Instagram / Zalo (rt309).
 *
 * Uses the platform's OpenAI key (`OPENAI_API_KEY`, model `VOICE_STT_MODEL`,
 * default gpt-4o-mini-transcribe). No key, a download that fails, a format the
 * service refuses (Zalo's .amr), nothing said → null, never a throw: the
 * caller then keeps its old behaviour.
 *
 * Only fetches from hosts the caller allows (no request to an arbitrary URL).
 */
export type FetchLike = (url: string, init?: Record<string, unknown>) => Promise<{ ok: boolean; status: number; headers?: { get(n: string): string | null }; arrayBuffer(): Promise<ArrayBuffer>; json(): Promise<unknown> }>;

export const AUDIO_MAX_BYTES = 24_000_000;

/** Hosts a chat platform serves attachments from. */
export const CHAT_AUDIO_HOSTS = /(^|\.)(fbcdn\.net|fbsbx\.com|facebook\.com|cdninstagram\.com|zadn\.vn|zdn\.vn|zalo\.me|zaloapp\.com)$/i;

export function allowedAudioUrl(url: string, hosts: RegExp): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && hosts.test(u.hostname);
  } catch { return false; }
}

const FILE_OF: Record<string, string> = {
  'audio/mpeg': 'audio.mp3', 'audio/mp3': 'audio.mp3', 'audio/mp4': 'audio.m4a', 'audio/x-m4a': 'audio.m4a', 'audio/aac': 'audio.m4a',
  'video/mp4': 'audio.mp4', 'audio/ogg': 'audio.ogg', 'audio/webm': 'audio.webm', 'audio/wav': 'audio.wav', 'audio/x-wav': 'audio.wav',
};

export async function transcribeAudio(
  url: string,
  o: { hosts: RegExp; language?: 'vi' | 'en' | null; headers?: Record<string, string>; fileName?: string },
  env: Record<string, string | undefined> = process.env,
  fetchFn: FetchLike = fetch as unknown as FetchLike,
): Promise<string | null> {
  const key = String(env.OPENAI_API_KEY ?? '').trim();
  if (!key || !allowedAudioUrl(url, o.hosts)) return null;
  try {
    const rec = await fetchFn(url, { headers: o.headers ?? {}, redirect: 'follow', signal: AbortSignal.timeout(20_000) });
    if (!rec.ok) return null;
    const type = String(rec.headers?.get('content-type') ?? '').toLowerCase().split(';')[0].trim();
    const audio = await rec.arrayBuffer();
    if (audio.byteLength < 1_000 || audio.byteLength > AUDIO_MAX_BYTES) return null;
    return await transcribeBytes(audio, type, { language: o.language, fileName: o.fileName }, env, fetchFn);
  } catch {
    return null;
  }
}

/**
 * rt353: speech already in hand (a voice command recorded in the browser) →
 * text. Same key, model and limits as above; null on any failure.
 */
export async function transcribeBytes(
  audio: ArrayBuffer | Uint8Array,
  type: string,
  o: { language?: 'vi' | 'en' | null; fileName?: string; prompt?: string } = {},
  env: Record<string, string | undefined> = process.env,
  fetchFn: FetchLike = fetch as unknown as FetchLike,
): Promise<string | null> {
  const key = String(env.OPENAI_API_KEY ?? '').trim();
  if (!key) return null;
  try {
    const size = audio.byteLength;
    if (size < 1_000 || size > AUDIO_MAX_BYTES) return null;
    const mime = String(type ?? '').toLowerCase().split(';')[0].trim();
    const name = o.fileName || FILE_OF[mime] || 'audio.mp4';
    const form = new FormData();
    form.append('file', new Blob([audio as ArrayBuffer], { type: mime || 'audio/mpeg' }), name);
    form.append('model', String(env.VOICE_STT_MODEL ?? '').trim() || 'gpt-4o-mini-transcribe');
    if (o.language) form.append('language', o.language);
    if (o.prompt) form.append('prompt', o.prompt.slice(0, 400));
    const r = await fetchFn('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: form, signal: AbortSignal.timeout(45_000),
    });
    if (!r.ok) return null;
    const j = (await r.json()) as { text?: unknown };
    const text = typeof j.text === 'string' ? j.text.replace(/\s+/g, ' ').trim() : '';
    return text.length >= 2 ? text.slice(0, 2_000) : null;
  } catch {
    return null;
  }
}
