/**
 * rt505 — GHI CHÚ LỘ TRÌNH (tiếng Việt) dưới Plan tháng.
 *
 * "hãy cập nhật giúp tôi ghi chú phía dưới bằng tiếng việt để tôi và khách
 * hàng dễ biết hệ thống đang làm đúng chưa. còn nội dung thì upload content
 * theo thị trường" (CEO, 18/12). The plan is read by the agency and by
 * Vietnamese-speaking owners; the posts go to the salon's customers in the
 * market's language. This is the plain-Vietnamese record of what the
 * system decided for the month, so anyone can check it.
 */
import type { Calendar } from './content-calendar';
import type { Region } from './month-themes';

export type PostLang = 'vi' | 'en' | 'fr';
export const LANG_VI: Record<PostLang, string> = { vi: 'tiếng Việt', en: 'tiếng Anh', fr: 'tiếng Pháp (Québec)' };
export const REGION_VI: Record<Region, string> = { US: 'Mỹ', CA: 'Canada', AU: 'Úc', VN: 'Việt Nam' };

export interface RouteNote {
  region: Region; regionVi: string; lang: PostLang; langVi: string;
  season: string; design: string; offer: string;
  holidays: { date: string; name: string; big: boolean }[];
  /** the offer post's day, and the holiday it was moved for */
  offerDay: string | null; offerFor: string | null;
  rows: { day: string; subject: string; angle: string; goal: string; kind: string }[];
  /** one plain sentence a person reads first */
  lead: string;
}

const KIND_VI: Record<string, string> = { video: 'Reel (video)', photo: 'Ảnh', carousel: 'Bộ ảnh' };
const dm = (d: string) => `${Number(d.slice(8, 10))}/${Number(d.slice(5, 7))}`;

export function routeNote(plan: Calendar, region: Region, lang: PostLang): RouteNote {
  const th = plan.theme ?? { season: '', design: '', offer: '', holidays: [] };
  const offer = plan.days.find((d) => d.slot === 'offer') ?? null;
  const gap = (a: string, b: string) => (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000;
  const offerFor = offer ? th.holidays.find((h) => h.big && gap(offer.date, h.date) >= 1 && gap(offer.date, h.date) <= 6)?.name ?? null : null;
  const lead = [
    `Tiệm ở ${REGION_VI[region]}: bài đăng viết bằng ${LANG_VI[lang]} cho khách của tiệm; ghi chú trong Plan bằng tiếng Việt để tiệm và đội Lumio kiểm tra.`,
    th.season ? `Tháng này là ${th.season}, chủ đề chính “${th.design}”, ưu đãi “${th.offer}”.` : '',
    th.holidays.length ? `Ngày lễ hệ thống nhận ra: ${th.holidays.map((h) => (h.name.includes(dm(h.date)) ? h.name : `${h.name} (${dm(h.date)})`)).join(', ')}.` : 'Tháng này không có ngày lễ lớn ở khu vực của tiệm.',
    offer ? (offerFor ? `Bài ưu đãi dời lên ${dm(offer.date)} để kịp trước ${offerFor}.` : `Bài ưu đãi đăng ngày ${dm(offer.date)}.`) : '',
  ].filter(Boolean).join(' ');
  return {
    region, regionVi: REGION_VI[region], lang, langVi: LANG_VI[lang],
    season: th.season, design: th.design, offer: th.offer,
    holidays: th.holidays.map((h) => ({ date: h.date, name: h.name, big: h.big })),
    offerDay: offer?.date ?? null, offerFor,
    rows: plan.days.map((d) => ({ day: d.date, subject: d.topic, angle: d.title, goal: d.goal, kind: KIND_VI[d.kind] ?? d.kind })),
    lead,
  };
}

/**
 * rt506 — the agency's own route sheet: the fifteen fixed subjects down the
 * side, three months across, this month's angle in each cell. "15 nhóm chủ đề
 * không thay đổi nhưng nội dung của 45 bài viết đều khác nhau."
 */
export interface ThreeMonths {
  months: { month: string; label: string; holidays: string[]; season: string }[];
  rows: { slot: string; day: number; subject: string; goal: string; kind: string; cells: { title: string; moved: string | null }[] }[];
}
export function threeMonths(plans: { month: string; plan: Calendar }[], order: { slot: string; day: number; topic: string; goal: string }[]): ThreeMonths {
  return {
    months: plans.map(({ month, plan }) => ({
      month, label: `Tháng ${Number(month.slice(5, 7))}/${month.slice(0, 4)}`,
      holidays: (plan.theme?.holidays ?? []).map((h) => (h.name.includes(dm(h.date)) ? h.name : `${h.name} ${dm(h.date)}`)), season: plan.theme?.season ?? '',
    })),
    rows: order.map((o) => ({
      slot: o.slot, day: o.day, subject: o.topic, goal: o.goal,
      kind: KIND_VI[plans[0]?.plan.days.find((x) => x.slot === o.slot)?.kind ?? ''] ?? '',
      cells: plans.map(({ plan }) => {
        const d = plan.days.find((x) => x.slot === o.slot);
        if (!d) return { title: '—', moved: null };
        const day = Number(d.date.slice(8, 10));
        return { title: d.title, moved: day !== o.day ? dm(d.date) : null };
      }),
    })),
  };
}
