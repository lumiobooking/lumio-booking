'use client';

/** rt711 — what the shop's owner sees on their phone (app/khuyen-mai/[code]). Drawn only; the page asks the API. */
import { useState, type CSSProperties } from 'react';
import { dayName, spanText } from '../lib/promo-run';

export interface OwnerPromoView {
  salon: string; agreed: boolean; offer: string; offerVi: string; kind: 'gift' | 'percent' | 'card'; percent: number; startDate: string; endDate: string; today: string; asked: boolean; used: number | null;
  posts: { image: string | null; video: string | null; message: string; day: string }[];
}
const C = { page: '#edf1f7', ink: '#0f172a', mute: '#475569', line: '#cbd5e1', go: '#15803d', bad: '#b91c1c', link: '#4338ca' };
const wrap: CSSProperties = { minHeight: '100dvh', background: C.page, color: C.ink, display: 'flex', justifyContent: 'center', padding: '24px max(16px, env(safe-area-inset-right, 0px)) 32px max(16px, env(safe-area-inset-left, 0px))' };
const card: CSSProperties = { background: '#fff', borderRadius: 14, padding: 16, display: 'grid', gap: 10 };
const big: CSSProperties = { width: '100%', minHeight: 58, borderRadius: 13, fontSize: 20, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer' };

export function OwnerPromo({ view: v, gone, err, busy, onAgree, onChange }: { view: OwnerPromoView | null; gone: string; err: string; busy: string; onAgree: () => void; onChange: (note: string) => void }) {
  const [all, setAll] = useState(false); const [ask, setAsk] = useState(false); const [note, setNote] = useState('');
  if (gone) return <main style={wrap}><p style={{ margin: 'auto', maxWidth: 360, textAlign: 'center', fontSize: 18, lineHeight: 1.5, color: C.mute }}>{gone}</p></main>;
  if (!v) return <main style={wrap}><p style={{ margin: 'auto', fontSize: 16, color: C.mute }}>Đang mở…</p></main>;
  const lead = v.posts.find((p) => p.image)?.image ?? null; const wait = !v.agreed && !v.asked;
  return (
    <main style={wrap}>
      <div style={{ width: '100%', maxWidth: 430, display: 'grid', gap: 14, alignContent: 'start' }}>
        <header style={{ display: 'grid', gap: 2 }}>
          <span style={{ fontSize: 16, fontWeight: 600, color: C.mute }}>{v.salon}</span>
          <h1 style={{ margin: 0, fontSize: 26, lineHeight: 1.25, fontWeight: 700 }}>{v.agreed ? 'Khuyến mãi đang chạy' : v.asked ? 'Lumio đã nhận góp ý' : 'Khuyến mãi mới cần anh/chị đồng ý'}</h1>
        </header>
        <section style={card}>
          {lead && !all && <img src={lead} alt="" style={{ width: '100%', aspectRatio: '4 / 5', objectFit: 'cover', borderRadius: 10, display: 'block' }} />}
          <div style={{ fontSize: 22, lineHeight: 1.3, fontWeight: 700 }}>{v.offerVi}</div>
          <div style={{ fontSize: 18, color: C.mute }}>{spanText(v.startDate, v.endDate, v.today)}</div>
          {v.offer !== v.offerVi && <div style={{ fontSize: 15, lineHeight: 1.5, color: C.mute }}>Khách sẽ đọc: “{v.offer}”</div>}
          {v.agreed && v.used !== null && v.kind !== 'card' && v.used > 0 && <div style={{ fontSize: 18, fontWeight: 700 }}>{v.used} khách đã đặt có ưu đãi này</div>}
        </section>
        {err && <div role="alert" style={{ color: C.bad, fontSize: 16, lineHeight: 1.5 }}>{err}</div>}
        {v.agreed && <p style={{ margin: 0, fontSize: 16, lineHeight: 1.5, color: C.mute }}>Máy tự đăng bài và tự tắt khi hết ngày. Muốn dừng sớm, anh/chị nhắn Lumio.</p>}
        {v.asked && !v.agreed && <p style={{ margin: 0, fontSize: 16, lineHeight: 1.5, color: C.mute }}>Lumio sửa xong sẽ gửi link mới. Hiện chưa có gì chạy.</p>}
        {wait && !ask && (<>
          <button type="button" disabled={!!busy} onClick={onAgree} style={{ ...big, border: `1px solid ${C.go}`, background: C.go, color: '#fff', opacity: busy ? 0.6 : 1 }}>{busy === 'agree' ? 'Đang bật…' : 'Đồng ý'}</button>
          <button type="button" disabled={!!busy} onClick={() => setAsk(true)} style={{ ...big, minHeight: 52, fontSize: 18, border: `1px solid #94a3b8`, background: '#fff', color: C.ink }}>Muốn đổi</button>
          <p style={{ margin: 0, textAlign: 'center', fontSize: 16, color: C.mute }}>Chưa đồng ý thì chưa chạy.</p>
        </>)}
        {wait && ask && (
          <section style={card}>
            <label style={{ display: 'grid', gap: 8, fontSize: 18, fontWeight: 700 }}>Anh/chị muốn đổi gì?
              <textarea value={note} maxLength={500} rows={3} onChange={(e) => setNote(e.target.value)} placeholder="Ví dụ: chỉ chạy tới 05/01" style={{ boxSizing: 'border-box', width: '100%', padding: 12, borderRadius: 10, border: `1px solid #94a3b8`, fontSize: 18, lineHeight: 1.45, fontFamily: 'inherit', color: C.ink, background: '#fff', resize: 'vertical' }} />
            </label>
            <button type="button" disabled={!!busy || note.trim().length < 2} onClick={() => onChange(note)} style={{ ...big, border: `1px solid ${C.link}`, background: C.link, color: '#fff', opacity: busy || note.trim().length < 2 ? 0.5 : 1 }}>{busy === 'change' ? 'Đang gửi…' : 'Gửi cho Lumio'}</button>
            <button type="button" onClick={() => setAsk(false)} style={{ ...big, minHeight: 48, fontSize: 16, border: 0, background: 'none', color: C.mute }}>Quay lại</button>
          </section>
        )}
        {v.posts.length > 0 && <button type="button" onClick={() => setAll(!all)} aria-expanded={all} style={{ minHeight: 48, border: 0, background: 'none', color: C.link, fontSize: 18, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer' }}>{all ? 'Thu gọn' : `Xem ${v.posts.length} bài sẽ đăng`}</button>}
        {all && v.posts.map((p) => (
          <section key={`${p.day}-${p.message.slice(0, 20)}`} style={card}>
            <b style={{ fontSize: 16 }}>{dayName(p.day, v.today)}</b>
            {p.video ? <video src={p.video} poster={p.image ?? undefined} controls playsInline style={{ width: '100%', borderRadius: 10 }} /> : p.image ? <img src={p.image} alt="" style={{ width: '100%', borderRadius: 10, display: 'block' }} /> : null}
            <div style={{ fontSize: 16, lineHeight: 1.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{p.message}</div>
          </section>
        ))}
      </div>
    </main>
  );
}
