import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { StaffRole, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AiUsageService } from '../common/ai-usage.service';
import { AuthenticatedUser, resolveTenantScope } from '../common/tenant/tenant-context';
import { chat as llmChat, type ChatMessage } from '../common/llm';
import { addDaysToKey, dayKeyTz, wallTimeToUtcTz } from '../common/salon-time';
import { SocialPublishService } from './social-publish.service';
import { PushService } from '../push/push.service';
import { checkPost } from './post-kit';
import {
  AUTOPILOT_KEY, CATEGORIES, CATEGORY_LABEL, DEFAULT_SETTINGS, type Asset, type AutopilotSettings, type PlannedPost,
  QA_NEW_DAYS, designSpecFor, fallbackHeadline, printedLink, splitHeadline, captionLanguage, captionProblems, cleanSettings, fallbackCaption, qaPicks, weekReadyPush, judgeAsset, parseAssetReading, planSlots, weekSlots, weeksAhead,
} from './autopilot';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;

const MAX_ADD = 40;
const HTTPS = /^https:\/\/[^\s]+$/i;

const isFaceWait = (reason: unknown) => String(reason ?? '').startsWith('Có mặt khách');

function num(v: unknown, max: number): number | null {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= max ? n : null;
}

function textOf(out: { ok: boolean; reply?: unknown }): string {
  if (!out.ok) return '';
  return (((out.reply as { content?: { type: string; text?: string }[] }).content) ?? []).filter((b) => b.type === 'text').map((b) => b.text || '').join('\n').trim();
}

/**
 * rt357 — the content autopilot (rules in ./autopilot.ts).
 *
 * The salon's bin of photos and clips → read → judged → two weeks of posts,
 * each written as a ScheduledPost with `autopilot: true`. The publish sweep
 * holds every such post until `approvedAt` is set: by the owner's weekly yes,
 * or by the machine itself when the owner chose "Tự làm hết".
 *
 * Tenant from the token only; every query is fenced by tenantId.
 */
@Injectable()
export class AutopilotService {
  private readonly log = new Logger(AutopilotService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly publish: SocialPublishService,
    @Optional() private readonly usage?: AiUsageService,
    @Optional() private readonly push?: PushService,
  ) {}

  private get db(): Row { return this.prisma as Row; }

  /** Owner, manager or a Lumio support session. Staff do not run the salon's feed. */
  scope(user: AuthenticatedUser): string {
    const tenantId = resolveTenantScope(user);
    if (!tenantId) throw new NotFoundException('No tenant context');
    if (user.role === UserRole.STAFF && user.staffRole !== StaffRole.MANAGER) {
      throw new ForbiddenException('Chỉ chủ tiệm hoặc quản lý mới mở được mục này.');
    }
    return tenantId;
  }

  private isOwner(user: AuthenticatedUser): boolean {
    return user.role === UserRole.SALON_ADMIN || user.role === UserRole.SUPER_ADMIN;
  }

  private async tenantInfo(tenantId: string) {
    const t: Row = await this.db.tenant.findUnique({ where: { id: tenantId }, select: { name: true, timezone: true, market: true, businessType: true, city: true, region: true } }).catch(() => null);
    return {
      name: String(t?.name ?? ''),
      tz: String(t?.timezone || 'UTC'),
      market: String(t?.market || 'US'),
      restaurant: t?.businessType === 'RESTAURANT',
      city: t?.city ? String(t.city) : '',
      region: t?.region ? String(t.region) : '',
    };
  }

  async settingsOf(tenantId: string): Promise<AutopilotSettings> {
    const row: Row = await this.db.setting.findFirst({ where: { tenantId, key: AUTOPILOT_KEY }, select: { value: true } }).catch(() => null);
    return cleanSettings(row?.value ?? {}, DEFAULT_SETTINGS);
  }

  private async channelsAvailable(tenantId: string): Promise<{ facebook: boolean; instagram: boolean }> {
    // Never the token — only whether a Page (and its Instagram) is there.
    const pg: Row = await this.db.messengerPage.findFirst({ where: { tenantId }, orderBy: { createdAt: 'asc' }, select: { igId: true } }).catch(() => null);
    return { facebook: !!pg, instagram: !!pg?.igId };
  }

  private toAsset(r: Row): Asset {
    return {
      id: r.id, mediaType: r.mediaType === 'video' ? 'video' : 'photo', width: r.width ?? null, height: r.height ?? null,
      durationSec: r.durationSec ?? null, phash: r.phash ?? null, sharpness: r.sharpness ?? null, category: r.category ?? 'other',
      subject: r.subject ?? '', quality: r.quality ?? null, flags: r.flags ?? [], faceOk: !!r.faceOk, status: r.status, createdAt: new Date(r.createdAt),
    };
  }

  // ------------------------------------------------------------------ screen

  async view(user: AuthenticatedUser) {
    const tenantId = this.scope(user);
    const [settings, channels, info] = await Promise.all([this.settingsOf(tenantId), this.channelsAvailable(tenantId), this.tenantInfo(tenantId)]);
    const assets: Row[] = await this.db.autopilotAsset.findMany({
      where: { tenantId, status: { not: 'used' } }, orderBy: { createdAt: 'desc' }, take: 300,
    }).catch(() => []);
    const usedCount: number = await this.db.autopilotAsset.count({ where: { tenantId, status: 'used' } }).catch(() => 0);
    const from = new Date(Date.now() - 24 * 3600 * 1000);
    const posts: Row[] = await this.db.scheduledPost.findMany({
      where: { tenantId, autopilot: true, scheduledAt: { gte: from }, status: { not: 'cancelled' } },
      orderBy: { scheduledAt: 'asc' }, take: 40,
      select: { id: true, message: true, media: true, scheduledAt: true, status: true, approvedAt: true, approvedByName: true, lastError: true, postedAt: true, channels: true, assetIds: true, qaState: true },
    }).catch(() => []);
    // A clip's still, for the plan's thumbnails (the post's media holds the clip only).
    const postAssetIds = [...new Set(posts.flatMap((p) => (p.assetIds as string[] | undefined) ?? []))];
    const stills: Row[] = postAssetIds.length
      ? await this.db.autopilotAsset.findMany({ where: { tenantId, id: { in: postAssetIds } }, select: { id: true, posterUrl: true, mediaType: true, url: true } }).catch(() => [])
      : [];
    const stillOf = (ids: string[] | undefined) => {
      const a = stills.find((x) => x.id === (ids ?? [])[0]);
      return a ? (a.mediaType === 'video' ? a.posterUrl ?? null : a.url) : null;
    };
    const weeks = weeksAhead(new Date(), info.tz);
    const slotsAhead = weeks.reduce((n, m) => n + weekSlots(m, settings, info.tz, new Date()).length, 0);
    const ready = assets.filter((a) => a.status === 'ready').length;
    return {
      canChange: this.isOwner(user),
      settings,
      channels,
      categories: CATEGORIES.map((k) => ({ key: k, label: CATEGORY_LABEL[k] })),
      counts: {
        total: assets.length + usedCount, ready, used: usedCount,
        waiting: assets.filter((a) => a.status === 'new').length,
        faces: assets.filter((a) => isFaceWait(a.reason)).length,
        rejected: assets.filter((a) => a.status === 'rejected' && !isFaceWait(a.reason)).length,
      },
      /** How many more items the next two weeks need beyond what is ready and planned. */
      need: Math.max(0, slotsAhead - posts.filter((p) => p.scheduledAt > new Date()).length - ready),
      assets: assets.map((a) => ({
        id: a.id, url: a.url, posterUrl: a.posterUrl ?? null, mediaType: a.mediaType, durationSec: a.durationSec ?? null,
        category: a.category, subject: a.subject, quality: a.quality ?? null, flags: a.flags ?? [], faceOk: !!a.faceOk,
        status: a.status, reason: a.reason ?? null, createdAt: new Date(a.createdAt).toISOString(),
      })),
      weeks: weeks.map((monday) => ({
        monday,
        sunday: addDaysToKey(monday, 6),
        posts: posts.filter((p) => {
          const from = wallTimeToUtcTz(monday, '00:00', info.tz).getTime();
          const to = wallTimeToUtcTz(addDaysToKey(monday, 7), '00:00', info.tz).getTime();
          const t = new Date(p.scheduledAt).getTime();
          return t >= from && t < to;
        }).map((p) => ({
          id: p.id, message: p.message, media: p.media ?? [], scheduledAt: new Date(p.scheduledAt).toISOString(), status: p.status,
          approved: !!p.approvedAt, approvedBy: p.approvedByName ?? null, note: p.lastError ?? null, channels: p.channels ?? [],
          poster: stillOf(p.assetIds),
          flagged: p.qaState === 'flagged',
        })),
      })),
      timezone: info.tz,
    };
  }

  // ------------------------------------------------------------------ the bin

  async addAssets(user: AuthenticatedUser, body: { items?: unknown }) {
    const tenantId = this.scope(user);
    const items = Array.isArray(body?.items) ? body.items.slice(0, MAX_ADD) : [];
    if (!items.length) throw new BadRequestException('Chưa có ảnh/video nào.');
    const ids: string[] = [];
    for (const raw of items) {
      const r = (raw ?? {}) as Record<string, unknown>;
      const url = String(r.url ?? '');
      if (!HTTPS.test(url)) continue;
      const mediaType = r.mediaType === 'video' ? 'video' : 'photo';
      const poster = HTTPS.test(String(r.posterUrl ?? '')) ? String(r.posterUrl) : null;
      const dupe: Row = await this.db.autopilotAsset.findFirst({ where: { tenantId, url }, select: { id: true } }).catch(() => null);
      if (dupe) continue;
      const row: Row = await this.db.autopilotAsset.create({
        data: {
          tenantId, url, mediaType, posterUrl: poster,
          width: num(r.width, 20000), height: num(r.height, 20000), durationSec: num(r.durationSec, 36000),
          phash: /^[0-9a-f]{16}$/i.test(String(r.phash ?? '')) ? String(r.phash).toLowerCase() : null,
          sharpness: num(r.sharpness, 1e7),
          faceOk: r.faceOk === true,
          createdBy: user.userId ?? null,
        },
      });
      ids.push(row.id);
    }
    if (ids.length) {
      await this.audit.log({ tenantId, userId: user.userId, action: 'autopilot.assets_added', resourceType: 'autopilot_asset', metadata: { count: ids.length } });
      // Read in the background: the screen comes back at once, the grid fills as each is read.
      void (async () => { for (const id of ids) await this.readAsset(tenantId, id).catch(() => undefined); })();
    }
    return { added: ids.length };
  }

  async updateAsset(user: AuthenticatedUser, id: string, body: Record<string, unknown>) {
    const tenantId = this.scope(user);
    const cur: Row = await this.db.autopilotAsset.findFirst({ where: { id: String(id ?? ''), tenantId } });
    if (!cur) throw new NotFoundException('Không tìm thấy ảnh/video.');
    if (cur.status === 'used') throw new BadRequestException('Ảnh/video này đã lên bài.');
    const data: Record<string, unknown> = {};
    if ('faceOk' in body) data.faceOk = body.faceOk === true;
    if ('category' in body && (CATEGORIES as readonly string[]).includes(String(body.category))) data.category = String(body.category);
    if (!Object.keys(data).length) throw new BadRequestException('Không có gì để đổi.');
    await this.db.autopilotAsset.updateMany({ where: { id: cur.id, tenantId }, data });
    await this.audit.log({
      tenantId, userId: user.userId, action: 'faceOk' in data ? (data.faceOk ? 'autopilot.face_allowed' : 'autopilot.face_refused') : 'autopilot.asset_updated',
      resourceType: 'autopilot_asset', resourceId: cur.id,
    });
    if (cur.readAt) await this.rejudge(tenantId, cur.id);
    return { ok: true };
  }

  async removeAsset(user: AuthenticatedUser, id: string) {
    const tenantId = this.scope(user);
    const cur: Row = await this.db.autopilotAsset.findFirst({ where: { id: String(id ?? ''), tenantId }, select: { id: true, status: true } });
    if (!cur) throw new NotFoundException('Không tìm thấy ảnh/video.');
    if (cur.status === 'used') throw new BadRequestException('Ảnh/video này đã lên bài — bỏ bài trước.');
    await this.db.autopilotAsset.deleteMany({ where: { id: cur.id, tenantId } });
    await this.audit.log({ tenantId, userId: user.userId, action: 'autopilot.asset_removed', resourceType: 'autopilot_asset', resourceId: cur.id });
    return { ok: true };
  }

  /** Re-run the gate on one item (after a read, or a change by the salon). */
  private async rejudge(tenantId: string, id: string) {
    const r: Row = await this.db.autopilotAsset.findFirst({ where: { id, tenantId } });
    if (!r || r.status === 'used') return;
    const others: Row[] = await this.db.autopilotAsset.findMany({
      where: { tenantId, id: { not: id }, phash: { not: null } }, select: { id: true, phash: true, status: true, createdAt: true }, take: 2000,
    }).catch(() => []);
    const v = judgeAsset(this.toAsset(r), others.map((o) => ({ id: o.id, phash: o.phash, status: o.status, createdAt: new Date(o.createdAt) })));
    // 'wait' (faces without consent) is not a rejection: it stays visible, asking.
    const status = v.status === 'ready' ? 'ready' : 'rejected';
    await this.db.autopilotAsset.updateMany({ where: { id, tenantId, status: { not: 'used' } }, data: { status, reason: v.reason } });
  }

  /**
   * Look at one item once: what kind of picture, what is in it, how good it is,
   * a face, another shop's name. Best effort — no key or no reply leaves it
   * unread and the next sweep tries again. A clip is read from its still.
   */
  async readAsset(tenantId: string, id: string): Promise<void> {
    const r: Row = await this.db.autopilotAsset.findFirst({ where: { id, tenantId } });
    if (!r || r.readAt) return;
    const still = r.mediaType === 'video' ? r.posterUrl : r.url;
    if (!process.env.ANTHROPIC_API_KEY && !process.env.OPENAI_API_KEY) return;
    if (!still) {
      // A clip without a still: judge on what we know (length), no AI.
      await this.db.autopilotAsset.updateMany({ where: { id, tenantId }, data: { readAt: new Date() } });
      await this.rejudge(tenantId, id);
      return;
    }
    const info = await this.tenantInfo(tenantId);
    const out = await llmChat({
      system: 'You sort the photos and video stills a small business uploads for its social media. Reply with ONE JSON object only.',
      messages: [{ role: 'user', content: [
        { type: 'image', source: { type: 'url', url: still } },
        { type: 'text', text:
          `Doanh nghiệp: ${info.restaurant ? 'nhà hàng/quán ăn' : 'tiệm làm đẹp (nail, mi, spa, tóc)'}. Đây là ${r.mediaType === 'video' ? 'một khung hình của video' : 'một ảnh'}.\n`
          + 'Trả về JSON: {"category": một trong "result" (kết quả làm xong, móng/mi/tóc đã làm), "process" (đang làm dịch vụ), "interior" (không gian tiệm), '
          + '"team" (thợ, nhân viên), "product" (sản phẩm, chai lọ, màu sơn), "promo" (ảnh thiết kế có chữ khuyến mãi), "food" (món ăn), "other"; '
          + '"subject": mô tả ngắn tiếng Việt ≤ 10 từ điều thấy được (kiểu, màu, món…); '
          + '"quality": 1–10 (rõ nét, đủ sáng, bố cục gọn để đăng mạng xã hội; 10 là rất đẹp); '
          + '"flags": mảng gồm "face" nếu thấy rõ khuôn mặt một người, "other_shop" nếu có tên/logo của tiệm khác, "text" nếu ảnh có nhiều chữ, "blurry" nếu mờ/rung}. '
          + 'Chỉ ghi điều thấy trong ảnh, không đoán.' },
      ] }] as unknown as ChatMessage[],
      max_tokens: 220,
      timeoutMs: 25_000,
    });
    this.usage?.record({
      feature: 'autopilot', tenantId,
      model: out.ok ? out.reply.usage?.model ?? 'unknown' : 'unknown',
      input: out.ok ? out.reply.usage?.input ?? 0 : 0, output: out.ok ? out.reply.usage?.output ?? 0 : 0,
    });
    const read = parseAssetReading(textOf(out));
    if (!read) return;
    await this.db.autopilotAsset.updateMany({
      where: { id, tenantId },
      data: { category: read.category, subject: read.subject, quality: read.quality, flags: read.flags, readAt: new Date() },
    });
    await this.rejudge(tenantId, id);
  }

  // ------------------------------------------------------------------ settings

  async saveSettings(user: AuthenticatedUser, body: unknown) {
    const tenantId = this.scope(user);
    if (!this.isOwner(user)) throw new ForbiddenException('Chỉ chủ tiệm mới đổi được cách tự động đăng bài.');
    const before = await this.settingsOf(tenantId);
    const next = cleanSettings(body, before);
    const value = { ...next, updatedAt: new Date().toISOString(), updatedBy: user.email ?? null } as never;
    await this.db.setting.upsert({
      where: { tenantId_key: { tenantId, key: AUTOPILOT_KEY } },
      create: { tenantId, key: AUTOPILOT_KEY, value },
      update: { value },
    });
    await this.audit.log({ tenantId, userId: user.userId, action: 'autopilot.settings', resourceType: 'setting', metadata: { from: before.mode, to: next.mode, perWeek: next.perWeek } });
    let approved = 0;
    if (next.mode === 'auto' && before.mode !== 'auto') {
      // "Tự làm hết": the owner's own word, so what the machine already planned goes too.
      approved = await this.approveWhere(tenantId, {}, 'Tự làm hết (chủ tiệm chọn)', user.userId);
    }
    if (next.mode === 'off' && before.mode !== 'off') {
      // Turned off: nothing it planned and nobody approved may go out.
      const n = await this.db.scheduledPost.updateMany({
        where: { tenantId, autopilot: true, status: 'scheduled', approvedAt: null },
        data: { status: 'cancelled', lastError: 'Đã tắt tự động đăng bài.' },
      }).catch(() => ({ count: 0 }));
      await this.releaseAssetsOfCancelled(tenantId);
      if (n.count) await this.audit.log({ tenantId, userId: user.userId, action: 'autopilot.cancelled_on_off', resourceType: 'scheduled_post', metadata: { count: n.count } });
    }
    if (next.mode !== 'off') void this.planTenant(tenantId).catch((e) => this.log.warn(`plan ${tenantId}: ${String(e)}`));
    return { ok: true, settings: next, approved };
  }

  // ------------------------------------------------------------------ approve / drop

  private async approveWhere(tenantId: string, extra: Record<string, unknown>, who: string, userId: string | null): Promise<number> {
    const n = await this.db.scheduledPost.updateMany({
      // A post Lumio's check flagged is not swept up by a bulk yes: it is fixed (or dropped) on its own.
      where: { tenantId, autopilot: true, status: 'scheduled', approvedAt: null, scheduledAt: { gt: new Date() }, OR: [{ qaState: null }, { qaState: { not: 'flagged' } }], ...extra },
      data: { approvedAt: new Date(), approvedByName: who, reviewRequestedAt: null, heldAt: null, lastError: null },
    }).catch(() => ({ count: 0 }));
    if (n.count) await this.audit.log({ tenantId, userId, action: 'autopilot.approved', resourceType: 'scheduled_post', metadata: { count: n.count, who } });
    return n.count;
  }

  /** "Duyệt hết" for one week (Monday, salon time). */
  async approveWeek(user: AuthenticatedUser, monday: string) {
    const tenantId = this.scope(user);
    if (!this.isOwner(user)) throw new ForbiddenException('Chỉ chủ tiệm mới duyệt được.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(monday ?? ''))) throw new BadRequestException('Tuần không hợp lệ.');
    const { tz } = await this.tenantInfo(tenantId);
    const from = wallTimeToUtcTz(monday, '00:00', tz);
    const to = wallTimeToUtcTz(addDaysToKey(monday, 7), '00:00', tz);
    const who = user.supportSession ? 'Lumio (phiên hỗ trợ)' : (user.email ?? 'Chủ tiệm');
    const approved = await this.approveWhere(tenantId, { scheduledAt: { gte: from > new Date() ? from : new Date(), lt: to } }, who, user.userId);
    return { ok: true, approved };
  }

  /** Take one planned post off: it will not go out, and its pictures go back in the bin. */
  async dropPost(user: AuthenticatedUser, postId: string) {
    const tenantId = this.scope(user);
    const p: Row = await this.db.scheduledPost.findFirst({ where: { id: String(postId ?? ''), tenantId, autopilot: true }, select: { id: true, status: true } });
    if (!p) throw new NotFoundException('Không tìm thấy bài.');
    if (p.status !== 'scheduled') throw new BadRequestException('Bài này không còn trong lịch.');
    await this.db.scheduledPost.updateMany({ where: { id: p.id, tenantId }, data: { status: 'cancelled', lastError: 'Chủ tiệm bỏ bài.' } });
    await this.releaseAssetsOfCancelled(tenantId);
    await this.audit.log({ tenantId, userId: user.userId, action: 'autopilot.post_dropped', resourceType: 'scheduled_post', resourceId: p.id });
    return { ok: true };
  }

  /** Items of cancelled autopilot posts go back to ready (re-judged, so a duplicate stays out). */
  private async releaseAssetsOfCancelled(tenantId: string) {
    const gone: Row[] = await this.db.scheduledPost.findMany({
      where: { tenantId, autopilot: true, status: { in: ['cancelled', 'expired'] } }, select: { id: true }, take: 200, orderBy: { updatedAt: 'desc' },
    }).catch(() => []);
    if (!gone.length) return;
    const back: Row[] = await this.db.autopilotAsset.findMany({ where: { tenantId, status: 'used', postId: { in: gone.map((g) => g.id) } }, select: { id: true } }).catch(() => []);
    for (const a of back) {
      await this.db.autopilotAsset.updateMany({ where: { id: a.id, tenantId }, data: { status: 'ready', postId: null, usedAt: null } });
      await this.rejudge(tenantId, a.id);
    }
  }

  // ------------------------------------------------------------------ planning

  async planNow(user: AuthenticatedUser) {
    const tenantId = this.scope(user);
    const s = await this.settingsOf(tenantId);
    if (s.mode === 'off') throw new BadRequestException('Đang tắt tự động đăng bài — bật lên trước.');
    const r = await this.planTenant(tenantId);
    await this.audit.log({ tenantId, userId: user.userId, action: 'autopilot.plan_now', resourceType: 'scheduled_post', metadata: r });
    return r;
  }

  /**
   * Keep this week and next filled. Only empty slots are filled; a slot whose
   * day already holds an autopilot post (any state but cancelled) is taken.
   */
  async planTenant(tenantId: string, now = new Date()): Promise<{ planned: number; short: number }> {
    const settings = await this.settingsOf(tenantId);
    if (settings.mode === 'off') return { planned: 0, short: 0 };
    const info = await this.tenantInfo(tenantId);
    const avail = await this.channelsAvailable(tenantId);
    const channels = settings.channels.filter((c) => avail[c]);
    if (!channels.length) return { planned: 0, short: 0 };

    const existing: Row[] = await this.db.scheduledPost.findMany({
      where: { tenantId, autopilot: true, status: { notIn: ['cancelled'] }, scheduledAt: { gte: new Date(now.getTime() - 8 * 24 * 3600 * 1000) } },
      select: { scheduledAt: true, message: true },
    }).catch(() => []);
    const slots = weeksAhead(now, info.tz).flatMap((m) => weekSlots(m, settings, info.tz, now))
      .filter((s) => !existing.some((p) => Math.abs(new Date(p.scheduledAt).getTime() - s.at.getTime()) < 12 * 3600 * 1000));
    if (!slots.length) return { planned: 0, short: 0 };

    const readyRows: Row[] = await this.db.autopilotAsset.findMany({ where: { tenantId, status: 'ready' }, take: 400 }).catch(() => []);
    const plan = planSlots(slots, readyRows.map((r) => this.toAsset(r)));
    if (!plan.posts.length) return { planned: 0, short: plan.short };

    const conn = await this.channelsAvailable(tenantId);
    const igUser: Row = conn.instagram ? await this.db.messengerPage.findFirst({ where: { tenantId }, orderBy: { createdAt: 'asc' }, select: { igUsername: true } }).catch(() => null) : null;
    const { shop, kit } = await this.publish.postKitFor(tenantId, igUser?.igUsername ?? null);
    const recentRows: Row[] = await this.db.scheduledPost.findMany({
      where: { tenantId, createdAt: { gte: new Date(now.getTime() - 60 * 24 * 3600 * 1000) } }, orderBy: { createdAt: 'desc' }, take: 30, select: { message: true },
    }).catch(() => []);
    const recent = recentRows.map((r) => String(r.message ?? '').split('\n\n')[0]);
    const byId = new Map(readyRows.map((r) => [r.id, r]));
    // rt360: Lumio's spot check — all of a salon's first two weeks, then one post per run.
    const firstEver: Row = await this.db.scheduledPost.findFirst({ where: { tenantId, autopilot: true }, orderBy: { createdAt: 'asc' }, select: { createdAt: true } }).catch(() => null);
    const isNew = !firstEver || now.getTime() - new Date(firstEver.createdAt).getTime() < QA_NEW_DAYS * 24 * 3600 * 1000;
    const qa = qaPicks(plan.posts.length, isNew, Math.random());
    const lang = captionLanguage(settings.language, info);
    // rt361: the salon's own colour and link for the designed version.
    const brandRow: Row = await this.db.tenant.findUnique({ where: { id: tenantId }, select: { branding: true } }).catch(() => null);
    const accent = String((brandRow?.branding as { accentColor?: unknown } | null)?.accentColor ?? '');
    const link = printedLink(shop.bookingUrl);
    let planned = 0;
    for (const [i, p] of plan.posts.entries()) {
      const { caption, headline } = await this.writeCaption(tenantId, info, p, shop, recent, lang);
      recent.unshift(caption);
      const spec = designSpecFor(p, i, { headline: headline ?? fallbackHeadline(p.category, lang), lang, accent, salon: info.name, link });
      const message = kit.starter ? `${caption}\n${kit.starter.startsWith('\n') ? '' : '\n'}${kit.starter}`.replace(/\n{3,}/g, '\n\n') : caption;
      // Until the designed version is drawn, a reel carries its first clip (several raw clips are not a reel).
      const media = (p.kind === 'video' ? p.assetIds.slice(0, 1) : p.assetIds).map((id) => byId.get(id)).filter(Boolean)
        .map((a: Row) => ({ url: a.url, kind: a.mediaType === 'video' ? 'video' : 'image' }));
      const auto = settings.mode === 'auto';
      const post: Row = await this.db.scheduledPost.create({
        data: {
          tenantId, channels, message, media, scheduledAt: p.slot.at, status: 'scheduled', stage: 'ready',
          autopilot: true, assetIds: p.assetIds, createdByName: 'Lumio tự động',
          approvedAt: auto ? new Date() : null, approvedByName: auto ? 'Tự làm hết (máy tự duyệt)' : null,
          reviewRequestedAt: auto ? null : new Date(),
          qaState: qa[i] ? 'pending' : null,
          designState: 'todo', designSpec: spec as never,
        },
      });
      await this.db.autopilotAsset.updateMany({ where: { tenantId, id: { in: p.assetIds }, status: 'ready' }, data: { status: 'used', usedAt: new Date(), postId: post.id } });
      planned += 1;
    }
    // The owner's heads-up: new posts wait for a yes (weekly mode only; full auto needs nothing from them).
    if (planned && settings.mode === 'review' && this.push) {
      const msg = weekReadyPush(planned, lang);
      const owners: Row[] = await this.db.user.findMany({ where: { tenantId, isActive: true, role: 'SALON_ADMIN' }, select: { id: true } }).catch(() => []);
      if (msg && owners.length) {
        await this.push.sendToTenant(tenantId, { ...msg, url: '/salon/office/autopilot', tag: `autopilot-${dayKeyTz(now, info.tz)}` }, { onlyUserIds: owners.map((o) => o.id) }).catch(() => undefined);
      }
    }
    await this.audit.log({ tenantId, userId: null, action: 'autopilot.planned', resourceType: 'scheduled_post', metadata: { planned, short: plan.short, mode: settings.mode } });
    return { planned, short: plan.short };
  }

  /** The caption, marked by the machine itself: up to two tries, then a plain true one. */
  private async writeCaption(
    tenantId: string, info: { name: string; market: string; restaurant: boolean; city: string; tz: string },
    p: PlannedPost, shop: Parameters<typeof checkPost>[1], recent: string[], lang: 'vi' | 'en' | 'fr',
  ): Promise<{ caption: string; headline: string | null }> {
    const fallback = { caption: fallbackCaption(info.name, p.category, p.subjects, lang), headline: null };
    if (!process.env.ANTHROPIC_API_KEY && !process.env.OPENAI_API_KEY) return fallback;
    const month = new Date(p.slot.at).toLocaleDateString('en-US', { month: 'long', timeZone: info.tz });
    const ask = [
      `Business: ${info.name}${info.city ? ` in ${info.city}` : ''} — ${info.restaurant ? 'a restaurant' : 'a beauty salon (nails, lashes, spa)'}.`,
      `Post type: ${p.kind === 'video' ? 'a short vertical video (Reel)' : p.kind === 'carousel' ? `a carousel of ${p.assetIds.length} photos` : 'one photo'}.`,
      `What it shows: ${p.subjects.join('; ') || CATEGORY_LABEL[p.category as keyof typeof CATEGORY_LABEL] || 'the business'}.`,
      `Posting month: ${month}.`,
      `Write the caption in ${lang === 'vi' ? 'Vietnamese' : lang === 'fr' ? 'Canadian French (Quebec)' : 'English'}: 2–4 short sentences, warm and specific to what is shown, one or two emoji at most,`,
      'end with an invitation to book online. NO hashtags, NO phone numbers, NO links, NO prices, NO offers or discounts,',
      'NO opening hours — the post footer adds contact details. Never invent facts.',
      'Reply in this shape only: first line a 2–5 word headline for the picture (same language, no emoji, no numbers), then a blank line, then the caption.',
    ].join('\n');
    let lastProblems: string[] = [];
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const out = await llmChat({
        system: 'You write social media captions for one small local business. Plain text only.',
        messages: [{ role: 'user', content: attempt === 0 ? ask : `${ask}\n\nYour last try failed these checks: ${lastProblems.join(' ')} Write a different caption.` }],
        max_tokens: 300,
        timeoutMs: 25_000,
      });
      this.usage?.record({
        feature: 'autopilot', tenantId,
        model: out.ok ? out.reply.usage?.model ?? 'unknown' : 'unknown',
        input: out.ok ? out.reply.usage?.input ?? 0 : 0, output: out.ok ? out.reply.usage?.output ?? 0 : 0,
      });
      const split = splitHeadline(textOf(out));
      const text = split.caption.replace(/^["“]|["”]$/g, '').trim();
      if (!text) continue;
      const findings = checkPost(`${split.headline ?? ''}\n${text}`, shop).findings.length;
      lastProblems = captionProblems(text, findings, recent);
      if (!lastProblems.length) return { caption: text, headline: split.headline };
    }
    return fallback;
  }

  // ------------------------------------------------------------------ design (rt361)

  /**
   * Posts still waiting for their designed version, soonest first. The page
   * that asks draws them (canvas) and sends each back with designDone. Only
   * posts at least 20 minutes away, so nothing changes under a post going out.
   */
  async designTodo(user: AuthenticatedUser) {
    const tenantId = this.scope(user);
    const rows: Row[] = await this.db.scheduledPost.findMany({
      where: { tenantId, autopilot: true, designState: 'todo', status: 'scheduled', scheduledAt: { gt: new Date(Date.now() + 20 * 60 * 1000) } },
      orderBy: { scheduledAt: 'asc' }, take: 6, select: { id: true, designSpec: true },
    }).catch(() => []);
    const ids = [...new Set(rows.flatMap((r) => ((r.designSpec as { assetIds?: string[] } | null)?.assetIds ?? [])))];
    const assets: Row[] = ids.length ? await this.db.autopilotAsset.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, mediaType: true, durationSec: true } }).catch(() => []) : [];
    return {
      items: rows.map((r) => {
        const spec = (r.designSpec ?? {}) as Record<string, unknown>;
        const want = ((spec.assetIds as string[] | undefined) ?? []);
        return { id: r.id, spec, assets: want.map((id) => assets.find((a) => a.id === id)).filter(Boolean).map((a: Row) => ({ id: a.id, mediaType: a.mediaType, durationSec: a.durationSec ?? null })) };
      }).filter((x) => x.assets.length),
    };
  }

  /**
   * The bytes of one of the salon's own bin items, from our own origin — so
   * the browser can draw it on a canvas and export the result (a file fetched
   * straight from the media host would taint the canvas). Tenant-fenced.
   */
  async assetBytes(user: AuthenticatedUser, id: string): Promise<{ buf: Buffer; type: string }> {
    const tenantId = this.scope(user);
    const a: Row = await this.db.autopilotAsset.findFirst({ where: { id: String(id ?? ''), tenantId }, select: { url: true, mediaType: true } });
    if (!a || !HTTPS.test(String(a.url))) throw new NotFoundException('Không tìm thấy ảnh/video.');
    const res = await fetch(a.url, { signal: AbortSignal.timeout(60_000), redirect: 'follow' }).catch(() => null);
    if (!res || !res.ok) throw new NotFoundException('Không tải được file từ kho.');
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 130_000_000) throw new BadRequestException('File quá lớn.');
    const type = res.headers.get('content-type') || (a.mediaType === 'video' ? 'video/mp4' : 'image/jpeg');
    return { buf, type: /^(image|video)\//.test(type) ? type : 'application/octet-stream' };
  }

  /** The drawn version, uploaded: it becomes what the post carries. */
  async designDone(user: AuthenticatedUser, postId: string, body: { url?: unknown; skip?: unknown }) {
    const tenantId = this.scope(user);
    const p: Row = await this.db.scheduledPost.findFirst({
      where: { id: String(postId ?? ''), tenantId, autopilot: true, designState: 'todo', status: 'scheduled' },
      select: { id: true, media: true, designSpec: true },
    });
    if (!p) throw new NotFoundException('Bài không còn chờ thiết kế.');
    if (body?.skip === true) {
      await this.db.scheduledPost.updateMany({ where: { id: p.id, tenantId }, data: { designState: 'skipped' } });
      return { ok: true };
    }
    const url = String(body?.url ?? '');
    if (!HTTPS.test(url)) throw new BadRequestException('Thiếu file đã thiết kế.');
    const reel = (p.designSpec as { kind?: string } | null)?.kind === 'reel';
    const old = Array.isArray(p.media) ? (p.media as { url: string; kind: string }[]) : [];
    // A photo post keeps its other slides; the cover is the designed one.
    const media = reel ? [{ url, kind: 'video' }] : [{ url, kind: 'image' }, ...old.slice(1)];
    await this.db.scheduledPost.updateMany({ where: { id: p.id, tenantId, designState: 'todo' }, data: { media, designState: 'done' } });
    await this.audit.log({ tenantId, userId: user.userId, action: 'autopilot.designed', resourceType: 'scheduled_post', resourceId: p.id, metadata: { kind: reel ? 'reel' : 'photo' } });
    return { ok: true };
  }

  // ------------------------------------------------------------------ Lumio's spot check (support)

  /**
   * rt360: the specialist's queue — sampled autopilot posts still to go out,
   * across salons (platform staff only; the controller says who). Soonest first.
   */
  async qaQueue(limit = 60) {
    const rows: Row[] = await this.db.scheduledPost.findMany({
      where: { autopilot: true, qaState: 'pending', status: 'scheduled', scheduledAt: { gt: new Date() } },
      orderBy: { scheduledAt: 'asc' }, take: Math.min(200, Math.max(1, limit)),
      select: { id: true, tenantId: true, message: true, media: true, scheduledAt: true, approvedAt: true, channels: true },
    }).catch(() => []);
    const tids = [...new Set(rows.map((r) => r.tenantId))];
    const tenants: Row[] = tids.length ? await this.db.tenant.findMany({ where: { id: { in: tids } }, select: { id: true, name: true, slug: true, timezone: true } }).catch(() => []) : [];
    const tBy = new Map(tenants.map((t) => [t.id, t]));
    return {
      items: rows.map((r) => ({
        id: r.id, salon: tBy.get(r.tenantId)?.name ?? '', slug: tBy.get(r.tenantId)?.slug ?? '', timezone: tBy.get(r.tenantId)?.timezone ?? 'UTC',
        message: r.message, media: r.media ?? [], scheduledAt: new Date(r.scheduledAt).toISOString(), approved: !!r.approvedAt, channels: r.channels ?? [],
      })),
    };
  }

  /**
   * OK or flag one sampled post. A flag clears the approval and holds the post
   * — it cannot go out until the salon approves it again — with the note shown
   * to the salon on its plan. Audited under the salon's tenant.
   */
  async qaDecide(user: AuthenticatedUser, postId: string, body: { ok?: unknown; note?: unknown }) {
    const p: Row = await this.db.scheduledPost.findFirst({ where: { id: String(postId ?? ''), autopilot: true, qaState: 'pending' }, select: { id: true, tenantId: true } });
    if (!p) throw new NotFoundException('Không có bài này trong hàng kiểm tra.');
    const ok = body?.ok === true;
    const note = String(body?.note ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
    if (!ok && !note) throw new BadRequestException('Ghi lý do để tiệm biết cần sửa gì.');
    const who = user.email ?? 'Lumio';
    await this.db.scheduledPost.updateMany({
      where: { id: p.id, tenantId: p.tenantId, qaState: 'pending' },
      data: ok
        ? { qaState: 'ok', qaBy: who, qaAt: new Date() }
        : { qaState: 'flagged', qaNote: note, qaBy: who, qaAt: new Date(), approvedAt: null, approvedByName: null, heldAt: new Date(), lastError: `Lumio kiểm tra: ${note}` },
    });
    await this.audit.log({ tenantId: p.tenantId, userId: user.userId, action: ok ? 'autopilot.qa_ok' : 'autopilot.qa_flagged', resourceType: 'scheduled_post', resourceId: p.id, metadata: ok ? {} : { note } });
    return { ok: true };
  }

  // ------------------------------------------------------------------ the clock

  /** Every salon that turned the autopilot on: read what is unread, keep two weeks filled. */
  async sweep(now = new Date()): Promise<void> {
    const rows: Row[] = await this.db.setting.findMany({ where: { key: AUTOPILOT_KEY }, select: { tenantId: true, value: true } }).catch(() => []);
    for (const r of rows) {
      const s = cleanSettings(r.value, DEFAULT_SETTINGS);
      if (s.mode === 'off') continue;
      const t: Row = await this.db.tenant.findUnique({ where: { id: r.tenantId }, select: { status: true } }).catch(() => null);
      if (t?.status && t.status !== 'ACTIVE') continue;
      try {
        const unread: Row[] = await this.db.autopilotAsset.findMany({ where: { tenantId: r.tenantId, readAt: null }, select: { id: true }, take: 12, orderBy: { createdAt: 'asc' } });
        for (const a of unread) await this.readAsset(r.tenantId, a.id).catch(() => undefined);
        await this.releaseAssetsOfCancelled(r.tenantId);
        await this.planTenant(r.tenantId, now);
      } catch (e) {
        this.log.warn(`autopilot ${r.tenantId}: ${String(e)}`);
      }
    }
  }
}
