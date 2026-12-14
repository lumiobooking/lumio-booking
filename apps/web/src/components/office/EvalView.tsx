'use client';

/**
 * rt421 — the assessment and plan as the client reads it. One component for
 * the client's link and for the team's preview, so what is approved is what
 * is shown.
 */
import { type CSSProperties } from 'react';

export type Level = 'good' | 'push' | 'missing' | 'review';
export interface EvalData {
  summary: string;
  channels: { name: string; level: Level; note: string; action: string; source?: string }[];
  problems: { title: string; detail: string; source?: string }[];
  plan: { when: string; task: string; effect: string; status: 'done' | 'doing' | 'next' }[];
  prepare: { item: string; purpose: string; status: 'have' | 'sending' | 'missing' }[];
  asks?: string[];
}
export interface PriceRow { service: string; ours: number; low: number; high: number; salons: number }

const INK = '#1c2333', SOFT = '#5d667a', MUTE = '#6c7588', LINE = '#dfe3ea';
const panel: CSSProperties = { background: '#fff', border: `1px solid ${LINE}`, borderRadius: 6, minWidth: 0, color: INK };
const ph: CSSProperties = { padding: '11px 16px', borderBottom: '1px solid #e9ecf1', fontSize: 13, fontWeight: 600, display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center' };
const th: CSSProperties = { fontSize: 11, fontWeight: 600, color: MUTE, textTransform: 'uppercase', letterSpacing: 0.5, textAlign: 'left', padding: '9px 16px', borderBottom: '1px solid #e9ecf1', background: '#fafbfc', whiteSpace: 'nowrap' };
const td: CSSProperties = { padding: '11px 16px', borderBottom: '1px solid #eef0f4', fontSize: 14, verticalAlign: 'top', lineHeight: 1.5 };
export const LEVEL: Record<Level, [string, string, string]> = { good: ['Ổn', 'Good', '#1a7a44'], push: ['Cần đẩy', 'Needs work', '#c77a1a'], missing: ['Chưa có', 'Missing', '#b3261e'], review: ['Đang xem', 'Under review', '#9aa2b3'] };
export const PLAN: Record<EvalData['plan'][number]['status'], [string, string, string]> = { done: ['Đã xong', 'Done', '#1a7a44'], doing: ['Đang làm', 'In progress', '#c77a1a'], next: ['Sắp làm', 'Next', '#9aa2b3'] };
export const PREP: Record<EvalData['prepare'][number]['status'], [string, string, string]> = { have: ['Đã có', 'Received', '#1a7a44'], sending: ['Đang gửi', 'On its way', '#c77a1a'], missing: ['Chưa có', 'Needed', '#b3261e'] };
const Tag = ({ t, vi }: { t: [string, string, string]; vi: boolean }) => <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap', fontWeight: 500, fontSize: 14 }}><span style={{ width: 8, height: 8, borderRadius: '50%', background: t[2], flex: 'none' }} />{vi ? t[0] : t[1]}</span>;
const money = (n: number, cur: string) => (/^(USD|CAD|AUD)$/i.test(cur) ? `$${n.toLocaleString('en-US')}` : `${n.toLocaleString('en-US')} ${cur}`);

export function EvalView({ data, prices, priceNote, updatedAt, currency = 'USD', vi, phone, onReport }: { data: EvalData; prices: PriceRow[]; priceNote?: string; updatedAt?: string | null; currency?: string; vi: boolean; phone: boolean; onReport?: () => void }) {
  const T = (v: string, e: string) => (vi ? v : e);
  const done = data.plan.filter((p) => p.status === 'done').length, doing = data.plan.filter((p) => p.status === 'doing').length;
  const have = data.prepare.filter((p) => p.status === 'have').length;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: phone ? 'minmax(0,1fr)' : 'minmax(0,1fr) 340px', gap: phone ? 16 : 24, alignItems: 'start', color: INK, fontSize: 14 }}>
      <div style={{ display: 'grid', gap: 18, minWidth: 0 }}>
        {data.summary && (
          <div style={{ ...panel, padding: '18px 20px' }}>
            <div style={{ fontSize: 11, fontWeight: 600, color: MUTE, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 }}>{T('Nhận định chung', 'Overall view')}{updatedAt ? ` · ${T('cập nhật', 'updated')} ${new Date(updatedAt).toLocaleDateString(vi ? 'vi-VN' : 'en-US')}` : ''}</div>
            <div style={{ fontSize: 15, lineHeight: 1.6, color: '#2a3144' }}>{data.summary}</div>
          </div>
        )}
        {data.channels.length > 0 && (
          <div style={{ ...panel, overflow: 'hidden' }}>
            <div style={ph}><span>{T('Hiện trạng từng kênh', 'Where each channel stands')}</span></div>
            {phone ? data.channels.map((c, i) => (
              <div key={c.name + i} style={{ padding: '12px 16px', borderTop: i ? '1px solid #eef0f4' : 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}><b style={{ fontWeight: 600 }}>{c.name}</b><Tag t={LEVEL[c.level]} vi={vi} /></div>
                <div style={{ color: '#2a3144', marginTop: 4, lineHeight: 1.5 }}>{c.note}</div>
                {c.action && <div style={{ color: SOFT, marginTop: 4, lineHeight: 1.5 }}>{T('Việc sẽ làm: ', 'Next: ')}{c.action}</div>}
              </div>)) : (
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr><th style={{ ...th, width: 160 }}>{T('Kênh', 'Channel')}</th><th style={{ ...th, width: 120 }}>{T('Đánh giá', 'Verdict')}</th><th style={th}>{T('Nhận xét', 'Note')}</th><th style={{ ...th, width: '30%' }}>{T('Việc sẽ làm', 'What we will do')}</th></tr></thead>
                <tbody>{data.channels.map((c, i) => <tr key={c.name + i}><td style={td}><b style={{ fontWeight: 600 }}>{c.name}</b></td><td style={td}><Tag t={LEVEL[c.level]} vi={vi} /></td><td style={td}>{c.note}</td><td style={td}>{c.action}</td></tr>)}</tbody>
              </table>)}
          </div>
        )}
        {data.problems.length > 0 && (
          <div style={panel}>
            <div style={ph}><span>{T('Vấn đề chính của tiệm', 'The main issues')}</span></div>
            <div style={{ padding: '6px 16px 10px' }}>
              {data.problems.map((p, i) => (
                <div key={p.title + i} style={{ display: 'flex', gap: 12, padding: '10px 0', borderTop: i ? '1px solid #eef0f4' : 0, lineHeight: 1.5 }}>
                  <span style={{ width: 24, height: 24, borderRadius: 4, border: '1px solid #c9cfda', display: 'grid', placeItems: 'center', fontSize: 12, fontWeight: 600, flex: 'none' }}>{i + 1}</span>
                  <div style={{ flex: 1, minWidth: 0 }}><b style={{ fontWeight: 600 }}>{p.title}</b>{p.detail ? ` ${p.detail}` : ''}</div>
                </div>))}
            </div>
          </div>
        )}
        {data.plan.length > 0 && (
          <div style={{ ...panel, overflow: 'hidden' }}>
            <div style={ph}><span>{T('Kế hoạch triển khai', 'The plan')}</span><span style={{ fontWeight: 400, color: MUTE, fontSize: 12 }}>{T(`${done} đã xong · ${doing} đang làm · ${data.plan.length - done - doing} sắp làm`, `${done} done · ${doing} in progress · ${data.plan.length - done - doing} next`)}</span></div>
            {phone ? data.plan.map((p, i) => (
              <div key={p.task + i} style={{ padding: '12px 16px', borderTop: i ? '1px solid #eef0f4' : 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, color: SOFT, fontSize: 13 }}><span>{p.when}</span><Tag t={PLAN[p.status]} vi={vi} /></div>
                <div style={{ fontWeight: 600, marginTop: 3, lineHeight: 1.45 }}>{p.task}</div>
                {p.effect && <div style={{ color: SOFT, marginTop: 3, lineHeight: 1.5 }}>{p.effect}</div>}
              </div>)) : (
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr><th style={{ ...th, width: 110 }}>{T('Thời gian', 'When')}</th><th style={th}>{T('Việc', 'Work')}</th><th style={{ ...th, width: '34%' }}>{T('Tác dụng', 'What it does')}</th><th style={{ ...th, width: 120 }}>{T('Trạng thái', 'Status')}</th></tr></thead>
                <tbody>{data.plan.map((p, i) => <tr key={p.task + i}><td style={td}>{p.when}</td><td style={td}>{p.task}</td><td style={td}>{p.effect}</td><td style={td}><Tag t={PLAN[p.status]} vi={vi} /></td></tr>)}</tbody>
              </table>)}
          </div>
        )}
      </div>
      <div style={{ display: 'grid', gap: 18, minWidth: 0 }}>
        {data.prepare.length > 0 && (
          <div style={{ ...panel, overflow: 'hidden' }}>
            <div style={ph}><span>{T('Tiệm cần chuẩn bị', 'What we need from you')}</span><span style={{ fontWeight: 400, color: MUTE, fontSize: 12 }}>{T(`${have}/${data.prepare.length} đã có`, `${have}/${data.prepare.length} received`)}</span></div>
            {data.prepare.map((p, i) => (
              <div key={p.item + i} style={{ display: 'flex', gap: 12, padding: '11px 16px', borderTop: i ? '1px solid #eef0f4' : 0, alignItems: 'flex-start' }}>
                <div style={{ flex: 1, minWidth: 0, lineHeight: 1.45 }}><b style={{ fontWeight: 600 }}>{p.item}</b>{p.purpose && <div style={{ fontSize: 12, color: MUTE, marginTop: 2 }}>{p.purpose}</div>}</div>
                <Tag t={PREP[p.status]} vi={vi} />
              </div>))}
          </div>
        )}
        {prices.length > 0 && (
          <div style={panel}>
            <div style={ph}><span>{T('Giá của tiệm so với khu vực', 'Your prices and the area')}</span></div>
            <div style={{ padding: '14px 16px', display: 'grid', gap: 16 }}>
              {prices.map((p) => {
                const lo = Math.min(p.low, p.ours), hi = Math.max(p.high, p.ours), span = hi - lo || 1, padV = span * 0.15, a = lo - padV, w = span + 2 * padV;
                const pos = (v: number) => `${Math.max(0, Math.min(100, ((v - a) / w) * 100))}%`;
                return (
                  <div key={p.service}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13, marginBottom: 8 }}><b style={{ fontWeight: 600 }}>{p.service}</b><span>{T('Tiệm: ', 'You: ')}<b style={{ fontWeight: 600 }}>{money(p.ours, currency)}</b></span></div>
                    <div role="img" aria-label={T(`${p.service}: tiệm ${money(p.ours, currency)}, khu vực ${money(p.low, currency)} đến ${money(p.high, currency)}`, `${p.service}: you ${money(p.ours, currency)}, area ${money(p.low, currency)} to ${money(p.high, currency)}`)} style={{ height: 10, background: '#e6e9ef', borderRadius: 2, position: 'relative' }}>
                      <span style={{ position: 'absolute', top: 0, height: 10, background: '#b9c0cf', left: pos(p.low), width: `calc(${pos(p.high)} - ${pos(p.low)})` }} />
                      <span style={{ position: 'absolute', top: -4, width: 2, height: 18, background: INK, left: pos(p.ours) }} />
                    </div>
                    <div style={{ fontSize: 12, color: MUTE, marginTop: 5 }}>{T(`Khu vực: ${money(p.low, currency)}–${money(p.high, currency)}`, `Area: ${money(p.low, currency)}–${money(p.high, currency)}`)}{p.salons ? T(` · ${p.salons} tiệm`, ` · ${p.salons} salons`) : ''}</div>
                  </div>);
              })}
              <div style={{ fontSize: 12, color: MUTE, lineHeight: 1.5 }}>{T('Vạch đậm là giá của tiệm, dải xám là khoảng giá các tiệm quanh khu vực do đội Lumio khảo sát.', 'The dark mark is your price; the grey band is the range of nearby salons surveyed by the Lumio team.')}{priceNote ? ` ${priceNote}` : ''}</div>
            </div>
          </div>
        )}
        {onReport && (
          <div style={{ ...panel, padding: '14px 16px' }}>
            <div style={{ fontWeight: 600, marginBottom: 4 }}>{T('Kết quả đo được', 'Measured results')}</div>
            <div style={{ fontSize: 12, color: MUTE, marginBottom: 10, lineHeight: 1.5 }}>{T('Số liệu Google, bài đã đăng và các hạng mục công việc nằm ở mục “Báo cáo”, cập nhật tự động.', 'Google numbers, published posts and the work list are under “Report”, updated automatically.')}</div>
            <button type="button" onClick={onReport} style={{ minHeight: 38, padding: '0 14px', borderRadius: 6, border: '1px solid #c9cfda', background: '#fff', color: INK, fontSize: 14, fontWeight: 500, cursor: 'pointer', fontFamily: 'inherit' }}>{T('Mở báo cáo', 'Open the report')}</button>
          </div>
        )}
      </div>
    </div>
  );
}
