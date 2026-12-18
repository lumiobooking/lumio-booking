/**
 * rt500 — INSTAGRAM WITHOUT A FACEBOOK PAGE.
 *
 * Lumio connected Instagram only through the salon's Facebook Page (the
 * Page's linked professional account). A salon whose Instagram is not linked
 * to any Page had no way in. Meta's "Instagram API with Instagram Login"
 * (graph.instagram.com) lets a professional account (Business or Creator)
 * sign in directly and publish — photos, Reels, carousels — with the same
 * container → media_publish steps. Personal accounts cannot publish through
 * any API; they are told to switch to professional (free, in the app).
 *
 * Rules kept here, pure:
 *   - one Instagram account, one salon (or one owner's branches);
 *   - when the salon's Page already carries the same Instagram, the Page path
 *     is used and this one stays idle — never both;
 *   - before a post is tried again on Instagram, the account's latest media
 *     is read: a post that went live while its answer was lost is recognised
 *     and recorded, not published a second time.
 */
export const IG_DIRECT_KEY = 'instagram_direct';
export const IG_GRAPH = 'https://graph.instagram.com/' + (process.env.IG_GRAPH_VERSION || 'v21.0');
export const IG_SCOPES = ['instagram_business_basic', 'instagram_business_content_publish'];
/** Marks a publish target that goes through Instagram Login, not the Page. */
export const IG_DIRECT_PREFIX = 'igd:';

export interface IgDirect {
  igUserId: string;
  username: string;
  accountType: string;
  /** encrypted long-lived token (payments-hub/crypto.util) */
  tokenEnc: string;
  expiresAt: string | null;
  connectedAt: string;
  refreshedAt?: string | null;
}

export function igAuthorizeUrl(o: { appId: string; redirectUri: string; state: string }): string {
  const q = new URLSearchParams({
    client_id: o.appId, redirect_uri: o.redirectUri, response_type: 'code', scope: IG_SCOPES.join(','), state: o.state,
    // the Instagram login screen, not "continue with Facebook"
    enable_fb_login: '0', force_reauth: 'true',
  });
  return `https://www.instagram.com/oauth/authorize?${q.toString()}`;
}

export function cleanIgDirect(raw: unknown): IgDirect | null {
  const v = (raw && typeof raw === 'object' ? raw : null) as Partial<IgDirect> | null;
  if (!v?.igUserId || !v.tokenEnc) return null;
  return {
    igUserId: String(v.igUserId), username: String(v.username ?? ''), accountType: String(v.accountType ?? ''),
    tokenEnc: String(v.tokenEnc), expiresAt: v.expiresAt ? String(v.expiresAt) : null,
    connectedAt: String(v.connectedAt ?? ''), refreshedAt: v.refreshedAt ? String(v.refreshedAt) : null,
  };
}

/** What the screen may see. Never the token. */
export function publicIg(s: IgDirect | null, pageIg: { igId: string | null; igUsername: string | null } | null) {
  return {
    connected: !!s,
    username: s?.username ?? null,
    accountType: s?.accountType ?? null,
    expiresAt: s?.expiresAt ?? null,
    connectedAt: s?.connectedAt ?? null,
    /** the Page already carries an Instagram: that path is used */
    viaPage: !!pageIg?.igId,
    pageUsername: pageIg?.igUsername ?? null,
    samePage: !!(s && pageIg?.igId && pageIg.igId === s.igUserId),
  };
}

/** Long-lived tokens last 60 days; refresh when fewer than 15 remain (and the token is at least a day old). */
export function needsRefresh(s: IgDirect, now = new Date()): boolean {
  if (!s.expiresAt) return true;
  const left = Date.parse(s.expiresAt) - now.getTime();
  const age = now.getTime() - Date.parse(s.refreshedAt || s.connectedAt || '1970-01-01');
  return left < 15 * 86_400_000 && age > 86_400_000;
}

/** Is this Instagram already another salon's? Branches of one owner (same account group) may share. */
export function igTakenBy(igUserId: string, me: { tenantId: string; groupId: string | null }, others: { tenantId: string; groupId: string | null }[]): string | null {
  if (!igUserId) return null;
  const hit = others.find((o) => o.tenantId !== me.tenantId && !(me.groupId && o.groupId === me.groupId));
  return hit?.tenantId ?? null;
}

/** Captions compared loosely: case, spacing and the trailing hashtags do not make two posts different. */
export function captionKey(text: string | null | undefined): string {
  return String(text ?? '').toLowerCase().normalize('NFC').replace(/#[^\s#]+/g, '').replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim().slice(0, 160);
}

export interface RecentMedia { id: string; caption?: string | null; timestamp?: string | null; permalink?: string | null }

/** The post already on the account: same caption, published since `since`. */
export function alreadyLive(recent: RecentMedia[], caption: string, since: Date): RecentMedia | null {
  const k = captionKey(caption);
  if (!k) return null;
  return recent.find((m) => captionKey(m.caption) === k && (!m.timestamp || Date.parse(m.timestamp) >= since.getTime() - 60_000)) ?? null;
}

/**
 * Two posts of one salon that would put the same thing on the same network:
 * the same caption, or the same first picture/clip. Returns the earlier one.
 */
export interface DupCandidate { id: string; message: string; firstMedia: string | null; channels: string[]; status: string; when: Date }
export function duplicateOf(post: DupCandidate, others: DupCandidate[], windowDays = 7): DupCandidate | null {
  const k = captionKey(post.message);
  const live = ['posted', 'publishing', 'scheduled'];
  for (const o of others) {
    if (o.id === post.id || !live.includes(o.status)) continue;
    if (Math.abs(o.when.getTime() - post.when.getTime()) > windowDays * 86_400_000) continue;
    if (!o.channels.some((c) => post.channels.includes(c))) continue;
    const sameText = k.length >= 20 && captionKey(o.message) === k;
    const sameMedia = !!post.firstMedia && o.firstMedia === post.firstMedia;
    if (sameText || sameMedia) return o;
  }
  return null;
}
