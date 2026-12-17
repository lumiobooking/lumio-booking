'use client';

/**
 * rt475 — "VIỆC TUẦN NÀY" for the Lumio team (never on the client's link).
 *
 * The specialist opens the salon's report and the first thing is the list:
 * what to do, who does it, by when. Suggestions come from the report itself
 * (where clients are lost, the next rollout step, what the salon still owes).
 * Ticking a task done puts it in the client's "Lumio đã làm" with the day and
 * the person — unless it is marked internal.
 */
import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../../lib/auth';

type Task = { id: string; title: string; detail: string; owner: string; due: string | null; status: 'todo' | 'done'; client: boolean; source: string | null; doneAt: string | null; doneBy: string | null };
type Sug = { title: string; detail: string; source: string };
type Resp = { me: string; tasks: Task[]; suggestions: Sug[] };

const C = { ink: '#1c2333', mute: '#566075', faint: '#848c9d', line: '#e1e5eb', soft: '#f3f5f8', panel: '#fff', go: '#17723f', goBg: '#e9f5ee', warn: '#975f0b', warnBg: '#fdf5e6', bad: '#b42318', badBg: '#fdeceb', blue: '#3d5bd9', blueBg: '#edf0fc' };
const box: CSSProperties = { background: C.panel, border: `1px solid ${C.line}`, borderRadius: 14 };
const inp: CSSProperties = { border: `1px solid ${C.line}`, borderRadius: 10, padding: '9px 10px', fontSize: 14, fontFamily: 'inherit', color: C.ink, background: '#fff', minWidth: 0 };
const dm = (d: string | null) => (d ? `${Number(d.slice(8, 10))}/${Number(d.slice(5, 7))}` : '');
const iso = (d: Date) => d.toISOString().slice(0, 10);

function weekBounds(today: string) {
  const t = new Date(`${today}T00:00:00Z`);
  const mon = new Date(t.getTime() - ((t.getUTCDay() + 6) % 7) * 86400_000);
  return { mon: iso(mon), fri: iso(new Date(mon.getTime() + 4 * 86400_000)), sun: iso(new Date(mon.getTime() + 6 * 86400_000)) };
}

export function TeamTasks({ today, phone, onDone }: { today: string; phone: boolean; onDone?: () => void }) {
  const { token } = useAuth();
  const [r, setR] = useState<Resp | null>(null);
  const [title, setTitle] = useState('');
  const [owner, setOwner] = useState('');
  const [due, setDue] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const wk = weekBounds(today);

  const load = useCallback(async () => {
    if (!token) return;
    try { const x = await apiFetch<Resp>('/growth/tasks', { token }); setR(x); setOwner((o) => o || x.me); } catch (e) { setErr(e instanceof Error ? e.message : 'Chưa tải được.'); }
  }, [token]);
  useEffect(() => { void load(); }, [load]);

  async function act(fn: () => Promise<unknown>, done?: boolean) {
    setBusy(true); setErr('');
    try { await fn(); await load(); if (done) onDone?.(); } catch (e) { setErr(e instanceof Error ? e.message : 'Lỗi'); }
    finally { setBusy(false); }
  }
  const add = (b: Partial<Task>) => act(() => apiFetch('/growth/tasks', { method: 'POST', token, body: { owner: owner || r?.me, due: wk.fri, ...b } }));
  const patch = (t: Task, b: Partial<Task>) => act(() => apiFetch(`/growth/tasks/${t.id}`, { method: 'PATCH', token, body: b }), b.status !== undefined);
  const del = (t: Task) => act(() => apiFetch(`/growth/tasks/${t.id}`, { method: 'DELETE', token }));

  if (!r) return err ? <div style={{ ...box, padding: 14, color: C.faint }}>{err}</div> : null;
  const open = r.tasks.filter((t) => t.status === 'todo');
  const late = open.filter((t) => t.due && t.due < today);
  const week = open.filter((t) => !t.due || (t.due >= today && t.due <= wk.sun));
  const later = open.filter((t) => t.due && t.due > wk.sun);
  const doneWeek = r.tasks.filter((t) => t.status === 'done' && (t.doneAt ?? '') >= wk.mon);

  const row = (t: Task, tone?: 'late') => (
    <div key={t.id} style={{ display: 'grid', gridTemplateColumns: '28px minmax(0,1fr) auto', gap: 10, alignItems: 'start', padding: '10px 0', borderTop: `1px solid ${C.line}` }}>
      <input type="checkbox" aria-label="Xong" checked={t.status === 'done'} disabled={busy} onChange={(e) => void patch(t, { status: e.target.checked ? 'done' : 'todo' })} style={{ width: 20, height: 20, marginTop: 2, accentColor: C.go, cursor: 'pointer' }} />
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 15, fontWeight: 600, textDecoration: t.status === 'done' ? 'line-through' : 'none', color: t.status === 'done' ? C.faint : C.ink }}>{t.title}</div>
        {t.detail && <div style={{ fontSize: 13, color: C.mute }}>{t.detail}</div>}
        <div style={{ fontSize: 12, color: C.faint, marginTop: 2 }}>
          {t.owner || 'Chưa giao'}
          {t.status === 'done' ? ` · xong ${dm(t.doneAt)}${t.doneBy && t.doneBy !== t.owner ? ` bởi ${t.doneBy}` : ''}` : t.due ? <> · <span style={{ color: tone === 'late' ? C.bad : C.faint, fontWeight: tone === 'late' ? 700 : 400 }}>hạn {dm(t.due)}</span></> : ''}
          {' · '}
          <button type="button" onClick={() => void patch(t, { client: !t.client })} disabled={busy}
            style={{ border: 0, background: 'none', padding: 0, fontSize: 12, color: t.client ? C.blue : C.faint, cursor: 'pointer', fontFamily: 'inherit' }}>
            {t.client ? 'khách thấy khi xong' : 'nội bộ'}
          </button>
        </div>
      </div>
      <button type="button" aria-label="Xoá" title="Xoá" onClick={() => void del(t)} disabled={busy} style={{ border: 0, background: 'none', color: C.faint, fontSize: 18, cursor: 'pointer', minWidth: 32, minHeight: 32 }}>×</button>
    </div>
  );
  const group = (label: string, list: Task[], tone?: 'late') => list.length > 0 && (
    <div>
      <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase', color: tone === 'late' ? C.bad : C.faint, padding: '10px 0 2px' }}>{label} · {list.length}</div>
      {list.map((t) => row(t, tone))}
    </div>
  );

  return (
    <div style={{ ...box, padding: 16, display: 'grid', gap: 12, borderColor: '#c9d3f3', background: '#fbfcff' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
        <div>
          <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase', color: C.blue }}>Chỉ team Lumio thấy</div>
          <b style={{ fontSize: 18 }}>Việc tuần này cho tiệm</b>
        </div>
        <span style={{ fontSize: 13, color: C.mute }}>
          {late.length > 0 && <b style={{ color: C.bad }}>{late.length} quá hạn · </b>}{week.length} việc tuần này · {doneWeek.length} đã xong
        </span>
      </div>

      {r.suggestions.length > 0 && (
        <div style={{ display: 'grid', gap: 6 }}>
          <span style={{ fontSize: 13, color: C.mute }}>Báo cáo gợi ý làm tiếp (bấm để giao):</span>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {r.suggestions.map((s) => (
              <button key={s.source} type="button" disabled={busy} onClick={() => void add({ title: s.title, detail: s.detail, source: s.source })}
                title={s.detail}
                style={{ border: `1px dashed ${C.blue}`, background: C.blueBg, color: C.blue, borderRadius: 999, padding: '6px 12px', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left' }}>
                ＋ {s.title}
              </button>
            ))}
          </div>
        </div>
      )}

      <form onSubmit={(e) => { e.preventDefault(); if (title.trim()) { void add({ title, due: due || wk.fri }); setTitle(''); setDue(''); } }}
        style={{ display: 'grid', gridTemplateColumns: phone ? '1fr 1fr' : 'minmax(0,3fr) minmax(0,1fr) 150px auto', gap: 8 }}>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Việc cần làm, ví dụ: Đăng 3 ảnh dịch vụ thật lên Google Maps" style={{ ...inp, gridColumn: phone ? '1 / -1' : undefined }} />
        <input value={owner} onChange={(e) => setOwner(e.target.value)} placeholder="Người làm" aria-label="Người làm" style={inp} />
        <input type="date" value={due} onChange={(e) => setDue(e.target.value)} aria-label="Hạn" style={inp} />
        <button type="submit" disabled={busy || !title.trim()} style={{ border: 0, borderRadius: 10, background: C.ink, color: '#fff', fontWeight: 700, fontSize: 14, padding: '0 16px', minHeight: 40, cursor: 'pointer', fontFamily: 'inherit', gridColumn: phone ? '1 / -1' : undefined, opacity: busy || !title.trim() ? 0.5 : 1 }}>Giao việc</button>
      </form>
      {err && <div style={{ fontSize: 13, color: C.bad }}>{err}</div>}

      {open.length === 0 && doneWeek.length === 0 ? (
        <div style={{ fontSize: 14, color: C.faint }}>Chưa có việc nào. Bấm một gợi ý ở trên hoặc tự gõ việc cần làm.</div>
      ) : (
        <div>
          {group('Quá hạn', late, 'late')}
          {group('Tuần này', week)}
          {group('Tuần sau trở đi', later)}
          {group('Đã xong tuần này', doneWeek)}
        </div>
      )}
      <div style={{ fontSize: 12, color: C.faint }}>Việc tick xong sẽ hiện trong báo cáo của khách ở ô “Lumio đã làm”, kèm ngày và tên người làm. Việc đánh “nội bộ” thì không hiện.</div>
    </div>
  );
}
