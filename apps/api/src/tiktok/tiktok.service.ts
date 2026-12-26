import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as crypto from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedUser, resolveTenantScope } from '../common/tenant/tenant-context';
import {
  TIKTOK_KEY, TIKTOK_DEFAULTS, tiktokTakenBy, forNewAccount, handleOf, TIKTOK_FILE_MAX_BYTES, TIKTOK_WHOLE_FETCH_MAX, type TikTokSettings, type TikTokPostOptions, type CreatorInfo,
  tiktokAuthorizeUrl, settingsFromToken, parseCreatorInfo, publicTikTok, accessStale, needsReconnect, targetOf,
  initBody, chunkPlan, explainTikTokError, tiktokViewLink, readPublishStatus,
  isReplayedCallback,
} from './tiktok';
import { oauthBase } from '../common/public-url.util';

const OPEN = 'https://open.tiktokapis.com/v2';

/**
 * The client's TikTok account, held by Lumio on the client's say-so.
 *
 * One OAuth grant per salon, stored as a Setting row like the Google one —
 * the salon connects from its own phone, the token lives here, the sweep
 * uses it at post time. The token never reaches a browser and never sits
 * on a post row (see social-publish's isolation rules): everything that
 * needs it comes through this service with a tenantId.
 */
@Injectable()
export class TikTokService {
  private readonly logger = new Logger('TikTok');
  constructor(private readonly prisma: PrismaService) {}

  // ---- config ----------------------------------------------------------------
  private clientKey(): string { return process.env.TIKTOK_CLIENT_KEY || ''; }
  private clientSecret(): string { return process.env.TIKTOK_CLIENT_SECRET || ''; }
  private apiBase(): string {
    return (process.env.PUBLIC_API_URL || process.env.RENDER_EXTERNAL_URL || 'https://lumio-api-uqm6.onrender.com').replace(/\/$/, '');
  }
  private webBase(): string {
    const cors = (process.env.CORS_ORIGINS || '').split(',')[0].trim();
    return (process.env.PUBLIC_WEB_URL || cors || 'https://lumiobooking.com').replace(/\/$/, '');
  }
  /**
   * Where TikTok sends the browser back.
   *
   * Its OWN env var, not apiBase(): TikTok will only accept a redirect URI
   * that sits under a URL property you have verified in the developer
   * portal, and a Render hostname (…onrender.com) can never be verified —
   * nobody can put a DNS record on somebody else's domain. So this points
   * at a subdomain of the agency's own domain (api.lumiobooking.com →
   * Render custom domain), while PUBLIC_API_URL stays exactly as it is and
   * the Meta and Google callbacks registered against it keep working.
   */
  private redirectUri(): string {
    const own = (process.env.TIKTOK_REDIRECT_URI || '').trim().replace(/\/+$/, '');
    return own || `${oauthBase()}/api/tiktok/callback`;
  }
  /** PULL_FROM_URL only works from a domain verified in the developer portal; off until it is. */
  private pullFromUrl(): boolean { return /^(1|true|yes)$/i.test(process.env.TIKTOK_PULL_FROM_URL || ''); }
  private signingSecret(): string { return process.env.JWT_SECRET || process.env.APP_SECRET || 'lumio-tiktok-signing-dev'; }

  private tenantId(user: AuthenticatedUser): string {
    const id = resolveTenantScope(user);
    if (!id) throw new NotFoundException('No tenant context');
    return id;
  }
  private signState(tenantId: string): string {
    const payload = Buffer.from(JSON.stringify({ t: tenantId, exp: Date.now() + 600_000 })).toString('base64url');
    const sig = crypto.createHmac('sha256', this.signingSecret()).update(payload).digest('base64url');
    return `${payload}.${sig}`;
  }
  private verifyState(state: string): string | null {
    const [payload, sig] = (state || '').split('.');
    if (!payload || !sig) return null;
    const expect = crypto.createHmac('sha256', this.signingSecret()).update(payload).digest('base64url');
    if (sig.length !== expect.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expect))) return null;
    try {
      const data = JSON.parse(Buffer.from(payload, 'base64url').toString()) as { t: string; exp: number };
      if (!data.exp || Date.now() > data.exp) return null;
      return data.t;
    } catch { return null; }
  }

  // ---- settings --------------------------------------------------------------
  async getSettings(tenantId: string): Promise<TikTokSettings> {
    const row = await this.prisma.setting.findUnique({ where: { tenantId_key: { tenantId, key: TIKTOK_KEY } } }).catch(() => null);
    const v = (row?.value ?? {}) as Partial<TikTokSettings>;
    return { ...TIKTOK_DEFAULTS, ...v };
  }
  private async writeSettings(tenantId: string, patch: Partial<TikTokSettings>): Promise<TikTokSettings> {
    const cur = await this.getSettings(tenantId);
    const next = { ...cur, ...patch };
    await this.prisma.setting.upsert({
      where: { tenantId_key: { tenantId, key: TIKTOK_KEY } },
      update: { value: next as unknown as Prisma.InputJsonValue },
      create: { tenantId, key: TIKTOK_KEY, value: next as unknown as Prisma.InputJsonValue },
    });
    return next;
  }

  /** What the screen shows. No token ever leaves here. */
  async status(user: AuthenticatedUser) {
    const tenantId = this.tenantId(user);
    const s = await this.getSettings(tenantId);
    return {
      ...publicTikTok(s),
      clientConfigured: Boolean(this.clientKey() && this.clientSecret()),
      redirectUri: this.redirectUri(),
    };
  }

  /** The planner's view of the connection — null when there is none. */
  async targetFor(tenantId: string) {
    const s = await this.getSettings(tenantId).catch(() => null);
    return targetOf(s);
  }

  // ---- OAuth -------------------------------------------------------------------
  async authUrl(user: AuthenticatedUser): Promise<{ url: string }> {
    const tenantId = this.tenantId(user);
    if (!this.clientKey() || !this.clientSecret()) {
      throw new BadRequestException('Nền tảng chưa cấu hình TikTok (thiếu TIKTOK_CLIENT_KEY). Báo đội Lumio.');
    }
    return { url: tiktokAuthorizeUrl({ clientKey: this.clientKey(), redirectUri: this.redirectUri(), state: this.signState(tenantId) }) };
  }

  /** TikTok sends the browser back here with ?code&state. Returns where to send it next. */
  async callback(code: string, state: string, error?: string): Promise<string> {
    // Land on the channels hub — the one screen that shows every connection.
    const back = (q: string) => `${this.webBase()}/salon/channels?${q}`;
    const tenantId = this.verifyState(state);
    if (!tenantId) return back('tiktok=error&msg=invalid_state');
    if (error || !code) return back(`tiktok=error&msg=${encodeURIComponent(error || 'no_code')}`);
    try {
      const res = await fetch(`${OPEN}/oauth/token/`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_key: this.clientKey(), client_secret: this.clientSecret(),
          code, grant_type: 'authorization_code', redirect_uri: this.redirectUri(),
        }).toString(),
        signal: AbortSignal.timeout(20_000),
      });
      const data = (await res.json().catch(() => ({}))) as Parameters<typeof settingsFromToken>[1];
      const cur = await this.getSettings(tenantId);
      const next = settingsFromToken({ ...cur, connectedAt: '' }, data);
      if (!res.ok || !next) {
        // The same callback again — a reload of the page that was still
        // waiting — after this salon connected moments ago. TikTok refuses
        // the spent code; the connection itself is fine. See isReplayedCallback.
        if (isReplayedCallback(cur)) {
          this.logger.log(`tiktok callback replayed for ${tenantId} (already connected ${cur.connectedAt}) — treating as connected`);
          return back('tiktok=connected');
        }
        this.logger.warn(`tiktok token exchange failed for ${tenantId}: ${data.error ?? res.status} ${data.error_description ?? ''}`);
        return back(`tiktok=error&msg=${encodeURIComponent(data.error || (data.scope && !String(data.scope).includes('video.publish') ? 'scope_video_publish_missing' : 'token_exchange_failed'))}`);
      }
      // rt376: one TikTok account, one salon (or one owner's branches).
      const other = await this.takenBy(tenantId, next.openId);
      if (other) {
        this.logger.warn(`tiktok account already connected to tenant ${other}; refused for ${tenantId}`);
        await this.audit(tenantId, null, 'tiktok.refused_account_in_use');
        return back('tiktok=error&msg=account_in_use');
      }
      // Save the connection and send the browser back NOW. The name, avatar
      // and posting options are fetched behind the redirect: they used to be
      // awaited here, two more TikTok round-trips (up to 20 s each) during
      // which the page sat blank — long enough that people reloaded it.
      // rt387: a different account than before starts clean — never the old account's name or @handle.
      const base = forNewAccount(cur, next.openId);
      const saved = await this.writeSettings(tenantId, {
        ...next,
        displayName: base.displayName || '',
        username: base.username || '',
        avatarUrl: base.avatarUrl || '',
        creator: base.creator,
      });
      await this.audit(tenantId, null, 'tiktok.connected');
      void this.fillProfile(tenantId, saved).catch((e) => this.logger.warn(`tiktok profile fill failed for ${tenantId}: ${String(e).slice(0, 120)}`));
      return back('tiktok=connected');
    } catch (e) {
      this.logger.error(`tiktok callback failed: ${String(e)}`);
      return back('tiktok=error&msg=exception');
    }
  }

  /**
   * Who the account is (name, avatar) and what it may post (creator_info),
   * fetched after the connect redirect. Only written if the connection it was
   * started for is still the current one — a disconnect or a different
   * account connected in the meantime is never overwritten.
   */
  private async fillProfile(tenantId: string, saved: TikTokSettings): Promise<void> {
    const me = await this.userInfo(saved.accessToken).catch(() => null);
    const now = await this.getSettings(tenantId);
    if (now.accessToken !== saved.accessToken) return;
    const filled = (me?.display_name || me?.avatar_url)
      ? await this.writeSettings(tenantId, {
        displayName: me?.display_name || now.displayName || '',
        avatarUrl: me?.avatar_url || now.avatarUrl || '',
      })
      : now;
    await this.refreshCreatorInfo(tenantId, filled).catch(() => undefined);
  }

  /** Another salon already connected to this TikTok account (not a branch of the same owner)? */
  private async takenBy(tenantId: string, openId: string): Promise<string | null> {
    if (!openId) return null;
    try {
      const me = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { accountGroupId: true } });
      const rows = await this.prisma.setting.findMany({
        where: { key: TIKTOK_KEY, tenantId: { not: tenantId }, value: { path: ['openId'], equals: openId } },
        select: { tenantId: true, value: true, tenant: { select: { accountGroupId: true } } },
        take: 5,
      });
      return tiktokTakenBy(openId, { tenantId, groupId: me?.accountGroupId ?? null },
        rows.map((r) => ({ tenantId: r.tenantId, groupId: r.tenant?.accountGroupId ?? null, value: r.value })));
    } catch (e) {
      // The check could not run: do not block the owner's own connect on it.
      this.logger.warn(`tiktok account-in-use check failed for ${tenantId}: ${String(e).slice(0, 120)}`);
      return null;
    }
  }

  async disconnect(user: AuthenticatedUser) {
    const tenantId = this.tenantId(user);
    const s = await this.getSettings(tenantId);
    if (s.accessToken) {
      await fetch(`${OPEN}/oauth/revoke/`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_key: this.clientKey(), client_secret: this.clientSecret(), token: s.accessToken }).toString(),
        signal: AbortSignal.timeout(10_000),
      }).catch(() => undefined);
    }
    // rt387: nothing of the old account survives a disconnect (its name used to stick to the next one)
    await this.writeSettings(tenantId, { ...TIKTOK_DEFAULTS });
    await this.audit(tenantId, user.userId, 'tiktok.disconnected');
    return this.status(user);
  }

  /**
   * Who this TikTok account is, for the name the guidelines want on screen.
   *
   * ONLY THE FIELDS `user.info.basic` ACTUALLY GRANTS.
   *
   * This asked for `username` as well, which belongs to `user.info.profile` —
   * a scope this app does not hold and must not request, because TikTok's
   * review penalises scopes the product cannot justify. Asking for one field
   * outside the granted scope does not return the other fields minus that
   * one: TikTok rejects the WHOLE call. So `display_name` never arrived
   * either, the settings kept an empty name, and the channels card fell back
   * to printing the literal word "TikTok" as though that were the account.
   *
   * Which is also an audit failure: Content Sharing Guidelines require the
   * creator's nickname to be shown before publishing, and "TikTok" is not a
   * nickname. The bug was invisible because the caller swallowed the error.
   * It no longer does — a failure is logged with what TikTok said.
   */
  private async userInfo(accessToken: string): Promise<{ display_name?: string; avatar_url?: string } | null> {
    const res = await fetch(`${OPEN}/user/info/?fields=open_id,display_name,avatar_url`, {
      headers: { authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(10_000),
    });
    const j = (await res.json().catch(() => ({}))) as {
      data?: { user?: { display_name?: string; avatar_url?: string } };
      error?: { code?: string; message?: string };
    };
    const user = j.data?.user ?? null;
    if (!user) {
      this.logger.warn(`tiktok user/info returned no user (${res.status} ${j.error?.code ?? ''} ${j.error?.message ?? ''})`);
    }
    return user;
  }

  /** A live access token for this tenant, refreshed when its 24 hours are nearly up. */
  private async accessToken(tenantId: string): Promise<{ token: string; s: TikTokSettings }> {
    let s = await this.getSettings(tenantId);
    if (!s.connected || !s.refreshToken) throw new BadRequestException('Tiệm chưa kết nối TikTok.');
    if (needsReconnect(s)) throw new BadRequestException('Kết nối TikTok đã hết hạn — bấm "Kết nối lại TikTok".');
    if (!accessStale(s)) return { token: s.accessToken, s };
    const res = await fetch(`${OPEN}/oauth/token/`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_key: this.clientKey(), client_secret: this.clientSecret(),
        grant_type: 'refresh_token', refresh_token: s.refreshToken,
      }).toString(),
      signal: AbortSignal.timeout(20_000),
    });
    const data = (await res.json().catch(() => ({}))) as Parameters<typeof settingsFromToken>[1];
    const next = settingsFromToken(s, { ...data, scope: data.scope ?? 'user.info.basic,video.publish' });
    if (!res.ok || !next) {
      const msg = `TikTok không làm mới được quyền (${data.error ?? res.status}). Bấm "Kết nối lại TikTok".`;
      await this.writeSettings(tenantId, { lastError: msg });
      throw new BadRequestException(msg);
    }
    s = await this.writeSettings(tenantId, next);
    return { token: s.accessToken, s };
  }

  // ---- creator info -------------------------------------------------------------

  /**
   * What this account may post: privacy levels, longest video, whether
   * comments/duet/stitch are off. Cached an hour on the connection; the
   * composer reads it to draw the dropdown, the sweep re-checks before
   * sending because TikTok requires it.
   */
  async refreshCreatorInfo(tenantId: string, pre?: TikTokSettings): Promise<CreatorInfo | null> {
    const { token } = await this.accessToken(tenantId);
    void pre;
    const res = await fetch(`${OPEN}/post/publish/creator_info/query/`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json; charset=UTF-8' },
      signal: AbortSignal.timeout(15_000),
    });
    const j = await res.json().catch(() => ({})) as { error?: { code?: string; message?: string } };
    const info = parseCreatorInfo(j);
    if (!res.ok || !info || (j.error?.code && j.error.code !== 'ok')) {
      const msg = explainTikTokError(j.error?.code, j.error?.message);
      await this.writeSettings(tenantId, { lastError: msg });
      throw new BadRequestException(msg);
    }
    // The nickname rides along with the creator card. Saved onto the
    // connection too, so the channels screen — which does not read the
    // creator card — stops showing an account with no name.
    const cur = await this.getSettings(tenantId);
    await this.writeSettings(tenantId, {
      creator: info,
      lastError: null,
      displayName: cur.displayName || info.nickname || '',
      username: info.username || cur.username || '',
      avatarUrl: cur.avatarUrl || info.avatarUrl || '',
    });
    return info;
  }

  async creatorInfo(user: AuthenticatedUser) {
    const tenantId = this.tenantId(user);
    const info = await this.refreshCreatorInfo(tenantId);
    return { creator: info };
  }

  /** rt682: what this shop's account may post, for the plan's approval panel — the same hour-old cache the composer uses. This tenant's connection only. */
  creatorFor(tenantId: string): Promise<CreatorInfo | null> { return this.freshCreator(tenantId).catch(() => null); }

  private async freshCreator(tenantId: string): Promise<CreatorInfo | null> {
    const s = await this.getSettings(tenantId);
    const age = s.creator ? Date.now() - Date.parse(s.creator.checkedAt) : Infinity;
    if (s.creator && age < 60 * 60 * 1000) return s.creator;
    return this.refreshCreatorInfo(tenantId).catch(() => s.creator);
  }

  // ---- publishing ---------------------------------------------------------------

  /**
   * One video to the client's TikTok, the way the sweep calls it.
   *
   * creator_info first (TikTok requires it, and the privacy level has to be
   * one the account allows today), then init — PULL_FROM_URL when the media
   * host is verified in the portal, else the file is fetched and PUT in
   * chunks — then status/fetch until TikTok says complete or failed. The
   * publish id is returned even when processing is still running: TikTok
   * finishes in the background and the post shows up minutes later.
   */
  async publish(tenantId: string, input: { caption: string; videoUrl: string; opts: TikTokPostOptions }): Promise<{ publishId: string; postId: string | null; url: string | null; urlKind: 'post' | 'profile' | null; pending: boolean }> {
    const { token, s } = await this.accessToken(tenantId);
    const creator = await this.freshCreator(tenantId);
    if (creator && creator.privacyOptions.length && !creator.privacyOptions.includes(input.opts.privacy)) {
      throw new BadRequestException(explainTikTokError('privacy_level_option_mismatch'));
    }

    const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json; charset=UTF-8' };
    const init = async (body: unknown) => {
      const res = await fetch(`${OPEN}/post/publish/video/init/`, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(30_000) });
      const j = await res.json().catch(() => ({})) as { data?: { publish_id?: string; upload_url?: string }; error?: { code?: string; message?: string } };
      return { res, j };
    };

    let publishId = '';
    let pulled = false;
    if (this.pullFromUrl()) {
      const { res, j } = await init(initBody(input.caption, input.opts, { kind: 'url', url: input.videoUrl }));
      if (res.ok && j.data?.publish_id && (!j.error?.code || j.error.code === 'ok')) { publishId = j.data.publish_id; pulled = true; }
      else if (j.error?.code !== 'url_ownership_unverified') throw new BadRequestException(explainTikTokError(j.error?.code, j.error?.message));
      // url_ownership_unverified: fall through to the upload path below.
    }

    if (!pulled) {
      // The file's size first, then the pieces one at a time: a phone clip
      // is fetched whole, a big export is read in 64 MB HTTP ranges from
      // the host and handed on, so the process never holds the whole thing.
      const src = await this.videoSource(input.videoUrl);
      const plan = chunkPlan(src.size);
      const { res, j } = await init(initBody(input.caption, input.opts, { kind: 'file', size: src.size, chunkSize: plan.chunkSize, chunks: plan.chunks }));
      if (!res.ok || !j.data?.publish_id || !j.data.upload_url || (j.error?.code && j.error.code !== 'ok')) {
        throw new BadRequestException(explainTikTokError(j.error?.code, j.error?.message));
      }
      publishId = j.data.publish_id;
      for (const [start, end] of plan.ranges) {
        const part = await src.read(start, end);
        const up = await fetch(j.data.upload_url, {
          method: 'PUT',
          headers: {
            'content-type': 'video/mp4',
            'content-length': String(part.length),
            'content-range': `bytes ${start}-${end}/${src.size}`,
          },
          // A fresh Uint8Array over an ArrayBuffer: `Buffer` is typed over
          // ArrayBufferLike and fetch's BodyInit will not take it as-is.
          body: new Uint8Array(part),
          signal: AbortSignal.timeout(120_000),
        });
        if (!up.ok && up.status !== 206) {
          throw new BadRequestException(`TikTok không nhận được file (HTTP ${up.status} khi tải lên đoạn ${start}-${end}).`);
        }
      }
    }

    // Wait a little for TikTok to process — a phone-length clip is usually
    // through in under a minute. Past that the sweep records "pending" and
    // the post appears on its own.
    const deadline = Date.now() + 90_000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 5_000));
      const st = await fetch(`${OPEN}/post/publish/status/fetch/`, { method: 'POST', headers, body: JSON.stringify({ publish_id: publishId }), signal: AbortSignal.timeout(15_000) })
        .then((r) => r.json()).catch(() => null);
      const read = readPublishStatus(st);
      if (read.ok) {
        const postId = read.postIds[0] ?? null;
        // A private post has no public id and therefore no video link; the
        // profile is where its owner can actually find it. See tiktokViewLink.
        const handle = handleOf(s);
        const link = tiktokViewLink(handle, postId);
        return { publishId, postId, url: link?.url ?? null, urlKind: link?.kind ?? null, pending: false };
      }
      if (read.done) throw new BadRequestException(explainTikTokError(read.failReason, `publish ${publishId}`));
    }
    return { publishId, postId: null, url: null, urlKind: null, pending: true };
  }

  /**
   * The video on the public host, as something that can be read a piece at
   * a time. Small files are fetched once and sliced; big ones are read by
   * HTTP Range so the process holds one 64 MB piece, not a gigabyte.
   */
  private async videoSource(url: string): Promise<{ size: number; read: (start: number, end: number) => Promise<Buffer> }> {
    const head = await fetch(url, { method: 'HEAD', redirect: 'follow', signal: AbortSignal.timeout(20_000) }).catch(() => null);
    let size = Number(head?.headers.get('content-length') || 0);
    let ranges = /bytes/i.test(head?.headers.get('accept-ranges') || '');
    if (!head?.ok || !size) {
      // Some hosts answer HEAD badly. A one-byte range GET tells us both things.
      const probe = await fetch(url, { headers: { range: 'bytes=0-0' }, redirect: 'follow', signal: AbortSignal.timeout(20_000) }).catch(() => null);
      if (!probe) throw new BadRequestException('Không tải được video từ link.');
      void probe.body?.cancel().catch(() => undefined);
      const cr = probe.headers.get('content-range') || '';
      const total = Number(cr.split('/')[1] || 0);
      if (probe.status === 206 && total) { size = total; ranges = true; }
      else if (probe.ok) size = Number(probe.headers.get('content-length') || 0);
      else throw new BadRequestException(`Không tải được video từ link (HTTP ${probe.status}).`);
    }
    if (!size) throw new BadRequestException('Không đọc được kích thước video từ link.');
    if (size > TIKTOK_FILE_MAX_BYTES) throw new BadRequestException(`Video nặng ${(size / 1048576).toFixed(0)} MB — tối đa 1 GB. Xuất lại 1080p (H.264).`);

    if (size <= TIKTOK_WHOLE_FETCH_MAX || !ranges) {
      if (!ranges && size > TIKTOK_WHOLE_FETCH_MAX) {
        throw new BadRequestException('Máy chủ chứa video không hỗ trợ tải từng phần; video quá 96 MB cần host khác hoặc xuất nhẹ hơn.');
      }
      const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(180_000) });
      if (!res.ok) throw new BadRequestException(`Không tải được video từ link (HTTP ${res.status}).`);
      const whole = Buffer.from(await res.arrayBuffer());
      if (!whole.length) throw new BadRequestException('File video rỗng.');
      return { size: whole.length, read: async (s, e) => whole.subarray(s, e + 1) };
    }
    return {
      size,
      read: async (start, end) => {
        const res = await fetch(url, { headers: { range: `bytes=${start}-${end}` }, redirect: 'follow', signal: AbortSignal.timeout(180_000) });
        if (res.status !== 206) throw new BadRequestException(`Máy chủ không trả về đoạn video ${start}-${end} (HTTP ${res.status}).`);
        const part = Buffer.from(await res.arrayBuffer());
        if (part.length !== end - start + 1) throw new BadRequestException('Đoạn video tải về không đủ dữ liệu — thử lại.');
        return part;
      },
    };
  }

  private async audit(tenantId: string, userId: string | null, action: string) {
    try {
      await this.prisma.auditLog.create({ data: { tenantId, userId: userId || null, action, resourceType: 'tiktok', resourceId: null } });
    } catch { /* audit is best-effort */ }
  }
}
