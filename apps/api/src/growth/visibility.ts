/**
 * rt447 — "KHÁCH MỚI NHÌN THẤY GÌ": where the salon stands on Google Maps and
 * whether AI assistants name it. Pure parts (no network): the keywords, the
 * 5×5 search grid, finding the salon in a result list, reading an AI answer.
 *
 * Mirrors the agency's audit report: (1) position at the shop for each
 * keyword with the top 3 a customer sees, (2) the position at 25 points around
 * the shop, with who leads, (3) ChatGPT / Gemini / Claude asked for the best
 * places in town. Numbers come from DataForSEO (Google Maps live results and
 * the AI engines' own answers), measured once a month or on the owner's button.
 */
import { isGardenName } from '../public/seo-trade';
import type { SeoTrade } from '../public/seo-trade';

export const VIS_KEY = 'visibility_scans';
export const VIS_KW_KEY = 'visibility_keywords';
export const GRID = 5;
/**
 * rt557 — the area a local business is judged on (CEO): 5 miles around the
 * shop in the US, Canada and Australia; 8 km in Vietnam. A 5×5 grid reaches
 * two steps each way, so a step is half the radius: 2.5 mi, or 4 km.
 */
export const STEP_MI = 2.5;
export const STEP_MI_VN = 4 / 1.609344;
/** Which unit the market reads distances in: km in Vietnam, Canada, Australia; miles in the US. */
/** rt567: inner Ho Chi Minh City (dense) — the grid covers ~5 km each way, points 2.5 km apart (CEO). */
export const STEP_MI_HCMC = 2.5 / 1.609344;
export function inHcmc(lat?: number | null, lng?: number | null): boolean {
  return typeof lat === 'number' && typeof lng === 'number' && lat > 10.68 && lat < 10.9 && lng > 106.58 && lng < 106.82;
}
export function gridFor(market: string | null | undefined, at?: { lat?: number | null; lng?: number | null }): { stepMi: number; unit: 'km' | 'mi' } {
  const m = String(market ?? '').toUpperCase();
  if (m === 'VN' && inHcmc(at?.lat, at?.lng)) return { stepMi: STEP_MI_HCMC, unit: 'km' };
  if (m === 'VN') return { stepMi: STEP_MI_VN, unit: 'km' };
  if (m === 'CA' || m === 'AU') return { stepMi: 8 / 1.609344 / 2, unit: 'km' };
  return { stepMi: STEP_MI, unit: 'mi' };
}
export const MAX_KEYWORDS = 4;
export const KEEP_SCANS = 12;

export interface MapPlace { name: string; rating: number | null; votes: number | null; placeId: string | null; lat?: number | null; lng?: number | null }
export interface KeywordRank { keyword: string; position: number | null; top: MapPlace[]; leader: string | null }
export interface GridPoint { lat: number; lng: number; position: number | null; leader: string | null }
export interface AiAnswer { engine: 'ChatGPT' | 'Gemini' | 'Claude'; model: string | null; names: string[]; mentioned: boolean; error?: string }
export interface VisibilityScan {
  at: string;
  name: string;
  city: string | null;
  center: { lat: number; lng: number };
  keywords: KeywordRank[];
  grid: { keyword: string; size: number; stepMi: number; unit?: 'km' | 'mi'; points: GridPoint[]; top3: number; competitors: { name: string; top3: number; lat?: number | null; lng?: number | null }[] } | null;
  ai: { prompt: string; answers: AiAnswer[] } | null;
  /** rt454: one area grid per keyword (older scans have only `grid`). */
  grids?: NonNullable<VisibilityScan['grid']>[];
}

/** What a customer types, by trade — short "near me" searches, the way people search Maps. */
/**
 * rt553 — A SHOP IN VIETNAM IS SEARCHED IN VIETNAMESE. Nobody in Sài Gòn types
 * "coffee shop near me"; they type "quán cà phê gần đây". Measured with the
 * words its own customers use, by trade.
 */
export const VN_KEYWORDS: Record<string, string[]> = {
  NAIL: ['tiệm nail gần đây', 'làm nail đẹp', 'sơn gel gần đây', 'nối móng tay'],
  LASH: ['nối mi gần đây', 'tiệm nối mi', 'uốn mi', 'nối mi đẹp'],
  HAIR: ['tiệm tóc gần đây', 'salon tóc', 'cắt tóc nữ đẹp', 'nhuộm tóc'],
  SPA: ['spa gần đây', 'chăm sóc da mặt', 'gội đầu dưỡng sinh', 'spa uy tín'],
  MASSAGE: ['massage gần đây', 'massage body', 'massage chân', 'massage thư giãn'],
  WASH: ['gội đầu dưỡng sinh gần đây', 'gội đầu dưỡng sinh', 'massage cổ vai gáy', 'gội đầu thảo dược'],
  CAFE: ['quán cà phê gần đây', 'quán cafe đẹp', 'cafe sân vườn', 'cafe yên tĩnh làm việc'],
  BAKERY: ['tiệm bánh gần đây', 'bánh kem sinh nhật', 'bánh ngọt ngon', 'tiệm bánh mì'],
  BUBBLE_TEA: ['quán trà sữa gần đây', 'trà sữa ngon', 'trà trái cây', 'quán trà sữa đẹp'],
  RESTAURANT: ['quán ăn gần đây', 'nhà hàng gần đây', 'quán ăn ngon', 'nhà hàng gia đình'],
  FAST_FOOD: ['quán ăn gần đây', 'quán ăn ngon', 'cơm trưa văn phòng', 'đồ ăn mang đi'],
  DENTAL: ['nha khoa gần đây', 'nha khoa uy tín', 'niềng răng', 'trồng răng implant'],
  GARDEN: ['vườn cây cảnh gần đây', 'cây tùng nhật', 'bonsai đẹp', 'cây cảnh văn phòng'],
  SERVICE: ['cửa hàng gần đây'],
};

export function defaultKeywords(trade: SeoTrade, words: string, vn = false): string[] {
  if (vn) return VN_KEYWORDS[trade] ?? ['cửa hàng gần đây'];
  const w = words.toLowerCase();
  const viet = /\b(pho|phở|banh mi|bánh mì|bun|bún|viet|vietnamese|saigon|hanoi|com tam|cơm tấm)\b/.test(w);
  switch (trade) {
    case 'NAIL': return ['nail salon near me', 'nails near me', 'gel manicure near me', 'pedicure near me'];
    case 'LASH': return ['eyelash extensions near me', 'lash salon near me', 'lash lift near me'];
    case 'HAIR': return ['hair salon near me', 'haircut near me', 'hair color near me'];
    case 'SPA': return ['spa near me', 'facial near me', 'day spa near me'];
    case 'MASSAGE': return ['massage near me', 'foot massage near me', 'deep tissue massage near me'];
    case 'WASH': return ['head spa near me', 'japanese head spa near me', 'scalp massage near me'];
    case 'CAFE': return ['coffee shop near me', 'cafe near me', ...(viet ? ['vietnamese coffee near me'] : [])];
    case 'BAKERY': return ['bakery near me', ...(viet ? ['banh mi near me'] : ['cake shop near me'])];
    case 'BUBBLE_TEA': return ['bubble tea near me', 'boba near me', 'milk tea near me'];
    case 'RESTAURANT': case 'FAST_FOOD':
      return viet
        ? ['vietnamese restaurant near me', 'pho near me', ...(/banh mi|bánh mì/.test(w) ? ['banh mi near me'] : ['vietnamese food near me'])]
        : ['restaurant near me', 'food near me'];
    // rt535: a garden is searched by what it sells, in the language of where it trades.
    case 'GARDEN': return /[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/.test(w)
      ? ['vườn cây cảnh gần đây', 'cây tùng nhật', 'bonsai đẹp', 'cây cảnh văn phòng']
      : ['plant nursery near me', 'bonsai near me', 'garden center near me'];
    default: return ['beauty salon near me', 'nail salon near me'];
  }
}

/** What to call the place when asking an AI ("best X in town"). */
export function aiCategory(trade: SeoTrade, words: string, vi: boolean): string {
  const viet = /\b(pho|phở|banh mi|bánh mì|viet|vietnamese)\b/i.test(words);
  const en: Record<string, string> = {
    NAIL: 'nail salon', LASH: 'eyelash extension studio', HAIR: 'hair salon', SPA: 'spa', MASSAGE: 'massage spa', WASH: 'head spa',
    CAFE: 'cafe', BAKERY: 'bakery', BUBBLE_TEA: 'bubble tea shop', RESTAURANT: viet ? 'Vietnamese restaurant' : 'restaurant',
    FAST_FOOD: viet ? 'Vietnamese restaurant' : 'restaurant', DENTAL: 'dental clinic', GARDEN: 'plant nursery', SERVICE: 'local business',
  };
  const vn: Record<string, string> = {
    NAIL: 'tiệm nail', LASH: 'tiệm nối mi', HAIR: 'tiệm tóc', SPA: 'spa', MASSAGE: 'tiệm massage', WASH: 'tiệm gội đầu dưỡng sinh',
    CAFE: 'quán cà phê', BAKERY: 'tiệm bánh', BUBBLE_TEA: 'quán trà sữa', RESTAURANT: 'nhà hàng', FAST_FOOD: 'quán ăn', DENTAL: 'nha khoa', GARDEN: 'vườn cây cảnh', SERVICE: 'cửa hàng',
  };
  return (vi ? vn[trade] : en[trade]) ?? (vi ? 'tiệm làm đẹp' : 'beauty salon');
}

export function aiPrompt(category: string, city: string, vi: boolean): string {
  return vi
    ? `${category[0].toUpperCase()}${category.slice(1)} nào tốt nhất ở ${city}? Liệt kê 5 nơi, đánh số, chỉ ghi tên.`
    : `What are the best ${category}s in ${city}? List the top 5 as a numbered list, names only.`;
}

/** A 5×5 grid around the shop, STEP_MI apart, row by row from the north-west. */
export function gridPoints(lat: number, lng: number, size = GRID, stepMi = STEP_MI): { lat: number; lng: number }[] {
  const km = stepMi * 1.609344;
  const dLat = km / 110.574;
  const dLng = km / (111.32 * Math.cos((lat * Math.PI) / 180));
  const half = (size - 1) / 2;
  const out: { lat: number; lng: number }[] = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      out.push({ lat: round7(lat + (half - r) * dLat), lng: round7(lng + (c - half) * dLng) });
    }
  }
  return out;
}
const round7 = (n: number) => Math.round(n * 1e7) / 1e7;

/** A business name reduced to what identifies it: no "(Broadmead Location)", no punctuation. */
export function coreName(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd')
    .replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').replace(/\b(the|and|llc|inc|co)\b/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Is this result the salon? By Google's place id when both have one, else by name. */
export function isUs(p: { name: string; placeId?: string | null }, us: { name: string; placeId: string | null }): boolean {
  if (us.placeId && p.placeId) return us.placeId === p.placeId;
  const a = coreName(p.name);
  const b = coreName(us.name);
  if (!a || !b) return false;
  return a === b || (b.length >= 6 && a.startsWith(b)) || (a.length >= 6 && b.startsWith(a));
}

/** Reads a Maps result list into places, in rank order. */
export function readMapItems(items: unknown): MapPlace[] {
  if (!Array.isArray(items)) return [];
  return (items as Record<string, unknown>[])
    .filter((x) => x && (x.type === 'maps_search' || x.title))
    .sort((a, b) => Number(a.rank_group ?? 0) - Number(b.rank_group ?? 0))
    .map((x) => {
      const r = (x.rating ?? null) as { value?: number; votes_count?: number } | null;
      return {
        name: String(x.title ?? '').trim(), rating: typeof r?.value === 'number' ? r.value : null, votes: typeof r?.votes_count === 'number' ? r.votes_count : null, placeId: x.place_id ? String(x.place_id) : null,
        lat: typeof x.latitude === 'number' ? x.latitude : null, lng: typeof x.longitude === 'number' ? x.longitude : null,
      };
    })
    .filter((x) => x.name);
}

/** Position of the salon in a result list (1-based), or null if not in it. */
export function positionOf(list: MapPlace[], us: { name: string; placeId: string | null }): number | null {
  const i = list.findIndex((p) => isUs(p, us));
  return i < 0 ? null : i + 1;
}

const ADVICE = /^(check|confirm|look|read|ask|search|verify|consider|visit|use|make sure|compare|call|try|avoid|ensure|see|find|review|browse|google|yelp reviews|go to|contact)\b/i;

/** The names an AI listed, in order (numbered or bulleted lines), at most 10. */
export function namesFromAnswer(text: string): string[] {
  const out: string[] = [];
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const m = line.match(/^\s*(?:\d{1,2}[.)]|[-*•])\s+(.+)$/);
    if (!m) continue;
    let n = m[1].replace(/\*\*/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
    n = n.split(/\s+[–—-]\s+|:\s|\s\(/)[0].trim().replace(/[.,;]+$/, '');
    // rt527b: an AI that will not name salons gives advice instead ("Confirm the technician is licensed") — not a salon.
    if (ADVICE.test(n) || n.split(/\s+/).length > 7) continue;
    if (n && n.length <= 80 && !out.includes(n)) out.push(n);
    if (out.length >= 10) break;
  }
  return out;
}

/** Did the AI name the salon anywhere in its answer? */
export function answerNames(text: string, salonName: string): boolean {
  const core = coreName(salonName);
  if (!core) return false;
  const hay = ` ${coreName(text)} `;
  if (hay.includes(` ${core} `)) return true;
  return namesFromAnswer(text).some((n) => isUs({ name: n }, { name: salonName, placeId: null }));
}

/** How the 25 points read: how many top 3, and who else leads where. */
export function gridSummary(points: { position: number | null; top3: string[] }[], salonName: string) {
  const top3 = points.filter((p) => p.position !== null && p.position <= 3).length;
  const count = new Map<string, number>();
  for (const p of points) for (const n of p.top3) {
    if (isUs({ name: n }, { name: salonName, placeId: null })) continue;
    count.set(n, (count.get(n) ?? 0) + 1);
  }
  const competitors = [...count.entries()].map(([name, n]) => ({ name, top3: n })).sort((a, b) => b.top3 - a.top3).slice(0, 5);
  return { top3, competitors };
}

/** Keywords the salon set, cleaned: lower case, no repeats, at most MAX_KEYWORDS. */
export function cleanKeywords(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const x of v) {
    const k = String(x ?? '').toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 80);
    if (k && !out.includes(k)) out.push(k);
    if (out.length >= MAX_KEYWORDS) break;
  }
  return out;
}

/**
 * rt452: the shop's own name decides when the trade came back generic —
 * "Fremantle Nail Spa" is a nail salon, not a "beauty salon".
 */
export function refineTrade(trade: SeoTrade, name: string): SeoTrade {
  // rt537: a café filed as a restaurant (or as "other") — the name says coffee, tea, boba or bakery.
  // A name that also says restaurant / kitchen / phở stays a restaurant ("Saigon Palace Cafe - Vietnamese Restaurant").
  if (trade === 'RESTAURANT' || trade === 'FAST_FOOD' || trade === 'SERVICE') {
    const c = drinkTrade(name);
    if (c) return c;
  }
  if (trade !== 'BEAUTY' && trade !== 'SERVICE' && trade !== 'SPA') return trade;
  const n = name.toLowerCase();
  if (trade === 'SERVICE' && isGardenName(name)) return 'GARDEN';
  if (/\bnails?\b|manicure|pedicure/.test(n)) return 'NAIL';
  if (/\blash(es)?\b|brow/.test(n)) return 'LASH';
  if (/\bhair\b|barber|salon de coiffure/.test(n)) return 'HAIR';
  if (/massage/.test(n)) return 'MASSAGE';
  return trade;
}

/** rt537 — coffee, tea, boba or bakery from the name; null when the name says a meal. */
export function drinkTrade(name: string): SeoTrade | null {
  const n = ` ${String(name ?? '').toLowerCase().normalize('NFC')} `;
  if (/restaurant|nhà hàng|kitchen|grill|bistro|phở|\bpho\b|noodle|bún|cơm|\brice\b|food|bbq|hot ?pot|sushi|ramen|\bbánh mì\b|banh mi/.test(n)) return null;
  if (/boba|bubble tea|trà sữa|milk ?tea|\btea\b|tiệm trà|\btrà\b/.test(n)) return 'BUBBLE_TEA';
  if (/coffee|caf[eé]|cà phê|ca phe|espresso|roaster/.test(n)) return 'CAFE';
  if (/bakery|patisserie|pâtisserie|tiệm bánh|bánh ngọt|donut|croissant/.test(n)) return 'BAKERY';
  return null;
}
