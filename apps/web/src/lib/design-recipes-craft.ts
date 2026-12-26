/**
 * rt691 — TWENTY LOOKS MADE BY HAND, for every trade.
 *
 * The CEO's brief (26/12/2026): posts must read as made by a person at a
 * table — paper, tape, scissors, a pen, a rubber stamp — not as generated.
 * Each look here is one such gesture: a print taped down, three instant
 * photos dropped on a table, a torn edge, a brush swipe, an appointment card,
 * sticky notes, a film strip with a pen ring, cut-out letters, a stamp and a
 * tag, a notebook page, a two-ink print, a this-or-that, a pinned note, a
 * typed letter, a ticket stub, cut paper, an album page, a calendar leaf, a
 * washi-taped grid.
 *
 * As everywhere in the recipes, only the post's own words are drawn. The
 * mockups the CEO saw carried extra hand notes ("almond + gel"); a recipe may
 * not invent copy, so here the headline, the invitation, the shop and the
 * link carry the hand. Feed text boxes stay inside x 130–950 (rt627), so a
 * word and the paper it sits on turn about the same centre.
 */
import type { Layer, Recipe, Tone, Face } from './design-recipe';

const W = 1080; const H = 1350;
const KRAFT = '#D8C2A0'; const PRINT = '#FCFAF4'; const INK = '#2A211A'; const PEN = '#1F2A44'; const RED = '#C8463C';
const TAG = '#C9A877'; const PINK = '#F0A0AA'; const MINT = '#96D2BE';

/** The wide sheet of a look that sits on paper: the print taped at the left, the words at the right, in the look's own paper, ink and hand. */
const widePaper = (bg: Tone, ink: Tone, head: Face, o: { mark?: Tone; tape?: Tone; extra?: Layer[] } = {}): Layer[] => [
  { k: 'fill', c: bg }, { k: 'grain', a: 0.06 },
  { k: 'photo', x: 70, y: 96, w: 560, h: 700, rot: -3, polaroid: true }, { k: 'tape', x: 350, y: 98, w: 200, rot: 4, ...(o.tape ? { c: o.tape } : {}) },
  { k: 'text', role: 'salon', face: 'mono', c: ink, x: 700, y: 140, w: 440, h: 36, max: 22, lines: 1, cas: 'upper', track: 0.16 },
  { k: 'text', role: 'headline', face: head, c: ink, x: 700, y: 210, w: 440, h: 390, max: 84, lines: 4, valign: 'middle', lh: 1.04, ...(o.mark ? { mark: o.mark } : {}) },
  ...(o.extra ?? []),
  { k: 'text', role: 'cta', face: 'bodyBold', c: ink, x: 700, y: 640, w: 440, h: 46, max: 30, lines: 1, arrow: true },
  { k: 'text', role: 'link', face: 'mono', c: ink, x: 700, y: 712, w: 440, h: 32, max: 20, lines: 1 },
];
/** The wide sheet of a look that lies on the photo: the picture whole, a paper card at the right with the words. */
const wideCard = (card: Tone, ink: Tone, head: Face, o: { cas?: 'upper'; extra?: Layer[] } = {}): Layer[] => [
  { k: 'photo', x: 0, y: 0, w: 1200, h: 900 },
  { k: 'rect', c: card, x: 660, y: 136, w: 480, h: 630, rot: 2, shadow: true },
  { k: 'text', role: 'salon', face: 'mono', c: ink, x: 700, y: 184, w: 400, h: 36, max: 22, lines: 1, cas: 'upper', track: 0.16 },
  { k: 'text', role: 'headline', face: head, c: ink, x: 700, y: 250, w: 400, h: 330, max: 78, lines: 4, valign: 'middle', lh: 1.06, ...(o.cas ? { cas: o.cas } : {}) },
  ...(o.extra ?? []),
  { k: 'text', role: 'cta', face: 'bodyBold', c: ink, x: 700, y: 612, w: 400, h: 44, max: 28, lines: 1, arrow: true },
  { k: 'text', role: 'link', face: 'mono', c: ink, x: 700, y: 680, w: 400, h: 30, max: 18, lines: 1 },
];
const foot = (ink: Tone, y = 1226): Layer[] => [
  { k: 'text', role: 'cta', face: 'bodyBold', c: ink, x: 130, y, w: 440, h: 50, max: 34, lines: 1, arrow: true },
  { k: 'text', role: 'link', face: 'mono', c: ink, x: 560, y: y + 10, w: 390, h: 36, max: 22, lines: 1, align: 'right' },
];

export const CRAFT_RECIPES: Recipe[] = [
  { key: 'craft-taped-print', name: { vi: 'Ảnh in dán băng dính', en: 'Taped print' }, photos: [1, 1], seal: [0.72, 0.2], sealWide: [0.46, 0.26], layers: [
    { k: 'fill', c: KRAFT }, { k: 'grain', a: 0.08 },
    { k: 'photo', x: 120, y: 96, w: 800, h: 930, rot: -3, polaroid: true },
    { k: 'tape', x: 190, y: 104, w: 300, rot: -12 }, { k: 'tape', x: 850, y: 1010, w: 280, rot: -12 },
    { k: 'doodle', shape: 'arrow', c: INK, x: 800, y: 400, w: 170, h: 150, flip: true, t: 7 },
    { k: 'text', role: 'salon', face: 'mono', c: INK, x: 130, y: 44, w: 820, h: 36, max: 22, lines: 1, align: 'center', cas: 'upper', track: 0.18 },
    { k: 'text', role: 'headline', face: 'hand', c: INK, x: 170, y: 874, w: 700, h: 136, max: 84, lines: 2, rot: -3, align: 'center', valign: 'middle', lh: 1 },
    ...foot(INK, 1200),
    { k: 'doodle', shape: 'underline', c: RED, x: 130, y: 1256, w: 300, h: 40, t: 6 },
  ], wide: widePaper(KRAFT, INK, 'hand') },

  { key: 'craft-instant-stack', name: { vi: 'Ba ảnh lấy liền xếp chồng', en: 'Instant photo stack' }, photos: [1, 3], seal: [0.24, 0.4], sealWide: [0.46, 0.26], layers: [
    { k: 'fill', c: 'paper' }, { k: 'grain', a: 0.07 },
    { k: 'text', role: 'headline', face: 'softItalic', c: INK, x: 130, y: 64, w: 560, h: 230, max: 104, lines: 2, valign: 'middle', lh: 1 },
    { k: 'text', role: 'salon', face: 'mono', c: INK, x: 700, y: 96, w: 250, h: 80, max: 22, lines: 2, align: 'right', cas: 'upper', track: 0.1 },
    { k: 'photo', i: 0, x: 44, y: 356, w: 450, h: 540, rot: -7, polaroid: true },
    { k: 'photo', i: 2, x: 600, y: 372, w: 450, h: 540, rot: 9, polaroid: true },
    { k: 'photo', i: 1, x: 340, y: 610, w: 450, h: 540, rot: 4, polaroid: true },
    { k: 'tape', x: 566, y: 614, w: 210, rot: 3 },
    ...foot(INK, 1236),
  ], wide: widePaper('paper', INK, 'softItalic') },

  { key: 'craft-torn-edge', name: { vi: 'Mép giấy xé', en: 'Torn paper edge' }, photos: [1, 1], seal: [0.82, 0.2], sealWide: [0.14, 0.27], layers: [
    { k: 'photo', x: 0, y: 0, w: W, h: 940 },
    { k: 'torn', y: 860, c: 'paper', seed: 5 }, { k: 'grain', a: 0.05 },
    { k: 'text', role: 'salon', face: 'mono', c: 'cream', chip: 'ink', x: 142, y: 62, w: 600, h: 40, max: 24, lines: 1, cas: 'upper', track: 0.12 },
    { k: 'text', role: 'headline', face: 'soft', c: INK, x: 130, y: 930, w: 820, h: 220, max: 96, lines: 2, valign: 'middle', lh: 1.06 },
    { k: 'text', role: 'cta', face: 'hand', c: 'accentDeep', x: 130, y: 1176, w: 600, h: 84, max: 62, lines: 1, rot: -2, arrow: true },
    { k: 'doodle', shape: 'star', c: 'accentDeep', x: 836, y: 1168, w: 104, h: 104, t: 5 },
  ], wide: wideCard('paper', INK, 'soft') },

  { key: 'craft-shade-dabs', name: { vi: 'Vệt màu bên ảnh', en: 'Paint dabs' }, photos: [1, 1], seal: [0.3, 0.26], sealWide: [0.46, 0.26], layers: [
    { k: 'fill', c: 'paper' }, { k: 'grain', a: 0.07 },
    { k: 'text', role: 'salon', face: 'mono', c: INK, x: 130, y: 70, w: 700, h: 36, max: 22, lines: 1, cas: 'upper', track: 0.16 },
    { k: 'photo', x: 80, y: 170, w: 560, h: 670, rot: -4, border: 20, borderC: PRINT, shadow: true },
    { k: 'tape', x: 360, y: 160, w: 250, rot: 4 },
    { k: 'blob', c: 'accent', x: 720, y: 200, w: 270, h: 150, rot: -8, seed: 3 },
    { k: 'blob', c: 'accentSoft', x: 730, y: 430, w: 270, h: 150, rot: -8, seed: 5 },
    { k: 'blob', c: 'toneDeep', x: 716, y: 660, w: 270, h: 150, rot: -8, seed: 8 },
    { k: 'text', role: 'headline', face: 'hand', c: INK, x: 130, y: 900, w: 820, h: 270, max: 112, lines: 2, rot: -2, valign: 'middle', lh: 1 },
    ...foot(INK),
  ], wide: widePaper('paper', INK, 'hand', { extra: [{ k: 'blob', c: 'accent', x: 1010, y: 96, w: 150, h: 90, rot: -8, seed: 3 }] }) },

  { key: 'craft-brush-swipe', name: { vi: 'Vệt cọ làm nền chữ', en: 'Brush swipe' }, photos: [1, 1], seal: [0.8, 0.3], sealWide: [0.14, 0.27], layers: [
    { k: 'photo', x: 0, y: 0, w: W, h: H }, { k: 'scrim', side: 'bottom', size: 420, a: 0.55 },
    { k: 'blob', c: 'cream', x: -90, y: 740, w: 1260, h: 400, rot: -5, seed: 11, shadow: true },
    { k: 'text', role: 'salon', face: 'mono', c: 'cream', chip: 'ink', x: 142, y: 62, w: 600, h: 40, max: 24, lines: 1, cas: 'upper', track: 0.12 },
    { k: 'text', role: 'headline', face: 'hand', c: INK, x: 200, y: 820, w: 660, h: 240, max: 112, lines: 2, rot: -5, align: 'center', valign: 'middle', lh: 1 },
    { k: 'text', role: 'cta', face: 'hand', c: 'cream', x: 130, y: 1196, w: 820, h: 84, max: 62, lines: 1, rot: -2, shadow: true, arrow: true },
  ], wide: wideCard('cream', INK, 'hand') },

  { key: 'craft-appointment', name: { vi: 'Thẻ hẹn viết tay', en: 'Appointment card' }, photos: [1, 1], seal: [0.76, 0.2], sealWide: [0.46, 0.26], layers: [
    { k: 'fill', c: KRAFT }, { k: 'grain', a: 0.08 },
    { k: 'photo', x: 400, y: 64, w: 610, h: 730, rot: 5, polaroid: true },
    { k: 'rect', c: PRINT, x: 90, y: 690, w: 700, h: 480, rot: -4, shadow: true },
    { k: 'doodle', shape: 'clip', c: '#6B6F76', x: 700, y: 610, w: 64, h: 160, rot: 8, t: 6 },
    { k: 'text', role: 'salon', face: 'mono', c: INK, x: 150, y: 728, w: 580, h: 40, max: 24, lines: 1, rot: -4, cas: 'upper', track: 0.14 },
    { k: 'rect', c: INK, x: 150, y: 782, w: 580, h: 3, rot: -4 },
    { k: 'text', role: 'headline', face: 'hand', c: PEN, x: 150, y: 800, w: 580, h: 250, max: 92, lines: 3, rot: -4, valign: 'middle', lh: 1 },
    { k: 'text', role: 'cta', face: 'bodyBold', c: INK, x: 150, y: 1070, w: 580, h: 50, max: 32, lines: 1, rot: -4, arrow: true },
    { k: 'text', role: 'link', face: 'mono', c: INK, x: 130, y: 1256, w: 820, h: 34, max: 22, lines: 1, align: 'center' },
  ], wide: widePaper(KRAFT, INK, 'hand') },

  { key: 'craft-sticky-notes', name: { vi: 'Giấy nhớ dán quanh ảnh', en: 'Sticky notes' }, photos: [1, 1], seal: [0.26, 0.34], sealWide: [0.46, 0.26], layers: [
    { k: 'fill', c: 'paper' }, { k: 'grain', a: 0.07 },
    { k: 'text', role: 'salon', face: 'mono', c: INK, x: 130, y: 80, w: 820, h: 40, max: 24, lines: 1, cas: 'upper', track: 0.16 },
    { k: 'photo', x: 70, y: 230, w: 540, h: 680, rot: -3, border: 20, borderC: PRINT, shadow: true }, { k: 'tape', x: 340, y: 222, w: 240, rot: 5 },
    { k: 'rect', c: '#F7E27A', x: 560, y: 190, w: 420, h: 360, rot: 4, shadow: true },
    { k: 'text', role: 'headline', face: 'hand', c: INK, x: 590, y: 210, w: 360, h: 320, max: 84, lines: 4, rot: 4, valign: 'middle', lh: 1 },
    { k: 'rect', c: '#F4B8C4', x: 520, y: 640, w: 430, h: 280, rot: -5, shadow: true },
    { k: 'text', role: 'cta', face: 'hand', c: INK, x: 550, y: 660, w: 370, h: 240, max: 66, lines: 3, rot: -5, valign: 'middle', lh: 1 },
    { k: 'rect', c: '#B9D8EE', x: 250, y: 990, w: 330, h: 200, rot: 3, shadow: true },
    { k: 'doodle', shape: 'star', c: PEN, x: 366, y: 1040, w: 100, h: 100, t: 5 },
    { k: 'text', role: 'link', face: 'mono', c: INK, x: 600, y: 1250, w: 350, h: 34, max: 22, lines: 1, align: 'right' },
  ], wide: widePaper('paper', INK, 'hand', { mark: '#F7E27A' }) },

  { key: 'craft-film-ring', name: { vi: 'Dải phim khoanh bút đỏ', en: 'Film strip, pen ring' }, photos: [1, 3], seal: [0.16, 0.56], sealWide: [0.46, 0.26], layers: [
    { k: 'fill', c: 'paper' }, { k: 'grain', a: 0.07 },
    { k: 'text', role: 'salon', face: 'mono', c: INK, x: 130, y: 70, w: 820, h: 36, max: 22, lines: 1, cas: 'upper', track: 0.16 },
    { k: 'text', role: 'headline', face: 'softItalic', c: INK, x: 130, y: 130, w: 820, h: 260, max: 104, lines: 2, valign: 'middle', lh: 1 },
    { k: 'rect', c: '#1E1B18', x: 0, y: 450, w: W, h: 560, shadow: true },
    { k: 'checker', x: 0, y: 470, w: W, h: 36, n: 30, c1: '#1E1B18', c2: 'paper' }, { k: 'checker', x: 0, y: 956, w: W, h: 36, n: 30, c1: '#1E1B18', c2: 'paper' },
    { k: 'photo', i: 0, x: 36, y: 530, w: 320, h: 400 }, { k: 'photo', i: 1, x: 380, y: 530, w: 320, h: 400 }, { k: 'photo', i: 2, x: 724, y: 530, w: 320, h: 400 },
    { k: 'doodle', shape: 'circle', c: '#D23B2A', x: 346, y: 500, w: 388, h: 460, t: 9 },
    { k: 'text', role: 'cta', face: 'hand', c: '#D23B2A', x: 430, y: 1040, w: 520, h: 96, max: 72, lines: 1, rot: -4 },
    { k: 'text', role: 'link', face: 'mono', c: INK, x: 130, y: 1250, w: 820, h: 34, max: 22, lines: 1 },
  ], wide: widePaper('paper', INK, 'softItalic') },

  { key: 'craft-cut-letters', name: { vi: 'Chữ cắt dán từ báo', en: 'Cut-out letters' }, photos: [1, 1], seal: [0.78, 0.5], sealWide: [0.46, 0.26], layers: [
    { k: 'fill', c: '#ECE4D2' }, { k: 'sheet', kind: 'dots', c: 'toneDeep', x: 0, y: 0, w: W, h: H, gap: 28 }, { k: 'grain', a: 0.06 },
    { k: 'text', role: 'headline', face: 'display', c: INK, tiles: true, x: 130, y: 80, w: 820, h: 350, max: 132, min: 44, lines: 3, cas: 'upper', align: 'center', valign: 'middle', lh: 1.26 },
    { k: 'photo', x: 110, y: 480, w: 860, h: 620, rot: -2, shadow: true },
    { k: 'text', role: 'cta', face: 'hand', c: INK, x: 130, y: 1132, w: 640, h: 96, max: 72, lines: 1, rot: -3 },
    { k: 'text', role: 'salon', face: 'mono', c: INK, x: 520, y: 1256, w: 430, h: 36, max: 22, lines: 1, align: 'right', cas: 'upper', track: 0.12 },
  ], wide: widePaper('#ECE4D2', INK, 'display', { extra: [{ k: 'doodle', shape: 'underline', c: RED, x: 700, y: 596, w: 260, h: 34, t: 5 }] }) },

  { key: 'craft-rubber-stamp', name: { vi: 'Con dấu và thẻ giấy', en: 'Rubber stamp and tag' }, photos: [1, 1], seal: [0.72, 0.4], sealWide: [0.46, 0.26], layers: [
    { k: 'fill', c: 'paper' }, { k: 'grain', a: 0.07 },
    { k: 'ring', x: 70, y: 1090, r: 250, c: 'tone', w: 12 }, { k: 'ring', x: 70, y: 1090, r: 262, c: 'tone', w: 12 },
    { k: 'photo', shape: 'arch', x: 270, y: 80, w: 730, h: 900, shadow: true },
    { k: 'dot', x: 240, y: 290, r: 176, c: 'paper' }, { k: 'ring', x: 240, y: 290, r: 170, c: 'accentDeep', w: 7 }, { k: 'ring', x: 240, y: 290, r: 150, c: 'accentDeep', w: 3 },
    { k: 'text', role: 'salon', face: 'display', c: 'accentDeep', x: 130, y: 230, w: 220, h: 120, max: 54, lines: 2, rot: -14, align: 'center', valign: 'middle', cas: 'upper', lh: 1.04 },
    { k: 'tag', c: TAG, x: 110, y: 1010, w: 760, h: 140, rot: -3 },
    { k: 'text', role: 'headline', face: 'hand', c: '#2B2118', x: 150, y: 1010, w: 680, h: 140, pad: 60, max: 84, lines: 2, rot: -3, align: 'center', valign: 'middle', lh: 0.98 },
    ...foot(INK, 1230),
  ], wide: widePaper('paper', INK, 'hand', { extra: [{ k: 'ring', x: 1080, y: 150, r: 60, c: 'accentDeep', w: 5 }] }) },

  { key: 'craft-notebook', name: { vi: 'Trang sổ tay ghi chú', en: 'Notebook page' }, photos: [1, 1], seal: [0.66, 0.5], sealWide: [0.46, 0.26], layers: [
    { k: 'fill', c: '#FBF9F1' }, { k: 'sheet', kind: 'grid', c: '#8FAED2', x: 0, y: 0, w: W, h: H, gap: 58 },
    { k: 'rect', c: RED, a: 0.6, x: 112, y: 0, w: 5, h: H },
    { k: 'text', role: 'headline', face: 'hand', c: PEN, mark: '#FADC3C', x: 150, y: 70, w: 780, h: 290, max: 108, lines: 2, valign: 'middle', lh: 1.08 },
    { k: 'photo', x: 470, y: 420, w: 450, h: 540, rot: 5, border: 18, borderC: PRINT, shadow: true }, { k: 'tape', x: 700, y: 412, w: 220, rot: -6 },
    { k: 'doodle', shape: 'check', c: RED, x: 156, y: 470, w: 96, h: 86, t: 8 },
    { k: 'text', role: 'cta', face: 'hand', c: RED, x: 150, y: 580, w: 300, h: 330, max: 74, lines: 4, rot: -3, valign: 'middle', lh: 1 },
    { k: 'doodle', shape: 'arrow', c: RED, x: 250, y: 930, w: 260, h: 120, t: 6 },
    { k: 'text', role: 'salon', face: 'mono', c: PEN, x: 150, y: 1256, w: 420, h: 36, max: 22, lines: 1, cas: 'upper', track: 0.12 },
    { k: 'text', role: 'link', face: 'mono', c: PEN, x: 580, y: 1256, w: 370, h: 36, max: 22, lines: 1, align: 'right' },
  ], wide: widePaper('#FBF9F1', PEN, 'hand', { mark: '#FADC3C' }) },

  { key: 'craft-riso', name: { vi: 'In hai màu, in lệch khuôn', en: 'Two-ink print' }, photos: [1, 1], seal: [0.74, 0.3], sealWide: [0.46, 0.26], layers: [
    { k: 'fill', c: '#F3E9D2' }, { k: 'grain', a: 0.08 },
    { k: 'rect', c: '#2B59C3', x: 92, y: 262, w: 820, h: 880 },
    { k: 'photo', x: 126, y: 230, w: 820, h: 880, duo: ['#23356F', '#F6A893'] },
    { k: 'text', role: 'headline', face: 'display', c: '#F0563A', echo: '#2B59C3', x: 130, y: 44, w: 820, h: 180, max: 168, min: 56, lines: 2, cas: 'upper', valign: 'middle', lh: 1 },
    { k: 'sheet', kind: 'dots', c: '#2B59C3', x: 92, y: 1156, w: 230, h: 70, gap: 26 },
    { k: 'text', role: 'cta', face: 'display', c: '#2B59C3', echo: '#F0563A', x: 430, y: 1150, w: 520, h: 120, max: 92, min: 34, lines: 1, rot: -3, align: 'right', cas: 'upper' },
    { k: 'text', role: 'salon', face: 'mono', c: '#23304F', x: 130, y: 1244, w: 290, h: 60, max: 22, lines: 2, cas: 'upper', track: 0.1 },
  ], wide: [
    { k: 'fill', c: '#F3E9D2' }, { k: 'grain', a: 0.08 },
    { k: 'rect', c: '#2B59C3', x: 56, y: 124, w: 560, h: 680 }, { k: 'photo', x: 80, y: 100, w: 560, h: 680, duo: ['#23356F', '#F6A893'] },
    { k: 'text', role: 'salon', face: 'mono', c: '#23304F', x: 700, y: 140, w: 440, h: 36, max: 22, lines: 1, cas: 'upper', track: 0.16 },
    { k: 'text', role: 'headline', face: 'display', c: '#F0563A', echo: '#2B59C3', x: 700, y: 210, w: 440, h: 390, max: 120, lines: 3, cas: 'upper', valign: 'middle', lh: 1.02 },
    { k: 'text', role: 'cta', face: 'bodyBold', c: '#23304F', x: 700, y: 640, w: 440, h: 46, max: 30, lines: 1, arrow: true },
    { k: 'text', role: 'link', face: 'mono', c: '#23304F', x: 700, y: 712, w: 440, h: 32, max: 20, lines: 1 },
  ] },

  { key: 'craft-this-or-that', name: { vi: 'Chọn một trong hai', en: 'This or that' }, photos: [2, 2], seal: [0.26, 0.4], sealWide: [0.46, 0.26], layers: [
    { k: 'fill', c: 'paper' }, { k: 'grain', a: 0.07 },
    { k: 'text', role: 'headline', face: 'hand', c: INK, x: 130, y: 56, w: 820, h: 210, max: 120, lines: 2, rot: -2, align: 'center', valign: 'middle', lh: 1 },
    { k: 'photo', i: 0, x: 64, y: 310, w: 450, h: 560, rot: -4, border: 20, borderC: PRINT, shadow: true },
    { k: 'photo', i: 1, x: 566, y: 330, w: 450, h: 560, rot: 3, border: 20, borderC: PRINT, shadow: true },
    { k: 'tape', x: 290, y: 298, w: 220, rot: 3 }, { k: 'tape', x: 790, y: 318, w: 220, rot: -5 },
    { k: 'doodle', shape: 'box', c: INK, x: 240, y: 960, w: 100, h: 100, t: 7 }, { k: 'doodle', shape: 'box', c: INK, x: 740, y: 972, w: 100, h: 100, t: 7 },
    { k: 'doodle', shape: 'check', c: '#D23B2A', x: 748, y: 940, w: 130, h: 116, t: 9 },
    { k: 'text', role: 'cta', face: 'hand', c: 'accentDeep', x: 130, y: 1110, w: 820, h: 96, max: 72, lines: 1, rot: -1, align: 'center' },
    { k: 'text', role: 'salon', face: 'mono', c: INK, x: 130, y: 1256, w: 820, h: 36, max: 22, lines: 1, align: 'center', cas: 'upper', track: 0.16 },
  ], wide: widePaper('paper', INK, 'hand', { extra: [{ k: 'doodle', shape: 'check', c: '#D23B2A', x: 1040, y: 110, w: 90, h: 80, t: 8 }] }) },

  { key: 'craft-pinned-note', name: { vi: 'Mảnh giấy ghim trên ảnh', en: 'Pinned note' }, photos: [1, 1], seal: [0.84, 0.14], sealWide: [0.14, 0.27], layers: [
    { k: 'photo', x: 0, y: 0, w: W, h: H, dim: 0.16 },
    { k: 'rect', c: '#FBF7EC', x: 140, y: 380, w: 800, h: 640, rot: 2, shadow: true },
    { k: 'dot', x: 546, y: 394, r: 28, c: RED }, { k: 'dot', x: 538, y: 386, r: 9, c: '#E58A80' },
    { k: 'text', role: 'salon', face: 'mono', c: '#5B4A44', x: 190, y: 444, w: 700, h: 40, max: 24, lines: 1, rot: 2, cas: 'upper', track: 0.16 },
    { k: 'text', role: 'headline', face: 'hand', c: PEN, x: 190, y: 500, w: 700, h: 380, max: 104, lines: 4, rot: 2, valign: 'middle', lh: 1.02 },
    { k: 'text', role: 'cta', face: 'hand', c: 'accentDeep', x: 190, y: 896, w: 700, h: 84, max: 60, lines: 1, rot: 2, align: 'right', arrow: true },
    { k: 'text', role: 'link', face: 'mono', c: 'cream', chip: 'ink', x: 142, y: 1250, w: 600, h: 36, max: 22, lines: 1 },
  ], wide: wideCard('#FBF7EC', PEN, 'hand', { extra: [{ k: 'dot', x: 900, y: 150, r: 20, c: RED }] }) },

  { key: 'craft-typed-letter', name: { vi: 'Lá thư đánh máy kẹp ảnh', en: 'Typed letter' }, photos: [1, 1], seal: [0.74, 0.62], sealWide: [0.46, 0.26], layers: [
    { k: 'fill', c: KRAFT }, { k: 'grain', a: 0.08 },
    { k: 'rect', c: PRINT, x: 80, y: 110, w: 680, h: 800, rot: -2, shadow: true },
    { k: 'doodle', shape: 'clip', c: '#6B6F76', x: 124, y: 50, w: 64, h: 160, rot: -6, t: 6 },
    { k: 'text', role: 'headline', face: 'mono', c: '#2B241E', x: 140, y: 190, w: 560, h: 460, max: 78, lines: 6, rot: -2, valign: 'middle', lh: 1.3 },
    { k: 'text', role: 'salon', face: 'hand', c: PEN, x: 140, y: 700, w: 400, h: 130, max: 84, lines: 1, rot: -6 },
    { k: 'photo', x: 560, y: 560, w: 450, h: 550, rot: 6, polaroid: true },
    { k: 'text', role: 'cta', face: 'hand', c: INK, x: 130, y: 1140, w: 700, h: 100, max: 80, lines: 1, rot: -2 },
    { k: 'text', role: 'link', face: 'mono', c: INK, x: 130, y: 1262, w: 820, h: 34, max: 22, lines: 1, align: 'right' },
  ], wide: widePaper(KRAFT, INK, 'mono') },

  { key: 'craft-paper-ticket', name: { vi: 'Vé giấy có lỗ bấm', en: 'Paper ticket' }, photos: [1, 1], seal: [0.8, 0.3], sealWide: [0.14, 0.27], layers: [
    { k: 'photo', x: 0, y: 0, w: W, h: H }, { k: 'scrim', side: 'bottom', size: 520, a: 0.45 },
    { k: 'text', role: 'salon', face: 'mono', c: 'cream', chip: 'ink', x: 142, y: 62, w: 600, h: 40, max: 24, lines: 1, cas: 'upper', track: 0.12 },
    { k: 'stub', c: '#F6EFE0', x: 80, y: 790, w: 920, h: 390, rot: -3, cut: 690 },
    { k: 'text', role: 'headline', face: 'display', c: '#B5361E', x: 150, y: 836, w: 560, h: 210, max: 124, min: 44, lines: 2, rot: -3, cas: 'upper', valign: 'middle', lh: 1.04 },
    { k: 'text', role: 'cta', face: 'mono', c: '#2B241E', x: 150, y: 1064, w: 560, h: 74, max: 28, lines: 2, rot: -3 },
    { k: 'doodle', shape: 'star', c: '#2B241E', x: 806, y: 900, w: 130, h: 130, rot: -3, t: 6 },
  ], wide: wideCard('#F6EFE0', '#2B241E', 'display', { cas: 'upper' }) },

  { key: 'craft-paper-cut', name: { vi: 'Giấy màu cắt kéo', en: 'Cut paper shapes' }, photos: [1, 1], seal: [0.64, 0.3], sealWide: [0.46, 0.26], layers: [
    { k: 'fill', c: '#E7D9C4' }, { k: 'grain', a: 0.07 },
    { k: 'blob', c: 'accent', x: -120, y: -100, w: 720, h: 680, seed: 2 },
    { k: 'blob', c: '#E0B040', x: 640, y: 700, w: 540, h: 500, seed: 6 },
    { k: 'blob', c: '#6E7B4B', x: 80, y: 770, w: 280, h: 480, rot: 18, seed: 9 },
    { k: 'photo', shape: 'circle', x: 240, y: 170, w: 660, h: 660, border: 18, borderC: PRINT, shadow: true },
    { k: 'text', role: 'salon', face: 'mono', c: 'onAccent', x: 130, y: 64, w: 380, h: 36, max: 22, lines: 1, cas: 'upper', track: 0.14 },
    { k: 'text', role: 'headline', face: 'soft', c: INK, x: 420, y: 880, w: 530, h: 280, max: 92, lines: 3, valign: 'middle', lh: 1.06 },
    { k: 'text', role: 'cta', face: 'bodyBold', c: INK, x: 420, y: 1190, w: 530, h: 50, max: 32, lines: 1, arrow: true },
  ], wide: widePaper('#E7D9C4', INK, 'soft', { extra: [{ k: 'blob', c: 'accent', x: 1010, y: 60, w: 170, h: 150, seed: 2 }] }) },

  { key: 'craft-specimen', name: { vi: 'Ảnh gắn góc, nhãn giấy', en: 'Album page with label' }, photos: [1, 1], seal: [0.74, 0.2], sealWide: [0.46, 0.26], layers: [
    { k: 'fill', c: 'paper' }, { k: 'grain', a: 0.07 },
    { k: 'rect', c: INK, a: 0.4, stroke: 2, x: 32, y: 32, w: 1016, h: 1286 },
    { k: 'text', role: 'salon', face: 'mono', c: INK, x: 130, y: 62, w: 820, h: 36, max: 22, lines: 1, align: 'center', cas: 'upper', track: 0.2 },
    { k: 'photo', x: 160, y: 130, w: 760, h: 720 },
    { k: 'corners', c: INK, x: 144, y: 114, w: 792, h: 752, size: 76 },
    { k: 'tag', c: TAG, x: 150, y: 910, w: 780, h: 250, rot: -2 },
    { k: 'text', role: 'headline', face: 'hand', c: PEN, x: 150, y: 910, w: 780, h: 250, pad: 170, max: 92, lines: 3, rot: -2, align: 'center', valign: 'middle', lh: 1 },
    ...foot(INK, 1230),
  ], wide: widePaper('paper', INK, 'hand') },

  { key: 'craft-calendar', name: { vi: 'Tờ lịch xé', en: 'Calendar leaf' }, photos: [1, 1], seal: [0.22, 0.8], sealWide: [0.46, 0.26], layers: [
    { k: 'fill', c: KRAFT }, { k: 'grain', a: 0.08 },
    { k: 'rect', c: PRINT, x: 380, y: 84, w: 600, h: 720, shadow: true },
    { k: 'rect', c: 'accent', x: 380, y: 84, w: 600, h: 150 }, { k: 'zigzag', x: 380, y: 806, w: 600, c: KRAFT },
    { k: 'text', role: 'salon', face: 'display', c: 'onAccent', x: 410, y: 104, w: 540, h: 110, max: 84, min: 30, lines: 1, align: 'center', valign: 'middle', cas: 'upper' },
    { k: 'text', role: 'headline', face: 'hand', c: PEN, x: 420, y: 262, w: 520, h: 380, max: 100, lines: 4, valign: 'middle', lh: 1.02 },
    { k: 'text', role: 'cta', face: 'hand', c: RED, x: 420, y: 660, w: 520, h: 84, max: 60, lines: 1 },
    { k: 'photo', x: 64, y: 806, w: 400, h: 460, rot: -6, border: 18, borderC: PRINT, shadow: true }, { k: 'tape', x: 240, y: 800, w: 220, rot: 4 },
    { k: 'doodle', shape: 'circle', c: RED, x: 560, y: 960, w: 360, h: 150, t: 7 },
    { k: 'text', role: 'link', face: 'mono', c: INK, x: 580, y: 1016, w: 320, h: 40, max: 24, lines: 1, align: 'center' },
  ], wide: widePaper(KRAFT, INK, 'hand') },

  { key: 'craft-washi-grid', name: { vi: 'Lưới ảnh dán băng washi', en: 'Washi-taped grid' }, photos: [1, 3], seal: [0.28, 0.24], sealWide: [0.46, 0.26], layers: [
    { k: 'fill', c: 'paper' }, { k: 'grain', a: 0.07 },
    { k: 'photo', i: 0, x: 70, y: 76, w: 430, h: 460, rot: -2, border: 16, borderC: PRINT, shadow: true },
    { k: 'photo', i: 1, x: 572, y: 104, w: 430, h: 460, rot: 2, border: 16, borderC: PRINT, shadow: true },
    { k: 'photo', i: 2, x: 80, y: 660, w: 430, h: 460, rot: 1.5, border: 16, borderC: PRINT, shadow: true },
    { k: 'photo', i: 0, x: 564, y: 690, w: 430, h: 460, rot: -3, zoom: 1.7, border: 16, borderC: PRINT, shadow: true },
    { k: 'tape', x: 286, y: 64, w: 240, rot: -4, c: PINK }, { k: 'tape', x: 790, y: 92, w: 240, rot: 5, c: MINT },
    { k: 'tape', x: 290, y: 1128, w: 240, rot: 3, c: MINT }, { k: 'tape', x: 780, y: 1158, w: 240, rot: -4, c: PINK },
    { k: 'tag', c: TAG, x: 170, y: 540, w: 740, h: 140, rot: -4 },
    { k: 'text', role: 'headline', face: 'hand', c: '#2B2118', x: 170, y: 540, w: 740, h: 140, pad: 110, max: 84, lines: 2, rot: -4, align: 'center', valign: 'middle', lh: 0.98 },
    { k: 'text', role: 'salon', face: 'mono', c: INK, x: 130, y: 1262, w: 400, h: 36, max: 22, lines: 1, cas: 'upper', track: 0.12 },
    { k: 'text', role: 'cta', face: 'bodyBold', c: INK, x: 540, y: 1252, w: 410, h: 50, max: 32, lines: 1, align: 'right', arrow: true },
  ], wide: widePaper('paper', INK, 'hand', { tape: PINK }) },
];
