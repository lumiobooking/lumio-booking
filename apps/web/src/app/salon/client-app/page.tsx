'use client';
/**
 * rt462 — "App đặt lịch cho khách". The QR the salon prints for the stations
 * and the counter: a client scans it, signs in once, and the salon's icon is
 * on their phone — next time they tap it to book, see points and gift cards.
 */
import { useEffect, useState, type CSSProperties } from 'react';
import { SalonShell } from '../../../components/SalonShell';
import { useAuth } from '../../../lib/auth';
import { apiFetch } from '../../../lib/api';
import { useLang } from '../../../lib/i18n';
import { neighborPerks, type NeighborDeal } from '../../../lib/neighbor';

type View = { name: string; url: string; installs: number; last30: number; neighbor?: (NeighborDeal & { url: string; count: number }) | null };
const qrImg = (data: string, px: number) => `https://api.qrserver.com/v1/create-qr-code/?size=${px}x${px}&margin=1&data=${encodeURIComponent(data)}`;

export default function ClientAppPage() {
  return <SalonShell><ClientApp /></SalonShell>;
}

function ClientApp() {
  const { token } = useAuth();
  const { lang } = useLang();
  const vi = lang === 'vi';
  const L = (v: string, e: string) => (vi ? v : e);
  const [v, setV] = useState<View | null>(null);
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!token) return;
    apiFetch<View>('/client-app', { token }).then(setV).catch((e: Error) => setErr(e.message));
  }, [token]);

  const card: CSSProperties = { background: 'var(--c111827)', border: '1px solid var(--line)', borderRadius: 14, padding: 18, display: 'grid', gap: 12, color: 'var(--ce2e8f0)' };
  return (
    <div style={{ display: 'grid', gap: 16, maxWidth: 860 }}>
      <div>
        <h1 style={{ margin: 0, fontSize: 24 }}>{L('App đặt lịch cho khách', 'Client booking app')}</h1>
        <p style={{ margin: '6px 0 0', color: 'var(--c94a3b8)', fontSize: 15, lineHeight: 1.5 }}>
          {L('Khách quét mã, đăng nhập một lần, rồi lưu icon của tiệm vào màn hình điện thoại. Lần sau khách bấm icon là đặt lịch (dịch vụ và thợ lần trước đã chọn sẵn), xem điểm, thẻ quà và mã giảm giá. Không cần tải app từ App Store.',
            'Clients scan the code, sign in once and keep the salon icon on their phone. Next time they tap it to book (last service and tech already picked), see points, gift cards and codes. Nothing to download from an app store.')}
        </p>
      </div>
      {err && <div style={{ color: 'var(--ink-bad)' }}>{err}</div>}
      {v && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16 }}>
          <div style={{ ...card, justifyItems: 'center', textAlign: 'center' }} id="qr-card">
            <div style={{ fontSize: 18, fontWeight: 700 }}>{v.name}</div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qrImg(v.url, 440)} width={220} height={220} alt="QR" style={{ background: '#fff', padding: 8, borderRadius: 12 }} />
            <div style={{ fontSize: 16, fontWeight: 600 }}>{L('Quét để lưu tiệm vào điện thoại', 'Scan to keep us on your phone')}</div>
            <div style={{ fontSize: 14, color: 'var(--c94a3b8)' }}>{L('Đặt lịch nhanh · Xem điểm · Thẻ quà tặng', 'Book in seconds · Points · Gift cards')}</div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
              <a href={qrImg(v.url, 1000)} target="_blank" rel="noreferrer" style={btn}>{L('Mở ảnh QR để in', 'Open QR to print')}</a>
              <button type="button" style={btn} onClick={async () => { try { await navigator.clipboard.writeText(v.url); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* selectable below */ } }}>{copied ? L('Đã chép', 'Copied') : L('Chép link', 'Copy link')}</button>
            </div>
            <div style={{ fontSize: 12, color: 'var(--c64748b)', wordBreak: 'break-all', userSelect: 'all' }}>{v.url}</div>
          </div>
          <div style={card}>
            <div style={{ fontSize: 16, fontWeight: 700 }}>{L('Khách đã lưu tiệm vào điện thoại', 'Clients with the salon on their phone')}</div>
            <div style={{ display: 'flex', gap: 24 }}>
              <div><div style={{ fontSize: 32, fontWeight: 800 }}>{v.installs}</div><div style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{L('tổng cộng', 'in total')}</div></div>
              <div><div style={{ fontSize: 32, fontWeight: 800 }}>{v.last30}</div><div style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{L('30 ngày qua', 'last 30 days')}</div></div>
            </div>
            <div style={{ fontSize: 15, fontWeight: 600, marginTop: 4 }}>{L('Cách làm tại tiệm (khoảng 20 giây)', 'At the salon (about 20 seconds)')}</div>
            <ol style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 6, fontSize: 14, lineHeight: 1.5 }}>
              <li>{L('Đặt mã QR ở bàn làm móng và quầy tính tiền.', 'Put the QR at each station and the counter.')}</li>
              <li>{L('Lúc khách chờ khô móng hoặc tính tiền: mời khách quét mã, nhập số điện thoại và mã 6 số.', 'While nails dry or at checkout: the client scans, enters their phone and the 6-digit code.')}</li>
              <li>{L('Android: bấm "Lưu vào điện thoại". iPhone: bấm nút Chia sẻ → "Thêm vào MH chính" → Thêm.', 'Android: tap "Add to phone". iPhone: tap Share → "Add to Home Screen" → Add.')}</li>
              <li>{L('Mở icon vừa lưu một lần để hoàn tất. Từ đó khách không phải đăng nhập lại.', 'Open the new icon once to finish. The client stays signed in from then on.')}</li>
            </ol>
          </div>
        </div>
      )}
      {v?.neighbor && <NeighborSheet v={{ ...v.neighbor, name: v.name }} L={L} card={card} />}
    </div>
  );
}

/** rt728 — the sheet for the window: in the clients' language, with only what this salon has switched on. */
function NeighborSheet({ v, L, card }: { v: NonNullable<View['neighbor']> & { name: string }; L: (v: string, e: string) => string; card: CSSProperties }) {
  const cvi = v.ask === 'tick'; const T = (a: string, b: string) => (cvi ? a : b);
  const perks = neighborPerks({ ...v, worthCents: 0 }, () => '', cvi); const head = T('Bạn sống hoặc làm gần đây?', 'Live or work nearby?'); const call = T('Quét mã, đặt lịch và đăng ký thành viên khu vực', 'Scan to book and join as a neighbor');
  const print = () => {
    const esc = (x: string) => x.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));
    const w = window.open('', '_blank'); if (!w) return;
    w.document.write(`<!doctype html><html lang="${cvi ? 'vi' : 'en'}"><head><meta charset="utf-8"><title>${esc(v.name)}</title><style>@page{margin:14mm}body{font-family:'Be Vietnam Pro',system-ui,sans-serif;color:#1c2b3a;text-align:center;margin:0;padding:24px}h1{font-size:46px;line-height:1.15;font-weight:600;margin:18px 0 22px}p{font-size:22px;line-height:1.5;margin:6px 0}img{width:330px;height:330px;margin:26px auto 14px;display:block}b{font-weight:600}</style></head><body><p><b>${esc(v.name)}</b></p><h1>${esc(head)}</h1>${perks.map((x) => `<p>${esc(x)}</p>`).join('')}<img alt="QR" src="${qrImg(v.url, 900)}" onload="setTimeout(function(){window.print()},200)"><p><b>${esc(call)}</b></p></body></html>`);
    w.document.close();
  };
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16 }}>
      <div style={{ ...card, justifyItems: 'center', textAlign: 'center' }}>
        <div style={{ fontSize: 14, color: 'var(--c94a3b8)' }}>{v.name}</div>
        <div style={{ fontSize: 20, fontWeight: 600 }}>{head}</div>
        <div style={{ display: 'grid', gap: 4, fontSize: 14, lineHeight: 1.45 }}>{perks.map((x) => <span key={x}>{x}</span>)}</div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={qrImg(v.url, 440)} width={200} height={200} alt="QR" style={{ background: '#fff', padding: 8, borderRadius: 12 }} />
        <div style={{ fontSize: 14, fontWeight: 600 }}>{call}</div>
        <button type="button" style={btn} onClick={print}>{L('In tờ dán cửa', 'Print the window sheet')}</button>
      </div>
      <div style={{ ...card, alignContent: 'start' }}>
        <div style={{ fontSize: 16, fontWeight: 600 }}>{L('Khách khu vực', 'Neighbors')}</div>
        <div><div style={{ fontSize: 32, fontWeight: 600 }}>{v.count}</div><div style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{L('khách đã đăng ký', 'clients have joined')}</div></div>
        <div style={{ fontSize: 14, lineHeight: 1.5 }}>{L('Dán ở cửa kính và quầy. Có thể gửi thêm cho văn phòng, chung cư, cửa hàng bên cạnh. Lịch đặt từ mã này được ghi nguồn “neighbor”.', 'Put it on the window and at the counter, and share it with offices, apartments and shops next door. Bookings from this code are marked “neighbor”.')}</div>
      </div>
    </div>
  );
}

const btn: CSSProperties = { padding: '9px 14px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--c111827)', color: 'inherit', fontSize: 14, fontWeight: 600, textDecoration: 'none', cursor: 'pointer' };
