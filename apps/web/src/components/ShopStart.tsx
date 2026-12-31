'use client';

/**
 * rt746 — "Bắt đầu vận hành": a shop that has not started shows this first on its calendar page — what is there, what is
 * missing with a way straight to it, and ONE button. Lumio's team only. Once started it is never drawn again.
 */
import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';

export interface StartStep { key: string; ok: boolean; must: boolean; label: { vi: string; en: string }; note: { vi: string; en: string }; href: string | null }
export interface StartView { state: 'new' | 'on' | 'off'; perMonth?: number; stuck?: { vi: string; en: string; href: string } | null; ready: boolean; week: { photos: number; videos: number } | null; steps: StartStep[] }
type Week = { photos: number | null; videos: number | null };

/** the package chosen on the card is whole: both numbers picked, 1 to 7 posts a week */
export const weekOk = (w: Week) => w.photos !== null && w.videos !== null && w.photos + w.videos >= 1 && w.photos + w.videos <= 7;

const btn = { fontFamily: 'inherit', minHeight: 44, padding: '0 16px', borderRadius: 10, fontSize: 14, fontWeight: 600, cursor: 'pointer' } as const;

export function ShopStartCard({ view, vi, week, setWeek, busy, error, onStart, onOff }: { view: StartView; vi: boolean; week: Week; setWeek: (w: Week) => void; busy: boolean; error: string | null; onStart: () => void; onOff: () => void }) {
  const T = (v: string, e: string) => (vi ? v : e); const L = (x: { vi: string; en: string }) => (vi ? x.vi : x.en);
  const okOf = (s: StartStep) => (s.key === 'package' ? weekOk(week) || (s.ok && week.photos === null && week.videos === null) : s.ok);
  const lacking = view.steps.filter((s) => s.must && !okOf(s)); const over = week.photos !== null && week.videos !== null && !weekOk(week);
  const pick = (which: 'photos' | 'videos', label: string) => (
    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 14, color: 'var(--ce2e8f0)' }}>
      {label}
      <select value={week[which] ?? ''} disabled={busy} onChange={(e) => setWeek({ ...week, [which]: e.target.value === '' ? null : Number(e.target.value) })}
        style={{ minHeight: 44, padding: '0 10px', borderRadius: 9, border: '1px solid var(--c334155)', background: 'var(--c0f172a)', color: 'var(--cf1f5f9)', fontSize: 16, fontFamily: 'inherit' }}>
        <option value="">{T('Chọn', 'Choose')}</option>
        {[0, 1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{n}</option>)}
      </select>
    </label>
  );
  return (
    <section aria-label={T('Bắt đầu vận hành', 'Start this shop')} style={{ marginBottom: 14, padding: '16px 18px', borderRadius: 14, border: '1.5px solid #6366f1', background: 'var(--c111827)', display: 'grid', gap: 4 }}>
      <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600, color: 'var(--cf1f5f9)' }}>{T('Tiệm này chưa bắt đầu vận hành', 'This shop has not started')}</h2>
      <p style={{ margin: '0 0 6px', fontSize: 14, lineHeight: 1.5, color: 'var(--c94a3b8)' }}>{T('Kiểm tra các mục dưới đây rồi bấm một lần. Máy lên plan, viết bài và thiết kế; nhân viên duyệt trước khi đăng.', 'Check the items below, then press once. The plan, captions and designs are made; your team approves before anything is posted.')}</p>
      {view.steps.map((s) => {
        const ok = okOf(s); const ink = ok ? 'var(--ink-good)' : s.must ? 'var(--ink-bad)' : 'var(--ink-warn)';
        return (
          <div key={s.key} style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 12px', alignItems: 'center', padding: '10px 0', borderTop: '1px solid var(--line)' }}>
            <span aria-hidden="true" style={{ width: 24, height: 24, borderRadius: 999, flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700, color: ink, border: `1.5px solid ${ink}` }}>{ok ? '✓' : '!'}</span>
            <div style={{ flex: s.key === 'package' ? '1 1 240px' : '1 1 170px', minWidth: 0 }}>
              <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--cf1f5f9)' }}>{L(s.label)}{!ok && <span style={{ marginLeft: 8, fontSize: 13, fontWeight: 600, color: ink }}>{s.must ? T('Bắt buộc', 'Required') : T('Nên có', 'Better with it')}</span>}</div>
              <div style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--c94a3b8)' }}>{L(s.note)}</div>
              {s.key === 'package' && over && <div role="alert" style={{ fontSize: 13, color: 'var(--ink-bad)' }}>{T('Mỗi tuần từ 1 tới 7 bài, tính cả ảnh và video.', 'From 1 to 7 a week, photos and videos together.')}</div>}
            </div>
            {s.key === 'package' ? <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>{pick('photos', T('Bài ảnh', 'Photo posts'))}{pick('videos', T('Video', 'Videos'))}</div>
              : s.href && <a href={s.href} style={{ ...btn, display: 'inline-flex', alignItems: 'center', textDecoration: 'none', color: 'var(--ink-link)', border: '1px solid var(--c334155)' }}>{ok ? T('Xem', 'View') : T('Bổ sung', 'Add')}</a>}
          </div>
        );
      })}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 14px', alignItems: 'center', paddingTop: 12, borderTop: '1px solid var(--line)' }}>
        <button type="button" disabled={busy || lacking.length > 0} onClick={onStart} style={{ ...btn, minHeight: 48, padding: '0 22px', fontSize: 16, border: '1px solid transparent', background: '#15803d', color: '#fff', opacity: busy || lacking.length ? 0.5 : 1, cursor: busy || lacking.length ? 'not-allowed' : 'pointer' }}>{busy ? T('Đang lên plan…', 'Laying out the plan…') : `▶ ${T('Bắt đầu vận hành', 'Start this shop')}`}</button>
        <span style={{ flex: '1 1 200px', fontSize: 13, color: lacking.length ? 'var(--ink-bad)' : 'var(--c94a3b8)' }}>{lacking.length ? `${T('Còn thiếu', 'Still missing')}: ${lacking.map((s) => L(s.label)).join(', ')}` : T('Đủ điều kiện để bắt đầu.', 'Ready to start.')}</span>
        <button type="button" disabled={busy} onClick={onOff} style={{ ...btn, padding: '0 4px', border: 'none', background: 'none', color: 'var(--c94a3b8)', fontSize: 13, textDecoration: 'underline' }}>{T('Tiệm này không làm content', 'No content for this shop')}</button>
      </div>
      {error && <p role="alert" style={{ margin: 0, fontSize: 14, color: 'var(--ink-bad)' }}>{error}</p>}
    </section>
  );
}

export function ShopRunning({ view, vi, onOpenPlan }: { view: StartView; vi: boolean; onOpenPlan: () => void }) {
  const T = (v: string, e: string) => (vi ? v : e); const w = view.week; const ink = view.stuck ? 'var(--ink-warn)' : 'var(--ink-good)';
  const pack = w ? [w.photos ? T(`${w.photos} bài ảnh`, `${w.photos} photo posts`) : '', w.videos ? T(`${w.videos} video`, `${w.videos} videos`) : ''].filter(Boolean).join(' + ') + T(' mỗi tuần', ' a week') : view.perMonth ? T(`${view.perMonth} bài mỗi tháng`, `${view.perMonth} posts a month`) : '';
  return (
    <div style={{ marginBottom: 12, padding: '4px 14px', minHeight: 44, borderRadius: 12, border: '1px solid var(--line)', background: 'var(--c111827)', display: 'flex', flexWrap: 'wrap', gap: '2px 12px', alignItems: 'center' }}>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 14, fontWeight: 600, color: ink }}><span aria-hidden="true" style={{ width: 9, height: 9, borderRadius: 999, background: ink }} />{view.stuck ? T('Đã bắt đầu, nhưng chưa lên được plan', 'Started, but no plan is being written') : T('Đang vận hành', 'Running')}</span>
      <span style={{ flex: '1 1 160px', fontSize: 13, color: 'var(--c94a3b8)' }}>{view.stuck ? (vi ? view.stuck.vi : view.stuck.en) : pack}</span>
      {view.stuck ? <a href={view.stuck.href} style={{ ...btn, display: 'inline-flex', alignItems: 'center', padding: '0 4px', color: 'var(--ink-link)', fontSize: 13, textDecoration: 'none' }}>{T('Bổ sung', 'Fix it')}</a>
        : <button type="button" onClick={onOpenPlan} style={{ ...btn, padding: '0 4px', border: 'none', background: 'none', color: 'var(--ink-link)', fontSize: 13 }}>{T('Đổi gói trong Plan tháng', 'Change the package in Month plan')}</button>}
    </div>
  );
}

export function ShopStart({ token, vi, onStarted, onOpenPlan }: { token: string | null; vi: boolean; onStarted: () => void; onOpenPlan: () => void }) {
  const [view, setView] = useState<StartView | null>(null); const [week, setWeek] = useState<Week>({ photos: null, videos: null });
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null); const [days, setDays] = useState<number | null>(null);
  const T = (v: string, e: string) => (vi ? v : e);
  const load = useCallback(async () => {
    if (!token) return;
    try { const v = await apiFetch<StartView>('/content/shop-start', { token, quiet: true }); setView(v); if (v.week) setWeek((w) => (w.photos === null && w.videos === null ? v.week! : w)); } catch { /* the page works without it */ }
  }, [token]);
  useEffect(() => { void load(); }, [load]);
  // back from the settings page in another tab: the ticks are read again
  useEffect(() => { const f = () => { if (document.visibilityState === 'visible' && view?.state === 'new' && days === null) void load(); }; document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, [load, view?.state, days]);
  const run = async (work: () => Promise<void>) => { setBusy(true); setError(null); try { await work(); } catch (e) { setError(e instanceof Error ? e.message : T('Chưa làm được, thử lại.', 'That did not work. Try again.')); } finally { setBusy(false); } };
  const off = (v: boolean) => run(async () => { await apiFetch('/content/shop-start/off', { method: 'POST', token, body: { off: v } }); await load(); });

  if (days !== null) return (
    <section role="status" style={{ marginBottom: 14, padding: '14px 18px', borderRadius: 14, border: '1.5px solid var(--ink-good)', background: 'var(--c111827)', display: 'flex', flexWrap: 'wrap', gap: '10px 16px', alignItems: 'center' }}>
      <div style={{ flex: '1 1 280px', minWidth: 0 }}>
        <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--ink-good)' }}>{T('Đã bắt đầu vận hành', 'Started')}</div>
        <div style={{ fontSize: 14, lineHeight: 1.5, color: 'var(--c94a3b8)' }}>{T(`Plan có ${days} ngày trong 3 tháng tới. Máy đang viết những bài đầu tiên, vài phút nữa tải lại trang là thấy. Các bài sau làm tiếp mỗi sáng.`, `The plan holds ${days} days over the next three months. The first posts are being written; reload in a few minutes. More follow each morning.`)}</div>
      </div>
      <button type="button" onClick={onOpenPlan} style={{ ...btn, border: '1px solid transparent', background: '#4f46e5', color: '#fff' }}>{T('Xem Plan tháng', 'Open the month plan')}</button>
    </section>
  );
  if (view?.state === 'off') return (
    <div style={{ marginBottom: 12, fontSize: 13, color: 'var(--c94a3b8)' }}>
      {T('Tiệm này đang đánh dấu không làm content.', 'This shop is marked as having no content work.')}{' '}
      <button type="button" disabled={busy} onClick={() => void off(false)} style={{ ...btn, padding: '0 4px', border: 'none', background: 'none', color: 'var(--ink-link)', fontSize: 13 }}>{T('Bật lại', 'Turn back on')}</button>
      {error && <span role="alert" style={{ color: 'var(--ink-bad)' }}> {error}</span>}
    </div>
  );
  // rt748: a running shop says so in the same place, so nobody looks for a button that has done its work
  if (view?.state === 'on') return <ShopRunning view={view} vi={vi} onOpenPlan={onOpenPlan} />;
  if (view?.state !== 'new') return null;
  return <ShopStartCard view={view} vi={vi} week={week} setWeek={setWeek} busy={busy} error={error} onOff={() => void off(true)}
    onStart={() => void run(async () => {
      const r = await apiFetch<{ days: number; already?: boolean }>('/content/shop-start', { method: 'POST', token, body: weekOk(week) ? { week } : {} });
      if (r.already) await load(); else setDays(r.days);
      onStarted();
    })} />;
}

export interface WaitingShop { id: string; name: string; since: string; unassigned?: boolean }
/** On the agency page: shops nobody has started. Nothing waiting → nothing drawn. */
export function ShopsToStart({ token, onOpen }: { token: string | null; onOpen: (s: WaitingShop) => void }) {
  const [items, setItems] = useState<WaitingShop[]>([]); const [all, setAll] = useState(false); const [busy, setBusy] = useState<string | null>(null); const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => { if (!token) return; try { setItems((await apiFetch<{ items: WaitingShop[] }>('/support/shop-start', { token, quiet: true })).items ?? []); } catch { /* the page works without it */ } }, [token]);
  useEffect(() => { void load(); }, [load]);
  const off = async (s: WaitingShop) => { setBusy(s.id); setError(null); try { await apiFetch(`/support/shop-start/${s.id}/off`, { method: 'POST', token, body: {} }); setItems((l) => l.filter((x) => x.id !== s.id)); } catch (e) { setError(e instanceof Error ? e.message : 'Chưa làm được, thử lại.'); } finally { setBusy(null); } };
  if (!items.length) return null;
  const shown = all ? items : items.slice(0, 3);
  return (
    <section aria-label="Tiệm chưa bắt đầu vận hành" style={{ marginBottom: 14, padding: '12px 14px', borderRadius: 12, border: '1.5px solid #6366f1', background: 'var(--c111827)', display: 'grid', gap: 4 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 10px', alignItems: 'baseline' }}>
        <strong style={{ fontSize: 15, color: 'var(--cf1f5f9)' }}>{items.length} tiệm chưa bắt đầu vận hành</strong>
        <span style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>Chưa bấm bắt đầu thì máy không lên plan.</span>
      </div>
      {shown.map((s) => (
        <div key={s.id} style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 12px', alignItems: 'center', paddingTop: 6, borderTop: '1px solid var(--line)' }}>
          <span style={{ flex: '1 1 200px', minWidth: 0, fontSize: 14, color: 'var(--ce2e8f0)' }}><b style={{ fontWeight: 600 }}>{s.name}</b> <span style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>tạo ngày {new Date(s.since).toLocaleDateString('vi-VN')}{s.unassigned ? ' · chưa giao nhóm' : ''}</span></span>
          <button type="button" disabled={busy === s.id} onClick={() => void off(s)} style={{ ...btn, padding: '0 6px', border: 'none', background: 'none', color: 'var(--c94a3b8)', fontSize: 13 }}>Không làm content</button>
          <button type="button" onClick={() => onOpen(s)} style={{ ...btn, border: '1px solid #4f46e5', background: '#4f46e5', color: '#fff', fontSize: 13 }}>Mở để bắt đầu</button>
        </div>
      ))}
      {error && <span role="alert" style={{ fontSize: 13, color: 'var(--ink-bad)' }}>{error}</span>}
      {items.length > 3 && <button type="button" onClick={() => setAll(!all)} style={{ ...btn, justifySelf: 'start', padding: 0, border: 'none', background: 'none', color: 'var(--ink-link)', fontSize: 13 }}>{all ? 'Thu gọn' : `Xem cả ${items.length} tiệm`}</button>}
    </section>
  );
}
