'use client';

// Salon-admin page for the Google review auto-reply system.
// - Connect the salon's Google Business Profile (OAuth).
// - Pick which Google location this salon is.
// - Configure the rule (4–5★ draft for one-tap approval, 1–3★ alert the manager).
// - Inbox: approve/post drafted replies, and see the reviews that need a human.
// Everything is tenant-scoped by the backend.

import { useCallback, useEffect, useState } from 'react';
import { fmtInTz } from '../../../lib/datetime';
import { SalonShell } from '../../../components/SalonShell';
import { useAuth } from '../../../lib/auth';
import { apiFetch } from '../../../lib/api';
import { ui } from '../../../lib/ui';
import { useLang } from '../../../lib/i18n';
import { usePaged, Pager } from '../../../components/ListFilter';
import { uiLocale } from '../../../lib/datetime';

interface GrSettings {
  enabled: boolean; connected: boolean; connectedEmail: string;
  accountId: string; locationId: string; locationTitle: string; hasLocation: boolean;
  autoMinStars: number; alertMaxStars: number; approveFirst: boolean;
  alertEmail: string; tone: string; aiInstruction: string; aiEnabled: boolean; lastSyncAt: string | null;
  replyExamples?: { stars: number; review: string; draft: string; final: string; at: string }[];
  /** Absent on any API build from before auto-reply existed. */
  autoReply?: { live: boolean; delayMinutes: number; dailyCap: number; onForThisSalon: boolean; minStars?: number | null; decidedBy?: 'salon' | 'office'; officeLevel?: string | null } | null;
  clientConfigured: boolean; redirectUri: string;
  counts: Record<string, number>;
  /** rt414: waiting reviews with no suggestion (older than the automatic window). Absent on older API builds. */
  emptyDrafts?: number;
  /**
   * What Google itself reports for this location, next to what Lumio holds.
   *
   * Absent on an older API build — the block that renders it stays out rather
   * than printing zeros, which would read as "this salon has no reviews".
   */
  google?: {
    total: number | null; rating: number | null; at: string | null;
    mirrored: number; answered: number; waiting: number;
  } | null;
  /** Reviews on file with no live connection behind them — leftovers of an earlier connection. */
  stale?: boolean;
}
interface GrReview {
  id: string; googleReviewId: string; reviewerName: string | null; reviewerPhoto: string | null;
  starRating: number; comment: string | null; status: string;
  draftReply: string | null; replyText: string | null; repliedAt: string | null;
  /** When this reply posts itself. Null when it is waiting for a person. */
  autoPostAt?: string | null;
  reviewCreatedAt: string | null;
}

type Lang = 'vi' | 'en';
const DICT: Record<string, { vi: string; en: string }> = {
  title: { vi: 'Trả lời đánh giá Google', en: 'Google review replies' },
  subtitle: {
    vi: 'Đánh giá tốt: soạn sẵn rồi tự đăng sau 30 phút nếu bạn không sửa. Đánh giá xấu: cũng soạn sẵn câu tham khảo, nhưng chờ bạn duyệt — duyệt ngay tại đây, không cần mở Google.',
    en: 'Good reviews: drafted, then posted after 30 minutes unless you change them. Bad ones: also drafted, but they wait for you — approve right here, no need to open Google.',
  },
  setup: { vi: 'Kết nối & cài đặt', en: 'Connection & settings' },
  setupOk: { vi: 'đang chạy', en: 'running' },
  setupTodo: { vi: 'cần hoàn tất', en: 'needs finishing' },
  setupHint: { vi: 'Google, địa điểm, quy tắc tự trả lời, giọng văn', en: 'Google, location, auto-reply rule, tone' },
  inboxEmptyHint: { vi: 'Không có gì cần bạn xử lý ở mục này.', en: 'Nothing waiting for you here.' },
  connectTitle: { vi: 'Kết nối Google Business Profile', en: 'Connect Google Business Profile' },
  connectDesc: { vi: 'Đăng nhập bằng tài khoản Google quản lý hồ sơ tiệm để hệ thống đọc và trả lời đánh giá.', en: 'Sign in with the Google account that manages this salon so we can read and reply to reviews.' },
  connectBtn: { vi: 'Kết nối Google', en: 'Connect Google' },
  connected: { vi: 'Đã kết nối', en: 'Connected' },
  disconnect: { vi: 'Ngắt kết nối', en: 'Disconnect' },
  notConfigured: { vi: '⚠️ Nền tảng chưa cấu hình OAuth Google (thiếu GBP_CLIENT_ID). Liên hệ Lumio.', en: '⚠️ Platform Google OAuth is not configured (missing GBP_CLIENT_ID). Contact Lumio.' },
  pendingApproval: { vi: 'Lưu ý: tính năng chỉ hoạt động sau khi Google duyệt quyền API (đơn Basic API Access).', en: 'Note: this only works after Google approves your API access (Basic API Access request).' },
  pickLocation: { vi: 'Chọn địa điểm tiệm trên Google', en: 'Choose this salon’s Google location' },
  loadLocations: { vi: 'Tải danh sách địa điểm', en: 'Load locations' },
  saveLocation: { vi: 'Lưu địa điểm', en: 'Save location' },
  noLocations: { vi: 'Chưa lấy được địa điểm (cần được Google duyệt và tài khoản phải quản lý hồ sơ).', en: 'No locations yet (needs Google approval and the account must manage the profile).' },
  locSet: { vi: 'đã chọn', en: 'selected' },
  changeLoc: { vi: 'Đổi địa điểm', en: 'Change location' },
  filterLoc: { vi: 'Lọc theo tên tiệm…', en: 'Filter by salon name…' },
  locCount: { vi: 'tiệm', en: 'shown' },
  pickFirst: { vi: 'Hãy chọn một tiệm trong danh sách trước.', en: 'Pick a location from the list first.' },
  resyncFresh: { vi: '↻ Xoá & đồng bộ lại', en: '↻ Reset & re-sync' },
  resyncHint: { vi: 'Xoá toàn bộ review đã lưu và kéo lại đúng địa điểm hiện tại (dọn dữ liệu lẫn từ trước).', en: 'Wipe all stored reviews and re-pull fresh for the current location.' },
  regen: { vi: '↻ Tạo lại', en: '↻ Regenerate' },
  aiInstr: { vi: 'Cách trả lời của tiệm (AI làm theo)', en: 'How the salon answers (the AI follows it)' },
  aiInstrPh: { vi: 'VD: Khách cảm ơn nhân viên → trả lời "chúng tôi sẽ chuyển lời tới team". Luôn viết đúng tên món: bánh mì, phở. Ký "Đội ngũ Phở Hằng". Không dùng dấu chấm than…', en: 'e.g. When a guest thanks the staff, say we will pass it on to the team. Always spell our dishes right: bánh mì, phở. Sign as "The Phở Hằng Team"…' },
  voiceTitle: { vi: '✍️ Văn phong & cách trả lời', en: '✍️ Tone & how replies read' },
  voiceSub: { vi: 'Tiệm tự chỉnh: chọn giọng văn, ghi quy tắc riêng, và mỗi lần tiệm sửa câu AI viết rồi đăng, AI ghi nhớ để lần sau viết giống vậy. Tên món / dịch vụ của tiệm luôn được viết đúng chính tả theo menu.', en: 'Set the tone, write your own rules, and every time you fix an AI draft before posting, the AI learns from it. Your dish / service names are always spelled as on your menu.' },
  voiceMoved: { vi: 'Giọng văn và cách trả lời: chỉnh ở mục "Văn phong & cách trả lời" ngay bên dưới.', en: 'Tone and how replies read: set in "Tone & how replies read" below.' },
  learnedTitle: { vi: 'AI đã học từ các lần tiệm sửa', en: 'Learned from your edits' },
  learnedSub: { vi: 'Các câu tiệm đã sửa trước khi đăng. AI viết theo giọng của những câu này. Bỏ những câu không muốn AI bắt chước.', en: 'Replies you fixed before posting. The AI writes like these. Remove any you do not want copied.' },
  forgetOne: { vi: 'Bỏ câu này', en: 'Remove' },
  forgetAll: { vi: 'Xoá hết', en: 'Clear all' },
  aiOn: { vi: 'AI đang bật', en: 'AI on' },
  aiOff: { vi: 'đang dùng mẫu (thêm ANTHROPIC_API_KEY để bật AI)', en: 'using templates (add ANTHROPIC_API_KEY for AI)' },
  testAi: { vi: '🧪 Thử AI viết một câu', en: '🧪 Test AI reply' },
  testingAi: { vi: 'Đang thử…', en: 'Testing…' },
  testOk: { vi: 'AI đang hoạt động! Đây là câu AI vừa viết:', en: 'AI is working! Here is what it wrote:' },
  testFallback: { vi: 'AI chưa chạy — đang dùng mẫu. Xem lỗi bên dưới:', en: 'AI not active — using a template. See error below:' },
  testSample: { vi: 'Review mẫu', en: 'Sample review' },
  autoSyncNote: { vi: 'Tự đồng bộ mỗi 15 phút — khỏi bấm Sync. Review xấu tự gửi email cảnh báo ngay.', en: 'Auto-syncs every 15 min — no need to click Sync. Bad reviews email you automatically.' },
  ruleTitle: { vi: 'Quy tắc trả lời', en: 'Reply rule' },
  ruleAuto: { vi: 'Tự soạn trả lời cho đánh giá từ', en: 'Auto-draft a reply for reviews of' },
  ruleStarUp: { vi: '★ trở lên', en: '★ and up' },
  ruleAlert: { vi: 'Báo quản lý (không tự trả lời) cho đánh giá từ', en: 'Alert the manager (no auto-reply) for reviews of' },
  ruleStarDown: { vi: '★ trở xuống', en: '★ and below' },
  settingsTitle: { vi: 'Cài đặt', en: 'Settings' },
  enable: { vi: 'Bật xử lý tự động', en: 'Enable auto-processing' },
  approveFirst: { vi: 'Chờ tôi duyệt trước khi đăng', en: 'Wait for my approval before posting' },
  approveOff: {
    vi: 'Đang TẮT — đánh giá 4-5 sao không có lời phàn nàn sẽ tự trả lời sau 30 phút. Từ 3 sao trở xuống, hoặc 4-5 sao có phàn nàn, luôn chờ người duyệt.',
    en: 'OFF — 4-5 star reviews with no complaint in them reply themselves after 30 minutes. Three stars or fewer, and any review that complains, always wait for a person.',
  },
  approveOn: {
    vi: 'Đang BẬT — mọi câu trả lời đều chờ bạn bấm duyệt, kể cả đánh giá 5 sao.',
    en: 'ON — every reply waits for you to approve it, including five-star reviews.',
  },
  tone: { vi: 'Giọng văn trả lời', en: 'Reply tone' },
  toneWarm: { vi: 'Ấm áp, thân thiện', en: 'Warm & friendly' },
  tonePro: { vi: 'Chuyên nghiệp', en: 'Professional' },
  toneShort: { vi: 'Ngắn gọn', en: 'Short' },
  alertEmail: { vi: 'Email nhận cảnh báo đánh giá xấu', en: 'Email for bad-review alerts' },
  alertEmailPh: { vi: 'để trống = dùng email tiệm', en: 'blank = use salon email' },
  save: { vi: 'Lưu', en: 'Save' },
  saved: { vi: 'Đã lưu ✓', en: 'Saved ✓' },
  syncNow: { vi: 'Đồng bộ đánh giá ngay', en: 'Sync reviews now' },
  syncing: { vi: 'Đang đồng bộ…', en: 'Syncing…' },
  lastSync: { vi: 'Lần đồng bộ gần nhất', en: 'Last sync' },
  apiOld: {
    vi: 'Bản API đang chạy CHƯA có tính năng tự trả lời. Công tắc bên trên hiện không có tác dụng — deploy API rồi hãy chỉnh.',
    en: 'The API build currently running does NOT have auto-reply. The switch above does nothing until the API is deployed.',
  },
  syncStale: {
    vi: 'Đồng bộ đã ngừng — hơn 1 tiếng chưa chạy. Không có đánh giá mới nào được kéo về và không câu trả lời nào được gửi. Kiểm tra API còn sống không.',
    en: 'Sync has stopped — nothing for over an hour. No new reviews are being pulled and no replies are going out. Check the API is up.',
  },
  never: { vi: 'chưa có', en: 'never' },
  inbox: { vi: 'Hộp đánh giá', en: 'Reviews inbox' },
  fNeeds: { vi: 'Cần xử lý', en: 'Needs attention' },
  fDraft: { vi: 'Chờ duyệt', en: 'To approve' },
  // The rule line said "→ Chờ duyệt" whatever the switch below it was set to,
  // so with auto-reply ON the screen stated the opposite of what it does.
  ruleAutoPost: { vi: 'Tự trả lời sau 30 phút', en: 'Posts itself after 30 minutes' },
  // "Đã trả lời" read as "replies Lumio sent", and most of them are replies the
  // owner wrote on Google years ago. The tab counts reviews that HAVE a reply,
  // whoever wrote it, and now says so.
  fReplied: { vi: 'Đã có trả lời', en: 'Has a reply' },
  fAll: { vi: 'Tất cả', en: 'All' },
  empty: { vi: 'Chưa có đánh giá nào ở mục này.', en: 'No reviews here yet.' },
  draftLabel: { vi: 'Lời trả lời gợi ý (sửa được):', en: 'Suggested reply (editable):' },
  approvePost: { vi: '✓ Duyệt & đăng lên Google', en: '✓ Approve & post to Google' },
  posting: { vi: 'Đang đăng…', en: 'Posting…' },
  skip: { vi: 'Bỏ qua', en: 'Skip' },
  replyOnGoogle: { vi: 'Trả lời trên Google', en: 'Reply on Google' },
  autoIn: { vi: 'Tự đăng sau', en: 'Posts itself in' },
  autoNow: { vi: 'Đang đăng…', en: 'Posting…' },
  autoNote: {
    vi: 'Không sửa gì thì câu này tự lên Google. Muốn đổi thì cứ sửa rồi bấm Duyệt & đăng — nó lên ngay.',
    en: 'Leave it and this goes up on its own. Change it and press Approve — it goes up immediately.',
  },
  handDraftNote: {
    vi: 'Câu gợi ý để tham khảo — đánh giá này KHÔNG bao giờ tự đăng. Sửa lại cho đúng ý tiệm rồi chép sang Google.',
    en: 'A starting point only — this review never posts itself. Edit it, then copy it across to Google.',
  },
  copyDraft: { vi: 'Chép câu trả lời', en: 'Copy the reply' },
  copied: { vi: '✓ Đã chép', en: '✓ Copied' },
  newReview: { vi: 'MỚI', en: 'NEW' },
  justReplied: { vi: 'VỪA TRẢ LỜI', en: 'JUST REPLIED' },
  markHandled: { vi: 'Đánh dấu đã xử lý', en: 'Mark handled' },
  yourReply: { vi: 'Trả lời của bạn:', en: 'Your reply:' },
  needsHuman: { vi: 'Đánh giá này KHÔNG bao giờ tự đăng — bạn duyệt thì mới lên.', en: 'This one never posts itself — it goes up only when you approve it.' },
  // ---- the totals block
  onGoogle: { vi: 'Trên Google Maps', en: 'On Google Maps' },
  grReviews: { vi: 'đánh giá', en: 'reviews' },
  mirroredLine: { vi: 'Lumio đã tải về', en: 'Lumio has pulled down' },
  hasReply: { vi: 'đã có trả lời', en: 'have a reply' },
  noReply: { vi: 'chưa trả lời', en: 'not answered' },
  catchingUp: {
    vi: 'Đang tải nốt đánh giá cũ — mỗi lần đồng bộ kéo thêm một ít, vài lần là đủ.',
    en: 'Still pulling older reviews — each sync fetches more; a few rounds and it is complete.',
  },
  staleTitle: { vi: 'Những đánh giá dưới đây là của kết nối Google TRƯỚC, hiện không còn kết nối.', en: 'The reviews below came from an EARLIER Google connection that is no longer active.' },
  staleBody: { vi: 'Có thể là địa điểm của tiệm khác. Xoá đi để màn hình chỉ hiện đánh giá của đúng tiệm sau khi kết nối lại Google.', en: 'They may belong to another location. Clear them so the screen shows only this salon’s reviews once Google is connected again.' },
  stalePurge: { vi: 'Xoá {n} đánh giá của kết nối cũ', en: 'Clear {n} reviews from the old connection' },
  stalePurged: { vi: 'Đã xoá đánh giá của kết nối cũ.', en: 'Cleared the old connection’s reviews.' },
  totalsNote: {
    vi: 'Số trong các thẻ dưới đây đếm đánh giá Lumio đã tải về, không phải tổng trên Google.',
    en: 'The tab counts below are the reviews Lumio holds, not the Google total.',
  },
  statsAt: { vi: 'số liệu lúc', en: 'as of' },
  // ---- replying to a hard review, from here
  postBad: { vi: 'Duyệt & đăng lên Google', en: 'Approve & post to Google' },
  postBadSure: { vi: 'Chắc chắn đăng công khai?', en: 'Post this publicly?' },
  badNote: {
    vi: 'Câu gợi ý để tham khảo — sửa cho đúng ý tiệm rồi bấm Duyệt & đăng, Lumio đăng thẳng lên Google hộ bạn (không cần đăng nhập Google).',
    en: 'A starting point — edit it, then press Approve & post and Lumio publishes it to Google for you (no Google sign-in needed).',
  },
  badEmpty: {
    vi: 'Chưa có câu gợi ý cho đánh giá này. Bạn tự viết vào ô dưới rồi bấm Duyệt & đăng.',
    en: 'No suggestion for this one yet. Type your own below, then press Approve & post.',
  },
  writeYours: { vi: 'Câu trả lời của bạn (sửa được):', en: 'Your reply (editable):' },
  onGoogleInstead: { vi: 'Mở trên Google', en: 'Open on Google' },
  connectedOk: { vi: 'Đã kết nối Google thành công 🎉', en: 'Google connected successfully 🎉' },
  connectErr: { vi: 'Kết nối Google thất bại. Thử lại.', en: 'Google connection failed. Try again.' },
  loading: { vi: 'Đang tải…', en: 'Loading…' },
};

export default function ReviewRepliesPage() {
  return <SalonShell><Inner /></SalonShell>;
}

function Inner() {
  const { token } = useAuth();
  const { lang } = useLang();
  const t = (k: string) => DICT[k]?.[lang as Lang] ?? k;

  const [s, setS] = useState<GrSettings | null>(null);
  const [reviews, setReviews] = useState<GrReview[]>([]);
  const pgReviews = usePaged(reviews, 12);
  const [filter, setFilter] = useState<'NEEDS_ATTENTION' | 'DRAFTED' | 'REPLIED' | 'ALL'>('DRAFTED');
  // Which hard review is asking "really?". Only one at a time, and it clears
  // itself the moment the button loses focus — a half-armed button left on
  // screen is a trap the next person walks into.
  const [confirmId, setConfirmId] = useState<string | null>(null);
  // A countdown that does not move is a picture of a countdown. One tick a
  // second, one state, and every card re-reads it — cheaper than a timer each.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  // THE WORK COMES FIRST. This screen used to open on two screens' worth of
  // connection and settings, with the reviews — the reason anyone comes here
  // every day — at the very bottom. Set-up is done once; it now folds away
  // under the inbox and only opens itself while something is still missing.
  const [setupOpen, setSetupOpen] = useState(false);
  /** Landed in the last day — what "mới" means on this screen. */
  const isFresh = (iso: string | null | undefined) =>
    Boolean(iso) && now - new Date(iso as string).getTime() < 24 * 3600 * 1000;
  const countdown = (iso: string) => {
    const ms = new Date(iso).getTime() - now;
    if (ms <= 0) return null;
    const m = Math.floor(ms / 60000);
    const sec = Math.floor((ms % 60000) / 1000);
    return m > 0 ? `${m} phút ${String(sec).padStart(2, '0')}` : `${sec} giây`;
  };
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [locations, setLocations] = useState<{ name: string; title: string; address: string; takenByOther?: boolean; takenBy?: string | null; takenBySlug?: string | null; takenTitle?: string | null }[] | null>(null);
  const [pickAccount, setPickAccount] = useState('');
  const [pickLoc, setPickLoc] = useState('');
  // rt252: the Lumio team may free a location an old, wrong link holds.
  const [canRelease, setCanRelease] = useState(false);
  const [releasing, setReleasing] = useState<string | null>(null);
  const [askRelease, setAskRelease] = useState<string | null>(null);
  async function releaseLoc(name: string) {
    setReleasing(name); setError(null);
    try {
      await apiFetch('/google-reviews/location/release', { method: 'POST', token, body: { locationId: name } });
      setAskRelease(null);
      await loadLocations();
      setPickLoc(name);
    } catch (e) { setError(e instanceof Error ? e.message : 'error'); }
    finally { setReleasing(null); }
  }
  const [locFilter, setLocFilter] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  // rt246: a one-off wish per review for "Viết lại theo ý".
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [testing, setTesting] = useState(false);
  const [aiTest, setAiTest] = useState<{ ok: boolean; mode: string; sample: string; reply: string; error?: string } | null>(null);

  const loadReviews = useCallback(async (status: string) => {
    if (!token) return;
    const q = status === 'ALL' ? '' : `?status=${status}`;
    const rows = await apiFetch<GrReview[]>(`/google-reviews/list${q}`, { token }).catch(() => [] as GrReview[]);
    setReviews(rows);
    const d: Record<string, string> = {};
    for (const r of rows) if (r.draftReply) d[r.id] = r.draftReply;
    setDrafts((prev) => ({ ...d, ...prev }));
  }, [token]);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true); setError(null);
    try {
      const st = await apiFetch<GrSettings>('/google-reviews', { token });
      setS(st);
      await loadReviews(filter);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load');
    } finally { setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  useEffect(() => { load(); }, [load]);

  // Banner after the OAuth round-trip (Google → /salon/reviews-replies?gbp=…).
  useEffect(() => {
    try {
      const p = new URLSearchParams(window.location.search).get('gbp');
      if (p === 'connected') setFlash(t('connectedOk'));
      else if (p === 'error') setError(t('connectErr'));
      if (p) window.history.replaceState({}, '', '/salon/reviews-replies');
    } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { if (!loading) loadReviews(filter); }, [filter, loading, loadReviews]);

  /**
   * Open on a tab that has something in it.
   *
   * "Chờ duyệt" is the right default the day auto-reply is doing its job and
   * the wrong one every other day: a salon with nothing waiting and two angry
   * reviews unanswered was shown "Chưa có đánh giá nào ở mục này" and concluded
   * the whole feature was dead. Runs once, and only while the owner has not
   * picked a tab themselves.
   */
  const [tabPicked, setTabPicked] = useState(false);
  useEffect(() => {
    if (tabPicked || loading || !s) return;
    setTabPicked(true);
    const c2 = s.counts || {};
    if ((c2.DRAFTED ?? 0) > 0) return;
    if ((c2.NEEDS_ATTENTION ?? 0) > 0) setFilter('NEEDS_ATTENTION');
    else if ((c2.REPLIED ?? 0) > 0) setFilter('REPLIED');
  }, [tabPicked, loading, s]);

  async function connect() {
    try {
      const r = await apiFetch<{ url: string }>('/google-reviews/connect', { token });
      window.location.href = r.url;
    } catch (e) { setError(e instanceof Error ? e.message : 'Failed'); }
  }
  async function disconnect() {
    setS(await apiFetch<GrSettings>('/google-reviews/disconnect', { method: 'POST', token }));
    setLocations(null);
    setReviews([]);
  }
  async function purgeStale() {
    setSyncing(true); setError(null);
    try {
      await apiFetch('/google-reviews/purge-stale', { method: 'POST', token });
      setReviews([]);
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Failed'); }
    finally { setSyncing(false); }
  }
  async function loadLocations() {
    setError(null);
    try {
      const r = await apiFetch<{ accountId: string; canRelease?: boolean; locations: { name: string; title: string; address: string; takenByOther?: boolean; takenBy?: string | null; takenBySlug?: string | null; takenTitle?: string | null }[] }>('/google-reviews/locations', { token });
      setLocations(r.locations); setPickAccount(r.accountId); setCanRelease(r.canRelease === true);
      // No silent default. The picker used to preselect locations[0] — on an
      // agency account that is whichever of 59 salons sorts first, and it was
      // saved for a shop whose owner had typed a different name into the
      // filter and watched the right row light up. Start on the location
      // already saved, or on nothing: a choice must be a tap.
      const current = r.locations.find((l) => l.name === s?.locationId || (s?.locationId ?? '').endsWith(`/${l.name}`));
      setPickLoc(current?.name ?? '');
    } catch (e) { setError(e instanceof Error ? e.message : 'Failed'); }
  }
  async function saveLocation() {
    if (!pickLoc) { setError(t('pickFirst')); return; }
    setError(null); setSaving(true); setSaved(false);
    try {
      const title = (locations ?? []).find((l) => l.name === pickLoc)?.title || '';
      const next = await apiFetch<GrSettings>('/google-reviews/location', { method: 'POST', token, body: { accountId: pickAccount, locationId: pickLoc, locationTitle: title } });
      setS(next); setSaved(true); setTimeout(() => setSaved(false), 2500);
      setLocations(null); setLocFilter(''); // collapse picker → shows the "Change location" button + saved title
      setReviews([]); // clear the old location's reviews from view immediately
      await sync(); // pull the newly-selected location's reviews right away
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed');
    } finally { setSaving(false); }
  }
  async function saveSettings(patch: Partial<GrSettings> & { forgetExample?: number }) {
    if (!s) return;
    setSaving(true); setError(null); setSaved(false);
    try {
      const next = await apiFetch<GrSettings>('/google-reviews/settings', { method: 'POST', token, body: patch });
      setS(next); setSaved(true); setTimeout(() => setSaved(false), 2000);
    } catch (e) { setError(e instanceof Error ? e.message : 'Save failed'); }
    finally { setSaving(false); }
  }
  async function sync() {
    setSyncing(true); setError(null);
    try {
      await apiFetch('/google-reviews/sync', { method: 'POST', token });
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Sync failed'); }
    finally { setSyncing(false); }
  }
  async function resync() {
    setSyncing(true); setError(null); setReviews([]);
    try {
      await apiFetch('/google-reviews/resync', { method: 'POST', token });
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Failed'); }
    finally { setSyncing(false); }
  }
  async function testAi() {
    setTesting(true); setError(null); setAiTest(null);
    try {
      const r = await apiFetch<{ ok: boolean; mode: string; sample: string; reply: string; error?: string }>('/google-reviews/test-ai', { method: 'POST', token });
      setAiTest(r);
    } catch (e) { setError(e instanceof Error ? e.message : 'Failed'); }
    finally { setTesting(false); }
  }
  /** Settings again, purely for the numbers: counts and the Google totals. */
  const refreshCounts = useCallback(async () => {
    if (!token) return;
    const st = await apiFetch<GrSettings>('/google-reviews', { token }).catch(() => null);
    if (st) setS(st);
  }, [token]);

  /** rt414: the owner asks for suggestions on the old reviews that have none. */
  async function draftMissing() {
    setBusyId('draft-missing'); setError(null);
    try {
      const r = await apiFetch<{ written: number; left: number }>('/google-reviews/draft-missing', { method: 'POST', token });
      setFlash(lang === 'vi'
        ? `Đã soạn ${r.written} câu trả lời.${r.left > 0 ? ` Còn ${r.left} đánh giá chưa có gợi ý, bấm lần nữa để soạn tiếp.` : ''}`
        : `Wrote ${r.written} suggestions.${r.left > 0 ? ` ${r.left} left — press again.` : ''}`);
      await Promise.all([loadReviews(filter), refreshCounts()]);
    } catch (e) { setError(e instanceof Error ? e.message : 'Failed'); }
    finally { setBusyId(null); }
  }

  async function approve(id: string) {
    setBusyId(id); setError(null);
    try {
      await apiFetch(`/google-reviews/${id}/approve`, { method: 'POST', token, body: { text: drafts[id] } });
      // Both: the list this tab shows, and the tallies above it. Posting a
      // reply and watching "chưa trả lời 2" stay at 2 reads as a failure.
      await Promise.all([loadReviews(filter), refreshCounts()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed');
      // rt402: a review Google no longer has is removed on the server — show the list as it now is.
      await Promise.all([loadReviews(filter), refreshCounts()]).catch(() => undefined);
    }
    finally { setBusyId(null); }
  }
  async function regenerate(id: string, note?: string) {
    setBusyId(id); setError(null);
    try {
      const r = await apiFetch<{ draft: string }>(`/google-reviews/${id}/regenerate`, { method: 'POST', token, body: note?.trim() ? { note: note.trim() } : {} });
      setDrafts((d) => ({ ...d, [id]: r.draft }));
    } catch (e) { setError(e instanceof Error ? e.message : 'Failed'); }
    finally { setBusyId(null); }
  }
  async function skip(id: string) {
    setBusyId(id);
    try { await apiFetch(`/google-reviews/${id}/skip`, { method: 'POST', token }); await Promise.all([loadReviews(filter), refreshCounts()]); }
    catch (e) { setError(e instanceof Error ? e.message : 'Failed'); }
    finally { setBusyId(null); }
  }

  const stars = (n: number) => '★'.repeat(Math.max(0, Math.min(5, n))) + '☆'.repeat(Math.max(0, 5 - n));
  // Filter the (possibly long) location list by name so the salon is easy to find.
  const filteredLocs = (locations ?? []).filter((l) => `${l.title} ${l.address}`.toLowerCase().includes(locFilter.trim().toLowerCase()));
  // THE BUG THIS REPLACES: a controlled <select> whose value was filtered out
  // of its options. The browser highlighted the first remaining row; React's
  // state still held the old id; no change event fired; Save sent the old id.
  // Now a pick that the filter has hidden is dropped, so what is highlighted
  // and what gets saved cannot disagree.
  useEffect(() => {
    if (pickLoc && locations && !filteredLocs.some((l) => l.name === pickLoc)) setPickLoc('');
  }, [locFilter]); // eslint-disable-line react-hooks/exhaustive-deps
  const pickedTitle = (locations ?? []).find((l) => l.name === pickLoc)?.title ?? '';

  if (loading || !s) {
    return <section><h1 style={{ fontSize: 24, margin: 0 }}>{t('title')}</h1><p style={{ color: 'var(--c94a3b8)' }}>{t('loading')}</p></section>;
  }

  const c = s.counts || {};
  return (
    <section style={{ maxWidth: 860 }}>
      <h1 style={{ fontSize: 24, margin: '0 0 4px' }}>{t('title')}</h1>
      <p style={{ color: 'var(--c94a3b8)', margin: '0 0 14px', fontSize: 14 }}>{t('subtitle')}</p>

      {flash && <div style={{ ...ui.banner, background: 'var(--c14532d)', color: 'var(--cbbf7d0)' }}>{flash}</div>}
      {error && <div style={ui.banner}>{error}</div>}
      {!s.clientConfigured && <div style={{ ...ui.banner, background: 'var(--c78350f)', color: 'var(--cfed7aa)' }}>{t('notConfigured')}</div>}

      {/* Set-up: one thin bar ABOVE the inbox. It sat under the inbox for a
          day and the owner could not find "Connect Google" at all — forty
          cards down is the same as gone. Folded when everything is set,
          open by itself while something is missing. */}
      {(() => {
        const ready = Boolean(s.connected && s.hasLocation);
        const open = setupOpen || !ready;
        return (
          <div style={{ marginBottom: 16 }}>
            <button
              type="button"
              onClick={() => setSetupOpen((v) => !v)}
              disabled={!ready}
              style={{
                width: '100%', display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left', cursor: ready ? 'pointer' : 'default',
                background: 'var(--c111827)', border: '1px solid var(--c334155)', borderRadius: open ? '12px 12px 0 0' : 12,
                padding: '12px 16px', color: 'var(--ce2e8f0)', fontFamily: 'inherit',
              }}
            >
              <span style={{ fontSize: 15, fontWeight: 600, whiteSpace: 'nowrap' }}>⚙️ {t('setup')}</span>
              <span style={{ fontSize: 12, fontWeight: 600, borderRadius: 999, padding: '2px 9px', whiteSpace: 'nowrap', flexShrink: 0, background: ready ? 'var(--c064e3b)' : 'var(--wash-amber)', color: ready ? 'var(--ink-good)' : 'var(--ink-warn)' }}>
                {ready ? `● ${t('setupOk')}` : `⚠ ${t('setupTodo')}`}
              </span>
              <span style={{ fontSize: 12, color: 'var(--c64748b)', marginLeft: 4, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {ready ? `${s.connectedEmail || 'Google'}${s.locationTitle ? ` · 📍 ${s.locationTitle}` : ''}` : t('setupHint')}
              </span>
              {ready && <span style={{ marginLeft: 'auto', color: 'var(--c64748b)', fontSize: 12 }}>{open ? '▴' : '▾'}</span>}
            </button>
            {open && (
              <div style={{ border: '1px solid var(--c334155)', borderTop: 'none', borderRadius: '0 0 12px 12px', padding: 16, background: 'var(--c0b1120)' }}>
      {/* Connection */}
              <div style={{ ...ui.card, marginBottom: 16 }}>
                {!s.connected ? (
                  <div>
                    <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--ce2e8f0)', marginBottom: 6 }}>{t('connectTitle')}</div>
                    <p style={{ color: 'var(--c94a3b8)', fontSize: 14, margin: '0 0 14px', lineHeight: 1.5 }}>{t('connectDesc')}</p>
                    <button onClick={connect} disabled={!s.clientConfigured} style={{ ...ui.primaryBtn, opacity: s.clientConfigured ? 1 : 0.5 }}>{t('connectBtn')}</button>
                    <p style={{ color: 'var(--c64748b)', fontSize: 12, margin: '12px 0 0' }}>{t('pendingApproval')}</p>
                  </div>
                ) : (
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                      <div style={{ fontSize: 14, color: 'var(--ce2e8f0)' }}>
                        <span style={{ color: 'var(--ink-good)', fontWeight: 600 }}>● {t('connected')}</span>
                        {s.connectedEmail ? <span style={{ color: 'var(--c94a3b8)' }}> · {s.connectedEmail}</span> : null}
                      </div>
                      <button onClick={disconnect} style={ui.dangerBtn}>{t('disconnect')}</button>
                    </div>

                    {/* Location picker — always available (even after one is set) + searchable,
                        since an agency account can manage many salons. */}
                    <div style={{ marginTop: 14, borderTop: '1px solid var(--c334155)', paddingTop: 14 }}>
                      <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--ce2e8f0)', marginBottom: 8 }}>
                        {t('pickLocation')}
                        {s.hasLocation && <span style={{ color: 'var(--ink-good)', fontWeight: 500, marginLeft: 8, fontSize: 12 }}>✓ {t('locSet')}</span>}
                      </div>
                      {s.hasLocation && s.locationTitle && (
                        <div style={{ fontSize: 13, color: 'var(--ccbd5e1)', marginBottom: 10 }}>📍 <strong>{s.locationTitle}</strong>{saved && <span style={{ color: 'var(--ink-good)', marginLeft: 8, fontSize: 12 }}>{t('saved')}</span>}</div>
                      )}
                      {locations === null ? (
                        <button onClick={loadLocations} style={ui.primaryBtn}>{s.hasLocation ? t('changeLoc') : t('loadLocations')}</button>
                      ) : locations.length === 0 ? (
                        <p style={{ color: 'var(--c94a3b8)', fontSize: 13 }}>{t('noLocations')}</p>
                      ) : (
                        <div>
                          <input value={locFilter} onChange={(e) => setLocFilter(e.target.value)} placeholder={t('filterLoc')} style={{ ...ui.input, marginBottom: 8, maxWidth: 420 }} />
                          {/* Rows, not a <select>: a tap is a choice, the chosen row is
                              the only highlighted one, and the button below names what
                              it will save — three places that now all say the same thing. */}
                          <div role="listbox" style={{ maxWidth: 560, maxHeight: 300, overflowY: 'auto', border: '1px solid var(--c334155)', borderRadius: 10, background: 'var(--c0f172a)' }}>
                            {filteredLocs.length === 0 && (
                              <div style={{ padding: '12px 14px', fontSize: 13, color: 'var(--c64748b)' }}>—</div>
                            )}
                            {filteredLocs.map((l) => {
                              const on = l.name === pickLoc;
                              // rt252: the other salon saved a DIFFERENT name for this place → its link is stale.
                              const stale = !!(l.takenByOther && l.takenTitle && l.takenTitle.trim().toLowerCase() !== l.title.trim().toLowerCase());
                              return (
                                <div key={l.name} style={{ borderTop: '1px solid var(--line)' }}>
                                <button
                                  type="button"
                                  role="option"
                                  aria-selected={on}
                                  onClick={() => { if (!l.takenByOther) setPickLoc(l.name); }}
                                  disabled={l.takenByOther}
                                  title={l.takenByOther ? (l.takenBy ? `Đã gắn cho tiệm ${l.takenBy} / Linked to ${l.takenBy}` : 'Địa điểm này đã gắn cho một tiệm khác / Linked to another salon') : undefined}
                                  style={{
                                    opacity: l.takenByOther ? 0.45 : 1,
                                    display: 'block', width: '100%', textAlign: 'left', cursor: l.takenByOther ? 'not-allowed' : 'pointer', fontFamily: 'inherit',
                                    padding: '10px 14px', border: 'none',
                                    borderLeft: `4px solid ${on ? '#6366f1' : 'transparent'}`,
                                    background: on ? 'rgba(99,102,241,.16)' : 'transparent',
                                  }}
                                >
                                  <div style={{ fontSize: 14, fontWeight: on ? 800 : 600, color: 'var(--ce2e8f0)' }}>{on ? '✓ ' : ''}{l.title}</div>
                                  {l.address && <div style={{ fontSize: 12, color: 'var(--c94a3b8)', marginTop: 2 }}>{l.address}</div>}
                                  {l.takenByOther && <div style={{ fontSize: 12, color: 'var(--ink-warn)', marginTop: 2 }}>{l.takenBy ? <>Đã gắn cho tiệm <b>{l.takenBy}</b>{l.takenBySlug ? ` (${l.takenBySlug})` : ''} · Linked to <b>{l.takenBy}</b></> : 'Đã gắn cho một tiệm khác · Linked to another salon'}</div>}
                                </button>
                                {l.takenByOther && canRelease && (
                                  <div style={{ padding: '0 14px 10px 18px', fontSize: 12, color: 'var(--ccbd5e1)', lineHeight: 1.5 }}>
                                    {l.takenTitle && <div>Tiệm đó đang lưu tên địa điểm: <b>{l.takenTitle}</b>{stale ? ' — khác tên địa điểm này, nhiều khả năng là gắn nhầm cũ.' : ''}</div>}
                                    {askRelease !== l.name ? (
                                      <button type="button" onClick={() => setAskRelease(l.name)} style={{ ...ghostBtn, padding: '6px 10px', fontSize: 12, marginTop: 6 }}>
                                        Gỡ khỏi {l.takenBy ?? 'tiệm kia'} để gắn cho tiệm này
                                      </button>
                                    ) : (
                                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6, alignItems: 'center' }}>
                                        <span>Gỡ địa điểm “{l.title}” khỏi <b>{l.takenBy ?? 'tiệm kia'}</b>? Tiệm đó sẽ phải chọn lại địa điểm của mình.</span>
                                        <button type="button" onClick={() => void releaseLoc(l.name)} disabled={releasing === l.name} style={{ ...ui.primaryBtn, padding: '6px 12px', fontSize: 12 }}>{releasing === l.name ? '…' : 'Gỡ và chọn cho tiệm này'}</button>
                                        <button type="button" onClick={() => setAskRelease(null)} style={{ ...ghostBtn, padding: '6px 10px', fontSize: 12 }}>Thôi</button>
                                      </div>
                                    )}
                                  </div>
                                )}
                                </div>
                              );
                            })}
                          </div>
                          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginTop: 10 }}>
                            <button onClick={saveLocation} disabled={!pickLoc || saving} style={{ ...ui.primaryBtn, opacity: pickLoc ? 1 : 0.5 }}>
                              {pickLoc ? `${t('saveLocation')}: ${pickedTitle}` : t('saveLocation')}
                            </button>
                            {!pickLoc && <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{t('pickFirst')}</span>}
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--c64748b)', marginTop: 6 }}>{filteredLocs.length}/{locations.length} {t('locCount')}</div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Rule + settings */}
              <div style={{ ...ui.card, marginBottom: 16 }}>
                <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--ce2e8f0)', marginBottom: 12 }}>{t('settingsTitle')}</div>

                <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, cursor: 'pointer', fontSize: 14, color: 'var(--ce2e8f0)' }}>
                  <input type="checkbox" checked={s.enabled} onChange={(e) => saveSettings({ enabled: e.target.checked })} />
                  {t('enable')}
                </label>

                {/* Rule */}
                <div style={{ background: 'var(--c0f172a)', border: '1px solid var(--c334155)', borderRadius: 10, padding: 12, marginBottom: 12, fontSize: 14, color: 'var(--ccbd5e1)', lineHeight: 1.9 }}>
                  <div>
                    {t('ruleAuto')}{' '}
                    <select value={s.autoMinStars} onChange={(e) => saveSettings({ autoMinStars: Number(e.target.value) })} style={selStyle}>
                      <option value={4}>4</option><option value={5}>5</option>
                    </select>{' '}{t('ruleStarUp')}{' '}
                    <span style={{ color: 'var(--ink-good)' }}>→ {t(s.autoReply && s.autoReply.live ? (s.autoReply.onForThisSalon ? 'ruleAutoPost' : 'fDraft') : (s.approveFirst ? 'fDraft' : 'ruleAutoPost'))}</span>
                  </div>
                  <div>
                    {t('ruleAlert')}{' '}
                    <select value={s.alertMaxStars} onChange={(e) => saveSettings({ alertMaxStars: Number(e.target.value) })} style={selStyle}>
                      <option value={2}>2</option><option value={3}>3</option>
                    </select>{' '}{t('ruleStarDown')} <span style={{ color: 'var(--ink-warn)' }}>→ {t('fNeeds')}</span>
                  </div>
                </div>

                <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, cursor: 'pointer', fontSize: 14, color: 'var(--ce2e8f0)' }}>
                  <input type="checkbox" checked={s.approveFirst} onChange={(e) => saveSettings({ approveFirst: e.target.checked })} />
                  {t('approveFirst')}
                </label>
                <div style={{
                  fontSize: 12, lineHeight: 1.6, marginTop: -6, marginBottom: 12, paddingLeft: 24,
                  color: s.approveFirst ? 'var(--c94a3b8)' : 'var(--c6ee7b7)',
                }}>
                  {t(s.approveFirst ? 'approveOn' : 'approveOff')}
                </div>
                {/* A switch that silently does nothing is worse than a missing switch.
                    The block is absent on older builds, which is exactly what makes it
                    a reliable test of what is answering. */}
                {/* rt514: the AI office's level for Vy overrides this switch once the owner picked one — say so, with where to change it. */}
                {s.autoReply?.live && s.autoReply.decidedBy === 'office' && (
                  <div style={{
                    fontSize: 12, lineHeight: 1.6, marginTop: -4, marginBottom: 12, padding: '10px 12px', borderRadius: 9,
                    background: s.autoReply.onForThisSalon ? 'var(--wash-green, transparent)' : 'var(--wash-amber)',
                    border: `1px solid ${s.autoReply.onForThisSalon ? 'var(--ink-good)' : 'var(--cf59e0b)'}`,
                    color: s.autoReply.onForThisSalon ? 'var(--ink-good)' : 'var(--cfcd34d)',
                  }}>
                    {s.autoReply.onForThisSalon
                      ? (lang === 'vi' ? `Văn phòng AI đang cho Vy tự đăng trả lời đánh giá từ ${s.autoReply.minStars} sao.` : `The AI office lets Vy post replies by herself from ${s.autoReply.minStars} stars.`)
                      : (lang === 'vi' ? '⚠ Văn phòng AI đang để Vy "Hỏi trước": trả lời chỉ soạn sẵn, chờ người duyệt. Muốn tự đăng, vào Văn phòng AI › Vy và chọn mức tự làm.' : '⚠ The AI office has Vy on "Ask first": replies are drafted and wait for approval. To post by themselves, open AI office › Vy and raise her level.')}{' '}
                    <a href="/salon/office" style={{ color: 'inherit', fontWeight: 700 }}>{lang === 'vi' ? 'Mở Văn phòng AI →' : 'Open AI office →'}</a>
                  </div>
                )}
                {!s.autoReply?.live && (
                  <div style={{
                    fontSize: 12, lineHeight: 1.6, marginTop: -4, marginBottom: 12, padding: '10px 12px',
                    borderRadius: 9, background: 'var(--wash-amber)', border: '1px solid var(--cf59e0b)', color: 'var(--cfcd34d)',
                  }}>
                    ⚠ {t('apiOld')}
                  </div>
                )}

                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                  <div style={{ flex: '2 1 300px' }}>
                    <label style={ui.label}>{t('alertEmail')}</label>
                    <input value={s.alertEmail} placeholder={t('alertEmailPh')} onChange={(e) => setS({ ...s, alertEmail: e.target.value })}
                      onBlur={(e) => saveSettings({ alertEmail: e.target.value })} style={ui.input} />
                  </div>
                </div>

                <div style={{ marginTop: 12, fontSize: 12, color: 'var(--c94a3b8)' }}>{t('voiceMoved')}</div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 14, flexWrap: 'wrap' }}>
                  <button onClick={sync} disabled={syncing || !s.connected || !s.hasLocation} style={{ ...ui.primaryBtn, opacity: (s.connected && s.hasLocation) ? 1 : 0.5 }}>
                    {syncing ? t('syncing') : t('syncNow')}
                  </button>
                  <button onClick={resync} disabled={syncing || !s.connected || !s.hasLocation} title={t('resyncHint')}
                    style={{ ...ghostBtn, padding: '9px 12px', fontSize: 12, opacity: (s.connected && s.hasLocation) ? 1 : 0.5 }}>
                    {t('resyncFresh')}
                  </button>
                  {saving ? <span style={{ color: 'var(--c94a3b8)', fontSize: 12 }}>…</span> : saved ? <span style={{ color: 'var(--ink-good)', fontSize: 12 }}>{t('saved')}</span> : null}
                  <span style={{ color: 'var(--c64748b)', fontSize: 12, marginLeft: 'auto' }}>
                    {t('lastSync')}: {s.lastSyncAt ? fmtInTz(s.lastSyncAt, { dateStyle: 'short', timeStyle: 'short' }) : t('never')}
                  </span>
                </div>
                {/* A DEAD SYNC LOOKED EXACTLY LIKE A LIVE ONE.
                    The screen said "auto-syncs every 15 minutes" in green and printed a
                    timestamp next to it, and the timestamp had been fourteen hours old
                    for half a day. Nothing on the page connected those two facts, so
                    the honest reading of the screen was "it is working" — which is the
                    worst thing a status line can do. The green promise now only shows
                    while the promise is being kept. */}
                {s.enabled && s.hasLocation && (() => {
                  const age = s.lastSyncAt ? Date.now() - new Date(s.lastSyncAt).getTime() : Infinity;
                  const stale = age > 60 * 60 * 1000;
                  return stale ? (
                    <div style={{
                      fontSize: 12, lineHeight: 1.6, marginTop: 10, padding: '10px 12px', borderRadius: 9,
                      background: 'var(--wash-red)', border: '1px solid var(--cf87171)', color: 'var(--cf87171)',
                    }}>
                      ⚠ {t('syncStale')}
                    </div>
                  ) : (
                    <div style={{ fontSize: 12, color: 'var(--ink-good)', marginTop: 8 }}>🔄 {t('autoSyncNote')}</div>
                  );
                })()}
              </div>

              </div>
            )}
          </div>
        );
      })()}
      {/* rt246: the salon's voice — always visible, not inside the folded setup. */}
      <div style={{ ...ui.card, marginBottom: 14 }}>
        <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 2 }}>{t('voiceTitle')}{saving ? <span style={{ color: 'var(--c94a3b8)', fontSize: 12, fontWeight: 400 }}> …</span> : saved ? <span style={{ color: 'var(--ink-good)', fontSize: 12, fontWeight: 400 }}> · {t('saved')}</span> : null}</div>
        <div style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.55, marginBottom: 12 }}>{t('voiceSub')}</div>
        <div style={{ maxWidth: 320 }}>
          <label style={ui.label}>{t('tone')}</label>
          <select value={s.tone} onChange={(e) => saveSettings({ tone: e.target.value })} style={ui.input}>
            <option value="warm">{t('toneWarm')}</option>
            <option value="professional">{t('tonePro')}</option>
            <option value="short">{t('toneShort')}</option>
          </select>
        </div>
                <div style={{ marginTop: 14 }}>
                  <label style={ui.label}>
                    {t('aiInstr')}{' '}
                    {s.aiEnabled
                      ? <span style={{ color: 'var(--ink-good)' }}>· ✨ {t('aiOn')}</span>
                      : <span style={{ color: 'var(--ink-warn)' }}>· {t('aiOff')}</span>}
                  </label>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '2px 0 8px' }}>
                    {VOICE_CHIPS.map((c) => (
                      <button key={c.en} type="button" onClick={() => { const add = lang === 'vi' ? c.vi : c.en; const next = s.aiInstruction.trim() ? `${s.aiInstruction.trim()}\n${add}` : add; setS({ ...s, aiInstruction: next }); void saveSettings({ aiInstruction: next }); }}
                        style={{ ...ghostBtn, padding: '6px 10px', fontSize: 12, borderRadius: 999 }}>+ {lang === 'vi' ? c.label : c.labelEn}</button>
                    ))}
                  </div>
                  <textarea value={s.aiInstruction} placeholder={t('aiInstrPh')} rows={4}
                    onChange={(e) => setS({ ...s, aiInstruction: e.target.value })}
                    onBlur={(e) => saveSettings({ aiInstruction: e.target.value })}
                    style={{ ...ui.input, resize: 'vertical', lineHeight: 1.5 }} />
                  <div style={{ marginTop: 8 }}>
                    <button onClick={testAi} disabled={testing} style={{ ...ghostBtn, padding: '7px 12px', fontSize: 12 }}>{testing ? t('testingAi') : t('testAi')}</button>
                  </div>
                  {aiTest && (
                    <div style={{ marginTop: 10, background: 'var(--c0f172a)', border: `1px solid ${aiTest.ok ? 'var(--c14532d)' : 'var(--c7f1d1d)'}`, borderRadius: 10, padding: 12 }}>
                      <div style={{ fontSize: 12, color: aiTest.ok ? 'var(--ink-good)' : 'var(--ink-warn)', fontWeight: 600, marginBottom: 6 }}>
                        {aiTest.ok ? `✨ ${t('testOk')}` : `⚠️ ${t('testFallback')}`}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--c94a3b8)', marginBottom: 4 }}>{t('testSample')}: &ldquo;{aiTest.sample}&rdquo;</div>
                      <div style={{ fontSize: 14, color: 'var(--ce2e8f0)', lineHeight: 1.5 }}>💬 {aiTest.reply}</div>
                      {aiTest.error && <div style={{ fontSize: 12, color: 'var(--cfca5a5)', marginTop: 6 }}>{aiTest.error}</div>}
                    </div>
                  )}
                </div>

        {(s.replyExamples?.length ?? 0) > 0 && (
          <div style={{ marginTop: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <div style={{ fontWeight: 700, fontSize: 14 }}>{t('learnedTitle')} ({s.replyExamples!.length})</div>
              <button type="button" onClick={() => void saveSettings({ forgetExample: -1 })} style={{ ...ghostBtn, padding: '5px 10px', fontSize: 12, marginLeft: 'auto' }}>{t('forgetAll')}</button>
            </div>
            <div style={{ fontSize: 12, color: 'var(--c94a3b8)', margin: '2px 0 8px', lineHeight: 1.5 }}>{t('learnedSub')}</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {s.replyExamples!.map((x, i) => (
                <div key={`${x.at}-${i}`} style={{ border: '1px solid var(--c334155)', borderRadius: 10, padding: 10, fontSize: 12, lineHeight: 1.5 }}>
                  <div style={{ color: 'var(--c94a3b8)' }}>{'★'.repeat(Math.max(0, Math.min(5, x.stars)))} “{x.review.slice(0, 140)}{x.review.length > 140 ? '…' : ''}”</div>
                  <div style={{ color: 'var(--c94a3b8)', textDecoration: 'line-through', marginTop: 4 }}>AI: {x.draft}</div>
                  <div style={{ color: 'var(--ce2e8f0)', marginTop: 2 }}>✓ {x.final}</div>
                  <button type="button" onClick={() => void saveSettings({ forgetExample: i })} style={{ ...ghostBtn, padding: '4px 10px', fontSize: 12, marginTop: 6 }}>{t('forgetOne')}</button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      {/* Inbox */}
      <div style={{ ...ui.card }}>
        {/* WHAT THE SALON ACTUALLY HAS, BEFORE ANY TAB COUNT.
            The first question an owner asks this screen is "I have 187 reviews,
            why does it say 53?" — and the honest answer is that those were two
            different numbers all along. Both are printed, with the gap named. */}
        {s.stale && s.google && (
          <div style={{ background: 'rgba(245,158,11,0.12)', border: '1px solid var(--ink-warn)', borderRadius: 10, padding: '11px 13px', marginBottom: 12, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ flex: '1 1 320px', minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--ink-warn)' }}>⚠ {t('staleTitle')}</div>
              <div style={{ fontSize: 12, color: 'var(--ccbd5e1)', marginTop: 2, lineHeight: 1.5 }}>{t('staleBody')}</div>
            </div>
            <button type="button" onClick={purgeStale} disabled={syncing}
              style={{ ...ui.primaryBtn, background: 'var(--ink-warn)', color: '#111827', whiteSpace: 'nowrap', opacity: syncing ? 0.6 : 1 }}>
              {t('stalePurge').replace('{n}', String(s.google.mirrored))}
            </button>
          </div>
        )}
        {s.google && (
          <div style={{
            display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap',
            background: 'var(--c0f172a)', border: '1px solid var(--c334155)',
            borderRadius: 10, padding: '11px 13px', marginBottom: 12,
          }}>
            <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{t('onGoogle')}:</span>
            {typeof s.google.rating === 'number' && (
              <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--ink-warn)' }}>
                ★ {s.google.rating.toFixed(1)}
              </span>
            )}
            <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--ce2e8f0)' }}>
              {typeof s.google.total === 'number' ? s.google.total : '—'} {t('grReviews')}
            </span>
            <span style={{ fontSize: 12, color: 'var(--c64748b)' }}>
              · {t('mirroredLine')} {s.google.mirrored} ({s.google.answered} {t('hasReply')}, {s.google.waiting} {t('noReply')})
            </span>
            {s.google.at && (
              <span style={{ fontSize: 12, color: 'var(--ink-faint)' }}>
                · {t('statsAt')} {fmtInTz(s.google.at, { dateStyle: 'short', timeStyle: 'short' })}
              </span>
            )}
            {typeof s.google.total === 'number' && s.google.total > s.google.mirrored && (
              <div style={{ flexBasis: '100%', fontSize: 12, color: 'var(--cfbbf24)', lineHeight: 1.55, marginTop: 2 }}>
                {t('catchingUp')}
              </div>
            )}
            <div style={{ flexBasis: '100%', fontSize: 12, color: 'var(--c64748b)', lineHeight: 1.5, marginTop: 2 }}>
              {t('totalsNote')}
            </div>
          </div>
        )}
        {(s.emptyDrafts ?? 0) > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '12px 14px', marginBottom: 12, borderRadius: 10, border: '1px solid var(--line)', background: 'var(--c0f172a)' }}>
            <div style={{ marginRight: 'auto', minWidth: 0, fontSize: 14, color: 'var(--ce2e8f0)', lineHeight: 1.5 }}>
              <b>{lang === 'vi' ? `${s.emptyDrafts} đánh giá cũ chưa có câu trả lời gợi ý.` : `${s.emptyDrafts} older reviews have no suggested reply.`}</b>{' '}
              {lang === 'vi' ? 'Máy chỉ tự soạn cho đánh giá trong 45 ngày gần đây. Bấm để máy soạn cho các đánh giá cũ; ô trống thì không tự đăng được.' : 'Suggestions are written by themselves only for the last 45 days. Press to write them for older reviews; an empty box cannot post by itself.'}
            </div>
            <button type="button" onClick={() => void draftMissing()} disabled={busyId === 'draft-missing'} style={{ ...ghostBtn, minHeight: 44 }}>
              {busyId === 'draft-missing' ? (lang === 'vi' ? 'Đang soạn…' : 'Writing…') : (lang === 'vi' ? 'Soạn trả lời cho đánh giá cũ' : 'Write replies for older reviews')}
            </button>
          </div>
        )}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
          <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--ce2e8f0)' }}>{t('inbox')}</div>
          <div style={{ display: 'flex', gap: 6, marginLeft: 'auto', flexWrap: 'wrap' }}>
            {([['DRAFTED', 'fDraft', c.DRAFTED], ['NEEDS_ATTENTION', 'fNeeds', c.NEEDS_ATTENTION], ['REPLIED', 'fReplied', c.REPLIED], ['ALL', 'fAll', undefined]] as const).map(([key, lbl, n]) => (
              <button key={key} onClick={() => setFilter(key)}
                style={{ ...tabStyle, ...(filter === key ? tabActive : {}) }}>
                {t(lbl)}{typeof n === 'number' ? ` (${n})` : ''}
              </button>
            ))}
          </div>
        </div>

        {reviews.length === 0 ? (
          <p style={{ color: 'var(--c94a3b8)', fontSize: 14, padding: '10px 0' }}>{t('empty')}</p>
        ) : (
          <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {pgReviews.paged.map((r) => (
              <div key={r.id} style={{ background: 'var(--c0f172a)', border: '1px solid var(--c334155)', borderRadius: 10, padding: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
                  <span style={{ color: r.starRating >= 4 ? 'var(--ink-good)' : 'var(--ink-warn)', fontSize: 16, letterSpacing: 1 }}>{stars(r.starRating)}</span>
                  <span style={{ fontWeight: 600, color: 'var(--ce2e8f0)', fontSize: 14 }}>{r.reviewerName || 'Google user'}</span>
                  {r.reviewCreatedAt && <span style={{ color: 'var(--c64748b)', fontSize: 12 }}>{fmtInTz(r.reviewCreatedAt, { dateStyle: 'short' })}</span>}
                  {/* WHAT CHANGED SINCE YESTERDAY.
                      Fifty-two answered reviews and two new ones look the same
                      in a list sorted by date, and the two that matter are the
                      two that moved. A review that arrived in the last day, and
                      a reply that went out in the last day, each say so. */}
                  {isFresh(r.reviewCreatedAt) && (
                    <span style={{
                      background: 'var(--c312e81)', color: 'var(--cc7d2fe)', fontSize: 11, fontWeight: 600,
                      letterSpacing: '.06em', borderRadius: 6, padding: '2px 7px',
                    }}>{t('newReview')}</span>
                  )}
                  {r.status === 'REPLIED' && isFresh(r.repliedAt) && (
                    <span style={{
                      background: 'var(--c064e3b)', color: 'var(--c6ee7b7)', fontSize: 11, fontWeight: 600,
                      letterSpacing: '.06em', borderRadius: 6, padding: '2px 7px',
                    }}>{t('justReplied')}</span>
                  )}
                </div>
                {r.comment && <div style={{ color: 'var(--ccbd5e1)', fontSize: 14, lineHeight: 1.5, marginBottom: 10 }}>{r.comment}</div>}

                {r.status === 'DRAFTED' && (
                  <div>
                    {/* THE SAME CARD USED TO MEAN TWO OPPOSITE THINGS.
                        "A reply is drafted" reads identically whether it is
                        waiting for the owner or thirty seconds from publishing
                        in their name. The clock removes the ambiguity, and the
                        line under it says what leaving it alone will do. */}
                    {r.autoPostAt && countdown(r.autoPostAt) && (
                      <div style={{
                        display: 'flex', alignItems: 'flex-start', gap: '4px 9px', marginTop: 4, marginBottom: 8, flexWrap: 'wrap',
                        padding: '10px 12px', borderRadius: 9,
                        background: 'var(--c1e1b4b)', border: '1px solid var(--c312e81)',
                      }}>
                        <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--cc7d2fe)', whiteSpace: 'nowrap' }}>
                          ⏱ {t('autoIn')} {countdown(r.autoPostAt)}
                        </span>
                        <span style={{ fontSize: 12, color: 'var(--ca5b4fc)', lineHeight: 1.55 }}>{t('autoNote')}</span>
                      </div>
                    )}
                    {r.autoPostAt && !countdown(r.autoPostAt) && (
                      <div style={{ fontSize: 12, color: 'var(--ink-good)', marginTop: 4, marginBottom: 8 }}>⏱ {t('autoNow')}</div>
                    )}
                    <div style={{ ...ui.label, marginTop: 4 }}>{t('draftLabel')}</div>
                    <textarea value={drafts[r.id] ?? r.draftReply ?? ''} onChange={(e) => setDrafts({ ...drafts, [r.id]: e.target.value })}
                      rows={3} style={{ ...ui.input, resize: 'vertical', lineHeight: 1.5 }} />
                    <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                      <button onClick={() => approve(r.id)} disabled={busyId === r.id} style={ui.primaryBtn}>{busyId === r.id ? t('posting') : t('approvePost')}</button>
                      <button onClick={() => regenerate(r.id)} disabled={busyId === r.id} style={ghostBtn}>{t('regen')}</button>
                      <button onClick={() => skip(r.id)} disabled={busyId === r.id} style={ghostBtn}>{t('skip')}</button>
                    </div>
                    <RewriteLine vi={lang === 'vi'} value={notes[r.id] ?? ''} busy={busyId === r.id} onChange={(v) => setNotes({ ...notes, [r.id]: v })} onGo={() => regenerate(r.id, notes[r.id])} />
                  </div>
                )}

                {r.status === 'NEEDS_ATTENTION' && (
                  <div>
                    <div style={{ color: 'var(--ink-warn)', fontSize: 12, marginBottom: 8 }}>⚠️ {t('needsHuman')}</div>
                    {/* THE BOX IS ALWAYS HERE NOW, DRAFT OR NO DRAFT.
                        It used to render only when the AI had written something,
                        so the reviews with no suggestion — which is every review
                        that came in before the drafting existed — offered nothing
                        but a link to Google. The owner was sent to another site
                        to do the one thing this screen is for. */}
                    <div style={{ marginBottom: 10 }}>
                      <div style={{ ...ui.label, marginTop: 2 }}>{r.draftReply ? t('draftLabel') : t('writeYours')}</div>
                      <textarea value={drafts[r.id] ?? r.draftReply ?? ''} onChange={(e) => setDrafts({ ...drafts, [r.id]: e.target.value })}
                        rows={4} style={{ ...ui.input, resize: 'vertical', lineHeight: 1.5 }} />
                      <div style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.55, marginTop: 6 }}>
                        {r.draftReply ? t('badNote') : t('badEmpty')}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                      {/* Two taps, and only on this card.
                          A drafted five-star reply is going out anyway, so its
                          button is one press. This one is a public answer to an
                          angry customer, typed seconds ago, and it cannot be
                          taken back quietly — so the second press is the point
                          at which the owner reads it once more. */}
                      <button
                        onClick={() => {
                          if (confirmId !== r.id) { setConfirmId(r.id); return; }
                          setConfirmId(null);
                          approve(r.id);
                        }}
                        onBlur={() => setConfirmId((cur) => (cur === r.id ? null : cur))}
                        disabled={busyId === r.id || !(drafts[r.id] ?? r.draftReply ?? '').trim()}
                        style={{
                          ...ui.primaryBtn,
                          ...(confirmId === r.id ? { background: '#b45309' } : {}),
                          opacity: (drafts[r.id] ?? r.draftReply ?? '').trim() ? 1 : 0.45,
                        }}
                      >
                        {busyId === r.id ? t('posting') : confirmId === r.id ? t('postBadSure') : t('postBad')}
                      </button>
                      <button onClick={() => regenerate(r.id)} disabled={busyId === r.id} style={ghostBtn}>{t('regen')}</button>
                      <button
                        onClick={() => {
                          const text = drafts[r.id] ?? r.draftReply ?? '';
                          navigator.clipboard?.writeText(text)
                            .then(() => { setCopiedId(r.id); setTimeout(() => setCopiedId(null), 1500); })
                            .catch(() => undefined);
                        }}
                        style={{ ...ghostBtn, color: copiedId === r.id ? 'var(--ink-good)' : 'var(--ca5b4fc)' }}
                      >{copiedId === r.id ? t('copied') : t('copyDraft')}</button>
                      <button onClick={() => skip(r.id)} disabled={busyId === r.id} style={ghostBtn}>{t('markHandled')}</button>
                      <a href="https://business.google.com/reviews" target="_blank" rel="noreferrer"
                        style={{ fontSize: 12, color: 'var(--c64748b)', textDecoration: 'underline', marginLeft: 'auto' }}>{t('onGoogleInstead')}</a>
                    </div>
                    <RewriteLine vi={lang === 'vi'} value={notes[r.id] ?? ''} busy={busyId === r.id} onChange={(v) => setNotes({ ...notes, [r.id]: v })} onGo={() => regenerate(r.id, notes[r.id])} />
                  </div>
                )}

                {r.status === 'REPLIED' && r.replyText && (
                  <div style={{ borderLeft: '3px solid #22c55e', paddingLeft: 10, marginTop: 4 }}>
                    <div style={{ ...ui.label, marginBottom: 2 }}>{t('yourReply')}</div>
                    <div style={{ color: 'var(--ccbd5e1)', fontSize: 13, lineHeight: 1.5 }}>{r.replyText}</div>
                  </div>
                )}
              </div>
            ))}
          </div>
          <Pager paged={pgReviews} />
          </>
        )}
      </div>

    </section>
  );
}

const selStyle: React.CSSProperties = {
  background: 'var(--c1e293b)', color: 'var(--ce2e8f0)', border: '1px solid var(--c475569)', borderRadius: 6, padding: '2px 6px', fontSize: 14, fontWeight: 600,
};
const tabStyle: React.CSSProperties = {
  padding: '5px 10px', borderRadius: 999, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--c94a3b8)', fontSize: 12, cursor: 'pointer', whiteSpace: 'nowrap',
};
const tabActive: React.CSSProperties = { background: '#6366f1', color: 'white', borderColor: '#6366f1', fontWeight: 600 };
const ghostBtn: React.CSSProperties = {
  padding: '9px 14px', borderRadius: 8, border: '1px solid var(--c475569)', background: 'transparent', color: 'var(--ccbd5e1)', fontSize: 13, cursor: 'pointer', whiteSpace: 'nowrap',
};

/** rt246: one-tap rules owners asked for most. */
const VOICE_CHIPS: { label: string; labelEn: string; vi: string; en: string }[] = [
  { label: 'Khách cảm ơn nhân viên', labelEn: 'Guest thanks the staff', vi: 'Khi khách khen / cảm ơn nhân viên hoặc team: trả lời là chúng tôi sẽ chuyển lời khen tới team (We\'ll pass your kind words on to our team). Không bao giờ nhờ khách chuyển lời.', en: 'When a guest praises or thanks the staff or team: say we will pass their kind words on to our team. Never ask the guest to pass anything on.' },
  { label: 'Viết đúng tên món', labelEn: 'Spell our dishes right', vi: 'Luôn viết đúng tên món / dịch vụ của tiệm có dấu (vd: bánh mì, phở), kể cả khi khách viết sai.', en: 'Always spell our dishes / services correctly with accents (e.g. bánh mì, phở), even if the guest misspelled them.' },
  { label: 'Ngắn gọn 1–2 câu', labelEn: '1–2 sentences', vi: 'Trả lời ngắn gọn 1–2 câu.', en: 'Keep replies to 1–2 sentences.' },
  { label: 'Ký tên tiệm', labelEn: 'Sign with our name', vi: 'Cuối câu ký tên: "— Đội ngũ [tên tiệm]".', en: 'End with: "— The [salon name] Team".' },
  { label: 'Nhắc món khách khen', labelEn: 'Mention what they loved', vi: 'Nhắc lại đúng món / dịch vụ khách khen, tự nhiên, không lặp từ khoá.', en: 'Mention the dish / service they praised, naturally, without repeating keywords.' },
];

/** rt246: "Viết lại theo ý" — a one-off wish for this reply, then a fresh draft. */
function RewriteLine({ vi, value, busy, onChange, onGo }: { vi: boolean; value: string; busy: boolean; onChange: (v: string) => void; onGo: () => void }) {
  return (
    <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
      <input value={value} onChange={(e) => onChange(e.target.value)} maxLength={300}
        onKeyDown={(e) => { if (e.key === 'Enter' && value.trim()) { e.preventDefault(); onGo(); } }}
        placeholder={vi ? 'Muốn AI viết lại thế nào? VD: nói sẽ chuyển lời tới team, ngắn hơn, viết đúng "bánh mì"' : 'How should the AI rewrite it? e.g. say we will pass it on to the team, shorter'}
        aria-label={vi ? 'Yêu cầu viết lại' : 'Rewrite request'}
        style={{ ...ui.input, flex: '1 1 260px', minWidth: 0 }} />
      <button type="button" onClick={onGo} disabled={busy || !value.trim()}
        style={{ ...ui.primaryBtn, opacity: busy || !value.trim() ? 0.55 : 1, whiteSpace: 'nowrap' }}>{busy ? '…' : (vi ? 'Viết lại theo ý' : 'Rewrite')}</button>
    </div>
  );
}
