'use client';

/**
 * The salon's own screen — the only one a client account really lives in.
 *
 * ONE SCREEN: THE MONTH
 *
 * It used to be two tabs ("your jobs", "approve posts") over a long scroll
 * of boxes; see ClientPlan for what that cost and what replaced it. This
 * file is auth and fetch plumbing only: the review feed's fetchers (shared
 * with the group-chat link, so the two doors cannot drift apart), the push
 * prompt, the team chat window, and the calendar screen itself.
 */

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { SalonShell } from '../../../components/SalonShell';
import { type ReviewApi, type ReviewFeed, type ReviewMsg } from '../../../components/PostReview';
import { TeamChatWindow } from '../../../components/ContentChat';
import { ClientPlan } from '../../../components/ClientPlan';
import { OwnerPosts } from '../../../components/OwnerPosts';
import { PlanLinkButton } from '../../../components/PlanLinkButton';
import { PushEnable } from '../../../components/PushEnable';
import { useAuth } from '../../../lib/auth';
import { apiFetch, apiUploadForm } from '../../../lib/api';
import { useLang } from '../../../lib/i18n';

export default function ApprovePostsPage() {
  return (
    <SalonShell>
      <Inner />
    </SalonShell>
  );
}

function Inner() {
  const { token, user } = useAuth();
  const team = Boolean(user?.supportSession) || user?.role === 'SUPER_ADMIN';
  const { lang } = useLang();
  const vi = lang === 'vi';

  // The shop's way of reaching the team without a post to hang the question on.
  const [chatUnread, setChatUnread] = useState(0);
  // rt393k: the team sees what the owner sees by default (that is the screen being sold);
  // the full planner is one tap away. Remembered on this device.
  const [teamView, setTeamView] = useState<'owner' | 'tools'>('owner');
  useEffect(() => { try { if (localStorage.getItem('lumio_posts_view') === 'tools') setTeamView('tools'); } catch { /* default */ } }, []);
  const pickView = (v: 'owner' | 'tools') => { setTeamView(v); try { localStorage.setItem('lumio_posts_view', v); } catch { /* fine */ } };

  useEffect(() => {
    if (!token) return;
    let off = false;
    apiFetch<{ bySubject?: Record<string, number> }>('/content/chat/unread', { token })
      .then((u) => { if (!off) setChatUnread(u?.bySubject?.general ?? 0); })
      .catch(() => { /* the button still opens; only the badge is missing */ });
    return () => { off = true; };
  }, [token]);

  const api = useMemo<ReviewApi>(() => ({
    needsName: false, // the account IS the name
    feed: () => apiFetch<ReviewFeed>('/content/review', { token }),
    approve: (postId) => apiFetch(`/content/review/${postId}/approve`, { method: 'POST', token }),
    comments: async (postId) => {
      const r = await apiFetch<{ messages: ReviewMsg[] }>(`/content/chat?subject=${encodeURIComponent(`post:${postId}`)}`, { token });
      return { messages: r?.messages ?? [] };
    },
    comment: (postId, body) => apiFetch('/content/chat', { method: 'POST', token, body: { subject: `post:${postId}`, body } }),
    // A photo with a note: the same store the "send photos/clips" box uses (tenant from the token).
    // rt344b: the trending samples, picked from inside the app (the account is the name).
    samples: () => apiFetch('/content/trend-samples', { token }),
    pickSample: (id, _name, note) => apiFetch(`/content/trend-samples/${encodeURIComponent(id)}/pick`, { method: 'POST', token, body: { note } }),
    unpickSample: (id) => apiFetch(`/content/trend-samples/${encodeURIComponent(id)}/unpick`, { method: 'POST', token }),
    upload: async (file) => {
      const form = new FormData();
      form.append('file', file);
      const r = await apiUploadForm<{ url: string }>('/uploads/media', form, token);
      return r?.url ?? '';
    },
  }), [token]);

  // The calendar wants every pixel a laptop gives it: seven readable days.
  return (
    <div style={{ maxWidth: 1480, margin: '0 auto' }}>
      {/* The one place an owner opens on purpose, so the one place to ask for
          push: "the team fixed your post" then reaches their phone. Renders
          nothing once enabled or where push is unavailable. */}
      <PushEnable about="posts" />

      {/* The Lumio team, in the shop's support session: the no-login link to
          hand the owner, right where the posts wait (asked "link gởi khách
          duyệt đâu" from this screen). Owners never see it. */}
      {team && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          <div role="tablist" aria-label={vi ? 'Cách xem' : 'View'} style={{ display: 'flex', gap: 4, padding: 4, borderRadius: 12, background: 'var(--c334155)' }}>
            {([['owner', vi ? 'Màn chủ tiệm' : 'Owner view'], ['tools', vi ? 'Công cụ đội Lumio' : 'Team tools']] as const).map(([k, label]) => (
              <button key={k} type="button" role="tab" aria-selected={teamView === k} onClick={() => pickView(k)}
                style={{ minHeight: 36, padding: '0 12px', border: 0, borderRadius: 9, fontFamily: 'inherit', fontSize: 14, fontWeight: 700, cursor: 'pointer', background: teamView === k ? 'var(--c0f172a)' : 'transparent', color: teamView === k ? 'var(--ce2e8f0)' : 'var(--c94a3b8)' }}>{label}</button>
            ))}
          </div>
          {/* rt422: the two things the client link also shows are written from here — asked "không biết là nội dung đưa vào chỗ nào" */}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <Link href="/salon/office/eval" style={{ minHeight: 40, padding: '0 14px', borderRadius: 10, border: '1px solid var(--c334155)', display: 'inline-flex', alignItems: 'center', fontSize: 14, fontWeight: 700, textDecoration: 'none', color: 'inherit' }}>{vi ? 'Viết đánh giá & kế hoạch' : 'Write assessment & plan'}</Link>
            <Link href="/salon/office/report" style={{ minHeight: 40, padding: '0 14px', borderRadius: 10, border: '1px solid var(--c334155)', display: 'inline-flex', alignItems: 'center', fontSize: 14, fontWeight: 700, textDecoration: 'none', color: 'inherit' }}>{vi ? 'Báo cáo' : 'Report'}</Link>
            <PlanLinkButton token={token} vi={vi} label={vi ? 'Link gửi khách duyệt' : 'Client approval link'} />
          </div>
        </div>
      )}

      {/* rt392: the owner gets the plain "Bài đăng" screen; the team keeps the full planner */}
      {team && teamView === 'tools'
        ? <ClientPlan token={token} vi={vi} api={api} canPickSamples />
        : <OwnerPosts token={token} vi={vi} api={api} canPickSamples={team || user?.role === 'SALON_ADMIN'} />}

      <TeamChatWindow token={token} unread={chatUnread} vi={vi} />
    </div>
  );
}
