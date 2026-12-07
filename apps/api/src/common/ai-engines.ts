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
  ];
}
