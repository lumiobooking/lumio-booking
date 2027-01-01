'use client';

/**
 * rt684 — "LÀM BÀI TRONG NGÀY", as its own window (the two screens of the mockup the owner approved).
 *
 *   Screen 1 — the staff ask: what the post is about, the pictures, the words, the hour → "Máy tự làm bài này".
 *   Screen 2 — the machine's post, to look at and approve: the post as each channel will show it, the design options,
 *              the words to edit, "make it again", what the machine checked, TikTok's choice, and "Duyệt và lên lịch".
 *
 * Nothing new is decided here: every button calls what the plan's day panel calls (PlanDayWork's api). The machine
 * never publishes by itself — the post is scheduled only by the approve button.
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { instantToWall } from '../lib/datetime';
import { PlanDayRequest, type DayRequestBody } from './PlanDayRequest';
import { DesignHint } from './DesignHint';
import { VideoPick } from './VideoPick';
import { DesignFix } from './DesignFix';
import type { DayWorkApi, DayWorkTikTok, DayWorkView } from './PlanDayWork';

type View = DayWorkView & {
  texts?: Record<string, string> | null;
  checks?: { ok: boolean; vi: string }[];
  hasIdea?: boolean; topic?: string;
};

const CH: Record<string, string> = { facebook: 'Facebook', instagram: 'Instagram', google: 'Google', tiktok: 'TikTok' };
const card: CSSProperties = { background: 'var(--c1e293b)', border: '1px solid var(--c334155)', borderRadius: 14, padding: 16, display: 'grid', gap: 10, alignContent: 'start', minWidth: 0 };
const h2: CSSProperties = { margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--cf1f5f9)' };
const small: CSSProperties = { fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.5 };
const cap: CSSProperties = { fontSize: 11, fontWeight: 700, color: 'var(--c94a3b8)', textTransform: 'uppercase', letterSpacing: '.04em' };
const field: CSSProperties = { boxSizing: 'border-box', minHeight: 44, borderRadius: 9, border: '1px solid var(--c334155)', background: 'var(--c0f172a)', color: 'var(--cf1f5f9)', padding: '0 10px', fontSize: 14, fontFamily: 'inherit' };
const btn = (kind: 'main' | 'line' | 'plain', off = false): CSSProperties => ({
  minHeight: 44, padding: '0 16px', borderRadius: 10, fontSize: 14, fontWeight: 700, fontFamily: 'inherit', cursor: off ? 'default' : 'pointer', opacity: off ? 0.5 : 1,
  border: `1px solid ${kind === 'plain' ? 'var(--c334155)' : '#6366f1'}`, background: kind === 'main' ? '#6366f1' : 'transparent', color: kind === 'main' ? '#fff' : 'var(--cf1f5f9)',
});
const TT0 = { on: false, privacy: '', allowComment: false, allowDuet: false, allowStitch: false, yourBrand: false, aigc: false, confirmed: false };

export function MachinePost({ day, tz, today, api, onDay, onClose, onChanged }: {
  day: string; tz: string;
  /** today in the shop's time zone — the earliest day that can be asked for */
  today: string;
  api: DayWorkApi;
  onDay: (day: string) => void;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [view, setView] = useState<View | null>(null);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [again, setAgain] = useState(false);
  const [message, setMessage] = useState('');
  const [time, setTime] = useState('10:00');
  const [tab, setTab] = useState('facebook');
  const [redo, setRedo] = useState('');
  const [tt, setTt] = useState(TT0);
  const polls = useRef(0);

  const take = (v: View) => {
    setView(v); setAgain(false);
    if (v.post) {
      setMessage(v.post.message);
      setTime(instantToWall(v.post.scheduledAt, tz).slice(11, 16) || '10:00');
      setTab((cur) => (v.post!.channels.includes(cur) ? cur : v.post!.channels[0] ?? 'facebook'));
      setTt(v.tiktok?.saved ? { on: true, ...v.tiktok.saved } : TT0);
    }
  };
  useEffect(() => {
    let live = true;
    setView(null); setErr(''); polls.current = 0;
    api.load(day).then((v) => { if (live) take(v as View); }).catch((e) => { if (live) setErr(e instanceof Error ? e.message : 'Chưa tải được bài của ngày này'); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day]);

  // while the machine is still drawing, look again every 8 seconds (a plain read; at most 40 times, then the person refreshes)
  const drawing = view?.post?.designState === 'todo';
  useEffect(() => {
    if (!drawing || busy) return undefined;
    const t = window.setTimeout(() => {
      if (polls.current >= 40) return;
      polls.current += 1;
      api.load(day).then((v) => { setView((cur) => (cur && cur.post && (v as View).post ? { ...(v as View) } : cur)); }).catch(() => undefined);
    }, 8000);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawing, busy, view]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const run = async (what: string, fn: () => Promise<{ view: DayWorkView }>) => {
    setBusy(what); setErr('');
    try {
      const v = (await fn()).view as View;
      take(v); onChanged();
      // a design the machine has queued is drawn at once in this browser, then the screen is read again
      if (v.post?.designState === 'todo' && api.drawNow) void api.drawNow(v.post.id).then(() => api.load(day)).then((n) => { take(n as View); onChanged(); }).catch(() => undefined);
    }
    catch (e) { setErr(e instanceof Error ? e.message : 'Chưa làm được'); }
    finally { setBusy(''); }
  };

  const p = view?.post ?? null;
  const past = day < today;
  const asking = !!view && (!p || again);
  const isDraft = p?.status === 'draft';
  const done = view?.step === 'posted';
  const sent = view?.step === 'review' || view?.step === 'scheduled';
  const ttv = view?.tiktok ?? null;
  const ttFits = Boolean(ttv?.fits);
  const ttMissing = ttFits && tt.on ? (!tt.privacy ? 'TikTok: chưa chọn ai xem được video.' : !tt.confirmed ? 'TikTok: chưa xác nhận đã xem video.' : '') : '';
  const ttBody = (): { tiktok?: DayWorkTikTok } => (!ttFits ? {} : tt.on
    ? { tiktok: { privacy: tt.privacy, allowComment: tt.allowComment, allowDuet: tt.allowDuet, allowStitch: tt.allowStitch, disclose: tt.yourBrand, yourBrand: tt.yourBrand, aigc: tt.aigc, confirmed: tt.confirmed } }
    : ttv?.saved ? { tiktok: null } : {});
  const finish = (action: 'save' | 'send') => p && run(action, () => api.finish(day, { message, media: p.media, action, time, ...(action === 'save' && ttMissing ? {} : ttBody()) }));

  const tabs = p ? [...p.channels, ...(ttFits && tt.on && !p.channels.includes('tiktok') ? ['tiktok'] : [])] : [];
  const edited = p ? message !== p.message : false;
  const shown = p ? (edited ? message : view?.texts?.[tab] ?? message) : '';
  const opts = p?.options ?? [];
  const lead = p?.media[0] ?? null;
  const failed = (view?.checks ?? []).filter((c) => !c.ok).length;
  const dd = `${day.slice(8, 10)}/${day.slice(5, 7)}`;

  return (
    <div role="dialog" aria-modal="true" aria-label="Làm bài trong ngày" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      style={{ fontFamily: 'inherit', position: 'fixed', inset: 0, zIndex: 80, background: 'rgba(2,6,23,.72)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: 12, overflowY: 'auto' }}>
      <div style={{ width: '100%', maxWidth: 1180, margin: 'auto 0', background: 'var(--c0f172a)', border: '1px solid var(--c334155)', borderRadius: 16, boxShadow: '0 30px 80px -20px rgba(0,0,0,.6)', padding: 18, display: 'grid', gap: 14 }}>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 280px', minWidth: 0 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-link)' }}>{asking || !view ? 'Bước 1 · Yêu cầu máy làm bài' : 'Bước 2 · Xem trước, sửa, duyệt lịch đăng'}</div>
            <h1 style={{ margin: '2px 0 0', fontSize: 24, fontWeight: 700, color: 'var(--cf1f5f9)' }}>{asking || !view ? 'Làm bài trong ngày' : done ? 'Bài đã đăng' : sent ? 'Bài đã lên lịch' : p && !p.media.length ? 'Bài mới có chữ, chưa có hình' : 'Máy đã làm xong. Xem trước rồi duyệt'}</h1>
          </div>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--c94a3b8)' }}>
            Bài cho ngày
            <input type="date" value={day} min={today} onChange={(e) => { if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) onDay(e.target.value); }} style={{ ...field, width: 170 }} />
          </label>
          {p && !asking && <span style={{ padding: '6px 12px', borderRadius: 999, fontSize: 12, fontWeight: 700, background: 'var(--c1e293b)', color: sent || done ? 'var(--ink-good)' : 'var(--ink-warn)' }}>{view?.label}</span>}
          <button type="button" onClick={onClose} aria-label="Đóng" style={{ ...btn('plain'), padding: '0 14px' }}>Đóng</button>
        </div>

        {err && <div role="alert" style={{ fontSize: 13, color: 'var(--ink-bad)', lineHeight: 1.5, padding: '10px 12px', borderRadius: 10, border: '1px solid var(--ink-bad)' }}>{err}</div>}
        {!view && !err && <div style={small}>Đang tải bài của ngày {dd}…</div>}

        {/* ---------------------------------------------------------------- screen 1: the request */}
        {view && asking && (past ? (
          <div style={{ ...card, ...small, fontSize: 14 }}>Ngày {dd} đã qua. Chọn hôm nay hoặc một ngày sắp tới ở ô “Bài cho ngày”.</div>
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'flex-start' }}>
            <div style={{ ...card, flex: '999 1 520px' }}>
              {p && again && <div style={small}>Đang đổi ảnh/clip cho bài ngày {dd}. Bấm nút bên dưới thì máy bỏ bản nháp hiện tại và làm lại. <button type="button" onClick={() => setAgain(false)} style={{ background: 'none', border: 0, padding: 0, color: 'var(--ink-link)', fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer', fontSize: 12 }}>Quay lại bản nháp</button></div>}
              {view.hasIdea && view.topic ? <div style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--cf1f5f9)' }}><b>Plan ngày {dd}:</b> {view.topic}</div> : null}
              {api.request ? (
                <PlanDayRequest day={day} tz={tz} hasIdea={Boolean(view.hasIdea)} bin={view.bin} busy={busy === 'request'} upload={api.upload} keep={api.keep}
                  onAsk={(body: DayRequestBody) => void run('request', () => api.request!(day, body))} />
              ) : <div style={small}>Tài khoản này chưa có quyền yêu cầu máy làm bài.</div>}
            </div>
            <div style={{ flex: '1 1 300px', display: 'grid', gap: 12, minWidth: 0 }}>
              <div style={card}>
                <span style={cap}>Sau khi bấm</span>
                {[['Máy làm.', 'Viết content đúng ngôn ngữ của tiệm, lấy ảnh/clip, dựng các phương án thiết kế theo phong cách riêng của tiệm.'],
                  ['Nhân viên xem trước.', 'Sửa content, chọn thiết kế, hoặc yêu cầu máy làm lại.'],
                  ['Nhân viên duyệt.', 'Bài lên lịch đúng giờ trên các kênh tiệm đã kết nối và báo tiệm xem.']].map(([a, b], i) => (
                  <div key={a} style={{ display: 'flex', gap: 10 }}>
                    <span style={{ flex: 'none', width: 26, height: 26, borderRadius: 999, background: '#6366f1', color: '#fff', display: 'grid', placeItems: 'center', fontSize: 13, fontWeight: 700 }}>{i + 1}</span>
                    <div style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--cf1f5f9)' }}><b>{a}</b> {b}</div>
                  </div>
                ))}
              </div>
              <div style={{ ...card, fontSize: 13, lineHeight: 1.5, color: 'var(--cf1f5f9)' }}><span><b>Máy không tự đăng.</b> Chưa có người bấm duyệt thì bài chỉ là bản nháp.</span></div>
            </div>
          </div>
        ))}

        {/* ---------------------------------------------------------------- screen 2: look, edit, approve */}
        {view && p && !asking && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'flex-start' }}>

            <div style={{ ...card, flex: '1 1 380px', maxWidth: 460 }}>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {tabs.map((c) => (
                  <button key={c} type="button" aria-pressed={tab === c} onClick={() => setTab(c)} style={{ ...btn(tab === c ? 'main' : 'plain'), flex: '1 1 90px', padding: '0 8px', fontSize: 13 }}>{tab === c ? `Bản ${CH[c] ?? c}` : CH[c] ?? c}</button>
                ))}
              </div>
              <div style={{ border: '1px solid var(--c334155)', borderRadius: 12, overflow: 'hidden', background: 'var(--c0f172a)' }}>
                <div style={{ padding: '10px 12px', fontSize: 12, color: 'var(--c94a3b8)' }}>Ngày {dd} · {time}{edited ? ' · đang xem chữ vừa sửa (bấm Lưu nháp để máy chia lại theo kênh)' : ''}</div>
                <div style={{ padding: '0 12px 12px', fontSize: 14, lineHeight: 1.5, color: 'var(--cf1f5f9)', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxHeight: 220, overflowY: 'auto' }}>{shown}</div>
                {lead ? (lead.kind === 'video'
                  ? <video src={lead.url} poster={lead.poster} controls playsInline style={{ display: 'block', width: '100%', maxHeight: 420, background: '#000' }} />
                  : <img src={opts[p.chosen ?? 0]?.url || lead.url} alt="Ảnh của bài" style={{ display: 'block', width: '100%', maxHeight: 420, objectFit: 'contain', background: '#000' }} />)
                  : (
                    <div style={{ padding: 20, textAlign: 'center', display: 'grid', gap: 10, justifyItems: 'center' }}>
                      <span style={{ fontSize: 13, color: 'var(--ink-warn)' }}>Bài chưa có ảnh/clip nên chưa duyệt được.</span>
                      {api.design && isDraft && <button type="button" disabled={Boolean(busy)} onClick={() => void run('design', () => api.design!(p.id))} style={btn('main', Boolean(busy))}>{busy === 'design' ? 'Máy đang thiết kế…' : 'Máy thiết kế bài này'}</button>}
                      {api.request && isDraft && <button type="button" disabled={Boolean(busy)} onClick={() => setAgain(true)} style={btn('line', Boolean(busy))}>Tôi chọn ảnh, clip</button>}
                      <span style={{ ...small, maxWidth: 340 }}>Máy tìm lại trong kho của tiệm; kho chưa có file hợp chủ đề thì máy dựng bộ ảnh chữ theo phong cách của tiệm.</span>
                    </div>
                  )}
              </div>
              {p.media.length > 1 && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {p.media.map((m) => (
                    <div key={m.url} style={{ width: 56, height: 56, borderRadius: 8, overflow: 'hidden', border: '1px solid var(--c334155)', background: 'var(--c0f172a)', display: 'grid', placeItems: 'center', fontSize: 16, color: 'var(--c94a3b8)' }}>
                      {m.kind === 'video' && !m.poster ? '▶' : <img src={m.poster || m.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                    </div>
                  ))}
                </div>
              )}
              {drawing && <div style={{ fontSize: 13, color: 'var(--ink-link)', lineHeight: 1.5 }}>Máy đang dựng thiết kế theo mẫu của tiệm. Dựng xong màn này tự cập nhật.</div>}
              {opts.length > 1 && (
                <div style={{ display: 'grid', gap: 6 }}>
                  <span style={cap}>Chọn 1 trong {opts.length} phương án thiết kế</span>
                  <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.min(opts.length, 3)}, minmax(0, 1fr))`, gap: 8 }}>
                    {opts.map((o, i) => {
                      const on = (p.chosen ?? 0) === i;
                      return (
                        <button key={`${o.name}-${i}`} type="button" aria-pressed={on} disabled={on || !o.url || !api.choose || Boolean(busy) || !isDraft && !sent}
                          onClick={() => void run('choose', () => api.choose!(day, i))}
                          style={{ padding: 0, borderRadius: 10, overflow: 'hidden', border: `3px solid ${on ? '#6366f1' : 'var(--c334155)'}`, background: 'var(--c0f172a)', cursor: on ? 'default' : 'pointer', display: 'grid', fontFamily: 'inherit' }}>
                          <span style={{ aspectRatio: '4 / 5', display: 'grid', placeItems: 'center', fontSize: 12, color: 'var(--c94a3b8)' }}>{o.url ? <img src={o.url} alt={o.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : 'đang dựng…'}</span>
                          <span style={{ padding: '6px 4px', fontSize: 12, fontWeight: 700, color: 'var(--cf1f5f9)' }}>{on ? `${o.name} · đang chọn` : o.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div style={{ flex: '999 1 420px', display: 'grid', gap: 12, minWidth: 0 }}>
              {p.teamNote && <div style={{ ...card, ...small, fontSize: 13 }}><span><b style={{ color: 'var(--cf1f5f9)' }}>Máy ghi chú:</b> {p.teamNote}</span></div>}

              <div style={card}>
                <h2 style={h2}>Sửa content (gõ thẳng vào đây)</h2>
                <textarea aria-label="Content của bài" value={message} disabled={done} rows={7} onChange={(e) => setMessage(e.target.value)} style={{ ...field, width: '100%', padding: 10, lineHeight: 1.55, resize: 'vertical' }} />
                <span style={small}>Sửa ở đây, máy tự chia lại cho từng kênh khi lưu. Bài viết bằng ngôn ngữ của thị trường tiệm.</span>
              </div>

              {/* rt698: two separate things. First: correct a wrong detail and keep the design. */}
              {!done && api.fix && p.canRedesign && (
                <DesignFix disabled={Boolean(busy)} video={p.media.some((m) => m.kind === 'video')}
                  fix={async (prompt) => { const r = await api.fix!(p.id, prompt); if (r.ok) { const v = await api.load(day); take(v as View); onChanged(); } return r; }} />
              )}

              {!done && (
                <div style={card}>
                  <h2 style={h2}>Chưa ưng cả bài? Yêu cầu máy làm lại toàn bộ</h2>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8 }}>
                    {api.rewrite && <button type="button" disabled={Boolean(busy) || !isDraft} title="Máy viết lại chữ theo câu anh/chị ghi bên dưới (nếu có); giữ nguyên ảnh/video và thiết kế" onClick={() => void run('rewrite', async () => { const r = await api.rewrite!(p.id, redo.trim()); setRedo(''); return r; })} style={btn('line', Boolean(busy) || !isDraft)}>{busy === 'rewrite' ? 'Máy đang viết…' : 'Viết lại content'}</button>}
                    {api.redesign && <button type="button" disabled={Boolean(busy) || !p.canRedesign} title={p.canRedesign ? 'Giữ nguyên content và ảnh, máy dựng kiểu thiết kế khác' : 'Bài này chưa thiết kế lại được (máy đang dựng, hoặc bài không do máy thiết kế)'} onClick={() => void run('redesign', () => api.redesign!(day))} style={btn('line', Boolean(busy) || !p.canRedesign)}>{busy === 'redesign' ? 'Đang gửi máy dựng…' : 'Thiết kế lại toàn bộ, kiểu khác'}</button>}
                    {api.request && <button type="button" disabled={Boolean(busy) || !isDraft} onClick={() => setAgain(true)} style={btn('line', Boolean(busy) || !isDraft)}>Đổi ảnh, clip rồi làm lại</button>}
                  </div>
                  {api.videos && api.video && p.canRedesign && p.media.some((m) => m.kind === 'video') && (
                    <VideoPick load={() => api.videos!(p.id)} disabled={Boolean(busy)} choose={async (key) => { const why = await api.video!(p.id, key); const v = await api.load(day); take(v as View); onChanged(); return why; }} />
                  )}
                  {api.learnHint && api.redesign && p.canRedesign && (
                    <DesignHint learn={api.learnHint} disabled={Boolean(busy)}
                      redesign={async () => { try { const v = (await api.redesign!(day)).view as View; take(v); onChanged(); if (v.post?.designState === 'todo' && api.drawNow) void api.drawNow(v.post.id).then(() => api.load(day)).then((n) => { take(n as View); onChanged(); }).catch(() => undefined); return null; } catch (e) { return e instanceof Error ? e.message : 'Chưa thiết kế lại được'; } }} />
                  )}
                  {api.request && (
                    <label style={{ display: 'grid', gap: 4, ...small }}>
                      Muốn khác đi thế nào? Ghi một câu. “Viết lại content” chỉ đổi chữ; “Làm lại cả bài” đổi cả chữ lẫn ảnh
                      <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <input type="text" value={redo} maxLength={400} disabled={!isDraft} onChange={(e) => setRedo(e.target.value)} placeholder="Ví dụ: nhấn mạnh chiều nay còn 4 chỗ" style={{ ...field, flex: '1 1 220px', minWidth: 0 }} />
                        <button type="button" disabled={Boolean(busy) || !isDraft} onClick={() => void run('request', async () => { const r = await api.request!(day, redo.trim() ? { brief: redo.trim() } : {}); setRedo(''); return r; })} style={btn('line', Boolean(busy) || !isDraft)}>{busy === 'request' ? 'Máy đang làm lại…' : 'Làm lại cả bài'}</button>
                      </span>
                    </label>
                  )}
                  {!isDraft && <span style={small}>Bài đã gửi tiệm duyệt nên máy không tự làm lại cả bài. Vẫn sửa content, đổi thiết kế và lưu lại được.</span>}
                </div>
              )}

              <div style={card}>
                <h2 style={h2}>Máy đã kiểm{failed ? ` · ${failed} mục cần sửa` : ''}</h2>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '6px 16px' }}>
                  {(view.checks ?? []).map((c) => (
                    <div key={c.vi} style={{ fontSize: 13, lineHeight: 1.45, color: 'var(--cf1f5f9)' }}><b style={{ color: c.ok ? 'var(--ink-good)' : 'var(--ink-bad)' }}>{c.ok ? 'Đạt' : 'Cần sửa'}</b> · {c.vi}</div>
                  ))}
                </div>
                {edited && <span style={small}>Các mục trên là của bản đã lưu. Bấm Lưu nháp để máy kiểm lại chữ vừa sửa.</span>}
              </div>

              {!done && ttv && (
                <div style={card}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <h2 style={h2}>TikTok · {ttv.account}</h2>
                    {ttv.fits && (
                      <label style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 44, fontSize: 14, fontWeight: 700, color: 'var(--cf1f5f9)', cursor: 'pointer' }}>
                        <input type="checkbox" checked={tt.on} onChange={(e) => setTt({ ...tt, on: e.target.checked })} style={{ width: 18, height: 18 }} /> Đăng cả lên TikTok
                      </label>
                    )}
                  </div>
                  {!ttv.fits && <span style={small}>{ttv.why}</span>}
                  {ttv.fits && tt.on && (
                    <div style={{ display: 'grid', gap: 8 }}>
                      <label style={{ display: 'grid', gap: 4, ...small }}>
                        Ai xem được video này (TikTok yêu cầu người đăng tự chọn, máy không chọn hộ)
                        <select value={tt.privacy} onChange={(e) => setTt({ ...tt, privacy: e.target.value })} style={field}>
                          <option value="">Chọn…</option>
                          {ttv.privacyOptions.map((o) => <option key={o.key} value={o.key}>{o.vi}</option>)}
                        </select>
                      </label>
                      {!ttv.privacyOptions.length && <span style={{ ...small, color: 'var(--ink-warn)' }}>Chưa đọc được các lựa chọn của tài khoản này từ TikTok. Mở lại sau ít phút, hoặc kết nối lại TikTok.</span>}
                      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 13, color: 'var(--cf1f5f9)' }}>
                        {([['allowComment', 'Cho bình luận', ttv.commentDisabled], ['allowDuet', 'Cho Duet', ttv.duetDisabled], ['allowStitch', 'Cho Stitch', ttv.stitchDisabled]] as const).map(([k, vi, off]) => (
                          <label key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 32, opacity: off ? 0.5 : 1 }} title={off ? 'Tài khoản đã tắt mục này trong TikTok' : undefined}>
                            <input type="checkbox" disabled={off} checked={!off && tt[k]} onChange={(e) => setTt({ ...tt, [k]: e.target.checked })} /> {vi}
                          </label>
                        ))}
                      </div>
                      <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 13, color: 'var(--cf1f5f9)', lineHeight: 1.5 }}>
                        <input type="checkbox" checked={tt.yourBrand} onChange={(e) => setTt({ ...tt, yourBrand: e.target.checked })} style={{ marginTop: 3 }} />
                        <span>Video quảng bá dịch vụ, ưu đãi của chính tiệm <span style={{ color: 'var(--c94a3b8)' }}>(TikTok gắn nhãn “Promotional content”; bài có giá, ưu đãi mà không tick sẽ bị chặn)</span></span>
                      </label>
                      <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 13, color: 'var(--cf1f5f9)', lineHeight: 1.5 }}>
                        <input type="checkbox" checked={tt.aigc} onChange={(e) => setTt({ ...tt, aigc: e.target.checked })} style={{ marginTop: 3 }} />
                        <span>Video có hình hoặc giọng do AI tạo ra</span>
                      </label>
                      <details style={small}>
                        <summary style={{ cursor: 'pointer', minHeight: 32, display: 'flex', alignItems: 'center' }}>{ttv.checklist.length} điều phải đúng với video (bấm để xem)</summary>
                        <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{ttv.checklist.map((c) => <li key={c}>{c}</li>)}</ul>
                      </details>
                      <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 13, fontWeight: 700, color: 'var(--cf1f5f9)', lineHeight: 1.5 }}>
                        <input type="checkbox" checked={tt.confirmed} onChange={(e) => setTt({ ...tt, confirmed: e.target.checked })} style={{ marginTop: 3 }} />
                        <span>Tôi đã xem video và xác nhận các điều trên đều đúng</span>
                      </label>
                      <span style={small}>Khi duyệt, anh/chị đồng ý với Music Usage Confirmation của TikTok.</span>
                    </div>
                  )}
                </div>
              )}

              {!done && (
                <div style={{ ...card, border: '1px solid #6366f1', background: 'rgba(99,102,241,.10)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                    <div style={{ flex: '1 1 240px', minWidth: 0 }}>
                      <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--cf1f5f9)' }}>Đăng ngày {dd} lúc {time} · {tabs.map((c) => CH[c] ?? c).join(', ') || 'chưa có kênh'}</div>
                      <div style={small}>{sent ? 'Bài đã lên lịch và đã báo tiệm xem. Sửa xong bấm lưu để gửi tiệm xem lại.' : 'Duyệt xong, bài lên lịch và tiệm nhận tin báo để xem bài.'}</div>
                    </div>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, ...small }}>Giờ đăng <input type="time" value={time} onChange={(e) => setTime(e.target.value)} style={{ ...field, width: 120 }} /></label>
                    <button type="button" disabled={Boolean(busy)} onClick={() => void finish('save')} style={btn('plain', Boolean(busy))}>{busy === 'save' ? 'Đang lưu…' : 'Lưu nháp'}</button>
                    <button type="button" disabled={Boolean(busy) || !p.media.length || !message.trim() || Boolean(ttMissing)} onClick={() => void finish('send')} style={btn('main', Boolean(busy) || !p.media.length || !message.trim() || Boolean(ttMissing))}>
                      {busy === 'send' ? 'Đang lên lịch…' : sent ? 'Lưu và gửi tiệm xem lại' : 'Duyệt và lên lịch'}
                    </button>
                  </div>
                  {(ttMissing || !p.media.length) && <span style={{ fontSize: 12, color: 'var(--ink-warn)' }}>{ttMissing || 'Bài cần ít nhất một ảnh hoặc clip mới duyệt được.'}</span>}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
