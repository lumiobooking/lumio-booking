/**
 * rt613 — A RECIPE FROM OUTSIDE IS CHECKED BEFORE IT IS EVER DRAWN.
 *
 * The built-in recipes are written by hand and tested one by one. A recipe
 * that arrives as data — proposed by a model for the monthly refresh — gets no
 * such trust: it is rebuilt here field by field from a whitelist (so nothing
 * that is not a known layer, a number, a named colour or one of the post's
 * four word roles can come through — there is no way to carry free text onto
 * a design), and it must obey the same rules the hand-made ones are tested
 * against: every sheet shows a photo, the headline, the shop and the
 * invitation exactly once; type is big enough for a phone and stays on the
 * sheet, and on the wide sheet inside the band a phone keeps. Pure.
 */
export const SHEET = { w: 1080, h: 1350 } as const;
export const WIDE_SHEET = { w: 1200, h: 900 } as const;

const TONES = new Set(['accent', 'accentDeep', 'accentSoft', 'onAccent', 'tone', 'toneDeep', 'paper', 'ink', 'cream', 'white', 'black']);
const FACES = new Set(['display', 'soft', 'softItalic', 'fine', 'fineItalic', 'body', 'bodyBold', 'mono', 'hand', 'sign', 'brush', 'swash', 'marker', 'grand']);
const ROLES = new Set(['headline', 'cta', 'salon', 'link', 'greet', 'event', 'greeting']); // rt740: the last three print the day's fixed greeting, never free text
const SHAPES = new Set(['rect', 'round', 'arch', 'circle', 'pill']);
const MAX_LAYERS = 24;
// rt741: what the hand-made layers may be (web lib/design-hand)
const PENS = new Set(['loop', 'burst', 'squiggle', 'arrow', 'curl', 'under', 'ring', 'spark', 'cross', 'tick', 'dash', 'scratch', 'heart', 'crown', 'grid', 'string']);

type Obj = Record<string, unknown>;
const num = (v: unknown, lo: number, hi: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
const tone = (v: unknown): string | null => (typeof v === 'string' && (TONES.has(v) || /^#[0-9a-f]{6}$/i.test(v)) ? v : null);
const pick = <T extends string>(v: unknown, set: Set<string>): T | null => (typeof v === 'string' && set.has(v) ? (v as T) : null);

/** One layer, rebuilt from the whitelist; null (with the reason pushed) when it is not a layer we draw. */
function layerOf(raw: unknown, sheet: { w: number; h: number }, photosMax: number, why: string[]): Obj | null {
  const l = (raw && typeof raw === 'object' ? raw : {}) as Obj; const k = l.k;
  const bad = (m: string) => { why.push(`${String(k)}: ${m}`); return null; };
  const opt = (o: Obj, name: string, v: unknown, lo: number, hi: number) => { if (v === undefined) return true; const n = num(v, lo, hi); if (n === null) return false; o[name] = n; return true; };
  const box = (): Obj | null => {
    const x = num(l.x, -sheet.w, sheet.w * 2); const y = num(l.y, -sheet.h, sheet.h * 2); const w = num(l.w, 1, sheet.w * 2); const h = num(l.h, 1, sheet.h * 2);
    return x === null || y === null || w === null || h === null ? null : { x, y, w, h };
  };
  if (k === 'fill') { const c = tone(l.c); return c ? { k, c } : bad('colour'); }
  if (k === 'grain') { const o: Obj = { k }; return opt(o, 'a', l.a, 0, 0.12) ? o : bad('amount'); }
  if (k === 'photo') {
    const b = box(); if (!b) return bad('box');
    const o: Obj = { k, ...b };
    if (l.i !== undefined) { const i = num(l.i, 0, photosMax - 1); if (i === null || !Number.isInteger(i)) return bad('photo number'); o.i = i; }
    if (l.shape !== undefined) { const s = pick(l.shape, SHAPES); if (!s) return bad('shape'); o.shape = s; }
    if (l.borderC !== undefined) { const c = tone(l.borderC); if (!c) return bad('border colour'); o.borderC = c; }
    for (const [name, lo, hi] of [['r', 0, 400], ['rot', -12, 12], ['border', 0, 30], ['blur', 0, 40], ['dim', 0, 0.6], ['zoom', 1, 2.5]] as const) if (!opt(o, name, l[name], lo, hi)) return bad(name);
    for (const n of ['cut', 'torn'] as const) if (!opt(o, n, l[n], 0, 999)) return bad(n);
    if (!opt(o, 'edge', l.edge, 0, 40)) return bad('paper edge');
    if (l.shadow === true) o.shadow = true; if (l.polaroid === true) o.polaroid = true;
    if (l.duo !== undefined) { const d = Array.isArray(l.duo) ? l.duo : []; const a = tone(d[0]); const b2 = tone(d[1]); if (d.length !== 2 || !a || !b2) return bad('two inks'); o.duo = [a, b2]; }
    return o;
  }
  if (k === 'rect') {
    const b = box(); const c = tone(l.c); if (!b || !c) return bad('box or colour');
    const o: Obj = { k, c, ...b };
    for (const [name, lo, hi] of [['r', 0, 400], ['rot', -12, 12], ['a', 0.05, 1], ['stroke', 1, 12], ['cut', 0, 999], ['torn', 0, 999]] as const) if (!opt(o, name, l[name], lo, hi)) return bad(name);
    if (l.shadow === true) o.shadow = true;
    return o;
  }
  if (k === 'ring' || k === 'dot' || k === 'star') {
    const x = num(l.x, 0, sheet.w); const y = num(l.y, 0, sheet.h); const r = num(l.r, 4, 600); const c = tone(l.c);
    if (x === null || y === null || r === null || !c) return bad('place or colour');
    const o: Obj = { k, x, y, r, c }; if (k === 'ring' && !opt(o, 'w', l.w, 1, 12)) return bad('line');
    return o;
  }
  if (k === 'scrim') {
    const side = pick(l.side, new Set(['bottom', 'top', 'left'])); const size = num(l.size, 50, sheet.h);
    if (!side || size === null) return bad('side or size');
    const o: Obj = { k, side, size }; return opt(o, 'a', l.a, 0.1, 0.9) ? o : bad('strength');
  }
  if (k === 'tape' || k === 'wave' || k === 'zigzag') {
    const x = num(l.x, 0, sheet.w); const y = num(l.y, 0, sheet.h); const w = num(l.w, 20, sheet.w);
    if (x === null || y === null || w === null) return bad('place');
    const o: Obj = { k, x, y, w };
    if (l.c !== undefined || k !== 'tape') { const c = tone(l.c); if (!c) return bad('colour'); o.c = c; }
    if (k === 'tape' && !opt(o, 'rot', l.rot, -20, 20)) return bad('turn');
    if (k === 'tape' && l.hand === true) o.hand = true;
    if (k === 'wave' && !opt(o, 't', l.t, 2, 12)) return bad('line');
    return o;
  }
  if (k === 'checker' || k === 'plaid') {
    const b = box(); if (!b) return bad('box');
    if (k === 'checker') { const n = num(l.n, 4, 30); const c1 = tone(l.c1); const c2 = tone(l.c2); return n === null || !Number.isInteger(n) || !c1 || !c2 ? bad('cells or colours') : { k, ...b, n, c1, c2 }; }
    const c = tone(l.c); const c2 = tone(l.c2); return c && c2 ? { k, ...b, c, c2 } : bad('colours');
  }
  if (k === 'holes') {
    const x = num(l.x, 0, sheet.w); const y = num(l.y, 0, sheet.h); const h = num(l.h, 50, sheet.h); const n = num(l.n, 2, 40); const c = tone(l.c);
    return x === null || y === null || h === null || n === null || !Number.isInteger(n) || !c ? bad('place') : { k, x, y, h, n, c };
  }
  if (k === 'text') {
    const b = box(); const role = pick(l.role, ROLES); const face = pick(l.face, FACES); const c = tone(l.c); const max = num(l.max, 12, 300);
    if (!b || !role || !face || !c || max === null) return bad('box, role, face, colour or size');
    const o: Obj = { k, role, face, c, max, ...b };
    for (const [name, lo, hi] of [['min', 10, 300], ['lines', 1, 8], ['lh', 0.9, 1.5], ['track', 0, 0.4], ['rot', -90, 90], ['outline', 1, 10]] as const) if (!opt(o, name, l[name], lo, hi)) return bad(name);
    if (l.align !== undefined) { const a = pick(l.align, new Set(['left', 'center', 'right'])); if (!a) return bad('align'); o.align = a; }
    if (l.valign !== undefined) { const a = pick(l.valign, new Set(['top', 'middle', 'bottom'])); if (!a) return bad('valign'); o.valign = a; }
    if (l.cas !== undefined) { const a = pick(l.cas, new Set(['upper', 'lower'])); if (!a) return bad('case'); o.cas = a; }
    if (l.chip !== undefined) { const a = tone(l.chip); if (!a) return bad('chip'); o.chip = a; }
    if (l.shadow === true) o.shadow = true; if (l.arrow === true) o.arrow = true;
    // rt691: cut-out letters, a highlighter stroke, a second shifted print, room kept clear inside the box
    if (l.tiles === true) o.tiles = true;
    for (const name of ['mark', 'echo'] as const) if (l[name] !== undefined) { const a = tone(l[name]); if (!a) return bad(name); o[name] = a; }
    if (!opt(o, 'pad', l.pad, 0, 200)) return bad('pad');
    if (l.lock !== undefined) { // rt741: how the headline is set — a second face, its colours and a mark; never words
      const q = (l.lock && typeof l.lock === 'object' ? l.lock : {}) as Obj; const f2 = pick(q.face2, FACES); const c2 = tone(q.c2); if (!f2 || !c2 || role !== 'headline') return bad('lock-up');
      const m: Obj = { face2: f2, c2 };
      for (const n of ['off', 'markC'] as const) if (q[n] !== undefined) { const a = tone(q[n]); if (!a) return bad('lock-up colour'); m[n] = a; }
      if (q.mark !== undefined) { const a = pick(q.mark, new Set(['under', 'ring', 'swipe'])); if (!a) return bad('lock-up mark'); m.mark = a; }
      for (const n of ['worn', 'caps', 'caps2'] as const) if (typeof q[n] === 'boolean') m[n] = q[n];
      if (!opt(m, 'small', q.small, 0.2, 1)) return bad('lock-up size'); o.lock = m;
    }
    return o;
  }
  // rt691 — the hand-made layers (web lib/design-recipe `drawCraft`): shapes and colours only, never words
  if (k === 'torn') {
    const y = num(l.y, 0, sheet.h); const c = tone(l.c); if (y === null || !c) return bad('place or colour');
    const o: Obj = { k, y, c };
    if (l.side !== undefined) { const a = pick(l.side, new Set(['bottom', 'top'])); if (!a) return bad('side'); o.side = a; }
    return opt(o, 'seed', l.seed, 0, 999) ? o : bad('seed');
  }
  if (k === 'sheet' || k === 'doodle' || k === 'tag' || k === 'stub' || k === 'blob' || k === 'corners') {
    const b = box(); const c = tone(l.c); if (!b || !c) return bad('box or colour');
    const o: Obj = { k, c, ...b };
    if (k === 'sheet') { const kind = pick(l.kind, new Set(['grid', 'dots', 'lines'])); if (!kind) return bad('kind'); o.kind = kind; return opt(o, 'gap', l.gap, 12, 200) ? o : bad('gap'); }
    if (k === 'corners') return opt(o, 'size', l.size, 20, 160) ? o : bad('size');
    if (!opt(o, 'rot', l.rot, -20, 20)) return bad('turn');
    if (k === 'doodle') {
      const shape = pick(l.shape, new Set(['arrow', 'circle', 'underline', 'star', 'check', 'box', 'clip'])); if (!shape) return bad('shape'); o.shape = shape;
      if (l.flip === true) o.flip = true; return opt(o, 't', l.t, 2, 12) ? o : bad('line');
    }
    if (k === 'stub') return opt(o, 'cut', l.cut, 0, sheet.w) ? o : bad('cut');
    if (k === 'blob') { if (l.shadow === true) o.shadow = true; return opt(o, 'seed', l.seed, 0, 999) ? o : bad('seed'); }
    return o;
  }
  if (k === 'art') { // rt740: a piece of our own cut-paper art, by name
    const b = box(); const c = tone(l.c); if (!b || !c || typeof l.s !== 'string' || !/^[a-z]{2,16}$/.test(l.s)) return bad('piece, box or colour');
    const o: Obj = { k, s: l.s, ...b, c };
    for (const n of ['c2', 'c3']) if (l[n] !== undefined) { const t = tone(l[n]); if (!t) return bad('colour'); o[n] = t; }
    if (!opt(o, 'rot', l.rot, -180, 180)) return bad('turn');
    if (l.flip === true) o.flip = true; if (l.shadow === true) o.shadow = true; if (l.ink === true) o.ink = true;
    return o;
  }
  // rt741 — paper, scissors, pen and stamp: shapes, colours and numbers only
  if (k === 'scan') return { k };
  if (k === 'paper') {
    const kind = pick(l.kind, new Set(['fibre', 'fold', 'crumple', 'halftone'])); if (!kind) return bad('kind'); const o: Obj = { k, kind };
    if (l.c !== undefined) { const c = tone(l.c); if (!c) return bad('colour'); o.c = c; }
    return opt(o, 'a', l.a, 0, 1) ? o : bad('strength');
  }
  if (k === 'window') {
    const b = box(); const c = tone(l.c); if (!b || !c || typeof l.shape !== 'string' || !/^[a-z]{2,16}$/.test(l.shape)) return bad('shape, box or colour'); const o: Obj = { k, shape: l.shape, ...b, c };
    if (l.kind !== undefined) { const kind = pick(l.kind, new Set(['fibre', 'crumple'])); if (!kind) return bad('kind'); o.kind = kind; }
    return o;
  }
  if (k === 'pen') {
    const b = box(); const c = tone(l.c); const shape = pick(l.shape, PENS); if (!b || !c || !shape) return bad('shape, box or colour'); const o: Obj = { k, shape, ...b, c };
    if (l.flip === true) o.flip = true; return opt(o, 't', l.t, 2, 24) && opt(o, 'rot', l.rot, -180, 180) ? o : bad('line or turn');
  }
  if (k === 'burst' || k === 'rays' || k === 'stamp') {
    const x = num(l.x, 0, sheet.w); const y = num(l.y, 0, sheet.h); const r = num(l.r, 30, 1400); const c = tone(l.c); if (x === null || y === null || r === null || !c) return bad('place or colour'); const o: Obj = { k, x, y, r, c };
    if (k === 'stamp') { if (typeof l.s !== 'string' || !/^[a-z]{2,16}$/.test(l.s)) return bad('piece'); o.s = l.s; if (l.ground !== undefined) { const g = tone(l.ground); if (!g) return bad('colour'); o.ground = g; } return opt(o, 'rot', l.rot, -45, 45) ? o : bad('turn'); }
    if (!opt(o, 'n', l.n, 6, 60) || !opt(o, k === 'burst' ? 'deep' : 'a', l[k === 'burst' ? 'deep' : 'a'], 0, 1)) return bad('points'); return o;
  }
  return bad('not a layer this renderer draws');
}

/** The rules a whole sheet must meet (the same ones the hand-made recipes are tested against). */
function sheetRules(layers: Obj[], sheet: { w: number; h: number }, wide: boolean, why: string[]) {
  const tag = wide ? 'wide' : 'feed';
  if (!layers.some((l) => l.k === 'photo')) why.push(`${tag}: no photo`);
  const texts = layers.filter((l) => l.k === 'text');
  for (const role of ['headline', 'salon', 'cta']) if (texts.filter((t) => t.role === role).length !== 1) why.push(`${tag}: "${role}" must appear exactly once`);
  if (texts.filter((t) => t.role === 'link').length > 1) why.push(`${tag}: the link appears more than once`);
  const top = wide ? (sheet.h - (sheet.w * 9) / 16) / 2 : 40; const bottom = wide ? sheet.h - top : sheet.h - 36;
  for (const t of texts) {
    if ((t.max as number) < (wide ? 18 : 20)) why.push(`${tag}: ${String(t.role)} is too small to read on a phone`);
    if (t.role === 'headline' && (t.max as number) < (wide ? 40 : 50)) why.push(`${tag}: the headline is not the largest thing said`);
    if (Math.abs(Number(t.rot ?? 0)) > 45) continue; // set sideways: its box is measured before the turn
    const x = t.x as number; const y = t.y as number;
    if (x < 40 || x + (t.w as number) > sheet.w - 40 || y < top || y + (t.h as number) > bottom) why.push(`${tag}: ${String(t.role)} leaves the safe area`);
  }
}

export interface CheckedRecipe { key: string; name: { vi: string; en: string }; photos: [number, number]; layers: Obj[]; seal: [number, number]; wide: Obj[]; sealWide: [number, number]; event?: boolean }

/**
 * A recipe that came as data: the cleaned recipe when it may be drawn, or why
 * not. `taken` are keys already in use. Nothing of the input is kept that was
 * not rebuilt here.
 */
export function checkRecipe(raw: unknown, taken: ReadonlySet<string> = new Set()): { ok: true; recipe: CheckedRecipe } | { ok: false; why: string[] } {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Obj; const why: string[] = [];
  const key = typeof r.key === 'string' && /^[a-z][a-z0-9-]{2,30}$/.test(r.key) ? r.key : '';
  if (!key) why.push('key must be a short lower-case slug'); else if (taken.has(key)) why.push(`key "${key}" is taken`);
  const nm = (r.name && typeof r.name === 'object' ? r.name : {}) as Obj;
  const clean = (v: unknown) => String(typeof v === 'string' ? v : '').replace(/[^\p{L}\p{N} ,\-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 32);
  const name = { vi: clean(nm.vi), en: clean(nm.en) };
  if (!name.vi || !name.en) why.push('a name in Vietnamese and in English');
  const ph = Array.isArray(r.photos) ? r.photos : [];
  const lo = num(ph[0], 1, 4); const hi = num(ph[1], 1, 4);
  if (lo === null || hi === null || !Number.isInteger(lo) || !Number.isInteger(hi) || lo > hi) { why.push('photos must be [min, max] between 1 and 4'); return { ok: false, why }; }
  const sheetOf = (list: unknown, sheet: { w: number; h: number }, wide: boolean): Obj[] => {
    const arr = Array.isArray(list) ? list : [];
    if (!arr.length || arr.length > MAX_LAYERS) { why.push(`${wide ? 'wide' : 'feed'}: between 1 and ${MAX_LAYERS} layers`); return []; }
    const out = arr.map((l) => layerOf(l, sheet, hi, why)).filter((l): l is Obj => !!l);
    if (out.length === arr.length) sheetRules(out, sheet, wide, why);
    return out;
  };
  const layers = sheetOf(r.layers, SHEET, false); const wide = sheetOf(r.wide, WIDE_SHEET, true);
  const spot = (v: unknown, wideSheet: boolean): [number, number] | null => {
    const a = Array.isArray(v) ? v : []; const x = num(a[0], 0.08, 0.93); const y = num(a[1], wideSheet ? 0.22 : 0.08, wideSheet ? 0.78 : 0.93);
    return x === null || y === null ? null : [x, y];
  };
  const seal = spot(r.seal, false); const sealWide = spot(r.sealWide, true);
  if (!seal || !sealWide) why.push('a place for the occasion seal on both sheets');
  if (why.length || !seal || !sealWide) return { ok: false, why };
  return { ok: true, recipe: { key, name, photos: [lo, hi], layers, seal, wide, sealWide, ...(r.event === true ? { event: true } : {}) } };
}
