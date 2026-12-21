'use client';

/**
 * The AI strip (rt329, unannounced): one quiet line on an ordinary screen —
 * the calendar, the inbox, the posts — saying what the AI team has for this
 * screen, with a way into the office. SalonShell draws it only where the
 * office is open to this person (the same 'aiOffice' switch), never on the
 * till, and it folds away for good with one tap (remembered per browser).
 */

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '../../lib/auth';
import { apiFetch } from '../../lib/api';
import { useLang } from '../../lib/i18n';

import type { StripPage } from './strip-pages';
export { stripPageFor } from './strip-pages';

const KEY = 'lumio_office_strip_off';
const NAMES: Record<string, string> = { nam: 'Nam', ha: 'Hà', vy: 'Vy', may: 'Mây', ngoc: 'Ngọc' };
const COLORS: Record<string, string> = { nam: '#B7791F', ha: '#3B82F6', vy: '#0EA5A4', may: '#D9467A', ngoc: '#0EA5E9' };
const TEXT: Record<string, [string, string]> = {
  appointments: ['lịch hôm nay', 'bookings today'],
  callbacks: ['khách cần gọi lại', 'clients to call back'],
  chats: ['cuộc chat hôm nay', 'chats today'],
  toApprove: ['bài chờ duyệt', 'posts to approve'],
  design: ['bài đang làm hình', 'posts in design'],
};

/** An assistant's initial on its own accent colour (which does not flip with the theme). */
const DOT = { width: 20, height: 20, borderRadius: '50%', color: '#fff', fontSize: 11, fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' } as const;

export function OfficeStrip({ page }: { page: StripPage }) {
  const { token } = useAuth();
  const { lang } = useLang();
  const vi = lang === 'vi';
  const [off, setOff] = useState(true);
  const [items, setItems] = useState<{ agent: string; n: number; key: string }[] | null>(null);

  useEffect(() => { try { setOff(window.localStorage.getItem(KEY) === '1'); } catch { setOff(false); } }, []);
  useEffect(() => {
    if (!token || off) return;
    let gone = false;
    apiFetch<{ items: { agent: string; n: number; key: string }[] }>(`/ai-office/strip?page=${page}`, { token, quiet: true })
      .then((r) => { if (!gone) setItems(r.items); }).catch(() => { /* no strip is the right failure */ });
    return () => { gone = true; };
  }, [token, page, off]);

  if (off || !items) return null;
  const hide = () => { try { window.localStorage.setItem(KEY, '1'); } catch { /* ignore */ } setOff(true); };
  return (
    <div className="ofc-strip" role="note" aria-label={vi ? 'Đội AI' : 'AI team'} style={{
      display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '6px 10px', marginBottom: 10,
      borderRadius: 10, border: '1px solid var(--line)', background: 'var(--c111827)', fontSize: 13, color: 'var(--ccbd5e1)',
    }}>
      {/* rt540: hidden on a phone — it took a fifth of the screen above the inbox. */}
      <style dangerouslySetInnerHTML={{ __html: '@media (max-width: 760px){.ofc-strip{display:none!important}}' }} />
      {items.map((i) => (
        <span key={i.key} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span aria-hidden="true" style={{ ...DOT, background: COLORS[i.agent] ?? '#64748b' }}>{(NAMES[i.agent] ?? '?').slice(0, 1)}</span>
          <span><strong style={{ color: 'var(--ce2e8f0)' }}>{NAMES[i.agent]}</strong>: {i.n} {TEXT[i.key]?.[vi ? 0 : 1] ?? ''}</span>
        </span>
      ))}
      <span style={{ flex: 1 }} />
      <Link href="/salon/office" style={{ color: '#818cf8', textDecoration: 'none' }}>{vi ? 'Văn phòng AI' : 'AI office'} →</Link>
      <button type="button" onClick={hide} aria-label={vi ? 'Ẩn dòng này' : 'Hide this line'} style={{ background: 'transparent', border: 0, color: 'var(--c94a3b8)', cursor: 'pointer', fontSize: 16, lineHeight: 1, padding: 4 }}>×</button>
    </div>
  );
}
