/**
 * rt378b — READ ALOUD IN THE RIGHT LANGUAGE.
 *
 * Setting utterance.lang to "vi-VN" is only a wish: when the device has no
 * Vietnamese voice, the browser reads the Vietnamese text with its default
 * (English) voice and it comes out as nonsense. So pick a voice of that
 * language ourselves, and say so plainly when there is none.
 */
export interface VoiceLike { lang: string; name: string; localService?: boolean; default?: boolean }

/** The best voice for a language ("vi", "en"), or null when the device has none. */
export function pickVoice<V extends VoiceLike>(voices: V[], lang: string): V | null {
  const want = lang.toLowerCase().split('-')[0];
  const of = voices.filter((v) => v.lang.toLowerCase().replace('_', '-').split('-')[0] === want);
  if (!of.length) return null;
  // Natural / online voices sound far better than the old offline ones; then the exact region; then the device's default.
  const score = (v: V) => (/natural|neural|online|google/i.test(v.name) ? 4 : 0)
    + (v.lang.toLowerCase().replace('_', '-') === lang.toLowerCase() ? 2 : 0) + (v.default ? 1 : 0);
  return [...of].sort((a, b) => score(b) - score(a))[0];
}

/** The device's voices — Chrome fills the list a moment after the page opens. */
export function loadVoices(timeoutMs = 1200): Promise<SpeechSynthesisVoice[]> {
  const s = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
  if (!s) return Promise.resolve([]);
  const now = s.getVoices();
  if (now.length) return Promise.resolve(now);
  return new Promise((done) => {
    const t = window.setTimeout(() => done(s.getVoices()), timeoutMs);
    s.addEventListener?.('voiceschanged', () => { window.clearTimeout(t); done(s.getVoices()); }, { once: true });
  });
}
