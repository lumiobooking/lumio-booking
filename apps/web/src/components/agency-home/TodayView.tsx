'use client';

/** rt756 — "Hôm nay": everything waiting, one line and one button each; then what each employee has done today. */
import { useState, type ReactNode } from 'react';
import { T, btn, type BoardData } from '../rollout/rollout-ui';
import type { TodayDo, Todo } from './home-todos';
import { Panel, Rows, title } from './parts';

export function TodayView({ todos, team, go, busy, children }: { todos: Todo[]; team: BoardData | null; go: TodayDo; busy: boolean; children?: ReactNode }) {
  const [open, setOpen] = useState('');
  return (
    <>
      <h1 style={title}>Hôm nay</h1>
      <Panel name={team ? 'Cần anh xử lý' : 'Việc đang chờ'}>
        {!todos.length && <p style={{ margin: '0 0 12px', color: T.mute }}>Không có việc nào chờ.</p>}
        {todos.map((t) => <div key={t.key} style={{ borderTop: `1px solid ${T.line}` }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 16px', alignItems: 'center', padding: '10px 0' }}><b style={{ fontSize: 22, fontWeight: 600, minWidth: 48, color: t.bad ? T.warn : T.ink }}>{t.n}</b><span style={{ flex: '1 1 200px', minWidth: 0 }}><b style={{ display: 'block', fontWeight: 600, color: T.ink }}>{t.name}</b><span style={{ fontSize: 14, color: T.mute }}>{t.sub}</span></span><button type="button" aria-expanded={t.rows ? open === t.key : undefined} onClick={() => (t.go ? t.go() : setOpen(open === t.key ? '' : t.key))} style={btn()}>{open === t.key ? 'Thu gọn' : t.act}</button></div>
          {open === t.key && t.rows && <Rows items={t.rows} busy={busy} />}
        </div>)}
      </Panel>
      {team && <Panel name="Nhân viên hôm nay" side="Bấm vào tên để xem từng tiệm">{team.staff.map((p) => { const low = p.contacted * 2 < team.target; return <button key={p.id} type="button" onClick={() => go.staff(p.id)} style={{ font: 'inherit', color: T.body, width: '100%', textAlign: 'left', border: 0, borderTop: `1px solid ${T.line}`, background: 'none', minHeight: 56, padding: '8px 0', cursor: 'pointer', display: 'flex', flexWrap: 'wrap', gap: '4px 18px', alignItems: 'center' }}><b style={{ fontWeight: 600, width: 96, color: T.ink, overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name}</b><Bar v={p.contacted / team.target} low={low} /><span style={{ width: 120 }}>Đã gọi <b style={{ fontWeight: 600, color: low ? T.warn : T.ink }}>{p.contacted}/{team.target}</b></span><span style={{ width: 150, color: p.confirmed ? T.good : T.mute }}>Khách xác nhận <b style={{ fontWeight: 600 }}>{p.confirmed}</b></span></button>; })}</Panel>}
      {children}
    </>
  );
}
export const Bar = ({ v, low, h = 10 }: { v: number; low: boolean; h?: number }) => <span aria-hidden="true" style={{ flex: '1 1 140px', height: h, borderRadius: h, background: 'var(--c334155)', overflow: 'hidden' }}><span style={{ display: 'block', height: h, width: `${Math.min(100, v * 100)}%`, background: low ? '#d9622b' : '#3f6fe0' }} /></span>;
