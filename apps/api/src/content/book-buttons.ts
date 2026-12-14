/**
 * rt407 — THE BOOKING BUTTON THAT IS ALWAYS THERE.
 *
 * "Tôi muốn hệ thống tự gắn link booking… để khách nhấn vào là ra booking
 * luôn."  A link sticker on a Story cannot be published through Meta's API
 * (Instagram: "Publishing stickers (i.e., link, poll, location) is not
 * supported"; the Page Stories API takes a photo or a video and nothing else),
 * and Meta gives no API to SET a Page's action button or an Instagram profile
 * link either. What Lumio can do, and does here: READ whether the salon's
 * Facebook Page button and Instagram profile link lead to its booking page,
 * say so plainly, and give the exact steps and the link to paste when they do
 * not. Set once, every post and every profile visit has a place to tap.
 *
 * Pure. The reading is in book-buttons.service.ts.
 */

export type ButtonState = 'ok' | 'other' | 'none' | 'unknown';
export interface ButtonCheck { state: ButtonState; found: string | null; note: string }

/** Same booking page? Host and path, not the query: Meta appends its own marks. */
export function sameBooking(a: unknown, b: unknown): boolean {
  try {
    const x = new URL(String(a ?? '').trim()), y = new URL(String(b ?? '').trim());
    const host = (h: string) => h.toLowerCase().replace(/^www\./, '');
    const path = (p: string) => p.replace(/\/+$/, '').toLowerCase();
    return host(x.hostname) === host(y.hostname) && path(x.pathname) === path(y.pathname);
  } catch { return false; }
}
function withScheme(v: unknown): string {
  const s = String(v ?? '').trim();
  return !s ? '' : /^https?:\/\//i.test(s) ? s : `https://${s}`;
}

/** The Page's action button, from /{page}/call_to_actions. */
export function pageButton(actions: unknown, bookingUrl: string | null, readOk: boolean): ButtonCheck {
  if (!readOk) return { state: 'unknown', found: null, note: 'Lumio chưa đọc được nút trên Trang (Facebook chưa cho quyền xem). Anh/chị xem theo hướng dẫn bên dưới.' };
  const list = (Array.isArray(actions) ? actions : []) as { type?: unknown; web_url?: unknown; status?: unknown }[];
  const live = list.filter((a) => String(a.status ?? 'ACTIVE').toUpperCase() !== 'INACTIVE');
  if (!live.length) return { state: 'none', found: null, note: 'Trang chưa có nút hành động. Khách vào Trang không có chỗ bấm đặt lịch.' };
  const hit = live.find((a) => bookingUrl && sameBooking(withScheme(a.web_url), bookingUrl));
  if (hit) return { state: 'ok', found: String(hit.web_url), note: 'Nút trên Trang đang dẫn tới trang đặt lịch của tiệm.' };
  const first = live[0];
  const where = String(first.web_url ?? '').trim();
  return { state: 'other', found: where || String(first.type ?? ''), note: where ? `Nút trên Trang đang dẫn tới ${where}, chưa phải trang đặt lịch.` : `Trang đang có nút "${labelOf(first.type)}", chưa dẫn tới trang đặt lịch.` };
}
function labelOf(type: unknown): string {
  const t = String(type ?? '').toUpperCase();
  return t === 'CALL_NOW' ? 'Gọi ngay' : t === 'MESSAGE' ? 'Nhắn tin' : t === 'BOOK_NOW' || t === 'BOOK_APPOINTMENT' ? 'Đặt lịch' : t === 'CONTACT_US' ? 'Liên hệ' : t === 'LEARN_MORE' ? 'Tìm hiểu thêm' : t || 'khác';
}

/** The Instagram profile's website, from /{ig-user}?fields=website. */
export function profileLink(website: unknown, bookingUrl: string | null, readOk: boolean, hasInstagram: boolean): ButtonCheck {
  if (!hasInstagram) return { state: 'unknown', found: null, note: 'Tiệm chưa nối Instagram với Lumio.' };
  if (!readOk) return { state: 'unknown', found: null, note: 'Lumio chưa đọc được hồ sơ Instagram. Anh/chị xem theo hướng dẫn bên dưới.' };
  const site = withScheme(website);
  if (!site) return { state: 'none', found: null, note: 'Hồ sơ Instagram chưa có link. Link trong chú thích Instagram không bấm được, nên đây là chỗ duy nhất khách bấm.' };
  if (bookingUrl && sameBooking(site, bookingUrl)) return { state: 'ok', found: site, note: 'Link trên hồ sơ Instagram đang dẫn tới trang đặt lịch của tiệm.' };
  return { state: 'other', found: site, note: `Link trên hồ sơ Instagram đang là ${site}. Nếu trang đó có nút đặt lịch thì giữ cũng được; nếu không, đổi sang link đặt lịch.` };
}

export interface Steps { title: string; steps: string[] }
/** What to press, in the Facebook and Instagram apps as they are named today. Kept short: an owner does this once. */
export function howTo(bookingUrl: string): { facebook: Steps; instagramLink: Steps; instagramButton: Steps } {
  return {
    facebook: {
      title: 'Nút "Đặt ngay" trên Trang Facebook',
      steps: [
        'Mở Trang của tiệm trên Facebook (đang dùng với tư cách Trang).',
        'Bấm nút hành động dưới ảnh bìa (hoặc dấu ba chấm ›  "Thêm nút hành động" / "Chỉnh sửa nút hành động").',
        'Chọn "Đặt ngay" (Book now) › "Liên kết tới trang web".',
        `Dán link: ${bookingUrl}`,
        'Bấm Lưu.',
      ],
    },
    instagramLink: {
      title: 'Link trên hồ sơ Instagram',
      steps: [
        'Mở Instagram của tiệm › "Chỉnh sửa trang cá nhân".',
        'Bấm "Liên kết" › "Thêm liên kết bên ngoài".',
        `Dán link: ${bookingUrl} — đặt tiêu đề "Book online".`,
        'Bấm Xong.',
      ],
    },
    instagramButton: {
      title: 'Nút "Đặt chỗ" trên hồ sơ Instagram (nếu tài khoản có)',
      steps: [
        'Trong "Chỉnh sửa trang cá nhân" › "Nút hành động".',
        'Nếu có lựa chọn dùng link trang web của tiệm, chọn "Đặt chỗ" và dán link ở trên.',
        'Nếu Instagram chỉ cho chọn đối tác có sẵn thì bỏ qua bước này: link trên hồ sơ là đủ.',
      ],
    },
  };
}

/** One line for the top of the card. */
export function verdict(rows: { page: ButtonCheck; instagram: ButtonCheck }[]): { ok: boolean; text: string } {
  if (!rows.length) return { ok: false, text: 'Tiệm chưa nối Trang Facebook với Lumio, nên chưa kiểm tra được.' };
  const bad = rows.some((r) => r.page.state === 'none' || r.page.state === 'other' || r.instagram.state === 'none');
  const unsure = rows.some((r) => r.page.state === 'unknown');
  if (bad) return { ok: false, text: 'Còn chỗ khách chưa bấm đặt lịch được. Làm một lần theo hướng dẫn bên dưới.' };
  if (unsure) return { ok: false, text: 'Lumio chưa đọc được hết. Anh/chị xem nhanh theo hướng dẫn bên dưới.' };
  return { ok: true, text: 'Khách vào Trang Facebook hay hồ sơ Instagram đều có chỗ bấm đặt lịch.' };
}
