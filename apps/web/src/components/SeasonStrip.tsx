'use client';

/**
 * rt434/rt438 — the season's name on the salon's admin screens. The band of
 * rt434 took a whole row on every page, so only a small pill in the top bar
 * remains (SeasonChip); the menu decoration (lib/season-admin.ts) does the rest.
 */
import { seasonFor, type SeasonKey } from '../lib/season';

const NAME: Record<SeasonKey, { vi: string; en: string }> = {
  christmas: { vi: 'Giáng sinh', en: 'Christmas' },
  newyear: { vi: 'Năm mới', en: 'New Year' },
  lunar: { vi: 'Tết', en: 'Lunar New Year' },
  summer: { vi: 'Mùa hè', en: 'Summer' },
  valentine: { vi: 'Valentine', en: "Valentine's" },
  spring: { vi: 'Mùa xuân', en: 'Spring' },
  mother: { vi: "Mother's Day", en: "Mother's Day" },
  halloween: { vi: 'Halloween', en: 'Halloween' },
  thanksgiving: { vi: 'Lễ Tạ ơn', en: 'Thanksgiving' },
  fall: { vi: 'Mùa thu', en: 'Fall' },
  winter: { vi: 'Mùa đông', en: 'Winter' },
};

/**
 * rt438 — the band took a whole row on every page; this is all that is left
 * of it: one small pill in the top bar, in the season's colour. For the
 * owner it opens Settings › Branding to change or turn the season off.
 */
export function SeasonChip({ theme, vi, canChange, country, pickedAt }: { theme: string | null | undefined; vi: boolean; canChange: boolean; country?: string | null; pickedAt?: string | null }) {
  const season = seasonFor(theme, new Date(), { country, pickedAt });
  if (!season) return null;
  const name = NAME[season.key][vi ? 'vi' : 'en'];
  const style = { display: 'inline-flex', alignItems: 'center', gap: 6, height: 32, padding: '0 12px', borderRadius: 999, background: season.accent, color: '#fff', fontSize: 13, fontWeight: 700, textDecoration: 'none', whiteSpace: 'nowrap' } as const;
  const dot = <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: 2, background: season.accent2 === '#1f6b45' ? '#f1c64a' : '#fff', transform: 'rotate(45deg)' }} />;
  const title = vi ? 'Trang đặt lịch và tài khoản khách đang dùng giao diện mùa này' : "Your client pages wear this season's look";
  return canChange
    ? <a href="/salon/settings?tab=branding" title={`${title} · ${vi ? 'bấm để đổi hoặc tắt' : 'click to change or turn off'}`} style={style}>{dot}{name}</a>
    : <span title={title} style={style}>{dot}{name}</span>;
}
