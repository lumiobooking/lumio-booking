import { aiEngines, aiFeatures } from './ai-engines';

describe('rt349 — the AI engines list', () => {
  it('says which engines are on from the keys, and never carries a key', () => {
    const env = { ANTHROPIC_API_KEY: 'sk-ant-SECRET', OPENAI_API_KEY: 'sk-SECRET', GEMINI_API_KEY: 'g-SECRET' };
    const list = aiEngines(env);
    const by = Object.fromEntries(list.map((e) => [e.key, e.state]));
    expect(by).toMatchObject({ claude: 'on', openai: 'fallback', gemini: 'on', assemblyai: 'off', 'twilio-speech': 'off' });
    expect(JSON.stringify(list)).not.toMatch(/SECRET/);
  });
  it('OpenAI reads the voice-over only when Gemini is missing', () => {
    const tts = (env: Record<string, string>) => aiEngines(env).find((e) => e.key === 'openai')!.uses[2].note;
    expect(tts({ OPENAI_API_KEY: 'x', GEMINI_API_KEY: 'y' })).toBe('đang dùng Gemini');
    expect(tts({ OPENAI_API_KEY: 'x' })).toBeUndefined();
  });
  it('lists every AI feature, on only when its keys are set', () => {
    const rows = aiFeatures({ ANTHROPIC_API_KEY: 'x', YOUTUBE_API_KEY: 'y' });
    const find = (n: RegExp) => rows.find((r) => n.test(r.name))!;
    expect(find(/đánh giá Google/).on).toBe(true);
    expect(find(/YouTube/).on).toBe(true);
    expect(find(/Google Trends/).on).toBe(false);
    expect(find(/Tổng đài AI nghe/).off).toBe('thiếu Twilio');
    expect(rows.length).toBeGreaterThan(25);
  });
});
