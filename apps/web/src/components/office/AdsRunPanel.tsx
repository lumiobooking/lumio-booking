'use client';
/**
 * rt404 — "AI dựng trên máy của tôi": the owner starts an AI build of an
 * approved plan in their OWN browser (the Lumio Ads Helper extension), and
 * watches it here line by line. The same lines show on the Ads Manager tab.
 * The AI leaves a draft; the owner presses Publish themselves.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch, apiImage } from '../../lib/api';
import { btn, useVi } from './OfficeKit';

interface Step { key: string; title: string; kind: string }
interface Line { at: string; step: string; who: string; text: string; ok?: boolean }
interface ReviewRow { field: string; label: string; want: string; got: string; ok: boolean }
export interface AdRun {
  id: string; planId: string; kind?: string; status: string; stepKey: string | null; steps: Step[]; log: Line[]; review: ReviewRow[] | { found: unknown } | null;
  note: string | null; paired: boolean; code?: string; codeMinutes?: number; helperReady?: boolean;
}
const LIVE = ['waiting', 'building', 'needs_owner', 'reviewing'];
const WORD: Record<string, [string, string, string]> = {
  waiting: ['Chờ kết nối', 'Waiting for the helper', 'var(--ink-warn)'], building: ['AI đang dựng', 'AI is building', 'var(--ink-link)'],
  needs_owner: ['Đang chờ anh/chị', 'Waiting for you', 'var(--ink-warn)'], reviewing: ['AI thứ hai đang rà soát', 'Second AI is checking', 'var(--ink-link)'],
  passed: ['Bản nháp khớp kế hoạch', 'Draft matches the plan', 'var(--ink-good)'], review_failed: ['Có cài đặt chưa khớp', 'Some settings do not match', 'var(--ink-bad)'],
  failed: ['Không dựng được', 'Could not build', 'var(--ink-bad)'], stopped: ['Đã dừng', 'Stopped', 'var(--c94a3b8)'], expired: ['Hết thời gian', 'Timed out', 'var(--c94a3b8)'],
};

export function AdsRunPanel({ token, planId, kind, initial, initialCode }: { token: string | null; planId: string; kind: 'build' | 'stats'; initial: AdRun | null; initialCode?: string | null }) {
  const stats = kind === 'stats';
  const { L } = useVi();
  const [run, setRun] = useState<AdRun | null>(initial);
  const [code, setCode] = useState<string | null>(initialCode ?? initial?.code ?? null);
  const [ready, setReady] = useState<boolean>(!!initial?.helperReady);
  // rt406: the pictures of the run, to watch it again.
  const [frames, setFrames] = useState<{ n: number; step: string; note: string; createdAt: string }[] | null>(null);
  const [at, setAt] = useState(0);
  const [pic, setPic] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const logRef = useRef<HTMLUListElement>(null);
  const live = !!run && LIVE.includes(run.status);

  const poll = useCallback(async () => {
    if (!token || !run) return;
    try { setRun(await apiFetch<AdRun>(`/ai-office/ad-runs/${run.id}`, { token, quiet: true } as never)); } catch { /* keep the last view */ }
  }, [token, run]);
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => void poll(), 2000);
    return () => clearInterval(t);
  }, [live, poll]);
  useEffect(() => { const el = logRef.current; if (el) el.scrollTop = el.scrollHeight; }, [run?.log.length]);

  const start = async () => {
    if (!token) return;
    setBusy(true); setErr(null);
    try { const r = await apiFetch<AdRun>('/ai-office/ad-runs', { token, method: 'POST', body: { planId, kind } }); setRun(r); setCode(r.code ?? null); setReady(!!r.helperReady); setFrames(null); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Lỗi'); }
    finally { setBusy(false); }
  };
  const stop = async () => {
    if (!token || !run) return;
    setBusy(true);
    try { setRun(await apiFetch<AdRun>(`/ai-office/ad-runs/${run.id}/stop`, { token, method: 'POST' })); setCode(null); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Lỗi'); }
    finally { setBusy(false); }
  };

  const openFrames = async () => {
    if (!token || !run) return;
    try { const f = await apiFetch<{ n: number; step: string; note: string; createdAt: string }[]>(`/ai-office/ad-runs/${run.id}/frames`, { token, quiet: true } as never); setFrames(f); setAt(0); }
    catch { setFrames([]); }
  };
  const frame = frames && frames.length ? frames[Math.min(at, frames.length - 1)] : null;
  const runId = run?.id;
  useEffect(() => {
    if (!token || !runId || !frame) { setPic(null); return; }
    let live = true;
    void apiImage(`/ai-office/ad-runs/${runId}/frames/${frame.n}`, token).then((u) => { if (live) setPic(u); });
    return () => { live = false; };
  }, [token, runId, frame]);

  const box = { marginTop: 4, padding: 12, borderRadius: 10, border: '1px solid var(--line)', background: 'var(--c0f172a)', display: 'grid', gap: 10 } as const;
  if (!run || (!live && !run.review && run.status !== 'passed' && run.status !== 'review_failed' && !code)) {
    // (a run handed in by the one-press flow arrives live, with its code, and skips this)
    return (
      <div style={{ display: 'grid', gap: 6 }}>
        <div><button type="button" style={btn()} disabled={busy} onClick={() => void start()}>{stats ? L('📊 Để AI đọc kết quả trên máy của tôi', '📊 Let the AI read the results on my computer') : L('🤖 Để AI dựng trên máy của tôi', '🤖 Let the AI build it on my computer')}</button></div>
        <p style={{ margin: 0, fontSize: 13, color: 'var(--c94a3b8)' }}>{stats
          ? L('AI mở bảng chiến dịch trong Trình quản lý quảng cáo của anh/chị và đọc số đã chi, lượt bấm, kết quả. Chỉ đọc, không sửa gì.', 'The AI opens the campaigns table in your Ads Manager and reads spend, clicks and results. Read-only.')
          : L('AI thao tác ngay trong Trình quản lý quảng cáo của anh/chị, lưu thành bản nháp. AI không bấm Đăng và không đụng tới thanh toán.', 'The AI works in your own Ads Manager and leaves a draft. It never publishes and never touches payment.')}</p>
        {run && run.note && <p style={{ margin: 0, fontSize: 13, color: 'var(--c94a3b8)' }}>{L('Lần trước: ', 'Last time: ')}{run.note}</p>}
        {err && <p role="alert" style={{ margin: 0, fontSize: 13, color: 'var(--ink-bad)' }}>{err}</p>}
      </div>
    );
  }
  const base = WORD[run.status] ?? [run.status, run.status, 'var(--c94a3b8)'];
  const [vi, en, color] = stats && run.status === 'passed' ? ['Đã đọc xong kết quả', 'Results read', 'var(--ink-good)'] : stats && run.status === 'reviewing' ? ['AI đang đọc kết quả', 'AI is reading the results', 'var(--ink-link)'] : base;
  const stepAt = run.steps.findIndex((s) => s.key === run.stepKey);
  const done = run.status === 'passed' || run.status === 'review_failed';
  const rows = Array.isArray(run.review) ? run.review : null;
  return (
    <div style={box}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <strong style={{ color, fontSize: 15 }}>{L(vi, en)}</strong>
        {live && <button type="button" style={{ ...btn(), marginLeft: 'auto' }} disabled={busy} onClick={() => void stop()}>{L('Dừng', 'Stop')}</button>}
        {!live && <button type="button" style={{ ...btn(), marginLeft: 'auto' }} disabled={busy} onClick={() => void start()}>{L('Chạy lại', 'Run again')}</button>}
      </div>

      {run.status === 'waiting' && ready && (
        <p role="status" style={{ margin: 0, fontSize: 14, color: 'var(--ink-good)' }}>{L('Máy đã kết nối sẵn đang trực. Mở (hoặc để mở) tab Trình quản lý quảng cáo, AI tự bắt đầu trong vài giây, không cần nhập mã.', 'A linked computer is online. Keep the Ads Manager tab open: the AI starts in a few seconds, no code needed.')}</p>
      )}
      {run.status === 'waiting' && code && (
        <div style={{ display: 'grid', gap: 8 }}>
          <div style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{L(`Mã kết nối (dùng một lần, trong ${run.codeMinutes ?? 15} phút):`, `Pairing code (one use, ${run.codeMinutes ?? 15} minutes):`)}</div>
          <div style={{ font: '700 30px/1 ui-monospace, monospace', letterSpacing: 4, color: 'var(--ce2e8f0)', userSelect: 'all' }}>{code}</div>
          <ol style={{ margin: 0, paddingLeft: 20, fontSize: 14, color: 'var(--ce2e8f0)', display: 'grid', gap: 4 }}>
            <li>{L('Trên máy tính, mở Chrome đang đăng nhập Facebook của tiệm. Chưa cài trình trợ giúp thì ', 'On a computer, open the Chrome that is signed in to the salon’s Facebook. If the helper is not installed, ')}<a href="/downloads/lumio-ads-helper.zip" style={{ color: 'var(--ink-link)' }}>{L('tải Lumio Ads Helper', 'download Lumio Ads Helper')}</a>{L(' và cài theo hướng dẫn bên dưới.', ' and install it as described below.')}</li>
            <li>{L('Bấm biểu tượng Lumio Ads Helper trên Chrome, nhập mã ở trên.', 'Click the Lumio Ads Helper icon in Chrome and type the code above.')}</li>
            <li>{L('Bấm "Mở Trình quản lý quảng cáo". AI bắt đầu, anh/chị ngồi xem.', 'Press "Open Ads Manager". The AI starts while you watch.')}</li>
          </ol>
          <details>
            <summary style={{ cursor: 'pointer', fontSize: 13, color: 'var(--ink-link)' }}>{L('Cách cài trình trợ giúp (làm một lần)', 'How to install the helper (once)')}</summary>
            <ol style={{ margin: '6px 0 0', paddingLeft: 20, fontSize: 13, color: 'var(--c94a3b8)', display: 'grid', gap: 3 }}>
              <li>{L('Giải nén file vừa tải vào một thư mục.', 'Unzip the download into a folder.')}</li>
              <li>{L('Mở chrome://extensions, bật "Chế độ dành cho nhà phát triển" (Developer mode).', 'Open chrome://extensions and turn on Developer mode.')}</li>
              <li>{L('Bấm "Tải tiện ích đã giải nén" (Load unpacked) và chọn thư mục đó.', 'Press "Load unpacked" and choose that folder.')}</li>
            </ol>
          </details>
        </div>
      )}
      {run.status === 'needs_owner' && run.note && <p role="status" style={{ margin: 0, fontSize: 14, color: 'var(--ink-warn)' }}>{run.note}</p>}
      {!live && run.note && <p role="status" style={{ margin: 0, fontSize: 14, color }}>{run.note}</p>}

      <ol style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: 4, fontSize: 14 }}>
        {run.steps.map((s, i) => {
          const state = done || i < stepAt ? 'done' : i === stepAt && live ? 'now' : 'todo';
          return (
            <li key={s.key} style={{ display: 'flex', gap: 8, alignItems: 'baseline', color: state === 'todo' ? 'var(--c94a3b8)' : 'var(--ce2e8f0)', fontWeight: state === 'now' ? 700 : 400 }}>
              <span aria-hidden style={{ width: 18, color: state === 'done' ? 'var(--ink-good)' : state === 'now' ? 'var(--ink-link)' : 'var(--c94a3b8)' }}>{state === 'done' ? '✓' : state === 'now' ? '▸' : '·'}</span>
              <span>{i + 1}. {s.title}</span>
            </li>
          );
        })}
      </ol>

      <div>
        <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.06em', color: 'var(--c94a3b8)', textTransform: 'uppercase', marginBottom: 4 }}>{L('Máy đang làm gì', 'What the AI is doing')}</div>
        <ul ref={logRef} aria-live="polite" style={{ margin: 0, padding: '8px 10px', listStyle: 'none', maxHeight: 220, overflowY: 'auto', borderRadius: 8, border: '1px solid var(--line)', fontSize: 13, display: 'grid', gap: 3 }}>
          {run.log.slice(-80).map((l, i) => (
            <li key={`${l.at}-${i}`} style={{ color: l.ok === false ? 'var(--ink-bad)' : l.ok === true ? 'var(--ink-good)' : 'var(--ce2e8f0)' }}>
              <span style={{ color: 'var(--c94a3b8)' }}>{new Date(l.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })} · {l.who === 'builder' ? L('AI dựng', 'Builder') : l.who === 'reviewer' ? L('AI rà soát', 'Reviewer') : 'Lumio'}: </span>{l.text}
            </li>
          ))}
        </ul>
      </div>

      {rows && (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead><tr style={{ textAlign: 'left', color: 'var(--c94a3b8)' }}><th style={{ padding: '4px 6px' }}>{L('Cài đặt', 'Setting')}</th>{!stats && <th style={{ padding: '4px 6px' }}>{L('Kế hoạch', 'Plan')}</th>}<th style={{ padding: '4px 6px' }}>{L('AI đọc được', 'Read back')}</th><th style={{ padding: '4px 6px' }} /></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.field} style={{ borderTop: '1px solid var(--line)', color: 'var(--ce2e8f0)' }}>
                  <td style={{ padding: '4px 6px', whiteSpace: 'nowrap' }}>{r.label}</td>
                  {!stats && <td style={{ padding: '4px 6px', wordBreak: 'break-word' }}>{r.want}</td>}
                  <td style={{ padding: '4px 6px', wordBreak: 'break-word' }}>{r.got || L('(không đọc được)', '(not found)')}</td>
                  <td style={{ padding: '4px 6px', color: r.ok ? 'var(--ink-good)' : 'var(--ink-bad)', whiteSpace: 'nowrap' }}>{stats ? '' : r.ok ? L('✓ khớp', '✓ match') : L('✗ chưa khớp', '✗ differs')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {run.paired && (
        <div style={{ display: 'grid', gap: 8 }}>
          {!frames && <div><button type="button" style={btn()} onClick={() => void openFrames()}>{L('🎞 Xem lại hình từng bước', '🎞 Watch the steps again')}</button></div>}
          {frames && !frames.length && <p style={{ margin: 0, fontSize: 13, color: 'var(--c94a3b8)' }}>{L('Lần chạy này chưa có hình (Chrome chưa cho trình trợ giúp chụp tab, hoặc AI chưa thao tác).', 'No pictures for this run yet.')}</p>}
          {frame && frames && (
            <figure style={{ margin: 0, display: 'grid', gap: 6 }}>
              <div style={{ borderRadius: 8, border: '1px solid var(--line)', overflow: 'hidden', background: '#000', minHeight: 120 }}>
                {pic ? <img src={pic} alt={frame.note || L('Màn hình Trình quản lý quảng cáo', 'Ads Manager screen')} style={{ display: 'block', width: '100%', height: 'auto' }} /> : <div style={{ padding: 16, color: 'var(--c94a3b8)', fontSize: 13 }}>{L('Đang tải hình…', 'Loading…')}</div>}
              </div>
              <figcaption style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 13, color: 'var(--ce2e8f0)' }}>
                <button type="button" style={btn()} disabled={at <= 0} onClick={() => setAt((v) => Math.max(0, v - 1))}>{L('← Trước', '← Back')}</button>
                <button type="button" style={btn()} disabled={at >= frames.length - 1} onClick={() => setAt((v) => Math.min(frames.length - 1, v + 1))}>{L('Sau →', 'Next →')}</button>
                <span style={{ color: 'var(--c94a3b8)' }}>{Math.min(at, frames.length - 1) + 1}/{frames.length}</span>
                <span style={{ minWidth: 0 }}>{frame.note}</span>
              </figcaption>
            </figure>
          )}
        </div>
      )}
      {err && <p role="alert" style={{ margin: 0, fontSize: 13, color: 'var(--ink-bad)' }}>{err}</p>}
    </div>
  );
}
