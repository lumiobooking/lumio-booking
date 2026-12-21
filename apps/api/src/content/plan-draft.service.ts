import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AiUsageService } from '../common/ai-usage.service';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { chat as llmChat } from '../common/llm';
import { dayKeyTz } from '../common/salon-time';
import { INDUSTRY_KEY, resolveIndustry } from '../common/industry';
import { SocialPublishService } from './social-publish.service';
import { checkPost } from './post-kit';
import { styleFor } from './design-style';
import { AUTOPILOT_KEY, captionLanguage, cleanSettings } from './autopilot';
import { PLAN_SHEET_KEY, cleanSheet, isDayKey, mergeEntry, type PlanSheet } from './plan-sheet';
import {
  DRAFT_HOUR, DRAFT_PER_RUN, STEP_LABEL, briefOf, channelsOf, draftAsk, draftDays, fallbackDraft, pickBin, stepOf, type BinItem,
} from './plan-draft';

type Row = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const HTTPS = /^https:\/\//i;

/**
 * rt504 — the plan's day panel as the one place a post is made.
 * See ./plan-draft for the rules. Team only (Super Admin or a Lumio support
 * session), like every other write to the plan; every query is fenced by the
 * caller's tenant.
 */
@Injectable()
export class PlanDraftService {
  private readonly log = new Logger(PlanDraftService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly publisher: SocialPublishService,
    @Optional() private readonly audit?: AuditService,
    @Optional() private readonly usage?: AiUsageService,
  ) {}

  private get db(): Row { return this.prisma as Row; }

  /** The shop's footer + facts; null when they cannot be read (never blocks a draft). */
  private async kitOf(tenantId: string) {
    try { return await this.publisher.kitForTenant(tenantId); } catch { return null; }
  }

  private team(user: AuthenticatedUser): string {
    if (user.role !== UserRole.SUPER_ADMIN && !user.supportSession) throw new ForbiddenException('Chỉ team Lumio làm bài trong Plan.');
    if (!user.tenantId) throw new BadRequestException('Thiếu tenant.');
    return user.tenantId;
  }

  private async sheetOf(tenantId: string, month: string): Promise<PlanSheet> {
    const row = await this.prisma.setting.findFirst({ where: { tenantId, key: `${PLAN_SHEET_KEY}:${month}` }, select: { value: true } }).catch(() => null);
    return cleanSheet(row?.value ?? null, month);
  }
  private async writeSheet(tenantId: string, month: string, sheet: PlanSheet) {
    const key = `${PLAN_SHEET_KEY}:${month}`;
    const row = await this.prisma.setting.findFirst({ where: { tenantId, key }, select: { id: true } }).catch(() => null);
    if (row?.id) await this.prisma.setting.update({ where: { id: row.id }, data: { value: sheet as never } });
    else await this.prisma.setting.create({ data: { tenantId, key, value: sheet as never } as never });
  }

  private async info(tenantId: string) {
    const t: Row = await this.db.tenant.findUnique({ where: { id: tenantId }, select: { name: true, timezone: true, market: true, businessType: true, city: true, region: true } }).catch(() => null);
    const ap: Row = await this.db.setting.findFirst({ where: { tenantId, key: AUTOPILOT_KEY }, select: { value: true } }).catch(() => null);
    const ind: Row = await this.db.setting.findFirst({ where: { tenantId, key: INDUSTRY_KEY }, select: { value: true } }).catch(() => null);
    const industry = resolveIndustry(ind?.value ?? null, t?.businessType ?? null);
    return {
      name: String(t?.name ?? ''), tz: String(t?.timezone || 'UTC'), city: t?.city ? String(t.city) : '',
      // rt505: the post speaks the market's language (the same rule as auto posting); the plan's notes stay Vietnamese.
      lang: captionLanguage(cleanSettings(ap?.value ?? {}).language, { market: t?.market, region: t?.region, name: t?.name }),
      trade: styleFor(String(industry ?? '')).brief,
    };
  }

  /** The salon's ready bin items with a public address. */
  private async bin(tenantId: string): Promise<BinItem[]> {
    const rows: Row[] = await this.db.autopilotAsset.findMany({
      where: { tenantId, status: 'ready', purgedAt: null }, orderBy: { createdAt: 'desc' }, take: 200,
      select: { id: true, url: true, posterUrl: true, mediaType: true, category: true, subject: true, quality: true, flags: true, faceOk: true, createdAt: true },
    }).catch(() => []);
    return rows.filter((r) => HTTPS.test(String(r.url))).map((r) => ({ ...r, flags: Array.isArray(r.flags) ? r.flags : [], createdAt: new Date(r.createdAt) }));
  }

  /** Addresses already in the salon's upcoming posts — one picture, one post. */
  private async taken(tenantId: string, except?: string | null): Promise<Set<string>> {
    const rows: Row[] = await this.db.scheduledPost.findMany({
      where: { tenantId, status: { in: ['draft', 'scheduled'] }, scheduledAt: { gte: new Date(Date.now() - 86_400_000) }, ...(except ? { id: { not: except } } : {}) },
      select: { media: true }, take: 300,
    }).catch(() => []);
    const out = new Set<string>();
    for (const r of rows) for (const m of (Array.isArray(r.media) ? r.media : [])) if (m && typeof m.url === 'string') out.add(m.url);
    return out;
  }

  private async caption(tenantId: string, info: Awaited<ReturnType<PlanDraftService['info']>>, day: string, topic: string, brief: string, picked: BinItem[]): Promise<string> {
    if (!process.env.ANTHROPIC_API_KEY && !process.env.OPENAI_API_KEY) return fallbackDraft(topic, info.lang);
    const month = new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long' });
    const hasMedia = picked.length ? `It will show: ${picked.map((p) => p.subject || p.category).join('; ')}.` : 'The picture is not chosen yet.';
    const out = await llmChat({
      system: 'You write social media captions for one small local business. Plain text only.',
      messages: [{ role: 'user', content: draftAsk({ shop: info.name, city: info.city, trade: info.trade, lang: info.lang, topic, brief, month, hasMedia }) }],
      max_tokens: 400, timeoutMs: 25_000,
    }).catch(() => ({ ok: false }) as { ok: false });
    const reply = out.ok ? (out as Row).reply : null;
    this.usage?.record({ feature: 'autopilot', tenantId, model: reply?.usage?.model ?? 'unknown', input: reply?.usage?.input ?? 0, output: reply?.usage?.output ?? 0, failed: !out.ok });
    const text = ((reply?.content ?? []) as { type: string; text?: string }[]).filter((b) => b.type === 'text').map((b) => b.text || '').join('\n').trim().replace(/^["“]|["”]$/g, '');
    return text || fallbackDraft(topic, info.lang);
  }

  /**
   * One plan day → one draft post (or the one it already has). The post
   * is a draft in "writing": nothing is sent anywhere until a person
   * presses "Gửi khách duyệt".
   */
  private async draftFor(tenantId: string, day: string, who: AuthenticatedUser): Promise<{ id: string; created: boolean }> {
    const month = day.slice(0, 7);
    const e = (await this.sheetOf(tenantId, month))[day];
    if (!e || !(e.topic.trim() || e.detail.trim())) throw new BadRequestException('Ngày này chưa có chủ đề trong Plan.');
    if (e.postId) {
      const p: Row = await this.db.scheduledPost.findFirst({ where: { id: e.postId, tenantId }, select: { id: true, status: true } }).catch(() => null);
      if (p && p.status !== 'cancelled') return { id: p.id, created: false };
    }
    const info = await this.info(tenantId);
    const picked = pickBin(await this.bin(tenantId), e, await this.taken(tenantId));
    let message = await this.caption(tenantId, info, day, e.topic, briefOf(e.detail), picked);
    // rt544: a plan draft carries the shop's footer (address, phone, booking link, hashtags) like a post
    // started in the composer — it used to go out without one.
    const kit = (await this.kitOf(tenantId))?.kit ?? null;
    if (kit?.starter && !message.includes(kit.starter.trim())) message = `${message.trimEnd()}${kit.starter}`;
    const media = picked.map((a) => ({ url: a.url, kind: a.mediaType === 'video' ? 'video' : 'image', ...(a.mediaType === 'video' && a.posterUrl ? { poster: a.posterUrl } : {}) }));
    const note = picked.length
      ? `Bài nháp tự tạo từ Plan tháng: "${e.topic}". Ảnh/clip gợi ý từ kho, đổi nếu chưa hợp.`
      : `Bài nháp tự tạo từ Plan tháng: "${e.topic}". Kho chưa có ảnh/clip hợp — chọn trong kho hoặc chuyển cho thiết kế.`;
    const r = await this.publisher.save(who, { channels: channelsOf(e.air), message, media, scheduledAt: `${day}T${DRAFT_HOUR}`, status: 'draft', stage: 'writing', teamNote: note });
    if (!r?.id) throw new BadRequestException('Chưa tạo được bài nháp.');
    // Written back to the plan. Somebody else may have drafted this day in
    // the meantime: then theirs stands and ours goes.
    const fresh = await this.sheetOf(tenantId, month);
    const cur = fresh[day];
    if (!cur || (cur.postId && cur.postId !== e.postId)) {
      await this.db.scheduledPost.deleteMany({ where: { id: r.id, tenantId, status: 'draft' } }).catch(() => undefined);
      return { id: cur?.postId ?? r.id, created: false };
    }
    fresh[day] = mergeEntry(cur, { postId: r.id }, day, who.email ?? 'Lumio', new Date());
    await this.writeSheet(tenantId, month, fresh);
    await this.audit?.log({ tenantId, userId: who.userId ?? null, action: 'content.plan_draft', resourceType: 'scheduled_post', resourceId: r.id, metadata: { day, picked: picked.length } }).catch(() => undefined);
    return { id: r.id, created: true };
  }

  /** "Tạo bài nháp" on one day. */
  async draft(user: AuthenticatedUser, day: unknown) {
    const tenantId = this.team(user);
    if (!isDayKey(day)) throw new BadRequestException('day must be YYYY-MM-DD');
    const r = await this.draftFor(tenantId, day, user);
    return { ok: true, ...r, view: await this.viewOf(tenantId, day) };
  }

  /** The panel's "Làm bài" block: the post, where it stands, the bin to pick from. */
  async view(user: AuthenticatedUser, day: unknown) {
    const tenantId = this.team(user);
    if (!isDayKey(day)) throw new BadRequestException('day must be YYYY-MM-DD');
    return this.viewOf(tenantId, day);
  }

  private async viewOf(tenantId: string, day: string) {
    const e = (await this.sheetOf(tenantId, day.slice(0, 7)))[day] ?? null;
    const p: Row = e?.postId ? await this.db.scheduledPost.findFirst({
      where: { id: e.postId, tenantId },
      select: { id: true, message: true, media: true, channels: true, stage: true, status: true, scheduledAt: true, approvedAt: true, reviewRequestedAt: true, writerName: true, designerName: true, teamNote: true, lastError: true },
    }).catch(() => null) : null;
    const step = stepOf(p);
    const taken = await this.taken(tenantId, p?.id ?? null);
    const bin = (await this.bin(tenantId)).filter((a) => !taken.has(a.url)).slice(0, 24)
      .map((a) => ({ id: a.id, url: a.url, poster: a.posterUrl, kind: a.mediaType === 'video' ? 'video' : 'image', category: a.category, subject: a.subject, quality: a.quality }));
    return {
      day, step, label: STEP_LABEL[step],
      post: p && p.status !== 'cancelled' ? {
        id: p.id, message: String(p.message ?? ''), media: Array.isArray(p.media) ? p.media : [], channels: p.channels ?? [], stage: p.stage ?? null,
        status: p.status, scheduledAt: p.scheduledAt, writerName: p.writerName ?? null, designerName: p.designerName ?? null, teamNote: p.teamNote ?? null, lastError: p.lastError ?? null,
      } : null,
      bin,
    };
  }

  /**
   * The panel's buttons. save = keep the words and pictures; design = hand
   * the post to the designer; send = lock it on the calendar and ask the
   * salon to approve. The publisher does the checking, as it does for the
   * composer, so a post that cannot go out is refused here too.
   */
  async finish(user: AuthenticatedUser, day: unknown, body: { message?: unknown; media?: unknown; action?: unknown; time?: unknown }) {
    const tenantId = this.team(user);
    if (!isDayKey(day)) throw new BadRequestException('day must be YYYY-MM-DD');
    const e = (await this.sheetOf(tenantId, day.slice(0, 7)))[day];
    if (!e?.postId) throw new BadRequestException('Ngày này chưa có bài nháp.');
    const p: Row = await this.db.scheduledPost.findFirst({ where: { id: e.postId, tenantId }, select: { id: true, status: true, channels: true, media: true, message: true } }).catch(() => null);
    if (!p || p.status === 'cancelled') throw new NotFoundException('Không tìm thấy bài của ngày này.');
    if (p.status === 'posted') throw new BadRequestException('Bài đã đăng rồi.');
    const action = body?.action === 'send' ? 'send' : body?.action === 'design' ? 'design' : 'save';
    const message = typeof body?.message === 'string' ? body.message.slice(0, 63206) : String(p.message ?? '');
    const media = Array.isArray(body?.media)
      ? (body.media as Row[]).filter((m) => m && typeof m.url === 'string' && HTTPS.test(m.url)).slice(0, 10).map((m) => ({ url: String(m.url), kind: m.kind === 'video' ? 'video' : 'image', ...(m.kind === 'video' && typeof m.poster === 'string' ? { poster: m.poster } : {}) }))
      : (Array.isArray(p.media) ? p.media : []);
    const time = typeof body?.time === 'string' && /^\d{2}:\d{2}$/.test(body.time) ? body.time : DRAFT_HOUR;
    const channels = Array.isArray(p.channels) && p.channels.length ? p.channels : channelsOf(e.air);
    // rt544: the composer's rule, here too — a caption naming another business's phone, address,
    // site or handle is not sent to the client.
    if (action === 'send') {
      const facts = (await this.kitOf(tenantId))?.shop ?? null;
      const bad = facts ? checkPost(message, facts).findings : [];
      if (bad.length) {
        throw new BadRequestException(`Bài có ${bad.length} thông tin không thuộc về tiệm này: ${bad.map((f) => f.expected ? `"${f.found}" → nên là "${f.expected}"` : `"${f.found}"`).join('; ')}. Sửa rồi gửi lại.`);
      }
    }
    await this.publisher.save(user, {
      id: p.id, channels, message, media, scheduledAt: `${day}T${time}`,
      status: action === 'send' ? 'scheduled' : 'draft', stage: action === 'send' ? 'ready' : action === 'design' ? 'design' : 'writing',
    });
    if (action === 'send') {
      await this.publisher.requestReview(user, p.id, 'Bài mới theo Plan tháng — mời anh/chị xem và bấm duyệt ạ.').catch((err) => this.log.warn(`review ask ${p.id}: ${(err as Error).message}`));
    }
    return { ok: true, view: await this.viewOf(tenantId, day) };
  }

  /**
   * Once a day: every salon with a plan gets drafts for its subjects due in
   * the next week — at most DRAFT_PER_RUN per salon per run, so a salon
   * whose plan was just filled is drafted over two days, not in one burst.
   */
  async sweep(): Promise<number> {
    const rows: Row[] = await this.db.setting.findMany({ where: { key: { startsWith: `${PLAN_SHEET_KEY}:` } }, select: { tenantId: true }, distinct: ['tenantId'], take: 2000 }).catch(() => []);
    let made = 0;
    for (const { tenantId } of rows) {
      const t: Row = await this.db.tenant.findUnique({ where: { id: tenantId }, select: { status: true, timezone: true } }).catch(() => null);
      if (!t || t.status !== 'ACTIVE') continue;
      const today = dayKeyTz(new Date(), String(t.timezone || 'UTC'));
      const months = [...new Set([today.slice(0, 7), addMonthOf(today, 7)])];
      const due: string[] = [];
      for (const m of months) due.push(...draftDays(await this.sheetOf(tenantId, m), today));
      const who = { tenantId, userId: null, email: 'Lumio (plan tự động)', role: UserRole.SUPER_ADMIN } as unknown as AuthenticatedUser;
      for (const day of due.slice(0, DRAFT_PER_RUN)) {
        try { if ((await this.draftFor(tenantId, day, who)).created) made += 1; }
        catch (err) { this.log.warn(`plan draft ${tenantId} ${day}: ${(err as Error).message}`); }
      }
    }
    return made;
  }
}

function addMonthOf(day: string, plusDays: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + plusDays - 1);
  return d.toISOString().slice(0, 7);
}
