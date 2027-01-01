'use client';

/** rt760 — the small pieces both screens use: the day's log, and a numbered step. */
import { useState, type ReactNode } from 'react';
import { T, card, logText, quiet, when, type LogRow } from './rollout-ui';

export function LogList({ rows, today, onOpen, empty }: { rows: LogRow[]; today: string; onOpen: (id: string) => void; empty: string }) {
  const [max, setMax] = useState(12); if (!rows.length) return <span style={{ color: T.mute }}>{empty}</span>;
  return <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)' }}>{rows.slice(0, max).map((e) => <div key={e.id} style={{ display: 'grid', gridTemplateColumns: '56px minmax(0, 1fr)', gap: 10, padding: '9px 0', borderTop: `1px solid ${T.line}` }}><span style={{ color: T.mute, fontSize: 14 }}>{when(e.at, today).split(', ')[1]}</span><span style={{ minWidth: 0 }}><button type="button" onClick={() => onOpen(e.shopId)} style={{ ...quiet, minHeight: 24, color: T.ink, fontSize: 15 }}>{e.shop}</button><span style={{ display: 'block', color: e.void || e.result === 'stuck' ? T.warn : T.body, textDecoration: e.void ? 'line-through' : 'none' }}>{logText(e)}</span>{e.note && <span style={{ display: 'block', fontSize: 14, color: T.mute, overflowWrap: 'anywhere', whiteSpace: 'pre-line' }}>{e.note}</span>}{e.void && <span style={{ display: 'block', fontSize: 13, color: T.warn }}>Khách báo chưa ai liên hệ, không tính</span>}</span></div>)}{rows.length > max && <button type="button" onClick={() => setMax(max + 40)} style={quiet}>Xem thêm {Math.min(40, rows.length - max)} việc</button>}</div>;
}

/** Done, not done, not its turn yet: said in words, not by colour alone. */
const WORD = { done: 'Đã xong', now: 'Chưa xong', later: 'Chưa tới' } as const;
/** One of the four. Done: a line. Now: open, orange, with what makes it done. Later: grey. */
export function StepCard({ n, state, title, sub, ends, children }: { n: number; state: 'done' | 'now' | 'later'; title: string; sub?: ReactNode; /** what has to happen for this to count as done */ ends: string; children?: ReactNode }) {
  const now = state === 'now'; const fill = state === 'done' ? '#1f8a55' : '#c2410c';
  return <section aria-current={now ? 'step' : undefined} style={{ ...card, padding: now ? '18px 20px' : '12px 20px', border: now ? '2px solid #c2410c' : `1px solid ${T.line}`, display: 'flex', gap: 14, alignItems: 'flex-start' }}>
    <span aria-hidden="true" style={{ flex: 'none', width: 32, height: 32, borderRadius: 16, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, fontWeight: 600, boxSizing: 'border-box', background: state === 'later' ? 'transparent' : fill, color: state === 'later' ? T.mute : '#ffffff', border: state === 'later' ? `1px solid ${T.edge}` : 0 }}>{state === 'done' ? '✓' : n}</span>
    <div style={{ flex: 1, minWidth: 0, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: now ? 12 : 2, paddingTop: 3 }}>
      <div><div style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 12px', alignItems: 'baseline', justifyContent: 'space-between' }}><b style={{ fontWeight: 600, fontSize: now ? 18 : 15, color: state === 'later' ? T.mute : T.ink }}>{title}</b><span style={{ fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap', color: state === 'done' ? T.good : now ? T.warn : T.mute }}>{WORD[state]}</span></div>{now && <span style={{ display: 'block', fontSize: 14, color: T.warn }}>{ends}</span>}{sub && <span style={{ display: 'block', fontSize: 14, color: T.mute, overflowWrap: 'anywhere' }}>{sub}</span>}</div>{children}</div>
  </section>;
}

/** How far one shop is: four squares and the number still to do. */
export function Four({ marks }: { marks: boolean[] }) {
  const left = marks.filter((x) => !x).length;
  return <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center', fontSize: 13, fontWeight: 600, color: left ? T.warn : T.good, whiteSpace: 'nowrap' }}><span aria-hidden="true" style={{ display: 'flex', gap: 2 }}>{marks.map((x, i) => <span key={i} style={{ width: 13, height: 13, borderRadius: 3, boxSizing: 'border-box', background: x ? '#1f8a55' : 'transparent', border: x ? 0 : '2px solid #c2410c' }} />)}</span>{left ? `Còn ${left} việc` : 'Xong cả 4 việc'}</span>;
}
