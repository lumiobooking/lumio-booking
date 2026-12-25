'use client';
/**
 * rt482 — the counter QR, for the team and the owner: print it, stick it at
 * the desk, and photos of finished work come in without anyone being asked
 * for anything. On/off and "new code" (the old one stops working).
 */
import { type CSSProperties, useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { qrImg } from '../feedback/FeedbackFlow';

const C = { ink: '#101828', mute: '#475467', faint: '#667085', line: '#eaecf0', soft: '#f5f7fa', panel: '#fff', go: '#067647', warn: '#b54708', blue: '#2d4fa8', bad: '#b42318' };
const box: CSSProperties = { background: C.panel, border: `1px solid ${C.line}`, borderRadius: 12 };
type View = { url: string; enabled: boolean; received30: number; ready: number };

export function PhotoDropCard({ phone }: { phone: boolean }) {
  const { token } = useAuth();
  const [v, setV] = useState<View | null>(null);
  const [msg, setMsg] = useState('');
  const load = useCallback(() => { apiFetch<View>('/photo-drop', { token, quiet: true } as never).then(setV).catch(() => undefined); }, [token]);
  useEffect(() => { if (token) load(); }, [token, load]);
  if (!v) return null;
  const patch = async (body: Record<string, unknown>, done: string) => {
    try { const r = await apiFetch<{ url: string; enabled: boolean }>('/photo-drop', { method: 'PATCH', token, body } as never); setV({ ...v, ...r }); setMsg(done); }
    catch (e) { setMsg(e instanceof Error ? e.message : 'Chưa lưu được.'); }
  };
  const copy = async () => { try { await navigator.clipboard.writeText(v.url); setMsg('Đã chép link.'); } catch { setMsg(v.url); } };
  const btn: CSSProperties = { border: `1px solid ${C.line}`, background: C.panel, borderRadius: 10, padding: '8px 12px', fontSize: 14, fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer', color: C.ink };
  return (
    <div style={{ ...box, padding: 18, display: 'grid', gridTemplateColumns: phone ? '1fr' : '168px minmax(0,1fr)', gap: 18, alignItems: 'start' }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={qrImg(v.url, 320)} alt="Mã QR gửi ảnh" width={160} height={160} style={{ borderRadius: 8, border: `1px solid ${C.line}`, opacity: v.enabled ? 1 : 0.35, justifySelf: phone ? 'center' : 'start' }} />
      <div style={{ display: 'grid', gap: 10, minWidth: 0 }}>
        <div style={{ display: 'grid', gap: 4 }}>
          <b style={{ fontSize: 16 }}>Mã QR gửi ảnh ở quầy</b>
          <span style={{ fontSize: 14, color: C.mute }}>In mã này dán ở quầy. Thợ làm xong thì chụp bằng điện thoại, quét mã, chọn ảnh. Không cần đăng nhập, không cần biết gì thêm. Ảnh vào thẳng kho của tiệm, máy tự lọc ảnh mờ.</span>
        </div>
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 14 }}>
          <span><b style={{ fontSize: 20 }}>{v.received30}</b> <span style={{ color: C.mute }}>ảnh nhận qua mã trong 30 ngày</span></span>
          <span><b style={{ fontSize: 20 }}>{v.ready}</b> <span style={{ color: C.mute }}>ảnh trong kho dùng được</span></span>
        </div>
        <div style={{ fontSize: 13, color: C.faint, overflowWrap: 'anywhere' }}>{v.url}</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" style={btn} onClick={() => void copy()}>Chép link</button>
          {/* rt675: a whole sheet to print (shop's name, the code, three steps), and its link to send the owner */}
          <a href={`${v.url}/in`} target="_blank" rel="noreferrer" style={{ ...btn, textDecoration: 'none' }}>Mở tờ in dán quầy</a>
          <button type="button" style={btn} onClick={() => { void navigator.clipboard.writeText(`${v.url}/in`).then(() => setMsg('Đã chép link tờ in. Gửi cho chủ tiệm để in.')).catch(() => setMsg(`${v.url}/in`)); }}>Chép link tờ in</button>
          <button type="button" style={btn} onClick={() => void patch({ enabled: !v.enabled }, v.enabled ? 'Đã tắt mã.' : 'Đã bật mã.')}>{v.enabled ? 'Tắt mã' : 'Bật mã'}</button>
          <button type="button" style={{ ...btn, color: C.warn }} onClick={() => void patch({ rotate: true }, 'Đã đổi mã mới. Mã cũ không còn dùng được, cần in lại.')}>Đổi mã mới</button>
        </div>
        {!v.enabled && <span style={{ fontSize: 14, color: C.warn }}>Mã đang tắt: quét sẽ không gửi được ảnh.</span>}
        {msg && <span style={{ fontSize: 14, color: C.go }}>{msg}</span>}
      </div>
    </div>
  );
}
