/**
 * rt367 — the geometry of a trade-aware design, kept pure so it can be tested:
 * crops that keep the subject in frame, where the words sit (clear of the
 * subject and of the platform's own buttons), which ink reads on the light
 * behind it, how a transition eases, and the music's pace for each mood.
 */

export type Place = 'top' | 'bottom';
export type Layout = 'card' | 'scrim' | 'band' | 'editorial';
export type TypeFace = 'modern' | 'editorial' | 'friendly' | 'clinical';
export type Transition = 'fade' | 'slide' | 'zoom';
export type Mood = 'soft' | 'calm' | 'warm' | 'upbeat' | 'elegant';

/**
 * Fill w×h with a picture (cover), zoomed about the subject: the crop slides
 * toward the subject (fx, fy in 0–1) as far as the picture allows, so a
 * subject near an edge is never cut off. Pure.
 */
export function coverRect(sw: number, sh: number, w: number, h: number, zoom = 1, fx = 0.5, fy = 0.5): { x: number; y: number; dw: number; dh: number } {
  const r = Math.max(w / sw, h / sh) * zoom;
  const dw = sw * r; const dh = sh * r;
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const x = clamp(w / 2 - fx * dw, w - dw, 0);
  const y = clamp(h / 2 - fy * dh, h - dh, 0);
  return { x, y, dw, dh };
}

/**
 * The band the words may use. A post cover (4:5) keeps a 4 % margin. A reel
 * (9:16) keeps clear of the platform's own furniture: the top 12 % (account,
 * close button) and the bottom 22 % (caption, buttons). Pure.
 */
export function textZone(W: number, H: number, place: Place, reel: boolean): { top: number; bottom: number } {
  const m = reel ? { top: H * 0.12, bottom: H * 0.78 } : { top: H * 0.04, bottom: H * 0.96 };
  const span = (m.bottom - m.top) * (reel ? 0.5 : 0.46);
  return place === 'top' ? { top: m.top, bottom: m.top + span } : { top: m.bottom - span, bottom: m.bottom };
}

/** Relative luminance (0–1) of an average sRGB colour. Pure. */
export function luma(r: number, g: number, b: number): number {
  const lin = (c: number) => { const x = c / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/**
 * Loose type over a picture: dark ink on light ground, white on dark; in the
 * middle neither reads, so it asks for a soft veil behind the words. Pure.
 */
export function inkOn(l: number): { ink: 'dark' | 'light'; veil: boolean } {
  if (l >= 0.55) return { ink: 'dark', veil: false };
  if (l <= 0.18) return { ink: 'light', veil: false };
  return { ink: l >= 0.36 ? 'dark' : 'light', veil: true };
}

/** Ease in-out (cubic). Pure. */
export function ease(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
}

export type Genre = 'ambient' | 'dreamy' | 'lofi_house' | 'garage' | 'chill_pop';

/**
 * rt368: the music each mood gets, in the styles short video uses now (winter
 * 2026/27) — not the plinky arpeggio of an old template: ambient pads for a
 * spa, slowed dreamy keys for lash studios and homes, lo-fi house for warm
 * trades, a UK-garage two-step for loud ones, soft chill-pop otherwise.
 * Seventh chords, a long reverb, sidechain pumping where there is a kick. Pure.
 */
export function musicPlan(mood: string | undefined): { genre: Genre; bpm: number; kick: boolean; hat: boolean; arp: number; cutoff: number; pump: number; crackle: boolean; swing: number } {
  switch (mood) {
    case 'calm': return { genre: 'ambient', bpm: 64, kick: false, hat: false, arp: 0.02, cutoff: 1100, pump: 0, crackle: false, swing: 0 };
    case 'elegant': return { genre: 'dreamy', bpm: 76, kick: false, hat: true, arp: 0.03, cutoff: 1500, pump: 0, crackle: true, swing: 0 };
    case 'warm': return { genre: 'lofi_house', bpm: 118, kick: true, hat: true, arp: 0.035, cutoff: 1800, pump: 0.55, crackle: true, swing: 0.08 };
    case 'upbeat': return { genre: 'garage', bpm: 132, kick: true, hat: true, arp: 0.04, cutoff: 2600, pump: 0.6, crackle: false, swing: 0.16 };
    default: return { genre: 'chill_pop', bpm: 100, kick: true, hat: true, arp: 0.035, cutoff: 2000, pump: 0.35, crackle: false, swing: 0.05 };
  }
}

/** When each word of a kinetic headline lands (seconds), one idea at a time. Pure. */
export function wordTimes(n: number, start = 0.15, gap = 0.13): number[] {
  return Array.from({ length: Math.max(0, n) }, (_, i) => Math.round((start + i * gap) * 1000) / 1000);
}

/** A word's pop-in at time t (s) after it lands: scale 0.82 → 1.06 → 1, alpha 0 → 1 over 0.22 s. Pure. */
export function popIn(t: number): { scale: number; alpha: number } {
  if (t <= 0) return { scale: 0.82, alpha: 0 };
  if (t >= 0.22) return { scale: 1, alpha: 1 };
  const p = t / 0.22;
  const scale = p < 0.6 ? 0.82 + (1.06 - 0.82) * (p / 0.6) : 1.06 - 0.06 * ((p - 0.6) / 0.4);
  return { scale: Math.round(scale * 1000) / 1000, alpha: Math.round(Math.min(1, p * 1.6) * 1000) / 1000 };
}

/** How long each photo holds in a photo reel, by the trade's pace (2–3 s for spas, ~1.6 s for fast food). Pure. */
export function holdsFor(n: number, hold: number | undefined): number[] {
  if (n <= 0) return [];
  const h = Math.max(1.4, Math.min(3.2, Number.isFinite(hold) && (hold as number) > 0 ? (hold as number) : 2.4));
  return new Array(Math.min(n, 5)).fill(Math.round(h * 10) / 10);
}
