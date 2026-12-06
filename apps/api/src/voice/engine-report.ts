/**
 * rt316 — "Is the fast hotline on?" answered from Super Admin › AI diag,
 * without opening Render's environment page. Reports switches and counts
 * only — never a key, a token or the numbers' contents beyond how many.
 */
import { relayEnabledFor } from './relay';
import { streamingOn } from './stream-reply';

export function engineReport(env: Record<string, string | undefined>, lumioNumbers: (string | null)[]) {
  const nums = lumioNumbers.filter((n): n is string => !!n);
  const relayList = String(env.VOICE_RELAY_NUMBERS ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  const onRelay = nums.filter((n) => relayEnabledFor(n, env)).length;
  return {
    relay: relayList.includes('*') ? 'all' : relayList.length ? 'some' : 'off',
    linesOnRelay: onRelay,
    linesTotal: nums.length,
    streaming: streamingOn(env),
    transcription: Boolean(String(env.OPENAI_API_KEY ?? '').trim()),
    maxCallMin: Number(String(env.VOICE_MAX_CALL_MIN ?? '').trim()) || 15,
  };
}
