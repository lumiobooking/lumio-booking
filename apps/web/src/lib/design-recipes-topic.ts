/**
 * rt740/rt741 — TEMPLATES BY EVENT, SUBJECT AND TRADE, made the way a designer makes them at a table.
 *
 * Twenty purposes — ten days of the year and ten subjects of the month's route — three sheets each, in the hand of each
 * of eleven trades. The first version (rt740) said the right things but looked stamped out: flat icons, small even type,
 * a photo above and a line below every time (the CEO, 30/12/2026: "phải như 1 design chuyên nghiệp làm thủ công và sáng
 * tạo, có nhiều điểm nhấn chứ đừng như AI tạo đại trà"). So each sheet here is built on four rules:
 *   1. one big gesture — a page of paper torn across the photo, a shape cut out of coloured card, a word a hand high;
 *   2. the words are a lock-up: one word shouts, the others are set around it in a second face;
 *   3. things overlap and nothing is square — scissor edges, tape, prints laid over prints;
 *   4. small finds for the eye — a pen ring round the detail, a rubber stamp, a linocut leaf creeping over the edge.
 *
 * Only the post's own words are drawn, and on an event's sheet the day's greeting. No price, promise, number, date or
 * star rating is ever printed. Feed type stays inside x 130–950 (rt627).
 */
import type { Face, Layer, Recipe, Role, Tone } from './design-recipe';
import type { PenShape } from './design-hand';

export type TradeSlug = 'nail' | 'lash' | 'hair' | 'spa' | 'massage' | 'dental' | 'rest' | 'fast' | 'cafe' | 'home' | 'serv';
interface Kit { /** the shouting word */ h: Face; /** the words around it */ a: Face; /** pen notes */ n: Face; art: [string, string, string]; /** the shape cut out of card for this trade, and its proportion (w/h) */ cut: string; cutR: number; bg: Tone; deep: Tone; warm: Tone; pop: Tone; flip: boolean; tint: 0 | 1 | 2 }
export const KITS: Record<TradeSlug, Kit> = {
  nail: { h: 'grand', a: 'brush', n: 'hand', art: ['polish', 'nail', 'polish'], cut: 'nail', cutR: 0.78, bg: '#F6E4DF', deep: '#4A1B2C', warm: '#E7A294', pop: '#D8432F', flip: false, tint: 0 },
  lash: { h: 'fineItalic', a: 'brush', n: 'hand', art: ['lash', 'lash', 'comb'], cut: 'round', cutR: 1.12, bg: '#F0E6DB', deep: '#2F211D', warm: '#D3A98B', pop: '#8C2F3A', flip: true, tint: 1 },
  hair: { h: 'sign', a: 'softItalic', n: 'marker', art: ['shears', 'comb', 'comb'], cut: 'petals', cutR: 1, bg: '#EDE6D6', deep: '#1F2430', warm: '#E08B4F', pop: '#D9482B', flip: false, tint: 2 },
  spa: { h: 'fine', a: 'brush', n: 'hand', art: ['sprig', 'stones', 'candle'], cut: 'drop', cutR: 0.8, bg: '#E9ECDD', deep: '#27392C', warm: '#C7AE7C', pop: '#B8623C', flip: true, tint: 1 },
  massage: { h: 'soft', a: 'fineItalic', n: 'hand', art: ['stones', 'towel', 'drop'], cut: 'arch', cutR: 0.86, bg: '#ECDFCD', deep: '#38271C', warm: '#C58F5C', pop: '#9C4A2B', flip: false, tint: 2 },
  dental: { h: 'bodyBold', a: 'softItalic', n: 'hand', art: ['tooth', 'brush', 'tooth'], cut: 'tooth', cutR: 0.92, bg: '#DFEDEF', deep: '#0F3A4B', warm: '#7CC4C6', pop: '#F2704E', flip: true, tint: 0 },
  rest: { h: 'sign', a: 'brush', n: 'marker', art: ['bowl', 'chopsticks', 'chili'], cut: 'round', cutR: 1, bg: '#F4E1BF', deep: '#3A130E', warm: '#E79A2E', pop: '#C9301E', flip: false, tint: 0 },
  fast: { h: 'display', a: 'marker', n: 'marker', art: ['burger', 'fries', 'glass'], cut: 'torn', cutR: 1, bg: '#FFE2A0', deep: '#2A150C', warm: '#F4AE1D', pop: '#D8321C', flip: true, tint: 2 },
  cafe: { h: 'swash', a: 'hand', n: 'hand', art: ['cup', 'bean', 'glass'], cut: 'bean', cutR: 1, bg: '#ECDCC2', deep: '#2F2118', warm: '#CF8547', pop: '#B5472A', flip: false, tint: 1 },
  home: { h: 'grand', a: 'fineItalic', n: 'hand', art: ['house', 'key', 'mapspot'], cut: 'house', cutR: 1.04, bg: '#E8E3D6', deep: '#1A2C3B', warm: '#C89A48', pop: '#B4532F', flip: true, tint: 0 },
  serv: { h: 'display', a: 'softItalic', n: 'marker', art: ['wrench', 'gear', 'hand'], cut: 'round', cutR: 1, bg: '#E3E6E4', deep: '#1D2B33', warm: '#F0A02B', pop: '#D94F2A', flip: false, tint: 2 },
};

/** an event's inks: dark, strong, paper, metal, and a second strong one */
interface Ink { d: Tone; p: Tone; l: Tone; g: Tone; q: Tone }
const C = (d: Tone, p: Tone, l: Tone, g: Tone, q: Tone): Ink => ({ d, p, l, g, q });
export const INKS: Record<string, [Ink, Ink, Ink]> = {
  christmas: [C('#12382A', '#B51F2C', '#F7EEDC', '#D8A94A', '#2F6B4F'), C('#5E0F1C', '#1D4B38', '#F6EBD9', '#DBAE57', '#B3202F'), C('#1B2C3B', '#C02A2F', '#EFEBDD', '#D9AA4C', '#2F6B4F')],
  newyear: [C('#10172C', '#D9502F', '#F5EAD0', '#E7B94F', '#2F5D8C'), C('#2A1530', '#D0683C', '#F6E9DA', '#E9BC72', '#7E3F6B'), C('#0D2B2E', '#E0632F', '#F1ECD8', '#E9BD55', '#1F6E70')],
  tet: [C('#9A0F1B', '#D4242A', '#FBEBCB', '#F0B63C', '#E8879A'), C('#740C15', '#C40F27', '#FAE8C6', '#F2BE4B', '#EE9AA6'), C('#AA1F18', '#E0432A', '#FCEED0', '#F1B738', '#F0A08C')],
  valentine: [C('#7F1836', '#D83A5C', '#FBE6E3', '#F2A89B', '#F6C945'), C('#541430', '#C13B5B', '#F8E3DD', '#E8AE8F', '#7A2E4E'), C('#A02343', '#EE5F73', '#FDE8E0', '#F7B9A3', '#F4B63F')],
  flowers: [C('#5F2142', '#D1567F', '#FAE9E6', '#7E9E68', '#F0A24B'), C('#374529', '#C66A80', '#F4ECDC', '#88A069', '#E3A857'), C('#6E3024', '#E27B5D', '#FCEDDD', '#7F9C5C', '#EFB547')],
  easter: [C('#3F6240', '#EE98AB', '#FBF4DF', '#F1C34E', '#7FB2C9'), C('#4B4F86', '#F2A877', '#F8F1E4', '#F1CB63', '#8FBFA6'), C('#235F60', '#F5977C', '#FBF3DE', '#F3C148', '#E9A8BE')],
  halloween: [C('#17111B', '#E4661A', '#F8E4C6', '#F39A3E', '#6A3D8A'), C('#22122A', '#C45322', '#F4E2CC', '#E99A4C', '#5E7A3A'), C('#121519', '#F2801B', '#FBE8CB', '#F9A63F', '#4F7F78')],
  harvest: [C('#502211', '#BD5B21', '#F7E8CB', '#DB982F', '#6E7A3A'), C('#3D2D18', '#AE7330', '#F3E7CF', '#DAA64F', '#8A4B2A'), C('#5F2216', '#CC5024', '#FBEACD', '#E59F31', '#5F6E37')],
  moonfest: [C('#18234A', '#C9422A', '#FBE8C2', '#EFB545', '#3F7C86'), C('#46122B', '#CB4227', '#F9E4C2', '#EEB650', '#2F6A64'), C('#0F383D', '#D04425', '#FBEBC9', '#F2B941', '#7C2F55')],
  friday: [C('#111111', '#FFD21F', '#F4F0E6', '#FFD21F', '#E5311D'), C('#171415', '#F4B98A', '#F7EFE4', '#F4B98A', '#C8342A'), C('#0E1216', '#FF4E2A', '#F5F1E8', '#FFC02E', '#FFC02E')],
};

// ------------------------------------------------------------------ the pieces on the table
type POpt = Partial<{ rot: number; r: number; shadow: boolean; border: number; borderC: Tone; shape: 'rect' | 'round' | 'arch' | 'circle' | 'pill'; i: number; zoom: number; polaroid: boolean; dim: number; cut: number; torn: number; edge: number; duo: [Tone, Tone] }>;
const ph = (x: number, y: number, w: number, h: number, o: POpt = {}): Layer => ({ k: 'photo', x, y, w, h, ...o });
const FULL = ph(0, 0, 1080, 1350);
const bar = (c: Tone, x: number, y: number, w: number, h: number, o: Partial<{ r: number; rot: number; a: number; stroke: number; shadow: boolean; cut: number; torn: number }> = {}): Layer => ({ k: 'rect', c, x, y, w, h, ...o });
const art = (s: string, x: number, y: number, w: number, h: number, c: Tone, c2: Tone = c, c3: Tone = 'cream', o: Partial<{ rot: number; flip: boolean; shadow: boolean }> = {}): Layer => ({ k: 'art', s, x, y, w, h, c, c2, c3, ink: true, ...o });
const pen = (shape: PenShape, x: number, y: number, w: number, h: number, c: Tone, t = 9, o: Partial<{ rot: number; flip: boolean }> = {}): Layer => ({ k: 'pen', shape, x, y, w, h, c, t, ...o });
const tape = (x: number, y: number, w: number, rot: number, c?: Tone): Layer => ({ k: 'tape', x, y, w, rot, hand: true, ...(c ? { c } : {}) });
const page = (c: Tone, o: { fold?: boolean; crumple?: boolean } = {}): Layer[] => [{ k: 'fill', c }, { k: 'paper', kind: 'fibre' }, ...(o.crumple ? [{ k: 'paper', kind: 'crumple' } as Layer] : []), ...(o.fold ? [{ k: 'paper', kind: 'fold' } as Layer] : [])];
const SCAN: Layer = { k: 'scan' };
const stamp = (t: Kit, x: number, y: number, r: number, c: Tone, o: Partial<{ rot: number; ground: Tone; s: string }> = {}): Layer => ({ k: 'stamp', x, y, r, c, s: o.s ?? t.art[0], rot: o.rot ?? -12, ...(o.ground ? { ground: o.ground } : {}) });

type TextOpt = Partial<Omit<Extract<Layer, { k: 'text' }>, 'k' | 'role' | 'face' | 'c' | 'x' | 'y' | 'w' | 'h' | 'max'>>;
const say = (role: Role, face: Face, c: Tone, x: number, y: number, w: number, h: number, max: number, o: TextOpt = {}): Layer => ({ k: 'text', role, face, c, x, y, w, h, max, ...o });
type LockOpt = { c2?: Tone; off?: Tone; mark?: 'under' | 'ring' | 'swipe'; markC?: Tone; worn?: boolean; small?: number; face?: Face; face2?: Face; rot?: number; align?: 'left' | 'center' | 'right'; valign?: 'top' | 'middle' | 'bottom'; caps?: boolean };
/** the brush runs small for its size, the marker large: the second face is set so they look alike */
export const SMALL: Partial<Record<Face, number>> = { brush: 0.86, fineItalic: 0.62, softItalic: 0.5, hand: 0.54, marker: 0.46, fine: 0.6 };
/** the headline as a lock-up */
const lock = (t: Kit, c: Tone, x: number, y: number, w: number, h: number, max: number, o: LockOpt = {}): Layer => {
  const f2 = o.face2 ?? t.a; const face = o.face ?? t.h; const thin = face === 'fine' || face === 'fineItalic'; // a hairline cut must not lose ink
  return say('headline', face, c, x, y, w, h, max, { lines: 4, align: o.align ?? 'left', valign: o.valign ?? 'middle', ...(o.rot ? { rot: o.rot } : {}), lock: { face2: f2, c2: o.c2 ?? c, small: o.small ?? SMALL[f2] ?? 0.42, worn: thin ? false : o.worn ?? true, ...(o.off && !thin ? { off: o.off } : {}), ...(o.mark ? { mark: o.mark } : {}), ...(o.markC ? { markC: o.markC } : {}), ...(o.caps !== undefined ? { caps: o.caps } : {}) } });
};
const shop = (c: Tone, x: number, y: number, w: number, o: TextOpt = {}): Layer => (w < 600 && !o.lines ? say('salon', 'mono', c, x, y - 10, w, 60, 27, { lines: 2, cas: 'upper', track: w < 450 ? 0.06 : 0.1, valign: 'middle', lh: 1.2, ...o }) : say('salon', 'mono', c, x, y, w, 40, 28, { lines: 1, cas: 'upper', track: 0.1, ...o }));
/** the shop's name on a scrap of paper, taped or stuck down */
const tag = (x: number, y: number, w: number, c: Tone, ink: Tone, rot = -2): Layer[] => [bar(c, x, y, w, 72, { cut: 3, rot }), { ...shop(ink, Math.max(130, x + 24), y + 18, Math.min(950, x + w - 24) - Math.max(130, x + 24), { align: 'center', rot }) }];
/** the invitation, written by hand */
const note = (t: Kit, c: Tone, x: number, y: number, w: number, o: TextOpt = {}): Layer => say('cta', t.n, c, x, y, w, 62, t.n === 'marker' ? 44 : 50, { lines: 1, arrow: true, valign: 'middle', ...o });
/** …or on a strip of coloured paper */
const strip = (t: Kit, x: number, y: number, w: number, c: Tone, ink: Tone, rot = -1.5): Layer[] => [bar(c, x, y, w, 84, { cut: 5, rot }), say('cta', 'bodyBold', ink, x + 24, y + 16, w - 48, 54, 36, { lines: 1, align: 'center', valign: 'middle', arrow: true, rot })];
const mid = { align: 'center' } as const; const end = { align: 'right' } as const;
/** the photo under a window: a breath larger, for petals and points that reach past their box */
const under = (x: number, y: number, w: number, h: number): Layer => ph(x - 14, y - 14, w + 28, h + 28);

interface Sheet { vi: string; en: string; photos?: [number, number]; seal?: [number, number]; layers: Layer[]; /** the wide sheet: ground, ink, piece, its two inks, pen colour */ wide: [Tone, Tone, string, Tone, Tone, Tone] }
type Build = (t: Kit, e: Ink) => Sheet;
interface Purpose { key: string; vi: string; en: string; ink?: string; sheets: [Build, Build, Build] }

// ------------------------------------------------------------------ ten days of the year
/** on an event's sheet the greeting has the brush: the headline's small words take another face */
const say2 = (t: Kit, c: Tone, x: number, y: number, w: number, h: number, max: number, o: LockOpt = {}): Layer => lock(t, c, x, y, w, h, max, { face2: t.a === 'brush' ? 'softItalic' : t.a, ...o });
const EVENTS: Purpose[] = [
  { key: 'noel', vi: 'Giáng sinh', en: 'Christmas', ink: 'christmas', sheets: [
    (t, e) => ({ vi: 'giấy gói xé dở', en: 'torn wrapping', wide: [e.p, e.l, 'pine', e.d, e.q, e.g], layers: [
      ph(0, 0, 1080, 1010), art('pine', -120, 560, 560, 560, e.d, e.q, e.p, { rot: 24, shadow: true }), bar(e.p, -40, 820, 1160, 620, { torn: 4, rot: -3 }), pen('string', -10, 816, 1100, 60, e.l, 7), art('bow', 690, 700, 260, 250, e.d, e.g, e.l, { shadow: true, rot: -8 }),
      say2(t, e.l, 130, 960, 820, 260, 230, { c2: e.g, off: e.d }), note(t, e.l, 130, 1240, 470), shop(e.g, 620, 1254, 330, end), say('greeting', 'brush', e.l, 130, 850, 540, 104, 104, { lines: 1, rot: -3 }), SCAN,
    ] }),
    (t, e) => ({ vi: 'khung khắc gỗ quả châu', en: 'bauble window', wide: [e.d, e.l, 'bauble', e.p, e.g, e.g], layers: [
      under(200, 150, 780, 780), { k: 'window', shape: 'round', c: e.d, x: 200, y: 150, w: 780, h: 780 }, art('pine', -110, -80, 560, 560, e.q, e.g, e.p, { rot: 62 }), pen('string', 560, -60, 60, 160, e.g, 7), bar(e.g, 536, 104, 110, 58, { cut: 2 }), pen('ring', 176, 122, 830, 836, e.g, 9),
      art('bauble', 40, 700, 210, 280, e.p, e.g, e.l, { shadow: true, rot: 6 }), say('greeting', 'brush', e.g, 330, 930, 620, 110, 104, { lines: 1, rot: -4, ...end }), say2(t, e.l, 130, 1040, 820, 176, 170, { c2: e.g }), shop(e.g, 130, 1254, 400), note(t, e.l, 540, 1240, 410, end), SCAN,
    ] }),
    (t, e) => ({ vi: 'thiệp dán tay', en: 'pasted card', wide: [e.l, e.d, 'snow', e.p, e.p, e.p], layers: [
      ...page(e.l, { fold: true }), art('snow', 700, -90, 480, 480, e.g), ph(320, 90, 680, 760, { cut: 7, edge: 20, rot: 3 }), tape(660, 88, 230, 5, e.g),
      art('pine', -210, 330, 620, 620, e.d, e.q, e.p, { rot: -18 }), say('greeting', 'brush', e.d, 130, 850, 700, 112, 116, { lines: 1, rot: -3 }), say2(t, e.p, 130, 960, 820, 262, 230, { c2: e.d, off: e.g, mark: 'under', markC: e.d }), note(t, e.d, 130, 1238, 470), shop(e.d, 620, 1252, 330, end), stamp(t, 176, 190, 128, e.p), SCAN,
    ] }),
  ] },
  { key: 'nammoi', vi: 'Năm mới', en: 'New Year', ink: 'newyear', sheets: [
    (t, e) => ({ vi: 'pháo hoa bút lông', en: 'brush-pen fireworks', wide: [e.d, e.l, 'firework', e.g, e.l, e.g], layers: [
      FULL, { k: 'scrim', side: 'top', size: 480, a: 0.42 }, { k: 'scrim', side: 'bottom', size: 660, a: 0.9 }, pen('burst', 520, -70, 620, 620, e.g, 15), pen('burst', -90, 90, 400, 400, e.l, 9), pen('burst', 330, 40, 200, 200, e.p, 7),
      say('greet', 'brush', e.l, 130, 800, 420, 96, 104, { lines: 1, rot: -5 }), say('event', 'sign', e.g, 130, 868, 820, 190, 220, { lines: 1, cas: 'upper' }), say2(t, e.l, 130, 1060, 820, 150, 120, { c2: e.l }), shop(e.g, 130, 1254, 400), note(t, e.g, 540, 1240, 410, end), SCAN,
    ] }),
    (t, e) => ({ vi: 'giấy màu bắn tung', en: 'paper confetti', wide: [e.l, e.d, 'clock', e.d, e.p, e.p], layers: [
      ...page(e.l), { k: 'rays', x: 540, y: 520, r: 1100, n: 14, c: e.g, a: 0.55 }, ph(170, 100, 740, 760, { cut: 3, edge: 22, rot: -4 }), ...([[90, 110, 70, 26, e.p], [880, 90, 54, 60, e.q], [960, 420, 40, 90, e.p], [60, 520, 60, 44, e.q], [930, 800, 80, 34, e.g], [110, 860, 46, 70, e.p], [440, 70, 64, 30, e.q]] as [number, number, number, number, Tone][]).map(([x, y, w, h, c], i): Layer => bar(c, x, y, w, h, { cut: i + 2, rot: (i * 5) % 11 })),
      art('clock', 770, 650, 250, 250, e.d, e.p, e.l, { shadow: true, rot: 8 }), say('greeting', 'brush', e.p, 130, 902, 700, 112, 112, { lines: 1, rot: -3 }), say2(t, e.d, 130, 1010, 820, 210, 190, { c2: e.p, off: e.g }), shop(e.d, 130, 1256, 400), note(t, e.d, 540, 1240, 410, end), SCAN,
    ] }),
    (t, e) => ({ vi: 'áp phích chữ gỗ', en: 'wood-type poster', wide: [e.p, e.l, 'firework', e.l, e.g, e.l], layers: [
      ...page(e.p, { fold: true }), ph(110, 330, 860, 620, { torn: 5, edge: 12, rot: 2 }), say('event', 'sign', e.l, 130, 120, 820, 210, 300, { lines: 1, cas: 'upper', ...mid, valign: 'middle' }), say('greet', 'brush', e.g, 130, 42, 420, 106, 118, { lines: 1, rot: -4 }), art('firework', 690, 780, 380, 380, e.g, e.l), 
      say2(t, e.l, 130, 990, 700, 220, 190, { c2: e.g }), shop(e.l, 130, 1254, 400), note(t, e.g, 540, 1240, 410, end), stamp(t, 170, 900, 108, e.d, { ground: e.l, rot: -10 }), SCAN,
    ] }),
  ] },
  { key: 'tet', vi: 'Tết', en: 'Lunar New Year', ink: 'tet', sheets: [
    (t, e) => ({ vi: 'phong bao đỏ mở nắp', en: 'opened red envelope', wide: [e.p, e.l, 'lixi', e.d, e.g, e.g], layers: [
      ...page(e.l), art('blossom', 640, -60, 560, 560, e.q, e.p, '#5A3A22'), ph(150, 60, 760, 840, { cut: 5, edge: 20, rot: -3 }), bar(e.d, -30, 760, 1140, 660, { cut: 6, rot: 1.5 }), bar(e.p, -30, 860, 1140, 560, { cut: 8, rot: -2 }),       { k: 'burst', x: 850, y: 850, r: 128, n: 22, c: e.g, deep: 0.08 }, art('blossom', 776, 776, 150, 150, e.d, e.g, e.d), say('greeting', 'brush', e.g, 130, 880, 580, 106, 100, { lines: 1, rot: -3 }), say2(t, e.l, 130, 984, 820, 220, 200, { c2: e.g, off: e.d }), shop(e.g, 130, 1256, 400), note(t, e.l, 540, 1240, 410, end), SCAN,
    ] }),
    (t, e) => ({ vi: 'tranh khắc cành đào', en: 'blossom woodcut', wide: [e.l, e.d, 'blossom', e.p, e.g, e.p], layers: [
      ...page(e.l, { fold: true }), { k: 'dot', x: 330, y: 330, r: 300, c: e.g }, ph(270, 220, 720, 720, { cut: 4, edge: 0, rot: 2 }), art('blossom', -300, 330, 740, 740, e.p, e.g, '#4A2A18', { rot: -14 }), art('blossom', 740, 210, 400, 400, e.q, e.p, '#4A2A18', { rot: 92 }),
      say('greeting', 'brush', e.d, 130, 60, 820, 150, 140, { lines: 1, rot: -3 }), say2(t, e.p, 330, 970, 620, 250, 200, { c2: e.d, align: 'right' }), shop(e.d, 130, 1256, 400), note(t, e.p, 540, 1240, 410, end), stamp(t, 200, 1130, 104, e.p, { rot: 8 }), SCAN,
    ] }),
    (t, e) => ({ vi: 'đèn lồng cắt giấy', en: 'cut-paper lanterns', wide: [e.d, e.l, 'lantern', e.p, e.g, e.g], layers: [
      under(130, 90, 820, 790), { k: 'window', shape: 'petals', c: e.p, x: 130, y: 90, w: 820, h: 790 }, art('lantern', -60, -40, 330, 470, e.g, e.d, e.d, { shadow: true, rot: -5 }), art('lantern', 830, 40, 260, 380, e.d, e.g, e.g, { shadow: true, rot: 6 }), pen('string', -20, 18, 1120, 70, e.g, 6),
      say('greeting', 'sign', e.g, 130, 906, 820, 110, 110, { lines: 1, cas: 'upper', ...mid }), say2(t, e.l, 130, 1022, 820, 196, 180, { c2: e.g, off: e.d, align: 'center' }), shop(e.l, 130, 1256, 400), note(t, e.g, 540, 1240, 410, end), SCAN,
    ] }),
  ] },
  { key: 'valentine', vi: 'Valentine', en: 'Valentine', ink: 'valentine', sheets: [
    (t, e) => ({ vi: 'trái tim cắt trên bìa', en: 'heart cut from card', wide: [e.p, e.l, 'heart', e.d, e.d, e.l], layers: [
      under(100, 60, 880, 880), { k: 'window', shape: 'heart', c: e.p, x: 100, y: 60, w: 880, h: 880 }, pen('dash', 60, 60, 300, 60, e.l, 9, { rot: -35 }), pen('spark', 850, 60, 150, 150, e.l, 12, { rot: 40 }), art('heart', 60, 830, 150, 150, e.d, e.d, e.l, { rot: -18, shadow: true }),
      say('greeting', 'brush', e.l, 250, 850, 700, 120, 118, { lines: 1, rot: -4, ...end }), say2(t, e.l, 130, 970, 820, 250, 210, { c2: e.g, off: e.d }), shop(e.l, 130, 1256, 400), note(t, e.l, 540, 1240, 410, end), SCAN,
    ] }),
    (t, e) => ({ vi: 'thư tình xé mép', en: 'torn love letter', wide: [e.l, e.d, 'letter', e.p, e.d, e.p], layers: [
      { k: 'fill', c: e.d }, ph(0, 0, 1080, 1100), pen('heart', 560, 60, 460, 420, e.p, 17, { rot: 8 }), pen('heart', 50, 610, 170, 150, e.l, 12, { rot: -16 }), bar(e.l, 40, 800, 1000, 620, { torn: 6, rot: -2 }), tape(540, 808, 260, 3, e.g),
      say('greeting', 'brush', e.p, 130, 846, 700, 110, 108, { lines: 1, rot: -3 }), say2(t, e.d, 130, 954, 800, 260, 210, { c2: e.p, mark: 'under', markC: e.p }), shop(e.d, 130, 1256, 400), note(t, e.p, 540, 1240, 410, end), stamp(t, 900, 850, 96, e.p, { rot: 14 }), SCAN,
    ] }),
    (t, e) => ({ vi: 'hai tấm ảnh kẹp nhau', en: 'a pair of prints', photos: [1, 2], wide: [e.d, e.l, 'bow', e.p, e.g, e.g], layers: [
      { k: 'plaid', c: e.l, c2: e.p, x: 0, y: 0, w: 1080, h: 1350 }, { k: 'paper', kind: 'fibre' }, ph(60, 80, 600, 700, { i: 0, cut: 3, edge: 24, rot: -6 }), ph(440, 330, 580, 640, { i: 1, zoom: 1.35, cut: 6, edge: 24, rot: 5 }), tape(330, 82, 220, -9, e.g), art('heart', 40, 690, 230, 230, e.p, e.p, e.l, { rot: -12, shadow: true }), pen('spark', 900, 210, 130, 130, e.d, 11, { rot: 30 }),
      bar(e.d, -40, 900, 1160, 520, { torn: 3, rot: 2 }), say('greeting', 'brush', e.g, 130, 936, 640, 112, 110, { lines: 1, rot: 2 }), say2(t, e.l, 130, 1040, 820, 192, 180, { c2: e.g }), shop(e.g, 130, 1258, 400), note(t, e.l, 540, 1242, 410, end), SCAN,
    ] }),
  ] },
  { key: 'phunu', vi: 'Ngày của phụ nữ', en: 'Women and mothers', ink: 'flowers', sheets: [
    (t, e) => ({ vi: 'bó hoa in lụa', en: 'printed bouquet', wide: [e.d, e.l, 'bouquet', e.p, e.g, e.q], layers: [
      ph(0, 0, 1080, 1080), bar(e.d, -40, 960, 1160, 460, { torn: 7, rot: -2 }), art('bouquet', 540, 420, 620, 700, e.p, e.g, e.l, { shadow: true, rot: 10 }), art('tulips', -90, 700, 330, 380, e.q, e.g, e.p, { shadow: true, rot: -14 }),
      say('greeting', 'brush', e.q, 130, 966, 480, 92, 92, { lines: 1, rot: -3 }), say2(t, e.l, 130, 1056, 560, 184, 170, { c2: e.q }), shop(e.l, 130, 1258, 380), note(t, e.q, 520, 1242, 430, end), SCAN,
    ] }),
    (t, e) => ({ vi: 'trang ép hoa khô', en: 'pressed-flower page', wide: [e.l, e.d, 'tulips', e.p, e.g, e.p], layers: [
      ...page(e.l, { fold: true }), ph(350, 190, 630, 740, { torn: 4, edge: 16, rot: 2 }), art('tulips', -40, 300, 490, 620, e.p, e.g, e.q, { rot: -8 }), tape(230, 800, 200, 10, e.q), tape(680, 192, 210, -4, e.p),
      say('greeting', 'brush', e.p, 130, 50, 820, 130, 132, { lines: 1, rot: -3 }), say2(t, e.d, 130, 950, 820, 260, 210, { c2: e.p, mark: 'under', markC: e.q }), shop(e.d, 130, 1256, 400), note(t, e.d, 540, 1240, 410, end), SCAN,
    ] }),
    (t, e) => ({ vi: 'bông hoa cắt trên bìa', en: 'flower cut from card', wide: [e.p, e.l, 'wreath', e.d, e.l, e.l], layers: [
      under(110, 20, 860, 860), { k: 'window', shape: 'petals', c: e.p, x: 110, y: 20, w: 860, h: 860 }, art('tulips', -90, 650, 300, 370, e.d, e.g, e.l, { rot: -12, flip: true }), art('tulips', 850, 660, 300, 360, e.q, e.d, e.l, { rot: 12, shadow: true }), pen('spark', 40, 50, 140, 140, e.l, 12, { rot: -35 }),
      say('greeting', 'brush', e.l, 200, 896, 640, 112, 112, { lines: 1, rot: -3 }), say2(t, e.l, 130, 1006, 820, 214, 190, { c2: e.l, off: e.d }), shop(e.l, 130, 1256, 400), note(t, e.l, 540, 1240, 410, end), SCAN,
    ] }),
  ] },
  { key: 'phucsinh', vi: 'Phục sinh', en: 'Easter', ink: 'easter', sheets: [
    (t, e) => ({ vi: 'quả trứng cắt trên bìa', en: 'egg cut from card', wide: [e.p, e.d, 'egg', e.g, e.d, e.l], layers: [
      under(200, 10, 730, 870), { k: 'window', shape: 'egg', c: e.p, x: 200, y: 10, w: 730, h: 870 }, pen('squiggle', 40, 120, 170, 46, e.l, 12, { rot: -60 }), art('egg', -50, 690, 280, 350, e.g, e.d, e.l, { rot: -16, shadow: true }), art('tulips', 830, 660, 300, 370, e.q, e.d, e.l, { rot: 10, shadow: true }),
      say('greeting', 'brush', e.l, 250, 876, 560, 112, 112, { lines: 1, rot: -3 }), say2(t, e.d, 130, 986, 720, 240, 210, { c2: e.d }), shop(e.d, 130, 1256, 400), note(t, e.d, 540, 1240, 410, end), SCAN,
    ] }),
    (t, e) => ({ vi: 'trứng giấy rải bàn', en: 'paper eggs on a table', wide: [e.l, e.d, 'egg', e.p, e.g, e.p], layers: [
      ...page(e.l), art('egg', -110, -70, 420, 520, e.q, e.l, e.d, { rot: -20, shadow: true }), art('egg', 780, 620, 420, 520, e.p, e.g, e.l, { rot: 18, shadow: true }), ph(180, 90, 740, 770, { cut: 6, edge: 22, rot: -3 }), art('egg', 40, 700, 250, 310, e.g, e.d, e.l, { rot: 14, shadow: true }), tape(560, 112, 220, 4, e.q),
      say('greeting', 'brush', e.d, 310, 890, 520, 108, 104, { lines: 1, rot: -3 }), say2(t, e.d, 130, 994, 680, 232, 190, { c2: e.d, mark: 'under', markC: e.p }), shop(e.d, 130, 1256, 400), note(t, e.d, 540, 1240, 410, end), SCAN,
    ] }),
    (t, e) => ({ vi: 'tai thỏ dán lên ảnh', en: 'ears on the print', wide: [e.d, e.l, 'ears', e.l, e.p, e.g], layers: [
      ...page(e.d), art('ears', 270, -30, 560, 470, e.l, e.p, e.l, { shadow: true, rot: 4 }), ph(120, 280, 840, 610, { cut: 4, edge: 24, rot: -2 }), art('egg', 840, 790, 200, 250, e.g, e.p, e.l, { rot: 16, shadow: true }), pen('spark', 60, 200, 150, 150, e.g, 12, { rot: -30 }),
      say('greeting', 'brush', e.g, 130, 930, 640, 116, 112, { lines: 1, rot: -4 }), say2(t, e.l, 130, 1034, 780, 186, 170, { c2: e.p }), shop(e.l, 130, 1256, 400), note(t, e.g, 540, 1240, 410, end), SCAN,
    ] }),
  ] },
  { key: 'halloween', vi: 'Halloween', en: 'Halloween', ink: 'halloween', sheets: [
    (t, e) => ({ vi: 'quả bí khoét mặt', en: 'carved pumpkin window', wide: [e.p, e.d, 'pumpkin', e.d, e.d, e.d], layers: [
      under(90, 0, 900, 900), { k: 'window', shape: 'pumpkin', c: e.d, x: 90, y: 0, w: 900, h: 900, kind: 'crumple' }, art('bat', -40, 90, 380, 270, e.p), art('bat', 820, 40, 280, 200, e.g, e.g, e.l, { rot: 14 }), pen('ring', 60, 140, 960, 740, e.p, 10),
      say('greeting', 'brush', e.g, 130, 880, 700, 118, 118, { lines: 1, rot: -4 }), say2(t, e.p, 130, 1000, 820, 220, 200, { c2: e.l }), shop(e.l, 130, 1256, 400), note(t, e.g, 540, 1240, 410, end), SCAN,
    ] }),
    (t, e) => ({ vi: 'hàm răng giấy đen', en: 'black paper teeth', wide: [e.d, e.l, 'bat', e.p, e.p, e.p], layers: [
      FULL, ...[0, 1, 2, 3, 4, 5].map((i): Layer => bar(e.d, -70 + i * 200, [-190, -140, -210, -160, -200, -130][i], 240, 260, { torn: i + 1, rot: [4, -3, 6, -5, 3, -4][i] })), art('web', 690, -10, 420, 420, e.l, e.l, e.l, { rot: 90 }), bar(e.d, -40, 880, 1160, 540, { torn: 8, rot: 2 }), art('pumpkin', 760, 700, 340, 320, e.p, e.d, e.l, { shadow: true, rot: 8 }),
      say('greeting', 'marker', e.p, 130, 900, 560, 100, 86, { lines: 1, rot: -3 }), say2(t, e.l, 130, 1000, 800, 220, 200, { c2: e.g, off: e.p }), shop(e.g, 130, 1256, 400), note(t, e.p, 540, 1240, 410, end), SCAN,
    ] }),
    (t, e) => ({ vi: 'trăng máu và dơi', en: 'blood moon', wide: [e.g, e.d, 'bat', e.d, e.d, e.d], layers: [
      ...page(e.p, { crumple: true }), { k: 'dot', x: 600, y: 480, r: 440, c: e.g }, ph(210, 110, 780, 740, { torn: 4, edge: 10, rot: -3 }), art('bat', -160, 0, 600, 420, e.d, e.d, e.l, { rot: -10, shadow: true }), art('bat', 700, 690, 420, 300, e.d, e.d, e.l, { rot: 16, shadow: true }), 
      say('greeting', 'brush', e.l, 130, 880, 620, 124, 118, { lines: 1, rot: -4 }), say2(t, e.d, 130, 990, 820, 230, 210, { c2: e.l }), shop(e.d, 130, 1256, 400), note(t, e.d, 540, 1240, 410, end), SCAN,
    ] }),
  ] },
  { key: 'taon', vi: 'Lễ tạ ơn', en: 'Thanksgiving', ink: 'harvest', sheets: [
    (t, e) => ({ vi: 'lá thu rơi trên ảnh', en: 'leaves over the print', wide: [e.l, e.d, 'oak', e.p, e.d, e.p], layers: [
      ...page(e.l), ph(150, 80, 800, 790, { cut: 8, edge: 22, rot: 3 }), art('oak', -130, -60, 520, 520, e.p, e.d, e.l, { rot: -34, shadow: true }), art('oak', 760, 560, 440, 440, e.g, e.d, e.l, { rot: 150, shadow: true }), art('oak', -60, 760, 280, 280, e.q, e.l, e.l, { rot: 30, shadow: true }), 
      say('greeting', 'brush', e.p, 230, 890, 640, 110, 110, { lines: 1, rot: -3 }), say2(t, e.d, 130, 996, 820, 232, 210, { c2: e.p, off: e.g }), shop(e.d, 130, 1256, 400), note(t, e.d, 540, 1240, 410, end), SCAN,
    ] }),
    (t, e) => ({ vi: 'khăn bàn và nhãn mứt', en: 'tablecloth and label', wide: [e.p, e.l, 'wheat', e.g, e.d, e.g], layers: [
      { k: 'plaid', c: e.l, c2: e.p, x: 0, y: 0, w: 1080, h: 1350 }, { k: 'paper', kind: 'fold' }, ph(70, 60, 940, 830, { cut: 5, edge: 24, rot: -2 }), art('wheat', 800, 560, 260, 520, e.g, e.d, e.l, { rot: 18, shadow: true }), art('wheat', 690, 640, 220, 440, e.d, e.g, e.l, { rot: 2, shadow: true }), bar(e.d, 60, 796, 800, 424, { cut: 9, rot: -2 }),
      say('greeting', 'brush', e.g, 130, 826, 640, 104, 100, { lines: 1, rot: -2 }), say2(t, e.l, 130, 930, 660, 190, 180, { c2: e.g, rot: -2 }), shop(e.g, 130, 1140, 420, { rot: -2 }), ...strip(t, 560, 1204, 410, e.g, e.d, 2), SCAN,
    ] }),
    (t, e) => ({ vi: 'quả bí cắt trên bìa', en: 'pumpkin cut from card', wide: [e.g, e.d, 'pumpkin', e.p, e.d, e.d], layers: [
      under(100, 10, 880, 870), { k: 'window', shape: 'pumpkin', c: e.p, x: 100, y: 10, w: 880, h: 870 }, art('oak', -70, 50, 330, 330, e.d, e.g, e.l, { rot: -22, shadow: true }), art('wheat', 860, 40, 200, 420, e.g, e.d, e.l, { rot: 16 }), 
      say('greeting', 'brush', e.l, 130, 880, 820, 120, 116, { lines: 1, rot: -3, ...mid }), say2(t, e.l, 130, 1000, 820, 220, 200, { c2: e.g, off: e.d, align: 'center' }), shop(e.l, 130, 1256, 400), note(t, e.l, 540, 1240, 410, end), SCAN,
    ] }),
  ] },
  { key: 'trungthu', vi: 'Trung thu', en: 'Mid-Autumn', ink: 'moonfest', sheets: [
    (t, e) => ({ vi: 'vầng trăng cắt giấy', en: 'moon window', wide: [e.d, e.l, 'lantern', e.p, e.g, e.g], layers: [
      under(200, 60, 810, 810), { k: 'window', shape: 'round', c: e.d, x: 200, y: 60, w: 810, h: 810 }, pen('loop', 170, 30, 870, 870, e.g, 8), art('lantern', -50, -40, 380, 560, e.p, e.g, e.l, { shadow: true, rot: -6 }),
      say('greeting', 'brush', e.g, 130, 900, 760, 118, 116, { lines: 1, rot: -3 }), say2(t, e.l, 130, 1012, 820, 214, 200, { c2: e.g }), shop(e.l, 130, 1256, 400), note(t, e.g, 540, 1240, 410, end), SCAN,
    ] }),
    (t, e) => ({ vi: 'đèn lồng to ôm ảnh', en: 'lantern window', wide: [e.p, e.l, 'lantern', e.d, e.g, e.g], layers: [
      under(-20, -110, 1120, 1190), { k: 'window', shape: 'lantern', c: e.p, x: -20, y: -110, w: 1120, h: 1190 }, bar(e.g, 340, 46, 400, 74, { cut: 2, rot: -1 }), bar(e.g, 340, 762, 400, 74, { cut: 3, rot: 1 }), art('blossom', -60, 600, 360, 360, e.g, e.d, e.d, { rot: 10 }), art('blossom', 800, 620, 340, 340, e.g, e.d, e.d, { rot: 70 }),
      say('greeting', 'brush', e.g, 130, 868, 820, 122, 122, { lines: 1, rot: -3, ...mid }), say2(t, e.l, 130, 990, 820, 236, 220, { c2: e.g, off: e.d, align: 'center' }), shop(e.l, 130, 1256, 400), note(t, e.g, 540, 1240, 410, end), SCAN,
    ] }),
    (t, e) => ({ vi: 'phố đèn đêm rằm', en: 'lantern street', wide: [e.l, e.d, 'moon', e.g, e.p, e.p], layers: [
      ph(0, 0, 1080, 1060), { k: 'scrim', side: 'top', size: 520, a: 0.55 }, pen('string', -20, 10, 1120, 130, e.g, 7), art('lantern', 30, -50, 260, 390, e.p, e.g, e.l, { shadow: true, rot: -4 }), art('lantern', 330, 40, 190, 290, e.g, e.p, e.l, { shadow: true, rot: 5 }), art('lantern', 760, -70, 340, 500, e.p, e.g, e.l, { shadow: true, rot: 4 }), bar(e.l, -40, 880, 1160, 540, { torn: 5, rot: -2 }), art('moon', 800, 760, 260, 260, e.g, '#CF8F27', e.l, { shadow: true }),
      say('greeting', 'brush', e.p, 130, 910, 620, 116, 110, { lines: 1, rot: -3 }), say2(t, e.d, 130, 1016, 780, 206, 190, { c2: e.p }), shop(e.d, 130, 1256, 400), note(t, e.p, 540, 1240, 410, end), SCAN,
    ] }),
  ] },
  { key: 'blackfriday', vi: 'Black Friday', en: 'Black Friday', ink: 'friday', sheets: [
    (t, e) => ({ vi: 'giấy đen xé lộ ảnh', en: 'torn black paper', wide: [e.d, e.l, 'pricetag', e.p, e.d, e.p], layers: [
      under(90, 350, 900, 560), { k: 'window', shape: 'torn', c: e.d, x: 90, y: 350, w: 900, h: 560, kind: 'crumple' }, say('greet', 'sign', e.p, 130, 40, 820, 180, 210, { lines: 1, cas: 'upper' }), say('event', 'sign', e.l, 130, 160, 820, 200, 240, { lines: 1, cas: 'upper', ...end }), 
      art('pricetag', 780, 740, 250, 188, e.p, e.d, e.d, { rot: 12, shadow: true }), pen('spark', 30, 250, 140, 140, e.p, 14, { rot: -40 }), say2(t, e.p, 130, 940, 820, 270, 230, { c2: e.l }), shop(e.l, 130, 1256, 400), note(t, e.p, 540, 1240, 410, end), SCAN,
    ] }),
    (t, e) => ({ vi: 'nhãn dán răng cưa', en: 'jagged sticker', wide: [e.p, e.d, 'pricetag', e.d, e.p, e.d], layers: [
      FULL, { k: 'scrim', side: 'bottom', size: 780, a: 0.9 }, { k: 'burst', x: 720, y: 270, r: 270, n: 24, c: e.p }, say('greet', 'sign', e.d, 545, 120, 350, 130, 150, { lines: 1, cas: 'upper', rot: -9, ...mid, valign: 'middle' }), say('event', 'sign', e.d, 530, 240, 380, 160, 180, { lines: 1, cas: 'upper', rot: -9, ...mid, valign: 'middle' }), 
      say2(t, e.l, 130, 930, 820, 280, 230, { c2: e.l, mark: 'under', markC: e.p }), shop(e.l, 130, 1256, 400), note(t, e.p, 540, 1240, 410, end), pen('spark', 350, 60, 130, 130, e.p, 13, { rot: -45 }), pen('spark', 850, 470, 130, 130, e.p, 13, { rot: 130 }), SCAN,
    ] }),
    (t, e) => ({ vi: 'chữ khổng lồ đè ảnh', en: 'type over the picture', wide: [e.d, e.l, 'pricetag', e.p, e.d, e.p], layers: [
      ...page(e.p, { crumple: true }), say('greet', 'sign', e.d, 130, 40, 820, 320, 300, { lines: 1, cas: 'upper', ...mid, valign: 'middle' }), ph(120, 262, 840, 540, { cut: 5, edge: 20, rot: -3 }), say('event', 'sign', e.d, 130, 806, 820, 250, 300, { lines: 1, cas: 'upper', ...mid, valign: 'middle' }), art('pricetag', 780, 560, 270, 200, e.d, e.p, e.p, { rot: 14, shadow: true }),
      bar(e.d, -30, 1040, 1140, 390, { cut: 4, rot: -1.5 }), say2(t, e.l, 130, 1070, 820, 172, 180, { c2: e.p }), shop(e.l, 130, 1258, 400), note(t, e.p, 540, 1242, 410, end), SCAN,
    ] }),
  ] },
];

// ------------------------------------------------------------------ ten subjects of the month's route
/** the trade's own shape cut out of card, as large as the page takes it */
const trade = (t: Kit, cx: number, cy: number, size: number) => { const w = Math.min(size, size * t.cutR); const h = w / t.cutR; return { x: Math.round(cx - w / 2), y: Math.round(cy - h / 2), w: Math.round(w), h: Math.round(h) }; };
const SUBJECTS: Purpose[] = [
  { key: 'gioithieu', vi: 'Giới thiệu tiệm', en: 'About us', sheets: [
    (t) => ({ vi: 'biển hiệu vẽ tay', en: 'hand-painted sign', wide: [t.bg, t.deep, t.art[0], 'accent', t.warm, t.pop], layers: [
      ...page(t.deep), ph(0, 210, 1080, 880), bar(t.bg, -40, 900, 1160, 540, { torn: 4, rot: -2 }), pen('string', 180, -90, 700, 170, t.warm, 8), bar('accent', 90, 70, 900, 250, { cut: 7, rot: -3 }), say('salon', t.h === 'fine' || t.h === 'fineItalic' ? 'grand' : t.h, 'onAccent', 140, 96, 800, 198, 150, { lines: 2, rot: -3, ...mid, valign: 'middle', lh: 1.02, ...(t.h === 'display' || t.h === 'sign' ? { cas: 'upper' as const, lh: 1.14 } : {}) }), art(t.art[0], 800, 760, 230, 250, 'accent', t.warm, 'cream', { shadow: true, rot: 10 }),
      lock(t, t.deep, 130, 960, 700, 250, 210, { c2: 'accentDeep', mark: 'under', markC: t.pop }), note(t, 'accentDeep', 130, 1238, 820), SCAN,
    ] }),
    (t) => { const w = trade(t, 560, 480, 860); return { vi: 'hình nghề cắt trên bìa', en: 'the trade cut from card', wide: ['accent', 'onAccent', t.art[0], 'cream', t.warm, t.warm], layers: [
      under(w.x, w.y, w.w, w.h), { k: 'window', shape: t.cut, c: 'accent', ...w }, art(t.art[1], -50, 640, 260, 280, 'accentDeep', t.warm, 'cream', { rot: -14, shadow: true }), pen('spark', 50, 60, 160, 160, t.warm, 13, { rot: -35 }), pen('squiggle', 860, 860, 190, 48, t.warm, 11, { rot: -20 }),
      lock(t, 'onAccent', 130, 930, 820, 280, 230, { c2: t.warm, off: 'accentDeep' }), shop('onAccent', 130, 1256, 400), note(t, t.warm, 540, 1240, 410, end), SCAN,
    ] }; },
    (t) => ({ vi: 'bưu thiếp và con dấu', en: 'postcard and stamp', wide: [t.deep, 'cream', t.art[0], t.warm, 'cream', t.warm], layers: [
      ...page(t.warm, { fold: true }), ph(60, 70, 900, 820, { cut: 4, edge: 24, rot: -3 }), stamp(t, 850, 800, 172, 'accentDeep', { rot: 14, ground: t.bg }), tape(300, 78, 240, -7), 
      lock(t, t.deep, 130, 960, 640, 270, 230, { c2: 'accentDeep' }), shop(t.deep, 130, 1256, 370), note(t, t.deep, 620, 1240, 330, end), SCAN,
    ] }),
  ] },
  { key: 'dichvu', vi: 'Dịch vụ nổi bật', en: 'Featured service', sheets: [
    (t) => ({ vi: 'ảnh tràn, chữ đè', en: 'full picture, big words', wide: [t.deep, 'cream', t.art[0], t.warm, 'cream', t.warm], layers: [
      FULL, { k: 'scrim', side: 'bottom', size: 820, a: 0.9 }, pen('curl', 730, 90, 210, 190, t.warm, 12), pen('spark', 850, 720, 150, 150, t.warm, 14, { rot: 40 }), 
      lock(t, 'cream', 130, 850, 820, 360, 270, { c2: 'cream', off: t.pop }), ...tag(100, 90, 400, t.bg, t.deep, -4), note(t, t.warm, 130, 1238, 820), SCAN,
    ] }),
    (t) => ({ vi: 'góc bàn làm mẫu', en: 'sample board', photos: [1, 2], wide: [t.bg, t.deep, t.art[1], 'accent', t.warm, t.pop], layers: [
      ...page(t.bg), bar('accent', -40, -30, 470, 900, { torn: 3, rot: 2 }), ph(220, 80, 760, 850, { i: 0, cut: 6, edge: 0, rot: 2 }), ph(50, 590, 330, 330, { i: 1, zoom: 2.1, cut: 9, edge: 18, rot: -8 }), tape(210, 596, 170, -10, t.warm), art(t.art[0], 40, 90, 200, 220, t.bg, t.warm, 'accentDeep', { rot: -8 }), 
      lock(t, t.deep, 130, 980, 820, 246, 220, { c2: 'accent', off: t.warm }), shop(t.deep, 130, 1256, 400), note(t, t.deep, 540, 1240, 410, end), SCAN,
    ] }),
    (t) => ({ vi: 'nhãn mặt trời', en: 'sunburst sticker', wide: ['accent', 'onAccent', t.art[0], 'cream', t.warm, t.warm], layers: [
      ...page('accent'), { k: 'rays', x: 540, y: 520, r: 1200, n: 16, c: 'accentDeep', a: 0.55 }, ph(130, 90, 820, 820, { cut: 5, edge: 24, rot: -3 }), { k: 'burst', x: 860, y: 850, r: 170, n: 20, c: t.warm }, art(t.art[0], 770, 756, 180, 188, t.deep, 'cream', 'cream', { rot: -10 }), pen('spark', 60, 40, 150, 150, t.warm, 13, { rot: -30 }),
      lock(t, 'onAccent', 130, 960, 640, 260, 220, { c2: t.warm }), shop('onAccent', 130, 1256, 400), note(t, t.warm, 540, 1240, 410, end), SCAN,
    ] }),
  ] },
  { key: 'kienthuc', vi: 'Kiến thức và mẹo', en: 'Tips', sheets: [
    (t) => ({ vi: 'trang sổ ghi vội', en: 'scribbled notebook', wide: [t.bg, t.deep, 'bulb', 'accent', t.warm, t.pop], layers: [
      ...page('#F7F1E2'), { k: 'sheet', kind: 'lines', c: '#A9BBD0', x: 0, y: 50, w: 1080, h: 1300, gap: 66 }, bar('#D77C78', 100, 0, 4, 1350), ph(300, 80, 720, 640, { cut: 4, edge: 18, rot: 3 }), tape(660, 84, 230, 6, t.warm), pen('spark', 900, 640, 140, 140, t.pop, 13, { rot: 130 }), pen('curl', 170, 330, 260, 200, t.pop, 10, { flip: true }), art('bulb', -40, 440, 290, 320, 'accent', t.warm, 'cream', { rot: -12 }),
      lock(t, t.deep, 160, 770, 790, 410, 260, { c2: 'accentDeep', mark: 'swipe', markC: t.warm, worn: false }), shop(t.deep, 160, 1256, 380), note(t, t.pop, 550, 1240, 400, end), SCAN,
    ] }),
    (t) => ({ vi: 'giấy nhớ dán chồng', en: 'layered notes', wide: ['accent', 'onAccent', 'bulb', t.warm, 'cream', t.warm], layers: [
      ...page(t.deep), ph(0, 0, 1080, 1010), bar('accent', 90, 720, 900, 540, { cut: 3, rot: 4 }), bar(t.bg, 70, 700, 920, 560, { torn: 4, rot: -2 }), tape(250, 716, 230, -14, t.warm), art(t.art[1], 840, 560, 180, 190, 'accent', t.warm, 'cream', { shadow: true, rot: 12 }), 
      lock(t, t.deep, 140, 770, 780, 340, 230, { c2: 'accent', rot: -2 }), shop(t.deep, 140, 1160, 380, { rot: -2 }), note(t, t.pop, 520, 1140, 420, { ...end, rot: -2 }), SCAN,
    ] }),
    (t) => ({ vi: 'ảnh có ghi chú tay', en: 'annotated picture', wide: [t.deep, 'cream', t.art[1], t.warm, 'cream', t.warm], layers: [
      ph(0, 0, 1080, 930), pen('curl', 90, 90, 270, 240, 'cream', 13), pen('spark', 850, 60, 170, 170, 'cream', 14, { rot: 35 }), bar(t.deep, -40, 830, 1160, 600, { torn: 6, rot: 2 }), art(t.art[0], 850, 640, 200, 220, t.warm, 'cream', 'accent', { rot: 10, shadow: true }),
      lock(t, 'cream', 130, 910, 820, 320, 250, { c2: t.warm }), shop('cream', 130, 1256, 400), note(t, t.warm, 540, 1240, 410, end), SCAN,
    ] }),
  ] },
  { key: 'ketqua', vi: 'Kết quả thực tế', en: 'Real results', sheets: [
    (t) => ({ vi: 'phóng to chi tiết', en: 'enlarged detail', photos: [1, 2], wide: [t.bg, t.deep, t.art[0], 'accent', t.warm, t.pop], layers: [
      ph(0, 0, 1080, 1030), bar(t.bg, -40, 960, 1160, 460, { torn: 5, rot: -2 }), pen('curl', 730, 420, 190, 200, t.pop, 13), ph(590, 640, 430, 430, { i: 1, zoom: 1.5, cut: 7, edge: 18, rot: 6 }), tape(800, 640, 180, 10, t.warm), 
      lock(t, t.deep, 130, 990, 440, 230, 190, { c2: 'accentDeep' }), shop(t.deep, 130, 1256, 400), note(t, t.pop, 540, 1240, 410, end), SCAN,
    ] }),
    (t) => ({ vi: 'phim in, bút sáp đỏ', en: 'contact strip', photos: [1, 3], wide: ['#141216', 'cream', t.art[1], t.warm, 'cream', t.pop], layers: [
      ...page(t.warm), bar('#141216', 40, 40, 1000, 640, { rot: -3, cut: 2 }), { k: 'pen', shape: 'dash', x: 80, y: 70, w: 900, h: 30, c: 'cream', t: 13, rot: -3 }, ph(80, 110, 540, 500, { i: 0, rot: -3 }), ph(640, 90, 360, 500, { i: 1, zoom: 1.5, rot: -3 }), ph(330, 560, 660, 430, { i: 2, zoom: 1.3, cut: 5, edge: 20, rot: 4 }), pen('tick', 850, 500, 190, 160, t.pop, 22), pen('spark', 230, 900, 130, 130, t.pop, 13, { rot: -130 }),
      lock(t, t.deep, 130, 1010, 720, 210, 190, { c2: t.deep }), shop(t.deep, 130, 1256, 400), note(t, t.deep, 540, 1240, 410, end), SCAN,
    ] }),
    (t) => ({ vi: 'tường triển lãm', en: 'on the wall', wide: ['accentDeep', 'cream', t.art[0], t.warm, 'cream', t.warm], layers: [
      ...page('accentDeep'), bar('accent', -40, 640, 1160, 800, { torn: 8, rot: -3 }), bar('#1A1512', 120, 70, 820, 870, { cut: 1, rot: 1.5 }), bar('#FBF6EA', 150, 100, 760, 810, { cut: 2, rot: 1.5 }), ph(190, 140, 680, 730, { rot: 1.5 }), pen('spark', 30, 60, 130, 130, t.warm, 12, { rot: -35 }), ...tag(640, 880, 340, t.warm, t.deep, -5),
      lock(t, 'cream', 130, 984, 720, 244, 220, { c2: t.warm, off: 'accentDeep' }), note(t, 'cream', 130, 1240, 820), SCAN,
    ] }),
  ] },
  { key: 'doingu', vi: 'Đội ngũ', en: 'Our team', sheets: [
    (t) => ({ vi: 'bìa tạp chí của tiệm', en: 'shop magazine cover', wide: [t.bg, t.deep, t.art[0], 'accent', t.warm, t.pop], layers: [
      ph(0, 0, 1080, 1350), { k: 'scrim', side: 'top', size: 460, a: 0.62 }, { k: 'scrim', side: 'bottom', size: 700, a: 0.88 }, say('salon', t.h === 'fine' || t.h === 'fineItalic' ? 'grand' : t.h, 'cream', 130, 56, 820, 230, 190, { lines: 2, ...mid, lh: 1.02, ...(t.h === 'display' || t.h === 'sign' ? { cas: 'upper' as const, lh: 1.14 } : {}) }), { k: 'burst', x: 850, y: 420, r: 118, n: 20, c: t.pop }, art(t.art[0], 788, 354, 124, 130, 'cream', t.warm, t.deep, { rot: -8 }),
      lock(t, 'cream', 130, 960, 820, 250, 220, { c2: t.warm }), note(t, 'cream', 130, 1238, 820), pen('spark', 890, 800, 140, 140, 'cream', 13, { rot: 40 }), SCAN,
    ] }),
    (t) => ({ vi: 'chân dung và tia nắng', en: 'portrait on rays', wide: [t.warm, t.deep, t.art[1], t.deep, 'cream', t.deep], layers: [
      ...page(t.warm), { k: 'rays', x: 540, y: 560, r: 1200, n: 18, c: t.pop, a: 0.85 }, ph(170, 120, 740, 830, { cut: 7, edge: 28, rot: 3 }), pen('crown', 380, 20, 320, 170, t.deep, 14, { rot: -5 }), art(t.art[0], -30, 660, 260, 280, t.deep, 'cream', 'cream', { rot: -16, shadow: true }), pen('spark', 900, 80, 150, 150, t.deep, 13, { rot: 35 }),
      bar(t.deep, -30, 960, 1140, 470, { cut: 5, rot: -2 }), lock(t, 'cream', 130, 990, 820, 230, 200, { c2: t.warm }), shop('cream', 130, 1258, 400), note(t, t.warm, 540, 1242, 410, end), SCAN,
    ] }),
    (t) => ({ vi: 'bảng ghim trong tiệm', en: 'staff-room board', photos: [1, 3], wide: ['accent', 'onAccent', t.art[0], 'cream', t.warm, t.warm], layers: [
      ...page('accent'), ph(60, 60, 560, 640, { i: 0, cut: 4, edge: 24, rot: -4 }), ph(560, 180, 460, 520, { i: 1, zoom: 1.3, cut: 8, edge: 24, rot: 5 }), ph(290, 560, 480, 420, { i: 2, zoom: 1.6, cut: 6, edge: 24, rot: -2 }), tape(330, 66, 200, -8, t.warm), tape(800, 178, 190, 8, t.warm), tape(530, 566, 180, 3, t.warm), pen('heart', 820, 740, 170, 150, t.warm, 12, { rot: 8 }), pen('curl', 90, 740, 170, 150, 'cream', 10),
      lock(t, 'onAccent', 130, 1012, 820, 216, 200, { c2: t.warm, off: 'accentDeep' }), shop('onAccent', 130, 1256, 400), note(t, t.warm, 540, 1240, 410, end), SCAN,
    ] }),
  ] },
  { key: 'review', vi: 'Khách nói gì', en: 'Client words', sheets: [
    (t) => ({ vi: 'dấu ngoặc khắc gỗ', en: 'carved quotes', wide: ['accentSoft', 'accentDeep', 'quote', 'accent', 'accent', t.pop], layers: [
      ...page('accentSoft'), ph(300, 60, 740, 760, { cut: 6, edge: 0, rot: 2 }), art('quote', -30, 420, 560, 500, 'accent', 'accent', 'cream'), pen('heart', 820, 700, 210, 190, t.pop, 14, { rot: 10 }),
      lock(t, 'accentDeep', 130, 880, 820, 320, 240, { c2: 'accent', mark: 'under', markC: t.pop }), shop('accentDeep', 130, 1256, 400), note(t, 'accentDeep', 540, 1240, 410, end), SCAN,
    ] }),
    (t) => ({ vi: 'thư tay của khách', en: 'a note from a client', wide: [t.bg, t.deep, 'letter', 'accent', t.warm, t.pop], layers: [
      ...page(t.warm), ph(0, 0, 1080, 960), bar('#FBF5E6', 110, 660, 880, 620, { torn: 5, rot: -3 }), tape(550, 676, 260, -5, t.warm), pen('heart', 800, 1080, 130, 115, t.pop, 10, { rot: 6 }), 
      lock(t, t.deep, 160, 760, 770, 310, 220, { face: t.a === 'brush' ? 'brush' : t.h, c2: 'accentDeep', rot: -3, worn: false, small: 0.72 }), note(t, 'accentDeep', 160, 1110, 600, { rot: -3 }), shop(t.deep, 160, 1204, 600, { rot: -3 }), stamp(t, 930, 640, 104, 'accent', { rot: 12, ground: t.bg }), SCAN,
    ] }),
    (t) => ({ vi: 'bong bóng giấy cắt', en: 'cut-paper bubble', wide: ['accent', 'onAccent', 'bubble', 'cream', 'cream', t.warm], layers: [
      ...page(t.pop), ph(60, 480, 860, 800, { cut: 7, edge: 24, rot: -3 }), art('bubble', 170, 30, 880, 640, 'cream', 'cream', 'cream', { shadow: true, flip: true, rot: 2 }), pen('spark', 30, 330, 170, 170, 'cream', 14, { rot: -40 }), art('heart', 850, 560, 190, 190, 'accentDeep', 'accentDeep', 'cream', { rot: 14, shadow: true }),
      lock(t, t.deep, 240, 104, 700, 350, 220, { c2: t.pop, rot: 2 }), ...tag(120, 1190, 400, t.deep, 'cream', -3), ...strip(t, 560, 1200, 400, 'cream', t.deep, 2), SCAN,
    ] }),
  ] },
  { key: 'quytrinh', vi: 'Quy trình làm', en: 'How we work', sheets: [
    (t) => ({ vi: 'ba bước nối nét bút', en: 'three steps, one line', photos: [1, 3], wide: [t.bg, t.deep, t.art[1], 'accent', t.warm, t.pop], layers: [
      ...page(t.bg), ph(50, 60, 580, 520, { i: 0, cut: 3, edge: 18, rot: -4 }), ph(520, 330, 510, 440, { i: 1, zoom: 1.5, cut: 5, edge: 18, rot: 4 }), ph(80, 610, 560, 390, { i: 2, zoom: 1.9, cut: 8, edge: 18, rot: -2 }), pen('curl', 650, 110, 230, 220, t.pop, 14), pen('curl', 640, 770, 260, 180, t.pop, 14, { flip: true }), art(t.art[0], 820, 820, 210, 230, 'accent', t.warm, 'cream', { rot: 12 }),
      lock(t, t.deep, 130, 1036, 820, 200, 190, { c2: 'accent' }), shop(t.deep, 130, 1258, 400), note(t, t.pop, 540, 1242, 410, end), SCAN,
    ] }),
    (t) => ({ vi: 'dụng cụ bày trên bàn', en: 'tools laid out', wide: ['accentDeep', 'cream', t.art[0], t.warm, 'cream', t.warm], layers: [
      ph(0, 0, 1080, 960), bar('accentDeep', -40, 800, 1160, 620, { torn: 6, rot: 2 }), art(t.art[0], 60, 640, 330, 350, t.warm, 'cream', 'accent', { rot: -14, shadow: true }), art(t.art[1], 400, 720, 250, 260, 'cream', t.warm, 'accent', { rot: 6, shadow: true }), art(t.art[2], 700, 640, 320, 340, t.warm, 'cream', 'accent', { rot: 14, shadow: true }), 
      lock(t, 'cream', 130, 990, 820, 230, 210, { c2: t.warm }), shop('cream', 130, 1256, 400), note(t, t.warm, 540, 1240, 410, end), SCAN,
    ] }),
    (t) => ({ vi: 'cận cảnh đôi tay', en: 'close on the hands', photos: [1, 2], wide: [t.pop, 'cream', t.art[2], 'cream', t.warm, 'cream'], layers: [
      ...page(t.pop), ph(-20, -20, 700, 960, { i: 0, torn: 4, edge: 0 }), ph(470, 420, 560, 560, { i: 1, zoom: 1.8, cut: 6, edge: 24, rot: 5 }), pen('spark', 960, 330, 110, 110, 'cream', 12, { rot: 35 }), art(t.art[1], 770, 90, 260, 280, 'cream', t.warm, t.deep, { rot: 10 }), pen('arrow', 700, 350, 150, 150, 'cream', 12),
      lock(t, 'cream', 130, 1024, 820, 206, 200, { c2: t.warm, off: t.deep }), shop('cream', 130, 1256, 400), note(t, 'cream', 540, 1240, 410, end), SCAN,
    ] }),
  ] },
  { key: 'hoidap', vi: 'Hỏi đáp và tương tác', en: 'Questions', sheets: [
    (t) => ({ vi: 'dấu hỏi cắt to hết trang', en: 'a page-high question mark', wide: [t.warm, t.deep, 'ask', t.pop, t.pop, t.deep], layers: [
      ...page(t.warm), art('ask', 480, -50, 650, 920, t.pop, t.pop, 'cream', { rot: 6 }), ph(60, 150, 660, 730, { cut: 5, edge: 24, rot: -5 }), pen('spark', 60, 30, 150, 150, t.deep, 13, { rot: -30 }), 
      lock(t, t.deep, 130, 900, 820, 310, 250, { c2: t.pop }), shop(t.deep, 130, 1256, 400), note(t, t.deep, 540, 1240, 410, end), SCAN,
    ] }),
    (t) => ({ vi: 'chọn bên nào', en: 'this one or that one', photos: [1, 2], wide: [t.bg, t.deep, 'ask', 'accent', 'accent', t.pop], layers: [
      ...page('accent'), ph(40, 50, 520, 850, { i: 0, cut: 3, edge: 20, rot: -3 }), ph(530, 90, 510, 830, { i: 1, zoom: 1.6, cut: 6, edge: 20, rot: 3 }), { k: 'burst', x: 545, y: 480, r: 122, n: 18, c: t.warm }, art('ask', 480, 394, 130, 170, t.deep, t.deep, 'cream', { rot: 6 }), { k: 'dot', x: 160, y: 800, r: 70, c: 'cream' }, pen('ring', 100, 740, 120, 120, t.pop, 8), pen('tick', 118, 752, 92, 78, t.pop, 14), { k: 'dot', x: 930, y: 820, r: 70, c: 'cream' }, pen('ring', 870, 760, 120, 120, t.deep, 8),
      lock(t, 'onAccent', 130, 940, 820, 280, 230, { c2: t.warm, off: 'accentDeep' }), shop('onAccent', 130, 1256, 400), note(t, t.warm, 540, 1240, 410, end), SCAN,
    ] }),
    (t) => ({ vi: 'mẩu giấy hỏi dán tường', en: 'question on a scrap', wide: [t.deep, 'cream', 'ask', t.warm, t.warm, t.warm], layers: [
      ...page(t.deep), ph(0, 330, 1080, 1020), bar(t.warm, 60, 60, 900, 470, { torn: 7, rot: -3 }), tape(250, 80, 230, -16), tape(820, 74, 230, 12), lock(t, t.deep, 130, 136, 800, 340, 240, { c2: t.pop, rot: -3 }), pen('curl', 300, 540, 200, 210, 'cream', 13), 
      ...tag(110, 1190, 400, t.bg, t.deep, 2), ...strip(t, 560, 1180, 410, t.pop, 'cream', -3), SCAN,
    ] }),
  ] },
  { key: 'uudai', vi: 'Ưu đãi', en: 'Offer', sheets: [
    (t) => ({ vi: 'phiếu cắt tay', en: 'hand-cut coupon', wide: ['accent', 'onAccent', 'scissors', 'cream', 'cream', t.warm], layers: [
      ph(0, 0, 1080, 1040), bar('accent', -40, 940, 1160, 480, { torn: 4, rot: 2 }), bar('#FBF3DF', 70, 720, 940, 490, { cut: 7, rot: -3 }), pen('dash', 110, 740, 440, 36, t.deep, 8, { rot: -3 }), pen('dash', 540, 716, 420, 36, t.deep, 8, { rot: -3 }), art('scissors', 830, 580, 250, 230, t.deep, t.deep, 'cream', { rot: 160, shadow: true }), art(t.art[0], 800, 960, 170, 180, 'accent', t.warm, 'cream', { rot: 6 }),
      lock(t, t.deep, 130, 780, 660, 330, 230, { c2: t.pop, rot: -3 }), shop(t.deep, 130, 1124, 560, { rot: -3 }), note(t, 'onAccent', 130, 1246, 820, end), SCAN,
    ] }),
    (t) => ({ vi: 'nhãn dán hết cỡ', en: 'one huge sticker', wide: [t.pop, 'cream', 'pricetag', t.warm, t.deep, t.warm], layers: [
      ...page(t.warm), ph(0, 0, 1080, 900), { k: 'burst', x: 560, y: 930, r: 424, n: 28, c: 'cream', deep: 0.09 }, { k: 'burst', x: 560, y: 930, r: 398, n: 28, c: t.pop, deep: 0.09 }, pen('spark', 60, 940, 150, 150, t.deep, 15, { rot: -90 }), 
      lock(t, 'cream', 270, 720, 580, 320, 210, { c2: t.warm, rot: -5, align: 'center', off: t.deep }), note(t, 'cream', 290, 1066, 540, { ...mid, rot: -5 }), ...tag(70, 1236, 380, t.bg, t.deep, -4), SCAN,
    ] }),
    (t) => ({ vi: 'bảng bìa cứng treo dây', en: 'cardboard sign', wide: ['#C99B63', t.deep, 'pricetag', t.pop, t.deep, t.deep], layers: [
      ...page('accentDeep'), ph(0, 0, 1080, 1000), pen('string', 250, 330, 580, 360, 'cream', 9, { rot: 180 }), bar('#CFA36C', 90, 650, 900, 560, { cut: 8, rot: 2 }), bar('#B98A50', 120, 680, 840, 6, { rot: 2 }), art(t.art[0], 810, 560, 200, 210, 'accent', 'cream', t.deep, { rot: 10, shadow: true }), 
      lock(t, t.deep, 140, 720, 780, 340, 240, { c2: '#FFF8E8', rot: 2, off: '#E3BE8B' }), note(t, t.deep, 140, 1090, 780, { rot: 2 }), ...tag(570, 1236, 390, t.bg, t.deep, -2), pen('under', 140, 1158, 380, 34, t.pop, 9), SCAN,
    ] }),
  ] },
  { key: 'datlich', vi: 'Mời đặt lịch', en: 'Book a visit', sheets: [
    (t) => ({ vi: 'ô lịch khoanh tròn', en: 'circled on the calendar', wide: [t.bg, t.deep, 'clock', 'accent', t.warm, t.pop], layers: [
      ph(0, 0, 1080, 1000), bar(t.bg, -40, 760, 1160, 660, { torn: 5, rot: -2 }), bar('#FBF6EA', 560, 620, 440, 400, { cut: 4, rot: 5 }), bar('accent', 560, 620, 440, 80, { cut: 2, rot: 5 }), pen('grid', 590, 720, 380, 260, t.deep, 3, { rot: 5 }), pen('loop', 752, 790, 130, 120, t.pop, 10), tape(790, 622, 190, 9, t.warm),
      lock(t, t.deep, 130, 880, 420, 330, 200, { c2: 'accent' }), pen('curl', 600, 1070, 250, 130, t.pop, 12), shop(t.deep, 130, 1256, 400), note(t, t.pop, 540, 1240, 410, end), SCAN,
    ] }),
    (t) => ({ vi: 'thẻ hẹn viết tay', en: 'handwritten card', wide: ['accent', 'onAccent', 'clock', 'accentDeep', t.warm, t.warm], layers: [
      ...page('accent'), ph(70, 60, 940, 760, { cut: 3, edge: 0, rot: -2 }), bar(t.warm, 130, 720, 840, 520, { cut: 6, rot: 4 }), bar('#FBF5E6', 110, 710, 860, 520, { cut: 9, rot: -2 }), art('clock', 830, 500, 230, 230, 'accentDeep', t.pop, 'cream', { rot: 10, shadow: true }), 
      lock(t, t.deep, 150, 760, 740, 300, 220, { c2: 'accent', rot: -2, mark: 'under', markC: t.pop }), shop(t.deep, 150, 1140, 380, { rot: -2 }), note(t, t.pop, 520, 1118, 400, { ...end, rot: -2 }), SCAN,
    ] }),
    (t) => ({ vi: 'mũi tên kéo tới lời mời', en: 'follow the arrow', wide: [t.pop, 'cream', t.art[0], 'cream', t.warm, 'cream'], layers: [
      ...page(t.bg, { fold: true }), { k: 'dot', x: 760, y: 360, r: 430, c: t.pop }, ph(270, 70, 730, 750, { cut: 6, edge: 0, rot: 3 }), art(t.art[0], -20, 60, 300, 320, 'accent', t.warm, 'cream', { rot: -12 }), 
      lock(t, t.deep, 130, 878, 820, 266, 240, { c2: 'accent', off: t.warm }), pen('curl', 330, 1140, 190, 120, t.pop, 14), ...strip(t, 540, 1190, 430, t.pop, 'cream', -2), ...tag(40, 720, 380, 'accent', 'onAccent', -5), SCAN,
    ] }),
  ] },
];

export const TOPIC_PURPOSES = [...EVENTS, ...SUBJECTS].map((p) => ({ key: p.key, vi: p.vi, en: p.en, event: !!p.ink }));

/** pieces that read wrong in a mirror */
const ONE_WAY = new Set(['ask', 'quote', 'clock', 'stamp']);
/** The same sheet with left and right changed over, so two trades of one manner do not read as one page. Pure. */
export function mirrored(layers: readonly Layer[], W: number): Layer[] {
  return layers.map((l): Layer => {
    switch (l.k) {
      case 'fill': case 'grain': case 'scrim': case 'torn': case 'zigzag': case 'paper': case 'scan': return l;
      case 'dot': case 'ring': case 'star': case 'tape': case 'burst': case 'rays': case 'stamp': return { ...l, x: W - l.x, ...('rot' in l && l.rot ? { rot: -l.rot } : {}) } as Layer;
      case 'text': {
        const lone = (l.role !== 'headline' && l.w < 500) || (l.role === 'headline' && l.w < 760); const a = l.align ?? 'left';
        return { ...l, x: W - l.x - l.w, ...(a === 'center' ? {} : lone || l.role === 'greeting' || l.role === 'greet' || l.role === 'event' ? { align: a === 'left' ? 'right' as const : 'left' as const } : {}), ...(l.rot ? { rot: -l.rot } : {}) };
      }
      default: {
        const b = l as Layer & { x: number; w: number; rot?: number; flip?: boolean };
        const turnable = (l.k === 'art' && !ONE_WAY.has(l.s)) || (l.k === 'doodle' && l.shape !== 'check') || (l.k === 'pen' && l.shape !== 'tick');
        return { ...b, x: W - b.x - b.w, ...(b.rot ? { rot: -b.rot } : {}), ...(turnable ? { flip: b.flip ? undefined : true } : {}) } as Layer;
      }
    }
  });
}

/** The wide sheet (Google): the print on one side, the lock-up and the purpose's piece on the other. */
function wideOf(t: Kit, [ground, ink, piece, c, c2, mark]: Sheet['wide'], event: boolean, v: number): Layer[] {
  const pic: Layer = v === 0 ? ph(-20, -20, 660, 940, { torn: 5, edge: 10 }) : v === 1 ? ph(60, 90, 580, 700, { cut: 5, edge: 22, rot: -3 }) : ph(50, 60, 600, 780, { cut: 8, edge: 0, rot: 2 });
  const layers: Layer[] = [
    { k: 'fill', c: ground }, { k: 'paper', kind: 'fibre' }, art(piece, 952, 96, 205, 205, c, c2, 'cream', { rot: 8 }), pic, ...(v === 1 ? [tape(350, 96, 200, 5, c2)] : []),
    shop(ink, 700, 156, 240), ...(event ? [say('greeting', 'brush', ink, 700, 220, 240, 60, 56, { lines: 1 })] : [pen('squiggle', 700, 236, 120, 26, mark, 7)]),
    lock(t, ink, 700, 316, 440, 300, 150, { c2: mark === ground ? ink : mark }), say('cta', 'bodyBold', ink, 700, 640, 440, 50, 32, { lines: 1, arrow: true }), say('link', 'mono', ink, 700, 716, 440, 32, 20, { lines: 1 }), SCAN,
  ];
  return t.flip ? mirrored(layers, 1200).map((l) => (l.k === 'text' ? { ...l, align: 'left' as const } : l)) : layers;
}

const V = ['a', 'b', 'c'] as const;
/** "<purpose>-<trade>-<a|b|c>" */
export const topicKey = (purpose: string, trade: string, v: number): string => `${purpose}-${trade}-${V[v]}`;
const cap = (x: string) => x.charAt(0).toLocaleUpperCase('vi') + x.slice(1);
/** pieces laid down only to be left out: an empty scrap costs a layer and says nothing */
const real = (l: Layer) => !(l.k === 'pen' && l.w < 1) && !(l.k === 'text' && l.w <= 10);
function build(p: Purpose, slug: TradeSlug, v: 0 | 1 | 2): Recipe {
  const t = KITS[slug]; const e = INKS[p.ink ?? 'christmas'][t.tint]; const s = p.sheets[v](t, e); const event = !!p.ink; const seal = s.seal ?? [0.8, 0.2]; const layers = s.layers.filter(real);
  return {
    key: topicKey(p.key, slug, v), name: { vi: cap(s.vi), en: cap(s.en) }, photos: s.photos ?? [1, 1],
    layers: t.flip ? mirrored(layers, 1080) : layers, seal: t.flip ? [Math.round((1 - seal[0]) * 100) / 100, seal[1]] : [seal[0], seal[1]],
    wide: wideOf(t, s.wide, event, v), sealWide: t.flip ? [0.56, 0.27] : [0.44, 0.27], ...(event ? { event: true } : {}),
  };
}
export const TOPIC_RECIPES: Recipe[] = (Object.keys(KITS) as TradeSlug[]).flatMap((slug) => [...EVENTS, ...SUBJECTS].flatMap((p) => ([0, 1, 2] as const).map((v) => build(p, slug, v))));
