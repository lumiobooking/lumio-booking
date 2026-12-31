'use client';

/** rt753 — the agency page: the client programs of my team's shops. Who waits for Lumio comes first; the rest is folded. */
import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { apiFetch } from '../../lib/api';

export interface DeskShop { id: string; name: string; asks: number; start: number; events: string[]; owner: number; running: number }
const btn: CSSProperties = { font: 'inherit', fontSize: 13, fontWeight: 600, minHeight: 36, padding: '0 12px', borderRadius: 8, cursor: 'pointer', whiteSpace: 'nowrap' };
const mute = 'var(--c94a3b8)';
const say = (s: DeskShop): [string, string][] => [
  ...(s.asks ? [[`Chủ muốn đổi ${s.asks} phần, chờ trả lời`, 'var(--ink-warn)'] as [string, string]] : []), ...(s.start ? [[`${s.start} phần đã thống nhất, chưa bật`, 'var(--ink-warn)'] as [string, string]] : []),
  ...(s.events.length ? [[`Đến lúc làm bài: ${s.events.join(', ')}`, 'var(--ink-warn)'] as [string, string]] : []), ...(s.owner ? [['Chờ chủ xem và chốt', mute] as [string, string]] : []), ...(s.running ? [[`${s.running} phần đang chạy`, 'var(--ink-good)'] as [string, string]] : []),
];

export function ProgramDesk({ token, onOpen, items: given }: { token: string | null; onOpen: (s: DeskShop) => void; items?: DeskShop[] }) {
  const [items, setItems] = useState<DeskShop[]>(given ?? []); const [all, setAll] = useState(false);
  const load = useCallback(async () => { if (!token || given) return; try { setItems((await apiFetch<{ items: DeskShop[] }>('/support/programs', { token, quiet: true })).items ?? []); } catch { /* the page works without it */ } }, [token, given]);
  useEffect(() => { void load(); }, [load]);
  if (!items.length) return null;
  const todo = items.filter((s) => s.asks || s.start || s.events.length); const list = all ? items : todo.slice(0, 5); const live = items.filter((s) => s.running).length;
  return (
    <section aria-label="Chương trình của khách" style={{ marginBottom: 14, padding: '12px 14px', borderRadius: 12, border: `1px solid ${todo.length ? 'var(--ink-warn)' : 'var(--line)'}`, background: 'var(--c111827)', display: 'grid', gap: 4 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 10px', alignItems: 'baseline' }}>
        <strong style={{ fontSize: 15, color: 'var(--cf1f5f9)' }}>Chương trình của khách</strong>
        <span style={{ fontSize: 13, color: mute }}>{todo.length ? `${todo.length} tiệm cần làm` : 'Không có việc chờ'}. {live} tiệm đang chạy.</span>
      </div>
      {list.map((s) => (
        <div key={s.id} style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 12px', alignItems: 'center', paddingTop: 6, borderTop: '1px solid var(--line)' }}>
          <span style={{ flex: '1 1 260px', minWidth: 0, fontSize: 14, lineHeight: 1.5, color: 'var(--ce2e8f0)' }}><b style={{ fontWeight: 600 }}>{s.name}</b>{say(s).map(([t, c]) => <span key={t} style={{ display: 'block', fontSize: 13, color: c }}>{t}</span>)}</span>
          <button type="button" onClick={() => onOpen(s)} style={{ ...btn, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--ce2e8f0)' }}>Mở</button>
        </div>
      ))}
      {items.length > (all ? 0 : list.length) && <button type="button" onClick={() => setAll(!all)} style={{ ...btn, justifySelf: 'start', padding: 0, border: 'none', background: 'none', color: 'var(--ink-link)' }}>{all ? 'Thu gọn' : `Xem cả ${items.length} tiệm`}</button>}
    </section>
  );
}
