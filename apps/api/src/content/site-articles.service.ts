import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AiUsageService } from '../common/ai-usage.service';
import { agentModel, forModel } from '../common/ai-model';
import { AuthenticatedUser, resolveTenantScope } from '../common/tenant/tenant-context';
import { addDaysToKey, dayKeyTz, wallTimeToUtcTz } from '../common/salon-time';
import { fetchablePhotoUrl } from '../messenger/photo-bytes';
import { AiAnswersService } from './ai-answers.service';
import { GoogleSetupService } from './google-setup.service';
import { tokenOk } from './google-setup';
import { type Facts, answerOk, hoursSentence, money } from './ai-answers';
import {
  INDUSTRY_KEY, type IndustryKw, cleanIndustry, coveredPhrases, industryClusters, pickPhrases,
  BRIEF_KEY, type Brief, EMPTY_BRIEF, EMPTY_PLAN, LONG_SYSTEM, briefReady, cleanBrief, type LongArticle, PLAN_SIZE, PLAN_SYSTEM, type PlanItem, SEO_PLAN_KEY, type SeoPlan,
  cleanLong, cleanPlan, longChecks, longProblems, longPrompt, nextKeyword, planPrompt, renderLong, stockImage, wordCount, nfc } from './seo-article';
import {
  type Article, type ArticleSettings, DEFAULT_SETTINGS, PLAN_AHEAD_DAYS, SITE_ARTICLES_KEY, SITE_STATE_KEY, WRITE_AHEAD_HOURS, WRITER_SYSTEM,
  articleChecks, articleCity, articleOk, cleanEdit, cleanSettings, mondayOf, pickImages, pickTopic, renderHtml, slotDays, templateArticle,
} from './site-articles';

type Row = Record<string, any>;
const LIVE = ['planned', 'draft', 'approved'];

/**
 * rt413 — articles for the salon's own WordPress site: planned on the owner's
 * days, written from the salon's facts and photos, approved by the owner, and
 * collected by the Lumio plugin on that salon's site with that salon's API key.
 */
@Injectable()
export class SiteArticlesService {
  private readonly log = new Logger(SiteArticlesService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly answers: AiAnswersService,
    @Optional() private readonly usage?: AiUsageService,
    @Optional() private readonly google?: GoogleSetupService,
  ) {}
  private get db(): Row { return this.prisma as Row; }

  private scope(user: AuthenticatedUser): string {
    const id = resolveTenantScope(user);
    if (!id) throw new NotFoundException('No tenant context');
    return id;
  }
  private isOwner(user: AuthenticatedUser) { return user.role === UserRole.SALON_ADMIN || user.role === UserRole.SUPER_ADMIN; }
  private ownerOnly(user: AuthenticatedUser) { if (!this.isOwner(user)) throw new ForbiddenException('Chỉ chủ tiệm mới đổi được mục này.'); }

  private async settingsOf(tenantId: string): Promise<ArticleSettings> {
    const row: Row = await this.db.setting.findFirst({ where: { tenantId, key: SITE_ARTICLES_KEY }, select: { value: true } }).catch(() => null);
    return row ? cleanSettings(row.value) : { ...DEFAULT_SETTINGS };
  }
  private async tzOf(tenantId: string): Promise<string> {
    const t: Row = await this.db.tenant.findUnique({ where: { id: tenantId }, select: { timezone: true } }).catch(() => null);
    return String(t?.timezone || 'UTC');
  }
  /** The salon's website as the plugin last reported it, and whether a key exists for it. */
  private async siteOf(tenantId: string) {
    const [key, row]: Row[] = await Promise.all([
      this.db.apiKey.findFirst({ where: { tenantId, status: 'ACTIVE' }, orderBy: { lastUsedAt: 'desc' }, select: { id: true } }).catch(() => null),
      this.db.setting.findFirst({ where: { tenantId, key: SITE_STATE_KEY }, select: { value: true } }).catch(() => null),
    ]);
    const v = (row?.value ?? {}) as { siteUrl?: string; version?: string; seenAt?: string };
    const seenAt = v.seenAt && !Number.isNaN(Date.parse(v.seenAt)) ? v.seenAt : null;
    const fresh = !!seenAt && Date.now() - Date.parse(seenAt) < 3 * 86_400_000;
    return { state: !key ? 'no_key' : fresh ? 'ok' : seenAt ? 'quiet' : 'waiting', siteUrl: v.siteUrl ?? null, version: v.version ?? null, seenAt };
  }

  // ------------------------------------------------------------------ rt415: the keyword plan and the long article

  private async briefOf(tenantId: string): Promise<Brief> {
    const row: Row = await this.db.setting.findFirst({ where: { tenantId, key: BRIEF_KEY }, select: { value: true } }).catch(() => null);
    return row ? cleanBrief(row.value) : { ...EMPTY_BRIEF };
  }
  /** Does this business speak through its own description rather than a Lumio price list? (an agency, a marketing-only client) */
  private contactMode(facts: Facts, brief: Brief): boolean { return !facts.services.length && !!brief.contactUrl; }
  /**
   * The salon's facts, as the articles may use them. A business with no services in Lumio has no booking page worth
   * sending readers to: its articles end with the contact link its owner gave, and that is the one link they may carry.
   */
  private async factsOf(tenantId: string): Promise<Facts> {
    const [facts, brief] = await Promise.all([this.answers.factsOf(tenantId), this.briefOf(tenantId)]);
    if (!facts) return facts;
    if (!facts.services.length) return { ...facts, bookingUrl: brief.contactUrl };
    return facts;
  }
  /** The owner describes the business once, in their own words. */
  async saveBrief(user: AuthenticatedUser, body: unknown) {
    const tenantId = this.scope(user);
    this.ownerOnly(user);
    const brief = cleanBrief(body);
    const raw = String((body as Row | null)?.contactUrl ?? '').trim();
    if (raw && !brief.contactUrl) throw new BadRequestException('Link liên hệ cần bắt đầu bằng https:// (ví dụ https://tenmien.com/lien-he).');
    const facts = await this.answers.factsOf(tenantId);
    const bad = longProblems({ title: '', seoTitle: '', slug: '', metaDescription: '', keyword: '', category: '', content: { intro: `${brief.about} ${brief.offers.join('. ')} ${brief.audience}`, sections: [], qa: [], images: [] } }, { ...facts, bookingUrl: brief.contactUrl });
    if (bad.length) throw new BadRequestException(`Phần mô tả chưa lưu được: ${bad[0].why}. Mô tả việc doanh nghiệp làm, không ghi giá, ưu đãi hay lời tự khen (các bài viết sẽ dùng lại đúng những chữ này).`);
    const value = brief as never;
    await this.db.setting.upsert({ where: { tenantId_key: { tenantId, key: BRIEF_KEY } }, update: { value }, create: { tenantId, key: BRIEF_KEY, value } });
    await this.audit.log({ tenantId, userId: user.userId, action: 'site_articles.brief_saved', resourceType: 'setting', resourceId: tenantId, metadata: { offers: brief.offers.length, reach: brief.reach } });
    return this.view(user);
  }

  async industryOf(tenantId: string): Promise<IndustryKw[]> {
    const row: Row = await this.db.setting.findFirst({ where: { tenantId, key: INDUSTRY_KEY }, select: { value: true } }).catch(() => null);
    return row ? cleanIndustry((row.value as Row)?.items) : [];
  }
  /** The researched keyword list, pasted in (cluster, keyword). An empty paste clears it. */
  async saveIndustry(user: AuthenticatedUser, body: Row) {
    const tenantId = this.scope(user);
    this.ownerOnly(user);
    const items = cleanIndustry(body?.text ?? body?.items ?? '');
    const value = { items, at: new Date().toISOString() } as never;
    await this.db.setting.upsert({ where: { tenantId_key: { tenantId, key: INDUSTRY_KEY } }, update: { value }, create: { tenantId, key: INDUSTRY_KEY, value } });
    await this.audit.log({ tenantId, userId: user.userId, action: 'site_articles.industry_saved', resourceType: 'setting', resourceId: tenantId, metadata: { keywords: items.length, clusters: industryClusters(items).length } });
    return this.view(user);
  }

  private async planOf(tenantId: string): Promise<SeoPlan> {
    const row: Row = await this.db.setting.findFirst({ where: { tenantId, key: SEO_PLAN_KEY }, select: { value: true } }).catch(() => null);
    return row ? cleanPlan(row.value) : { ...EMPTY_PLAN };
  }
  private async storePlan(tenantId: string, plan: SeoPlan) {
    const value = plan as never;
    await this.db.setting.upsert({ where: { tenantId_key: { tenantId, key: SEO_PLAN_KEY } }, update: { value }, create: { tenantId, key: SEO_PLAN_KEY, value } });
  }
  /** How many long articles one sweep may still write (each can take minutes). */
  private longBudget = 8;
  private isLong(r: Row): boolean { return (r.content as Row | null)?.kind === 'long'; }
  private writingNow(r: Row): boolean { const w = (r.content as Row | null)?.writing; return r.status === 'planned' && typeof w === 'string' && Date.now() - Date.parse(w) < 6 * 60_000; }
  /** Start a long write without making the owner's screen wait: the row says "đang viết", the screen asks again. */
  private async startLong(tenantId: string, r: Row, facts: Facts, settings: ArticleSettings, onFail?: () => Promise<unknown>) {
    const c = { ...((r.content ?? {}) as Row), kind: 'long', writing: new Date().toISOString(), tries: 0 };
    await this.db.siteArticle.updateMany({ where: { id: r.id, tenantId }, data: { content: c as never, lastError: null } });
    void this.writeLong(tenantId, { ...r, status: 'planned', content: c }, facts, settings)
      .then(async (ok) => { if (!ok && onFail) await onFail(); })
      .catch((e) => this.log.warn(`long article failed: ${String(e).slice(0, 120)}`));
  }
  private toLong(r: Row): LongArticle {
    const c = (r.content ?? {}) as Row;
    return {
      title: r.title ?? '', seoTitle: String(c.seoTitle ?? r.title ?? ''), slug: r.slug ?? '', metaDescription: r.metaDescription ?? '', keyword: String(c.keyword ?? r.topic ?? ''), category: String(c.category ?? ''),
      content: { intro: String(c.intro ?? ''), sections: Array.isArray(c.sections) ? c.sections : [], qa: Array.isArray(c.qa) ? c.qa : [], images: Array.isArray(c.images) ? c.images : [], related: Array.isArray(c.related) ? c.related : [] },
    };
  }
  /** Is what this row holds fit to go out? (short article: inside the facts; long article: no business claim outside them) */
  private fit(r: Row, facts: Facts): boolean {
    return this.isLong(r) ? longProblems(this.toLong(r), facts).length === 0 && this.toLong(r).content.sections.length > 0 : articleOk(this.toArticle(r), facts);
  }

  /** The owner asks the AI for a month of keywords. Replaces only what has not been written yet. */
  /**
   * rt425 — "xoá hết đăng lại": every article not yet on the website is dropped, the keyword plan is emptied,
   * and a fresh plan is made in the language now chosen. Articles already published stay (they live in WordPress).
   */
  async resetPlan(user: AuthenticatedUser, lang?: unknown) {
    const tenantId = this.scope(user);
    this.ownerOnly(user);
    if (lang === 'vi' || lang === 'en') {
      const cur = await this.settingsOf(tenantId);
      if (cur.lang !== lang) await this.db.setting.upsert({ where: { tenantId_key: { tenantId, key: SITE_ARTICLES_KEY } }, update: { value: { ...cur, lang } as never }, create: { tenantId, key: SITE_ARTICLES_KEY, value: { ...cur, lang } as never } });
    }
    const gone = await this.db.siteArticle.updateMany({ where: { tenantId, status: { in: ['planned', 'writing', 'draft', 'approved', 'failed'] } }, data: { status: 'dropped' } });
    await this.storePlan(tenantId, { items: [], madeAt: null, by: 'ai' } as SeoPlan);
    await this.audit.log({ tenantId, userId: user.userId, action: 'site_articles.plan_reset', resourceType: 'setting', resourceId: tenantId, metadata: { dropped: gone?.count ?? 0, lang: lang ?? null } });
    return this.makePlan(user);
  }

  async makePlan(user: AuthenticatedUser) {
    const tenantId = this.scope(user);
    this.ownerOnly(user);
    const industry = await this.industryOf(tenantId);
    const [facts, settings, before, brief] = await Promise.all([this.factsOf(tenantId), this.settingsOf(tenantId), this.planOf(tenantId), this.briefOf(tenantId)]);
    if (!facts.services.length && !briefReady(brief)) throw new BadRequestException('Doanh nghiệp chưa có dịch vụ nào trong Lumio. Điền mục "Mô tả doanh nghiệp" bên trên (làm gì, bán gì, cho ai) rồi bấm lập lịch lại.');
    const raw = await this.askJson(tenantId, PLAN_SYSTEM, planPrompt(facts, settings.lang, articleCity(facts.address), brief, industry, before.items.filter((i) => i.status === 'used').map((i) => i.keyword)), 3500, 60_000);
    const fresh = cleanPlan({ items: (raw as Row | null)?.items });
    if (fresh.items.length < 5) throw new BadRequestException('AI chưa lập được lịch từ khoá. Thử lại sau ít phút, hoặc tự thêm từ khoá bên dưới.');
    // "Used" survives only where an article was really written; a slot merely planned gives its keyword up to the new plan.
    const waiting: Row[] = await this.db.siteArticle.findMany({ where: { tenantId, status: 'planned' }, select: { id: true } }).catch(() => []);
    const waitingIds = new Set(waiting.map((r) => r.id));
    const used = before.items.filter((i) => i.status === 'used' && !(i.articleId && waitingIds.has(i.articleId)));
    const taken = new Set(used.map((i) => i.id));
    const plan: SeoPlan = { items: [...used, ...fresh.items.filter((i) => !taken.has(i.id)).slice(0, PLAN_SIZE)], madeAt: new Date().toISOString(), by: 'ai' };
    await this.storePlan(tenantId, plan);
    await this.db.siteArticle.updateMany({ where: { tenantId, status: 'planned' }, data: { status: 'dropped' } });
    await this.audit.log({ tenantId, userId: user.userId, action: 'site_articles.plan_made', resourceType: 'setting', resourceId: tenantId, metadata: { keywords: plan.items.length } });
    return this.view(user);
  }

  /** The owner's own list: add, reword, remove, reorder. A keyword already written about keeps its place in history. */
  async savePlan(user: AuthenticatedUser, body: Row) {
    const tenantId = this.scope(user);
    this.ownerOnly(user);
    const before = await this.planOf(tenantId);
    const used = new Map(before.items.filter((i) => i.status === 'used').map((i) => [i.id, i]));
    const next = cleanPlan({ items: Array.isArray(body?.items) ? body.items : [] });
    const facts = await this.factsOf(tenantId);
    const bad = next.items.find((i) => longProblems({ title: i.title, seoTitle: i.title, slug: '', metaDescription: '', keyword: i.keyword, category: i.category, content: { intro: i.keyword, sections: [], qa: [], images: [] } }, facts).length);
    if (bad) throw new BadRequestException(`"${bad.title.slice(0, 60)}": tiêu đề hoặc từ khoá có giá, ưu đãi, lời tự khen hoặc nội dung y tế nên chưa lưu.`);
    const items: PlanItem[] = next.items.map((i) => (used.has(i.id) ? { ...used.get(i.id)! } : { ...i, status: 'todo' as const, articleId: null }));
    for (const u of used.values()) if (!items.some((i) => i.id === u.id)) items.unshift(u);
    await this.storePlan(tenantId, { items, madeAt: before.madeAt, by: before.by ?? 'owner' });
    await this.db.siteArticle.updateMany({ where: { tenantId, status: 'planned' }, data: { status: 'dropped' } });
    await this.audit.log({ tenantId, userId: user.userId, action: 'site_articles.plan_saved', resourceType: 'setting', resourceId: tenantId, metadata: { keywords: items.length } });
    return this.view(user);
  }

  private async askJson(tenantId: string, system: string, prompt: string, maxTokens: number, timeoutMs: number): Promise<unknown | null> {
    const key = process.env.ANTHROPIC_API_KEY;
    if (!key) return null;
    try {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify(forModel({ model: agentModel(), max_tokens: maxTokens, system, messages: [{ role: 'user', content: prompt }] })), signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) { this.usage?.record({ feature: 'ai-answers', tenantId, model: 'unknown', input: 0, output: 0, failed: true }); return null; }
      const data = (await res.json()) as { content?: { text?: string }[]; usage?: { input_tokens?: number; output_tokens?: number } };
      this.usage?.record({ feature: 'ai-answers', tenantId, model: agentModel(), input: Number(data.usage?.input_tokens ?? 0) || 0, output: Number(data.usage?.output_tokens ?? 0) || 0 });
      const text = (data.content ?? []).map((c) => c.text ?? '').join('');
      const a = text.indexOf('{'), b = text.lastIndexOf('}');
      return a >= 0 && b > a ? nfc(JSON.parse(text.slice(a, b + 1))) : null;
    } catch (e) { this.log.warn(`site-articles model call failed: ${String(e).slice(0, 120)}`); return null; }
  }

  /** Free-to-use stock photos for a topic the salon has no picture of. Only with PEXELS_API_KEY; otherwise none. */
  private async stockFor(query: string, keyword: string, n: number): Promise<{ url: string; alt: string; credit: string }[]> {
    const key = process.env.PEXELS_API_KEY;
    if (!key || !query || n <= 0) return [];
    try {
      const res = await fetch(`https://api.pexels.com/v1/search?per_page=${Math.min(8, n + 3)}&orientation=landscape&query=${encodeURIComponent(query)}`, { headers: { Authorization: key }, signal: AbortSignal.timeout(12_000) });
      if (!res.ok) return [];
      const data = (await res.json()) as { photos?: Row[] };
      return (data.photos ?? []).map((p) => stockImage(p, keyword)).filter(Boolean).slice(0, n) as { url: string; alt: string; credit: string }[];
    } catch { return []; }
  }

  /** Write the long article for a planned slot. On failure the slot stays planned and says why. */
  private async writeLong(tenantId: string, r: Row, facts: Facts, settings: ArticleSettings): Promise<boolean> {
    const c = (r.content ?? {}) as Row;
    const item = { keyword: String(c.keyword ?? r.topic), title: String(c.title ?? r.title ?? r.topic), category: String(c.category ?? 'General') };
    const tries = (Number(c.tries) || 0) + 1;
    const lang = r.lang === 'vi' ? 'vi' : 'en';
    const fail = async (why: string) => { await this.db.siteArticle.updateMany({ where: { id: r.id, tenantId, status: 'planned' }, data: { lastError: why, content: { ...c, writing: null, tries } as never } }); return false; };
    const brief = await this.briefOf(tenantId);
    const phrases = pickPhrases(await this.industryOf(tenantId), item);
    const base = longPrompt(facts, item, lang, hoursSentence(facts.hours), (cents) => money(cents, facts.currency), brief, this.contactMode(facts, brief), phrases);
    let got = cleanLong(await this.askJson(tenantId, LONG_SYSTEM, base, 9000, 170_000), item);
    let problems = got ? longProblems(got.article, facts) : [];
    if (got && problems.length) {
      // One more try, told exactly what was wrong. A second failure goes to nobody.
      got = cleanLong(await this.askJson(tenantId, LONG_SYSTEM, `${base}

Your previous draft was refused for: ${problems.map((p) => `${p.where}: ${p.why}`).join('; ')}. Write it again without those.`, 9000, 170_000), item);
      problems = got ? longProblems(got.article, facts) : [];
    }
    if (!got) return fail(process.env.ANTHROPIC_API_KEY || problems.length ? 'AI chưa viết được bài này. Bấm "Viết lại" để thử lần nữa.' : 'Máy chủ chưa có khoá AI nên chưa viết được bài dài.');
    if (problems.length) return fail(`AI viết bài có nội dung không được phép (${problems[0].where}: ${problems[0].why}). Bấm "Viết lại".`);
    const a = got.article;
    const assets: Row[] = await this.db.autopilotAsset.findMany({ where: { tenantId, mediaType: 'photo', status: { in: ['ready', 'used'] } }, orderBy: { createdAt: 'desc' }, take: 80, select: { url: true, subject: true, category: true, quality: true, flags: true, faceOk: true } }).catch(() => []);
    const own = pickImages(assets as never, item.keyword, facts.salon, articleCity(facts.address), 4);
    const stock = own.length >= 2 ? [] : await this.stockFor(got.imageQuery || item.keyword, item.keyword, 3 - own.length);
    a.content.images = [...own, ...stock].slice(0, 4);
    const rel: Row[] = await this.db.siteArticle.findMany({ where: { tenantId, status: 'published' }, orderBy: { publishedAt: 'desc' }, take: 5 }).catch(() => []);
    a.content.related = rel.filter((x) => x.wpUrl && x.id !== r.id).map((x) => ({ title: String(x.title), url: String(x.wpUrl) }));
    const auto = settings.auto;
    const done = await this.db.siteArticle.updateMany({
      where: { id: r.id, tenantId, status: 'planned' },
      data: {
        status: auto ? 'approved' : 'draft', title: a.title, slug: a.slug, metaDescription: a.metaDescription, writtenBy: 'ai', lastError: null,
        content: { kind: 'long', keyword: a.keyword, category: a.category, seoTitle: a.seoTitle, words: wordCount(a.content), phrases: phrases.length ? coveredPhrases(a.content, phrases) : null, ...a.content } as never,
        approvedAt: auto ? new Date() : null, approvedBy: auto ? 'Tự đăng (chủ tiệm chọn)' : null,
      },
    });
    if (done.count) await this.audit.log({ tenantId, userId: null, action: 'site_articles.written', resourceType: 'site_article', resourceId: r.id, metadata: { keyword: a.keyword, words: wordCount(a.content), stock: stock.length, auto } });
    return !!done.count;
  }

  private toArticle(r: Row): Article {
    const c = (r.content ?? {}) as Row;
    return { title: r.title ?? '', slug: r.slug ?? '', metaDescription: r.metaDescription ?? '', content: { intro: String(c.intro ?? ''), qa: Array.isArray(c.qa) ? c.qa : [], images: Array.isArray(c.images) ? c.images : [] } };
  }
  private brief(r: Row) {
    const c = (r.content ?? {}) as Row;
    return {
      id: r.id, status: r.status, topic: r.topic, lang: r.lang, title: r.title || null, scheduledAt: new Date(r.scheduledAt).toISOString(),
      image: Array.isArray(c.images) && c.images[0]?.url ? String(c.images[0].url) : null, images: Array.isArray(c.images) ? c.images.length : 0,
      publishedAt: r.publishedAt ? new Date(r.publishedAt).toISOString() : null, wpUrl: r.wpUrl ?? null, error: r.lastError ?? null,
      late: (r.status === 'draft') && new Date(r.scheduledAt).getTime() < Date.now(),
      long: c.kind === 'long', keyword: c.kind === 'long' ? String(c.keyword ?? r.topic) : null, category: c.kind === 'long' ? String(c.category ?? '') : null,
      words: typeof c.words === 'number' ? c.words : null, plannedTitle: c.kind === 'long' ? String(c.title ?? '') || null : null,
      writing: this.writingNow(r),
    };
  }

  async view(user: AuthenticatedUser, weekRaw?: string) { return nfc(await this.viewRaw(user, weekRaw)); }

  private async viewRaw(user: AuthenticatedUser, weekRaw?: string) {
    const tenantId = this.scope(user);
    const [settings, tz, site] = await Promise.all([this.settingsOf(tenantId), this.tzOf(tenantId), this.siteOf(tenantId)]);
    if (settings.on) await this.planTenant(tenantId, new Date(), false).catch((e) => this.log.warn(`plan on view: ${String(e).slice(0, 120)}`));
    const today = dayKeyTz(new Date(), tz);
    const monday = /^\d{4}-\d{2}-\d{2}$/.test(String(weekRaw)) ? mondayOf(String(weekRaw), addDaysToKey) : mondayOf(today, addDaysToKey);
    const from = wallTimeToUtcTz(monday, '00:00', tz), to = wallTimeToUtcTz(addDaysToKey(monday, 7), '00:00', tz);
    const [brief, rawFacts, industry] = await Promise.all([this.briefOf(tenantId), this.answers.factsOf(tenantId).catch(() => null), this.industryOf(tenantId)]);
    const plan = await this.planOf(tenantId);
    const [week, published, photos, videos]: Row[] = await Promise.all([
      this.db.siteArticle.findMany({ where: { tenantId, status: { not: 'dropped' }, scheduledAt: { gte: from, lt: to } }, orderBy: { scheduledAt: 'asc' }, take: 40 }),
      this.db.siteArticle.findMany({ where: { tenantId, status: 'published' }, orderBy: { publishedAt: 'desc' }, take: 20 }),
      this.db.autopilotAsset.count({ where: { tenantId, mediaType: 'photo', status: { in: ['ready', 'used'] } } }).catch(() => 0),
      this.db.autopilotAsset.count({ where: { tenantId, mediaType: 'video', status: { in: ['ready', 'used'] } } }).catch(() => 0),
    ]);
    return {
      canChange: this.isOwner(user), settings, site, timezone: tz, today, monday,
      days: Array.from({ length: 7 }, (_, i) => {
        const day = addDaysToKey(monday, i);
        return { day, on: settings.on && settings.days[i], items: (week as Row[]).filter((r) => dayKeyTz(new Date(r.scheduledAt), tz) === day).map((r) => this.brief(r)) };
      }),
      published: (published as Row[]).map((r) => this.brief(r)),
      media: { photos, videos },
      plan: { items: plan.items, madeAt: plan.madeAt, todo: plan.items.filter((i) => i.status === 'todo').length },
      stock: !!process.env.PEXELS_API_KEY,
      industry: { count: industry.length, clusters: industryClusters(industry).slice(0, 20) },
      brief, needsBrief: !rawFacts?.services?.length, briefReady: briefReady(brief),
    };
  }

  async saveSettings(user: AuthenticatedUser, body: unknown) {
    const tenantId = this.scope(user);
    this.ownerOnly(user);
    const before = await this.settingsOf(tenantId);
    const next = cleanSettings(body, before);
    const value = { ...next, updatedAt: new Date().toISOString(), updatedBy: user.email ?? null } as never;
    await this.db.setting.upsert({ where: { tenantId_key: { tenantId, key: SITE_ARTICLES_KEY } }, update: { value }, create: { tenantId, key: SITE_ARTICLES_KEY, value } });
    await this.audit.log({ tenantId, userId: user.userId, action: 'site_articles.settings', resourceType: 'setting', resourceId: tenantId, metadata: { on: next.on, days: next.days.filter(Boolean).length, hour: next.hour, lang: next.lang, auto: next.auto } });
    // "Tự đăng" is the owner's own word: what is already written goes too.
    if (next.auto && !before.auto) await this.db.siteArticle.updateMany({ where: { tenantId, status: 'draft', scheduledAt: { gt: new Date() } }, data: { status: 'approved', approvedAt: new Date(), approvedBy: 'Tự đăng (chủ tiệm chọn)' } });
    return this.view(user);
  }

  // ------------------------------------------------------------------ planning and writing

  /** Slots for the days ahead, a topic for each, and the text for the ones that are near. Idempotent. */
  /** `long` = may this call spend minutes writing a long article? Only the scheduled sweep may; a screen never waits for one. */
  async planTenant(tenantId: string, now: Date, long = true): Promise<{ planned: number; written: number }> {
    const settings = await this.settingsOf(tenantId);
    if (!settings.on) return { planned: 0, written: 0 };
    const tz = await this.tzOf(tenantId);
    const today = dayKeyTz(now, tz);
    const want = slotDays(settings, today, addDaysToKey, PLAN_AHEAD_DAYS).map((d) => ({ day: d, at: wallTimeToUtcTz(d, settings.hour, tz) })).filter((s) => s.at.getTime() > now.getTime());
    const rows: Row[] = await this.db.siteArticle.findMany({ where: { tenantId, status: { not: 'dropped' }, scheduledAt: { gte: new Date(now.getTime() - 60 * 86_400_000) } }, orderBy: { scheduledAt: 'asc' }, take: 200 });
    // A slot only planned (nothing written yet) follows the schedule: the owner changed days or hour, it moves or goes.
    const wantDays = new Set(want.map((s) => s.day));
    for (const r of rows.filter((x) => x.status === 'planned')) {
      const day = dayKeyTz(new Date(r.scheduledAt), tz);
      const slot = want.find((s) => s.day === day);
      if (!wantDays.has(day)) { await this.db.siteArticle.updateMany({ where: { id: r.id, tenantId, status: 'planned' }, data: { status: 'dropped' } }); r.status = 'dropped'; }
      else if (slot && slot.at.getTime() !== new Date(r.scheduledAt).getTime()) { await this.db.siteArticle.updateMany({ where: { id: r.id, tenantId, status: 'planned' }, data: { scheduledAt: slot.at } }); r.scheduledAt = slot.at; }
    }
    const kept = rows.filter((r) => r.status !== 'dropped');
    const taken = new Set(kept.map((r) => dayKeyTz(new Date(r.scheduledAt), tz)));
    const facts = await this.factsOf(tenantId);
    const recent = kept.map((r) => String(r.topic));
    const plan = await this.planOf(tenantId);
    // A keyword whose slot was dropped before anything was written goes back in the queue.
    let planDirty = false;
    const usedIds = plan.items.filter((i) => i.status === 'used' && i.articleId).map((i) => String(i.articleId));
    if (usedIds.length) {
      const theirs: Row[] = await this.db.siteArticle.findMany({ where: { tenantId, id: { in: usedIds } }, select: { id: true, status: true, title: true } }).catch(() => []);
      const byId = new Map(theirs.map((r) => [r.id, r]));
      for (const i of plan.items) {
        if (i.status !== 'used' || !i.articleId) continue;
        const r = byId.get(i.articleId);
        if (r && r.status === 'dropped' && !r.title) { i.status = 'todo'; i.articleId = null; planDirty = true; }
      }
    }
    let planned = 0;
    for (const s of want) {
      if (taken.has(s.day)) continue;
      // rt415: the keyword plan first — a long article; no plan (or it ran out) → a short article about a service.
      const kw = nextKeyword(plan);
      let r: Row;
      if (kw) {
        r = await this.db.siteArticle.create({ data: { tenantId, status: 'planned', topic: kw.keyword, lang: settings.lang, scheduledAt: s.at, content: { kind: 'long', keyword: kw.keyword, title: kw.title, category: kw.category } as never } });
        kw.status = 'used'; kw.articleId = r.id; planDirty = true;
      } else {
        const topic = pickTopic(facts.services, recent);
        if (!topic) break;
        r = await this.db.siteArticle.create({ data: { tenantId, status: 'planned', topic, lang: settings.lang, scheduledAt: s.at } });
        recent.push(topic);
      }
      kept.push(r); taken.add(s.day); planned++;
    }
    if (planDirty) await this.storePlan(tenantId, plan);
    let written = 0, wroteLong = false;
    for (const r of kept.filter((x) => x.status === 'planned' && new Date(x.scheduledAt).getTime() - now.getTime() <= WRITE_AHEAD_HOURS * 3_600_000)) {
      const c = (r.content ?? {}) as Row;
      // A long article costs real money to write: not while one is being written, and not a third time after two refusals.
      if (this.isLong(r) && (this.writingNow(r) || (Number(c.tries) || 0) >= 2)) continue;
      if (this.isLong(r) && (!long || wroteLong || this.longBudget <= 0)) continue; // one long article per salon per sweep, a few per sweep in all
      if (this.isLong(r)) { wroteLong = true; this.longBudget--; }
      if (await this.write(tenantId, r, facts, settings)) written++;
    }
    return { planned, written };
  }

  /** Fill one planned slot with an article. False when the salon's facts are too thin to write one honestly. */
  private async write(tenantId: string, r: Row, facts: Facts, settings: ArticleSettings): Promise<boolean> {
    if (this.isLong(r)) return this.writeLong(tenantId, r, facts, settings);
    const lang = r.lang === 'vi' ? 'vi' : 'en';
    const base = templateArticle(facts, String(r.topic), lang);
    if (!base) { await this.db.siteArticle.updateMany({ where: { id: r.id, tenantId }, data: { lastError: 'Dịch vụ này chưa đủ thông tin (giá, thời gian, địa chỉ, link đặt lịch) để viết bài.' } }); return false; }
    const assets: Row[] = await this.db.autopilotAsset.findMany({ where: { tenantId, mediaType: 'photo', status: { in: ['ready', 'used'] } }, orderBy: { createdAt: 'desc' }, take: 80, select: { url: true, subject: true, category: true, quality: true, flags: true, faceOk: true } }).catch(() => []);
    base.content.images = pickImages(assets as never, String(r.topic), facts.salon, articleCity(facts.address));
    let by = 'template';
    const intro = await this.askIntro(tenantId, facts, base, lang);
    if (intro) { const cand: Article = { ...base, content: { ...base.content, intro } }; if (articleOk(cand, facts)) { base.content.intro = intro; by = 'ai'; } }
    if (!articleOk(base, facts)) return false;
    const auto = settings.auto;
    const got = await this.db.siteArticle.updateMany({
      where: { id: r.id, tenantId, status: 'planned' },
      data: { status: auto ? 'approved' : 'draft', title: base.title, slug: base.slug, metaDescription: base.metaDescription, content: base.content as never, writtenBy: by, lastError: null, approvedAt: auto ? new Date() : null, approvedBy: auto ? 'Tự đăng (chủ tiệm chọn)' : null },
    });
    if (got.count) await this.audit.log({ tenantId, userId: null, action: 'site_articles.written', resourceType: 'site_article', resourceId: r.id, metadata: { topic: r.topic, by, auto } });
    return !!got.count;
  }

  private async askIntro(tenantId: string, facts: Facts, a: Article, lang: 'en' | 'vi'): Promise<string | null> {
    const key = process.env.ANTHROPIC_API_KEY;
    if (!key) return null;
    try {
      const prompt = [`Language: ${lang === 'vi' ? 'Vietnamese' : 'English'}`, `Business: ${facts.salon}`, facts.address ? `Address: ${facts.address}` : '', `Article title: ${a.title}`, `Plain opening: ${a.content.intro}`, `Facts in the article: ${a.content.qa.map((x) => x.a).join(' ')}`].filter(Boolean).join('\n');
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify(forModel({ model: agentModel(), max_tokens: 300, system: WRITER_SYSTEM, messages: [{ role: 'user', content: prompt }] })), signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { content?: { text?: string }[]; usage?: { input_tokens?: number; output_tokens?: number } };
      this.usage?.record({ feature: 'ai-answers', tenantId, model: agentModel(), input: Number(data.usage?.input_tokens ?? 0) || 0, output: Number(data.usage?.output_tokens ?? 0) || 0 });
      const m = /\{[\s\S]*\}/.exec((data.content ?? []).map((c) => c.text ?? '').join(''));
      const intro = m ? String((JSON.parse(m[0]) as { intro?: unknown }).intro ?? '').replace(/\s+/g, ' ').trim() : '';
      return intro.length >= 40 && intro.length <= 600 ? intro : null;
    } catch (e) { this.log.warn(`site-articles model call failed: ${String(e).slice(0, 120)}`); return null; }
  }

  // ------------------------------------------------------------------ the owner's hand

  private async mine(user: AuthenticatedUser, id: string): Promise<{ tenantId: string; row: Row }> {
    const tenantId = this.scope(user);
    const row: Row = await this.db.siteArticle.findFirst({ where: { id: String(id ?? ''), tenantId } });
    if (!row || row.status === 'dropped') throw new NotFoundException('Không tìm thấy bài viết.');
    return { tenantId, row };
  }

  async get(user: AuthenticatedUser, id: string) { return nfc(await this.getRaw(user, id)); }

  private async getRaw(user: AuthenticatedUser, id: string) {
    const { tenantId, row } = await this.mine(user, id);
    const facts = await this.factsOf(tenantId);
    const written = row.status !== 'planned';
    if (this.isLong(row)) {
      const l = this.toLong(row);
      const lang = row.lang === 'vi' ? 'vi' : 'en';
      return {
        ...this.brief(row), canChange: this.isOwner(user), slug: row.slug, metaDescription: row.metaDescription, seoTitle: l.seoTitle, intro: l.content.intro, qa: l.content.qa, imageList: l.content.images, writtenBy: row.writtenBy,
        outline: l.content.sections.map((x) => x.h), html: written ? renderLong(l, facts, lang, !facts.services.length) : '', checks: written ? longChecks(l, facts) : [], salon: facts.salon,
      };
    }
    const a = this.toArticle(row);
    return {
      ...this.brief(row), canChange: this.isOwner(user), slug: row.slug, metaDescription: row.metaDescription, intro: a.content.intro, qa: a.content.qa, imageList: a.content.images, writtenBy: row.writtenBy,
      html: written ? renderHtml(a, facts, row.lang === 'vi' ? 'vi' : 'en') : '', checks: written ? articleChecks(a, facts) : [],
      salon: facts.salon,
    };
  }

  /** "Viết bài mới": an article now, about a service, in the next free slot (or tomorrow at the set hour). */
  async writeNow(user: AuthenticatedUser, body: Row) {
    const tenantId = this.scope(user);
    this.ownerOnly(user);
    const [settings, tz, facts] = await Promise.all([this.settingsOf(tenantId), this.tzOf(tenantId), this.factsOf(tenantId)]);
    const now = new Date();
    const open: Row[] = await this.db.siteArticle.findMany({ where: { tenantId, status: { in: LIVE }, scheduledAt: { gt: now } }, orderBy: { scheduledAt: 'asc' }, take: 60 });
    let row: Row | undefined = open.find((r) => r.status === 'planned');
    const asked = String(body?.topic ?? '').trim();
    // rt415: with a keyword plan, "Viết bài mới" writes the next keyword as a long article.
    if (!asked) {
      const plan = await this.planOf(tenantId);
      const kw = row && this.isLong(row) ? null : nextKeyword(plan);
      if (row && this.isLong(row)) {
        if (!this.writingNow(row)) await this.startLong(tenantId, row, facts, { ...settings, auto: false });
        await this.audit.log({ tenantId, userId: user.userId, action: 'site_articles.write_now', resourceType: 'site_article', resourceId: row.id, metadata: { keyword: row.topic, long: true } });
        return this.get(user, row.id);
      }
      if (kw) {
        const takenDays = new Set(open.map((r) => dayKeyTz(new Date(r.scheduledAt), tz)));
        let day = addDaysToKey(dayKeyTz(now, tz), 1);
        for (let i = 0; i < 30 && takenDays.has(day); i++) day = addDaysToKey(day, 1);
        const at = row ? row.scheduledAt : wallTimeToUtcTz(day, settings.hour, tz);
        if (row) await this.db.siteArticle.updateMany({ where: { id: row.id, tenantId, status: 'planned' }, data: { status: 'dropped' } });
        const made: Row = await this.db.siteArticle.create({ data: { tenantId, status: 'planned', topic: kw.keyword, lang: settings.lang, scheduledAt: at, content: { kind: 'long', keyword: kw.keyword, title: kw.title, category: kw.category } as never } });
        kw.status = 'used'; kw.articleId = made.id;
        await this.storePlan(tenantId, plan);
        await this.startLong(tenantId, made, facts, { ...settings, auto: false });
        await this.audit.log({ tenantId, userId: user.userId, action: 'site_articles.write_now', resourceType: 'site_article', resourceId: made.id, metadata: { keyword: kw.keyword, long: true } });
        return this.get(user, made.id);
      }
    }
    if (row && this.isLong(row)) row = undefined;
    const topic = facts.services.find((s) => s.name.toLowerCase() === asked.toLowerCase())?.name ?? row?.topic ?? pickTopic(facts.services, open.map((r) => String(r.topic)));
    if (!topic) throw new BadRequestException('Chưa có từ khoá nào để viết. Điền "Mô tả doanh nghiệp" rồi bấm "AI lập lịch 30 từ khoá", hoặc tự thêm một từ khoá.');
    if (row) { if (row.topic !== topic) { await this.db.siteArticle.updateMany({ where: { id: row.id, tenantId }, data: { topic } }); row.topic = topic; } }
    else {
      const takenDays = new Set(open.map((r) => dayKeyTz(new Date(r.scheduledAt), tz)));
      let day = addDaysToKey(dayKeyTz(now, tz), 1);
      for (let i = 0; i < 30 && takenDays.has(day); i++) day = addDaysToKey(day, 1);
      row = await this.db.siteArticle.create({ data: { tenantId, status: 'planned', topic, lang: settings.lang, scheduledAt: wallTimeToUtcTz(day, settings.hour, tz) } });
    }
    // Written by the owner's own press: it waits for the owner's eyes whatever "Tự đăng" says.
    const ok = await this.write(tenantId, row as Row, facts, { ...settings, auto: false });
    if (!ok) throw new BadRequestException(`Chưa viết được bài về "${topic}": dịch vụ này cần có giá hoặc thời gian, và tiệm cần có địa chỉ hoặc link đặt lịch trong Lumio.`);
    await this.audit.log({ tenantId, userId: user.userId, action: 'site_articles.write_now', resourceType: 'site_article', resourceId: (row as Row).id, metadata: { topic } });
    return this.get(user, (row as Row).id);
  }

  async retopic(user: AuthenticatedUser, id: string, topicRaw: unknown) {
    const { tenantId, row } = await this.mine(user, id);
    this.ownerOnly(user);
    if (row.status !== 'planned') throw new BadRequestException('Bài này đã viết xong. Bấm "Viết lại" nếu muốn đổi.');
    if (this.isLong(row)) throw new BadRequestException('Bài này theo lịch từ khoá. Đổi từ khoá ở bảng "Lịch từ khoá".');
    const facts = await this.factsOf(tenantId);
    const topic = facts.services.find((s) => s.name.toLowerCase() === String(topicRaw ?? '').trim().toLowerCase())?.name;
    if (!topic) throw new BadRequestException('Chọn một dịch vụ đang có của tiệm.');
    await this.db.siteArticle.updateMany({ where: { id: row.id, tenantId, status: 'planned' }, data: { topic, lastError: null } });
    return this.view(user);
  }

  /** The owner's own words. Kept only if they stay inside the salon's facts; an edit returns the article to "waiting". */
  async edit(user: AuthenticatedUser, id: string, body: unknown) {
    const { tenantId, row } = await this.mine(user, id);
    this.ownerOnly(user);
    if (!['draft', 'approved', 'failed'].includes(row.status)) throw new BadRequestException('Bài này không sửa được ở đây nữa.');
    const facts = await this.factsOf(tenantId);
    if (this.isLong(row)) {
      const cur = this.toLong(row), b = (body && typeof body === 'object' ? body : {}) as Row;
      const txt = (v: unknown, d: string, max: number) => (typeof v === 'string' && v.trim() ? v.replace(/\s+/g, ' ').trim().slice(0, max) : d);
      const qa = (Array.isArray(b.qa) ? b.qa : cur.content.qa).map((x: Row) => ({ q: txt(x?.q, '', 160), a: txt(x?.a, '', 600) })).filter((x: { q: string; a: string }) => x.q && x.a).slice(0, 8);
      const next: LongArticle = { ...cur, title: txt(b.title, cur.title, 110), seoTitle: txt(b.seoTitle, cur.seoTitle, 65), metaDescription: txt(b.metaDescription, cur.metaDescription, 160), content: { ...cur.content, intro: txt(b.intro, cur.content.intro, 900), qa } };
      const bad = longProblems(next, facts);
      if (bad.length) throw new BadRequestException(`Chưa lưu: ${bad[0].where} — ${bad[0].why}`);
      const c = (row.content ?? {}) as Row;
      await this.db.siteArticle.updateMany({ where: { id: row.id, tenantId }, data: { title: next.title, metaDescription: next.metaDescription, content: { ...c, seoTitle: next.seoTitle, intro: next.content.intro, qa, words: wordCount(next.content) } as never, status: 'draft', approvedAt: null, approvedBy: null, lastError: null } });
      await this.audit.log({ tenantId, userId: user.userId, action: 'site_articles.edited', resourceType: 'site_article', resourceId: row.id });
      return this.get(user, id);
    }
    const next = cleanEdit(body, this.toArticle(row));
    if (next.content.qa.length < 1) throw new BadRequestException('Bài cần ít nhất một câu hỏi đáp.');
    if (!articleOk(next, facts)) throw new BadRequestException('Bài có giá, ưu đãi, link, số điện thoại hoặc lời hứa không khớp thông tin của tiệm nên chưa lưu. Sửa giá trên bảng giá của tiệm nếu giá đã đổi.');
    await this.db.siteArticle.updateMany({ where: { id: row.id, tenantId }, data: { title: next.title, metaDescription: next.metaDescription, content: next.content as never, writtenBy: 'owner', status: 'draft', approvedAt: null, approvedBy: null, lastError: null } });
    await this.audit.log({ tenantId, userId: user.userId, action: 'site_articles.edited', resourceType: 'site_article', resourceId: row.id });
    return this.get(user, id);
  }

  async rewrite(user: AuthenticatedUser, id: string) {
    const { tenantId, row } = await this.mine(user, id);
    this.ownerOnly(user);
    if (!['draft', 'approved', 'failed'].includes(row.status) && !(row.status === 'planned' && this.isLong(row) && !this.writingNow(row))) throw new BadRequestException(this.writingNow(row) ? 'Máy đang viết bài này, chờ thêm một chút.' : 'Bài này không viết lại được nữa.');
    const [facts, settings] = await Promise.all([this.factsOf(tenantId), this.settingsOf(tenantId)]);
    await this.db.siteArticle.updateMany({ where: { id: row.id, tenantId }, data: { status: 'planned', approvedAt: null, approvedBy: null } });
    if (this.isLong(row)) {
      // The old article stays in the row until the new one is ready; a failed rewrite puts it back as it was.
      await this.startLong(tenantId, { ...row, status: 'planned' }, facts, { ...settings, auto: false }, () => this.db.siteArticle.updateMany({ where: { id: row.id, tenantId, status: 'planned' }, data: { status: 'draft' } }));
      return this.get(user, id);
    }
    const ok = await this.write(tenantId, { ...row, status: 'planned' }, facts, { ...settings, auto: false });
    if (!ok) { await this.db.siteArticle.updateMany({ where: { id: row.id, tenantId, status: 'planned' }, data: { status: 'draft' } }); throw new BadRequestException('Chưa viết lại được, bài cũ vẫn giữ nguyên.'); }
    return this.get(user, id);
  }

  /** Approve; `now` also brings its time forward so the site picks it up on its next call. */
  async approve(user: AuthenticatedUser, id: string, now = false) {
    const { tenantId, row } = await this.mine(user, id);
    this.ownerOnly(user);
    if (!['draft', 'approved', 'failed'].includes(row.status)) throw new BadRequestException(row.status === 'planned' ? 'Bài này chưa viết xong.' : 'Bài này đã đăng rồi.');
    const facts = await this.factsOf(tenantId);
    if (!this.fit(row, facts)) throw new BadRequestException('Thông tin của tiệm đã đổi (giá, link hoặc số điện thoại) nên bài không còn khớp. Bấm "Viết lại" rồi duyệt.');
    await this.db.siteArticle.updateMany({ where: { id: row.id, tenantId }, data: { status: 'approved', approvedAt: new Date(), approvedBy: user.email ?? 'owner', lastError: null, ...(now ? { scheduledAt: new Date() } : {}) } });
    await this.audit.log({ tenantId, userId: user.userId, action: now ? 'site_articles.publish_now' : 'site_articles.approved', resourceType: 'site_article', resourceId: row.id });
    const site = now || new Date(row.scheduledAt).getTime() <= Date.now() ? await this.ping(tenantId) : null;
    return { ...(await this.get(user, id)), pinged: site };
  }

  async drop(user: AuthenticatedUser, id: string) {
    const { tenantId, row } = await this.mine(user, id);
    this.ownerOnly(user);
    if (row.status === 'published') throw new BadRequestException('Bài đã đăng trên website. Gỡ bài trong WordPress của tiệm.');
    await this.db.siteArticle.updateMany({ where: { id: row.id, tenantId }, data: { status: 'dropped' } });
    await this.audit.log({ tenantId, userId: user.userId, action: 'site_articles.dropped', resourceType: 'site_article', resourceId: row.id });
    return this.view(user);
  }

  // ------------------------------------------------------------------ the plugin's side (tenant = the API key's tenant)

  /** The plugin says hello: which site, which version. Nothing but that is stored. */
  async hello(tenantId: string, body: Row) {
    const raw = String(body?.siteUrl ?? '').trim().slice(0, 300);
    const siteUrl = fetchablePhotoUrl(raw) ? new URL(raw).origin + new URL(raw).pathname.replace(/\/$/, '') : null;
    // rt423: the plugin also reports the Google verification code it prints and its sitemap, so Lumio knows when to ask Google to check.
    const googleVerify = tokenOk(body?.googleVerify) ? String(body.googleVerify) : null;
    const sitemap = typeof body?.sitemap === 'string' && fetchablePhotoUrl(body.sitemap) ? String(body.sitemap).slice(0, 300) : null;
    const value = { siteUrl, version: String(body?.version ?? '').replace(/[^0-9.]/g, '').slice(0, 12) || null, seenAt: new Date().toISOString(), googleVerify, sitemap } as never;
    await this.db.setting.upsert({ where: { tenantId_key: { tenantId, key: SITE_STATE_KEY } }, update: { value }, create: { tenantId, key: SITE_STATE_KEY, value } });
    if (!this.google) return { ok: true };
    // Ask Google for the next step now, but never keep the site waiting more than 15 seconds.
    await Promise.race([this.google.run(tenantId).catch(() => undefined), new Promise((r) => setTimeout(r, 15_000))]);
    return { ok: true, google: await this.google.forPlugin(tenantId).catch(() => ({ verify: null, ga4: null })) };
  }
  private async touch(tenantId: string) {
    const row: Row = await this.db.setting.findFirst({ where: { tenantId, key: SITE_STATE_KEY }, select: { value: true } }).catch(() => null);
    const value = { ...((row?.value ?? {}) as Row), seenAt: new Date().toISOString() } as never;
    await this.db.setting.upsert({ where: { tenantId_key: { tenantId, key: SITE_STATE_KEY } }, update: { value }, create: { tenantId, key: SITE_STATE_KEY, value } }).catch(() => undefined);
  }

  /** Approved articles whose time has come, for this key's salon only. */
  async due(tenantId: string) {
    await this.touch(tenantId);
    const rows: Row[] = await this.db.siteArticle.findMany({ where: { tenantId, status: 'approved', scheduledAt: { lte: new Date() } }, orderBy: { scheduledAt: 'asc' }, take: 3 });
    if (!rows.length) return { articles: [] };
    const facts = await this.factsOf(tenantId);
    const out: Row[] = [];
    for (const r of rows) {
      if (this.isLong(r)) {
        const l = this.toLong(r);
        if (!this.fit(r, facts)) { await this.db.siteArticle.updateMany({ where: { id: r.id, tenantId, status: 'approved' }, data: { status: 'draft', approvedAt: null, approvedBy: null, lastError: 'Thông tin của tiệm đã đổi sau khi duyệt. Bấm "Viết lại" rồi duyệt lại.' } }); continue; }
        out.push({
          id: r.id, title: l.title, slug: l.slug, excerpt: l.metaDescription, html: renderLong(l, facts, r.lang === 'vi' ? 'vi' : 'en', !facts.services.length), lang: r.lang,
          images: l.content.images.slice(0, 4), faq: l.content.qa, seoTitle: l.seoTitle, keyword: l.keyword, category: l.category, long: true,
        });
        continue;
      }
      const a = this.toArticle(r);
      // The facts moved under an approved article (a price changed): it goes back to the owner instead of going out wrong.
      if (!articleOk(a, facts)) { await this.db.siteArticle.updateMany({ where: { id: r.id, tenantId, status: 'approved' }, data: { status: 'draft', approvedAt: null, approvedBy: null, lastError: 'Thông tin của tiệm đã đổi sau khi duyệt. Bấm "Viết lại" rồi duyệt lại.' } }); continue; }
      out.push({
        id: r.id, title: a.title, slug: a.slug, excerpt: a.metaDescription, html: renderHtml(a, facts, r.lang === 'vi' ? 'vi' : 'en'), lang: r.lang,
        images: a.content.images.slice(0, 3), faq: a.content.qa.filter((x) => answerOk(x.q, x.a, facts)),
      });
    }
    return { articles: nfc(out) };
  }

  async result(tenantId: string, id: string, body: Row) {
    const row: Row = await this.db.siteArticle.findFirst({ where: { id: String(id ?? ''), tenantId } });
    if (!row) throw new NotFoundException('Unknown article');
    if (row.status === 'published') return { ok: true };
    if (body?.ok === true) {
      const url = fetchablePhotoUrl(String(body?.url ?? '')) ?? null;
      await this.db.siteArticle.updateMany({ where: { id: row.id, tenantId }, data: { status: 'published', publishedAt: new Date(), wpPostId: String(body?.postId ?? '').replace(/\D/g, '').slice(0, 20) || null, wpUrl: url, lastError: null } });
      await this.audit.log({ tenantId, userId: null, action: 'site_articles.published', resourceType: 'site_article', resourceId: row.id, metadata: { url } });
    } else {
      await this.db.siteArticle.updateMany({ where: { id: row.id, tenantId, status: 'approved' }, data: { status: 'failed', lastError: `Website báo lỗi: ${String(body?.error ?? 'không rõ').replace(/\s+/g, ' ').slice(0, 200)}` } });
      await this.audit.log({ tenantId, userId: null, action: 'site_articles.failed', resourceType: 'site_article', resourceId: row.id });
    }
    return { ok: true };
  }

  /** Tell the salon's site "come and collect". The call carries nothing; the plugin then asks with its own key. */
  private async ping(tenantId: string): Promise<'sent' | 'no_site' | 'unreachable'> {
    const site = await this.siteOf(tenantId);
    const base = site.siteUrl ? fetchablePhotoUrl(site.siteUrl) : null;
    if (!base) return 'no_site';
    try {
      const res = await fetch(`${base.replace(/\/$/, '')}/wp-json/lumio/v1/sync`, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(8_000) });
      return res.status < 500 ? 'sent' : 'unreachable';
    } catch { return 'unreachable'; }
  }

  /** Every salon that switched this on: plan the days ahead and write what is near. */
  /**
   * "Hết 30 từ khóa → lập lịch 30 từ khóa tiếp theo từ danh sách từ khóa ngành" (the agency's SOP). Only when the
   * business pasted an industry list, every planned keyword is used, and no plan was made in the last 7 days.
   */
  async nextPlan(tenantId: string): Promise<number> {
    const plan = await this.planOf(tenantId);
    if (!plan.items.length || plan.items.some((i) => i.status === 'todo')) return 0;
    if (plan.madeAt && Date.now() - Date.parse(plan.madeAt) < 7 * 86_400_000) return 0;
    const industry = await this.industryOf(tenantId);
    if (industry.length < 30) return 0;
    const [facts, settings, brief] = await Promise.all([this.factsOf(tenantId), this.settingsOf(tenantId), this.briefOf(tenantId)]);
    const raw = await this.askJson(tenantId, PLAN_SYSTEM, planPrompt(facts, settings.lang, articleCity(facts.address), brief, industry, plan.items.map((i) => i.keyword)), 3500, 60_000);
    const fresh = cleanPlan({ items: (raw as Row | null)?.items });
    const have = new Set(plan.items.map((i) => i.id));
    // The plan keeps at most 60 lines: the oldest written keywords make room (their articles stay in the report).
    const add = fresh.items.filter((i) => !have.has(i.id) && !longProblems({ title: i.title, seoTitle: i.title, slug: '', metaDescription: '', keyword: i.keyword, category: i.category, content: { intro: i.keyword, sections: [], qa: [], images: [] } }, facts).length).slice(0, PLAN_SIZE);
    if (add.length < 5) { await this.storePlan(tenantId, { ...plan, madeAt: new Date().toISOString() }); return 0; }
    const keep = plan.items.slice(Math.max(0, plan.items.length + add.length - 60));
    await this.storePlan(tenantId, { items: [...keep, ...add], madeAt: new Date().toISOString(), by: 'ai' });
    await this.audit.log({ tenantId, userId: null, action: 'site_articles.plan_extended', resourceType: 'setting', resourceId: tenantId, metadata: { added: add.length } });
    return add.length;
  }

  async sweep(now = new Date()): Promise<number> {
    const rows: Row[] = await this.db.setting.findMany({ where: { key: SITE_ARTICLES_KEY }, select: { tenantId: true, value: true }, take: 2000 }).catch(() => []);
    let n = 0;
    this.longBudget = 8;
    for (const r of rows) {
      if (!cleanSettings(r.value).on) continue;
      try { await this.nextPlan(String(r.tenantId)); const x = await this.planTenant(String(r.tenantId), now); n += x.written; } catch (e) { this.log.warn(`site-articles sweep failed for one salon: ${String(e).slice(0, 120)}`); }
    }
    return n;
  }
}
