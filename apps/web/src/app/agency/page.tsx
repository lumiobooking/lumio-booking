'use client';

/**
 * rt756 — Lumio Support, the home page. Four screens in one menu: Hôm nay (what is waiting), Nhân viên (who holds which
 * shop; the boss only), Tiệm (a line a shop, one thing to do next), Công cụ. Everything else about a shop — package,
 * term, notes, channels, AI switch — is in its panel, opened by its name; the old wide table is under Công cụ.
 */
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { LumioLogo } from '../../components/LumioLogo';
import { noticesByTenant } from '../../components/TeamBell';
import { ThemeToggle } from '../../components/ThemeToggle';
import type { AlertItem } from '../../components/ApprovalAlert';
import type { WaitingShop } from '../../components/ShopStart';
import type { DeskShop } from '../../components/plays/ProgramDesk';
import { ShopsView } from '../../components/agency-home/ShopsView';
import { StaffView } from '../../components/agency-home/StaffView';
import { TodayView } from '../../components/agency-home/TodayView';
import { todosOf, type TodayDo } from '../../components/agency-home/home-todos';
import { ToolsView } from '../../components/agency-home/ToolsView';
import { KINDS, byNeed, named, shopLine, type Kind } from '../../components/agency-home/home-model';
import { MyShops } from '../../components/rollout/MyShops';
import { ShopSheet } from '../../components/rollout/ShopSheet';
import { T, type BoardData, type Line, type MineData } from '../../components/rollout/rollout-ui';
import { needsRenewal, termStatus, todayKey } from '../../lib/agency-term';
import { apiFetch } from '../../lib/api';
import { useIsMobile } from '../../lib/responsive';
import { NotesDialog, PanelNotes } from './AgencyNotes';
import { SalonPanel } from './AgencyParts';
import { useAgency } from './use-agency';

type View = 'today' | 'staff' | 'shops' | 'tools';
const VIEWS: [View, string][] = [['today', 'Hôm nay'], ['staff', 'Nhân viên'], ['shops', 'Tiệm'], ['tools', 'Công cụ']];

export default function AgencyHome() {
  const a = useAgency(); const { token, user, rows, board, notices } = a; const phone = useIsMobile(759); const boss = user?.role === 'SUPER_ADMIN'; const today = todayKey();
  const [view, setView] = useState<View>('today'); const [kind, setKind] = useState<Kind>('all'); const [q, setQ] = useState(''); const [who, setWho] = useState<string | null>(null); const [day, setDay] = useState(''); const [panel, setPanel] = useState<string | null>(null); const [sheet, setSheet] = useState<string | null>(null); const [notesFor, setNotesFor] = useState<string | null>(null);
  const [team, setTeam] = useState<BoardData | null>(null); const [mine, setMine] = useState<MineData | null>(null); const [posts, setPosts] = useState<AlertItem[]>([]); const [starts, setStarts] = useState<WaitingShop[]>([]); const [desk, setDesk] = useState<DeskShop[]>([]); const [saving, setSaving] = useState(false); const [now, setNow] = useState(() => Date.now()); const [reload, setReload] = useState(0);

  // the screen is in the address (#staff), so a reload or the Back button stays on it
  useEffect(() => { const read = () => { const h = window.location.hash.slice(1) as View; if (VIEWS.some(([k]) => k === h)) setView(h); else setView('today'); }; read(); window.addEventListener('hashchange', read); return () => window.removeEventListener('hashchange', read); }, []);
  const show = useCallback((v: View) => { setView(v); if (window.location.hash !== `#${v}`) window.location.hash = v; window.scrollTo(0, 0); }, []);

  const get = useCallback(async <R,>(path: string, put: (r: R) => void) => { if (!token) return; try { put(await apiFetch<R>(path, { token, quiet: true })); } catch { /* the rest of the page works without it */ } }, [token]);
  const loadTeam = useCallback(async () => { if (!user) return; if (boss) await get<BoardData>(`/support/rollout/board${day ? `?day=${day}` : ''}`, setTeam); else await get<MineData>('/support/rollout/mine', setMine); setReload((n) => n + 1); }, [get, boss, user, day]);
  useEffect(() => { void loadTeam(); }, [loadTeam]);
  useEffect(() => {
    const pull = () => { if (document.visibilityState === 'hidden') return; setNow(Date.now()); void get<{ items: AlertItem[] }>('/support/my-day/approvals', (r) => setPosts(r.items ?? [])); };
    pull(); void get<{ items: WaitingShop[] }>('/support/shop-start', (r) => setStarts(r.items ?? [])); void get<{ items: DeskShop[] }>('/support/programs', (r) => setDesk(r.items ?? [])); const t = setInterval(pull, 5 * 60_000); return () => clearInterval(t);
  }, [get]);

  const { setError, setNote, enter } = a;
  const post = async (path: string, body: unknown, say?: (r: Record<string, number>) => string) => { setSaving(true); setError(null); try { const r = await apiFetch<Record<string, number>>(path, { method: 'POST', token, body, quiet: true }); if (say) setNote({ text: say(r) }); await loadTeam(); } catch (e) { setError(e instanceof Error ? e.message : 'Chưa lưu được.'); } finally { setSaving(false); } };
  const rowOf = useCallback((id: string, name = '') => rows.find((r) => r.id === id) ?? { id, name, slug: '', status: 'ACTIVE', createdAt: '' }, [rows]);

  const lines = useMemo(() => new Map<string, Line>((boss ? team?.shops ?? [] : mine?.shops ?? []).map((l) => [l.id, l])), [boss, team, mine]); const noticeBy = useMemo(() => noticesByTenant(notices), [notices]);
  const parked = (stage?: string) => stage === 'paused' || stage === 'stopped';
  // an employee's list is their own shops; a name typed finds any shop, so a colleague can be covered for
  const base = useMemo(() => rows.filter((r) => !parked(r.opsStage) && (boss || !mine || lines.has(r.id))), [rows, boss, mine, lines]);
  const all = useMemo(() => base.map((r) => shopLine(r, lines.get(r.id) ?? null, noticeBy.get(r.id) ?? null, today, kind)), [base, lines, noticeBy, today, kind]);
  const counts = useMemo(() => Object.fromEntries(KINDS.map(([k]) => [k, all.filter((s) => s.kinds.includes(k)).length])) as Record<Kind, number>, [all]);
  const shown = useMemo(() => (q.trim() ? rows.filter((r) => named(r.name, q)).map((r) => shopLine(r, lines.get(r.id) ?? null, noticeBy.get(r.id) ?? null, today)) : all.filter((s) => s.kinds.includes(kind))).sort(byNeed), [q, rows, lines, noticeBy, today, all, kind]);
  const renew = useMemo(() => base.reduce((n, r) => { if (!needsRenewal(r.serviceTerm, today)) return n; const x = termStatus(r.serviceTerm, today).state === 'expired' ? 'expired' : 'soon'; return { ...n, [x]: n[x] + 1 }; }, { expired: 0, soon: 0 }), [base, today]);
  const go: TodayDo = {
    enter: (id, name, href) => { void enter(rowOf(id, name), href); }, notice: a.openNotice, shop: setSheet, list: (k) => { setKind(k); setQ(''); show('shops'); }, staff: (id) => { setWho(id); show('staff'); },
    decide: (id, ok) => { void post(`/support/rollout/shops/${id}/owner/decide`, { ok }); }, noContent: (id) => { void post(`/support/shop-start/${id}/off`, {}).then(() => get<{ items: WaitingShop[] }>('/support/shop-start', (r) => setStarts(r.items ?? []))); },
  };
  const todos = todosOf({ posts, starts, desk, notices, team: boss ? team : null, renew }, go, now);
  const closeSheet = useCallback(() => setSheet(null), []); const closePanel = useCallback(() => setPanel(null), []); const changed = useCallback(() => { void loadTeam(); }, [loadTeam]);
  const onEnter = useCallback((id: string, href: string) => { void enter(rowOf(id), href); }, [enter, rowOf]);

  if (!a.ready || a.loading || !token || !user) return <main style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', background: T.bg, color: T.mute }}>Đang tải…</main>;
  const menu = VIEWS.filter(([k]) => boss || k !== 'staff'); const at: View = view === 'staff' && !boss ? 'today' : view; const teamName = (id: string) => board?.groups.find((g) => g.salons.some((s) => s.id === id))?.team ?? ''; const p = panel ? rows.find((r) => r.id === panel) ?? null : null; const nt = notesFor ? rows.find((r) => r.id === notesFor) ?? null : null;
  const item = (on: boolean): CSSProperties => ({ font: 'inherit', fontWeight: on ? 600 : 500, color: T.ink, minHeight: 46, border: 0, borderRadius: 10, background: on ? 'var(--c1e293b)' : 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8, ...(phone ? { flex: '1 0 auto', justifyContent: 'center', padding: '0 10px', fontSize: 14 } : { justifyContent: 'space-between', textAlign: 'left', padding: '0 12px' }) });
  const number = (k: View) => (k === 'today' ? todos.length : k === 'shops' ? counts.all : 0);
  const tools = <ThemeToggle size={38} />; const out = <button type="button" onClick={() => { a.logout(); a.router.replace('/login'); }} style={{ font: 'inherit', fontSize: 14, minHeight: 44, padding: phone ? '0 4px' : '0 12px', border: 0, background: 'none', color: T.mute, cursor: 'pointer', textAlign: 'left' }}>Đăng xuất</button>;
  const nav = <nav aria-label="Menu" style={phone ? { display: 'flex', gap: 2, overflowX: 'auto' } : { display: 'grid', gap: 4 }}>{menu.map(([k, name]) => <button key={k} type="button" aria-current={at === k ? 'page' : undefined} onClick={() => show(k)} style={item(at === k)}><span>{name}</span>{number(k) > 0 && <span style={{ fontSize: 14, fontWeight: 600, color: k === 'today' ? T.warn : T.mute }}>{number(k)}</span>}</button>)}</nav>;
  const back = boss && <a href="/super-admin/tenants" style={{ fontSize: 14, color: T.mute, textDecoration: 'none', minHeight: 44, display: 'inline-flex', alignItems: 'center', padding: phone ? 0 : '0 12px' }}>← Super Admin</a>;
  return (
    <div style={{ minHeight: '100dvh', background: T.bg, color: T.body, fontSize: 15, lineHeight: 1.5, display: phone ? 'block' : 'flex' }}>
      {phone ? <header style={{ position: 'sticky', top: 'env(safe-area-inset-top, 0px)', zIndex: 20, background: T.panel, borderBottom: `1px solid ${T.line}`, padding: '8px max(12px, env(safe-area-inset-left, 0px))' }}><div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}><LumioLogo size={28} sub="Support" /><span style={{ flex: 1 }} />{tools}{out}</div>{nav}</header>
        : <aside style={{ width: 216, flex: 'none', boxSizing: 'border-box', background: T.panel, borderRight: `1px solid ${T.line}`, padding: '20px 12px', position: 'sticky', top: 0, height: '100dvh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 16 }}><div style={{ padding: '0 10px' }}><LumioLogo size={32} sub="Support" /></div>{nav}<span style={{ flex: 1 }} /><div style={{ display: 'flex', gap: 10, padding: '0 10px' }}>{tools}</div><div style={{ display: 'grid' }}>{back}{out}</div></aside>}
      <main style={{ flex: 1, minWidth: 0, boxSizing: 'border-box', padding: phone ? '16px 12px 80px' : '24px 28px 80px' }}><div style={{ maxWidth: 1160, margin: '0 auto', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 16 }}>
        {at === 'today' && <TodayView todos={todos} team={boss ? team : null} go={go} busy={saving || Boolean(a.busy)}>{!boss && mine && <MyShops key={reload} token={token} onOpen={setSheet} reload={reload} given={mine} />}</TodayView>}
        {at === 'staff' && (team ? <StaffView b={team} who={who} busy={saving} onWho={setWho} onDay={setDay} onShop={setSheet} onAssign={(s, u) => { void post(`/support/rollout/shops/${s}/assign`, { userId: u }); }} onSpread={(ids) => { void post('/support/rollout/spread', { userIds: ids }, (r) => `Đã giao ${r.shops} tiệm.`); }} onTarget={(n) => { void post('/support/rollout/target', { target: n }); }} /> : <p style={{ color: T.mute }}>Đang tải…</p>)}
        {at === 'shops' && <ShopsView shops={shown} counts={counts} kind={kind} onKind={setKind} q={q} onQ={setQ} phone={phone} busy={a.busy} mineOnly={!boss} onPanel={setPanel} onSheet={setSheet} onEnter={(id) => { void enter(rowOf(id)); }} />}
        {at === 'tools' && <ToolsView boss={boss} />}
        {at === 'tools' && phone && back}
      </div></main>
      {sheet && <ShopSheet key={sheet} id={sheet} token={token} boss={boss} people={team?.people ?? []} onClose={closeSheet} onChanged={changed} onEnter={onEnter} />}
      {p && <SalonPanel t={p} today={today} phone={phone} team={teamName(p.id)} teams={board?.teams ?? []} canAssign={Boolean(board?.canAssign)} packages={a.packages} notice={noticeBy.get(p.id) ?? null} busy={a.busy === p.id} onClose={closePanel} onEnter={(t, l) => { void enter(t, l); }} onNext={(t, n) => { void a.setNext(t, n); }} onStage={(t, s) => { void a.setStage(t, s); }} onPackage={(t, k) => { void a.setPackage(t, k); }} onTeam={(id, x) => { void a.setTeam(id, x); }} onBot={(t, on) => { void a.setBot(t, on); }} onTerm={a.saveTerm} onRenewal={a.renewal} notesSlot={<PanelNotes notes={p.notes} onOpen={() => setNotesFor(p.id)} />} />}
      {nt && <NotesDialog tenantId={nt.id} salon={nt.name} token={token} phone={phone} onClose={() => setNotesFor(null)} onSummary={(s) => a.setRows((rs) => rs.map((r) => (r.id === nt.id ? { ...r, notes: s } : r)))} />}
      {(a.error || a.note) && <div role="status" style={{ position: 'fixed', left: '50%', transform: 'translateX(-50%)', bottom: 84, zIndex: 90, width: 'max-content', maxWidth: 'min(560px, calc(100vw - 24px))', boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', borderRadius: 12, fontSize: 14, background: T.panel, border: `1px solid ${a.error ? T.warn : T.edge}`, color: a.error ? T.warn : T.ink }}><span style={{ minWidth: 0 }}>{a.error ?? a.note?.text}</span>{!a.error && a.note?.undo && <button type="button" onClick={a.note.undo} style={{ font: 'inherit', fontWeight: 600, minHeight: 36, border: 0, background: 'none', color: T.link, cursor: 'pointer' }}>Hoàn tác</button>}<button type="button" onClick={() => { a.setError(null); a.setNote(null); }} style={{ font: 'inherit', fontWeight: 600, minHeight: 36, border: 0, background: 'none', color: T.mute, cursor: 'pointer' }}>Đóng</button></div>}
    </div>
  );
}
