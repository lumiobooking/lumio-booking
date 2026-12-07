import { repairTruncatedJson } from './core/json-repair';
import { CACHE_SPLIT, type LlmJson } from './core/director';
import type { TWord } from './core/analyze';

/**
 * AI Video — the two outside services, ported from Lumio AI Audit Automation:
 * Claude writes the edit script, AssemblyAI turns speech into word timings.
 *
 * Keys live only in the server environment (Render env), never in the
 * browser and never in a salon's settings:
 *   ANTHROPIC_API_KEY  — already used by the rest of Lumio
 *   ASSEMBLYAI_API_KEY — speech → text with a timestamp on every word
 * Models can be changed without a deploy of code: AI_VIDEO_MODEL /
 * AI_VIDEO_FAST_MODEL.
 */

export type AvSettings = {
  /** Claude model that writes and edits the edit script */
  model: string;
  /** cheaper model for side jobs (the concept, small chat edits, self-review) */
  fastModel: string;
  /** small, clear chat edits try the cheap model first */
  chatFast: boolean;
  /** total footage per video */
  maxFootageMb: number;
  maxFootageMin: number;
  /** AI spend cap per salon per 24 hours, USD (0 = none) */
  dailySalonBudgetUsd: number;
};

export const AV_DEFAULT_MODEL = 'claude-sonnet-5-5';
export const AV_FAST_MODEL = 'claude-haiku-5-5';

const num = (v: string | undefined, d: number, lo: number, hi: number) => {
  const n = Number(v);
  return Number.isFinite(n) && String(v ?? '').trim() !== '' ? Math.min(hi, Math.max(lo, n)) : d;
};
const model = (v: string | undefined, d: string) => (v && /^claude-[a-z0-9.-]{3,40}$/.test(v.trim()) ? v.trim() : d);

export function avSettings(env: Record<string, string | undefined> = process.env): AvSettings {
  return {
    model: model(env.AI_VIDEO_MODEL, AV_DEFAULT_MODEL),
    fastModel: model(env.AI_VIDEO_FAST_MODEL, AV_FAST_MODEL),
    chatFast: env.AI_VIDEO_CHAT_FAST !== '0',
    // the salon's media host takes a clip up to 120 MB (uploads.service)
    maxFootageMb: num(env.AI_VIDEO_MAX_FOOTAGE_MB, 600, 50, 4000),
    maxFootageMin: num(env.AI_VIDEO_MAX_FOOTAGE_MIN, 10, 1, 60),
    dailySalonBudgetUsd: num(env.AI_VIDEO_DAILY_BUDGET_USD, 5, 0, 1000),
  };
}

export const sttConfigured = (env: Record<string, string | undefined> = process.env) => Boolean(String(env.ASSEMBLYAI_API_KEY ?? '').trim());
export const claudeConfigured = (env: Record<string, string | undefined> = process.env) => Boolean(String(env.ANTHROPIC_API_KEY ?? '').trim());

// ---------------------------------------------------------------- Claude

/** Claude's key is missing or refused — no point retrying. */
export class ClaudeAuthError extends Error {}
/** Anthropic overloaded / rate limited after the retries. */
export class ClaudeBusyError extends Error {}

function extractJson(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  try {
    return JSON.parse(t);
  } catch {
    const a = t.indexOf('{');
    const b = t.lastIndexOf('}');
    if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1));
    throw new Error('AI không trả về JSON hợp lệ.');
  }
}

type FetchFn = typeof fetch;

/**
 * Claude → JSON matching the schema (structured outputs). When the API
 * refuses a parameter (HTTP 400) it steps back: older API version → no prompt
 * cache → JSON asked for in words. The result is always re-checked against
 * the edit-script schema afterwards, so a looser call can never save a bad
 * script.
 */
export function makeClaudeLlm(modelName: string, timeoutMs = 120_000, fetchFn: FetchFn = fetch, env: Record<string, string | undefined> = process.env): LlmJson {
  return async ({ system, user, schema, images }) => {
    const [head, tail] = user.includes(CACHE_SPLIT) ? (user.split(CACHE_SPLIT, 2) as [string, string]) : [user, ''];
    const textBlocks = (cache: boolean) => (tail
      ? [{ type: 'text', text: head, ...(cache && head.length > 4000 ? { cache_control: { type: 'ephemeral' } } : {}) }, { type: 'text', text: tail }]
      : [{ type: 'text', text: head }]);
    const contentFor = (cache: boolean) => [...(images ?? []).map((data) => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } })), ...textBlocks(cache)];
    const apiKey = String(env.ANTHROPIC_API_KEY ?? '').trim();
    if (!apiKey) throw new ClaudeAuthError('Chưa có ANTHROPIC_API_KEY trên máy chủ.');
    const tries: Array<{ version: string; structured: boolean; cache: boolean }> = [
      { version: '2026-10-21', structured: true, cache: true },
      { version: '2023-06-01', structured: true, cache: true },
      { version: '2023-06-01', structured: true, cache: false },
      { version: '2023-06-01', structured: false, cache: false },
    ];
    let lastError = '';
    for (const t of tries) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        const call = () => fetchFn('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          signal: ctrl.signal,
          headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': t.version },
          body: JSON.stringify({
            model: modelName,
            max_tokens: 16000,
            system: [{ type: 'text', text: t.structured ? system : `${system}\n\nChỉ trả về đúng 1 đối tượng JSON theo schema sau, không kèm chữ nào khác:\n${JSON.stringify(schema)}`, ...(t.cache && system.length > 2500 ? { cache_control: { type: 'ephemeral' } } : {}) }],
            messages: [{ role: 'user', content: contentFor(t.cache) }],
            ...(t.structured ? { output_config: { format: { type: 'json_schema', schema } } } : {}),
          }),
        });
        let res = await call();
        for (const waitMs of [2000, 6000]) {
          if (![429, 500, 502, 503, 529].includes(res.status)) break;
          await new Promise((r) => setTimeout(r, waitMs));
          res = await call();
        }
        const j = (await res.json().catch(() => ({}))) as {
          content?: Array<{ type?: string; text?: string }>;
          usage?: { input_tokens?: number; output_tokens?: number; cache_creation_input_tokens?: number; cache_read_input_tokens?: number };
          stop_reason?: string;
          model?: string;
          error?: { message?: string };
        };
        if (!res.ok) {
          lastError = j.error?.message || `HTTP ${res.status}`;
          if (res.status === 400) continue;
          if (res.status === 401 || res.status === 403) throw new ClaudeAuthError(`Anthropic từ chối khoá API: ${lastError}`);
          if ([429, 500, 502, 503, 529].includes(res.status)) throw new ClaudeBusyError(`Anthropic đang quá tải (${res.status}): ${lastError}`);
          throw new Error(`Anthropic lỗi ${res.status}: ${lastError}`);
        }
        if (j.stop_reason === 'refusal') throw new Error('AI từ chối yêu cầu này.');
        const text = (j.content ?? []).filter((c) => c.type === 'text' && typeof c.text === 'string').map((c) => c.text as string).join('');
        // in "input-price tokens": cache write 1.25×, cache read 0.1×
        const u = j.usage ?? {};
        const tokensIn = (u.input_tokens ?? 0) + Math.ceil((u.cache_creation_input_tokens ?? 0) * 1.25) + Math.ceil((u.cache_read_input_tokens ?? 0) * 0.1);
        if (j.stop_reason === 'max_tokens') {
          const fixed = repairTruncatedJson(text);
          if (fixed && typeof fixed === 'object') return { json: fixed, tokensIn, tokensOut: u.output_tokens ?? 0, model: j.model || modelName, truncated: true };
          throw new Error('AI trả lời bị cắt giữa chừng (quá dài).');
        }
        return { json: extractJson(text), tokensIn, tokensOut: u.output_tokens ?? 0, model: j.model || modelName };
      } catch (e) {
        if (e instanceof Error && e.name === 'AbortError') throw new Error(`AI trả lời quá lâu (hết ${Math.round(timeoutMs / 1000)} giây).`);
        throw e;
      } finally {
        clearTimeout(timer);
      }
    }
    throw new Error(`Anthropic từ chối yêu cầu: ${lastError}`);
  };
}

// ---------------------------------------------------------------- AssemblyAI

const STT_API = 'https://api.assemblyai.com/v2';
/** Keeps "ờ / à", repeats and stumbles in Vietnamese — exactly what the cutter needs. */
const STT_MODEL = 'assemblyai-stt-3-7';
/** Reference price, USD per hour of audio. */
export const STT_USD_PER_HOUR = 0.21;

function sttKey(env: Record<string, string | undefined>): string {
  const k = String(env.ASSEMBLYAI_API_KEY ?? '').trim();
  if (!k) throw new Error('Chưa có ASSEMBLYAI_API_KEY trên máy chủ — Lumio chưa bật tách lời cho AI Video.');
  return k;
}

export async function startStt(mediaUrl: string, language: 'vi' | 'en', fetchFn: FetchFn = fetch, env: Record<string, string | undefined> = process.env): Promise<{ id: string; model: string }> {
  const key = sttKey(env);
  const common = { audio_url: mediaUrl, language_code: language, punctuate: true, format_text: true };
  const send = async (body: Record<string, unknown>) => {
    const res = await fetchFn(`${STT_API}/transcript`, { method: 'POST', headers: { authorization: key, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const j = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
    return { res, j };
  };
  // Detect the spoken language (a salon may speak Vietnamese in a video for
  // English-speaking clients); step back to a fixed language if refused.
  const { language_code: _fixed, ...auto } = common;
  void _fixed;
  let { res, j } = await send({ ...auto, language_detection: true, language_detection_options: { expected_languages: ['vi', 'en'], fallback_language: language }, speech_models: [STT_MODEL], disfluencies: true });
  if (!res.ok && res.status === 400) ({ res, j } = await send({ ...auto, language_detection: true, speech_models: [STT_MODEL], disfluencies: true }));
  if (!res.ok && res.status === 400) ({ res, j } = await send({ ...common, speech_models: [STT_MODEL], disfluencies: true }));
  let used = STT_MODEL;
  if (!res.ok && res.status === 400) {
    ({ res, j } = await send(common));
    used = 'default';
  }
  if (!res.ok || !j.id) throw new Error(`AssemblyAI: ${j.error || `HTTP ${res.status}`}`);
  return { id: j.id, model: used };
}

export type SttResult =
  | { status: 'processing' }
  | { status: 'error'; error: string }
  | { status: 'completed'; text: string; words: TWord[]; audioSec: number; language: string | null };

export async function checkStt(id: string, fetchFn: FetchFn = fetch, env: Record<string, string | undefined> = process.env): Promise<SttResult> {
  const res = await fetchFn(`${STT_API}/transcript/${encodeURIComponent(id)}`, { headers: { authorization: sttKey(env) } });
  const j = (await res.json().catch(() => ({}))) as { status?: string; error?: string; text?: string; audio_duration?: number; language_code?: string; words?: Array<{ text?: string; start?: number; end?: number; confidence?: number }> };
  if (!res.ok) return { status: 'error', error: j.error || `HTTP ${res.status}` };
  if (j.status === 'error') return { status: 'error', error: j.error || 'AssemblyAI báo lỗi.' };
  if (j.status !== 'completed') return { status: 'processing' };
  const words: TWord[] = (j.words ?? [])
    .map((w) => ({ text: String(w.text ?? '').trim(), startMs: Math.round(Number(w.start) || 0), endMs: Math.round(Number(w.end) || 0), conf: typeof w.confidence === 'number' ? w.confidence : undefined }))
    .filter((w) => w.text && w.endMs >= w.startMs);
  return { status: 'completed', text: j.text ?? '', words, audioSec: Number(j.audio_duration) || 0, language: typeof j.language_code === 'string' ? j.language_code : null };
}
