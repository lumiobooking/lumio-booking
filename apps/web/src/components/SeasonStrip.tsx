'use client';

/**
 * rt434 — the season on the salon's own admin screens: one slim band at the
 * top of every page, in the season's colours, with its decoration. It says
 * that the client pages use the same look and, for the owner, where to change
 * or turn it off. It can be hidden for the rest of the day.
 */
import { useEffect, useState } from 'react';
import { seasonFor, type SeasonKey } from '../lib/season';
import { SeasonDecor } from './SeasonDecor';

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

const KEY = 'lumio_season_strip_hidden';
const today = () => new Date().toISOString().slice(0, 10);

export function SeasonStrip({ theme, vi, canChange, country, pickedAt }: { theme: string | null | undefined; vi: boolean; canChange: boolean; country?: string | null; pickedAt?: string | null }) {
  const season = seasonFor(theme, new Date(), { country, pickedAt });
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    let h = false;
    try { h = localStorage.getItem(KEY) === today(); } catch { /* storage blocked: show it */ }
    setHidden(h);
  }, []);
  if (!season || hidden) return null;
  const hide = () => { try { localStorage.setItem(KEY, today()); } catch { /* ignore */ } setHidden(true); };
  const name = NAME[season.key][vi ? 'vi' : 'en'];
  return (
    <div role="note" style={{ position: 'relative', isolation: 'isolate', borderRadius: 12, padding: '10px 14px', marginBottom: 14, color: '#fff', minHeight: 44,
      display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap',
      background: `linear-gradient(110deg, ${season.accent} 0%, ${season.accent} 55%, ${season.accent}cc 100%)` }}>
      <SeasonDecor season={season} />
      <span style={{ fontWeight: 700, fontSize: 15 }}>{name}</span>
      <span style={{ fontSize: 14, opacity: 0.92, flex: '1 1 240px', minWidth: 0 }}>
        {vi ? 'Trang đặt lịch và tài khoản khách của tiệm đang dùng giao diện mùa này.' : "Your booking page and client accounts are wearing this season's look."}
      </span>
      {canChange && (
        <a href="/salon/settings?tab=branding" style={{ fontSize: 14, fontWeight: 600, color: '#fff', textDecoration: 'underline', whiteSpace: 'nowrap' }}>
          {vi ? 'Đổi hoặc tắt' : 'Change or turn off'}
        </a>
      )}
      <button type="button" onClick={hide} aria-label={vi ? 'Ẩn hôm nay' : 'Hide for today'}
        style={{ border: 0, background: 'rgba(255,255,255,0.18)', color: '#fff', borderRadius: 8, padding: '6px 10px', fontSize: 13, cursor: 'pointer', whiteSpace: 'nowrap' }}>
        {vi ? 'Ẩn hôm nay' : 'Hide today'}
      </button>
    </div>
  );
}
