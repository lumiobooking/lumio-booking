/**
 * Scheduled publishing to a salon's own Facebook Page and Instagram account.
 *
 * WHY THIS EXISTS
 *
 * The content plan already drafts a week of posts from the salon's own numbers.
 * Until now the last step was "copy this text, open Facebook, paste it" — the
 * step a nail technician standing at the chair with both hands wet does not do.
 * A plan nobody executes is not a plan. Scheduling is the whole product here.
 *
 * WHAT THIS FILE IS, AND IS NOT
 *
 * This is the DECISION half: given one scheduled post and the pages a tenant has
 * connected, decide what may be published where, and when it must be refused.
 * It performs no network calls, which is exactly why it can be tested: every
 * rule below is a rule about the salon's data or about a documented platform
 * limit, not about a mocked HTTP response.
 *
 * THE REFUSALS MATTER MORE THAN THE HAPPY PATH
 *
 * A publisher that silently does half of what it was asked is worse than one
 * that stops. If a post is aimed at Facebook and Instagram but carries no media,
 * Instagram cannot take it at all — the Content Publishing API has no text-only
 * post. Publishing to Facebook alone and reporting success would tell the salon
 * their Instagram is being kept alive when it is not. So a post that cannot be
 * fully delivered says so, names the missing piece, and is not sent anywhere the
 * salon did not get to see coming.
 *
 * PLATFORM LIMITS ARE FACTS, NOT PREFERENCES
 *
 * Instagram rejects a caption over 2,200 characters, rejects media with more
 * than 30 hashtags, and accepts between 2 and 10 items in a carousel. Over any
 * of those lines the API returns an error, so the post simply does not go out —
 * at 9am on the morning the salon expected it. All three are checked here,
 * before the post is accepted into the queue, while the person who wrote it is
 * still looking at it.
 */

/** Instagram caption ceiling. Over this the Graph API rejects the container. */
export const IG_CAPTION_MAX = 2200;
/** Instagram hashtag ceiling per media. */
export const IG_HASHTAG_MAX = 30;
/** Facebook Page post ceiling. Generous, but not infinite. */
export const FB_MESSAGE_MAX = 63_206;
/** An Instagram carousel holds between 2 and 10 items. */
export const IG_CAROUSEL_MIN = 2;
export const IG_CAROUSEL_MAX = 10;
/**
 * rt276: a post holds up to 30 items. Facebook takes them all in one post;
 * Instagram's API stops at 10 (developers.facebook.com, Content Publishing:
 * "Carousels are limited to 10 images, videos, or a mix of the two"), so
 * Instagram gets the FIRST 10 — the cover and the order the salon chose.
 */
export const POST_MEDIA_MAX = 30;
/** The items Instagram receives from a post's media. */
export function instagramMedia<T>(media: T[]): T[] { return media.slice(0, IG_CAROUSEL_MAX); }
// The Google limits and the policy check live in gbp-policy.ts; the ceiling
// is re-exported so callers keep one import for every platform's numbers.
export { GBP_SUMMARY_MAX };

export type Channel = 'facebook' | 'instagram' | 'google' | 'tiktok';

export const CHANNELS: Channel[] = ['facebook', 'instagram', 'google', 'tiktok'];

export const CHANNEL_LABEL: Record<Channel, string> = {
  facebook: 'Facebook', instagram: 'Instagram', google: 'Google Business', tiktok: 'TikTok',
};
export type MediaKind = 'image' | 'video';

export interface MediaItem {
  /** Public https URL. Meta's servers fetch it themselves. */
  url: string;
  kind: MediaKind;
  /** Video only: a still frame (https JPEG) for channels that cannot take the video itself. */
  poster?: string;
}

/**
 * The one picture a Google Business post carries: the first photo, or — for a
 * video post — the video's still frame. Google's post API takes no video, and
 * a post with no picture at all is what "only the text went up" looks like.
 */
export function gbpPhotoOf(media: MediaItem[]): string | null {
  const photo = media.find((m) => m.kind === 'image')?.url;
  if (photo) return photo;
  const poster = media.find((m) => m.kind === 'video' && typeof m.poster === 'string' && /^https:\/\//i.test(m.poster))?.poster;
  return poster ?? null;
}

/** What the post IS, derived from its media rather than stored separately. */
export type PostShape = 'text' | 'image' | 'video' | 'carousel';

export interface ConnectedPage {
  pageId: string;
  /** The linked Instagram professional account, when the salon has one. */
  igId: string | null;
  igUsername: string | null;
  pageName: string | null;
  enabled: boolean;
}

/**
 * The Google Business Profile location the salon connected under "Đánh giá
 * Google". Posting rides the same OAuth grant (business.manage), so a shop
 * that already answers reviews through Lumio can post there with nothing new
 * to connect.
 */
export interface GoogleLocation {
  /** "accounts/123/locations/456" — the parent of every local post. */
  parent: string;
  title: string | null;
}

export interface PostDraft {
  /** rt709: the scheduler is sending it and nobody is at the screen. */
  unattended?: boolean;
  /** Where the salon asked for it to go. */
  channels: Channel[];
  message: string;
  /** In display order. The first item is the one the feed shows. */
  media: MediaItem[];
  /** TikTok's per-post decisions (privacy, toggles, disclosure) — see tiktok/tiktok.ts. */
  tiktok?: TikTokPostOptions | null;
  /** rt682: the caption TikTok will actually receive (channel-caption) — its rules are judged on that, not on the Facebook text with its phone and link. */
  tiktokText?: string | null;
  /** Google policy risks the team has accepted for this post — see gbp-policy. */
  gbpAck?: readonly string[] | null;
}

export interface ChannelPlan {
  channel: Channel;
  ok: boolean;
  /** Graph node the publish call is made against. */
  targetId: string | null;
  /** Said to the salon, in their language, when ok is false. */
  refusal: string | null;
}

export interface PublishPlan {
  shape: PostShape;
  plans: ChannelPlan[];
  /** True only when every requested channel can actually receive the post. */
  ready: boolean;
  /** The blocking problems, deduped, for one line on the screen. */
  problems: string[];
  /** rt709: channels asked for that the shop has not connected — left out, never a reason to hold the others. */
  skipped: { channel: Channel; reason: string }[];
}

import { GBP_SUMMARY_MAX, gbpRefusal, gbpSummary } from './gbp-policy';
import { tiktokRefusal, type TikTokPostOptions, type TikTokTarget } from '../tiktok/tiktok';
import { classifyPageError, pageHealthText } from '../messenger/page-health';

const hashtagCount = (s: string) => (s.match(/#[\p{L}\p{N}_]+/gu) ?? []).length;

/**
 * A link to a SHARING PAGE rather than to the file itself.
 *
 * This is the mistake everybody makes, and it is invisible: a Google Drive
 * "share" link opens a picture in a browser, so it looks exactly like an image
 * link. It is not. Meta's servers fetch that URL and receive an HTML viewer
 * page — some hundred kilobytes of Google's JavaScript — and the post fails
 * with a message about an unsupported format, hours later, for a link the salon
 * watched load correctly in their own tab.
 *
 * Refusing it while they are still looking at the screen is worth more than any
 * error message afterwards. Returns the fix, or null when the link is fine.
 */
export function sharePageProblem(url: string): string | null {
  const u = (url ?? '').trim();
  if (/drive\.google\.com|docs\.google\.com/i.test(u)) {
    return 'Link Google Drive là trang xem, không phải file ảnh — Facebook tải về chỉ nhận được trang web. Dùng nút "Tải ảnh lên" ở dưới, hoặc dán link ảnh từ website của tiệm.';
  }
  if (/dropbox\.com/i.test(u) && !/(\?|&)(raw|dl)=1/i.test(u)) {
    return 'Link Dropbox này là trang xem. Đổi đuôi thành ?raw=1, hoặc dùng nút "Tải ảnh lên".';
  }
  if (/1drv\.ms|onedrive\.live\.com|sharepoint\.com/i.test(u)) {
    return 'Link OneDrive là trang xem, không phải file ảnh. Dùng nút "Tải ảnh lên" ở dưới.';
  }
  if (/photos\.google\.com|photos\.app\.goo\.gl/i.test(u)) {
    return 'Link Google Photos không tải file trực tiếp được. Dùng nút "Tải ảnh lên" ở dưới.';
  }
  // A path that ends in a page extension is a page, whatever the host.
  if (/\.(html?|php|aspx)(\?|#|$)/i.test(u)) {
    return 'Link này trỏ tới một trang web, không phải file ảnh hay video.';
  }
  return null;
}

/** A public https URL. Meta fetches this itself, so localhost cannot work. */
export function usableMediaUrl(url: string | null | undefined): boolean {
  const u = (url ?? '').trim();
  if (!/^https:\/\//i.test(u)) return false;
  // Meta's servers fetch the file. An address only this machine can resolve
  // produces a container error minutes after the salon has walked away.
  if (/^https:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])/i.test(u)) return false;
  if (/^https:\/\/[^/]*\.local(\b|[:/])/i.test(u)) return false;
  if (sharePageProblem(u)) return false;
  return true;
}

/**
 * Guess image or video from the URL, for the moment a salon pastes a link.
 *
 * Only a default for the picker — the stored `kind` is what publishing uses,
 * because a URL with no extension (a CDN with a signed path, say) tells us
 * nothing, and guessing wrong sends a video to the photo endpoint.
 */
export function guessKind(url: string): MediaKind {
  return /\.(mp4|mov|m4v|avi|webm|mkv)(\?|#|$)/i.test((url ?? '').trim()) ? 'video' : 'image';
}

export function shapeOf(media: MediaItem[]): PostShape {
  const m = media ?? [];
  if (!m.length) return 'text';
  if (m.length > 1) return 'carousel';
  return m[0].kind === 'video' ? 'video' : 'image';
}

/** rt500: an Instagram connected with Instagram Login (no Page). Used only when the Page carries none. */
export interface IgDirectTarget { igId: string; username: string }
const IGD = 'igd:';

/**
 * rt709 — A CHANNEL THE SHOP HAS NOT CONNECTED IS LEFT OUT; IT DOES NOT STOP THE POST.
 *
 * The CEO pressed "Đăng ngay" on a post for Facebook, Instagram and TikTok and was refused because TikTok was not
 * connected. A missing connection is a fact about the shop, not a fault in the post: the channels that are connected
 * go out, and the screen says which one was left out and why. The channel stays on the post, so it is used as soon as
 * it is connected. What a CONNECTED channel refuses (no video for TikTok, a caption too long…) still holds the post —
 * somebody can put that right. null = connected.
 */
function notConnected(channel: Channel, page: ConnectedPage | null, igPage: ConnectedPage | null, google: GoogleLocation | null, tiktok: TikTokTarget | null): string | null {
  if (channel === 'facebook') return !page ? 'chưa kết nối Trang Facebook' : !page.enabled ? 'Trang Facebook đang tắt kết nối' : null;
  if (channel === 'instagram') return !igPage || !igPage.igId ? 'chưa kết nối Instagram' : !igPage.enabled ? 'Trang Facebook đang tắt kết nối' : null;
  if (channel === 'google') return google ? null : 'chưa kết nối Google Business';
  if (channel === 'tiktok') return !tiktok ? 'chưa kết nối TikTok' : tiktok.needsReconnect ? 'kết nối TikTok đã hết hạn' : null;
  return null;
}

export function planPublish(draft: PostDraft, page: ConnectedPage | null, google: GoogleLocation | null = null, tiktok: TikTokTarget | null = null, igDirect: IgDirectTarget | null = null): PublishPlan {
  const asked = Array.from(new Set(draft.channels ?? []));
  const text = (draft.message ?? '').trim();
  const media = (draft.media ?? []).filter((m) => m && typeof m.url === 'string');
  const shape = shapeOf(media);
  const plans: ChannelPlan[] = [];
  // rt500: Instagram rides the Page when the Page carries one; otherwise the direct login, if any.
  const igFor: ConnectedPage | null = !page?.igId && igDirect
    ? { pageId: '', igId: `${IGD}${igDirect.igId}`, igUsername: igDirect.username, pageName: null, enabled: true }
    : page;
  // rt709: what is not connected is left out — unless nothing asked for is connected: then there is nowhere to post, and that is said
  const out = asked.map((channel) => ({ channel, reason: notConnected(channel, page, igFor, google, tiktok) })).filter((x): x is { channel: Channel; reason: string } => !!x.reason);
  // …and at the moment the clock sends it, a TikTok nobody chose a privacy level for is left out too: TikTok lets no machine choose it, and nobody is there to ask
  if (draft.unattended && asked.includes('tiktok') && !draft.tiktok && !out.some((x) => x.channel === 'tiktok')) out.push({ channel: 'tiktok', reason: 'chưa chọn quyền riêng tư TikTok' });
  const skipped = out.length < asked.length ? out : [];
  const wanted = asked.filter((c) => !skipped.some((x) => x.channel === c));

  for (const channel of wanted) {
    if (channel === 'tiktok') {
      // The whole rulebook lives next to the API it serves (tiktok/tiktok.ts).
      const refusal = tiktokRefusal({ text: (draft.tiktokText ?? text).trim(), media }, tiktok, draft.tiktok ?? null);
      plans.push({ channel, ok: refusal === null, targetId: refusal === null ? 'tiktok' : null, refusal });
      continue;
    }
    if (channel === 'google') {
      const refusal = refuseGoogle({ text, media, shape }, google, draft.gbpAck ?? null);
      plans.push({ channel, ok: refusal === null, targetId: refusal === null ? google!.parent : null, refusal });
      continue;
    }
    const igPage = channel === 'instagram' ? igFor : page;
    const refusal = channel === 'instagram' && !igPage
      ? 'Tiệm chưa kết nối Instagram. Kết nối qua Trang Facebook, hoặc bấm “Kết nối Instagram (không cần Facebook)” ở Kết nối kênh.'
      : refuse(channel, { text, media, shape }, igPage);
    plans.push({
      channel,
      ok: refusal === null,
      targetId: refusal === null ? (channel === 'facebook' ? page!.pageId : igPage!.igId) : null,
      refusal,
    });
  }

  const problems = Array.from(new Set(plans.filter((p) => !p.ok).map((p) => p.refusal!)));
  return {
    shape,
    plans,
    // Not "at least one channel works". A post the salon believes is going to
    // both places must go to both places or wait until it can — both CONNECTED
    // places: one the shop never connected is in `skipped`, named on the screen.
    ready: wanted.length > 0 && plans.every((p) => p.ok),
    problems,
    skipped,
  };
}

interface Checked { text: string; media: MediaItem[]; shape: PostShape }

function refuse(channel: Channel, c: Checked, page: ConnectedPage | null): string | null {
  if (!page) return 'Tiệm chưa kết nối Trang Facebook. Vào Cài đặt → Messenger để kết nối trước.';
  if (!page.enabled) return `Trang ${page.pageName ?? ''} đang tắt kết nối. Bật lại rồi mới đăng được.`.replace('  ', ' ');
  if (!c.text && !c.media.length) return 'Bài chưa có nội dung.';

  // The share-page case gets its own sentence, because "must be a public https
  // link" is exactly what a Google Drive share link looks like to its owner.
  const share = c.media.map((m) => sharePageProblem(m.url)).find(Boolean);
  if (share) return share;
  const bad = c.media.find((m) => !usableMediaUrl(m.url));
  if (bad) return 'Link ảnh/video phải là https công khai — Facebook và Instagram tự tải file về từ link này.';

  if (channel === 'facebook') {
    if (c.text.length > FB_MESSAGE_MAX) return `Nội dung dài ${c.text.length} ký tự, quá giới hạn ${FB_MESSAGE_MAX} của Facebook.`;
    if (!c.text && !c.media.length) return 'Bài chưa có nội dung.';
    // A Facebook post is one video, or one or more photos — not both at once.
    // The API has no single call that mixes them, and quietly dropping the
    // video would publish something the salon never wrote.
    const vids = c.media.filter((m) => m.kind === 'video').length;
    if (vids && c.media.length > 1) {
      return 'Facebook không đăng chung video với ảnh trong một bài. Tách thành hai bài, hoặc bỏ bớt.';
    }
    return null;
  }

  // ---- Instagram ----
  if (!page.igId) {
    return 'Trang Facebook này chưa liên kết tài khoản Instagram chuyên nghiệp. Liên kết trong cài đặt Trang, hoặc bấm “Kết nối Instagram (không cần Facebook)” ở Kết nối kênh.';
  }
  // The Content Publishing API has no text-only post. There is no way to make
  // this work by trying harder, so it is refused here instead of failing in a
  // scheduler run at 9am.
  if (!c.media.length) return 'Instagram bắt buộc phải có ảnh hoặc video — không đăng được bài chỉ có chữ.';
  // More than 10: Instagram gets the first 10 (instagramMedia), not a refusal.
  if (c.media.length > POST_MEDIA_MAX) {
    return `Một bài tối đa ${POST_MEDIA_MAX} ảnh/video. Bài này đang có ${c.media.length}.`;
  }
  if (c.text.length > IG_CAPTION_MAX) return `Caption dài ${c.text.length} ký tự, quá giới hạn ${IG_CAPTION_MAX} của Instagram.`;
  const tags = hashtagCount(c.text);
  if (tags > IG_HASHTAG_MAX) return `Bài có ${tags} hashtag, quá giới hạn ${IG_HASHTAG_MAX} của Instagram.`;
  return null;
}

/**
 * Google Business Profile: connected under Đánh giá Google, a location chosen,
 * text within 1,500 characters; a video goes to the profile's Photos & videos. A second photo is not refused —
 * the first one goes, and the composer says so — because a carousel written
 * for Facebook should not have to be split just to reach Google Maps.
 */
function refuseGoogle(c: Checked, google: GoogleLocation | null, gbpAck: readonly string[] | null): string | null {
  if (!google) return 'Tiệm chưa kết nối Google Business. Vào mục Trả lời đánh giá Google, kết nối tài khoản và chọn địa điểm rồi mới đăng được.';
  if (!c.text && !c.media.length) return 'Bài chưa có nội dung.';
  // Google Business does not take a photo-only post: the summary is required.
  if (!c.text) return 'Google Business bắt buộc phải có chữ — thêm vài dòng mô tả cho bài.';
  // Length is judged on what Google RECEIVES — the caption minus the contact
  // block — so a Facebook caption that fits once its footer is gone is not
  // refused for the footer.
  const summary = gbpSummary(c.text).text;
  if (String(c.text).replace(/\s+/g, '').length > 0 && summary.length > GBP_SUMMARY_MAX) return `Nội dung dài ${summary.length} ký tự, quá giới hạn ${GBP_SUMMARY_MAX} của Google Business.`;
  // A video is NOT refused any more. Google's post API has not taken video
  // for years (the Business Profile screen does, the API does not), but the
  // profile's own "Photos & videos" section does — so the sender posts the
  // text (with the photo, if there is one) and adds the video to the profile.
  // See toGoogle in social-publish.service.
  const share = c.media.map((m) => sharePageProblem(m.url)).find(Boolean);
  if (share) return share;
  const bad = c.media.find((m) => !usableMediaUrl(m.url));
  if (bad) return 'Link ảnh phải là https công khai — Google tự tải file về từ link này.';
  // Google's content policy. Only what Google FORBIDS refuses outright; what
  // Google merely restricts refuses until the team accepts it (gbpAck).
  return gbpRefusal(c.text, c.media, gbpAck);
}

/**
 * The language tag a Google post is filed under. Vietnamese is unmistakable
 * from its diacritics; everything else the shops write is English.
 */
export function gbpLanguage(text: string): 'vi' | 'en' {
  return /[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/i.test(text ?? '') ? 'vi' : 'en';
}

/**
 * Meta's error, turned into the one thing the salon can actually do.
 *
 * Graph errors are written for the developer who wrote the call, not for the
 * person holding the phone. The worst of them is #200:
 *
 *   "(#200) If posting to a group, requires app being installed in the group,
 *    and either publish_to_groups permission with user token, or both
 *    pages_read_engagement and pages_manage_posts permission with page token…"
 *
 * Four clauses about groups the salon is not posting to, and the real cause is
 * none of them: the stored Page access token was minted BEFORE pages_manage_posts
 * was requested, so it does not carry it. Adding the permission in the Meta
 * dashboard changes nothing for an existing token. The fix is one sentence —
 * reconnect the Page — and that sentence appears nowhere in Meta's text.
 *
 * The raw message is kept alongside, never replaced: it is what makes a support
 * conversation possible, and paraphrasing away the only precise string in the
 * system is how a support queue fills up with "it says an error".
 */
/**
 * Meta's error, with its code kept. "User access is restricted" on its own is
 * unsearchable; "(#368/2207050)" is the string support can look up — and the
 * digits are what explainMetaError matches on when the words change.
 */
export function metaErrorText(err: { message?: string; code?: number | string; error_subcode?: number | string } | null | undefined, fallback: string): string {
  if (!err?.message) return fallback;
  const code = err.code != null && err.code !== '' ? `#${err.code}` : '';
  const sub = err.error_subcode != null && err.error_subcode !== '' ? `/${err.error_subcode}` : '';
  return code ? `${err.message} (${code}${sub})` : err.message;
}

export function explainMetaError(raw: string | null | undefined): string | null {
  const e = (raw ?? '').toLowerCase();
  if (!e) return null;

  // "User access is restricted" (Instagram subcode 2207050, sometimes #368):
  // Meta has flagged the Instagram PROFESSIONAL account as inactive,
  // checkpointed or restricted for apps — the person can still post by hand
  // in the Instagram app, which is exactly what makes this one confusing.
  // The checkpoint is cleared by signing in on instagram.com (the website —
  // the app does not trigger it) and answering whatever Instagram asks
  // (birth date, phone, terms). An automated flag for "too much, too fast"
  // lifts by itself in a day or two. Not a token, not a scope: reconnecting
  // the Page changes nothing, and retrying only keeps the flag warm.
  // "Bạn cần xác nhận danh tính của mình rồi mới có thể đăng dưới tên Trang
  // này" / "You need to confirm your identity…" (#368/4854002) — a FACEBOOK
  // refusal, aimed at the Facebook ACCOUNT whose token posts (the one that
  // pressed Connect), not at Instagram and not at whoever reads this. It used
  // to fall into the Instagram branch below on "#368" and told Top Nails to fix
  // Instagram while Instagram had posted fine (16/11/2026).
  if (e.includes('4854002') || e.includes('xác nhận danh tính') || e.includes('confirm your identity') || e.includes('identity confirmation')) {
    return 'FACEBOOK (không phải Instagram) từ chối đăng bài lên Trang (#368/4854002): Facebook gắn cờ "cần xác nhận danh tính" cho việc đăng QUA ỨNG DỤNG bằng tài khoản Facebook cá nhân đã bấm kết nối. '
      + 'Thường KHÔNG có mục xác minh nào hiện ra trong Facebook — tài khoản vẫn đăng tay bình thường, nên rất dễ tưởng không có gì. Kết nối lại bằng chính tài khoản đó không gỡ được. '
      + 'Cách gỡ: (1) kết nối lại Trang ở Cài đặt → Messenger bằng một tài khoản Admin KHÁC của Trang; hoặc (2) chuyển Trang sang kết nối bằng System User của Meta Business (không gắn với tài khoản cá nhân, không bị cờ này) — liên hệ Lumio; hoặc (3) gửi yêu cầu xác minh qua Trung tâm trợ giúp Facebook (thường mất khoảng 3 ngày). '
      + 'Trong lúc chờ: bấm "Đăng lại, bỏ Facebook" để Instagram và các kênh khác vẫn đúng hẹn.';
  }
  const igSide = e.includes('instagram');
  if (e.includes('access is restricted') || e.includes('access restricted') || e.includes('2207050') || (igSide && (e.includes('#368') || e.includes('deemed abusive')))) {
    return 'Instagram đang HẠN CHẾ tài khoản này đăng qua ứng dụng (đăng tay trong app vẫn được — đó là lý do dễ nhầm). Không phải lỗi kết nối: kết nối lại không giúp. '
      + 'Cách gỡ: (1) đăng nhập tài khoản Instagram của tiệm trên TRÌNH DUYỆT tại instagram.com (không phải app) và làm hết những gì Instagram hỏi — ngày sinh (trên 18), xác nhận SĐT/email, đồng ý điều khoản; '
      + '(2) vào business.facebook.com → Cài đặt → tài khoản Instagram → Quản lý, đăng nhập lại nếu được hỏi; '
      + '(3) nếu vừa đăng/tương tác dồn dập, chờ 24–48 giờ cho cờ tự gỡ. Rồi bấm "Đăng ngay" — chỉ Instagram được gửi lại. '
      + 'Trong lúc chờ: bấm "Đăng lại, bỏ Instagram" để bài vẫn lên Facebook đúng hẹn.';
  }
  // "The user must be an administrator, editor, or moderator of the page in
  // order to impersonate it. If the page business requires Two Factor
  // Authentication…" — the account that pressed Connect lost its Page role,
  // or the Page's Business now demands 2FA. Nothing about the post itself.
  if (e.includes('#368') || e.includes('deemed abusive')) {
    return 'FACEBOOK đang tạm chặn Trang/tài khoản đã kết nối đăng bài (#368 — Facebook cho là vi phạm hoặc đăng quá dồn dập). Không phải lỗi bài viết. Người đã bấm kết nối Trang mở facebook.com trên máy tính xem thông báo của Facebook và làm theo; nếu không có thông báo, chờ 24–48 giờ rồi bấm "Đăng ngay".';
  }
  const health = classifyPageError({ message: raw ?? '' });
  if (health.state === 'role_lost' || health.state === 'two_factor' || health.state === 'checkpoint') return pageHealthText(health.state);

  if (e.includes('pages_manage_posts') || e.includes('publish_to_groups') || e.includes('#200')) {
    return 'Trang Facebook đang thiếu quyền đăng bài. Vào Cài đặt → Messenger, bấm KẾT NỐI LẠI Trang và tick tất cả các ô Facebook hỏi. Quyền mới chỉ có hiệu lực với kết nối mới — thêm quyền ở Meta không sửa được kết nối cũ.';
  }
  if (e.includes('instagram_content_publish') || e.includes('instagram_business_content_publish')) {
    return 'Tài khoản Instagram đang thiếu quyền đăng bài. Kết nối lại Trang ở Cài đặt → Messenger và tick tất cả các ô.';
  }
  // A token that has genuinely died, rather than one missing a scope.
  if (e.includes('session has expired') || e.includes('access token') && (e.includes('expired') || e.includes('invalid'))) {
    return 'Kết nối Facebook đã hết hạn. Vào Cài đặt → Messenger và kết nối lại Trang.';
  }
  if (e.includes('#190')) {
    return 'Facebook đã thu hồi kết nối (đổi mật khẩu, gỡ ứng dụng, hoặc hết hạn). Kết nối lại Trang ở Cài đặt → Messenger.';
  }
  if (e.includes('rate limit') || e.includes('#4') && e.includes('limit')) {
    return 'Facebook đang giới hạn số lần đăng của Trang này. Chờ khoảng một giờ rồi thử lại — không phải lỗi nội dung bài.';
  }
  // Instagram's answer when media_publish is handed a container it will not
  // accept. The words point at the id; the cause is almost never the id.
  if (e.includes('media id is not available')) {
    return 'Instagram chưa nhận được ảnh. Thường do ảnh chưa xử lý xong hoặc không đúng chuẩn: '
      + 'phải là JPG, rộng 320–1440px, tỷ lệ trong khoảng 4:5 (dọc) đến 1.91:1 (ngang) — '
      + 'ảnh quá dài hoặc quá vuông-cao sẽ bị từ chối. Bấm "Đăng ngay" để thử lại trước.';
  }
  // rt268: Graph's "Unsupported post/get request" is about the ACCOUNT (an
  // Instagram id the Page no longer links, a missing permission) — never the
  // file. It used to land in the file sentence below and send people checking
  // perfectly good photos.
  if (e.includes('unsupported post request') || e.includes('unsupported get request') || e.includes('does not exist, cannot be loaded')) {
    return 'Facebook/Instagram không tìm thấy tài khoản để đăng (Trang chưa liên kết Instagram, hoặc kết nối thiếu quyền) — không phải lỗi ảnh. Vào Cài đặt → Messenger, bấm KẾT NỐI LẠI Trang và tick đủ các ô, nhớ chọn cả tài khoản Instagram.';
  }
  if (e.includes('aspect ratio') || e.includes('2207009')) {
    return 'Instagram không nhận tỷ lệ khung của ảnh/video. Bài nhiều ảnh: mọi ảnh và video phải trong khoảng 4:5 (dọc) đến 1.91:1 (ngang) — ảnh vuông 1:1 được; video dọc 9:16 không được nằm chung bài nhiều ảnh, phải đăng riêng thành Reels. Hoặc bấm "Đăng lại, bỏ Instagram" để chỉ đăng Facebook.';
  }
  if (e.includes('media_type') || e.includes('unsupported') || e.includes('aspect ratio')) {
    return 'Facebook/Instagram không nhận được file này. Kiểm tra link mở được từ trình duyệt lạ, và ảnh/video đúng định dạng thường (JPG, PNG, MP4).';
  }
  if (e.includes('not a video') || e.includes('image_url') || e.includes('video_url')) {
    return 'Link ảnh/video không tải được. Mở thử link đó ở tab ẩn danh — nếu phải đăng nhập mới xem được thì Meta cũng không tải được.';
  }
  return null;
}

/**
 * THE SAME JOB AS explainMetaError, FOR GOOGLE — and it was missing.
 *
 * toGoogle() keeps Google's own sentence ("Google 403: The caller does not
 * have permission") because that string is the only thing anybody can search
 * for when this reaches support. But it tells a salon owner nothing, and a
 * scheduled Google post that fails at 16:50 is a post nobody is watching: the
 * calendar turns red, the reason stays in English inside a modal, and the post
 * is simply never made.
 *
 * So: Google's words are kept, and this adds the sentence that says what to DO.
 * Ordered most specific first — several of these share an HTTP status, and the
 * status alone is the least useful part.
 */
export function explainGbpError(raw: string | null | undefined): string | null {
  const e = (raw ?? '').toLowerCase();
  if (!e) return null;
  // Only speak about failures that came back from Google.
  if (!e.includes('google')) return null;

  // The service may already have asked Google what a 404 meant and appended
  // its verdict after "⟶" (gbp-post-404.ts). That sentence names the exact
  // fix and the exact person; a generic guess must not paper over it.
  const arrow = (raw ?? '').indexOf('⟶');
  if (arrow >= 0) {
    const verdict = (raw ?? '').slice(arrow + 1).trim();
    if (verdict) return verdict;
  }

  // The Cloud project has never been switched on for this API. Nothing about
  // the post or the salon is wrong, and no amount of retrying changes it.
  if (e.includes('has not been used in project') || e.includes('api is disabled') || e.includes('accessnotconfigured')) {
    return 'Google Business Profile API chưa được bật cho dự án Google Cloud của Lumio. Đây là việc của bên em, không phải của tiệm — báo team Lumio, bài sẽ đăng lại được ngay sau khi bật.';
  }
  // Google's own daily ceiling. It is low by default and is raised only on request.
  if (e.includes('quota') || e.includes('resource_exhausted') || e.includes('rate limit') || /google 429/.test(e)) {
    return 'Google đã chạm giới hạn số lần đăng trong ngày của Lumio. Không phải lỗi nội dung bài — chờ sang ngày hôm sau rồi bấm "Đăng ngay", hoặc báo team Lumio để xin nâng hạn mức.';
  }
  // A listing that is not verified, or has been suspended, accepts nothing.
  if (e.includes('not verified') || e.includes('unverified') || e.includes('suspend') || e.includes('disabled location')) {
    return 'Hồ sơ Google của tiệm chưa được xác minh hoặc đang bị tạm khoá — Google không nhận bài nào cho tới khi hồ sơ hoạt động lại. Tiệm cần vào Google Business Profile kiểm tra trạng thái hồ sơ.';
  }
  // The token is gone: password change, access revoked, refresh token expired.
  if (e.includes('invalid_grant') || e.includes('invalid credentials') || e.includes('unauthenticated') || /google 401/.test(e)) {
    return 'Kết nối Google của tiệm đã hết hạn hoặc bị thu hồi. Vào Cài đặt → Đánh giá Google và bấm kết nối lại bằng tài khoản Google SỞ HỮU hồ sơ tiệm.';
  }
  // The account is connected but is not a manager of this location.
  if (e.includes('caller does not have permission') || e.includes('permission_denied') || /google 403/.test(e)) {
    return 'Tài khoản Google đang kết nối không có quyền đăng bài cho địa điểm này. Kết nối lại bằng tài khoản là CHỦ hoặc QUẢN LÝ hồ sơ tiệm trên Google Business Profile.';
  }
  // The saved location resource no longer resolves — usually because the
  // listing was merged, moved or re-verified after it was picked here.
  if (e.includes('requested entity was not found') || e.includes('not_found') || /google 404/.test(e)) {
    return 'Địa điểm Google đã lưu không còn đúng (hồ sơ có thể đã bị gộp, đổi địa chỉ hoặc xác minh lại). Vào Cài đặt → Đánh giá Google và chọn lại địa điểm.';
  }
  // Google fetches the picture itself, from our URL, with no cookies.
  if (e.includes('media') || e.includes('photo') || e.includes('image') || e.includes('sourceurl')) {
    return 'Google không tải được ảnh của bài. Ảnh phải là JPG hoặc PNG và mở được công khai từ đường link — thử mở link ảnh ở tab ẩn danh; nếu phải đăng nhập mới xem được thì Google cũng không tải được. Đổi ảnh khác rồi bấm "Đăng ngay".';
  }
  if (e.includes('calltoaction') || e.includes('action_type') || (e.includes('url') && e.includes('invalid'))) {
    return 'Google từ chối nút bấm của bài. Kiểm tra link của nút ở phần "Nút trên bài Google" — hoặc chọn "Không có nút" rồi đăng lại.';
  }
  if (e.includes('summary') || e.includes('too long')) {
    return 'Google từ chối phần chữ của bài (thường do quá dài — tối đa 1.500 ký tự sau khi hệ thống bỏ số điện thoại và link). Rút ngắn caption rồi bấm "Đăng ngay".';
  }
  // Known to be Google, cause unknown: say that honestly rather than guess.
  return 'Google từ chối bài này. Bấm "Đăng ngay" để thử lại một lần; nếu vẫn lỗi, gửi nguyên câu tiếng Anh ở trên cho team Lumio.';
}

// ---- when the scheduler should pick a post up ------------------------------

export interface QueuedPost {
  id: string;
  status: string;
  scheduledAt: Date;
  attempts: number;
  /** An open client request nobody has closed out. A held post does not publish. */
  heldAt?: Date | null;
  /**
   * The team's step: 'writing' | 'design' | 'ready'. Only 'ready' publishes.
   *
   * A row that is still being written or designed already carries status
   * 'draft' (see statusFor), so in normal life this never differs from the
   * status check. It is here because "still being worked on" and "goes out by
   * itself at 9am" must never be able to be true at once — and a status is one
   * UPDATE away from saying anything. Rows written before the workflow existed
   * have no stage at all; those are treated as ready, which is what they were.
   */
  stage?: string | null;
}

/** What can happen to a post while a client request is sitting open on it. */
export type HoldEvent =
  | 'client-comment'
  | 'team-reply'
  | 'team-resolved'
  | 'team-reopened'
  | 'post-edited'
  | 'client-approved';

/**
 * Whether an event SETTLES the client's request, and so releases the hold.
 *
 * The whole point of this function is the line between answering and fixing.
 * "Vâng em sửa ngay" is an answer. It is not the fix, and a queue that turns
 * green on it has handed the post back to the clock with the wrong price still
 * in the caption. So a reply leaves the post red; only an act that changed
 * something — the post edited, the request marked done, the client signing it
 * off — releases it.
 *
 * This was not the original rule. Replying used to release, which is how a
 * second request went out behind a first one that had only been acknowledged.
 */
export function releasesHold(ev: HoldEvent): boolean {
  return ev === 'team-resolved' || ev === 'post-edited' || ev === 'client-approved';
}

/** Give up after this many tries rather than retrying a bad post forever. */
export const MAX_ATTEMPTS = 3;

// ---- never sending the same post to the same network twice ------------------

/** What one network answered on one attempt — the stored shape of `results`. */
export interface SentResult { channel: string; id: string | null; url: string | null; error: string | null; unsure?: boolean; urlKind?: 'post' | 'profile' }

/**
 * The networks an earlier attempt already got through to.
 *
 * A post to Facebook + Instagram where Facebook succeeded and Instagram
 * failed used to be retried WHOLE on the next sweep — and Facebook got it a
 * second time, in front of every follower. The stored results say which
 * half went out; a retry sends only the other half. A result with an id and
 * no error is a live post, whatever the row's status says.
 */
export function priorSuccesses(results: unknown): SentResult[] {
  if (!Array.isArray(results)) return [];
  const out: SentResult[] = [];
  for (const r of results as Partial<SentResult>[]) {
    if (!r || typeof r !== 'object' || typeof r.channel !== 'string') continue;
    if (typeof r.id === 'string' && r.id && !r.error) {
      // urlKind travels with the link, or a retry would turn a "profile"
      // link back into one the screen calls "view the post".
      out.push({ channel: r.channel, id: r.id, url: r.url ?? null, error: null, ...(r.urlKind ? { urlKind: r.urlKind } : {}) });
    }
  }
  return out;
}

/** The plans still worth sending: those whose network has no live post yet. */
export function stillDue<T extends { channel: string }>(plans: T[], prior: SentResult[]): T[] {
  const done = new Set(prior.map((p) => p.channel));
  return plans.filter((p) => !done.has(p.channel));
}

/**
 * Whether a failed attempt may be retried on its own.
 *
 * "Unsure" is the answer a network gives by not answering: the request timed
 * out, and the post may or may not be live. Retrying that automatically is
 * how a post goes up twice. It stops here, marked failed with the reason,
 * and a person looks at the Page before pressing "Post now" — which sends
 * only the networks that have no recorded post.
 */
export function retryable(fresh: SentResult[]): boolean {
  return !fresh.some((r) => r.error && r.unsure);
}
/**
 * How late a post may still go out.
 *
 * A server that was down for two hours should still send this morning's post;
 * one that was down for two days should not suddenly publish Tuesday's offer on
 * Thursday. Six hours is long enough to survive an outage and short enough that
 * nothing arrives on the wrong day.
 */
export const LATE_GRACE_MS = 6 * 60 * 60 * 1000;

/** A sweep older than this means the process that sends posts is not running (asleep, or restarting). */
export const SWEEP_STALE_MS = 3 * 60 * 1000;

/**
 * Why a post whose time has come is still sitting there — in words.
 *
 * "Scheduled, no error, not posted" was reported as a bug three times and was
 * three different things: the post was still at the "design" step, the client
 * had an open request on it, and the server had gone to sleep between sweeps.
 * None of them wrote anything into lastError because none of them is an error
 * — they are the scheduler correctly waiting. The screen has to say WHICH, or
 * every one of them looks like the sweeper is broken.
 */
export function whyWaiting(
  p: Pick<QueuedPost, 'status' | 'scheduledAt' | 'attempts' | 'heldAt' | 'stage'>,
  now: Date,
  lastSweepAt: Date | null,
): { vi: string; en: string } | null {
  if (p.status !== 'scheduled') return null;
  const late = now.getTime() - p.scheduledAt.getTime();
  if (late < 0) return null;
  if (p.heldAt) {
    return { vi: 'Tiệm đang có yêu cầu chưa xử lý trên bài này — đóng yêu cầu thì bài mới đăng.', en: 'The shop has an open request on this post — close it and the post goes out.' };
  }
  if (p.stage != null && p.stage !== 'ready') {
    const step = p.stage === 'writing' ? { vi: 'Viết', en: 'Writing' } : { vi: 'Thiết kế', en: 'Design' };
    return { vi: `Bài còn ở bước "${step.vi}" — chuyển sang "Sẵn sàng" thì máy mới đăng.`, en: `Still at the "${step.en}" step — move it to "Ready" and the scheduler will send it.` };
  }
  if (p.attempts >= MAX_ATTEMPTS) {
    return { vi: 'Đã thử tối đa số lần — bấm "Đăng ngay" để thử lại.', en: 'Out of retries — press "Post now" to try again.' };
  }
  if (late > LATE_GRACE_MS) {
    return { vi: 'Đã quá 6 giờ so với giờ hẹn — lần quét tới sẽ đánh dấu quá hạn. Dời giờ để đăng.', en: 'More than 6 hours past its time — the next sweep marks it expired. Move it to post.' };
  }
  const sweepAge = lastSweepAt ? now.getTime() - lastSweepAt.getTime() : null;
  if (sweepAge === null || sweepAge > SWEEP_STALE_MS) {
    const mins = sweepAge === null ? null : Math.round(sweepAge / 60_000);
    return {
      vi: `Máy quét lịch chưa chạy${mins != null ? ` ${mins} phút` : ''} — server đang ngủ. Mở trang này đã đánh thức nó; bài sẽ đi trong ~1 phút.`,
      en: `The scheduler has not run${mins != null ? ` for ${mins} min` : ''} — the server was asleep. Opening this page woke it; the post goes out in ~1 minute.`,
    };
  }
  return { vi: 'Đến giờ rồi — sẽ đi trong lần quét tới (≤ 1 phút).', en: 'Due now — goes out on the next sweep (≤ 1 minute).' };
}

export function dueNow(posts: QueuedPost[], now: Date): { send: QueuedPost[]; expired: QueuedPost[] } {
  const send: QueuedPost[] = [];
  const expired: QueuedPost[] = [];
  for (const p of posts ?? []) {
    if (p.status !== 'scheduled') continue;
    if (p.attempts >= MAX_ATTEMPTS) continue;
    // The one case the calendar waits: the client asked for something and
    // nobody has marked it done. Publishing over an open request is how the
    // wrong price goes out with the client watching.
    if (p.heldAt) continue;
    // Still being written or designed. The status should already say 'draft',
    // and this is the second lock on the same door: nothing half-finished goes
    // out on its own, whatever a status column happens to hold.
    if (p.stage != null && p.stage !== 'ready') continue;
    const at = p.scheduledAt.getTime();
    if (at > now.getTime()) continue;
    if (now.getTime() - at > LATE_GRACE_MS) expired.push(p);
    else send.push(p);
  }
  return { send, expired };
}

// ---- planning a month ahead ------------------------------------------------

/**
 * Two posts to the same account within this window read as spam to a follower
 * and, on Instagram, compete with each other in the same ranking pass.
 */
export const CROWDING_MS = 3 * 60 * 60 * 1000;

export interface SpacingWarning {
  /** The later of the two posts — the one the salon would move. */
  id: string;
  minutesApart: number;
  message: string;
}

/**
 * Where a month of scheduled content collides with itself.
 *
 * This is advice, never a refusal. Two posts an hour apart is a bad idea, not an
 * impossible one, and a salon publishing a flash offer at 11 and a follow-up at
 * 12 knows something this code does not. The queue says so and moves on.
 */
export function crowding(posts: { id: string; scheduledAt: Date; channels: Channel[] }[]): SpacingWarning[] {
  const out: SpacingWarning[] = [];
  for (const channel of CHANNELS) {
    const on = (posts ?? [])
      .filter((p) => p.channels?.includes(channel))
      .sort((a, b) => a.scheduledAt.getTime() - b.scheduledAt.getTime());
    for (let i = 1; i < on.length; i += 1) {
      const gap = on[i].scheduledAt.getTime() - on[i - 1].scheduledAt.getTime();
      if (gap >= CROWDING_MS) continue;
      const mins = Math.round(gap / 60_000);
      out.push({
        id: on[i].id,
        minutesApart: mins,
        message: `Cách bài trước ${mins < 60 ? `${mins} phút` : `${Math.round(mins / 60)} tiếng`} trên ${CHANNEL_LABEL[channel]}. Đăng dồn thì bài sau ăn mất người xem của bài trước.`,
      });
    }
  }
  return out;
}

/**
 * The Instagram profile grid, as it will look once everything has published.
 *
 * Newest first, three per row — the salon's own profile page, before it exists.
 * Only posts that will actually appear there: Instagram, with media, not
 * cancelled. A grid that shows a Facebook-only post is a grid that lies about
 * what the profile will look like.
 */
export function igGrid<T extends { channels: Channel[]; media: MediaItem[]; status: string; scheduledAt: Date }>(
  posts: T[],
): T[] {
  return (posts ?? [])
    .filter((p) => p.channels?.includes('instagram'))
    .filter((p) => (p.media ?? []).length > 0)
    .filter((p) => p.status !== 'cancelled' && p.status !== 'expired')
    .sort((a, b) => b.scheduledAt.getTime() - a.scheduledAt.getTime());
}

/**
 * rt247 — why Facebook / Instagram refused to DELETE a post, in words the salon
 * can act on, or null to fall back to the generic Meta text.
 * Instagram deleting needs `instagram_manage_contents` on the Page connection
 * (Meta added the delete API in 12/2025); without it every IG delete fails.
 */
export function deleteRefusal(network: string, e: { message?: string; code?: number; error_subcode?: number } | null | undefined): string | null {
  if (!e) return null;
  const msg = String(e.message ?? '');
  const perm = e.code === 10 || e.code === 200 || /permission|not authorized|does not have/i.test(msg);
  if (network === 'Instagram') {
    if (e.error_subcode === 2207073) return 'Instagram: loại bài này (quảng cáo / một ảnh trong album) không gỡ được qua API — mở Instagram để xoá.';
    if (perm) return 'Instagram: Page chưa cấp quyền xoá bài (instagram_manage_contents) — Lumio bật quyền này rồi tiệm bấm "Kết nối lại" Facebook Page một lần là gỡ được.';
  }
  if (network === 'Facebook' && perm) return 'Facebook: token Page chưa có quyền quản lý bài (pages_manage_posts) — tiệm bấm "Kết nối lại" Facebook Page rồi thử lại.';
  return null;
}
