/**
 * rt753 — the visit reminder as a salon in Vietnam sends it. The e-mail was only ever written in English, so the line
 * "Nhắc trước giờ hẹn" could not be switched on there. Pure.
 */
const esc = (x: string) => x.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));
export function reminderVi(o: { cust: string; svc: string; salon: string; when: string; address: string; phone: string; actionUrl: string | null }): { subject: string; text: string; html: string } {
  const change = o.phone ? `Cần đổi giờ, bạn gọi ${o.phone}.` : ''; const at = o.address ? `Địa chỉ: ${o.address}.` : ''; const act = o.actionUrl ? `Xác nhận hoặc hủy lịch: ${o.actionUrl}` : '';
  return {
    subject: `Nhắc lịch hẹn tại ${o.salon}: ${o.when}`,
    text: [`Chào ${o.cust}, ${o.salon} nhắc bạn lịch hẹn ${o.svc} lúc ${o.when}.`, at, act, change, 'Hẹn gặp bạn.'].filter(Boolean).join(' '),
    html: `<p>Chào ${esc(o.cust)},</p><p>${esc(o.salon)} nhắc bạn lịch hẹn <strong>${esc(o.svc)}</strong>:</p><p style="font-size:16px"><strong>${esc(o.when)}</strong></p>`
      + (o.actionUrl ? `<p style="margin:18px 0"><a href="${o.actionUrl}" style="background:#16a34a;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600;margin-right:8px">Xác nhận</a> <a href="${o.actionUrl}" style="background:#fff;color:#dc2626;border:1px solid #dc2626;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600">Không đến được</a></p>` : '')
      + (at ? `<p>${esc(at)}</p>` : '') + (change ? `<p style="color:#374151">${esc(change)}</p>` : '') + '<p>Hẹn gặp bạn.</p>',
  };
}
