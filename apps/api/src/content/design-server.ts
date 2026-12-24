/**
 * rt612 — THE API DRAWS. Until now a post's design was drawn in a browser:
 * the designer machine, or whoever had the calendar open. With nobody
 * looking, a post went out with its plain photo. Here the API draws the
 * recipe designs itself, with a canvas library (@napi-rs/canvas) and the very
 * same drawing code the browser runs (built into dist/design-lib by
 * scripts/build-design-lib.cjs).
 *
 * Everything here is optional by construction: the library is loaded only when
 * first needed and inside a try; if it, the built drawing code or the fonts
 * are missing, there is simply no drawer and the browsers carry on as before.
 * DESIGN_SERVER=off switches it off without a deploy.
 */
import * as fs from 'fs';
import * as path from 'path';

export interface DrawWords { headline: string; sub: string; salon: string; link: string; accent: string; focus?: [number, number]; occasion?: string; lang?: string }
export interface Drawer {
  /** can this look be drawn here, with this many photos? */
  has(recipe: string, photos: number): boolean;
  /** the finished JPEG: the feed sheet (1080×1350) or the wide one (1200×900) */
  draw(recipe: string, shape: 'feed' | 'wide', photos: Buffer[], words: DrawWords): Promise<Buffer>;
}

/** A photo is never drawn from more pixels than this on its long side — a phone photo decoded whole is ~50 MB each. */
export const PHOTO_MAX_SIDE = 2000;
/** The size a photo is brought down to before drawing. Pure. */
export function fitWithin(w: number, h: number, max = PHOTO_MAX_SIDE): { w: number; h: number } {
  const k = Math.min(1, max / Math.max(w, h, 1));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

const FACES: [string, string[]][] = [
  ['LumioDisplay', ['anton-latin-400-normal', 'anton-vietnamese-400-normal']],
  ['LumioSoft', ['fraunces-latin-400-normal', 'fraunces-vietnamese-400-normal']],
  ['LumioSoftItalic', ['fraunces-latin-400-italic', 'fraunces-vietnamese-400-italic']],
  ['LumioFine', ['cormorant-garamond-latin-400-normal', 'cormorant-garamond-vietnamese-400-normal']],
  ['LumioFineItalic', ['cormorant-garamond-latin-400-italic', 'cormorant-garamond-vietnamese-400-italic']],
  ['LumioMono', ['space-mono-latin-400-normal', 'space-mono-vietnamese-400-normal']],
  ['LumioMonoBold', ['space-mono-latin-700-normal', 'space-mono-vietnamese-700-normal']],
  ['LumioHand', ['patrick-hand-latin-400-normal', 'patrick-hand-vietnamese-400-normal']],
  ['LumioSans', ['be-vietnam-pro-latin-500-normal', 'be-vietnam-pro-vietnamese-500-normal']],
  ['LumioSansBold', ['be-vietnam-pro-latin-700-normal', 'be-vietnam-pro-vietnamese-700-normal']],
];

/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-var-requires */
/**
 * The drawer, or null with the reason logged once. `dirs` is for tests and for
 * running from source; in production the paths follow from where this file is built to.
 */
export function loadDrawer(log: (m: string) => void = () => undefined, dirs: { lib?: string; fonts?: string } = {}): Drawer | null {
  if (String(process.env.DESIGN_SERVER ?? '').toLowerCase() === 'off') { log('server drawing is switched off (DESIGN_SERVER=off)'); return null; }
  try {
    const lib = dirs.lib ?? path.join(__dirname, '..', '..', 'design-lib');
    const fonts = dirs.fonts ?? path.join(__dirname, '..', '..', '..', 'assets', 'design-fonts');
    if (!fs.existsSync(path.join(lib, 'design-recipe.js'))) { log('server drawing off: dist/design-lib is not built'); return null; }
    const canvas: any = require('@napi-rs/canvas');
    for (const [family, files] of FACES) for (const f of files) {
      const p = path.join(fonts, `${f}.woff2`);
      if (!fs.existsSync(p)) { log(`server drawing off: font ${f} is missing`); return null; }
      canvas.GlobalFonts.registerFromPath(p, family);
    }
    const draw: any = require(path.join(lib, 'design-draw.js'));
    const recipe: any = require(path.join(lib, 'design-recipe.js'));
    const recipes: any = require(path.join(lib, 'design-recipes.js'));
    draw.setDesignFonts({ sans: 'LumioSans', serif: 'LumioSoft', display: 'LumioDisplay', soft: 'LumioSoft', fine: 'LumioFine', mono: 'LumioMono', hand: 'LumioHand' });
    draw.setDesignFaces({ softItalic: 'LumioSoftItalic', fineItalic: 'LumioFineItalic', sansBold: 'LumioSansBold', monoBold: 'LumioMonoBold' });
    recipe.setScratchCanvas((w: number, h: number) => canvas.createCanvas(w, h));
    return {
      has: (key, photos) => { const r = recipes.recipeOf(key); return !!r && recipe.recipeFits(r, photos); },
      draw: async (key, shape, photos, words) => {
        const r = recipes.recipeOf(key);
        if (!r || !recipe.recipeFits(r, photos.length)) throw new Error(`recipe ${key}`);
        const pics: { el: unknown; w: number; h: number }[] = [];
        for (const b of photos.slice(0, r.photos[1])) {
          const img = await canvas.loadImage(b);
          // brought down at once, so a 12-megapixel original is not held while the sheet is drawn
          const s = fitWithin(img.width, img.height);
          const c = canvas.createCanvas(s.w, s.h); c.getContext('2d').drawImage(img, 0, 0, s.w, s.h);
          pics.push({ el: c, w: s.w, h: s.h });
        }
        const sheet = shape === 'wide' ? recipe.WIDE_SHEET : recipe.SHEET;
        const out = canvas.createCanvas(sheet.w, sheet.h);
        recipe.drawRecipe(out.getContext('2d'), sheet.w, sheet.h, r, pics, words, shape);
        return out.toBuffer('image/jpeg', 92) as Buffer;
      },
    };
  } catch (e) {
    log(`server drawing off: ${e instanceof Error ? e.message : String(e)}`);
    return null;
  }
}
/* eslint-enable */

/**
 * Can the API draw this post by itself? Only a photo post whose every look is
 * a recipe the drawer knows (a designer's uploaded template and the older
 * compositions are still the browser's). Returns the recipe keys in order. Pure.
 */
export function serverLooks(spec: unknown, photos: number, has: (recipe: string, photos: number) => boolean): string[] | null {
  const s = (spec && typeof spec === 'object' ? spec : {}) as { kind?: unknown; options?: unknown };
  if (s.kind !== 'photo' || photos < 1 || !Array.isArray(s.options) || s.options.length < 2 || s.options.length > 4) return null;
  const keys = (s.options as { recipe?: unknown; template?: unknown }[]).map((o) => (o && !o.template && typeof o.recipe === 'string' ? o.recipe : ''));
  return keys.every((k) => k && has(k, photos)) ? keys : null;
}

/** A browser gets this long to draw a waiting post before the API does it — the person who pressed "Thiết kế lại" is drawing it right now. */
export const SERVER_WAIT_MS = 10 * 60_000;
