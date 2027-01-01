'use client';

/**
 * rt755 — /confirm/{code}: the shop's owner reads what Lumio wrote down after the call, and says yes with a code sent
 * to their own number or email. Or asks for a change, or says nobody called. No login; light page; Vietnamese first.
 */
import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { paintTheme } from '../../lib/theme-choice';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8005/api';
const C = { ink: '#172130', mute: '#566273', line: '#aeb8c6', soft: '#f3f5f8', go: '#17603c', bad: '#a33208', link: '#2448a8' };
interface View {
  shop: string; state: 'ask' | 'done' | 'none'; at: string | null; by?: string; timezone?: string; note?: string; rev?: string; items?: string[]; choose?: boolean; plan?: string | null; to?: { sms: string | null; email: string | null };
  media?: { dueOn: string | null; photos: number; videos: number; waiting: number } | null; programs?: string[] | null;
}
const main: CSSProperties = { font: 'inherit', fontSize: 16, fontWeight: 600, minHeight: 54, borderRadius: 12, border: 0, background: C.go, color: '#fff', cursor: 'pointer', width: '100%' };
const side: CSSProperties = { ...main, minHeight: 50, border: `1px solid ${C.line}`, background: '#fff', color: C.ink };
const box: CSSProperties = { background: C.soft, borderRadius: 14, padding: 16, display: 'grid', gap: 6 }; const head: CSSProperties = { margin: 0, fontSize: 18, fontWeight: 600 }; const link: CSSProperties = { color: C.link, fontWeight: 600, minHeight: 44, display: 'inline-flex', alignItems: 'center', justifySelf: 'start' };
const input: CSSProperties = { font: 'inherit', fontSize: 16, border: `1px solid ${C.line}`, borderRadius: 12, padding: '10px 12px', width: '100%', boxSizing: 'border-box', background: '#fff', color: C.ink };

async function call<R>(path: string, body?: unknown): Promise<R> {
  const r = await fetch(`${API_URL}/public/rollout/${path}`, body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); const j = await r.json().catch(() => null);
  if (!r.ok) { const e = new Error(String((j as { message?: unknown })?.message ?? 'Chưa kết nối được. Anh/chị vui lòng thử lại.')) as Error & { status?: number }; e.status = r.status; throw e; } return j as R;
}

export function OwnerConfirm({ code }: { code: string }) {
  const [v, setV] = useState<View | null>(null); const [vi, setVi] = useState(true); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [step, setStep] = useState<'read' | 'code' | 'change' | 'deny' | 'yes' | 'told'>('read'); const [six, setSix] = useState(''); const [sent, setSent] = useState<{ via: string; to: string } | null>(null); const [note, setNote] = useState('');
  const t = (a: string, b: string) => (vi ? a : b); const base = encodeURIComponent(code);
  const load = useCallback(async () => { try { setV(await call<View>(base)); } catch (e) { setErr(e instanceof Error ? e.message : ''); } }, [base]);
  useEffect(() => { paintTheme(false); void load(); }, [load]);
  const run = async (f: () => Promise<void>) => { setBusy(true); setErr(''); try { await f(); } catch (e) { setErr(e instanceof Error ? e.message : ''); if ((e as { status?: number }).status === 409) { setStep('read'); setSix(''); await load(); } } finally { setBusy(false); } };
  const send = (via?: string) => run(async () => { setSent(await call(`${base}/send`, { rev: v?.rev, via })); setSix(''); setStep('code'); });
  const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(vi ? 'vi-VN' : 'en-US', { weekday: 'long', day: 'numeric', month: 'numeric', timeZone: 'UTC' });
  const time = (d: string) => new Date(d).toLocaleString(vi ? 'vi-VN' : 'en-US', { timeZone: v?.timezone || undefined, hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
  const title = (x: string) => <h1 style={{ margin: 0, fontSize: 24, lineHeight: 1.3, fontWeight: 600, textWrap: 'balance' }}>{x}</h1>;
  return (
    <div style={{ minHeight: '100dvh', background: '#fff', color: C.ink, fontSize: 16, lineHeight: 1.5 }}>
      <main style={{ maxWidth: 520, margin: '0 auto', paddingBlock: '20px 40px', paddingLeft: 'max(16px, env(safe-area-inset-left, 0px))', paddingRight: 'max(16px, env(safe-area-inset-right, 0px))', display: 'grid', gap: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}><span style={{ color: C.mute, fontSize: 14 }}>{v?.shop ?? 'Lumio'}</span><button type="button" onClick={() => setVi(!vi)} style={{ font: 'inherit', fontSize: 14, minHeight: 44, padding: '0 8px', border: 0, background: 'none', color: C.link, fontWeight: 600, cursor: 'pointer' }}>{vi ? 'English' : 'Tiếng Việt'}</button></div>
        {err && <div role="alert" style={{ background: '#fdebe2', borderRadius: 12, padding: '12px 14px', color: C.bad }}>{err}</div>}
        {!v && !err && <p style={{ color: C.mute }}>{t('Đang mở…', 'Opening…')}</p>}
        {v && step === 'yes' && <>{title(t('Cảm ơn anh/chị đã xác nhận', 'Thank you for confirming'))}<p style={{ margin: 0 }}>{t('Lumio đã ghi nhận và bắt đầu triển khai cho tiệm.', 'Lumio has recorded it and is getting started for your shop.')}</p>{v.media && v.plan && <a href={v.plan} style={link}>{t('Gửi hình ngay', 'Send photos now')}</a>}</>}
        {v && step === 'told' && <>{title(t('Lumio đã nhận được phản hồi', 'Lumio has your answer'))}<p style={{ margin: 0 }}>{t('Đội Lumio sẽ liên hệ lại với anh/chị.', 'The Lumio team will get back to you.')}</p></>}
        {v && step === 'read' && v.state !== 'ask' && <>{title(v.state === 'done' ? t('Anh/chị đã xác nhận', 'You have confirmed') : t('Hiện không có nội dung nào cần xác nhận', 'Nothing to confirm right now'))}{v.at && <p style={{ margin: 0, color: C.mute }}>{t('Lúc', 'On')} {time(v.at)}</p>}</>}
        {v && v.state === 'ask' && step !== 'yes' && step !== 'told' && <>
          {step === 'read' && <>
            {title(t('Mời anh/chị xem lại và xác nhận', 'Please review and confirm'))}
            <p style={{ margin: 0 }}>{t(`${v.by} (Lumio) ghi nhận đã trao đổi với anh/chị lúc ${time(v.at!)}.`, `${v.by} (Lumio) noted a conversation with you on ${time(v.at!)}.`)}</p>
            {v.media && <section style={box}><h2 style={head}>{t('Hình và video', 'Photos and videos')}</h2><span>{v.media.dueOn ? t(`Anh/chị sẽ gửi thêm hình và video trước ${day(v.media.dueOn)}.`, `You will send more photos and videos by ${day(v.media.dueOn)}.`) : t('Anh/chị sẽ gửi thêm hình và video.', 'You will send more photos and videos.')}</span><span style={{ color: C.mute, fontSize: 14 }}>{t(`Hiện có ${v.media.photos} hình, ${v.media.videos} video.`, `On file now: ${v.media.photos} photos, ${v.media.videos} videos.`)}{v.media.waiting ? t(` ${v.media.waiting} bài sắp tới đang chờ.`, ` ${v.media.waiting} coming posts are waiting.`) : ''}</span>{v.plan && <a href={v.plan} style={link}>{t('Gửi hình ngay', 'Send photos now')}</a>}</section>}
            {v.programs && <section style={box}><h2 style={head}>{t('Chương trình kéo khách', 'Programs to bring clients in')}</h2>{v.choose ? <span>{t('Anh/chị chưa chọn chương trình nào. Vui lòng chọn trước, sau đó quay lại trang này để xác nhận.', 'You have not chosen a program yet. Please choose first, then come back here to confirm.')}</span> : <><span>{t(`Tiệm chọn ${v.programs.length} chương trình để chạy:`, `Your shop chose ${v.programs.length} to run:`)}</span><ul style={{ margin: 0, paddingLeft: 20 }}>{v.programs.map((p) => <li key={p}>{p}</li>)}</ul></>}{v.plan && <a href={v.plan} style={link}>{v.choose ? t('Chọn chương trình', 'Choose programs') : t('Xem chi phí và điều kiện', 'See costs and terms')}</a>}</section>}
            {v.note && <section style={box}><h2 style={head}>{t('Nội dung đã trao đổi', 'What was said')}</h2><span style={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{v.note}</span></section>}
            {!!v.items?.length && <button type="button" disabled={busy || (!v.to?.sms && !v.to?.email)} onClick={() => void send()} style={{ ...main, opacity: busy ? 0.6 : 1 }}>{busy ? t('Đang gửi mã…', 'Sending a code…') : t('Đúng, bắt đầu triển khai', 'Yes, get started')}</button>}
            {!!v.items?.length && <span style={{ fontSize: 14, color: C.mute }}>{v.to?.sms || v.to?.email ? t(`Lumio sẽ gửi mã 6 số tới ${v.to.sms ?? v.to.email} để xác nhận đúng là anh/chị.`, `Lumio will send a 6-digit code to ${v.to.sms ?? v.to.email} to make sure it is you.`) : t('Lumio chưa có số điện thoại hoặc email của anh/chị để gửi mã. Vui lòng nhắn đội Lumio.', 'Lumio has no phone or email for you yet. Please message the Lumio team.')}</span>}
            <button type="button" onClick={() => { setStep('change'); setErr(''); }} style={side}>{t('Tôi muốn sửa lại', 'I want to change something')}</button>
            <button type="button" onClick={() => { setStep('deny'); setErr(''); }} style={{ ...side, border: 0, color: C.bad }}>{t('Chưa ai liên hệ với tôi', 'Nobody contacted me')}</button>
          </>}
          {step === 'code' && <form onSubmit={(e) => { e.preventDefault(); void run(async () => { await call(`${base}/confirm`, { rev: v.rev, code: six }); setStep('yes'); }); }} style={{ display: 'grid', gap: 14 }}>
            {title(t('Nhập mã xác nhận', 'Enter the code'))}<p style={{ margin: 0 }}>{t(`Mã 6 số đã gửi tới ${sent?.to ?? ''}. Mã dùng trong 10 phút.`, `A 6-digit code was sent to ${sent?.to ?? ''}. It works for 10 minutes.`)}</p>
            <input aria-label={t('Mã 6 số', '6-digit code')} inputMode="numeric" autoComplete="one-time-code" autoFocus value={six} onChange={(e) => setSix(e.target.value.replace(/\D/g, '').slice(0, 6))} style={{ ...input, fontSize: 28, letterSpacing: '.3em', textAlign: 'center', minHeight: 60 }} />
            <button type="submit" disabled={busy || six.length !== 6} style={{ ...main, opacity: busy || six.length !== 6 ? 0.55 : 1 }}>{t('Xác nhận', 'Confirm')}</button>
            <span style={{ fontSize: 14, color: C.mute }}>{t('Anh/chị không đưa mã này cho ai, kể cả nhân viên Lumio.', 'Do not give this code to anyone, including Lumio staff.')}</span>
            <button type="button" disabled={busy} onClick={() => void send(sent?.via)} style={side}>{t('Gửi lại mã', 'Send again')}</button>{sent?.via === 'sms' && v.to?.email && <button type="button" disabled={busy} onClick={() => void send('email')} style={side}>{t(`Gửi mã qua email ${v.to.email}`, `Email it to ${v.to.email}`)}</button>}
            <button type="button" onClick={() => setStep('read')} style={{ ...side, border: 0 }}>{t('Xem lại nội dung', 'Back')}</button>
          </form>}
          {step === 'change' && <form onSubmit={(e) => { e.preventDefault(); void run(async () => { await call(`${base}/change`, { note }); setStep('told'); }); }} style={{ display: 'grid', gap: 14 }}>{title(t('Anh/chị muốn sửa phần nào?', 'What would you like to change?'))}<textarea aria-label={t('Phần muốn sửa', 'What to change')} rows={5} maxLength={600} autoFocus value={note} onChange={(e) => setNote(e.target.value)} style={{ ...input, lineHeight: 1.5 }} /><button type="submit" disabled={busy || !note.trim()} style={{ ...main, opacity: busy || !note.trim() ? 0.55 : 1 }}>{t('Gửi cho Lumio', 'Send to Lumio')}</button><button type="button" onClick={() => setStep('read')} style={side}>{t('Quay lại', 'Back')}</button></form>}
          {step === 'deny' && <div style={{ display: 'grid', gap: 14 }}>{title(t('Chưa có ai bên Lumio liên hệ với anh/chị?', 'Has nobody from Lumio contacted you?'))}<p style={{ margin: 0 }}>{t('Quản lý Lumio sẽ nhận được thông tin này và liên hệ lại với anh/chị.', 'Lumio’s manager will see this and get back to you.')}</p><button type="button" disabled={busy} onClick={() => void run(async () => { await call(`${base}/denied`, {}); setStep('told'); })} style={{ ...main, background: C.bad }}>{t('Đúng, chưa ai liên hệ', 'Right, nobody did')}</button><button type="button" onClick={() => setStep('read')} style={side}>{t('Quay lại', 'Back')}</button></div>}
        </>}
      </main>
    </div>
  );
}
