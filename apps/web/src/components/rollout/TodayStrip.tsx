'use client';

/** rt760 — one line on top of the Support page: an employee sees the shops left today until they are done; a lead sees who has not started. One read per visit. */
import { useEffect, useState } from 'react';
import { apiFetch } from '../../lib/api';
import { T, btn, card } from './rollout-ui';

interface Today { lead: boolean; target: number; worked: number; held: number; left: string[]; unassigned: number; staff: { name: string; worked: number; left: number }[] }
export function TodayStrip({ token }: { token: string | null }) {
  const [d, setD] = useState<Today | null>(null);
  useEffect(() => { if (!token) return; let on = true; apiFetch<Today>('/support/rollout/today', { token, quiet: true }).then((r) => { if (on) setD(r); }).catch(() => undefined); return () => { on = false; }; }, [token]);
  if (!d) return null; const idle = d.staff.filter((p) => !p.worked && p.left > 0).map((p) => p.name); const behind = d.staff.reduce((a, p) => a + p.left, 0);
  const text = d.lead ? (d.unassigned ? `${d.unassigned} tiệm chưa giao cho ai để giải thích chương trình kéo khách.` : idle.length ? `Hôm nay chưa làm tiệm nào: ${idle.join(', ')}.` : behind ? `Hôm nay cả đội còn ${behind} tiệm phải làm.` : '') : d.left.length ? `Hôm nay bạn còn ${d.left.length} tiệm phải gọi: ${d.left.slice(0, 3).join(', ')}${d.left.length > 3 ? '…' : ''}` : '';
  if (!text) return null;
  return <section role="status" style={{ ...card, border: '2px solid #c2410c', padding: '12px 16px', marginBottom: 14, display: 'flex', flexWrap: 'wrap', gap: '8px 16px', alignItems: 'center', justifyContent: 'space-between', fontSize: 15, lineHeight: 1.5 }}><b style={{ fontWeight: 600, color: T.ink, flex: '1 1 260px' }}>{text}</b><a href="/agency/rollout" style={{ ...btn(true), display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>{d.lead ? 'Mở theo dõi' : 'Bắt đầu gọi'}</a></section>;
}
