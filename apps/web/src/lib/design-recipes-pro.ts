/**
 * rt692 — A DESIGNER'S COLLECTION FOR EACH TRADE: thirty looks, six per manner.
 *
 * The CEO's brief (26/12/2026): the shops' customers do not like designs that
 * read as generated; add a collection per trade of what a professional
 * designer makes. What tells a designer's sheet from a generated one is
 * restraint and a system: one idea per sheet, a grid, two faces at most, a
 * hairline where a box would be, room left on purpose. So each trade gets six
 * looks in the manner print designers use FOR that trade:
 *   beauty (nail, lash, hair) — editorial: a gallery mat, a poster rule, a caption rail;
 *   calm (spa, massage)      — quiet luxury: a moon, three arches, an inset frame;
 *   food (restaurant)        — menu and poster: a menu board, a big plate, a chalkboard;
 *   café                     — indie print: a two-ink arch, a menu card, a postcard;
 *   clean (clinic, service)  — clear and trusted: a top bar, a bottom card, a fine grid.
 * Data only; only the post's own words are drawn. Feed text stays inside x 130–950 (rt627).
 */
import type { Face, Layer, Recipe, Tone } from './design-recipe';

const W = 1080; const H = 1350; const PEN = '#1F2A44'; const RED = '#C8463C'; const PRINT = '#FCFAF4';

/** Wide sheet: the photo fills the left, the words sit in a column at the right. */
const wideSplit = (bg: Tone, ink: Tone, head: Face, o: { cas?: 'upper'; r?: number; rule?: Tone; duo?: [Tone, Tone]; max?: number } = {}): Layer[] => [
  { k: 'fill', c: bg },
  o.r ? { k: 'photo', x: 60, y: 110, w: 560, h: 680, shape: 'round', r: o.r, ...(o.duo ? { duo: o.duo } : {}) } : { k: 'photo', x: 0, y: 0, w: 640, h: 900, ...(o.duo ? { duo: o.duo } : {}) },
  { k: 'text', role: 'salon', face: 'mono', c: ink, x: 700, y: 140, w: 440, h: 36, max: 22, lines: 1, cas: 'upper', track: 0.18 },
  ...(o.rule ? [{ k: 'rect', c: o.rule, x: 700, y: 192, w: 90, h: 4 } as Layer] : []),
  { k: 'text', role: 'headline', face: head, c: ink, x: 700, y: 214, w: 440, h: 390, max: o.max ?? 84, lines: 4, valign: 'middle', lh: 1.05, ...(o.cas ? { cas: o.cas } : {}) },
  { k: 'text', role: 'cta', face: 'bodyBold', c: ink, x: 700, y: 640, w: 440, h: 46, max: 30, lines: 1, arrow: true },
  { k: 'text', role: 'link', face: 'mono', c: ink, x: 700, y: 712, w: 440, h: 32, max: 20, lines: 1 },
];
/** Wide sheet: the photo whole, the words over its darkened left. */
const wideOver = (head: Face, o: { cas?: 'upper'; max?: number } = {}): Layer[] => [
  { k: 'photo', x: 0, y: 0, w: 1200, h: 900 }, { k: 'scrim', side: 'left', size: 880, a: 0.8 },
  { k: 'text', role: 'salon', face: 'mono', c: 'cream', x: 70, y: 140, w: 600, h: 36, max: 22, lines: 1, cas: 'upper', track: 0.18 },
  { k: 'text', role: 'headline', face: head, c: 'cream', x: 70, y: 214, w: 600, h: 390, max: o.max ?? 90, lines: 4, valign: 'middle', lh: 1.04, shadow: true, ...(o.cas ? { cas: o.cas } : {}) },
  { k: 'text', role: 'cta', face: 'bodyBold', c: 'cream', x: 70, y: 640, w: 600, h: 46, max: 30, lines: 1, arrow: true },
];
const salonTop = (c: Tone, face: Face = 'mono', y = 62): Layer => ({ k: 'text', role: 'salon', face, c, x: 130, y, w: 820, h: face === 'mono' ? 36 : 50, max: face === 'mono' ? 22 : 34, lines: 1, align: 'center', cas: 'upper', track: face === 'mono' ? 0.22 : 0.3 });
const ctaCaps = (c: Tone, y: number): Layer => ({ k: 'text', role: 'cta', face: 'body', c, x: 130, y, w: 820, h: 40, max: 26, lines: 1, align: 'center', cas: 'upper', track: 0.14, arrow: true });
const ctaMid = (c: Tone, y: number): Layer => ({ k: 'text', role: 'cta', face: 'bodyBold', c, x: 130, y, w: 820, h: 50, max: 32, lines: 1, align: 'center', arrow: true });
const linkMid = (c: Tone, y: number): Layer => ({ k: 'text', role: 'link', face: 'mono', c, x: 130, y, w: 820, h: 34, max: 22, lines: 1, align: 'center' });
const foot = (c: Tone, y: number, c2: Tone = c): Layer[] => [
  { k: 'text', role: 'cta', face: 'bodyBold', c, x: 130, y, w: 440, h: 50, max: 32, lines: 1, arrow: true },
  { k: 'text', role: 'link', face: 'mono', c: c2, x: 560, y: y + 10, w: 390, h: 36, max: 22, lines: 1, align: 'right' },
];

// ------------------------------------------------------------------ beauty: editorial
const BEAUTY: Recipe[] = [
  { key: 'pro-gallery-mat', name: { vi: 'Khung tranh phòng trưng bày', en: 'Gallery mat' }, photos: [1, 1], seal: [0.72, 0.2], sealWide: [0.44, 0.27], layers: [
    { k: 'fill', c: 'paper' }, { k: 'grain', a: 0.04 }, salonTop('ink'),
    { k: 'rect', c: 'ink', a: 0.5, stroke: 2, x: 150, y: 120, w: 780, h: 860 },
    { k: 'photo', x: 190, y: 160, w: 700, h: 780 },
    { k: 'text', role: 'headline', face: 'fineItalic', c: 'ink', x: 130, y: 1006, w: 820, h: 176, max: 100, lines: 2, align: 'center', valign: 'middle', lh: 1 },
    { k: 'rect', c: 'ink', x: 500, y: 1198, w: 80, h: 3 }, ctaCaps('ink', 1220),
  ], wide: wideSplit('paper', 'ink', 'fineItalic', { r: 2, max: 92 }) },
  { key: 'pro-poster-rule', name: { vi: 'Áp phích kẻ dòng', en: 'Poster with rules' }, photos: [1, 1], seal: [0.76, 0.5], sealWide: [0.44, 0.27], layers: [
    { k: 'fill', c: 'paper' }, { k: 'grain', a: 0.04 },
    { k: 'text', role: 'salon', face: 'mono', c: 'ink', x: 130, y: 70, w: 420, h: 36, max: 22, lines: 1, cas: 'upper', track: 0.18 },
    { k: 'text', role: 'link', face: 'mono', c: 'ink', x: 560, y: 70, w: 390, h: 36, max: 22, lines: 1, align: 'right' },
    { k: 'rect', c: 'ink', x: 130, y: 122, w: 820, h: 4 },
    { k: 'text', role: 'headline', face: 'soft', c: 'ink', x: 130, y: 146, w: 820, h: 350, max: 124, lines: 3, valign: 'middle', lh: 1.02 },
    { k: 'photo', x: 130, y: 520, w: 820, h: 640 }, { k: 'rect', c: 'accent', x: 130, y: 1160, w: 820, h: 10 },
    { k: 'text', role: 'cta', face: 'bodyBold', c: 'ink', x: 130, y: 1212, w: 820, h: 50, max: 34, lines: 1, arrow: true },
  ], wide: wideSplit('paper', 'ink', 'soft', { rule: 'accent' }) },
  { key: 'pro-pill-column', name: { vi: 'Ảnh viên thuốc, cột chữ', en: 'Pill and column' }, photos: [1, 1], seal: [0.3, 0.2], sealWide: [0.44, 0.27], layers: [
    { k: 'fill', c: 'accentSoft' }, { k: 'grain', a: 0.04 },
    { k: 'photo', shape: 'pill', x: 110, y: 150, w: 430, h: 900, shadow: true },
    { k: 'text', role: 'salon', face: 'mono', c: 'accentDeep', x: 590, y: 170, w: 360, h: 70, max: 22, lines: 2, cas: 'upper', track: 0.16 },
    { k: 'text', role: 'headline', face: 'fineItalic', c: 'accentDeep', x: 590, y: 290, w: 360, h: 610, max: 100, min: 44, lines: 6, valign: 'middle', lh: 1.04 },
    { k: 'rect', c: 'accentDeep', x: 590, y: 930, w: 90, h: 4 },
    { k: 'text', role: 'cta', face: 'bodyBold', c: 'accentDeep', x: 590, y: 960, w: 360, h: 100, max: 32, lines: 2, arrow: true },
    linkMid('accentDeep', 1250),
  ], wide: wideSplit('accentSoft', 'accentDeep', 'fineItalic', { r: 280, max: 92 }) },
  { key: 'pro-block-overlap', name: { vi: 'Khối màu đè lên ảnh', en: 'Colour block overlap' }, photos: [1, 1], seal: [0.78, 0.2], sealWide: [0.44, 0.27], layers: [
    { k: 'fill', c: 'paper' }, { k: 'grain', a: 0.04 },
    { k: 'photo', x: 300, y: 100, w: 700, h: 830 },
    { k: 'rect', c: 'accent', x: 80, y: 690, w: 600, h: 440, shadow: true },
    { k: 'text', role: 'headline', face: 'soft', c: 'onAccent', x: 130, y: 730, w: 500, h: 280, max: 92, lines: 3, valign: 'middle', lh: 1.05 },
    { k: 'text', role: 'cta', face: 'bodyBold', c: 'onAccent', x: 130, y: 1040, w: 500, h: 50, max: 30, lines: 1, arrow: true },
    { k: 'text', role: 'salon', face: 'mono', c: 'ink', x: 130, y: 1196, w: 400, h: 36, max: 22, lines: 1, cas: 'upper', track: 0.16 },
    { k: 'text', role: 'link', face: 'mono', c: 'ink', x: 560, y: 1196, w: 390, h: 36, max: 22, lines: 1, align: 'right' },
  ], wide: wideSplit('paper', 'ink', 'soft', { rule: 'accent' }) },
  { key: 'pro-twin-crop', name: { vi: 'Hai khung cận, thẻ chữ', en: 'Twin crops' }, photos: [1, 2], seal: [0.26, 0.2], sealWide: [0.44, 0.27], layers: [
    { k: 'fill', c: 'toneDeep' },
    { k: 'photo', i: 0, x: 60, y: 60, w: 470, h: 940 }, { k: 'photo', i: 1, x: 550, y: 60, w: 470, h: 940, zoom: 1.4 },
    { k: 'rect', c: 'cream', x: 130, y: 850, w: 820, h: 310, shadow: true },
    { k: 'text', role: 'headline', face: 'fine', c: 'ink', x: 170, y: 870, w: 740, h: 190, max: 96, lines: 2, align: 'center', valign: 'middle', lh: 1 },
    { k: 'text', role: 'cta', face: 'body', c: 'accentDeep', x: 170, y: 1084, w: 740, h: 40, max: 26, lines: 1, align: 'center', cas: 'upper', track: 0.14, arrow: true },
    { k: 'text', role: 'salon', face: 'mono', c: 'tone', x: 130, y: 1232, w: 820, h: 36, max: 22, lines: 1, align: 'center', cas: 'upper', track: 0.2 },
  ], wide: wideSplit('toneDeep', 'cream', 'fine', { max: 92 }) },
  { key: 'pro-caption-rail', name: { vi: 'Ảnh lớn, dải chú thích', en: 'Caption rail' }, photos: [1, 1], seal: [0.84, 0.16], sealWide: [0.44, 0.27], layers: [
    { k: 'fill', c: 'paper' }, { k: 'photo', x: 0, y: 0, w: W, h: 980 },
    { k: 'rect', c: 'ink', x: 130, y: 1012, w: 820, h: 3 },
    { k: 'text', role: 'headline', face: 'soft', c: 'ink', x: 130, y: 1030, w: 820, h: 170, max: 84, lines: 2, valign: 'middle', lh: 1.04 },
    { k: 'rect', c: 'ink', a: 0.5, x: 130, y: 1214, w: 820, h: 2 },
    { k: 'text', role: 'salon', face: 'mono', c: 'ink', x: 130, y: 1240, w: 400, h: 36, max: 22, lines: 1, cas: 'upper', track: 0.16 },
    { k: 'text', role: 'cta', face: 'bodyBold', c: 'ink', x: 540, y: 1232, w: 410, h: 50, max: 30, lines: 1, align: 'right', arrow: true },
  ], wide: wideSplit('paper', 'ink', 'soft') },
];

// ------------------------------------------------------------------ calm: quiet luxury
const CALM: Recipe[] = [
  { key: 'pro-moon', name: { vi: 'Vầng trăng', en: 'Moon' }, photos: [1, 1], seal: [0.76, 0.24], sealWide: [0.44, 0.27], layers: [
    { k: 'fill', c: 'toneDeep' }, { k: 'grain', a: 0.06 }, salonTop('cream', 'fine', 70),
    { k: 'ring', x: 540, y: 560, r: 400, c: 'tone', w: 2 }, { k: 'photo', shape: 'circle', x: 170, y: 190, w: 740, h: 740 },
    { k: 'text', role: 'headline', face: 'fineItalic', c: 'cream', x: 130, y: 986, w: 820, h: 196, max: 104, lines: 2, align: 'center', valign: 'middle', lh: 1 },
    ctaCaps('accentSoft', 1212),
  ], wide: wideSplit('toneDeep', 'cream', 'fineItalic', { r: 280, max: 92 }) },
  { key: 'pro-triple-arch', name: { vi: 'Ba ô cửa vòm', en: 'Three arches' }, photos: [1, 3], seal: [0.5, 0.3], sealWide: [0.44, 0.27], layers: [
    { k: 'fill', c: 'paper' }, { k: 'grain', a: 0.04 }, salonTop('ink', 'fine', 56),
    { k: 'photo', i: 0, shape: 'arch', x: 90, y: 180, w: 280, h: 700 }, { k: 'photo', i: 1, shape: 'arch', x: 400, y: 130, w: 280, h: 750 }, { k: 'photo', i: 2, shape: 'arch', x: 710, y: 180, w: 280, h: 700 },
    { k: 'text', role: 'headline', face: 'fine', c: 'ink', x: 130, y: 920, w: 820, h: 230, max: 100, lines: 2, align: 'center', valign: 'middle', lh: 1 },
    { k: 'rect', c: 'ink', x: 500, y: 1166, w: 80, h: 2 }, ctaCaps('ink', 1190), linkMid('ink', 1256),
  ], wide: wideSplit('paper', 'ink', 'fine', { max: 92 }) },
  { key: 'pro-horizon', name: { vi: 'Đường chân trời', en: 'Horizon' }, photos: [1, 1], seal: [0.84, 0.16], sealWide: [0.44, 0.27], layers: [
    { k: 'fill', c: 'tone' }, { k: 'photo', x: 0, y: 0, w: W, h: 700 }, { k: 'grain', a: 0.04 },
    { k: 'rect', c: 'toneDeep', x: 130, y: 770, w: 820, h: 2 }, { k: 'dot', x: 540, y: 771, r: 9, c: 'toneDeep' },
    { k: 'text', role: 'salon', face: 'fine', c: 'toneDeep', x: 130, y: 800, w: 820, h: 46, max: 30, lines: 1, align: 'center', cas: 'upper', track: 0.3 },
    { k: 'text', role: 'headline', face: 'fine', c: 'toneDeep', x: 130, y: 860, w: 820, h: 310, max: 120, lines: 3, align: 'center', valign: 'middle', lh: 1 },
    ctaCaps('toneDeep', 1204),
  ], wide: wideSplit('tone', 'toneDeep', 'fine', { max: 92 }) },
  { key: 'pro-inset-frame', name: { vi: 'Khung mảnh lồng trong ảnh', en: 'Inset hairline frame' }, photos: [1, 1], seal: [0.8, 0.3], sealWide: [0.86, 0.3], layers: [
    { k: 'photo', x: 0, y: 0, w: W, h: H, dim: 0.28 },
    { k: 'rect', c: 'cream', stroke: 2, x: 60, y: 60, w: 960, h: 1230 },
    { k: 'text', role: 'salon', face: 'fine', c: 'cream', x: 130, y: 120, w: 820, h: 48, max: 32, lines: 1, align: 'center', cas: 'upper', track: 0.3 },
    { k: 'text', role: 'headline', face: 'fineItalic', c: 'cream', x: 130, y: 470, w: 820, h: 410, max: 124, lines: 3, align: 'center', valign: 'middle', lh: 1, shadow: true },
    { k: 'rect', c: 'cream', x: 500, y: 1130, w: 80, h: 2 }, ctaCaps('cream', 1160),
  ], wide: wideOver('fineItalic', { max: 96 }) },
  { key: 'pro-quiet-column', name: { vi: 'Cột ảnh tĩnh', en: 'Quiet column' }, photos: [1, 1], seal: [0.74, 0.2], sealWide: [0.44, 0.27], layers: [
    { k: 'fill', c: 'cream' }, { k: 'grain', a: 0.04 },
    { k: 'photo', x: 600, y: 110, w: 390, h: 1130 },
    { k: 'text', role: 'salon', face: 'mono', c: 'ink', x: 130, y: 120, w: 420, h: 70, max: 22, lines: 2, cas: 'upper', track: 0.2 },
    { k: 'rect', c: 'accent', x: 130, y: 220, w: 60, h: 4 },
    { k: 'text', role: 'headline', face: 'fine', c: 'ink', x: 130, y: 320, w: 420, h: 640, max: 110, min: 46, lines: 6, valign: 'middle', lh: 1.02 },
    { k: 'text', role: 'cta', face: 'bodyBold', c: 'ink', x: 130, y: 1010, w: 420, h: 100, max: 30, lines: 2, arrow: true },
    { k: 'text', role: 'link', face: 'mono', c: 'ink', x: 130, y: 1204, w: 420, h: 34, max: 22, lines: 1 },
  ], wide: wideSplit('cream', 'ink', 'fine', { rule: 'accent', max: 92 }) },
  { key: 'pro-pebbles', name: { vi: 'Đá cuội', en: 'Pebbles' }, photos: [1, 1], seal: [0.7, 0.24], sealWide: [0.44, 0.27], layers: [
    { k: 'fill', c: 'paper' }, { k: 'grain', a: 0.04 },
    { k: 'blob', c: 'tone', x: -60, y: 60, w: 720, h: 640, seed: 4 }, { k: 'blob', c: 'accentSoft', x: 520, y: 560, w: 640, h: 560, seed: 12 },
    { k: 'photo', shape: 'circle', x: 230, y: 220, w: 620, h: 620, border: 14, borderC: 'cream', shadow: true }, salonTop('ink'),
    { k: 'text', role: 'headline', face: 'soft', c: 'ink', x: 130, y: 896, w: 820, h: 240, max: 96, lines: 2, align: 'center', valign: 'middle', lh: 1.04 },
    ctaCaps('accentDeep', 1180), linkMid('ink', 1250),
  ], wide: wideSplit('paper', 'ink', 'soft', { r: 280 }) },
];

// ------------------------------------------------------------------ food: menu and poster
const FOOD: Recipe[] = [
  { key: 'pro-menu-board', name: { vi: 'Bảng thực đơn nền tối', en: 'Menu board' }, photos: [1, 1], seal: [0.76, 0.5], sealWide: [0.44, 0.27], layers: [
    { k: 'fill', c: '#151311' }, { k: 'grain', a: 0.06 },
    { k: 'rect', c: 'cream', a: 0.6, stroke: 2, x: 44, y: 44, w: 992, h: 1262 }, salonTop('cream', 'mono', 90),
    { k: 'text', role: 'headline', face: 'display', c: 'cream', x: 130, y: 146, w: 820, h: 310, max: 160, min: 60, lines: 2, align: 'center', valign: 'middle', cas: 'upper', lh: 1.03 },
    { k: 'photo', shape: 'round', r: 28, x: 130, y: 480, w: 820, h: 600 },
    { k: 'text', role: 'cta', face: 'bodyBold', c: 'onAccent', chip: 'accent', x: 130, y: 1130, w: 820, h: 56, max: 36, lines: 1, align: 'center', arrow: true },
    linkMid('cream', 1230),
  ], wide: wideSplit('#151311', 'cream', 'display', { cas: 'upper', r: 24, max: 110 }) },
  { key: 'pro-big-plate', name: { vi: 'Đĩa lớn tràn lề', en: 'Big plate' }, photos: [1, 1], seal: [0.74, 0.62], sealWide: [0.44, 0.27], layers: [
    { k: 'fill', c: 'paper' }, { k: 'grain', a: 0.05 },
    { k: 'photo', shape: 'circle', x: 330, y: 330, w: 960, h: 960, shadow: true },
    { k: 'text', role: 'headline', face: 'display', c: 'ink', x: 130, y: 80, w: 820, h: 340, max: 170, min: 60, lines: 2, cas: 'upper', valign: 'middle', lh: 1.02 },
    { k: 'dot', x: 250, y: 900, r: 126, c: 'accent' },
    { k: 'text', role: 'cta', face: 'bodyBold', c: 'onAccent', x: 150, y: 846, w: 200, h: 108, max: 36, lines: 3, rot: -8, align: 'center', valign: 'middle', lh: 1.05 },
    { k: 'text', role: 'salon', face: 'mono', c: 'ink', x: 130, y: 1244, w: 300, h: 36, max: 22, lines: 1, cas: 'upper', track: 0.14 },
  ], wide: wideSplit('paper', 'ink', 'display', { cas: 'upper', r: 280, max: 110 }) },
  { key: 'pro-heat-split', name: { vi: 'Nửa màu đậm, nửa ảnh', en: 'Bold split' }, photos: [1, 1], seal: [0.8, 0.16], sealWide: [0.44, 0.27], layers: [
    { k: 'fill', c: 'accent' }, { k: 'photo', x: 520, y: 0, w: 560, h: H },
    { k: 'text', role: 'salon', face: 'mono', c: 'onAccent', x: 130, y: 90, w: 350, h: 70, max: 22, lines: 2, cas: 'upper', track: 0.14 },
    { k: 'text', role: 'headline', face: 'display', c: 'onAccent', x: 130, y: 210, w: 350, h: 770, max: 150, min: 50, lines: 6, cas: 'upper', valign: 'middle', lh: 1.03 },
    { k: 'rect', c: 'onAccent', x: 130, y: 1010, w: 90, h: 6 },
    { k: 'text', role: 'cta', face: 'bodyBold', c: 'onAccent', x: 130, y: 1040, w: 350, h: 100, max: 32, lines: 2, arrow: true },
    { k: 'text', role: 'link', face: 'mono', c: 'onAccent', x: 130, y: 1240, w: 350, h: 34, max: 22, lines: 1 },
  ], wide: wideSplit('accent', 'onAccent', 'display', { cas: 'upper', max: 110 }) },
  { key: 'pro-window-grid', name: { vi: 'Một lớn, hai nhỏ', en: 'One large, two small' }, photos: [1, 3], seal: [0.8, 0.14], sealWide: [0.44, 0.27], layers: [
    { k: 'fill', c: 'cream' },
    { k: 'photo', i: 0, x: 60, y: 60, w: 960, h: 560 }, { k: 'photo', i: 1, x: 60, y: 640, w: 470, h: 380 }, { k: 'photo', i: 2, x: 550, y: 640, w: 470, h: 380 },
    { k: 'text', role: 'headline', face: 'display', c: 'ink', x: 130, y: 1040, w: 820, h: 170, max: 116, min: 44, lines: 2, cas: 'upper', valign: 'middle', lh: 1.03 },
    { k: 'text', role: 'cta', face: 'bodyBold', c: 'accentDeep', x: 130, y: 1232, w: 440, h: 50, max: 32, lines: 1, arrow: true },
    { k: 'text', role: 'salon', face: 'mono', c: 'ink', x: 560, y: 1242, w: 390, h: 36, max: 22, lines: 1, align: 'right', cas: 'upper', track: 0.14 },
  ], wide: wideSplit('cream', 'ink', 'display', { cas: 'upper', max: 110 }) },
  { key: 'pro-round-badge', name: { vi: 'Huy hiệu tròn trên ảnh', en: 'Round badge' }, photos: [1, 1], seal: [0.2, 0.3], sealWide: [0.86, 0.3], layers: [
    { k: 'photo', x: 0, y: 0, w: W, h: H }, { k: 'scrim', side: 'bottom', size: 700, a: 0.82 },
    { k: 'dot', x: 800, y: 250, r: 150, c: 'accent' }, { k: 'ring', x: 800, y: 250, r: 132, c: 'onAccent', w: 3 },
    { k: 'text', role: 'cta', face: 'bodyBold', c: 'onAccent', x: 690, y: 190, w: 220, h: 120, max: 40, lines: 3, rot: -10, align: 'center', valign: 'middle', lh: 1.05 },
    { k: 'text', role: 'headline', face: 'display', c: 'cream', echo: 'accent', x: 130, y: 860, w: 820, h: 330, max: 150, min: 56, lines: 2, cas: 'upper', valign: 'bottom', lh: 1.03 },
    { k: 'text', role: 'salon', face: 'mono', c: 'cream', x: 130, y: 1236, w: 420, h: 36, max: 22, lines: 1, cas: 'upper', track: 0.14 },
    { k: 'text', role: 'link', face: 'mono', c: 'cream', x: 560, y: 1236, w: 390, h: 36, max: 22, lines: 1, align: 'right' },
  ], wide: wideOver('display', { cas: 'upper', max: 110 }) },
  { key: 'pro-chalkboard', name: { vi: 'Bảng phấn quán ăn', en: 'Chalkboard' }, photos: [1, 1], seal: [0.3, 0.52], sealWide: [0.44, 0.27], layers: [
    { k: 'fill', c: '#1F2B26' }, { k: 'grain', a: 0.1 },
    { k: 'rect', c: '#B98F5C', stroke: 12, x: 30, y: 30, w: 1020, h: 1290 },
    { k: 'text', role: 'headline', face: 'hand', c: '#F4EFE3', x: 130, y: 84, w: 820, h: 310, max: 130, lines: 2, align: 'center', valign: 'middle', lh: 1 },
    { k: 'doodle', shape: 'underline', c: '#F4EFE3', x: 330, y: 400, w: 420, h: 50, t: 6 },
    { k: 'photo', x: 250, y: 480, w: 580, h: 690, rot: -3, polaroid: true },
    { k: 'doodle', shape: 'arrow', c: '#F4EFE3', x: 820, y: 420, w: 130, h: 150, flip: true, t: 7 },
    { k: 'text', role: 'cta', face: 'hand', c: '#F2C230', x: 130, y: 1178, w: 820, h: 84, max: 62, lines: 1, align: 'center' },
    { k: 'text', role: 'salon', face: 'mono', c: '#F4EFE3', x: 130, y: 1268, w: 820, h: 34, max: 22, lines: 1, align: 'center', cas: 'upper', track: 0.2 },
  ], wide: wideSplit('#1F2B26', '#F4EFE3', 'hand', { r: 16, max: 100 }) },
];

// ------------------------------------------------------------------ café: indie print
const CAFE: Recipe[] = [
  { key: 'pro-two-ink-arch', name: { vi: 'Vòm in hai màu mực', en: 'Two-ink arch' }, photos: [1, 1], seal: [0.7, 0.3], sealWide: [0.44, 0.27], layers: [
    { k: 'fill', c: '#F3E9D2' }, { k: 'grain', a: 0.08 }, salonTop('accentDeep'),
    { k: 'photo', shape: 'arch', x: 200, y: 140, w: 680, h: 800, duo: ['accentDeep', 'cream'] },
    { k: 'doodle', shape: 'star', c: 'accent', x: 84, y: 180, w: 90, h: 90, t: 5 }, { k: 'doodle', shape: 'star', c: 'accent', x: 900, y: 720, w: 110, h: 110, t: 5 },
    { k: 'text', role: 'headline', face: 'soft', c: 'accentDeep', x: 130, y: 966, w: 820, h: 220, max: 100, lines: 2, align: 'center', valign: 'middle', lh: 1.04 },
    ctaMid('accent', 1204), linkMid('accentDeep', 1264),
  ], wide: wideSplit('#F3E9D2', 'accentDeep', 'soft', { duo: ['accentDeep', 'cream'] }) },
  { key: 'pro-menu-card', name: { vi: 'Thẻ thực đơn viền đôi', en: 'Menu card' }, photos: [1, 1], seal: [0.5, 0.27], sealWide: [0.44, 0.27], layers: [
    { k: 'fill', c: 'tone' }, { k: 'rect', c: 'cream', x: 70, y: 70, w: 940, h: 1210, shadow: true },
    { k: 'rect', c: 'ink', stroke: 2, x: 100, y: 100, w: 880, h: 1150 }, { k: 'rect', c: 'ink', stroke: 1, x: 112, y: 112, w: 856, h: 1126 },
    { k: 'photo', shape: 'circle', x: 330, y: 170, w: 420, h: 420 },
    { k: 'text', role: 'salon', face: 'fine', c: 'ink', x: 150, y: 620, w: 780, h: 48, max: 34, lines: 1, align: 'center', cas: 'upper', track: 0.3 },
    { k: 'wave', x: 440, y: 700, w: 200, c: 'accent', t: 4 },
    { k: 'text', role: 'headline', face: 'softItalic', c: 'ink', x: 170, y: 740, w: 740, h: 300, max: 100, lines: 3, align: 'center', valign: 'middle', lh: 1.04 },
    { k: 'text', role: 'cta', face: 'body', c: 'ink', x: 170, y: 1076, w: 740, h: 40, max: 26, lines: 1, align: 'center', cas: 'upper', track: 0.14, arrow: true },
    { k: 'text', role: 'link', face: 'mono', c: 'ink', x: 170, y: 1160, w: 740, h: 34, max: 22, lines: 1, align: 'center' },
  ], wide: wideSplit('cream', 'ink', 'softItalic', { r: 280 }) },
  { key: 'pro-postcard', name: { vi: 'Bưu thiếp viết tay', en: 'Postcard' }, photos: [1, 1], seal: [0.3, 0.3], sealWide: [0.44, 0.27], layers: [
    { k: 'fill', c: 'tone' }, { k: 'grain', a: 0.05 },
    { k: 'rect', c: PRINT, x: 60, y: 150, w: 960, h: 960, shadow: true },
    { k: 'photo', x: 90, y: 180, w: 460, h: 900 },
    { k: 'rect', c: 'ink', a: 0.4, x: 580, y: 200, w: 2, h: 860 },
    { k: 'rect', c: 'ink', stroke: 2, x: 836, y: 200, w: 140, h: 170 }, { k: 'ring', x: 906, y: 285, r: 50, c: 'accent', w: 3 },
    { k: 'text', role: 'salon', face: 'mono', c: 'ink', x: 610, y: 210, w: 210, h: 70, max: 22, lines: 2, cas: 'upper', track: 0.1 },
    { k: 'text', role: 'headline', face: 'hand', c: PEN, x: 610, y: 400, w: 340, h: 480, max: 80, lines: 5, valign: 'middle', lh: 1.05 },
    { k: 'text', role: 'cta', face: 'hand', c: RED, x: 610, y: 930, w: 340, h: 110, max: 54, lines: 2 },
    linkMid('toneDeep', 1180),
  ], wide: wideSplit(PRINT, PEN, 'hand', { max: 90 }) },
  { key: 'pro-shelf', name: { vi: 'Hai ô vòm trên kệ', en: 'Two arches on a shelf' }, photos: [1, 2], seal: [0.28, 0.3], sealWide: [0.44, 0.27], layers: [
    { k: 'fill', c: 'paper' }, { k: 'grain', a: 0.06 }, salonTop('ink', 'mono', 70),
    { k: 'photo', i: 0, shape: 'arch', x: 110, y: 200, w: 410, h: 610 }, { k: 'photo', i: 1, shape: 'arch', x: 560, y: 270, w: 410, h: 540 },
    { k: 'wave', x: 110, y: 838, w: 860, c: 'accentDeep', t: 6 },
    { k: 'text', role: 'headline', face: 'hand', c: 'ink', x: 130, y: 880, w: 820, h: 260, max: 110, lines: 2, align: 'center', valign: 'middle', lh: 1 },
    ctaMid('accentDeep', 1180), linkMid('ink', 1250),
  ], wide: wideSplit('paper', 'ink', 'hand', { max: 96 }) },
  { key: 'pro-morning-paper', name: { vi: 'Trang báo buổi sáng', en: 'Morning paper' }, photos: [1, 1], seal: [0.76, 0.6], sealWide: [0.44, 0.27], layers: [
    { k: 'fill', c: '#F2EDE0' }, { k: 'grain', a: 0.08 },
    { k: 'text', role: 'salon', face: 'fine', c: 'ink', x: 130, y: 56, w: 820, h: 116, max: 100, min: 34, lines: 1, align: 'center', valign: 'middle', cas: 'upper' },
    { k: 'rect', c: 'ink', x: 130, y: 182, w: 820, h: 6 }, { k: 'rect', c: 'ink', x: 130, y: 196, w: 820, h: 2 },
    { k: 'text', role: 'headline', face: 'soft', c: 'ink', x: 130, y: 216, w: 820, h: 310, max: 110, lines: 3, valign: 'middle', lh: 1.03 },
    { k: 'photo', x: 130, y: 550, w: 820, h: 560, duo: ['#1B1917', '#F2EDE0'] },
    { k: 'rect', c: 'ink', x: 130, y: 1132, w: 820, h: 2 },
    ...foot('ink', 1160),
  ], wide: wideSplit('#F2EDE0', 'ink', 'soft', { duo: ['#1B1917', '#F2EDE0'], rule: 'ink' }) },
  { key: 'pro-cup-rings', name: { vi: 'Vệt đáy ly trên giấy', en: 'Cup rings' }, photos: [1, 1], seal: [0.7, 0.3], sealWide: [0.44, 0.27], layers: [
    { k: 'fill', c: 'paper' }, { k: 'grain', a: 0.07 },
    { k: 'ring', x: 200, y: 250, r: 190, c: 'accentSoft', w: 12 }, { k: 'ring', x: 880, y: 1050, r: 150, c: 'accentSoft', w: 10 },
    { k: 'photo', x: 200, y: 180, w: 680, h: 760, rot: 3, border: 22, borderC: PRINT, shadow: true }, salonTop('ink', 'mono', 70),
    { k: 'text', role: 'headline', face: 'softItalic', c: 'ink', x: 130, y: 990, w: 820, h: 196, max: 96, lines: 2, align: 'center', valign: 'middle', lh: 1.04 },
    ctaMid('accentDeep', 1204), linkMid('ink', 1264),
  ], wide: wideSplit('paper', 'ink', 'softItalic', { r: 4 }) },
];

// ------------------------------------------------------------------ clean: clear and trusted
const CLEAN: Recipe[] = [
  { key: 'pro-top-bar', name: { vi: 'Thanh màu trên, nút tròn', en: 'Top bar and pill' }, photos: [1, 1], seal: [0.78, 0.2], sealWide: [0.44, 0.27], layers: [
    { k: 'fill', c: 'white' }, { k: 'rect', c: 'accent', x: 0, y: 0, w: W, h: 26 },
    { k: 'text', role: 'salon', face: 'bodyBold', c: 'accentDeep', x: 130, y: 70, w: 820, h: 46, max: 30, lines: 1 },
    { k: 'photo', shape: 'round', r: 36, x: 130, y: 150, w: 820, h: 620 },
    { k: 'text', role: 'headline', face: 'bodyBold', c: 'ink', x: 130, y: 806, w: 820, h: 290, max: 92, lines: 3, valign: 'middle', lh: 1.1 },
    { k: 'rect', c: 'accent', r: 42, x: 130, y: 1130, w: 430, h: 84 },
    { k: 'text', role: 'cta', face: 'bodyBold', c: 'onAccent', x: 150, y: 1148, w: 390, h: 48, max: 32, lines: 1, align: 'center', arrow: true },
    { k: 'text', role: 'link', face: 'mono', c: 'ink', x: 580, y: 1156, w: 370, h: 36, max: 22, lines: 1, align: 'right' },
  ], wide: wideSplit('white', 'ink', 'bodyBold', { r: 30, rule: 'accent', max: 76 }) },
  { key: 'pro-side-panel', name: { vi: 'Nền màu nhạt, ảnh bo góc', en: 'Soft panel' }, photos: [1, 1], seal: [0.74, 0.24], sealWide: [0.44, 0.27], layers: [
    { k: 'fill', c: 'white' }, { k: 'rect', c: 'accentSoft', x: 0, y: 0, w: 520, h: H },
    { k: 'photo', shape: 'round', r: 40, x: 420, y: 170, w: 580, h: 760, shadow: true },
    { k: 'text', role: 'salon', face: 'mono', c: 'accentDeep', x: 130, y: 90, w: 270, h: 110, max: 22, lines: 3, cas: 'upper', track: 0.12 },
    { k: 'text', role: 'headline', face: 'bodyBold', c: 'accentDeep', x: 130, y: 960, w: 820, h: 210, max: 80, lines: 2, valign: 'middle', lh: 1.1 },
    ...foot('accentDeep', 1196, 'ink'),
  ], wide: wideSplit('accentSoft', 'accentDeep', 'bodyBold', { r: 30, max: 76 }) },
  { key: 'pro-bottom-card', name: { vi: 'Thẻ trắng dưới ảnh', en: 'Bottom card' }, photos: [1, 1], seal: [0.84, 0.14], sealWide: [0.86, 0.3], layers: [
    { k: 'photo', x: 0, y: 0, w: W, h: H },
    { k: 'rect', c: 'white', r: 44, x: 60, y: 820, w: 960, h: 470, shadow: true },
    { k: 'text', role: 'salon', face: 'mono', c: 'accentDeep', x: 130, y: 864, w: 820, h: 36, max: 22, lines: 1, cas: 'upper', track: 0.12 },
    { k: 'text', role: 'headline', face: 'bodyBold', c: 'ink', x: 130, y: 912, w: 820, h: 226, max: 84, lines: 2, valign: 'middle', lh: 1.1 },
    { k: 'rect', c: 'accent', r: 38, x: 130, y: 1160, w: 400, h: 76 },
    { k: 'text', role: 'cta', face: 'bodyBold', c: 'onAccent', x: 150, y: 1176, w: 360, h: 44, max: 30, lines: 1, align: 'center', arrow: true },
    { k: 'text', role: 'link', face: 'mono', c: 'ink', x: 560, y: 1182, w: 390, h: 36, max: 22, lines: 1, align: 'right' },
  ], wide: wideOver('bodyBold', { max: 80 }) },
  { key: 'pro-two-circles', name: { vi: 'Hai hình tròn', en: 'Two circles' }, photos: [1, 1], seal: [0.3, 0.2], sealWide: [0.44, 0.27], layers: [
    { k: 'fill', c: 'white' }, { k: 'dot', x: 820, y: 330, r: 300, c: 'accentSoft' },
    { k: 'photo', shape: 'circle', x: 130, y: 170, w: 640, h: 640, shadow: true },
    { k: 'dot', x: 790, y: 760, r: 124, c: 'accent' },
    { k: 'text', role: 'cta', face: 'bodyBold', c: 'onAccent', x: 690, y: 706, w: 200, h: 108, max: 34, lines: 3, align: 'center', valign: 'middle', lh: 1.05 },
    { k: 'text', role: 'salon', face: 'mono', c: 'accentDeep', x: 130, y: 70, w: 820, h: 36, max: 22, lines: 1, cas: 'upper', track: 0.12 },
    { k: 'text', role: 'headline', face: 'bodyBold', c: 'ink', x: 130, y: 890, w: 820, h: 280, max: 92, lines: 3, valign: 'middle', lh: 1.1 },
    { k: 'text', role: 'link', face: 'mono', c: 'ink', x: 130, y: 1216, w: 820, h: 36, max: 22, lines: 1 },
  ], wide: wideSplit('white', 'ink', 'bodyBold', { r: 280, max: 76 }) },
  { key: 'pro-fine-grid', name: { vi: 'Nền kẻ ô mảnh', en: 'Fine grid' }, photos: [1, 1], seal: [0.72, 0.2], sealWide: [0.44, 0.27], layers: [
    { k: 'fill', c: 'white' }, { k: 'sheet', kind: 'grid', c: 'accentSoft', x: 0, y: 0, w: W, h: H, gap: 90 }, salonTop('accentDeep', 'mono', 60),
    { k: 'photo', shape: 'round', r: 30, x: 200, y: 140, w: 680, h: 700, border: 14, borderC: 'white', shadow: true },
    { k: 'text', role: 'headline', face: 'soft', c: 'ink', x: 130, y: 880, w: 820, h: 260, max: 96, lines: 2, align: 'center', valign: 'middle', lh: 1.05 },
    ctaMid('accentDeep', 1170), linkMid('ink', 1240),
  ], wide: wideSplit('white', 'ink', 'soft', { r: 30, rule: 'accent' }) },
  { key: 'pro-accent-frame', name: { vi: 'Khung màu thương hiệu', en: 'Brand colour frame' }, photos: [1, 1], seal: [0.8, 0.14], sealWide: [0.44, 0.27], layers: [
    { k: 'fill', c: 'accent' }, { k: 'rect', c: 'white', x: 50, y: 50, w: 980, h: 1250 },
    { k: 'photo', x: 90, y: 90, w: 900, h: 700 },
    { k: 'text', role: 'salon', face: 'mono', c: 'accentDeep', x: 130, y: 826, w: 820, h: 36, max: 22, lines: 1, cas: 'upper', track: 0.14 },
    { k: 'text', role: 'headline', face: 'soft', c: 'ink', x: 130, y: 876, w: 820, h: 250, max: 96, lines: 2, valign: 'middle', lh: 1.05 },
    { k: 'rect', c: 'accent', x: 130, y: 1140, w: 100, h: 6 },
    ...foot('accentDeep', 1172, 'ink'),
  ], wide: wideSplit('white', 'ink', 'soft', { rule: 'accent' }) },
];

export const PRO_BY_MANNER = { BEAUTY, CALM, FOOD, CAFE, CLEAN } as const;
export const PRO_RECIPES: Recipe[] = [...BEAUTY, ...CALM, ...FOOD, ...CAFE, ...CLEAN];
