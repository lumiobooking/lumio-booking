'use client';

/**
 * rt711 — "CHẠY KHUYẾN MÃI", the three steps the owner of Lumio approved:
 *   1  pick one of three cards;
 *   2  the machine makes the posts, the staff look and press "Gửi chủ tiệm đồng ý";
 *   3  the shop's owner presses "Đồng ý" and it runs by itself.
 * One thing to press on each screen. Every rule is in the API; this only shows and asks.
 */
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { apiFetch } from '../lib/api';
import { bodyOf, changed, dayName, dm, formOf, ownerMessage, progress, spanText, type PromoForm, type PromoRunView, type PromoState } from '../lib/promo-run';

const KIND = { gift: 'Tặng quà', percent: 'Giảm giá', card: 'Thẻ quà' } as const;
const ink = 'var(--cf1f5f9)'; const mute = 'var(--c94a3b8)'; const line = 'var(--c334155)';
const box: CSSProperties = { background: 'var(--c1e293b)', border: `1px solid ${line}`, borderRadius: 14 };
const field: CSSProperties = { boxSizing: 'border-box', width: '100%', minHeight: 50, borderRadius: 10, border: `1px solid ${line}`, background: 'var(--c0f172a)', color: ink, padding: '0 14px', fontSize: 16, fontWeight: 600, fontFamily: 'inherit' };
const btn = (kind: 'main' | 'go' | 'plain' | 'bad', off = false): CSSProperties => ({
  minHeight: 50, padding: '0 20px', borderRadius: 11, fontSize: 16, fontWeight: 700, fontFamily: 'inherit', cursor: off ? 'default' : 'pointer', opacity: off ? 0.5 : 1,
  border: `1px solid ${kind === 'main' ? '#4338ca' : kind === 'go' ? '#15803d' : line}`, background: kind === 'main' ? '#4338ca' : kind === 'go' ? '#15803d' : 'transparent', color: kind === 'main' || kind === 'go' ? '#fff' : kind === 'bad' ? 'var(--ink-bad)' : ink,
});
const Label = ({ text, children }: { text: string; children: ReactNode }) => <label style={{ display: 'grid', gap: 6, fontSize: 14, fontWeight: 600, color: mute }}>{text}{children}</label>;

export function PromoShell({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  return (
    <div role="dialog" aria-modal="true" aria-label="Chạy khuyến mãi" style={{ position: 'fixed', inset: 0, zIndex: 80, background: 'rgba(2,6,23,.72)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: 12, overflowY: 'auto', fontFamily: 'inherit' }}>
      <div style={{ width: '100%', maxWidth: 1080, margin: 'auto 0', background: 'var(--c0f172a)', border: `1px solid ${line}`, borderRadius: 16, padding: 20, display: 'grid', gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <h1 style={{ margin: 0, flex: 1, minWidth: 0, fontSize: 24, lineHeight: 1.3, fontWeight: 700, color: ink }}>{title}</h1>
          <button type="button" onClick={onClose} style={{ ...btn('plain'), minHeight: 44, padding: '0 16px', fontSize: 14 }}>Đóng</button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Step 1 — three cards, one press. */
export function PromoCards({ state, busy, onPick }: { state: PromoState; busy: string; onPick: (kind: PromoRunView['kind']) => void }) {
  const photos = state.photos ?? [];
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: 16 }}>
      {(state.ideas ?? []).map((x, i) => (
        <div key={x.kind} style={{ ...box, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
          {photos.length > 0 && <img src={photos[i % photos.length]} alt="" style={{ width: '100%', height: 200, objectFit: 'cover', display: 'block' }} />}
          <div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
            <div style={{ fontSize: 22, fontWeight: 700, color: ink }}>{KIND[x.kind]}</div>
            <div style={{ fontSize: 16, lineHeight: 1.45, color: mute }}>{x.textVi}</div>
            {x.note && <div style={{ fontSize: 13, lineHeight: 1.45, color: 'var(--ink-warn)' }}>{x.note}</div>}
            <span style={{ flex: 1, minHeight: 6 }} /><button type="button" disabled={!!busy} onClick={() => onPick(x.kind)} style={{ ...btn('main', !!busy && busy !== x.kind), width: '100%' }}>{busy === x.kind ? 'Đang mở…' : 'Chọn'}</button>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Step 2 — the posts on the left, the offer on the right, one green button. */
export function PromoReview({ state, run, form, setForm, busy, wait, onOpen, onRemake, onSend }: {
  state: PromoState; run: PromoRunView; form: PromoForm; setForm: (f: PromoForm) => void; busy: string; wait: string; onOpen: (postId: string) => void; onRemake: () => void; onSend: () => void;
}) {
  const st = progress(run); const dirty = changed(form, run); const working = st.next >= 0 || st.drawing.length > 0; const n = run.posts.length;
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'flex-start' }}>
      <div style={{ flex: '999 1 480px', minWidth: 0, display: 'grid', gap: 10 }}>
        <div style={{ fontSize: 16, color: mute }} aria-live="polite">{working ? wait || 'Máy đang làm bài…' : n > 1 ? `${n} bài máy đã làm. Bấm vào bài để sửa.` : 'Bài máy đã làm. Bấm vào bài để sửa.'}</div>
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.max(n, 2)}, minmax(0, 1fr))`, gap: 14 }}>
          {run.posts.map((p) => {
            const pic = p.post?.image; const day = p.post ? new Intl.DateTimeFormat('en-CA', { timeZone: state.tz }).format(new Date(p.post.scheduledAt)) : p.day;
            return (
              <button key={p.day} type="button" disabled={!p.post || working} onClick={() => p.post && onOpen(p.post.id)} title={p.post?.message} style={{ display: 'grid', gap: 8, padding: 0, border: 0, background: 'none', fontFamily: 'inherit', cursor: p.post && !working ? 'pointer' : 'default', textAlign: 'center' }}>
                <span style={{ aspectRatio: '4 / 5', borderRadius: 11, overflow: 'hidden', border: `1px solid ${line}`, background: 'var(--c1e293b)', display: 'grid', placeItems: 'center', fontSize: 14, lineHeight: 1.45, color: mute }}>
                  {pic && !p.post?.drawing ? <img src={pic} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : p.post?.video && !p.post.drawing ? <video src={p.post.video} muted playsInline style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <span style={{ padding: 10 }}>{!p.made ? 'Chờ tới lượt' : p.post?.drawing ? 'Đang thiết kế…' : p.post ? 'Chưa có hình. Bấm để thêm.' : 'Bài đã xoá'}</span>}
                </span>
                <span style={{ fontSize: 15, fontWeight: 700, color: ink }}>{dayName(day, state.today)}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div style={{ flex: '1 1 300px', minWidth: 0, display: 'grid', gap: 14 }}>
        {run.kind === 'gift' && <Label text={`Khách được tặng${state.lang === 'en' ? ' (ghi tiếng Anh)' : state.lang === 'fr' ? ' (ghi tiếng Pháp)' : ''}`}><input value={form.gift} maxLength={80} onChange={(e) => setForm({ ...form, gift: e.target.value })} style={field} /></Label>}
        {run.kind === 'percent' && <Label text="Giảm bao nhiêu %"><input type="number" min={1} max={50} value={form.percent} onChange={(e) => setForm({ ...form, percent: e.target.value })} style={field} /></Label>}
        {run.kind === 'card' && <Label text="Tặng thêm bao nhiêu % vào thẻ"><input type="number" min={1} max={50} value={form.percent} onChange={(e) => setForm({ ...form, percent: e.target.value })} style={field} /></Label>}
        {run.kind !== 'card' && (state.categories ?? []).length > 0 && (
          <Label text="Khi làm"><select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })} style={field}><option value="">Tất cả dịch vụ</option>{(state.categories ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Label>
        )}
        <Label text={form.startDate === state.today ? 'Bắt đầu: hôm nay' : 'Bắt đầu'}><input type="date" min={state.today} value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} style={field} /></Label>
        <Label text="Kết thúc"><input type="date" min={form.startDate || state.today} value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} style={field} /></Label>
        {dirty
          ? <button type="button" disabled={!!busy || working} onClick={onRemake} style={{ ...btn('main', !!busy || working), width: '100%', minHeight: 56 }}>{busy === 'remake' ? 'Đang cập nhật…' : 'Cập nhật các bài'}</button>
          : <button type="button" disabled={!!busy || !st.canSend} onClick={onSend} style={{ ...btn('go', !!busy || !st.canSend), width: '100%', minHeight: 56, fontSize: 18 }}>{busy === 'send' ? 'Đang gửi…' : 'Gửi chủ tiệm đồng ý'}</button>}
      </div>
    </div>
  );
}

/** Sent: the owner has it on their phone and email; the staff can also paste it in the chat they already share. */
export function PromoWaiting({ state, run, busy, copied, onCopy, onReopen }: { state: PromoState; run: PromoRunView; busy: string; copied: boolean; onCopy: () => void; onReopen: () => void }) {
  return (
    <div style={{ ...box, padding: 20, display: 'grid', gap: 14, maxWidth: 640 }}>
      <div style={{ fontSize: 20, fontWeight: 700, color: ink, lineHeight: 1.35 }}>{run.offerVi}</div>
      <div style={{ fontSize: 16, color: mute }}>{spanText(run.startDate, run.endDate, state.today)}. Chủ tiệm đồng ý thì mới chạy.</div>
      {run.changeNote && <div role="status" style={{ padding: '12px 14px', borderRadius: 10, border: '1.5px solid var(--ink-warn)', fontSize: 16, lineHeight: 1.5, color: ink }}><b>Chủ tiệm muốn đổi:</b> {run.changeNote}</div>}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
        {run.changeNote
          ? <button type="button" disabled={!!busy} onClick={onReopen} style={btn('main', !!busy)}>Sửa rồi gửi lại</button>
          : <><button type="button" onClick={onCopy} style={btn('main')}>{copied ? 'Đã chép. Dán vào tin nhắn' : 'Chép tin nhắn cho chủ tiệm'}</button><button type="button" disabled={!!busy} onClick={onReopen} style={btn('plain', !!busy)}>Sửa lại</button></>}
      </div>
    </div>
  );
}

/** Running: how many used it, what the machine is doing, one way to stop. */
export function PromoRunning({ state, run }: { state: PromoState; run: PromoRunView }) {
  const rows: [string, string][] = [
    ['Bài đăng', `${run.posts.filter((p) => p.post?.status === 'posted').length}/${run.posts.length} bài đã đăng, còn lại tự lên đúng ngày`],
    run.kind === 'card' ? ['Thẻ quà', 'Trang bán thẻ tự cộng thêm. Bán tại quầy thì tiệm tự cộng.'] : state.food ? ['Tại quầy', 'Nhân viên áp dụng khi tính tiền'] : ['Đặt lịch', run.kind === 'gift' ? 'Trang đặt lịch hiện quà, lịch hẹn ghi sẵn cho thợ' : 'Trang đặt lịch tự trừ giá'],
    ['Khách nhắn hỏi', 'AI trả lời đúng chương trình'], [`Hết ${dm(run.endDate)}`, 'Tự tắt'],
  ];
  return (
    <div style={{ ...box, padding: 20 }}>
      <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--ink-good)' }}>{run.startDate > state.today ? `Bắt đầu ${dm(run.startDate)}` : 'Đang chạy'}</div>
      <div style={{ fontSize: 20, fontWeight: 700, color: ink, lineHeight: 1.35 }}>{run.offerVi}</div>
      {!(state.food && run.kind !== 'card') && state.used !== null && <div style={{ fontSize: 24, fontWeight: 700, color: ink, padding: '10px 0 14px' }}>{run.kind === 'card' ? `${state.used} thẻ đã bán online` : `${state.used} khách đã đặt có ưu đãi này`}</div>}
      {rows.map(([a, b]) => <div key={a} style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 16px', padding: '13px 0', borderTop: `1px solid ${line}`, fontSize: 16, lineHeight: 1.45, color: ink }}><span style={{ width: 140, flex: 'none', fontWeight: 700 }}>{a}</span><span style={{ flex: '1 1 220px', minWidth: 0 }}>{b}</span></div>)}
    </div>
  );
}

/** The signed-in owner's screen: the same question as on their phone. */
export function PromoAsk({ state, run, busy, onAgree }: { state: PromoState; run: PromoRunView; busy: string; onAgree: () => void }) {
  return (
    <div style={{ display: 'grid', gap: 14, maxWidth: 720 }}>
      <div style={{ fontSize: 20, fontWeight: 700, color: ink, lineHeight: 1.35 }}>{run.offerVi}</div>
      <div style={{ fontSize: 16, color: mute }}>{spanText(run.startDate, run.endDate, state.today)}. Chưa đồng ý thì chưa chạy.</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>{run.posts.filter((p) => p.post?.image).map((p) => <img key={p.day} src={p.post!.image!} alt="" style={{ width: '100%', borderRadius: 11, display: 'block' }} />)}</div>
      <button type="button" disabled={!!busy} onClick={onAgree} style={{ ...btn('go', !!busy), minHeight: 58, fontSize: 18 }}>{busy === 'agree' ? 'Đang bật…' : 'Đồng ý'}</button>
    </div>
  );
}

/** "Dừng" asks once more, in place. */
function StopButton({ busy, onStop }: { busy: string; onStop: () => void }) {
  const [sure, setSure] = useState(false);
  if (!sure) return <button type="button" disabled={!!busy} onClick={() => setSure(true)} style={{ ...btn('plain', !!busy), minHeight: 44, fontSize: 14 }}>Dừng khuyến mãi</button>;
  return (
    <span style={{ display: 'inline-flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', fontSize: 14, color: ink }}>
      Bài chưa đăng sẽ bị huỷ, ưu đãi tắt ngay.
      <button type="button" disabled={!!busy} onClick={onStop} style={{ ...btn('bad', !!busy), minHeight: 44, fontSize: 14 }}>{busy === 'stop' ? 'Đang dừng…' : 'Dừng hẳn'}</button>
      <button type="button" onClick={() => setSure(false)} style={{ ...btn('plain'), minHeight: 44, fontSize: 14 }}>Không</button>
    </span>
  );
}

export function PromoRunWindow({ token, state, setState, drawNow, onOpenPost, onClose, onChanged }: {
  token: string; state: PromoState; setState: (s: PromoState) => void; drawNow: (postId: string) => Promise<unknown>; onOpenPost: (postId: string) => void; onClose: () => void; onChanged: () => void;
}) {
  const run = state.run; const [form, setForm] = useState<PromoForm | null>(run ? formOf(run) : null);
  const [busy, setBusy] = useState(''); const [err, setErr] = useState(''); const [wait, setWait] = useState(''); const [copied, setCopied] = useState(false); const [stuck, setStuck] = useState(false);
  const live = useRef(true); const drawn = useRef(new Set<string>()); const making = useRef(false); const looks = useRef(0);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const runId = run?.id ?? '';
  useEffect(() => { setForm(run ? formOf(run) : null); setStuck(false); looks.current = 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId]);
  const call = useCallback((path: string, body?: unknown) => apiFetch<PromoState>(`/content/promo-run${path}`, { method: 'POST', token, body: body ?? {} }), [token]);
  const act = async (what: string, fn: () => Promise<PromoState>) => {
    setBusy(what); setErr('');
    try { const s = await fn(); if (live.current) { setState(s); onChanged(); } return s; } catch (e) { if (live.current) setErr(e instanceof Error ? e.message : 'Chưa làm được, thử lại.'); return null; } finally { if (live.current) setBusy(''); }
  };

  // the machine at work: one post is asked for, then drawn here, then the next — each appears as soon as it is done
  const st = run && run.phase === 'draft' && state.team ? progress(run) : null; const step = !st || stuck ? '' : st.drawing[0] ? `draw:${st.drawing[0]}` : st.next >= 0 ? `make:${st.next}` : '';
  useEffect(() => {
    // one piece of work at a time, however often the screen is read again: a post is never asked for twice
    if (!step || !run || busy || making.current) return;
    making.current = true; const [what, arg] = step.split(':'); const total = run.posts.length;
    void (async () => {
      try {
        if (what === 'make') { setWait(total > 1 ? `Máy đang viết bài ${Number(arg) + 1} trên ${total}…` : 'Máy đang viết bài…'); const s = await call(`/${run.id}/post/${arg}`); if (live.current) { setState(s); onChanged(); } return; }
        const i = run.posts.findIndex((p) => p.post?.id === arg); setWait(total > 1 ? `Máy đang thiết kế bài ${i + 1} trên ${total}…` : 'Máy đang thiết kế…');
        if (!drawn.current.has(arg)) { drawn.current.add(arg); await drawNow(arg); } else { looks.current += 1; if (looks.current > 40) { setStuck(true); return; } await new Promise((r) => { window.setTimeout(r, 8000); }); }
        const s = await apiFetch<PromoState>('/content/promo-run', { token }); if (live.current) { setState(s); onChanged(); }
      } catch (e) { if (live.current) { setErr(e instanceof Error ? e.message : 'Máy chưa làm được bài này.'); setStuck(true); } } finally { making.current = false; }
    })();
    // (state is read again after every step; the step itself decides when to go on)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, runId, busy, state]);

  const pick = (kind: PromoRunView['kind']) => { const x = state.ideas?.find((i) => i.kind === kind); if (x) void act(kind, () => call('', { kind, gift: x.gift, percent: x.percent, categoryId: x.categoryId, startDate: state.today, endDate: x.endDate })); };
  const copy = async () => { if (!run || !state.link) return; try { await navigator.clipboard.writeText(ownerMessage(run, state.link, state.today)); setCopied(true); } catch { setErr(`Chưa chép được. Link: ${state.link}`); } };
  const title = !run ? 'Chọn một khuyến mãi' : run.phase === 'draft' ? 'Xem lại rồi gửi chủ tiệm' : run.phase === 'waiting' ? (state.team ? (run.changeNote ? 'Chủ tiệm muốn đổi' : 'Đã gửi, chờ chủ tiệm đồng ý') : 'Khuyến mãi mới cần anh/chị đồng ý') : 'Khuyến mãi của tiệm';
  return (
    <PromoShell title={title} onClose={onClose}>
      {err && <div role="alert" style={{ fontSize: 15, lineHeight: 1.5, color: 'var(--ink-bad)', padding: '11px 14px', borderRadius: 10, border: '1px solid var(--ink-bad)', display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}><span style={{ flex: '1 1 240px' }}>{err}</span>{stuck && <button type="button" onClick={() => { setErr(''); looks.current = 0; setStuck(false); }} style={{ ...btn('plain'), minHeight: 44, fontSize: 14 }}>Làm tiếp</button>}</div>}
      {!run && state.team && <PromoCards state={state} busy={busy} onPick={pick} />}
      {!run && !state.team && <div style={{ fontSize: 16, color: mute }}>Tiệm chưa có khuyến mãi nào đang chạy.</div>}
      {run?.phase === 'draft' && form && <PromoReview state={state} run={run} form={form} setForm={setForm} busy={busy} wait={stuck ? 'Máy đang dừng. Bấm “Làm tiếp”.' : wait} onOpen={onOpenPost} onRemake={() => void act('remake', () => call('', bodyOf(run.kind, form)))} onSend={() => void act('send', () => call(`/${run.id}/send`))} />}
      {run?.phase === 'waiting' && (state.team ? <PromoWaiting state={state} run={run} busy={busy} copied={copied} onCopy={() => void copy()} onReopen={() => void act('reopen', () => call(`/${run.id}/reopen`))} /> : <PromoAsk state={state} run={run} busy={busy} onAgree={() => void act('agree', () => call(`/${run.id}/agree`))} />)}
      {run?.phase === 'running' && <PromoRunning state={state} run={run} />}
      {run && <div><StopButton key={run.id} busy={busy} onStop={() => void act('stop', () => call(`/${run.id}/stop`)).then((s) => { if (s && !s.run && !s.team) onClose(); })} /></div>}
    </PromoShell>
  );
}

/** One line above the calendar while a promotion is being made, waiting or running. Nothing going on → nothing shown. */
export function PromoStrip({ state, onOpen }: { state: PromoState | null; onOpen: () => void }) {
  const run = state?.run; if (!state || !run) return null;
  const ask = run.phase === 'waiting' && !state.team; const change = run.phase === 'waiting' && !!run.changeNote;
  const head = run.phase === 'draft' ? 'Khuyến mãi đang làm' : ask ? 'Khuyến mãi mới cần anh/chị đồng ý' : change ? 'Chủ tiệm muốn đổi khuyến mãi' : run.phase === 'waiting' ? 'Chờ chủ tiệm đồng ý' : run.startDate > state.today ? `Khuyến mãi bắt đầu ${dm(run.startDate)}` : 'Khuyến mãi đang chạy';
  const used = run.phase === 'running' && state.used !== null && !(state.food && run.kind !== 'card') ? (run.kind === 'card' ? ` · ${state.used} thẻ đã bán` : ` · ${state.used} khách đã đặt`) : '';
  const color = run.phase === 'running' ? 'var(--ink-good)' : 'var(--ink-warn)'; const label = run.phase === 'draft' ? 'Làm tiếp' : ask ? 'Xem và đồng ý' : 'Xem';
  return (
    <section aria-label="Khuyến mãi" style={{ marginBottom: 12, padding: '12px 14px', borderRadius: 12, border: `1px solid ${line}`, background: 'var(--c111827)', display: 'flex', flexWrap: 'wrap', gap: '8px 14px', alignItems: 'center' }}>
      <div style={{ flex: '1 1 260px', minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 700, color }}>{head}</div>
        <div style={{ fontSize: 15, color: ink, lineHeight: 1.45 }}><b>{run.offerVi}</b><span style={{ color: mute }}> · tới {dm(run.endDate)}{used}</span></div>
      </div>
      <button type="button" onClick={onOpen} style={{ ...btn(ask ? 'go' : run.phase === 'draft' || change ? 'main' : 'plain'), minHeight: 44, fontSize: 14 }}>{label}</button>
    </section>
  );
}
