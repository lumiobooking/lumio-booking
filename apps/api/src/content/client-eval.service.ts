import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AiUsageService } from '../common/ai-usage.service';
import { agentModel, forModel } from '../common/ai-model';
import { AuthenticatedUser, resolveTenantScope } from '../common/tenant/tenant-context';
import { AiAnswersService } from './ai-answers.service';
import { SITE_STATE_KEY } from './site-articles';
import { CLIENT_EVAL_KEY, EVAL_SYSTEM, type EvalState, cleanEval, cleanPrices, cleanState, evalProblems, evalPrompt, grounded, publicEval } from './client-eval';

type Row = Record<string, any>;

/**
 * rt421 — one salon's assessment and plan. Written by the people who look
 * after that salon (its owner, or Lumio's staff inside a support session),
 * read by the salon through its own plan link. Nothing reaches the link until
 * someone presses publish.
 */
@Injectable()
export class ClientEvalService {
  private readonly log = new Logger(ClientEvalService.name);
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly answers: AiAnswersService, @Optional() private readonly usage?: AiUsageService) {}
  private get db(): Row { return this.prisma as Row; }

  private scope(user: AuthenticatedUser): string {
    const id = resolveTenantScope(user);
    if (!id) throw new NotFoundException('No tenant context');
    return id;
  }
  private ownerOnly(user: AuthenticatedUser) { if (user.role !== UserRole.SALON_ADMIN && user.role !== UserRole.SUPER_ADMIN) throw new ForbiddenException('Chỉ chủ tiệm hoặc đội Lumio mới đổi được mục này.'); }
  private async state(tenantId: string): Promise<EvalState> {
    const row: Row = await this.db.setting.findFirst({ where: { tenantId, key: CLIENT_EVAL_KEY }, select: { value: true } }).catch(() => null);
    return cleanState(row?.value);
  }
  private async store(tenantId: string, s: EvalState) {
    const value = s as never;
    await this.db.setting.upsert({ where: { tenantId_key: { tenantId, key: CLIENT_EVAL_KEY } }, update: { value }, create: { tenantId, key: CLIENT_EVAL_KEY, value } });
  }

  async view(user: AuthenticatedUser) {
    const tenantId = this.scope(user);
    const [s, facts] = await Promise.all([this.state(tenantId), this.answers.factsOf(tenantId).catch(() => null)]);
    return {
      ...s, canChange: user.role === UserRole.SALON_ADMIN || user.role === UserRole.SUPER_ADMIN, salon: facts?.salon ?? '',
      menu: (facts?.services ?? []).filter((x: Row) => x.priceCents > 0).slice(0, 30).map((x: Row) => ({ name: x.name, price: x.priceCents / 100 })), currency: facts?.currency ?? 'USD',
      problems: s.draft ? evalProblems(s.draft) : [], changed: JSON.stringify(s.draft ? { ...s.draft, asks: undefined } : null) !== JSON.stringify(s.published),
    };
  }

  async saveNotes(user: AuthenticatedUser, body: Row) {
    const tenantId = this.scope(user);
    this.ownerOnly(user);
    const s = await this.state(tenantId);
    await this.store(tenantId, { ...s, notes: cleanState({ notes: body?.notes }).notes });
    return this.view(user);
  }

  /** The model's call, kept apart so a test can stand in for it. */
  async ask(tenantId: string, prompt: string): Promise<unknown | null> {
    const key = process.env.ANTHROPIC_API_KEY;
    if (!key) return null;
    try {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify(forModel({ model: agentModel(), max_tokens: 3000, system: EVAL_SYSTEM, messages: [{ role: 'user', content: prompt }] })), signal: AbortSignal.timeout(60_000),
      });
      if (!res.ok) { this.usage?.record({ feature: 'ai-answers', tenantId, model: 'unknown', input: 0, output: 0, failed: true }); return null; }
      const data = (await res.json()) as { content?: { text?: string }[]; usage?: { input_tokens?: number; output_tokens?: number } };
      this.usage?.record({ feature: 'ai-answers', tenantId, model: agentModel(), input: Number(data.usage?.input_tokens ?? 0) || 0, output: Number(data.usage?.output_tokens ?? 0) || 0 });
      const text = (data.content ?? []).map((c) => c.text ?? '').join('');
      const a = text.indexOf('{'), b = text.lastIndexOf('}');
      return a >= 0 && b > a ? JSON.parse(text.slice(a, b + 1)) : null;
    } catch (e) { this.log.warn(`client eval model call failed: ${String(e).slice(0, 120)}`); return null; }
  }

  /** The expert's notes → a draft. Findings the notes do not carry are dropped before anyone sees them. */
  async rewrite(user: AuthenticatedUser, body: Row) {
    const tenantId = this.scope(user);
    this.ownerOnly(user);
    const s = await this.state(tenantId);
    const notes = cleanState({ notes: body?.notes ?? s.notes }).notes;
    if (notes.length < 40) throw new BadRequestException('Ghi nhận xét của chuyên viên trước (ít nhất vài câu), rồi bấm AI viết lại.');
    const [facts, site]: Row[] = await Promise.all([
      this.answers.factsOf(tenantId).catch(() => null),
      this.db.setting.findFirst({ where: { tenantId, key: SITE_STATE_KEY }, select: { value: true } }).catch(() => null),
    ]);
    const raw = await this.ask(tenantId, evalPrompt(notes, {
      name: facts?.salon ?? '', kind: facts?.food ? 'restaurant' : 'salon', services: (facts?.services ?? []).map((x: Row) => x.name),
      rating: facts?.rating ?? null, ratingCount: facts?.ratingCount ?? null, hasSite: !!(site?.value as Row | null)?.siteUrl,
    }));
    const got = cleanEval(raw);
    if (!got) throw new BadRequestException('AI chưa viết lại được. Thử lại sau ít phút; nhận xét của chuyên viên vẫn được giữ.');
    const draft = grounded(got, notes);
    const dropped = got.channels.length + got.problems.length - draft.channels.length - draft.problems.length;
    await this.store(tenantId, { ...s, notes, draft });
    await this.audit.log({ tenantId, userId: user.userId, action: 'client_eval.rewritten', resourceType: 'setting', resourceId: tenantId, metadata: { channels: draft.channels.length, problems: draft.problems.length, dropped } });
    return { ...(await this.view(user)), dropped };
  }

  /** The expert's own edits to the draft. */
  async saveDraft(user: AuthenticatedUser, body: Row) {
    const tenantId = this.scope(user);
    this.ownerOnly(user);
    const s = await this.state(tenantId);
    const draft = cleanEval(body?.draft);
    await this.store(tenantId, { ...s, draft, prices: 'prices' in (body ?? {}) ? cleanPrices(body.prices) : s.prices, priceNote: 'priceNote' in (body ?? {}) ? cleanState({ priceNote: body.priceNote }).priceNote : s.priceNote });
    return this.view(user);
  }

  /** Publish = the expert answers for every line. A promise of results does not go out. */
  async publish(user: AuthenticatedUser) {
    const tenantId = this.scope(user);
    this.ownerOnly(user);
    const s = await this.state(tenantId);
    if (!s.draft || (!s.draft.summary && !s.draft.channels.length)) throw new BadRequestException('Chưa có nội dung để gửi. Viết nhận định chung hoặc ít nhất một kênh.');
    const bad = evalProblems(s.draft);
    if (bad.length) throw new BadRequestException(`Chưa gửi được: ${bad[0]}. Bản đánh giá nói việc sẽ làm, không hứa kết quả.`);
    const { asks: _asks, ...clean } = s.draft;
    await this.store(tenantId, { ...s, published: clean, publishedAt: new Date().toISOString(), publishedBy: user.email ?? 'owner' });
    await this.audit.log({ tenantId, userId: user.userId, action: 'client_eval.published', resourceType: 'setting', resourceId: tenantId, metadata: { channels: clean.channels.length, plan: clean.plan.length } });
    return this.view(user);
  }

  async unpublish(user: AuthenticatedUser) {
    const tenantId = this.scope(user);
    this.ownerOnly(user);
    const s = await this.state(tenantId);
    await this.store(tenantId, { ...s, published: null, publishedAt: null, publishedBy: null });
    await this.audit.log({ tenantId, userId: user.userId, action: 'client_eval.unpublished', resourceType: 'setting', resourceId: tenantId });
    return this.view(user);
  }

  /** The client's link: only what was published, for the salon the link belongs to. */
  async forLink(tenantId: string) { return { eval: publicEval(await this.state(tenantId)) }; }
}
