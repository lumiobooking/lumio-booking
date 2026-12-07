import type { AvFonts } from '@/components/ai-video/av-draw';

/**
 * Fonts drawn into the video — free Google fonts with full Vietnamese marks
 * (the agency tool bundles the same three with next/font). Loaded at run time
 * the first time the desk draws, so the rest of Lumio never pays for them.
 */
const HREF = 'https://fonts.googleapis.com/css2?family=Anton&family=Be+Vietnam+Pro:wght@600;700;800&family=Patrick+Hand&display=swap';

let ready: Promise<void> | null = null;
/** Adds the font stylesheet once; resolves when it has loaded (or failed — the system fonts then stand in). */
export function loadAvFonts(): Promise<void> {
  if (typeof document === 'undefined') return Promise.resolve();
  if (ready) return ready;
  ready = new Promise<void>((resolve) => {
    const l = document.createElement('link');
    l.id = 'av-fonts';
    l.rel = 'stylesheet';
    l.href = HREF;
    l.onload = () => resolve();
    l.onerror = () => resolve();
    setTimeout(resolve, 8000);
    document.head.appendChild(l);
  });
  return ready;
}

export const AV_FONTS: AvFonts = {
  sans: '"Be Vietnam Pro", "Segoe UI", system-ui, sans-serif',
  display: 'Anton, Impact, "Arial Narrow", sans-serif',
  hand: '"Patrick Hand", "Segoe Script", cursive',
};
