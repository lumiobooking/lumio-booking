'use client';

/**
 * rt530 — "Hôm nay": every job due today for one salon (TodayBoard), and
 * "Việc của tôi hôm nay" across every salon of my team (MyDayBoard). Both read
 * the same items from the API (growth/today-board.ts decides them); a button
 * opens the screen where the job is actually done. Nothing is typed here.
 */
import { CSSProperties, useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../lib/auth';
import { apiFetch } from '../../lib/api';

export type TodayLevel = 'now' | 'today' | 'week';
export interface TodayItem {
  key: string; level: TodayLevel; kind: string; title: string; detail: string; source: string;
  href: string; at: string | null; canDone: boolean; stepKey?: string;
  tenantId?: string; salon?: string; trade?: string | null; market?: string | null;
}
interface Counts { now: number; today: number; week: number }

const LEVEL: Record<TodayLevel, { vi: string; color: string; bg: string }> = {
  now: { vi: 'Làm ngay', color: '#b91c1c', bg: 'rgba(185,28,28,.10)' },
  today: { vi: 'Trong hôm nay', color: '#b45309', bg: 'rgba(180,83,9,.12)' },
  week: { vi: 'Tuần này', color: '#2563eb', bg: 'rgba(37,99,235,.10)' },
};
const PILL: Record<TodayLevel, string> = { now: 'Gấp', today: 'Hôm nay', week: 'Tuần này' };

const KIND_FILTER: { id: string; vi: string; kinds: string[] }[] = [
  { id: 'all', vi: 'Tất cả', kinds: [] },
  { id: 'req', vi: 'Khách yêu cầu', kinds: ['request'] },
  { id: 'post', vi: 'Bài đăng', kinds: ['failed', 'post', 'approval', 'stock'] },
  { id: 'msg', vi: 'Đánh giá & tin nhắn', kinds: ['review', 'message'] },
  { id: 'plan', vi: 'Lộ trình & việc team', kinds: ['task', 'step'] },
];

const btn = (primary = false): CSSProperties => ({
  padding: '7px 13px', borderRadius: 9, fontSize: 13, fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap',
  border: primary ? '1px solid #4f46e5' : '1px solid var(--line)', background: primary ? '#4f46e5' : 'transparent', color: primary ? '#fff' : 'inherit',
});
const card: CSSProperties = { background: 'var(--c111827)', border: '1px solid var(--line)', borderRadius: 12 };
const muted: CSSProperties = { color: 'var(--c64748b)' };

function Kpis({ items }: { items: { n: number | string; label: string; red?: boolean }[] }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(150px, 100%), 1fr))', gap: 8 }}>
      {items.map((k) => (
        <div key={k.label} style={{ ...card, padding: '10px 12px' }}>
          <div style={{ fontSize: 20, fontWeight: 700, lineHeight: 1.2, color: k.red ? '#b91c1c' : undefined }}>{k.n}</div>
          <div style={{ fontSize: 12, ...muted }}>{k.label}</div>
        </div>
      ))}
    </div>
  );
}

/** One salon's day. */
export function TodayBoard() {
  const { token } = useAuth();
  const [data, setData] = useState<{ salon: string; items: TodayItem[]; counts: Counts; stock: number | null; planned14: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    try { setData(await apiFetch('/growth/today', { token })); setErr(null); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Không tải được'); }
  }, [token]);
  useEffect(() => { void load(); const t = setInterval(() => void load(), 120_000); return () => clearInterval(t); }, [load]);

  async function done(it: TodayItem) {
    if (!token) return;
    setBusy(it.key);
    try {
      await apiFetch('/growth/today/done', { method: 'POST', token, body: { key: it.key, stepKey: it.stepKey } });
      setData((d) => (d ? { ...d, items: d.items.filter((x) => x.key !== it.key) } : d));
    } catch (e) { setErr(e instanceof Error ? e.message : 'Không lưu được'); }
    finally { setBusy(null); }
  }

  const today = new Intl.DateTimeFormat('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit' }).format(new Date());
  if (err && !data) return <div style={{ ...card, padding: 16, color: '#b91c1c' }}>{err}</div>;
  if (!data) return <div style={{ ...muted, padding: 16 }}>Đang tải việc hôm nay…</div>;
  const c = { now: 0, today: 0, week: 0 };
  for (const i of data.items) c[i.level] += 1;

  return (
    <div style={{ display: 'grid', gap: 16, maxWidth: 1000 }}>
      <div>
        <h1 style={{ margin: 0, fontSize: 22 }}>Hôm nay</h1>
        <div style={{ fontSize: 13, ...muted, textTransform: 'capitalize' }}>{today} · {data.salon}</div>
      </div>
      <Kpis items={[
        { n: c.now, label: 'Việc gấp', red: c.now > 0 },
        { n: c.today, label: 'Trong hôm nay' },
        { n: c.week, label: 'Lộ trình & việc tuần này' },
        { n: data.stock ?? '—', label: `Ảnh, clip chưa dùng · ${data.planned14} bài 2 tuần tới` },
      ]} />
      {data.items.length === 0 && (
        <div style={{ ...card, padding: 20, textAlign: 'center', ...muted }}>Không có việc nào đang chờ. Mọi bài, đánh giá và tin nhắn đều đã xong.</div>
      )}
      {(['now', 'today', 'week'] as TodayLevel[]).map((lv) => {
        const rows = data.items.filter((i) => i.level === lv);
        if (!rows.length) return null;
        return (
          <section key={lv} style={{ display: 'grid', gap: 6 }}>
            <h2 style={{ margin: 0, fontSize: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ width: 8, height: 8, borderRadius: 99, background: LEVEL[lv].color }} />{LEVEL[lv].vi}
            </h2>
            {rows.map((it) => <Row key={it.key} it={it} busy={busy === it.key} onDone={() => void done(it)} />)}
          </section>
        );
      })}
      <p style={{ fontSize: 12, ...muted, margin: 0 }}>
        Danh sách tự lấy từ Lịch content, Google, Messenger, kho ảnh, việc của team và lộ trình. Bấm “Xong” ở bước lộ trình là ghi luôn vào báo cáo khách thấy.
        {err ? <span style={{ color: '#b91c1c' }}> · {err}</span> : null}
      </p>
    </div>
  );
}

function Row({ it, busy, onDone, onOpen, showSalon }: { it: TodayItem; busy?: boolean; onDone?: () => void; onOpen?: () => void; showSalon?: boolean }) {
  return (
    <div style={{ ...card, borderLeft: `4px solid ${LEVEL[it.level].color}`, padding: '11px 14px', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
      <div style={{ flex: '1 1 300px', minWidth: 0 }}>
        {showSalon && (
          <div style={{ fontSize: 12, display: 'flex', gap: 8, alignItems: 'center', marginBottom: 2, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 11, fontWeight: 700, padding: '1px 8px', borderRadius: 99, color: LEVEL[it.level].color, background: LEVEL[it.level].bg }}>{PILL[it.level]}</span>
            <b>{it.salon}</b>{it.trade ? <span style={muted}>{it.trade}{it.market ? ` · ${it.market}` : ''}</span> : null}
          </div>
        )}
        <div style={{ fontWeight: 600, fontSize: 14 }}>{it.title}</div>
        <div style={{ fontSize: 13, ...muted }}><span style={{ fontWeight: 600, fontSize: 11, marginRight: 6 }}>{it.source}</span>{it.detail}</div>
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {onOpen
          ? <button type="button" style={btn(it.level === 'now')} onClick={onOpen} disabled={busy}>{busy ? 'Đang mở…' : 'Mở'}</button>
          : <a href={it.href} style={{ ...btn(!it.canDone), textDecoration: 'none' }}>Mở</a>}
        {onDone && it.canDone && <button type="button" style={btn(true)} onClick={onDone} disabled={busy}>{busy ? '…' : 'Xong'}</button>}
      </div>
    </div>
  );
}

/** Every salon of my team. `enter(tenantId, href)` opens a support session on that salon, landing on href. */
export function MyDayBoard({ enter }: { enter: (tenantId: string, href: string) => Promise<void> }) {
  const { token } = useAuth();
  const [all, setAll] = useState(false);
  const [data, setData] = useState<{ who: string | null; team: string | null; everyone: boolean; salons: number; idle: number; urgentSalons: number; items: TodayItem[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [filter, setFilter] = useState('all');
  const [urgentOnly, setUrgentOnly] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    try { setData(await apiFetch(`/support/my-day${all ? '?all=1' : ''}`, { token })); setErr(null); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Không tải được'); }
  }, [token, all]);
  useEffect(() => { setData(null); void load(); const t = setInterval(() => void load(), 180_000); return () => clearInterval(t); }, [load]);

  const items = useMemo(() => {
    const f = KIND_FILTER.find((x) => x.id === filter);
    let list = data?.items ?? [];
    if (f && f.kinds.length) list = list.filter((i) => f.kinds.includes(i.kind));
    if (urgentOnly) { const s = new Set(list.filter((i) => i.level === 'now').map((i) => i.tenantId)); list = list.filter((i) => s.has(i.tenantId)); }
    return list;
  }, [data, filter, urgentOnly]);

  async function open(it: TodayItem) {
    if (!it.tenantId) return;
    setBusy(it.key);
    try { await enter(it.tenantId, it.href); } catch (e) { setErr(e instanceof Error ? e.message : 'Không mở được tiệm'); setBusy(null); }
  }

  const today = new Intl.DateTimeFormat('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit' }).format(new Date());
  const c = { now: 0, today: 0, week: 0 };
  for (const i of data?.items ?? []) c[i.level] += 1;

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 22 }}>Việc của tôi hôm nay</h1>
          <div style={{ fontSize: 13, ...muted, textTransform: 'capitalize' }}>
            {today}{data ? ` · ${data.everyone ? 'mọi tiệm' : data.team ? `nhóm ${data.team}` : 'tiệm chưa có nhóm'} · ${data.salons} tiệm` : ''}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button type="button" style={btn(urgentOnly)} onClick={() => setUrgentOnly((v) => !v)}>Chỉ tiệm có việc gấp</button>
          <button type="button" style={btn(all)} onClick={() => setAll((v) => !v)}>{all ? 'Chỉ nhóm của tôi' : 'Xem mọi tiệm'}</button>
          {items[0] && <button type="button" style={btn(true)} onClick={() => void open(items[0])}>Bắt đầu từ việc đầu tiên</button>}
        </div>
      </div>
      {err && <div style={{ color: '#b91c1c', fontSize: 13 }}>{err}</div>}
      {!data ? <div style={{ ...muted, padding: 12 }}>Đang gom việc của các tiệm…</div> : (
        <>
          <Kpis items={[
            { n: c.now, label: `Việc gấp · ${data.urgentSalons} tiệm`, red: c.now > 0 },
            { n: c.today, label: 'Trong hôm nay' },
            { n: c.week, label: 'Việc team tuần này' },
            { n: data.idle, label: 'Tiệm không có việc gì' },
          ]} />
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {KIND_FILTER.map((f) => {
              const n = f.kinds.length ? data.items.filter((i) => f.kinds.includes(i.kind)).length : data.items.length;
              const on = filter === f.id;
              return (
                <button key={f.id} type="button" onClick={() => setFilter(f.id)}
                  style={{ fontSize: 13, fontWeight: 600, padding: '5px 12px', borderRadius: 99, cursor: 'pointer', border: '1px solid var(--line)', background: on ? '#0f172a' : 'transparent', color: on ? '#fff' : 'inherit' }}>
                  {f.vi} {n}
                </button>
              );
            })}
          </div>
          {items.length === 0
            ? <div style={{ ...card, padding: 20, textAlign: 'center', ...muted }}>Không có việc nào đang chờ ở các tiệm này.</div>
            : <div style={{ display: 'grid', gap: 6 }}>{items.map((it) => <Row key={`${it.tenantId}:${it.key}`} it={it} showSalon busy={busy === it.key} onOpen={() => void open(it)} />)}</div>}
          <p style={{ fontSize: 12, ...muted, margin: 0 }}>Bấm “Mở” là vào thẳng tiệm đó, đúng màn hình cần làm. Làm xong, việc tự biến khỏi danh sách (tự tải lại mỗi 3 phút). Lộ trình từng tiệm xem ở mục Hôm nay của tiệm đó.</p>
        </>
      )}
    </div>
  );
}

/**
 * rt531 — "Yêu cầu của khách" at the top of Kế hoạch & báo cáo: the posts the
 * client stopped with a note and the plan days they asked to change, with
 * their own words. Empty = nothing drawn. Reads the same list as Hôm nay.
 */
export function ClientAsks() {
  const { token } = useAuth();
  const [asks, setAsks] = useState<TodayItem[] | null>(null);
  useEffect(() => {
    if (!token) return;
    let live = true;
    const load = () => apiFetch<{ items: TodayItem[] }>('/growth/today', { token })
      .then((d) => { if (live) setAsks(d.items.filter((i) => i.kind === 'request')); }).catch(() => undefined);
    void load();
    const t = setInterval(load, 120_000);
    return () => { live = false; clearInterval(t); };
  }, [token]);
  if (!asks || asks.length === 0) return null;
  return (
    <section className="lumio-doc-noprint" style={{ border: '1.5px solid #b91c1c', borderRadius: 10, padding: '12px 14px', display: 'grid', gap: 6, background: 'rgba(185,28,28,.05)' }}>
      <div style={{ fontWeight: 700, fontSize: 15, color: '#b91c1c' }}>Yêu cầu của khách · {asks.length} việc chưa xử lý</div>
      <div style={{ fontSize: 12, ...muted }}>Sửa xong bài thì bấm “Gửi tiệm duyệt lại”: khách nhận email và thông báo kèm link kế hoạch.</div>
      {asks.map((it) => <Row key={it.key} it={it} />)}
    </section>
  );
}
