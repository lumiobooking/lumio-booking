import { BadRequestException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { StaffRole, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser, resolveTenantScope } from '../common/tenant/tenant-context';
import { addDaysToKey, dayKeyTz, startOfDayTz } from '../common/salon-time';
import {
  AGENTS, AgentKey, LEVEL_CONTROLS, Autonomy, DEFAULT_AUTONOMY, Industry, TASK_KINDS,
  clampAutonomy, isAgentKey, isAutonomy,
} from './agents';
import { AiAutonomyService } from './ai-autonomy.service';
import { AiUsageService } from '../common/ai-usage.service';
import { chat as llmChat } from '../common/llm';
import { AssignDraft, agentFromSpeech, assignPrompt, parseAssign } from './assignment';
import { transcribeBytes } from '../common/transcribe';
import { assignmentNeedsApproval } from './autonomy';
import { CampaignStat, Finding, adFindings, currentApproved, mergeCampaigns } from './ads-watch';
import { decryptSecret } from '../payments-hub/crypto.util';
import { getJson } from '../marketing/connectors/social-connector.interface';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;

export interface ApprovalItem {
  /** source:id — the only handle the screen sends back. */
  ref: string;
  source: 'task' | 'post' | 'review' | 'callback';
  agent: AgentKey;
  title: string;
  detail: string;
  at: string;
  link: string | null;
  /** What can be done right here, without leaving the office. */
  actions: ('approve' | 'reject' | 'done' | 'open')[];
  /** What the assistant proposes, for tasks: an ad budget's figures, a media draft's pictures. */
  kind?: string;
  payload?: Record<string, unknown>;
  /** The customer's own words (a review), shown above the drafted reply. */
  quote?: string;
  /** The post's full text and first picture, so it can be approved from here. */
  body?: string;
  image?: string | null;
  channels?: string[];
}

/** Audit actions the office shows as "what the team did". */
const ACTIVITY_PREFIXES = ['ai_office.', 'ai_task.', 'ai_callback.', 'ai_instruction.', 'google_review.', 'post.', 'content.'];

const CURRENCY: Record<string, string> = { US: 'USD', CA: 'CAD', VN: 'VND' };

/**
 * The AI office (rt329): one place that shows the salon's AI team, the work
 * it left for the owner, a morning brief and what it did.
 *
 * Every read and write is fenced by the caller's own tenantId — the office
 * gathers from many tables (posts, reviews, callbacks, payments, stock), which
 * is exactly where a missing fence hides, so the isolation spec records every
 * query this service makes. Only the owner, a manager, or Lumio support (a
 * salon-scoped session) may open it.
 */
@Injectable()
export class AiOfficeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Optional() private readonly autonomy?: AiAutonomyService,
    @Optional() private readonly usage?: AiUsageService,
  ) {}

  private get db(): Row { return this.prisma as Row; }

  /** The tenant this caller may act on, or a refusal. Owner, manager, support only. */
  scope(user: AuthenticatedUser): string {
    const tenantId = resolveTenantScope(user);
    if (!tenantId) throw new NotFoundException('No tenant context');
    if (user.role === UserRole.STAFF && user.staffRole !== StaffRole.MANAGER) {
      throw new ForbiddenException('Only the owner or a manager can open the AI office');
    }
    return tenantId;
  }

  private canChange(user: AuthenticatedUser): boolean {
    return user.role === UserRole.SALON_ADMIN;
  }

  private async tenantInfo(tenantId: string): Promise<{ name: string; timezone: string; market: string; industry: Industry }> {
    const t: Row = await this.db.tenant.findUnique({ where: { id: tenantId }, select: { name: true, timezone: true, market: true, businessType: true } }).catch(() => null);
    return {
      name: t?.name ?? '',
      timezone: t?.timezone || 'UTC',
      market: t?.market || 'US',
      industry: t?.businessType === 'RESTAURANT' ? 'restaurant' : 'salon',
    };
  }

  // ------------------------------------------------------------------ team

  async agents(user: AuthenticatedUser) {
    const tenantId = this.scope(user);
    const info = await this.tenantInfo(tenantId);
    const rows: Row[] = await this.db.aiAgent.findMany({ where: { tenantId } }).catch(() => []);
    const byKey = new Map<string, Row>(rows.map((r) => [r.key, r]));
    const counts = await this.workCounts(tenantId, info.timezone);
    return {
      industry: info.industry,
      canChange: this.canChange(user),
      agents: AGENTS.map((a) => {
        const r = byKey.get(a.key);
        return {
          key: a.key,
          name: a.name,
          room: a.room,
          color: a.color,
          status: a.status,
          role: a.role[info.industry],
          does: a.does[info.industry],
          href: a.href,
          maxAutonomy: a.maxAutonomy,
          autonomy: (isAutonomy(r?.autonomy) ? r.autonomy : DEFAULT_AUTONOMY) as Autonomy,
          on: r ? r.on !== false : true,
          today: counts[a.key] ?? null,
          controls: LEVEL_CONTROLS[a.key] ?? null,
        };
      }),
    };
  }

  async setAgent(user: AuthenticatedUser, key: string, body: { autonomy?: unknown; on?: unknown }) {
    const tenantId = this.scope(user);
    if (!this.canChange(user)) throw new ForbiddenException('Only the owner can change the team');
    if (!isAgentKey(key)) throw new NotFoundException('Unknown assistant');
    const data: { autonomy?: Autonomy; on?: boolean } = {};
    if (body?.autonomy !== undefined) {
      if (!isAutonomy(body.autonomy)) throw new BadRequestException('autonomy must be ask, small or auto');
      data.autonomy = clampAutonomy(key, body.autonomy);
    }
    if (body?.on !== undefined) data.on = body.on === true;
    if (!Object.keys(data).length) throw new BadRequestException('Nothing to change');
    const row: Row = await this.db.aiAgent.upsert({
      where: { tenantId_key: { tenantId, key } },
      create: { tenantId, key, autonomy: data.autonomy ?? DEFAULT_AUTONOMY, on: data.on ?? true, updatedBy: user.userId },
      update: { ...data, updatedBy: user.userId },
    });
    this.autonomy?.forget(tenantId);
    await this.audit.log({ tenantId, userId: user.userId, action: 'ai_office.agent_updated', resourceType: 'ai_agent', resourceId: row.id, metadata: { key, ...data } });
    return { key, autonomy: row.autonomy, on: row.on };
  }

  /** "What each one did today" — one small number per desk, read from real work. */
  private async workCounts(tenantId: string, tz: string): Promise<Partial<Record<AgentKey, { n: number; label: string }>>> {
    const today = dayKeyTz(new Date(), tz);
    const from = startOfDayTz(today, tz);
    const to = startOfDayTz(addDaysToKey(today, 1), tz);
    const safe = <T>(p: Promise<T>, d: T) => p.catch(() => d);
    const [appts, arrived, calls, chats, drafted, toApprove, design, low, pending] = await Promise.all([
      safe(this.db.appointment.count({ where: { tenantId, startTime: { gte: from, lt: to }, status: { notIn: ['CANCELLED', 'NO_SHOW'] } } }), 0),
      safe(this.db.appointment.count({ where: { tenantId, startTime: { gte: from, lt: to }, status: { in: ['ARRIVED', 'COMPLETED'] } } }), 0),
      safe(this.db.voiceCall.count({ where: { tenantId, createdAt: { gte: from, lt: to } } }), 0),
      safe(this.db.messengerThread.count({ where: { tenantId, lastMessageAt: { gte: from, lt: to } } }), 0),
      safe(this.db.googleReview.count({ where: { tenantId, status: 'DRAFTED' } }), 0),
      safe(this.db.scheduledPost.count({ where: { tenantId, ...this.awaitingApprovalWhere() } }), 0),
      safe(this.db.scheduledPost.count({ where: { tenantId, stage: 'design', status: { notIn: ['cancelled', 'posted'] } } }), 0),
      safe(this.lowStock(tenantId), [] as Row[]),
      safe(this.db.aiTask.count({ where: { tenantId, status: 'pending' } }), 0),
    ]);
    return {
      thu: { n: pending + toApprove + drafted, label: 'việc chờ duyệt' },
      lan: { n: arrived, label: 'khách đã đón' },
      ha: { n: calls, label: 'cuộc gọi hôm nay' },
      vy: { n: chats, label: 'cuộc chat hôm nay' },
      may: { n: toApprove, label: 'bài chờ duyệt' },
      ngoc: { n: design, label: 'bài đang làm hình' },
      nam: { n: appts, label: 'lịch hôm nay' },
      kim: { n: low.length, label: 'món sắp hết' },
    };
  }

  private awaitingApprovalWhere() {
    return { status: 'scheduled', stage: 'ready', approvedAt: null, heldAt: null, scheduledAt: { gte: new Date() } };
  }

  private async lowStock(tenantId: string): Promise<Row[]> {
    const items: Row[] = await this.db.supplyItem.findMany({
      where: { tenantId, isActive: true, lowStockThreshold: { gt: 0 } },
      select: { id: true, name: true, stockQty: true, lowStockThreshold: true, unit: true },
      take: 500,
    });
    return items.filter((i) => i.stockQty <= i.lowStockThreshold);
  }

  // ------------------------------------------------------------- approvals

  /** Everything waiting on the owner, from every desk, newest first. */
  async approvals(user: AuthenticatedUser): Promise<{ items: ApprovalItem[]; total: number }> {
    const tenantId = this.scope(user);
    const safe = <T>(p: Promise<T>) => p.catch(() => [] as unknown as T);
    const [tasks, posts, reviews, callbacks] = await Promise.all([
      safe<Row[]>(this.db.aiTask.findMany({ where: { tenantId, status: 'pending' }, orderBy: { createdAt: 'desc' }, take: 50 })),
      safe<Row[]>(this.db.scheduledPost.findMany({ where: { tenantId, ...this.awaitingApprovalWhere() }, orderBy: { scheduledAt: 'asc' }, take: 30, select: { id: true, message: true, scheduledAt: true, updatedAt: true, channels: true, media: true, imageUrl: true } })),
      safe<Row[]>(this.db.googleReview.findMany({ where: { tenantId, status: 'DRAFTED' }, orderBy: { createdAt: 'desc' }, take: 30, select: { id: true, reviewerName: true, starRating: true, comment: true, draftReply: true, createdAt: true } })),
      safe<Row[]>(this.db.aiCallbackTask.findMany({ where: { tenantId, doneAt: null }, orderBy: { createdAt: 'desc' }, take: 30, select: { id: true, channel: true, summary: true, name: true, phone: true, createdAt: true } })),
    ]);
    const items: ApprovalItem[] = [];
    for (const t of tasks) {
      items.push({
        ref: `task:${t.id}`, source: 'task', agent: isAgentKey(t.agentKey) ? t.agentKey : (TASK_KINDS[t.kind] ?? 'thu'),
        title: t.title, detail: t.detail || '', at: new Date(t.createdAt).toISOString(), link: t.link ?? null, actions: ['approve', 'reject'],
        kind: t.kind, payload: (t.payload && typeof t.payload === 'object') ? t.payload : {},
      });
    }
    for (const p of posts) {
      items.push({
        ref: `post:${p.id}`, source: 'post', agent: 'may',
        title: firstLine(p.message) || 'Bài đăng chờ duyệt', detail: `Lên lịch ${new Date(p.scheduledAt).toISOString()}`,
        at: new Date(p.updatedAt).toISOString(), link: `/salon/approve-posts?post=${encodeURIComponent(p.id)}`, actions: ['approve', 'open'],
        body: String(p.message ?? '').slice(0, 600), image: firstImage(p.media, p.imageUrl),
        channels: Array.isArray(p.channels) ? (p.channels as unknown[]).map(String).slice(0, 4) : [],
      });
    }
    for (const r of reviews) {
      items.push({
        ref: `review:${r.id}`, source: 'review', agent: 'vy',
        title: `Trả lời đánh giá ${r.starRating}★ của ${r.reviewerName || 'khách'}`, detail: (r.draftReply || '').slice(0, 200),
        at: new Date(r.createdAt).toISOString(), link: '/salon/reviews-replies', actions: ['open'],
        quote: String(r.comment ?? '').slice(0, 300),
      });
    }
    for (const c of callbacks) {
      items.push({
        ref: `callback:${c.id}`, source: 'callback', agent: c.channel === 'voice' ? 'ha' : 'vy',
        title: `Gọi lại ${c.name || c.phone || 'khách'}`, detail: (c.summary || '').slice(0, 200),
        at: new Date(c.createdAt).toISOString(), link: '/salon/calendar', actions: ['done'],
      });
    }
    items.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
    return { items, total: items.length };
  }

  /** Approve / reject an assistant's task, or mark a callback done — always inside the caller's salon. */
  async decide(user: AuthenticatedUser, ref: string, decision: string) {
    const tenantId = this.scope(user);
    const [source, id] = String(ref ?? '').split(':');
    if (!id) throw new BadRequestException('Bad reference');
    if (source === 'task') {
      if (decision !== 'approve' && decision !== 'reject') throw new BadRequestException('decision must be approve or reject');
      const status = decision === 'approve' ? 'approved' : 'rejected';
      const task: Row = await this.db.aiTask.findFirst({ where: { id, tenantId, status: 'pending' }, select: { id: true, kind: true, payload: true } }).catch(() => null);
      if (!task) throw new NotFoundException('Task not found');
      const n = await this.db.aiTask.updateMany({ where: { id, tenantId, status: 'pending' }, data: { status, decidedBy: user.userId, decidedAt: new Date() } });
      if (!n.count) throw new NotFoundException('Task not found');
      let postId: string | null = null;
      if (status === 'approved' && task.kind === 'media') {
        // Ngọc's pictures and clips, approved: into the post team's library for Mây.
        const urls = ((task.payload as { media?: unknown } | null)?.media as unknown[] | undefined ?? []).map(String).filter((u) => /^https:\/\//.test(u)).slice(0, 10);
        for (const url of urls) {
          const has: Row = await this.db.mediaLibraryItem.findFirst({ where: { tenantId, url }, select: { id: true } }).catch(() => null);
          if (!has) await this.db.mediaLibraryItem.create({ data: { tenantId, url, kind: 'promo', title: 'Ngọc (AI) dựng', source: 'ngoc', consent: true, aiAllowed: true, status: 'ready', createdBy: user.userId } }).catch(() => undefined);
        }
      }
      // rt339: a video from Ngọc's AI Video desk follows its task — approved or sent back.
      const avProjectId = (task.payload as { avProjectId?: unknown } | null)?.avProjectId;
      if (task.kind === 'media' && typeof avProjectId === 'string') {
        await this.db.avProject?.updateMany({ where: { id: avProjectId, tenantId, taskId: id }, data: { status: status === 'approved' ? 'done' : 'ready' } }).catch(() => undefined);
      }
      if (status === 'approved' && task.kind === 'post') {
        const draft = String((task.payload as { draft?: unknown } | null)?.draft ?? '').trim();
        if (draft) postId = await this.postDraftFrom(tenantId, id, draft, (await this.tenantInfo(tenantId)).timezone);
      }
      await this.audit.log({ tenantId, userId: user.userId, action: `ai_task.${status}`, resourceType: 'ai_task', resourceId: id, metadata: { kind: task.kind } });
      return { ok: true, status, postId };
    }
    if (source === 'callback') {
      if (decision !== 'done') throw new BadRequestException('decision must be done');
      const n = await this.db.aiCallbackTask.updateMany({ where: { id, tenantId, doneAt: null }, data: { doneAt: new Date(), doneBy: user.userId } });
      if (!n.count) throw new NotFoundException('Task not found');
      await this.audit.log({ tenantId, userId: user.userId, action: 'ai_callback.done', resourceType: 'ai_callback_task', resourceId: id, metadata: { from: 'ai_office' } });
      return { ok: true, status: 'done' };
    }
    // Posts and review replies are approved on their own screens, which own those rules.
    throw new BadRequestException('Open this item on its own screen');
  }

  /**
   * The owner hands a job in plain words ("Giao việc cho Thư"). Thư turns it
   * into one draft for the right desk (assignment.ts). At "Luôn hỏi" the draft
   * waits in the tray; looser, a post draft lands straight on the team's
   * board. Nothing is ever posted or sent from here. If the model cannot be
   * reached, the job still lands in the tray, word for word, for the team.
   */
  /** rt353: recent voice commands per person (a small brake on a stuck mic or a loop). */
  private readonly heard = new Map<string, number[]>();

  /**
   * rt353: a job said out loud. The browser records it; this turns it into
   * text (OpenAI speech-to-text, the platform key) and, when it opens with an
   * assistant's name, picks that assistant. Nothing is assigned here: the
   * owner sees the words in the job box and sends them (or fixes them first).
   */
  async voiceCommand(user: AuthenticatedUser, body: { audio?: unknown; mime?: unknown; lang?: unknown }, env: Record<string, string | undefined> = process.env) {
    const tenantId = this.scope(user);
    const b64 = String(body?.audio ?? '').replace(/^data:[^,]*,/, '');
    if (!b64) throw new BadRequestException('NO_AUDIO');
    if (b64.length > 4_200_000) throw new BadRequestException('AUDIO_TOO_LONG');
    const now = Date.now();
    const key = `${tenantId}:${user.userId}`;
    const recent = (this.heard.get(key) ?? []).filter((t) => now - t < 10 * 60_000);
    if (recent.length >= 30) throw new BadRequestException('TOO_MANY_VOICE_COMMANDS');
    recent.push(now); this.heard.set(key, recent);
    if (!String(env.OPENAI_API_KEY ?? '').trim()) return { text: null, agent: null, reason: 'NO_SPEECH_ENGINE' };
    const mime = String(body?.mime ?? 'audio/webm').slice(0, 60);
    const lang = body?.lang === 'en' ? 'en' : 'vi';
    const audio = Buffer.from(b64, 'base64');
    const names = AGENTS.map((a) => a.name).join(', ');
    const heard = await transcribeBytes(new Uint8Array(audio), mime, { language: lang, prompt: `Văn phòng AI của tiệm. Nhân viên: ${names}. Giao việc: đăng bài, nhắn khách, khuyến mãi, lịch hẹn.` }, env);
    if (!heard) return { text: null, agent: null, reason: 'NOT_HEARD' };
    const picked = agentFromSpeech(heard, AGENTS.filter((a) => a.status === 'live').map((a) => ({ key: a.key, name: a.name })));
    await this.audit.log({ tenantId, userId: user.userId, action: 'ai_office.voice_command', resourceType: 'ai_office', metadata: { chars: heard.length, agent: picked.agent } });
    return { text: picked.text, agent: picked.agent, reason: null };
  }

  async assign(user: AuthenticatedUser, body: { agent?: unknown; text?: unknown }) {
    const tenantId = this.scope(user);
    const hint = isAgentKey(body?.agent) ? body.agent : 'thu';
    const text = String(body?.text ?? '').trim().slice(0, 1000);
    if (!text) throw new BadRequestException('Write what the assistant should do');
    const info = await this.tenantInfo(tenantId);

    let d: AssignDraft | null = null;
    const p = assignPrompt({ salon: info.name, industry: info.industry, text, hint });
    const out = await llmChat({ system: p.system, messages: [{ role: 'user', content: p.user }], max_tokens: 700, timeoutMs: 15000 }).catch(() => null);
    if (out && out.ok) {
      this.usage?.record({
        feature: 'content-ideas', tenantId, model: out.reply.usage?.model ?? 'unknown',
        input: out.reply.usage?.input ?? 0, output: out.reply.usage?.output ?? 0,
        cacheRead: out.reply.usage?.cacheRead ?? 0, cacheWrite: out.reply.usage?.cacheWrite ?? 0, failed: false,
      });
      d = parseAssign(out.reply.content.filter((b) => b.type === 'text').map((b) => (b as { text: string }).text).join(' '), hint);
    }

    if (!d) {
      const row: Row = await this.db.aiTask.create({
        data: { tenantId, agentKey: hint, kind: 'assignment', title: text.split('\n')[0].slice(0, 140), detail: text, status: 'pending', createdBy: user.userId, payload: { from: 'owner', words: text } },
      });
      await this.audit.log({ tenantId, userId: user.userId, action: 'ai_office.assigned', resourceType: 'ai_task', resourceId: row.id, metadata: { agent: hint, drafted: false } });
      return { id: row.id, agent: hint, title: row.title, drafted: false, reply: 'Thư đã ghi lại việc này, đội Lumio sẽ xử lý.' };
    }

    const thuLevel = this.autonomy ? await this.autonomy.levelFor(tenantId, 'thu').catch(() => null) : 'ask';
    const straight = d.kind === 'post' && !assignmentNeedsApproval(thuLevel ?? 'ask');
    const status = d.kind === 'note' ? 'done' : straight ? 'approved' : 'pending';
    const row: Row = await this.db.aiTask.create({
      data: {
        tenantId, agentKey: d.agent, kind: d.kind, title: d.title, detail: d.reply || text, status, createdBy: user.userId,
        payload: { from: 'owner', words: text, draft: d.draft, segment: d.segment },
        ...(status === 'approved' ? { decidedBy: user.userId, decidedAt: new Date() } : {}),
      },
    });
    if (straight) await this.postDraftFrom(tenantId, row.id, d.draft, info.timezone);
    await this.audit.log({ tenantId, userId: user.userId, action: 'ai_office.assigned', resourceType: 'ai_task', resourceId: row.id, metadata: { agent: d.agent, kind: d.kind, drafted: true } });
    return { id: row.id, agent: d.agent, title: d.title, kind: d.kind, drafted: true, status, reply: d.reply };
  }

  /**
   * An approved post draft becomes a DRAFT on the team's board — stage
   * "writing", status "draft", tomorrow evening — so the team (and Mây's own
   * rule) still stand between it and the salon's page.
   */
  private async postDraftFrom(tenantId: string, taskId: string, draft: string, tz: string) {
    const tomorrow = addDaysToKey(dayKeyTz(new Date(), tz), 1);
    const at = new Date(startOfDayTz(tomorrow, tz).getTime() + (19 * 60 + 30) * 60_000);
    const post: Row = await this.db.scheduledPost.create({
      data: { tenantId, message: draft, scheduledAt: at, status: 'draft', stage: 'writing', writerName: 'Mây (AI)', createdByName: 'Thư (AI)' },
    }).catch(() => null);
    if (post) await this.db.aiTask.updateMany({ where: { id: taskId, tenantId }, data: { link: `/salon/approve-posts?post=${post.id}`, payload: { postId: post.id, draft } } }).catch(() => undefined);
    return post?.id ?? null;
  }

  // ------------------------------------------------------------- the brief

  /** The 8 a.m. brief, from real numbers only. Nothing here is guessed. */
  async brief(user: AuthenticatedUser) {
    const tenantId = this.scope(user);
    const info = await this.tenantInfo(tenantId);
    const tz = info.timezone;
    const today = dayKeyTz(new Date(), tz);
    const yday = addDaysToKey(today, -1);
    const tFrom = startOfDayTz(today, tz), tTo = startOfDayTz(addDaysToKey(today, 1), tz);
    const yFrom = startOfDayTz(yday, tz), yTo = tFrom;
    const safe = <T>(p: Promise<T>, d: T) => p.catch(() => d);
    const [apptsToday, firstAppt, paid, newCustomers, calls, booked, low, approvals] = await Promise.all([
      safe(this.db.appointment.count({ where: { tenantId, startTime: { gte: tFrom, lt: tTo }, status: { notIn: ['CANCELLED', 'NO_SHOW'] } } }), 0),
      safe(this.db.appointment.findFirst({ where: { tenantId, startTime: { gte: tFrom, lt: tTo }, status: { notIn: ['CANCELLED', 'NO_SHOW'] } }, orderBy: { startTime: 'asc' }, select: { startTime: true } }), null as Row),
      safe(this.db.payment.findMany({ where: { tenantId, status: 'PAID', paidAt: { gte: yFrom, lt: yTo } }, select: { amountCents: true, currency: true }, take: 5000 }), [] as Row[]),
      safe(this.db.customer.count({ where: { tenantId, createdAt: { gte: yFrom, lt: yTo } } }), 0),
      safe(this.db.voiceCall.count({ where: { tenantId, createdAt: { gte: yFrom, lt: yTo } } }), 0),
      safe(this.db.voiceCall.count({ where: { tenantId, createdAt: { gte: yFrom, lt: yTo }, outcome: 'booked' } }), 0),
      safe(this.lowStock(tenantId), [] as Row[]),
      this.approvals(user),
    ]);
    // "Hôm qua đội AI đã làm": one line per desk, from yesterday's own records.
    const [yChats, yBookedChats, yArrived, yCallbacks, yDrafted, yPosted, yTasks] = await Promise.all([
      safe(this.db.messengerThread.count({ where: { tenantId, lastMessageAt: { gte: yFrom, lt: yTo } } }), 0),
      safe(this.db.appointment.count({ where: { tenantId, createdAt: { gte: yFrom, lt: yTo }, source: { in: ['messenger', 'instagram', 'zalo'] } } }), 0),
      safe(this.db.appointment.count({ where: { tenantId, startTime: { gte: yFrom, lt: yTo }, status: { in: ['ARRIVED', 'COMPLETED'] } } }), 0),
      safe(this.db.aiCallbackTask.count({ where: { tenantId, createdAt: { gte: yFrom, lt: yTo } } }), 0),
      safe(this.db.googleReview.count({ where: { tenantId, status: 'DRAFTED', createdAt: { gte: yFrom, lt: yTo } } }), 0),
      safe(this.db.scheduledPost.count({ where: { tenantId, status: 'posted', postedAt: { gte: yFrom, lt: yTo } } }), 0),
      safe(this.db.aiTask.count({ where: { tenantId, createdAt: { gte: yFrom, lt: yTo }, agentKey: { in: ['khoa', 'ngoc'] } } }), 0),
    ]);
    const yesterdayByAgent = [
      { agent: 'lan', n: yArrived, key: 'arrived' },
      { agent: 'ha', n: calls, key: 'calls', extra: booked, extra2: yCallbacks },
      { agent: 'vy', n: yChats, key: 'chats', extra: yBookedChats, extra2: yDrafted },
      { agent: 'may', n: yPosted, key: 'posted' },
      { agent: 'khoa', n: yTasks, key: 'proposals' },
    ].filter((r) => r.n > 0 || (r.extra ?? 0) > 0);
    const revenueCents = paid.reduce((s: number, p: Row) => s + (Number(p.amountCents) || 0), 0);
    const currency = paid.find((p: Row) => p.currency)?.currency || CURRENCY[info.market] || 'USD';
    return {
      date: today,
      yesterday: yday,
      salon: info.name,
      industry: info.industry,
      timezone: tz,
      today: { appointments: apptsToday, firstAt: firstAppt?.startTime ? new Date(firstAppt.startTime).toISOString() : null },
      yesterdayNumbers: { revenueCents, currency, payments: paid.length, newCustomers, calls, callsBooked: booked },
      waiting: {
        total: approvals.total,
        bySource: approvals.items.reduce((m: Record<string, number>, i) => { m[i.source] = (m[i.source] ?? 0) + 1; return m; }, {}),
        top: approvals.items.slice(0, 3),
      },
      lowStock: low.slice(0, 5).map((i) => ({ name: i.name, qty: i.stockQty, unit: i.unit })),
      lowStockCount: low.length,
      yesterdayByAgent,
    };
  }

  // ---------------------------------------------------------- profile

  /** One assistant's card: this week's numbers, what it did today, the owner's rules it follows. */
  async profile(user: AuthenticatedUser, key: string) {
    const tenantId = this.scope(user);
    if (!isAgentKey(key)) throw new NotFoundException('Unknown assistant');
    const info = await this.tenantInfo(tenantId);
    const today = dayKeyTz(new Date(), info.timezone);
    const wFrom = startOfDayTz(addDaysToKey(today, -6), info.timezone);
    const tFrom = startOfDayTz(today, info.timezone);
    const safe = <T>(p: Promise<T>, d: T) => p.catch(() => d);
    const c = (model: string, where: Record<string, unknown>) => safe<number>(this.db[model].count({ where: { tenantId, ...where } }), 0);
    const week: { key: string; n: number }[] = [];
    const push = async (k: string, p: Promise<number>) => { week.push({ key: k, n: await p }); };
    if (key === 'may') {
      await push('posted', c('scheduledPost', { status: 'posted', postedAt: { gte: wFrom } }));
      await push('returned', c('scheduledPost', { heldAt: { gte: wFrom } }));
      const views: Row[] = await safe(this.db.socialPost.findMany({ where: { tenantId, publishedAt: { gte: wFrom }, deletedAt: null }, select: { views: true }, take: 500 }), []);
      week.push({ key: 'views', n: views.reduce((n: number, r: Row) => n + (Number(r.views) || 0), 0) });
      await push('toApprove', c('scheduledPost', this.awaitingApprovalWhere()));
    } else if (key === 'ha') {
      await push('calls', c('voiceCall', { createdAt: { gte: wFrom } }));
      await push('booked', c('voiceCall', { createdAt: { gte: wFrom }, outcome: 'booked' }));
      await push('callbacks', c('aiCallbackTask', { doneAt: null }));
    } else if (key === 'vy') {
      await push('chats', c('messengerThread', { lastMessageAt: { gte: wFrom } }));
      await push('bookedFromChat', c('appointment', { createdAt: { gte: wFrom }, source: { in: ['messenger', 'instagram', 'zalo'] } }));
      await push('reviewsDrafted', c('googleReview', { status: 'DRAFTED' }));
      await push('reviewsReplied', c('googleReview', { repliedAt: { gte: wFrom } }));
    } else if (key === 'lan') {
      await push('arrived', c('appointment', { startTime: { gte: wFrom }, status: { in: ['ARRIVED', 'COMPLETED'] } }));
      await push('payments', c('payment', { status: 'PAID', paidAt: { gte: wFrom } }));
      await push('newClients', c('customer', { createdAt: { gte: wFrom } }));
    } else if (key === 'nam') {
      await push('bookings', c('appointment', { startTime: { gte: wFrom }, status: { notIn: ['CANCELLED'] } }));
      await push('noShows', c('appointment', { startTime: { gte: wFrom }, status: 'NO_SHOW' }));
    } else if (key === 'kim') {
      week.push({ key: 'low', n: (await safe(this.lowStock(tenantId), [] as Row[])).length });
      await push('items', c('supplyItem', { isActive: true }));
    } else if (key === 'tu') {
      await push('bookings', c('appointment', { createdAt: { gte: wFrom } }));
      await push('newClients', c('customer', { createdAt: { gte: wFrom } }));
    } else if (key === 'thu') {
      week.push({ key: 'waiting', n: (await this.approvals(user)).total });
      await push('decided', c('aiTask', { decidedAt: { gte: wFrom } }));
    } else {
      await push('proposals', c('aiTask', { agentKey: key, createdAt: { gte: wFrom } }));
      await push('approved', c('aiTask', { agentKey: key, status: 'approved', decidedAt: { gte: wFrom } }));
    }
    const log: Row[] = await safe(this.db.auditLog.findMany({
      where: { tenantId, createdAt: { gte: tFrom }, OR: ACTIVITY_PREFIXES.map((p) => ({ action: { startsWith: p } })) },
      orderBy: { createdAt: 'desc' }, take: 40, select: { id: true, action: true, metadata: true, createdAt: true },
    }), []);
    const rules: Row[] = ['ha', 'vy', 'lan', 'thu'].includes(key)
      ? await safe(this.db.aiInstruction.findMany({ where: { tenantId, on: true }, orderBy: { updatedAt: 'desc' }, take: 5, select: { id: true, kind: true, text: true } }), [])
      : [];
    return {
      key,
      week,
      today: log.filter((r) => agentOfAction(r.action, r.metadata) === key).slice(0, 10).map((r) => ({ id: r.id, action: r.action, at: new Date(r.createdAt).toISOString() })),
      rules: rules.map((r) => ({ id: r.id, kind: r.kind, text: String(r.text ?? '').slice(0, 160) })),
    };
  }

  // --------------------------------------------------- proposals (GĐ2–3)

  /**
   * Work an assistant puts in front of the owner: an ad budget (Khoa), a
   * picture or video (Ngọc), a post idea (Mây), a note (Thư). Written by the
   * Lumio team in a support session, or by the owner for themselves. It does
   * nothing until the owner approves it in the tray — and an ad budget is
   * never spent by the software: approving it is the owner's yes to the team.
   */
  async propose(user: AuthenticatedUser, body: Record<string, unknown>) {
    const tenantId = this.scope(user);
    if (user.role !== UserRole.SALON_ADMIN) throw new ForbiddenException('Only the owner or the Lumio team can file a proposal');
    const kind = String(body?.kind ?? '');
    const agent = TASK_KINDS[kind];
    if (!agent || kind === 'assignment' || kind === 'callback' || kind === 'reply' || kind === 'ads_alert') throw new BadRequestException('Unknown proposal kind');
    const title = String(body?.title ?? '').trim().slice(0, 140);
    if (!title) throw new BadRequestException('A proposal needs a title');
    const detail = String(body?.detail ?? '').trim().slice(0, 2000);
    const payload: Record<string, unknown> = {};
    if (kind === 'ad_budget') {
      const daily = Math.round(Number(body?.dailyCents));
      const days = Math.round(Number(body?.days));
      if (!Number.isFinite(daily) || daily <= 0 || daily > 10_000_000) throw new BadRequestException('dailyCents must be a positive amount');
      if (!Number.isFinite(days) || days < 1 || days > 90) throw new BadRequestException('days must be 1–90');
      payload.dailyCents = daily;
      payload.days = days;
      payload.totalCents = daily * days;
      payload.channel = String(body?.channel ?? 'facebook').slice(0, 30);
      payload.currency = String(body?.currency ?? '').slice(0, 3).toUpperCase() || null;
    }
    if (kind === 'media') {
      const urls = (Array.isArray(body?.media) ? body.media : []).map((u) => String(u)).filter((u) => /^https:\/\//.test(u)).slice(0, 10);
      payload.media = urls;
    }
    const link = typeof body?.link === 'string' && /^\/salon\//.test(body.link) ? body.link.slice(0, 300) : null;
    const row: Row = await this.db.aiTask.create({
      data: { tenantId, agentKey: agent, kind, title, detail, status: 'pending', payload, link, createdBy: user.userId },
    });
    await this.audit.log({ tenantId, userId: user.userId, action: 'ai_office.proposed', resourceType: 'ai_task', resourceId: row.id, metadata: { agent, kind, support: !!user.supportSession } });
    return { id: row.id, agent, kind, title };
  }

  // ------------------------------------------------------- marketing room

  /** The marketing team's board: posts by stage, proposals, this month's spend. */
  async marketing(user: AuthenticatedUser) {
    const tenantId = this.scope(user);
    const info = await this.tenantInfo(tenantId);
    const now = new Date();
    const weekAgo = new Date(now.getTime() - 7 * 86400_000);
    const month = dayKeyTz(now, info.timezone).slice(0, 7);
    const safe = <T>(p: Promise<T>, d: T) => p.catch(() => d);
    const [open, posted, proposals, spend] = await Promise.all([
      safe<Row[]>(this.db.scheduledPost.findMany({
        where: { tenantId, status: { in: ['draft', 'scheduled', 'publishing', 'failed'] } },
        orderBy: { scheduledAt: 'asc' }, take: 120,
        select: { id: true, message: true, stage: true, status: true, scheduledAt: true, approvedAt: true, heldAt: true, writerName: true, designerName: true, media: true, channels: true, updatedAt: true },
      }), []),
      safe<Row[]>(this.db.scheduledPost.findMany({
        where: { tenantId, status: 'posted', postedAt: { gte: weekAgo } },
        orderBy: { postedAt: 'desc' }, take: 30, select: { id: true, message: true, postedAt: true, results: true, channels: true },
      }), []),
      safe<Row[]>(this.db.aiTask.findMany({
        where: { tenantId, agentKey: { in: ['may', 'ngoc', 'khoa', 'tu'] } },
        orderBy: { createdAt: 'desc' }, take: 30,
        select: { id: true, agentKey: true, kind: true, title: true, status: true, payload: true, createdAt: true, decidedAt: true },
      }), []),
      safe<Row[]>(this.db.marketingSpend.findMany({ where: { tenantId, periodMonth: month }, select: { channel: true, amountCents: true, currency: true, leads: true, clicks: true } }), []),
    ]);
    const chans = (c: unknown) => (Array.isArray(c) ? (c as unknown[]).map(String).slice(0, 4) : []);
    const card = (p: Row) => ({
      id: p.id, title: firstLine(p.message) || '—', at: p.scheduledAt ? new Date(p.scheduledAt).toISOString() : null,
      writer: p.writerName ?? null, designer: p.designerName ?? null, media: Array.isArray(p.media) ? p.media.length : 0,
      channels: chans(p.channels),
    });
    // The month's results and the week's plan — real rows only.
    const today = dayKeyTz(now, info.timezone);
    const mFrom = startOfDayTz(`${month}-01`, info.timezone);
    const tFrom = startOfDayTz(today, info.timezone);
    const [ideas, social, chatsMonth, bookedMonth, todayLog] = await Promise.all([
      safe<Row[]>(this.db.contentIdea.findMany({
        where: { tenantId, forDate: { gte: today, lte: addDaysToKey(today, 7) }, status: { in: ['draft', 'published'] }, rank: { lte: 2 } },
        orderBy: { forDate: 'asc' }, take: 12, select: { id: true, title: true, forDate: true },
      }), []),
      safe<Row[]>(this.db.socialPost.findMany({ where: { tenantId, periodMonth: month, deletedAt: null }, select: { views: true }, take: 2000 }), []),
      safe(this.db.messengerThread.count({ where: { tenantId, createdAt: { gte: mFrom } } }), 0),
      safe(this.db.appointment.count({ where: { tenantId, createdAt: { gte: mFrom }, status: { notIn: ['CANCELLED'] }, OR: [{ source: { in: ['messenger', 'instagram', 'zalo'] } }, { utmSource: { not: null } }] } }), 0),
      safe<Row[]>(this.db.auditLog.findMany({
        where: { tenantId, createdAt: { gte: tFrom }, OR: ['ai_office.', 'ai_task.', 'post.', 'content.', 'google_review.'].map((p) => ({ action: { startsWith: p } })) },
        orderBy: { createdAt: 'desc' }, take: 20, select: { id: true, action: true, metadata: true, createdAt: true },
      }), []),
    ]);
    const future = (p: Row) => p.scheduledAt && new Date(p.scheduledAt) >= now;
    const columns = {
      plan: ideas.map((i) => ({ id: i.id, title: String(i.title ?? '').slice(0, 90), at: i.forDate, writer: null, designer: null, media: 0, channels: [] as string[] })),
      writing: open.filter((p) => p.stage === 'writing').map(card),
      design: open.filter((p) => p.stage === 'design').map(card),
      approve: open.filter((p) => p.stage === 'ready' && p.status === 'scheduled' && !p.approvedAt && future(p)).map(card),
      scheduled: open.filter((p) => p.stage === 'ready' && p.status === 'scheduled' && (p.approvedAt || p.heldAt) && future(p)).map((p) => ({ ...card(p), held: !!p.heldAt })),
      posted: posted.map((p) => ({ id: p.id, title: firstLine(p.message) || '—', at: p.postedAt ? new Date(p.postedAt).toISOString() : null, writer: null, designer: null, media: 0, channels: chans(p.channels) })),
      failed: open.filter((p) => p.status === 'failed').map(card),
    };
    return {
      month,
      columns,
      results: {
        posts: social.length,
        views: social.reduce((n: number, r: Row) => n + (Number(r.views) || 0), 0),
        chats: chatsMonth,
        bookings: bookedMonth,
      },
      today: todayLog.map((r) => ({ id: r.id, action: r.action, agent: agentOfAction(r.action, r.metadata), at: new Date(r.createdAt).toISOString() })),
      proposals: proposals.map((t) => ({ ...t, createdAt: new Date(t.createdAt).toISOString(), decidedAt: t.decidedAt ? new Date(t.decidedAt).toISOString() : null })),
      spend: {
        totalCents: spend.reduce((s: number, r: Row) => s + (Number(r.amountCents) || 0), 0),
        currency: spend.find((r: Row) => r.currency)?.currency || CURRENCY[info.market] || 'USD',
        leads: spend.reduce((s: number, r: Row) => s + (Number(r.leads) || 0), 0),
        byChannel: spend.map((r: Row) => ({ channel: r.channel, amountCents: r.amountCents, leads: r.leads ?? null, clicks: r.clicks ?? null })),
      },
    };
  }

  // ------------------------------------------------------ sources (Tú)

  /** Where bookings came from, from the bookings themselves. Nothing estimated. */
  async sources(user: AuthenticatedUser, days = 30) {
    const tenantId = this.scope(user);
    const span = Math.max(7, Math.min(180, Number(days) || 30));
    const from = new Date(Date.now() - span * 86400_000);
    const rows: Row[] = await this.db.appointment.findMany({
      where: { tenantId, createdAt: { gte: from }, status: { notIn: ['CANCELLED'] } },
      select: { source: true, utmSource: true, customerId: true, createdAt: true },
      take: 20000,
    }).catch(() => []);
    const firsts: Row[] = await this.db.customer.findMany({
      where: { tenantId, createdAt: { gte: from } }, select: { id: true }, take: 20000,
    }).catch(() => []);
    const newIds = new Set(firsts.map((c) => c.id));
    const by: Record<string, { bookings: number; newClients: Set<string> }> = {};
    const utm: Record<string, number> = {};
    for (const r of rows) {
      const k = sourceKey(r.source);
      by[k] = by[k] ?? { bookings: 0, newClients: new Set() };
      by[k].bookings += 1;
      if (r.customerId && newIds.has(r.customerId)) by[k].newClients.add(r.customerId);
      if (r.utmSource) utm[String(r.utmSource).toLowerCase().slice(0, 40)] = (utm[String(r.utmSource).toLowerCase().slice(0, 40)] ?? 0) + 1;
    }
    return {
      days: span,
      total: rows.length,
      newClients: newIds.size,
      bySource: Object.entries(by).map(([key, v]) => ({ key, bookings: v.bookings, newClients: v.newClients.size })).sort((a, b) => b.bookings - a.bookings),
      byCampaign: Object.entries(utm).map(([key, n]) => ({ key, bookings: n })).sort((a, b) => b.bookings - a.bookings).slice(0, 10),
    };
  }

  // ---------------------------------------------------- segments (GĐ4)

  /** The salon's clients in five plain groups, by their own visit dates. */
  async segments(user: AuthenticatedUser) {
    const tenantId = this.scope(user);
    const now = Date.now();
    const d = (n: number) => new Date(now - n * 86400_000);
    const safe = (p: Promise<number>) => p.catch(() => 0);
    const [total, fresh, regular, atRisk, lost, never] = await Promise.all([
      safe(this.db.customer.count({ where: { tenantId } })),
      safe(this.db.customer.count({ where: { tenantId, createdAt: { gte: d(30) } } })),
      safe(this.db.customer.count({ where: { tenantId, lastVisitAt: { gte: d(45) } } })),
      safe(this.db.customer.count({ where: { tenantId, lastVisitAt: { lt: d(45), gte: d(90) } } })),
      safe(this.db.customer.count({ where: { tenantId, lastVisitAt: { lt: d(90) } } })),
      safe(this.db.customer.count({ where: { tenantId, lastVisitAt: null } })),
    ]);
    return {
      total,
      groups: [
        { key: 'new', count: fresh, agent: 'vy' as AgentKey, href: '/salon/customers' },
        { key: 'regular', count: regular, agent: 'vy' as AgentKey, href: '/salon/customers' },
        { key: 'at_risk', count: atRisk, agent: 'vy' as AgentKey, href: '/salon/marketing' },
        { key: 'lost', count: lost, agent: 'vy' as AgentKey, href: '/salon/marketing' },
        { key: 'never', count: never, agent: 'ha' as AgentKey, href: '/salon/customers' },
      ],
    };
  }

  /** A one-line note for the AI strip on an ordinary screen (calendar, inbox, posts). */
  async strip(user: AuthenticatedUser, page: string) {
    const tenantId = this.scope(user);
    const info = await this.tenantInfo(tenantId);
    const counts = await this.workCounts(tenantId, info.timezone);
    const callbacks = await this.db.aiCallbackTask.count({ where: { tenantId, doneAt: null } }).catch(() => 0);
    if (page === 'calendar') return { agent: 'nam', items: [{ agent: 'nam', n: counts.nam?.n ?? 0, key: 'appointments' }, { agent: 'ha', n: callbacks, key: 'callbacks' }] };
    if (page === 'inbox') return { agent: 'vy', items: [{ agent: 'vy', n: counts.vy?.n ?? 0, key: 'chats' }, { agent: 'ha', n: callbacks, key: 'callbacks' }] };
    if (page === 'posts') return { agent: 'may', items: [{ agent: 'may', n: counts.may?.n ?? 0, key: 'toApprove' }, { agent: 'ngoc', n: counts.ngoc?.n ?? 0, key: 'design' }] };
    throw new BadRequestException('Unknown page');
  }

  // ------------------------------------------------------------ Khoa (ads)

  private adsCache = new Map<string, { at: number; value: unknown }>();

  /**
   * Khoa's desk: the salon's own Meta ad account, read-only — this week's
   * campaigns against the budget the owner approved, and what is wrong.
   * Never spends, never edits a campaign. Cached ten minutes per salon.
   */
  async ads(user: AuthenticatedUser) {
    const tenantId = this.scope(user);
    return this.adsFor(tenantId);
  }

  async adsFor(tenantId: string, now = Date.now()) {
    const hit = this.adsCache.get(tenantId);
    if (hit && now - hit.at < 10 * 60_000) return hit.value as Awaited<ReturnType<AiOfficeService['adsRead']>>;
    const value = await this.adsRead(tenantId);
    this.adsCache.set(tenantId, { at: now, value });
    if (this.adsCache.size > 2000) this.adsCache.clear();
    return value;
  }

  private async adsRead(tenantId: string) {
    const info = await this.tenantInfo(tenantId);
    const today = dayKeyTz(new Date(), info.timezone);
    const tasks: Row[] = await this.db.aiTask.findMany({
      where: { tenantId, kind: 'ad_budget', status: 'approved' }, orderBy: { decidedAt: 'desc' }, take: 5,
      select: { title: true, payload: true, decidedAt: true },
    }).catch(() => []);
    const approved = currentApproved(tasks, (d) => dayKeyTz(d, info.timezone));
    const conn: Row = await this.db.marketingChannelConnection.findUnique({ where: { tenantId_platform: { tenantId, platform: 'meta' } } }).catch(() => null);
    const base = { approved, currency: CURRENCY[info.market] || 'USD' };
    if (!conn?.credentialEnc || !conn.externalAccountId || conn.status === 'REVOKED') {
      return { ...base, connected: false, account: null, campaigns: [] as CampaignStat[], findings: [] as Finding[], error: null as string | null };
    }
    let token = '';
    try { token = (JSON.parse(decryptSecret(conn.credentialEnc)) as { token?: string }).token ?? ''; } catch { token = ''; }
    if (!token) return { ...base, connected: false, account: conn.accountName ?? null, campaigns: [] as CampaignStat[], findings: [] as Finding[], error: null as string | null };
    const id = String(conn.externalAccountId).trim();
    const act = id.startsWith('act_') ? id : `act_${id}`;
    const G = 'https://graph.facebook.com/' + (process.env.META_GRAPH_VERSION || 'v21.0');
    const q = (path: string) => getJson(`${G}/${act}/${path}&access_token=${encodeURIComponent(token)}`).catch(() => ({ ok: false, status: 0, json: null }));
    const [week, yest, three, list] = await Promise.all([
      q('insights?level=campaign&fields=campaign_id,campaign_name,spend,clicks,actions&date_preset=last_7d&limit=50'),
      q('insights?level=campaign&fields=campaign_id,campaign_name,spend&date_preset=yesterday&limit=50'),
      q('insights?level=campaign&fields=campaign_id,campaign_name,spend&date_preset=last_3d&limit=50'),
      q('campaigns?fields=id,name,effective_status&limit=50'),
    ]);
    if (!week.ok && !list.ok) {
      const msg = String((week.json as { error?: { message?: string } } | null)?.error?.message ?? 'Không đọc được tài khoản quảng cáo.').slice(0, 200);
      return { ...base, connected: true, account: conn.accountName ?? null, campaigns: [] as CampaignStat[], findings: [] as Finding[], error: msg };
    }
    const campaigns = mergeCampaigns(week.json, yest.json, three.json, list.json);
    return { ...base, connected: true, account: conn.accountName ?? null, campaigns, findings: adFindings(campaigns, approved, today), error: null as string | null };
  }

  /** Once a day (the scheduler): what Khoa found goes to the owner's tray. */
  async adsAlerts(tenantId: string): Promise<number> {
    const r = await this.adsFor(tenantId, Date.now() + 11 * 60_000); // fresh read
    let n = 0;
    for (const f of r.findings) {
      const title = f.kind === 'overspend' ? 'Quảng cáo chi vượt ngân sách đã duyệt' : f.kind === 'idle' ? 'Quảng cáo chưa chạy dù đã duyệt ngân sách' : `Chiến dịch chưa ra khách: ${f.campaign ?? ''}`.slice(0, 140);
      const since = new Date(Date.now() - 20 * 3600_000);
      const dup: Row = await this.db.aiTask.findFirst({ where: { tenantId, kind: 'ads_alert', title, createdAt: { gte: since } }, select: { id: true } }).catch(() => null);
      if (dup) continue;
      await this.db.aiTask.create({ data: { tenantId, agentKey: 'khoa', kind: 'ads_alert', title, detail: f.text, status: 'pending', payload: { finding: f.kind, amountCents: f.amountCents ?? null, currency: r.currency }, link: '/salon/office/marketing' } }).catch(() => undefined);
      n++;
    }
    return n;
  }

  // --------------------------------------------------- client photos (GĐ4)

  /**
   * Photos clients sent with their after-visit feedback — the salon's own
   * UGC, already in Lumio. The owner picks the good ones for Mây; a photo is
   * only handed to the post team after the owner confirms the client agreed.
   */
  async clientPhotos(user: AuthenticatedUser) {
    const tenantId = this.scope(user);
    const since = new Date(Date.now() - 90 * 86400_000);
    const rows: Row[] = await this.db.feedback.findMany({
      where: { tenantId, photoUrl: { not: null }, createdAt: { gte: since } },
      orderBy: { createdAt: 'desc' }, take: 60,
      select: { id: true, photoUrl: true, rating: true, comment: true, createdAt: true, customer: { select: { firstName: true } } },
    }).catch(() => []);
    const urls = rows.map((r) => String(r.photoUrl));
    const used: Row[] = urls.length ? await this.db.mediaLibraryItem.findMany({ where: { tenantId, url: { in: urls } }, select: { url: true } }).catch(() => []) : [];
    const usedSet = new Set(used.map((u) => u.url));
    return {
      items: rows.map((r) => ({
        id: r.id, url: r.photoUrl, rating: r.rating, comment: (r.comment ?? '').slice(0, 160),
        name: r.customer?.firstName ?? null, at: new Date(r.createdAt).toISOString(), used: usedSet.has(r.photoUrl),
      })),
    };
  }

  /** Hand one client photo to the post team's library, with the owner's word that the client agreed. */
  async useClientPhoto(user: AuthenticatedUser, body: { feedbackId?: unknown; consent?: unknown }) {
    const tenantId = this.scope(user);
    if (body?.consent !== true) throw new BadRequestException('Confirm the client agreed to share this photo');
    const f: Row = await this.db.feedback.findFirst({ where: { id: String(body?.feedbackId ?? ''), tenantId, photoUrl: { not: null } }, select: { id: true, photoUrl: true, rating: true } }).catch(() => null);
    if (!f) throw new NotFoundException('Photo not found');
    const existing: Row = await this.db.mediaLibraryItem.findFirst({ where: { tenantId, url: f.photoUrl }, select: { id: true } }).catch(() => null);
    if (existing) return { id: existing.id, already: true };
    const item: Row = await this.db.mediaLibraryItem.create({
      data: { tenantId, url: f.photoUrl, kind: 'result', title: 'Ảnh khách gửi', source: 'client', consent: true, aiAllowed: true, status: 'ready', createdBy: user.userId },
    });
    await this.audit.log({ tenantId, userId: user.userId, action: 'ai_office.client_photo_used', resourceType: 'media_library', resourceId: item.id, metadata: { feedbackId: f.id, agent: 'may' } });
    return { id: item.id, already: false };
  }

  // ---------------------------------------------------------- activity log

  async activity(user: AuthenticatedUser, limit = 50) {
    const tenantId = this.scope(user);
    const take = Math.max(1, Math.min(100, Number(limit) || 50));
    const rows: Row[] = await this.db.auditLog.findMany({
      where: { tenantId, OR: ACTIVITY_PREFIXES.map((p) => ({ action: { startsWith: p } })) },
      orderBy: { createdAt: 'desc' },
      take,
      select: { id: true, action: true, resourceType: true, metadata: true, createdAt: true, user: { select: { firstName: true } } },
    }).catch(() => []);
    return {
      items: rows.map((r) => ({
        id: r.id,
        action: r.action,
        agent: agentOfAction(r.action, r.metadata),
        who: r.user?.firstName ?? null,
        at: new Date(r.createdAt).toISOString(),
      })),
    };
  }
}

function firstImage(media: unknown, legacy: unknown): string | null {
  const list = Array.isArray(media) ? (media as { url?: unknown; kind?: unknown }[]) : [];
  const img = list.find((m) => m && m.kind !== 'video' && typeof m.url === 'string');
  if (img) return String(img.url);
  return typeof legacy === 'string' && legacy ? legacy : null;
}

function firstLine(s: unknown): string {
  return String(s ?? '').split('\n')[0].slice(0, 90);
}

export function agentOfAction(action: string, metadata: unknown): AgentKey {
  const m = (metadata ?? {}) as Record<string, unknown>;
  if (isAgentKey(m.agent)) return m.agent;
  if (isAgentKey(m.key)) return m.key;
  if (action.startsWith('google_review.')) return 'vy';
  if (action.startsWith('ai_callback.')) return 'ha';
  if (action.startsWith('post.') || action.startsWith('content.')) return 'may';
  return 'thu';
}

/** Booking channels, in the words the screen uses (appointment.source). */
export function sourceKey(src: unknown): string {
  const v = String(src ?? '').toLowerCase();
  if (v === 'plugin' || v === 'web' || v === 'online') return 'website';
  if (v === 'hosted' || v === 'mobile') return 'booking_link';
  if (['hotline', 'messenger', 'admin', 'walkin', 'instagram', 'zalo', 'google'].includes(v)) return v;
  return v ? 'other' : 'unknown';
}
