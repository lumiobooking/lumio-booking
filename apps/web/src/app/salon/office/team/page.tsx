'use client';

/**
 * Văn phòng AI › Đội ngũ (rt329, unannounced).
 *
 * Each assistant's card: what it does, whether it is working yet, and how much
 * it may do without asking. Everyone starts at "Luôn hỏi"; only the owner can
 * loosen that, and an assistant that spends money (ads) never goes past "Tự
 * làm việc nhỏ". Every change is written to the activity log.
 */

import { useState } from 'react';
import Link from 'next/link';
import { SalonShell } from '../../../../components/SalonShell';
import { useAuth } from '../../../../lib/auth';
import { apiFetch } from '../../../../lib/api';
import {
  Agent, AgentBadge, AUTONOMY_LABEL, Autonomy, Card, PageTitle, PreviewNote, ROOM_LABEL, btn, useTeam, useVi,
} from '../../../../components/office/OfficeKit';

const LEVELS: Autonomy[] = ['ask', 'small', 'auto'];

export default function OfficeTeamPage() {
  return <SalonShell><Inner /></SalonShell>;
}

function Inner() {
  const { L } = useVi();
  const { team, error, reload } = useTeam();
  return (
    <div style={{ maxWidth: 1000, margin: '0 auto' }}>
      <PreviewNote />
      <PageTitle title={L('Đội ngũ', 'Team')} sub={L('Mười trợ lý, mỗi người một việc. Anh/chị quyết định ai được tự làm đến đâu.', 'Ten assistants, one job each. You decide how much each may do alone.')} />
      {error && <Card style={{ color: 'var(--cfecaca)' }}>{error}</Card>}
      {!team && !error && <Card style={{ color: 'var(--c94a3b8)' }}>{L('Đang tải…', 'Loading…')}</Card>}
      {team && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: 12 }}>
          {team.agents.map((a) => <AgentCard key={a.key} agent={a} industry={team.industry} canChange={team.canChange} onChanged={reload} />)}
        </div>
      )}
    </div>
  );
}

function AgentCard({ agent, industry, canChange, onChanged }: { agent: Agent; industry: 'salon' | 'restaurant'; canChange: boolean; onChanged: () => void }) {
  const { token } = useAuth();
  const { vi, L } = useVi();
  const [busy, setBusy] = useState(false);
  const max = LEVELS.indexOf(agent.maxAutonomy);

  const save = async (body: { autonomy?: Autonomy; on?: boolean }) => {
    setBusy(true);
    try { await apiFetch(`/ai-office/agents/${agent.key}`, { method: 'PATCH', token, body }); onChanged(); }
    catch { /* toast */ } finally { setBusy(false); }
  };

  return (
    <Card style={{ scrollMarginTop: 80 }}>
      <div id={agent.key} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <AgentBadge agent={agent} size={40} dim={!agent.on || agent.status !== 'live'} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 700, color: 'var(--ce2e8f0)' }}>{agent.name} <span style={{ fontWeight: 400, color: 'var(--c94a3b8)' }}>· {agent.role}</span></div>
          <div style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{ROOM_LABEL[industry][agent.room][vi ? 'vi' : 'en']}</div>
        </div>
        {agent.status === 'soon'
          ? <span style={{ fontSize: 12, padding: '2px 8px', borderRadius: 999, background: 'var(--c78350f)', color: 'var(--cfde68a)' }}>{L('Sắp có', 'Soon')}</span>
          : (
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: 'var(--ccbd5e1)', cursor: canChange ? 'pointer' : 'default' }}>
              <input type="checkbox" checked={agent.on} disabled={!canChange || busy} onChange={(e) => save({ on: e.target.checked })} />
              {agent.on ? L('Đang làm', 'On') : L('Tạm nghỉ', 'Off')}
            </label>
          )}
      </div>

      <ul style={{ margin: '12px 0 0', paddingLeft: 18, color: 'var(--ccbd5e1)', fontSize: 14, lineHeight: 1.6 }}>
        {agent.does.map((d) => <li key={d}>{d}</li>)}
      </ul>

      <fieldset style={{ border: 0, padding: 0, margin: '14px 0 0' }} disabled={!canChange || busy || agent.status !== 'live'}>
        <legend style={{ fontSize: 12, color: 'var(--c94a3b8)', marginBottom: 6 }}>{L('Mức tự làm', 'Works alone')}</legend>
        <div style={{ display: 'grid', gap: 6 }}>
          {LEVELS.map((lv, i) => {
            const t = AUTONOMY_LABEL[lv];
            const locked = i > max;
            const on = agent.autonomy === lv;
            return (
              <label key={lv} style={{
                display: 'flex', gap: 8, alignItems: 'flex-start', padding: '8px 10px', borderRadius: 10,
                border: `1px solid ${on ? agent.color : 'var(--line)'}`, opacity: locked ? 0.5 : 1,
                cursor: locked || !canChange ? 'default' : 'pointer',
              }}>
                <input type="radio" name={`lv-${agent.key}`} checked={on} disabled={locked} onChange={() => save({ autonomy: lv })} style={{ marginTop: 3 }} />
                <span style={{ minWidth: 0 }}>
                  <span style={{ color: 'var(--ce2e8f0)', fontSize: 14, fontWeight: 600 }}>{vi ? t.vi : t.en}</span>
                  <span style={{ display: 'block', color: 'var(--c94a3b8)', fontSize: 12 }}>
                    {locked ? L('Việc tiêu tiền luôn cần anh/chị duyệt.', 'Spending always needs your approval.') : (vi ? t.viDesc : t.enDesc)}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
      {!canChange && <div style={{ fontSize: 12, color: 'var(--c94a3b8)', marginTop: 8 }}>{L('Chỉ chủ tiệm đổi được mức này.', 'Only the owner can change this.')}</div>}

      {agent.status === 'live' && (
        <div style={{ marginTop: 12 }}>
          <Link href={agent.href} style={{ ...btn(), textDecoration: 'none', display: 'inline-block' }}>{L('Xem việc thật', 'See the real work')}</Link>
        </div>
      )}
    </Card>
  );
}
