'use client';

/** rt760 — an employee's day: these shops, in this order, until the number for today is reached. */
import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { apiFetch } from '../../lib/api';
import { Four, LogList } from './Steps';
import { STAGE, T, card, h2, quiet, solid, when, type MineData } from './rollout-ui';

const row: CSSProperties = { font: 'inherit', width: '100%', textAlign: 'left', background: 'none', border: 0, borderTop: `1px solid ${T.line}`, padding: '11px 0', minHeight: 60, cursor: 'pointer', display: 'flex', gap: 12, alignItems: 'center', color: T.body };
const Row = ({ name, sub, fill, n, marks, onClick }: { name: string; sub: string; fill?: string; marks?: boolean[]; n?: number; onClick: () => void }) => <button type="button" onClick={onClick} style={row}>{n ? <span style={{ width: 24, flex: 'none', textAlign: 'center', fontWeight: 600, color: T.mute }}>{n}</span> : <span aria-hidden="true" style={{ width: 12, height: 12, borderRadius: 4, flex: 'none', background: fill }} />}<span style={{ flex: 1, minWidth: 0 }}><b style={{ display: 'block', fontWeight: 600, color: T.ink }}>{name}</b><span style={{ display: 'block', fontSize: 14, color: T.mute, overflowWrap: 'anywhere' }}>{sub}</span></span>{marks && <Four marks={marks} />}<span aria-hidden="true" style={{ color: T.mute }}>›</span></button>;

export function MyShops({ token, onOpen, reload, given }: { token: string; onOpen: (id: string) => void; reload: number; given?: MineData }) {
  const [d, setD] = useState<MineData | null>(given ?? null); const [err, setErr] = useState('');
  const load = useCallback(async () => { if (given) return; try { setD(await apiFetch<MineData>('/support/rollout/mine', { token, quiet: true })); setErr(''); } catch (e) { setErr(e instanceof Error ? e.message : 'Chưa tải được.'); } }, [token, given]);
  useEffect(() => { void load(); }, [load, reload]);
  if (!d) return <p style={{ color: T.mute }}>{err || 'Đang tải…'}</p>;
  const mine = d.shops.filter((s) => !s.free); const free = d.shops.filter((s) => s.free); const wait = mine.filter((s) => s.stage === 'wait'); const n = Math.max(d.target, 1); const [first, ...rest] = d.left; const marks = (id: string) => mine.find((s) => s.id === id)?.marks; const behind = d.left.length > 0;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 14, maxWidth: 720 }}>
      <section style={{ ...card, display: 'grid', gap: 10 }}>
        <b style={{ fontWeight: 600, fontSize: 22, lineHeight: 1.3, color: behind ? T.warn : T.ink }}>{!mine.length ? 'Chưa có tiệm nào được giao cho bạn. Hỏi quản lý để nhận tiệm.' : d.left.length ? `Chưa xong: hôm nay còn ${d.left.length} tiệm phải gọi` : d.work.worked >= d.target ? 'Đã xong phần hôm nay' : 'Hôm nay không còn tiệm nào cần làm'}</b>
        {mine.length > 0 && <><div aria-hidden="true" style={{ height: 12, borderRadius: 6, background: 'var(--c334155)', overflow: 'hidden' }}><div style={{ height: 12, width: `${Math.min(100, (d.work.worked / n) * 100)}%`, background: '#1f8a55' }} /></div><span style={{ fontSize: 14, color: T.mute }}>Đã làm {d.work.worked}/{d.target} tiệm. Khách xác nhận hôm nay: {d.day.confirmed}.</span></>}
        {d.day.denied > 0 && <span style={{ color: T.warn, fontSize: 14 }}>{d.day.denied} chủ tiệm báo chưa được liên hệ. Cuộc gọi đó không được tính.</span>}
      </section>
      {first && <section style={{ ...card, border: '2px solid #c2410c', display: 'grid', gap: 8 }}><span style={{ fontSize: 14, color: T.mute }}>Làm tiệm này trước</span><b style={{ fontWeight: 600, fontSize: 22, lineHeight: 1.3, color: T.ink }}>{first.name}</b><span>{first.why}</span>{marks(first.id) && <Four marks={marks(first.id)!} />}<button type="button" onClick={() => onOpen(first.id)} style={{ ...solid, justifySelf: 'start', minWidth: 160 }}>Bắt đầu</button></section>}
      {rest.length > 0 && <section style={{ ...card, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)' }}><h2 style={{ ...h2, fontSize: 16, paddingBottom: 8 }}>Tiếp theo trong hôm nay</h2>{rest.map((s, i) => <Row key={s.id} n={i + 2} marks={marks(s.id)} name={s.name} sub={s.why} onClick={() => onOpen(s.id)} />)}</section>}
      {wait.length > 0 && <section style={{ ...card, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)' }}><h2 style={{ ...h2, fontSize: 16, paddingBottom: 8 }}>Đang chờ khách xác nhận ({wait.length})</h2>{wait.map((s) => <Row key={s.id} fill={STAGE.wait.fill} name={s.name} sub={`${s.opened ? 'Khách đã mở link, chưa nhập mã' : 'Khách chưa mở link'}${s.since ? `, từ ${when(s.since, d.today).toLowerCase()}` : ''}`} onClick={() => onOpen(s.id)} />)}</section>}
      {mine.length > 0 && <details style={{ ...card, padding: '6px 20px' }}><summary style={{ cursor: 'pointer', minHeight: 44, display: 'flex', alignItems: 'center', fontWeight: 600, color: T.ink }}>Tất cả tiệm của tôi ({mine.length})</summary>{mine.map((s) => <Row key={s.id} marks={s.marks} fill={STAGE[s.stage].fill} name={s.name} sub={s.stuck ? `Đang vướng: ${s.stuck.note}` : STAGE[s.stage].name} onClick={() => onOpen(s.id)} />)}</details>}
      {free.length > 0 && <details style={{ ...card, padding: '6px 20px' }}><summary style={{ cursor: 'pointer', minHeight: 44, display: 'flex', alignItems: 'center', fontWeight: 600, color: T.ink }}>Tiệm chưa giao cho ai ({free.length})</summary>{free.map((s) => <Row key={s.id} fill={STAGE[s.stage].fill} name={s.name} sub={STAGE[s.stage].name} onClick={() => onOpen(s.id)} />)}</details>}
      <details style={{ ...card, padding: '6px 20px' }}><summary style={{ cursor: 'pointer', minHeight: 44, display: 'flex', alignItems: 'center', fontWeight: 600, color: T.ink }}>Việc tôi đã ghi hôm nay ({d.log.length})</summary><LogList rows={d.log} today={d.today} onOpen={onOpen} empty="Chưa ghi việc nào. Quản lý chỉ thấy việc được ghi ở đây." /></details>
      {err && <p style={{ ...quiet, color: T.warn }}>{err}</p>}
    </div>
  );
}
