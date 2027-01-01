'use client';

/** rt755 — one shop: write down a call, get the message with the owner's link, and every step with who recorded it. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from '../../lib/api';
import { Steps } from './Steps';
import { PART, RESULT, STEP, T, btn, card, dayText, field, h2, libText, quiet, shift, solid, warnBox, when, type ShopEvent, type ShopFile, type Step } from './rollout-ui';

const Choice = ({ label, list, value, onPick }: { label: string; list: [string, string, boolean?][]; value: string; onPick: (v: string) => void }) => (
  <div role="group" aria-label={label} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>{list.map(([k, name, off]) => <button key={k} type="button" disabled={off} aria-pressed={value === k} onClick={() => onPick(value === k ? '' : k)} style={{ ...btn(value === k), flex: '1 1 120px', opacity: off ? 0.5 : 1 }}>{name}</button>)}</div>
);
export const Dot = ({ s }: { s: Step }) => <span aria-hidden="true" style={{ display: 'inline-block', width: 12, height: 12, borderRadius: 4, background: STEP[s].fill, flex: 'none' }} />;

function saying(e: ShopEvent): string {
  const parts = (x: string[] | null) => (x ?? []).map((i) => (i === 'media' ? 'hình và video' : 'chương trình kéo khách')).join(', ');
  switch (e.kind) {
    case 'contact': return [RESULT[e.result ?? ''] ?? 'Liên hệ', e.media === 'send' ? 'khách sẽ gửi hình' : e.media === 'help' ? 'khách cần hỗ trợ chụp' : '', e.programs === 'run' ? 'khách muốn chạy chương trình' : e.programs === 'edit' ? 'khách muốn chỉnh chương trình' : '', e.dueOn ? `hẹn ${dayText(e.dueOn)}` : ''].filter(Boolean).join(', ');
    case 'opened': return 'Link xác nhận đã được mở'; case 'code': return `Gửi mã tới ${e.to ?? 'chủ tiệm'}`; case 'confirm': return `Chủ tiệm xác nhận: ${parts(e.items)} (mã gửi tới ${e.to ?? ''})`;
    case 'change': return 'Chủ tiệm muốn sửa lại'; case 'denied': return 'Chủ tiệm bấm "Chưa ai liên hệ với tôi"'; case 'remind': return 'Nhắc khách xác nhận'; case 'assigned': return e.to ? `Giao cho ${e.to}` : 'Bỏ giao'; case 'settled': return 'Đã xử lý báo cáo không khớp'; case 'step': return e.result === 'done' ? `Xong: ${e.step}` : e.result === 'stuck' ? `Đang vướng: ${e.step}` : e.result === 'undo' ? `Bỏ đánh dấu: ${e.step}` : `Ghi chú: ${e.step}`; case 'skip': return `${e.result === 'on' ? 'Tiệm không làm phần' : 'Đưa lại phần'} ${PART[e.item === 'media' ? 'media' : 'programs'].toLowerCase()}`; case 'owner': return `Đổi nơi nhận mã: ${e.to ?? ''}`; default: return e.kind;
  }
}
const source = (e: ShopEvent): [string, string] => (['confirm', 'change', 'denied'].includes(e.kind) ? ['Chủ tiệm bấm trên link', T.good] : e.kind === 'contact' || e.kind === 'remind' || (e.kind === 'step' && e.result !== 'undo') ? [`${e.by ?? 'Nhân viên'} tự ghi`, T.warn] : e.by ? [e.by, T.mute] : ['Hệ thống', T.mute]);

export function ShopSheet({ id, token, boss, lead = boss, people, onClose, onChanged, onEnter }: { id: string; token: string; boss: boolean; lead?: boolean; people: { id: string; name: string }[]; onClose: () => void; onChanged: () => void; onEnter: (tenantId: string, href: string) => void }) {
  const [s, setS] = useState<ShopFile | null>(null); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [form, setForm] = useState<boolean | null>(null);
  const [result, setResult] = useState(''); const [media, setMedia] = useState(''); const [programs, setPrograms] = useState(''); const [note, setNote] = useState(''); const [due, setDue] = useState('');
  const [msg, setMsg] = useState<{ text: string; mailed?: boolean } | null>(null); const [copied, setCopied] = useState(false); const [own, setOwn] = useState<{ phone: string; email: string } | null>(null); const box = useRef<HTMLDivElement>(null);
  const load = useCallback(async () => { try { setS(await apiFetch<ShopFile>(`/support/rollout/shops/${id}`, { token, quiet: true })); } catch (e) { setErr(e instanceof Error ? e.message : 'Chưa tải được.'); } }, [id, token]);
  useEffect(() => { void load(); box.current?.focus(); const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc); }, [load, onClose]);
  const post = async <R,>(path: string, body: unknown = {}): Promise<R | null> => { setBusy(true); setErr(''); try { const r = await apiFetch<R>(`/support/rollout/shops/${id}/${path}`, { method: 'POST', token, body, quiet: true }); await load(); onChanged(); return r; } catch (e) { setErr(e instanceof Error ? e.message : 'Chưa lưu được.'); return null; } finally { setBusy(false); } };
  const save = async () => { const r = await post<{ message: string | null; mailed: boolean }>('call', { result, media: media || null, programs: programs || null, note, dueOn: due || null }); if (!r) return; setForm(false); setResult(''); setMedia(''); setPrograms(''); setNote(''); setDue(''); if (r.message) setMsg({ text: r.message, mailed: r.mailed }); };
  const copy = async () => { if (!msg) return; try { await navigator.clipboard.writeText(msg.text); setCopied(true); window.setTimeout(() => setCopied(false), 2500); } catch { setErr('Trình duyệt không cho sao chép. Chọn đoạn tin và sao chép giúp em.'); } };
  // an employee opens a shop nobody has agreed to yet to write a call down; once there is a yes, to do the steps
  const showForm = form ?? (!lead && Boolean(s) && !s!.next && s!.stage !== 'finish');
  const needDay = result === 'later' || (result === 'talk' && media === 'send');
  return (
    <div onClick={(e) => { if (e.target === e.currentTarget) onClose(); }} style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(8,12,24,.55)', display: 'flex', justifyContent: 'center', alignItems: 'flex-start', overflowY: 'auto', padding: 'max(12px, env(safe-area-inset-top, 0px)) 12px 24px' }}>
      <div ref={box} role="dialog" aria-modal="true" aria-label={s?.name ?? 'Tiệm'} tabIndex={-1} style={{ width: 'min(720px, 100%)', background: T.bg, color: T.body, borderRadius: 16, border: `1px solid ${T.line}`, padding: 16, boxSizing: 'border-box', display: 'grid', gap: 14, outline: 'none', fontSize: 15, lineHeight: 1.5 }}>
        <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
          <div style={{ flex: 1, minWidth: 0 }}><h1 style={{ margin: 0, fontSize: 22, lineHeight: 1.3, fontWeight: 600, color: T.ink }}>{s?.name ?? 'Đang mở…'}</h1>{s && <span style={{ color: T.mute, fontSize: 14 }}>Phụ trách: {s.who ?? 'chưa giao'}. {libText(s.lib)}.</span>}</div>
          <button type="button" onClick={onClose} style={btn()}>Đóng</button>
        </div>
        {err && <div role="alert" style={warnBox}>{err}</div>}
        {s && <>
          {s.denied && <div style={warnBox}><b style={{ fontWeight: 600, color: T.warn }}>Báo cáo không khớp với khách</b><span>Chủ tiệm báo chưa có ai liên hệ. Cuộc gọi đó không được tính cho nhân viên.</span>{boss && <button type="button" disabled={busy} onClick={() => void post('settle')} style={{ ...btn(), justifySelf: 'start' }}>Đã xử lý xong</button>}</div>}
          {s.change && <div style={warnBox}><b style={{ fontWeight: 600, color: T.warn }}>Chủ tiệm muốn sửa lại</b><span style={{ whiteSpace: 'pre-line' }}>{s.said}</span></div>}

          <Steps s={s} lead={lead} busy={busy} onEnter={(h) => onEnter(s.id, h)} onSkip={(item, on) => void post('skip', { item, on })} onAct={async (step, act, text) => Boolean(await post('step', { step, act, note: text }))} />

          <section style={{ ...card, display: 'grid', gap: 10 }}>
            <h2 style={h2}>Liên hệ với chủ tiệm</h2>
            <span style={{ fontSize: 14, color: T.mute }}>{s.picked.length ? `Chủ tiệm đã chọn ${s.picked.length} chương trình: ${s.picked.join(', ')}.` : s.sent ? 'Chủ tiệm chưa chọn chương trình nào trên link.' : 'Tiệm này chưa được gửi chương trình kéo khách.'}</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>{s.phone && <a href={`tel:${s.phone.replace(/[^\d+]/g, '')}`} style={{ ...btn(), display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>Gọi {s.phone}</a>}{!showForm && <button type="button" onClick={() => { setForm(true); setMsg(null); }} style={btn()}>Ghi nhận cuộc gọi</button>}{s.askNow.length > 0 && <button type="button" disabled={busy} onClick={() => void post<{ message: string }>('remind').then((r) => { if (r) setMsg({ text: r.message }); })} style={btn()}>Lấy tin nhắc khách</button>}<button type="button" onClick={() => onEnter(s.id, '/salon/marketing/programs')} style={btn()}>Mở trang Kéo khách</button></div>
          </section>

          {msg && <section style={{ ...card, display: 'grid', gap: 10 }}><h2 style={h2}>Gửi tin này cho chủ tiệm</h2><p style={{ margin: 0, userSelect: 'all', overflowWrap: 'anywhere' }}>{msg.text}</p><button type="button" onClick={() => void copy()} style={{ ...solid, justifySelf: 'start' }}>{copied ? 'Đã sao chép' : 'Sao chép tin'}</button><span style={{ fontSize: 14, color: T.mute }}>{msg.mailed ? 'Hệ thống cũng đã gửi email cho chủ tiệm. ' : ''}{s.plan ? '' : 'Tiệm chưa có link plan còn hạn, nên chủ tiệm chưa gửi hình được từ trang xác nhận. Vào tiệm tạo link trước.'}</span></section>}

          {showForm && <section style={{ ...card, display: 'grid', gap: 12 }}>
            <h2 style={h2}>Ghi nhận cuộc gọi</h2>
            <Choice label="Kết quả" value={result} onPick={setResult} list={[['talk', 'Đã nói chuyện'], ['noanswer', 'Không nghe máy'], ['later', 'Hẹn gọi lại']]} />
            {result === 'talk' && <><b style={{ fontWeight: 600, color: T.ink }}>1. Hình và video</b><Choice label="Hình và video" value={media} onPick={setMedia} list={[['send', 'Khách sẽ gửi'], ['help', 'Cần hỗ trợ chụp']]} />
              <b style={{ fontWeight: 600, color: T.ink }}>2. Chương trình kéo khách</b><Choice label="Chương trình kéo khách" value={programs} onPick={setPrograms} list={[['run', s.picks ? `Muốn chạy ${s.picks} phần đã chọn` : 'Muốn chạy', !s.sent], ['edit', 'Muốn chỉnh lại', !s.sent]]} />{programs === 'run' && !s.picks && <span style={{ fontSize: 14, color: T.warn }}>Chủ tiệm cần chọn chương trình trên link trước khi xác nhận phần này.</span>}</>}
            {needDay && <label style={{ display: 'grid', gap: 6, fontWeight: 600, color: T.ink }}>{result === 'later' ? 'Ngày gọi lại' : 'Khách hẹn gửi trước ngày'}<input type="date" value={due} min={s.today} max={shift(s.today, 60)} onChange={(e) => setDue(e.target.value)} style={field} /></label>}
            {result && <label style={{ display: 'grid', gap: 6, fontWeight: 600, color: T.ink }}>Khách nói gì<textarea rows={3} maxLength={600} value={note} onChange={(e) => setNote(e.target.value)} style={{ ...field, fontWeight: 400, lineHeight: 1.5, resize: 'vertical' }} /></label>}
            {result === 'talk' && <span style={{ fontSize: 14, color: T.mute }}>Chủ tiệm sẽ đọc đúng nội dung này trước khi xác nhận.</span>}
            <button type="button" disabled={busy || !result} onClick={() => void save()} style={{ ...solid, opacity: busy || !result ? 0.55 : 1 }}>{busy ? 'Đang lưu…' : result === 'talk' && (media === 'send' || programs === 'run') ? 'Lưu và lấy link cho khách xác nhận' : 'Lưu'}</button>
          </section>}

          <section style={{ ...card, display: 'grid', gap: 8 }}>
            <h2 style={h2}>Nơi nhận mã xác nhận</h2>
            <span>{[s.owner.phone, s.owner.email].filter(Boolean).join(' · ') || 'Chưa có số điện thoại hoặc email của chủ tiệm'}</span>
            {s.owner.ask ? <span style={{ fontSize: 14, color: T.warn }}>{s.owner.ask.by} đề nghị đổi thành {[s.owner.ask.phone, s.owner.ask.email].filter(Boolean).join(' · ')}. {boss ? '' : 'Đang chờ quản lý duyệt.'}</span> : null}
            {boss && s.owner.ask && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><button type="button" disabled={busy} onClick={() => void post('owner/decide', { ok: true })} style={btn(true)}>Đúng, đổi</button><button type="button" disabled={busy} onClick={() => void post('owner/decide', { ok: false })} style={btn()}>Không đổi</button></div>}
            {own ? <div style={{ display: 'grid', gap: 8 }}><label style={{ display: 'grid', gap: 4, fontSize: 14 }}>Số điện thoại di động của chủ tiệm<input inputMode="tel" value={own.phone} onChange={(e) => setOwn({ ...own, phone: e.target.value })} style={field} /></label><label style={{ display: 'grid', gap: 4, fontSize: 14 }}>Email của chủ tiệm<input inputMode="email" value={own.email} onChange={(e) => setOwn({ ...own, email: e.target.value })} style={field} /></label><div style={{ display: 'flex', gap: 8 }}><button type="button" disabled={busy} onClick={() => void post('owner', own).then((r) => { if (r) setOwn(null); })} style={btn(true)}>{boss ? 'Lưu' : 'Gửi quản lý duyệt'}</button><button type="button" onClick={() => setOwn(null)} style={btn()}>Thôi</button></div></div>
              : <button type="button" onClick={() => setOwn({ phone: s.owner.phone ?? '', email: s.owner.email ?? '' })} style={{ ...quiet, justifySelf: 'start' }}>{boss ? 'Đổi số hoặc email' : 'Đề nghị đổi số hoặc email'}</button>}
          </section>

          {lead && <section style={{ ...card, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'end' }}><label style={{ display: 'grid', gap: 6, flex: '1 1 220px', fontSize: 14 }}>Giao tiệm này cho<select value={s.assigneeId ?? ''} disabled={busy} onChange={(e) => void post('assign', { userId: e.target.value || null })} style={field}><option value="">Chưa giao</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label><button type="button" disabled={busy} onClick={() => void post('off', { off: !s.off })} style={btn()}>{s.off ? 'Đưa lại vào danh sách' : 'Bỏ khỏi danh sách triển khai'}</button></section>}

          <section style={{ ...card, display: 'grid', gap: 4 }}>
            <h2 style={h2}>Diễn biến</h2>{!s.events.length && <span style={{ color: T.mute }}>Chưa có gì được ghi.</span>}
            {s.events.map((e) => { const [src, color] = source(e); return <div key={e.id} style={{ display: 'grid', gridTemplateColumns: 'minmax(96px, auto) minmax(0, 1fr)', gap: '2px 12px', padding: '8px 0', borderTop: `1px solid ${T.line}` }}><span style={{ fontSize: 13, color: T.mute }}>{when(e.at, s.today).replace(', ', '\n').split('\n').map((x) => <span key={x} style={{ display: 'block' }}>{x}</span>)}</span><span style={{ minWidth: 0 }}><span style={{ color: T.ink, textDecoration: e.void ? 'line-through' : 'none' }}>{saying(e)}</span>{e.note && <span style={{ display: 'block', whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{e.note}</span>}<span style={{ display: 'block', fontSize: 13, color }}>{src}{e.void ? ', khách báo không đúng' : ''}</span></span></div>; })}
          </section>
        </>}
      </div>
    </div>
  );
}
