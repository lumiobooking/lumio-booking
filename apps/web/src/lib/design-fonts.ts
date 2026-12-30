'use client';
/**
 * rt367 — the faces the autopilot's designs are drawn in. A canvas cannot use
 * next/font's class names, only a family name, and next/font gives its faces
 * hashed names, so the pages that draw hand the real names to the drawing code.
 * Be Vietnam Pro (the app's own face, set on <html>) for modern trades;
 * Playfair Display — with its Vietnamese marks — for editorial trades (spas,
 * lash studios, restaurants).
 */
import { useEffect } from 'react';
import { Anton, Cormorant_Garamond, Fraunces, Patrick_Hand, Phudu, Playfair_Display, Sansita_Swashed, Sedgwick_Ave_Display, Space_Mono, Water_Brush, Yeseva_One } from 'next/font/google';
import { setDesignFonts } from './design-draw';

const serif = Playfair_Display({ subsets: ['latin', 'vietnamese'], weight: ['700'], display: 'swap' });
// rt592: the faces of the composed designs (each trade's own layout). All carry Vietnamese marks.
const display = Anton({ subsets: ['latin', 'vietnamese'], weight: ['400'], display: 'swap' });
const soft = Fraunces({ subsets: ['latin', 'vietnamese'], weight: ['400'], style: ['normal', 'italic'], display: 'swap' });
const fine = Cormorant_Garamond({ subsets: ['latin', 'vietnamese'], weight: ['400'], style: ['normal', 'italic'], display: 'swap' });
const mono = Space_Mono({ subsets: ['latin', 'vietnamese'], weight: ['400', '700'], display: 'swap' });
// rt607: handwriting, for notes and captions in the recipe designs
const hand = Patrick_Hand({ subsets: ['latin', 'vietnamese'], weight: ['400'], display: 'swap' });
// rt741: the hand-made sheets
const sign = Phudu({ subsets: ['latin', 'vietnamese'], weight: ['900'], display: 'swap' });
const brush = Water_Brush({ subsets: ['latin', 'vietnamese'], weight: ['400'], display: 'swap' });
const swash = Sansita_Swashed({ subsets: ['latin', 'vietnamese'], weight: ['800'], display: 'swap' });
const marker = Sedgwick_Ave_Display({ subsets: ['latin', 'vietnamese'], weight: ['400'], display: 'swap' });
const grand = Yeseva_One({ subsets: ['latin', 'vietnamese'], weight: ['400'], display: 'swap' });

export function useDesignFonts() {
  useEffect(() => {
    const sans = getComputedStyle(document.documentElement).getPropertyValue('--font-app').trim();
    setDesignFonts({ sans: sans || undefined, serif: serif.style.fontFamily, display: display.style.fontFamily, soft: soft.style.fontFamily, fine: fine.style.fontFamily, mono: mono.style.fontFamily, hand: hand.style.fontFamily, sign: sign.style.fontFamily, brush: brush.style.fontFamily, swash: swash.style.fontFamily, marker: marker.style.fontFamily, grand: grand.style.fontFamily });
  }, []);
}

/** Put on any element of the drawing page so the browser actually fetches the serif face. */
export const designFontClass = [serif.className, display.className, soft.className, fine.className, mono.className, hand.className, sign.className, brush.className, swash.className, marker.className, grand.className].join(' ');
