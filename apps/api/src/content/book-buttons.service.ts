import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { StaffRole, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedUser, resolveTenantScope } from '../common/tenant/tenant-context';
import { AuditService } from '../audit/audit.service';
import { BOOKING_LINK_KEY, bookingLinkFor, bookingLinkProblems, cleanBookingLink } from '../common/booking-link';
import { howTo, pageButton, profileLink, verdict } from './book-buttons';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;
const G = () => 'https://graph.facebook.com/' + (process.env.META_GRAPH_VERSION || 'v21.0');

/**
 * rt407 — reads THIS salon's Page button and Instagram profile link (rules:
 * ./book-buttons.ts). Read-only towards Meta; the Page token never leaves here.
 */
@Injectable()
export class BookButtonsService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}
  private get db(): Row { return this.prisma as Row; }

  async check(user: AuthenticatedUser) {
    const tenantId = resolveTenantScope(user);
    if (!tenantId) throw new NotFoundException('No tenant context');
    if (user.role === UserRole.STAFF && user.staffRole !== StaffRole.MANAGER) throw new ForbiddenException('Chỉ chủ tiệm hoặc quản lý mới mở được mục này.');
    const [link, pages]: Row[] = await Promise.all([
      bookingLinkFor(this.prisma, tenantId),
      this.db.messengerPage.findMany({ where: { tenantId, enabled: true }, orderBy: { createdAt: 'asc' }, take: 5, select: { pageId: true, igId: true, igUsername: true, pageName: true, pageToken: true } }),
    ]);
    const bookingUrl: string | null = link.url;
    // rt407: a salon that does not book online has nothing to point a button at — ask Meta nothing.
    if (!bookingUrl) return { link: this.shown(link), bookingUrl: null, verdict: { ok: true, text: 'Tiệm đang để chế độ không gắn link đặt lịch, nên Lumio không gắn và không kiểm tra nút đặt lịch.' }, rows: [], howTo: null, checkedAt: new Date().toISOString() };
    const rows = await Promise.all((pages as Row[]).map(async (p) => {
      const [cta, ig] = await Promise.all([
        this.get(`${G()}/${encodeURIComponent(p.pageId)}/call_to_actions?fields=type,web_url,status&access_token=${encodeURIComponent(p.pageToken)}`),
        p.igId ? this.get(`${G()}/${encodeURIComponent(p.igId)}?fields=website,username&access_token=${encodeURIComponent(p.pageToken)}`) : Promise.resolve(null),
      ]);
      return {
        pageName: String(p.pageName || ''), instagram: p.igUsername ? `@${p.igUsername}` : null,
        page: pageButton((cta?.json as { data?: unknown } | null)?.data, bookingUrl, !!cta?.ok),
        instagramLink: profileLink((ig?.json as { website?: unknown } | null)?.website, bookingUrl, !!ig?.ok, !!p.igId),
      };
    }));
    return {
      link: this.shown(link),
      bookingUrl,
      verdict: verdict(rows.map((r) => ({ page: r.page, instagram: r.instagramLink }))),
      rows,
      howTo: bookingUrl ? howTo(bookingUrl) : null,
      checkedAt: new Date().toISOString(),
    };
  }

  private shown(l: { url: string | null; source: string; mode: string; lumioUrl: string | null; canBookOnLumio: boolean }) {
    return { mode: l.mode, source: l.source, url: l.url, lumioUrl: l.lumioUrl, canBookOnLumio: l.canBookOnLumio };
  }

  /** The salon's choice of booking link: its Lumio page, its own link, or none. Owner or manager. */
  async setLink(user: AuthenticatedUser, body: unknown) {
    const tenantId = resolveTenantScope(user);
    if (!tenantId) throw new NotFoundException('No tenant context');
    if (user.role === UserRole.STAFF && user.staffRole !== StaffRole.MANAGER) throw new ForbiddenException('Chỉ chủ tiệm hoặc quản lý mới đổi được mục này.');
    const next = cleanBookingLink(body);
    const problems = bookingLinkProblems(next, (body as { url?: unknown } | null)?.url);
    if (problems.length) throw new BadRequestException(problems.join(' '));
    const value = { mode: next.mode, url: next.mode === 'own' ? next.url : '' };
    await this.db.setting.upsert({ where: { tenantId_key: { tenantId, key: BOOKING_LINK_KEY } }, update: { value: value as never }, create: { tenantId, key: BOOKING_LINK_KEY, value: value as never } });
    await this.audit.log({ tenantId, userId: user.userId, action: 'content.booking_link_set', resourceType: 'setting', resourceId: BOOKING_LINK_KEY, metadata: { mode: value.mode } });
    return this.shown(await bookingLinkFor(this.prisma, tenantId));
  }

  private async get(url: string): Promise<{ ok: boolean; json: unknown } | null> {
    try {
      const res = await fetch(url);
      const json = await res.json().catch(() => null);
      return { ok: res.ok && !(json as { error?: unknown } | null)?.error, json };
    } catch { return { ok: false, json: null }; }
  }
}
