'use client';

/** rt756 — "Tiệm": a line a shop, with the one thing to do next. The name opens everything else about it. */
import { useState, type CSSProperties } from 'react';
import { Dot } from '../rollout/ShopSheet';
import { T, btn, card, field, quiet } from '../rollout/rollout-ui';
import { KINDS, stepText, type Kind, type ShopLine } from './home-model';
import { title } from './parts';

const th: CSSProperties = { textAlign: 'left', fontSize: 13, fontWeight: 500, color: T.mute, padding: '10px 12px 10px 0', whiteSpace: 'nowrap' }; const td: CSSProperties = { borderTop: `1px solid ${T.line}`, padding: '8px 12px 8px 0', verticalAlign: 'middle' };
const INK = { bad: T.warn, plain: T.body, quiet: T.mute };
export function ShopsView({ shops, counts, kind, onKind, q, onQ, phone, busy, mineOnly, onPanel, onSheet, onEnter }: { shops: ShopLine[]; counts: Record<Kind, number>; kind: Kind; onKind: (k: Kind) => void; q: string; onQ: (v: string) => void; phone: boolean; busy: string | null; mineOnly: boolean; onPanel: (id: string) => void; onSheet: (id: string) => void; onEnter: (id: string) => void }) {
  const [max, setMax] = useState(40); const list = shops.slice(0, max); const go = (s: ShopLine) => <button type="button" disabled={busy === s.id || s.row.status === 'SUSPENDED'} onClick={() => onEnter(s.id)} style={btn()}>{busy === s.id ? 'Đang mở…' : 'Vào tiệm'}</button>;
  const step = (s: ShopLine) => (s.line ? <button type="button" onClick={() => onSheet(s.id)} style={{ font: 'inherit', fontSize: 14, color: T.body, minHeight: 44, border: 0, background: 'none', padding: 0, cursor: 'pointer', display: 'inline-flex', gap: 8, alignItems: 'center', textAlign: 'left' }}><Dot s={s.line.all} />{stepText(s.line)}</button> : <span style={{ fontSize: 14, color: T.mute }}>Không triển khai</span>);
  const name = (s: ShopLine) => <button type="button" onClick={() => onPanel(s.id)} style={{ ...quiet, fontSize: 15, color: T.ink }}>{s.name}</button>;
  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px 20px', justifyContent: 'space-between', alignItems: 'center' }}><h1 style={title}>Tiệm</h1><input aria-label="Tìm tiệm" placeholder="Tìm tên tiệm" value={q} onChange={(e) => { onQ(e.target.value); setMax(40); }} style={{ ...field, width: phone ? '100%' : 280, background: T.panel }} /></div>
      {q.trim() ? <span style={{ fontSize: 14, color: T.mute }}>Tìm thấy {shops.length} tiệm{mineOnly ? ', gồm cả tiệm của đồng nghiệp' : ''}, kể cả tiệm tạm ngưng.</span> : <div role="group" aria-label="Lọc tiệm" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>{KINDS.map(([k, x]) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => { onKind(k); setMax(40); }} style={btn(kind === k)}>{k === 'all' && mineOnly ? 'Tiệm của tôi' : x} {counts[k]}</button>)}</div>}
      <section style={{ ...card, paddingTop: 4, paddingBottom: 8 }}>
        {!shops.length && <p style={{ color: T.mute }}>Không có tiệm nào.</p>}
        {phone ? list.map((s, i) => <div key={s.id} style={{ borderTop: i ? `1px solid ${T.line}` : 'none', padding: '8px 0', display: 'grid', gap: 2 }}><div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center' }}>{name(s)}{go(s)}</div><span style={{ color: INK[s.tone] }}>{s.next}</span><span style={{ fontSize: 14, color: T.mute }}>{s.who ?? 'Chưa giao'}</span>{step(s)}</div>)
          : !!shops.length && <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', minWidth: 780, borderCollapse: 'collapse' }}><thead><tr><th scope="col" style={{ ...th, width: '25%' }}>Tiệm</th><th scope="col" style={{ ...th, width: '11%' }}>Phụ trách</th><th scope="col" style={{ ...th, width: '29%' }}>Việc cần làm tiếp</th><th scope="col" style={{ ...th, width: '23%' }}>Triển khai</th><th scope="col" style={{ ...th, width: '12%' }} aria-label="Mở"></th></tr></thead>
            <tbody>{list.map((s) => <tr key={s.id}><th scope="row" style={{ ...td, textAlign: 'left' }}>{name(s)}</th><td style={{ ...td, color: s.who ? T.body : T.mute }}>{s.who ?? 'Chưa giao'}</td><td style={{ ...td, color: INK[s.tone] }}>{s.next}</td><td style={td}>{step(s)}</td><td style={{ ...td, paddingRight: 0, textAlign: 'right' }}>{go(s)}</td></tr>)}</tbody></table></div>}
        {shops.length > max && <button type="button" onClick={() => setMax(max + 60)} style={quiet}>Xem thêm {Math.min(60, shops.length - max)} tiệm</button>}
      </section>
    </>
  );
}
