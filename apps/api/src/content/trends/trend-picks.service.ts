import { BadRequestException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthenticatedUser, resolveTenantScope } from '../../common/tenant/tenant-context';
import { ContentChatService } from '../content-chat.service';
import { TrendFeedService } from './trend-feed.service';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = any;

export const PICK_STATUSES = ['picked', 'doing', 'done', 'dismissed'] as const;
export type PickStatus = (typeof PICK_STATUSES)[number];

/**
 * rt344: the client chooses samples to copy, through the plan link.
 *
 * The team already pulls what is trending in the salon's trade every morning
 * (Ý tưởng › Video đang lên). The plan link now shows those cards to the
 * client too; "Làm mẫu này cho tiệm" files a request the team makes and posts.
 *
 * A pick must name a card that is in THIS salon's feed right now — the link
 * cannot be used to plant an arbitrary address. Tenant from the verified
 * link token (public side) or the login (team side), never from the body.
 */
@Injectable()
export class TrendPicksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly trends: TrendFeedService,
    @Optional() private readonly chat?: ContentChatService,
  ) {}

  private get db(): Row { return this.prisma as Row; }

  private async audit(data: Record<string, unknown>) {
    try { await this.db.auditLog?.create({ data }); } catch { /* best effort */ }
  }

  /** The cards the client sees, with which ones this salon already picked. */
  async samplesForLink(tenantId: string) {
    const [cards, picks] = await Promise.all([
      this.trends.samplesForTenant(tenantId),
      this.db.contentTrendPick.findMany({ where: { tenantId }, select: { trendId: true, status: true, note: true, byName: true } }).catch(() => []) as Promise<Row[]>,
    ]);
    const byId = new Map(picks.map((p) => [p.trendId, p] as const));
    return { items: cards.map((c) => ({ ...c, pick: byId.has(c.id) ? { status: byId.get(c.id).status as PickStatus, note: byId.get(c.id).note as string, by: byId.get(c.id).byName as string } : null })) };
  }

  async pickFromLink(tenantId: string, trendId: string, name: string, note: string, userId: string | null = null) {
    const who = String(name ?? '').trim().slice(0, 60);
    if (!who) throw new BadRequestException('Cho tiệm biết tên người chọn mẫu nhé.');
    const text = String(note ?? '').trim().slice(0, 500);
    const card = (await this.trends.samplesForTenant(tenantId)).find((c) => c.id === String(trendId ?? ''));
    if (!card) throw new NotFoundException('Mẫu này không còn trong danh sách — tải lại trang rồi chọn lại nhé.');
    const row: Row = await this.db.contentTrendPick.upsert({
      where: { tenantId_trendId: { tenantId, trendId: card.id } },
      create: { tenantId, trendId: card.id, source: card.source, title: card.title, url: card.url, thumbUrl: card.thumbUrl, note: text, byName: who, status: 'picked' },
      update: { note: text, byName: who, status: 'picked' },
    });
    await this.audit({ tenantId, userId, action: 'content.trend_picked', resourceType: 'content_trend_pick', resourceId: row.id, metadata: { by: who, source: card.source, title: card.title.slice(0, 80) } });
    void this.chat?.alertTeam(tenantId, 'general', `Chọn mẫu để làm: ${card.title.slice(0, 80)}${text ? ` — ${text}` : ''}`, who).catch(() => undefined);
    return { ok: true, id: row.id, status: 'picked' as PickStatus };
  }

  /** The client changes its mind before the team starts. */
  async unpickFromLink(tenantId: string, trendId: string, userId: string | null = null) {
    const r: Row = await this.db.contentTrendPick.deleteMany({ where: { tenantId, trendId: String(trendId ?? ''), status: 'picked' } });
    if (!r.count) throw new NotFoundException('Đội Lumio đã bắt đầu làm mẫu này — nhắn Lumio nếu muốn đổi.');
    await this.audit({ tenantId, userId, action: 'content.trend_unpicked', resourceType: 'content_trend_pick', resourceId: String(trendId) });
    return { ok: true };
  }

  // ---- the salon's own login (Duyệt bài đăng) ----------------------------------

  /** The owner/manager picks from inside the app; staff accounts only look. */
  private assertCanPick(user: AuthenticatedUser) {
    if (user.role === UserRole.SALON_ADMIN || user.role === UserRole.SUPER_ADMIN || user.supportSession) return;
    throw new ForbiddenException('Chủ tiệm / quản lý mới chọn mẫu được.');
  }
  samplesForUser(user: AuthenticatedUser) { return this.samplesForLink(this.tenantOf(user)); }
  async pickForUser(user: AuthenticatedUser, trendId: string, note: string) {
    this.assertCanPick(user);
    const tenantId = this.tenantOf(user);
    let name = '';
    try {
      const u: Row = await this.db.user.findUnique({ where: { id: user.userId }, select: { firstName: true, lastName: true, email: true } });
      name = [u?.firstName, u?.lastName].filter(Boolean).join(' ').trim() || String(u?.email ?? user.email ?? '').split('@')[0];
    } catch { name = String(user.email ?? '').split('@')[0]; }
    if (user.supportSession) name = `Lumio (${name || 'hỗ trợ'})`;
    return this.pickFromLink(tenantId, trendId, name || 'Chủ tiệm', note, user.userId);
  }
  async unpickForUser(user: AuthenticatedUser, trendId: string) {
    this.assertCanPick(user);
    return this.unpickFromLink(this.tenantOf(user), trendId, user.userId);
  }

  // ---- team side ------------------------------------------------------------

  private tenantOf(user: AuthenticatedUser): string {
    const t = resolveTenantScope(user);
    if (!t) throw new BadRequestException('No tenant context');
    return t;
  }

  async listFor(user: AuthenticatedUser) {
    const tenantId = this.tenantOf(user);
    const rows: Row[] = await this.db.contentTrendPick.findMany({ where: { tenantId, status: { not: 'dismissed' } }, orderBy: { createdAt: 'desc' }, take: 50 }).catch(() => []);
    return {
      items: rows.map((r) => ({ id: r.id, trendId: r.trendId, source: r.source, title: r.title, url: r.url, thumbUrl: r.thumbUrl ?? null, note: r.note, by: r.byName, status: r.status as PickStatus, at: new Date(r.createdAt).toISOString() })),
    };
  }

  async setStatus(user: AuthenticatedUser, id: string, status: unknown) {
    if (user.role !== UserRole.SUPER_ADMIN && !user.supportSession) throw new ForbiddenException('Chỉ đội Lumio cập nhật mẫu khách chọn.');
    const tenantId = this.tenantOf(user);
    if (!(PICK_STATUSES as readonly string[]).includes(String(status))) throw new BadRequestException('status must be picked | doing | done | dismissed');
    const r: Row = await this.db.contentTrendPick.updateMany({ where: { id: String(id ?? ''), tenantId }, data: { status: String(status) } });
    if (!r.count) throw new NotFoundException('Không tìm thấy mẫu.');
    await this.audit({ tenantId, userId: user.userId, action: 'content.trend_pick_status', resourceType: 'content_trend_pick', resourceId: String(id), metadata: { status } });
    return { ok: true };
  }
}
