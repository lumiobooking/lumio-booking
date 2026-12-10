import { BadRequestException, Injectable, Logger, NotFoundException, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedUser, resolveTenantScope } from '../common/tenant/tenant-context';
import { CredentialStore } from './credential-store.service';
import { HelcimConnector } from './connectors/helcim.connector';
import { encConfigured } from './crypto.util';
import { isConnectedAccountId, newConnectedAccountId, partnerToken, readEvent, signupLink, verifierKey, verifyWebhook } from './helcim-partner';

/** Per-salon setting: { cid, status, at } — the connected-account id and how far signup got. */
export const HELCIM_SIGNUP_KEY = 'helcim_signup';
type SignupState = { cid: string; status: string; at: string };

/**
 * rt259 — a salon signs up for Helcim through Lumio, and its Helcim account
 * connects itself when Helcim approves it (no API key to copy). Every read and
 * write is one salon's: the link is made for the caller's tenant, and the
 * webhook finds the salon by the random id we gave only that salon.
 */
@Injectable()
export class HelcimPartnerService {
  private readonly logger = new Logger('HelcimPartner');

  constructor(
    private readonly prisma: PrismaService,
    private readonly creds: CredentialStore,
    private readonly helcim: HelcimConnector,
  ) {}

  private tid(user: AuthenticatedUser): string {
    const t = resolveTenantScope(user);
    if (!t) throw new NotFoundException('No tenant context');
    return t;
  }

  private async state(tenantId: string): Promise<SignupState | null> {
    const row = await this.prisma.setting.findUnique({ where: { tenantId_key: { tenantId, key: HELCIM_SIGNUP_KEY } } }).catch(() => null);
    const v = row?.value as Partial<SignupState> | null | undefined;
    return v && isConnectedAccountId(v.cid) ? { cid: v.cid, status: String(v.status ?? 'link'), at: String(v.at ?? '') } : null;
  }

  private async saveState(tenantId: string, s: SignupState) {
    await this.prisma.setting.upsert({
      where: { tenantId_key: { tenantId, key: HELCIM_SIGNUP_KEY } },
      create: { tenantId, key: HELCIM_SIGNUP_KEY, value: s as never },
      update: { value: s as never },
    });
  }

  private async audit(tenantId: string, userId: string | null, action: string, meta: Record<string, unknown>) {
    await this.prisma.auditLog.create({ data: { tenantId, userId: userId ?? undefined, action, resourceType: 'payment', metadata: meta as never } }).catch(() => undefined);
  }

  /** Where the salon stands, for its payments screen. Never returns the token or the cid. */
  async status(user: AuthenticatedUser) {
    const tenantId = this.tid(user);
    const [s, conn] = await Promise.all([
      this.state(tenantId),
      this.prisma.paymentConnection.findUnique({ where: { tenantId_provider: { tenantId, provider: 'helcim' } }, select: { status: true } }).catch(() => null),
    ]);
    return {
      available: !!partnerToken(),
      connected: conn?.status === 'ACTIVE',
      signup: s ? { status: s.status, at: s.at } : null,
    };
  }

  /** The salon's own Helcim signup link (made once, reused). Owner only (controller). */
  async signupLinkFor(user: AuthenticatedUser) {
    const tenantId = this.tid(user);
    const pt = partnerToken();
    if (!pt) throw new ServiceUnavailableException('Helcim signup is not set up yet (partner token missing).');
    let s = await this.state(tenantId);
    if (!s) {
      s = { cid: newConnectedAccountId(), status: 'link', at: new Date().toISOString() };
      await this.saveState(tenantId, s);
    }
    await this.audit(tenantId, user.userId, 'helcim.signup_link', {});
    return { url: signupLink(pt, s.cid) };
  }

  /**
   * Helcim's connected-account webhook. Verified before anything is read; the
   * salon is found ONLY by the cid we issued; an approved account's token is
   * stored encrypted for that salon and nowhere else.
   */
  async webhook(headers: { id?: string; timestamp?: string; signature?: string }, rawBody: Buffer | undefined) {
    const key = verifierKey();
    // Not configured yet: a 503 makes Helcim retry (up to ~32 h) instead of losing the event.
    if (!key) throw new ServiceUnavailableException('Helcim webhook verifier not configured');
    if (!rawBody?.length) throw new BadRequestException('Missing body');
    if (!verifyWebhook(key, headers, rawBody)) throw new UnauthorizedException('Bad signature');
    let body: unknown;
    try { body = JSON.parse(rawBody.toString('utf8')); } catch { throw new BadRequestException('Bad JSON'); }
    const ev = readEvent(body);
    if (!ev) return { ok: true, ignored: true };

    const row = await this.prisma.setting.findFirst({
      where: { key: HELCIM_SIGNUP_KEY, value: { path: ['cid'], equals: ev.connectedAccountId } },
      select: { tenantId: true },
    });
    if (!row) {
      this.logger.warn('Helcim webhook for an unknown connected account id');
      return { ok: true, ignored: true };
    }
    const tenantId = row.tenantId;
    const at = new Date().toISOString();

    if (ev.event === 'approved' && ev.apiToken) {
      if (!encConfigured()) throw new ServiceUnavailableException('PAYMENT_ENC_KEY not configured');
      const check = await this.helcim.verifyCredential(ev.apiToken, {}).catch(() => null);
      await this.creds.save(
        tenantId, 'helcim',
        { secret: ev.apiToken },
        check && check.ok ? check : { ok: true, currency: 'USD', capabilities: this.helcim.capabilities() } as never,
        'Helcim (đăng ký qua Lumio)',
      );
      await this.saveState(tenantId, { cid: ev.connectedAccountId, status: 'approved', at });
      await this.audit(tenantId, null, 'helcim.connected_via_signup', { verified: !!check?.ok });
      return { ok: true };
    }
    // rt394: approved but no usable API token (a simulated approval, or a token we
    // could not read). Say so — "approved" alone looked done while nothing was
    // connected. The salon finishes by pasting its API token on the same page.
    const status = ev.event === 'approved' ? 'approved_no_token' : ev.event;
    if (status === 'approved_no_token') this.logger.warn(`Helcim approved a salon's account without a usable apiToken (tenant ${tenantId})`);
    await this.saveState(tenantId, { cid: ev.connectedAccountId, status, at });
    await this.audit(tenantId, null, 'helcim.signup_event', { event: ev.event, hasToken: false });
    return { ok: true };
  }
}
