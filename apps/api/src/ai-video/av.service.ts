import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { sizeOf, type InFile } from '../uploads/upload-spool';
import { StaffRole, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { UploadsService } from '../uploads/uploads.service';
import { AuthenticatedUser, resolveTenantScope } from '../common/tenant/tenant-context';
import { conceptText, runConcept, runDirector, runDirectorPatch, REVIEW_REQUEST, type DirectorInput, type DirectorResult, type LlmJson } from './core/director';
import { applyTweak, materialize, scriptToPlan, type MaterializeCtx, type ScriptTweak } from './core/materialize';
import { AV_ASPECTS, AV_STATUSES, parseEditScript, type AvAspect, type AvStatus, type EditScript } from './core/script';
import { levelOfMode } from './core/clean';
import { claudeCost } from './core/pricing';
import type { TWord } from './core/analyze';
import { analysisPrompt, FOOTAGE_ANALYSIS_JSON_SCHEMA, footageAnalysisSchema, VISION_SYSTEM, type FootageAnalysis } from './core/vision';
import { avSettings, checkStt, ClaudeAuthError, ClaudeBusyError, claudeConfigured, makeClaudeLlm, startStt, sttConfigured, STT_USD_PER_HOUR } from './av.providers';
import { AV_TEMPLATES, templateOf } from './av.templates';
import { fileHref, signFile } from './av.files';
import { synthVoice, VOICE_MAX_CHARS, VOICE_NAMES, VOICES, voiceConfigured, voiceProvider } from './av.voice';
import { buildTimeline } from './core/timeline';
import { INDUSTRY_KEY, resolveIndustry } from '../common/industry';
import { STOCK_NOTE, STOCK_PREFIX, STOCK_SETTING_KEY, downloadStock, isStockName, resolvePick, searchPicker, searchStock, stockIdOf, stockLabel, stockSource, stockNeeded, stockQueries } from './av.stock';
import { BRAIN_KEY, brainKnobs, brainPrompt, imageAsBase64, learnFromFrames, linkPreview, sampleLinkOk, patchBrain, readBrain, reflect, signatureFor, standingNote, type AvBrain, type BrainPatch, HINT_TITLE } from './av.brain';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = any;

export type AvBrand = { name: string; primary: string; secondary: string; font: string; logoRef: string | null; phone: string; address: string; cta: string; aspect?: AvAspect };
const EMPTY_BRAND: AvBrand = { name: '', primary: '#1E77D8', secondary: '#FDE047', font: 'Be Vietnam Pro', logoRef: null, phone: '', address: '', cta: '' };

const DAY = 86_400_000;
const DIRECTOR_TIMEOUT_MS = 200_000;
const RETRY_WINDOW_MS = 40_000;
const EDITABLE: ReadonlyArray<AvStatus> = ['ready', 'in_review', 'approved', 'done'];
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const HEX = /^#[0-9a-f]{6}$/i;
const MEDIA_MIME: Record<string, string> = { mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/x-m4v', webm: 'video/webm', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

export type Outcome = { ok: true } | { ok: false; error: string };

/**
 * AI Video (rt339) — Ngọc's video desk, ported from Lumio AI Audit Automation.
 *
 * The flow is the agency tool's, unchanged in spirit:
 *   footage → AssemblyAI word timings → Claude (concept, then edit plan)
 *   → a checked EditScript, saved as version 1 → chat edits = new versions
 *   → the browser plays and encodes the MP4 → the MP4 goes to the owner's
 *   approval tray (ai_tasks kind 'media') → approved → media library.
 *
 * Multi-tenant: every row carries tenantId, every read and write below is
 * fenced by the caller's tenant (from the token, never from the request),
 * and the background tick re-reads the tenant from the project row itself.
 * Footage goes to the salon's own folder on its media host; the player reads
 * it back through signed, expiring, single-file tokens (av.files.ts).
 */
@Injectable()
export class AiVideoService {
  private readonly log = new Logger('AiVideo');

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly uploads: UploadsService,
  ) {}

  private get db(): Row { return this.prisma as Row; }

  /** Tenant from the token; owner, manager or Lumio support (salon-scoped session). */
  scope(user: AuthenticatedUser): string {
    const tenantId = resolveTenantScope(user);
    if (!tenantId) throw new NotFoundException('No tenant context');
    if (user.role === UserRole.STAFF && user.staffRole !== StaffRole.MANAGER) {
      throw new ForbiddenException('Only the owner or a manager can use the video desk');
    }
    return tenantId;
  }

  private async project(tenantId: string, id: string): Promise<Row> {
    if (!/^[0-9a-f-]{36}$/i.test(String(id ?? ''))) throw new NotFoundException('Không tìm thấy video.');
    const p: Row = await this.db.avProject.findFirst({ where: { id, tenantId } });
    if (!p) throw new NotFoundException('Không tìm thấy video.');
    return p;
  }

  // ---------------------------------------------------------------- brand

  private async brandOf(tenantId: string, cta: string, aspect?: AvAspect): Promise<AvBrand> {
    const t: Row = await this.db.tenant.findUnique({ where: { id: tenantId }, select: { name: true, contactPhone: true, city: true, region: true, branding: true } }).catch(() => null);
    const b = (t?.branding ?? {}) as { logoUrl?: unknown; accentColor?: unknown };
    const accent = typeof b.accentColor === 'string' && HEX.test(b.accentColor) ? b.accentColor : EMPTY_BRAND.primary;
    return {
      ...EMPTY_BRAND,
      name: String(t?.name ?? '').slice(0, 120),
      primary: accent,
      logoRef: typeof b.logoUrl === 'string' && /^https:\/\//.test(b.logoUrl) ? b.logoUrl : null,
      phone: String(t?.contactPhone ?? '').slice(0, 40),
      address: [t?.city, t?.region].filter(Boolean).join(', ').slice(0, 200),
      cta: cta.slice(0, 120),
      ...(aspect && aspect !== '9:16' ? { aspect } : {}),
    };
  }

  private brandFrom(v: unknown): AvBrand {
    const b = (v && typeof v === 'object' ? v : {}) as Partial<AvBrand>;
    return {
      name: typeof b.name === 'string' ? b.name : '',
      primary: typeof b.primary === 'string' && HEX.test(b.primary) ? b.primary : EMPTY_BRAND.primary,
      secondary: typeof b.secondary === 'string' && HEX.test(b.secondary) ? b.secondary : EMPTY_BRAND.secondary,
      font: typeof b.font === 'string' && b.font ? b.font : EMPTY_BRAND.font,
      logoRef: typeof b.logoRef === 'string' && b.logoRef ? b.logoRef : null,
      phone: typeof b.phone === 'string' ? b.phone : '',
      address: typeof b.address === 'string' ? b.address : '',
      cta: typeof b.cta === 'string' ? b.cta : '',
      ...(b.aspect === '16:9' || b.aspect === '1:1' ? { aspect: b.aspect } : {}),
    };
  }

  /** What the AI knows about the salon, for words and the call to action. Never contact details beyond the public phone. */
  private async salonProfile(tenantId: string): Promise<string> {
    const t: Row = await this.db.tenant.findUnique({ where: { id: tenantId }, select: { name: true, businessType: true, city: true, region: true } }).catch(() => null);
    const services: Row[] = await this.db.service.findMany({ where: { tenantId, isActive: true }, select: { name: true }, take: 25 }).catch(() => []);
    const rows: Array<[string, string]> = [
      ['Tiệm', String(t?.name ?? '')],
      ['Ngành', t?.businessType === 'RESTAURANT' ? 'nhà hàng' : 'tiệm làm đẹp (nail / spa)'],
      ['Khu vực', [t?.city, t?.region].filter(Boolean).join(', ')],
      ['Dịch vụ / món (viết đúng tên)', services.map((s) => s.name).filter(Boolean).join(', ').slice(0, 600)],
    ];
    return rows.filter(([, v]) => v.trim()).map(([k, v]) => `- ${k}: ${v}`).join('\n');
  }

  // ---------------------------------------------------------------- memory (rt340)

  async getBrain(tenantId: string): Promise<AvBrain> {
    const row: Row = await this.db.setting.findFirst({ where: { tenantId, key: BRAIN_KEY } }).catch(() => null);
    const b = readBrain(row?.value);
    return b.signature ? b : { ...b, signature: signatureFor(tenantId) };
  }

  private async saveBrain(tenantId: string, patch: BrainPatch): Promise<AvBrain> {
    const next = patchBrain(await this.getBrain(tenantId), patch);
    await this.db.setting.upsert({ where: { tenantId_key: { tenantId, key: BRAIN_KEY } }, create: { tenantId, key: BRAIN_KEY, value: next as object }, update: { value: next as object } });
    return next;
  }

  async brain(user: AuthenticatedUser) {
    const tenantId = this.scope(user);
    return { brain: await this.getBrain(tenantId), canEdit: user.role === UserRole.SALON_ADMIN };
  }

  async editBrain(user: AuthenticatedUser, body: Record<string, unknown>) {
    const tenantId = this.scope(user);
    if (user.role !== UserRole.SALON_ADMIN) throw new ForbiddenException('Only the owner can change what Ngọc remembers');
    const list = (v: unknown) => (Array.isArray(v) ? v.map(String) : undefined);
    const patch: BrainPatch = {
      ...(list(body?.terms) ? { terms: list(body.terms) } : {}),
      ...(list(body?.notes) ? { notes: list(body.notes) } : {}),
      ...(list(body?.learned) ? { learned: list(body.learned) } : {}),
      ...(typeof body?.signature === 'string' ? { signature: body.signature } : {}),
      ...(typeof body?.removeSampleId === 'string' ? { removeSampleId: body.removeSampleId } : {}),
    };
    const b = await this.saveBrain(tenantId, patch);
    await this.audit.log({ tenantId, userId: user.userId, action: 'ai_video.memory_changed', resourceType: 'setting', resourceId: BRAIN_KEY, metadata: { keys: Object.keys(patch), support: !!user.supportSession } });
    return { brain: b, canEdit: true };
  }

  /**
   * Learn a style for THIS salon (kept in its own brain row, never shared):
   * - a sample video: the browser sends ~12 frames;
   * - rt518 sample pictures (designed posts, covers): 1–6 images, `kind: 'photo'`;
   * - rt518 a link (TikTok, YouTube, Instagram, Facebook, Pinterest…): the
   *   server reads its cover picture and title.
   * The recipe steers the AI video editor; its knobs steer the automatic posts.
   */
  async learnSample(user: AuthenticatedUser, body: Record<string, unknown>) {
    const tenantId = this.scope(user);
    if (user.role !== UserRole.SALON_ADMIN) throw new ForbiddenException('Only the owner can teach Ngọc a style');
    const kind: 'video' | 'photo' | 'link' | 'text' = body?.kind === 'text' ? 'text' : body?.kind === 'photo' ? 'photo' : typeof body?.link === 'string' && body.link.trim() ? 'link' : 'video';
    // rt688: a hint given while asking for a design again — words, pictures, or both — is learned the same way
    const hint = body?.hint === true;
    const note = String(body?.note ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
    let title = String(body?.title ?? '').slice(0, 120);
    let frames: Array<string | { data: string; type: string }> = [];
    let source: string | undefined;
    if (kind === 'link') {
      const u = sampleLinkOk(String(body.link));
      if (!u) throw new BadRequestException('Link chưa hỗ trợ — dán link TikTok, YouTube, Instagram, Facebook hoặc Pinterest (https).');
      const pv = await linkPreview(u);
      const img = pv.image ? await imageAsBase64(pv.image) : null;
      if (!img) throw new BadRequestException('Không đọc được ảnh bìa của link này (trang có thể chặn). Tải video/ảnh về máy rồi gửi file.');
      frames = [img];
      source = u.toString();
      if (!title) title = pv.title || u.hostname.replace(/^www\./, '');
    } else if (kind === 'text') {
      if (note.length < 8) throw new BadRequestException('Gợi ý quá ngắn — ghi rõ muốn thiết kế thế nào (ít nhất vài chữ).');
    } else {
      frames = (Array.isArray(body?.frames) ? body.frames : []).map(String).filter((x) => /^[A-Za-z0-9+/=]{100,}$/.test(x) && x.length < 500_000).slice(0, kind === 'photo' ? 6 : 24);
      if (kind === 'video' && frames.length < 4) throw new BadRequestException('Không đọc được đủ khung hình từ video mẫu — thử file MP4 khác.');
      if (kind === 'photo' && frames.length < 1) throw new BadRequestException('Chưa có ảnh mẫu nào đọc được.');
    }
    await this.assertBudget(tenantId, user);
    const cur = await this.getBrain(tenantId);
    // a full memory: a new hint takes the place of the OLDEST HINT (never of a sample someone taught on purpose)
    const oldHint = hint && cur.samples.length >= 8 ? [...cur.samples].reverse().find((x) => x.title.startsWith(HINT_TITLE)) ?? null : null;
    if (cur.samples.length >= 8 && !oldHint) throw new BadRequestException('Bộ nhớ phong cách của tiệm đã đủ 8 mẫu — vào AI video › Ghi nhớ xoá bớt một mẫu cũ trước.');
    if (hint) title = `${HINT_TITLE} · ${new Date().toISOString().slice(0, 10)}${note ? ` · ${note.slice(0, 60)}` : ''}`.slice(0, 120);
    const r = await learnFromFrames(avSettings().model, title, note, frames, fetch, process.env, { kind, source });
    if (oldHint) await this.saveBrain(tenantId, { removeSampleId: oldHint.id });
    await this.logClaude(tenantId, null, r, user.userId, 'learn-sample');
    const b = await this.saveBrain(tenantId, { addSample: r.sample });
    await this.audit.log({ tenantId, userId: user.userId, action: 'ai_video.sample_learned', resourceType: 'setting', resourceId: BRAIN_KEY, metadata: { title: r.sample.title, kind, hint, support: !!user.supportSession } });
    return { brain: b, canEdit: true, learned: { recipe: r.sample.recipe, knobs: r.sample.knobs ?? {} } };
  }

  /**
   * After the owner approves a video: Ngọc reads back the edit requests and
   * writes down what holds for next time. Runs from the scheduler; a failure
   * only means nothing new is remembered.
   */
  async learnFromApproved(limit = 2): Promise<number> {
    const rows: Row[] = await this.db.avProject.findMany({ where: { status: 'done', learnedAt: null }, select: { id: true, tenantId: true, currentVersion: true }, orderBy: { updatedAt: 'asc' }, take: limit }).catch(() => []);
    for (const r of rows) {
      const tenantId: string = r.tenantId;
      await this.db.avProject.updateMany({ where: { id: r.id, tenantId }, data: { learnedAt: new Date() } }).catch(() => undefined);
      try {
        const chat: Row[] = await this.db.avChat.findMany({ where: { tenantId, projectId: r.id, role: 'user' }, orderBy: { createdAt: 'asc' }, take: 40, select: { content: true } });
        const script = await this.script(tenantId, r.id, r.currentVersion);
        if (!script || !chat.length) continue;
        const styles = Array.from(new Set((script.callouts ?? []).map((c) => `${c.style}/${c.position}`))).join(', ');
        const summary = `phụ đề ${script.captions.enabled ? `${script.captions.style.preset} ở ${script.captions.style.position}${script.captions.style.uppercase ? ', viết hoa' : ''}` : 'tắt'}; ${(script.callouts ?? []).length} cụm từ khoá (${styles || 'không'}); ${script.scenes.filter((x) => (x.zoom ?? 1) > 1).length}/${script.scenes.length} cảnh phóng gần; chuyển cảnh: ${script.scenes.map((x) => x.transition ?? 'none').join(',')}; ${script.audio.sfx.length} hiệu ứng âm thanh; nhạc ${script.audio.music ? 'có' : 'không'}; màn kêu gọi ${script.cta.enabled ? `"${script.cta.headline}"` : 'tắt'}.`;
        const out = await reflect(avSettings().model, await this.getBrain(tenantId), chat.map((m) => m.content), summary);
        if (!out) continue;
        await this.logClaude(tenantId, r.id, out, null, 'reflect');
        if (out.added.length) await this.saveBrain(tenantId, { addLearned: out.added });
      } catch (e) {
        this.log.warn(`learn ${r.id}: ${msg(e).slice(0, 200)}`);
      }
    }
    return rows.length;
  }

  // ---------------------------------------------------------------- music & sound library (rt340)

  /** What this salon may use: its own tracks, plus Lumio's shared library. */
  private async usableLibrary(tenantId: string): Promise<Row[]> {
    return this.db.avLibrary.findMany({ where: { active: true, kind: { in: ['music', 'sfx'] }, OR: [{ tenantId }, { tenantId: null }] }, orderBy: { createdAt: 'desc' }, take: 300 }).catch(() => []);
  }

  private libItem(tenantId: string, a: Row) {
    return { id: a.id, kind: a.kind, title: a.title, moods: a.moods ?? [], industries: a.industries ?? [], durationMs: a.durationMs, licenseSource: a.licenseSource, licenseType: a.licenseType, shared: a.tenantId === null, active: a.active, url: this.href(tenantId, a.url) };
  }

  async library(user: AuthenticatedUser) {
    const tenantId = this.scope(user);
    const rows: Row[] = await this.db.avLibrary.findMany({ where: { kind: { in: ['music', 'sfx'] }, OR: [{ tenantId }, { tenantId: null, active: true }] }, orderBy: { createdAt: 'desc' }, take: 300 }).catch(() => []);
    return { canEdit: user.role === UserRole.SALON_ADMIN, canShare: !!user.supportSession, items: rows.map((a) => this.libItem(tenantId, a)) };
  }

  /**
   * A track the salon (or Lumio) has the right to use. The licence source is
   * required and kept with the row. `shared` writes to Lumio's library for
   * every salon — only a Lumio support session may do that.
   */
  async addLibrary(user: AuthenticatedUser, file: { buffer: Buffer; mimetype?: string; originalname?: string } | undefined, body: Record<string, unknown>) {
    const tenantId = this.scope(user);
    if (user.role !== UserRole.SALON_ADMIN) throw new ForbiddenException('Only the owner can add music');
    const kind = body?.kind === 'sfx' ? 'sfx' : 'music';
    const title = String(body?.title ?? '').trim().slice(0, 120);
    const licenseSource = String(body?.licenseSource ?? '').trim().slice(0, 120);
    if (!title) throw new BadRequestException('Nhập tên bài nhạc.');
    if (!licenseSource) throw new BadRequestException('Ghi nguồn bản quyền (vd: Epidemic Sound, tự sản xuất, nhạc miễn phí bản quyền).');
    if (String(body?.rights) !== 'true') throw new BadRequestException('Xác nhận tiệm có quyền dùng bài nhạc này trong video quảng cáo.');
    const shared = String(body?.shared) === 'true';
    if (shared && !user.supportSession) throw new ForbiddenException('Only the Lumio team can add to the shared library');
    if (!file?.buffer?.length) throw new BadRequestException('Chưa chọn được file.');
    const up = await this.uploads.uploadAudio(tenantId, file);
    const tags = (v: unknown) => String(v ?? '').split(',').map((x) => x.trim().slice(0, 30)).filter(Boolean).slice(0, 12);
    const row: Row = await this.db.avLibrary.create({
      data: {
        tenantId: shared ? null : tenantId, kind, title, url: up.url, mime: String(file.mimetype ?? '').slice(0, 60), sizeBytes: file.buffer.length,
        durationMs: Math.min(3_600_000, Math.max(0, Math.round(Number(body?.durationMs) || 0))), moods: tags(body?.moods), industries: tags(body?.industries),
        licenseSource, licenseType: String(body?.licenseType ?? '').slice(0, 160), licenseUrl: String(body?.licenseUrl ?? '').slice(0, 500), uploadedBy: user.userId,
      },
    });
    await this.audit.log({ tenantId, userId: user.userId, action: 'ai_video.library_added', resourceType: 'av_library', resourceId: row.id, metadata: { kind, title, licenseSource, shared } });
    return this.libItem(tenantId, row);
  }

  /** Turn off, rename or delete a track. A salon only touches its own rows; Lumio's shared rows only from a support session. */
  private libraryWhere(user: AuthenticatedUser, tenantId: string, id: string) {
    return user.supportSession ? { id, OR: [{ tenantId }, { tenantId: null }] } : { id, tenantId };
  }

  async editLibrary(user: AuthenticatedUser, id: string, body: Record<string, unknown>) {
    const tenantId = this.scope(user);
    if (user.role !== UserRole.SALON_ADMIN) throw new ForbiddenException('Only the owner can change the music library');
    const data: Record<string, unknown> = {};
    if (typeof body?.active === 'boolean') data.active = body.active;
    if (typeof body?.title === 'string' && body.title.trim()) data.title = body.title.trim().slice(0, 120);
    const r: Row = await this.db.avLibrary.updateMany({ where: this.libraryWhere(user, tenantId, String(id ?? '')), data });
    if (!r.count) throw new NotFoundException('Không tìm thấy bài nhạc.');
    return { ok: true };
  }

  async removeLibrary(user: AuthenticatedUser, id: string) {
    const tenantId = this.scope(user);
    if (user.role !== UserRole.SALON_ADMIN) throw new ForbiddenException('Only the owner can change the music library');
    const r: Row = await this.db.avLibrary.deleteMany({ where: this.libraryWhere(user, tenantId, String(id ?? '')) });
    if (!r.count) throw new NotFoundException('Không tìm thấy bài nhạc.');
    await this.audit.log({ tenantId, userId: user.userId, action: 'ai_video.library_removed', resourceType: 'av_library', resourceId: String(id) });
    return { ok: true };
  }

  // ---------------------------------------------------------------- AI voice-over (rt342)

  voices(user: AuthenticatedUser) {
    this.scope(user);
    return { ready: voiceConfigured(), provider: voiceProvider(), maxChars: VOICE_MAX_CHARS, voices: VOICES.map(([id, label]) => ({ id, label })) };
  }

  /** The owner's words, read by an AI voice, saved as an audio-only file of this video. */
  async addVoice(user: AuthenticatedUser, id: string, body: Record<string, unknown>) {
    const tenantId = this.scope(user);
    const p = await this.project(tenantId, id);
    if (p.status !== 'draft' && p.status !== 'failed') throw new BadRequestException('Video đã dựng — tạo video mới nếu muốn dùng giọng đọc khác.');
    const text = String(body?.text ?? '').trim();
    if (text.length < 20) throw new BadRequestException('Lời đọc quá ngắn (ít nhất 20 ký tự).');
    if (text.length > VOICE_MAX_CHARS) throw new BadRequestException(`Lời đọc tối đa ${VOICE_MAX_CHARS} ký tự.`);
    const voice = VOICE_NAMES.includes(String(body?.voice)) ? String(body.voice) : VOICE_NAMES[0];
    const style = String(body?.style ?? '').trim().slice(0, 200);
    const count: number = await this.db.avFootage.count({ where: { tenantId, projectId: p.id, status: 'ready' } });
    if (count >= 20) throw new BadRequestException('Tối đa 20 file cho 1 video.');
    await this.assertBudget(tenantId, user);
    const out = await synthVoice({ text, voice, style });
    // ~25 audio tokens a second at $10 / 1M, plus the text in
    await this.addUsage(tenantId, { projectId: p.id, kind: 'claude', quantity: Math.round(out.durationMs / 1000), unit: 'seconds', costUsd: (out.durationMs / 1000) * 25 * (10 / 1e6) + (text.length / 4) * (0.5 / 1e6), meta: { what: 'tts', voice, provider: out.provider, estimated: true }, createdBy: user.userId });
    const up = await this.uploads.uploadAudio(tenantId, { buffer: out.wav, mimetype: 'audio/wav', originalname: 'voice.wav' });
    const f: Row = await this.db.avFootage.create({
      data: { tenantId, projectId: p.id, idx: count, fileName: `Giọng đọc AI — ${voice}.wav`, url: up.url, mime: 'audio/wav', sizeBytes: out.wav.length, durationMs: out.durationMs, width: 0, height: 0, uploadedBy: user.userId },
    });
    await this.audit.log({ tenantId, userId: user.userId, action: 'ai_video.voice_added', resourceType: 'av_project', resourceId: p.id, metadata: { voice, seconds: Math.round(out.durationMs / 1000), provider: out.provider } });
    return this.footageDto(tenantId, f);
  }

  // ---------------------------------------------------------------- ideas (rt342)

  /** 4–5 ready-to-make video ideas for this salon: its profile, memory, recent videos, photos on file and the season. */
  async ideas(user: AuthenticatedUser) {
    const tenantId = this.scope(user);
    if (!claudeConfigured()) throw new BadRequestException('Máy chủ chưa có khoá AI — báo Lumio.');
    await this.assertBudget(tenantId, user);
    const [profile, brain, recent, media, info] = await Promise.all([
      this.salonProfile(tenantId),
      this.getBrain(tenantId),
      this.db.avProject.findMany({ where: { tenantId }, orderBy: { createdAt: 'desc' }, take: 12, select: { title: true, brief: true } }).catch(() => []) as Promise<Row[]>,
      this.db.mediaLibraryItem.findMany({ where: { tenantId, status: 'ready' }, orderBy: { createdAt: 'desc' }, take: 40, select: { title: true, kind: true } }).catch(() => []) as Promise<Row[]>,
      this.db.tenant.findUnique({ where: { id: tenantId }, select: { market: true } }).catch(() => null) as Promise<Row>,
    ]);
    const user0 = [
      `HÔM NAY: ${new Date().toISOString().slice(0, 10)} · THỊ TRƯỜNG: ${info?.market === 'VN' ? 'Việt Nam' : info?.market === 'CA' ? 'Canada' : 'Mỹ'}`,
      `HỒ SƠ TIỆM:\n${profile}`,
      brainPrompt(brain),
      `KHO ẢNH / VIDEO CỦA TIỆM (${media.length}):\n${media.map((m) => `- ${m.kind}: ${m.title || '(không tên)'}`).join('\n') || '(trống — gợi ý cần quay gì)'}`,
      `VIDEO ĐÃ LÀM GẦN ĐÂY:\n${recent.map((x) => `- ${x.title}${x.brief ? `: ${String(x.brief).slice(0, 120)}` : ''}`).join('\n') || '(chưa có)'}`,
      `BỘ MẪU CÓ SẴN:\n${AV_TEMPLATES.map((t) => `- ${t.name}`).join('\n')}`,
      'Hãy đề xuất ý tưởng (JSON).',
    ].filter(Boolean).join('\n\n');
    const r = await makeClaudeLlm(avSettings().fastModel, 90_000)({ system: IDEAS_SYSTEM, user: user0, schema: IDEAS_SCHEMA });
    await this.logClaude(tenantId, null, r, user.userId, 'ideas');
    const raw = (r.json as { ideas?: Array<Record<string, unknown>> })?.ideas ?? [];
    const norm = (s: string) => s.toLowerCase().normalize('NFC').trim();
    return {
      ideas: raw.slice(0, 6).map((x) => {
        const tplName = String(x.template ?? '');
        const tpl = AV_TEMPLATES.find((t) => norm(t.name) === norm(tplName)) ?? AV_TEMPLATES.find((t) => norm(tplName).includes(norm(t.name).slice(0, 12))) ?? AV_TEMPLATES[0];
        return {
          title: String(x.title ?? '').slice(0, 120),
          template: tpl.slug,
          templateName: tpl.name,
          hook: String(x.hook ?? '').slice(0, 200),
          brief: String(x.brief ?? '').slice(0, 2000),
          why: String(x.why ?? '').slice(0, 300),
          shoot: String(x.shoot ?? '').slice(0, 300),
        };
      }).filter((i) => i.title && i.brief),
    };
  }

  // ---------------------------------------------------------------- numbers after posting (rt342)

  /**
   * The owner types in how the posted video did. With three or more videos
   * measured, Ngọc compares how they were cut against how they did and writes
   * the lessons into this salon's memory.
   */
  async setStats(user: AuthenticatedUser, id: string, body: Record<string, unknown>) {
    const tenantId = this.scope(user);
    const p = await this.project(tenantId, id);
    const n = (v: unknown, hi = 1e10) => Math.min(hi, Math.max(0, Math.round(Number(v) || 0)));
    const stats = {
      platform: String(body?.platform ?? '').trim().slice(0, 30),
      url: /^https:\/\//.test(String(body?.url ?? '')) ? String(body.url).slice(0, 500) : '',
      views: n(body?.views), watchPct: n(body?.watchPct, 100), likes: n(body?.likes), shares: n(body?.shares), comments: n(body?.comments),
      updatedAt: new Date().toISOString(),
    };
    await this.db.avProject.updateMany({ where: { id: p.id, tenantId }, data: { stats } });
    await this.audit.log({ tenantId, userId: user.userId, action: 'ai_video.stats_saved', resourceType: 'av_project', resourceId: p.id, metadata: { platform: stats.platform, views: stats.views } });
    const lessons = await this.learnFromStats(tenantId, p.id).catch(() => [] as string[]);
    return { ok: true, stats, lessons };
  }

  private async learnFromStats(tenantId: string, projectId: string): Promise<string[]> {
    if (!claudeConfigured()) return [];
    const list: Row[] = ((await this.db.avProject.findMany({ where: { tenantId, currentVersion: { gt: 0 } }, orderBy: { updatedAt: 'desc' }, take: 60 }).catch(() => [])) as Row[]).filter((x) => x.stats && typeof x.stats === 'object').slice(0, 20);
    if (list.length < 3) return [];
    const rows: string[] = [];
    for (const x of list) {
      const st = x.stats as Record<string, number | string> | null;
      const s = await this.script(tenantId, x.id, x.currentVersion).catch(() => null);
      if (!s || !st) continue;
      const tl = buildTimeline(s);
      const first = (s.callouts ?? [])[0];
      rows.push([
        `• "${x.title}" — ${Math.round(tl.totalMs / 1000)}s · ${s.meta.montage ? 'ghép cảnh' : 'người nói'} · ${s.scenes.length} cảnh`,
        `mở đầu: ${s.overlays.hook?.text || (first ? `${first.style} "${first.main}"` : '—')}`,
        `${(s.callouts ?? []).length} chữ nổi bật · ${s.scenes.filter((sc) => sc.transition).length} chuyển cảnh · ${s.audio.sfx.length} SFX · màu ${s.look?.preset ?? 'gốc'} · phụ đề ${s.captions.enabled ? s.captions.style.preset : 'tắt'} · nhạc ${s.audio.music ? 'có' : 'không'}`,
        `KẾT QUẢ (${st.platform || '?'}): ${st.views} lượt xem · xem hết ${st.watchPct}% · ${st.likes} thích · ${st.shares} chia sẻ · ${st.comments} bình luận`,
      ].join(' | '));
    }
    if (rows.length < 3) return [];
    const r = await makeClaudeLlm(avSettings().fastModel, 60_000)({ system: STATS_SYSTEM, user: `${rows.join('\n')}\n\nRút ra bài học (JSON).`, schema: STATS_SCHEMA });
    await this.logClaude(tenantId, projectId, r, null, 'learn-stats');
    const lessons = ((r.json as { lessons?: unknown[] })?.lessons ?? []).map((l) => `📈 ${String(l).trim()}`.slice(0, 180)).filter((l) => l.length > 6).slice(0, 5);
    if (lessons.length) await this.saveBrain(tenantId, { addLearned: lessons });
    return lessons;
  }

  // ---------------------------------------------------------------- usage / budget

  private async addUsage(tenantId: string, u: { projectId: string | null; kind: 'claude' | 'stt' | 'render'; quantity: number; unit: string; costUsd: number; meta?: Record<string, unknown>; createdBy?: string | null }) {
    await this.db.avUsage.create({ data: { tenantId, projectId: u.projectId, kind: u.kind, quantity: u.quantity, unit: u.unit, costUsd: u.costUsd, meta: (u.meta ?? {}) as object, createdBy: u.createdBy ?? null } }).catch(() => undefined);
  }

  private async logClaude(tenantId: string, projectId: string | null, r: { tokensIn: number; tokensOut: number; model: string; attempts?: number }, userId: string | null, what: string) {
    if (!r.tokensIn && !r.tokensOut) return;
    await this.addUsage(tenantId, { projectId, kind: 'claude', quantity: r.tokensIn + r.tokensOut, unit: 'tokens', costUsd: claudeCost(r.model, r.tokensIn, r.tokensOut), meta: { what, model: r.model, tokensIn: r.tokensIn, tokensOut: r.tokensOut, attempts: r.attempts ?? 1 }, createdBy: userId });
  }

  /** The salon's AI spend in the last 24 hours, against the cap. Lumio support is never blocked. */
  private async assertBudget(tenantId: string, user: AuthenticatedUser): Promise<void> {
    if (user.supportSession || user.role === UserRole.SUPER_ADMIN) return;
    const cap = avSettings().dailySalonBudgetUsd;
    if (!cap) return;
    const agg: Row = await this.db.avUsage.aggregate({ where: { tenantId, createdAt: { gte: new Date(Date.now() - DAY) } }, _sum: { costUsd: true } }).catch(() => null);
    const spent = Number(agg?._sum?.costUsd ?? 0);
    if (spent >= cap) throw new BadRequestException(`Hôm nay tiệm đã dùng hết hạn mức AI làm video ($${spent.toFixed(2)} / $${cap}). Thử lại sau 24 giờ.`);
  }

  // ---------------------------------------------------------------- list / create

  async list(user: AuthenticatedUser) {
    const tenantId = this.scope(user);
    const rows: Row[] = await this.db.avProject.findMany({ where: { tenantId }, orderBy: { updatedAt: 'desc' }, take: 100 });
    return {
      ready: { stt: sttConfigured(), claude: claudeConfigured() },
      templates: AV_TEMPLATES.map((t) => ({ id: t.slug, name: t.name, hint: t.stylePrompt.replace(/\s+/g, ' ').slice(0, 140) })),
      items: rows.map((p) => this.projectDto(p)),
    };
  }

  /** rt522: Vietnam → 'vi'; every other market (US, CA, AU…) → 'en'. */
  private async marketLanguage(tenantId: string): Promise<'vi' | 'en'> {
    const t: Row = await this.db.tenant.findUnique({ where: { id: tenantId }, select: { market: true } }).catch(() => null);
    return String(t?.market ?? '').toUpperCase() === 'VN' ? 'vi' : 'en';
  }

  async create(user: AuthenticatedUser, body: Record<string, unknown>) {
    const tenantId = this.scope(user);
    const title = String(body?.title ?? '').trim().slice(0, 200) || 'Video mới';
    const brief = String(body?.brief ?? '').trim().slice(0, 2000);
    const template = AV_TEMPLATES.some((t) => t.slug === body?.template) ? String(body.template) : AV_TEMPLATES[0].slug;
    const mode = ['talking_head', 'clean_tight', 'clean_normal'].includes(String(body?.mode)) ? String(body.mode) : 'talking_head';
    // rt522: the video speaks the salon's market unless the owner picked —
    // a US / CA / AU salon got Vietnamese subtitles because 'vi' was the default.
    const language = body?.language === 'en' || body?.language === 'vi' ? String(body.language) : await this.marketLanguage(tenantId);
    const targetSec = Math.min(180, Math.max(10, Math.round(Number(body?.targetSec) || 30)));
    const aspect = (AV_ASPECTS as readonly string[]).includes(String(body?.aspect)) ? (String(body.aspect) as AvAspect) : '9:16';
    const brand = await this.brandOf(tenantId, String(body?.cta ?? ''), aspect);
    const p: Row = await this.db.avProject.create({ data: { tenantId, title, brief, template, mode, language, targetSec, brand: brand as object, ownerUserId: user.userId } });
    await this.audit.log({ tenantId, userId: user.userId, action: 'ai_video.created', resourceType: 'av_project', resourceId: p.id, metadata: { template, mode, support: !!user.supportSession } });
    return this.projectDto(p);
  }

  async remove(user: AuthenticatedUser, id: string) {
    const tenantId = this.scope(user);
    if (user.role !== UserRole.SALON_ADMIN) throw new ForbiddenException('Only the owner can delete a video');
    const p = await this.project(tenantId, id);
    await this.db.avProject.deleteMany({ where: { id: p.id, tenantId } });
    await this.audit.log({ tenantId, userId: user.userId, action: 'ai_video.deleted', resourceType: 'av_project', resourceId: p.id, metadata: { title: p.title } });
    return { ok: true };
  }

  private projectDto(p: Row) {
    return {
      id: p.id,
      title: p.title,
      mode: p.mode,
      pmProjectId: null,
      clientName: '',
      templateId: p.template || null,
      ownerUserId: p.ownerUserId ?? null,
      assigneeUserId: null,
      status: ((AV_STATUSES as readonly string[]).includes(p.status) ? p.status : 'draft') as AvStatus,
      stage: p.stage ?? '',
      error: p.error ?? '',
      brief: p.brief ?? '',
      targetSec: Number(p.targetSec) || 30,
      language: p.language === 'en' ? 'en' : 'vi',
      brand: this.brandFrom(p.brand),
      currentVersion: Number(p.currentVersion) || 0,
      submittedBy: null,
      submittedAt: null,
      approvedBy: null,
      approvedAt: null,
      reviewNote: '',
      stats: p.stats ?? null,
      taskId: p.taskId ?? null,
      createdAt: new Date(p.createdAt).toISOString(),
      updatedAt: new Date(p.updatedAt).toISOString(),
    };
  }

  // ---------------------------------------------------------------- detail

  private href(tenantId: string, url: string | null | undefined): string | null {
    if (!url || !/^https:\/\//.test(url)) return null;
    try { return fileHref('', signFile(tenantId, url)); } catch { return null; }
  }

  private async script(tenantId: string, projectId: string, version: number): Promise<EditScript | null> {
    if (version <= 0) return null;
    const v: Row = await this.db.avVersion.findFirst({ where: { tenantId, projectId, version } });
    if (!v) return null;
    const r = parseEditScript(v.script);
    return r.ok ? r.script : null;
  }

  private steps(p: Row, footage: Row[]) {
    const ready = footage.filter((f) => f.status === 'ready');
    const sttDone = ready.length > 0 && ready.every((f) => f.sttStatus === 'done');
    const failed = p.status === 'failed';
    const processing = p.status === 'processing';
    const hasScript = p.currentVersion > 0;
    const stt = sttDone ? 'done' : failed && !hasScript ? 'error' : processing ? 'run' : 'wait';
    const plan = hasScript ? 'done' : failed && sttDone ? 'error' : processing && (sttDone || p.stage === 'planning') ? 'run' : 'wait';
    return [
      { key: 'upload', label: 'Tải footage', state: ready.length ? 'done' : 'wait', note: ready.length ? `${ready.length} file` : '' },
      { key: 'stt', label: 'Tách lời nói (mốc từng từ)', state: stt, note: ready.length ? `${ready.filter((f) => f.sttStatus === 'done').length}/${ready.length} file` : '' },
      { key: 'plan', label: 'AI cắt im lặng, nói vấp & lập kịch bản', state: plan, note: hasScript ? `phiên bản ${p.currentVersion}` : '' },
    ];
  }

  async detail(user: AuthenticatedUser, id: string) {
    const tenantId = this.scope(user);
    const p = await this.project(tenantId, id);
    const [footage, versions, chat, renders, usage] = await Promise.all([
      this.db.avFootage.findMany({ where: { tenantId, projectId: p.id, status: { not: 'deleted' } }, orderBy: { idx: 'asc' } }) as Promise<Row[]>,
      this.db.avVersion.findMany({ where: { tenantId, projectId: p.id }, orderBy: { version: 'desc' }, take: 60, select: { version: true, source: true, note: true, parentVersion: true, createdBy: true, createdAt: true } }) as Promise<Row[]>,
      this.db.avChat.findMany({ where: { tenantId, projectId: p.id }, orderBy: { createdAt: 'asc' }, take: 200 }) as Promise<Row[]>,
      this.db.avRender.findMany({ where: { tenantId, projectId: p.id }, orderBy: { createdAt: 'desc' }, take: 20 }) as Promise<Row[]>,
      this.db.avUsage.aggregate({ where: { tenantId, projectId: p.id }, _sum: { costUsd: true } }).catch(() => null) as Promise<Row>,
    ]);
    const script = await this.script(tenantId, p.id, p.currentVersion);
    const byFootage = new Map(footage.map((f) => [f.id, f] as const));
    const brand = this.brandFrom(p.brand);
    const sources: Record<string, string> = {};
    for (const s of script?.sources ?? []) {
      const u = this.href(tenantId, byFootage.get(s.footageId)?.url);
      if (u) sources[s.id] = u;
    }
    const logoRef = script?.overlays.logo?.ref ?? brand.logoRef;
    const lib = await this.usableLibrary(tenantId);
    const libById = new Map(lib.map((a) => [a.id, a] as const));
    const musicRow = script?.audio.music ? libById.get(script.audio.music.assetId) : undefined;
    const sfxUrls: Record<string, string> = {};
    for (const x of script?.audio.sfx ?? []) {
      const u = this.href(tenantId, libById.get(x.assetId)?.url);
      if (u) sfxUrls[x.assetId] = u;
    }
    const settings = avSettings();
    return {
      project: this.projectDto(p),
      users: [],
      templateName: templateOf(p.template).name,
      footage: footage.map((f) => this.footageDto(tenantId, f)),
      script,
      versions: versions.map((v) => ({ version: v.version, source: v.source, note: v.note, parentVersion: v.parentVersion ?? null, createdBy: v.createdBy ?? null, createdAt: new Date(v.createdAt).toISOString() })),
      chat: chat.map((m) => ({ id: m.id, role: m.role, content: m.content, versionBefore: m.versionBefore ?? null, versionAfter: m.versionAfter ?? null, status: m.status, error: m.error, createdBy: m.createdBy ?? null, createdAt: new Date(m.createdAt).toISOString() })),
      renders: renders.map((r) => ({ id: r.id, projectId: r.projectId, version: r.version, storagePath: '', sizeBytes: r.sizeBytes, durationMs: r.durationMs, renderer: 'browser', createdBy: r.createdBy ?? null, createdAt: new Date(r.createdAt).toISOString(), url: r.url })),
      assets: {
        sources,
        music: this.href(tenantId, musicRow?.url),
        sfx: sfxUrls,
        logo: this.href(tenantId, logoRef),
        imageSources: (script?.sources ?? []).filter((s) => String(byFootage.get(s.footageId)?.mime ?? '').startsWith('image/')).map((s) => s.id),
      },
      library: { music: lib.filter((a) => a.kind === 'music').map((a) => this.libItem(tenantId, a)), sfx: lib.filter((a) => a.kind === 'sfx').map((a) => this.libItem(tenantId, a)) },
      // approve: false — a video is approved in Duyệt việc once exported, not on the editor
      perms: { use: true, manage: user.role === UserRole.SALON_ADMIN, approve: false, remove: user.role === UserRole.SALON_ADMIN, freeMotion: true, paidMedia: false },
      settings: { requireApproval: false, maxFootageMb: settings.maxFootageMb, maxFootageMin: settings.maxFootageMin },
      steps: this.steps(p, footage),
      costUsd: user.supportSession || user.role === UserRole.SUPER_ADMIN ? Number(usage?._sum?.costUsd ?? 0) : 0,
      costParts: [],
      templates: p.status === 'draft' || p.status === 'failed' ? AV_TEMPLATES.map((t) => ({ id: t.slug, name: t.name, hint: t.stylePrompt.replace(/\s+/g, ' ').slice(0, 140) })) : [],
      ready: { stt: sttConfigured(), claude: claudeConfigured() },
    };
  }

  private footageDto(tenantId: string, f: Row) {
    return {
      id: f.id, projectId: f.projectId, idx: f.idx, fileName: f.fileName, storagePath: '', mime: f.mime, sizeBytes: f.sizeBytes,
      durationMs: f.durationMs, width: f.width, height: f.height, status: f.status, sttId: f.sttId ? 'x' : '', sttStatus: f.sttStatus,
      analysis: f.analysis ?? null, keep: false, deleteAfter: null, createdAt: new Date(f.createdAt).toISOString(), url: this.href(tenantId, f.url),
    };
  }

  /**
   * rt350 — the agency editor's one door for its PATCH actions
   * (update / process / tick / reset / reorder / restore / tweak / scenes),
   * answering with the whole detail the editor redraws from.
   */
  async act(user: AuthenticatedUser, id: string, body: Record<string, unknown>) {
    const tenantId = this.scope(user);
    const p = await this.project(tenantId, id);
    const fail = (r: Outcome) => { if (!r.ok) throw new BadRequestException(r.error); };
    switch (String(body.action ?? '')) {
      case 'update':
        await this.update(user, id, { ...body, ...(body.templateId ? { template: body.templateId } : {}) });
        break;
      case 'process':
        await this.start(user, id);
        break;
      case 'tick':
        if (p.status === 'processing') void this.tick(p.id).catch(() => undefined);
        break;
      case 'reset':
        if (p.status === 'processing') await this.db.avProject.updateMany({ where: { id: p.id, tenantId }, data: { status: p.currentVersion > 0 ? 'ready' : 'failed', stage: '', error: p.currentVersion > 0 ? '' : 'Đã dừng — bấm Dựng lại.', lockUntil: null } });
        break;
      case 'reorder': {
        const ids = (Array.isArray(body.footageIds) ? body.footageIds : []).map(String).slice(0, 200);
        for (let i = 0; i < ids.length; i++) await this.db.avFootage.updateMany({ where: { id: ids[i], tenantId, projectId: p.id }, data: { idx: i } });
        break;
      }
      case 'restore':
        fail(await this.restore(user, id, Number(body.version) || 0));
        break;
      case 'tweak':
        fail(await this.tweak(user, id, { tweak: body.tweak as ScriptTweak, note: typeof body.note === 'string' ? body.note : undefined }));
        break;
      case 'scenes':
        fail(await this.restructure(user, id, { scenes: body.scenes, note: typeof body.note === 'string' ? body.note : undefined }));
        break;
      case 'submit': case 'approve': case 'reject':
        throw new BadRequestException('Bấm “Xuất MP4” — video tự vào Duyệt việc để chủ tiệm duyệt.');
      default:
        throw new BadRequestException('Thao tác không hợp lệ.');
    }
    return this.detail(user, id);
  }

  /**
   * rt350 — AI XEM FOOTAGE. The browser grabs a few small JPEG frames (the
   * agency tool's av-vision), Claude lists the shots, quality and any text on
   * the picture, and the cut is planned from what is IN the clip, not only from
   * what is said in it. A massage clip with no words was being planned blind.
   */
  async analyze(user: AuthenticatedUser, id: string, body: Record<string, unknown>) {
    const tenantId = this.scope(user);
    const p = await this.project(tenantId, id);
    const footageId = String(body.footageId ?? '');
    const frames = (Array.isArray(body.frames) ? body.frames : []).map(String).filter((x) => x.length >= 200 && x.length <= 400_000 && /^[A-Za-z0-9+/=]+$/.test(x)).slice(0, 16);
    const timesMs = (Array.isArray(body.timesMs) ? body.timesMs : []).map((n) => Math.max(0, Math.min(3_600_000, Number(n) || 0))).slice(0, 16);
    if (!frames.length) throw new BadRequestException('Thiếu khung hình.');
    const f: Row = await this.db.avFootage.findFirst({ where: { id: footageId, tenantId, projectId: p.id, status: 'ready' } });
    if (!f) throw new NotFoundException('Không tìm thấy footage.');
    if (!claudeConfigured()) throw new BadRequestException('Máy chủ chưa có khoá Claude — báo Lumio.');
    await this.assertBudget(tenantId, user);
    const image = String(f.mime).startsWith('image/');
    const llm = makeClaudeLlm(avSettings().fastModel);
    const prompt = [
      `File: "${f.fileName}" — ${image ? 'ẢNH TĨNH' : `video dài ${f.durationMs}ms`} — ${f.width}×${f.height}`,
      `Mốc thời gian của từng khung (theo thứ tự): ${frames.map((_, i) => `khung ${i + 1} @${Math.round(timesMs[i] ?? 0)}ms`).join(', ')}`,
      'Hãy lập bảng phân cảnh (JSON).',
    ].join('\n');
    const res = await llm({ system: VISION_SYSTEM, user: prompt, schema: FOOTAGE_ANALYSIS_JSON_SCHEMA, images: frames });
    const raw = (res.json ?? {}) as Record<string, unknown>;
    const fix = (n: unknown) => Math.min(5, Math.max(1, Math.round(Number(n) || 3)));
    const q = (raw.quality ?? {}) as Record<string, unknown>;
    const norm = {
      ...raw,
      summary: String(raw.summary ?? '').slice(0, 240),
      tags: (Array.isArray(raw.tags) ? raw.tags : []).map((t) => String(t).slice(0, 30)).slice(0, 10),
      textOnImage: String(raw.textOnImage ?? '').slice(0, 160),
      quality: { sharp: fix(q.sharp), light: fix(q.light), stable: fix(q.stable) },
      shots: (Array.isArray(raw.shots) ? raw.shots : []).slice(0, 24).map((x0) => {
        const x = (x0 ?? {}) as Record<string, unknown>;
        const at = Math.max(0, Math.round(Number(x.atMs) || 0));
        return { atMs: at, endMs: Math.max(at, Math.round(Number(x.endMs) || at)), desc: String(x.desc ?? '').slice(0, 100), score: fix(x.score), issue: String(x.issue ?? '').slice(0, 60) };
      }),
    };
    const a = footageAnalysisSchema.safeParse(norm);
    if (!a.success) throw new BadRequestException('AI trả kết quả xem hình chưa hợp lệ — thử lại.');
    await this.db.avFootage.updateMany({ where: { id: f.id, tenantId }, data: { analysis: a.data as unknown as object } });
    await this.logClaude(tenantId, p.id, res, user.userId, 'vision');
    return { analysis: a.data };
  }

  /** Settings the owner can change before the first cut: title, brief, style, mode, length, language, call to action. */
  async update(user: AuthenticatedUser, id: string, body: Record<string, unknown>) {
    const tenantId = this.scope(user);
    const p = await this.project(tenantId, id);
    const data: Record<string, unknown> = {};
    if (typeof body?.title === 'string') data.title = body.title.trim().slice(0, 200) || p.title;
    if (typeof body?.brief === 'string') data.brief = body.brief.trim().slice(0, 2000);
    if (p.status === 'draft' || p.status === 'failed') {
      if (AV_TEMPLATES.some((t) => t.slug === body?.template)) data.template = String(body.template);
      if (['talking_head', 'clean_tight', 'clean_normal'].includes(String(body?.mode))) data.mode = String(body.mode);
      if (body?.language === 'vi' || body?.language === 'en') data.language = body.language;
      if (body?.targetSec !== undefined) data.targetSec = Math.min(180, Math.max(10, Math.round(Number(body.targetSec) || 30)));
      const brand = this.brandFrom(p.brand);
      if (typeof body?.cta === 'string') brand.cta = body.cta.trim().slice(0, 120);
      if ((AV_ASPECTS as readonly string[]).includes(String(body?.aspect))) {
        if (body.aspect === '9:16') delete brand.aspect;
        else brand.aspect = body.aspect as AvAspect;
      }
      data.brand = brand as object;
    }
    if (!Object.keys(data).length) return this.projectDto(p);
    await this.db.avProject.updateMany({ where: { id: p.id, tenantId }, data });
    return this.projectDto(await this.project(tenantId, p.id));
  }

  // ---------------------------------------------------------------- footage

  // ---------------------------------------------------------------- rt524: cảnh kho miễn phí

  /** Is stock footage on for this salon? On by default; the server needs a Pexels key either way. */
  async stockSettings(user: AuthenticatedUser) {
    const tenantId = this.scope(user);
    return { enabled: await this.stockOn(tenantId), available: !!stockSource(), canEdit: user.role === UserRole.SALON_ADMIN };
  }

  async setStock(user: AuthenticatedUser, body: Record<string, unknown>) {
    const tenantId = this.scope(user);
    if (user.role !== UserRole.SALON_ADMIN) throw new ForbiddenException('Only the owner can change this');
    const enabled = body?.enabled !== false;
    await this.db.setting.upsert({ where: { tenantId_key: { tenantId, key: STOCK_SETTING_KEY } }, update: { value: { enabled } }, create: { tenantId, key: STOCK_SETTING_KEY, value: { enabled } } });
    await this.audit.log({ tenantId, userId: user.userId, action: 'ai_video.stock_setting', resourceType: 'setting', resourceId: STOCK_SETTING_KEY, metadata: { enabled } });
    return this.stockSettings(user);
  }

  private async stockOn(tenantId: string): Promise<boolean> {
    const row: Row = await this.db.setting.findFirst({ where: { tenantId, key: STOCK_SETTING_KEY }, select: { value: true } }).catch(() => null);
    return (row?.value as { enabled?: boolean } | null)?.enabled !== false;
  }

  /** The staff asked for stock scenes on a draft video ("＋ Thêm cảnh kho"). */
  async addStock(user: AuthenticatedUser, id: string, body: Record<string, unknown>) {
    const tenantId = this.scope(user);
    const p = await this.project(tenantId, id);
    if (p.status !== 'draft' && p.status !== 'failed') throw new BadRequestException('Video đã dựng — tạo video mới nếu muốn thêm cảnh kho.');
    if (!stockSource()) throw new BadRequestException('Máy chủ chưa có khoá kho cảnh miễn phí (Pixabay) — báo Lumio.');
    const count = Math.min(4, Math.max(1, Math.round(Number(body?.count) || 2)));
    const query = String(body?.query ?? '').trim().slice(0, 60);
    const added = await this.fillStock(tenantId, p, count, query || undefined, user.userId);
    if (!added.length) throw new BadRequestException('Không tìm được cảnh kho phù hợp lúc này — thử lại hoặc gõ từ khoá khác (tiếng Anh).');
    return { added: added.map((f) => this.footageDto(tenantId, f)) };
  }

  /** The setup screen's "Stock" box: search (GET ?q=) and add one picked photo / video (POST action "stock"). */
  async mediaSearch(user: AuthenticatedUser, id: string, q: string) {
    const tenantId = this.scope(user);
    const p = await this.project(tenantId, id);
    if (!stockSource()) throw new BadRequestException('Máy chủ chưa có khoá kho cảnh miễn phí (Pixabay) — báo Lumio.');
    const brand = this.brandFrom(p.brand);
    return { items: await searchPicker(String(q ?? ''), !brand.aspect || brand.aspect === '9:16') };
  }

  async mediaAction(user: AuthenticatedUser, id: string, body: Record<string, unknown>) {
    const tenantId = this.scope(user);
    const p = await this.project(tenantId, id);
    if (body?.action !== 'stock') throw new BadRequestException('Tính năng này chưa bật cho tiệm — dùng Stock hoặc tải clip của tiệm.');
    if (p.status !== 'draft' && p.status !== 'failed') throw new BadRequestException('Video đã dựng — tạo video mới nếu muốn thêm cảnh kho.');
    const type = body?.type === 'photo' ? 'photo' : 'video';
    const pexId = Math.round(Number(body?.id) || 0);
    const existing: Row[] = await this.db.avFootage.findMany({ where: { tenantId, projectId: p.id, status: 'ready' }, select: { id: true, fileName: true } });
    if (existing.length >= 20) throw new BadRequestException('Tối đa 20 file footage cho 1 video.');
    if (existing.some((f) => stockIdOf(f.fileName) === pexId)) throw new BadRequestException('Cảnh này đã có trong footage.');
    const brand = this.brandFrom(p.brand);
    const pick = await resolvePick(type, pexId, !brand.aspect || brand.aspect === '9:16');
    if (!pick) throw new BadRequestException('Không lấy được cảnh này từ kho — chọn cảnh khác.');
    const buf = await downloadStock(pick.link);
    if (!buf) throw new BadRequestException('Không tải được cảnh này (quá lớn hoặc kho không trả lời) — chọn cảnh khác.');
    const ext = type === 'photo' ? 'jpg' : 'mp4';
    const up = await this.uploads.uploadFile(tenantId, { buffer: buf, mimetype: pick.mime, originalname: `stock-${pexId}.${ext}` });
    const f: Row = await this.db.avFootage.create({
      data: { tenantId, projectId: p.id, idx: existing.length, fileName: `${STOCK_PREFIX}${stockLabel(stockSource() ?? 'pexels')} · chọn tay · ${pick.author || 'free'} #${pexId}.${ext}`.slice(0, 200), url: up.url, mime: pick.mime, sizeBytes: buf.length, durationMs: type === 'photo' ? 0 : pick.durationMs, width: pick.width, height: pick.height, uploadedBy: user.userId },
    });
    await this.audit.log({ tenantId, userId: user.userId, action: 'ai_video.stock_added', resourceType: 'av_project', resourceId: p.id, metadata: { clips: 1, source: stockSource(), type, manual: true } });
    return { ok: true, footage: this.footageDto(tenantId, f) };
  }

  /** Download up to `count` stock clips into the salon's storage as footage of this video. */
  private async fillStock(tenantId: string, p: Row, count: number, query: string | undefined, userId: string | null): Promise<Row[]> {
    const brand = this.brandFrom(p.brand);
    const tall = !brand.aspect || brand.aspect === '9:16';
    const existing: Row[] = await this.db.avFootage.findMany({ where: { tenantId, projectId: p.id, status: 'ready' }, select: { id: true, fileName: true, sizeBytes: true } });
    if (existing.length >= 20) return [];
    const skip = new Set(existing.map((f) => stockIdOf(f.fileName)).filter((x): x is number => x !== null));
    const [t, ind]: Row[] = await Promise.all([
      this.db.tenant.findUnique({ where: { id: tenantId }, select: { businessType: true } }).catch(() => null),
      this.db.setting.findFirst({ where: { tenantId, key: INDUSTRY_KEY }, select: { value: true } }).catch(() => null),
    ]);
    const queries = query ? [query] : stockQueries(resolveIndustry(ind?.value, t?.businessType));
    const out: Row[] = [];
    let idx = existing.length;
    for (const q of queries) {
      if (out.length >= count || idx >= 20) break;
      const found = await searchStock(q, { tall, perPage: 8, skip });
      const pick = found[0];
      if (!pick) continue;
      skip.add(pick.id);
      const buf = await downloadStock(pick.link);
      if (!buf) continue;
      const name = `${STOCK_PREFIX}${stockLabel(pick.source ?? 'pexels')} · ${q} · ${pick.author || 'free'} #${pick.id}.mp4`.slice(0, 200);
      const up = await this.uploads.uploadFile(tenantId, { buffer: buf, mimetype: 'video/mp4', originalname: `stock-${pick.id}.mp4` }).catch(() => null);
      if (!up?.url) continue;
      const f: Row = await this.db.avFootage.create({
        data: { tenantId, projectId: p.id, idx: idx++, fileName: name, url: up.url, mime: 'video/mp4', sizeBytes: buf.length, durationMs: pick.durationMs, width: pick.width, height: pick.height, uploadedBy: userId },
      });
      out.push(f);
      if (query && out.length < count) continue;
    }
    if (out.length) await this.audit.log({ tenantId, userId: userId ?? (null as never), action: 'ai_video.stock_added', resourceType: 'av_project', resourceId: p.id, metadata: { clips: out.length, source: stockSource(), query: query ?? 'auto' } });
    return out;
  }

  async addFootage(user: AuthenticatedUser, id: string, file: InFile | undefined, meta: Record<string, unknown>) {
    const tenantId = this.scope(user);
    const p = await this.project(tenantId, id);
    if (p.status !== 'draft' && p.status !== 'failed') throw new BadRequestException('Video đã dựng — tạo video mới nếu muốn dùng footage khác.');
    if (!file || !sizeOf(file)) throw new BadRequestException('Chưa chọn được file.');
    const name = String(file.originalname ?? '').slice(0, 200) || 'clip.mp4';
    const ext = (name.match(/\.([a-z0-9]{2,5})$/i)?.[1] ?? '').toLowerCase();
    const mime = MEDIA_MIME[ext] ?? (String(file.mimetype ?? '').startsWith('video/') || String(file.mimetype ?? '').startsWith('image/') ? String(file.mimetype) : '');
    if (!mime) throw new BadRequestException('Chỉ nhận clip MP4, MOV, M4V, WEBM hoặc ảnh JPG, PNG, WEBP.');
    const existing: Row[] = await this.db.avFootage.findMany({ where: { tenantId, projectId: p.id, status: 'ready' }, select: { id: true, sizeBytes: true } });
    if (existing.length >= 20) throw new BadRequestException('Tối đa 20 file footage cho 1 video.');
    const settings = avSettings();
    const used = existing.reduce((n, f) => n + Number(f.sizeBytes || 0), 0);
    if (used + sizeOf(file) > settings.maxFootageMb * 1024 * 1024) throw new BadRequestException(`Tổng footage vượt ${settings.maxFootageMb} MB cho 1 video.`);
    const up = await this.uploads.uploadFile(tenantId, { buffer: file.buffer, path: file.path, size: file.size, mimetype: mime, originalname: name });
    const n = (k: string, hi: number) => Math.min(hi, Math.max(0, Math.round(Number(meta?.[k]) || 0)));
    const f: Row = await this.db.avFootage.create({
      data: {
        tenantId, projectId: p.id, idx: existing.length, fileName: name, url: up.url, mime, sizeBytes: sizeOf(file),
        durationMs: mime.startsWith('image/') ? 0 : n('durationMs', 3_600_000), width: n('width', 10000), height: n('height', 10000), uploadedBy: user.userId,
      },
    });
    await this.db.avProject.updateMany({ where: { id: p.id, tenantId }, data: { updatedAt: new Date() } });
    return this.footageDto(tenantId, f);
  }

  async removeFootage(user: AuthenticatedUser, id: string, footageId: string) {
    const tenantId = this.scope(user);
    const p = await this.project(tenantId, id);
    if (p.status !== 'draft' && p.status !== 'failed') throw new BadRequestException('Video đã dựng — không xoá footage được nữa.');
    const r: Row = await this.db.avFootage.updateMany({ where: { id: String(footageId ?? ''), tenantId, projectId: p.id }, data: { status: 'deleted' } });
    if (!r.count) throw new NotFoundException('Không tìm thấy footage.');
    return { ok: true };
  }

  // ---------------------------------------------------------------- processing

  async start(user: AuthenticatedUser, id: string) {
    const tenantId = this.scope(user);
    const p = await this.project(tenantId, id);
    if (p.status !== 'draft' && p.status !== 'failed') throw new BadRequestException('Video đang dựng hoặc đã dựng xong.');
    if (!claudeConfigured()) throw new BadRequestException('Máy chủ chưa có khoá Claude — báo Lumio.');
    await this.assertBudget(tenantId, user);
    const settings = avSettings();
    const footage: Row[] = await this.db.avFootage.findMany({ where: { tenantId, projectId: p.id, status: 'ready' } });
    if (!footage.length) throw new BadRequestException('Chưa có footage nào tải xong.');
    const clips = footage.filter((f) => !String(f.mime).startsWith('image/'));
    if (clips.some((f) => f.durationMs < 500)) throw new BadRequestException('Có file không đọc được thời lượng — xoá file đó và tải lại (MP4 / MOV).');
    if (clips.length && !sttConfigured()) throw new BadRequestException('Máy chủ chưa bật tách lời (AssemblyAI) — báo Lumio. Video chỉ có ảnh thì dựng được ngay.');
    const totalMs = clips.reduce((n, f) => n + f.durationMs, 0);
    if (totalMs > settings.maxFootageMin * 60_000) throw new BadRequestException(`Tổng footage dài ${Math.round(totalMs / 60_000)} phút — tối đa ${settings.maxFootageMin} phút mỗi video.`);
    // rt524: footage shorter than the video → free stock scenes fill the gap (atmosphere only; the salon can turn it off)
    if (stockSource() && (await this.stockOn(tenantId))) {
      const footMs = clips.filter((f) => !isStockName(f.fileName)).reduce((n, f) => n + f.durationMs, 0) + (footage.length - clips.length) * 4000;
      const need = stockNeeded(footMs, Number(p.targetSec) || 30, footage.filter((f) => isStockName(f.fileName)).length);
      if (need > 0) await this.fillStock(tenantId, p, need, undefined, user.userId).catch(() => []);
    }
    await this.db.avFootage.updateMany({ where: { tenantId, projectId: p.id, sttStatus: 'error' }, data: { sttId: '', sttStatus: '' } });
    await this.db.avProject.updateMany({ where: { id: p.id, tenantId }, data: { status: 'processing', stage: 'transcribing', error: '' } });
    await this.audit.log({ tenantId, userId: user.userId, action: 'ai_video.started', resourceType: 'av_project', resourceId: p.id, metadata: { files: footage.length } });
    void this.tick(p.id).catch(() => undefined);
    return { ok: true };
  }

  /** Short lock on one project so two ticks never run the same step twice. */
  private async lock(id: string, seconds: number): Promise<Date | null> {
    const now = new Date();
    const until = new Date(now.getTime() + seconds * 1000 + Math.floor(Math.random() * 997));
    const r: Row = await this.db.avProject.updateMany({ where: { id, OR: [{ lockUntil: null }, { lockUntil: { lt: now } }] }, data: { lockUntil: until } });
    return r.count ? until : null;
  }
  private async extend(id: string, held: Date, seconds: number): Promise<Date> {
    const until = new Date(Date.now() + seconds * 1000);
    const r: Row = await this.db.avProject.updateMany({ where: { id, lockUntil: held }, data: { lockUntil: until } });
    return r.count ? until : held;
  }
  private async unlock(id: string, held: Date | null) {
    if (held) await this.db.avProject.updateMany({ where: { id, lockUntil: held }, data: { lockUntil: null } }).catch(() => undefined);
  }

  /** Videos left "processing" with nobody working on them (a deploy, a restart): pick them up again. */
  async recoverStuck(limit = 3): Promise<number> {
    const rows: Row[] = await this.db.avProject.findMany({ where: { status: 'processing', OR: [{ lockUntil: null }, { lockUntil: { lt: new Date() } }] }, select: { id: true }, orderBy: { updatedAt: 'asc' }, take: limit }).catch(() => []);
    for (const r of rows) await this.tick(r.id).catch(() => undefined);
    return rows.length;
  }

  private async directorBase(tenantId: string, p: Row, sources: MaterializeCtx['sources']): Promise<Omit<DirectorInput, 'mode'>> {
    const tpl = templateOf(p.template);
    const brand = this.brandFrom(p.brand);
    const [profile, brain, lib] = await Promise.all([this.salonProfile(tenantId), this.getBrain(tenantId), this.usableLibrary(tenantId)]);
    const music = lib.filter((a) => a.kind === 'music');
    const sfx = lib.filter((a) => a.kind === 'sfx');
    const memory = brainPrompt(brain);
    const aspect = brand.aspect && brand.aspect !== '9:16'
      ? brand.aspect === '16:9'
        ? 'KHUNG HÌNH: NGANG 16:9 (YouTube / web / TV) — không có nút TikTok che bên phải; chữ đặt thoáng 2 bên, phụ đề ở dưới, chữ lớn ngắn gọn vì chiều cao thấp.'
        : 'KHUNG HÌNH: VUÔNG 1:1 (bài đăng Facebook / Instagram) — chữ gọn, đặt giữa khung, tránh mép trên / dưới.'
      : '';
    return {
      template: { name: tpl.name, stylePrompt: tpl.stylePrompt, structure: tpl.structure },
      brief: [aspect, String(p.brief ?? '').trim(), memory, profile ? `HỒ SƠ TIỆM (dùng để viết chữ, câu kêu gọi cho đúng; không bịa thêm):\n${profile}` : ''].filter(Boolean).join('\n\n'),
      silenceMs: tpl.pacing.silenceMs,
      ctx: { sources, language: p.language === 'en' ? 'en' : 'vi', targetSec: Number(p.targetSec) || 30, brand, ...(brand.aspect ? { aspect: brand.aspect } : {}), ...(brainKnobs(brain).video ? { house: brainKnobs(brain).video } : {}), library: { music: new Set<string>(music.map((a) => a.id)), sfx: new Set<string>(sfx.map((a) => a.id)) } },
      library: { music: music.map((a) => ({ id: a.id, title: a.title, moods: a.moods ?? [], industries: a.industries ?? [], durationMs: a.durationMs })), sfx: sfx.map((a) => ({ id: a.id, title: a.title })) },
    };
  }

  private sourcesOf(footage: Row[], ids?: Array<{ id: string; footageId: string; durationMs?: number }>): MaterializeCtx['sources'] {
    const words = (f: Row | undefined): TWord[] => (Array.isArray(f?.words) ? f.words : [])
      .filter((w: Row) => w && typeof w.text === 'string' && Number.isFinite(w.startMs) && Number.isFinite(w.endMs))
      .map((w: Row) => ({ text: String(w.text), startMs: Number(w.startMs), endMs: Number(w.endMs) }));
    if (ids) {
      const byId = new Map(footage.map((f) => [f.id, f] as const));
      return ids.map((s) => {
        const f = byId.get(s.footageId);
        return { id: s.id, footageId: s.footageId, durationMs: s.durationMs ?? f?.durationMs ?? 0, words: words(f), name: f?.fileName ?? '', audioOnly: f ? f.width === 0 && !String(f.mime).startsWith('image/') : false, image: Boolean(f && String(f.mime).startsWith('image/')), vision: [isStockName(f?.fileName) ? STOCK_NOTE : '', analysisPrompt(f?.analysis as FootageAnalysis | null) ?? ''].filter(Boolean).join('\n') || undefined };
      });
    }
    return footage.map((f, i) => {
      const image = String(f.mime).startsWith('image/');
      return { id: `src${i + 1}`, footageId: f.id, durationMs: image ? 60_000 : f.durationMs, words: words(f), name: f.fileName, audioOnly: !image && f.width === 0, image, vision: [isStockName(f.fileName) ? STOCK_NOTE : '', analysisPrompt(f.analysis as FootageAnalysis | null) ?? ''].filter(Boolean).join('\n') || undefined };
    });
  }

  private async chatRow(tenantId: string, m: { projectId: string; role: 'user' | 'assistant'; content: string; versionBefore?: number | null; versionAfter?: number | null; status?: 'ok' | 'error'; error?: string; tokensIn?: number; tokensOut?: number; createdBy?: string | null }) {
    await this.db.avChat.create({ data: { tenantId, projectId: m.projectId, role: m.role, content: m.content.slice(0, 8000), versionBefore: m.versionBefore ?? null, versionAfter: m.versionAfter ?? null, status: m.status ?? 'ok', error: (m.error ?? '').slice(0, 2000), tokensIn: m.tokensIn ?? 0, tokensOut: m.tokensOut ?? 0, createdBy: m.createdBy ?? null } });
  }

  /** A checked script becomes the next version. A script that fails the schema is never saved. */
  private async saveVersion(tenantId: string, projectId: string, script: EditScript, meta: { source: 'ai' | 'chat' | 'manual' | 'restore'; note: string; parentVersion: number | null; createdBy: string | null }): Promise<number> {
    const checked = parseEditScript(script);
    if (!checked.ok) throw new Error(`Kịch bản dựng không hợp lệ — không lưu: ${checked.issues.join('; ')}`);
    for (let attempt = 0; attempt < 4; attempt++) {
      const last: Row = await this.db.avVersion.findFirst({ where: { tenantId, projectId }, orderBy: { version: 'desc' }, select: { version: true } });
      const version = (Number(last?.version) || 0) + 1;
      try {
        await this.db.avVersion.create({ data: { tenantId, projectId, version, script: checked.script as object, source: meta.source, note: meta.note.slice(0, 1000), parentVersion: meta.parentVersion, createdBy: meta.createdBy } });
        await this.db.avProject.updateMany({ where: { id: projectId, tenantId }, data: { currentVersion: version } });
        return version;
      } catch (e) {
        if (!/unique|P2002/i.test(msg(e))) throw e;
      }
    }
    throw new Error('Không lưu được phiên bản (nhiều người đang sửa cùng lúc) — thử lại.');
  }

  /**
   * One background pass (safe to call many times, the lock keeps it single):
   * send footage to speech-to-text → collect results → once every clip has
   * words, the AI director plans the cut → version 1.
   */
  async tick(projectId: string): Promise<void> {
    const p0: Row = await this.db.avProject.findUnique({ where: { id: projectId } }).catch(() => null);
    if (!p0 || p0.status !== 'processing') return;
    const tenantId: string = p0.tenantId;
    let held = await this.lock(projectId, 90);
    if (!held) return;
    try {
      const p: Row = await this.db.avProject.findFirst({ where: { id: projectId, tenantId } });
      const footage: Row[] = await this.db.avFootage.findMany({ where: { tenantId, projectId, status: 'ready' }, orderBy: { idx: 'asc' } });
      if (!footage.length) throw new Error('Chưa có footage nào tải xong.');
      for (const f of footage) {
        if (!String(f.mime).startsWith('image/') || f.sttStatus === 'done') continue;
        await this.db.avFootage.updateMany({ where: { id: f.id, tenantId }, data: { sttStatus: 'done' } });
        f.sttStatus = 'done';
      }
      const language: 'vi' | 'en' = p.language === 'en' ? 'en' : 'vi';
      for (const f of footage.filter((x) => !x.sttId && !String(x.mime).startsWith('image/'))) {
        const r = await startStt(f.url, language);
        await this.db.avFootage.updateMany({ where: { id: f.id, tenantId }, data: { sttId: r.id, sttModel: r.model, sttStatus: 'processing' } });
        f.sttId = r.id;
        f.sttStatus = 'processing';
      }
      for (const f of footage) {
        if (f.sttStatus !== 'processing') continue;
        const r = await checkStt(f.sttId);
        if (r.status === 'processing') continue;
        if (r.status === 'error') {
          // a clip with no voice (the room, the work) is a visual, not a failure
          if (f.width > 0 && /no audio|audio stream|no spoken|does not appear to contain audio/i.test(r.error)) {
            await this.db.avFootage.updateMany({ where: { id: f.id, tenantId }, data: { sttStatus: 'done' } });
            f.sttStatus = 'done';
            continue;
          }
          await this.db.avFootage.updateMany({ where: { id: f.id, tenantId }, data: { sttStatus: 'error' } });
          throw new Error(`Không tách được lời của "${f.fileName}": ${r.error}`);
        }
        await this.db.avFootage.updateMany({ where: { id: f.id, tenantId }, data: { sttStatus: 'done', transcript: r.text.slice(0, 60_000), words: r.words as object, audioSec: r.audioSec, language: r.language === 'vi' || r.language === 'en' ? r.language : language } });
        f.sttStatus = 'done';
        f.words = r.words;
        const sec = r.audioSec || f.durationMs / 1000;
        await this.addUsage(tenantId, { projectId, kind: 'stt', quantity: Math.round((sec / 60) * 100) / 100, unit: 'minutes', costUsd: (sec / 3600) * STT_USD_PER_HOUR, meta: { footageId: f.id } });
      }
      if (footage.some((f) => f.sttStatus !== 'done')) return;

      held = await this.extend(projectId, held, 280);
      await this.db.avProject.updateMany({ where: { id: projectId, tenantId }, data: { stage: 'planning' } });
      const sources = this.sourcesOf(footage);
      if (!sources.some((s) => s.words.length) && !sources.some((s) => !s.audioOnly)) throw new Error('Không có lời nói và cũng không có hình nào để dựng. Hãy tải thêm clip / ảnh.');
      if (sources.every((s) => s.audioOnly)) throw new Error('Chỉ có file tiếng, chưa có clip / ảnh nào làm hình. Hãy tải thêm clip hoặc ảnh rồi bấm Dựng lại.');
      const settings = avSettings();
      const base0 = await this.directorBase(tenantId, p, sources);
      const clean = levelOfMode(p.mode);
      const base = clean ? { ...base0, ctx: { ...base0.ctx, clean, targetSec: Math.min(900, Math.max(10, Math.round(footage.reduce((n, f) => n + (String(f.mime).startsWith('image/') ? 0 : f.durationMs), 0) / 1000))) } } : base0;
      const t0 = Date.now();
      const idea = await runConcept({ mode: 'initial', ...base }, makeClaudeLlm(settings.fastModel, 40_000));
      if (idea) {
        await this.logClaude(tenantId, projectId, idea, null, 'concept');
        await this.chatRow(tenantId, { projectId, role: 'assistant', content: `💡 Ý tưởng của Ngọc:\n${conceptText(idea.concept)}`, tokensIn: idea.tokensIn, tokensOut: idea.tokensOut });
      }
      let res = await runDirector({ mode: 'initial', ...base, ...(idea ? { concept: conceptText(idea.concept) } : {}) }, makeClaudeLlm(settings.model, Math.max(60_000, Math.min(DIRECTOR_TIMEOUT_MS, 250_000 - (Date.now() - t0)))), 2, RETRY_WINDOW_MS);
      await this.logClaude(tenantId, projectId, res, p.ownerUserId, 'initial');
      if (!res.ok && res.issues.some((x) => /QUÁ DÀI|cắt giữa chừng/i.test(x)) && Date.now() - t0 < 225_000) {
        const compact = 'BẮT BUỘC VIẾT GỌN (lần trước quá dài nên bị cắt): scenes ≤ 10, mỗi cảnh ≤ 4 clips, callouts ≤ 6, sfx ≤ 8, stickers ≤ 4, subtitles2 ≤ 20 phần tử (gộp theo câu), captionFixes ≤ 10, dropRanges ≤ 20, label ≤ 40 ký tự, notes ≤ 200 ký tự. Không lặp, không liệt kê từng từ.';
        const again = await runDirector({ mode: 'initial', ...base, concept: `${idea ? `${conceptText(idea.concept)}\n\n` : ''}${compact}` }, makeClaudeLlm(settings.fastModel, Math.max(40_000, 275_000 - (Date.now() - t0))), 1, 0).catch(() => null);
        if (again) {
          await this.logClaude(tenantId, projectId, again, p.ownerUserId, 'initial');
          if (again.ok) res = again;
        }
      }
      if (!res.ok) throw new Error(`AI chưa lập được kịch bản hợp lệ sau ${res.attempts} lần thử: ${res.issues.slice(0, 4).join('; ')}`);
      const version = await this.saveVersion(tenantId, projectId, res.script, { source: 'ai', note: 'Ngọc dựng lần đầu', parentVersion: null, createdBy: p.ownerUserId ?? null });
      await this.chatRow(tenantId, { projectId, role: 'assistant', content: res.script.notes || 'Đã dựng xong bản đầu tiên.', versionAfter: version, tokensIn: res.tokensIn, tokensOut: res.tokensOut });
      await this.db.avProject.updateMany({ where: { id: projectId, tenantId }, data: { status: 'ready', stage: '', error: '' } });
    } catch (e) {
      const text = e instanceof ClaudeAuthError ? 'Khoá Claude trên máy chủ không hợp lệ — báo Lumio.' : e instanceof ClaudeBusyError ? 'Máy chủ AI đang quá tải — bấm Dựng lại sau vài phút.' : msg(e);
      this.log.warn(`tick ${projectId}: ${msg(e).slice(0, 300)}`);
      await this.db.avProject.updateMany({ where: { id: projectId, tenantId }, data: { status: 'failed', stage: '', error: text.slice(0, 900) } }).catch(() => undefined);
    } finally {
      await this.unlock(projectId, held);
    }
  }

  // ---------------------------------------------------------------- chat / restore / tweak / restructure

  private async afterChange(tenantId: string, p: Row) {
    if (p.status !== 'ready') await this.db.avProject.updateMany({ where: { id: p.id, tenantId }, data: { status: 'ready' } });
  }

  async chat(user: AuthenticatedUser, id: string, body: Record<string, unknown>): Promise<Outcome> {
    const tenantId = this.scope(user);
    const p = await this.project(tenantId, id);
    const review = body?.review === true;
    const request = String(body?.message ?? '').trim().slice(0, 2000);
    let images = (Array.isArray(body?.images) ? body.images : []).map(String).filter((s) => /^[A-Za-z0-9+/=]{100,}$/.test(s) && s.length < 700_000).slice(0, 8);
    if (!request && !review) throw new BadRequestException('Nhập yêu cầu sửa.');
    if (!EDITABLE.includes(p.status) || p.currentVersion <= 0) return { ok: false, error: 'Video chưa có kịch bản dựng để sửa.' };
    await this.assertBudget(tenantId, user);
    const held = await this.lock(p.id, 280);
    if (!held) return { ok: false, error: 'Đang có một lượt sửa khác chạy — đợi vài giây rồi gửi lại.' };
    const deadline = Date.now() + 265_000;
    const left = () => deadline - Date.now();
    const tmo = (max: number) => Math.max(20_000, Math.min(max, left() - 15_000));
    let message = review ? `${REVIEW_REQUEST}\n${request}` : request;
    try {
      const current = await this.script(tenantId, p.id, p.currentVersion);
      if (!current) return { ok: false, error: 'Không đọc được kịch bản hiện tại.' };
      const settings = avSettings();
      if (review && images.length) {
        const chk = await this.reviewCheck(current, images, request).catch(() => null);
        if (chk) {
          await this.logClaude(tenantId, p.id, chk.res, user.userId, 'review-check');
          if (chk.pass) {
            await this.chatRow(tenantId, { projectId: p.id, role: 'assistant', content: '🔍 Ngọc tự duyệt bản dựng: đạt, không cần sửa.', versionBefore: p.currentVersion, tokensIn: chk.res.tokensIn, tokensOut: chk.res.tokensOut });
            return { ok: true };
          }
          message = `TỰ DUYỆT — editor trưởng đã xem khung hình THẬT của bản dựng và thấy các lỗi sau. Sửa ĐÚNG các lỗi này trong JSON, giữ nguyên mọi phần khác:\n${chk.issues.map((x) => `- ${x}`).join('\n')}\nnotes: liệt kê ngắn những gì đã sửa.`;
          images = [];
        }
      }
      const historyRows: Row[] = await this.db.avChat.findMany({ where: { tenantId, projectId: p.id }, orderBy: { createdAt: 'desc' }, take: 6 });
      const history = historyRows.reverse().map((m) => ({ role: m.role, content: m.content }));
      if (!review) {
        await this.chatRow(tenantId, { projectId: p.id, role: 'user', content: images.length ? `${message}\n📎 kèm ${images.length} hình tham khảo` : message, versionBefore: p.currentVersion, createdBy: user.userId });
        // "lần sau…", "luôn…": remembered for every later video of this salon, before the edit runs
        const keep = standingNote(message);
        if (keep) await this.saveBrain(tenantId, { addLearned: [keep] }).catch(() => undefined);
      }
      const footage: Row[] = await this.db.avFootage.findMany({ where: { tenantId, projectId: p.id } });
      const sources = this.sourcesOf(footage, current.sources);
      const dbase = await this.directorBase(tenantId, p, sources);
      // rt523: "Dựng lại theo mẫu" — the salon's sample style is applied over the current cut
      const house = body?.house === true && !!dbase.ctx.house;
      const input: DirectorInput = { mode: 'edit', ...dbase, ...(house ? { ctx: { ...dbase.ctx, applyHouse: true } } : {}), current, request: message, history, images };
      const small = settings.chatFast && isSmallEdit(message, images.length, review);
      const heavy = Boolean(current.meta.clean) || current.scenes.reduce((n, sc) => n + sc.clips.length, 0) > 60;
      const rebuild = house || !heavy && !review && /(dựng lại|làm lại|toàn bộ|viết lại|đổi hết|kịch bản mới|theo xu hướng|redo|rebuild|from scratch)/i.test(message);
      const llm = (m: string, t: number): LlmJson => makeClaudeLlm(m, t);
      let res: DirectorResult | null = null;
      const patched = rebuild ? null : await runDirectorPatch(input, small ? llm(settings.fastModel, tmo(90_000)) : llm(settings.model, tmo(110_000))).catch(() => null);
      if (patched) {
        await this.logClaude(tenantId, p.id, patched, user.userId, small ? 'chat-fast' : review ? 'review' : 'chat');
        if (patched.ok && !lostContent(current, patched.script, message)) res = patched;
      }
      if (!res && heavy && small && left() > 60_000) {
        const again = await runDirectorPatch(input, llm(settings.model, tmo(110_000))).catch(() => null);
        if (again) {
          await this.logClaude(tenantId, p.id, again, user.userId, 'chat');
          if (again.ok && !lostContent(current, again.script, message)) res = again;
        }
      }
      if (!res && !heavy && small && left() > 120_000) {
        const quick = await runDirector(input, llm(settings.fastModel, tmo(70_000)), 1, 0).catch(() => null);
        if (quick) {
          await this.logClaude(tenantId, p.id, quick, user.userId, 'chat-fast');
          if (quick.ok && !lostContent(current, quick.script, message)) res = quick;
        }
      }
      if (!res && !heavy && left() > 40_000) {
        res = await runDirector(input, llm(settings.model, tmo(DIRECTOR_TIMEOUT_MS)), 2, Math.min(RETRY_WINDOW_MS, Math.max(0, left() - 120_000)));
        await this.logClaude(tenantId, p.id, res, user.userId, review ? 'review' : 'chat');
      }
      if (!res) res = heavy ? { ok: false, issues: ['Video nhiều đoạn cắt: AI chỉ sửa được từng việc nhỏ.'], attempts: 1, tokensIn: 0, tokensOut: 0, model: '' } : { ok: false, issues: ['AI trả lời quá lâu (hết thời gian của 1 lượt sửa).'], attempts: 1, tokensIn: 0, tokensOut: 0, model: '' };
      if (res.ok && !review && !rebuild && lostContent(current, res.script, message)) res = { ok: false, issues: ['AI làm mất nhiều nội dung không được yêu cầu bỏ — không lưu.'], attempts: res.attempts, tokensIn: res.tokensIn, tokensOut: res.tokensOut, model: res.model };
      if (!res.ok) {
        await this.chatRow(tenantId, { projectId: p.id, role: 'assistant', content: `Chưa sửa được — kịch bản giữ nguyên. ${chatFailHint(res.issues.join('; '))}`, versionBefore: p.currentVersion, status: 'error', error: res.issues.join('; '), tokensIn: res.tokensIn, tokensOut: res.tokensOut });
        return { ok: false, error: 'AI chưa sửa được — kịch bản giữ nguyên.' };
      }
      if (review && JSON.stringify(scriptToPlan(res.script)) === JSON.stringify(scriptToPlan(current))) {
        await this.chatRow(tenantId, { projectId: p.id, role: 'assistant', content: `🔍 Ngọc tự duyệt bản dựng: ${res.script.notes || 'đạt, không cần sửa.'}`, versionBefore: p.currentVersion, tokensIn: res.tokensIn, tokensOut: res.tokensOut });
        return { ok: true };
      }
      const version = await this.saveVersion(tenantId, p.id, res.script, { source: 'chat', note: review ? 'Ngọc tự duyệt & sửa' : message.slice(0, 300), parentVersion: p.currentVersion, createdBy: user.userId });
      await this.chatRow(tenantId, { projectId: p.id, role: 'assistant', content: (review ? '🔍 Ngọc tự duyệt & sửa: ' : '') + (res.script.notes || 'Đã sửa theo yêu cầu.'), versionBefore: p.currentVersion, versionAfter: version, tokensIn: res.tokensIn, tokensOut: res.tokensOut });
      await this.afterChange(tenantId, p);
      return { ok: true };
    } catch (e) {
      return { ok: false, error: msg(e) };
    } finally {
      await this.unlock(p.id, held);
    }
  }

  private async reviewCheck(current: EditScript, images: string[], note: string) {
    const settings = avSettings();
    const plan = JSON.stringify(scriptToPlan(current));
    const res = await makeClaudeLlm(settings.fastModel, 40_000)({
      system: REVIEW_CHECK_SYSTEM,
      user: `${note ? `${note}\n\n` : ''}KẾ HOẠCH DỰNG HIỆN TẠI (tóm tắt):\n${plan.length > 9000 ? `${plan.slice(0, 9000)}…` : plan}\n\nChấm bản dựng (JSON).`,
      schema: REVIEW_CHECK_SCHEMA,
      images,
    });
    const j = res.json as { pass?: unknown; issues?: unknown };
    const issues = (Array.isArray(j.issues) ? j.issues : []).map((x) => String(x).trim().slice(0, 300)).filter(Boolean).slice(0, 8);
    return { pass: j.pass === true || !issues.length, issues, res };
  }

  async restore(user: AuthenticatedUser, id: string, version: number): Promise<Outcome> {
    const tenantId = this.scope(user);
    const p = await this.project(tenantId, id);
    if (!EDITABLE.includes(p.status)) return { ok: false, error: 'Video chưa sẵn sàng để sửa.' };
    if (version === p.currentVersion) return { ok: false, error: 'Đang ở phiên bản này rồi.' };
    const script = await this.script(tenantId, p.id, Math.round(Number(version) || 0));
    if (!script) return { ok: false, error: `Không tìm thấy phiên bản ${version}.` };
    const v = await this.saveVersion(tenantId, p.id, script, { source: 'restore', note: `Quay về phiên bản ${version}`, parentVersion: p.currentVersion, createdBy: user.userId });
    await this.chatRow(tenantId, { projectId: p.id, role: 'assistant', content: `↶ Đã quay về phiên bản ${version}.`, versionBefore: p.currentVersion, versionAfter: v, createdBy: user.userId });
    await this.afterChange(tenantId, p);
    return { ok: true };
  }

  async tweak(user: AuthenticatedUser, id: string, body: { tweak?: ScriptTweak; note?: string }): Promise<Outcome> {
    const tenantId = this.scope(user);
    const p = await this.project(tenantId, id);
    if (!EDITABLE.includes(p.status) || p.currentVersion <= 0) return { ok: false, error: 'Video chưa có kịch bản dựng để sửa.' };
    const current = await this.script(tenantId, p.id, p.currentVersion);
    if (!current) return { ok: false, error: 'Không đọc được kịch bản hiện tại.' };
    const tweak = (body?.tweak && typeof body.tweak === 'object' ? body.tweak : {}) as ScriptTweak;
    if (tweak.music) {
      const lib = await this.usableLibrary(tenantId);
      if (!lib.some((a) => a.kind === 'music' && a.id === tweak.music?.assetId)) return { ok: false, error: 'Bài nhạc này không có trong thư viện của tiệm.' };
    }
    const brand = this.brandFrom(p.brand);
    if (tweak.logo && tweak.logo.ref !== brand.logoRef) return { ok: false, error: 'Logo phải lấy từ logo của tiệm.' };
    const next = applyTweak(current, tweak);
    if (!next.ok) return { ok: false, error: `Giá trị không hợp lệ: ${next.issues.slice(0, 3).join('; ')}` };
    await this.saveVersion(tenantId, p.id, next.script, { source: 'manual', note: String(body?.note ?? '').slice(0, 300), parentVersion: p.currentVersion, createdBy: user.userId });
    await this.afterChange(tenantId, p);
    return { ok: true };
  }

  async restructure(user: AuthenticatedUser, id: string, body: { scenes?: unknown; note?: string }): Promise<Outcome> {
    const tenantId = this.scope(user);
    const p = await this.project(tenantId, id);
    if (!EDITABLE.includes(p.status) || p.currentVersion <= 0) return { ok: false, error: 'Video chưa có kịch bản dựng để sửa.' };
    const current = await this.script(tenantId, p.id, p.currentVersion);
    if (!current) return { ok: false, error: 'Không đọc được kịch bản hiện tại.' };
    if (!Array.isArray(body?.scenes)) return { ok: false, error: 'Thiếu danh sách cảnh.' };
    const footage: Row[] = await this.db.avFootage.findMany({ where: { tenantId, projectId: p.id } });
    const base = await this.directorBase(tenantId, p, this.sourcesOf(footage, current.sources));
    const note = String(body?.note ?? '').slice(0, 300);
    const plan = scriptToPlan({ ...current, scenes: body.scenes as EditScript['scenes'] });
    const next = materialize({ ...plan, notes: note }, { ...base.ctx, base: current });
    if (!next.ok) return { ok: false, error: `Thao tác không hợp lệ: ${next.issues.slice(0, 3).join('; ')}` };
    await this.saveVersion(tenantId, p.id, next.script, { source: 'manual', note, parentVersion: p.currentVersion, createdBy: user.userId });
    await this.afterChange(tenantId, p);
    return { ok: true };
  }

  // ---------------------------------------------------------------- export → approval tray

  /**
   * The MP4 the browser encoded. It goes to the salon's public media host
   * (Meta, TikTok fetch from there), is recorded as a render, and becomes a
   * 'media' task from Ngọc in the owner's approval tray. Nothing is posted:
   * approving only files it in the media library for Mây.
   */
  async addRender(user: AuthenticatedUser, id: string, file: InFile | undefined, meta: Record<string, unknown>) {
    const tenantId = this.scope(user);
    const p = await this.project(tenantId, id);
    if (!EDITABLE.includes(p.status) || p.currentVersion <= 0) throw new BadRequestException('Video chưa có bản dựng để xuất.');
    const version = Math.round(Number(meta?.version) || 0);
    if (version !== p.currentVersion) throw new BadRequestException('Kịch bản đã đổi — tải lại trang rồi xuất lại.');
    if (!file || !sizeOf(file)) throw new BadRequestException('Chưa nhận được file MP4.');
    const isWebm = /webm/i.test(String(file.mimetype ?? '')) || /\.webm$/i.test(String(file.originalname ?? ''));
    const up = await this.uploads.uploadFile(tenantId, { buffer: file.buffer, path: file.path, size: file.size, mimetype: isWebm ? 'video/webm' : 'video/mp4', originalname: isWebm ? 'video.webm' : 'video.mp4' });
    const durationMs = Math.min(900_000, Math.max(0, Math.round(Number(meta?.durationMs) || 0)));
    await this.db.avRender.create({ data: { tenantId, projectId: p.id, version, url: up.url, sizeBytes: sizeOf(file), durationMs, createdBy: user.userId } });
    await this.addUsage(tenantId, { projectId: p.id, kind: 'render', quantity: 1, unit: 'renders', costUsd: 0, meta: { version }, createdBy: user.userId });
    const task: Row = await this.db.aiTask.create({
      data: {
        tenantId, agentKey: 'ngoc', kind: 'media', status: 'pending',
        title: `Video: ${String(p.title || 'Video mới').slice(0, 120)}`,
        detail: `Ngọc dựng bằng AI · ${Math.round(durationMs / 1000)} giây · phiên bản ${version}. Duyệt thì video vào thư viện cho Mây đăng.`,
        payload: { media: [up.url], avProjectId: p.id, version },
        link: `/salon/office/video?id=${p.id}`,
        createdBy: user.userId,
      },
    });
    await this.db.avProject.updateMany({ where: { id: p.id, tenantId }, data: { status: 'in_review', taskId: task.id } });
    await this.audit.log({ tenantId, userId: user.userId, action: 'ai_video.exported', resourceType: 'av_project', resourceId: p.id, metadata: { version, taskId: task.id, support: !!user.supportSession } });
    return { ok: true, url: up.url, taskId: task.id };
  }
}

// ---------------------------------------------------------------- helpers (from the agency service)

const IDEAS_SYSTEM = `Bạn là trưởng nhóm nội dung video ngắn (TikTok / Reels / Shorts) cho một tiệm địa phương.
Dựa trên hồ sơ tiệm, những gì Ngọc đã ghi nhớ về tiệm, kho ảnh / video của tiệm, các video đã làm và THỜI ĐIỂM hiện tại (mùa, lễ sắp tới ở thị trường của tiệm), hãy đề xuất 4-5 ý tưởng video KHÁC NHAU mà tiệm làm được ngay bằng điện thoại.
Mỗi ý tưởng: tên ngắn; chọn đúng 1 bộ mẫu trong danh sách (chép nguyên tên); câu mở đầu (3 giây đầu); yêu cầu dựng viết sẵn cho Ngọc (có kịch bản chữ từng cảnh nếu là video ghép cảnh / ảnh); lý do hợp; cần quay gì (ngắn, cụ thể).
Không lặp lại video đã làm gần đây. Không bịa giá, ưu đãi, đánh giá mà hồ sơ không có — cần thì ghi "[điền ưu đãi]". Trả JSON đúng schema, tiếng Việt.`;
const IDEAS_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['ideas'],
  properties: { ideas: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['title', 'template', 'hook', 'brief', 'why', 'shoot'],
    properties: { title: { type: 'string' }, template: { type: 'string' }, hook: { type: 'string' }, brief: { type: 'string' }, why: { type: 'string' }, shoot: { type: 'string' } } } } },
} as const;
const STATS_SYSTEM = `Bạn là chuyên gia tăng trưởng video ngắn (TikTok / Reels / Shorts). Bạn nhận danh sách video của CÙNG một tiệm: cách dựng (độ dài, kiểu, mở đầu, số chữ nổi bật, chuyển cảnh, nhạc, màu…) và số liệu thật sau khi đăng (lượt xem, % xem hết, thích, chia sẻ).
Hãy so video hiệu quả với video kém và rút ra 2-5 bài học CỤ THỂ, làm được bằng công cụ dựng. Chỉ kết luận điều số liệu cho thấy rõ; dữ liệu quá ít / không rõ thì nói rõ là giả thuyết. Trả JSON đúng schema, tiếng Việt, mỗi bài học ≤ 160 ký tự.`;
const STATS_SCHEMA = { type: 'object', additionalProperties: false, required: ['lessons'], properties: { lessons: { type: 'array', items: { type: 'string' } } } } as const;

const REVIEW_CHECK_SYSTEM = `Bạn là editor trưởng video ngắn dọc 9:16 (TikTok / Reels) cho tiệm địa phương. Bạn nhận các KHUNG HÌNH THẬT của bản dựng (mỗi khung ghi mốc giây) và kế hoạch dựng tóm tắt.
Chấm theo checklist: 1) 3 giây đầu có giữ người xem không; 2) chữ / sticker / icon có che mặt người, che sản phẩm, chạm mép, nằm sau nút TikTok bên phải không; 3) hình mờ, rung, tối, lặp nhàm; 4) nhịp đổi hình có đoạn lê thê không; 5) minh hoạ có đúng ý đang nói không; 6) màu, độ nét có đồng bộ không; 7) màn kêu gọi có rõ không.
CHỈ báo lỗi THẬT nhìn thấy rõ, mỗi lỗi 1 câu cụ thể: giây nào, cái gì sai, nên sửa thế nào. Không bắt bẻ chuyện khẩu vị. Không có lỗi rõ -> pass = true, issues = []. Viết tiếng Việt.`;
const REVIEW_CHECK_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['pass', 'issues'],
  properties: { pass: { type: 'boolean' }, issues: { type: 'array', items: { type: 'string' } } },
} as const;

export function chatFailHint(raw: string): string {
  if (/quá lâu|hết .*giây|hết thời gian|abort/i.test(raw)) return 'AI phản hồi quá lâu. Gửi lại yêu cầu, hoặc tách thành 2-3 yêu cầu nhỏ.';
  if (/cắt giữa chừng|quá dài/i.test(raw)) return 'Yêu cầu khiến kịch bản quá dài. Tách thành vài yêu cầu nhỏ (mỗi lần 1 việc).';
  if (/credit|balance|từ chối khoá|api key|khoá claude/i.test(raw)) return 'Tài khoản AI của Lumio đang có sự cố — báo Lumio.';
  if (/overloaded|quá tải|529|rate limit/i.test(raw)) return 'Máy chủ AI đang quá tải — thử lại sau vài phút.';
  if (/nhiều đoạn cắt/i.test(raw)) return 'Video này có rất nhiều đoạn cắt nên AI chỉ sửa từng việc nhỏ. Hãy gửi 1 yêu cầu mỗi lần (vd: “thêm chữ ‘GIẢM 10%’ ở giây 5”); cắt / xén đoạn thì làm trực tiếp trên timeline.';
  if (/mất nhiều nội dung/i.test(raw)) return 'AI định viết lại cả video và làm mất cảnh / chữ / nhạc — bản cũ được giữ nguyên. Hãy yêu cầu từng việc nhỏ, nói rõ chỗ cần đổi.';
  return 'Hãy nói cụ thể hơn (vd: “cắt từ giây 12 đến giây 15”, “đổi chữ ở giây 5 thành …”).';
}

export function isSmallEdit(text: string, images: number, review: boolean): boolean {
  if (review || images > 0) return false;
  const t = text.trim();
  if (t.length > 240) return false;
  return !/(dựng lại|làm lại|toàn bộ|tất cả cảnh|ý tưởng|kịch bản mới|viết lại|đổi hết|sáng tạo|redo|rebuild|from scratch)/i.test(t);
}

export function lostContent(before: EditScript, after: EditScript, text: string): boolean {
  if (/(bỏ|xoá|xóa|tắt|gỡ|remove|delete|ngắn lại|rút gọn|cắt bớt)/i.test(text)) return false;
  const clips = (s: EditScript) => s.scenes.reduce((n, sc) => n + sc.clips.length, 0);
  if (clips(after) < clips(before) * 0.7) return true;
  if ((after.callouts?.length ?? 0) < (before.callouts?.length ?? 0) * 0.6) return true;
  if (before.audio.music && !after.audio.music) return true;
  if (before.captions.enabled && !after.captions.enabled) return true;
  return false;
}
