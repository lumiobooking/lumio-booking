/**
 * rt610 — looks for the other trades. The twenty nail recipes are mostly not
 * about nails at all (a polaroid, a magazine cover, an arch), so every trade
 * wears the ones that suit its manner (the API says which); these eight are
 * the ones a nail salon would NOT wear: a paper slip and a dark plate for
 * food, kraft paper for a café, a still band and a soft split for a spa, a
 * tight crop for lashes and hair, a clean white card for a clinic or a service.
 */
import type { Recipe } from './design-recipe';

const M = 64; const W = 1080; const IN = W - M * 2;
const PAPER = '#FBF6EA'; const KRAFT = '#C9A97A'; const KRAFT_INK = '#3B2E1E';

export const MORE_RECIPES: Recipe[] = [
  { key: 'close-bands', name: { vi: 'Dải ảnh cận cảnh', en: 'Close-up bands' }, photos: [1, 2], seal: [0.86, 0.34], sealWide: [0.9, 0.3], layers: [
    { k: 'fill', c: 'toneDeep' }, { k: 'grain', a: 0.06 },
    { k: 'text', role: 'headline', face: 'fineItalic', c: 'cream', x: M, y: 60, w: IN, h: 200, max: 100, lines: 2, align: 'center', valign: 'middle', lh: 1 },
    { k: 'photo', i: 0, x: 0, y: 286, w: W, h: 560 },
    { k: 'text', role: 'cta', face: 'bodyBold', c: 'accentSoft', x: M, y: 884, w: 520, h: 48, max: 32, lines: 1, arrow: true },
    { k: 'text', role: 'salon', face: 'mono', c: 'tone', x: 560, y: 892, w: 456, h: 36, max: 22, lines: 1, align: 'right', cas: 'upper', track: 0.16 },
    { k: 'photo', i: 1, x: 0, y: 970, w: W, h: 380, zoom: 1.5 },
  ], wide: [
    { k: 'fill', c: 'toneDeep' }, { k: 'grain', a: 0.06 },
    { k: 'photo', i: 0, x: 0, y: 0, w: 1200, h: 480 },
    { k: 'text', role: 'headline', face: 'fineItalic', c: 'cream', x: 60, y: 506, w: 720, h: 190, max: 82, lines: 2, valign: 'middle', lh: 1 },
    { k: 'text', role: 'salon', face: 'mono', c: 'tone', x: 800, y: 530, w: 340, h: 34, max: 20, lines: 1, align: 'right', cas: 'upper', track: 0.16 },
    { k: 'text', role: 'cta', face: 'bodyBold', c: 'accentSoft', x: 60, y: 716, w: 700, h: 46, max: 30, lines: 1, arrow: true },
  ] },
  { key: 'soft-split', name: { vi: 'Nửa màu, nửa ảnh', en: 'Soft split' }, photos: [1, 1], seal: [0.84, 0.16], sealWide: [0.88, 0.27], layers: [
    { k: 'fill', c: 'accentSoft' }, { k: 'grain', a: 0.04 },
    { k: 'photo', x: 500, y: 0, w: 580, h: 1350 },
    { k: 'ring', x: 500, y: 1130, r: 130, c: 'accent', w: 3 },
    { k: 'text', role: 'salon', face: 'mono', c: 'accentDeep', x: M, y: 80, w: 390, h: 80, max: 24, lines: 2, cas: 'upper', track: 0.16 },
    { k: 'text', role: 'headline', face: 'soft', c: 'accentDeep', x: M, y: 220, w: 396, h: 720, max: 84, min: 40, lines: 7, valign: 'middle', lh: 1.1 },
    { k: 'text', role: 'cta', face: 'bodyBold', c: 'accentDeep', x: M, y: 1010, w: 330, h: 100, max: 32, lines: 2, arrow: true },
    { k: 'text', role: 'link', face: 'mono', c: 'accentDeep', x: M, y: 1264, w: 400, h: 32, max: 20, lines: 1 },
  ], wide: [
    { k: 'fill', c: 'accentSoft' }, { k: 'grain', a: 0.04 },
    { k: 'photo', x: 580, y: 0, w: 620, h: 900 },
    { k: 'text', role: 'salon', face: 'mono', c: 'accentDeep', x: 60, y: 140, w: 470, h: 34, max: 20, lines: 1, cas: 'upper', track: 0.16 },
    { k: 'text', role: 'headline', face: 'soft', c: 'accentDeep', x: 60, y: 200, w: 470, h: 420, max: 74, lines: 5, valign: 'middle', lh: 1.1 },
    { k: 'text', role: 'cta', face: 'bodyBold', c: 'accentDeep', x: 60, y: 650, w: 470, h: 46, max: 30, lines: 1, arrow: true },
    { k: 'text', role: 'link', face: 'mono', c: 'accentDeep', x: 60, y: 720, w: 470, h: 30, max: 18, lines: 1 },
  ] },
  { key: 'calm-band', name: { vi: 'Dải chữ tĩnh', en: 'Still band' }, photos: [1, 1], seal: [0.84, 0.22], sealWide: [0.9, 0.3], layers: [
    { k: 'photo', x: 0, y: 0, w: W, h: 1350 }, { k: 'scrim', side: 'top', size: 300, a: 0.5 },
    { k: 'text', role: 'salon', face: 'fine', c: 'cream', x: 110, y: 70, w: 860, h: 52, max: 36, lines: 1, align: 'center', cas: 'upper', track: 0.3 },
    { k: 'rect', c: 'cream', a: 0.95, x: 0, y: 880, w: W, h: 310 },
    { k: 'text', role: 'headline', face: 'fine', c: 'ink', x: 90, y: 900, w: 900, h: 190, max: 94, lines: 2, align: 'center', valign: 'middle', lh: 1 },
    { k: 'text', role: 'cta', face: 'body', c: 'accentDeep', x: 90, y: 1112, w: 900, h: 40, max: 26, lines: 1, align: 'center', cas: 'upper', track: 0.14, arrow: true },
  ], wide: [
    { k: 'photo', x: 0, y: 0, w: 1200, h: 900 }, { k: 'scrim', side: 'top', size: 340, a: 0.55 },
    { k: 'text', role: 'salon', face: 'fine', c: 'cream', x: 100, y: 136, w: 1000, h: 44, max: 30, lines: 1, align: 'center', cas: 'upper', track: 0.3 },
    { k: 'rect', c: 'cream', a: 0.95, x: 0, y: 500, w: 1200, h: 250 },
    { k: 'text', role: 'headline', face: 'fine', c: 'ink', x: 100, y: 514, w: 1000, h: 156, max: 80, lines: 2, align: 'center', valign: 'middle', lh: 1 },
    { k: 'text', role: 'cta', face: 'body', c: 'accentDeep', x: 100, y: 690, w: 1000, h: 36, max: 24, lines: 1, align: 'center', cas: 'upper', track: 0.14, arrow: true },
  ] },
  { key: 'paper-slip', name: { vi: 'Phiếu giấy ghi món', en: 'Paper slip' }, photos: [1, 1], seal: [0.84, 0.16], sealWide: [0.14, 0.27], layers: [
    { k: 'photo', x: 0, y: 0, w: W, h: 1350 },
    { k: 'rect', c: PAPER, x: 76, y: 690, w: 650, h: 570 }, { k: 'tape', x: 400, y: 690, w: 230, rot: -4 },
    { k: 'text', role: 'salon', face: 'display', c: 'ink', x: 116, y: 742, w: 570, h: 64, max: 56, lines: 1, cas: 'upper' },
    { k: 'rect', c: 'ink', x: 116, y: 820, w: 570, h: 3 },
    { k: 'text', role: 'headline', face: 'mono', c: 'ink', x: 116, y: 840, w: 570, h: 256, max: 54, lines: 4, valign: 'middle', lh: 1.14 },
    { k: 'rect', c: 'ink', x: 116, y: 1112, w: 570, h: 3 },
    { k: 'text', role: 'cta', face: 'bodyBold', c: 'ink', x: 116, y: 1134, w: 570, h: 46, max: 30, lines: 1, arrow: true },
    { k: 'text', role: 'link', face: 'mono', c: 'ink', x: 116, y: 1196, w: 570, h: 30, max: 20, lines: 1 },
  ], wide: [
    { k: 'photo', x: 0, y: 0, w: 1200, h: 900 },
    { k: 'rect', c: PAPER, x: 660, y: 136, w: 480, h: 630 }, { k: 'tape', x: 900, y: 136, w: 200, rot: -4 },
    { k: 'text', role: 'salon', face: 'display', c: 'ink', x: 692, y: 180, w: 416, h: 56, max: 48, lines: 1, cas: 'upper' },
    { k: 'rect', c: 'ink', x: 692, y: 250, w: 416, h: 3 },
    { k: 'text', role: 'headline', face: 'mono', c: 'ink', x: 692, y: 268, w: 416, h: 310, max: 44, lines: 5, valign: 'middle', lh: 1.14 },
    { k: 'rect', c: 'ink', x: 692, y: 594, w: 416, h: 3 },
    { k: 'text', role: 'cta', face: 'bodyBold', c: 'ink', x: 692, y: 614, w: 416, h: 44, max: 28, lines: 1, arrow: true },
    { k: 'text', role: 'link', face: 'mono', c: 'ink', x: 692, y: 680, w: 416, h: 30, max: 18, lines: 1 },
  ] },
  { key: 'dark-plate', name: { vi: 'Ảnh tròn nền tối', en: 'Plate on dark' }, photos: [1, 1], seal: [0.8, 0.27], sealWide: [0.12, 0.27], layers: [
    { k: 'fill', c: '#141210' }, { k: 'grain', a: 0.06 },
    { k: 'text', role: 'headline', face: 'display', c: 'cream', x: M, y: 56, w: IN, h: 200, max: 150, min: 60, lines: 2, align: 'center', valign: 'middle', cas: 'upper', lh: 1.02 },
    { k: 'photo', shape: 'circle', x: 150, y: 284, w: 780, h: 780, border: 10, borderC: 'accent' },
    { k: 'star', x: 944, y: 1090, r: 56, c: 'accent' },
    { k: 'text', role: 'salon', face: 'hand', c: 'accentSoft', x: M, y: 1080, w: 560, h: 90, max: 62, lines: 1, rot: -3 },
    { k: 'text', role: 'cta', face: 'bodyBold', c: 'onAccent', chip: 'accent', x: M + 12, y: 1218, w: 480, h: 44, max: 28, lines: 1, arrow: true },
    { k: 'text', role: 'link', face: 'mono', c: 'cream', x: 540, y: 1226, w: 476, h: 34, max: 20, lines: 1, align: 'right' },
  ], wide: [
    { k: 'fill', c: '#141210' }, { k: 'grain', a: 0.06 },
    { k: 'photo', shape: 'circle', x: 70, y: 120, w: 660, h: 660, border: 8, borderC: 'accent' },
    { k: 'text', role: 'headline', face: 'display', c: 'cream', x: 800, y: 140, w: 350, h: 410, max: 108, min: 44, lines: 5, cas: 'upper', lh: 1.03 },
    { k: 'text', role: 'salon', face: 'hand', c: 'accentSoft', x: 800, y: 566, w: 350, h: 100, max: 44, lines: 2, lh: 1 },
    { k: 'text', role: 'cta', face: 'bodyBold', c: 'onAccent', chip: 'accent', x: 812, y: 706, w: 330, h: 40, max: 26, lines: 1, arrow: true },
  ] },
  { key: 'sticker-type', name: { vi: 'Chữ dán nổi', en: 'Sticker type' }, photos: [1, 1], seal: [0.82, 0.3], sealWide: [0.9, 0.3], layers: [
    { k: 'photo', x: 0, y: 0, w: W, h: 1350 }, { k: 'scrim', side: 'bottom', size: 640, a: 0.5 },
    { k: 'text', role: 'salon', face: 'mono', c: 'ink', chip: 'cream', x: M + 12, y: 60, w: 700, h: 40, max: 24, lines: 1, cas: 'upper', track: 0.12 },
    { k: 'text', role: 'headline', face: 'display', c: 'onAccent', chip: 'accent', x: 100, y: 800, w: 880, h: 360, rot: -2, max: 112, min: 50, lines: 3, cas: 'upper', valign: 'bottom', lh: 1.3 },
    { k: 'text', role: 'cta', face: 'bodyBold', c: 'ink', chip: 'cream', x: M + 12, y: 1236, w: 600, h: 46, max: 30, lines: 1, arrow: true },
  ], wide: [
    { k: 'photo', x: 0, y: 0, w: 1200, h: 900 }, { k: 'scrim', side: 'left', size: 820, a: 0.5 },
    { k: 'text', role: 'salon', face: 'mono', c: 'ink', chip: 'cream', x: 80, y: 140, w: 600, h: 34, max: 20, lines: 1, cas: 'upper', track: 0.12 },
    { k: 'text', role: 'headline', face: 'display', c: 'onAccent', chip: 'accent', x: 100, y: 300, w: 760, h: 370, rot: -2, max: 92, min: 44, lines: 3, cas: 'upper', valign: 'bottom', lh: 1.3 },
    { k: 'text', role: 'cta', face: 'bodyBold', c: 'ink', chip: 'cream', x: 80, y: 716, w: 600, h: 42, max: 26, lines: 1, arrow: true },
  ] },
  { key: 'kraft-label', name: { vi: 'Nhãn giấy kraft', en: 'Kraft label' }, photos: [1, 1], seal: [0.82, 0.15], sealWide: [0.12, 0.27], layers: [
    { k: 'fill', c: KRAFT }, { k: 'grain', a: 0.09 },
    { k: 'photo', shape: 'round', r: 18, x: 90, y: 84, w: 900, h: 770, rot: 1, border: 12, borderC: '#F7F0E2', shadow: true },
    { k: 'rect', c: '#F7F0E2', x: 150, y: 790, w: 780, h: 390, r: 14, rot: -1.5 }, { k: 'rect', c: KRAFT_INK, stroke: 2, x: 172, y: 812, w: 736, h: 346, r: 8, rot: -1.5 },
    { k: 'text', role: 'salon', face: 'mono', c: KRAFT_INK, x: 200, y: 846, w: 680, h: 36, rot: -1.5, max: 22, lines: 1, align: 'center', cas: 'upper', track: 0.2 },
    { k: 'text', role: 'headline', face: 'soft', c: KRAFT_INK, x: 200, y: 894, w: 680, h: 176, rot: -1.5, max: 72, lines: 2, align: 'center', valign: 'middle' },
    { k: 'text', role: 'cta', face: 'bodyBold', c: KRAFT_INK, x: 200, y: 1084, w: 680, h: 44, rot: -1.5, max: 28, lines: 1, align: 'center', arrow: true },
    { k: 'text', role: 'link', face: 'mono', c: KRAFT_INK, x: M, y: 1250, w: IN, h: 34, max: 22, lines: 1, align: 'center' },
  ], wide: [
    { k: 'fill', c: KRAFT }, { k: 'grain', a: 0.09 },
    { k: 'photo', shape: 'round', r: 16, x: 70, y: 110, w: 600, h: 680, rot: -1, border: 10, borderC: '#F7F0E2', shadow: true },
    { k: 'rect', c: '#F7F0E2', x: 640, y: 200, w: 500, h: 500, r: 12, rot: 1.5 }, { k: 'rect', c: KRAFT_INK, stroke: 2, x: 658, y: 218, w: 464, h: 464, r: 8, rot: 1.5 },
    { k: 'text', role: 'salon', face: 'mono', c: KRAFT_INK, x: 690, y: 256, w: 400, h: 34, rot: 1.5, max: 20, lines: 1, align: 'center', cas: 'upper', track: 0.2 },
    { k: 'text', role: 'headline', face: 'soft', c: KRAFT_INK, x: 690, y: 306, w: 400, h: 270, rot: 1.5, max: 58, lines: 4, align: 'center', valign: 'middle' },
    { k: 'text', role: 'cta', face: 'bodyBold', c: KRAFT_INK, x: 690, y: 600, w: 400, h: 42, rot: 1.5, max: 26, lines: 1, align: 'center', arrow: true },
  ] },
  { key: 'clean-card', name: { vi: 'Thẻ trắng gọn', en: 'Clean white card' }, photos: [1, 1], seal: [0.84, 0.15], sealWide: [0.12, 0.27], layers: [
    { k: 'fill', c: 'accentSoft' },
    { k: 'photo', shape: 'round', r: 40, x: M, y: M, w: IN, h: 790 },
    { k: 'rect', c: 'white', x: M, y: 740, w: 770, h: 480, r: 28 },
    { k: 'dot', x: 128, y: 806, r: 14, c: 'accent' },
    { k: 'text', role: 'salon', face: 'mono', c: 'accentDeep', x: 158, y: 788, w: 630, h: 36, max: 22, lines: 1, cas: 'upper', track: 0.14 },
    { k: 'text', role: 'headline', face: 'bodyBold', c: 'ink', x: 112, y: 846, w: 680, h: 240, max: 68, lines: 3, valign: 'middle', lh: 1.14 },
    { k: 'text', role: 'cta', face: 'bodyBold', c: 'onAccent', chip: 'accent', x: 124, y: 1122, w: 600, h: 44, max: 28, lines: 1, arrow: true },
    { k: 'text', role: 'link', face: 'mono', c: 'accentDeep', x: 540, y: 1262, w: 476, h: 32, max: 20, lines: 1, align: 'right' },
  ], wide: [
    { k: 'fill', c: 'accentSoft' },
    { k: 'photo', shape: 'round', r: 32, x: 60, y: 110, w: 640, h: 680 },
    { k: 'rect', c: 'white', x: 600, y: 196, w: 540, h: 510, r: 24 },
    { k: 'dot', x: 658, y: 262, r: 12, c: 'accent' },
    { k: 'text', role: 'salon', face: 'mono', c: 'accentDeep', x: 684, y: 246, w: 410, h: 34, max: 20, lines: 1, cas: 'upper', track: 0.14 },
    { k: 'text', role: 'headline', face: 'bodyBold', c: 'ink', x: 646, y: 300, w: 450, h: 260, max: 54, lines: 4, valign: 'middle', lh: 1.14 },
    { k: 'text', role: 'cta', face: 'bodyBold', c: 'onAccent', chip: 'accent', x: 658, y: 600, w: 420, h: 42, max: 26, lines: 1, arrow: true },
  ] },
];
