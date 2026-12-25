'use client';
/**
 * rt595 — ONE APPROVAL FOR THE WEEK.
 *
 * The machine drafts and designs each planned day on its own. What was left
 * to the team was opening every day to press "Lên lịch". This bar shows the
 * week's drafts side by side — picture, first words, state — and one button
 * puts every finished one on the calendar and asks the salon to approve. A
 * day the team unticks stays a draft; a day that is not finished (still being
 * drawn, no picture) says why and is never sent. Team only (the API checks).
 */
import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';

interface Item { day: string; topic: string; state: 'ready' | 'designing' | 'incomplete' | 'scheduled' | 'posted' | 'no_draft' | 'past'; why: string; thumb: string | null; isVideo: boolean; text: string; wide?: string | null }
interface WeekView { from: string; to: string; today: string; items: Item[]; ready: number }

const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const plus = (d: string, n: number) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

export function PlanWeekApprove({ token, vi, onDone, onOpenDay }: { token: string | null; vi: boolean; onDone: () => void; onOpenDay?: (day: string) => void }) {
  const T = (a: string, b: string) => (vi ? a : b);
  const [anchor, setAnchor] = useState<string | null>(null);
  const [view, setView] = useState<WeekView | null>(null);
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // rt637 (kept ABOVE the early return below: a hook after it made the page crash once the week had loaded — React #310)
  const [again, setAgain] = useState<{ done: number; total: number } | null>(null);

  const load = useCallback(async (day: string) => {
    if (!token) return;
    try { setView(await apiFetch<WeekView>(`/content/plan-sheet/draft/week/${day}`, { token, quiet: true })); }
    catch { setView(null); }
  }, [token]);

  useEffect(() => { void load(anchor ?? new Date().toISOString().slice(0, 10)); }, [anchor, load]);

  if (!view) return null;
  const ready = view.items.filter((i) => i.state === 'ready' && !skip.has(i.day));
  const thisWeek = view.today >= view.from && view.today <= view.to;

  async function approve() {
    if (!view || !ready.length || busy) return;
    setBusy(true); setMsg(null);
    try {
      const r = await apiFetch<{ sent: string[]; failed: { day: string; why: string }[]; view: WeekView }>(`/content/plan-sheet/draft/week/${view.from}/approve`, { method: 'POST', token, body: { skip: [...skip] } });
      setView(r.view); setSkip(new Set());
      setMsg(r.failed.length
        ? { ok: false, text: T(`Đã lên lịch ${r.sent.length} bài. ${r.failed.length} bài chưa lên được: ${r.failed.map((f) => `${dm(f.day)} — ${f.why}`).join(' · ')}`, `${r.sent.length} scheduled. ${r.failed.length} could not go: ${r.failed.map((f) => `${dm(f.day)} — ${f.why}`).join(' · ')}`) }
        : { ok: true, text: T(`Đã lên lịch ${r.sent.length} bài và gửi tiệm duyệt.`, `${r.sent.length} posts scheduled and sent to the salon for approval.`) });
      onDone();
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'error' }); }
    finally { setBusy(false); }
  }

  // rt637 — THE WHOLE WEEK DESIGNED AGAIN, in one press: every draft that is ready and still ticked gets a new look
  // (the next ones in the shop's own set), one after another. Nothing already on the calendar or posted is touched.
  async function redesignWeek() {
    if (!view || !ready.length || busy || again) return;
    const days = ready.map((i) => i.day); let ok = 0; const bad: string[] = [];
    setMsg(null); setAgain({ done: 0, total: days.length });
    for (const d of days) {
      try { await apiFetch(`/content/plan-sheet/draft/${d}/redesign`, { method: 'POST', token, body: {}, quiet: true }); ok += 1; } catch { bad.push(dm(d)); }
      setAgain({ done: ok + bad.length, total: days.length });
    }
    setAgain(null);
    setMsg({ ok: !bad.length, text: T(`Đã yêu cầu thiết kế lại ${ok} bài; máy dựng xong thì bài tự cập nhật.${bad.length ? ` Chưa được: ${bad.join(', ')}.` : ''}`, `${ok} posts sent to be designed again.${bad.length ? ` Failed: ${bad.join(', ')}.` : ''}`) });
    await load(view.from);
  }

  const tone = (s: Item['state']) => (s === 'ready' ? 'var(--ink-good)' : s === 'scheduled' || s === 'posted' ? 'var(--c94a3b8)' : 'var(--ink-warn)');
  const label = (i: Item) => (i.state === 'ready' ? T('Sẵn sàng', 'Ready') : i.why);
  const navBtn = { fontFamily: 'inherit', minHeight: 32, padding: '0 10px', borderRadius: 8, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--ce2e8f0)', fontSize: 12, fontWeight: 700, cursor: 'pointer' } as const;

  return (
    <section aria-label={T('Duyệt cả tuần', 'Approve the week')} style={{ border: '1px solid var(--c334155)', borderRadius: 12, padding: 12, marginBottom: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <strong style={{ fontSize: 14, color: 'var(--ce2e8f0)' }}>{T('Duyệt cả tuần', 'Approve the week')}</strong>
        <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{dm(view.from)} – {dm(view.to)}{thisWeek ? T(' · tuần này', ' · this week') : ''}</span>
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
          <button type="button" style={navBtn} onClick={() => { setSkip(new Set()); setMsg(null); setAnchor(plus(view.from, -7)); }} aria-label={T('Tuần trước', 'Previous week')}>←</button>
          <button type="button" style={navBtn} onClick={() => { setSkip(new Set()); setMsg(null); setAnchor(plus(view.from, 7)); }} aria-label={T('Tuần sau', 'Next week')}>{T('Tuần sau →', 'Next week →')}</button>
        </span>
      </div>
      {view.items.length === 0 ? (
        <span style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{T('Tuần này plan chưa có ngày nào.', 'Nothing planned this week.')}</span>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 8 }}>
          {view.items.map((i) => {
            const can = i.state === 'ready'; const on = can && !skip.has(i.day);
            return (
              <div key={i.day} style={{ border: `1px solid ${on ? 'var(--ink-good)' : 'var(--c334155)'}`, borderRadius: 10, overflow: 'hidden', display: 'flex', flexDirection: 'column', opacity: can || i.state === 'scheduled' || i.state === 'posted' ? 1 : 0.75 }}>
                <button type="button" onClick={() => onOpenDay?.(i.day)} title={onOpenDay ? T('Mở ngày này', 'Open this day') : undefined} style={{ all: 'unset', cursor: onOpenDay ? 'pointer' : 'default', display: 'block', aspectRatio: '4 / 5', background: 'var(--c1e293b)' }}>
                  {i.thumb
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={i.thumb} alt={i.topic || dm(i.day)} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                    : <span style={{ display: 'flex', height: '100%', alignItems: 'center', justifyContent: 'center', fontSize: 12, color: 'var(--c94a3b8)', padding: 8, textAlign: 'center' }}>{i.why}</span>}
                </button>
                <div style={{ padding: '6px 8px 8px', display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--ce2e8f0)' }}>{dm(i.day)}{i.isVideo ? ' · video' : ''}</span>
                  <span style={{ fontSize: 12, color: 'var(--c94a3b8)', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{i.topic || i.text}</span>
                  {i.wide && <a href={i.wide} target="_blank" rel="noreferrer" style={{ fontSize: 12, color: 'var(--ink-link)', textDecoration: 'none' }}>{T('Xem bản ngang cho Google ↗', 'See the wide version for Google ↗')}</a>}
                  {can ? (
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: tone(i.state), minHeight: 28, cursor: 'pointer' }}>
                      <input type="checkbox" checked={on} onChange={() => setSkip((s) => { const n = new Set(s); if (n.has(i.day)) n.delete(i.day); else n.add(i.day); return n; })} />
                      {on ? T('Sẽ lên lịch', 'Will schedule') : T('Để lại', 'Left out')}
                    </label>
                  ) : <span style={{ fontSize: 12, color: tone(i.state), minHeight: 28, display: 'flex', alignItems: 'center' }}>{label(i)}</span>}
                </div>
              </div>
            );
          })}
        </div>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <button type="button" disabled={busy || !ready.length} onClick={() => void approve()}
          style={{ fontFamily: 'inherit', minHeight: 44, padding: '0 16px', borderRadius: 10, border: '1px solid var(--ink-good)', background: 'transparent', color: 'var(--ink-good)', fontSize: 14, fontWeight: 700, cursor: busy || !ready.length ? 'not-allowed' : 'pointer', opacity: busy || !ready.length ? 0.5 : 1 }}>
          {busy ? T('Đang lên lịch…', 'Scheduling…') : T(`Duyệt & lên lịch ${ready.length} bài`, `Approve & schedule ${ready.length}`)}
        </button>
        <button type="button" disabled={busy || !!again || !ready.length} onClick={() => void redesignWeek()}
          style={{ fontFamily: 'inherit', minHeight: 44, padding: '0 14px', borderRadius: 10, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--ce2e8f0)', fontSize: 13, fontWeight: 600, cursor: busy || again || !ready.length ? 'not-allowed' : 'pointer', opacity: busy || again || !ready.length ? 0.5 : 1 }}>
          {again ? T(`Đang gửi ${again.done}/${again.total}…`, `Sending ${again.done}/${again.total}…`) : T(`Thiết kế lại ${ready.length} bài`, `Design ${ready.length} again`)}
        </button>
        <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{T('Bài sẽ lên lịch đúng ngày và gửi tiệm duyệt. Bỏ tích bài nào chưa ưng; muốn sửa thì mở ngày đó trong bảng plan bên dưới.', 'Posts go on the calendar and to the salon for approval. Untick any you are not happy with; to edit one, open its day in the plan below.')}</span>
      </div>
      {msg && <div role="status" style={{ fontSize: 13, color: msg.ok ? 'var(--ink-good)' : 'var(--ink-bad)' }}>{msg.text}</div>}
    </section>
  );
}
