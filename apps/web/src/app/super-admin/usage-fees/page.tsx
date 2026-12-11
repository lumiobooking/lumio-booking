'use client';

/**
 * rt261 — PHÍ TỪNG TIỆM. Every salon's bill for one month, line by line:
 * plan fee, SMS (texts → parts → over × price), AI Hotline (minutes, add-on),
 * chatbot replies, total, how it pays and the invoice it got. Computed by the
 * same functions the month-end invoice uses, so this table, the salon's own
 * "Chi phí tháng này" and the bill agree. Super Admin only.
 */
import { Fragment, useCallback, useEffect, useMemo, useState, CSSProperties } from 'react';
import { useRouter } from 'next/navigation';
import MarketBadge from '../../../components/MarketBadge';
import { useAuth } from '../../../lib/auth';
import { apiFetch, liveRead } from '../../../lib/api';
import { uiLocale } from '../../../lib/datetime';

interface Row {
  tenantId: string; name: string; slug: string; market: string; plan: string | null; planCents: number; currency: string;
  status: string; exempt: boolean;
  sms: { texts: number; parts: number; included: number; over: number; centsPer: number; cents: number } | null;
  hotline: { minutes: number; included: number; over: number; centsPer: number; cents: number; addOnCents: number; freeUntil: string | null } | null;
  chat: { replies: number; included: number; over: number; centsPer: number; cents: number; planActive: boolean } | null;
  usageCents: number; totalCents: number; pays: string;
  invoice: { number: string; status: string; totalCents: number } | null;
  note: 'exempt' | 'error' | 'not_yet' | 'trial' | null;
}
interface Report { month: string; gatedUntil: string | null; rows: Row[]; totals: { usageCents: number; totalCents: number } }

const money = (c: number, cur = 'USD') => new Intl.NumberFormat(uiLocale(), { style: 'currency', currency: cur }).format((c || 0) / 100);
const num = (n: number) => new Intl.NumberFormat(uiLocale()).format(n || 0);
const thisMonth = () => new Date().toISOString().slice(0, 7);
const prevMonth = () => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); };

const NOTE: Record<string, { text: string; tone: string }> = {
  exempt: { text: 'Miễn phí (không tính)', tone: 'var(--c94a3b8)' },
  error: { text: 'Lỗi đọc số liệu', tone: 'var(--cf87171)' },
  not_yet: { text: 'Chưa tính tháng này', tone: 'var(--c4ade80)' },
  trial: { text: 'Đang dùng thử', tone: 'var(--cfbbf24)' },
};

/** rt264: one salon's overage gate this month (billing/usage-gate). */
interface GateRow {
  tenantId: string; currency?: string; exempt?: boolean; trial?: boolean; open?: boolean;
  balanceCents?: number; pendingCents?: number; remainingCents?: number; unpaidCents?: number; unpaid?: number;
  blocked?: { kind: 'sms' | 'minutes' | 'chat'; reason: string }[]; autoTopUp?: boolean; error?: string;
  /** rt397: kinds with no overage price in force — opening the salon would run them uncharged. */
  unpriced?: ('sms' | 'minutes')[];
  /** rt398: until when overage is open and the salon's agreement Super Admin wrote down. */
  opened?: { until: string | null; note: string | null; at: string | null } | null;
  /** rt399: the plan states no SMS number — nothing goes out until opened. */
  noPlanSms?: boolean;
}
const KIND: Record<string, string> = { sms: 'SMS', minutes: 'Hotline', chat: 'Chatbot' };
const REASON: Record<string, string> = { unpaid: 'còn hoá đơn chưa trả', no_credit: 'chưa nạp tiền', no_price: 'hết gói — chờ admin mở', no_plan: 'gói không ghi số SMS — chờ admin mở', trial: 'dùng thử', cap: 'giới hạn tiệm đặt' };

export default function UsageFeesPage() {
  const { token, user, ready } = useAuth();
  const router = useRouter();
  const [month, setMonth] = useState(thisMonth());
  const [data, setData] = useState<Report | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [onlyBilled, setOnlyBilled] = useState(true);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [gate, setGate] = useState<Record<string, GateRow>>({});
  const [onlyBlocked, setOnlyBlocked] = useState(false);
  const [credit, setCredit] = useState<Record<string, string>>({});
  // rt398: opening a salon's overage needs its agreement written down, and an end
  const [openNote, setOpenNote] = useState<Record<string, string>>({});
  const [openEver, setOpenEver] = useState<Record<string, boolean>>({});
  const [gateMsg, setGateMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!ready) return;
    if (!token) router.replace('/login');
    else if (user && user.role !== 'SUPER_ADMIN') router.replace('/');
  }, [ready, token, user, router]);

  const load = useCallback(async () => {
    if (!token) return;
    setBusy(true); setErr(null);
    try {
      const [rep, g] = await Promise.all([
        apiFetch<Report>(`/billing/admin/usage-fees?month=${month}`, { token }),
        // rt264: who is paused right now — the gate is about the current month only.
        month === thisMonth() ? apiFetch<{ rows: GateRow[] }>('/billing/admin/usage-gate', { token }).catch(() => ({ rows: [] as GateRow[] })) : Promise.resolve({ rows: [] as GateRow[] }),
      ]);
      setData(rep);
      setGate(Object.fromEntries(g.rows.map((x) => [x.tenantId, x])));
    }
    catch (e) { setErr(e instanceof Error ? e.message : 'Không tải được'); }
    finally { setBusy(false); }
  }, [token, month]);

  const gateAct = async (path: string, body: Record<string, unknown>, ok: string) => {
    if (!token) return;
    setGateMsg(null);
    try { await apiFetch(path, { method: 'POST', token, body }); setGateMsg(ok); liveRead(); await load(); }
    catch (e) { setGateMsg(e instanceof Error ? e.message : 'Không lưu được'); }
  };
  useEffect(() => { if (ready && token && user?.role === 'SUPER_ADMIN') load(); }, [ready, token, user, load]);

  const rows = useMemo(() => {
    const all = data?.rows ?? [];
    const t = q.trim().toLowerCase();
    return all
      .filter((r) => !t || r.name.toLowerCase().includes(t) || r.slug.toLowerCase().includes(t))
      .filter((r) => !onlyBlocked || (gate[r.tenantId]?.blocked?.length ?? 0) > 0)
      .filter((r) => onlyBlocked || !onlyBilled || r.usageCents > 0 || (r.sms?.over ?? 0) > 0 || (r.hotline?.over ?? 0) > 0 || (r.chat?.over ?? 0) > 0)
      .sort((a, b) => b.usageCents - a.usageCents || a.name.localeCompare(b.name));
  }, [data, q, onlyBilled, onlyBlocked, gate]);

  const csv = () => {
    const head = ['Tiệm', 'Gói', 'Trạng thái', 'Phí gói', 'SMS tin', 'SMS phần', 'SMS gồm sẵn', 'SMS vượt', 'Tiền SMS', 'Phút Hotline', 'Phút gồm sẵn', 'Phút vượt', 'Tiền phút', 'Phí Hotline add-on', 'Chatbot câu', 'Tiền chatbot', 'Phát sinh', 'Tổng', 'Trả bằng', 'Hoá đơn', 'Ghi chú'];
    const c = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = (data?.rows ?? []).map((r) => [
      r.name, r.plan ?? '', r.status, (r.planCents / 100).toFixed(2),
      r.sms?.texts ?? '', r.sms?.parts ?? '', r.sms?.included ?? '', r.sms?.over ?? '', ((r.sms?.cents ?? 0) / 100).toFixed(2),
      r.hotline?.minutes ?? '', r.hotline?.included ?? '', r.hotline?.over ?? '', ((r.hotline?.cents ?? 0) / 100).toFixed(2), ((r.hotline?.addOnCents ?? 0) / 100).toFixed(2),
      r.chat?.replies ?? '', ((r.chat?.cents ?? 0) / 100).toFixed(2), (r.usageCents / 100).toFixed(2), (r.totalCents / 100).toFixed(2),
      r.pays, r.invoice ? `${r.invoice.number} ${r.invoice.status}` : '', r.note ? NOTE[r.note]?.text ?? r.note : '',
    ].map(c).join(','));
    const blob = new Blob(['﻿' + [head.map(c).join(','), ...lines].join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `lumio-phi-tung-tiem-${month}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  if (!ready || !user || user.role !== 'SUPER_ADMIN') {
    return <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', color: 'var(--c94a3b8)' }}>Loading…</div>;
  }

  const billedCount = (data?.rows ?? []).filter((r) => r.usageCents > 0).length;

  return (
    <main style={{ maxWidth: 1180, margin: '0 auto', padding: '32px 24px', color: 'var(--ce2e8f0)' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}><h1 style={{ fontSize: 24, margin: 0 }}>Phí từng tiệm</h1><MarketBadge /></div>
          <p style={{ color: 'var(--c94a3b8)', margin: '4px 0 0', fontSize: 14, maxWidth: 720 }}>
            Phí gói + phát sinh (SMS, AI Hotline, chatbot) của mỗi tiệm trong tháng — tính bằng đúng công thức của hoá đơn cuối tháng, nên khớp với màn &quot;Chi phí tháng này&quot; của tiệm. Hoá đơn tạo tự động ngày 1–3 tháng sau.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button type="button" onClick={() => setMonth(prevMonth())} style={month === prevMonth() ? chipOn : chip}>Tháng trước</button>
          <button type="button" onClick={() => setMonth(thisMonth())} style={month === thisMonth() ? chipOn : chip}>Tháng này</button>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: 'var(--c94a3b8)' }}>
            Tháng <input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} style={inp} />
          </label>
          <button type="button" onClick={load} disabled={busy} style={chip}>{busy ? 'Đang tải…' : '↻ Làm mới'}</button>
          <button type="button" onClick={csv} disabled={!data} style={chip}>⬇ Xuất CSV</button>
        </div>
      </header>

      {err && <div style={{ padding: 10, borderRadius: 8, background: 'var(--wash-red, rgba(239,68,68,.1))', color: 'var(--cf87171)', marginBottom: 12 }}>{err}</div>}
      {data?.gatedUntil && (
        <div style={{ padding: '10px 14px', borderRadius: 10, border: '1px solid rgba(34,197,94,.4)', background: 'rgba(34,197,94,.08)', marginBottom: 12, fontSize: 14 }}>
          Tháng {data.month} <b>chưa tính phí phát sinh</b> — đơn giá áp dụng từ {data.gatedUntil}. Các số dưới đây là mức dùng; tiền phát sinh = $0.
        </div>
      )}

      {data && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))', gap: 12, marginBottom: 14 }}>
          <Stat label="Tổng phát sinh tháng này" value={money(data.totals.usageCents)} />
          <Stat label="Tổng phải thu (gói + phát sinh)" value={money(data.totals.totalCents)} />
          <Stat label="Tiệm có phát sinh" value={`${billedCount} / ${data.rows.length}`} />
          {month === thisMonth() && <Stat label="Đang bị chặn phát sinh" value={String(Object.values(gate).filter((x) => (x.blocked?.length ?? 0) > 0).length)} />}
        </div>
      )}

      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 10 }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm tiệm…" style={{ ...inp, minWidth: 220 }} />
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
          <input type="checkbox" checked={onlyBilled} onChange={(e) => setOnlyBilled(e.target.checked)} /> Chỉ tiệm có vượt mức
        </label>
        {month === thisMonth() && (
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
            <input type="checkbox" checked={onlyBlocked} onChange={(e) => setOnlyBlocked(e.target.checked)} /> Chỉ tiệm đang bị chặn
          </label>
        )}
        {gateMsg && <span style={{ fontSize: 13, color: 'var(--c4ade80)' }}>{gateMsg}</span>}
      </div>

      <div style={{ overflowX: 'auto', border: '1px solid var(--c1f2937)', borderRadius: 12 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, minWidth: 980 }}>
          <thead>
            <tr style={{ background: 'var(--c0f172a)', color: 'var(--c94a3b8)', textAlign: 'left' }}>
              <th style={th}>Tiệm</th><th style={th}>Gói</th>
              <th style={thR}>SMS (phần / gồm sẵn)</th><th style={thR}>Tiền SMS</th>
              <th style={thR}>Hotline (phút / gồm sẵn)</th><th style={thR}>Tiền Hotline</th>
              <th style={thR}>Chatbot</th><th style={thR}>Phát sinh</th><th style={th}>Chặn phát sinh</th><th style={thR}>Tổng tháng</th>
              <th style={th}>Trả bằng</th><th style={th}>Hoá đơn</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const cur = r.currency;
              const smsOver = (r.sms?.over ?? 0) > 0;
              const minOver = (r.hotline?.over ?? 0) > 0;
              const isOpen = open === r.tenantId;
              return (
                <Fragment key={r.tenantId}>
                  <tr onClick={() => setOpen(isOpen ? null : r.tenantId)} style={{ borderTop: '1px solid var(--c1f2937)', cursor: 'pointer', background: isOpen ? 'var(--c0f172a)' : undefined }}>
                    <td style={td}>
                      <div style={{ fontWeight: 600 }}>{r.name}</div>
                      <div style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{r.market}{r.note ? <> · <span style={{ color: NOTE[r.note]?.tone }}>{NOTE[r.note]?.text}</span></> : null}</div>
                    </td>
                    <td style={td}>{r.plan ?? '—'}<div style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{r.exempt ? 'miễn phí' : money(r.planCents, cur)}</div></td>
                    <td style={{ ...tdR, color: smsOver ? 'var(--cfbbf24)' : undefined }}>{r.sms ? `${num(r.sms.parts)} / ${r.sms.included ? num(r.sms.included) : '∞'}` : '—'}</td>
                    <td style={tdR}>{r.sms?.cents ? money(r.sms.cents, cur) : '—'}</td>
                    <td style={{ ...tdR, color: minOver ? 'var(--cfbbf24)' : undefined }}>{r.hotline && (r.hotline.minutes || r.hotline.addOnCents || r.hotline.included) ? `${num(r.hotline.minutes)} / ${r.hotline.included ? num(r.hotline.included) : '∞'}` : '—'}</td>
                    <td style={tdR}>{r.hotline && (r.hotline.cents + r.hotline.addOnCents) ? money(r.hotline.cents + r.hotline.addOnCents, cur) : '—'}</td>
                    <td style={tdR}>{r.chat?.cents ? money(r.chat.cents, cur) : r.chat && r.chat.replies ? `${num(r.chat.replies)} câu` : '—'}</td>
                    <td style={{ ...tdR, fontWeight: 700 }}>{r.usageCents ? money(r.usageCents, cur) : '$0'}</td>
                    <td style={td}>{gateCell(gate[r.tenantId], cur)}</td>
                    <td style={{ ...tdR, fontWeight: 700 }}>{money(r.totalCents, cur)}</td>
                    <td style={td}>{r.pays === 'none' ? <span style={{ color: 'var(--cf87171)' }}>chưa có</span> : r.pays}</td>
                    <td style={td}>{r.invoice ? `${r.invoice.number} · ${r.invoice.status}` : '—'}</td>
                  </tr>
                  {isOpen && (
                    <tr style={{ background: 'var(--c0f172a)' }}>
                      <td colSpan={12} style={{ padding: '6px 14px 14px' }}>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))', gap: 12, fontSize: 13 }}>
                          <Box title="Phí gói">{r.exempt ? 'Tiệm miễn phí — không tính gói và phát sinh.' : `${r.plan ?? '—'}: ${money(r.planCents, cur)}/tháng`}</Box>
                          <Box title="SMS">{r.sms ? <>
                            Đã gửi {num(r.sms.texts)} tin = <b>{num(r.sms.parts)} phần</b><br />
                            Gói có sẵn {r.sms.included ? num(r.sms.included) : 'không giới hạn'} phần<br />
                            Vượt {num(r.sms.over)} × {money(r.sms.centsPer, cur)} = <b>{money(r.sms.cents, cur)}</b>
                          </> : '—'}</Box>
                          <Box title="AI Hotline">{r.hotline ? <>
                            Đã dùng {num(r.hotline.minutes)} phút · gồm sẵn {r.hotline.included ? num(r.hotline.included) : 'không giới hạn'}<br />
                            Vượt {num(r.hotline.over)} × {money(r.hotline.centsPer, cur)} = <b>{money(r.hotline.cents, cur)}</b><br />
                            Phí add-on: <b>{money(r.hotline.addOnCents, cur)}</b>{r.hotline.freeUntil ? <> · miễn phí tới {r.hotline.freeUntil}</> : null}
                          </> : '—'}</Box>
                          {gate[r.tenantId] && !gate[r.tenantId].error && (() => {
                            const gr = gate[r.tenantId];
                            return (
                              <Box title="Chặn phát sinh (tháng này)">
                                {gr.trial ? 'Dùng thử — dừng ở mức gói.' : <>
                                  {gr.exempt && <div style={{ fontWeight: 600 }}>Tiệm miễn phí: hết gói vẫn dừng như mọi tiệm. Mở thì phần vượt chạy mà không tính tiền.</div>}
                                  {gr.noPlanSms && <div style={{ color: 'var(--ink-warn)', fontWeight: 600 }}>Gói của tiệm không ghi số SMS: SMS dừng cho tới khi mở. Mở lúc này thì SMS chạy không giới hạn và không tính tiền — nên điền số SMS cho gói trước.</div>}
                                  Tiền nạp còn <b>{money(gr.balanceCents ?? 0, cur)}</b> · đã dùng {money(gr.pendingCents ?? 0, cur)} · còn <b>{money(gr.remainingCents ?? 0, cur)}</b><br />
                                  {gr.unpaid ? <>Hoá đơn chưa trả: <b style={{ color: 'var(--cf87171)' }}>{gr.unpaid} ({money(gr.unpaidCents ?? 0, cur)})</b> — xác nhận ở trang Invoices<br /></> : null}
                                  {gr.open ? 'Đang cho phép vượt không cần nạp (thu cuối tháng).' : 'Vượt gói chỉ chạy khi có tiền nạp.'}{gr.autoTopUp ? ' · tiệm bật tự nạp' : ''}
                                  {(gr.unpriced?.length ?? 0) > 0 && (
                                    <div style={{ marginTop: 6, color: 'var(--ink-warn)', fontWeight: 600 }}>
                                      Chưa có giá phần vượt cho {gr.unpriced!.map((k) => KIND[k]).join(', ')}: hết gói là dừng. Nếu bấm "Cho vượt" lúc này, phần vượt sẽ chạy mà không tính được tiền — đặt giá ở mục Giá phát sinh trước.
                                    </div>
                                  )}
                                  <div onClick={(e) => e.stopPropagation()} style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8, alignItems: 'center' }}>
                                    <input value={credit[r.tenantId] ?? ''} onChange={(e) => setCredit({ ...credit, [r.tenantId]: e.target.value })} placeholder="$ đã nhận" inputMode="decimal" style={{ ...inp, width: 90 }} />
                                    <button type="button" style={chip} onClick={() => {
                                      const cents = Math.round(Number(String(credit[r.tenantId] ?? '').replace(/[^0-9.]/g, '')) * 100);
                                      if (!cents) return;
                                      void gateAct('/admin/invoices/credit', { tenantId: r.tenantId, amountCents: cents, method: 'wire' }, `✓ Đã ghi nhận ${money(cents, cur)} cho ${r.name} — phần vượt mở lại.`);
                                    }}>Xác nhận đã nhận tiền</button>
                                    {gr.open && (
                                      <button type="button" style={chip} onClick={() => gateAct('/billing/admin/usage-gate', { tenantId: r.tenantId, mode: 'prepaid' }, '✓ Đã bật lại chặn khi chưa thanh toán.')}>Bật lại chặn</button>
                                    )}
                                  </div>
                                  {gr.open ? (
                                    <div style={{ marginTop: 6, fontSize: 13 }}>
                                      Mở {gr.opened?.until ? <>tới hết tháng <b>{gr.opened.until}</b></> : <b>không thời hạn</b>}
                                      {gr.opened?.note ? <> · Tiệm đồng ý: “{gr.opened.note}”</> : <> · <span style={{ color: 'var(--ink-warn)' }}>chưa ghi tiệm đồng ý thế nào</span></>}
                                    </div>
                                  ) : (
                                    <div onClick={(e) => e.stopPropagation()} style={{ marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                                      <input id={`open-note-${r.tenantId}`} value={openNote[r.tenantId] ?? ''} onChange={(e) => setOpenNote({ ...openNote, [r.tenantId]: e.target.value })}
                                        placeholder="Tiệm đồng ý trả phí vượt qua đâu, ngày nào (vd: chị Hạnh nhắn Zalo 11/12)" maxLength={300} style={{ ...inp, flex: '1 1 260px', minWidth: 0 }} />
                                      <label style={{ fontSize: 13, display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                                        <input type="checkbox" checked={!!openEver[r.tenantId]} onChange={(e) => setOpenEver({ ...openEver, [r.tenantId]: e.target.checked })} /> không thời hạn
                                      </label>
                                      <button type="button" style={{ ...chip, opacity: (openNote[r.tenantId] ?? '').trim().length >= 8 ? 1 : 0.5 }} disabled={(openNote[r.tenantId] ?? '').trim().length < 8}
                                        onClick={() => gateAct('/billing/admin/usage-gate', { tenantId: r.tenantId, mode: 'open', note: (openNote[r.tenantId] ?? '').trim(), ...(openEver[r.tenantId] ? { until: 'none' } : {}) },
                                          openEver[r.tenantId] ? '✓ Đã cho tiệm dùng vượt, thu cuối tháng (không thời hạn).' : '✓ Đã cho tiệm dùng vượt tới hết tháng này, thu cuối tháng.')}>
                                        Cho vượt, thu cuối tháng
                                      </button>
                                    </div>
                                  )}
                                </>}
                              </Box>
                            );
                          })()}
                          <Box title="Chatbot AI">{r.chat ? <>
                            {num(r.chat.replies)} câu AI trả lời · {r.chat.planActive ? `gồm sẵn ${num(r.chat.included)}` : 'chưa bật gói chatbot (không tính)'}<br />
                            Vượt {num(r.chat.over)} × {money(r.chat.centsPer, cur)} = <b>{money(r.chat.cents, cur)}</b>
                          </> : '—'}</Box>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
            {!rows.length && (
              <tr><td colSpan={12} style={{ padding: 20, textAlign: 'center', color: 'var(--c94a3b8)' }}>{busy ? 'Đang tải…' : onlyBilled ? 'Không tiệm nào vượt mức trong tháng này.' : 'Không có tiệm.'}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </main>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ border: '1px solid var(--c1f2937)', borderRadius: 12, padding: '12px 14px', background: 'var(--c111827)' }}>
      <div style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 800, marginTop: 2 }}>{value}</div>
    </div>
  );
}

function Box({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ border: '1px solid var(--c1f2937)', borderRadius: 10, padding: '10px 12px', lineHeight: 1.6 }}>
      <div style={{ fontWeight: 700, marginBottom: 4 }}>{title}</div>
      <div style={{ color: 'var(--ccbd5e1)' }}>{children}</div>
    </div>
  );
}

const th: CSSProperties = { padding: '10px 10px', fontWeight: 600, whiteSpace: 'nowrap' };
const thR: CSSProperties = { ...th, textAlign: 'right' };
const td: CSSProperties = { padding: '9px 10px', verticalAlign: 'top' };
const tdR: CSSProperties = { ...td, textAlign: 'right', whiteSpace: 'nowrap' };
const inp: CSSProperties = { padding: '7px 10px', borderRadius: 8, border: '1px solid var(--c334155)', background: 'var(--c0f172a)', color: 'var(--ce2e8f0)', fontSize: 13 };
const chip: CSSProperties = { padding: '7px 12px', borderRadius: 8, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--ce2e8f0)', fontSize: 13, cursor: 'pointer' };
const chipOn: CSSProperties = { ...chip, border: '1px solid #6366f1', background: 'var(--c312e81)', color: 'var(--cc7d2fe)' };

/** rt264: the "paused?" cell — red when one more unit over the plan would be refused. */
function gateCell(g: GateRow | undefined, cur: string) {
  if (!g) return <span style={{ color: 'var(--c94a3b8)' }}>—</span>;
  if (g.error) return <span style={{ color: 'var(--c94a3b8)' }}>?</span>;
  if (g.blocked?.length) {
    return (
      <span style={{ color: 'var(--cf87171)', fontWeight: 600 }} title={g.blocked.map((b) => `${KIND[b.kind]}: ${REASON[b.reason] ?? b.reason}`).join(' · ')}>
        ⏸ {g.blocked.map((b) => KIND[b.kind]).join(', ')}<div style={{ fontSize: 12, fontWeight: 400 }}>{REASON[g.blocked[0].reason] ?? g.blocked[0].reason}</div>
      </span>
    );
  }
  if (g.exempt) return <span style={{ color: 'var(--c94a3b8)' }}>miễn phí</span>;
  if (g.open) return <span style={{ color: 'var(--cfbbf24)' }}>cho vượt</span>;
  return <span style={{ color: 'var(--c4ade80)' }}>✓ {g.balanceCents ? `nạp còn ${money(g.remainingCents ?? 0, cur)}` : 'trong gói'}</span>;
}
