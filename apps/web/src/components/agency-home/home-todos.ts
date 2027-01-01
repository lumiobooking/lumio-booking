/** rt756 — the home page's list of what is waiting: one line a kind, and the shops behind it. Pure. */
import { ago } from '../../lib/ago';
import { leftText } from '../../lib/approval';
import type { AlertItem } from '../ApprovalAlert';
import type { WaitingShop } from '../ShopStart';
import type { TeamNotice } from '../TeamBell';
import type { DeskShop } from '../plays/ProgramDesk';
import { when, type BoardData } from '../rollout/rollout-ui';
import type { Kind } from './home-model';
import type { Small } from './parts';

export interface TodayData { posts: AlertItem[]; starts: WaitingShop[]; desk: DeskShop[]; notices: TeamNotice[]; team: BoardData | null; renew: { expired: number; soon: number } }
export interface TodayDo { enter: (id: string, name: string, href: string) => void; notice: (n: TeamNotice) => void; shop: (id: string) => void; list: (k: Kind) => void; staff: (id: string) => void; decide: (id: string, ok: boolean) => void; noContent: (id: string) => void }
export interface Todo { key: string; n: number; name: string; sub: string; bad?: boolean; act: string; go?: () => void; rows?: Small[] }

export function todosOf(d: TodayData, go: TodayDo, now: number): Todo[] {
  const missed = d.posts.filter((p) => p.state === 'missed').length; const ahead = d.posts.length - missed; const t = d.team?.todo; const today = d.team?.today ?? ''; const desk = d.desk.filter((s) => s.asks || s.start || s.events.length);
  const WHY = { ready: 'chờ duyệt', designing: 'đang thiết kế', nopic: 'chưa có hình', missed: 'đã lỡ giờ, chưa đăng' } as const; const salons = new Set(d.notices.map((n) => n.tenantId)).size;
  const all: Todo[] = [
    { key: 'posts', n: d.posts.length, bad: true, name: 'Bài chưa duyệt', sub: [ahead ? `${ahead} bài sắp tới giờ đăng` : '', missed ? `${missed} bài đã lỡ giờ` : ''].filter(Boolean).join(', '), act: 'Xem và duyệt', rows: [...d.posts.filter((p) => p.state !== 'missed'), ...d.posts.filter((p) => p.state === 'missed')].map((p) => ({ id: p.id, name: p.salon, warn: p.state === 'missed', sub: `${p.state === 'missed' ? WHY.missed : `${leftText(p.scheduledAt, true, now)}, ${WHY[p.state]}`}. ${p.text || 'Bài chưa có chữ'}`, acts: [{ name: 'Mở bài', run: () => go.enter(p.tenantId, p.salon, `/salon/content?tab=queue&post=${p.id}&approve=1`) }] })) },
    { key: 'notices', n: salons, bad: true, name: 'Tiệm đang chờ trả lời', sub: 'Góp ý bài, tin nhắn hoặc file khách vừa gửi', act: 'Xem và trả lời', rows: d.notices.map((n) => ({ id: n.id, name: n.salon, sub: `${ago(n.at)}. ${n.preview || n.title}`, acts: [{ name: 'Mở', run: () => go.notice(n) }] })) },
    ...(t ? [
      { key: 'denied', n: t.denied.length, bad: true, name: 'Khách báo chưa ai liên hệ', sub: 'Báo cáo của nhân viên không khớp với khách', act: 'Kiểm tra', rows: t.denied.map((x) => ({ id: x.id, name: x.name, warn: true, sub: `${x.by ?? 'Nhân viên'} ghi đã nói chuyện${x.calledAt ? ` (${when(x.calledAt, today).toLowerCase()})` : ''}. Khách báo lúc ${when(x.at, today).toLowerCase()}`, acts: [{ name: 'Xem bằng chứng', run: () => go.shop(x.id) }] })) },
      { key: 'asks', n: t.asks.length, name: 'Đổi số nhận mã của chủ tiệm', sub: 'Nhân viên đề nghị, chờ anh duyệt', act: 'Xem và duyệt', rows: t.asks.map((x) => ({ id: x.id, name: x.name, warn: !!x.staff, sub: `${x.by} đề nghị ${[x.phone, x.email].filter(Boolean).join(', ')}. Đang dùng ${[x.nowPhone, x.nowEmail].filter(Boolean).join(', ') || 'chưa có'}${x.staff ? `. Trùng với ${x.staff} bên Lumio` : ''}`, acts: [{ name: 'Đúng, đổi', main: true, run: () => go.decide(x.id, true) }, { name: 'Không đổi', run: () => go.decide(x.id, false) }] })) },
      { key: 'same', n: t.staffContact.length, bad: true, name: 'Số nhận mã trùng với nhân viên', sub: 'Mã xác nhận sẽ về máy nhân viên, không phải chủ tiệm', act: 'Kiểm tra', rows: t.staffContact.map((x) => ({ id: x.id, name: x.name, sub: `Trùng với ${x.staff} bên Lumio`, acts: [{ name: 'Mở để đổi', run: () => go.shop(x.id) }] })) },
      { key: 'stale', n: t.stale.length, name: 'Tiệm chờ xác nhận quá 2 ngày', sub: 'Đã trao đổi nhưng khách chưa bấm xác nhận', act: 'Xem danh sách', rows: t.stale.map((x) => ({ id: x.id, name: x.name, sub: `${x.who ?? 'Chưa giao'}, chờ ${x.days} ngày`, acts: [{ name: 'Mở', run: () => go.shop(x.id) }] })) },
    ] : []),
    { key: 'renew', n: d.renew.expired + d.renew.soon, name: 'Tiệm hết hạn hoặc sắp hết hạn', sub: `${d.renew.expired} đã hết hạn, ${d.renew.soon} sắp hết hạn, chưa báo gia hạn`, act: 'Xem danh sách', go: () => go.list('term') },
    { key: 'free', n: t?.unassigned ?? 0, name: 'Tiệm chưa giao cho ai', sub: 'Giao để có người gọi và chăm sóc', act: 'Giao tiệm', go: () => go.staff('') },
    { key: 'starts', n: d.starts.length, name: 'Tiệm chưa bắt đầu vận hành', sub: 'Hệ thống chưa lên plan cho các tiệm này', act: 'Xem danh sách', rows: d.starts.map((s) => ({ id: s.id, name: s.name, sub: `Tạo ngày ${new Date(s.since).toLocaleDateString('vi-VN')}`, acts: [{ name: 'Mở để bắt đầu', run: () => go.enter(s.id, s.name, '/salon/content?tab=queue') }, { name: 'Không làm content', run: () => go.noContent(s.id) }] })) },
    { key: 'desk', n: desk.length, name: 'Chương trình của khách', sub: 'Chủ tiệm muốn đổi, hoặc đã thống nhất mà chưa bật', act: 'Xem danh sách', rows: desk.map((s) => ({ id: s.id, name: s.name, sub: [s.asks ? `Chủ muốn đổi ${s.asks} phần` : '', s.start ? `${s.start} phần đã thống nhất, chưa bật` : '', s.events.length ? `Đến lúc làm bài: ${s.events.join(', ')}` : ''].filter(Boolean).join('. '), acts: [{ name: 'Mở', run: () => go.enter(s.id, s.name, '/salon/marketing/programs') }] })) },
  ];
  return all.filter((x) => x.n > 0);
}
