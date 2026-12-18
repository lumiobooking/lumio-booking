import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import * as crypto from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { PlatformConfigService } from '../billing/platform-config.service';
import { AuthenticatedUser, resolveTenantScope } from '../common/tenant/tenant-context';
import { oauthBase } from '../common/public-url.util';
import { decryptSecret, encryptSecret, encConfigured } from '../payments-hub/crypto.util';
import { maskKey } from '../growth/visibility.service';
import {
  IG_DIRECT_KEY, IG_GRAPH, alreadyLive, cleanIgDirect, igAuthorizeUrl, igTakenBy, needsRefresh, publicIg,
  type IgDirect, type RecentMedia,
} from './ig-direct';

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * rt500 — the salon's Instagram, connected with Instagram Login (no Facebook Page).
 * The token is encrypted at rest and never leaves the server.
 */
@Injectable()
export class IgDirectService {
  private readonly log = new Logger('IgDirect');
  constructor(private readonly prisma: PrismaService, private readonly platform: PlatformConfigService, private readonly audit: AuditService) {}

  private get db() { return this.prisma as unknown as Record<string, any>; } // eslint-disable-line @typescript-eslint/no-explicit-any

  // ---- config ------------------------------------------------------------------
  private async appId() { return ((await this.platform.get('instagram_app_id').catch(() => undefined)) ?? '').trim(); }
  private async appSecret() { return ((await this.platform.get('instagram_app_secret').catch(() => undefined)) ?? '').trim(); }
  redirectUri(): string { return `${oauthBase()}/api/instagram-direct/callback`; }
  private webBase(): string {
    const cors = (process.env.CORS_ORIGINS || '').split(',')[0].trim();
    return (process.env.PUBLIC_WEB_URL || cors || 'https://lumiobooking.com').replace(/\/$/, '');
  }
  private signingSecret(): string { return process.env.JWT_SECRET || process.env.APP_SECRET || 'lumio-ig-signing-dev'; }
  private tenantOf(user: AuthenticatedUser): string {
    const id = resolveTenantScope(user);
    if (!id) throw new NotFoundException('No tenant context');
    return id;
  }
  private signState(tenantId: string): string {
    const payload = Buffer.from(JSON.stringify({ t: tenantId, k: 'igd', exp: Date.now() + 600_000 })).toString('base64url');
    const sig = crypto.createHmac('sha256', this.signingSecret()).update(payload).digest('base64url');
    return `${payload}.${sig}`;
  }
  /** Public on purpose: the OAuth gate reads the salon from the state (common/oauth-gate.service). */
  verifyState(state: string): string | null {
    const [payload, sig] = (state || '').split('.');
    if (!payload || !sig) return null;
    const expect = crypto.createHmac('sha256', this.signingSecret()).update(payload).digest('base64url');
    if (sig.length !== expect.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expect))) return null;
    try {
      const d = JSON.parse(Buffer.from(payload, 'base64url').toString()) as { t: string; k?: string; exp: number };
      return d.k === 'igd' && d.exp && Date.now() <= d.exp ? d.t : null;
    } catch { return null; }
  }

  // ---- storage -------------------------------------------------------------------
  async read(tenantId: string): Promise<IgDirect | null> {
    const row: Row | null = await this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: IG_DIRECT_KEY } } }).catch(() => null);
    return cleanIgDirect(row?.value ?? null);
  }
  private async write(tenantId: string, v: IgDirect | null) {
    const value = (v ?? {}) as never;
    await this.db.setting.upsert({ where: { tenantId_key: { tenantId, key: IG_DIRECT_KEY } }, create: { tenantId, key: IG_DIRECT_KEY, value }, update: { value } });
  }
  private async pageIg(tenantId: string): Promise<{ igId: string | null; igUsername: string | null } | null> {
    const pg: Row | null = await this.db.messengerPage.findFirst({ where: { tenantId }, orderBy: { createdAt: 'asc' }, select: { igId: true, igUsername: true } }).catch(() => null);
    return pg ? { igId: pg.igId ?? null, igUsername: pg.igUsername ?? null } : null;
  }

  // ---- the salon's screen ------------------------------------------------------------
  async status(user: AuthenticatedUser) {
    const tenantId = this.tenantOf(user);
    return { ...publicIg(await this.read(tenantId), await this.pageIg(tenantId)), configured: Boolean((await this.appId()) && (await this.appSecret())) };
  }

  async authUrl(user: AuthenticatedUser) {
    const tenantId = this.tenantOf(user);
    const id = await this.appId();
    if (!id || !(await this.appSecret())) throw new BadRequestException('Nền tảng chưa cấu hình Instagram App (Super Admin › Thanh toán & khoá › Instagram). Báo đội Lumio.');
    if (!encConfigured()) throw new BadRequestException('Máy chủ chưa có khoá mã hoá (PAYMENT_ENC_KEY) để cất token an toàn. Báo đội Lumio.');
    return { url: igAuthorizeUrl({ appId: id, redirectUri: this.redirectUri(), state: this.signState(tenantId) }) };
  }

  async disconnect(user: AuthenticatedUser) {
    const tenantId = this.tenantOf(user);
    await this.write(tenantId, null);
    await this.audit.log({ tenantId, userId: user.userId, action: 'instagram_direct.disconnected', resourceType: 'setting', resourceId: IG_DIRECT_KEY });
    return { ok: true };
  }

  /** Instagram sends the browser back here. Returns where to send it next. */
  async callback(code: string, state: string, error?: string): Promise<string> {
    const back = (q: string) => `${this.webBase()}/salon/channels?${q}`;
    const tenantId = this.verifyState(state);
    if (!tenantId) return back('instagram=error&msg=invalid_state');
    if (error || !code) return back(`instagram=error&msg=${encodeURIComponent(error || 'no_code')}`);
    try {
      const [id, secret] = [await this.appId(), await this.appSecret()];
      // 1. code → short-lived token (one hour)
      const r1 = await fetch('https://api.instagram.com/oauth/access_token', {
        method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: id, client_secret: secret, grant_type: 'authorization_code', redirect_uri: this.redirectUri(), code: code.replace(/#_$/, '') }).toString(),
        signal: AbortSignal.timeout(20_000),
      });
      const j1 = (await r1.json().catch(() => ({}))) as Row;
      const short = String(j1.access_token ?? j1.data?.[0]?.access_token ?? '');
      if (!r1.ok || !short) { this.log.warn(`ig token exchange failed for ${tenantId}: ${r1.status} ${JSON.stringify(j1).slice(0, 200)}`); return back('instagram=error&msg=token_exchange_failed'); }
      // 2. short → long-lived token (60 days)
      const r2 = await fetch(`https://graph.instagram.com/access_token?grant_type=ig_exchange_token&client_secret=${encodeURIComponent(secret)}&access_token=${encodeURIComponent(short)}`, { signal: AbortSignal.timeout(20_000) });
      const j2 = (await r2.json().catch(() => ({}))) as Row;
      const token = String(j2.access_token ?? '');
      if (!r2.ok || !token) return back('instagram=error&msg=long_token_failed');
      // 3. who is it
      const r3 = await fetch(`${IG_GRAPH}/me?fields=user_id,username,account_type&access_token=${encodeURIComponent(token)}`, { signal: AbortSignal.timeout(20_000) });
      const me = (await r3.json().catch(() => ({}))) as Row;
      const igUserId = String(me.user_id ?? me.id ?? '');
      if (!r3.ok || !igUserId) return back('instagram=error&msg=profile_failed');
      if (me.account_type && !/BUSINESS|MEDIA_CREATOR|CREATOR/i.test(String(me.account_type))) return back('instagram=error&msg=not_professional');
      // one Instagram, one salon
      const other = await this.takenBy(tenantId, igUserId);
      if (other) {
        await this.audit.log({ tenantId, userId: null, action: 'instagram_direct.refused_account_in_use', resourceType: 'setting', resourceId: IG_DIRECT_KEY });
        return back('instagram=error&msg=account_in_use');
      }
      const now = new Date();
      await this.write(tenantId, {
        igUserId, username: String(me.username ?? ''), accountType: String(me.account_type ?? ''),
        tokenEnc: encryptSecret(token), expiresAt: j2.expires_in ? new Date(now.getTime() + Number(j2.expires_in) * 1000).toISOString() : null,
        connectedAt: now.toISOString(), refreshedAt: now.toISOString(),
      });
      await this.audit.log({ tenantId, userId: null, action: 'instagram_direct.connected', resourceType: 'setting', resourceId: IG_DIRECT_KEY, metadata: { username: me.username ?? null } });
      return back('instagram=connected');
    } catch (e) {
      this.log.error(`ig callback failed: ${String(e).slice(0, 200)}`);
      return back('instagram=error&msg=exception');
    }
  }

  /** Another salon (not a branch of the same owner) already has this Instagram — through Instagram Login or through its Page. */
  private async takenBy(tenantId: string, igUserId: string): Promise<string | null> {
    try {
      const me: Row | null = await this.db.tenant.findUnique({ where: { id: tenantId }, select: { accountGroupId: true } });
      const direct: Row[] = await this.db.setting.findMany({
        where: { key: IG_DIRECT_KEY, tenantId: { not: tenantId }, value: { path: ['igUserId'], equals: igUserId } },
        select: { tenantId: true, tenant: { select: { accountGroupId: true } } }, take: 5,
      });
      const pages: Row[] = await this.db.messengerPage.findMany({
        where: { igId: igUserId, tenantId: { not: tenantId } }, select: { tenantId: true, tenant: { select: { accountGroupId: true } } }, take: 5,
      }).catch(() => []);
      return igTakenBy(igUserId, { tenantId, groupId: me?.accountGroupId ?? null },
        [...direct, ...pages].map((r) => ({ tenantId: String(r.tenantId), groupId: r.tenant?.accountGroupId ?? null })));
    } catch (e) {
      this.log.warn(`ig in-use check failed for ${tenantId}: ${String(e).slice(0, 120)}`);
      return null;
    }
  }

  // ---- for publishing ----------------------------------------------------------------
  /**
   * The direct connection the publisher may use — only when the salon's Page
   * does not already carry an Instagram (then the Page path is used, never both).
   */
  async targetFor(tenantId: string): Promise<{ igId: string; username: string } | null> {
    const s = await this.read(tenantId);
    if (!s) return null;
    const pg = await this.pageIg(tenantId);
    if (pg?.igId) return null;
    return { igId: s.igUserId, username: s.username };
  }

  /** The token, refreshed when it nears its 60 days. Server-side only. */
  async tokenFor(tenantId: string): Promise<string | null> {
    const s = await this.read(tenantId);
    if (!s) return null;
    let token: string;
    try { token = decryptSecret(s.tokenEnc); } catch { return null; }
    if (needsRefresh(s)) {
      try {
        const r = await fetch(`https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(token)}`, { signal: AbortSignal.timeout(20_000) });
        const j = (await r.json().catch(() => ({}))) as Row;
        if (r.ok && j.access_token) {
          token = String(j.access_token);
          const now = new Date();
          await this.write(tenantId, { ...s, tokenEnc: encryptSecret(token), refreshedAt: now.toISOString(), expiresAt: j.expires_in ? new Date(now.getTime() + Number(j.expires_in) * 1000).toISOString() : s.expiresAt });
        }
      } catch (e) { this.log.warn(`ig refresh failed for ${tenantId}: ${String(e).slice(0, 120)}`); }
    }
    return token;
  }

  // ---- Super Admin: the Instagram app's keys ---------------------------------------------
  async keysStatus() {
    const [id, secret] = [await this.appId(), await this.appSecret()];
    return { appId: id ? maskKey(id, false) : null, appSecret: secret ? maskKey(secret) : null, redirectUri: this.redirectUri(), encryption: encConfigured() };
  }
  async saveKeys(user: AuthenticatedUser, dto: { appId?: unknown; appSecret?: unknown }) {
    if (user.role !== UserRole.SUPER_ADMIN) throw new ForbiddenException();
    const val = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 200) : undefined);
    await this.platform.setMany({ instagram_app_id: val(dto.appId), instagram_app_secret: val(dto.appSecret) });
    await this.audit.log({ tenantId: null, userId: user.userId, action: 'platform.instagram_app_keys_updated', resourceType: 'platform_config', resourceId: 'instagram_app' });
    return this.keysStatus();
  }
}

/** The latest media on an Instagram account — what the duplicate check compares against. Works on both hosts. */
export async function recentIgMedia(host: string, igId: string, token: string): Promise<RecentMedia[]> {
  try {
    const r = await fetch(`${host}/${encodeURIComponent(igId)}/media?fields=id,caption,timestamp,permalink&limit=10&access_token=${encodeURIComponent(token)}`, { signal: AbortSignal.timeout(15_000) });
    const j = (await r.json().catch(() => ({}))) as { data?: RecentMedia[] };
    return r.ok && Array.isArray(j.data) ? j.data : [];
  } catch { return []; }
}
export { alreadyLive };
