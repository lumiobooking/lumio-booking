/**
 * rt531 — "ĐÃ SỬA XONG, MỜI DUYỆT LẠI" reaches the owner who is not in the app.
 *
 * The team's "Gửi tiệm duyệt lại" already told the owner's phone through the
 * app — but most owners follow the plan through the link in their group chat
 * and never installed anything, so they asked for a change and then heard
 * nothing. This writes the email that closes that loop: which post, what the
 * team said, and the link straight back to the plan.
 *
 * Pure. Never more than one email per salon in REVIEW_NOTIFY_GAP_MS: five
 * posts fixed in one sitting are one message, not five.
 */

export const REVIEW_NOTIFY_KEY = 'review_notify_last';
export const REVIEW_NOTIFY_GAP_MS = 30 * 60_000;

/** The owner's own addresses: never Lumio's staff, never a placeholder. */
export function ownerEmails(users: { email?: string | null; role?: string | null; isActive?: boolean | null }[]): string[] {
  const seen = new Set<string>();
  for (const u of users) {
    const e = String(u.email ?? '').trim().toLowerCase();
    if (!e || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) continue;
    if (u.isActive === false || u.role !== 'SALON_ADMIN') continue;
    if (/@(lumiobooking\.com|lumioagency\.com)$/.test(e) || /(example|test|invalid)\./.test(e.split('@')[1] ?? '')) continue;
    seen.add(e);
  }
  return [...seen].slice(0, 3);
}

export function mayNotify(lastIso: string | null | undefined, now: Date): boolean {
  if (!lastIso) return true;
  const t = new Date(lastIso).getTime();
  return !Number.isFinite(t) || now.getTime() - t >= REVIEW_NOTIFY_GAP_MS;
}

const clip = (s: string, n: number) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

export function reviewEmail(o: { salon: string; post: string; note: string; link: string; vi: boolean }): { subject: string; body: string; html: string } {
  const post = clip(o.post, 120) || (o.vi ? 'Bài đăng' : 'Your post');
  const note = clip(o.note, 400);
  const subject = o.vi ? `${o.salon}: bài đã sửa xong, mời anh/chị xem lại` : `${o.salon}: your post is updated, please take a look`;
  const lines = o.vi
    ? [`Chào anh/chị,`, ``, `Team Lumio đã sửa xong bài theo góp ý của tiệm:`, `“${post}”`, ...(note ? [``, `Ghi chú của team: ${note}`] : []), ``, `Anh/chị mở link dưới đây để xem và bấm duyệt:`, o.link, ``, `Nếu chưa ưng, anh/chị ghi góp ý ngay dưới bài, team sẽ sửa tiếp.`, ``, `Lumio`]
    : [`Hi,`, ``, `The Lumio team has updated the post you commented on:`, `“${post}”`, ...(note ? [``, `Note from the team: ${note}`] : []), ``, `Open the link to review and approve it:`, o.link, ``, `Not quite right? Leave a note under the post and we will change it again.`, ``, `Lumio`];
  const body = lines.join('\n');
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.55;color:#0f172a;max-width:560px">${
    lines.map((l) => (l === o.link
      ? `<p><a href="${esc(o.link)}" style="display:inline-block;background:#4f46e5;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600">${o.vi ? 'Xem và duyệt bài' : 'Review the post'}</a></p>`
      : l ? `<p style="margin:0 0 4px">${esc(l)}</p>` : '<br>')).join('')}</div>`;
  return { subject, body, html };
}
