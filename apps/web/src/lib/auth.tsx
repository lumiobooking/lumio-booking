'use client';

import { claimTenantCache } from './tenant-ui-cache';
import { resetUiIndustry } from './ui-industry';
import { createContext, useContext, useEffect, useRef, useState, ReactNode } from 'react';
import { apiFetch, setUnauthorizedHandler, setSessionTenant } from './api';
import { readSession, clearAllSessions, AUTH_KEY, leaveSupportSession, planForRefusal, renewSupportSession } from './support-session';

export type UserRole = 'SUPER_ADMIN' | 'SALON_ADMIN' | 'STAFF' | 'SUPPORT';

export type StaffRole = 'MANAGER' | 'RECEPTIONIST' | 'TECHNICIAN' | 'WAITER' | 'KITCHEN' | 'CHAT';

export interface AuthUser {
  id: string;
  email: string;
  role: UserRole;
  tenantId: string | null;
  firstName?: string | null;
  lastName?: string | null;
  staffRole?: StaffRole | null;
  capabilities?: string[]; // feature permissions (absent on older sessions)
  // Lumio SUPPORT staff working inside one salon on a short-lived session.
  supportSession?: boolean;
  tenantName?: string; // shown in the support banner
  /** SUPPORT sessions: how much of the salon this employee may see. */
  supportLevel?: string;
  /**
   * SUPPORT sessions: true when this employee's own ticked list is in force
   * instead of the level's preset. Only the banner reads it — `capabilities` is
   * what actually shapes the menu, and the token is what the API checks.
   */
  supportCustom?: boolean;
}

export interface LoginResponse {
  accessToken: string;
  user: AuthUser;
}

interface AuthState {
  token: string | null;
  user: AuthUser | null;
  ready: boolean; // true once we've read persisted state
  login: (email: string, password: string, captchaToken?: string) => Promise<AuthUser>;
  /** rt200: take a session the server issued another way (Đăng nhập với Facebook). */
  adopt: (res: LoginResponse) => AuthUser;
  logout: () => void;
}

const STORAGE_KEY = AUTH_KEY;
const AuthContext = createContext<AuthState | null>(null);

/** rt250: the device's cached facts about a business belong to that business only. */
function ownCache(tenantId: string | null | undefined) {
  try { if (typeof window !== 'undefined' && claimTenantCache(window.localStorage, tenantId)) resetUiIndustry(); } catch { /* storage refused */ }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [ready, setReady] = useState(false);
  const using = useRef<string | null>(null); using.current = token;

  // Restore the session on first mount: this tab's own salon session (Lumio
  // Support working inside one salon — per tab, see support-session.ts), else
  // the login every tab shares.
  useEffect(() => {
    const parsed = readSession();
    if (parsed) {
      setToken(parsed.accessToken);
      setUser(parsed.user as unknown as AuthUser);
      setSessionTenant(parsed.user.tenantId ?? null);
      ownCache(parsed.user.tenantId);
    }
    setReady(true);
  }, []);

  // A staff member's permissions are the owner's to change at any time; the
  // copy saved at login would keep a menu the owner has since taken away (or
  // hide one just given) until the next sign-in. Re-read them now and then.
  useEffect(() => {
    if (!token || !user || user.role !== 'STAFF' || (user as { supportSession?: boolean }).supportSession) return;
    let gone = false;
    const sync = () => {
      apiFetch<{ capabilities?: string[]; staffRole?: string | null }>('/auth/me', { token, quiet: true })
        .then((me) => {
          if (gone || !Array.isArray(me?.capabilities)) return;
          const now = [...me.capabilities].sort().join(',');
          const was = [...(user.capabilities ?? [])].sort().join(',');
          if (now === was && (me.staffRole ?? null) === (user.staffRole ?? null)) return;
          const next = { ...user, capabilities: me.capabilities, staffRole: (me.staffRole ?? user.staffRole) as AuthUser['staffRole'] } as AuthUser;
          setUser(next);
          try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (raw) { const saved = JSON.parse(raw); if (saved?.accessToken === token) localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...saved, user: next })); }
          } catch { /* storage may be blocked */ }
        })
        .catch(() => undefined);
    };
    sync();
    const id = window.setInterval(sync, 3 * 60_000);
    return () => { gone = true; window.clearInterval(id); };
  }, [token, user]);

  // When any authenticated request returns 401 (expired session), clear the
  // stored session and bounce to the login page instead of showing a raw
  // "Unauthorized" error.
  useEffect(() => {
    // A refused SALON session (Lumio Support, per tab) never signs the
    // employee out of everything — see planForRefusal in support-session.ts.
    let handling = false;
    setUnauthorizedHandler(() => {
      if (handling) return;
      handling = true;
      const plan = planForRefusal(Date.now(), using.current);
      if (plan.kind === 'reload') { window.location.reload(); return; }
      if (plan.kind === 'renew') {
        void apiFetch<{ accessToken: string; tenant: { id: string; name: string }; level?: string; custom?: boolean; capabilities?: string[] }>(
          `/support/enter/${plan.tenantId}`, { method: 'POST', token: plan.agencyToken, body: {} },
        ).then((r) => {
          renewSupportSession({
            accessToken: r.accessToken,
            user: { ...plan.session.user, tenantId: r.tenant.id, tenantName: r.tenant.name, supportLevel: r.level, supportCustom: r.custom === true, capabilities: r.capabilities },
          });
          window.location.reload();
        }).catch(() => {
          leaveSupportSession();
          window.location.assign('/agency');
        });
        return;
      }
      if (plan.kind === 'back-to-agency') {
        leaveSupportSession();
        window.location.assign('/agency');
        return;
      }
      clearAllSessions();
      if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
        window.location.assign('/login');
      }
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  async function login(email: string, password: string, captchaToken?: string): Promise<AuthUser> {
    const res = await apiFetch<LoginResponse>('/auth/login', {
      method: 'POST',
      body: { email, password, ...(captchaToken ? { captchaToken } : {}) },
    });
    leaveSupportSession(); // rt758: whoever signs in here is themselves, not the salon this tab was last inside
    setToken(res.accessToken);
    setUser(res.user);
    setSessionTenant(res.user.tenantId ?? null);
    ownCache(res.user.tenantId);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(res));
    localStorage.removeItem('lumio_active_branch'); // a fresh login starts at the home branch
    return res.user;
  }

  function adopt(res: LoginResponse): AuthUser {
    leaveSupportSession(); // rt758: whoever signs in here is themselves, not the salon this tab was last inside
    setToken(res.accessToken);
    setUser(res.user);
    setSessionTenant(res.user.tenantId ?? null);
    ownCache(res.user.tenantId);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(res));
    localStorage.removeItem('lumio_active_branch');
    return res.user;
  }

  function logout() {
    setToken(null);
    setUser(null);
    setSessionTenant(null);
    clearAllSessions();
    localStorage.removeItem('lumio_pos_enabled'); // clear cached plan gating
    localStorage.removeItem('lumio_active_branch');
  }

  return (
    <AuthContext.Provider value={{ token, user, ready, login, adopt, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

/**
 * May the signed-in person do this? Owners (and the platform team, and Lumio
 * support working inside a salon) always may; a staff member may when the
 * owner gave them that permission. The server checks the same rule — this
 * only keeps buttons that would be refused off the screen.
 */
/**
 * Where a signed-in person's work starts. A staff member is placed by what
 * they may open, not by the word "staff": a receptionist works at the counter
 * (/salon/front-desk), a manager on the dashboard, a technician in the
 * technicians' app. Used by the login page, the home page and the tech app,
 * so a receptionist can never end up in the technicians' screens.
 */
export function homeFor(user: { role: string; staffRole?: string | null; capabilities?: string[] } | null | undefined): string {
  if (!user) return '/login';
  if (user.role === 'SUPER_ADMIN') return '/super-admin/tenants';
  if (user.role === 'SUPPORT') return '/agency';
  if (user.role !== 'STAFF') return '/salon';
  const caps = user.capabilities ?? [];
  // rt200: "Tư vấn tin nhắn" — customer messages only.
  if (user.staffRole === 'CHAT') return '/salon/inbox';
  // A technician stays in the technicians' app even when the owner lets her
  // help at the till — those screens are one tap away from the salon menu.
  if (user.staffRole === 'TECHNICIAN' || !caps.length) return '/staff/today';
  // Restaurants: the kitchen tablet opens on the kitchen screen, a server on the tables.
  if (user.staffRole === 'KITCHEN' || (caps.includes('kitchen') && !caps.includes('pos'))) return '/kitchen';
  if (user.staffRole === 'WAITER') return '/salon/pos';
  if (caps.includes('dashboard')) return '/salon';
  if (caps.includes('walkins')) return '/salon/front-desk';
  return '/salon';
}

export function useCan(): (cap: string) => boolean {
  const { user } = useAuth();
  return (cap: string) => !!user && (user.role === 'SALON_ADMIN' || user.role === 'SUPER_ADMIN' || (user.capabilities ?? []).includes(cap));
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
