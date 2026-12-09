/**
 * rt363 — Khoa runs ads through Meta's official Marketing API, the safe way.
 *
 * THE SAFETY RAILS, IN ORDER
 *
 *   1. No password, no browser: the salon connects its ad account once
 *      (OAuth); Lumio holds a revocable token, encrypted.
 *   2. Nothing is spent without the owner's approved budget (an `ad_budget`
 *      task the owner said yes to). A plan above it is refused, not trimmed.
 *   3. A plan runs on a LIFETIME budget with a fixed end date: Meta itself
 *      cannot spend more than daily × days in total, whatever happens here.
 *   4. Everything is created PAUSED. It starts only when the owner presses
 *      "Bật chạy" on that plan.
 *   5. While nothing has been approved by Meta for Lumio (`ads_management`)
 *      or the switch META_ADS_WRITE_ENABLED is off, a launch is a DRY RUN:
 *      the exact requests are built and shown, none is sent.
 *   6. The daily check pauses a plan that overspends (> 115 % of its daily
 *      share) — the one thing Khoa may do on its own, because it only stops
 *      spending.
 *
 * Pure, so every rail is tested (ads-plan.spec.ts).
 */

export const RADIUS_MIN_MI = 1;
export const RADIUS_MAX_MI = 25;
export const DAYS_MAX = 30;
export const DAILY_MIN_CENTS = 300; // Meta refuses tiny daily budgets in most currencies
export const OVERSPEND = 1.15;

export interface PlanInput {
  name: string;
  dailyCents: number;
  days: number;
  /** start day in salon time, YYYY-MM-DD */
  startDay: string;
  address: string;
  radiusMi: number;
  ageMin: number;
  ageMax: number;
  /** 'all' | 'women' | 'men' */
  gender: string;
  destination: string;
  message: string;
  headline: string;
  imageUrl: string;
}

export interface Approved { dailyCents: number; until: string; title: string }

const HTTPS = /^https:\/\/[^\s]+$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Problems with a plan, in the owner's words. Empty = can be submitted. */
export function planProblems(p: PlanInput, approved: Approved | null): string[] {
  const out: string[] = [];
  if (!approved) out.push('Chủ tiệm chưa duyệt ngân sách quảng cáo — duyệt ngân sách trước.');
  if (!Number.isInteger(p.dailyCents) || p.dailyCents < DAILY_MIN_CENTS) out.push('Ngân sách mỗi ngày quá thấp (tối thiểu 3,00).');
  if (approved && p.dailyCents > approved.dailyCents) out.push(`Ngân sách mỗi ngày vượt mức chủ đã duyệt (${(approved.dailyCents / 100).toFixed(2)}).`);
  if (!Number.isInteger(p.days) || p.days < 1 || p.days > DAYS_MAX) out.push(`Số ngày chạy phải từ 1 đến ${DAYS_MAX}.`);
  if (!DAY.test(p.startDay)) out.push('Ngày bắt đầu không hợp lệ.');
  if (approved && DAY.test(p.startDay) && Number.isInteger(p.days)) {
    const end = addDays(p.startDay, p.days - 1);
    if (end > approved.until) out.push(`Lịch chạy kéo dài quá hạn ngân sách đã duyệt (đến ${approved.until}).`);
  }
  if (!p.address.trim()) out.push('Thiếu địa chỉ tiệm để nhắm khu vực.');
  if (!(p.radiusMi >= RADIUS_MIN_MI && p.radiusMi <= RADIUS_MAX_MI)) out.push(`Bán kính phải từ ${RADIUS_MIN_MI} đến ${RADIUS_MAX_MI} dặm.`);
  if (!(p.ageMin >= 18 && p.ageMax <= 65 && p.ageMin <= p.ageMax)) out.push('Độ tuổi phải trong 18–65.');
  if (!['all', 'women', 'men'].includes(p.gender)) out.push('Giới tính không hợp lệ.');
  if (!HTTPS.test(p.destination)) out.push('Link đặt lịch phải là https.');
  if (!HTTPS.test(p.imageUrl)) out.push('Thiếu ảnh quảng cáo.');
  if (p.message.trim().length < 20) out.push('Nội dung quảng cáo ngắn quá.');
  if (!p.headline.trim()) out.push('Thiếu tiêu đề.');
  return out;
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** The booking link with the source marks Lumio reads back (bookings keep utm_*). */
export function withUtm(url: string, campaign: string): string {
  try {
    const u = new URL(url);
    u.searchParams.set('utm_source', 'facebook');
    u.searchParams.set('utm_medium', 'paid');
    u.searchParams.set('utm_campaign', campaign.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'lumio');
    return u.toString();
  } catch { return url; }
}

export interface MetaCall { step: 'campaign' | 'adset' | 'creative' | 'ad'; path: string; body: Record<string, unknown> }

/**
 * The four requests that build the plan on Meta, all PAUSED. `startIso` /
 * `endIso` are the salon-time start (00:00) and end (23:59) as UTC instants.
 * `{campaign_id}` / `{adset_id}` / `{creative_id}` are filled by the caller
 * from the previous step's answer.
 */
export function metaCalls(p: PlanInput, o: { act: string; pageId: string; startIso: string; endIso: string; currencyMinor?: number }): MetaCall[] {
  const link = withUtm(p.destination, p.name);
  const genders = p.gender === 'women' ? [2] : p.gender === 'men' ? [1] : undefined;
  return [
    {
      step: 'campaign', path: `${o.act}/campaigns`,
      body: { name: `Lumio · ${p.name}`, objective: 'OUTCOME_TRAFFIC', status: 'PAUSED', special_ad_categories: [], buying_type: 'AUCTION' },
    },
    {
      step: 'adset', path: `${o.act}/adsets`,
      body: {
        name: `Lumio · ${p.name} · ${p.radiusMi} mi`,
        campaign_id: '{campaign_id}',
        status: 'PAUSED',
        // A lifetime budget with an end date: Meta cannot spend more than this in total.
        lifetime_budget: p.dailyCents * p.days,
        start_time: o.startIso,
        end_time: o.endIso,
        billing_event: 'IMPRESSIONS',
        optimization_goal: 'LANDING_PAGE_VIEWS',
        bid_strategy: 'LOWEST_COST_WITHOUT_CAP',
        destination_type: 'WEBSITE',
        targeting: {
          geo_locations: { custom_locations: [{ address_string: p.address, radius: p.radiusMi, distance_unit: 'mile' }], location_types: ['home', 'recent'] },
          age_min: p.ageMin,
          age_max: p.ageMax,
          ...(genders ? { genders } : {}),
          publisher_platforms: ['facebook', 'instagram'],
          facebook_positions: ['feed', 'story', 'facebook_reels'],
          instagram_positions: ['stream', 'story', 'reels'],
          targeting_automation: { advantage_audience: 0 },
        },
      },
    },
    {
      step: 'creative', path: `${o.act}/adcreatives`,
      body: {
        name: `Lumio · ${p.name}`,
        object_story_spec: {
          page_id: o.pageId,
          link_data: { link, message: p.message, name: p.headline, picture: p.imageUrl, call_to_action: { type: 'BOOK_NOW', value: { link } } },
        },
      },
    },
    {
      step: 'ad', path: `${o.act}/ads`,
      body: { name: `Lumio · ${p.name}`, adset_id: '{adset_id}', creative: { creative_id: '{creative_id}' }, status: 'PAUSED' },
    },
  ];
}

/** Fill the {placeholders} of a call body from earlier answers. */
export function fillIds(body: Record<string, unknown>, ids: Record<string, string>): Record<string, unknown> {
  return JSON.parse(JSON.stringify(body).replace(/"\{(campaign_id|adset_id|creative_id)\}"/g, (_m, k: string) => JSON.stringify(ids[k] ?? '')));
}

/** May writes go to Meta at all? Both Meta's grant and Lumio's switch must say yes. */
export function writesEnabled(env: Record<string, string | undefined>, grantedScopes: string[]): { ok: boolean; why: string | null } {
  if (env.META_ADS_WRITE_ENABLED !== 'true') return { ok: false, why: 'Lumio chưa bật chạy quảng cáo thật (đang chạy thử, không gửi gì cho Meta).' };
  if (!grantedScopes.includes('ads_management')) return { ok: false, why: 'Tài khoản quảng cáo của tiệm chưa cấp quyền ads_management cho Lumio.' };
  return { ok: true, why: null };
}

/** The daily rail: a live plan that spent more than 115 % of its daily share yesterday is paused. */
export function shouldPause(plan: { status: string; dailyCents: number }, spentYesterdayCents: number): boolean {
  return plan.status === 'live' && spentYesterdayCents > plan.dailyCents * OVERSPEND;
}
