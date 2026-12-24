import { BadRequestException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { Readable } from 'stream';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { INDUSTRY_KEY, resolveIndustry } from '../common/industry';
import {
  LIBRARY_KEY, TENANT_KEY, USE_LABEL, chosenOf, cleanLibrary, cleanTemplate, cleanTenant, forDrawing, pickFor,
  type DesignTemplate, type TemplateUse, type TenantTemplates,
} from './design-templates';

type Row = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const HTTPS = /^https:\/\//i;

/**
 * rt590 — the template shelves. Lumio's library is platform config (one row,
 * written by Lumio staff only); a salon's choices and its own templates are a
 * setting of that salon, read and written only through the caller's tenant.
 */
@Injectable()
export class DesignTemplatesService {
  constructor(private readonly prisma: PrismaService, @Optional() private readonly audit?: AuditService) {}

  private get db(): Row { return this.prisma as Row; }

  private tenantOf(user: AuthenticatedUser): string {
    if (!user.tenantId) throw new BadRequestException('Thiếu tenant.');
    return user.tenantId;
  }
  private isLumio(user: AuthenticatedUser): boolean {
    return user.role === UserRole.SUPER_ADMIN || !!user.supportSession;
  }

  async library(): Promise<DesignTemplate[]> {
    const row: Row = await this.db.platformConfig.findUnique({ where: { key: LIBRARY_KEY } }).catch(() => null);
    try { return cleanLibrary(row?.value ? JSON.parse(String(row.value)) : []); } catch { return []; }
  }
  private async writeLibrary(list: DesignTemplate[]) {
    const value = JSON.stringify(list);
    await this.db.platformConfig.upsert({ where: { key: LIBRARY_KEY }, create: { key: LIBRARY_KEY, value }, update: { value } });
  }

  async tenantShelf(tenantId: string): Promise<TenantTemplates> {
    const row: Row = await this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: TENANT_KEY } } }).catch(() => null);
    return cleanTenant(row?.value ?? null);
  }
  private async writeShelf(tenantId: string, t: TenantTemplates) {
    await this.db.setting.upsert({
      where: { tenantId_key: { tenantId, key: TENANT_KEY } },
      create: { tenantId, key: TENANT_KEY, value: t as never }, update: { value: t as never },
    });
  }

  private async tradeOf(tenantId: string): Promise<string> {
    const t: Row = await this.db.tenant.findUnique({ where: { id: tenantId }, select: { businessType: true } }).catch(() => null);
    const ind: Row = await this.db.setting.findFirst({ where: { tenantId, key: INDUSTRY_KEY }, select: { value: true } }).catch(() => null);
    return String(resolveIndustry(ind?.value ?? null, t?.businessType ?? null) ?? '').toUpperCase();
  }

  /** The screen: the library (this salon's trade first), the salon's own, what is picked, which subjects have none. */
  async view(user: AuthenticatedUser) {
    const tenantId = this.tenantOf(user);
    const [lib, shelf, trade] = await Promise.all([this.library(), this.tenantShelf(tenantId), this.tradeOf(tenantId)]);
    const library = lib.filter((t) => !t.trade || t.trade === trade || this.isLumio(user))
      .sort((a, b) => Number(b.trade === trade) - Number(a.trade === trade) || a.name.localeCompare(b.name));
    const chosen = chosenOf(shelf, lib);
    const covered = new Set(chosen.map((t) => t.use));
    const missing = (Object.keys(USE_LABEL) as TemplateUse[]).filter((u) => u !== 'any' && !covered.has(u) && !covered.has('any'));
    return {
      trade, library, own: shelf.own, picked: shelf.picked, used: shelf.used, uses: USE_LABEL,
      missing, canEditLibrary: this.isLumio(user),
    };
  }

  async pick(user: AuthenticatedUser, id: unknown, on: unknown) {
    const tenantId = this.tenantOf(user);
    const lib = await this.library();
    const tid = String(id ?? '');
    if (!lib.some((t) => t.id === tid)) throw new NotFoundException('Không có mẫu này trong kho Lumio.');
    const shelf = await this.tenantShelf(tenantId);
    shelf.picked = on === false ? shelf.picked.filter((x) => x !== tid) : [...new Set([...shelf.picked, tid])];
    await this.writeShelf(tenantId, shelf);
    await this.audit?.log({ tenantId, userId: user.userId, action: on === false ? 'design.template_unpick' : 'design.template_pick', resourceType: 'design_template', resourceId: tid }).catch(() => undefined);
    return this.view(user);
  }

  /** Save a template: to this salon's own shelf, or (Lumio staff, `library: true`) to Lumio's library. */
  async save(user: AuthenticatedUser, body: Record<string, unknown>) {
    const tenantId = this.tenantOf(user);
    const toLibrary = body?.library === true;
    if (toLibrary && !this.isLumio(user)) throw new ForbiddenException('Chỉ team Lumio sửa kho mẫu chung.');
    const t = cleanTemplate({ ...(body?.template as object ?? {}), by: user.email ?? '', at: new Date().toISOString() }, toLibrary ? 'lumio' : 'salon', () => randomUUID());
    if (!t) throw new BadRequestException('Mẫu cần ảnh (https) và ít nhất một vùng ảnh hoặc tiêu đề.');
    if (toLibrary) {
      const lib = await this.library();
      const i = lib.findIndex((x) => x.id === t.id);
      if (i >= 0) lib[i] = t; else lib.push(t);
      await this.writeLibrary(lib);
    } else {
      const shelf = await this.tenantShelf(tenantId);
      const i = shelf.own.findIndex((x) => x.id === t.id);
      if (i >= 0) shelf.own[i] = t; else shelf.own.push(t);
      await this.writeShelf(tenantId, shelf);
    }
    await this.audit?.log({ tenantId, userId: user.userId, action: toLibrary ? 'design.library_save' : 'design.template_save', resourceType: 'design_template', resourceId: t.id }).catch(() => undefined);
    return this.view(user);
  }

  async remove(user: AuthenticatedUser, id: unknown, library: boolean) {
    const tenantId = this.tenantOf(user);
    const tid = String(id ?? '');
    if (library) {
      if (!this.isLumio(user)) throw new ForbiddenException('Chỉ team Lumio sửa kho mẫu chung.');
      await this.writeLibrary((await this.library()).filter((t) => t.id !== tid));
    } else {
      const shelf = await this.tenantShelf(tenantId);
      shelf.own = shelf.own.filter((t) => t.id !== tid);
      await this.writeShelf(tenantId, shelf);
    }
    await this.audit?.log({ tenantId, userId: user.userId, action: library ? 'design.library_delete' : 'design.template_delete', resourceType: 'design_template', resourceId: tid }).catch(() => undefined);
    return this.view(user);
  }

  /**
   * Up to three templates for one of this salon's posts, and they count as
   * used (so the next post leads with others). Nothing chosen → [].
   */
  async optionsFor(tenantId: string, use: TemplateUse) {
    const [lib, shelf] = await Promise.all([this.library(), this.tenantShelf(tenantId)]);
    const picks = pickFor(chosenOf(shelf, lib), use, shelf.used, 3);
    if (picks.length) {
      for (const t of picks.slice(0, 1)) shelf.used[t.id] = (shelf.used[t.id] ?? 0) + 1;
      await this.writeShelf(tenantId, shelf).catch(() => undefined);
    }
    return picks.map(forDrawing);
  }

  /**
   * A template picture's bytes from our own origin, so a canvas can draw it
   * and still export (a picture from another host taints the canvas). Only a
   * picture that is in Lumio's library or this salon's own shelf.
   */
  async imageBytes(tenantId: string | null, url: unknown): Promise<{ stream: Readable; type: string; length: number | null }> {
    const u = String(url ?? '');
    if (!HTTPS.test(u)) throw new NotFoundException('Không tìm thấy mẫu.');
    const lib = await this.library();
    const own = tenantId ? (await this.tenantShelf(tenantId)).own : [];
    if (![...lib, ...own].some((t) => t.image === u)) throw new NotFoundException('Không tìm thấy mẫu.');
    const res = await fetch(u, { signal: AbortSignal.timeout(60_000), redirect: 'follow' }).catch(() => null);
    if (!res || !res.ok || !res.body) throw new NotFoundException('Không tải được ảnh mẫu.');
    const len = Number(res.headers.get('content-length'));
    if (len > 25_000_000) throw new BadRequestException('Ảnh mẫu quá lớn.');
    const type = res.headers.get('content-type') || 'image/png';
    return { stream: Readable.fromWeb(res.body as never), type: /^image\//.test(type) ? type : 'image/png', length: Number.isFinite(len) && len > 0 ? len : null };
  }
}
