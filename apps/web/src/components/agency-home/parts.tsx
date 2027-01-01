'use client';

/** rt756 — the few pieces the home page's four screens are made of. */
import { useState, type CSSProperties, type ReactNode } from 'react';
import { T, btn, card, h2, quiet } from '../rollout/rollout-ui';

export const title: CSSProperties = { margin: 0, fontSize: 26, lineHeight: 1.3, fontWeight: 600, color: T.ink };
export function Panel({ name, side, children }: { name: string; side?: ReactNode; children: ReactNode }) {
  return <section aria-label={name} style={{ ...card, paddingBottom: 8 }}><div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 16px', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 6 }}><h2 style={h2}>{name}</h2>{side && <span style={{ fontSize: 14, color: T.mute }}>{side}</span>}</div>{children}</section>;
}
export interface Small { id: string; name: string; sub?: string; warn?: boolean; acts: { name: string; main?: boolean; run: () => void }[] }
/** The rows behind one thing to do: six, then the rest on request. */
export function Rows({ items, busy }: { items: Small[]; busy?: boolean }) {
  const [max, setMax] = useState(6);
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', background: T.bg, borderRadius: 12, padding: '2px 14px', marginBottom: 10 }}>
      {items.slice(0, max).map((x, i) => <div key={x.id} style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 12px', alignItems: 'center', padding: '8px 0', borderTop: i ? `1px solid ${T.line}` : 'none' }}><span style={{ flex: '1 1 240px', minWidth: 0 }}><b style={{ display: 'block', fontWeight: 600, color: T.ink }}>{x.name}</b>{x.sub && <span style={{ display: 'block', fontSize: 14, color: x.warn ? T.warn : T.mute, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.sub}</span>}</span><span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{x.acts.map((a) => <button key={a.name} type="button" disabled={busy} onClick={a.run} style={btn(a.main)}>{a.name}</button>)}</span></div>)}
      {items.length > max && <button type="button" onClick={() => setMax(max + 30)} style={quiet}>Xem thêm {Math.min(30, items.length - max)}</button>}
    </div>
  );
}
