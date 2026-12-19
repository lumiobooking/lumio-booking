'use client';

/**
 * rt530 — "Việc của tôi hôm nay": the jobs due today in every salon of my
 * team, most urgent first. "Mở" steps into that salon (a support session in
 * this tab, exactly as the agency board does) and lands on the screen where
 * the job is done.
 */
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../../lib/auth';
import { apiFetch } from '../../../lib/api';
import { enterSupportSession } from '../../../lib/support-session';
import { MyDayBoard } from '../../../components/office/TodayBoard';

export default function MyDayPage() {
  const { token, user, ready } = useAuth();
  const router = useRouter();
  useEffect(() => { if (ready && !token) router.replace('/login'); }, [ready, token, router]);

  async function enter(tenantId: string, href: string) {
    if (!token || !user) return;
    const r = await apiFetch<{ accessToken: string; tenant: { id: string; name: string; slug: string }; level?: string; custom?: boolean; capabilities?: string[] }>(
      `/support/enter/${tenantId}`, { method: 'POST', token, body: {} },
    );
    enterSupportSession({
      accessToken: r.accessToken,
      user: {
        id: user.id, email: user.email, role: 'SALON_ADMIN' as const, tenantId: r.tenant.id,
        firstName: user.firstName || 'Lumio', lastName: 'Support', supportSession: true, tenantName: r.tenant.name,
        supportLevel: r.level, supportCustom: r.custom === true, capabilities: r.capabilities,
      },
    } as never);
    window.location.assign(href.startsWith('/salon') ? href : '/salon');
  }

  return (
    <main style={{ maxWidth: 1000, margin: '0 auto', paddingBlock: '20px 60px', paddingLeft: 'max(16px, env(safe-area-inset-left, 0px))', paddingRight: 'max(16px, env(safe-area-inset-right, 0px))' }}>
      <a href="/agency" style={{ fontSize: 13, color: 'var(--ink-link)', textDecoration: 'none' }}>← Danh sách tiệm</a>
      <div style={{ marginTop: 10 }}><MyDayBoard enter={enter} /></div>
    </main>
  );
}
