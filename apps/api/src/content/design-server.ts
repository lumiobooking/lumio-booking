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
import { checkRecipe } from './recipe-check';
import type { Subject } from './subject-look';
import { SQUARE, samePicture, toTile, cutSquare, hasWords, shorten } from './fb-tiles';

export interface DrawWords { headline: string; sub: string; salon: string; link: string; accent: string; focus?: [number, number]; occasion?: string; lang?: string; /** rt621: the shop's own lettering and paper */ sig?: { voice?: string; paper?: string }; /** rt767: where the product is in each photo, in the photos' order */ subjects?: (Subject | null)[]; /** rt768: the one point each photo was read at, for a photo whose product is not known */ foci?: ([number, number] | null)[] }
/** A look: a built-in recipe's key, or (rt613) a recipe that travels with the post as data. */
export type Look = string | Record<string, unknown>;
/** The page an album's sheets are set on: 4:5 as ever, or the square of a Facebook tile. */
export type AlbumSheet = 'feed' | 'square';
export const ALBUM_H: Record<AlbumSheet, number> = { feed: 1350, square: 1080 };
export interface Drawer {
  /** can this look be drawn here, with this many photos? */
  has(recipe: Look, photos: number): boolean;
  /** rt720: does this look fill the tall page of a three-photo post? Absent → no. */
  fillsLead?(recipe: Look): boolean;
  /** the finished JPEG: the feed sheet (1080×1350), the wide one (1200×900) the square one (1080×1080, a Facebook tile) or the tall lead of a three-photo post (1080×2160) */
  /** rt767: how much of the product this look shows with photos of these sizes, 0–1 (words.subjects). Absent → not known. */
  shows?(recipe: Look, photos: { w: number; h: number }[], words: DrawWords): number;
  draw(recipe: Look, shape: 'feed' | 'wide' | 'square' | 'lead', photos: Buffer[], words: DrawWords): Promise<Buffer>;
  /** rt613: one album picture cut to the cover's shape (1080×1350), no words on it */
  slide(photo: Buffer, focus?: [number, number], brand?: string, shape?: 'feed' | 'square'): Promise<Buffer>;
  /** rt651: an album made of words (no photo): every sheet, in order, as JPEGs of 1080×1350. Absent where the drawing code for it is not built. */
  textAlbum?(album: Record<string, unknown>, words: { salon: string; accent: string; sig?: { voice?: string; paper?: string }; industry?: string }, sheet?: AlbumSheet): Promise<Buffer[]>;
  /** rt654: a finished JPEG with the shop's logo laid on it as a faint seal, in the calmest corner. Absent where it is not built. */
  seal?(jpeg: Buffer, logo: Buffer): Promise<Buffer>;
  /** rt653: the before/after album — three sheets around the shop's own two photos (four squares for Facebook: each photo its own). Absent where it is not built. */
  beforeAfter?(ba: Record<string, unknown>, words: { salon: string; accent: string; sig?: { voice?: string; paper?: string }; industry?: string }, before: Buffer, after: Buffer, sheet?: AlbumSheet): Promise<Buffer[]>;
  /** rt717: a photo put right (levels, cast, tilt) exactly as the browser does it before drawing; a good one comes back as it was. Absent where it is not built. */
  fix?(photo: Buffer): Promise<Buffer>;
  /** rt719: a finished cover made square by carrying its background on — for artwork that cannot be laid out again. */
  square?(picture: Buffer): Promise<Buffer>;
  /** rt721: is there lettering on this finished picture? */
  hasWords?(picture: Buffer): Promise<boolean>;
  /** rt721: a picture a little taller than the feed shows, brought to 4:5 whole; null when it needs nothing or cannot be helped */
  shorten?(picture: Buffer): Promise<Buffer | null>;
  /** rt721: a plain photo as a square around its middle; `zoom` comes in closer */
  cut?(photo: Buffer, zoom?: number): Promise<Buffer>;
  /** rt717: does the post's stored picture still show this original? Only then is it cut again for a Facebook tile. */
  recut?(photo: Buffer, stored: Buffer, focus?: [number, number]): Promise<boolean>;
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
  // rt741: the hand-made sheets
  ['LumioSign', ['phudu-latin-900-normal', 'phudu-vietnamese-900-normal']],
  ['LumioBrush', ['water-brush-latin-400-normal', 'water-brush-vietnamese-400-normal']],
  ['LumioSwash', ['sansita-swashed-latin-800-normal', 'sansita-swashed-vietnamese-800-normal']],
  ['LumioMarker', ['sedgwick-ave-display-latin-400-normal', 'sedgwick-ave-display-vietnamese-400-normal']],
  ['LumioGrand', ['yeseva-one-latin-400-normal', 'yeseva-one-vietnamese-400-normal']],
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
    draw.setDesignFonts({ sans: 'LumioSans', serif: 'LumioSoft', display: 'LumioDisplay', soft: 'LumioSoft', fine: 'LumioFine', mono: 'LumioMono', hand: 'LumioHand', sign: 'LumioSign', brush: 'LumioBrush', swash: 'LumioSwash', marker: 'LumioMarker', grand: 'LumioGrand' });
    draw.setDesignFaces({ softItalic: 'LumioSoftItalic', fineItalic: 'LumioFineItalic', sansBold: 'LumioSansBold', monoBold: 'LumioMonoBold' });
    recipe.setScratchCanvas((w: number, h: number) => canvas.createCanvas(w, h));
    const wide: any = fs.existsSync(path.join(lib, 'design-wide.js')) ? require(path.join(lib, 'design-wide.js')) : null;
    // a built-in look by its key; a look that came as data only after this API's own check of it
    const find = (look: Look): any => {
      if (typeof look === 'string') return recipes.recipeOf(look);
      const c = checkRecipe(look);
      return c.ok ? c.recipe : null;
    };
    const picOf = async (b: Buffer) => {
      const img = await canvas.loadImage(b);
      // brought down at once, so a 12-megapixel original is not held while the sheet is drawn
      const s = fitWithin(img.width, img.height);
      const c = canvas.createCanvas(s.w, s.h); c.getContext('2d').drawImage(img, 0, 0, s.w, s.h);
      return { el: c, w: s.w, h: s.h };
    };
    const albumLib: any = fs.existsSync(path.join(lib, 'design-text-album.js')) ? require(path.join(lib, 'design-text-album.js')) : null;
    const fixLib: any = fs.existsSync(path.join(lib, 'photo-fix.js')) ? require(path.join(lib, 'photo-fix.js')) : null;
    const sealLib: any = fs.existsSync(path.join(lib, 'design-seal.js')) ? require(path.join(lib, 'design-seal.js')) : null;
    return {
      has: (look, photos) => { const r = find(look); return !!r && recipe.recipeFits(r, photos); },
      fillsLead: (look) => { const r = find(look); return !!r && !!recipe.fillsLead?.(r); },
      slide: async (photo, focus, brand, shape) => {
        if (!wide?.drawSlide) throw new Error('slides are not built');
        const sheet = shape === 'square' ? recipe.SQUARE_SHEET : recipe.SHEET;
        const out = canvas.createCanvas(sheet.w, sheet.h);
        wide.drawSlide(out.getContext('2d'), sheet.w, sheet.h, await picOf(photo), focus, brand);
        return out.toBuffer('image/jpeg', 92) as Buffer;
      },
      square: async (picture) => (await toTile(canvas, picture, SQUARE, { balanced: true })) ?? picture,
      hasWords: (picture) => hasWords(canvas, picture),
      shorten: (picture) => shorten(canvas, picture),
      cut: (photo, zoom) => cutSquare(canvas, photo, zoom),
      recut: async (photo, stored, focus) => {
        if (!wide?.drawSlide) return false;
        const p = await picOf(photo);
        const c = canvas.createCanvas(recipe.SHEET.w, recipe.SHEET.h); wide.drawSlide(c.getContext('2d'), recipe.SHEET.w, recipe.SHEET.h, p, focus);
        return (await samePicture(canvas, c.toBuffer('image/jpeg', 80), stored)) || samePicture(canvas, photo, stored);
      },
      ...(albumLib?.drawTextAlbumSlide ? {
        textAlbum: async (album: any, words: any, sheet: AlbumSheet = 'feed') => {
          const n = albumLib.albumSheets(album); const out: Buffer[] = [];
          for (let i = 0; i < n; i += 1) {
            const c = canvas.createCanvas(recipe.SHEET.w, ALBUM_H[sheet]);
            albumLib.drawTextAlbumSlide(c.getContext('2d'), recipe.SHEET.w, ALBUM_H[sheet], album, i, words);
            out.push(c.toBuffer('image/jpeg', 92) as Buffer);
          }
          return out;
        },
      } : {}),
      ...(albumLib?.drawBeforeAfterSlide ? {
        beforeAfter: async (ba: any, words: any, before: Buffer, after: Buffer, sheet: AlbumSheet = 'feed') => {
          const pics = { before: await picOf(before), after: await picOf(after) }; const out: Buffer[] = []; const W = recipe.SHEET.w;
          for (let i = 0; i < albumLib.BA_SHEETS; i += 1) {
            // rt719: for Facebook the sheet of two photos is drawn double height and cut at its middle line, so each photo is a square of its own
            const both = sheet === 'square' && i === 1; const H = both ? W * 2 + 14 : ALBUM_H[sheet];
            const c = canvas.createCanvas(W, H);
            albumLib.drawBeforeAfterSlide(c.getContext('2d'), W, H, ba, i, words, pics, sheet === 'square');
            if (!both) { out.push(c.toBuffer('image/jpeg', 92) as Buffer); continue; }
            for (const y of [0, W + 14]) { const h = canvas.createCanvas(W, W); h.getContext('2d').drawImage(c, 0, y, W, W, 0, 0, W, W); out.push(h.toBuffer('image/jpeg', 92) as Buffer); }
          }
          return out;
        },
      } : {}),
      ...(fixLib?.readFix ? {
        fix: async (photo: Buffer) => {
          const img = await canvas.loadImage(photo); const sw = img.width; const sh = img.height; const k = 256 / Math.max(sw, sh);
          const small = canvas.createCanvas(Math.max(24, Math.round(sw * k)), Math.max(24, Math.round(sh * k))); const sx = small.getContext('2d');
          sx.drawImage(img, 0, 0, small.width, small.height);
          const f = fixLib.readFix(sx.getImageData(0, 0, small.width, small.height).data, small.width, small.height);
          if (fixLib.isNoFix(f)) return photo;
          const r = Math.min(1, PHOTO_MAX_SIDE / Math.max(sw, sh)); const keep = fixLib.keptAfterTurn(sw, sh, f.turn);
          const c = canvas.createCanvas(Math.round(sw * r * keep), Math.round(sh * r * keep)); const x = c.getContext('2d');
          x.translate(c.width / 2, c.height / 2); x.rotate((-f.turn * Math.PI) / 180); x.drawImage(img, (-sw * r) / 2, (-sh * r) / 2, sw * r, sh * r); x.setTransform(1, 0, 0, 1, 0, 0);
          const [tr, tg, tb] = fixLib.fixTables(f); const d = x.getImageData(0, 0, c.width, c.height); const p = d.data;
          for (let i = 0; i + 3 < p.length; i += 4) { p[i] = tr[p[i]]; p[i + 1] = tg[p[i + 1]]; p[i + 2] = tb[p[i + 2]]; }
          x.putImageData(d, 0, 0);
          return c.toBuffer('image/jpeg', 95) as Buffer;
        },
      } : {}),
      ...(sealLib?.drawLogoSeal ? {
        seal: async (jpeg: Buffer, logo: Buffer) => {
          const img = await canvas.loadImage(jpeg); const mark = await canvas.loadImage(logo);
          const c = canvas.createCanvas(img.width, img.height); const ctx = c.getContext('2d');
          ctx.drawImage(img, 0, 0);
          sealLib.drawLogoSeal(ctx, img.width, img.height, { el: mark, w: mark.width, h: mark.height });
          return c.toBuffer('image/jpeg', 92) as Buffer;
        },
      } : {}),
      ...(recipe.clearOf ? { shows: (key: Look, photos: { w: number; h: number }[], words: DrawWords) => { const r = find(key); return r && recipe.recipeFits(r, photos.length) ? Number(recipe.clearOf(r, photos, words, 'feed').share) : 0; } } : {}),
      draw: async (key, shape, photos, words) => {
        const r = find(key);
        if (!r || !recipe.recipeFits(r, photos.length)) throw new Error(`recipe ${typeof key === 'string' ? key : String(key.key)}`);
        const pics: { el: unknown; w: number; h: number }[] = [];
        for (const b of photos.slice(0, r.photos[1])) pics.push(await picOf(b));
        const sheet = shape === 'wide' ? recipe.WIDE_SHEET : shape === 'square' ? recipe.SQUARE_SHEET : shape === 'lead' ? recipe.LEAD_SHEET : recipe.SHEET;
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
let shared: Drawer | null | undefined;
/** rt767: one drawer for whoever only has to measure a look. */
export function sharedDrawer(): Drawer | null { if (shared === undefined) shared = loadDrawer(); return shared; }

/**
 * Can the API draw this post by itself? Only a photo post whose every look is
 * a recipe the drawer knows (a designer's uploaded template and the older
 * compositions are still the browser's). Returns the recipe keys in order. Pure.
 */
export function serverLooks(spec: unknown, photos: number, has: (recipe: Look, photos: number) => boolean): Look[] | null {
  const s = (spec && typeof spec === 'object' ? spec : {}) as { kind?: unknown; options?: unknown };
  if (s.kind !== 'photo' || photos < 1 || !Array.isArray(s.options) || s.options.length < 2 || s.options.length > 4) return null;
  // rt613: a look the monthly refresh added carries its recipe with it (`data`); a built-in one is its key
  const keys = (s.options as { recipe?: unknown; template?: unknown; data?: unknown }[]).map((o): Look => (!o || o.template || typeof o.recipe !== 'string' ? '' : o.data && typeof o.data === 'object' ? (o.data as Record<string, unknown>) : o.recipe));
  return keys.every((k) => k && has(k, photos)) ? keys : null;
}

/** A browser gets this long to draw a waiting post before the API does it — the person who pressed "Thiết kế lại" is drawing it right now. */
export const SERVER_WAIT_MS = 10 * 60_000;
