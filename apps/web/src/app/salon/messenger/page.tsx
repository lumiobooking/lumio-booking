'use client';

// Salon-admin page for the Messenger booking bot: connect the Facebook Page,
// set the webhook, turn the AI receptionist on, and watch conversations.

import { useCallback, useEffect, useRef, useState } from 'react';
import { fmtInTz } from '../../../lib/datetime';
import { SalonShell } from '../../../components/SalonShell';
import { ZaloOaPanel } from '../../../components/ZaloOaPanel';
import { WebChatPanel } from '../../../components/WebChatPanel';
import { useAuth } from '../../../lib/auth';
import { apiFetch } from '../../../lib/api';
import { ui } from '../../../lib/ui';
import { ChatTurnsPanel } from '../../../components/ChatTurnsPanel';
import { ProspectsBoard } from '../../../components/ProspectsBoard';
import { TeamStats } from '../../../components/TeamStats';
import { LeadReport } from '../../../components/LeadReport';
import { useLang } from '../../../lib/i18n';
import { AiNotesBox } from '../../../components/AiNotesBox';
import { FollowUpBox } from '../../../components/FollowUpBox';
import { KnowledgeGapsBox } from '../../../components/KnowledgeGapsBox';
import { BotReportBox } from '../../../components/BotReportBox';
import { uiLocale } from '../../../lib/datetime';
import { ind } from '../../../lib/ui-industry';
import { isVN } from '../../../lib/markets';

interface BotFact { label: string; value: string; on: boolean; from?: string | null; until?: string | null }
interface MConf {
  connected: boolean; pageId: string; pageName: string; igId: string; enabled: boolean; greeting: string; aiInstruction: string;
  aiEnabled: boolean; webhookUrl: string; verifyToken: string; threads: number; fbConfigured: boolean; botFacts: BotFact[];
  botMode: 'booking' | 'sales'; quotePolicy?: 'sales' | 'facts' | 'consult'; leadEmail: string; closing: string; agentName: string; bizIntro: string;
  pages: { pageId: string; pageName: string | null; igId: string | null; igUsername?: string | null; enabled: boolean; createdAt: string }[];
  humanActiveMins: number; graceMins: number;
  chatAssignMode: 'off' | 'round-robin'; chatMaxOpenPerAgent: number; chatPreferUsualTech: boolean;
  connectTrace?: { at: string; steps: string[] } | null;
  /** What the last connect did with the publishing scopes. */
  publishGrant?: { at: string; scopes: Record<string, string> } | null;
  /** Is the Page token still alive — and if not, why (api: messenger/page-health.ts). */
  health?: { state: string; at: string; raw: string | null; lost: boolean; text: string; connectedBy?: string | null } | null;
}
interface SalesLead {
  id: string; threadId: string | null; name: string; phone: string; salonName: string | null; city: string | null;
  interest: string | null; note: string | null; status: string; createdAt: string;
}
interface MThread {
  id: string; senderId: string; senderName?: string | null; lastText: string | null;
  handoff: boolean; updatedAt: string; channel?: string;
  /** Derived on the SERVER so the screen and the webhook can never describe the
   *  same conversation differently. Optional because an older API build does
   *  not send it — those fall back to the handoff flag. */
  state?: 'bot' | 'unclaimed' | 'human' | 'done';
  assignedName?: string | null;
  waitingMinutes?: number | null;
  unread?: boolean;
  replyWindow?: { open: boolean; minutesLeft: number | null };
}

interface FactRow extends BotFact { custom: boolean }
interface WebhookStatus {
  connected: boolean; pageId?: string; pageName?: string; subscribed?: boolean; fields?: string[]; appFields?: string[]; echoOk?: boolean; verifiedAt?: string; webhookUrl?: string;
  /** The last event Facebook delivered for this Page since the server started; null = nothing yet. */
  lastEvent?: { at: string; count: number; lane: 'messaging' | 'standby' | 'echo' | 'other' | 'feed'; preview: string } | null;
  /** The last event as ANY API process saw it (lastEvent is the answering process only). */
  lastEventAny?: { at: string; lane: string } | null;
  /** Conversations stored for this salon. */
  threads?: number;
  serverStartedAt?: string;
  callbackUrl?: string | null; callbackMatches?: boolean | null; otherApps?: string[]; subscribeError?: string | null;
  rejected?: { count: number; at: string } | null; unrouted?: { count: number; at: string } | null;
  /** The bot's last send to Meta: delivered, or Meta's refusal in plain words (api: messenger/send-errors.ts). */
  lastSend?: { at: string; ok: boolean; code: string; error: string } | null;
  /** Meta's Business AI seen answering on this Page (the bot yields to it). */
  metaAi?: { at: string; threadId: string; text: string } | null;
  /** Instagram DMs: the API's verdict from what Facebook-Login delivery really depends on (api: messenger/instagram-status.ts). */
  instagram?: {
    igUsername?: string | null; state?: 'not_linked' | 'ok' | 'not_receiving' | 'unknown'; receiving?: boolean;
    reason?: string | null; reasonVi?: string | null; threads?: number; lastEvent?: { at: string } | null; metaNewestAt?: string | null; probeError?: string | null;
  } | null;
}
interface ActivityEv { threadId: string; user: string; direction: 'in' | 'out'; text: string; status: string; at: string; manual: boolean; channel?: string }
interface ActivityRes { page: string; pageId: string; events: ActivityEv[] }

// Common things customers ask a nail salon. label = sent to the bot (English);
// vi/en = what the salon admin sees; ph = example hint.
/** Channel badge — a reviewer must be able to tell Instagram Direct from
 *  Facebook Messenger at a glance. */
function ChannelBadge({ channel }: { channel?: string }) {
  const ig = channel === 'instagram';
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0,
      padding: '2px 8px', borderRadius: 999, fontSize: 11, fontWeight: 600,
      background: ig ? 'rgba(219,39,119,0.16)' : 'rgba(59,130,246,0.16)',
      color: ig ? '#f9a8d4' : 'var(--c93c5fd)',
      border: `1px solid ${ig ? 'rgba(219,39,119,0.45)' : 'rgba(59,130,246,0.45)'}`,
    }}>
      {ig ? '◎ Instagram' : '✉ Messenger'}
    </span>
  );
}

const FACT_DEFS: { label: string; vi: string; en: string; phVi: string; phEn: string }[] = [
  { label: 'Parking', vi: 'Chỗ đậu xe', en: 'Parking', phVi: 'vd: bãi miễn phí trước tiệm', phEn: 'e.g. free lot in front' },
  { label: 'Languages spoken', vi: 'Ngôn ngữ nhân viên', en: 'Languages spoken', phVi: 'vd: tiếng Việt & tiếng Anh', phEn: 'e.g. Vietnamese & English' },
  { label: 'Specialties', vi: 'Chuyên môn', en: 'Specialties', phVi: 'vd: gel, dip, bột, nail art', phEn: 'e.g. gel, dip, acrylic, nail art' },
  { label: 'Payment methods', vi: 'Thanh toán', en: 'Payment methods', phVi: 'vd: thẻ, tiền mặt, Zelle, Apple Pay', phEn: 'e.g. card, cash, Zelle, Apple Pay' },
  { label: 'Walk-ins', vi: 'Nhận khách vãng lai', en: 'Walk-ins', phVi: 'vd: có nhận / chỉ đặt trước', phEn: 'e.g. welcome / by appointment' },
  { label: 'Cancellation policy', vi: 'Chính sách hủy / trễ', en: 'Cancellation policy', phVi: "vd: báo trước 2 tiếng; trễ 15' phải dời", phEn: 'e.g. 2h notice; 15+ min late reschedules' },
  { label: 'Deposit', vi: 'Đặt cọc', en: 'Deposit', phVi: 'vd: cọc $20 cho nhóm', phEn: 'e.g. $20 deposit for groups' },
  { label: 'Kids services', vi: 'Trẻ em', en: 'Kids services', phVi: 'vd: có làm mani/pedi cho bé', phEn: 'e.g. mani/pedi for children' },
  { label: 'Groups / parties', vi: 'Nhóm / tiệc', en: 'Groups / parties', phVi: 'vd: nhận nhóm 4–6, đặt trước', phEn: 'e.g. 4–6 people, book ahead' },
  { label: 'Request a technician', vi: 'Yêu cầu thợ cụ thể', en: 'Request a technician', phVi: 'vd: được yêu cầu thợ quen', phEn: 'e.g. can request your usual tech' },
];

type Lang = 'vi' | 'en';
const DICT: Record<string, { vi: string; en: string }> = {
  title: { vi: 'Messenger — Trợ lý đặt lịch', en: 'Messenger booking bot' },
  subtitle: { vi: 'Trợ lý AI trên fanpage tự trò chuyện, xin thông tin và đặt lịch cho khách.', en: 'An AI assistant on your Facebook Page that chats with customers and books appointments.' },
  connectTitle: { vi: 'Kết nối Facebook Page', en: 'Connect your Facebook Page' },
  oneClickHint: { vi: 'Bấm nút bên dưới, đăng nhập Facebook và chọn Page của tiệm — hệ thống tự lấy Page, Instagram và token. Không cần dán gì cả.', en: 'Click below, log in to Facebook and pick your salon Page — we grab the Page, Instagram and token automatically. Nothing to paste.' },
  connectFb: { vi: 'Kết nối với Facebook', en: 'Connect with Facebook' },
  reconnectFb: { vi: 'Kết nối lại Facebook', en: 'Reconnect Facebook' },
  disconnectFb: { vi: 'Ngắt kết nối', en: 'Disconnect' },
  disconnectConfirm: { vi: 'Ngắt kết nối Facebook Page khỏi tiệm này? Bot sẽ ngừng trả lời cho đến khi kết nối lại.', en: 'Disconnect this Facebook Page from the salon? The bot will stop replying until you reconnect.' },
  disconnected: { vi: 'Đã ngắt kết nối Facebook.', en: 'Facebook disconnected.' },
  connecting: { vi: 'Đang mở Facebook…', en: 'Opening Facebook…' },
  fbConnectedMsg: { vi: 'Đã kết nối Facebook Page thành công ✓', en: 'Facebook Page connected successfully ✓' },
  fbSubscribedMsg: { vi: 'Đã đăng ký Page vào webhook thành công ✓', en: 'Page subscribed to webhook events successfully ✓' },
  sendingAs: { vi: 'Gửi từ Page', en: 'Sending as' },
  fbErrorMsg: { vi: 'Kết nối Facebook thất bại', en: 'Facebook connection failed' },
  advanced: { vi: 'Nhập thủ công (nâng cao)', en: 'Manual entry (advanced)' },
  advancedHint: { vi: 'Chỉ dùng nếu bạn tự tạo token trong Meta. Hầu hết tiệm chỉ cần nút xanh phía trên.', en: 'Only if you create a token yourself in Meta. Most salons just need the blue button above.' },
  pageId: { vi: 'Facebook Page ID', en: 'Facebook Page ID' },
  pageIdPh: { vi: 'vd 1234567890', en: 'e.g. 1234567890' },
  igId: { vi: 'Instagram Business ID (tùy chọn)', en: 'Instagram Business ID (optional)' },
  igIdPh: { vi: 'để bot trả lời cả DM Instagram', en: 'to also reply to Instagram DMs' },
  pageToken: { vi: 'Page Access Token (bí mật)', en: 'Page Access Token (secret)' },
  pageTokenPh: { vi: 'dán token mới (để trống nếu không đổi)', en: 'paste a new token (leave blank to keep)' },
  connected: { vi: 'Đã kết nối', en: 'Connected' },
  notConnected: { vi: 'Chưa kết nối', en: 'Not connected' },
  enable: { vi: 'Bật bot tự trả lời', en: 'Enable the bot' },
  save: { vi: 'Lưu', en: 'Save' },
  saved: { vi: 'Đã lưu ✓', en: 'Saved ✓' },
  webhookTitle: { vi: 'Cài webhook trong Meta', en: 'Webhook setup in Meta' },
  webhookUrl: { vi: 'Callback URL', en: 'Callback URL' },
  verifyToken: { vi: 'Verify Token', en: 'Verify Token' },
  copy: { vi: 'Chép', en: 'Copy' },
  copied: { vi: '✓', en: '✓' },
  webhookHint: { vi: 'Trong Meta App → Messenger → Webhooks: dán 2 giá trị trên, đăng ký sự kiện messages & messaging_postbacks, rồi Subscribe Page.', en: 'In Meta App → Messenger → Webhooks: paste these two, subscribe to messages & messaging_postbacks, then Subscribe the Page.' },
  behaviorTitle: { vi: 'Cách bot trả lời', en: 'Bot behaviour' },
  modeLabel: { vi: 'Chế độ bot', en: 'Bot mode' },
  modeBooking: { vi: '💅 Booking (tiệm nail)', en: '💅 Booking (salon)' },
  modeSales: { vi: '🏢 Sales (page agency)', en: '🏢 Sales (agency page)' },
  modeHint: { vi: 'Booking: đặt lịch cho tiệm. Sales: tư vấn sản phẩm Lumio + chốt lead cho team — chỉ dùng cho page của agency.', en: 'Booking: takes appointments for a salon. Sales: pitches Lumio + captures leads for the team — for the agency page only.' },
  leadEmail: { vi: 'Email nhận lead (chế độ Sales)', en: 'Lead alert email (Sales mode)' },
  leadEmailPh: { vi: 'vd: sales@lumioagency.com — trống = email admin của tiệm', en: 'e.g. sales@lumioagency.com — blank = salon admin email' },
  leadsTitle: { vi: 'Leads từ Messenger', en: 'Messenger leads' },
  noLeads: { vi: 'Chưa có lead nào — bot sẽ ghi lại khi khách để lại tên + SĐT.', en: 'No leads yet — the bot records one when a customer leaves name + phone.' },
  ldNew: { vi: 'MỚI', en: 'NEW' }, ldCtd: { vi: 'ĐÃ GỌI', en: 'CONTACTED' }, ldQuoted: { vi: 'BÁO GIÁ', en: 'QUOTED' }, ldClosing: { vi: 'CHỜ CHỐT', en: 'CLOSING' }, ldWon: { vi: 'CHỐT ✓', en: 'WON' }, ldLost: { vi: 'BỎ', en: 'LOST' },
  greeting: { vi: 'Lời chào (tùy chọn)', en: 'Greeting (optional)' },
  greetingPh: { vi: 'vd: Chào bạn! Bạn muốn đặt dịch vụ gì hôm nay ạ?', en: 'e.g. Hi! What would you like to book today?' },
  infoTitle: { vi: '🏢 Thông tin doanh nghiệp', en: '🏢 Business information' },
  infoKnows: { vi: 'Bot đã biết sẵn:', en: 'The bot already knows:' },
  infoKnowsList: { vi: 'Dịch vụ & giá · Khuyến mãi đang chạy · Đội ngũ thợ · Giờ mở cửa · Địa chỉ · SĐT/email · Gift card', en: 'Services & prices · Live promotions · Team · Hours · Address · Phone/email · Gift cards' },
  infoHelp: { vi: 'KHÔNG cần nhập lại thứ hệ thống đã có — mỗi lần khách nhắn, bot tự đọc dịch vụ, giá, khuyến mãi đang chạy, đội ngũ thợ, giờ làm và địa chỉ trực tiếp từ hệ thống (sửa ở Dịch vụ / Thợ / Settings là bot cập nhật ngay). Ở đây chỉ điền những thứ hệ thống KHÔNG lưu.', en: 'No need to re-enter what the system already has — on every message the bot reads services, prices, live promotions, team, hours and address straight from your system (edit them in Services / Staff / Settings and the bot updates instantly). Only fill in what the system does not store.' },
  addItem: { vi: '+ Thêm mục', en: '+ Add item' },
  saveInfo: { vi: 'Lưu thông tin', en: 'Save info' },
  customLabelPh: { vi: 'Tên mục (vd: Wifi)', en: 'Item name (e.g. Wifi)' },
  factValuePh: { vi: 'Nhập câu trả lời…', en: 'Enter the answer…' },
  extraNotes: { vi: 'Ghi chú thêm cho bot (tự do)', en: 'Extra notes for the bot (free text)' },
  extraNotesPh: { vi: 'vd: giọng thân thiện, xưng em; luôn hỏi khung giờ ưu tiên.', en: 'e.g. warm tone; always ask for a preferred time.' },
  aiOn: { vi: '✨ AI đang bật', en: '✨ AI on' },
  aiOff: { vi: 'chưa có ANTHROPIC_API_KEY → bot chỉ báo "sẽ có người trả lời"', en: 'no ANTHROPIC_API_KEY → bot only says a human will reply' },
  convosTitle: { vi: 'Cuộc trò chuyện', en: 'Conversations' },
  noConvos: { vi: 'Chưa có cuộc trò chuyện nào.', en: 'No conversations yet.' },
  searchConvo: { vi: 'Tìm trong tin nhắn…', en: 'Search messages…' },
  noMatch: { vi: 'Không có kết quả phù hợp.', en: 'No matches.' },
  collapse: { vi: 'Thu gọn ▾', en: 'Collapse ▾' },
  expand: { vi: 'Mở rộng ▸', en: 'Expand ▸' },
  takeOver: { vi: 'Tôi tiếp nhận', en: 'Take over' },
  giveBack: { vi: 'Trả lại cho bot', en: 'Give back to bot' },
  handedOff: { vi: 'người thật đang xử lý', en: 'human handling' },
  loading: { vi: 'Đang tải…', en: 'Loading…' },
  pendingNote: { vi: 'Nhắn tin được bật cho các Facebook Page do quản trị viên hợp lệ kết nối.', en: 'Messaging is enabled for Facebook Pages connected by an authorized Page administrator.' },
  connDetailsTitle: { vi: 'Thông tin kết nối', en: 'Connection details' },
  pageName: { vi: 'Facebook Page', en: 'Facebook Page' },
  pageIdLabel: { vi: 'Page ID', en: 'Page ID' },
  connStatus: { vi: 'Trạng thái', en: 'Status' },
  webhookSub: { vi: 'Webhook subscription', en: 'Webhook subscription' },
  statusActive: { vi: 'Active', en: 'Active' },
  statusInactive: { vi: 'Chưa subscribe', en: 'Inactive' },
  statusChecking: { vi: 'Đang kiểm tra…', en: 'Checking…' },
  whPolling: {
    vi: 'Đang xác nhận đăng ký webhook với Meta — mất vài giây, không cần tải lại trang.',
    en: 'Confirming the webhook subscription with Meta — this takes a few seconds, no need to reload.',
  },
  whUnknown: {
    vi: 'Chưa kiểm tra được trạng thái webhook (server đang khởi động lại). Hệ thống tự thử lại — đây không phải là mất kết nối.',
    en: 'Could not verify the webhook status yet (the server is waking up). Retrying automatically — this does not mean the Page was disconnected.',
  },
  subscribedEvents: { vi: 'Sự kiện đã đăng ký', en: 'Subscribed events' },
  lastVerified: { vi: 'Kiểm tra lần cuối', en: 'Last verified' },
  notSubscribed: { vi: 'Page chưa subscribe app — bấm \u201cKết nối lại Facebook\u201d.', en: 'Page not subscribed yet \u2014 click \u201cReconnect Facebook\u201d.' },
  webhookAdvancedTitle: { vi: 'Webhook (cấu hình thủ công \u2014 nâng cao)', en: 'Webhook (manual setup \u2014 advanced)' },
  webhookAutoNote: { vi: 'Hệ thống tự động subscribe Page vào webhook khi bạn bấm \u201cKết nối với Facebook\u201d. Phần dưới chỉ dùng khi tự cấu hình trong Meta App.', en: 'The app subscribes your Page to the webhook automatically when you click \u201cConnect with Facebook\u201d. The fields below are only for manual configuration in your own Meta App.' },
  sendTestTitle: { vi: 'Gửi tin nhắn thử', en: 'Send a test message' },
  sendTestHint: { vi: 'Chọn một cuộc trò chuyện gần đây và gửi tin nhắn từ ứng dụng. Tin được gửi tới khách trong Messenger qua Page.', en: 'Pick a recent conversation and send a message from the app. It is delivered to the customer in Messenger through the Page.' },
  recipient: { vi: 'Người nhận', en: 'Recipient' },
  messageLabel: { vi: 'Tin nhắn', en: 'Message' },
  sendMsgPh: { vi: 'vd: Dạ em xác nhận lịch của anh/chị ạ.', en: 'e.g. Hi! Confirming your appointment is booked.' },
  sendMessageBtn: { vi: 'Gửi tin nhắn', en: 'Send message' },
  sendingMsg: { vi: 'Đang gửi…', en: 'Sending…' },
  sentOk: { vi: 'Gửi thành công · Trạng thái: Sent', en: 'Message sent successfully · Status: Sent' },
  refreshActivity: { vi: 'Làm mới', en: 'Refresh activity' },
  noRecipient: { vi: 'Chưa có cuộc trò chuyện — khách phải nhắn Page trước (cửa sổ 24 giờ).', en: 'No conversation yet \u2014 a customer must message the Page first (24-hour window).' },
  activityTitle: { vi: 'Hoạt động Messenger', en: 'Messenger activity' },
  noActivity: { vi: 'Chưa có hoạt động.', en: 'No activity yet.' },
  colTime: { vi: 'Thời gian', en: 'Time' },
  colDirection: { vi: 'Chiều', en: 'Direction' },
  colUser: { vi: 'Người dùng', en: 'User' },
  colMessage: { vi: 'Tin nhắn', en: 'Message' },
  colStatus: { vi: 'Trạng thái', en: 'Status' },
  dirIn: { vi: 'Đến', en: 'Incoming' },
  dirOut: { vi: 'Đi', en: 'Outgoing' },
};

export default function MessengerPage() {
  return <SalonShell><Inner /></SalonShell>;
}

function Inner() {
  const { token, user } = useAuth();
  // Bot mode is a LUMIO decision, not a salon one: a mis-flip would turn a
  // salon's booking bot into a software salesman. Only the Support session
  // (and the platform owner) sees the switch; salons get the mode we set.
  const canPickMode = Boolean(user?.supportSession) || user?.role === 'SUPER_ADMIN';
  const { lang } = useLang();
  const t = (k: string) => DICT[k]?.[lang as Lang] ?? k;
  const L = (vi: string, en: string) => (lang === 'vi' ? vi : en);

  const [c, setC] = useState<MConf | null>(null);
  const [threads, setThreads] = useState<MThread[]>([]);
  const [leads, setLeads] = useState<SalesLead[]>([]);
  const [pageToken, setPageToken] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [showManual, setShowManual] = useState(false);
  const [copied, setCopied] = useState('');
  const [facts, setFacts] = useState<FactRow[]>([]);
  const [importUrl, setImportUrl] = useState('');
  const [importing, setImporting] = useState<'website' | 'page' | null>(null);
  const [importErr, setImportErr] = useState<string | null>(null);
  const [proposed, setProposed] = useState<(BotFact & { pick: boolean })[] | null>(null);
  const [pasteText, setPasteText] = useState('');
  const [suggest, setSuggest] = useState<{ greeting: string | null; closing: string | null; instruction: string | null } | null>(null);
  const [factsInit, setFactsInit] = useState(false);
  const [infoOpen, setInfoOpen] = useState(true);     // fold the business-info checklist
  const [wh, setWh] = useState<WebhookStatus | null>(null);       // live webhook subscription status
  const [convImporting, setConvImporting] = useState(false);
  const [convImportMsg, setConvImportMsg] = useState<string | null>(null);
  const [whFail, setWhFail] = useState(false);                    // status check itself failed (≠ "not subscribed")
  const [whTries, setWhTries] = useState(0);                      // cold-start retries
  const [whBusy, setWhBusy] = useState(false);                    // polling right after a connect
  const [activity, setActivity] = useState<ActivityEv[]>([]);     // in/out message log
  const [activityPage, setActivityPage] = useState('');           // Page the log is tied to
  const [sentAt, setSentAt] = useState<string | null>(null);      // timestamp of the last manual send
  const [showWebhook, setShowWebhook] = useState(false);          // advanced manual webhook fold
  const [sendTo, setSendTo] = useState('');                       // recipient thread for test send
  const [sendMsg, setSendMsg] = useState('');
  const [sending, setSending] = useState(false);
  const [sendResult, setSendResult] = useState<string | null>(null);
  const [sentAtIso, setSentAtIso] = useState<string | null>(null);   // exact row to highlight
  const [reviewMode, setReviewMode] = useState(false);               // Meta Review Mode (filter META-REVIEW-)
  const [reviewId, setReviewId] = useState('');                      // current Review Test ID
  const [reviewNotice, setReviewNotice] = useState<string | null>(null);
  // Which part of the page is open. Kept in the URL hash so a link (or the
  // overview's "Xem" buttons) lands on the right tab.
  const [tab, setTab] = useState<TabKey>('overview');
  const tabInit = useRef(false);
  const [gapsOpen, setGapsOpen] = useState(0);                       // questions the bot could not answer
  const [zaloSt, setZaloSt] = useState<{ market?: string; connected: boolean; oaName?: string; lastSend?: { ok: boolean } | null } | null>(null);
  const [webSt, setWebSt] = useState<{ enabled: boolean } | null>(null);
  // A sales page answers from the AI brain's facts once the brain holds some
  // (api messenger factsOf) — this tab then points there instead of looking
  // like the list the bot reads.
  const [brainFacts, setBrainFacts] = useState<number | null>(null);
  useEffect(() => {
    if (!token || c?.botMode !== 'sales') return;
    apiFetch<{ legacy: boolean; brain: { version: number; knowledge: { facts: unknown[] } } }>('/ai-brain/settings', { token })
      .then((v) => setBrainFacts(!v.legacy && v.brain.version > 0 ? v.brain.knowledge.facts.length : 0))
      .catch(() => setBrainFacts(null));
  }, [token, c?.botMode]);

  // Seed the checklist from stored facts once the config loads: every predefined
  // row shows (ticked/filled if saved), plus any custom rows the salon added.
  useEffect(() => {
    if (!c || factsInit) return;
    const stored = Array.isArray(c.botFacts) ? c.botFacts : [];
    const byLabel = new Map(stored.map((f) => [f.label, f]));
    const rows: FactRow[] = FACT_DEFS.map((d) => {
      const s = byLabel.get(d.label);
      return { label: d.label, value: s?.value ?? '', on: s?.on ?? false, from: s?.from ?? null, until: s?.until ?? null, custom: false };
    });
    for (const s of stored) {
      if (!FACT_DEFS.some((d) => d.label === s.label)) rows.push({ label: s.label, value: s.value ?? '', on: s.on ?? true, from: s.from ?? null, until: s.until ?? null, custom: true });
    }
    setFacts(rows);
    setFactsInit(true);
  }, [c, factsInit]);

  const factDef = (label: string) => FACT_DEFS.find((d) => d.label === label);
  const factLabel = (label: string) => { const d = factDef(label); return d ? d[lang as Lang] : label; };
  const factPh = (label: string) => { const d = factDef(label); return d ? (lang === 'vi' ? d.phVi : d.phEn) : DICT.factValuePh[lang as Lang]; };
  const setFact = (i: number, patch: Partial<FactRow>) => setFacts((fs) => fs.map((f, idx) => (idx === i ? { ...f, ...patch } : f)));
  const addFact = () => setFacts((fs) => [...fs, { label: '', value: '', on: true, custom: true }]);
  const removeFact = (i: number) => setFacts((fs) => fs.filter((_, idx) => idx !== i));

  // Read the website / fanpage, let the AI propose fact rows, human approves.
  async function importFacts(source: 'website' | 'page' | 'paste') {
    if (!token || importing) return;
    setImporting(source as 'website' | 'page'); setImportErr(null); setProposed(null); setSuggest(null);
    try {
      const r = await apiFetch<{ facts: BotFact[]; greeting?: string | null; closing?: string | null; instruction?: string | null }>('/messenger/import-facts', {
        method: 'POST', token,
        body: { source, url: source === 'website' ? importUrl.trim() : undefined, text: source === 'paste' ? pasteText.trim() : undefined },
      });
      setProposed(r.facts.map((f) => ({ ...f, pick: true })));
      if (r.greeting || r.closing || r.instruction) setSuggest({ greeting: r.greeting ?? null, closing: r.closing ?? null, instruction: r.instruction ?? null });
    } catch (e) { setImportErr(e instanceof Error ? e.message : 'Import failed'); }
    finally { setImporting(null); }
  }

  function mergeProposed() {
    if (!proposed) return;
    const chosen = proposed.filter((f) => f.pick);
    setFacts((fs) => {
      const next = [...fs];
      for (const f of chosen) {
        const i = next.findIndex((x) => x.label.trim().toLowerCase() === f.label.trim().toLowerCase());
        if (i >= 0) next[i] = { ...next[i], value: f.value, on: true };
        else next.push({ label: f.label, value: f.value, on: true, custom: true });
      }
      return next;
    });
    setProposed(null);
    setNotice(lang === 'vi' ? `Đã thêm ${chosen.length} mục — kiểm tra rồi bấm Lưu ở khung thông tin bên dưới.` : `Added ${chosen.length} row(s) — review then press Save in the info card below.`);
  }

  // Read the ?fb=connected|error the OAuth callback redirected back with.
  // Kept in its OWN state so the initial load() (which resets `error`) can
  // never swallow it — a failed connect must stay on screen until dismissed.
  const [fbResult, setFbResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [pickList, setPickList] = useState<{ id: string; name: string; taken?: 'this' | 'other' | null; takenBy?: string | null }[] | null>(null);
  const [pickSearch, setPickSearch] = useState('');
  const [picking, setPicking] = useState<string | null>(null);
  const [greetOpen, setGreetOpen] = useState(false);
  const [greetKeywords, setGreetKeywords] = useState('');
  const [greetBusy, setGreetBusy] = useState(false);
  const [greetOptions, setGreetOptions] = useState<string[] | null>(null);
  const [greetErr, setGreetErr] = useState('');

  const suggestGreeting = async () => {
    if (!token) return;
    setGreetBusy(true); setGreetErr(''); setGreetOptions(null);
    try {
      const r = await apiFetch<{ options: string[] }>('/messenger/suggest-greeting', {
        token, method: 'POST', body: { keywords: greetKeywords.trim() || undefined, lang },
      });
      setGreetOptions(r.options || []);
    } catch (e) {
      setGreetErr(e instanceof Error ? e.message : 'Error');
    } finally {
      setGreetBusy(false);
    }
  };
  // Meta needs a moment to register subscribed_apps after a connect, so the
  // first read right afterwards often still says "not subscribed". Poll until
  // it flips instead of making the salon reload the page by hand.
  const pollWebhook = useCallback(async (attempts = 6) => {
    if (!token) return;
    setWhBusy(true);
    try {
      for (let i = 0; i < attempts; i++) {
        const whs = await apiFetch<WebhookStatus>('/messenger/webhook-status', { token }).catch(() => null);
        if (whs) {
          setWh(whs); setWhFail(false); setWhTries(0);
          if (whs.subscribed) return;
        } else {
          setWhFail(true);
        }
        if (i < attempts - 1) await new Promise((r) => setTimeout(r, 1500 + i * 1000));
      }
    } finally { setWhBusy(false); }
  }, [token]);

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const fb = p.get('fb');
    if (!fb) return;
    if (fb === 'pick') {
      // Several pages were granted (agency account) — the staff picks one.
      if (token) apiFetch<{ id: string; name: string; taken?: 'this' | 'other' | null; takenBy?: string | null }[]>('/messenger/oauth/candidates', { token }).then(setPickList).catch(() => setPickList([]));
      window.history.replaceState(null, '', window.location.pathname);
      return;
    }
    if (fb === 'connected') {
      const page = p.get('page');
      setFbResult({ ok: true, text: `${DICT.fbConnectedMsg[lang as Lang]}${page ? ` — ${page}` : ''} ${DICT.fbSubscribedMsg[lang as Lang]}` });
      void pollWebhook();
    } else {
      const code = decodeURIComponent(p.get('msg') || '');
      const NAMED: Record<string, { vi: string; en: string }> = {
        no_pages: { vi: 'Bạn chưa tick page nào trong hộp thoại (0 Assets Selected). Bấm Connect lại và TICK đúng page trước khi Continue. Đã tick mà vẫn lỗi = profile Facebook đang đăng nhập không quản lý page đó.', en: 'No page was ticked in the dialog (0 Assets Selected). Press Connect again and TICK the page before Continue. If you did tick one, the logged-in Facebook profile does not manage that page.' },
        page_in_use: { vi: 'Page này đang được kết nối cho một tiệm khác trong hệ thống. Ngắt kết nối ở tiệm đó trước, hoặc chọn page khác.', en: 'This Page is already connected to another salon in the system. Disconnect it there first, or pick a different Page.' },
        invalid_state: { vi: 'Phiên kết nối hết hạn — bấm Connect và làm lại trong một mạch.', en: 'The connect session expired — press Connect and finish in one go.' },
        no_page_token: { vi: 'Meta không cấp token cho page — thử lại và cấp đủ quyền được hỏi.', en: 'Meta did not issue a page token — retry and grant all requested permissions.' },
        exception: { vi: 'Lỗi không xác định phía máy chủ — thử lại; nếu vẫn lỗi, xem log lumio-api trên Render.', en: 'Unexpected server error — retry; if it persists, check the lumio-api logs on Render.' },
        perm_declined: { vi: 'Quyền "xem danh sách page" đang bị TỪ CHỐI từ lần trước. Bấm Connect lại — hộp thoại sẽ hỏi lại quyền này, hãy giữ nguyên tất cả các quyền được bật.', en: 'The "list your Pages" permission was DECLINED earlier. Press Connect again — the dialog will re-ask it; keep every permission ON.' },
      };
      const metaMsg = code.startsWith('accounts_error:') ? code.slice('accounts_error:'.length) : null;
      const friendly = metaMsg
        ? (lang === 'vi' ? `Meta báo: "${metaMsg}"` : `Meta says: "${metaMsg}"`)
        : NAMED[code]?.[lang as Lang];
      setFbResult({ ok: false, text: `${DICT.fbErrorMsg[lang as Lang]}${code ? `: ${code}` : ''}${friendly ? ` — ${friendly}` : ''}` });
    }
    window.history.replaceState(null, '', window.location.pathname);
  }, [lang, token, pollWebhook]);

  async function choosePage(id: string, takeOver = false) {
    if (!token || picking) return;
    if (takeOver && !window.confirm(lang === 'vi'
      ? 'Chuyển page này về tiệm đang setup? Tiệm kia sẽ mất kết nối page này (hội thoại cũ của họ vẫn giữ).'
      : 'Move this page to the salon you are setting up? The other salon loses the page (its old conversations are kept).')) return;
    setPicking(id);
    try {
      const conf = await apiFetch<MConf>('/messenger/oauth/choose', { method: 'POST', token, body: { pageId: id, ...(takeOver ? { takeOver: true } : {}) } });
      setC(conf); // list stays open — an agency connects several pages in a row
      setFbResult({ ok: true, text: `${DICT.fbConnectedMsg[lang as Lang]} — ${conf.pages?.length ?? 1} page ${DICT.fbSubscribedMsg[lang as Lang]}` });
      void pollWebhook(); // flip the panel to Active without a page reload
    } catch (e) {
      setFbResult({ ok: false, text: e instanceof Error ? e.message : 'Could not connect this page' });
    } finally { setPicking(null); }
  }

  async function connectFacebook() {
    if (!token) return;
    setConnecting(true); setError(null);
    try {
      const { url } = await apiFetch<{ url: string }>('/messenger/connect', { token });
      window.location.href = url;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to start Facebook connect');
      setConnecting(false);
    }
  }

  /** Staff clean-up: one page stays, every other page on this salon is detached. */
  async function keepOnlyPage(pageId: string, name: string) {
    if (!token) return;
    const n = (c?.pages?.length ?? 1) - 1;
    if (!window.confirm(lang === 'vi'
      ? `Chỉ giữ "${name}" cho tiệm này và ngắt ${n} page còn lại? (Bot, nội dung và hội thoại cũ giữ nguyên.)`
      : `Keep only "${name}" on this salon and detach the other ${n}? (Bot, content and old conversations stay.)`)) return;
    setError(null);
    try { await apiFetch('/messenger/pages/keep-only', { method: 'POST', token, body: { pageId } }); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not prune pages'); }
  }

  async function disconnectPage(pageId: string) {
    if (!token) return;
    if (!window.confirm(lang === 'vi' ? 'Ngắt page này khỏi tiệm? Các page khác và nội dung bot giữ nguyên.' : 'Detach this page? Other pages and the bot content stay.')) return;
    setError(null);
    try { await apiFetch('/messenger/disconnect', { method: 'POST', token, body: { pageId } }); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Disconnect failed'); }
  }

  async function disconnectFacebook() {
    if (!token || !window.confirm(DICT.disconnectConfirm[lang as Lang])) return;
    setError(null); setNotice(null);
    try {
      await apiFetch('/messenger/disconnect', { method: 'POST', token });
      setNotice(DICT.disconnected[lang as Lang]);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Disconnect failed');
    }
  }

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true); setError(null);
    // The screen is drawn the moment the connection row is back — one indexed
    // read. Everything else arrives behind it. It used to wait for all five in
    // one Promise.all, and the slowest of them (the webhook check makes half a
    // dozen Graph calls in a row, each with an 8-second timeout; the activity
    // list looks up customer names) held a blank "Đang tải…" for half a
    // minute on a page whose first card is a button.
    try {
      const conf = await apiFetch<MConf>('/messenger', { token });
      setC(conf);
    } catch (e) { setError(e instanceof Error ? e.message : 'Failed to load'); }
    finally { setLoading(false); }
    void apiFetch<MThread[]>('/messenger/threads', { token }).catch(() => [] as MThread[]).then((th) => {
      setThreads(th);
      setSendTo((prev) => prev || th[0]?.id || '');
    });
    // null = the check itself failed (cold start / timeout). That is NOT the
    // same as "the Page is not subscribed" — rendering them the same way
    // made the dashboard cry wolf, so keep the two states apart.
    void apiFetch<WebhookStatus>('/messenger/webhook-status', { token }).catch(() => null).then((whs) => {
      if (whs) { setWh(whs); setWhFail(false); setWhTries(0); } else { setWhFail(true); }
    });
    void apiFetch<ActivityRes>('/messenger/activity', { token }).catch(() => ({ page: '', pageId: '', events: [] } as ActivityRes)).then((act) => {
      setActivity(act.events || []); setActivityPage(act.page || '');
    });
    void apiFetch<SalesLead[]>('/messenger/leads', { token }).catch(() => [] as SalesLead[]).then(setLeads);
    // For the status strip and the tab counts — each one optional.
    void apiFetch<{ open?: unknown[] }>('/messenger/knowledge-gaps', { token }).then((r) => setGapsOpen(r.open?.length ?? 0)).catch(() => undefined);
    void apiFetch<{ market?: string; connected: boolean; oaName?: string; lastSend?: { ok: boolean } | null }>('/zalo', { token }).then(setZaloSt).catch(() => setZaloSt(null));
    void apiFetch<{ enabled: boolean }>('/messenger/webchat', { token }).then(setWebSt).catch(() => setWebSt(null));
  }, [token]);
  useEffect(() => { load(); }, [load]);

  // Open the tab the link asked for; a salon with nothing connected starts on Kết nối.
  useEffect(() => {
    if (!c || tabInit.current) return;
    tabInit.current = true;
    const h = window.location.hash.replace('#', '');
    if ((TAB_KEYS as string[]).includes(h)) setTab(h as TabKey);
    else if (!c.connected) setTab('connect');
  }, [c]);
  // Back on the overview after answering questions: recount them.
  useEffect(() => {
    if (tab !== 'overview' || !token) return;
    void apiFetch<{ open?: unknown[] }>('/messenger/knowledge-gaps', { token }).then((r) => setGapsOpen(r.open?.length ?? 0)).catch(() => undefined);
  }, [tab, token]);

  // The API sleeps on idle, so the very first status check after a cold start can
  // time out. Retry quietly a few times instead of leaving a scary "Inactive" on
  // screen — this panel is what a Meta reviewer looks at.
  useEffect(() => {
    if (!token || !whFail || whTries >= 3) return;
    const id = setTimeout(async () => {
      const whs = await apiFetch<WebhookStatus>('/messenger/webhook-status', { token }).catch(() => null);
      if (whs) { setWh(whs); setWhFail(false); setWhTries(0); } else { setWhTries((n) => n + 1); }
    }, 4000 + whTries * 4000);
    return () => clearTimeout(id);
  }, [token, whFail, whTries]);

  // Lightweight auto-refresh: keeps Activity/threads current without reloading
  // the page (reviewer sees new webhook events appear on their own).
  const silentRefresh = useCallback(async () => {
    if (!token) return;
    const [th, act] = await Promise.all([
      apiFetch<MThread[]>('/messenger/threads', { token }).catch(() => null),
      apiFetch<ActivityRes>('/messenger/activity', { token }).catch(() => null),
    ]);
    if (th) setThreads(th);
    if (act) { setActivity(act.events || []); setActivityPage(act.page || ''); }
  }, [token]);
  useEffect(() => {
    const id = setInterval(silentRefresh, 8000);
    return () => clearInterval(id);
  }, [silentRefresh]);

  async function save(patch: Partial<MConf> & { pageToken?: string }) {
    if (!c) return;
    setSaving(true); setError(null); setSaved(false);
    try {
      const next = await apiFetch<MConf>('/messenger/settings', { method: 'POST', token, body: {
        pageId: c.pageId, igId: c.igId, enabled: c.enabled, greeting: c.greeting, closing: c.closing, agentName: c.agentName, bizIntro: c.bizIntro, aiInstruction: c.aiInstruction, botMode: c.botMode, quotePolicy: c.quotePolicy ?? 'sales', leadEmail: c.leadEmail, humanActiveMins: c.humanActiveMins, graceMins: c.graceMins,
        chatAssignMode: c.chatAssignMode, chatMaxOpenPerAgent: c.chatMaxOpenPerAgent, chatPreferUsualTech: c.chatPreferUsualTech, ...patch,
      } });
      setC(next); setPageToken(''); setSaved(true); setTimeout(() => setSaved(false), 2000);
    } catch (e) { setError(e instanceof Error ? e.message : 'Save failed'); }
    finally { setSaving(false); }
  }
  async function saveFacts() {
    const payload = facts
      .filter((f) => f.label.trim() && (f.value.trim() || f.on))
      .map((f) => ({ label: f.label.trim(), value: f.value.trim(), on: f.on, from: f.from || null, until: f.until || null }));
    await save({ botFacts: payload });
  }
  // Real user-initiated Send API call from the app UI (Messenger permission demo).
  async function sendTest() {
    if (!token || !sendMsg.trim()) return;
    setSending(true); setSendResult(null); setSentAt(null);
    try {
      const res = await apiFetch<{ ok: boolean; at?: string }>('/messenger/send', { method: 'POST', token, body: { threadId: sendTo || undefined, text: sendMsg.trim() } });
      setSendResult('ok'); setSendMsg('');
      setSentAtIso(res.at || null);
      setSentAt(res.at ? fmtInTz(res.at, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }) : null);
      await load();
    } catch (e) {
      setSendResult(e instanceof Error ? e.message : 'Send failed');
    } finally { setSending(false); }
  }
  // Meta Review Mode helpers — English-only by design (reviewer-facing).
  function genReviewId() {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const id = `META-REVIEW-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
    setReviewId(id);
    if (!sendMsg.trim()) setSendMsg(`${id} — `);
  }
  async function clearReview() {
    if (!token) return;
    if (!window.confirm('This will remove only Meta Review test activity. Customer conversations will not be deleted.')) return;
    try {
      await apiFetch('/messenger/clear-review-data', { method: 'POST', token });
      setReviewNotice('Meta Review test activity cleared successfully.');
      setTimeout(() => setReviewNotice(null), 5000);
      await silentRefresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'Clear failed'); }
  }
  async function clearAllConvos() {
    if (!token) return;
    if (!window.confirm('Delete ALL Messenger conversations for this salon? This clears the entire Activity log and conversation list so you can start a fresh recording. The Facebook connection, webhook and bot settings are kept.')) return;
    try {
      await apiFetch('/messenger/clear-conversations', { method: 'POST', token });
      setReviewNotice('All conversations cleared — you have a clean slate.');
      setTimeout(() => setReviewNotice(null), 5000);
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Clear failed'); }
  }
  function copy(text: string, key: string) {
    try { navigator.clipboard?.writeText(text); setCopied(key); setTimeout(() => setCopied(''), 1500); } catch { /* ignore */ }
  }

  if (loading || !c) {
    return <section><h1 style={{ fontSize: 24, margin: 0 }}>{t('title')}</h1><p style={{ color: 'var(--c94a3b8)' }}>{t('loading')}</p></section>;
  }

  // Meta Review Mode: show only reviewer-tagged messages (real data stays in DB).
  const shownActivity = reviewMode ? activity.filter((e) => e.text.includes('META-REVIEW-')) : activity;

  const goTab = (k: TabKey) => {
    setTab(k);
    try { window.history.replaceState(null, '', `${window.location.pathname}#${k}`); } catch { /* fine */ }
  };
  // A Zalo-only salon borrows the connection row with a "zalo:" page id.
  const fbConnected = c.connected && !String(c.pageId || '').startsWith('zalo:');
  const dayAgo = Date.now() - 24 * 3600 * 1000;
  const failed24 = activity.filter((e) => e.direction === 'out' && e.status === 'Failed' && new Date(e.at).getTime() > dayAgo).length;
  const sendBroken = Boolean(wh?.lastSend && !wh.lastSend.ok);
  const unclaimed = threads.filter((th) => th.state === 'unclaimed').length;
  const newLeads = leads.filter((l) => l.status === 'NEW').length;
  const showLeads = c.botMode === 'sales' || leads.length > 0;
  // A booking salon teaches its AI in ONE place (/salon/ai): the name,
  // greeting, notes and facts boxes that used to sit here were read by
  // nobody once that page was saved. Only a sales bot (Lumio's own page)
  // still reads them, so only a sales bot still shows them.
  const salesBot = c.botMode === 'sales';
  const igPage = (c.pages || []).find((p) => p.igId);
  // Only the API's verdict decides "not receiving" — and it says why.
  const igSubBad = wh?.instagram?.state === 'not_receiving';
  const igWhy = igSubBad ? (L(wh?.instagram?.reasonVi ?? '', wh?.instagram?.reason ?? '') || null) : null;
  const reconnect = () => { void connectFacebook(); };

  const tiles: TileProps[] = [
    {
      key: 'fb', mark: 'f', tint: '#1877f2', name: 'Facebook Page',
      account: fbConnected ? (wh?.pageName || c.pageName || c.pageId) : L('Chưa có Page', 'No Page yet'),
      ...(!fbConnected ? { tone: 'idle' as Tone, state: L('Chưa kết nối', 'Not connected'), action: L('Kết nối', 'Connect'), onAction: reconnect }
        : c.health?.lost ? { tone: 'bad' as Tone, state: L('Mất kết nối', 'Connection lost'), action: L('Kết nối lại', 'Reconnect'), onAction: reconnect }
        : sendBroken ? { tone: 'bad' as Tone, state: L('Gửi tin bị lỗi', 'Sends failing'), action: L('Kết nối lại', 'Reconnect'), onAction: reconnect }
        : wh && !whFail && !whBusy && wh.subscribed === false ? { tone: 'warn' as Tone, state: L('Chưa nhận tin', 'Not receiving'), action: L('Kết nối lại', 'Reconnect'), onAction: reconnect }
        : { tone: 'ok' as Tone, state: L('Hoạt động', 'Working'), action: L('Chi tiết', 'Details'), onAction: () => goTab('connect') }),
    },
    {
      key: 'ig', mark: 'IG', tint: '#c13584', name: 'Instagram',
      account: igPage ? (igPage.igUsername ? `@${igPage.igUsername}` : `IG ${igPage.igId}`) : L('Chưa liên kết', 'Not linked'),
      ...(!fbConnected ? { tone: 'idle' as Tone, state: L('Cần Page trước', 'Needs the Page'), action: L('Kết nối', 'Connect'), onAction: reconnect }
        : !igPage ? { tone: 'idle' as Tone, state: L('Chưa liên kết', 'Not linked'), action: L('Liên kết', 'Link'), onAction: reconnect }
        : igSubBad ? { tone: 'warn' as Tone, state: L('Chưa nhận tin', 'Not receiving'), action: L('Kết nối lại', 'Reconnect'), onAction: reconnect, why: igWhy }
        : { tone: 'ok' as Tone, state: L('Hoạt động', 'Working'), action: L('Chi tiết', 'Details'), onAction: () => goTab('connect') }),
    },
    ...(zaloSt && isVN(zaloSt.market) ? [{
      key: 'zalo', mark: 'Z', tint: '#0068ff', name: 'Zalo OA',
      account: zaloSt.connected ? (zaloSt.oaName || 'Zalo OA') : L('Chưa có OA', 'No OA yet'),
      ...(!zaloSt.connected ? { tone: 'idle' as Tone, state: L('Chưa kết nối', 'Not connected'), action: L('Kết nối', 'Connect') }
        : zaloSt.lastSend && !zaloSt.lastSend.ok ? { tone: 'bad' as Tone, state: L('Gửi tin bị lỗi', 'Sends failing'), action: L('Xem', 'View') }
        : { tone: 'ok' as Tone, state: L('Hoạt động', 'Working'), action: L('Chi tiết', 'Details') }),
      onAction: () => goTab('connect'),
    }] : []),
    {
      key: 'web', mark: 'W', tint: '#0f766e', name: L('Chat website', 'Website chat'),
      account: L('Nút chat ở góc website', 'Chat button on your site'),
      ...(webSt?.enabled ? { tone: 'ok' as Tone, state: L('Đang bật', 'On'), action: L('Chi tiết', 'Details') } : { tone: 'idle' as Tone, state: L('Đang tắt', 'Off'), action: L('Bật', 'Turn on') }),
      onAction: () => goTab('connect'),
    },
  ];

  const tabs: { key: TabKey; label: string; count: number; tone: Tone }[] = [
    { key: 'overview', label: L('Tổng quan', 'Overview'), count: 0, tone: 'idle' },
    { key: 'reply', label: salesBot ? L('Cách trả lời', 'How it replies') : L('Chế độ trả lời', 'Reply mode'), count: 0, tone: 'idle' },
    { key: 'turns', label: L('Chia turn', 'Chat turns'), count: 0, tone: 'idle' },
    { key: 'team', label: L('Hiệu quả nhân viên', 'Team performance'), count: 0, tone: 'idle' },
    ...(salesBot ? [{ key: 'know' as TabKey, label: L('Kiến thức', 'Knowledge'), count: gapsOpen, tone: 'warn' as Tone }] : []),
    // rt218: always there — every salon has customers who left a phone or an email.
    { key: 'leads' as TabKey, label: L('Khách tiềm năng', 'Prospects'), count: newLeads, tone: 'ok' as Tone },
    { key: 'log', label: L('Nhật ký', 'Log'), count: failed24, tone: 'bad' },
    { key: 'connect', label: L('Kết nối', 'Connections'), count: 0, tone: 'idle' },
  ];

  const todos: { key: string; n: string; tone: Tone; title: string; why: string; cta: string; go?: () => void; href?: string }[] = [
    ...(failed24 > 0 ? [{ key: 'failed', n: String(failed24), tone: 'bad' as Tone, title: L('Tin của bot chưa tới khách (24 giờ qua)', 'Bot replies that never reached the customer (24h)'), why: wh?.lastSend?.error || L('Xem lý do Meta trả về trong Nhật ký.', 'See Meta\u2019s reason in the Log.'), cta: L('Xem', 'View'), go: () => goTab('log') }] : []),
    ...(fbConnected && !c.enabled ? [{ key: 'off', n: '!', tone: 'warn' as Tone, title: L('Trợ lý AI đang tắt', 'The AI is off'), why: L('Khách nhắn tới sẽ không ai tự trả lời — chỉ nhân viên trả lời trong Hộp thư.', 'Nobody answers automatically — only staff, in the Inbox.'), cta: L('Bật', 'Turn on'), go: () => { void save({ enabled: true }); } }] : []),
    ...(unclaimed > 0 ? [{ key: 'waiting', n: String(unclaimed), tone: 'warn' as Tone, title: L('Khách đang chờ người trả lời', 'Customers waiting for a person'), why: L('Hội thoại đã giao cho nhân viên nhưng chưa ai nhận.', 'Given to staff but nobody has picked them up.'), cta: L('Mở Hộp thư', 'Open the Inbox'), href: '/salon/inbox' }] : []),
    ...(gapsOpen > 0 ? [{ key: 'gaps', n: String(gapsOpen), tone: 'warn' as Tone, title: L('Câu bot chưa trả lời được', 'Questions the bot could not answer'), why: L('Trả lời một lần — bot dùng cho mọi khách sau.', 'Answer once — the bot uses it for every customer after.'), cta: L('Trả lời', 'Answer'), ...(salesBot ? { go: () => goTab('know') } : { href: '/salon/ai?tab=teach' }) }] : []),
    ...(newLeads > 0 ? [{ key: 'leads', n: String(newLeads), tone: 'ok' as Tone, title: L('Khách tiềm năng mới', 'New leads'), why: L('Khách đã để lại tên và số điện thoại.', 'Customers who left a name and phone.'), cta: L('Xem', 'View'), go: () => goTab('leads') }] : []),
  ];

  return (
    <section style={{ maxWidth: 1040 }}>
      {c && !c.connected && (
        <div style={{ background: 'var(--c0f172a)', border: '1px solid var(--c334155)', borderRadius: 12, padding: '12px 16px', marginBottom: 14, fontSize: 13, lineHeight: 1.7, color: 'var(--ccbd5e1)' }}>
          <b style={{ color: 'var(--ce2e8f0)' }}>{lang === 'vi' ? '4 bước kết nối — chỉ cần nhớ một điều: PHẢI TICK PAGE' : '4 steps — the one thing to remember: TICK THE PAGE'}</b>
          <div>1️⃣ {lang === 'vi' ? 'Bấm nút xanh Connect with Facebook.' : 'Press the blue Connect with Facebook button.'}</div>
          <div>2️⃣ {lang === 'vi' ? <>Cửa sổ Meta hiện ra: chọn <b style={{ color: 'var(--cfbbf24)' }}>“Opt in to all current and future Pages”</b> (và làm tương tự ở bước Businesses) — nhanh nhất, khỏi tick từng cái.</> : <>In the Meta window pick <b style={{ color: 'var(--cfbbf24)' }}>“Opt in to all current and future Pages”</b> (same on the Businesses step) — fastest, no per-item ticking.</>}</div>
          <div>3️⃣ {lang === 'vi' ? 'Continue → giữ nguyên mọi quyền được bật → Save.' : 'Continue → keep every permission ON → Save.'}</div>
          <div>4️⃣ {lang === 'vi' ? 'Quay về đây: banner xanh = xong; nhiều page thì bấm “Dùng page này” cho đúng page.' : 'Back here: green banner = done; if several pages, press “Use this page” on the right one.'}</div>
        </div>
      )}
      {fbResult && (
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, background: fbResult.ok ? '#052e1e' : 'var(--c7f1d1d)', color: fbResult.ok ? 'var(--cbbf7d0)' : 'var(--cfecaca)', border: `1px solid ${fbResult.ok ? '#10b981' : '#ef4444'}`, borderRadius: 10, padding: '11px 14px', fontSize: 14, lineHeight: 1.55, marginBottom: 14 }}>
          <span style={{ flex: 1 }}>{fbResult.ok ? '✅ ' : '⚠️ '}{fbResult.text}</span>
          {!fbResult.ok && (
            <button onClick={connectFacebook} style={{ background: '#fff', border: 'none', color: 'var(--c7f1d1d)', borderRadius: 8, padding: '5px 12px', fontSize: 12, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}>
              {lang === 'vi' ? '↻ Connect lại' : '↻ Retry connect'}
            </button>
          )}
          <button onClick={() => setFbResult(null)} style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', fontSize: 16, lineHeight: 1 }}>×</button>
        </div>
      )}
      {/* ---- is the Page token still alive? ----
           Meta's own sentence ("…must be an administrator, editor, or
           moderator of the page in order to impersonate it…") says nothing a
           salon can act on. The server classifies it; this says what to do,
           with the reconnect button right here. */}
      {c?.connected && c.health?.lost && (
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, background: 'var(--c7f1d1d)', color: 'var(--cfecaca)', border: '1px solid #ef4444', borderRadius: 10, padding: '11px 14px', fontSize: 14, lineHeight: 1.55, marginBottom: 14 }}>
          <span style={{ flex: 1 }}>
            <b>{lang === 'vi' ? '⚠️ Facebook đã mất kết nối' : '⚠️ Facebook connection lost'}</b>
            <span style={{ fontWeight: 400, opacity: 0.8, marginLeft: 8, fontSize: 12 }}>{fmtInTz(c.health.at, { dateStyle: 'short', timeStyle: 'short' })}</span>
            <div style={{ marginTop: 3 }}>
              {lang === 'vi' ? c.health.text
                : c.health.state === 'two_factor' ? 'The Page\'s Business requires two-factor authentication and the Facebook account that connected it has none. Turn on 2FA for that account, then reconnect.'
                : c.health.state === 'role_lost' ? 'The Facebook account that connected this Page no longer has a role (Admin/Editor/Moderator) on it. Ask the Page owner to add it back, then reconnect.'
                : c.health.state === 'checkpoint' ? 'Facebook has put a check on the account that connected this Page. Reconnecting with that same account fails the same way: that person must open www.facebook.com in a desktop browser, log in and complete every step Facebook asks — then reconnect. Or reconnect with another Admin of the Page.'
                : 'The connection has expired or was revoked by Facebook. Reconnect the Page.'}
            </div>
            {c.health.connectedBy && (
              <div style={{ marginTop: 4 }}>
                {lang === 'vi' ? 'Tài khoản Facebook đã kết nối Trang: ' : 'Facebook account that connected the Page: '}<b>{c.health.connectedBy}</b>
              </div>
            )}
            {c.health.raw && <div style={{ marginTop: 4, fontSize: 12, opacity: 0.7 }}>Meta: {c.health.raw}</div>}
          </span>
          <button onClick={connectFacebook} style={{ background: '#fff', border: 'none', color: 'var(--c7f1d1d)', borderRadius: 8, padding: '5px 12px', fontSize: 12, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}>
            {lang === 'vi' ? '↻ Kết nối lại' : '↻ Reconnect'}
          </button>
        </div>
      )}
      {/* ---- did the last connect get PUBLISHING rights? ----
           Answered here, where the person is standing after they reconnect.
           Walking back to the posting queue to find out is how "I reconnected
           and it still says reconnect" happens. Only drawn when something is
           short — a green line on every connected salon is noise. */}
      {c?.connected && c.publishGrant && Object.values(c.publishGrant.scopes).some((v) => v !== 'granted') && (
        <div style={{ background: 'var(--c451a03)', border: '1px solid #f59e0b', borderRadius: 10, padding: '10px 14px', marginBottom: 14, fontSize: 13, lineHeight: 1.6, color: 'var(--cfde68a)' }}>
          <div style={{ fontWeight: 700, marginBottom: 3 }}>
            {lang === 'vi' ? '📣 Quyền đăng bài sau lần kết nối gần nhất' : '📣 Publishing rights after the last connect'}
            <span style={{ fontWeight: 400, color: 'var(--cfcd34d)', marginLeft: 8, fontSize: 12 }}>{fmtInTz(c.publishGrant.at, { dateStyle: 'short', timeStyle: 'short' })}</span>
          </div>
          {Object.entries(c.publishGrant.scopes).map(([scope, st]) => (
            <div key={scope}>
              <code style={{ fontSize: 12 }}>{scope}</code>{' — '}
              {st === 'granted' ? (lang === 'vi' ? '✓ đã cấp' : '✓ granted')
                : st === 'declined' ? (lang === 'vi' ? '✗ bị bỏ tick trong hộp thoại — kết nối lại và tick là được' : '✗ unticked in the dialog — reconnect and tick it')
                : st === 'not-asked' ? (lang === 'vi' ? '✗ bên em có xin nhưng Facebook không hiện ô này — việc phía Lumio với Meta, kết nối lại không sửa được' : '✗ we asked, Facebook did not show the box — a Lumio↔Meta matter, reconnecting will not fix it')
                : (lang === 'vi' ? '✗ ứng dụng chưa xin quyền này — Lumio cần bật trước' : '✗ the app is not requesting it yet — Lumio has to switch it on')}
            </div>
          ))}
        </div>
      )}
      {c?.connectTrace && fbResult && !fbResult.ok && (
        <div style={{ background: 'var(--c0f172a)', border: '1px solid var(--c334155)', borderRadius: 10, padding: '10px 14px', marginBottom: 14 }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--c94a3b8)', marginBottom: 6 }}>
            🔬 {lang === 'vi' ? 'Chi tiết kỹ thuật lần kết nối gần nhất' : 'Last connect attempt — technical trace'} · {fmtInTz(c.connectTrace.at, { dateStyle: 'short', timeStyle: 'short' })}
          </div>
          <div style={{ fontFamily: 'ui-monospace, monospace', fontSize: 12, color: 'var(--ccbd5e1)', lineHeight: 1.7, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
            {c.connectTrace.steps.join('\n')}
          </div>
        </div>
      )}
      {pickList && (
        <div style={{ ...ui.card, marginBottom: 16, border: '1px solid #6366f1' }}>
          <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--ce2e8f0)', marginBottom: 4 }}>
            {lang === 'vi' ? '📄 Facebook cấp nhiều page — chọn ĐÚNG page của tiệm này' : '📄 Facebook granted several Pages — pick THIS salon\'s page'}
          </div>
          <p style={{ color: 'var(--c94a3b8)', fontSize: 12, margin: '0 0 12px', lineHeight: 1.5 }}>
            {ind(lang === 'vi' ? 'Tài khoản của bạn quản lý nhiều page khách. Chỉ page được chọn mới gắn vào tiệm đang setup — các page khác không bị ảnh hưởng.' : 'Your account manages many client pages. Only the page you pick is bound to the salon being set up — the rest are untouched.')}
          </p>
          {pickList.length === 0 ? (
            <p style={{ color: 'var(--ink-warn)', fontSize: 13 }}>{lang === 'vi' ? 'Danh sách đã hết hạn — bấm Connect làm lại.' : 'The list expired — press Connect and run the flow again.'}</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {pickList.length > 6 && (
                <input
                  value={pickSearch}
                  onChange={(e) => setPickSearch(e.target.value)}
                  placeholder={ind(lang === 'vi' ? `🔎 Tìm trong ${pickList.length} page — gõ tên tiệm hoặc Page ID` : `🔎 Search ${pickList.length} pages — name or Page ID`)}
                  style={{ background: 'var(--c0f172a)', border: '1px solid var(--c334155)', borderRadius: 10, padding: '10px 12px', color: 'var(--ce2e8f0)', fontSize: 13, marginBottom: 2 }}
                />
              )}
              {pickList
                .filter((pg) => {
                  const q = pickSearch.trim().toLowerCase();
                  return !q || pg.name.toLowerCase().includes(q) || pg.id.includes(q);
                })
                .slice(0, 40)
                .map((pg) => (
                <div key={pg.id} style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'var(--c0f172a)', border: '1px solid var(--c334155)', borderRadius: 10, padding: '10px 12px' }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 14, color: 'var(--ce2e8f0)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{pg.name}</div>
                    <div style={{ fontSize: 11, color: 'var(--c64748b)' }}>{pg.id}</div>
                  </div>
                  {pg.taken === 'this' || c.pages?.some((x) => x.pageId === pg.id) ? (
                    <span style={{ color: '#34d399', fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap' }}>✓ {lang === 'vi' ? 'Đã nối' : 'Connected'}</span>
                  ) : pg.taken === 'other' ? (
                    <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span title={pg.takenBy || ''} style={{ color: 'var(--ink-warn)', fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap', maxWidth: 190, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        🔒 {lang === 'vi' ? 'Đang dùng ở' : 'In use by'} {pg.takenBy || (lang === 'vi' ? 'tiệm khác' : 'another salon')}
                      </span>
                      {canPickMode && (
                        <button onClick={() => choosePage(pg.id, true)} disabled={!!picking}
                          title={ind(lang === 'vi' ? 'Page bị gắn nhầm tiệm? Chuyển về tiệm đang setup.' : 'Bound to the wrong salon? Move it here.')}
                          style={{ background: 'transparent', border: '1px solid #f59e0b', color: 'var(--ink-warn)', borderRadius: 8, padding: '5px 10px', fontSize: 12, fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap' }}>
                          {picking === pg.id ? '…' : (lang === 'vi' ? '↪ Chuyển về tiệm này' : '↪ Move here')}
                        </button>
                      )}
                    </span>
                  ) : (
                  <button onClick={() => choosePage(pg.id)} disabled={!!picking}
                    style={{ background: '#6366f1', border: 'none', color: '#fff', borderRadius: 8, padding: '7px 14px', fontSize: 12, fontWeight: 600, cursor: 'pointer', opacity: picking && picking !== pg.id ? 0.5 : 1 }}>
                    {picking === pg.id ? '…' : (lang === 'vi' ? 'Dùng page này' : 'Use this page')}
                  </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {/* ---- The head: what this page is, and the one switch that matters. ----
           The page used to be fourteen cards in one scroll — connection, test
           send, activity log, webhook setup, behaviour, knowledge, facts,
           conversations, leads — with the two things a salon must see first
           (can the bot actually send? what needs doing now?) somewhere in the
           middle. Now: a status strip, then tabs. Every card is still here,
           in the tab where it belongs. */}
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 14 }}>
        <div style={{ minWidth: 0 }}>
          <h1 style={{ fontSize: 24, margin: '0 0 4px' }}>Messenger</h1>
          <p style={{ color: 'var(--c94a3b8)', margin: 0, fontSize: 14 }}>{L('Trợ lý AI trả lời tin nhắn trên Facebook, Instagram, Zalo và website — tất cả ở một chỗ.', 'The AI assistant answering Facebook, Instagram, Zalo and website chats — all in one place.')}</p>
        </div>
        {c.connected && (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <button type="button" onClick={() => goTab('log')} style={ghost}>{L('Gửi tin thử', 'Send a test')}</button>
            <button type="button" onClick={() => save({ enabled: !c.enabled })} disabled={saving} aria-pressed={c.enabled}
              title={c.enabled ? L('Bấm để tắt trợ lý AI', 'Click to turn the AI off') : L('Bấm để bật trợ lý AI', 'Click to turn the AI on')}
              style={{ height: 40, padding: '0 6px 0 14px', borderRadius: 999, border: `1px solid ${c.enabled ? 'rgba(34,197,94,.55)' : 'var(--c334155)'}`, background: c.enabled ? 'rgba(34,197,94,.12)' : 'var(--c0f172a)', display: 'inline-flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontFamily: 'inherit' }}>
              <span style={{ fontSize: 14, fontWeight: 700, color: c.enabled ? 'var(--ink-good)' : 'var(--c94a3b8)' }}>{L('Trợ lý AI', 'AI assistant')}: {c.enabled ? L('Đang bật', 'On') : L('Đang tắt', 'Off')}</span>
              <span aria-hidden style={{ width: 40, height: 24, borderRadius: 999, background: c.enabled ? '#16a34a' : 'var(--c64748b)', position: 'relative', display: 'inline-block', flexShrink: 0 }}>
                <span style={{ position: 'absolute', top: 3, left: c.enabled ? 19 : 3, width: 18, height: 18, borderRadius: '50%', background: '#ffffff', transition: 'left .15s' }} />
              </span>
            </button>
          </div>
        )}
      </div>
      {error && <div style={ui.banner}>{error}</div>}
      {notice && <div style={{ ...ui.card, marginBottom: 16, borderColor: '#22c55e', color: 'var(--cbbf7d0)', fontSize: 14, whiteSpace: 'pre-line', lineHeight: 1.6 }}>{notice}</div>}

      {/* The bot's last send was refused by Meta. Said first, with Meta's own
          reason and the fix that worked on 24 Oct 2026 (reconnect the Page),
          because a screen showing bot replies the customer never got is how a
          salon believes its bot is answering while customers wait. */}
      {fbConnected && wh?.lastSend && !wh.lastSend.ok && (
        <div role="alert" style={{ display: 'flex', gap: 12, alignItems: 'flex-start', flexWrap: 'wrap', background: 'var(--wash-red)', border: '1px solid #ef4444', borderRadius: 12, padding: '12px 14px', marginBottom: 14 }}>
          <div style={{ flex: '1 1 320px', minWidth: 0 }}>
            <div style={{ fontWeight: 700, color: 'var(--ink-bad)', fontSize: 14 }}>
              ⚠ {failed24 > 0 ? L(`${failed24} tin của bot chưa tới khách (24 giờ qua)`, `${failed24} bot replies did not reach the customer (last 24h)`) : L('Lần gửi gần nhất của bot bị Meta từ chối', 'Meta refused the bot’s last send')}
            </div>
            <div style={{ fontSize: 13, color: 'var(--ccbd5e1)', marginTop: 4, lineHeight: 1.5 }}>{wh.lastSend.error}</div>
            <div style={{ fontSize: 12, color: 'var(--c94a3b8)', marginTop: 4 }}>{fmtInTz(wh.lastSend.at, { dateStyle: 'short', timeStyle: 'short' })}{wh.lastSend.code ? ` · Meta ${wh.lastSend.code}` : ''}</div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" onClick={() => goTab('log')} style={ghost}>{L('Xem tin lỗi', 'See failed')}</button>
            <button type="button" onClick={connectFacebook} disabled={connecting} style={{ ...ui.primaryBtn, background: '#dc2626', color: '#ffffff', whiteSpace: 'nowrap' }}>{L('↻ Kết nối lại Page', '↻ Reconnect the Page')}</button>
          </div>
        </div>
      )}

      {/* Meta's own AI is answering this Page's customers ("Your AI agent will
          respond."). Lumio's bot stands back so the customer does not get two
          AIs — which reads as "the AI stopped answering" unless it is said. */}
      {fbConnected && wh?.metaAi && Date.now() - Date.parse(wh.metaAi.at) < 7 * 86_400_000 && (
        <div role="alert" style={{ display: 'flex', gap: 12, alignItems: 'flex-start', flexWrap: 'wrap', background: 'var(--wash-amber)', border: '1px solid var(--ink-warn)', borderRadius: 12, padding: '12px 14px', marginBottom: 14 }}>
          <div style={{ flex: '1 1 320px', minWidth: 0 }}>
            <div style={{ fontWeight: 700, color: 'var(--ink-warn)', fontSize: 14 }}>⚠ {L('AI của Meta đang trả lời khách thay AI Lumio', 'Meta’s AI is answering customers instead of Lumio')}</div>
            <div style={{ fontSize: 13, color: 'var(--ccbd5e1)', marginTop: 4, lineHeight: 1.5 }}>
              {L('Trang Facebook này đang bật “AI của Meta” (Business AI) — Meta ghi “Your AI agent will respond.” vào cuộc trò chuyện và tự trả lời. Lumio nhường để khách không nhận hai câu trả lời. Muốn AI Lumio trả lời: vào Meta Business Suite → Hộp thư → Tự động hoá → tắt AI của Meta (Business AI).',
                'This Page has “Meta AI” (Business AI) on — Meta writes “Your AI agent will respond.” into the chat and answers by itself. Lumio stands back so the customer does not get two answers. For Lumio to answer: Meta Business Suite → Inbox → Automations → turn off Meta’s AI (Business AI).')}
            </div>
            <div style={{ fontSize: 12, color: 'var(--c94a3b8)', marginTop: 4 }}>{L('Thấy lần cuối', 'Last seen')} {fmtInTz(wh.metaAi.at, { dateStyle: 'short', timeStyle: 'short' })}</div>
          </div>
          <a href="https://business.facebook.com/latest/inbox/automated_responses" target="_blank" rel="noopener noreferrer" style={{ ...ghost, textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>{L('Mở Business Suite', 'Open Business Suite')}</a>
        </div>
      )}

      {/* Every channel on one line: account, state, one action. */}
      <div style={{ ...ui.card, padding: 0, marginBottom: 14, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))', overflow: 'hidden' }}>
        {tiles.map(({ key, ...tl }) => <StatusTile key={key} {...tl} />)}
      </div>

      <div role="tablist" aria-label={L('Phần cài đặt', 'Sections')} style={{ display: 'flex', gap: 22, borderBottom: '1px solid var(--line)', marginBottom: 16, overflowX: 'auto' }}>
        {tabs.map((tb) => {
          const on = tab === tb.key;
          return (
            <button key={tb.key} type="button" role="tab" aria-selected={on} onClick={() => goTab(tb.key)}
              style={{ height: 42, padding: '0 2px', border: 0, borderBottom: `2px solid ${on ? '#6366f1' : 'transparent'}`, background: 'transparent', fontFamily: 'inherit', fontSize: 14, fontWeight: on ? 700 : 600, color: on ? 'var(--ink-link)' : 'var(--c94a3b8)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap' }}>
              {tb.label}
              {tb.count > 0 && (
                <span style={{ minWidth: 20, height: 20, padding: '0 6px', boxSizing: 'border-box', borderRadius: 999, fontSize: 12, fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', ...toneStyle(tb.tone) }}>{tb.count}</span>
              )}
            </button>
          );
        })}
      </div>

      {/* ============ TỔNG QUAN / OVERVIEW ============ */}
      {tab === 'overview' && (
        <>
          <div style={{ ...ui.card, marginBottom: 16 }}>
            <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--ce2e8f0)', marginBottom: 10 }}>{L('Việc nên làm', 'To do')}</div>
            {todos.length === 0 ? (
              <p style={{ color: 'var(--ink-good)', fontSize: 14, margin: 0 }}>✓ {L('Không có việc gì đang chờ.', 'Nothing waiting.')}</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', border: '1px solid var(--line)', borderRadius: 10, overflow: 'hidden' }}>
                {todos.map((td, i) => (
                  <div key={td.key} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '11px 14px', borderTop: i ? '1px solid var(--line)' : 'none', flexWrap: 'wrap' }}>
                    <span style={{ minWidth: 36, height: 36, padding: '0 6px', boxSizing: 'border-box', borderRadius: 10, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 14, ...toneStyle(td.tone) }}>{td.n}</span>
                    <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                      <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--ce2e8f0)' }}>{td.title}</div>
                      <div style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.45 }}>{td.why}</div>
                    </div>
                    {td.href
                      ? <a href={td.href} style={{ ...ghost, textDecoration: 'none', whiteSpace: 'nowrap' }}>{td.cta} →</a>
                      : <button type="button" onClick={td.go} style={{ ...ghost, whiteSpace: 'nowrap' }}>{td.cta} →</button>}
                  </div>
                ))}
              </div>
            )}
          </div>
          <BotReportBox token={token} vi={lang === 'vi'} />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))', gap: 12 }}>
            <a href="/salon/ai" style={{ display: 'block', padding: '12px 14px', borderRadius: 12, background: 'var(--wash-blue)', border: '1px solid var(--line)', textDecoration: 'none', color: 'inherit', fontSize: 13, lineHeight: 1.45 }}>
              <b>{L('Bộ não AI', 'AI brain')}</b> — {L('tên, giọng, giá, khuyến mãi, quy tắc và ngôn ngữ dùng chung cho chat và tổng đài.', 'name, tone, prices, promotions, rules and languages shared by chat and the hotline.')} <span style={{ color: 'var(--ink-link)' }}>{L('Mở →', 'Open →')}</span>
            </a>
            <a href="/salon/inbox" style={{ display: 'block', padding: '12px 14px', borderRadius: 12, background: 'var(--c0f172a)', border: '1px solid var(--line)', textDecoration: 'none', color: 'inherit', fontSize: 13, lineHeight: 1.45 }}>
              <b>{L('Hộp thư', 'Inbox')}</b> — {L(`${c.threads} hội thoại · nhận / trả bot / đặt tên khách ở đây.`, `${c.threads} conversations · take over, hand back and name customers there.`)} <span style={{ color: 'var(--ink-link)' }}>{L('Mở →', 'Open →')}</span>
            </a>
          </div>
        </>
      )}
      {/* ============ CÁCH TRẢ LỜI / HOW IT REPLIES ============ */}
      {(tab === 'reply' || (tab === 'know' && !salesBot)) && (
        <>
      {/* Behaviour */}
      <div style={{ ...ui.card, marginBottom: 16 }}>
        <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--ce2e8f0)', marginBottom: 10 }}>
          {t('behaviorTitle')} <span style={{ fontSize: 12, fontWeight: 500, color: c.aiEnabled ? 'var(--ink-good)' : 'var(--ink-warn)' }}>· {c.aiEnabled ? t('aiOn') : t('aiOff')}</span>
        </div>
        {canPickMode && (
          <>
            <label style={ui.label}>{t('modeLabel')}</label>
            <div style={{ display: 'inline-flex', border: '1px solid var(--c334155)', borderRadius: 10, overflow: 'hidden', marginBottom: 6 }}>
              {(['booking', 'sales'] as const).map((m) => (
                <button key={m}
                  onClick={() => { setC({ ...c, botMode: m }); save({ botMode: m }); }}
                  style={{ padding: '8px 16px', fontSize: 13, border: 'none', cursor: 'pointer',
                    background: c.botMode === m ? '#6366f1' : 'transparent',
                    color: c.botMode === m ? '#fff' : 'var(--c64748b)', fontWeight: c.botMode === m ? 700 : 500 }}>
                  {m === 'booking' ? t('modeBooking') : t('modeSales')}
                </button>
              ))}
            </div>
            <p style={{ color: 'var(--c64748b)', fontSize: 12, margin: '0 0 12px', lineHeight: 1.5 }}>{t('modeHint')}</p>
            {c.botMode === 'sales' && (
              <>
                <label style={ui.label}>{lang === 'vi' ? 'Ai báo giá trong chat' : 'Who names the price in chat'}</label>
                <div style={{ display: 'inline-flex', flexWrap: 'wrap', maxWidth: '100%', border: '1px solid var(--c334155)', borderRadius: 10, overflow: 'hidden', marginBottom: 6 }}>
                  {(['consult', 'sales', 'facts'] as const).map((q) => {
                    const on = (c.quotePolicy ?? 'sales') === q;
                    return (
                      <button key={q} type="button" onClick={() => { setC({ ...c, quotePolicy: q }); save({ quotePolicy: q }); }}
                        style={{ padding: '8px 16px', fontSize: 13, border: 'none', cursor: 'pointer', background: on ? '#6366f1' : 'transparent', color: on ? '#fff' : 'var(--c64748b)', fontWeight: on ? 700 : 500 }}>
                        {q === 'consult' ? (lang === 'vi' ? 'Gợi mở, hẹn tư vấn' : 'Lead to a call') : q === 'sales' ? (lang === 'vi' ? 'Sale báo giá (bot không nói giá)' : 'Sales team quotes (bot never)') : (lang === 'vi' ? 'Bot báo giá theo FACTS' : 'Bot quotes from FACTS')}
                      </button>
                    );
                  })}
                </div>
                <p style={{ color: 'var(--c64748b)', fontSize: 12, margin: '0 0 12px', lineHeight: 1.5 }}>
                  {lang === 'vi'
                    ? '"Gợi mở, hẹn tư vấn": bot không nêu giá, không liệt kê gói hay chi tiết bên trong gói, không nói chuyện nội bộ; bot hỏi tiệm cần gì nhất, nêu một lợi ích, mời xem miễn phí trang của tiệm, xin tên tiệm + tên + số điện thoại và hỏi giờ tiện nghe máy để chuyên viên gọi. "Sale báo giá": bot không bao giờ nêu giá, gói, phí tháng hay quy đổi tiền tệ — kể cả khi khách hỏi; bot xin tên tiệm + tên + số điện thoại để team gửi báo giá. Giá lỡ lọt vào câu trả lời sẽ bị chặn trước khi gửi. "Bot báo giá": bot nêu giá có trong FACTS / thẻ giá.'
                    : '"Lead to a call": no price, no package list or line items, nothing internal; the bot asks what the shop needs most, gives one benefit, offers the free look at their page, collects shop + name + phone and asks when a call suits them. "Sales team quotes": the bot never states a price, plan, monthly fee or currency conversion — even when asked; it collects shop + name + phone so the team sends the quote. A price that slips into a reply is blocked before it is sent. "Bot quotes": the bot may state prices from its FACTS / price cards.'}
                </p>
                <label style={ui.label}>{t('leadEmail')}</label>
                <input value={c.leadEmail} placeholder={t('leadEmailPh')}
                  onChange={(e) => setC({ ...c, leadEmail: e.target.value })} onBlur={() => save({})}
                  style={{ ...ui.input, marginBottom: 12 }} />
              </>
            )}
          </>
        )}
        {salesBot && (<>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: 10, marginBottom: 12 }}>
          <div>
            <label style={ui.label}>{lang === 'vi' ? 'Tên nhân viên (bot xưng tên này)' : 'Staff name (the bot goes by it)'}</label>
            <input value={c.agentName} placeholder={lang === 'vi' ? 'vd: Vy' : 'e.g. Amy'}
              onChange={(e) => setC({ ...c, agentName: e.target.value })} onBlur={() => save({})} style={ui.input} />
          </div>
          <div>
            <label style={ui.label}>{lang === 'vi' ? 'Giới thiệu doanh nghiệp (1 câu bot dùng khi tự giới thiệu) — đừng liệt kê ngành nghề, bot sẽ hiểu là danh sách đóng và từ chối ngành khác' : 'Business intro (one line the bot uses) — avoid listing trades; the bot reads a list as a limit and turns other trades away'}</label>
            <input value={c.bizIntro}
              placeholder={ind(lang === 'vi' ? 'vd: agency marketing trọn gói cho mọi ngành — website, quảng cáo, chatbot AI, phần mềm đặt lịch' : 'e.g. full-service marketing agency for any trade — websites, ads, AI chat, booking software')}
              onChange={(e) => setC({ ...c, bizIntro: e.target.value })} onBlur={() => save({})} style={ui.input} />
          </div>
        </div>
        <p style={{ color: 'var(--c64748b)', fontSize: 12, margin: '-4px 0 12px', lineHeight: 1.5 }}>
          {lang === 'vi'
            ? 'Đặt tên là bot nói chuyện như một nhân viên thật, không tự nhận là trợ lý. Nếu khách hỏi thẳng "bot hả?", bot không nói dối — nó khéo léo mời gọi lại ngay và ghi lead.'
            : 'With a name set, the bot speaks as a real team member and never calls itself an assistant. Asked point-blank "is this a bot?", it won\u2019t lie — it gracefully offers an instant call back and logs the lead.'}
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12, maxWidth: 460 }}>
          <div>
            <label style={ui.label}>{lang === 'vi' ? 'Nhân viên "đang trực" trong (phút)' : 'Staff counts as active for (min)'}</label>
            <input type="number" min={1} max={720} value={c.humanActiveMins}
              onChange={(e) => setC({ ...c, humanActiveMins: Math.min(720, Math.max(1, Number(e.target.value) || 120)) })}
              onBlur={() => save({})} style={ui.input} />
          </div>
          <div>
            <label style={ui.label}>{lang === 'vi' ? 'Bot trả lời thay sau (phút, 0 = không bao giờ)' : 'Bot answers for staff after (min, 0 = never)'}</label>
            <input type="number" min={0} max={60} value={c.graceMins}
              onChange={(e) => setC({ ...c, graceMins: Math.min(60, Math.max(0, Number(e.target.value) || 0)) })}
              onBlur={() => save({})} style={ui.input} />
          </div>
        </div>
        </>)}
        {!salesBot && (
          <a href="/salon/ai?tab=chat" style={{ display: 'block', padding: '14px 16px', marginBottom: 12, borderRadius: 12, background: 'var(--wash-blue)', border: '1px solid var(--line)', textDecoration: 'none', color: 'inherit', fontSize: 14, lineHeight: 1.5 }}>
            <b style={{ fontSize: 15 }}>{lang === 'vi' ? 'Dạy AI cách trả lời tin nhắn' : 'Teach the AI how to answer messages'}</b><br />
            {lang === 'vi' ? 'Tên, lời chào, kiến thức, lời dặn, thời gian AI im khi nhân viên trả lời — sửa ở Trợ lý AI, một chỗ cho cả chat lẫn hotline.' : 'Name, greeting, knowledge, instructions and how long the AI stays quiet — set in the AI assistant, one place for chat and the hotline.'}{' '}
            <span style={{ color: 'var(--ink-link)', fontWeight: 700 }}>{lang === 'vi' ? 'Mở →' : 'Open →'}</span>
          </a>
        )}

        {salesBot && (<>
        <p style={{ color: 'var(--c64748b)', fontSize: 12, margin: '-4px 0 12px', lineHeight: 1.5 }}>
          {lang === 'vi'
            ? 'Nhân viên vừa nhắn trong X phút thì mỗi tin mới của khách được nhường Y phút cho người thật; hết Y phút bot trả lời. Nhân viên im quá X phút thì bot trực lại ngay. Y = 0 nghĩa là bot không chờ.'
            : 'If staff messaged within X minutes, each new customer message waits Y minutes for a human; then the bot answers. Staff idle past X minutes → bot resumes instantly. Y = 0 means the bot never waits.'}
        </p>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
          <label style={ui.label}>{t('greeting')}</label>
          <button type="button" onClick={() => setGreetOpen((v) => !v)}
            style={{ background: 'transparent', border: '1px solid #6366f1', color: 'var(--ca5b4fc)', borderRadius: 8, padding: '5px 12px', fontSize: 12, fontWeight: 600, cursor: 'pointer', marginBottom: 6 }}>
            {lang === 'vi' ? '✨ Nhờ AI viết giúp' : '✨ Let AI write it'}
          </button>
        </div>
        <textarea value={c.greeting} placeholder={t('greetingPh')} rows={2} onChange={(e) => setC({ ...c, greeting: e.target.value })} onBlur={() => save({})} style={{ ...ui.input, resize: 'vertical', lineHeight: 1.5, marginBottom: greetOpen ? 8 : 12 }} />
        {greetOpen && (
          <div style={{ background: 'var(--c0f172a)', border: '1px solid var(--c312e81)', borderRadius: 10, padding: 12, marginBottom: 12 }}>
            <p style={{ color: 'var(--c94a3b8)', fontSize: 12, margin: '0 0 8px', lineHeight: 1.5 }}>
              {lang === 'vi'
                ? 'AI đọc dịch vụ, ưu đãi đang chạy, giờ làm và địa chỉ của tiệm để viết. Gõ thêm ý bạn muốn nhấn mạnh (không bắt buộc).'
                : 'AI reads your services, live discounts, hours and address. Add anything you want emphasised (optional).'}
            </p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input value={greetKeywords} onChange={(e) => setGreetKeywords(e.target.value)}
                placeholder={ind(lang === 'vi' ? 'vd: nhấn mạnh bột dip, đang giảm 20% cho khách mới' : 'e.g. highlight dip powder, 20% off for new clients')}
                style={{ ...ui.input, flex: 1, minWidth: 220, marginBottom: 0 }} />
              <button type="button" onClick={suggestGreeting} disabled={greetBusy}
                style={{ background: '#6366f1', border: 'none', color: '#fff', borderRadius: 8, padding: '9px 16px', fontSize: 12, fontWeight: 600, cursor: greetBusy ? 'wait' : 'pointer', opacity: greetBusy ? 0.6 : 1 }}>
                {greetBusy ? (lang === 'vi' ? 'Đang viết…' : 'Writing…') : (lang === 'vi' ? 'Gợi ý 3 câu' : 'Draft 3')}
              </button>
            </div>
            {greetErr && <p style={{ color: 'var(--cf87171)', fontSize: 12, margin: '8px 0 0' }}>{greetErr}</p>}
            {greetOptions && greetOptions.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
                {greetOptions.map((op, i) => (
                  <div key={i} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', background: 'var(--c111827)', border: '1px solid var(--c334155)', borderRadius: 8, padding: '9px 11px' }}>
                    <div style={{ flex: 1, color: 'var(--ce2e8f0)', fontSize: 13, lineHeight: 1.55 }}>{op}</div>
                    <button type="button"
                      onClick={() => { setC({ ...c, greeting: op }); save({ greeting: op }); setGreetOpen(false); setGreetOptions(null); }}
                      style={{ background: '#22c55e', border: 'none', color: '#052e16', borderRadius: 7, padding: '6px 12px', fontSize: 12, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}>
                      {lang === 'vi' ? 'Dùng' : 'Use'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        <label style={ui.label}>{lang === 'vi' ? 'Câu kết thúc / cảm ơn (tùy chọn)' : 'Goodbye / thank-you line (optional)'}</label>
        <textarea value={c.closing} rows={2}
          placeholder={lang === 'vi' ? 'vd: Cảm ơn anh/chị đã tin tưởng Lumio — chúc một ngày thật đẹp ạ! 🌸' : 'e.g. Thank you for trusting Lumio — have a lovely day! 🌸'}
          onChange={(e) => setC({ ...c, closing: e.target.value })} onBlur={() => save({})}
          style={{ ...ui.input, resize: 'vertical', lineHeight: 1.5, marginBottom: 12 }} />
        <p style={{ color: 'var(--c64748b)', fontSize: 12, margin: '-6px 0 12px', lineHeight: 1.5 }}>
          {ind(lang === 'vi' ? 'Bot không dán nguyên văn — nó chào tạm biệt theo đúng tinh thần câu này, bằng ngôn ngữ của khách.' : 'Not pasted verbatim — the bot says goodbye in the spirit of this line, in the customer\u2019s language.')}
        </p>
        {/* Persona, facts, rules, booking policy and languages now live in the salon's one AI brain (/salon/ai); the notes below stay as this channel's extra. */}
        <a href="/salon/ai" style={{ display: 'block', padding: '10px 12px', marginBottom: 12, borderRadius: 10, background: 'var(--wash-blue)', border: '1px solid var(--line)', textDecoration: 'none', color: 'inherit', fontSize: 13, lineHeight: 1.45 }}>
          <b>{lang === 'vi' ? 'Bộ não AI' : 'AI brain'}</b> — {lang === 'vi' ? 'Tên, giọng, thông tin tiệm, quy tắc, chính sách booking và ngôn ngữ của cả tổng đài lẫn chat được chỉnh ở một nơi.' : 'Name, tone, salon facts, rules, booking policy and languages for both the hotline and chat are set in one place.'} <span style={{ color: 'var(--ink-link)' }}>{lang === 'vi' ? 'Mở →' : 'Open →'}</span>
        </a>
        <AiNotesBox token={token} vi={lang === 'vi'} />
        <label style={ui.label}>{t('extraNotes')}</label>
        <textarea value={c.aiInstruction} placeholder={t('extraNotesPh')} rows={3} onChange={(e) => setC({ ...c, aiInstruction: e.target.value })} onBlur={() => save({})} style={{ ...ui.input, resize: 'vertical', lineHeight: 1.5 }} />
        {/* Follow-up for quiet booking chats — each salon's own switch, off by default. */}
        {c.botMode !== 'sales' && <FollowUpBox token={token} vi={lang === 'vi'} />}
        </>)}
      </div>
        </>
      )}

      {/* ============ KIẾN THỨC / KNOWLEDGE ============ */}
      {tab === 'know' && salesBot && (
        <>
        {/* What the bot could not answer — answered once here, known to the bot from then on. */}
        <KnowledgeGapsBox token={token} vi={lang === 'vi'} onTaught={(label, value) => setFacts((rows) => {
          const i = rows.findIndex((r) => r.label.trim().toLowerCase() === label.trim().toLowerCase());
          if (i >= 0) { const next = [...rows]; next[i] = { ...next[i], value, on: true }; return next; }
          return [...rows, { label, value, on: true, from: null, until: null, custom: true }];
        })} />
      {!!brainFacts && (
        <div role="note" style={{ ...ui.card, marginBottom: 16, borderColor: '#6366f1', background: 'var(--wash-blue)', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ flex: '1 1 320px', fontSize: 14, lineHeight: 1.55, color: 'var(--ce2e8f0)' }}>
            <b>{lang === 'vi' ? `Bot đang trả lời theo ${brainFacts} mục trong Bộ não AI → Kiến thức tiệm.` : `The bot answers from the ${brainFacts} facts in AI brain → Knowledge.`}</b>{' '}
            {lang === 'vi' ? 'Sửa giá gói, mô tả dịch vụ ở đó. Danh sách cũ bên dưới không còn được dùng.' : 'Edit packages and descriptions there. The old list below is no longer read.'}
          </span>
          <a href="/salon/ai?tab=knowledge" style={{ ...ui.primaryBtn, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', minHeight: 40 }}>{lang === 'vi' ? 'Mở Kiến thức tiệm →' : 'Open Knowledge →'}</a>
        </div>
      )}
      {/* Knowledge import: website / fanpage → proposed facts → human approves */}
      <div style={{ ...ui.card, marginBottom: 16 }}>
        <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--ce2e8f0)', marginBottom: 4 }}>
          📥 {lang === 'vi' ? 'Nạp kiến thức tự động' : 'Auto-import knowledge'}
        </div>
        <p style={{ color: 'var(--c94a3b8)', fontSize: 12, margin: '0 0 12px', lineHeight: 1.55 }}>
          {lang === 'vi'
            ? 'Đọc website hoặc fanpage, AI chưng cất thành các dòng thông tin — bạn duyệt rồi mới lưu. Bot chỉ nói những gì đã được duyệt.'
            : 'Reads your website or fanpage and distills it into fact rows — you approve before saving. The bot only speaks approved facts.'}
        </p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <input value={importUrl} onChange={(e) => setImportUrl(e.target.value)} placeholder="https://lumioagency.com"
            style={{ ...ui.input, flex: 1, minWidth: 220 }} />
          <button onClick={() => importFacts('website')} disabled={!!importing || !importUrl.trim()}
            style={{ ...ui.primaryBtn, opacity: importing || !importUrl.trim() ? 0.6 : 1 }}>
            {importing === 'website' ? '…' : (lang === 'vi' ? '🌐 Đọc website' : '🌐 Read website')}
          </button>
          <button onClick={() => importFacts('page')} disabled={!!importing || !c.connected}
            title={c.connected ? '' : (lang === 'vi' ? 'Kết nối page trước' : 'Connect the page first')}
            style={{ ...ui.primaryBtn, background: '#1877f2', opacity: importing || !c.connected ? 0.6 : 1 }}>
            {importing === 'page' ? '…' : (lang === 'vi' ? '📘 Đọc từ Fanpage' : '📘 Read from Fanpage')}
          </button>
        </div>
        <div style={{ marginTop: 12 }}>
          <label style={ui.label}>{ind(lang === 'vi' ? '✍️ Hoặc dán nội dung bạn muốn bot truyền tải (khuyến mãi, bảng giá, cách chào khách…)' : '✍️ Or paste anything the bot should carry (promos, price list, how to greet…)')}</label>
          <textarea value={pasteText} onChange={(e) => setPasteText(e.target.value)} rows={4}
            placeholder={lang === 'vi' ? 'Dán tự do — hệ thống tự nhận ra đâu là thông tin, đâu là giọng điệu, đâu là câu chào/câu cảm ơn.' : 'Paste freely — the system sorts out facts, tone, hello and thank-you lines by itself.'}
            style={{ ...ui.input, resize: 'vertical', lineHeight: 1.5 }} />
          <button onClick={() => importFacts('paste')} disabled={!!importing || pasteText.trim().length < 20}
            style={{ ...ui.primaryBtn, marginTop: 8, opacity: importing || pasteText.trim().length < 20 ? 0.6 : 1 }}>
            {lang === 'vi' ? '✨ Phân loại tự động' : '✨ Sort it out'}
          </button>
        </div>
        {importErr && <div style={{ color: 'var(--cf87171)', fontSize: 13, marginTop: 10 }}>{importErr}</div>}
        {suggest && (
          <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {([['greeting', lang === 'vi' ? 'Câu chào' : 'Greeting'], ['closing', lang === 'vi' ? 'Câu kết thúc' : 'Goodbye'], ['instruction', lang === 'vi' ? 'Giọng điệu / luật' : 'Tone / rules']] as const).map(([k, title]) => {
              const v = suggest[k];
              if (!v) return null;
              return (
                <div key={k} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', background: 'var(--c0f172a)', border: '1px solid var(--c334155)', borderRadius: 10, padding: '10px 12px' }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--ca5b4fc)', marginBottom: 3 }}>{title}</div>
                    <div style={{ fontSize: 12, color: 'var(--ccbd5e1)', lineHeight: 1.5 }}>{v}</div>
                  </div>
                  <button
                    onClick={() => {
                      if (k === 'greeting') { setC({ ...c, greeting: v }); save({ greeting: v }); }
                      else if (k === 'closing') { setC({ ...c, closing: v }); save({ closing: v }); }
                      else { const nv = c.aiInstruction ? `${c.aiInstruction}\n${v}` : v; setC({ ...c, aiInstruction: nv }); save({ aiInstruction: nv }); }
                      setSuggest((sg) => sg ? { ...sg, [k]: null } : sg);
                    }}
                    style={{ ...ui.primaryBtn, padding: '6px 14px', fontSize: 12, flexShrink: 0 }}>
                    {lang === 'vi' ? 'Dùng' : 'Use'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
        {proposed && (
          <div style={{ marginTop: 14, border: '1px solid var(--c334155)', borderRadius: 10, padding: 12 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ca5b4fc)', marginBottom: 8 }}>
              {lang === 'vi' ? `AI đề xuất ${proposed.length} mục — bỏ tick mục nào sai rồi bấm thêm:` : `AI proposes ${proposed.length} row(s) — untick anything wrong, then add:`}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 300, overflowY: 'auto' }}>
              {proposed.map((f, i) => (
                <label key={i} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 12, color: 'var(--ccbd5e1)', cursor: 'pointer' }}>
                  <input type="checkbox" checked={f.pick}
                    onChange={(e) => setProposed((ps) => ps ? ps.map((x, k) => k === i ? { ...x, pick: e.target.checked } : x) : ps)}
                    style={{ marginTop: 2 }} />
                  <span><b style={{ color: 'var(--ce2e8f0)' }}>{f.label}:</b> {f.value}</span>
                </label>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
              <button onClick={mergeProposed} disabled={!proposed.some((f) => f.pick)} style={{ ...ui.primaryBtn, opacity: proposed.some((f) => f.pick) ? 1 : 0.5 }}>
                {lang === 'vi' ? `➕ Thêm ${proposed.filter((f) => f.pick).length} mục vào Bot facts` : `➕ Add ${proposed.filter((f) => f.pick).length} row(s) to Bot facts`}
              </button>
              <button onClick={() => setProposed(null)} style={{ background: 'transparent', border: '1px solid var(--c334155)', color: 'var(--c94a3b8)', borderRadius: 8, padding: '8px 14px', fontSize: 13, cursor: 'pointer' }}>
                {lang === 'vi' ? 'Bỏ qua' : 'Discard'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Salon info — tick + fill so the bot answers common questions */}
      <div style={{ ...ui.card, marginBottom: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: infoOpen ? 6 : 0 }}>
          <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--ce2e8f0)' }}>
            {t('infoTitle')} <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--c64748b)' }}>· {facts.filter((f) => f.on && f.value.trim()).length}</span>
          </div>
          <button onClick={() => setInfoOpen((v) => !v)} style={{ ...ghost, fontSize: 12 }}>{infoOpen ? t('collapse') : t('expand')}</button>
        </div>
        {infoOpen && (
          <>
            <p style={{ color: 'var(--c94a3b8)', fontSize: 12, margin: '4px 0 10px', lineHeight: 1.5 }}>{t('infoHelp')}</p>
            <div style={{ background: 'var(--c0f172a)', border: '1px solid var(--line)', borderRadius: 8, padding: '8px 11px', marginBottom: 12, fontSize: 12 }}>
              <span style={{ color: 'var(--ink-good)', fontWeight: 600 }}>✓ {t('infoKnows')}</span> <span style={{ color: 'var(--c94a3b8)' }}>{t('infoKnowsList')}</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 360, overflowY: 'auto', paddingRight: facts.length > 6 ? 4 : 0 }}>
              {facts.map((f, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', background: f.on ? 'var(--c0f172a)' : 'transparent', border: '1px solid', borderColor: f.on ? 'var(--c334155)' : 'var(--c1e293b)', borderRadius: 8, padding: '8px 10px' }}>
                  <input type="checkbox" checked={f.on} onChange={(e) => setFact(i, { on: e.target.checked })} style={{ flexShrink: 0, width: 16, height: 16 }} />
                  {f.custom
                    ? <input value={f.label} placeholder={t('customLabelPh')} onChange={(e) => setFact(i, { label: e.target.value })} style={{ ...ui.input, width: 150, flexShrink: 0 }} />
                    : <span style={{ width: 150, flexShrink: 0, fontSize: 13, color: f.on ? 'var(--ce2e8f0)' : 'var(--c94a3b8)' }}>{factLabel(f.label)}</span>}
                  <input value={f.value} placeholder={factPh(f.label)} onChange={(e) => setFact(i, { value: e.target.value })} style={{ ...ui.input, flex: 1, minWidth: 160 }} />
                  {/* Dated facts: a grand-opening offer is only told to customers between these
                      days and vanishes from the bot on its own the morning after it ends. */}
                  <span style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, color: 'var(--c94a3b8)', flexShrink: 0 }} title={ind(lang === 'vi' ? 'Chỉ áp dụng trong khoảng ngày này (để trống = luôn áp dụng). Hết hạn là bot tự quên.' : 'Only told to customers between these days (blank = always). The bot forgets it on its own after the end date.')}>
                    <span>{lang === 'vi' ? 'Từ' : 'From'}</span>
                    <input type="date" value={f.from ?? ''} onChange={(e) => setFact(i, { from: e.target.value || null })} style={{ ...ui.input, width: 138, padding: '5px 6px', fontSize: 12 }} />
                    <span>{lang === 'vi' ? 'đến' : 'to'}</span>
                    <input type="date" value={f.until ?? ''} onChange={(e) => setFact(i, { until: e.target.value || null })} style={{ ...ui.input, width: 138, padding: '5px 6px', fontSize: 12 }} />
                    {f.until && f.until < new Date().toISOString().slice(0, 10) && <span style={{ color: 'var(--ink-warn)', fontWeight: 600 }}>{lang === 'vi' ? 'Hết hạn — bot không dùng nữa' : 'Expired — the bot no longer uses it'}</span>}
                  </span>
                  {f.custom && <button onClick={() => removeFact(i)} title="remove" style={{ ...ghost, padding: '6px 10px', color: 'var(--cfca5a5)', borderColor: 'var(--c7f1d1d)' }}>✕</button>}
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 14, flexWrap: 'wrap' }}>
              <button onClick={addFact} style={ghost}>{t('addItem')}</button>
              <button onClick={saveFacts} disabled={saving} style={ui.primaryBtn}>{t('saveInfo')}</button>
              {saved && <span style={{ color: 'var(--ink-good)', fontSize: 12 }}>{t('saved')}</span>}
            </div>
          </>
        )}
      </div>
        </>
      )}

      {/* ============ KHÁCH TIỀM NĂNG / LEADS ============ */}
      {/* Chat turns ("chia turn"): its own tab since rt199 — it was buried under
          "Cách trả lời" and owners could not find it. See components/ChatTurnsPanel. */}
      {tab === 'turns' && (
        <div style={{ ...ui.card }}>
          <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--ce2e8f0)', marginBottom: 4 }}>{L('Chia turn hội thoại cho nhân viên', 'Chat turns for the team')}</div>
          <p style={{ fontSize: 12, color: 'var(--c94a3b8)', margin: '0 0 12px', lineHeight: 1.5 }}>{L('Khách nhắn vào được giao cho một nhân viên đang trong ca, như bảng turn ở tiệm. Nhân viên bấm “Vào ca” trong Hộp thư để bắt đầu nhận khách.', 'Each new conversation goes to one team member on shift, like the walk-in turn list. Staff press “Vào ca” in the Inbox to start.')}</p>
          <ChatTurnsPanel token={token} vi={lang === 'vi'} />
        </div>
      )}

      {/* rt219: "xem thống kê và báo cáo hiệu quả làm việc của nhân viên ở đâu" — its own tab. */}
      {tab === 'team' && (
        <div style={{ ...ui.card }}>
          <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--ce2e8f0)', marginBottom: 4 }}>📊 {L('Hiệu quả làm việc của nhân viên', 'Team performance')}</div>
          <p style={{ fontSize: 12, color: 'var(--c94a3b8)', margin: '0 0 12px', lineHeight: 1.55 }}>{L('Mỗi người nhận bao nhiêu khách, trả lời nhanh cỡ nào, bao nhiêu khách để lại số và đặt lịch, và từng lần bỏ turn / không trả lời khách. Bấm tên khách để mở cuộc trò chuyện.', 'Turns, first-answer time, customers who left a number and booked, and every turn let go.')}</p>
          <LeadReport token={token} vi={lang === 'vi'} />
          <TeamStats token={token} vi={lang === 'vi'} />
        </div>
      )}

      {tab === 'leads' && (
        <>
      <div style={{ ...ui.card }}>
        <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--ce2e8f0)', marginBottom: 8 }}>📞 {L('Khách tiềm năng — để lại số điện thoại / email, chưa đặt', 'Prospects — left a phone or email, never booked')}</div>
        <ProspectsBoard token={token} vi={lang === 'vi'} />
      </div>
      {/* Sales-mode leads: the bot's handover list for the human team. */}
      {showLeads && <div style={{ ...ui.card, marginTop: 16 }}>
        <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--ce2e8f0)', marginBottom: 10 }}>🔥 {t('leadsTitle')} ({leads.length})</div>
        {leads.length === 0 ? (
          <p style={{ color: 'var(--c94a3b8)', fontSize: 14 }}>{t('noLeads')}</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead><tr>
                {['👤', '📞', '💅', '💬', ''].map((h, i) => <th key={i} style={{ textAlign: 'left', color: 'var(--c94a3b8)', fontSize: 11, padding: '6px 8px', borderBottom: '1px solid var(--c334155)' }}>{h}</th>)}
              </tr></thead>
              <tbody>
                {leads.map((l) => (
                  <tr key={l.id} style={{ borderBottom: '1px solid var(--c1f2937)' }}>
                    <td style={{ padding: '9px 8px', fontWeight: 600, color: 'var(--ce2e8f0)' }}>{l.name}{l.salonName ? <span style={{ display: 'block', fontSize: 11, fontWeight: 500, color: 'var(--c64748b)' }}>{l.salonName}{l.city ? ` · ${l.city}` : ''}</span> : null}</td>
                    <td style={{ padding: '9px 8px', whiteSpace: 'nowrap', color: 'var(--ccbd5e1)' }}>{l.phone}</td>
                    <td style={{ padding: '9px 8px', color: 'var(--c94a3b8)', maxWidth: 220 }}>{l.interest || '—'}{l.note ? <span style={{ display: 'block', fontSize: 11, color: 'var(--c64748b)' }}>{l.note}</span> : null}</td>
                    <td style={{ padding: '9px 8px', color: 'var(--c64748b)', fontSize: 12, whiteSpace: 'nowrap' }}>{fmtInTz(l.createdAt, { dateStyle: 'short' })}</td>
                    <td style={{ padding: '9px 8px' }}>
                      <select value={l.status}
                        onChange={async (e) => {
                          const status = e.target.value;
                          setLeads((ls) => ls.map((x) => x.id === l.id ? { ...x, status } : x));
                          try { await apiFetch(`/messenger/leads/${l.id}/status`, { method: 'POST', token, body: { status } }); } catch { /* next refresh corrects */ }
                        }}
                        style={{ ...ui.input, padding: '5px 8px', fontSize: 12, width: 120 }}>
                        <option value="NEW">{t('ldNew')}</option>
                        <option value="CONTACTED">{t('ldCtd')}</option>
                        <option value="QUOTED">{t('ldQuoted')}</option>
                        <option value="CLOSING">{t('ldClosing')}</option>
                        <option value="WON">{t('ldWon')}</option>
                        <option value="LOST">{t('ldLost')}</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>}
        </>
      )}

      {/* ============ NHẬT KÝ / LOG ============ */}
      {tab === 'log' && (
        c.connected ? (
        <>
      {/* Messenger activity — chronological in/out log (App Review evidence) */}
      <div style={{ ...ui.card, marginBottom: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 4 }}>
          <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--ce2e8f0)' }}>{t('activityTitle')}</div>
          <button onClick={silentRefresh} style={{ ...ghost, padding: '4px 10px', fontSize: 12 }}>{t('refreshActivity')}</button>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: 12, color: 'var(--ce2e8f0)', marginLeft: 'auto' }}>
            <input type="checkbox" checked={reviewMode} onChange={(e) => setReviewMode(e.target.checked)} />
            Meta Review Mode
          </label>
        </div>
        {(activityPage || wh?.pageName || c.pageName) && (
          <div style={{ color: 'var(--c94a3b8)', fontSize: 12, marginBottom: 10 }}>
            Page: <span style={{ color: 'var(--ce2e8f0)', fontWeight: 600 }}>{activityPage || wh?.pageName || c.pageName}</span>
          </div>
        )}
        {reviewMode && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', background: 'var(--c0f172a)', border: '1px solid var(--c334155)', borderRadius: 8, padding: '8px 12px', marginBottom: 10, fontSize: 12 }}>
            <span style={{ color: 'var(--c94a3b8)' }}>Review Test ID:</span>
            <code style={{ color: 'var(--ce2e8f0)', fontWeight: 600 }}>{reviewId || '—'}</code>
            <button onClick={genReviewId} style={{ ...ghost, padding: '4px 10px', fontSize: 12 }}>Generate new review ID</button>
            {reviewId && <button onClick={() => copy(reviewId, 'rid')} style={{ ...ghost, padding: '4px 10px', fontSize: 12 }}>{copied === 'rid' ? '✓' : 'Copy'}</button>}
            <button onClick={clearReview} style={{ ...ghost, padding: '4px 10px', fontSize: 12, color: 'var(--cfca5a5)', borderColor: 'var(--c7f1d1d)' }}>Clear review test data</button>
            <button onClick={clearAllConvos} style={{ ...ghost, padding: '4px 10px', fontSize: 12, color: 'var(--cfca5a5)', borderColor: 'var(--c7f1d1d)' }}>Clear ALL conversations</button>
            {reviewNotice && <span style={{ color: 'var(--ink-good)' }}>{reviewNotice}</span>}
          </div>
        )}
        {shownActivity.length === 0 ? (
          <p style={{ color: 'var(--c94a3b8)', fontSize: 14 }}>{reviewMode ? 'No review activity yet — send a message containing the Review Test ID.' : t('noActivity')}</p>
        ) : (
          <div style={{ overflowX: 'auto', maxHeight: 420, overflowY: 'auto', paddingRight: 4 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr style={{ color: 'var(--c94a3b8)', textAlign: 'left' }}>
                  <th style={thc}>{t('colTime')}</th><th style={thc}>Channel</th><th style={thc}>{t('colDirection')}</th><th style={thc}>{t('colUser')}</th><th style={thc}>{t('colMessage')}</th><th style={thc}>{t('colStatus')}</th>
                </tr>
              </thead>
              <tbody>
                {shownActivity.map((ev, i) => (
                  <tr key={i} style={{ borderTop: '1px solid var(--line)', background: (sentAtIso && ev.at === sentAtIso) || Date.now() - new Date(ev.at).getTime() < 30000 ? 'rgba(34,197,94,0.10)' : undefined }}>
                    <td style={{ ...tdc, whiteSpace: 'nowrap' }}>{fmtInTz(ev.at, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })}</td>
                    <td style={{ ...tdc, whiteSpace: 'nowrap' }}><ChannelBadge channel={ev.channel} /></td>
                    <td style={{ ...tdc, color: ev.direction === 'in' ? 'var(--ink-sky)' : '#a3e635', fontWeight: 600 }}>{ev.direction === 'in' ? t('dirIn') : t('dirOut')}</td>
                    <td style={{ ...tdc, fontFamily: 'monospace', color: 'var(--c94a3b8)' }}>{ev.user}</td>
                    <td style={{ ...tdc, maxWidth: 320 }}>{ev.text}</td>
                    <td style={{ ...tdc, color: ev.status === 'Failed' ? 'var(--cfca5a5)' : ev.status === 'Received' ? 'var(--ink-sky)' : '#a3e635', fontWeight: 600 }}>{ev.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Send a test message — a real user-initiated Send API call from the app UI */}
      <div style={{ ...ui.card, marginBottom: 16 }}>
        <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--ce2e8f0)', marginBottom: 6 }}>{t('sendTestTitle')}</div>
        <p style={{ color: 'var(--c94a3b8)', fontSize: 12, margin: '0 0 12px', lineHeight: 1.5 }}>{t('sendTestHint')}</p>
        {threads.length === 0 ? (
          <p style={{ color: 'var(--ink-warn)', fontSize: 13 }}>{t('noRecipient')}</p>
        ) : (
          <>
            <div style={{ fontSize: 12, color: 'var(--c94a3b8)', marginBottom: 10 }}>
              {t('sendingAs')}: <span style={{ color: 'var(--ce2e8f0)', fontWeight: 600 }}>{wh?.pageName || c.pageName || '—'}</span>
            </div>
            <label style={ui.label}>{t('recipient')}</label>
            <select value={sendTo} onChange={(e) => setSendTo(e.target.value)} style={{ ...ui.input, marginBottom: 4 }}>
              {threads.map((th) => (
                <option key={th.id} value={th.id}>
                  {(th.channel === 'instagram' ? 'Instagram · ' : 'Messenger · ') + (th.senderName || `${th.channel === 'instagram' ? 'IGSID' : 'PSID'} …${th.senderId.slice(-6)}`)}
                </option>
              ))}
            </select>
            {(() => {
              const cur = threads.find((x) => x.id === sendTo) || threads[0];
              if (!cur) return <div style={{ marginBottom: 10 }} />;
              const ig = cur.channel === 'instagram';
              return (
                <div style={{ fontSize: 12, color: 'var(--c94a3b8)', margin: '0 0 10px', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <ChannelBadge channel={cur.channel} />
                  <span>{lang === 'vi'
                    ? (ig ? 'Gửi qua Instagram Direct (Instagram-scoped ID)' : 'Gửi qua Facebook Messenger (page-scoped ID)')
                    : (ig ? 'Delivered via Instagram Direct (Instagram-scoped ID)' : 'Delivered via Facebook Messenger (page-scoped ID)')}</span>
                  {cur.lastText && <span style={{ opacity: 0.8 }}>· {cur.lastText.slice(0, 70)}</span>}
                </div>
              );
            })()}
            <label style={ui.label}>{t('messageLabel')}</label>
            <textarea value={sendMsg} onChange={(e) => setSendMsg(e.target.value)} rows={2} placeholder={t('sendMsgPh')} style={{ ...ui.input, resize: 'vertical', lineHeight: 1.5, marginBottom: 12 }} />
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <button onClick={sendTest} disabled={sending || !sendMsg.trim()} style={ui.primaryBtn}>{sending ? t('sendingMsg') : t('sendMessageBtn')}</button>
              {sendResult === 'ok' && <span style={{ color: 'var(--ink-good)', fontSize: 12 }}>{t('sentOk')}{sentAt ? ` · ${sentAt}` : ''}</span>}
              {sendResult && sendResult !== 'ok' && <span style={{ color: 'var(--cfca5a5)', fontSize: 12 }}>{sendResult}</span>}
            </div>
          </>
        )}
      </div>
        </>
        ) : (
          <p style={{ color: 'var(--c94a3b8)', fontSize: 14 }}>{L('Kết nối Facebook Page ở tab Kết nối trước — nhật ký gửi/nhận hiện ở đây.', 'Connect a Facebook Page in the Connections tab first — the send/receive log shows here.')}</p>
        )
      )}

      {/* ============ KẾT NỐI / CONNECTIONS ============ */}
      {tab === 'connect' && (
        <>
      {/* Connect */}
      <div style={{ ...ui.card, marginBottom: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
          <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--ce2e8f0)' }}>{t('connectTitle')}</div>
          <span style={{ fontSize: 12, fontWeight: 600, color: c.connected ? 'var(--ink-good)' : 'var(--ink-warn)' }}>
            ● {c.connected ? t('connected') : t('notConnected')}
          </span>
        </div>

        {/* One-click OAuth (preferred) */}
        {c.fbConfigured && (
          <div style={{ marginBottom: 4 }}>
            <p style={{ color: 'var(--c94a3b8)', fontSize: 13, margin: '0 0 12px', lineHeight: 1.5 }}>{t('oneClickHint')}</p>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <button onClick={connectFacebook} disabled={connecting} style={fbBtn}>
                <span style={{ fontSize: 16, fontWeight: 700 }}>f</span>
                {connecting ? t('connecting') : (c.connected ? (lang === 'vi' ? '＋ Thêm page / kết nối lại' : '＋ Add page / reconnect') : t('connectFb'))}
              </button>
              {c.connected && (
                <button onClick={disconnectFacebook} style={{ ...ghost, borderColor: 'var(--c7f1d1d)', color: 'var(--cfca5a5)', marginLeft: 'auto' }}>
                  {t('disconnectFb')}
                </button>
              )}
            </div>
            {/* The one switch a posting-only client needs. Two states, each
                saying what it means, because "Enable the bot" unticked read as
                "broken" — and a reconnect used to tick it back on unasked. */}
            {c.connected && (
              <div style={{ marginTop: 14, padding: '11px 13px', borderRadius: 10, border: `1px solid ${c.enabled ? 'rgba(34,197,94,.35)' : 'var(--c334155)'}`, background: c.enabled ? 'rgba(34,197,94,.06)' : 'var(--c0f172a)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <div style={{ flex: 1, minWidth: 220 }}>
                    <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--ce2e8f0)' }}>
                      🤖 {lang === 'vi' ? 'Trợ lý AI trả lời tin nhắn' : 'AI replies to messages'}:{' '}
                      <span style={{ color: c.enabled ? 'var(--ink-good)' : 'var(--ink-warn)' }}>{c.enabled ? (lang === 'vi' ? 'ĐANG BẬT' : 'ON') : (lang === 'vi' ? 'ĐANG TẮT' : 'OFF')}</span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.5, marginTop: 3 }}>
                      {c.enabled
                        ? (lang === 'vi' ? 'Bot đọc và trả lời khách trên Messenger/Instagram, đặt lịch, và đưa tin vào Hộp thư.' : 'The bot reads and answers customers on Messenger/Instagram, books, and files chats in the Inbox.')
                        : (lang === 'vi' ? 'Page/Instagram vẫn kết nối để lên lịch đăng bài. Lumio không đọc và không trả lời tin nhắn của khách.' : 'Page/Instagram stay connected for scheduling posts. Lumio neither reads nor answers customer messages.')}
                    </div>
                  </div>
                  <button
                    onClick={() => save({ enabled: !c.enabled })}
                    disabled={saving}
                    style={{ ...ui.primaryBtn, background: c.enabled ? 'var(--c334155)' : '#22c55e', color: c.enabled ? 'var(--ce2e8f0)' : '#052e16', whiteSpace: 'nowrap' }}
                  >
                    {c.enabled ? (lang === 'vi' ? 'Tắt trợ lý AI' : 'Turn the AI off') : (lang === 'vi' ? 'Bật trợ lý AI' : 'Turn the AI on')}
                  </button>
                </div>
              </div>
            )}
            <button onClick={() => setShowManual((v) => !v)} style={{ ...ghost, marginTop: 14, fontSize: 12 }}>
              {showManual ? '▾ ' : '▸ '}{t('advanced')}
            </button>
          </div>
        )}

        {/* Manual entry — always shown if FB app not configured, else collapsible */}
        {(!c.fbConfigured || showManual) && (
          <div style={{ marginTop: c.fbConfigured ? 12 : 0, paddingTop: c.fbConfigured ? 12 : 0, borderTop: c.fbConfigured ? '1px solid var(--c334155)' : 'none' }}>
            {c.fbConfigured && <p style={{ color: 'var(--c64748b)', fontSize: 12, margin: '0 0 12px' }}>{t('advancedHint')}</p>}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))', gap: 12 }}>
              <div>
                <label style={ui.label}>{t('pageId')}</label>
                <input value={c.pageId} placeholder={t('pageIdPh')} onChange={(e) => setC({ ...c, pageId: e.target.value })} style={ui.input} />
              </div>
              <div>
                <label style={ui.label}>{t('igId')}</label>
                <input value={c.igId} placeholder={t('igIdPh')} onChange={(e) => setC({ ...c, igId: e.target.value })} style={ui.input} />
              </div>
              <div>
                <label style={ui.label}>{t('pageToken')}</label>
                <input value={pageToken} placeholder={c.connected ? '••••••••' : t('pageTokenPh')} onChange={(e) => setPageToken(e.target.value)} style={ui.input} />
              </div>
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12, cursor: 'pointer', fontSize: 14, color: 'var(--ce2e8f0)' }}>
              <input type="checkbox" checked={c.enabled} onChange={(e) => setC({ ...c, enabled: e.target.checked })} />
              {t('enable')}
            </label>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 14 }}>
              <button onClick={() => save({ pageToken: pageToken || undefined })} disabled={saving} style={ui.primaryBtn}>{t('save')}</button>
              {saved && <span style={{ color: 'var(--ink-good)', fontSize: 12 }}>{t('saved')}</span>}
            </div>
          </div>
        )}
        <p style={{ color: 'var(--c64748b)', fontSize: 12, margin: '12px 0 0' }}>{t('pendingNote')}</p>
      </div>

      {/* The bot's third mouth. Drawn right under the Facebook block, where a
          person looking for "kết nối Zalo AI" actually looks; the component
          itself stays silent for a salon outside Vietnam. */}
      <ZaloOaPanel token={token} />
      <WebChatPanel token={token} />

      {/* Connection details + live webhook subscription status (App Review evidence).
          Facebook's checks, for a Facebook Page. A Zalo-only connection borrows
          the row (pageId "zalo:…") and every check here fails on it — "Page
          chưa subscribe app" for an OA is noise that reads as a fault. */}
      {c.connected && !String(c.pageId || '').startsWith('zalo:') && (
        <div style={{ ...ui.card, marginBottom: 16 }}>
          <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--ce2e8f0)', marginBottom: 12 }}>{t('connDetailsTitle')}</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))', gap: 12 }}>
            <Field label={t('pageName')} value={wh?.pageName || c.pageName || '—'} />
            <Field label={t('pageIdLabel')} value={wh?.pageId || c.pageId || '—'} mono />
            <Field label={t('connStatus')} value={t('connected')} good />
            <Field
              label={t('webhookSub')}
              value={wh?.subscribed ? t('statusActive') : (!wh || whFail || whBusy) ? t('statusChecking') : t('statusInactive')}
              good={!!wh?.subscribed}
              warn={!!wh && !whFail && !whBusy && !wh.subscribed}
            />
          </div>
          {(() => {
            // Instagram identity, read with instagram_basic. Showing the handle
            // (not just a numeric id) is what proves the permission is used.
            const igPage = (c.pages || []).find((p) => p.igId);
            const igId = igPage?.igId || c.igId || '';
            if (!igId) return null;
            return (
              <div style={{ marginTop: 12, background: 'var(--c0f172a)', border: '1px solid #831843', borderRadius: 8, padding: '10px 12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
                  <ChannelBadge channel="instagram" />
                  <span style={{ color: 'var(--c94a3b8)', fontSize: 12 }}>
                    {lang === 'vi' ? 'Tài khoản Instagram đã kết nối' : 'Connected Instagram account'}
                  </span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(180px, 100%), 1fr))', gap: 10 }}>
                  <Field label="Instagram" value={igPage?.igUsername ? `@${igPage.igUsername}` : (lang === 'vi' ? '(đang lấy tên tài khoản…)' : '(fetching handle…)')} />
                  <Field label="IG ID" value={igId} mono />
                  <Field label={t('connStatus')} value={t('connected')} good />
                </div>
                <div style={{ color: 'var(--c64748b)', fontSize: 12, marginTop: 6 }}>
                  {lang === 'vi'
                    ? 'Bot trả lời tin nhắn Instagram Direct bằng chính bộ não này — cùng dịch vụ, giá và cơ chế nhường quyền cho nhân viên.'
                    : 'The assistant answers Instagram Direct with this same brain — same services, prices and staff hand-over rules.'}
                </div>
              </div>
            );
          })()}
          <div style={{ marginTop: 12, background: 'var(--c0f172a)', border: '1px solid var(--line)', borderRadius: 8, padding: '10px 12px', fontSize: 12 }}>
            <div style={{ color: 'var(--c94a3b8)', marginBottom: 4 }}>{t('subscribedEvents')}</div>
            <div style={{ color: 'var(--ce2e8f0)', fontFamily: 'monospace' }}>
              {(wh?.fields && wh.fields.length ? wh.fields : ['messages', 'messaging_postbacks', 'message_reactions']).map((f) => `\u2713 ${f}`).join('   ')}
            </div>
            {wh?.verifiedAt && <div style={{ color: 'var(--c64748b)', marginTop: 6 }}>{t('lastVerified')}: {fmtInTz(wh.verifiedAt, { dateStyle: 'short', timeStyle: 'short' })}</div>}
            {wh && 'lastEvent' in wh && (() => {
              // A quiet Page right after a deploy is not a broken Page: the
              // warning only speaks once the server has been up half an hour.
              const upMin = wh.serverStartedAt ? (Date.now() - new Date(wh.serverStartedAt).getTime()) / 60000 : 999;
              const quietIsNormal = !wh.lastEvent && upMin < 30;
              // Another API process received it: the Page IS delivering.
              const elsewhere = !wh.lastEvent && wh.lastEventAny && Date.now() - Date.parse(wh.lastEventAny.at) < 6 * 3600_000 ? wh.lastEventAny : null;
              return (
              <div style={{ marginTop: 6, color: wh.lastEvent || elsewhere || quietIsNormal ? 'var(--ce2e8f0)' : 'var(--ink-warn)' }}>
                {elsewhere ? (lang === 'vi'
                  ? `✓ Sự kiện gần nhất từ Facebook: ${fmtInTz(elsewhere.at, { dateStyle: 'short', timeStyle: 'short' })} (máy chủ khác của Lumio nhận) · kênh "${elsewhere.lane}"`
                  : `✓ Last event from Facebook: ${fmtInTz(elsewhere.at, { dateStyle: 'short', timeStyle: 'short' })} (received by another Lumio server) · lane "${elsewhere.lane}"`)
                : wh.lastEvent
                  ? (lang === 'vi'
                    ? `✓ Sự kiện gần nhất từ Facebook: ${fmtInTz(wh.lastEvent.at, { dateStyle: 'short', timeStyle: 'short' })} · ${wh.lastEvent.count} sự kiện từ lúc máy chủ chạy · kênh "${wh.lastEvent.lane}"${wh.lastEvent.lane === 'standby' ? ' (app khác đang giữ hội thoại — Lumio tự giành lại)' : ''}${wh.lastEvent.preview ? ` · "${wh.lastEvent.preview}"` : ''}`
                    : `✓ Last event from Facebook: ${fmtInTz(wh.lastEvent.at, { dateStyle: 'short', timeStyle: 'short' })} · ${wh.lastEvent.count} since the server started · lane "${wh.lastEvent.lane}"${wh.lastEvent.lane === 'standby' ? ' (another app holds the thread — Lumio takes it back)' : ''}${wh.lastEvent.preview ? ` · "${wh.lastEvent.preview}"` : ''}`)
                  : quietIsNormal
                    ? (lang === 'vi'
                      ? `Máy chủ vừa khởi động lại ${Math.max(1, Math.round(upMin))} phút trước; chưa có tin mới nào cho Page này từ đó — bình thường. Hội thoại đã lưu vẫn ở trong Inbox.`
                      : `The server restarted ${Math.max(1, Math.round(upMin))} min ago; no new message for this Page since — normal. Stored conversations are in the Inbox.`)
                    : (lang === 'vi'
                      ? '⚠ Hơn 30 phút không có sự kiện nào từ Facebook cho Page này. Nhắn thử vào Page từ một tài khoản khác rồi tải lại trang; nếu vẫn không có, Facebook chưa gửi gì tới Lumio (kiểm tra Meta Business Agent / app khác đang giữ Page). Trong lúc đó đối chiếu mỗi phút vẫn đưa tin vào Inbox.'
                      : '⚠ No event from Facebook for this Page in over 30 minutes. Message the Page from another account and reload; if still nothing, Facebook is not delivering to Lumio (check Meta Business Agent / another app holding the Page). Meanwhile the minute-by-minute reconcile still brings messages into the Inbox.')}
                {typeof wh.threads === 'number' && <span style={{ color: 'var(--c64748b)' }}> · {lang === 'vi' ? `${wh.threads} hội thoại đã lưu` : `${wh.threads} conversations stored`}</span>}
              </div>
              );
            })()}
            {wh && (
              <div style={{ marginTop: 6, display: 'grid', gap: 4 }}>
                {wh.callbackMatches === false && <div style={{ color: 'var(--ink-bad)' }}>{lang === 'vi' ? `⛔ Meta đang gửi webhook của app này tới ${wh.callbackUrl} — KHÔNG phải máy chủ này. Mọi Page nối trên máy chủ này đều không nhận được tin. Sửa Callback URL trong Meta App Dashboard → Webhooks → Page, hoặc nối Page trên đúng máy chủ.` : `⛔ Meta delivers this app's webhooks to ${wh.callbackUrl} — NOT this server. No Page connected on this server can receive messages. Fix the Callback URL in Meta App Dashboard → Webhooks → Page, or connect the Page on the right server.`}</div>}
                {wh.subscribeError && <div style={{ color: 'var(--ink-bad)' }}>{lang === 'vi' ? `⛔ Meta từ chối đăng ký webhook cho Page này: ${wh.subscribeError}` : `⛔ Meta refused to subscribe this Page: ${wh.subscribeError}`}</div>}
                {wh.subscribed === false && !wh.subscribeError && <div style={{ color: 'var(--ink-bad)' }}>{lang === 'vi' ? '⛔ Page chưa đăng ký với app Lumio (một app khác đang đăng ký). Bấm Reconnect bằng tài khoản admin của Page.' : '⛔ The Page is not subscribed to the Lumio app (another app is). Reconnect with a Page admin account.'}</div>}
                {!!wh.otherApps?.length && <div style={{ color: 'var(--c94a3b8)' }}>{lang === 'vi' ? `App khác cũng đang nhận tin của Page này: ${wh.otherApps.join(', ')}` : `Other apps also subscribed to this Page: ${wh.otherApps.join(', ')}`}</div>}
                {wh.rejected && <div style={{ color: 'var(--ink-warn)' }}>{lang === 'vi' ? `⚠ ${wh.rejected.count} sự kiện tới máy chủ này bị từ chối vì chữ ký không khớp (gửi từ app khác, FB_APP_SECRET khác) — gần nhất ${fmtInTz(wh.rejected.at, { dateStyle: 'short', timeStyle: 'short' })}.` : `⚠ ${wh.rejected.count} events reached this server but were rejected (signature from a different app / FB_APP_SECRET) — last ${fmtInTz(wh.rejected.at, { dateStyle: 'short', timeStyle: 'short' })}.`}</div>}
                {wh.unrouted && <div style={{ color: 'var(--ink-warn)' }}>{lang === 'vi' ? `⚠ ${wh.unrouted.count} sự kiện của Page này tới máy chủ nhưng không có dòng Page để định tuyến (Page đã bị tách / nối ở tiệm khác).` : `⚠ ${wh.unrouted.count} events for this Page reached the server but no Page row routed them (detached / connected under another salon).`}</div>}
              </div>
            )}
            <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <button type="button" disabled={convImporting} onClick={async () => {
                setConvImporting(true); setConvImportMsg(null);
                try {
                  const r = await apiFetch<{ imported: number; updated: number; skipped: number; errors: string[] }>('/messenger/import-conversations', { method: 'POST', token, body: { limit: 50 } });
                  setConvImportMsg((lang === 'vi'
                    ? `Đã nhập ${r.imported} hội thoại mới, cập nhật ${r.updated}${r.skipped ? `, bỏ qua ${r.skipped}` : ''}.`
                    : `Imported ${r.imported} new conversations, updated ${r.updated}${r.skipped ? `, skipped ${r.skipped}` : ''}.`) + (r.errors.length ? ` ${r.errors.join(' · ')}` : ''));
                } catch (e) { setConvImportMsg(e instanceof Error ? e.message : 'Import failed'); }
                finally { setConvImporting(false); }
              }} style={{ ...ui.input, width: 'auto', cursor: 'pointer', padding: '6px 12px' }}>
                {convImporting ? (lang === 'vi' ? 'Đang nhập…' : 'Importing…') : (lang === 'vi' ? '⤓ Nhập hội thoại gần đây từ Page vào Inbox' : '⤓ Import the Page’s recent conversations into the Inbox')}
              </button>
              <span style={{ color: 'var(--c64748b)', fontSize: 12 }}>{lang === 'vi' ? 'Tin nhắn về theo thời gian thực qua webhook; ngoài ra hệ thống tự đối chiếu với Page mỗi phút và ngay khi nối Page, nên tin nào webhook bỏ sót cũng vào Inbox trong vòng 1 phút và được bot trả lời (khi bot bật). Nút này chỉ để đối chiếu ngay.' : 'Messages arrive in real time through the webhook; the system also reconciles with the Page every minute and right after connecting, so anything the webhook drops reaches the Inbox within a minute and is answered by the bot (when on). This button reconciles now.'}</span>
            </div>
            {convImportMsg && <div style={{ marginTop: 6, color: /failed|error|code/i.test(convImportMsg) ? 'var(--ink-warn)' : 'var(--ink-good)' }}>{convImportMsg}</div>}
            {typeof wh?.echoOk === 'boolean' && (
              <div style={{ color: wh.echoOk ? '#34d399' : 'var(--ink-warn)', marginTop: 6 }}>
                {wh.echoOk
                  ? (lang === 'vi' ? '\u2713 Nh\u1eadn di\u1ec7n tin nh\u00e2n vi\u00ean (message_echoes): ho\u1ea1t \u0111\u1ed9ng \u2014 bot t\u1ef1 nh\u01b0\u1eddng khi ng\u01b0\u1eddi th\u1eadt tr\u1ea3 l\u1eddi' : '\u2713 Staff-reply detection (message_echoes): active \u2014 the bot yields when a human answers')
                  : (lang === 'vi' ? '\u26a0 Nh\u1eadn di\u1ec7n tin nh\u00e2n vi\u00ean (message_echoes): CH\u01afA b\u1eadt \u2014 h\u1ec7 th\u1ed1ng \u0111ang t\u1ef1 s\u1eeda, b\u1ea5m l\u00e0m m\u1edbi trang sau 1 ph\u00fat; n\u1ebfu v\u1eabn c\u1ea3nh b\u00e1o, ki\u1ec3m tra Meta App \u2192 Messenger \u2192 Webhooks' : '\u26a0 Staff-reply detection (message_echoes): NOT enabled \u2014 auto-repair is running, refresh in a minute; if it persists check Meta App \u2192 Messenger \u2192 Webhooks')}
              </div>
            )}
          </div>
          {whBusy && !wh?.subscribed
            ? <p style={{ color: 'var(--c64748b)', fontSize: 12, margin: '8px 0 0' }}>{t('whPolling')}</p>
            : (!wh || (whFail && !wh.subscribed))
              ? <p style={{ color: 'var(--c64748b)', fontSize: 12, margin: '8px 0 0' }}>{t('whUnknown')}</p>
              : !wh.subscribed && <p style={{ color: 'var(--ink-warn)', fontSize: 12, margin: '8px 0 0' }}>{t('notSubscribed')}</p>}
          {(c.pages?.length ?? 0) > 0 && (
            <div style={{ marginTop: 14 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--c94a3b8)', marginBottom: 8 }}>
                {lang === 'vi' ? `Các page đang dùng chung bot này (${c.pages.length})` : `Pages sharing this bot (${c.pages.length})`}
              </div>
              {c.pages.length > 3 && (
                <div style={{ fontSize: 12, color: 'var(--ink-warn)', marginBottom: 8, lineHeight: 1.5 }}>
                  ⚠ {lang === 'vi'
                    ? `Tiệm này đang giữ ${c.pages.length} page — thường là cả danh sách page của tài khoản agency bị gắn nhầm vào một tiệm. Bot sẽ trả lời và bài sẽ đăng lên TẤT CẢ các page này. Bấm "Chỉ giữ page này" ở đúng page của tiệm để dọn một lần.`
                    : `This salon holds ${c.pages.length} pages — usually an agency account's whole page list bound to one salon by mistake. The bot answers and posts go to ALL of them. Press "Keep only this" on the salon's own page to clean up in one go.`}
                </div>
              )}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {c.pages.map((pg) => (
                  <div key={pg.pageId} style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'var(--c0f172a)', border: '1px solid var(--line)', borderRadius: 8, padding: '8px 12px' }}>
                    <span style={{ width: 8, height: 8, borderRadius: '50%', background: pg.enabled ? '#22c55e' : 'var(--c64748b)', flexShrink: 0 }} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ce2e8f0)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{pg.pageName || pg.pageId}</div>
                      <div style={{ fontSize: 11, color: 'var(--c64748b)', fontFamily: 'monospace' }}>
                        {pg.pageId}{pg.igId ? ` · IG ${pg.igUsername ? '@' + pg.igUsername + ' ' : ''}${pg.igId}` : ''}
                      </div>
                    </div>
                    {canPickMode && (c.pages?.length ?? 0) > 1 && (
                      <button onClick={() => keepOnlyPage(pg.pageId, pg.pageName || pg.pageId)}
                        title={lang === 'vi' ? 'Giữ page này, ngắt tất cả page còn lại' : 'Keep this page, detach every other'}
                        style={{ background: 'transparent', border: '1px solid var(--c334155)', color: 'var(--c94a3b8)', borderRadius: 7, padding: '4px 10px', fontSize: 12, cursor: 'pointer', whiteSpace: 'nowrap' }}>
                        {lang === 'vi' ? 'Chỉ giữ page này' : 'Keep only this'}
                      </button>
                    )}
                    <button onClick={() => disconnectPage(pg.pageId)}
                      style={{ background: 'transparent', border: '1px solid var(--c7f1d1d)', color: 'var(--cf87171)', borderRadius: 7, padding: '4px 10px', fontSize: 12, cursor: 'pointer', whiteSpace: 'nowrap' }}>
                      {lang === 'vi' ? 'Ngắt page' : 'Detach'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Webhook manual setup — advanced. The app auto-subscribes the Page on connect. */}
      <div style={{ ...ui.card, marginBottom: 16 }}>
        <button onClick={() => setShowWebhook((v) => !v)} style={{ ...ghost, fontSize: 12 }}>
          {showWebhook ? '▾ ' : '▸ '}{t('webhookAdvancedTitle')}
        </button>
        {showWebhook && (
          <div style={{ marginTop: 12 }}>
            <p style={{ color: 'var(--c94a3b8)', fontSize: 12, margin: '0 0 10px', lineHeight: 1.5 }}>{t('webhookAutoNote')}</p>
            {([['webhookUrl', c.webhookUrl], ['verifyToken', c.verifyToken]] as const).map(([k, val]) => (
              <div key={k} style={{ marginBottom: 8 }}>
                <label style={ui.label}>{t(k)}</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input readOnly value={val} style={{ ...ui.input, fontFamily: 'monospace', fontSize: 12 }} />
                  <button onClick={() => copy(val, k)} style={{ ...ghost, whiteSpace: 'nowrap' }}>{copied === k ? t('copied') : t('copy')}</button>
                </div>
              </div>
            ))}
            <p style={{ color: 'var(--c64748b)', fontSize: 12, margin: '8px 0 0', lineHeight: 1.5 }}>{t('webhookHint')}</p>
          </div>
        )}
      </div>
        </>
      )}
    </section>
  );
}

const thc: React.CSSProperties = { padding: '6px 10px', fontWeight: 600, position: 'sticky', top: 0, background: 'var(--c1e293b)', zIndex: 1 };
const tdc: React.CSSProperties = { padding: '6px 10px', color: 'var(--ccbd5e1)', verticalAlign: 'top' };

function Field({ label, value, mono, good, warn }: { label: string; value: string; mono?: boolean; good?: boolean; warn?: boolean }) {
  return (
    <div>
      <div style={{ color: 'var(--c94a3b8)', fontSize: 12, marginBottom: 3 }}>{label}</div>
      <div style={{ color: good ? 'var(--ink-good)' : warn ? 'var(--ink-warn)' : 'var(--ce2e8f0)', fontSize: 14, fontWeight: 600, fontFamily: mono ? 'monospace' : 'inherit', wordBreak: 'break-all' }}>{value}</div>
    </div>
  );
}

const ghost: React.CSSProperties = {
  padding: '8px 12px', borderRadius: 8, border: '1px solid var(--c475569)', background: 'transparent', color: 'var(--ccbd5e1)', fontSize: 12, cursor: 'pointer',
};

const fbBtn: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 10, padding: '12px 20px', borderRadius: 10,
  border: 'none', background: '#1877F2', color: '#fff', fontSize: 15, fontWeight: 600, cursor: 'pointer',
};

// ---- the status strip and the tabs ------------------------------------------

type TabKey = 'overview' | 'reply' | 'turns' | 'team' | 'know' | 'leads' | 'log' | 'connect';
const TAB_KEYS: TabKey[] = ['overview', 'reply', 'turns', 'team', 'know', 'leads', 'log', 'connect'];
type Tone = 'ok' | 'warn' | 'bad' | 'idle';

function toneStyle(tone: Tone): React.CSSProperties {
  if (tone === 'ok') return { background: 'rgba(34,197,94,.14)', color: 'var(--ink-good)' };
  if (tone === 'warn') return { background: 'var(--wash-amber-3)', color: 'var(--ink-warn)' };
  if (tone === 'bad') return { background: 'var(--wash-red)', color: 'var(--ink-bad)' };
  return { background: 'var(--c1e293b)', color: 'var(--c94a3b8)' };
}

interface TileProps { key: string; mark: string; tint: string; name: string; account: string; tone: Tone; state: string; action: string; onAction: () => void; /** Why it is not working, in plain words. */ why?: string | null }

/** One channel: who it is, whether it works, and the one thing to do about it. */
function StatusTile({ mark, tint, name, account, tone, state, action, onAction, why }: Omit<TileProps, 'key'>) {
  return (
    <div style={{ padding: '13px 15px', display: 'flex', flexDirection: 'column', gap: 7, minWidth: 0, borderRight: '1px solid var(--line)', borderBottom: '1px solid var(--line)', marginRight: -1, marginBottom: -1 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span aria-hidden style={{ width: 28, height: 28, borderRadius: 8, background: tint, color: '#ffffff', fontSize: 12, fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{mark}</span>
        <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--ce2e8f0)' }}>{name}</span>
      </div>
      <span style={{ fontSize: 13, color: 'var(--ccbd5e1)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{account}</span>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, height: 24, padding: '0 9px', borderRadius: 999, fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap', ...toneStyle(tone) }}>
          <span aria-hidden style={{ width: 7, height: 7, borderRadius: '50%', background: 'currentColor' }} />{state}
        </span>
        <button type="button" onClick={onAction} style={{ border: 0, background: 'transparent', padding: 0, fontFamily: 'inherit', fontSize: 13, fontWeight: 600, color: 'var(--ink-link)', cursor: 'pointer', whiteSpace: 'nowrap' }}>{action}</button>
      </div>
      {why && <span style={{ fontSize: 12, color: 'var(--ink-warn)', lineHeight: 1.45 }}>{why}</span>}
    </div>
  );
}
