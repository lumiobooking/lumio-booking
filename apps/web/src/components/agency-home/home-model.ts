/**
 * rt756 — the agency's home page, worked out once: what each shop needs NEXT (one thing, the most urgent), which of the
 * five lists it is in, and the boss's list of things to deal with. Pure: the screens only draw what is decided here.
 */
import { needsRenewal, renewBucket, termStatus, fmtDay } from '../../lib/agency-term';
import type { RowNotice } from '../TeamBell';
import { STEP, type Line } from '../rollout/rollout-ui';
import type { TenantRow } from '../../app/agency/agency-model';

export type Kind = 'all' | 'rollout' | 'post' | 'term' | 'free';
export const KINDS: [Kind, string][] = [['all', 'Tất cả'], ['rollout', 'Cần triển khai'], ['post', 'Bài chờ duyệt'], ['term', 'Gia hạn'], ['free', 'Chưa giao']];
export interface ShopLine { id: string; name: string; who: string | null; free: boolean; next: string; tone: 'bad' | 'plain' | 'quiet'; kinds: Kind[]; line: Line | null; row: TenantRow }

/** How far a shop is, in one short phrase: both parts when they stand in the same place, else the part that is behind. */
export function stepText(l: Line): string {
  if (l.media === l.programs) return STEP[l.all].name;
  const behind = l.media === l.all ? 'Hình và video' : 'Chương trình'; return `${behind}: ${STEP[l.all].name.toLowerCase().replace('chờ khách', 'chờ')}`;
}

/** The one thing to do next at a shop, most urgent first; and what it says under a chosen list. */
export function nextOf(t: TenantRow, l: Line | null, n: RowNotice | null, today: string, kind: Kind = 'all'): { next: string; tone: ShopLine['tone'] } {
  const bad = (next: string) => ({ next, tone: 'bad' as const }); const plain = (next: string) => ({ next, tone: 'plain' as const });
  const term = termStatus(t.serviceTerm, today).state; const due = needsRenewal(t.serviceTerm, today); const end = t.serviceTerm?.end ? fmtDay(t.serviceTerm.end, today) : ''; const posts = t.awaitingApproval ?? 0; const held = t.heldPosts ?? 0;
  const termSay = term === 'expired' ? (due ? bad(`Hết hạn ${end}, chưa báo gia hạn`) : plain(`Hết hạn ${end}, đã báo gia hạn`)) : term === 'soon' ? plain(`Sắp hết hạn ${end}${due ? ', chưa báo gia hạn' : ', đã báo gia hạn'}`) : null;
  const postSay = held ? bad(`${held} bài khách yêu cầu sửa`) : posts ? plain(`${posts} bài chờ duyệt`) : null;
  const goSay = !l || l.all === 'done' ? null : l.denied ? bad('Khách báo chưa ai liên hệ') : l.change ? bad('Khách muốn sửa, cần gọi lại') : plain(l.media === 'wait' || l.programs === 'wait' ? 'Nhắc khách xác nhận' : l.all === 'talk' || l.last ? 'Gọi lại cho khách' : 'Cần gọi cho khách');
  if (kind === 'term' && termSay) return termSay; if (kind === 'post' && postSay) return postSay; if (kind === 'rollout' && goSay) return goSay;
  if (l?.denied || l?.change) return goSay!; if (n) return bad(`Khách chờ trả lời: ${[n.notes ? `${n.notes} góp ý` : '', n.chats ? `${n.chats} tin nhắn` : '', n.files ? `${n.files} file` : ''].filter(Boolean).join(', ')}`); if (held) return postSay!;
  if (term === 'expired' && due) return termSay!; if (t.connections?.fbPage && t.connections.fbLost) return bad('Mất kết nối Facebook'); if (postSay) return postSay; if (goSay) return goSay;
  if (t.library && t.library.waiting > t.library.ready) return plain('Kho thiếu hình cho bài sắp tới'); if (term === 'soon' && due) return termSay!;
  return { next: 'Không có việc chờ', tone: 'quiet' };
}

export function shopLine(t: TenantRow, l: Line | null, n: RowNotice | null, today: string, kind: Kind = 'all'): ShopLine {
  const free = !l?.who; const kinds: Kind[] = ['all'];
  if (l && l.all !== 'done') kinds.push('rollout'); if ((t.awaitingApproval ?? 0) > 0 || (t.heldPosts ?? 0) > 0) kinds.push('post'); if (['untold', 'told'].includes(String(renewBucket(t.serviceTerm, today)))) kinds.push('term'); if (l && free) kinds.push('free');
  return { id: t.id, name: t.name, who: l?.who ?? null, free, ...nextOf(t, l, n, today, kind), kinds, line: l, row: t };
}
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();
export const named = (name: string, q: string): boolean => plain(name).includes(plain(q.trim()));
const RANK = { bad: 0, plain: 1, quiet: 2 } as const;
export const byNeed = (a: ShopLine, b: ShopLine): number => RANK[a.tone] - RANK[b.tone] || a.name.trim().localeCompare(b.name.trim());
