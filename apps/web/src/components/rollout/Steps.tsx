'use client';

/** rt759 — the work after the owner's yes: what is done, what is next, what was written down. The server decides what may be ticked. */
import { useState } from 'react';
import { MARK, PART, STAGE, T, btn, card, field, h2, logText, quiet, solid, when, type LogRow, type ShopFile, type StepMark, type WorkStep } from './rollout-ui';

/** One shop's steps as a short bar, in its groups: the talk and the yes, the photos, the programs, the hand-over. */
export function Track({ steps, did, of }: { steps: StepMark[]; did: number; of: number }) {
  const first = did - steps.filter((s) => s.state === 'done').length; // the talk, the yes
  const groups = [[first > 0 ? MARK.done : MARK.lock, first > 1 ? MARK.done : MARK.lock], ...(['media', 'programs', 'end'] as const).map((p) => steps.filter((s) => s.part === p).map((s) => MARK[s.state]))].filter((g) => g.length);
  return <span role="img" aria-label={`Đã xong ${did} trên ${of} bước`} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>{groups.map((g, i) => <span key={i} style={{ display: 'flex', gap: 2 }}>{g.map((c, k) => <span key={k} style={{ width: 13, height: 13, borderRadius: 3, background: c }} />)}</span>)}<b style={{ fontWeight: 600, color: T.ink, whiteSpace: 'nowrap', fontSize: 14 }}>{did}/{of}</b></span>;
}

export function LogList({ rows, today, onOpen, empty }: { rows: LogRow[]; today: string; onOpen: (id: string) => void; empty: string }) {
  const [max, setMax] = useState(12); if (!rows.length) return <span style={{ color: T.mute }}>{empty}</span>;
  return <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)' }}>{rows.slice(0, max).map((e) => <div key={e.id} style={{ display: 'grid', gridTemplateColumns: '56px minmax(0, 1fr)', gap: 10, padding: '9px 0', borderTop: `1px solid ${T.line}` }}><span style={{ color: T.mute, fontSize: 14 }}>{when(e.at, today).split(', ')[1]}</span><span style={{ minWidth: 0 }}><button type="button" onClick={() => onOpen(e.shopId)} style={{ ...quiet, minHeight: 24, color: T.ink, fontSize: 15 }}>{e.shop}</button><span style={{ display: 'block', color: e.void || e.result === 'stuck' ? T.warn : T.body, textDecoration: e.void ? 'line-through' : 'none' }}>{logText(e)}</span>{e.note && <span style={{ display: 'block', fontSize: 14, color: T.mute, overflowWrap: 'anywhere', whiteSpace: 'pre-line' }}>{e.note}</span>}{e.void && <span style={{ display: 'block', fontSize: 13, color: T.warn }}>Khách báo chưa ai liên hệ, không tính</span>}</span></div>)}{rows.length > max && <button type="button" onClick={() => setMax(max + 40)} style={quiet}>Xem thêm {Math.min(40, rows.length - max)} việc</button>}</div>;
}

const Tick = ({ s, n }: { s: WorkStep['state'] | 'stuck'; n: number }) => <span aria-hidden="true" style={{ flex: 'none', width: 28, height: 28, borderRadius: 14, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, fontWeight: 600, background: s === 'lock' ? 'transparent' : MARK[s], color: s === 'lock' ? T.mute : '#ffffff', border: s === 'lock' ? `1px solid ${T.edge}` : 0, boxSizing: 'border-box' }}>{s === 'done' ? '✓' : n}</span>;

export function Steps({ s, lead, busy, onAct, onSkip, onEnter }: { s: ShopFile; lead: boolean; busy: boolean; onAct: (step: string, act: string, note: string) => Promise<boolean>; onSkip: (item: 'media' | 'programs', on: boolean) => void; onEnter: (href: string) => void }) {
  const [notes, setNotes] = useState<Record<string, string>>({}); let n = 2; const today = s.today; const talked = s.did > 0;
  const act = async (k: string, a: string) => { if (await onAct(k, a, notes[k] ?? '')) setNotes((x) => ({ ...x, [k]: '' })); };
  const group = (p: 'media' | 'programs' | 'end') => {
    const list = s.work.filter((w) => w.part === p); const off = p !== 'end' && s.skip.includes(p); const stage = p === 'media' ? s.mediaStage : p === 'programs' ? s.programsStage : null; if (!list.length && !off) return null;
    return <div key={p} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 12px', alignItems: 'center', justifyContent: 'space-between', padding: '12px 0 6px', borderTop: `1px solid ${T.line}` }}><b style={{ fontWeight: 600, fontSize: 16, color: T.ink }}>{PART[p]}</b>{off ? <span style={{ fontSize: 14, color: T.mute }}>Tiệm không làm phần này {lead && <button type="button" disabled={busy} onClick={() => onSkip(p as 'media', false)} style={{ ...quiet, marginLeft: 8 }}>Đưa lại</button>}</span>
        : stage ? <span style={{ fontSize: 14, color: stage === 'finish' || stage === 'doing' ? T.good : T.mute }}>{stage === 'doing' ? 'Khách đã xác nhận, đang làm' : STAGE[stage].name}{lead && stage !== 'doing' && stage !== 'finish' && !s.skip.length && <button type="button" disabled={busy} onClick={() => onSkip(p as 'media', true)} style={{ ...quiet, marginLeft: 12 }}>Tiệm không làm phần này</button>}</span> : null}</div>
      {list.map((w) => { n += 1; const on = w.state === 'next'; return <div key={w.key} style={{ display: 'flex', gap: 12, padding: '8px 0', alignItems: 'flex-start' }}><Tick s={w.stuck ? 'stuck' : w.state} n={n} /><div style={{ flex: 1, minWidth: 0, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: on ? 8 : 0 }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap' }}><span style={{ fontWeight: on ? 600 : 400, color: w.state === 'lock' ? T.mute : T.ink, paddingTop: 3 }}>{w.title}</span>{w.done && <span style={{ fontSize: 13, color: T.mute }}>{w.done.by}, {when(w.done.at, today).toLowerCase()}{w.done.mine && <button type="button" disabled={busy} onClick={() => void act(w.key, 'undo')} style={{ ...quiet, fontSize: 13, marginLeft: 10, minHeight: 32 }}>Bỏ tick</button>}</span>}</div>
        {w.stuck && <span style={{ color: T.warn, fontSize: 14, overflowWrap: 'anywhere' }}>Đang vướng, {w.stuck.by} ghi {when(w.stuck.at, today).toLowerCase()}: {w.stuck.note}</span>}
        {!w.stuck && w.note?.text && <span style={{ fontSize: 14, color: T.mute, overflowWrap: 'anywhere', whiteSpace: 'pre-line' }}>{w.note.text}</span>}
        {on && w.seen && <span style={{ fontSize: 14, color: w.seen.ok ? T.good : T.warn }}>Hệ thống thấy: {w.seen.text}.</span>}
        {on && <><textarea aria-label={`Ghi chú: ${w.title}`} rows={2} maxLength={600} placeholder={w.hint} value={notes[w.key] ?? ''} onChange={(e) => setNotes({ ...notes, [w.key]: e.target.value })} style={{ ...field, lineHeight: 1.5, resize: 'vertical' }} />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}><button type="button" disabled={busy || Boolean(w.seen && !w.seen.ok)} onClick={() => void act(w.key, 'done')} style={{ ...solid, minHeight: 44, opacity: busy || (w.seen && !w.seen.ok) ? 0.5 : 1 }}>Đã xong bước này</button><button type="button" disabled={busy} onClick={() => void act(w.key, 'stuck')} style={btn()}>Đang vướng</button><button type="button" disabled={busy} onClick={() => void act(w.key, 'note')} style={btn()}>Chỉ lưu ghi chú</button>{w.href && <button type="button" onClick={() => onEnter(w.href!)} style={{ ...quiet, padding: '0 6px' }}>{w.open} ›</button>}</div></>}
      </div></div>; })}
    </div>;
  };
  const yes = (['media', 'programs'] as const).filter((k) => !s.skip.includes(k)); const agreed = yes.length > 0 && yes.every((k) => s[k] === 'done'); const some = yes.some((k) => s[k] === 'done');
  return <section style={{ ...card, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 6 }}>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between', alignItems: 'center' }}><h2 style={h2}>Các bước triển khai</h2><Track steps={s.steps} did={s.did} of={s.of} /></div>
    <div style={{ display: 'flex', gap: 12, padding: '6px 0', alignItems: 'center' }}><Tick s={talked ? 'done' : 'next'} n={1} /><span style={{ color: T.ink }}>Trao đổi với chủ tiệm</span></div>
    <div style={{ display: 'flex', gap: 12, padding: '6px 0', alignItems: 'flex-start' }}><Tick s={agreed ? 'done' : talked ? 'next' : 'lock'} n={2} /><span style={{ paddingTop: 3 }}><span style={{ color: T.ink }}>Chủ tiệm xác nhận cho triển khai</span><span style={{ display: 'block', fontSize: 14, color: T.mute }}>{agreed ? 'Chủ tiệm tự nhập mã trên link.' : some ? 'Mới xác nhận một phần. Phần đó làm được ngay.' : 'Chủ tiệm tự nhập mã trên link. Xác nhận xong thì các bước dưới mới mở.'}</span></span></div>
    {group('media')}{group('programs')}{group('end')}
  </section>;
}
