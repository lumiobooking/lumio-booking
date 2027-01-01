'use client';

/**
 * rt756 — what the agency's pages share: the salons and everything waiting on them, and every button that changes one
 * (team, AI switch, next department, package, stage, term, renewal) or steps into it. The home page and the full table
 * both use this, so a button does the same thing on either.
 */
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../lib/auth';
import { apiFetch } from '../../lib/api';
import { enterSupportSession } from '../../lib/support-session';
import { fresh } from '../../lib/live';
import { fmtDay, todayKey, type ServiceTerm } from '../../lib/agency-term';
import type { InboxItem } from '../../lib/inbox-groups';
import type { TeamNotice } from '../../components/TeamBell';
import { NEXT_LOOK, type Board, type OpsStage, type ServicePackage, type TenantRow, type WorkNext } from './agency-model';

export type Note = { text: string; undo?: () => void };

export function useAgency() {
  const { token, user, ready, logout } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<TenantRow[]>([]);
  const [inbox, setInbox] = useState<InboxItem[]>([]);
  /** Everything a shop wrote that nobody answered — the bell, and a line per row. */
  const [notices, setNotices] = useState<TeamNotice[]>([]);
  const [board, setBoard] = useState<Board | null>(null);
  const [packages, setPackages] = useState<ServicePackage[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<Note | null>(null);
  const today = todayKey();

  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), 7000);
    return () => clearTimeout(t);
  }, [note]);

  useEffect(() => {
    if (!ready) return;
    if (!user || (user.role !== 'SUPPORT' && user.role !== 'SUPER_ADMIN')) {
      router.replace('/login');
      return;
    }
    if (!token) return;
    apiFetch<TenantRow[]>('/support/tenants', { token })
      .then((r) => setRows(r))
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load salons'))
      .finally(() => setLoading(false));
    // How this employee's list is grouped. Separate from the salon rows so a
    // slow group read never delays the list itself.
    apiFetch<Board>('/support/board', { token }).then(setBoard).catch(() => undefined);
    apiFetch<ServicePackage[]>('/support/packages', { token }).then(setPackages).catch(() => undefined);
    // What is waiting, across every salon. Refreshed each minute while the
    // picker is open — this is the screen somebody leaves up on a second
    // monitor, and it has to be right when they glance at it.
    const pull = () => {
      apiFetch<InboxItem[]>(fresh('/support/inbox'), { token }).then(setInbox).catch(() => undefined);
      apiFetch<{ count: number; items: TeamNotice[] }>(fresh('/support/notifications'), { token })
        .then((r) => setNotices(r.items ?? [])).catch(() => undefined);
    };
    pull();
    const t = setInterval(() => { if (document.visibilityState === 'visible') pull(); }, 60_000);
    const onVis = () => { if (document.visibilityState === 'visible') pull(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVis); };
  }, [ready, user, token, router]);

  /**
   * Move a salon onto a team. Refused by the server for anyone but the owner
   * and full-level accounts, so the rule is stated once, where it is enforced.
   */
  async function setTeam(tenantId: string, team: string) {
    if (!token) return;
    setError(null);
    try {
      await apiFetch(`/support/tenants/${encodeURIComponent(tenantId)}/team`, { method: 'POST', token, body: { team } });
      const b = await apiFetch<Board>('/support/board', { token });
      setBoard(b);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không đổi được nhóm');
    }
  }

  /** Bot on/off for one salon. A confirm first: a customer feels this one within the minute. */
  async function setBot(t: TenantRow, on: boolean) {
    if (!token) return;
    const msg = on
      ? `BẬT trợ lý AI trả lời tin nhắn cho ${t.name}? Bot sẽ trả lời khách trên Messenger/Instagram ngay.`
      : `TẮT trợ lý AI của ${t.name}? Page vẫn kết nối để đăng bài; Lumio sẽ không đọc và không trả lời tin nhắn của khách.`;
    if (!window.confirm(msg)) return;
    setError(null);
    try {
      await apiFetch(`/support/tenants/${encodeURIComponent(t.id)}/bot`, { method: 'POST', token, body: { on } });
      const b = await apiFetch<Board>('/support/board', { token });
      setBoard(b);
      setRows((rs) => rs.map((r) => (r.id === t.id ? { ...r, bot: on ? 'on' : 'off' } : r)));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không đổi được trạng thái bot');
    }
  }

  /** Hand a salon to the next department. Optimistic: it snaps back if the server refuses. */
  async function setNext(t: TenantRow, next: WorkNext | '') {
    if (!token || next === (t.workNext ?? '')) return;
    const before = t.workNext ?? '';
    setError(null);
    setRows((rs) => rs.map((r) => (r.id === t.id ? { ...r, workNext: next } : r)));
    try {
      await apiFetch(`/support/tenants/${encodeURIComponent(t.id)}/next`, { method: 'POST', token, body: { next } });
      // Changed straight from the row, so a slip of the finger gets an undo.
      setNote({
        text: `${t.name} → ${next ? NEXT_LOOK[next].label : 'chưa chọn bộ phận'}`,
        undo: () => { setNote(null); void setNext({ ...t, workNext: next }, before); },
      });
    } catch (e) {
      setRows((rs) => rs.map((r) => (r.id === t.id ? { ...r, workNext: before } : r)));
      setError(e instanceof Error ? e.message : 'Không đổi được bộ phận tiếp theo');
    }
  }

  /** Record a salon's service package. Optimistic. */
  async function setPackage(t: TenantRow, pkg: string) {
    if (!token || pkg === (t.servicePackage ?? '')) return;
    const before = t.servicePackage ?? '';
    setError(null);
    setRows((rs) => rs.map((r) => (r.id === t.id ? { ...r, servicePackage: pkg } : r)));
    try {
      await apiFetch(`/support/tenants/${encodeURIComponent(t.id)}/package`, { method: 'POST', token, body: { package: pkg } });
    } catch (e) {
      setRows((rs) => rs.map((r) => (r.id === t.id ? { ...r, servicePackage: before } : r)));
      setError(e instanceof Error ? e.message : 'Không đổi được gói dịch vụ');
    }
  }

  /** Relabel a salon's stage. A label nobody outside the team sees: no confirm, optimistic. */
  async function setStage(t: TenantRow, stage: OpsStage) {
    if (!token || stage === t.opsStage) return;
    const before = t.opsStage;
    setError(null);
    setRows((rs) => rs.map((r) => (r.id === t.id ? { ...r, opsStage: stage } : r)));
    try {
      await apiFetch(`/support/tenants/${encodeURIComponent(t.id)}/stage`, { method: 'POST', token, body: { stage } });
    } catch (e) {
      setRows((rs) => rs.map((r) => (r.id === t.id ? { ...r, opsStage: before } : r)));
      setError(e instanceof Error ? e.message : 'Không đổi được trạng thái');
    }
  }

  const putTerm = (id: string, term: ServiceTerm | null) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, serviceTerm: term } : r)));

  /** Record, change or clear a salon's service term. */
  async function saveTerm(t: TenantRow, body: Record<string, unknown>) {
    if (!token) return;
    setError(null);
    try {
      const r = await apiFetch<{ serviceTerm: ServiceTerm | null }>(`/support/tenants/${encodeURIComponent(t.id)}/term`, { method: 'POST', token, body });
      putTerm(t.id, r.serviceTerm);
      setNote({ text: body.clear ? `Đã xoá thời hạn của ${t.name}.` : `Đã lưu thời hạn của ${t.name}.` });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không lưu được thời hạn');
    }
  }

  /**
   * Told the renewals people / undo / renewed. "Told" is optimistic — it is
   * the one-click action on the row — and offers an undo for a slip.
   */
  async function renewal(t: TenantRow, body: Record<string, unknown>) {
    if (!token) return;
    setError(null);
    const before = t.serviceTerm ?? null;
    if (body.action === 'told' && before) {
      putTerm(t.id, { ...before, renew: { state: 'told', by: user?.email ?? null, at: new Date().toISOString(), forEnd: before.end, ...(body.note ? { note: String(body.note) } : {}) } });
    }
    try {
      const r = await apiFetch<{ serviceTerm: ServiceTerm }>(`/support/tenants/${encodeURIComponent(t.id)}/renewal`, { method: 'POST', token, body });
      putTerm(t.id, r.serviceTerm);
      if (body.action === 'told') setNote({ text: `Đã báo gia hạn: ${t.name}.`, undo: () => { void renewal({ ...t, serviceTerm: r.serviceTerm }, { action: 'undo' }); setNote(null); } });
      if (body.action === 'renewed') setNote({ text: `${t.name} đã gia hạn đến ${fmtDay(r.serviceTerm.end, today, true)}.` });
    } catch (e) {
      putTerm(t.id, before);
      setError(e instanceof Error ? e.message : 'Không cập nhật được gia hạn');
    }
  }

  async function enter(t: TenantRow, landing = '/salon') {
    if (!token || busy) return;
    setBusy(t.id); setError(null);
    try {
      const r = await apiFetch<{
        accessToken: string;
        tenant: { id: string; name: string; slug: string };
        level?: string;
        custom?: boolean;
        capabilities?: string[];
      }>(
        `/support/enter/${t.id}`, { method: 'POST', token, body: {} },
      );
      // Park the support login, activate the salon session. The session user
      // borrows SALON_ADMIN so the salon dashboard works untouched; the
      // supportSession flag drives the banner and unlocks hidden screens.
      //
      // The capability list is the employee's LEVEL, resolved by the server.
      // It is only a drawing instruction: the same level is inside the token,
      // and every request is checked against that copy.
      const session = {
        accessToken: r.accessToken,
        user: {
          id: user!.id,
          email: user!.email,
          role: 'SALON_ADMIN' as const,
          tenantId: r.tenant.id,
          firstName: user!.firstName || 'Lumio',
          lastName: 'Support',
          supportSession: true,
          tenantName: r.tenant.name,
          supportLevel: r.level,
          supportCustom: r.custom === true,
          capabilities: r.capabilities,
        },
      };
      enterSupportSession(session);
      window.location.assign(landing);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not enter this salon');
      setBusy(null);
    }
  }

  /**
   * A push or a bell row on another device said "open salon X at Y": once the
   * salon rows are in we step in without a click. Read once, then cleared
   * from the address bar so a reload does not step in again.
   */
  const autoOpened = useRef(false);
  useEffect(() => {
    if (autoOpened.current || loading || !token) return;
    const sp = new URLSearchParams(window.location.search);
    const id = sp.get('open');
    const to = sp.get('to');
    if (!id) return;
    autoOpened.current = true;
    window.history.replaceState({}, '', window.location.pathname);
    const t = rows.find((x) => x.id === id);
    if (!t) { setError('Không tìm thấy tiệm trong danh sách của bạn.'); return; }
    void enter(t, to && to.startsWith('/salon') ? to : '/salon/content?tab=queue');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, token, rows]);

  /** A bell row: step into that salon and land on the post/thread it names. */
  function openNotice(n: TeamNotice) {
    const t = rows.find((x) => x.id === n.tenantId)
      ?? { id: n.tenantId, name: n.salon, slug: n.slug, status: 'ACTIVE', createdAt: '' };
    void enter(t, n.link);
  }

  return { token, user, ready, logout, router, rows, setRows, inbox, notices, board, setBoard, packages, loading, busy, error, setError, note, setNote, setTeam, setBot, setNext, setPackage, setStage, saveTerm, renewal, enter, openNotice };
}
