'use client';

/**
 * rt536 — "Hồ sơ doanh nghiệp": five minutes the specialist spends when taking
 * on a business, so the plan is made for it. Open when it is needed and empty
 * (the plan waits for it); a one-line summary once filled, with "Sửa".
 */
import { useState, type CSSProperties } from 'react';
import { useAuth } from '../../lib/auth';
import { apiFetch } from '../../lib/api';
import { D, docBox } from './doc-style';

export interface Brief {
  products: string[]; price: 'budget' | 'mid' | 'premium' | null; buyers: ('person' | 'business' | 'architect')[];
  action: 'call' | 'message' | 'viewing' | 'online' | 'walkin' | null; project: boolean;
  peaks: string[]; keywords: string[]; usp: string[]; places: string[]; note: string;
  by?: string | null; at?: string | null; ready?: boolean; needed?: boolean;
}

const PRICE = [['budget', 'Bình dân'], ['mid', 'Trung bình'], ['premium', 'Cao cấp']] as const;
const BUYERS = [['person', 'Cá nhân, gia đình'], ['business', 'Doanh nghiệp, công trình'], ['architect', 'Kiến trúc sư, đơn vị thiết kế']] as const;
const ACTIONS = [['call', 'Gọi điện'], ['message', 'Nhắn Zalo, Messenger'], ['viewing', 'Đặt lịch đến xem, tư vấn'], ['online', 'Mua, đặt online'], ['walkin', 'Ghé thẳng cửa hàng']] as const;

const input: CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '8px 10px', border: `1px solid ${D.line}`, borderRadius: 3, fontSize: 14, fontFamily: 'inherit', background: '#fff', color: D.ink };
const lab: CSSProperties = { fontSize: 13, fontWeight: 600, color: D.ink, display: 'block', marginBottom: 4 };
const hint: CSSProperties = { fontSize: 12, color: D.faint, fontWeight: 400 };
const chip = (on: boolean): CSSProperties => ({ padding: '6px 12px', borderRadius: 99, fontSize: 13, cursor: 'pointer', border: `1px solid ${on ? D.blue : D.line}`, background: on ? D.blueBg : 'transparent', color: on ? D.blue : D.ink, fontWeight: on ? 600 : 400 });

const lines = (a: string[]) => a.join('\n');
const split = (t: string) => t.split('\n').map((x) => x.trim()).filter(Boolean);

export function BusinessBriefCard({ brief, onSaved }: { brief: Brief | undefined; onSaved: () => void }) {
  const { token } = useAuth();
  const needed = !!brief?.needed;
  const ready = !!brief?.ready;
  const [open, setOpen] = useState(needed && !ready);
  const [f, setF] = useState(() => ({
    products: lines(brief?.products ?? []), price: brief?.price ?? null, buyers: brief?.buyers ?? [], action: brief?.action ?? null,
    project: !!brief?.project, peaks: lines(brief?.peaks ?? []), keywords: lines(brief?.keywords ?? []), usp: lines(brief?.usp ?? []),
    places: lines(brief?.places ?? []), note: brief?.note ?? '',
  }));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  if (!brief) return null;

  async function save() {
    if (!token) return;
    setBusy(true); setErr('');
    try {
      await apiFetch('/growth/brief', { method: 'PATCH', token, body: {
        products: split(f.products), price: f.price, buyers: f.buyers, action: f.action, project: f.project,
        peaks: split(f.peaks), keywords: split(f.keywords), usp: split(f.usp), places: split(f.places), note: f.note,
      } } as never);
      setOpen(false); onSaved();
    } catch (e) { setErr(e instanceof Error ? e.message : 'Chưa lưu được.'); }
    finally { setBusy(false); }
  }

  const summary = ready
    ? `${brief.products.slice(0, 2).join(', ')} · ${PRICE.find(([k]) => k === brief.price)?.[1] ?? ''} · ${brief.buyers.map((b) => BUYERS.find(([k]) => k === b)?.[1]).filter(Boolean).join(', ')} · ${ACTIONS.find(([k]) => k === brief.action)?.[1] ?? ''}`
    : needed ? 'Chưa điền. Hệ thống chưa tự viết Plan cho doanh nghiệp này cho tới khi có hồ sơ.' : 'Không bắt buộc với ngành này; điền thì Plan và từ khoá sát hơn.';

  return (
    <div style={{ ...docBox, padding: '12px 16px', borderColor: needed && !ready ? D.bad : D.line, display: 'grid', gap: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'baseline', flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0 }}>
          <b style={{ fontSize: 15, color: needed && !ready ? D.bad : D.ink }}>Hồ sơ doanh nghiệp</b>
          <div style={{ fontSize: 13, color: D.mute }}>{summary}</div>
        </div>
        <button type="button" onClick={() => setOpen((o) => !o)} style={{ ...chip(false), fontWeight: 600 }}>{open ? 'Đóng' : ready ? 'Sửa' : 'Điền hồ sơ'}</button>
      </div>
      {open && (
        <div style={{ display: 'grid', gap: 12 }}>
          <label><span style={lab}>Sản phẩm, dịch vụ chủ lực <span style={hint}>· mỗi dòng một thứ, quan trọng nhất trước</span></span>
            <textarea style={{ ...input, minHeight: 70 }} value={f.products} onChange={(e) => setF({ ...f, products: e.target.value })} placeholder={'Tùng La Hán Nhật Bản cổ thụ\nThông đen, đèn đá\nThi công, cẩu lắp, trồng cây'} /></label>
          <div><span style={lab}>Mức giá</span>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{PRICE.map(([k, l]) => <button key={k} type="button" style={chip(f.price === k)} onClick={() => setF({ ...f, price: k })}>{l}</button>)}</div></div>
          <div><span style={lab}>Khách chính <span style={hint}>· chọn nhiều</span></span>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{BUYERS.map(([k, l]) => { const on = f.buyers.includes(k); return <button key={k} type="button" style={chip(on)} onClick={() => setF({ ...f, buyers: on ? f.buyers.filter((x) => x !== k) : [...f.buyers, k] })}>{l}</button>; })}</div></div>
          <div><span style={lab}>Khách mua bằng cách nào</span>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{ACTIONS.map(([k, l]) => <button key={k} type="button" style={chip(f.action === k)} onClick={() => setF({ ...f, action: k })}>{l}</button>)}</div></div>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}>
            <input type="checkbox" checked={f.project} onChange={(e) => setF({ ...f, project: e.target.checked })} />
            Bán theo dự án (khảo sát, giao, lắp đặt, thi công), không bán tại quầy
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))', gap: 12 }}>
            <label><span style={lab}>Mùa bán chạy, dịp quan trọng</span>
              <textarea style={{ ...input, minHeight: 60 }} value={f.peaks} onChange={(e) => setF({ ...f, peaks: e.target.value })} placeholder={'Trước Tết\nMùa trồng cây tháng 2–4'} /></label>
            <label><span style={lab}>Khách tìm trên Google bằng chữ gì</span>
              <textarea style={{ ...input, minHeight: 60 }} value={f.keywords} onChange={(e) => setF({ ...f, keywords: e.target.value })} placeholder={'tùng la hán nhật bản\ntùng la hán cổ thụ'} /></label>
            <label><span style={lab}>Điểm khác biệt</span>
              <textarea style={{ ...input, minHeight: 60 }} value={f.usp} onChange={(e) => setF({ ...f, usp: e.target.value })} placeholder={'Cây có mã, số đo, lai lịch\nThi công cẩu lắp trọn gói'} /></label>
            <label><span style={lab}>Cơ sở, showroom</span>
              <textarea style={{ ...input, minHeight: 60 }} value={f.places} onChange={(e) => setF({ ...f, places: e.target.value })} placeholder={'Hà Nội: Đông Anh\nTP.HCM: Quận 2'} /></label>
          </div>
          <label><span style={lab}>Ghi chú cho team</span>
            <textarea style={{ ...input, minHeight: 50 }} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <button type="button" disabled={busy} onClick={() => void save()} style={{ padding: '8px 16px', borderRadius: 3, border: 0, background: D.blue, color: '#fff', fontWeight: 600, cursor: 'pointer' }}>{busy ? 'Đang lưu…' : 'Lưu hồ sơ'}</button>
            <span style={{ fontSize: 12, color: D.faint }}>Lộ trình, cách đo, kênh, ngân sách và từ khoá đọc từ hồ sơ này. Khách không thấy hồ sơ.</span>
            {err && <span style={{ fontSize: 13, color: D.bad }}>{err}</span>}
          </div>
        </div>
      )}
    </div>
  );
}
