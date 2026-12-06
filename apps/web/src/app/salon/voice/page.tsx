'use client';

// Salon-admin page for the AI voice hotline. The salon keeps its OWN public
// number and forwards it (on no-answer/busy) to the assigned Lumio number, which
// the AI answers, books, and confirms by text.

import { useCallback, useEffect, useState, CSSProperties } from 'react';
import { fmtInTz } from '../../../lib/datetime';
import { SalonShell } from '../../../components/SalonShell';
import { useAuth } from '../../../lib/auth';
import { apiFetch } from '../../../lib/api';
import { ui } from '../../../lib/ui';
import { usePaged, Pager } from '../../../components/ListFilter';
import { useLang } from '../../../lib/i18n';
import { TeachAiPanel, canTeachAi } from '../../../components/TeachAiPanel';
import { VoicePicker, type VoiceOpt } from '../../../components/VoicePicker';
import { uiLocale } from '../../../lib/datetime';

interface CustomHour { day: number; enabled: boolean; start: string; end: string }
interface VConf {
  provisioned: boolean; lumioNumber: string; enabled: boolean; greeting: string;
  language: string; aiInstruction: string; aiEnabled: boolean; webhookUrl: string; calls: number;
  // Call routing
  mode: string; forwardNumbers: string; ringSeconds: number;
  // The receptionist's phone the assistant transfers a caller to mid-call.
  transferNumber: string;
  schedule: string; customHours: CustomHour[] | null;
  noAnswerAction: string; awayMessage: string; voicemailSms: string;
  /** Chosen voices, one per language, comma-separated ('' = defaults); the list to choose from. */
  voice?: string; voices?: VoiceOpt[];
}
interface VCall {
  id: string; fromNumber: string | null; outcome: string; appointmentId: string | null;
  durationSec: number | null; createdAt: string;
  /** rt310: 3 lines for the owner (who/what, result, to do). */
  summary?: string | null;
}
interface VUsage {
  periodStart: string; aiCalls: number; aiMinutes: number; smsSent: number;
  includedMinutes: number; includedSms: number;
  overageMinutes: number; overageSms: number; overageCents: number; hardCap: boolean;
}

type Lang = 'vi' | 'en';
const SUPPORT_EMAIL = 'lumioagency.com@gmail.com';

const DICT: Record<string, { vi: string; en: string }> = {
  title: { vi: 'Tổng đài AI — Trả lời & đặt lịch qua điện thoại', en: 'AI Hotline — phone answering & booking' },
  subtitle: {
    vi: 'Giữ nguyên số của tiệm. Khi không ai bắt máy, cuộc gọi được chuyển sang trợ lý AI để trả lời và đặt lịch, rồi nhắn tin xác nhận cho khách.',
    en: 'Keep your own number. When no one picks up, calls forward to the AI assistant, which answers, books, and texts a confirmation.',
  },
  loading: { vi: 'Đang tải…', en: 'Loading…' },
  statusTitle: { vi: 'Số tổng đài AI của bạn', en: 'Your AI hotline number' },
  notProvisioned: {
    vi: 'Chưa được cấp số tổng đài. Liên hệ Lumio để kích hoạt tính năng này cho tiệm của bạn.',
    en: 'No hotline number assigned yet. Contact Lumio to activate this feature for your salon.',
  },
  contact: { vi: 'Liên hệ Lumio', en: 'Contact Lumio' },
  copy: { vi: 'Sao chép', en: 'Copy' },
  copied: { vi: 'Đã chép ✓', en: 'Copied ✓' },
  enable: { vi: 'Bật tổng đài AI', en: 'Enable AI hotline' },
  enabledOn: { vi: 'Đang bật', en: 'On' },
  enabledOff: { vi: 'Đang tắt', en: 'Off' },
  routeTitle: { vi: 'Khi có khách gọi tới — cài đặt chi tiết', en: 'When a customer calls — call handling' },
  routeIntro: {
    vi: 'Chọn cách hệ thống xử lý mỗi cuộc gọi. Tất cả các lựa chọn dưới đây do Lumio điều khiển nên chạy đúng như anh chị cài.',
    en: 'Choose how every call is handled. Everything below runs on Lumio’s side, so it behaves exactly as you set it.',
  },
  modeAi: { vi: 'AI trả lời ngay', en: 'The assistant answers right away' },
  modeAiHint: {
    vi: 'AI nghe máy ngay khi cuộc gọi tới Lumio. Dùng cùng chuyển hướng ở nhà mạng (bảng bên dưới): chuyển TẤT CẢ → AI bắt máy liền; chuyển khi KHÔNG trả lời → máy tiệm đổ chuông trước, số hồi do nhà mạng quyết định.',
    en: 'The assistant picks up as soon as a call reaches Lumio. Use it with carrier forwarding (table below): forward ALL → the assistant answers at once; forward on NO answer → your phone rings first and the carrier decides how long.',
  },
  modeRing: { vi: 'Đổ chuông cho tiệm trước — không ai bắt máy thì AI mới nghe', en: 'Ring your phones first — the assistant only takes over if nobody picks up' },
  modeRingHint: {
    vi: 'Lumio gọi vào điện thoại của anh chị trước. Hết số giây bên dưới mà không ai bắt — hoặc máy bận, hoặc bấm từ chối — thì AI mới trả lời. Số giây do Lumio đếm. Lưu ý: đổ chuông vào điện thoại di động thì chọn tối đa 3–4 hồi, nếu không hộp thư thoại của điện thoại sẽ bắt máy trước AI.',
    en: 'Lumio rings your phones first. If nobody answers within the time below — or the line is busy or declined — the assistant takes over. Lumio counts the time. Note: when ringing a mobile, pick 3–4 rings at most, or that phone’s voicemail answers before the assistant.',
  },
  modeFwd: { vi: 'Chỉ chuyển cho người — không dùng AI', en: 'Ring people only — never use the assistant' },
  modeFwdHint: {
    vi: 'Không ai bắt máy thì chuyển sang hộp thư thoại hoặc lời nhắn.',
    en: 'If nobody answers, fall through to voicemail or an announcement.',
  },
  numbersLabel: { vi: 'Số điện thoại đổ chuông (cách nhau bằng dấu phẩy, tối đa 5 số)', en: 'Phone numbers to ring (comma-separated, up to 5)' },
  numbersHint: {
    vi: 'Nhập số đầy đủ có mã nước, ví dụ +1 408 555 0123. Lưu ý: số này KHÔNG được cài chuyển hướng về Lumio (vd. chính số tiệm khi đã chuyển tất cả) — nếu không cuộc gọi sẽ chạy vòng tròn. Nên dùng số di động của chủ/quản lý.',
    en: 'Use the full number, e.g. +1 403 555 0123. Important: these numbers must NOT forward back to Lumio, or the call will loop. A mobile number is safest.',
  },
  ringsLabel: { vi: 'Đổ chuông bao lâu trước khi AI bắt máy', en: 'How long to ring before the assistant answers' },
  transferTitle: { vi: 'Chuyển máy cho lễ tân khi khách cần', en: 'Transfer to your front desk when a caller needs it' },
  transferIntro: {
    vi: 'Khi khách muốn gặp nhân viên — hoặc hỏi điều AI không trả lời được và khách đồng ý — AI nói "Dạ em chuyển máy cho nhân viên ngay" rồi nối máy sang số này. Khách vẫn ở trên đường dây. Không ai nghe thì AI quay lại xin lỗi, nhận lời nhắn và nhắn SMS báo tiệm gọi lại.',
    en: 'When a caller asks for a person — or asks something the assistant cannot answer and agrees to be connected — the assistant says "I\'ll connect you now" and puts the call through to this phone. The caller stays on the line. If nobody answers, the assistant comes back, takes a message and texts the salon to call back.',
  },
  transferLabel: { vi: 'Số điện thoại lễ tân đang cầm', en: 'The phone your front desk is holding' },
  transferHint: {
    vi: 'Nhập số đầy đủ có mã nước, ví dụ +1 408 555 0123 — nên là số DI ĐỘNG của lễ tân. Để trống thì AI dùng các số đổ chuông ở trên; nếu cũng không có số nào, AI không chuyển máy mà nhận lời nhắn và hẹn tiệm gọi lại. Không nhập chính số tiệm nếu số tiệm đang chuyển tất cả về Lumio (sẽ chạy vòng tròn).',
    en: 'Full number with country code, e.g. +1 408 555 0123 — ideally the front desk’s MOBILE. Leave empty to use the ring numbers above; with no number at all, the assistant takes a message and promises a call-back instead of transferring. Never the salon number itself if it forwards all calls to Lumio (it would loop).',
  },
  transferRings: { vi: 'Đổ chuông bao lâu khi chuyển máy', en: 'How long to ring when transferring' },
  rings: { vi: 'hồi chuông', en: 'rings' },
  seconds: { vi: 'giây', en: 'sec' },
  schedLabel: { vi: 'AI trực điện thoại vào lúc nào', en: 'When may the assistant answer' },
  schedAlways: { vi: 'Mọi lúc (24/7)', en: 'Any time (24/7)' },
  schedAfter: { vi: 'Chỉ ngoài giờ mở cửa (tối, ngày nghỉ, ngày lễ)', en: 'Only outside business hours (nights, days off, holidays)' },
  schedBiz: { vi: 'Chỉ trong giờ mở cửa', en: 'Only during business hours' },
  schedCustom: { vi: 'Tự chọn khung giờ theo từng ngày', en: 'Custom hours per weekday' },
  schedHint: {
    vi: 'Giờ mở cửa lấy từ mục Cài đặt → Giờ làm việc, tính theo múi giờ của tiệm.',
    en: 'Business hours come from Settings → Business hours, in your salon’s timezone.',
  },
  naLabel: { vi: 'Khi AI không trả lời và không ai bắt máy', en: 'When the assistant may not answer and nobody picks up' },
  naVoicemail: { vi: 'Cho khách để lại lời nhắn (hộp thư thoại)', en: 'Let the caller leave a voicemail' },
  naMessage: { vi: 'Đọc lời nhắn, mời khách gọi lại trong giờ mở cửa, rồi cúp máy', en: 'Read the message, ask them to call back during business hours, then hang up' },
  naHangup: { vi: 'Chỉ đọc lời nhắn rồi cúp máy', en: 'Read the message only, then hang up' },
  awayLabel: { vi: 'Lời nhắn đọc cho khách (để trống là dùng câu mặc định)', en: 'Message read to the caller (leave empty for the default)' },
  vmSmsLabel: { vi: 'Nhắn tin báo lời nhắn mới về số', en: 'Text new voicemails to' },
  vmSmsHint: {
    vi: 'Để trống thì gửi về số quản trị trong mục Thông báo.',
    en: 'Leave empty to use the admin phone from Notifications.',
  },
  saveRouting: { vi: 'Lưu cài đặt cuộc gọi', en: 'Save call handling' },
  days: { vi: 'CN,T2,T3,T4,T5,T6,T7', en: 'Sun,Mon,Tue,Wed,Thu,Fri,Sat' },
  ringSetupTitle: { vi: 'Cách cài số tiệm khi chọn “đổ chuông cho tiệm trước”', en: 'Setting up your salon line for “ring your phones first”' },
  ringSetupIntro: {
    vi: 'Ở chế độ này, mọi cuộc gọi phải vào Lumio TRƯỚC, rồi Lumio mới gọi ngược ra cho tiệm. Có hai cách:',
    en: 'In this mode every call must reach Lumio FIRST, and Lumio then rings your phones. Two ways to do it:',
  },
  ringSetup1: {
    vi: 'Cách 1 (gọn nhất): đăng số Lumio ở trên làm số liên hệ của tiệm (website, Google, Facebook).',
    en: 'Option 1 (cleanest): publish the Lumio number above as your salon’s contact number (website, Google, Facebook).',
  },
  ringSetup2: {
    vi: 'Cách 2: giữ số cũ và cài chuyển hướng TẤT CẢ cuộc gọi về số Lumio (mã từng nhà mạng ở bảng bên dưới, cột “Chuyển TẤT CẢ”) — máy bàn thường là',
    en: 'Option 2: keep your number and forward ALL calls (unconditional) to the Lumio number — on most landlines that is',
  },
  ringSetupWarn: {
    vi: '⚠ Quan trọng: số điện thoại mà Lumio gọi ra (ô “Số điện thoại đổ chuông” ở trên) KHÔNG được cài chuyển hướng về Lumio — nếu không cuộc gọi sẽ chạy vòng tròn. Dùng số cell của chủ/quản lý là an toàn nhất.',
    en: '⚠ Important: the numbers Lumio rings (“Phone numbers to ring” above) must NOT forward back to Lumio, or the call will loop. Mobile numbers are the safest choice.',
  },
  forwardTitle: { vi: 'Cách để khách gọi SỐ TIỆM mà AI trả lời', en: 'How callers reach the AI by dialing YOUR salon number' },
  fwKey: {
    vi: 'Khách không cần biết số Lumio. Số tiệm giữ nguyên; anh chị cài “chuyển hướng cuộc gọi” ở nhà mạng của số tiệm trỏ về số Lumio bên dưới — nhà mạng đẩy cuộc gọi sang, AI nghe máy, và AI vẫn thấy đúng số của khách để nhắn tin xác nhận. Chọn MỘT trong hai cách:',
    en: 'Callers never need the Lumio number. Keep your salon number; set “call forwarding” with your carrier to the Lumio number below — the carrier hands the call over, the AI answers, and it still sees the caller’s own number for text confirmations. Pick ONE of the two ways:',
  },
  fwA: { vi: 'Cách 1 — Nhân viên nghe trước, không ai bắt máy thì AI trả lời', en: 'Option 1 — Staff pick up first; the AI answers when nobody does' },
  fwAWhen: { vi: 'Trong Lumio chọn “AI trả lời ngay” (việc đổ chuông cho tiệm do nhà mạng làm). Trên điện thoại đang giữ số tiệm, bấm:', en: 'In Lumio choose “AI answers right away” (the carrier does the ring-first part). On the phone that holds the salon number, dial:' },
  fwB: { vi: 'Cách 2 — AI bắt máy LIỀN cho mọi cuộc gọi', en: 'Option 2 — The AI picks up EVERY call immediately' },
  fwBWhen: { vi: 'Chuyển hết cuộc gọi sang Lumio. Trong Lumio chọn “AI trả lời ngay” — hoặc “Đổ chuông cho tiệm trước” và nhập số DI ĐỘNG của nhân viên (không nhập số tiệm: số đó đang chuyển về Lumio, gọi lại sẽ chạy vòng tròn). Trên điện thoại đang giữ số tiệm, bấm:', en: 'Forward all calls to Lumio. In Lumio choose “AI answers right away” — or “Ring the salon first” with staff MOBILE numbers (never the salon number itself: it now forwards to Lumio and would loop). On the phone that holds the salon number, dial:' },
  fwCarrier: { vi: 'Nhà mạng', en: 'Carrier' },
  fwLandline: { vi: 'Máy bàn (AT&T, Spectrum, Xfinity, Frontier…)', en: 'Landline (AT&T, Spectrum, Xfinity, Frontier…)' },
  fwOff: { vi: 'Tắt', en: 'Off' },
  phExample: { vi: 'VD: +1 408 555 0123 (chưa nhập)', en: 'e.g. +1 408 555 0123 (not set)' },
  phExampleMany: { vi: 'VD: +1 408 555 0123, +1 408 555 0456', en: 'e.g. +1 408 555 0123, +1 408 555 0456' },
  phVmSms: { vi: 'Để trống = gửi về số quản trị', en: 'Empty = the admin phone' },
  fwUnreach: { vi: 'Điện thoại di động (AT&T, T-Mobile): bấm thêm mã này để khi máy tắt hoặc mất sóng, cuộc gọi cũng sang AI thay vì hộp thư thoại:', en: 'Mobile (AT&T, T-Mobile): also dial this so calls go to the AI — not voicemail — when the phone is off or has no signal:' },
  ringVmHint: { vi: 'Nếu đổ chuông vào điện thoại DI ĐỘNG: chọn tối đa 3–4 hồi (18–24 giây). Lâu hơn, hộp thư thoại của điện thoại đó sẽ bắt máy trước — khách bị kẹt ở hộp thư thoại, AI không vào được.', en: 'Ringing a MOBILE phone: pick 3–4 rings at most (18–24 s). Longer, and that phone’s voicemail answers first — the caller lands in its voicemail and the AI never comes in.' },
  fwAll: { vi: 'Chuyển TẤT CẢ cuộc gọi:', en: 'Forward ALL calls:' },
  fwTest: { vi: 'Kiểm tra: gọi số tiệm từ một điện thoại KHÁC (không gọi từ chính máy đã cài). Cách 1 — đừng bắt máy, sau khoảng 4–6 hồi chuông phải nghe AI chào. Cách 2 — AI chào ngay.', en: 'Test it: call the salon number from another phone. Option 1 — don’t pick up; after 4–5 rings the AI should greet. Option 2 — the AI greets at once.' },
  fwDial: { vi: 'Bấm xong nhấn gọi; nghe tiếng bíp hoặc thông báo là đã cài. Mã có thể khác một chút theo nhà mạng.', en: 'Dial it and press call; a beep or an announcement confirms it. Codes can differ slightly by carrier.' },
  forwardIntro: {
    vi: 'Cài “chuyển hướng khi không trả lời” trên số của tiệm để nhân viên vẫn bắt máy trước; sau vài hồi chuông không ai nghe thì mới sang AI.',
    en: 'Set “forward on no answer” on your salon line so staff still pick up first; after a few rings with no answer, calls go to the AI.',
  },
  forwardCodes: {
    vi: 'Số cố định (landline) — bấm từ máy bàn của tiệm (mã có thể khác theo nhà mạng):',
    en: 'Landline — dial from the salon phone (codes vary by carrier):',
  },
  codeNoAnswer: { vi: 'Chuyển khi KHÔNG trả lời:', en: 'Forward on NO answer:' },
  codeBusy: { vi: 'Chuyển khi máy BẬN:', en: 'Forward on BUSY:' },
  codeOff: { vi: 'Tắt chuyển hướng:', en: 'Turn forwarding off:' },
  forwardVoip: {
    vi: 'Dùng tổng đài VoIP (Zoom Phone, RingCentral, Ooma, Google Voice…)? Vào Cài đặt cuộc gọi (Zoom: Phone → Settings → Call Handling) → Chuyển tiếp khi không trả lời (hoặc chuyển tất cả) → Số bên ngoài (External number) → nhập số Lumio ở trên.',
    en: 'On a VoIP phone system (Zoom Phone, RingCentral, Ooma, Google Voice…)? Open call settings (Zoom: Phone → Settings → Call Handling) → forward on no answer (or all calls) → External number → enter the Lumio number above.',
  },
  forwardHelp: {
    vi: 'Không chắc mã của nhà mạng? Gọi nhà mạng và nói: Cách 1 — “conditional call forwarding on no answer and busy”; Cách 2 — “unconditional call forwarding”, rồi đưa số Lumio ở trên.',
    en: 'Not sure of your carrier code? Call your carrier and say: Option 1 — “conditional call forwarding on no answer and busy”; Option 2 — “unconditional call forwarding”, then give the Lumio number above.',
  },
  behaviorTitle: { vi: 'Cách tổng đài trả lời', en: 'How the hotline behaves' },
  greeting: { vi: 'Lời chào (tùy chọn)', en: 'Greeting (optional)' },
  greetingPh: { vi: 'vd: Cảm ơn đã gọi! Tôi có thể giúp đặt lịch cho bạn.', en: 'e.g. Thanks for calling! How can I help you book?' },
  greetingHint: {
    vi: 'Hệ thống tự thêm câu thông báo “đây là trợ lý tự động” trước lời chào (theo luật). Để trống sẽ dùng lời chào mặc định.',
    en: 'We automatically add an “automated assistant” disclosure before your greeting (required by law). Leave blank for the default.',
  },
  language: { vi: 'Ngôn ngữ nghe & nói', en: 'Listening & speaking language' },
  langBi: { vi: 'Song ngữ — khách chọn đầu cuộc gọi (For English press 1 · Tiếng Việt nhấn 2)', en: 'Bilingual — caller chooses at the start (press 1 EN / 2 VI)' },
  langEn: { vi: 'Tiếng Anh (US)', en: 'English (US)' },
  langEnAu: { vi: 'Tiếng Anh (Úc)', en: 'English (Australia)' },
  langVi: { vi: 'Tiếng Việt', en: 'Vietnamese' },
  voicePick: { vi: 'Giọng của trợ lý AI — chọn từ trẻ tới lớn tuổi', en: 'Assistant voice — from young to older' },
  aiInstruction: { vi: 'Ghi chú thêm cho trợ lý (tùy chọn)', en: 'Extra notes for the assistant (optional)' },
  aiInstructionPh: { vi: 'vd: luôn mời khách thử dịch vụ dip; cuối tuần rất đông.', en: 'e.g. always suggest dip powder; weekends are very busy.' },
  faqReuse: {
    vi: 'Tổng đài dùng chung phần thông tin doanh nghiệp bạn đã khai ở “Messenger bot” (giờ mở cửa, đỗ xe, thanh toán…).',
    en: 'The hotline reuses the business info you set under “Messenger bot” (hours, parking, payment…).',
  },
  save: { vi: 'Lưu', en: 'Save' },
  saving: { vi: 'Đang lưu…', en: 'Saving…' },
  saved: { vi: 'Đã lưu ✓', en: 'Saved ✓' },
  aiOff: {
    vi: 'Trợ lý AI chưa được cấu hình (thiếu khóa AI). Liên hệ Lumio.',
    en: 'The AI assistant is not configured (missing AI key). Contact Lumio.',
  },
  needProvision: { vi: 'Cần được Lumio cấp số trước khi bật.', en: 'Lumio must assign a number before you can enable it.' },
  usageTitle: { vi: 'Sử dụng tháng này', en: 'Usage this month' },
  usageCalls: { vi: 'Cuộc gọi AI', en: 'AI calls' },
  usageMinutes: { vi: 'Phút AI', en: 'AI minutes' },
  usageSms: { vi: 'SMS đã gửi', en: 'SMS sent' },
  usageNote: { vi: 'Tính từ đầu tháng. Phút dựa trên thời lượng cuộc gọi thực tế; SMS là tin đã gửi thành công.', en: 'Since the 1st. Minutes are based on actual call length; SMS counts messages sent successfully.' },
  overWarn: { vi: 'Đã vượt hạn mức gói', en: 'Over your plan allowance' },
  callsTitle: { vi: 'Cuộc gọi gần đây', en: 'Recent calls' },
  noCalls: { vi: 'Chưa có cuộc gọi nào.', en: 'No calls yet.' },
  colFrom: { vi: 'Từ số', en: 'From' },
  colOutcome: { vi: 'Kết quả', en: 'Outcome' },
  colWhen: { vi: 'Thời gian', en: 'When' },
  complianceNote: {
    vi: 'Khách luôn được thông báo đang nói với trợ lý tự động. Mặc định KHÔNG ghi âm cuộc gọi (chỉ lưu nội dung để đặt lịch).',
    en: 'Callers are always told they are speaking with an automated assistant. Calls are NOT recorded by default (we store only the text needed to book).',
  },
};

const OUTCOME: Record<string, { vi: string; en: string; color: string }> = {
  booked: { vi: 'Đã đặt lịch', en: 'Booked', color: 'var(--ink-good)' },
  info: { vi: 'Trả lời câu hỏi', en: 'Answered', color: 'var(--c60a5fa)' },
  no_action: { vi: 'Không đặt', en: 'No booking', color: 'var(--c94a3b8)' },
  handoff: { vi: 'Chuyển người', en: 'Handoff', color: 'var(--ink-warn)' },
  transferring: { vi: 'Đang chuyển máy', en: 'Transferring', color: 'var(--ink-warn)' },
  transferred: { vi: 'Đã chuyển cho nhân viên', en: 'Transferred to staff', color: 'var(--ink-good)' },
  transfer_missed: { vi: 'Chuyển máy — không ai nghe', en: 'Transfer missed', color: 'var(--ink-bad)' },
  forwarded: { vi: 'Nhân viên đã nghe', en: 'Answered by staff', color: 'var(--ink-good)' },
  voicemail: { vi: 'Hộp thư thoại', en: 'Voicemail', color: 'var(--ink-warn)' },
  in_progress: { vi: 'Đang gọi', en: 'In progress', color: '#a78bfa' },
  error: { vi: 'Lỗi', en: 'Error', color: 'var(--ink-bad)' },
  spam: { vi: 'Cuộc gọi rác — đã gác', en: 'Robocall — hung up', color: 'var(--c94a3b8)' },
};

/** The Lumio number as a US carrier code wants it: 10 digits (no +1). Other countries keep every digit. */
function dialDigits(num: string | null | undefined): string {
  const d = String(num || '').replace(/\D/g, '');
  return d.length === 11 && d.startsWith('1') ? d.slice(1) : d;
}

export default function VoicePage() {
  return <SalonShell><Inner /></SalonShell>;
}

function Inner() {
  const { token } = useAuth();
  const { lang } = useLang();
  const t = (k: string) => DICT[k]?.[lang as Lang] ?? k;

  const [c, setC] = useState<VConf | null>(null);
  const [calls, setCalls] = useState<VCall[]>([]);
  const pgCalls = usePaged(calls, 15);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [usage, setUsage] = useState<VUsage | null>(null);
  // One call opened to read what the AI said — and to correct it (TeachAiPanel).
  const mayTeach = canTeachAi(useAuth().user);
  const [callOpen, setCallOpen] = useState<{ id: string; fromNumber: string | null; createdAt: string; summary?: string | null; turns: { role: 'user' | 'assistant'; content: string }[] } | null>(null);
  const [callErr, setCallErr] = useState<string | null>(null);
  const [teach, setTeach] = useState<{ index: number; question: string; reply: string } | null>(null);
  const openCall = useCallback(async (id: string) => {
    if (!token) return;
    setCallErr(null);
    try { setCallOpen(await apiFetch(`/voice/calls/${id}`, { token })); }
    catch (e) { setCallErr(e instanceof Error ? e.message : 'Error'); }
  }, [token]);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true); setError(null);
    try {
      const [conf, cl, us] = await Promise.all([
        apiFetch<VConf>('/voice', { token }),
        apiFetch<VCall[]>('/voice/calls', { token }).catch(() => [] as VCall[]),
        apiFetch<VUsage>('/voice/usage', { token }).catch(() => null),
      ]);
      setC(conf); setCalls(cl); setUsage(us);
    } catch (e) { setError(e instanceof Error ? e.message : 'Failed to load'); }
    finally { setLoading(false); }
  }, [token]);
  useEffect(() => { load(); }, [load]);

  async function save(patch: Partial<VConf>) {
    if (!c) return;
    setSaving(true); setError(null); setSaved(false);
    try {
      const next = await apiFetch<VConf>('/voice/settings', { method: 'POST', token, body: {
        enabled: c.enabled, greeting: c.greeting, language: c.language, aiInstruction: c.aiInstruction,
        mode: c.mode, forwardNumbers: c.forwardNumbers, ringSeconds: c.ringSeconds, transferNumber: c.transferNumber ?? '',
        schedule: c.schedule, customHours: c.customHours ?? undefined,
        noAnswerAction: c.noAnswerAction, awayMessage: c.awayMessage, voicemailSms: c.voicemailSms,
        voice: c.voice ?? '',
        ...patch,
      } });
      setC(next); setSaved(true); setTimeout(() => setSaved(false), 2000);
    } catch (e) { setError(e instanceof Error ? e.message : 'Save failed'); }
    finally { setSaving(false); }
  }
  function copyNum() {
    if (!c?.lumioNumber) return;
    try { navigator.clipboard?.writeText(c.lumioNumber); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ }
  }
  const fmtWhen = (iso: string) => { try { return fmtInTz(iso, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); } catch { return iso; } };
  const outc = (o: string) => OUTCOME[o] || OUTCOME.no_action;

  if (loading || !c) {
    return <section><h1 style={{ fontSize: 24, margin: 0 }}>{t('title')}</h1><p style={{ color: 'var(--c94a3b8)' }}>{t('loading')}</p></section>;
  }

  return (
    <section style={{ maxWidth: 820 }}>
      <h1 style={{ fontSize: 24, margin: '0 0 4px' }}>{t('title')}</h1>
      <p style={{ color: 'var(--c94a3b8)', margin: '0 0 14px', fontSize: 14 }}>{t('subtitle')}</p>
      {error && <div style={ui.banner}>{error}</div>}
      {!c.aiEnabled && <div style={{ ...ui.card, marginBottom: 16, borderColor: '#f59e0b', color: 'var(--cfde68a)', fontSize: 13.5 }}>{t('aiOff')}</div>}

      {/* Assigned number + enable */}
      <div style={{ ...ui.card, marginBottom: 16 }}>
        <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--ce2e8f0)', marginBottom: 10 }}>{t('statusTitle')}</div>
        {!c.provisioned ? (
          <div style={{ fontSize: 14, color: 'var(--cfca5a5)' }}>
            {t('notProvisioned')}{' '}
            <a href={`mailto:${SUPPORT_EMAIL}?subject=AI%20Hotline%20activation`} style={{ color: 'var(--ca5b4fc)' }}>{t('contact')} →</a>
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 14 }}>
              <span style={{ fontSize: 26, fontWeight: 700, color: 'var(--ca5b4fc)', letterSpacing: 0.5 }}>{c.lumioNumber}</span>
              <button onClick={copyNum} style={{ ...ui.primaryBtn, background: copied ? '#22c55e' : 'var(--c334155)', color: copied ? ui.primaryBtn.color : 'var(--ce2e8f0)' }}>{copied ? t('copied') : t('copy')}</button>
            </div>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontSize: 14, color: 'var(--ce2e8f0)' }}>
              <input type="checkbox" checked={c.enabled} disabled={saving} onChange={(e) => save({ enabled: e.target.checked })}
                style={{ width: 18, height: 18, accentColor: '#6366f1', cursor: 'pointer' }} />
              {t('enable')} — <span style={{ color: c.enabled ? 'var(--ink-good)' : 'var(--c94a3b8)', fontWeight: 600 }}>{c.enabled ? t('enabledOn') : t('enabledOff')}</span>
            </label>
          </>
        )}
      </div>

      {/* Usage this month */}
      {usage && (
        <div style={{ ...ui.card, marginBottom: 16 }}>
          <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--ce2e8f0)', marginBottom: 12 }}>{t('usageTitle')}</div>
          <div style={{ display: 'flex', gap: 28, flexWrap: 'wrap' }}>
            <Stat label={t('usageCalls')} value={usage.aiCalls} />
            <Stat label={t('usageMinutes')} value={usage.includedMinutes > 0 ? `${usage.aiMinutes} / ${usage.includedMinutes}` : usage.aiMinutes} />
            <Stat label={t('usageSms')} value={usage.includedSms > 0 ? `${usage.smsSent} / ${usage.includedSms}` : usage.smsSent} />
          </div>
          {(usage.overageMinutes > 0 || usage.overageSms > 0) && (
            <div style={{ marginTop: 12, padding: '9px 12px', borderRadius: 8, background: 'var(--wash-red-2)', border: '1px solid #b91c1c', color: 'var(--cfecaca)', fontSize: 13 }}>
              ⚠️ {t('overWarn')}: {usage.overageMinutes > 0 ? `+${usage.overageMinutes} ${t('usageMinutes').toLowerCase()}` : ''}{usage.overageMinutes > 0 && usage.overageSms > 0 ? ', ' : ''}{usage.overageSms > 0 ? `+${usage.overageSms} SMS` : ''}{usage.overageCents > 0 ? ` (~$${(usage.overageCents / 100).toFixed(2)})` : ''}
            </div>
          )}
          <div style={{ fontSize: 12, color: 'var(--c64748b)', marginTop: 10 }}>{t('usageNote')}</div>
        </div>
      )}

      {/* Call handling — everything below is enforced by Lumio, not the carrier */}
      {c.provisioned && (
        <div style={{ ...ui.card, marginBottom: 16 }}>
          <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--ce2e8f0)', marginBottom: 4 }}>{t('routeTitle')}</div>
          <p style={{ color: 'var(--c94a3b8)', fontSize: 13, margin: '0 0 14px' }}>{t('routeIntro')}</p>

          {/* 1 — how a call is handled */}
          <div style={{ display: 'grid', gap: 8, marginBottom: 16 }}>
            {([
              ['ring_first', t('modeRing'), t('modeRingHint')],
              ['ai', t('modeAi'), t('modeAiHint')],
              ['forward', t('modeFwd'), t('modeFwdHint')],
            ] as [string, string, string][]).map(([key, label, hint]) => {
              const on = c.mode === key;
              return (
                <button key={key} type="button" onClick={() => setC({ ...c, mode: key })}
                  style={{ display: 'flex', gap: 10, alignItems: 'flex-start', textAlign: 'left', width: '100%', cursor: 'pointer',
                    padding: '12px 14px', borderRadius: 10, background: on ? 'rgba(99,102,241,0.12)' : 'var(--c0f172a)',
                    border: `1px solid ${on ? '#6366f1' : 'var(--c1e293b)'}` }}>
                  <span style={{ width: 16, height: 16, borderRadius: '50%', flexShrink: 0, marginTop: 2,
                    border: `2px solid ${on ? '#6366f1' : 'var(--c475569)'}`, background: on ? '#6366f1' : 'transparent',
                    boxShadow: on ? 'inset 0 0 0 3px var(--c0f172a)' : 'none' }} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 14, fontWeight: 600, color: 'var(--ce2e8f0)' }}>{label}</span>
                    <span style={{ display: 'block', fontSize: 12, color: 'var(--c94a3b8)', marginTop: 3, lineHeight: 1.5 }}>{hint}</span>
                  </span>
                </button>
              );
            })}
          </div>

          {/* 2 — who to ring, and for how long */}
          {(c.mode === 'ring_first' || c.mode === 'forward') && (
            <div style={{ marginBottom: 16 }}>
              <label style={ui.label}>{t('numbersLabel')}</label>
              <input value={c.forwardNumbers} onChange={(e) => setC({ ...c, forwardNumbers: e.target.value })}
                placeholder={t('phExampleMany')} style={{ ...ui.input, width: '100%' }} />
              <p style={{ color: 'var(--cfbbf24)', fontSize: 12, margin: '6px 0 0', lineHeight: 1.5 }}>{t('numbersHint')}</p>

              {c.mode === 'ring_first' && (
                <div style={{ marginTop: 12 }}>
                  <label style={ui.label}>{t('ringsLabel')}</label>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {[12, 18, 24, 30, 40].map((sec) => {
                      const on = c.ringSeconds === sec;
                      return (
                        <button key={sec} type="button" onClick={() => setC({ ...c, ringSeconds: sec })}
                          style={{ padding: '8px 12px', borderRadius: 999, cursor: 'pointer', fontSize: 13, fontWeight: 600,
                            border: `1px solid ${on ? '#6366f1' : 'var(--c334155)'}`, background: on ? '#6366f1' : 'var(--c0f172a)',
                            color: on ? '#fff' : 'var(--ccbd5e1)' }}>
                          {Math.round(sec / 6)} {t('rings')} · {sec}{t('seconds')}
                        </button>
                      );
                    })}
                  </div>
                  <p style={{ color: 'var(--cfbbf24)', fontSize: 12, margin: '6px 0 0', lineHeight: 1.5 }}>{t('ringVmHint')}</p>
                </div>
              )}
            </div>
          )}

          {/* 2b — hand a caller to a person mid-call */}
          {c.mode !== 'forward' && (
            <div style={{ marginBottom: 16, padding: '12px 14px', borderRadius: 10, background: 'var(--c0f172a)', border: '1px solid var(--line-strong)' }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--ce2e8f0)' }}>{t('transferTitle')}</div>
              <p style={{ color: 'var(--c94a3b8)', fontSize: 12.5, margin: '4px 0 10px', lineHeight: 1.5 }}>{t('transferIntro')}</p>
              <label style={ui.label}>{t('transferLabel')}</label>
              <input value={c.transferNumber ?? ''} onChange={(e) => setC({ ...c, transferNumber: e.target.value })}
                placeholder={t('phExample')} inputMode="tel" style={{ ...ui.input, width: '100%' }} />
              <p style={{ color: 'var(--c94a3b8)', fontSize: 12, margin: '6px 0 0', lineHeight: 1.5 }}>{t('transferHint')}</p>
              {c.mode === 'ai' && (
                <div style={{ marginTop: 12 }}>
                  <label style={ui.label}>{t('transferRings')}</label>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {[12, 18, 24, 30, 40].map((sec) => {
                      const on = c.ringSeconds === sec;
                      return (
                        <button key={sec} type="button" onClick={() => setC({ ...c, ringSeconds: sec })}
                          style={{ padding: '8px 12px', borderRadius: 999, cursor: 'pointer', fontSize: 13, fontWeight: 600,
                            border: `1px solid ${on ? '#6366f1' : 'var(--c334155)'}`, background: on ? '#6366f1' : 'var(--c0f172a)',
                            color: on ? '#fff' : 'var(--ccbd5e1)' }}>
                          {Math.round(sec / 6)} {t('rings')} · {sec}{t('seconds')}
                        </button>
                      );
                    })}
                  </div>
                  <p style={{ color: 'var(--cfbbf24)', fontSize: 12, margin: '6px 0 0', lineHeight: 1.5 }}>{t('ringVmHint')}</p>
                </div>
              )}
            </div>
          )}

          {/* 3 — when the assistant is allowed to answer */}
          {c.mode !== 'forward' && (
            <div style={{ marginBottom: 16 }}>
              <label style={ui.label}>{t('schedLabel')}</label>
              <select value={c.schedule} onChange={(e) => setC({ ...c, schedule: e.target.value })}
                style={{ ...ui.input, width: '100%', cursor: 'pointer' }}>
                <option value="always">{t('schedAlways')}</option>
                <option value="after_hours">{t('schedAfter')}</option>
                <option value="business_hours">{t('schedBiz')}</option>
                <option value="custom">{t('schedCustom')}</option>
              </select>
              {(c.schedule === 'after_hours' || c.schedule === 'business_hours') && (
                <p style={{ color: 'var(--c94a3b8)', fontSize: 12, margin: '6px 0 0' }}>{t('schedHint')}</p>
              )}

              {c.schedule === 'custom' && (
                <div style={{ display: 'grid', gap: 6, marginTop: 10 }}>
                  {t('days').split(',').map((dn, i) => {
                    const rows: CustomHour[] = c.customHours ?? [];
                    const row = rows.find((r) => r.day === i) ?? { day: i, enabled: false, start: '18:00', end: '09:00' };
                    const put = (patch: Partial<CustomHour>) => {
                      const next = [...rows.filter((r) => r.day !== i), { ...row, ...patch }].sort((a, b) => a.day - b.day);
                      setC({ ...c, customHours: next });
                    };
                    return (
                      <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', borderRadius: 8,
                        background: 'var(--c0f172a)', border: '1px solid var(--line)' }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', width: 92, flexShrink: 0 }}>
                          <input type="checkbox" checked={row.enabled} onChange={(e) => put({ enabled: e.target.checked })}
                            style={{ width: 16, height: 16, accentColor: '#6366f1', cursor: 'pointer' }} />
                          <span style={{ fontSize: 13, color: 'var(--ce2e8f0)', fontWeight: 600 }}>{dn}</span>
                        </label>
                        <input type="time" value={row.start} disabled={!row.enabled} onChange={(e) => put({ start: e.target.value })}
                          style={{ ...ui.input, width: 120, opacity: row.enabled ? 1 : 0.4 }} />
                        <span style={{ color: 'var(--c64748b)' }}>→</span>
                        <input type="time" value={row.end} disabled={!row.enabled} onChange={(e) => put({ end: e.target.value })}
                          style={{ ...ui.input, width: 120, opacity: row.enabled ? 1 : 0.4 }} />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* 4 — the safety net: nobody answered */}
          <div style={{ marginBottom: 16 }}>
            <label style={ui.label}>{t('naLabel')}</label>
            <select value={c.noAnswerAction} onChange={(e) => setC({ ...c, noAnswerAction: e.target.value })}
              style={{ ...ui.input, width: '100%', cursor: 'pointer' }}>
              <option value="voicemail">{t('naVoicemail')}</option>
              <option value="message">{t('naMessage')}</option>
              <option value="hangup">{t('naHangup')}</option>
            </select>

            <div style={{ marginTop: 10 }}>
              <label style={ui.label}>{t('awayLabel')}</label>
              <textarea value={c.awayMessage} onChange={(e) => setC({ ...c, awayMessage: e.target.value })} rows={2}
                placeholder="Thanks for calling! We can't take your call right now."
                style={{ ...ui.input, width: '100%', resize: 'vertical' }} />
            </div>

            {c.noAnswerAction === 'voicemail' && (
              <div style={{ marginTop: 10 }}>
                <label style={ui.label}>{t('vmSmsLabel')}</label>
                <input value={c.voicemailSms} onChange={(e) => setC({ ...c, voicemailSms: e.target.value })}
                  placeholder={t('phVmSms')} style={{ ...ui.input, width: '100%' }} />
                <p style={{ color: 'var(--c94a3b8)', fontSize: 12, margin: '6px 0 0' }}>{t('vmSmsHint')}</p>
              </div>
            )}
          </div>

          <button onClick={() => save({})} disabled={saving} style={{ ...ui.primaryBtn, opacity: saving ? 0.6 : 1 }}>
            {saving ? '…' : saved ? '✓' : t('saveRouting')}
          </button>
        </div>
      )}

      {/* Setup instructions — they differ per mode, so show only the right ones. */}
      {c.provisioned && c.mode === 'ring_first' && (
        <div style={{ ...ui.card, marginBottom: 16, fontSize: 13.5, color: 'var(--ccbd5e1)', lineHeight: 1.65 }}>
          <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--ce2e8f0)', marginBottom: 8 }}>{t('ringSetupTitle')}</div>
          <p style={{ margin: '0 0 10px' }}>{t('ringSetupIntro')}</p>
          <ul style={{ margin: '0 0 12px', paddingLeft: 18 }}>
            <li style={{ marginBottom: 6 }}>{t('ringSetup1')}</li>
            <li>{t('ringSetup2')} <code style={codeS}>*72 {dialDigits(c.lumioNumber)}</code> ({t('codeOff')} <code style={codeS}>*73</code>)</li>
          </ul>
          <p style={{ margin: 0, padding: '10px 12px', borderRadius: 8, background: 'rgba(245,158,11,0.12)', border: '1px solid #b45309', color: 'var(--cfde68a)' }}>
            {t('ringSetupWarn')}
          </p>
        </div>
      )}

      {c.provisioned && (() => {
        // The owner's question, verbatim: "how do customers call the SALON's
        // number and get the AI — not the number you gave me?" and "which
        // code makes the AI pick up straight away?". Two options, every
        // carrier's codes, the Lumio number already filled in.
        // Carriers take the 10-digit number (no +1); AT&T and T-Mobile need
        // the ** form for no-answer / busy (a single * did not register on AT&T).
        const n = dialDigits(c.lumioNumber);
        const rows: { who: string; noAnswer: string; busy: string; all: string; off: string }[] = [
          { who: t('fwLandline'), noAnswer: `*92 ${n}`, busy: `*90 ${n}`, all: `*72 ${n}`, off: '*93 · *91 · *73' },
          { who: 'Verizon', noAnswer: `*71 ${n}`, busy: `*71 ${n}`, all: `*72 ${n}`, off: '*73' },
          { who: 'AT&T (di động / mobile)', noAnswer: `**61*${n}#`, busy: `**67*${n}#`, all: `*21*${n}#`, off: '##61# · ##67# · ##21# · ##002#' },
          { who: 'T-Mobile', noAnswer: `**61*${n}#`, busy: `**67*${n}#`, all: `**21*${n}#`, off: '##61# · ##67# · ##21# · ##002#' },
        ];
        const th: CSSProperties = { textAlign: 'left', fontSize: 11.5, color: 'var(--c94a3b8)', fontWeight: 600, padding: '6px 8px', borderBottom: '1px solid var(--line)', whiteSpace: 'nowrap' };
        const td: CSSProperties = { padding: '7px 8px', borderBottom: '1px solid var(--line)', verticalAlign: 'top', fontSize: 13, whiteSpace: 'nowrap' };
        const table = (cols: ('noAnswer' | 'busy' | 'all')[]) => (
          <div style={{ overflowX: 'auto', margin: '6px 0 10px' }}>
            <table style={{ borderCollapse: 'collapse', width: '100%', minWidth: 520 }}>
              <thead><tr>
                <th style={th}>{t('fwCarrier')}</th>
                {cols.includes('noAnswer') && <th style={th}>{t('codeNoAnswer')}</th>}
                {cols.includes('busy') && <th style={th}>{t('codeBusy')}</th>}
                {cols.includes('all') && <th style={th}>{t('fwAll')}</th>}
                <th style={th}>{t('fwOff')}</th>
              </tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.who}>
                    <td style={{ ...td, color: 'var(--ce2e8f0)', fontWeight: 600, whiteSpace: 'normal', minWidth: 150 }}>{r.who}</td>
                    {cols.includes('noAnswer') && <td style={td}><code style={codeS}>{r.noAnswer}</code></td>}
                    {cols.includes('busy') && <td style={td}><code style={codeS}>{r.busy}</code></td>}
                    {cols.includes('all') && <td style={td}><code style={codeS}>{r.all}</code></td>}
                    <td style={{ ...td, color: 'var(--c94a3b8)', fontSize: 12 }}>{r.off}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
        return (
          <div style={{ ...ui.card, marginBottom: 16, fontSize: 13.5, color: 'var(--ccbd5e1)', lineHeight: 1.65 }}>
            <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--ce2e8f0)', marginBottom: 8 }}>{t('forwardTitle')}</div>
            <p style={{ margin: '0 0 14px' }}>{t('fwKey')}</p>
            <ForwardGuide vi={lang === 'vi'} n={n} enabled={!!c.enabled} mode={c.mode}
              ringsSalon={!!n && `${c.forwardNumbers ?? ''},${c.transferNumber ?? ''}`.split(/[,;\n]/).some((x) => dialDigits(x) === n)} />

            <div style={{ fontWeight: 600, color: 'var(--ce2e8f0)', marginBottom: 4 }}>{t('fwA')}</div>
            <p style={{ margin: '0 0 6px' }}>{t('fwAWhen')}</p>
            {table(['noAnswer', 'busy'])}
            <p style={{ margin: '0 0 6px', color: 'var(--c94a3b8)', fontSize: 12.5 }}>{t('fwUnreach')} <code style={codeS}>**62*{dialDigits(c.lumioNumber)}#</code></p>

            <div style={{ fontWeight: 600, color: 'var(--ce2e8f0)', margin: '14px 0 4px' }}>{t('fwB')}</div>
            <p style={{ margin: '0 0 6px' }}>{t('fwBWhen')}</p>
            {table(['all'])}

            <p style={{ margin: '0 0 8px', color: 'var(--c94a3b8)' }}>{t('fwDial')}</p>
            <p style={{ margin: '0 0 8px' }}>{t('forwardVoip')}</p>
            <p style={{ margin: '0 0 8px', color: 'var(--ink-good)' }}>✓ {t('fwTest')}</p>
            <p style={{ margin: 0, color: 'var(--c94a3b8)' }}>{t('forwardHelp')}</p>
          </div>
        );
      })()}

      {/* Behavior settings */}
      <div style={{ ...ui.card, marginBottom: 16 }}>
        <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--ce2e8f0)', marginBottom: 12 }}>{t('behaviorTitle')}</div>

        {/* What the assistant SAYS (greeting, notes, transfer rules) is taught in
            one place, /salon/ai › Phone; this page keeps the line itself. */}
        <a href="/salon/ai?tab=voice" style={{ display: 'block', padding: '14px 16px', marginBottom: 14, borderRadius: 12, background: 'var(--wash-blue)', border: '1px solid var(--line)', textDecoration: 'none', color: 'inherit', fontSize: 13.5, lineHeight: 1.5 }}>
          <b style={{ fontSize: 15 }}>{lang === 'vi' ? 'Dạy AI cách nói trên điện thoại' : 'Teach the AI how to talk on the phone'}</b><br />
          {lang === 'vi' ? 'Lời chào, dặn thêm, kiến thức, lời dặn của chủ tiệm — sửa ở Trợ lý AI, một chỗ cho cả hotline lẫn chat.' : 'Greeting, extra notes, knowledge and instructions — set in the AI assistant, one place for the hotline and chat.'}{' '}
          <span style={{ color: 'var(--ink-link)', fontWeight: 700 }}>{lang === 'vi' ? 'Mở →' : 'Open →'}</span>
        </a>

        <label style={ui.label}>{t('language')}</label>
        <select value={c.language} onChange={(e) => setC({ ...c, language: e.target.value })} style={{ ...ui.input, marginBottom: 14 }}>
          <option value="en-US">{t('langEn')}</option>
          <option value="en-AU">{t('langEnAu')}</option>
          <option value="vi-VN">{t('langVi')}</option>
          <option value="bilingual">{t('langBi')}</option>
        </select>

        {(c.voices?.length ?? 0) > 0 && (
          <>
            <label style={ui.label}>{t('voicePick')}</label>
            <VoicePicker vi={lang === 'vi'} language={c.language} voices={c.voices ?? []} value={c.voice ?? ''} onChange={(v) => setC({ ...c, voice: v })} />
          </>
        )}


        <button onClick={() => save({})} disabled={saving} style={{ ...ui.primaryBtn, opacity: saving ? 0.6 : 1 }}>
          {saving ? t('saving') : saved ? t('saved') : t('save')}
        </button>
      </div>

      {/* Recent calls */}
      <div style={{ ...ui.card, marginBottom: 16 }}>
        <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--ce2e8f0)', marginBottom: 12 }}>{t('callsTitle')}</div>
        {calls.length === 0 ? (
          <div style={{ color: 'var(--c94a3b8)', fontSize: 13.5 }}>{t('noCalls')}</div>
        ) : (
          <>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13.5 }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--c334155)' }}>
                  <th style={ui.th}>{t('colFrom')}</th>
                  <th style={ui.th}>{t('colOutcome')}</th>
                  <th style={ui.th}>{t('colWhen')}</th>
                  <th style={ui.th}><span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>{lang === 'vi' ? 'Nội dung' : 'Transcript'}</span></th>
                </tr>
              </thead>
              <tbody>
                {pgCalls.paged.map((cl) => (
                  <tr key={cl.id} style={{ borderBottom: '1px solid var(--c1f2937)' }}>
                    <td style={{ ...ui.td, maxWidth: 360 }}>
                      <div>{cl.fromNumber || '—'}</div>
                      {cl.summary && <div style={{ marginTop: 3, fontSize: 12.5, color: 'var(--c94a3b8)', whiteSpace: 'pre-line', lineHeight: 1.45 }}>{cl.summary}</div>}
                    </td>
                    <td style={ui.td}><span style={{ color: outc(cl.outcome).color, fontWeight: 600 }}>● {outc(cl.outcome)[lang as Lang]}</span></td>
                    <td style={{ ...ui.td, color: 'var(--c94a3b8)' }}>{fmtWhen(cl.createdAt)}</td>
                    <td style={{ ...ui.td, textAlign: 'right' }}>
                      <button type="button" onClick={() => void openCall(cl.id)} style={{ minHeight: 32, padding: '0 10px', borderRadius: 8, border: '1px solid var(--c475569)', background: 'transparent', color: 'var(--ce2e8f0)', fontSize: 12.5, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' }}>
                        {lang === 'vi' ? 'Xem lời AI nói' : 'What the AI said'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager paged={pgCalls} />
          </>
        )}
        {callErr && <div role="alert" style={{ fontSize: 13, color: 'var(--ink-bad)', marginTop: 8 }}>{callErr}</div>}
        {callOpen && (
          <div style={{ marginTop: 14, border: '1px solid var(--c334155)', borderRadius: 12, padding: 14, background: 'var(--raised)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
              <span style={{ fontWeight: 800, color: 'var(--ce2e8f0)', flex: 1, minWidth: 0 }}>{callOpen.fromNumber || '—'} · {fmtWhen(callOpen.createdAt)}</span>
              <button type="button" aria-label={lang === 'vi' ? 'Đóng' : 'Close'} onClick={() => setCallOpen(null)} style={{ width: 36, height: 36, borderRadius: 8, border: '1px solid var(--c475569)', background: 'transparent', color: 'var(--ccbd5e1)', fontSize: 18, cursor: 'pointer' }}>×</button>
            </div>
            {callOpen.summary && (
              <div style={{ marginBottom: 10, padding: '8px 10px', borderRadius: 10, border: '1px solid var(--c334155)', fontSize: 13, whiteSpace: 'pre-line', lineHeight: 1.5, color: 'var(--ce2e8f0)' }}>
                <b>{lang === 'vi' ? 'Tóm tắt' : 'Summary'}</b>{'\n'}{callOpen.summary}
              </div>
            )}
            {callOpen.turns.length === 0 && <div style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{lang === 'vi' ? 'Cuộc gọi này không có nội dung.' : 'No transcript for this call.'}</div>}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 420, overflowY: 'auto' }}>
              {callOpen.turns.map((tu, i) => (
                <div key={i} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 13.5, lineHeight: 1.5 }}>
                  <b style={{ width: 52, flexShrink: 0, color: tu.role === 'user' ? 'var(--ce2e8f0)' : 'var(--ink-link)' }}>{tu.role === 'user' ? (lang === 'vi' ? 'Khách' : 'Caller') : 'AI'}</b>
                  <span style={{ flex: 1, minWidth: 0, color: 'var(--ccbd5e1)' }}>{tu.content}</span>
                  {tu.role === 'assistant' && mayTeach && (
                    <button type="button" onClick={() => {
                      let qi = i - 1;
                      while (qi >= 0 && callOpen.turns[qi].role !== 'user') qi -= 1;
                      setTeach({ index: qi >= 0 ? qi : i, question: qi >= 0 ? callOpen.turns[qi].content : '', reply: tu.content });
                    }} style={{ flexShrink: 0, minHeight: 30, padding: '0 10px', borderRadius: 8, border: '1px solid var(--c475569)', background: 'transparent', color: 'var(--ccbd5e1)', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>
                      ✎ {lang === 'vi' ? 'Sửa' : 'Fix'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
        {teach && callOpen && (
          <TeachAiPanel token={token} vi={lang === 'vi'} question={teach.question} reply={teach.reply} channel="voice"
            source={{ kind: 'call', id: callOpen.id }} context={callOpen.turns.slice(0, teach.index)}
            callback={{ phone: callOpen.fromNumber, name: null }} onClose={() => setTeach(null)} />
        )}
      </div>

      <div style={{ fontSize: 12, color: 'var(--c64748b)', lineHeight: 1.6 }}>{t('complianceNote')}</div>
    </section>
  );
}

const codeS: CSSProperties = { padding: '2px 7px', background: 'var(--c0f172a)', borderRadius: 6, border: '1px solid var(--c334155)', color: 'var(--ca5b4fc)', fontSize: 13 };

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div>
      <div style={{ fontSize: 28, fontWeight: 700, color: 'var(--ca5b4fc)', lineHeight: 1 }}>{value}</div>
      <div style={{ fontSize: 12.5, color: 'var(--c94a3b8)', marginTop: 4 }}>{label}</div>
    </div>
  );
}

/**
 * HƯỚNG DẪN CÀI TỪNG BƯỚC — the owner asked for a guide detailed enough that a
 * salon sets forwarding up without mistakes (6 Nov 2026). What went wrong in
 * practice: codes dialed from the wrong phone, +1 added, old forwarding left
 * on, the mode in Lumio not saved, testing from the salon phone itself, the
 * ring list holding the salon number (a loop), mobile voicemail answering
 * first. Each is a step or a line under "Lỗi thường gặp". The live state of
 * the hotline (on, mode) is checked in step 1 so a wrong setting shows here.
 */
function ForwardGuide({ vi, n, enabled, mode, ringsSalon }: { vi: boolean; n: string; enabled: boolean; mode: string; ringsSalon: boolean }) {
  const L = (a: string, b: string) => (vi ? a : b);
  const code: CSSProperties = { ...codeS, fontSize: 12.5, whiteSpace: 'nowrap' };
  const C = ({ children }: { children: string }) => <code style={code}>{children}</code>;
  const step: CSSProperties = { display: 'grid', gridTemplateColumns: '28px 1fr', gap: 10, padding: '10px 0', borderTop: '1px solid var(--line)' };
  const num: CSSProperties = { width: 26, height: 26, borderRadius: 13, background: 'var(--ink-link)', color: '#fff', fontWeight: 800, fontSize: 13, display: 'flex', alignItems: 'center', justifyContent: 'center' };
  const ok = (good: boolean, yes: string, no: string) => (
    <span style={{ display: 'block', marginTop: 4, fontWeight: 600, color: good ? 'var(--ink-good)' : 'var(--ink-warn)' }}>{good ? '✓ ' + yes : '⚠ ' + no}</span>
  );
  const modeOk = mode === 'ai' || mode === 'ring_first';
  return (
    <details open style={{ border: '1px solid var(--line)', borderRadius: 12, padding: '10px 14px', margin: '0 0 16px', background: 'var(--wash-blue)' }}>
      <summary style={{ cursor: 'pointer', fontWeight: 700, color: 'var(--ce2e8f0)', fontSize: 14.5 }}>
        📋 {L('Hướng dẫn cài đặt từng bước — đọc hết trước khi bấm mã', 'Step-by-step setup — read it all before dialing')}
      </summary>

      <div style={{ margin: '10px 0 4px', fontWeight: 700, color: 'var(--ce2e8f0)' }}>{L('Chuẩn bị', 'Before you start')}</div>
      <ul style={{ margin: '0 0 8px', paddingLeft: 18 }}>
        <li>{L('Số Lumio của tiệm (số AI nghe máy):', 'Your Lumio number (the one the AI answers):')} <C>{n || '—'}</C>. {L('Khi bấm mã chỉ dùng đúng 10 số này — KHÔNG thêm 1, +1, dấu cách hay gạch ngang.', 'In every code use exactly these 10 digits — NO 1, +1, spaces or dashes.')}</li>
        <li>{L('Xác định số tiệm là loại nào: máy bàn (xem hoá đơn: AT&T, Spectrum, Xfinity/Comcast, Frontier…), điện thoại di động (AT&T, T-Mobile, Verizon…) hay tổng đài internet/VoIP (Zoom Phone, RingCentral, Ooma, Google Voice…). Không chắc thì xem hoá đơn điện thoại hằng tháng của tiệm.', 'Know what the salon number is: a landline (see the bill: AT&T, Spectrum, Xfinity/Comcast, Frontier…), a mobile (AT&T, T-Mobile, Verizon…) or an internet/VoIP system (Zoom Phone, RingCentral, Ooma, Google Voice…). Not sure? Check the monthly phone bill.')}</li>
        <li>{L('Mã phải bấm từ CHÍNH máy/đường dây đang giữ số tiệm. Bấm từ máy khác thì chỉ cài cho máy đó. Máy bàn có nhiều line: bấm trên line của số tiệm.', 'Dial the codes FROM the phone/line that holds the salon number. Dialed elsewhere, they set up that other phone. Multi-line desk phone: use the salon number’s line.')}</li>
        <li>{L('Chọn MỘT cách: Cách 1 (nhân viên nghe trước) hoặc Cách 2 (AI nghe liền). Không bấm mã của cả hai cách.', 'Pick ONE way: Option 1 (staff first) or Option 2 (AI at once). Never dial both sets of codes.')}</li>
      </ul>

      <div style={step}>
        <span style={num}>1</span>
        <div>
          <b>{L('Cài trong Lumio trước', 'Set Lumio first')}</b><br />
          {L('Bật hotline, ở mục “Cách tổng đài trả lời” chọn “AI trả lời ngay” rồi bấm “Lưu cài đặt cuộc gọi”. Kiểm tra khung giờ AI nghe máy có gồm giờ bây giờ (để thử được).', 'Turn the hotline on, under “How the hotline behaves” choose “The assistant answers right away” and press “Save call handling”. Make sure the AI’s hours include now (so you can test).')}
          {ok(enabled, L('Hotline đang BẬT.', 'The hotline is ON.'), L('Hotline đang TẮT — bật lên ở đầu trang, nếu không khách gọi sẽ không gặp AI.', 'The hotline is OFF — turn it on at the top, or callers never reach the AI.'))}
          {ok(modeOk, mode === 'ai' ? L('Đang chọn “AI trả lời ngay”.', '“Answers right away” is selected.') : L('Đang chọn “Đổ chuông cho tiệm trước” — chỉ đúng với Cách 2 và khi số đổ chuông là số DI ĐỘNG của nhân viên.', '“Ring first” is selected — only right with Option 2, ringing staff MOBILE numbers.'),
            L('Đang chọn “Chỉ chuyển cho người” — AI sẽ không nói. Đổi sang “AI trả lời ngay”.', '“Forward only” is selected — the AI will not talk. Switch to “Answers right away”.'))}
          {ringsSalon && <span style={{ display: 'block', marginTop: 4, fontWeight: 600, color: 'var(--ink-bad)' }}>⛔ {L('Ô “Số điện thoại đổ chuông” hoặc “Số lễ tân” đang là chính số Lumio → cuộc gọi chạy vòng. Nhập số DI ĐỘNG của nhân viên (cũng không nhập số tiệm nếu số tiệm đã chuyển về Lumio).', 'A ring / receptionist number is the Lumio number itself → the call loops. Enter staff MOBILE numbers (not the salon number either, once it forwards to Lumio).')}</span>}
        </div>
      </div>

      <div style={step}>
        <span style={num}>2</span>
        <div>
          <b>{L('Tắt chuyển hướng cũ (nếu có)', 'Turn off any old forwarding')}</b><br />
          {L('Nếu số tiệm từng cài chuyển hướng (sang di động chủ, dịch vụ trả lời khác…), tắt trước:', 'If the salon number ever forwarded somewhere (an owner’s cell, an answering service…), clear it first:')}{' '}
          {L('máy bàn / Verizon', 'landline / Verizon')} <C>*73</C> {L('(và', '(and')} <C>*93</C> · <C>*91</C>{L('); di động AT&T / T-Mobile', '); AT&T / T-Mobile mobile')} <C>##002#</C>. {L('Bấm, nhấn gọi, nghe thông báo rồi cúp.', 'Dial, press call, wait for the confirmation, hang up.')}
        </div>
      </div>

      <div style={step}>
        <span style={num}>3</span>
        <div>
          <b>{L('Bấm mã bật chuyển hướng (ở bảng bên dưới)', 'Dial the forwarding code (table below)')}</b>
          <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
            <li><b>{L('Máy bàn:', 'Landline:')}</b> {L('nhấc máy, chờ tiếng tút mời quay số, bấm mã (VD Cách 2:', 'lift the handset, wait for the dial tone, dial the code (e.g. Option 2:')} <C>{`*72 ${n}`}</C>{L('). Với ', '). With ')}<C>*72</C>{L(' nhà mạng sẽ gọi thử sang số Lumio — AI bắt máy là được, chờ vài giây rồi cúp. Nếu không nghe gì hoặc không ai trả lời: cúp, bấm lại đúng mã đó một lần nữa trong vòng 2 phút.', ' the carrier test-calls the Lumio number — when the AI answers, wait a few seconds and hang up. If nothing answers: hang up and dial the same code again within 2 minutes.')}</li>
            <li><b>{L('Di động:', 'Mobile:')}</b> {L('mở bàn phím gọi (không dùng danh bạ), gõ đủ các dấu * và # (VD Cách 2 AT&T:', 'open the dial pad (not contacts), type every * and # (e.g. Option 2 AT&T:')} <C>{`*21*${n}#`}</C>{L('), nhấn Gọi. Màn hình báo “Đã đăng ký / Registration successful / Call forwarding activated” là xong.', '), press Call. “Registration successful / Call forwarding activated” on screen means done.')}</li>
            <li><b>{L('Cách 1 trên di động:', 'Option 1 on a mobile:')}</b> {L('bấm cả 3 mã — không trả lời, máy bận và', 'dial all 3 — no answer, busy and')} <C>{`**62*${n}#`}</C> {L('(tắt máy / mất sóng). Thiếu mã nào thì lúc đó khách vào hộp thư thoại.', '(off / no signal). Miss one and in that case callers land in voicemail.')}</li>
            <li><b>VoIP / Zoom:</b> {L('không bấm mã — vào trang quản trị của tổng đài (Zoom: Phone → Settings → Call Handling) → chuyển tiếp “Tất cả” (Cách 2) hoặc “Khi không trả lời” (Cách 1) → External number → nhập', 'no codes — open the phone system’s admin (Zoom: Phone → Settings → Call Handling) → forward “All calls” (Option 2) or “No answer” (Option 1) → External number → enter')} <C>{n}</C>. {L('Bật thêm “giữ số người gọi / pass through caller ID” nếu có, để AI nhắn tin xác nhận đúng số khách.', 'Also turn on “pass through caller ID” if offered, so the AI texts the caller, not the salon.')}</li>
          </ul>
        </div>
      </div>

      <div style={step}>
        <span style={num}>4</span>
        <div>
          <b>{L('Gọi thử', 'Test call')}</b><br />
          {L('Dùng một điện thoại KHÁC (không phải máy tiệm, cũng không phải số trong ô đổ chuông) gọi vào SỐ TIỆM, trong khung giờ AI nghe máy.', 'From ANOTHER phone (not the salon phone, not a number in the ring list) call the SALON number during the AI’s hours.')}
          <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
            <li>{L('Cách 2: AI chào ngay hồi chuông đầu.', 'Option 2: the AI greets on the first ring.')}</li>
            <li>{L('Cách 1: không ai bắt máy ở tiệm; sau khoảng 4–6 hồi AI chào.', 'Option 1: nobody at the salon picks up; after about 4–6 rings the AI greets.')}</li>
            <li>{L('Đặt thử một lịch qua điện thoại, kiểm tra tin nhắn xác nhận về đúng máy vừa gọi và lịch hiện trên Lịch hẹn. Cuộc gọi cũng hiện ở “Cuộc gọi gần đây” bên dưới.', 'Book a test appointment by phone; check the confirmation text reaches the phone you called from and the booking shows on the calendar. The call also shows under recent calls below.')}</li>
          </ul>
        </div>
      </div>

      <div style={{ margin: '12px 0 4px', fontWeight: 700, color: 'var(--ce2e8f0)' }}>{L('Lỗi thường gặp và cách sửa', 'Common problems')}</div>
      <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 4 }}>
        <li><b>{L('Nghe “mã không hợp lệ / dịch vụ chưa đăng ký”:', '“Invalid code / feature not available”:')}</b> {L('đường dây chưa mở tính năng Call Forwarding. Gọi tổng đài nhà mạng (thường là 611 từ máy đó, hoặc số trên hoá đơn), nói: “Please turn on call forwarding and forward all calls to', 'the line has no call forwarding. Call the carrier (usually 611 from that phone, or the number on the bill) and say: “Please turn on call forwarding and forward all calls to')} {n}”. {L('Một số nhà mạng tính phí nhỏ hằng tháng.', 'Some charge a small monthly fee.')}</li>
        <li><b>{L('Gọi thử vẫn vào hộp thư thoại của tiệm:', 'The test call reaches the salon voicemail:')}</b> {L('với Cách 1 trên di động, hộp thư thoại thường bắt máy sau ~20 giây trước khi chuyển. Dùng Cách 2, hoặc nhờ nhà mạng tắt hộp thư thoại / tăng thời gian đổ chuông trước khi chuyển. Máy bàn có máy trả lời tự động: tắt máy trả lời đó.', 'on a mobile with Option 1 its voicemail often answers at ~20 s before forwarding. Use Option 2, or ask the carrier to turn voicemail off / lengthen the ring time before forwarding. A desk answering machine: switch it off.')}</li>
        <li><b>{L('Gọi thử từ chính máy tiệm không thấy chuyển:', 'Calling from the salon phone itself doesn’t forward:')}</b> {L('bình thường — luôn thử bằng máy khác.', 'normal — always test from another phone.')}</li>
        <li><b>{L('Chuyển được nhưng nghe tút bận / im lặng / bị ngắt:', 'Forwarded but busy tone / silence / cut off:')}</b> {L('kiểm tra hotline đang BẬT, giờ gọi nằm trong khung giờ AI, còn phút sử dụng (xem số phút phía trên), và số trong mã đúng 10 số Lumio.', 'check the hotline is ON, the call is inside the AI’s hours, minutes are left (see usage above), and the code holds the exact 10-digit Lumio number.')}</li>
        <li><b>{L('Đổ chuông mãi, không ai nghe, không có AI:', 'Rings forever, no AI:')}</b> {L('số trong ô “Số điện thoại đổ chuông” hoặc “Số lễ tân” chính là số tiệm (đang chuyển về Lumio) → chạy vòng. Đổi sang số di động khác.', 'the ring or receptionist number is the salon number (which forwards to Lumio) → a loop. Use another mobile.')}</li>
        <li><b>{L('Tin nhắn xác nhận gửi nhầm về số tiệm:', 'Confirmation texts go to the salon number:')}</b> {L('tổng đài VoIP đang gửi số tiệm thay cho số khách — bật “pass through caller ID” trong cài đặt VoIP.', 'the VoIP system sends its own number instead of the caller’s — turn on “pass through caller ID”.')}</li>
        <li><b>{L('Muốn tạm để tiệm tự nghe (VD hôm AI bảo trì):', 'Want staff to answer for a while:')}</b> {L('bấm mã ở cột “Tắt”. Không cần bấm lại mỗi ngày — muốn AI chỉ nghe ngoài giờ thì chỉnh khung giờ trong Lumio.', 'dial the code in the “Off” column. No need to do this daily — for after-hours only, set the AI’s hours in Lumio.')}</li>
        <li><b>{L('Đổi nhà mạng, chuyển số, đổi điện thoại:', 'Changed carrier, ported the number or changed phone:')}</b> {L('chuyển hướng có thể mất — làm lại bước 2–4.', 'forwarding may be lost — redo steps 2–4.')}</li>
      </ul>
    </details>
  );
}
