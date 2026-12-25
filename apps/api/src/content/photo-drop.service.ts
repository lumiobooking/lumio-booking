import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser, resolveTenantScope } from '../common/tenant/tenant-context';
import { UploadsService } from '../uploads/uploads.service';
import { AutopilotService } from './autopilot.service';
import { AUTOPILOT_KEY, BIN_MAX, captionLanguage, cleanSettings } from './autopilot';
import { CODE_LEN, DROP_KEY, DROP_PER_DAY, cleanDrop, isCode, makeCode, type DropSetting } from './photo-drop';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;

/** rt482 — the counter QR that sends a photo into the salon's own bin. See photo-drop.ts. */
@Injectable()
export class PhotoDropService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly uploads: UploadsService, private readonly autopilot: AutopilotService) {}
  private get db(): Row { return this.prisma as Row; }

  private scope(user: AuthenticatedUser): string {
    const id = resolveTenantScope(user);
    if (!id) throw new NotFoundException('No tenant context');
    return id;
  }
  private async row(tenantId: string): Promise<DropSetting | null> {
    const r: Row = await this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: DROP_KEY } } }).catch(() => null);
    return cleanDrop(r?.value);
  }
  private async save(tenantId: string, v: DropSetting) {
    await this.db.setting.upsert({ where: { tenantId_key: { tenantId, key: DROP_KEY } }, create: { tenantId, key: DROP_KEY, value: v as never }, update: { value: v as never } });
  }
  private url(code: string) { return `${process.env.PUBLIC_WEB_URL || 'https://lumiobooking.com'}/gui-anh/${code}`; }

  /**
   * rt676 — the counter link for a tenant the caller has ALREADY resolved (the plan link's token, the owner's own
   * login): made on first ask, never looked up from anything the request carries. The owner hands it to the staff.
   */
  async linkFor(tenantId: string): Promise<{ url: string; enabled: boolean }> {
    let v = await this.row(tenantId);
    if (!v) { v = { code: makeCode(randomBytes(CODE_LEN)), enabled: true, createdAt: new Date().toISOString() }; await this.save(tenantId, v); }
    return { url: this.url(v.code), enabled: v.enabled };
  }

  /** The salon's link (made on first ask), and how many photos came through it in the last 30 days. */
  async view(user: AuthenticatedUser) {
    const tenantId = this.scope(user);
    let v = await this.row(tenantId);
    if (!v) { v = { code: makeCode(randomBytes(CODE_LEN)), enabled: true, createdAt: new Date().toISOString() }; await this.save(tenantId, v); }
    const since = new Date(Date.now() - 30 * 86400_000);
    const [got, ready] = await Promise.all([
      this.db.autopilotAsset.count({ where: { tenantId, sourceRef: 'drop', createdAt: { gte: since } } }).catch(() => 0),
      this.db.autopilotAsset.count({ where: { tenantId, status: 'ready' } }).catch(() => 0),
    ]);
    return { url: this.url(v.code), enabled: v.enabled, received30: Number(got) || 0, ready: Number(ready) || 0 };
  }

  /** Turn the QR on or off, or replace it (the old one stops working at once). This salon's own row only. */
  async update(user: AuthenticatedUser, body: { enabled?: unknown; rotate?: unknown }) {
    const tenantId = this.scope(user);
    const cur = (await this.row(tenantId)) ?? { code: makeCode(randomBytes(CODE_LEN)), enabled: true, createdAt: new Date().toISOString() };
    const next: DropSetting = { ...cur };
    if (typeof body?.enabled === 'boolean') next.enabled = body.enabled;
    if (body?.rotate === true) { next.code = makeCode(randomBytes(CODE_LEN)); next.createdAt = new Date().toISOString(); }
    await this.save(tenantId, next);
    await this.audit.log({ tenantId, userId: user.userId, action: body?.rotate === true ? 'photo_drop.rotated' : 'photo_drop.settings', resourceType: 'setting', resourceId: DROP_KEY, metadata: { enabled: next.enabled } });
    return { url: this.url(next.code), enabled: next.enabled };
  }

  /** The code is looked up, never parsed: it is in one salon's row or in none. */
  private async tenantOf(code: string): Promise<string> {
    if (!isCode(code)) throw new NotFoundException('Mã không còn dùng được. Hỏi quầy mã mới nhé.');
    const hit: Row = await this.db.setting.findFirst({ where: { key: DROP_KEY, value: { path: ['code'], equals: code } }, select: { tenantId: true, value: true } }).catch(() => null);
    const v = cleanDrop(hit?.value);
    if (!hit?.tenantId || !v || v.code !== code || !v.enabled) throw new NotFoundException('Mã không còn dùng được. Hỏi quầy mã mới nhé.');
    return hit.tenantId;
  }

  /** What the phone page shows: the salon's name and the language of its market — nothing else. */
  async info(code: string) {
    const tenantId = await this.tenantOf(code);
    const t: Row = await this.db.tenant.findUnique({ where: { id: tenantId }, select: { name: true, market: true, region: true } });
    // rt675: the page and the sheet printed for the counter speak the language of the shop's market (the same rule as its posts)
    const ap: Row = await Promise.resolve().then(() => this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: AUTOPILOT_KEY } } })).catch(() => null);
    const lang = captionLanguage(cleanSettings(ap?.value ?? {}).language, { market: t?.market, region: t?.region, name: t?.name });
    return { salon: String(t?.name ?? ''), lang };
  }

  /** One photo from the counter into this salon's bin. */
  async receive(code: string, dataUrl: unknown) {
    const tenantId = await this.tenantOf(code);
    const day = new Date(Date.now() - 86400_000);
    const [today, waiting] = await Promise.all([
      this.db.autopilotAsset.count({ where: { tenantId, sourceRef: 'drop', createdAt: { gte: day } } }).catch(() => 0),
      this.db.autopilotAsset.count({ where: { tenantId, status: { in: ['new', 'ready', 'rejected'] } } }).catch(() => 0),
    ]);
    if (today >= DROP_PER_DAY) throw new BadRequestException('Hôm nay tiệm đã gửi đủ ảnh rồi. Mai gửi tiếp nhé.');
    if (waiting >= BIN_MAX) throw new BadRequestException('Kho ảnh của tiệm đang đầy. Lumio sẽ dùng bớt rồi mở lại.');
    const url = await this.uploads.uploadDataUrl(tenantId, String(dataUrl ?? ''));
    const row: Row = await this.db.autopilotAsset.create({ data: { tenantId, url, mediaType: 'photo', source: 'bin', sourceRef: 'drop', createdBy: null } });
    await this.audit.log({ tenantId, userId: null as never, action: 'photo_drop.received', resourceType: 'autopilot_asset', resourceId: row.id, metadata: { via: 'counter_qr' } });
    void this.autopilot.readAsset(tenantId, row.id).catch(() => undefined);
    return { ok: true };
  }
}
