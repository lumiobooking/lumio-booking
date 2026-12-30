/**
 * rt746 — "BẮT ĐẦU VẬN HÀNH": one place to start a new shop.
 *
 * The CEO (30/12/2026): "khi mà có dự án mới … nhân viên vào đâu nhấn nút để hệ thống bắt đầu lên plan và vận hành tự
 * động". The daily plan never touches a shop that has nothing yet (nothing is on by default), and the only way in was a
 * button called "Sắp lại theo gói" at the foot of the month plan. A shop nobody pressed it for simply stood still.
 *
 * So a shop that has not started shows, first thing on its calendar page, what it still lacks and one button. What the
 * plan cannot be written without (the trade, the package) must be there; a channel, a logo and photos are asked for but
 * do not hold the start: the machine writes meanwhile and picks the files up when they arrive. Pure.
 */
export const START_KEY = 'content_shop_start';
export type StartState = 'on' | 'off';
export type StepKey = 'active' | 'trade' | 'package' | 'channels' | 'logo' | 'photos';
export interface StartFacts {
  active: boolean; gate: { ok: boolean; reason?: string; vi?: string; en?: string }; trade: string; packageSet: boolean;
  channels: { facebook: boolean; instagram: boolean; google: boolean; tiktok: boolean }; logo: boolean; photos: number; videos: number;
}
export interface StartStep { key: StepKey; ok: boolean; must: boolean; label: { vi: string; en: string }; note: { vi: string; en: string }; href: string | null }

const TRADE: Record<string, [string, string]> = {
  NAIL: ['Nail', 'Nails'], LASH: ['Mi, chân mày', 'Lashes and brows'], HAIR: ['Tóc', 'Hair'], SPA: ['Spa, chăm sóc da', 'Spa'], MASSAGE: ['Massage', 'Massage'], WASH: ['Gội đầu dưỡng sinh', 'Head spa'], DENTAL: ['Nha khoa', 'Dental'],
  RESTAURANT: ['Nhà hàng', 'Restaurant'], FAST_FOOD: ['Đồ ăn nhanh', 'Fast food'], CAFE: ['Quán cà phê', 'Café'], BAKERY: ['Tiệm bánh', 'Bakery'], BUBBLE_TEA: ['Trà sữa', 'Bubble tea'], GARDEN: ['Nhà vườn', 'Garden'], GARDEN_PRO: ['Dịch vụ sân vườn', 'Garden services'],
  BEAUTY: ['Làm đẹp, chưa rõ loại', 'Beauty, not clear which'], REAL_ESTATE: ['Bất động sản', 'Real estate'], SERVICE: ['Dịch vụ', 'Services'],
};
const NAMES: [keyof StartFacts['channels'], string][] = [['facebook', 'Facebook'], ['instagram', 'Instagram'], ['google', 'Google'], ['tiktok', 'TikTok']];
/** fewer ready files than this and the first two weeks will have days without a picture */
export const ENOUGH_FILES = 10;

export function startSteps(f: StartFacts): StartStep[] {
  const [tv, te] = TRADE[f.trade.toUpperCase()] ?? ['Ngành khác', 'Another trade'];
  const on = NAMES.filter(([k]) => f.channels[k]).map(([, n]) => n); const off = NAMES.filter(([k]) => !f.channels[k]).map(([, n]) => n); const files = f.photos + f.videos;
  const steps: StartStep[] = [
    { key: 'trade', ok: f.gate.ok, must: true, label: { vi: 'Ngành nghề', en: 'Trade' },
      note: f.gate.ok ? { vi: `${tv}. Sai ngành thì sửa trước khi bắt đầu.`, en: `${te}. Correct it first if it is wrong.` }
        : f.gate.reason === 'unclear' ? { vi: 'Chưa rõ tiệm làm nail, mi, tóc, spa hay massage. Chọn đúng ngành.', en: 'Not clear which trade this is. Pick it.' }
          : { vi: 'Ngành này cần điền thông tin doanh nghiệp trước, để plan viết đúng.', en: 'This trade needs its business brief first.' },
      href: !f.gate.ok && f.gate.reason !== 'unclear' ? '/salon/office/growth' : '/salon/settings?tab=company' },
    { key: 'package', ok: f.packageSet, must: true, label: { vi: 'Gói bài mỗi tuần', en: 'Posts a week' }, note: { vi: 'Đúng theo gói tiệm đã mua.', en: 'As in the package the shop bought.' }, href: null },
    { key: 'channels', ok: on.length > 0, must: false, label: { vi: 'Kênh đăng', en: 'Channels' },
      note: on.length ? { vi: `Đã nối: ${on.join(', ')}.${off.length ? ` Chưa nối: ${off.join(', ')} (bỏ qua, không đăng).` : ''}`, en: `Connected: ${on.join(', ')}.${off.length ? ` Not connected: ${off.join(', ')} (left out).` : ''}` }
        : { vi: 'Chưa nối kênh nào. Vẫn bắt đầu được, nhưng bài chưa đăng lên đâu cho tới khi nối.', en: 'None connected. You can start, but nothing is posted until one is.' },
      href: '/salon/channels' },
    { key: 'logo', ok: f.logo, must: false, label: { vi: 'Logo', en: 'Logo' }, note: f.logo ? { vi: 'Đã có, máy tự đóng dấu mờ lên hình.', en: 'Set. It is laid faintly on each picture.' } : { vi: 'Chưa có. Hình sẽ chỉ ghi tên tiệm.', en: 'None yet. Pictures carry the shop\'s name only.' }, href: '/salon/settings?tab=company' },
    { key: 'photos', ok: files >= ENOUGH_FILES, must: false, label: { vi: 'Ảnh, video trong kho', en: 'Photos and clips' },
      note: { vi: `${f.photos} ảnh, ${f.videos} video dùng được.${files >= ENOUGH_FILES ? '' : ` Nên có từ ${ENOUGH_FILES} file. Thiếu thì máy viết lời trước, có file sẽ thiết kế tiếp.`}`, en: `${f.photos} photos, ${f.videos} clips ready.${files >= ENOUGH_FILES ? '' : ` Better with ${ENOUGH_FILES} or more: captions come first, designs follow when files arrive.`}` }, href: '/salon/office/library' },
  ];
  // said only when it stands in the way: the daily plan runs for working shops alone
  if (!f.active) steps.unshift({ key: 'active', ok: false, must: true, label: { vi: 'Trạng thái tiệm', en: 'Shop status' }, note: { vi: 'Tiệm chưa được kích hoạt. Nhờ quản lý Lumio bật tiệm trước.', en: 'The shop is not active yet. A Lumio manager turns it on.' }, href: null });
  return steps;
}

/** What the shop page may show of the saved choice. Anything unreadable = no choice made. */
export function cleanStart(raw: unknown): { state: StartState; at: string | null; by: string | null } | null {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return o.state === 'on' || o.state === 'off' ? { state: o.state, at: typeof o.at === 'string' ? o.at : null, by: typeof o.by === 'string' ? o.by.slice(0, 60) : null } : null;
}

/** A week's package from the page: 0–7 photo posts and 0–7 videos, 1 to 7 together. Null = not a package. */
export function weekOf(raw: unknown): { photos: number; videos: number } | null {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>; const p = o.photos; const v = o.videos;
  return Number.isInteger(p) && Number.isInteger(v) && (p as number) >= 0 && (v as number) >= 0 && (p as number) + (v as number) >= 1 && (p as number) + (v as number) <= 7 ? { photos: p as number, videos: v as number } : null;
}
