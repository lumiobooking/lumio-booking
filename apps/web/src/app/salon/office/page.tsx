'use client';

/**
 * Văn phòng AI — the office (rt332: built to the approved mockup).
 *
 * Desktop / iPad landscape (Main board): a top bar of live counts, the office
 * picture on the left with the person you tap opening a small card on it, and
 * on the right the things waiting for you, what just happened, and a box to
 * hand the team a job. Phone (Mobile board): the picture as a thumbnail that
 * opens full screen, the waiting count, the team room by room, the morning
 * brief, the same job box. Every number comes from the salon's own data.
 */

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { SalonShell } from '../../../components/SalonShell';
import { useAuth } from '../../../lib/auth';
import { apiFetch } from '../../../lib/api';
import { useIsMobile } from '../../../lib/responsive';
import { OfficeScene } from '../../../components/office/OfficeScene';
import { ApprovalCard } from '../../../components/office/ApprovalCard';
import { useVoiceCommand } from '../../../components/office/useVoiceCommand';
import {
  Agent, AgentBadge, AgentKey, ApprovalItem, AUTONOMY_LABEL, Autonomy, describeAction, ROOM_LABEL, Room, roleLabel, useTeam, useVi,
} from '../../../components/office/OfficeKit';

const VIEW_KEY = 'lumio_office_view';
const HOME_KEY = 'lumio_office_home';

interface Entry { id: string; action: string; agent: AgentKey; who: string | null; at: string }

function readLS(k: string): string | null { try { return window.localStorage.getItem(k); } catch { return null; } }
function writeLS(k: string, v: string) { try { window.localStorage.setItem(k, v); } catch { /* private window */ } }

export default function OfficePage() {
  return <SalonShell><Inner /></SalonShell>;
}

function Inner() {
  const { token, user } = useAuth();
  const { vi, L } = useVi();
  const { team, error, reload } = useTeam();
  const phone = useIsMobile();
  const [items, setItems] = useState<ApprovalItem[] | null>(null);
  const [log, setLog] = useState<Entry[]>([]);
  const [selected, setSelected] = useState<AgentKey | null>(null);
  const [view, setView] = useState<'map' | 'list'>('map');
  const [home, setHome] = useState<string | null>('x');
  const [now, setNow] = useState(() => new Date());

  const loadWork = useCallback(async () => {
    if (!token) return;
    const [a, b] = await Promise.all([
      apiFetch<{ items: ApprovalItem[] }>('/ai-office/approvals', { token, quiet: true }).catch(() => null),
      apiFetch<{ items: Entry[] }>('/ai-office/activity?limit=12', { token, quiet: true }).catch(() => null),
    ]);
    if (a) setItems(a.items);
    if (b) setLog(b.items);
  }, [token]);
  useEffect(() => { loadWork(); }, [loadWork]);
  useEffect(() => {
    const v = readLS(VIEW_KEY);
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    setView(v === 'map' || v === 'list' ? v : reduce ? 'list' : 'map');
    setHome(readLS(HOME_KEY));
    const t = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(t);
  }, []);

  const agentOf = useCallback((k: AgentKey) => team?.agents.find((a) => a.key === k), [team]);
  const count = (k: AgentKey) => agentOf(k)?.today?.n ?? 0;
  const working = team?.agents.filter((a) => a.on && a.status === 'live' && (a.today?.n ?? 0) > 0).length ?? 0;
  const waiting = items?.length ?? 0;
  const timeText = now.toLocaleTimeString(vi ? 'vi-VN' : 'en-US', { hour: '2-digit', minute: '2-digit' });
  const dateText = now.toLocaleDateString(vi ? 'vi-VN' : 'en-US', { weekday: 'long', day: 'numeric', month: 'numeric' });
  const salonName = user?.tenantName || '';
  const done = (ref: string) => { setItems((xs) => (xs ?? []).filter((x) => x.ref !== ref)); loadWork(); reload(); };
  const pickView = (v: 'map' | 'list') => { setView(v); writeLS(VIEW_KEY, v); };

  if (error) return <div style={{ padding: 24, color: 'var(--cfecaca)' }}>{error}</div>;
  if (!team) return <div style={{ padding: 24, color: 'var(--c94a3b8)' }}>{L('Đang mở văn phòng…', 'Opening the office…')}</div>;

  const live = { agents: team.agents, waiting, lowStock: count('kim'), appointmentsToday: count('nam'), salonName, timeText };

  if (phone) {
    return (
      <PhoneOffice team={team} live={live} items={items} salonName={salonName} home={home} setHome={(h) => { writeLS(HOME_KEY, h); setHome(h); }} />
    );
  }

  const stats: { n: number; label: string; tone?: 'warn'; href?: string }[] = [
    { n: waiting, label: L('Chờ duyệt', 'To approve'), tone: 'warn', href: '/salon/office/approvals' },
    { n: working, label: L('AI đang làm', 'AI working') },
    { n: count('nam'), label: team.industry === 'restaurant' ? L('Bàn đặt hôm nay', 'Reservations') : L('Lịch hôm nay', 'Bookings today'), href: '/salon/calendar' },
    { n: count('ha'), label: L('Cuộc gọi', 'Calls') },
    { n: count('vy'), label: L('Tin nhắn', 'Chats') },
  ];

  return (
    <div style={{ margin: '-4px 0 0' }}>
      {/* the top bar */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', paddingBottom: 14, borderBottom: '1px solid var(--line)', marginBottom: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 220 }}>
          <span aria-hidden="true" style={{ width: 44, height: 44, borderRadius: 12, background: '#5B3FD9', color: '#fff', fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>{initials(salonName)}</span>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 16, color: 'var(--ce2e8f0)' }}>{salonName || L('Văn phòng AI', 'AI office')}</div>
            <div style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{L('Văn phòng AI', 'AI office')} · {dateText} <span style={{ marginLeft: 6, fontSize: 11, fontWeight: 700, padding: '1px 6px', borderRadius: 6, background: 'var(--c172554)', color: 'var(--c93c5fd)' }}>{L('Chưa công bố', 'Unannounced')}</span></div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', flex: 1, justifyContent: 'flex-end' }}>
          {stats.map((s) => {
            const body = (
              <>
                <div style={{ fontSize: 22, fontWeight: 700, color: s.tone === 'warn' && s.n > 0 ? 'var(--cfbbf24)' : 'var(--ce2e8f0)', lineHeight: 1.1 }}>{s.n}</div>
                <div style={{ fontSize: 13, color: s.tone === 'warn' && s.n > 0 ? 'var(--cfbbf24)' : 'var(--c94a3b8)' }}>{s.label}</div>
              </>
            );
            const st = { minWidth: 92, padding: '8px 12px', borderRadius: 12, textDecoration: 'none', border: `1px solid ${s.tone === 'warn' && s.n > 0 ? '#F59E0B' : 'var(--line)'}`, background: s.tone === 'warn' && s.n > 0 ? 'var(--c451a03)' : 'var(--c111827)' } as const;
            return s.href ? <Link key={s.label} href={s.href} style={st}>{body}</Link> : <div key={s.label} style={st}>{body}</div>;
          })}
        </div>
      </div>

      {home === null && <HomeChoice onPick={(h) => { writeLS(HOME_KEY, h); setHome(h); }} />}

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(300px, 380px)', gap: 20, alignItems: 'start' }}>
        {/* left: the office */}
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
            <div role="group" style={{ display: 'inline-flex', padding: 4, borderRadius: 12, background: 'var(--c1e293b)' }}>
              {(['map', 'list'] as const).map((v) => (
                <button key={v} type="button" aria-pressed={view === v} onClick={() => pickView(v)} style={{
                  padding: '7px 14px', borderRadius: 9, border: 0, cursor: 'pointer', fontSize: 14, fontWeight: 600,
                  background: view === v ? 'var(--c111827)' : 'transparent', color: view === v ? 'var(--ce2e8f0)' : 'var(--c94a3b8)',
                  boxShadow: view === v ? '0 1px 2px rgba(16,24,40,.12)' : 'none',
                }}>{v === 'map' ? L('Bản đồ văn phòng', 'Office map') : L('Danh sách', 'List')}</button>
              ))}
            </div>
            <span style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{L('Bấm vào nhân viên để xem hồ sơ', 'Tap anyone to see their card')}</span>
          </div>

          {view === 'map' ? (
            <div style={{ position: 'relative', borderRadius: 18, overflow: 'hidden', boxShadow: '0 1px 2px rgba(16,24,40,.06), 0 8px 24px rgba(16,24,40,.06)' }}>
              <OfficeScene industry={team.industry} live={live} selected={selected} onSelect={(k) => setSelected((s) => (s === k ? null : k))} vi={vi} />
              {selected && agentOf(selected) && (
                <div style={{ position: 'absolute', right: 14, top: 14, width: 260, maxWidth: 'calc(100% - 28px)' }}>
                  <AgentPop agent={agentOf(selected)!} canChange={team.canChange} onClose={() => setSelected(null)} onChanged={reload} />
                </div>
              )}
            </div>
          ) : (
            <RoomList team={team} onPick={(k) => setSelected(k)} selected={selected} />
          )}
        </div>

        {/* right: the work */}
        <aside style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 12, position: 'sticky', top: 12 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
            <h2 style={{ margin: 0, fontSize: 18, color: 'var(--ce2e8f0)' }}>{L('Việc chờ duyệt', 'Waiting for you')} ({waiting})</h2>
            <Link href="/salon/office/approvals" style={{ fontSize: 14, color: 'var(--ca5b4fc)' }}>{L('Xem tất cả', 'See all')}</Link>
          </div>
          {items === null && <div style={{ color: 'var(--c94a3b8)', fontSize: 14 }}>{L('Đang gom việc…', 'Gathering…')}</div>}
          {items && items.length === 0 && (
            <div style={{ border: '1px dashed var(--line)', borderRadius: 14, padding: 18, textAlign: 'center', color: 'var(--c94a3b8)', fontSize: 14 }}>{L('Không còn việc nào chờ duyệt.', 'Nothing waiting.')}</div>
          )}
          {(items ?? []).slice(0, 2).map((it) => <ApprovalCard key={it.ref} item={it} agent={agentOf(it.agent)} onDone={done} compact />)}
          {waiting > 2 && <Link href="/salon/office/approvals" style={{ fontSize: 14, color: 'var(--ca5b4fc)' }}>+{waiting - 2} {L('việc nữa', 'more')}</Link>}

          <div>
            <h3 style={{ margin: '6px 0 6px', fontSize: 15, color: 'var(--ce2e8f0)' }}>{L('Vừa xong', 'Just done')}</h3>
            {log.length === 0 && <div style={{ fontSize: 14, color: 'var(--c94a3b8)' }}>{L('Chưa có gì hôm nay.', 'Nothing yet today.')}</div>}
            <div style={{ display: 'grid', gap: 2 }}>
              {log.slice(0, 5).map((e) => (
                <div key={e.id} style={{ display: 'grid', gridTemplateColumns: '48px 1fr', gap: 8, fontSize: 14, padding: '6px 0' }}>
                  <span style={{ color: 'var(--c94a3b8)' }}>{new Date(e.at).toLocaleTimeString(vi ? 'vi-VN' : 'en-US', { hour: '2-digit', minute: '2-digit' })}</span>
                  <span style={{ color: 'var(--ce2e8f0)', minWidth: 0 }}>{agentOf(e.agent)?.name ?? ''} {describeAction(e.action, vi).toLowerCase()}</span>
                </div>
              ))}
            </div>
          </div>

          <AssignBox agents={team.agents} onDone={loadWork} />
        </aside>
      </div>
    </div>
  );
}

function initials(name: string): string {
  const w = String(name || 'AI').trim().split(/\s+/).filter(Boolean);
  return ((w[0]?.[0] ?? 'A') + (w[1]?.[0] ?? '')).toUpperCase();
}

function HomeChoice({ onPick }: { onPick: (h: 'office' | 'overview') => void }) {
  const { L } = useVi();
  return (
    <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', padding: '12px 14px', borderRadius: 14, border: '1px solid var(--line)', background: 'var(--c111827)', marginBottom: 14 }}>
      <div style={{ flex: '1 1 260px', minWidth: 0 }}>
        <strong style={{ color: 'var(--ce2e8f0)' }}>{L('Mở Lumio vào trang nào?', 'Which page should Lumio open on?')}</strong>
        <div style={{ color: 'var(--c94a3b8)', fontSize: 13, marginTop: 2 }}>{L('Đổi lại lúc nào cũng được.', 'You can change this any time.')}</div>
      </div>
      <button type="button" onClick={() => onPick('office')} style={{ padding: '8px 14px', borderRadius: 10, border: 0, background: '#5B3FD9', color: '#fff', fontWeight: 600, cursor: 'pointer' }}>{L('Văn phòng AI', 'AI office')}</button>
      <button type="button" onClick={() => onPick('overview')} style={{ padding: '8px 14px', borderRadius: 10, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--ce2e8f0)', fontWeight: 600, cursor: 'pointer' }}>{L('Tổng quan như cũ', 'Overview, as before')}</button>
    </div>
  );
}

/** The small card that opens on the map: who, what today, how much alone. */
function AgentPop({ agent, canChange, onClose, onChanged }: { agent: Agent; canChange: boolean; onClose: () => void; onChanged: () => void }) {
  const { token } = useAuth();
  const { vi, L } = useVi();
  const [busy, setBusy] = useState(false);
  const levels: Autonomy[] = ['ask', 'small'];
  const set = async (lv: Autonomy) => {
    if (!canChange || busy || lv === agent.autonomy) return;
    setBusy(true);
    try { await apiFetch(`/ai-office/agents/${agent.key}`, { method: 'PATCH', token, body: { autonomy: lv } }); onChanged(); }
    catch { /* toast */ } finally { setBusy(false); }
  };
  return (
    <div style={{ background: '#FFFFFF', color: '#1F2430', borderRadius: 16, padding: 14, boxShadow: '0 8px 30px rgba(16,24,40,.18)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <AgentBadge agent={agent} size={36} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 15 }}>{agent.name} · {roleLabel(agent, vi)}</div>
          <Link href={`/salon/office/team#${agent.key}`} style={{ fontSize: 12, color: '#5B3FD9' }}>{L('Xem hồ sơ', 'See profile')}</Link>
        </div>
        <button type="button" onClick={onClose} aria-label={L('Đóng', 'Close')} style={{ border: 0, background: 'transparent', fontSize: 18, cursor: 'pointer', color: '#6B7280' }}>×</button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginTop: 10 }}>
        <div style={{ background: '#F4F5F7', borderRadius: 10, padding: '8px 6px', textAlign: 'center' }}>
          <div style={{ fontWeight: 700, fontSize: 18 }}>{agent.status === 'soon' ? '—' : agent.today?.n ?? 0}</div>
          <div style={{ fontSize: 11, color: '#6B7280' }}>{agent.status === 'soon' ? L('sắp có', 'coming') : agent.today?.label ?? L('hôm nay', 'today')}</div>
        </div>
        <div style={{ background: '#F4F5F7', borderRadius: 10, padding: '8px 6px', textAlign: 'center' }}>
          <div style={{ fontWeight: 700, fontSize: 18 }}>{agent.does.length}</div>
          <div style={{ fontSize: 11, color: '#6B7280' }}>{L('việc phụ trách', 'jobs')}</div>
        </div>
      </div>
      {!agent.controls && <div style={{ marginTop: 10, fontSize: 12, color: '#6B7280' }}>{L('Làm trực tiếp với khách, không cần chờ duyệt.', 'Works live with clients.')}</div>}
      {agent.controls && <div style={{ display: 'flex', padding: 3, borderRadius: 10, background: '#F4F5F7', marginTop: 10 }}>
        {levels.map((lv) => (
          <button key={lv} type="button" disabled={!canChange || busy} onClick={() => set(lv)} aria-pressed={agent.autonomy === lv} style={{
            flex: 1, padding: '7px 4px', borderRadius: 8, border: 0, fontSize: 12, fontWeight: 600, cursor: canChange ? 'pointer' : 'default',
            background: agent.autonomy === lv ? '#FFFFFF' : 'transparent', color: agent.autonomy === lv ? '#1F2430' : '#6B7280',
            boxShadow: agent.autonomy === lv ? '0 1px 2px rgba(16,24,40,.12)' : 'none',
          }}>{vi ? AUTONOMY_LABEL[lv].vi : AUTONOMY_LABEL[lv].en}</button>
        ))}
      </div>}
    </div>
  );
}

/** The office as rooms and rows — the phone's view, and the one with no motion. */
function RoomList({ team, onPick, selected }: { team: { industry: 'salon' | 'restaurant'; agents: Agent[] }; onPick: (k: AgentKey) => void; selected: AgentKey | null }) {
  const { vi, L } = useVi();
  const groups: { title: string; rooms: Room[] }[] = [
    { title: L('Phòng CEO', 'CEO office'), rooms: ['owner'] },
    { title: L('Tiếp đón & CSKH', 'Reception & care'), rooms: ['front', 'phone'] },
    { title: L('Phòng Marketing', 'Marketing'), rooms: ['marketing'] },
    { title: L('Vận hành', 'Operations'), rooms: ['floor', 'stock'] },
  ];
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      {groups.map((g) => {
        const list = team.agents.filter((a) => g.rooms.includes(a.room));
        const busy = list.some((a) => (a.today?.n ?? 0) > 0);
        return (
          <div key={g.title} style={{ border: '1px solid var(--line)', borderRadius: 14, padding: 12, background: 'var(--c111827)', borderLeft: `4px solid ${list[0]?.color ?? '#7A5AF8'}` }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
              <strong style={{ color: 'var(--ce2e8f0)', fontSize: 16 }}>{g.title}</strong>
              <span style={{ color: 'var(--c94a3b8)', fontSize: 13 }}>{list.length} {L('nhân viên', 'staff')}</span>
              <span style={{ flex: 1 }} />
              <span style={{ fontSize: 12, fontWeight: 600, color: busy ? 'var(--c86efac)' : 'var(--c94a3b8)' }}>● {busy ? L('Đang làm', 'Working') : L('Đang chờ', 'Idle')}</span>
            </div>
            <div style={{ display: 'grid', gap: 4, marginTop: 8 }}>
              {list.map((a) => (
                <button key={a.key} type="button" onClick={() => onPick(a.key)} style={{
                  display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left', padding: '6px 8px', borderRadius: 10, cursor: 'pointer',
                  border: `1px solid ${selected === a.key ? a.color : 'transparent'}`, background: 'transparent', color: 'var(--ce2e8f0)',
                }}>
                  <AgentBadge agent={a} size={28} dim={!a.on || a.status !== 'live'} />
                  <span style={{ flex: 1, minWidth: 0, fontSize: 14 }}>
                    <strong>{a.name}</strong> <span style={{ color: 'var(--c94a3b8)' }}>· {roleLabel(a, vi)}</span>
                  </span>
                  <span style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>
                    {a.status === 'soon' ? (vi ? 'sắp có' : 'coming') : a.today ? `${a.today.n} ${a.today.label}` : ''}
                  </span>
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function AssignBox({ agents, onDone }: { agents: Agent[]; onDone: () => void }) {
  const { token } = useAuth();
  const { vi, L } = useVi();
  const [agent, setAgent] = useState<AgentKey>('thu');
  const [text, setText] = useState('');
  const [sent, setSent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const live = useMemo(() => agents.filter((a) => a.status === 'live'), [agents]);
  // rt353: say the job; the words land in the box to read and send.
  const voice = useVoiceCommand(token ?? null, vi, (words, who) => {
    setText(words); setSent(null);
    if (who && live.some((a) => a.key === who)) setAgent(who as AgentKey);
  });
  const listening = voice.state === 'listening';
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    try {
      const r = await apiFetch<{ drafted?: boolean; reply?: string; status?: string }>('/ai-office/assign', { method: 'POST', token, body: { agent, text } });
      setSent(r?.reply || L(`Đã giao cho ${live.find((a) => a.key === agent)?.name ?? ''}.`, 'Handed over.'));
      setText(''); onDone();
    } catch { /* toast */ } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} style={{ border: '1px solid var(--line)', borderRadius: 14, padding: 8, background: 'var(--c111827)', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 6 }}>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <select value={agent} onChange={(e) => setAgent(e.target.value as AgentKey)} aria-label={L('Giao cho', 'Hand to')} style={{ border: 0, background: 'transparent', color: 'var(--c94a3b8)', fontSize: 13, maxWidth: 84, flexShrink: 0 }}>
          {live.map((a) => <option key={a.key} value={a.key}>{L('Cho', 'To')} {a.name}</option>)}
        </select>
        <input size={1} value={text} onChange={(e) => { setText(e.target.value); setSent(null); }} maxLength={1000}
          placeholder={listening ? L(`Đang nghe… ${voice.secs}s`, `Listening… ${voice.secs}s`)
            : voice.state === 'reading' ? L('Đang chép lời…', 'Writing it down…')
            : L('Gõ hoặc nói việc cần giao…', 'Type or say the job…')}
          style={{ flex: 1, minWidth: 0, border: 0, outline: 'none', background: 'transparent', color: 'var(--ce2e8f0)', fontSize: 15, padding: '10px 4px' }} />
        <button type="button" onClick={() => (listening ? voice.stop() : void voice.start())} disabled={voice.state === 'reading' || busy}
          aria-label={listening ? L('Dừng ghi âm', 'Stop recording') : L('Nói để giao việc', 'Speak a job')} aria-pressed={listening}
          title={listening ? L('Dừng', 'Stop') : L('Bấm rồi nói: “Mây ơi, đăng bài khuyến mãi cuối tuần”', 'Tap and say: “Mây, post this weekend’s offer”')}
          style={{ width: 44, height: 44, flexShrink: 0, borderRadius: 12, border: listening ? 0 : '1px solid var(--line)', background: listening ? '#DC2626' : 'transparent', color: listening ? '#fff' : 'var(--ce2e8f0)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', opacity: voice.state === 'reading' ? 0.5 : 1, animation: listening ? 'lumio-mic-pulse 1.2s ease-in-out infinite' : undefined }}>
          {listening
            ? <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" /></svg>
            : <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 10a7 7 0 0 0 14 0M12 17v5M8 22h8" /></svg>}
        </button>
        <button type="submit" disabled={busy || !text.trim()} aria-label={L('Gửi', 'Send')} style={{ width: 44, height: 44, borderRadius: 12, border: 0, background: '#5B3FD9', color: '#fff', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z" /></svg>
        </button>
      </div>
      {sent && <div role="status" style={{ fontSize: 13, color: 'var(--c86efac)', padding: '0 6px 4px' }}>{sent}</div>}
      {listening && <div role="status" style={{ fontSize: 13, color: 'var(--c94a3b8)', padding: '0 6px 2px' }}>{L('Nói xong bấm ■ — ví dụ: “Mây ơi, đăng bài khuyến mãi cuối tuần”.', 'Tap ■ when done — e.g. “Mây, post this weekend’s offer”.')}</div>}
      {voice.error && <div role="alert" style={{ fontSize: 13, color: 'var(--ink-warn)', padding: '0 6px 4px' }}>{voice.error}</div>}
      {text && !sent && !busy && voice.state === 'idle' && <div style={{ fontSize: 12, color: 'var(--c94a3b8)', padding: '0 6px 2px' }}>{L('Xem lại rồi bấm gửi — sửa chữ nếu nghe sai.', 'Check the words, then send — fix anything misheard.')}</div>}
      <style dangerouslySetInnerHTML={{ __html: '@keyframes lumio-mic-pulse{0%,100%{box-shadow:0 0 0 0 rgba(220,38,38,.55)}50%{box-shadow:0 0 0 7px rgba(220,38,38,0)}}' }} />
    </form>
  );
}

/** The phone: thumbnail → full screen, the waiting count, the team by room, the brief, the job box. */
function PhoneOffice({ team, live, items, salonName, home, setHome }: {
  team: { industry: 'salon' | 'restaurant'; agents: Agent[]; canChange: boolean };
  live: Parameters<typeof OfficeScene>[0]['live'];
  items: ApprovalItem[] | null; salonName: string; home: string | null; setHome: (h: 'office' | 'overview') => void;
}) {
  const { vi, L } = useVi();
  const [full, setFull] = useState(false);
  const [selected, setSelected] = useState<AgentKey | null>(null);
  const waiting = items?.length ?? 0;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span aria-hidden="true" style={{ width: 40, height: 40, borderRadius: 12, background: '#5B3FD9', color: '#fff', fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>{initials(salonName)}</span>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 18, color: 'var(--ce2e8f0)' }}>{L('Văn phòng AI', 'AI office')}</div>
          <div style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{salonName} · {team.agents.length} {L('nhân viên AI', 'AI staff')}</div>
        </div>
      </div>
      {home === null && <HomeChoice onPick={setHome} />}

      <div style={{ position: 'relative', borderRadius: 16, overflow: 'hidden' }}>
        <OfficeScene industry={team.industry} live={live} steps={false} vi={vi} />
        <button type="button" onClick={() => setFull(true)} style={{ position: 'absolute', right: 10, bottom: 10, padding: '8px 12px', borderRadius: 10, border: 0, background: 'rgba(31,36,48,.85)', color: '#fff', fontWeight: 600, fontSize: 13 }}>{L('Mở toàn màn hình', 'Full screen')}</button>
      </div>

      <Link href="/salon/office/approvals" style={{
        display: 'flex', alignItems: 'center', gap: 10, padding: '14px 16px', borderRadius: 14, textDecoration: 'none',
        border: `1px solid ${waiting ? '#F59E0B' : 'var(--line)'}`, background: waiting ? 'var(--c451a03)' : 'var(--c111827)',
      }}>
        <span style={{ width: 30, height: 30, borderRadius: '50%', background: waiting ? '#B45309' : '#64748b', color: '#fff', fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>{waiting}</span>
        <span style={{ flex: 1, fontWeight: 600, fontSize: 16, color: waiting ? 'var(--cfbbf24)' : 'var(--ce2e8f0)' }}>{L('Việc chờ duyệt', 'Waiting for you')}</span>
        <span style={{ fontWeight: 600, color: waiting ? 'var(--cfbbf24)' : 'var(--c94a3b8)' }}>{L('Xem', 'See')} ›</span>
      </Link>

      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
        <strong style={{ color: 'var(--ce2e8f0)' }}>{L('Đội AI theo phòng', 'Team by room')}</strong>
        <span style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{team.agents.filter((a) => (a.today?.n ?? 0) > 0).length} {L('đang làm', 'working')}</span>
      </div>
      <RoomList team={team} onPick={setSelected} selected={selected} />

      <Link href="/salon/office/brief" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 14px', borderRadius: 14, border: '1px solid var(--line)', background: 'var(--c151f38)', color: 'var(--ce2e8f0)', textDecoration: 'none', fontSize: 14 }}>
        <strong style={{ flex: 1 }}>{L('Bản tin 8h sáng nay', 'This morning’s brief')}</strong>
        <span style={{ color: 'var(--ca5b4fc)', fontWeight: 600 }}>{L('Đọc', 'Read')} ›</span>
      </Link>

      <AssignBox agents={team.agents} onDone={() => undefined} />

      {full && (
        <div role="dialog" aria-modal="true" aria-label={L('Bản đồ văn phòng', 'Office map')} style={{ position: 'fixed', inset: 0, zIndex: 1000, background: '#ECEFF3', overflow: 'auto' }}>
          <button type="button" onClick={() => setFull(false)} style={{ position: 'fixed', right: 12, top: 'calc(env(safe-area-inset-top, 0px) + 12px)', zIndex: 1001, padding: '8px 14px', borderRadius: 10, border: 0, background: '#1F2430', color: '#fff', fontWeight: 600 }}>{L('Đóng', 'Close')}</button>
          <div style={{ width: 960, overflow: 'hidden' }}>
            <OfficeScene industry={team.industry} live={live} vi={vi} selected={selected} onSelect={setSelected} />
          </div>
        </div>
      )}
    </div>
  );
}
