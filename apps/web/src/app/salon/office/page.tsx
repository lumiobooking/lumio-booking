'use client';

/**
 * Văn phòng AI — the floor (rt329, unannounced).
 *
 * What the owner should get from one look: who is on the team, what each did
 * today, and how a customer moves through the shop (the six-step strip). The
 * map is the picture; the list says the same in rows, and is what a phone,
 * or anyone who asked for less motion, gets first.
 */

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { SalonShell } from '../../../components/SalonShell';
import { useIsMobile } from '../../../lib/responsive';
import { OfficeMap } from '../../../components/office/OfficeMap';
import {
  Agent, AgentBadge, AgentKey, AUTONOMY_LABEL, Card, LinkButton, PageTitle, PreviewNote, ROOM_LABEL, Room, btn, useTeam, useVi,
} from '../../../components/office/OfficeKit';

const VIEW_KEY = 'lumio_office_view';
const STRIP_KEY = 'lumio_office_strip';
const HOME_KEY = 'lumio_office_home';

/** The day's flow, in the order a customer meets it. */
const STEPS: { room: Room; vi: [string, string]; viR?: [string, string]; en: [string, string] }[] = [
  { room: 'marketing', vi: ['Kéo khách mới', 'Mây viết bài, Ngọc dựng video, Khoa chạy quảng cáo'], en: ['Bring new clients', 'Mây writes, Ngọc edits video, Khoa runs ads'] },
  { room: 'phone', vi: ['AI nhận lịch', 'Hà nghe gọi, Vy trả lời chat 24/7'], viR: ['AI nhận đặt bàn', 'Hà nghe gọi, Vy trả lời chat 24/7'], en: ['AI takes bookings', 'Hà answers calls, Vy answers chats 24/7'] },
  { room: 'front', vi: ['Đón khách', 'Lan check-in, thu tiền'], viR: ['Đón khách', 'Lan xếp bàn, thu tiền'], en: ['Welcome', 'Lan checks in and takes payment'] },
  { room: 'floor', vi: ['Làm dịch vụ', 'Nam xếp lịch, chia tua cho thợ'], viR: ['Phục vụ món', 'Nam xếp bàn cho khách'], en: ['Service', 'Nam schedules and shares turns'] },
  { room: 'stock', vi: ['Kho tự trừ', 'Kim trừ vật tư, báo sắp hết'], viR: ['Bếp và kho', 'Kim báo nguyên liệu sắp hết'], en: ['Stock', 'Kim deducts supplies, warns when low'] },
  { room: 'owner', vi: ['Chủ duyệt', 'Thư gom việc, báo cáo 8h sáng'], en: ['Owner approves', 'Thư gathers approvals, 8 a.m. brief'] },
];

function readLS(k: string): string | null { try { return window.localStorage.getItem(k); } catch { return null; } }
function writeLS(k: string, v: string) { try { window.localStorage.setItem(k, v); } catch { /* private window */ } }

export default function OfficePage() {
  return <SalonShell><Inner /></SalonShell>;
}

function Inner() {
  const { vi, L } = useVi();
  const { team, error } = useTeam();
  const phone = useIsMobile();
  const [view, setView] = useState<'map' | 'list'>('map');
  const [strip, setStrip] = useState(true);
  const [home, setHome] = useState<string | null>('x');
  const [selected, setSelected] = useState<AgentKey | null>(null);
  const [step, setStep] = useState(0);
  const [still, setStill] = useState(false);

  useEffect(() => {
    const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    setStill(!!reduce);
    const v = readLS(VIEW_KEY);
    setView(v === 'map' || v === 'list' ? v : (reduce || phone) ? 'list' : 'map');
    setStrip(readLS(STRIP_KEY) !== '0');
    setHome(readLS(HOME_KEY));
  }, [phone]);

  // Walk the six steps, one room lit at a time. Still when motion is reduced.
  useEffect(() => {
    if (still || view !== 'map') return;
    const t = window.setInterval(() => setStep((s) => (s + 1) % STEPS.length), 2600);
    return () => window.clearInterval(t);
  }, [still, view]);

  const restaurant = team?.industry === 'restaurant';
  const agent = useMemo(() => team?.agents.find((a) => a.key === selected) ?? null, [team, selected]);
  const pickView = (v: 'map' | 'list') => { setView(v); writeLS(VIEW_KEY, v); };
  const toggleStrip = () => setStrip((s) => { writeLS(STRIP_KEY, s ? '0' : '1'); return !s; });
  const pickHome = (h: 'office' | 'overview') => { writeLS(HOME_KEY, h); setHome(h); };

  return (
    <div style={{ maxWidth: 1180, margin: '0 auto' }}>
      <PreviewNote />
      <PageTitle
        title={L('Văn phòng AI', 'AI office')}
        sub={L('Đội AI đang làm việc cho tiệm — bấm vào từng người để xem họ làm gì.', 'Your AI team at work — tap anyone to see what they do.')}
        right={(
          <div role="group" aria-label={L('Cách xem', 'View')} style={{ display: 'flex', gap: 6 }}>
            <button type="button" onClick={() => pickView('map')} aria-pressed={view === 'map'} style={btn(view === 'map' ? 'primary' : 'ghost')}>{L('Sơ đồ', 'Map')}</button>
            <button type="button" onClick={() => pickView('list')} aria-pressed={view === 'list'} style={btn(view === 'list' ? 'primary' : 'ghost')}>{L('Danh sách', 'List')}</button>
          </div>
        )}
      />

      {home === null && (
        <Card style={{ marginBottom: 12, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 260px', minWidth: 0 }}>
            <strong style={{ color: 'var(--ce2e8f0)' }}>{L('Mở Lumio vào trang nào?', 'Which page should Lumio open on?')}</strong>
            <div style={{ color: 'var(--c94a3b8)', fontSize: 13, marginTop: 2 }}>{L('Đổi lại lúc nào cũng được trong Cài đặt.', 'You can change this any time in Settings.')}</div>
          </div>
          <button type="button" style={btn('primary')} onClick={() => pickHome('office')}>{L('Văn phòng AI', 'AI office')}</button>
          <button type="button" style={btn()} onClick={() => pickHome('overview')}>{L('Tổng quan như cũ', 'Overview, as before')}</button>
        </Card>
      )}

      <Card style={{ marginBottom: 12, padding: strip ? 14 : '10px 14px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <strong style={{ color: 'var(--ce2e8f0)', fontSize: 14 }}>{L('Quy trình một ngày ở tiệm', 'How a day runs')}</strong>
          <button type="button" onClick={toggleStrip} aria-expanded={strip} style={{ ...btn(), padding: '4px 10px', minHeight: 28, fontSize: 13 }}>{strip ? L('Thu gọn', 'Hide') : L('Xem', 'Show')}</button>
        </div>
        {strip && (
          <ol style={{ listStyle: 'none', padding: 0, margin: '10px 0 0', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
            {STEPS.map((s, i) => {
              const [t, d] = vi ? (restaurant && s.viR ? s.viR : s.vi) : s.en;
              const on = !still && view === 'map' && i === step;
              return (
                <li key={s.room} style={{ padding: '8px 10px', borderRadius: 10, border: `1px solid ${on ? '#6366f1' : 'var(--line)'}`, background: on ? 'var(--c151f38)' : 'transparent', minWidth: 0 }}>
                  <div style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{L('Bước', 'Step')} {i + 1}</div>
                  <div style={{ fontWeight: 600, color: 'var(--ce2e8f0)', fontSize: 14 }}>{t}</div>
                  <div style={{ fontSize: 12, color: 'var(--c94a3b8)', marginTop: 2 }}>{d}</div>
                </li>
              );
            })}
          </ol>
        )}
      </Card>

      {error && <Card style={{ color: 'var(--cfecaca)', marginBottom: 12 }}>{error}</Card>}
      {!team && !error && <Card style={{ color: 'var(--c94a3b8)' }}>{L('Đang mở văn phòng…', 'Opening the office…')}</Card>}

      {team && (
        <div style={{ display: 'grid', gridTemplateColumns: view === 'map' && !phone ? 'minmax(0, 1fr) 300px' : '1fr', gap: 12, alignItems: 'start' }}>
          {view === 'map' ? (
            <Card style={{ padding: 8, minWidth: 0 }}>
              <OfficeMap agents={team.agents} industry={team.industry} vi={vi} selected={selected} onSelect={setSelected} busy={still ? null : STEPS[step].room} />
            </Card>
          ) : (
            <AgentList agents={team.agents} industry={team.industry} onSelect={setSelected} selected={selected} />
          )}
          {(view === 'map' || agent) && <AgentPanel agent={agent} />}
        </div>
      )}
    </div>
  );
}

function AgentList({ agents, industry, onSelect, selected }: { agents: Agent[]; industry: 'salon' | 'restaurant'; onSelect: (k: AgentKey) => void; selected: AgentKey | null }) {
  const { vi } = useVi();
  const rooms: Room[] = ['owner', 'marketing', 'phone', 'front', 'floor', 'stock'];
  return (
    <div style={{ display: 'grid', gap: 12, minWidth: 0 }}>
      {rooms.map((r) => {
        const list = agents.filter((a) => a.room === r);
        if (!list.length) return null;
        return (
          <Card key={r} style={{ padding: 12 }}>
            <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.06em', color: 'var(--c94a3b8)', marginBottom: 8 }}>{ROOM_LABEL[industry][r][vi ? 'vi' : 'en'].toUpperCase()}</div>
            <div style={{ display: 'grid', gap: 6 }}>
              {list.map((a) => (
                <button key={a.key} type="button" onClick={() => onSelect(a.key)} style={{
                  display: 'flex', alignItems: 'center', gap: 10, width: '100%', textAlign: 'left', cursor: 'pointer',
                  padding: '8px 10px', borderRadius: 10, background: selected === a.key ? 'var(--c151f38)' : 'transparent',
                  border: `1px solid ${selected === a.key ? a.color : 'var(--line)'}`, color: 'var(--ce2e8f0)',
                }}>
                  <AgentBadge agent={a} dim={!a.on || a.status !== 'live'} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <strong>{a.name}</strong> <span style={{ color: 'var(--c94a3b8)' }}>· {a.role}</span>
                    <span style={{ display: 'block', fontSize: 12, color: 'var(--c94a3b8)' }}>
                      {a.status === 'soon' ? (vi ? 'Sắp có' : 'Coming soon') : a.today ? `${a.today.n} ${a.today.label}` : a.does[0]}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </Card>
        );
      })}
    </div>
  );
}

function AgentPanel({ agent }: { agent: Agent | null }) {
  const { vi, L } = useVi();
  if (!agent) {
    return (
      <Card>
        <div style={{ color: 'var(--c94a3b8)', fontSize: 14 }}>{L('Bấm vào một người trên sơ đồ để xem họ làm gì hôm nay.', 'Tap someone on the map to see their day.')}</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
          <LinkButton href="/salon/office/approvals">{L('Việc chờ duyệt', 'To approve')}</LinkButton>
          <LinkButton href="/salon/office/brief">{L('Báo cáo 8h', '8 a.m. brief')}</LinkButton>
        </div>
      </Card>
    );
  }
  const lvl = AUTONOMY_LABEL[agent.autonomy];
  return (
    <Card>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <AgentBadge agent={agent} size={42} dim={!agent.on || agent.status !== 'live'} />
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 700, color: 'var(--ce2e8f0)', fontSize: 16 }}>{agent.name}</div>
          <div style={{ color: 'var(--c94a3b8)', fontSize: 13 }}>{agent.role}</div>
        </div>
      </div>
      {agent.status === 'soon' && (
        <div style={{ marginTop: 10, fontSize: 13, color: 'var(--cfde68a)' }}>{L('Bàn làm việc đã có, phần việc đang được xây.', 'The desk is ready; the work is being built.')}</div>
      )}
      {agent.today && (
        <div style={{ marginTop: 12, fontSize: 28, fontWeight: 700, color: 'var(--ce2e8f0)' }}>
          {agent.today.n} <span style={{ fontSize: 14, fontWeight: 400, color: 'var(--c94a3b8)' }}>{agent.today.label}</span>
        </div>
      )}
      <ul style={{ margin: '12px 0 0', paddingLeft: 18, color: 'var(--ccbd5e1)', fontSize: 14, lineHeight: 1.6 }}>
        {agent.does.map((d) => <li key={d}>{d}</li>)}
      </ul>
      <div style={{ marginTop: 12, fontSize: 13, color: 'var(--c94a3b8)' }}>
        {L('Mức tự làm', 'Works alone')}: <strong style={{ color: 'var(--ce2e8f0)' }}>{vi ? lvl.vi : lvl.en}</strong>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
        <Link href={`/salon/office/team#${agent.key}`} style={{ ...btn('primary'), textDecoration: 'none' }}>{L('Hồ sơ & quyền', 'Profile & limits')}</Link>
        {agent.status === 'live' && <LinkButton href={agent.href}>{L('Xem việc thật', 'See the real work')}</LinkButton>}
      </div>
    </Card>
  );
}
