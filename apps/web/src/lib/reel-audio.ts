/**
 * rt365 — sound for the autopilot's reels, made in the browser.
 *
 * Background music is GENERATED here (Web Audio: a soft chord pad, a plucked
 * arpeggio, a light beat) — Lumio's own, so there is no licence to clear, and
 * Facebook/Instagram's own music library cannot be attached through their API
 * anyway. A clip in which someone speaks keeps its voice; the music dips
 * under it. Subtitles are grouped from the spoken words here too.
 */

export interface CaptionWord { t: string; s: number; e: number }

/** Words grouped into short lines (≤ 4 words, ≤ 26 characters, broken at pauses > 0.6 s). Pure. */
export function captionLines(words: CaptionWord[]): { text: string; s: number; e: number }[] {
  const out: { text: string; s: number; e: number }[] = [];
  let cur: CaptionWord[] = [];
  const flush = () => { if (cur.length) out.push({ text: cur.map((w) => w.t).join(' '), s: cur[0].s, e: cur[cur.length - 1].e }); cur = []; };
  for (const w of words) {
    const prev = cur[cur.length - 1];
    const len = cur.map((x) => x.t).join(' ').length + w.t.length + 1;
    if (cur.length >= 4 || len > 26 || (prev && w.s - prev.e > 600)) flush();
    cur.push(w);
    if (/[.!?]$/.test(w.t)) flush();
  }
  flush();
  return out;
}

/** The line showing at `ms` into the clip, or null. */
export function lineAt(lines: { text: string; s: number; e: number }[], ms: number): string | null {
  const l = lines.find((x) => ms >= x.s - 80 && ms <= x.e + 250);
  return l ? l.text : null;
}

/** Where a speaking clip's cut should start and how long it runs: from just before the first word to just after the last, at most `cap` s. Pure. */
export function speechWindow(words: CaptionWord[], duration: number, cap: number): { start: number; len: number } | null {
  if (!words.length) return null;
  const start = Math.max(0, words[0].s / 1000 - 0.25);
  const end = Math.min(duration || Infinity, words[words.length - 1].e / 1000 + 0.4, start + cap);
  return end - start >= 1 ? { start, len: end - start } : null;
}

const KEYS: Record<string, number[]> = {
  // I–V–vi–IV in three keys; root frequencies of each chord (Hz)
  clean: [261.63, 392.0, 220.0, 349.23], // C G Am F
  dark: [220.0, 329.63, 185.0, 293.66], // A E F#m D
  bold: [293.66, 440.0, 246.94, 392.0], // D A Bm G
};

export interface Music { gain: GainNode; stop: () => void }

/**
 * Schedule `seconds` of music into `dest`. 96 bpm, one chord a bar, pad +
 * arpeggio + kick/hat, fading in and out. Returns its gain for ducking.
 */
export function startMusic(ctx: AudioContext, dest: AudioNode, seconds: number, look: string): Music {
  const master = ctx.createGain();
  master.gain.value = 0;
  master.connect(dest);
  const t0 = ctx.currentTime + 0.05;
  master.gain.linearRampToValueAtTime(0.22, t0 + 0.8);
  master.gain.setValueAtTime(0.22, Math.max(t0 + 0.9, t0 + seconds - 1.6));
  master.gain.linearRampToValueAtTime(0, t0 + seconds);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400; lp.connect(master);
  const roots = KEYS[look] ?? KEYS.clean;
  const beat = 60 / 96; const bar = beat * 4;
  const nodes: AudioScheduledSourceNode[] = [];
  const tone = (freq: number, at: number, dur: number, type: OscillatorType, vol: number, out: AudioNode) => {
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + Math.min(0.08, dur / 4)); g.gain.exponentialRampToValueAtTime(0.0008, at + dur);
    o.connect(g); g.connect(out); o.start(at); o.stop(at + dur + 0.05); nodes.push(o);
  };
  const noise = ctx.createBuffer(1, ctx.sampleRate * 0.05, ctx.sampleRate);
  const ch = noise.getChannelData(0); for (let i = 0; i < ch.length; i += 1) ch[i] = Math.random() * 2 - 1;
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 7000; hp.connect(master);
  for (let b = 0; b * bar < seconds; b += 1) {
    const at = t0 + b * bar;
    const root = roots[b % roots.length];
    const minor = b % 4 === 2;
    const triad = [root, root * (minor ? 1.1892 : 1.2599), root * 1.4983];
    // pad: the chord, two soft voices each
    for (const f of triad) { tone(f / 2, at, bar * 0.98, 'triangle', 0.07, lp); tone(f / 2 * 1.003, at, bar * 0.98, 'sine', 0.05, lp); }
    // arpeggio: eighth notes up the chord
    for (let k = 0; k < 8; k += 1) tone(triad[k % 3] * (k >= 4 ? 2 : 1), at + k * (beat / 2), beat * 0.45, 'triangle', 0.05, lp);
    for (let q = 0; q < 4; q += 1) {
      const qt = at + q * beat;
      if (q % 2 === 0) { // kick
        const o = ctx.createOscillator(); const g = ctx.createGain();
        o.frequency.setValueAtTime(120, qt); o.frequency.exponentialRampToValueAtTime(45, qt + 0.18);
        g.gain.setValueAtTime(0.35, qt); g.gain.exponentialRampToValueAtTime(0.001, qt + 0.22);
        o.connect(g); g.connect(master); o.start(qt); o.stop(qt + 0.25); nodes.push(o);
      }
      const h = ctx.createBufferSource(); const hg = ctx.createGain(); h.buffer = noise; hg.gain.value = 0.06;
      h.connect(hg); hg.connect(hp); h.start(qt + beat / 2); nodes.push(h);
    }
  }
  return { gain: master, stop: () => { for (const n of nodes) { try { n.stop(); } catch { /* already stopped */ } } master.disconnect(); } };
}

/** Recorder formats, best first: MP4 with AAC sound, MP4 without sound, WebM with Opus. */
export function pickFormat(isSupported: (m: string) => boolean): { mime: string; ext: 'mp4' | 'webm'; audio: boolean } | null {
  const tries: [string, 'mp4' | 'webm', boolean][] = [
    ['video/mp4;codecs=avc1,mp4a.40.2', 'mp4', true],
    ['video/mp4;codecs=avc1', 'mp4', false],
    ['video/mp4', 'mp4', false],
    ['video/webm;codecs=vp9,opus', 'webm', true],
    ['video/webm', 'webm', true],
  ];
  for (const [m, e, a] of tries) if (isSupported(m)) return { mime: m, ext: e, audio: a };
  return null;
}
