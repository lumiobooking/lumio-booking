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
import { type Facts, answerOk } from './ai-answers';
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
    };
  }

  async view(user: AuthenticatedUser, weekRaw?: string) {
    const tenantId = this.scope(user);
    const [settings, tz, site] = await Promise.all([this.settingsOf(tenantId), this.tzOf(tenantId), this.siteOf(tenantId)]);
    if (settings.on) await this.planTenant(tenantId, new Date()).catch((e) => this.log.warn(`plan on view: ${String(e).slice(0, 120)}`));
    const today = dayKeyTz(new Date(), tz);
    const monday = /^\d{4}-\d{2}-\d{2}$/.test(String(weekRaw)) ? mondayOf(String(weekRaw), addDaysToKey) : mondayOf(today, addDaysToKey);
    const from = wallTimeToUtcTz(monday, '00:00', tz), to = wallTimeToUtcTz(addDaysToKey(monday, 7), '00:00', tz);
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
  async planTenant(tenantId: string, now: Date): Promise<{ planned: number; written: number }> {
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
    const facts = await this.answers.factsOf(tenantId);
    const recent = kept.map((r) => String(r.topic));
    let planned = 0;
    for (const s of want) {
      if (taken.has(s.day)) continue;
      const topic = pickTopic(facts.services, recent);
      if (!topic) break;
      const r: Row = await this.db.siteArticle.create({ data: { tenantId, status: 'planned', topic, lang: settings.lang, scheduledAt: s.at } });
      kept.push(r); recent.push(topic); taken.add(s.day); planned++;
    }
    let written = 0;
    for (const r of kept.filter((x) => x.status === 'planned' && new Date(x.scheduledAt).getTime() - now.getTime() <= WRITE_AHEAD_HOURS * 3_600_000)) {
      if (await this.write(tenantId, r, facts, settings)) written++;
    }
    return { planned, written };
  }

  /** Fill one planned slot with an article. False when the salon's facts are too thin to write one honestly. */
  private async write(tenantId: string, r: Row, facts: Facts, settings: ArticleSettings): Promise<boolean> {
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

  async get(user: AuthenticatedUser, id: string) {
    const { tenantId, row } = await this.mine(user, id);
    const facts = await this.answers.factsOf(tenantId);
    const a = this.toArticle(row);
    const written = row.status !== 'planned';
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
    const [settings, tz, facts] = await Promise.all([this.settingsOf(tenantId), this.tzOf(tenantId), this.answers.factsOf(tenantId)]);
    const now = new Date();
    const open: Row[] = await this.db.siteArticle.findMany({ where: { tenantId, status: { in: LIVE }, scheduledAt: { gt: now } }, orderBy: { scheduledAt: 'asc' }, take: 60 });
    let row: Row | undefined = open.find((r) => r.status === 'planned');
    const asked = String(body?.topic ?? '').trim();
    const topic = facts.services.find((s) => s.name.toLowerCase() === asked.toLowerCase())?.name ?? row?.topic ?? pickTopic(facts.services, open.map((r) => String(r.topic)));
    if (!topic) throw new BadRequestException('Tiệm chưa có dịch vụ nào trong Lumio để viết bài.');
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
    const facts = await this.answers.factsOf(tenantId);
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
    const facts = await this.answers.factsOf(tenantId);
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
    if (!['draft', 'approved', 'failed'].includes(row.status)) throw new BadRequestException('Bài này không viết lại được nữa.');
    const [facts, settings] = await Promise.all([this.answers.factsOf(tenantId), this.settingsOf(tenantId)]);
    await this.db.siteArticle.updateMany({ where: { id: row.id, tenantId }, data: { status: 'planned', approvedAt: null, approvedBy: null } });
    const ok = await this.write(tenantId, { ...row, status: 'planned' }, facts, { ...settings, auto: false });
    if (!ok) { await this.db.siteArticle.updateMany({ where: { id: row.id, tenantId, status: 'planned' }, data: { status: 'draft' } }); throw new BadRequestException('Chưa viết lại được, bài cũ vẫn giữ nguyên.'); }
    return this.get(user, id);
  }

  /** Approve; `now` also brings its time forward so the site picks it up on its next call. */
  async approve(user: AuthenticatedUser, id: string, now = false) {
    const { tenantId, row } = await this.mine(user, id);
    this.ownerOnly(user);
    if (!['draft', 'approved', 'failed'].includes(row.status)) throw new BadRequestException(row.status === 'planned' ? 'Bài này chưa viết xong.' : 'Bài này đã đăng rồi.');
    const facts = await this.answers.factsOf(tenantId);
    if (!articleOk(this.toArticle(row), facts)) throw new BadRequestException('Thông tin của tiệm đã đổi (giá, link hoặc số điện thoại) nên bài không còn khớp. Bấm "Viết lại" rồi duyệt.');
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
    const value = { siteUrl, version: String(body?.version ?? '').replace(/[^0-9.]/g, '').slice(0, 12) || null, seenAt: new Date().toISOString() } as never;
    await this.db.setting.upsert({ where: { tenantId_key: { tenantId, key: SITE_STATE_KEY } }, update: { value }, create: { tenantId, key: SITE_STATE_KEY, value } });
    return { ok: true };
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
    const facts = await this.answers.factsOf(tenantId);
    const out: Row[] = [];
    for (const r of rows) {
      const a = this.toArticle(r);
      // The facts moved under an approved article (a price changed): it goes back to the owner instead of going out wrong.
      if (!articleOk(a, facts)) { await this.db.siteArticle.updateMany({ where: { id: r.id, tenantId, status: 'approved' }, data: { status: 'draft', approvedAt: null, approvedBy: null, lastError: 'Thông tin của tiệm đã đổi sau khi duyệt. Bấm "Viết lại" rồi duyệt lại.' } }); continue; }
      out.push({
        id: r.id, title: a.title, slug: a.slug, excerpt: a.metaDescription, html: renderHtml(a, facts, r.lang === 'vi' ? 'vi' : 'en'), lang: r.lang,
        images: a.content.images.slice(0, 3), faq: a.content.qa.filter((x) => answerOk(x.q, x.a, facts)),
      });
    }
    return { articles: out };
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
  async sweep(now = new Date()): Promise<number> {
    const rows: Row[] = await this.db.setting.findMany({ where: { key: SITE_ARTICLES_KEY }, select: { tenantId: true, value: true }, take: 2000 }).catch(() => []);
    let n = 0;
    for (const r of rows) {
      if (!cleanSettings(r.value).on) continue;
      try { const x = await this.planTenant(String(r.tenantId), now); n += x.written; } catch (e) { this.log.warn(`site-articles sweep failed for one salon: ${String(e).slice(0, 120)}`); }
    }
    return n;
  }
}
