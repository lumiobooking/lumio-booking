'use client';
/**
 * rt672 — WHICH SUBJECT OF THE PLAN BROUGHT BOOKINGS.
 *
 * The team's question when it plans a month: what should this shop get more of? This strip answers from the shop's own
 * numbers — the fifteen subjects of the month, how many posts of each went out in the last three months, and how many
 * bookings came through the booking link under them. It opens only when asked for, and says plainly what the number
 * is: a floor (people who booked through the link under a post), for comparing subjects, never a promise.
 * Team only on the page; the API also lets the shop's owner or manager read their own.
 */
import { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';

interface Row { slot: string; day: number; topic: string; goal: string; posted: number; measured: number; bookings: number }
interface View { months: string[]; rows: Row[]; posted: number; measured: number; bookings: number; best: string | null }

export function TopicResults({ token, vi }: { token: string | null; vi: boolean }) {
  const [view, setView] = useState<View | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!token) return;
    let off = false;
    apiFetch<View>('/content/plan-sheet/draft/topic-results', { token, quiet: true }).then((v) => { if (!off) setView(v); }).catch(() => undefined);
    return () => { off = true; };
  }, [token]);

  const T = (a: string, b: string) => (vi ? a : b);
  if (!view || view.posted === 0) return null;
  const best = view.rows.find((r) => r.slot === view.best) ?? null;
  const top = Math.max(1, ...view.rows.map((r) => r.bookings));
  const mm = (m: string) => `${Number(m.slice(5, 7))}/${m.slice(0, 4)}`;
  const cap = { fontSize: 12, fontWeight: 700, color: 'var(--c94a3b8)', letterSpacing: '.04em', textTransform: 'uppercase' } as const;
  const COLS = 'minmax(170px, 1.6fr) minmax(110px, 1fr) 70px minmax(120px, 1.2fr)';
  const headline = view.measured === 0
    ? T(`${view.posted} bài đã đăng, chưa bài nào có link đo. Bật "Bình luận sau khi đăng" kèm link đặt lịch để bắt đầu đo.`, `${view.posted} posts went out, none with a measured link yet. Turn on the comment with the booking link to start measuring.`)
    : view.bookings === 0
      ? T(`${view.measured} bài có link đo, chưa có lượt đặt nào qua link dưới bài.`, `${view.measured} measured posts, no booking through a post's link yet.`)
      : T(`${view.bookings} lượt đặt qua link dưới bài, từ ${view.measured} bài có đo.${best ? ` Nhiều nhất: ${best.topic} (${best.bookings}).` : ''}`, `${view.bookings} bookings through post links, from ${view.measured} measured posts.${best ? ` Most: ${best.topic} (${best.bookings}).` : ''}`);

  return (
    <section aria-label={T('Chủ đề nào ra lượt đặt', 'Bookings by subject')} style={{ border: '1px solid var(--c334155)', borderRadius: 14, marginBottom: 12, minWidth: 0, overflow: 'hidden' }}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        style={{ all: 'unset', boxSizing: 'border-box', width: '100%', cursor: 'pointer', display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '2px 12px', padding: '12px 16px', minHeight: 44 }}>
        <strong style={{ fontSize: 15, color: 'var(--ce2e8f0)' }}>{T('Chủ đề nào ra lượt đặt', 'Bookings by subject')} {open ? '▴' : '▾'}</strong>
        <span style={{ flex: 1, minWidth: 200, fontSize: 13, lineHeight: 1.45, color: view.bookings > 0 ? 'var(--ink-good)' : 'var(--c94a3b8)' }}>{headline}</span>
      </button>
      {open && (
        <>
          <div style={{ overflowX: 'auto' }}>
            <div role="table" style={{ minWidth: 520 }}>
              <div role="row" style={{ display: 'grid', gridTemplateColumns: COLS, gap: '0 12px', padding: '8px 16px', borderTop: '1px solid var(--c334155)', borderBottom: '1px solid var(--c334155)' }}>
                {[T('Chủ đề (ngày trong tháng)', 'Subject (day of month)'), T('Mục tiêu', 'Goal'), T('Bài đăng', 'Posts'), T('Lượt đặt qua link', 'Bookings via link')].map((t) => <span key={t} role="columnheader" style={cap}>{t}</span>)}
              </div>
              {view.rows.map((r) => (
                <div key={r.slot} role="row" style={{ display: 'grid', gridTemplateColumns: COLS, gap: '0 12px', alignItems: 'center', padding: '8px 16px', borderBottom: '1px solid var(--c334155)' }}>
                  <span role="cell" style={{ fontSize: 14, fontWeight: 600, color: 'var(--ce2e8f0)', minWidth: 0 }}>{r.topic} <span style={{ fontWeight: 400, color: 'var(--c94a3b8)' }}>· {r.day}</span></span>
                  <span role="cell" style={{ fontSize: 13, color: 'var(--c94a3b8)', minWidth: 0 }}>{r.goal}</span>
                  <span role="cell" style={{ fontSize: 14, color: 'var(--ce2e8f0)' }}>{r.posted}</span>
                  <span role="cell" style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                    {r.measured === 0
                      ? <span style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{r.posted > 0 ? T('chưa đo được', 'not measured') : '—'}</span>
                      : (
                        <>
                          <strong style={{ fontSize: 14, minWidth: 18, color: r.bookings > 0 ? 'var(--ink-good)' : 'var(--ce2e8f0)' }}>{r.bookings}</strong>
                          <span aria-hidden style={{ flex: 1, height: 8, borderRadius: 999, background: 'var(--c334155)', overflow: 'hidden' }}><span style={{ display: 'block', width: `${Math.round((r.bookings / top) * 100)}%`, height: '100%', background: 'var(--ink-good)' }} /></span>
                        </>
                      )}
                  </span>
                </div>
              ))}
            </div>
          </div>
          <p style={{ margin: 0, padding: '10px 16px 14px', fontSize: 12, lineHeight: 1.5, color: 'var(--c94a3b8)' }}>
            {T(`Tính từ ${mm(view.months[0])} đến ${mm(view.months[view.months.length - 1])}. Chỉ đếm khách bấm link đặt lịch Lumio viết dưới bài rồi đặt; khách xem bài rồi gọi, ghé tiệm hoặc đặt qua Google không nằm trong số này. Đây là mức tối thiểu, dùng để so chủ đề với nhau, không dùng để cam kết kết quả với tiệm.`,
              `From ${mm(view.months[0])} to ${mm(view.months[view.months.length - 1])}. Counts only people who booked through the booking link Lumio writes under a post; calls, walk-ins and Google bookings are not in it. A floor, for comparing subjects, not a promise to the shop.`)}
          </p>
        </>
      )}
    </section>
  );
}
