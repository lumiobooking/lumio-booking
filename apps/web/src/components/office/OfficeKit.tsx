'use client';

/**
 * The AI office (rt329, unannounced) — shared pieces for its five pages.
 *
 * Built to the approved mockup ("Văn phòng AI", 2026-12-07) but drawn from
 * live numbers: every count on these screens is read from the salon's own
 * data by /ai-office, never invented. Hidden for every salon by the
 * 'aiOffice' switch until launch; Lumio support sees it to build and check it.
 *
 * Colours follow the app's theme variables (dark by default, light by day);
 * the only fixed colours are each assistant's own accent, which carry white
 * text and do not flip.
 */

import { ind, uiIndustry } from '../../lib/ui-industry';
import { CSSProperties, ReactNode, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '../../lib/auth';
import { apiFetch } from '../../lib/api';
import { useLang } from '../../lib/i18n';

export type AgentKey = 'thu' | 'lan' | 'ha' | 'vy' | 'may' | 'ngoc' | 'khoa' | 'tu' | 'nam' | 'kim';
export type Autonomy = 'ask' | 'small' | 'auto';
export type Room = 'owner' | 'marketing' | 'phone' | 'front' | 'floor' | 'stock';

export interface Agent {
  key: AgentKey; name: string; room: Room; color: string; status: 'live' | 'soon';
  role: string; does: string[]; href: string; maxAutonomy: Autonomy; autonomy: Autonomy; on: boolean;
  today: { n: number; label: string } | null;
  /** rt335: what this assistant's level governs; null = it works live with customers. */
  controls?: { vi: string; en: string } | null;
}
export interface Team { industry: 'salon' | 'restaurant'; canChange: boolean; agents: Agent[] }
export interface ApprovalItem {
  ref: string; source: 'task' | 'post' | 'review' | 'callback'; agent: AgentKey;
  title: string; detail: string; at: string; link: string | null; actions: ('approve' | 'reject' | 'done' | 'open')[];
  kind?: string; payload?: Record<string, unknown>;
  quote?: string; body?: string; image?: string | null; channels?: string[];
}

export const AUTONOMY_LABEL: Record<Autonomy, { vi: string; en: string; viDesc: string; enDesc: string }> = {
  ask: { vi: 'Luôn hỏi', en: 'Always ask', viDesc: 'Việc gì cũng chờ anh/chị duyệt trước.', enDesc: 'Everything waits for your approval.' },
  small: { vi: 'Tự làm việc nhỏ', en: 'Small things alone', viDesc: 'Tự làm việc nhỏ, việc lớn vẫn hỏi.', enDesc: 'Does small things, asks for big ones.' },
  auto: { vi: 'Tự làm hết', en: 'Does it all', viDesc: 'Tự làm, chỉ báo lại trong nhật ký.', enDesc: 'Acts alone and logs what it did.' },
};

export const ROOM_LABEL: Record<'salon' | 'restaurant', Record<Room, { vi: string; en: string }>> = {
  // rt346: named like departments of a company, not corners of a shop.
  salon: {
    owner: { vi: 'Phòng CEO', en: 'CEO office' }, marketing: { vi: 'Phòng Marketing', en: 'Marketing' }, phone: { vi: 'Phòng CSKH', en: 'Customer care' },
    front: { vi: 'Quầy tiếp đón', en: 'Reception' }, floor: { vi: 'Khu dịch vụ', en: 'Service area' }, stock: { vi: 'Phòng vật tư', en: 'Supply room' },
  },
  restaurant: {
    owner: { vi: 'Phòng CEO', en: 'CEO office' }, marketing: { vi: 'Phòng Marketing', en: 'Marketing' }, phone: { vi: 'Phòng CSKH', en: 'Customer care' },
    front: { vi: 'Quầy thu ngân', en: 'Host & cashier' }, floor: { vi: 'Khu bàn ăn', en: 'Dining area' }, stock: { vi: 'Bếp · Nguyên liệu', en: 'Kitchen & pantry' },
  },
};

/** rt348: a role in the viewer's language, in the salon's own trade's words. */
const ROLE_EN: Record<string, string> = {
  'Trợ lý CEO': 'CEO assistant', 'Trợ lý chủ': 'CEO assistant', 'Tiếp đón': 'Reception', 'Lễ tân': 'Reception', 'Đặt bàn': 'Reservations',
  'Tổng đài': 'Phone line', 'Chăm sóc khách': 'Customer care', 'Viết bài': 'Writer', 'Ảnh, video': 'Photo & video',
  'Quảng cáo': 'Ads', 'Báo cáo': 'Reports', 'Lịch, chia tua': 'Schedule & turns', 'Điều phối lịch': 'Scheduling',
  'Xếp bàn': 'Seating', 'Vật tư': 'Supplies', 'Kho': 'Supplies', 'Bếp, nguyên liệu': 'Kitchen stock', 'Bếp, kho': 'Kitchen stock',
};
export function roleLabel(a: { key: string; role: string }, vi: boolean, trade: string = uiIndustry()): string {
  // "chia tua" (turns) is the nail trade's word; other trades coordinate the schedule.
  const r = a.key === 'nam' && trade && trade !== 'NAIL' && /chia tua/i.test(a.role) ? 'Điều phối lịch' : a.role;
  return vi ? ind(r) : (ROLE_EN[r] ?? r);
}

export const ROOM_ACCENT: Record<Room, string> = {
  owner: '#2A9D8F', marketing: '#D9467A', phone: '#3B82F6', front: '#7A5AF8', floor: '#B7791F', stock: '#10A37F',
};

/** The team, re-read on demand. */
export function useTeam() {
  const { token } = useAuth();
  const [team, setTeam] = useState<Team | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!token) return;
    try { setTeam(await apiFetch<Team>('/ai-office/agents', { token, quiet: true })); setError(null); }
    catch (e) { setError(e instanceof Error ? e.message : 'Failed to load'); }
  }, [token]);
  useEffect(() => { load(); }, [load]);
  return { team, error, reload: load };
}

export function useVi() {
  const { lang } = useLang();
  const vi = lang === 'vi';
  return { vi, L: (v: string, e: string) => (vi ? v : e) };
}

/** A round badge with the assistant's initial — no faces, by request. */
export function AgentBadge({ agent, size = 34, dim }: { agent: Pick<Agent, 'name' | 'color'>; size?: number; dim?: boolean }) {
  return (
    <span aria-hidden="true" style={{
      width: size, height: size, borderRadius: '50%', flex: '0 0 auto',
      background: agent.color, color: '#fff', opacity: dim ? 0.45 : 1,
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      fontWeight: 700, fontSize: Math.round(size * 0.42), boxShadow: '0 1px 0 rgba(0,0,0,.25)',
    }}>{agent.name.slice(0, 1)}</span>
  );
}

/** Shown on every office page until launch, so nobody mistakes it for a live feature. */
export function PreviewNote() {
  const { L } = useVi();
  return (
    <div role="note" style={{
      display: 'flex', gap: 8, alignItems: 'center', padding: '8px 12px', borderRadius: 10,
      background: 'var(--c172554)', color: 'var(--c93c5fd)', fontSize: 13, marginBottom: 14,
    }}>
      <strong>{L('Chưa công bố', 'Unannounced')}</strong>
      <span>{L('Tiệm chưa thấy trang này. Chỉ đội Lumio và tiệm được mở thử mới thấy.', 'Salons cannot see this yet — only the Lumio team and pilot salons.')}</span>
    </div>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <div style={{ background: 'var(--c111827)', border: '1px solid var(--line)', borderRadius: 14, padding: 16, ...style }}>
      {children}
    </div>
  );
}

export function PageTitle({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
      <div style={{ minWidth: 0 }}>
        <h1 style={{ margin: 0, fontSize: 22, color: 'var(--ce2e8f0)' }}>{title}</h1>
        {sub && <p style={{ margin: '4px 0 0', color: 'var(--c94a3b8)', fontSize: 14 }}>{sub}</p>}
      </div>
      {right}
    </div>
  );
}

export function timeAgo(iso: string, vi: boolean): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return vi ? 'vừa xong' : 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return vi ? `${m} phút trước` : `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return vi ? `${h} giờ trước` : `${h} h ago`;
  const d = Math.round(h / 24);
  return vi ? `${d} ngày trước` : `${d} d ago`;
}

export function LinkButton({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} style={{
      display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 12px', borderRadius: 10,
      border: '1px solid var(--c334155)', color: 'var(--ce2e8f0)', textDecoration: 'none', fontSize: 14,
    }}>{children}</Link>
  );
}

export const btn = (kind: 'primary' | 'ghost' | 'danger' = 'ghost'): CSSProperties => ({
  padding: '8px 14px', borderRadius: 10, fontSize: 14, cursor: 'pointer', minHeight: 36,
  border: kind === 'ghost' ? '1px solid var(--c334155)' : '1px solid transparent',
  background: kind === 'primary' ? '#4f46e5' : kind === 'danger' ? '#b91c1c' : 'transparent',
  color: kind === 'ghost' ? 'var(--ce2e8f0)' : '#fff',
});

/** An audit action in the owner's words (activity log, "Vừa xong"). */
const ACTION_TEXT: Record<string, [string, string]> = {
  'ai_office.agent_updated': ['Đổi quyền tự làm', 'Changed what it may do alone'],
  'ai_office.assigned': ['Nhận việc mới từ chủ', 'Got a new job from the owner'],
  'ai_office.proposed': ['Gửi đề xuất cho chủ duyệt', 'Sent a proposal for approval'],
  'ai_office.client_photo_used': ['Nhận ảnh khách gửi để làm bài', 'Took a client photo for posts'],
  'ai_office.brief_sent': ['Gửi bản tin 8h cho chủ', 'Sent the 8 a.m. brief'],
  'ai_task.approved': ['Việc được duyệt', 'Task approved'],
  'ai_task.rejected': ['Việc không được duyệt', 'Task declined'],
  'ai_callback.done': ['Đã gọi lại khách', 'Called the client back'],
  'ai_callback.reopened': ['Mở lại việc gọi lại', 'Call-back reopened'],
  'ai_instruction.created': ['Thêm hướng dẫn cho AI', 'New instruction for the AI'],
  'ai_instruction.updated': ['Sửa hướng dẫn cho AI', 'Instruction edited'],
  'ai_instruction.enabled': ['Bật hướng dẫn', 'Instruction on'],
  'ai_instruction.disabled': ['Tắt hướng dẫn', 'Instruction off'],
  'ai_instruction.deleted': ['Xoá hướng dẫn', 'Instruction removed'],
};

export function describeAction(action: string, vi: boolean): string {
  const t = ACTION_TEXT[action];
  if (t) return vi ? t[0] : t[1];
  if (action.startsWith('google_review.')) return vi ? 'Việc với đánh giá Google' : 'Google review work';
  if (action.startsWith('post.') || action.startsWith('content.')) return vi ? 'Việc với bài đăng' : 'Post work';
  return action;
}
