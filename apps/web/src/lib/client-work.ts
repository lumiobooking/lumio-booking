/**
 * rt474 — the machine's work, as an owner reads it. The audit log speaks in
 * codes ("site_articles.written"); the report must never show those. Work a
 * client cares about gets a plain Vietnamese line; housekeeping (settings
 * saved, a plan reset, a draft dropped) is not shown at all.
 */

const CLIENT_WORK: Record<string, string | null> = {
  'site_articles.written': 'Viết bài cho website',
  'site_articles.write_now': 'Viết bài cho website',
  'site_articles.published': 'Đăng bài lên website',
  'site_articles.publish_now': 'Đăng bài lên website',
  'site_articles.plan_made': 'Lập lịch bài viết theo từ khoá khách hay tìm',
  'site_articles.approved': 'Duyệt bài viết trước khi đăng',
  'ads.proposal_saved': 'Lập đề xuất quảng cáo cho tiệm',
  'content.plan_link_created': 'Gửi kế hoạch nội dung cho tiệm duyệt',
  'content.post_approved': 'Bài đăng được tiệm duyệt',
  'design.seen': 'Thợ xem ảnh mẫu khách gửi',
  // housekeeping — never shown to the client
  'site_articles.settings': null, 'site_articles.plan_reset': null, 'site_articles.brief_saved': null,
  'site_articles.dropped': null, 'site_articles.industry_saved': null, 'design.settings_saved': null,
  'content.plan_link_revoked': null,
};

export interface ClientWorkRow { label: string; n: number; last: string | null }

/** `describe` names the actions this table does not list (OfficeKit.describeAction). */
export function clientWork(rows: { action: string; n: number; last: string | null }[], describe: (action: string) => string = (a) => a): ClientWorkRow[] {
  const by = new Map<string, ClientWorkRow>();
  for (const r of rows) {
    let label: string | null | undefined = CLIENT_WORK[r.action];
    if (label === null) continue;
    if (label === undefined) {
      const d = describe(r.action);
      // An action with no plain name stays out rather than showing a code.
      if (!d || d === r.action || /^[a-z_]+\.[a-z_.]+$/.test(d)) continue;
      label = d;
    }
    const last = r.last ? r.last.slice(0, 10) : null;
    const x = by.get(label);
    if (x) { x.n += r.n; if (last && (!x.last || last > x.last)) x.last = last; }
    else by.set(label, { label, n: r.n, last });
  }
  return [...by.values()].sort((a, b) => (b.last ?? '').localeCompare(a.last ?? '') || b.n - a.n);
}
