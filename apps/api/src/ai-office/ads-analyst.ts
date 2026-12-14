/**
 * rt405 — THE ANALYST: a first plan written from the salon's own facts.
 *
 * "AI phân tích, AI lên chiến dịch, AI rà soát."  rt404 built the plan a person
 * typed. This writes that plan: the NUMBERS come from rules and from what the
 * owner already approved (never from a model), the WORDS may come from the
 * model, and a model's words are thrown away when they promise something the
 * salon's facts do not say. The owner still reads, edits and approves it.
 */
import { type Approved, type PlanInput, DAYS_MAX, addDays } from './ads-plan';

export interface SalonFacts {
  salon: string;
  /** SALON | RESTAURANT */
  businessType: string;
  /** a few words: "nail salon", "lash studio", "restaurant" … best effort */
  trade: string;
  address: string;
  destination: string;
  /** top services by name, cheapest "from" price in cents when known */
  services: { name: string; priceCents: number }[];
  googleRating: number | null;
  googleTotal: number | null;
  /** best usable photo of their own work (no faces, no other shop's mark) */
  photo: { url: string; subject: string } | null;
  /** tomorrow in salon time */
  startDay: string;
}

export interface Suggestion { input: PlanInput; why: string[]; missing: string[]; wordsBy: 'ai' | 'template' }

const isFood = (f: SalonFacts) => f.businessType === 'RESTAURANT' || /restaurant|food|pho|phở|cafe|coffee|bakery|quán|nhà hàng/i.test(f.trade);
const womenFirst = (f: SalonFacts) => /nail|lash|mi\b|brow|wax|spa|beauty|hair|tóc|móng/i.test(`${f.trade} ${f.services.map((s) => s.name).join(' ')}`) && !/barber/i.test(f.trade);

/** Days the approved budget still covers from the start day (≤ 14, ≤ DAYS_MAX). */
export function daysWithin(startDay: string, approved: Approved | null): number {
  if (!approved) return 7;
  let n = 0;
  while (n < Math.min(14, DAYS_MAX) && addDays(startDay, n) <= approved.until) n++;
  return Math.max(1, n);
}

/** The plan's numbers and targeting: rules only. */
export function planNumbers(f: SalonFacts, approved: Approved | null): { input: PlanInput; why: string[]; missing: string[] } {
  const food = isFood(f);
  const women = !food && womenFirst(f);
  const days = daysWithin(f.startDay, approved);
  const radiusMi = food ? 4 : 6;
  const why = [
    approved
      ? `Ngân sách ${(approved.dailyCents / 100).toFixed(2)}/ngày trong ${days} ngày: đúng mức anh/chị đã duyệt, không vượt.`
      : 'Chưa có ngân sách được duyệt: em để tạm 10,00/ngày trong 7 ngày, anh/chị duyệt ngân sách trước khi chạy.',
    `Bán kính ${radiusMi} dặm quanh tiệm: ${food ? 'khách ăn uống ít khi đi xa hơn' : 'khách làm đẹp thường chọn tiệm trong khoảng 10–15 phút lái xe'}.`,
    women ? 'Nhắm nữ 20–60 tuổi: nhóm đặt lịch nhiều nhất của ngành này.' : 'Nhắm mọi giới tính, 21–60 tuổi.',
    'Bấm vào quảng cáo là tới thẳng trang đặt lịch của tiệm, có gắn dấu để Lumio đếm khách từ quảng cáo.',
  ];
  if (f.googleRating && f.googleTotal) why.push(`Google đang ${f.googleRating.toFixed(1)} sao / ${f.googleTotal} đánh giá${f.googleRating < 4.2 || f.googleTotal < 15 ? ': còn thấp, nên xin thêm đánh giá song song để quảng cáo ra khách tốt hơn.' : '.'}`);
  const missing: string[] = [];
  if (!f.address.trim()) missing.push('Địa chỉ tiệm (để nhắm khu vực).');
  if (!f.destination) missing.push('Link đặt lịch.');
  if (!f.photo) missing.push('Ảnh quảng cáo: chưa tìm được ảnh sản phẩm phù hợp trong kho, anh/chị chọn một ảnh.');
  return {
    input: {
      name: `${food ? 'Đặt bàn' : 'Đặt lịch'} ${f.startDay.slice(5).replace('-', '/')}`,
      dailyCents: approved?.dailyCents ?? 1000, days, startDay: f.startDay, address: f.address, radiusMi,
      ageMin: women ? 20 : 21, ageMax: 60, gender: women ? 'women' : 'all', destination: f.destination,
      message: '', headline: '', imageUrl: f.photo?.url ?? '',
    },
    why, missing,
  };
}

/** Words with nothing invented: no price, no discount, no claim. Used when the model is absent or over-promises. */
export function templateWords(f: SalonFacts): { headline: string; message: string } {
  const food = isFood(f);
  const top = f.services.slice(0, 3).map((s) => s.name).filter(Boolean);
  const area = cityOf(f.address);
  if (food) return {
    headline: `Reserve a table at ${f.salon}`.slice(0, 80),
    message: `${f.salon}${area ? ` in ${area}` : ''} is taking reservations online. Pick your time in under a minute and we will have your table ready.`,
  };
  return {
    headline: `Book your appointment at ${f.salon}`.slice(0, 80),
    message: `${f.salon}${area ? ` in ${area}` : ''}${top.length ? ` — ${top.join(', ')}` : ''}. Choose your service and time online in under a minute. No phone call needed.`,
  };
}
export function cityOf(address: string): string {
  const parts = address.split(',').map((s) => s.trim()).filter(Boolean);
  return parts.length >= 3 ? parts[parts.length - 2].replace(/\s+[A-Z]{2}\s*\d{5}.*$/, '') : parts.length === 2 ? parts[1].replace(/\s+[A-Z]{2}\s*\d{5}.*$/, '') : '';
}

/**
 * May these model-written words go in front of the owner? Not if they carry a
 * price, a discount, "free", a superlative claim or a guarantee: none of those
 * is in the salon's facts, and an ad that promises them is the salon's problem.
 */
export function wordsOk(headline: string, message: string, f: SalonFacts): boolean {
  const all = `${headline}\n${message}`;
  if (headline.trim().length < 8 || headline.length > 80) return false;
  if (message.trim().length < 40 || message.length > 400) return false;
  if (/[$€£]|\d+\s?%|\bfree\b|\bdiscount|\boff\b|\bcoupon|\bdeal\b|\bcheap|\bguarantee|\b#1\b|\bbest\b|\btop[- ]rated|\baward/i.test(all)) return false;
  if (/\d+(\.\d)?\s?(star|sao)/i.test(all)) return false;
  if (/https?:\/\//i.test(all)) return false;
  // It must be about this salon, by name.
  return all.toLowerCase().includes(f.salon.toLowerCase().split(/\s+/)[0]);
}

export const ANALYST_SYSTEM = `You write ONE local ad for a small business's online booking page. The reader is a customer living near the shop; write in natural English.
Answer with ONE JSON object and nothing else: {"headline":"…","message":"…","why":"…"}
- headline: at most 60 characters, says what to do (book / reserve) and names the business.
- message: 1–2 sentences, at most 220 characters, concrete and warm: what they can get there and that booking online takes a minute.
- Use ONLY the facts given. NEVER mention a price, a discount, "free", an offer, a rating, "best", "#1", awards or guarantees. No hashtags, no emoji, no links.
- why: one short sentence in VIETNAMESE for the shop owner on why these words fit their shop.`;

export function analystPrompt(f: SalonFacts): string {
  return [
    `Business: ${f.salon}`,
    `Kind: ${f.trade || (isFood(f) ? 'restaurant' : 'salon')}`,
    f.address ? `Area: ${cityOf(f.address) || f.address}` : '',
    f.services.length ? `What they offer: ${f.services.slice(0, 8).map((s) => s.name).join('; ')}` : '',
    f.photo?.subject ? `The ad photo shows: ${f.photo.subject}` : '',
  ].filter(Boolean).join('\n');
}

/** Put it together: rules for the numbers, the model's words only when they pass. */
export function suggestion(f: SalonFacts, approved: Approved | null, ai: { headline?: unknown; message?: unknown; why?: unknown } | null): Suggestion {
  const base = planNumbers(f, approved);
  const h = String(ai?.headline ?? '').replace(/\s+/g, ' ').trim();
  const m = String(ai?.message ?? '').replace(/\s+/g, ' ').trim();
  const good = !!ai && wordsOk(h, m, f);
  const words = good ? { headline: h, message: m } : templateWords(f);
  const why = [...base.why];
  if (good && String(ai?.why ?? '').trim()) why.push(`Lời quảng cáo: ${String(ai?.why).replace(/\s+/g, ' ').trim().slice(0, 200)}`);
  else why.push('Lời quảng cáo viết theo mẫu an toàn (không nêu giá, không hứa ưu đãi). Anh/chị sửa lại cho đúng giọng của tiệm.');
  return { input: { ...base.input, ...words }, why, missing: base.missing, wordsBy: good ? 'ai' : 'template' };
}

/** The best photo of their own work: a result or food shot, read, sharp enough, no face without consent, no other shop's mark. */
export function pickPhoto(assets: { url: string; mediaType: string; category: string; subject: string; quality: number | null; flags: string[]; faceOk: boolean; status: string }[]): { url: string; subject: string } | null {
  const ok = assets.filter((a) => a.mediaType === 'photo' && /^https:\/\//i.test(a.url) && ['ready', 'used'].includes(a.status)
    && !a.flags.includes('other_shop') && !a.flags.includes('blurry') && (!a.flags.includes('face') || a.faceOk) && (a.quality ?? 0) >= 6);
  const rank = (c: string) => (c === 'result' || c === 'food' ? 0 : c === 'interior' ? 1 : c === 'product' ? 2 : 3);
  ok.sort((a, b) => rank(a.category) - rank(b.category) || (b.quality ?? 0) - (a.quality ?? 0));
  return ok[0] ? { url: ok[0].url, subject: ok[0].subject } : null;
}
