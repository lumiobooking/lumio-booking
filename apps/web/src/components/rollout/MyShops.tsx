'use client';

/** rt755 — an employee's day: how far today's number is, who to call, who still has to press yes. */
import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { apiFetch } from '../../lib/api';
import { LogList, Track } from './Steps';
import { RESULT, STAGE, T, btn, card, dayText, h2, libText, pileOf, quiet, solid, when, type MineData, type MyLine } from './rollout-ui';

const row: CSSProperties = { font: 'inherit', width: '100%', textAlign: 'left', background: 'none', border: 0, borderTop: `1px solid ${T.line}`, padding: '11px 0', minHeight: 60, cursor: 'pointer', display: 'flex', gap: 12, alignItems: 'center', color: T.body };
export function MyShops({ token, onOpen, reload, given }: { token: string; onOpen: (id: string) => void; reload: number; given?: MineData }) {
  const [d, setD] = useState<MineData | null>(given ?? null); const [err, setErr] = useState(''); const [all, setAll] = useState<Record<string, boolean>>({});
  const load = useCallback(async () => { if (given) return; try { setD(await apiFetch<MineData>('/support/rollout/mine', { token, quiet: true })); setErr(''); } catch (e) { setErr(e instanceof Error ? e.message : 'Chưa tải được.'); } }, [token, given]);
  useEffect(() => { void load(); }, [load, reload]);
  if (!d) return <p style={{ color: T.mute }}>{err || 'Đang tải…'}</p>;
  const pile = (k: string) => d.shops.filter((s) => pileOf(s, d.today) === k); const rank = (s: MyLine) => (s.change ? 0 : s.last?.dueOn ? 1 : s.free ? 3 : 2); const call = pile('call').sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)); const first = call[0];
  const say = (s: MyLine): string => (s.change ? `Khách muốn sửa: ${s.said ?? ''}` : s.media === 'done' || s.programs === 'done' ? `Còn ${s.media === 'done' ? 'chương trình kéo khách' : 'hình và video'}` : s.last?.dueOn && s.last.dueOn <= d.today ? `Đến hẹn ${dayText(s.last.dueOn)}` : s.last ? `${RESULT[s.last.result]}, ${when(s.last.at, d.today).toLowerCase()}` : s.free ? 'Chưa giao cho ai' : 'Chưa liên hệ');
  const List = ({ id, title, shops, text }: { id: string; title: string; shops: MyLine[]; text: (s: MyLine) => string }) => (!shops.length ? null : <section style={{ ...card, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)' }}><h2 style={{ ...h2, fontSize: 16, paddingBottom: 8 }}>{title} ({shops.length})</h2>{(all[id] ? shops : shops.slice(0, 6)).map((s) => <button key={s.id} type="button" onClick={() => onOpen(s.id)} style={row}><span aria-hidden="true" style={{ width: 12, height: 12, borderRadius: 4, flex: 'none', background: s.stuck ? '#d9622b' : STAGE[s.stage].fill }} /><span style={{ flex: 1, minWidth: 0 }}><b style={{ display: 'block', fontWeight: 600, color: T.ink }}>{s.name}</b><span style={{ fontSize: 14, color: T.mute, display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{text(s)}</span>{id === 'doing' && <span style={{ display: 'block', paddingTop: 4 }}><Track steps={s.steps} did={s.did} of={s.of} /></span>}</span><span aria-hidden="true" style={{ color: T.mute }}>›</span></button>)}{shops.length > 6 && <button type="button" onClick={() => setAll({ ...all, [id]: !all[id] })} style={quiet}>{all[id] ? 'Thu gọn' : `Xem cả ${shops.length} tiệm`}</button>}</section>);
  const n = Math.max(d.target, d.work.worked); const doing = pile('doing').sort((a, b) => Number(Boolean(b.stuck)) - Number(Boolean(a.stuck)) || a.name.localeCompare(b.name));
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 14, maxWidth: 720 }}>
      <section style={{ ...card, display: 'grid', gap: 10 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 }}><b style={{ fontWeight: 600, color: T.ink }}>Hôm nay đã làm {d.work.worked}/{d.target} tiệm</b><span style={{ fontSize: 14 }}>Gọi {d.work.calls}, xong {d.work.steps} bước, <span style={{ color: T.good, fontWeight: 600 }}>khách xác nhận {d.day.confirmed}</span></span></div>
        <div aria-hidden="true" style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.min(n, 30)}, minmax(0, 1fr))`, gap: 4 }}>{Array.from({ length: Math.min(n, 30) }, (_x, i) => <span key={i} style={{ height: 14, borderRadius: 4, background: i < d.work.worked ? '#1f8a55' : 'var(--c334155)' }} />)}</div>
        {d.day.denied > 0 && <span style={{ color: T.warn, fontSize: 14 }}>{d.day.denied} chủ tiệm báo chưa được liên hệ. Cuộc gọi đó không được tính.</span>}
      </section>
      {first && <section style={{ ...card, display: 'grid', gap: 8 }}><span style={{ fontSize: 14, color: T.mute }}>Gọi tiếp theo</span><b style={{ fontWeight: 600, fontSize: 18, color: T.ink }}>{first.name}</b><span>{say(first)}</span><span style={{ fontSize: 14, color: T.mute }}>{libText(first.lib)}. {first.picks ? `Đã chọn ${first.picks} chương trình.` : first.sent ? 'Chưa chọn chương trình.' : 'Chưa được gửi chương trình.'}</span><div style={{ display: 'flex', gap: 8 }}>{first.phone && <a href={`tel:${first.phone.replace(/[^\d+]/g, '')}`} style={{ ...solid, flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}>Gọi</a>}<button type="button" onClick={() => onOpen(first.id)} style={{ ...btn(), flex: 1, minHeight: 48 }}>Ghi nhận</button></div></section>}
      <List id="doing" title="Đang triển khai" shops={doing} text={(s) => (s.stuck ? `Đang vướng: ${s.stuck.note}` : `Bước tiếp: ${s.next ?? ''}`)} />
      <List id="call" title="Cần gọi" shops={call.slice(1)} text={say} />
      <List id="wait" title="Chờ khách xác nhận" shops={pile('wait')} text={(s) => `${s.opened ? 'Link đã được mở, chưa xác nhận' : 'Chưa mở link'}${s.since ? `, từ ${when(s.since, d.today).toLowerCase()}` : ''}`} />
      <List id="later" title="Đã gọi, hẹn lại" shops={pile('later')} text={(s) => `${s.last ? RESULT[s.last.result] : ''}${s.last?.dueOn ? `, hẹn ${dayText(s.last.dueOn)}` : ''}`} />
      <List id="done" title="Đã làm xong" shops={pile('done')} text={() => 'Đủ các bước, đã báo chủ tiệm'} />
      <section style={{ ...card, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 4 }}><h2 style={{ ...h2, fontSize: 16, paddingBottom: 4 }}>Việc tôi đã ghi hôm nay ({d.log.length})</h2><LogList rows={d.log} today={d.today} onOpen={onOpen} empty="Chưa ghi việc nào. Quản lý chỉ thấy những việc được ghi ở đây." /></section>
      {!d.shops.length && <p style={{ color: T.mute }}>Chưa có tiệm nào được giao cho bạn.</p>}
    </div>
  );
}
