/**
 * Khoa — the ad desk (rt338). Khoa does not spend: the software never
 * creates or funds an ad. What Khoa does is WATCH the salon's own Meta ad
 * account against the budget the owner approved, and speak up:
 *
 *   overspend   yesterday cost more than 115% of the approved daily budget
 *   idle        a budget is approved and running, but nothing spent in 3 days
 *   no_results  money spent this week and not one message, lead or booking click
 *
 * Pure (the reading of Meta's answer and the rules), tested in ads-watch.spec.ts.
 */

export interface CampaignStat {
  id: string;
  name: string;
  status: string;
  spend7dCents: number;
  spendYesterdayCents: number;
  spend3dCents: number;
  clicks7d: number;
  results7d: number;
}

export interface Approved { dailyCents: number; until: string; title: string }

export type FindingKind = 'overspend' | 'idle' | 'no_results';
export interface Finding { kind: FindingKind; campaign: string | null; text: string; amountCents?: number }

/** The actions Meta reports that mean a client reached the salon. */
const RESULT_TYPES = new Set([
  'lead', 'onsite_conversion.lead_grouped', 'onsite_conversion.messaging_conversation_started_7d',
  'onsite_conversion.total_messaging_connection', 'contact_total', 'schedule_total', 'complete_registration',
]);

function cents(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

/** Meta's three answers (7 days, yesterday, 3 days, + campaign list) → one row per campaign. */
export function mergeCampaigns(
  week: { data?: Record<string, unknown>[] } | null,
  yesterday: { data?: Record<string, unknown>[] } | null,
  three: { data?: Record<string, unknown>[] } | null,
  list: { data?: Record<string, unknown>[] } | null,
): CampaignStat[] {
  const by = new Map<string, CampaignStat>();
  const row = (id: string, name: string): CampaignStat => {
    let r = by.get(id);
    if (!r) { r = { id, name, status: 'UNKNOWN', spend7dCents: 0, spendYesterdayCents: 0, spend3dCents: 0, clicks7d: 0, results7d: 0 }; by.set(id, r); }
    if (name && !r.name) r.name = name;
    return r;
  };
  for (const c of list?.data ?? []) row(String(c.id ?? ''), String(c.name ?? '')).status = String(c.effective_status ?? c.status ?? 'UNKNOWN');
  for (const w of week?.data ?? []) {
    const r = row(String(w.campaign_id ?? ''), String(w.campaign_name ?? ''));
    r.spend7dCents = cents(w.spend);
    r.clicks7d = Number(w.clicks) || 0;
    const acts = Array.isArray(w.actions) ? (w.actions as { action_type?: string; value?: string }[]) : [];
    r.results7d = acts.filter((a) => RESULT_TYPES.has(String(a.action_type))).reduce((n, a) => n + (Number(a.value) || 0), 0);
  }
  for (const y of yesterday?.data ?? []) row(String(y.campaign_id ?? ''), String(y.campaign_name ?? '')).spendYesterdayCents = cents(y.spend);
  for (const t of three?.data ?? []) row(String(t.campaign_id ?? ''), String(t.campaign_name ?? '')).spend3dCents = cents(t.spend);
  return [...by.values()].filter((r) => r.id).sort((a, b) => b.spend7dCents - a.spend7dCents);
}

/** What Khoa should tell the owner today, given the campaigns and the approved budget (if any). */
export function adFindings(rows: CampaignStat[], approved: Approved | null, today: string): Finding[] {
  const out: Finding[] = [];
  const yesterday = rows.reduce((n, r) => n + r.spendYesterdayCents, 0);
  const three = rows.reduce((n, r) => n + r.spend3dCents, 0);
  const active = approved && approved.until >= today;
  if (active && approved!.dailyCents > 0 && yesterday > approved!.dailyCents * 1.15) {
    out.push({ kind: 'overspend', campaign: null, amountCents: yesterday, text: 'Hôm qua quảng cáo chi nhiều hơn ngân sách đã duyệt.' });
  }
  if (active && three === 0) {
    out.push({ kind: 'idle', campaign: null, text: 'Ngân sách đã duyệt nhưng 3 ngày qua quảng cáo chưa chi đồng nào — có thể chưa bật hoặc bị từ chối.' });
  }
  for (const r of rows) {
    if (r.spend7dCents >= 2000 && r.results7d === 0) {
      out.push({ kind: 'no_results', campaign: r.name, amountCents: r.spend7dCents, text: `Chiến dịch "${r.name}" đã chi 7 ngày mà chưa có tin nhắn hay khách để lại số nào.` });
    }
  }
  return out.slice(0, 5);
}

/** The newest approved ad budget that is still running, from the office's own tasks. */
export function currentApproved(tasks: { title: string; payload: unknown; decidedAt: Date | string | null }[], dayKeyOf: (d: Date) => string): Approved | null {
  for (const t of tasks) {
    const p = (t.payload ?? {}) as { dailyCents?: unknown; days?: unknown };
    const daily = Number(p.dailyCents), days = Number(p.days);
    if (!t.decidedAt || !Number.isFinite(daily) || !Number.isFinite(days) || daily <= 0 || days <= 0) continue;
    const start = new Date(t.decidedAt);
    const end = new Date(start.getTime() + (days - 1) * 86400_000);
    return { dailyCents: daily, until: dayKeyOf(end), title: t.title };
  }
  return null;
}
