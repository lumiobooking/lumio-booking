/**
 * rt528 — TWO WAYS TO MEASURE A BUSINESS.
 *
 * "bạn phải linh động theo ngành nghề vì một số ngành nghề họ không đi hệ
 * thống booking của tôi... nên bạn phải có lộ trình và báo cáo đúng với ngành
 * nghề đó" (CEO, 19/12).
 *
 *  - booking: the business takes appointments on Lumio — the report counts
 *    appointments, arrivals, returning clients.
 *  - walkin: it does not (restaurants, bánh mì, cafés, or any shop that books
 *    elsewhere). The report counts what Google and the channels can count:
 *    calls, directions, website visits, messages; returning guests only when
 *    loyalty or gift cards run on Lumio. Nothing is guessed.
 *
 * Default: F&B → walkin; others → walkin when the last 60 days had no booking
 * at all. The team can pin either per business (setting row, per tenant).
 */
export const MODE_KEY = 'measure_mode';
export type Mode = 'booking' | 'walkin';
export type ModeChoice = 'auto' | Mode;

export interface ModeView { mode: Mode; choice: ModeChoice; reason: string }

export function cleanModeChoice(raw: unknown): ModeChoice {
  const v = raw && typeof raw === 'object' ? (raw as { mode?: unknown }).mode : raw;
  return v === 'booking' || v === 'walkin' ? v : 'auto';
}

export function resolveMode(x: { choice: ModeChoice; fnb: boolean; booked60: number; garden?: boolean }): ModeView {
  if (x.choice === 'booking') return { mode: 'booking', choice: 'booking', reason: 'Team chọn: tiệm dùng đặt lịch Lumio' };
  if (x.choice === 'walkin') return { mode: 'walkin', choice: 'walkin', reason: 'Team chọn: tiệm không dùng đặt lịch Lumio' };
  if (x.garden) return { mode: 'walkin', choice: 'auto', reason: 'Tự động: nhà vườn bán cây, đo theo khách gọi, nhắn tin, chỉ đường tới vườn' };
  if (x.fnb) return { mode: 'walkin', choice: 'auto', reason: 'Tự động: nhà hàng, quán ăn, cafe đo theo khách liên hệ và ghé quán' };
  if (x.booked60 === 0) return { mode: 'walkin', choice: 'auto', reason: 'Tự động: 60 ngày qua chưa có lịch hẹn nào trên Lumio' };
  return { mode: 'booking', choice: 'auto', reason: `Tự động: ${x.booked60} lịch hẹn trên Lumio trong 60 ngày qua` };
}

/** Everything a person did to reach the business this month, counted by Google and Lumio. */
export function contactsOf(f: { gbp: { calls: number; directions: number; website: number } | null; messengerThreads: number; calls: number }): { total: number | null; calls: number; directions: number; website: number; messages: number; aiCalls: number } {
  const g = f.gbp;
  const parts = { calls: g?.calls ?? 0, directions: g?.directions ?? 0, website: g?.website ?? 0, messages: f.messengerThreads || 0, aiCalls: f.calls || 0 };
  const known = !!g || parts.messages > 0 || parts.aiCalls > 0;
  return { total: known ? parts.calls + parts.directions + parts.website + parts.messages + parts.aiCalls : null, ...parts };
}
