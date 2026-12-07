/**
 * AI voice-over for AI Video (rt342) — ported from the agency tool. The text
 * the owner types is read out by an AI voice and saved as an audio-only
 * "footage" of the video, so every later step (word timings, the cut,
 * captions, callouts, the MP4) runs exactly as for a person talking.
 *
 * Gemini TTS first (GEMINI_API_KEY, the same key the agency tool uses);
 * OpenAI's speech endpoint as the fallback (OPENAI_API_KEY, already set for
 * Lumio). Keys stay on the server.
 */

export const VOICE_MODEL = 'gemini-3.8-flash-tts';
export const VOICE_MAX_CHARS = 2500;
export const VOICES: ReadonlyArray<readonly [string, string, string]> = [
  // [Gemini voice, label, the nearest OpenAI voice]
  ['Sulafat', 'Ấm áp', 'coral'],
  ['Kore', 'Chắc, rõ', 'sage'],
  ['Aoede', 'Nhẹ nhàng', 'shimmer'],
  ['Leda', 'Trẻ trung', 'nova'],
  ['Achird', 'Thân thiện', 'alloy'],
  ['Puck', 'Tươi vui', 'ballad'],
  ['Charon', 'Điềm đạm', 'onyx'],
  ['Fenrir', 'Hào hứng', 'echo'],
];
export const VOICE_NAMES = VOICES.map((v) => v[0]);

type Json = Record<string, unknown>;
type FetchFn = typeof fetch;

/** rt349: which engine reads the voice-over: Gemini first, OpenAI as the fallback. Never the key itself. */
export const voiceProvider = (env: Record<string, string | undefined> = process.env): 'gemini' | 'openai' | null =>
  String(env.GEMINI_API_KEY ?? '').trim() ? 'gemini' : String(env.OPENAI_API_KEY ?? '').trim() ? 'openai' : null;

export const voiceConfigured = (env: Record<string, string | undefined> = process.env) =>
  Boolean(String(env.GEMINI_API_KEY ?? '').trim() || String(env.OPENAI_API_KEY ?? '').trim());

function findAudio(j: Json): string | null {
  let last: string | null = null;
  for (const step of Array.isArray(j.steps) ? (j.steps as Json[]) : []) {
    for (const c of Array.isArray(step?.content) ? (step.content as Json[]) : []) if (c?.type === 'audio' && typeof c.data === 'string' && c.data.length > 100) last = c.data;
  }
  const direct = (j.output_audio as Json | undefined)?.data;
  return last ?? (typeof direct === 'string' && direct.length > 100 ? direct : null);
}

/** Length of a WAV file, read from its header. */
export function wavDurationMs(buf: Buffer): number {
  if (buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') return 0;
  let pos = 12;
  let byteRate = 0;
  while (pos + 8 <= buf.length) {
    const id = buf.toString('ascii', pos, pos + 4);
    const size = buf.readUInt32LE(pos + 4);
    if (id === 'fmt ') byteRate = buf.readUInt32LE(pos + 16);
    if (id === 'data') {
      // streamed WAVs say 0xFFFFFFFF here: count what is actually there
      const bytes = Math.min(size, buf.length - pos - 8);
      return byteRate > 0 ? Math.round((bytes / byteRate) * 1000) : 0;
    }
    pos += 8 + size + (size % 2);
  }
  return 0;
}

export async function synthVoice(
  o: { text: string; voice: string; style: string },
  fetchFn: FetchFn = fetch,
  env: Record<string, string | undefined> = process.env,
): Promise<{ wav: Buffer; durationMs: number; provider: 'gemini' | 'openai' }> {
  const gemini = String(env.GEMINI_API_KEY ?? '').trim();
  const openai = String(env.OPENAI_API_KEY ?? '').trim();
  if (!gemini && !openai) throw new Error('Máy chủ chưa bật giọng đọc AI — báo Lumio.');
  let firstError = '';
  if (gemini) {
    try {
      const res = await fetchFn('https://generativelanguage.googleapis.com/v1beta/interactions', {
        method: 'POST',
        signal: AbortSignal.timeout(240_000),
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': gemini },
        body: JSON.stringify({
          model: String(env.AI_VIDEO_TTS_MODEL ?? '').trim() || VOICE_MODEL,
          input: [{ type: 'user_input', content: [{ type: 'text', text: o.text, ...(o.style ? { annotations: [{ type: 'speech_metadata', style: o.style }] } : {}) }] }],
          response_format: { type: 'audio' },
          generation_config: { speech_config: [{ voice: o.voice }] },
        }),
      });
      const j = (await res.json().catch(() => ({}))) as Json;
      if (!res.ok) throw new Error(String(((j.error as Json | undefined)?.message as string | undefined) ?? `HTTP ${res.status}`).slice(0, 300));
      const data = findAudio(j);
      if (!data) throw new Error('không có âm thanh');
      const wav = Buffer.from(data, 'base64');
      const durationMs = wavDurationMs(wav);
      if (durationMs < 500) throw new Error('file không hợp lệ');
      return { wav, durationMs, provider: 'gemini' };
    } catch (e) {
      firstError = e instanceof Error ? e.message : String(e);
      if (!openai) throw new Error(`Không tạo được giọng đọc: ${firstError}`);
    }
  }
  const mapped = VOICES.find((v) => v[0] === o.voice)?.[2] ?? 'coral';
  const res = await fetchFn('https://api.openai.com/v1/audio/speech', {
    method: 'POST',
    signal: AbortSignal.timeout(180_000),
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${openai}` },
    body: JSON.stringify({ model: String(env.AI_VIDEO_OPENAI_TTS_MODEL ?? '').trim() || 'gpt-4o-mini-tts', voice: mapped, input: o.text, ...(o.style ? { instructions: o.style } : {}), response_format: 'wav' }),
  });
  if (!res.ok) {
    const j = (await res.json().catch(() => ({}))) as Json;
    const m = String(((j.error as Json | undefined)?.message as string | undefined) ?? `HTTP ${res.status}`).slice(0, 300);
    throw new Error(`Không tạo được giọng đọc: ${firstError ? `${firstError}; ` : ''}${m}`);
  }
  const wav = Buffer.from(await res.arrayBuffer());
  const durationMs = wavDurationMs(wav);
  if (durationMs < 500) throw new Error('File giọng đọc trả về không hợp lệ.');
  return { wav, durationMs, provider: 'openai' };
}
