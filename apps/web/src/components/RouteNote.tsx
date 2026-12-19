'use client';

/**
 * rt505 — "Ghi chú lộ trình tháng" under the plan, in Vietnamese, for the
 * team and the owner to check what the system decided: the market and the
 * language posts go out in, the season, the holidays it found, where the
 * offer post went, and the month's fifteen subjects with this month's angle.
 * The posts themselves are written in the market's language.
 */
import { useState } from 'react';
import { ThreeMonths, type ThreeMonthsView } from './ThreeMonths';

export interface RouteNoteView {
  regionVi: string; langVi: string; season: string; design: string; offer: string;
  holidays: { date: string; name: string; big: boolean }[];
  offerDay: string | null; offerFor: string | null;
  rows: { day: string; subject: string; angle: string; goal: string; kind: string }[];
  lead: string;
  /** rt506: this month and the next two, side by side */
  three?: ThreeMonthsView | null;
  /** rt515: the trade has no route of its own (or is unclear) — nothing is written until the team acts. */
  gate?: { ok: boolean; reason?: 'unclear' | 'uncovered'; vi?: string } | null;
}

const dm = (d: string) => `${Number(d.slice(8, 10))}/${Number(d.slice(5, 7))}`;
const th = { fontSize: 11, fontWeight: 700, color: 'var(--c94a3b8)', textAlign: 'left' as const, padding: '6px 8px', borderBottom: '1px solid var(--c334155)', whiteSpace: 'nowrap' as const };
const td = { fontSize: 13, color: 'var(--ccbd5e1)', padding: '6px 8px', borderBottom: '1px solid var(--line)', verticalAlign: 'top' as const };

/** rt508: what the plan holds on a route day, so anybody can see whether the system did its part. */
export function dayCheck(r: RouteNoteView['rows'][number], e: { topic: string } | undefined): { label: string; tone: 'ok' | 'team' | 'none' } {
  if (!e || !e.topic.trim()) return r.day < new Date().toISOString().slice(0, 10) ? { label: 'Ngày đã qua, không có bài', tone: 'none' } : { label: 'Chưa điền', tone: 'none' };
  const same = e.topic.trim().toLowerCase() === r.angle.trim().toLowerCase();
  return same ? { label: 'Đúng lộ trình', tone: 'ok' } : { label: `Team đổi: ${e.topic.trim().slice(0, 60)}`, tone: 'team' };
}

export function RouteNote({ route, isMobile, startOpen = false, month, entries }: { route: RouteNoteView; isMobile: boolean; startOpen?: boolean; month?: string; entries?: Record<string, { topic: string }> }) {
  const [open, setOpen] = useState(startOpen);
  const [view, setView] = useState<'three' | 'month'>(route.three ? 'three' : 'month');
  return (
    <div style={{ marginTop: 12, borderRadius: 12, border: '1px solid var(--c334155)', padding: '12px 14px', display: 'grid', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <b style={{ fontSize: 14, color: 'var(--cf1f5f9)' }}>Ghi chú lộ trình tháng</b>
        <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>Khách ở {route.regionVi} · bài đăng bằng {route.langVi}</span>
      </div>
      {route.gate && !route.gate.ok ? (
        <div style={{ fontSize: 13, lineHeight: 1.6, padding: '10px 12px', borderRadius: 9, background: 'var(--wash-amber)', border: '1px solid var(--cf59e0b)', color: 'var(--cfcd34d)' }}>
          <b>⚠ Cần team bổ sung trước khi gửi khách.</b> {route.gate.vi}
          {route.gate.reason === 'unclear' && <> <a href="/salon/settings?tab=company" style={{ color: 'inherit', fontWeight: 700 }}>Mở Cài đặt › Doanh nghiệp →</a></>}
        </div>
      ) : (
        <div style={{ fontSize: 13, color: 'var(--ccbd5e1)', lineHeight: 1.6 }}>{route.lead}</div>
      )}
      {route.three && (
        <div role="tablist" style={{ display: 'flex', gap: 16, borderBottom: '1px solid var(--c334155)' }}>
          {([['three', 'Lộ trình 3 tháng'], ['month', 'Tháng này theo ngày']] as const).map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => { setView(k); setOpen(true); }}
              style={{ border: 0, background: 'none', padding: '6px 0', marginBottom: -1, borderBottom: `2px solid ${view === k ? 'var(--ink-link)' : 'transparent'}`, color: view === k ? 'var(--cf1f5f9)' : 'var(--c94a3b8)', fontWeight: 700, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }}>{l}</button>
          ))}
        </div>
      )}
      {route.three && view === 'three' && <ThreeMonths view={route.three} phone={isMobile} current={month} />}
      {view === 'month' && route.rows.length > 0 && (
        <>
          <button type="button" onClick={() => setOpen(!open)} style={{ justifySelf: 'start', fontSize: 12, fontWeight: 700, color: 'var(--ink-link)', background: 'none', border: 0, padding: 0, cursor: 'pointer', fontFamily: 'inherit' }}>
            {open ? 'Ẩn danh sách' : `Xem ${route.rows.length} bài hệ thống lên cho tháng này`}
          </button>
          {open && (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: isMobile ? 520 : 0 }}>
                <thead><tr><th style={th}>Ngày</th><th style={th}>Chủ đề</th><th style={th}>Tháng này viết về</th><th style={th}>Mục tiêu</th><th style={th}>Loại</th>{entries && <th style={th}>Trên Plan</th>}</tr></thead>
                <tbody>
                  {route.rows.map((r) => (
                    <tr key={r.day}>
                      <td style={{ ...td, whiteSpace: 'nowrap', fontWeight: 600 }}>{dm(r.day)}{route.offerDay === r.day && route.offerFor ? <span style={{ display: 'block', fontSize: 11, fontWeight: 500, color: 'var(--ink-warn)' }}>trước {route.offerFor}</span> : null}</td>
                      <td style={td}>{r.subject}</td>
                      <td style={{ ...td, fontWeight: 600, color: 'var(--cf1f5f9)' }}>{r.angle}</td>
                      <td style={td}>{r.goal}</td>
                      <td style={{ ...td, whiteSpace: 'nowrap' }}>{r.kind}</td>
                      {entries && (() => { const c = dayCheck(r, entries[r.day]); return <td style={{ ...td, fontWeight: 600, color: c.tone === 'ok' ? 'var(--ink-good)' : c.tone === 'team' ? 'var(--ink-link)' : 'var(--ink-warn)' }}>{c.label}</td>; })()}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div style={{ fontSize: 12, color: 'var(--c64748b)', lineHeight: 1.5 }}>
            Tên chủ đề và ghi chú để bằng tiếng Việt cho tiệm và đội Lumio dễ kiểm tra. Caption, chữ trên ảnh và video đăng ra ngoài dùng {route.langVi} cho đúng khách của tiệm.
          </div>
        </>
      )}
    </div>
  );
}
