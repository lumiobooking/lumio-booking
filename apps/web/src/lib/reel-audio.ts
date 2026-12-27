/**
 * rt365 — sound for the autopilot's reels, made in the browser.
 *
 * Background music is GENERATED here (Web Audio: a soft chord pad, a plucked
 * arpeggio, a light beat) — Lumio's own, so there is no licence to clear, and
 * Facebook/Instagram's own music library cannot be attached through their API
 * anyway. A clip in which someone speaks keeps its voice; the music dips
 * under it. Subtitles are grouped from the spoken words here too.
 */
import { SAMPLES, isSample, musicTake, tuneShift, type Sound } from './reel-sound';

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

export interface Music { gain: GainNode; stop: () => void }

/**
 * rt655 — A REAL TRACK UNDER THE VIDEO. The team keeps a library of music from free sources (Lumio's music page);
 * the queue hands a video one of its tracks, the page decodes it once and sets it here for the length of that one
 * video. Every place that starts music then plays the track — same level, same fades and the same ducking under a
 * speaking voice as the made music — without knowing where it came from. Cleared after each video.
 */
let libraryTrack: AudioBuffer | null = null; let libraryKey = 0;
/** The key (semitones above C) of the music now playing: the pitched sounds over it are played in it. */
let tuneKey = 0;
export function setLibraryTrack(buffer: AudioBuffer | null, key = 0): void { libraryTrack = buffer; libraryKey = key; }

/** rt706: the recorded sounds (public/sfx), decoded once for the life of the page. One that will not load is simply its made cousin. */
const recorded = new Map<string, AudioBuffer>(); let loading: Promise<void> | null = null;
export function loadSfx(): Promise<void> {
  if (loading) return loading;
  if (typeof OfflineAudioContext === 'undefined') return Promise.resolve();
  const ctx = new OfflineAudioContext(1, 1, 48000);
  const one = async (name: string) => { const r = await fetch(`/sfx/${name}.mp3`, { signal: AbortSignal.timeout(8000) }); if (r.ok) recorded.set(name, await ctx.decodeAudioData(await r.arrayBuffer())); };
  loading = Promise.all(Object.keys(SAMPLES).map((n) => one(n).catch(() => undefined))).then(() => { if (!recorded.size) loading = null; });
  return loading;
}
/** Where in a track to begin: past a quiet intro when the track is a full song (rt706: a short one, like Lumio's own, starts at its first beat). Pure. */
export function trackOffset(trackSeconds: number, videoSeconds: number): number {
  if (trackSeconds < 60) return 0;
  const spare = trackSeconds - videoSeconds;
  return spare > 12 ? Math.min(8, spare / 3) : 0;
}
function startTrack(ctx: BaseAudioContext, dest: AudioNode, seconds: number, buffer: AudioBuffer): Music {
  const master = ctx.createGain();
  master.gain.value = 0;
  master.connect(dest);
  const t0 = ctx.currentTime + 0.05;
  // a finished recording is louder than the synthesiser's pads: it sits a little lower, so it stays under the picture
  master.gain.linearRampToValueAtTime(0.22, t0 + 0.8);
  master.gain.setValueAtTime(0.22, Math.max(t0 + 0.9, t0 + seconds - 1.6));
  master.gain.linearRampToValueAtTime(0, t0 + seconds);
  const level = ctx.createGain(); level.gain.value = 0.7; level.connect(master);
  const src = ctx.createBufferSource();
  src.buffer = buffer; src.loop = buffer.duration < seconds + 0.5;
  src.connect(level);
  src.start(t0, trackOffset(buffer.duration, seconds));
  src.stop(t0 + seconds + 0.1);
  return { gain: master, stop: () => { try { src.stop(); } catch { /* already ended */ } } };
}

/** A room for the music: a decaying noise impulse (no file to load). */
function reverb(ctx: BaseAudioContext, seconds: number): ConvolverNode {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c += 1) { const d = buf.getChannelData(c); for (let i = 0; i < len; i += 1) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2.6; }
  const cv = ctx.createConvolver(); cv.buffer = buf; return cv;
}

function noiseBuffer(ctx: BaseAudioContext, seconds: number): AudioBuffer {
  const b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  const d = b.getChannelData(0); for (let i = 0; i < d.length; i += 1) d[i] = Math.random() * 2 - 1;
  return b;
}

/**
 * Schedule `seconds` of music into `dest`, in the genre the trade's mood asks
 * for (see musicPlan): pads of seventh chords through a long reverb, a
 * soft keys pattern, and — where the genre has drums — a kick that the pads
 * pump against, swung hats, a clap, a sub bass; lo-fi genres get vinyl crackle.
 * Fades in and out; returns its gain so a speaking voice can duck it.
 */
export function startMusic(ctx: AudioContext, dest: AudioNode, seconds: number, look: string, mood?: string, seed?: number): Music {
  // rt655: a track from Lumio's music library, when the queue handed this video one, plays instead of the made music
  if (libraryTrack) tuneKey = libraryKey;
  if (libraryTrack) return startTrack(ctx, dest, seconds, libraryTrack);
  // rt705: each video takes its own tune — feel, chord loop, key, patterns — turned by its seed (reel-sound)
  const take = musicTake(mood, look, seed); const plan = take.plan; tuneKey = take.key;
  const master = ctx.createGain();
  master.gain.value = 0;
  master.connect(dest);
  const t0 = ctx.currentTime + 0.05;
  master.gain.linearRampToValueAtTime(0.22, t0 + 0.8);
  master.gain.setValueAtTime(0.22, Math.max(t0 + 0.9, t0 + seconds - 1.6));
  master.gain.linearRampToValueAtTime(0, t0 + seconds);
  const nodes: AudioScheduledSourceNode[] = [];
  const room = reverb(ctx, plan.genre === 'ambient' || plan.genre === 'dreamy' ? 3.6 : 2.2);
  const wet = ctx.createGain(); wet.gain.value = plan.genre === 'ambient' ? 0.55 : plan.genre === 'dreamy' ? 0.45 : 0.25;
  room.connect(wet); wet.connect(master);
  // the harmonic bus pumps against the kick (sidechain), then goes dry + into the room
  const pump = ctx.createGain(); pump.gain.value = 1;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = plan.cutoff; lp.Q.value = 0.4;
  pump.connect(lp); lp.connect(master); lp.connect(room);
  const chords = take.chords;
  const beat = 60 / plan.bpm; const bar = beat * 4; const six = beat / 4;
  const semis = (root: number, n: number) => root * 2 ** (n / 12);
  const tone = (freq: number, at: number, dur: number, type: OscillatorType, vol: number, out: AudioNode, attack = 0.02, detune = 0) => {
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = type; o.frequency.value = freq; o.detune.value = detune;
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + Math.min(attack, dur / 3)); g.gain.exponentialRampToValueAtTime(0.0006, at + dur);
    o.connect(g); g.connect(out); o.start(at); o.stop(at + dur + 0.05); nodes.push(o);
  };
  const noise = noiseBuffer(ctx, 0.4);
  const burst = (at: number, dur: number, vol: number, type: BiquadFilterType, freq: number) => {
    const src = ctx.createBufferSource(); src.buffer = noise;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = type === 'bandpass' ? 1.2 : 0.7;
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.0008, at + dur);
    src.connect(f); f.connect(g); g.connect(master); src.start(at); src.stop(at + dur + 0.02); nodes.push(src);
  };
  const kick = (at: number, vol = 0.42) => {
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.frequency.setValueAtTime(140, at); o.frequency.exponentialRampToValueAtTime(42, at + 0.16);
    g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.3);
    o.connect(g); g.connect(master); o.start(at); o.stop(at + 0.32); nodes.push(o);
    if (plan.pump > 0) { pump.gain.setValueAtTime(1 - plan.pump, at); pump.gain.linearRampToValueAtTime(1, at + beat * 0.7); }
  };
  if (plan.crackle) {
    // vinyl dust: sparse clicks under everything
    const len = Math.floor(ctx.sampleRate * Math.min(seconds, 30));
    const b = ctx.createBuffer(1, len, ctx.sampleRate); const d = b.getChannelData(0);
    for (let i = 0; i < len; i += 1) d[i] = Math.random() < 0.0009 ? (Math.random() * 2 - 1) * 0.6 : (Math.random() * 2 - 1) * 0.012;
    const src = ctx.createBufferSource(); src.buffer = b; const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1800;
    const g = ctx.createGain(); g.gain.value = 0.35; src.connect(hp); hp.connect(g); g.connect(master); src.start(t0); nodes.push(src);
  }
  for (let b = 0; b * bar < seconds; b += 1) {
    const at = t0 + b * bar;
    const [root, iv] = chords[b % chords.length];
    // pad: wide, two detuned voices per note, slow attack
    for (const n of iv) {
      const f = semis(root, n);
      tone(f, at, bar * 1.02, 'sawtooth', 0.012, pump, plan.genre === 'ambient' ? 0.9 : 0.25, -7);
      tone(f, at, bar * 1.02, 'triangle', 0.03, pump, plan.genre === 'ambient' ? 0.9 : 0.25, 6);
    }
    // keys: an electric-piano-like stab pattern (sine + soft overtone), genre-shaped
    const keyHits = take.keys;
    for (const k of keyHits) {
      const kt = at + k * six;
      for (const n of iv.slice(0, 3)) { tone(semis(root, n + 12), kt, six * 3, 'sine', plan.arp, pump, 0.005); tone(semis(root, n + 24), kt, six * 1.5, 'sine', plan.arp * 0.25, pump, 0.003); }
    }
    if (take.lead === 1) {
      // a few bell-like notes drifting over the pad
      for (const k of [0, 6, 11]) tone(semis(root, iv[(k + b) % iv.length] + 24), at + k * six * 1.3, bar * 0.6, 'sine', 0.018, room, 0.01);
    } else if (take.lead === 2) {
      // rt705: a plucked figure answering the chord in the second half of the bar
      for (const [n, k] of [8, 10, 12, 14].entries()) tone(semis(root, iv[(n + b) % iv.length] + 12), at + k * six, six * 2.2, 'triangle', 0.022, lp, 0.004);
    }
    if (plan.kick) {
      // sub bass on the root
      tone(root / 2, at, bar * 0.9, 'sine', 0.09, master, 0.02);
      const kicks = take.kicks;
      for (const k of kicks) kick(at + k * six);
      for (const c of [4, 12]) burst(at + c * six, 0.16, plan.genre === 'garage' ? 0.22 : 0.12, 'bandpass', 1500); // clap / snare
    }
    if (plan.hat) {
      for (let q = 0; q < 16; q += 1) {
        const off = q % 2 === 1 ? plan.swing * six : 0;
        const on = plan.genre === 'garage' ? q % 2 === 1 || q % 4 === 2 : plan.genre === 'dreamy' ? q % 8 === 4 : q % 4 === 2;
        if (on) burst(at + q * six + off, 0.05, plan.genre === 'dreamy' ? 0.03 : 0.07, 'highpass', 7500);
      }
    }
  }
  return { gain: master, stop: () => { for (const n of nodes) { try { n.stop(); } catch { /* already stopped */ } } master.disconnect(); } };
}

/**
 * rt368: small sound effects in the current editing style, all generated. Quiet — under the music.
 * rt705: seventeen of them (see reel-sound for which a trade uses when): air and paper, clicks, bells, low thuds.
 */
export function sfx(ctx: AudioContext, dest: AudioNode, sound: Sound, at: number) {
  // rt706: a recorded sound plays its recording, moved into the key of the music when it has a pitch
  const rec = isSample(sound) ? recorded.get(sound) : undefined;
  if (rec && isSample(sound)) {
    const src = ctx.createBufferSource(); src.buffer = rec; if (SAMPLES[sound].pitched) src.playbackRate.value = 2 ** (tuneShift(tuneKey) / 12);
    const g = ctx.createGain(); g.gain.value = SAMPLES[sound].vol; src.connect(g); g.connect(dest); src.start(at); return;
  }
  const kind = isSample(sound) ? SAMPLES[sound].like : sound;
  const sine = (from: number, to: number, dur: number, vol: number, t = at, type: OscillatorType = 'sine', attack = 0) => {
    const o = ctx.createOscillator(); const g = ctx.createGain(); o.type = type;
    o.frequency.setValueAtTime(from, t); if (to !== from) o.frequency.exponentialRampToValueAtTime(to, t + Math.min(dur, 0.2));
    if (attack > 0) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + attack); } else g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.03);
  };
  const hiss = (type: BiquadFilterType, from: number, to: number, dur: number, vol: number, t = at, q = 1, attack = 0.005) => {
    const src = ctx.createBufferSource(); src.buffer = noiseBuffer(ctx, dur + 0.05);
    const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(from, t); if (to !== from) f.frequency.exponentialRampToValueAtTime(to, t + dur * 0.8);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f); f.connect(g); g.connect(dest); src.start(t); src.stop(t + dur + 0.04);
  };
  switch (kind) {
    case 'whoosh': hiss('bandpass', 300, 4200, 0.42, 0.16, at, 1.4, 0.14); break;
    case 'whooshDown': hiss('bandpass', 4200, 320, 0.4, 0.15, at, 1.4, 0.1); break;
    case 'air': hiss('lowpass', 900, 2400, 0.55, 0.07, at, 0.5, 0.22); break; // a soft breath, for the quiet trades
    case 'pop': sine(880, 330, 0.12, 0.12); break;
    case 'bloop': sine(380, 640, 0.14, 0.11); break;
    case 'sparkle': [2093, 2637, 3136, 4186].forEach((f, i) => sine(f, f, 0.6, 0.045, at + i * 0.045)); break;
    case 'chime': sine(1318.5, 1318.5, 0.7, 0.05); sine(1760, 1760, 0.8, 0.045, at + 0.09); break;
    case 'ding': sine(1568, 1568, 0.9, 0.07); sine(3136, 3136, 0.5, 0.02); break;
    case 'tick': hiss('highpass', 3500, 3500, 0.03, 0.12, at, 0.7, 0.001); sine(1900, 1500, 0.03, 0.05); break;
    case 'shutter': hiss('bandpass', 2800, 2800, 0.035, 0.14, at, 1.2, 0.001); hiss('bandpass', 2100, 2100, 0.05, 0.11, at + 0.07, 1.2, 0.001); break; // a camera's two clicks
    case 'paper': hiss('bandpass', 2200, 1000, 0.24, 0.1, at, 0.6, 0.04); break; // a card sliding onto the page
    case 'tape': hiss('highpass', 2400, 6200, 0.13, 0.09, at, 0.8, 0.01); break; // a short pull of tape
    case 'stamp': sine(130, 62, 0.14, 0.2); hiss('lowpass', 900, 900, 0.05, 0.1, at, 0.7, 0.001); break; // ink meeting paper
    case 'thump': sine(95, 45, 0.2, 0.22); break;
    case 'sizzle': hiss('highpass', 5200, 6800, 0.6, 0.05, at, 0.7, 0.06); break;
    case 'drop': sine(620, 1250, 0.16, 0.08); sine(1250, 1250, 0.25, 0.02, at + 0.06); break; // one drop of water
    case 'bowl': sine(528, 528, 1.6, 0.05, at, 'sine', 0.05); sine(531, 531, 1.5, 0.03, at, 'sine', 0.05); sine(1056, 1056, 0.9, 0.015, at, 'sine', 0.05); break; // a singing bowl, struck softly
    default: break;
  }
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
