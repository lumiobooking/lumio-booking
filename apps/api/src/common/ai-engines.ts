/**
 * rt349: "những AI nào của hệ thống đang có, đang dùng thì phải thể hiện đầy đủ".
 *
 * One list of every AI engine the platform calls, what it is used for, which
 * model is set, and whether its key is present — read from the environment,
 * never the key itself. Super Admin only (admin/ai-usage/engines).
 */
import { DEFAULT_AI_MODEL } from './ai-model';

type Env = Record<string, string | undefined>;
const has = (env: Env, k: string) => Boolean(String(env[k] ?? '').trim());
const val = (env: Env, k: string, d: string) => String(env[k] ?? '').trim() || d;

export type EngineState = 'on' | 'off' | 'fallback';
export interface AiEngine {
  key: string;
  vendor: string;
  name: string;
  /** 'ai' = a model; 'data' = a source the AI reads (trends, ads). */
  kind?: 'ai' | 'data';
  state: EngineState;
  /** Which env key switches it on (the name only). */
  envKey: string;
  uses: { what: string; model: string; note?: string }[];
}

export function aiEngines(env: Env = process.env): AiEngine[] {
  const claude = has(env, 'ANTHROPIC_API_KEY');
  const openai = has(env, 'OPENAI_API_KEY');
  const gemini = has(env, 'GEMINI_API_KEY');
  const assembly = has(env, 'ASSEMBLYAI_API_KEY');
  const twilio = has(env, 'TWILIO_ACCOUNT_SID') && has(env, 'TWILIO_AUTH_TOKEN');
  const hard = String(env.ANTHROPIC_HARD_MODEL ?? '').trim();
  const agent = String(env.ANTHROPIC_AGENT_MODEL ?? '').trim() || DEFAULT_AI_MODEL;
  const relay = String(env.VOICE_RELAY_NUMBERS ?? '').split(',').map((x) => x.trim()).filter(Boolean).length;
  return [
    {
      key: 'claude', vendor: 'Anthropic', name: 'Claude', state: claude ? 'on' : 'off', envKey: 'ANTHROPIC_API_KEY',
      uses: [
        { what: 'Chat AI (Messenger, Instagram, Zalo, web chat)', model: agent },
        { what: 'Tổng đài AI (hiểu và trả lời cuộc gọi)', model: agent },
        { what: 'Câu khó / khách bực — model mạnh hơn', model: hard || 'tắt', note: hard ? undefined : 'ANTHROPIC_HARD_MODEL chưa đặt' },
        { what: 'Văn phòng AI (Thư, Mây, Khoa, Tú…) · bài đăng · kế hoạch', model: agent },
        { what: 'Trả lời đánh giá Google', model: val(env, 'ANTHROPIC_MODEL', agent) },
        { what: 'Video AI — lập kịch bản, dựng', model: val(env, 'AI_VIDEO_MODEL', 'claude-sonnet-5-5') },
        { what: 'Video AI — chat chỉnh nhanh', model: val(env, 'AI_VIDEO_FAST_MODEL', 'claude-haiku-5-5') },
        { what: 'Chấm thử bộ não AI (mô phỏng)', model: val(env, 'ANTHROPIC_EVAL_MODEL', agent) },
      ],
    },
    {
      key: 'openai', vendor: 'OpenAI', name: 'OpenAI', state: openai ? (claude ? 'fallback' : 'on') : 'off', envKey: 'OPENAI_API_KEY',
      uses: [
        { what: 'Dự phòng khi Claude lỗi / quá tải', model: val(env, 'OPENAI_FALLBACK_MODEL', 'gpt-5.6-luna') },
        { what: 'Chép lời tin nhắn thoại, hộp thư thoại', model: val(env, 'VOICE_STT_MODEL', 'gpt-4o-mini-transcribe') },
        { what: 'Giọng đọc Video AI (khi không có Gemini)', model: val(env, 'AI_VIDEO_OPENAI_TTS_MODEL', 'gpt-4o-mini-tts'), note: gemini ? 'đang dùng Gemini' : undefined },
      ],
    },
    {
      key: 'gemini', vendor: 'Google', name: 'Gemini', state: gemini ? 'on' : 'off', envKey: 'GEMINI_API_KEY',
      uses: [{ what: 'Giọng đọc Video AI (tiếng Việt tự nhiên)', model: val(env, 'AI_VIDEO_TTS_MODEL', 'gemini-3.8-flash-tts') }],
    },
    {
      key: 'assemblyai', vendor: 'AssemblyAI', name: 'AssemblyAI', state: assembly ? 'on' : 'off', envKey: 'ASSEMBLYAI_API_KEY',
      uses: [{ what: 'Video AI — tách lời nói, mốc từng từ (phụ đề, cắt im lặng)', model: 'assemblyai-stt-3-7' }],
    },
    {
      key: 'twilio-speech', vendor: 'Twilio', name: 'Nhận giọng tổng đài', state: twilio ? 'on' : 'off', envKey: 'TWILIO_ACCOUNT_SID',
      uses: [
        { what: 'Nghe khách nói (tiếng Anh)', model: val(env, 'VOICE_SPEECH_MODEL', 'mặc định Twilio') },
        { what: 'Nghe khách nói (tiếng Việt)', model: val(env, 'VOICE_SPEECH_MODEL_VI', 'mặc định Twilio') },
        { what: 'Giọng tổng đài trả lời', model: String(env.VOICE_RELAY_TTS ?? '').trim().toLowerCase() === 'elevenlabs' ? 'ElevenLabs (qua Twilio)' : 'Giọng tiệm chọn (Amazon / Google)' },
        { what: 'Tổng đài vừa nghĩ vừa nói (ConversationRelay)', model: relay ? `${relay} số` : 'tắt' },
      ],
    },
    {
      key: 'youtube', kind: 'data', vendor: 'Google', name: 'YouTube Data API', state: has(env, 'YOUTUBE_API_KEY') ? 'on' : 'off', envKey: 'YOUTUBE_API_KEY',
      uses: [{ what: 'Kéo video đang lên theo ngành, mỗi sáng', model: 'YouTube Data API v3' }],
    },
    {
      key: 'dataforseo', kind: 'data', vendor: 'DataForSEO', name: 'Google Trends', state: has(env, 'DATAFORSEO_LOGIN') && has(env, 'DATAFORSEO_PASSWORD') ? 'on' : 'off', envKey: 'DATAFORSEO_LOGIN',
      uses: [{ what: 'Từ khoá đang lên trên Google, mỗi sáng', model: 'google_trends/explore' }],
    },
    {
      key: 'pinterest', kind: 'data', vendor: 'Pinterest', name: 'Pinterest Trends', state: has(env, 'PINTEREST_ACCESS_TOKEN') || (has(env, 'PINTEREST_APP_ID') && has(env, 'PINTEREST_REFRESH_TOKEN')) ? 'on' : 'off', envKey: 'PINTEREST_ACCESS_TOKEN',
      uses: [{ what: 'Xu hướng tìm kiếm Pinterest theo vùng', model: 'trends/keywords' }],
    },
    {
      key: 'meta', kind: 'data', vendor: 'Meta', name: 'Facebook · Instagram', state: 'on', envKey: 'token của từng tiệm',
      uses: [
        { what: 'Hashtag Instagram đang lên', model: 'ig_hashtag_search' },
        { what: 'Khoa theo dõi quảng cáo của tiệm', model: 'Marketing API (chỉ đọc)' },
      ],
    },
  ];
}

// ------------------------------------------------------------------ features

export type FeatureRun = 'live' | 'auto' | 'button';
export interface AiFeatureRow {
  group: string;
  name: string;
  /** Engine keys from aiEngines(): which AI or data source does the work. */
  engines: string[];
  run: FeatureRun;
  /** When it runs, in words. */
  when: string;
  /** The ai-usage counter it is billed under, when it has its own. */
  usage?: string;
  on: boolean;
  /** Why it is off, when it is. */
  off?: string;
}

/**
 * rt349c: every place the platform uses AI (or an outside data source that
 * feeds the AI), grouped the way an owner thinks about it. "on" = the keys
 * it needs are set on this server; each salon still switches its own on/off.
 */
export function aiFeatures(env: Env = process.env): AiFeatureRow[] {
  const claude = has(env, 'ANTHROPIC_API_KEY');
  const openai = has(env, 'OPENAI_API_KEY');
  const gemini = has(env, 'GEMINI_API_KEY');
  const assembly = has(env, 'ASSEMBLYAI_API_KEY');
  const twilio = has(env, 'TWILIO_ACCOUNT_SID') && has(env, 'TWILIO_AUTH_TOKEN');
  const youtube = has(env, 'YOUTUBE_API_KEY');
  const dfs = has(env, 'DATAFORSEO_LOGIN') && has(env, 'DATAFORSEO_PASSWORD');
  const pinterest = has(env, 'PINTEREST_ACCESS_TOKEN') || (has(env, 'PINTEREST_APP_ID') && has(env, 'PINTEREST_REFRESH_TOKEN'));
  const hard = has(env, 'ANTHROPIC_HARD_MODEL');
  const C = (name: string, group: string, run: FeatureRun, when: string, usage?: string, extra: string[] = []): AiFeatureRow =>
    ({ group, name, engines: ['claude', ...extra], run, when, usage, on: claude, off: claude ? undefined : 'thiếu ANTHROPIC_API_KEY' });
  const rows: AiFeatureRow[] = [
    // --- customers
    C('Chatbot trả lời khách (Messenger, Instagram, Zalo, web)', 'Chăm sóc khách', 'live', 'mỗi tin khách nhắn', 'messenger', openai ? ['openai'] : []),
    C('Đọc ảnh khách gửi (mẫu móng, ảnh lịch…)', 'Chăm sóc khách', 'live', 'khi khách gửi ảnh', 'messenger'),
    C('Người đọc thứ hai — chặn câu trả lời sai trước khi gửi', 'Chăm sóc khách', 'live', 'trước khi gửi câu có rủi ro', 'messenger'),
    C('Tóm tắt hội thoại dài', 'Chăm sóc khách', 'auto', 'khi cuộc chat quá dài', 'chat-summary'),
    C('Tóm tắt bàn giao cho nhân viên', 'Chăm sóc khách', 'button', 'khi nhân viên mở hội thoại cần người'),
    C('Nhớ khách (sở thích, lần trước)', 'Chăm sóc khách', 'auto', 'sau mỗi cuộc chat'),
    { group: 'Chăm sóc khách', name: 'Chép lời tin nhắn thoại khách gửi', engines: ['openai'], run: 'live', when: 'khi khách gửi voice', on: openai, off: openai ? undefined : 'thiếu OPENAI_API_KEY' },
    // --- phones
    { ...C('Tổng đài AI nghe và trả lời điện thoại', 'Tổng đài', 'live', 'mỗi lượt nói trong cuộc gọi', 'voice', ['twilio-speech']), on: claude && twilio, off: !claude ? 'thiếu ANTHROPIC_API_KEY' : !twilio ? 'thiếu Twilio' : undefined },
    { ...C('Câu khó / khách bực → model mạnh hơn', 'Tổng đài', 'live', 'khi câu hỏi khó', 'voice'), on: claude && hard, off: !hard ? 'ANTHROPIC_HARD_MODEL chưa đặt' : undefined },
    C('Tóm tắt sau mỗi cuộc gọi (khách · kết quả · cần làm)', 'Tổng đài', 'auto', 'khi cúp máy', 'voice'),
    { group: 'Tổng đài', name: 'Hộp thư thoại — chép lời', engines: ['openai'], run: 'auto', when: 'khi khách để lại lời nhắn', on: openai, off: openai ? undefined : 'thiếu OPENAI_API_KEY' },
    // --- the brain
    C('Học kiến thức từ web / tài liệu của tiệm', 'Bộ não AI', 'button', 'khi tiệm nạp nguồn', 'bot-facts'),
    C('Hiểu chỉ dẫn của chủ tiệm', 'Bộ não AI', 'button', 'khi chủ thêm / sửa chỉ dẫn'),
    C('Câu AI chưa trả lời được → soạn gợi ý', 'Bộ não AI', 'button', 'khi tiệm mở mục câu hỏi bị hụt'),
    C('Gợi ý lời chào', 'Bộ não AI', 'button', 'khi bấm "gợi ý"', 'greeting'),
    C('Đọc ảnh thư viện (để chatbot gửi đúng ảnh)', 'Bộ não AI', 'auto', 'khi tải ảnh lên thư viện'),
    C('Chấm thử bộ não (khách mô phỏng)', 'Bộ não AI', 'button', 'khi bấm thử / sau mỗi lần deploy (canary)'),
    C('Báo cáo AI thứ Hai gửi chủ tiệm', 'Bộ não AI', 'auto', 'sáng thứ Hai'),
    // --- marketing
    C('Ý tưởng bài đăng hằng ngày, kế hoạch tuần', 'Marketing & nội dung', 'auto', 'mỗi ngày, mỗi tiệm', 'content-ideas'),
    C('Viết hồ sơ ngành, quét hồ sơ tiệm mới', 'Marketing & nội dung', 'auto', 'khi tiệm mới / đổi ngành', 'profile-scan'),
    C('Trả lời đánh giá Google', 'Marketing & nội dung', 'auto', '15 phút một lần, mỗi tiệm đã nối Google', 'review-reply'),
    C('Kiểm duyệt bài Google Business trước khi đăng', 'Marketing & nội dung', 'auto', 'trước mỗi bài lên Google', 'gbp-screen'),
    C('Kiểm tra ảnh tải lên có đúng tiệm', 'Marketing & nội dung', 'live', 'mỗi ảnh tải lên', 'media-guard'),
    C('Tự động đăng bài — đọc, chấm ảnh/video trong kho và viết chú thích', 'Marketing & nội dung', 'auto', 'khi tiệm đổ ảnh vào kho, khi lên lịch 2 tuần', 'autopilot'),
    C('Báo cáo marketing tháng', 'Marketing & nội dung', 'button', 'khi bấm tạo báo cáo'),
    { group: 'Marketing & nội dung', name: 'Kéo trend video YouTube', engines: ['youtube'], run: 'auto', when: 'mỗi sáng', on: youtube, off: youtube ? undefined : 'thiếu YOUTUBE_API_KEY' },
    { group: 'Marketing & nội dung', name: 'Kéo từ khoá đang lên (Google Trends)', engines: ['dataforseo'], run: 'auto', when: 'mỗi sáng', on: dfs, off: dfs ? undefined : 'thiếu DATAFORSEO_LOGIN / PASSWORD' },
    { group: 'Marketing & nội dung', name: 'Kéo xu hướng Pinterest', engines: ['pinterest'], run: 'auto', when: 'mỗi sáng', on: pinterest, off: pinterest ? undefined : 'chưa nối Pinterest' },
    { group: 'Marketing & nội dung', name: 'Kéo hashtag Instagram', engines: ['meta'], run: 'auto', when: 'mỗi sáng, tiệm đã nối Instagram', on: true },
    // --- the AI office
    C('Giao việc cho nhân viên AI (Văn phòng AI)', 'Văn phòng AI', 'button', 'khi chủ giao việc'),
    { group: 'Văn phòng AI', name: 'Giao việc bằng giọng nói (chép lời)', engines: ['openai'], run: 'button', when: 'khi chủ bấm micro ở ô giao việc', on: openai, off: openai ? undefined : 'thiếu OPENAI_API_KEY' },
    { group: 'Văn phòng AI', name: 'Khoa theo dõi quảng cáo Meta (vượt ngân sách, không ra khách)', engines: ['meta'], run: 'auto', when: 'mỗi ngày, tiệm đã nối tài khoản quảng cáo', on: true },
    // --- video
    C('Video AI — lập kịch bản, cắt im lặng, dựng', 'Video AI (Ngọc)', 'button', 'khi tiệm bấm dựng'),
    C('Video AI — chat chỉnh, gợi ý ý tưởng video', 'Video AI (Ngọc)', 'button', 'khi tiệm chat / xin ý tưởng'),
    { group: 'Video AI (Ngọc)', name: 'Tách lời nói, mốc từng từ (phụ đề)', engines: ['assemblyai'], run: 'auto', when: 'khi tải clip lên', on: assembly, off: assembly ? undefined : 'thiếu ASSEMBLYAI_API_KEY' },
    { group: 'Video AI (Ngọc)', name: 'Giọng đọc AI', engines: [gemini ? 'gemini' : 'openai'], run: 'button', when: 'khi tiệm tạo giọng đọc', on: gemini || openai, off: gemini || openai ? undefined : 'thiếu GEMINI_API_KEY / OPENAI_API_KEY' },
  ];
  return rows;
}
