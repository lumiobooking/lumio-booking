import { ForbiddenException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { SettingsService } from '../settings/settings.service';
import { GoogleReviewsService } from '../google-reviews/google-reviews.service';
import { AiUsageService } from '../common/ai-usage.service';
import { agentModel, forModel } from '../common/ai-model';
import { AuthenticatedUser, resolveTenantScope } from '../common/tenant/tenant-context';
import { bookingLinkFor } from '../common/booking-link';
import { AUTOPILOT_KEY } from './autopilot';
import {
  A_MAX, AI_ANSWERS_KEY, ANSWERS_SYSTEM, type AiAnswers, EMPTY, FAQ_MAX, type Facts, type Faq, PROFILE_KINDS, Q_MAX,
  answerOk, answersPrompt, cleanProfile, cleanState, factFaqs, mergeFaqs, nextToPost, postText, publicAnswers, readiness,
} from './ai-answers';

type Row = Record<string, any>;

/**
 * rt412 — the salon's questions and answers for search and AI assistants.
 * One salon's facts, one salon's setting; the owner alone puts anything live.
 */
@Injectable()
export class AiAnswersService {
  private readonly log = new Logger(AiAnswersService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
    @Optional() private readonly reviews?: GoogleReviewsService,
    @Optional() private readonly usage?: AiUsageService,
  ) {}
  private get db(): Row { return this.prisma as Row; }

  private scope(user: AuthenticatedUser): string {
    const id = resolveTenantScope(user);
    if (!id) throw new NotFoundException('No tenant context');
    return id;
  }
  private ownerOnly(user: AuthenticatedUser) {
    if (user.role !== UserRole.SALON_ADMIN && user.role !== UserRole.SUPER_ADMIN) throw new ForbiddenException('Chỉ chủ tiệm mới đổi được mục này.');
  }

  async stateOf(tenantId: string): Promise<AiAnswers> {
    const row: Row = await this.db.setting.findFirst({ where: { tenantId, key: AI_ANSWERS_KEY }, select: { value: true } }).catch(() => null);
    return row ? cleanState(row.value) : { ...EMPTY };
  }
  private async store(tenantId: string, s: AiAnswers, by: string | null) {
    const value = { ...s, updatedAt: new Date().toISOString(), updatedBy: by } as never;
    await this.db.setting.upsert({ where: { tenantId_key: { tenantId, key: AI_ANSWERS_KEY } }, update: { value }, create: { tenantId, key: AI_ANSWERS_KEY, value } });
  }

  /** Everything an answer may be built from — this salon's own rows only. */
  async factsOf(tenantId: string): Promise<Facts> {
    const [t, extra, rules, services, link, g]: Row[] = await Promise.all([
      this.db.tenant.findUnique({ where: { id: tenantId }, select: { name: true, businessType: true, contactPhone: true } }).catch(() => null),
      this.settings.getCompanyExtra(tenantId).catch(() => ({})),
      this.settings.getBookingRules(tenantId).catch(() => ({})),
      this.db.service.findMany({ where: { tenantId, isActive: true }, select: { name: true, priceCents: true, priceFrom: true, durationMinutes: true }, orderBy: { name: 'asc' }, take: 60 }).catch(() => []),
      bookingLinkFor(this.prisma, tenantId).catch(() => ({ url: null })),
      this.reviews?.getSettings(tenantId).catch(() => null) ?? null,
    ]);
    const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    const gg = (g ?? {}) as Row;
    return {
      salon: String(t?.name ?? ''), food: t?.businessType === 'RESTAURANT',
      address: String(extra?.address ?? ''), phone: String(t?.contactPhone ?? ''), bookingUrl: link?.url ?? null,
      currency: String(rules?.currency ?? 'USD'),
      services: (services as Row[]).map((s) => ({ name: String(s.name), priceCents: Number(s.priceCents) || 0, priceFrom: !!s.priceFrom, durationMinutes: Number(s.durationMinutes) || 0 })),
      hours: (Array.isArray(rules?.businessHours) ? rules.businessHours : []).map((h: Row, i: number) => ({ day: i, closed: !!h.closed, open: hm(Number(h.openMinutes) || 0), close: hm(Number(h.closeMinutes) || 0) })),
      selfCancel: !!rules?.selfCancelEnabled, cancelNoticeHours: rules?.selfCancelEnabled ? Number(rules?.selfCancelNoticeHours ?? 24) : null,
      rating: typeof gg.googleRating === 'number' ? gg.googleRating : null, ratingCount: typeof gg.googleTotal === 'number' ? gg.googleTotal : null,
      googleConnected: !!gg.connected,
    };
  }

  async view(user: AuthenticatedUser) {
    const tenantId = this.scope(user);
    const [facts, stored, t]: [Facts, AiAnswers, Row] = await Promise.all([
      this.factsOf(tenantId), this.stateOf(tenantId),
      this.db.tenant.findUnique({ where: { id: tenantId }, select: { slug: true } }).catch(() => null),
    ]);
    const state = { ...stored, faqs: mergeFaqs(stored.faqs, factFaqs(facts)) };
    return {
      canChange: user.role === UserRole.SALON_ADMIN || user.role === UserRole.SUPER_ADMIN,
      on: state.on, autoPost: state.autoPost, faqs: state.faqs, profiles: state.profiles, lastPostAt: state.lastPostAt,
      ready: readiness(facts, state),
      pageUrl: facts.bookingUrl, slug: t?.slug ?? null,
      limits: { faqs: FAQ_MAX, q: Q_MAX, a: A_MAX },
    };
  }

  /** The owner's changes. An answer is kept only if it is made of the salon's facts. */
  async save(user: AuthenticatedUser, body: Row) {
    const tenantId = this.scope(user);
    this.ownerOnly(user);
    const [facts, before] = await Promise.all([this.factsOf(tenantId), this.stateOf(tenantId)]);
    const next: AiAnswers = { ...before, faqs: mergeFaqs(before.faqs, factFaqs(facts)) };
    const refused: string[] = [];
    if (typeof body?.on === 'boolean') next.on = body.on;
    if (typeof body?.autoPost === 'boolean') next.autoPost = body.autoPost;
    if (body?.profiles && typeof body.profiles === 'object') {
      for (const k of PROFILE_KINDS) {
        if (!(k in body.profiles)) continue;
        const raw = String(body.profiles[k] ?? '').trim();
        const v = cleanProfile(k, raw);
        if (raw && !v) refused.push(`Link ${k} không đúng trang của nền tảng đó nên chưa lưu.`);
        if (v) next.profiles[k] = v; else delete next.profiles[k];
      }
    }
    if (Array.isArray(body?.faqs)) {
      const incoming = cleanState({ faqs: body.faqs }).faqs;
      const byId = new Map(next.faqs.map((x) => [x.id, x]));
      const out: Faq[] = [];
      for (const f of incoming) {
        const cur = byId.get(f.id);
        const edited = !cur || cur.q !== f.q || cur.a !== f.a;
        const cand: Faq = edited ? { ...f, by: 'owner' } : { ...cur, status: f.status };
        if (!answerOk(cand.q, cand.a, facts)) { refused.push(`"${cand.q.slice(0, 50)}": câu trả lời có giá, ưu đãi, link hoặc lời hứa không khớp thông tin của tiệm nên chưa lưu.`); if (cur) out.push(cur); continue; }
        out.push(cand);
      }
      next.faqs = out.slice(0, FAQ_MAX);
    }
    if (body?.allLive === true) next.faqs = next.faqs.map((x) => (answerOk(x.q, x.a, facts) ? { ...x, status: 'live' } : x));
    await this.store(tenantId, next, user.email ?? null);
    await this.audit.log({ tenantId, userId: user.userId, action: 'ai_answers.saved', resourceType: 'setting', resourceId: tenantId, metadata: { on: next.on, autoPost: next.autoPost, live: next.faqs.filter((x) => x.status === 'live').length, refused: refused.length } });
    return { ...(await this.view(user)), refused };
  }

  /** A model proposes a few more questions; each is kept only if it passes the same check. Saved as drafts. */
  async suggest(user: AuthenticatedUser) {
    const tenantId = this.scope(user);
    this.ownerOnly(user);
    const [facts, before] = await Promise.all([this.factsOf(tenantId), this.stateOf(tenantId)]);
    const have = mergeFaqs(before.faqs, factFaqs(facts));
    const raw = await this.ask(tenantId, answersPrompt(facts, have));
    const added: Faq[] = [];
    for (const x of raw) {
      const q = String(x?.q ?? '').replace(/\s+/g, ' ').trim(), a = String(x?.a ?? '').replace(/\s+/g, ' ').trim();
      if (have.length + added.length >= FAQ_MAX) break;
      if (!answerOk(q, a, facts) || !q.toLowerCase().includes(facts.salon.toLowerCase())) continue;
      if ([...have, ...added].some((h) => h.q.toLowerCase() === q.toLowerCase())) continue;
      added.push({ id: `a-${Date.now().toString(36)}-${added.length}`, q, a, status: 'draft', by: 'ai' });
    }
    if (added.length) await this.store(tenantId, { ...before, faqs: [...have, ...added] }, user.email ?? null);
    await this.audit.log({ tenantId, userId: user.userId, action: 'ai_answers.suggested', resourceType: 'setting', resourceId: tenantId, metadata: { added: added.length } });
    return { ...(await this.view(user)), added: added.length };
  }

  private async ask(tenantId: string, prompt: string): Promise<{ q?: unknown; a?: unknown }[]> {
    const key = process.env.ANTHROPIC_API_KEY;
    if (!key) return [];
    try {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify(forModel({ model: agentModel(), max_tokens: 700, system: ANSWERS_SYSTEM, messages: [{ role: 'user', content: prompt }] })),
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) return [];
      const data = (await res.json()) as { content?: { text?: string }[]; usage?: { input_tokens?: number; output_tokens?: number } };
      this.usage?.record({ feature: 'ai-answers', tenantId, model: agentModel(), input: Number(data.usage?.input_tokens ?? 0) || 0, output: Number(data.usage?.output_tokens ?? 0) || 0 });
      const text = (data.content ?? []).map((c) => c.text ?? '').join('');
      const m = /\{[\s\S]*\}/.exec(text);
      const j = m ? (JSON.parse(m[0]) as { faqs?: unknown }) : null;
      return Array.isArray(j?.faqs) ? (j!.faqs as { q?: unknown; a?: unknown }[]).slice(0, 6) : [];
    } catch (e) { this.log.warn(`ai-answers model call failed: ${String(e).slice(0, 120)}`); return []; }
  }

  /** For the public booking page: live answers and profile links of a salon that has this on. Nothing else. */
  async publicFor(tenantId: string): Promise<{ faqs: { q: string; a: string }[]; sameAs: string[] }> {
    const stored = await this.stateOf(tenantId);
    if (!stored.on) return { faqs: [], sameAs: [] };
    // Fact answers follow today's facts: a price changed on the menu is the price in the answer.
    const facts = await this.factsOf(tenantId);
    const state = { ...stored, faqs: mergeFaqs(stored.faqs, factFaqs(facts)).filter((x) => answerOk(x.q, x.a, facts)) };
    return publicAnswers(state);
  }

  /**
   * Once a week, one live answer becomes a post on the salon's Facebook Page.
   * It enters the same calendar as every automatic post: approved at once only
   * when the owner chose "Máy tự đăng", otherwise it waits for the owner.
   */
  async postDue(now = new Date()): Promise<number> {
    const rows: Row[] = await this.db.setting.findMany({ where: { key: AI_ANSWERS_KEY }, select: { tenantId: true, value: true }, take: 2000 }).catch(() => []);
    let made = 0;
    for (const r of rows) {
      try {
        const tenantId = String(r.tenantId);
        const s = cleanState(r.value);
        if (!nextToPost(s, now)) continue;
        const facts = await this.factsOf(tenantId);
        const state = { ...s, faqs: mergeFaqs(s.faqs, factFaqs(facts)).filter((x) => answerOk(x.q, x.a, facts)) };
        const faq = nextToPost(state, now);
        if (!faq) continue;
        const [page, auto]: Row[] = await Promise.all([
          this.db.messengerPage.findFirst({ where: { tenantId }, select: { id: true } }).catch(() => null),
          this.db.setting.findFirst({ where: { tenantId, key: AUTOPILOT_KEY }, select: { value: true } }).catch(() => null),
        ]);
        if (!page) continue; // no Page to post on
        const selfApprove = (auto?.value as Row | null)?.mode === 'auto';
        const at = new Date(now.getTime() + 24 * 3_600_000);
        await this.db.scheduledPost.create({
          data: {
            tenantId, channels: ['facebook'], message: postText(faq, facts.bookingUrl), media: [], scheduledAt: at, status: 'scheduled', stage: 'ready',
            autopilot: true, assetIds: [], createdByName: 'Lumio hỏi đáp',
            approvedAt: selfApprove ? now : null, approvedByName: selfApprove ? 'Tự làm hết (máy tự duyệt)' : null, reviewRequestedAt: selfApprove ? null : now,
          },
        });
        await this.store(tenantId, { ...s, posted: [...s.posted.filter((id) => id !== faq.id), faq.id], lastPostAt: now.toISOString() }, null);
        await this.audit.log({ tenantId, userId: null, action: 'ai_answers.post_planned', resourceType: 'setting', resourceId: tenantId, metadata: { faq: faq.id, selfApprove } });
        made++;
      } catch (e) { this.log.warn(`ai-answers post failed for one salon: ${String(e).slice(0, 120)}`); }
    }
    return made;
  }
}
