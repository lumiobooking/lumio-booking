'use client';

/**
 * rt314 — "Tổng đài tự kiểm tra": the last 7 days of AI calls read for faults
 * (claimed booking, broken call-back promise, repeats, drops, slow turns,
 * errors), with the calls to listen to. Hidden when the salon has no AI calls.
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '../lib/api';
import { ui } from '../lib/ui';

type Fault = 'claimed' | 'promise' | 'repeat' | 'dropped' | 'slow' | 'error';
interface Quality {
  days: number; checked: number; withFaults: number;
  counts: Record<Fault, number>;
  examples: { callId: string; fault: Fault; line: string; from: string | null; at: string }[];
  labels: Record<Fault, { vi: string; en: string }>;
}

export function VoiceQualityBox({ token, vi }: { token: string | null; vi: boolean }) {
  const [q, setQ] = useState<Quality | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => { if (token) apiFetch<Quality>('/voice/quality?days=7', { token }).then(setQ).catch(() => setQ(null)); }, [token]);
  if (!q || !q.checked) return null;
  const L = (v: string, e: string) => (vi ? v : e);
  const faults = (Object.keys(q.counts) as Fault[]).filter((f) => q.counts[f] > 0);
  const okPct = Math.round(((q.checked - q.withFaults) / q.checked) * 100);
  return (
    <div style={{ ...ui.card, padding: 14, marginBottom: 14 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
        <b style={{ fontSize: 15 }}>📞 {L('Tổng đài tự kiểm tra · 7 ngày', 'Hotline self-check · 7 days')}</b>
        <span style={{ fontSize: 13, color: okPct >= 90 ? 'var(--ink-good)' : okPct >= 75 ? 'var(--ink-warn)' : 'var(--ink-bad)', fontWeight: 700 }}>
          {L(`${okPct}% cuộc gọi không lỗi`, `${okPct}% of calls clean`)} ({q.checked - q.withFaults}/{q.checked})
        </span>
      </div>
      {faults.length === 0 ? (
        <div style={{ fontSize: 13, color: 'var(--ink-good)', marginTop: 6 }}>{L('Không thấy lỗi nào trong các cuộc gọi gần đây.', 'No faults found in recent calls.')}</div>
      ) : (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
            {faults.map((f) => (
              <span key={f} style={{ fontSize: 12.5, padding: '4px 10px', borderRadius: 999, border: '1px solid var(--c334155)', color: f === 'slow' || f === 'dropped' ? 'var(--ink-warn)' : 'var(--ink-bad)' }}>
                {q.labels[f][vi ? 'vi' : 'en']}: <b>{q.counts[f]}</b>
              </span>
            ))}
          </div>
          <button type="button" onClick={() => setOpen(!open)} style={{ marginTop: 8, background: 'none', border: 'none', padding: 0, color: 'var(--ink-link)', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', fontSize: 13 }}>
            {open ? L('Ẩn chi tiết', 'Hide details') : L('Xem các cuộc gọi cần nghe lại', 'See the calls to review')}
          </button>
          {open && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
              {q.examples.map((x, i) => (
                <div key={i} style={{ fontSize: 12.5, padding: '6px 8px', borderRadius: 8, border: '1px solid var(--c334155)' }}>
                  <b>{q.labels[x.fault][vi ? 'vi' : 'en']}</b> · {x.from || '—'} · {new Date(x.at).toLocaleString(vi ? 'vi-VN' : 'en-US', { dateStyle: 'short', timeStyle: 'short' })}
                  <div style={{ color: 'var(--c94a3b8)', marginTop: 2 }}>“{x.line}”</div>
                </div>
              ))}
              <Link href="/salon/voice" style={{ fontSize: 13, color: 'var(--ink-link)', fontWeight: 700 }}>{L('Mở Tổng đài AI để nghe lại và dạy AI →', 'Open AI Hotline to review and teach the AI →')}</Link>
            </div>
          )}
        </>
      )}
    </div>
  );
}
