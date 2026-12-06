/**
 * rt308 — VOICEMAIL THE SALON CAN READ.
 *
 * Before: the prompt was English on every line (a Vietnamese salon's callers
 * heard "please leave your name… after the beep"), nothing was written down,
 * and the owner got an SMS with a bare recording link.
 *
 * Now:
 *  - the prompt, the "no message" and the "thank you" are in the line's
 *    language (a bilingual line says both, English first);
 *  - the recording is written out (speech-to-text) when the platform has an
 *    OpenAI key — otherwise everything works as before, just without the text;
 *  - the owner's SMS carries what the caller said (trimmed), the caller's
 *    number and the link; the words also land on the call record and as a
 *    "call back" task at the desk.
 *
 * Pure helpers + one fetch-based transcriber; the service wires them.
 */
import { isBilingual } from './voice-lang';

export type VmLang = 'vi' | 'en' | 'both';

export function voicemailLang(lineLanguage: string | null | undefined): VmLang {
  if (isBilingual(lineLanguage)) return 'both';
  return String(lineLanguage ?? '').toLowerCase().startsWith('vi') ? 'vi' : 'en';
}

export function voicemailLines(lang: 'vi' | 'en') {
  return lang === 'vi'
    ? {
      prompt: 'Anh chị vui lòng để lại tên, số điện thoại và lời nhắn sau tiếng bíp, tiệm sẽ gọi lại sớm ạ.',
      noMessage: 'Dạ em chưa nghe được lời nhắn. Cảm ơn anh chị đã gọi, chào anh chị ạ.',
      thanks: 'Dạ tiệm đã nhận lời nhắn và sẽ gọi lại cho anh chị sớm. Cảm ơn anh chị, chào anh chị ạ.',
      away: (salon: string) => `Cảm ơn anh chị đã gọi ${salon}. Hiện tiệm chưa nghe máy được.`,
    }
    : {
      prompt: "Please leave your name, number and message after the beep, and we'll call you right back.",
      noMessage: "We didn't get a message. Goodbye.",
      thanks: 'Thank you. We got your message and will call you back shortly. Goodbye.',
      away: (salon: string) => `Thanks for calling ${salon}. We can't take your call right now.`,
    };
}

/** The owner's SMS: who called, what they said (when we could write it out), the link. */
export function voicemailSms(o: { lang: 'vi' | 'en'; from: string; text: string | null; link: string }): string {
  const said = String(o.text ?? '').replace(/\s+/g, ' ').trim();
  const short = said.length > 260 ? `${said.slice(0, 257).trimEnd()}…` : said;
  if (o.lang === 'vi') {
    return [`Lời nhắn thoại mới từ ${o.from || 'một khách'}`, short ? `: "${short}"` : '', `\nNghe: ${o.link}`].join('');
  }
  return [`New voicemail from ${o.from || 'a caller'}`, short ? `: "${short}"` : '', `\nListen: ${o.link}`].join('');
}

/** The one line the desk's "call back" list shows. */
export function voicemailTask(lang: 'vi' | 'en', text: string | null): string {
  const said = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (lang === 'vi') return said ? `Lời nhắn thoại: "${said.slice(0, 440)}"` : 'Khách để lại lời nhắn thoại (chưa chép được lời) — nghe ghi âm trong Cuộc gọi.';
  return said ? `Voicemail: "${said.slice(0, 450)}"` : 'Caller left a voicemail (no transcript) — listen in Calls.';
}

type FetchLike = (url: string, init?: Record<string, unknown>) => Promise<{ ok: boolean; status: number; arrayBuffer(): Promise<ArrayBuffer>; json(): Promise<unknown> }>;

/**
 * Write a Twilio recording out as text. Null whenever it cannot (no OpenAI
 * key, the download or the transcription failed, nothing was said) — the
 * caller then just gets the old behaviour.
 */
export async function transcribeRecording(
  mp3Url: string,
  lang: 'vi' | 'en' | 'both',
  env: Record<string, string | undefined> = process.env,
  fetchFn: FetchLike = fetch as unknown as FetchLike,
): Promise<string | null> {
  const key = String(env.OPENAI_API_KEY ?? '').trim();
  if (!key || !/^https:\/\/api\.twilio\.com\//.test(mp3Url)) return null;
  try {
    const sid = String(env.TWILIO_ACCOUNT_SID ?? '').trim();
    const tok = String(env.TWILIO_AUTH_TOKEN ?? '').trim();
    const headers: Record<string, string> = sid && tok ? { Authorization: `Basic ${Buffer.from(`${sid}:${tok}`).toString('base64')}` } : {};
    const rec = await fetchFn(mp3Url, { headers, signal: AbortSignal.timeout(20_000) });
    if (!rec.ok) return null;
    const audio = await rec.arrayBuffer();
    if (audio.byteLength < 2_000 || audio.byteLength > 24_000_000) return null;
    const form = new FormData();
    form.append('file', new Blob([audio], { type: 'audio/mpeg' }), 'voicemail.mp3');
    form.append('model', String(env.VOICE_STT_MODEL ?? '').trim() || 'gpt-4o-mini-transcribe');
    if (lang !== 'both') form.append('language', lang);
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
