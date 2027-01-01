'use client';

/** rt755 — /agency/rollout, "Triển khai cho khách". A Super Admin sees the whole team first; an employee sees their own shops. */
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { MyShops } from '../../../components/rollout/MyShops';
import { RolloutBoard } from '../../../components/rollout/RolloutBoard';
import { ShopSheet } from '../../../components/rollout/ShopSheet';
import { T, btn, type MineData } from '../../../components/rollout/rollout-ui';
import { apiFetch } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { enterSupportSession } from '../../../lib/support-session';

export default function RolloutPage() {
  const { token, user, ready } = useAuth(); const router = useRouter(); const boss = user?.role === 'SUPER_ADMIN';
  const [tab, setTab] = useState<'team' | 'mine'>('team'); const [open, setOpen] = useState<string | null>(null); const [reload, setReload] = useState(0); const [people, setPeople] = useState<{ id: string; name: string }[]>([]); const [err, setErr] = useState('');
  useEffect(() => { if (ready && (!user || (user.role !== 'SUPPORT' && user.role !== 'SUPER_ADMIN'))) router.replace('/login'); }, [ready, user, router]);
  // a Super Admin, or a support account of the full level, manages the whole team from here
  const [lead, setLead] = useState<boolean | null>(null);
  useEffect(() => { if (!token || !user) return; if (boss) { setLead(true); return; } void apiFetch<MineData>('/support/rollout/mine', { token, quiet: true }).then((r) => setLead(r.lead === true)).catch(() => setLead(false)); }, [token, user, boss]);
  const close = useCallback(() => setOpen(null), []); const changed = useCallback(() => setReload((n) => n + 1), []);
  const enter = useCallback(async (tenantId: string, href: string) => {
    if (!token || !user) return;
    try {
      const r = await apiFetch<{ accessToken: string; tenant: { id: string; name: string; slug: string }; level?: string; custom?: boolean; capabilities?: string[] }>(`/support/enter/${tenantId}`, { method: 'POST', token, body: {} });
      enterSupportSession({ accessToken: r.accessToken, user: { id: user.id, email: user.email, role: 'SALON_ADMIN' as const, tenantId: r.tenant.id, firstName: user.firstName || 'Lumio', lastName: 'Support', supportSession: true, tenantName: r.tenant.name, supportLevel: r.level, supportCustom: r.custom === true, capabilities: r.capabilities } } as never);
      window.location.assign(href);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Chưa vào được tiệm.'); }
  }, [token, user]);
  if (!ready || !token || !user || lead === null) return null; const team = lead && tab === 'team';
  return (
    <main style={{ minHeight: '100dvh', background: T.bg, color: T.body, fontSize: 15, lineHeight: 1.5 }}>
      <div style={{ maxWidth: 1240, margin: '0 auto', paddingBlock: '20px 60px', paddingLeft: 'max(16px, env(safe-area-inset-left, 0px))', paddingRight: 'max(16px, env(safe-area-inset-right, 0px))', display: 'grid', gap: 16 }}>
        <div><a href="/agency" style={{ fontSize: 13, color: T.link, textDecoration: 'none' }}>← Danh sách tiệm</a>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 16px', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 }}><h1 style={{ margin: 0, fontSize: 26, lineHeight: 1.3, fontWeight: 600, color: T.ink }}>{team ? 'Triển khai chương trình cho khách' : 'Tiệm tôi phải gọi hôm nay'}</h1>{lead && <div role="group" aria-label="Chế độ xem" style={{ display: 'flex', gap: 8 }}><button type="button" aria-pressed={tab === 'team'} onClick={() => setTab('team')} style={btn(tab === 'team')}>Cả đội</button><button type="button" aria-pressed={tab === 'mine'} onClick={() => setTab('mine')} style={btn(tab === 'mine')}>Tiệm của tôi</button></div>}</div></div>
        {err && <div role="alert" style={{ color: T.warn }}>{err}</div>}
        {team ? <RolloutBoard token={token} onOpen={setOpen} reload={reload} onPeople={setPeople} /> : <MyShops token={token} onOpen={setOpen} reload={reload} />}
      </div>
      {open && <ShopSheet key={open} id={open} token={token} boss={boss} lead={lead} people={people} onClose={close} onChanged={changed} onEnter={(t, h) => { void enter(t, h); }} />}
    </main>
  );
}
