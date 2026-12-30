/**
 * rt598 — THE SAME DESIGN, DRESSED FOR THE OCCASION.
 *
 * A post about Christmas, the New Year, Tết or Valentine's used to come out in
 * the shop's everyday colours. A designer would keep the layout and dress it:
 * the season's colour in place of the brand's, a little ornament at the edge,
 * and a small seal naming the day. That is all this does — the trade's
 * composition is untouched; the seal sits on the photo, clear of every line
 * of type, and the ornament either runs along the top edge or keeps to the seal.
 *
 * Everything is drawn here (no borrowed artwork). The API decides WHEN a post
 * is for an occasion (content/design-occasion); this only draws it.
 */
import { displayFont, softFont } from './design-draw';

export type Occasion = 'christmas' | 'newyear' | 'tet' | 'valentine' | 'women' | 'easter' | 'mothers' | 'fathers' | 'midautumn' | 'vnwomen' | 'halloween' | 'teachers' | 'thanksgiving' | 'blackfriday';
export const OCCASIONS: readonly Occasion[] = ['christmas', 'newyear', 'tet', 'valentine', 'women', 'easter', 'mothers', 'fathers', 'midautumn', 'vnwomen', 'halloween', 'teachers', 'thanksgiving', 'blackfriday'];
export function isOccasion(v: unknown): v is Occasion { return (OCCASIONS as readonly string[]).includes(String(v)); }

interface Look { accent: string; seal: string; sealInk: string; en: [string, string]; vi: [string, string]; fr: [string, string] }
export const OCCASION_LOOK: Record<Occasion, Look> = {
  christmas: { accent: '#8E1B2C', seal: '#1F4D38', sealInk: '#FFF4E0', en: ['Merry', 'CHRISTMAS'], vi: ['Giáng sinh', 'AN LÀNH'], fr: ['Joyeux', 'NOËL'] },
  newyear: { accent: '#C9A24A', seal: '#141414', sealInk: '#E9C877', en: ['Happy', 'NEW YEAR'], vi: ['Chúc mừng', 'NĂM MỚI'], fr: ['Bonne', 'ANNÉE'] },
  tet: { accent: '#C8102E', seal: '#C8102E', sealInk: '#FFE08A', en: ['Happy', 'LUNAR NEW YEAR'], vi: ['Chúc mừng', 'NĂM MỚI'], fr: ['Bon', 'NOUVEL AN LUNAIRE'] },
  valentine: { accent: '#C93A5E', seal: '#C93A5E', sealInk: '#FFF1F3', en: ['Happy', "VALENTINE'S"], vi: ['Mừng', 'VALENTINE'], fr: ['Joyeuse', 'ST-VALENTIN'] },
  // rt738: the holidays the month plan already named but no design was dressed for
  women: { accent: '#B4477A', seal: '#B4477A', sealInk: '#FFF3F8', en: ['Happy', "WOMEN'S DAY"], vi: ['Mừng ngày', 'PHỤ NỮ 8/3'], fr: ['Journée', 'DES FEMMES'] },
  easter: { accent: '#7A9A5B', seal: '#7A9A5B', sealInk: '#FFFBEF', en: ['Happy', 'EASTER'], vi: ['Mừng', 'PHỤC SINH'], fr: ['Joyeuses', 'PÂQUES'] },
  fathers: { accent: '#2F4B66', seal: '#2F4B66', sealInk: '#F3EBDD', en: ['Happy', "FATHER'S DAY"], vi: ['Mừng ngày', 'CỦA CHA'], fr: ['Bonne fête', 'DES PÈRES'] },
  midautumn: { accent: '#B8452A', seal: '#B8452A', sealInk: '#FFE3A3', en: ['Happy', 'MID-AUTUMN'], vi: ['Vui tết', 'TRUNG THU'], fr: ['Fête de', 'LA MI-AUTOMNE'] },
  vnwomen: { accent: '#A83A5C', seal: '#A83A5C', sealInk: '#FFF1F3', en: ['Vietnamese', "WOMEN'S DAY"], vi: ['Mừng ngày', 'PHỤ NỮ 20/10'], fr: ['Journée', 'DES FEMMES'] },
  teachers: { accent: '#3D6B5A', seal: '#3D6B5A', sealInk: '#FFF7E4', en: ["Teachers'", 'DAY'], vi: ['Tri ân', 'NHÀ GIÁO 20/11'], fr: ['Merci', 'AUX PROFS'] },
  mothers: { accent: '#C9779A', seal: '#C9779A', sealInk: '#FFF7F9', en: ['Happy', "MOTHER'S DAY"], vi: ['Mừng ngày', 'CỦA MẸ'], fr: ['Bonne fête', 'DES MÈRES'] },
  halloween: { accent: '#D9661F', seal: '#1B1420', sealInk: '#F6A04D', en: ['Happy', 'HALLOWEEN'], vi: ['Mừng', 'HALLOWEEN'], fr: ['Joyeuse', 'HALLOWEEN'] },
  thanksgiving: { accent: '#A65A2A', seal: '#A65A2A', sealInk: '#FFF2DC', en: ['Happy', 'THANKSGIVING'], vi: ['Mừng lễ', 'TẠ ƠN'], fr: ['Joyeuse', 'ACTION DE GRÂCE'] },
  blackfriday: { accent: '#141414', seal: '#141414', sealInk: '#FFD84A', en: ['Black', 'FRIDAY'], vi: ['Black', 'FRIDAY'], fr: ['Vendredi', 'FOU'] },
};

/** The colour a design uses for this occasion in place of the shop's own, or the shop's when there is none. Pure. */
export function occasionAccent(occasion: unknown, accent: string): string {
  return isOccasion(occasion) ? OCCASION_LOOK[occasion].accent : accent;
}

/**
 * The seal speaks the shop's language — the one the API set from its market
 * (`lang`). A design queued before that was recorded falls back to reading the
 * headline: Vietnamese carries marks English never has. Pure.
 */
export function sealWords(occasion: Occasion, headline: string, lang?: string): [string, string] {
  if (lang === 'vi' || lang === 'en' || lang === 'fr') return OCCASION_LOOK[occasion][lang];
  const vi = /[ăâđêôơưàáạảãèéẹẻẽìíịỉĩòóọỏõùúụủũỳýỵỷỹ]/i.test(String(headline || '').normalize('NFC'));
  return vi ? OCCASION_LOOK[occasion].vi : OCCASION_LOOK[occasion].en;
}

/**
 * Where the seal sits (its centre, as a share of the frame) for each
 * composition and shape — on the photo, away from every line of type. Pure.
 */
export function sealSpot(compose: string, shape: 'feed' | 'wide', place?: 'top' | 'bottom', focus?: [number, number]): [number, number] {
  const at = baseSpot(compose, shape, place);
  // what the photo shows sits high and to the right, where the seal would go: the seal drops below it
  const split = compose !== 'poster' && compose !== 'ticket' && compose !== 'grid' && compose !== 'swatch';
  if (split && focus && focus[1] < 0.42 && focus[0] > 0.45 && at[1] < 0.35) return [at[0], shape === 'wide' ? 0.7 : 0.5];
  return at;
}
function baseSpot(compose: string, shape: 'feed' | 'wide', place?: 'top' | 'bottom'): [number, number] {
  if (shape === 'wide') {
    if (compose === 'ticket') return [0.62, 0.74];
    if (compose === 'poster') return [0.88, 0.3];
    return [0.9, 0.24];
  }
  if (compose === 'poster') return place === 'bottom' ? [0.85, 0.13] : [0.85, 0.7];
  if (compose === 'ticket') return [0.2, 0.26];
  if (compose === 'swatch') return [0.86, 0.79];
  if (compose === 'grid') return [0.86, 0.1];
  if (compose === 'label') return [0.86, 0.42];
  return [0.86, 0.12];
}

/** A small repeatable random stream, so a design draws the same every time. Pure. */
export function stream(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

type Ctx = CanvasRenderingContext2D;

function seal(ctx: Ctx, cx: number, cy: number, r: number, look: Look, words: [string, string]) {
  ctx.save();
  ctx.translate(cx, cy); ctx.rotate((-9 * Math.PI) / 180);
  ctx.shadowColor = 'rgba(0,0,0,.28)'; ctx.shadowBlur = r * 0.22; ctx.shadowOffsetY = r * 0.08;
  ctx.fillStyle = look.seal; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = look.sealInk; ctx.lineWidth = Math.max(1.5, r * 0.022);
  ctx.beginPath(); ctx.arc(0, 0, r * 0.88, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = look.sealInk; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.font = softFont(r * 0.3, true); ctx.fillText(words[0], 0, -r * 0.14);
  let px = r * 0.5; const maxW = r * 1.5;
  for (; px > r * 0.2; px -= 1) { ctx.font = displayFont(px); if (ctx.measureText(words[1]).width <= maxW) break; }
  ctx.font = displayFont(px); ctx.fillText(words[1], 0, r * 0.14 + px * 0.82);
  ctx.restore();
}

/** A pine garland along the top edge, hung with small lights. */
function garland(ctx: Ctx, W: number, s: number) {
  const rnd = stream(12); const y0 = 6 * s; const sag = 26 * s; const span = W / 4;
  const yAt = (x: number) => y0 + sag * Math.sin(((x % span) / span) * Math.PI);
  ctx.save(); ctx.lineCap = 'round';
  for (let x = -8 * s; x <= W + 8 * s; x += 7 * s) {
    const y = yAt(Math.max(0, x));
    for (let k = 0; k < 3; k += 1) {
      const a = Math.PI / 2 + (rnd() - 0.5) * 2.2; const len = (15 + rnd() * 13) * s;
      ctx.strokeStyle = k === 0 ? '#1F4D38' : rnd() > 0.5 ? '#2C6B4C' : '#173B2B'; ctx.lineWidth = 3.2 * s;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); ctx.stroke();
    }
  }
  const bulbs = ['#C8102E', '#E9C877', '#FFF4E0'];
  for (let i = 0, x = span * 0.18; x < W; x += span * 0.33, i += 1) {
    const y = yAt(x) + 22 * s;
    ctx.fillStyle = bulbs[i % bulbs.length]; ctx.shadowColor = 'rgba(0,0,0,.25)'; ctx.shadowBlur = 6 * s;
    ctx.beginPath(); ctx.arc(x, y, 8 * s, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

/** Gold and white flecks falling from the top, thinning out by the middle. */
function confetti(ctx: Ctx, W: number, H: number, s: number) {
  const rnd = stream(2027); ctx.save();
  for (let i = 0; i < 70; i += 1) {
    const x = rnd() * W; const t = rnd() ** 1.9; const y = t * H * 0.46; const size = (5 + rnd() * 9) * s;
    ctx.globalAlpha = 0.9 - t * 0.5; ctx.fillStyle = rnd() > 0.3 ? '#E9C877' : '#FFFFFF';
    ctx.save(); ctx.translate(x, y); ctx.rotate(rnd() * Math.PI);
    if (rnd() > 0.5) ctx.fillRect(-size / 2, -size / 6, size, size / 3); else { ctx.beginPath(); ctx.arc(0, 0, size / 3, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }
  ctx.restore();
}

/** A branch of yellow blossom passing behind the seal, so the two read as one piece wherever the seal sits. */
function blossom(ctx: Ctx, cx: number, cy: number, r: number) {
  ctx.save(); ctx.translate(cx, cy); ctx.lineCap = 'round';
  ctx.strokeStyle = '#5A3A22'; ctx.lineWidth = r * 0.07;
  ctx.beginPath(); ctx.moveTo(-r * 2.05, -r * 0.2); ctx.quadraticCurveTo(-r * 0.9, -r * 0.75, r * 0.2, -r * 0.2); ctx.stroke();
  ctx.lineWidth = r * 0.05; ctx.beginPath(); ctx.moveTo(-r * 1.15, -r * 0.6); ctx.lineTo(-r * 0.75, -r * 1.45); ctx.stroke();
  const flower = (x: number, y: number, q: number) => {
    ctx.fillStyle = '#F6C445'; ctx.shadowColor = 'rgba(0,0,0,.22)'; ctx.shadowBlur = r * 0.06;
    for (let k = 0; k < 5; k += 1) { const a = (k / 5) * Math.PI * 2 - Math.PI / 2; ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * q * 0.62, y + Math.sin(a) * q * 0.62, q * 0.5, q * 0.4, a, 0, Math.PI * 2); ctx.fill(); }
    ctx.shadowColor = 'transparent'; ctx.fillStyle = '#C8102E'; ctx.beginPath(); ctx.arc(x, y, q * 0.22, 0, Math.PI * 2); ctx.fill();
  };
  ([[-1.95, -0.2, 0.26], [-1.45, -0.62, 0.3], [-0.75, -1.45, 0.24], [-1.1, -1.02, 0.17], [-1.55, 0.1, 0.16]] as [number, number, number][]).forEach(([x, y, q]) => flower(x * r, y * r, q * r));
  ctx.restore();
}

function heart(ctx: Ctx, x: number, y: number, q: number, deg: number, color: string, fill: boolean) {
  ctx.save(); ctx.translate(x, y); ctx.rotate((deg * Math.PI) / 180);
  ctx.beginPath(); ctx.moveTo(0, q * 0.9);
  ctx.bezierCurveTo(-q * 1.3, q * 0.1, -q * 0.7, -q, 0, -q * 0.35);
  ctx.bezierCurveTo(q * 0.7, -q, q * 1.3, q * 0.1, 0, q * 0.9); ctx.closePath();
  ctx.shadowColor = 'rgba(0,0,0,.18)'; ctx.shadowBlur = q * 0.3;
  if (fill) { ctx.fillStyle = color; ctx.fill(); } else { ctx.fillStyle = '#FFF7F8'; ctx.fill(); ctx.shadowColor = 'transparent'; ctx.strokeStyle = color; ctx.lineWidth = Math.max(2, q * 0.16); ctx.lineJoin = 'round'; ctx.stroke(); }
  ctx.restore();
}
/** Three small hearts drifting up from the seal. */
function hearts(ctx: Ctx, cx: number, cy: number, r: number, color: string) {
  heart(ctx, cx - r * 1.12, cy - r * 0.72, r * 0.3, -16, color, true);
  heart(ctx, cx - r * 0.62, cy - r * 1.32, r * 0.2, 10, color, false);
  heart(ctx, cx - r * 1.5, cy - r * 0.1, r * 0.15, 8, color, false);
}

/** Three small flowers tucked under the seal's left side. */
function flowers(ctx: Ctx, cx: number, cy: number, r: number, color: string) {
  ctx.save();
  ([[-1.2, 0.55, 0.3], [-0.75, 1.15, 0.22], [-1.5, -0.05, 0.18]] as [number, number, number][]).forEach(([x, y, q]) => {
    const px = cx + x * r; const py = cy + y * r; ctx.fillStyle = '#FFF7F9'; ctx.shadowColor = 'rgba(0,0,0,.2)'; ctx.shadowBlur = r * 0.06;
    for (let k = 0; k < 5; k += 1) { const a = (k / 5) * Math.PI * 2; ctx.beginPath(); ctx.arc(px + Math.cos(a) * q * r * 0.6, py + Math.sin(a) * q * r * 0.6, q * r * 0.42, 0, Math.PI * 2); ctx.fill(); }
    ctx.shadowColor = 'transparent'; ctx.fillStyle = color; ctx.beginPath(); ctx.arc(px, py, q * r * 0.26, 0, Math.PI * 2); ctx.fill();
  });
  ctx.restore();
}

/** Dress a finished design for its occasion: the edge ornament, then the seal. Nothing is drawn for an unknown key. */
export function drawOccasion(ctx: Ctx, W: number, H: number, occasion: unknown, o: { compose: string; shape: 'feed' | 'wide'; place?: 'top' | 'bottom'; headline: string; focus?: [number, number]; lang?: string; /** rt608: a recipe says where its own seal goes */ spot?: [number, number] }) {
  if (!isOccasion(occasion)) return;
  const look = OCCASION_LOOK[occasion]; const s = W / (o.shape === 'wide' ? 1200 : 1080);
  ctx.save(); ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  const [fx, fy] = o.spot ?? sealSpot(o.compose, o.shape, o.place, o.focus);
  const cx = W * fx; const cy = H * fy; const r = (o.shape === 'wide' ? 84 : 96) * s;
  if (occasion === 'christmas') garland(ctx, W, s);
  else if (occasion === 'newyear') confetti(ctx, W, H, s);
  else if (occasion === 'tet') blossom(ctx, cx, cy, r);
  else if (occasion === 'valentine') hearts(ctx, cx, cy, r, look.accent);
  else if (occasion === 'mothers' || occasion === 'women' || occasion === 'vnwomen' || occasion === 'easter' || occasion === 'teachers') flowers(ctx, cx, cy, r, look.accent);
  seal(ctx, cx, cy, r, look, sealWords(occasion, o.headline, o.lang));
  ctx.restore();
}
