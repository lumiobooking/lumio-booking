'use client';

/**
 * rt421 — "ĐÁNH GIÁ & KẾ HOẠCH CHO KHÁCH": the team's side.
 *
 * 1 the expert writes rough notes → 2 AI rewrites and arranges them (it may
 * not add a finding: each verdict shows the expert's own words it rests on)
 * → 3 the expert edits → 4 publish to the client's plan link.
 */
import { type CSSProperties, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '../../lib/auth';
import { apiFetch } from '../../lib/api';
import { useIsMobile } from '../../lib/responsive';
import { type EvalData, EvalView, LEVEL, PLAN, PREP, type PriceRow } from './EvalView';

interface View { notes: string; draft: EvalData | null; published: EvalData | null; publishedAt: string | null; publishedBy: string | null; prices: PriceRow[]; priceNote: string; canChange: boolean; salon: string; menu: { name: string; price: number }[]; currency: string; problems: string[]; changed: boolean; dropped?: number }

const INK = '#1c2333', SOFT = '#5d667a', MUTE = '#6c7588', LINE = '#dfe3ea';
const panel: CSSProperties = { background: '#fff', border: `1px solid ${LINE}`, borderRadius: 6, minWidth: 0 };
const ph: CSSProperties = { padding: '11px 16px', borderBottom: '1px solid #e9ecf1', fontSize: 13, fontWeight: 600, display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center', flexWrap: 'wrap' };
const lab: CSSProperties = { fontSize: 11, fontWeight: 600, color: MUTE, textTransform: 'uppercase', letterSpacing: 0.5 };
const pri: CSSProperties = { minHeight: 38, padding: '0 16px', borderRadius: 6, border: `1px solid ${INK}`, background: INK, color: '#fff', fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' };
const sec: CSSProperties = { minHeight: 38, padding: '0 14px', borderRadius: 6, border: '1px solid #c9cfda', background: '#fff', color: INK, fontSize: 14, fontWeight: 500, cursor: 'pointer', fontFamily: 'inherit' };
const lnk: CSSProperties = { background: 'none', border: 0, padding: 0, color: '#2f3fb8', fontSize: 13, textDecoration: 'underline', textUnderlineOffset: 2, cursor: 'pointer', minHeight: 32, fontFamily: 'inherit' };
const inp: CSSProperties = { display: 'block', width: '100%', boxSizing: 'border-box', minHeight: 36, padding: '6px 9px', border: '1px solid #c9cfda', borderRadius: 6, fontSize: 14, fontFamily: 'inherit', color: INK, background: '#fff', lineHeight: 1.45 };
const EMPTY: EvalData = { summary: '', channels: [], problems: [], plan: [], prepare: [] };

export function ClientEval({ onChange }: { /** rt456: the report around it re-reads after a publish */ onChange?: () => void } = {}) {
  const { token } = useAuth();
  const phone = useIsMobile();
  const [v, setV] = useState<View | null>(null);
  const [notes, setNotes] = useState('');
  const [d, setD] = useState<EvalData>(EMPTY);
  const [prices, setPrices] = useState<PriceRow[]>([]);
  const [priceNote, setPriceNote] = useState('');
  const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const take = useCallback((x: View) => { setV(x); setNotes(x.notes); setD(x.draft ?? EMPTY); setPrices(x.prices); setPriceNote(x.priceNote); setDirty(false); }, []);
  useEffect(() => { if (token) apiFetch<View>('/ai-office/client-eval', { token, quiet: true } as never).then(take).catch((e) => setMsg({ ok: false, text: e instanceof Error ? e.message : 'Không tải được.' })); }, [token, take]);

  const post = async (key: string, path: string, body: unknown, done?: string) => {
    setBusy(key); setMsg(null);
    try { const x = await apiFetch<View>(`/ai-office/client-eval${path}`, { token, method: 'POST', body: body ?? {} }); take(x); if (done) setMsg({ ok: true, text: done }); if (path === '/publish' || path === '/unpublish') onChange?.(); return x; }
    catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'Có lỗi, thử lại.' }); return null; }
    finally { setBusy(null); }
  };
  const edit = (patch: Partial<EvalData>) => { setD({ ...d, ...patch }); setDirty(true); };
  const save = () => post('save', '/draft', { draft: d, prices, priceNote }, 'Đã lưu bản nháp.');
  const publish = async () => { const saved = dirty ? await post('pub', '/draft', { draft: d, prices, priceNote }) : v; if (saved) await post('pub', '/publish', {}, 'Đã gửi lên link của khách.'); };

  if (!v) return <div style={{ ...panel, padding: 20, color: INK }}>{msg?.text ?? 'Đang tải…'}</div>;
  const can = v.canChange;
  const wrap: CSSProperties = { background: '#f6f7f9', color: INK, borderRadius: 8, padding: phone ? '16px max(12px, env(safe-area-inset-right, 0px)) 20px max(12px, env(safe-area-inset-left, 0px))' : 24, display: 'grid', gap: 16, minWidth: 0, fontSize: 14 };
  const step = (n: number, text: string, on: boolean) => <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, color: on ? INK : SOFT, fontWeight: on ? 600 : 400, whiteSpace: 'nowrap' }}><span style={{ width: 24, height: 24, borderRadius: 4, border: `1px solid ${on ? INK : '#c9cfda'}`, background: on ? INK : '#fff', color: on ? '#fff' : INK, display: 'grid', placeItems: 'center', fontSize: 12, fontWeight: 600 }}>{n}</span>{text}</div>;
  const has = !!(d.summary || d.channels.length || d.plan.length);
  const sel = <K extends string>(value: K, map: Record<K, [string, string, string]>, on: (k: K) => void, label: string) => <select aria-label={label} value={value} disabled={!can} onChange={(e) => on(e.target.value as K)} style={{ ...inp, width: 'auto', minWidth: 110 }}>{(Object.keys(map) as K[]).map((k) => <option key={k} value={k}>{map[k][0]}</option>)}</select>;
  const del = (on: () => void) => can && <button type="button" style={{ ...lnk, color: '#b3261e' }} onClick={on}>Bỏ</button>;
  const rowBox: CSSProperties = { padding: '10px 16px', borderTop: '1px solid #eef0f4', display: 'grid', gap: 6 };
  const two: CSSProperties = { display: 'grid', gridTemplateColumns: phone ? 'minmax(0,1fr)' : 'minmax(0,1fr) minmax(0,1fr)', gap: 6 };

  return (
    <div style={wrap}>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ marginRight: 'auto', minWidth: 0 }}>
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700, letterSpacing: -0.1 }}>Đánh giá & kế hoạch cho khách</h1>
          <div style={{ fontSize: 13, color: SOFT, lineHeight: 1.5 }}>{v.salon} · {v.published ? `đang hiện trong link của khách${v.publishedAt ? `, gửi ${new Date(v.publishedAt).toLocaleDateString('vi-VN')}` : ''}${v.changed || dirty ? ' · bản nháp có thay đổi chưa gửi' : ''}` : 'chưa gửi cho khách'}</div>
        </div>
        <Link href="/salon/office/report" style={{ ...sec, display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>Báo cáo & Lộ trình</Link>
        {has && <button type="button" style={sec} onClick={() => setPreview(!preview)}>{preview ? 'Quay lại sửa' : 'Xem như khách'}</button>}
        {can && has && <button type="button" style={pri} disabled={!!busy} onClick={() => void publish()}>{busy === 'pub' ? 'Đang gửi…' : v.published ? 'Gửi bản mới lên link khách' : 'Gửi lên link khách'}</button>}
      </div>
      <div style={{ display: 'flex', gap: 22, padding: '10px 0', borderTop: `1px solid ${LINE}`, borderBottom: `1px solid ${LINE}`, overflowX: 'auto' }}>
        {step(1, 'Chuyên viên ghi nhận xét', true)}{step(2, 'AI viết lại và sắp bố cục', has)}{step(3, 'Chuyên viên sửa và duyệt', has)}{step(4, 'Khách xem trong link', !!v.published)}
      </div>
      {msg && <div role="status" style={{ ...panel, padding: '10px 14px', borderColor: msg.ok ? '#a7dcc0' : '#f1b9b4', background: msg.ok ? '#f1faf5' : '#fdf3f2', color: msg.ok ? '#135c33' : '#8c1d17' }}>{msg.text}</div>}
      {v.problems.length > 0 && !dirty && <div style={{ ...panel, padding: '10px 14px', borderColor: '#f0d9a8', background: '#fffaf0', color: '#6b4e12', lineHeight: 1.5 }}>Chưa gửi được cho khách: {v.problems.join('; ')}. Bản đánh giá nói việc sẽ làm, không hứa kết quả.</div>}

      {preview ? (
        <div style={{ border: `1px dashed #c9cfda`, borderRadius: 6, padding: phone ? 10 : 16 }}>
          <div style={{ ...lab, marginBottom: 10 }}>Khách sẽ thấy như sau</div>
          <EvalView data={d} prices={prices} priceNote={priceNote} updatedAt={v.publishedAt} currency={v.currency} vi phone={phone} />
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: phone ? 'minmax(0,1fr)' : '400px minmax(0,1fr)', gap: phone ? 16 : 24, alignItems: 'start' }}>
          <div style={{ display: 'grid', gap: 14, minWidth: 0 }}>
            <div style={{ ...panel, padding: '14px 16px' }}>
              <div style={{ ...lab, marginBottom: 8 }}>Nhận xét của chuyên viên (ghi tự nhiên)</div>
              <textarea value={notes} disabled={!can} maxLength={4000} rows={11} onChange={(e) => setNotes(e.target.value)} placeholder="vd. Map của tiệm khá ổn. Cần tập trung TikTok và Facebook. Chưa có website để Google và AI đọc dữ liệu. Giá đang ở đâu so với mặt bằng quanh khu vực…" style={{ ...inp, minHeight: 220, resize: 'vertical' }} />
              {can && <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginTop: 12 }}>
                <button type="button" style={pri} disabled={!!busy || notes.trim().length < 40} onClick={() => void post('ai', '/rewrite', { notes }).then((x) => { if (x) setMsg({ ok: true, text: x.dropped ? `AI đã viết lại. ${x.dropped} ý AI tự thêm (không có trong nhận xét) đã bị bỏ.` : 'AI đã viết lại. Anh/chị xem và sửa ở bên phải.' }); })}>{busy === 'ai' ? 'AI đang viết (khoảng 30 giây)…' : has ? 'AI viết lại từ đầu' : 'AI viết lại cho khách'}</button>
                <button type="button" style={lnk} disabled={!!busy} onClick={() => void post('notes', '/notes', { notes }, 'Đã lưu nhận xét.')}>Chỉ lưu nhận xét</button>
              </div>}
              <div style={{ fontSize: 12, color: MUTE, marginTop: 8, lineHeight: 1.5 }}>AI chỉ sắp xếp và viết lại ý của chuyên viên. Nhận định nào không có trong nhận xét sẽ bị bỏ.{has ? ' Bấm viết lại từ đầu sẽ thay bản nháp bên phải.' : ''}</div>
            </div>
            <div style={{ ...panel, overflow: 'hidden' }}>
              <div style={ph}><span>Giá của tiệm so với khu vực</span>{can && <button type="button" style={lnk} onClick={() => { setPrices([...prices, { service: v.menu[prices.length]?.name ?? '', ours: v.menu[prices.length]?.price ?? 0, low: 0, high: 0, salons: 0 }]); setDirty(true); }}>Thêm dịch vụ</button>}</div>
              {prices.map((p, i) => {
                const set = (patch: Partial<PriceRow>) => { setPrices(prices.map((x, j) => (j === i ? { ...x, ...patch } : x))); setDirty(true); };
                const num = (k: 'ours' | 'low' | 'high' | 'salons', label: string) => <label style={{ ...lab, fontSize: 10 }}>{label}<input inputMode="decimal" value={p[k] || ''} disabled={!can} onChange={(e) => set({ [k]: Number(e.target.value.replace(/[^\d.]/g, '')) || 0 } as Partial<PriceRow>)} style={{ ...inp, marginTop: 3, textTransform: 'none', letterSpacing: 0, fontWeight: 400 }} /></label>;
                return (
                  <div key={i} style={rowBox}>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input aria-label="Dịch vụ" list="lm-menu" value={p.service} disabled={!can} placeholder="Tên dịch vụ" onChange={(e) => { const m = v.menu.find((x) => x.name === e.target.value); set({ service: e.target.value, ...(m ? { ours: m.price } : {}) }); }} style={inp} />{del(() => { setPrices(prices.filter((_, j) => j !== i)); setDirty(true); })}</div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0,1fr))', gap: 6 }}>{num('ours', 'Giá tiệm')}{num('low', 'Khu vực từ')}{num('high', 'đến')}{num('salons', 'Số tiệm')}</div>
                  </div>);
              })}
              <datalist id="lm-menu">{v.menu.map((m) => <option key={m.name} value={m.name} />)}</datalist>
              <div style={{ padding: '10px 16px', borderTop: prices.length ? '1px solid #eef0f4' : 0, fontSize: 12, color: MUTE, lineHeight: 1.5 }}>Giá tiệm lấy từ bảng giá trong Lumio khi chọn dịch vụ. Giá khu vực do chuyên viên khảo sát rồi nhập; Lumio không tự đoán giá của tiệm khác.
                {prices.length > 0 && <input aria-label="Ghi chú về khảo sát giá" value={priceNote} disabled={!can} maxLength={240} placeholder="Ghi chú, vd. 8 tiệm trong bán kính 5 dặm, khảo sát 12/2026" onChange={(e) => { setPriceNote(e.target.value); setDirty(true); }} style={{ ...inp, marginTop: 8 }} />}
              </div>
            </div>
          </div>

          <div style={{ display: 'grid', gap: 14, minWidth: 0 }}>
            {!has && <div style={{ ...panel, padding: '18px 16px', color: SOFT, lineHeight: 1.6 }}>Chưa có bản đánh giá. Ghi nhận xét ở bên trái rồi bấm “AI viết lại cho khách”, hoặc tự điền từng mục bên dưới.</div>}
            {!!d.asks?.length && <div style={{ ...panel, padding: '10px 14px', borderColor: '#f0d9a8', background: '#fffaf0', color: '#6b4e12', lineHeight: 1.55 }}><b style={{ fontWeight: 600 }}>AI cần chuyên viên bổ sung:</b><ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{d.asks.map((a) => <li key={a}>{a}</li>)}</ul><div style={{ fontSize: 12, marginTop: 4 }}>Bổ sung vào ô nhận xét rồi bấm viết lại, hoặc sửa thẳng bên dưới. Khách không thấy phần này.</div></div>}
            <div style={{ ...panel, padding: '14px 16px' }}>
              <div style={{ ...lab, marginBottom: 6 }}>Nhận định chung</div>
              <textarea value={d.summary} disabled={!can} maxLength={700} rows={4} onChange={(e) => edit({ summary: e.target.value })} style={{ ...inp, minHeight: 96, resize: 'vertical', fontSize: 15, lineHeight: 1.55 }} />
            </div>
            <div style={{ ...panel, overflow: 'hidden' }}>
              <div style={ph}><span>Hiện trạng từng kênh</span>{can && <button type="button" style={lnk} onClick={() => edit({ channels: [...d.channels, { name: '', level: 'push', note: '', action: '' }] })}>Thêm kênh</button>}</div>
              {d.channels.map((c, i) => {
                const set = (patch: Partial<EvalData['channels'][number]>) => edit({ channels: d.channels.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
                return (
                  <div key={i} style={{ ...rowBox, borderTop: i ? '1px solid #eef0f4' : 0 }}>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input aria-label="Kênh" value={c.name} disabled={!can} placeholder="Kênh" maxLength={40} onChange={(e) => set({ name: e.target.value })} style={{ ...inp, fontWeight: 600 }} />{sel(c.level, LEVEL, (k) => set({ level: k }), 'Đánh giá')}{del(() => edit({ channels: d.channels.filter((_, j) => j !== i) }))}</div>
                    <div style={two}><input aria-label="Nhận xét" value={c.note} disabled={!can} placeholder="Nhận xét" maxLength={240} onChange={(e) => set({ note: e.target.value })} style={inp} /><input aria-label="Việc sẽ làm" value={c.action} disabled={!can} placeholder="Việc sẽ làm" maxLength={200} onChange={(e) => set({ action: e.target.value })} style={inp} /></div>
                    {c.source && <div style={{ fontSize: 12, color: MUTE }}>Theo câu của chuyên viên: “{c.source}”</div>}
                  </div>);
              })}
              {!d.channels.length && <div style={{ padding: '12px 16px', color: MUTE, fontSize: 13 }}>Chưa có kênh nào.</div>}
            </div>
            <div style={{ ...panel, overflow: 'hidden' }}>
              <div style={ph}><span>Vấn đề chính của tiệm</span>{can && <button type="button" style={lnk} onClick={() => edit({ problems: [...d.problems, { title: '', detail: '' }] })}>Thêm vấn đề</button>}</div>
              {d.problems.map((p, i) => {
                const set = (patch: Partial<EvalData['problems'][number]>) => edit({ problems: d.problems.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
                return (
                  <div key={i} style={{ ...rowBox, borderTop: i ? '1px solid #eef0f4' : 0 }}>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input aria-label="Vấn đề" value={p.title} disabled={!can} placeholder="Vấn đề (một câu)" maxLength={120} onChange={(e) => set({ title: e.target.value })} style={{ ...inp, fontWeight: 600 }} />{del(() => edit({ problems: d.problems.filter((_, j) => j !== i) }))}</div>
                    <input aria-label="Ảnh hưởng" value={p.detail} disabled={!can} placeholder="Ảnh hưởng tới tiệm" maxLength={320} onChange={(e) => set({ detail: e.target.value })} style={inp} />
                    {p.source && <div style={{ fontSize: 12, color: MUTE }}>Theo câu của chuyên viên: “{p.source}”</div>}
                  </div>);
              })}
              {!d.problems.length && <div style={{ padding: '12px 16px', color: MUTE, fontSize: 13 }}>Chưa có vấn đề nào.</div>}
            </div>
            <div style={{ ...panel, overflow: 'hidden' }}>
              <div style={ph}><span>Kế hoạch triển khai</span>{can && <button type="button" style={lnk} onClick={() => edit({ plan: [...d.plan, { when: '', task: '', effect: '', status: 'next' }] })}>Thêm việc</button>}</div>
              {d.plan.map((p, i) => {
                const set = (patch: Partial<EvalData['plan'][number]>) => edit({ plan: d.plan.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
                return (
                  <div key={i} style={{ ...rowBox, borderTop: i ? '1px solid #eef0f4' : 0 }}>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input aria-label="Thời gian" value={p.when} disabled={!can} placeholder="Tuần 1" maxLength={30} onChange={(e) => set({ when: e.target.value })} style={{ ...inp, width: 110, flex: 'none' }} /><input aria-label="Việc" value={p.task} disabled={!can} placeholder="Việc" maxLength={160} onChange={(e) => set({ task: e.target.value })} style={{ ...inp, fontWeight: 600 }} />{sel(p.status, PLAN, (k) => set({ status: k }), 'Trạng thái')}{del(() => edit({ plan: d.plan.filter((_, j) => j !== i) }))}</div>
                    <input aria-label="Tác dụng" value={p.effect} disabled={!can} placeholder="Tác dụng với tiệm" maxLength={200} onChange={(e) => set({ effect: e.target.value })} style={inp} />
                  </div>);
              })}
              {!d.plan.length && <div style={{ padding: '12px 16px', color: MUTE, fontSize: 13 }}>Chưa có việc nào.</div>}
            </div>
            <div style={{ ...panel, overflow: 'hidden' }}>
              <div style={ph}><span>Tiệm cần chuẩn bị</span>{can && <button type="button" style={lnk} onClick={() => edit({ prepare: [...d.prepare, { item: '', purpose: '', status: 'missing' }] })}>Thêm mục</button>}</div>
              {d.prepare.map((p, i) => {
                const set = (patch: Partial<EvalData['prepare'][number]>) => edit({ prepare: d.prepare.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
                return (
                  <div key={i} style={{ ...rowBox, borderTop: i ? '1px solid #eef0f4' : 0 }}>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input aria-label="Cần chuẩn bị" value={p.item} disabled={!can} placeholder="Cần chuẩn bị" maxLength={120} onChange={(e) => set({ item: e.target.value })} style={{ ...inp, fontWeight: 600 }} />{sel(p.status, PREP, (k) => set({ status: k }), 'Tình trạng')}{del(() => edit({ prepare: d.prepare.filter((_, j) => j !== i) }))}</div>
                    <input aria-label="Để làm gì" value={p.purpose} disabled={!can} placeholder="Để làm gì" maxLength={200} onChange={(e) => set({ purpose: e.target.value })} style={inp} />
                  </div>);
              })}
              {!d.prepare.length && <div style={{ padding: '12px 16px', color: MUTE, fontSize: 13 }}>Chưa có mục nào.</div>}
            </div>
            {can && <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <button type="button" style={sec} disabled={!!busy || !dirty} onClick={() => void save()}>{busy === 'save' ? 'Đang lưu…' : dirty ? 'Lưu bản nháp' : 'Đã lưu'}</button>
              {v.published && <button type="button" style={{ ...lnk, color: '#b3261e' }} disabled={!!busy} onClick={() => void post('unpub', '/unpublish', {}, 'Đã gỡ khỏi link của khách.')}>Gỡ khỏi link khách</button>}
              <span style={{ fontSize: 12, color: MUTE }}>Khách chỉ thấy bản đã bấm “Gửi lên link khách”. Sau khi gửi, khách mở link duyệt bài (nút “Link gửi khách duyệt” ở trang Bài đăng) sẽ thấy tab “Đánh giá & kế hoạch” đứng đầu.</span>
            </div>}
          </div>
        </div>
      )}
    </div>
  );
}
