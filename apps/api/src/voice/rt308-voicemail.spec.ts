import { readFileSync } from 'fs';
import { join } from 'path';
import { transcribeRecording, voicemailLang, voicemailLines, voicemailSms, voicemailTask } from './voicemail';

/** rt308 — voicemail in the line's language, written out, and told to the salon with the words. */
describe('rt308 voicemail the salon can read', () => {
  it('speaks the line language; a bilingual line says both', () => {
    expect(voicemailLang('vi-VN')).toBe('vi');
    expect(voicemailLang('en-US')).toBe('en');
    expect(voicemailLang('bilingual')).toBe('both');
    expect(voicemailLines('vi').prompt).toMatch(/sau tiếng bíp/);
    expect(voicemailLines('en').prompt).toMatch(/after the beep/);
  });

  it("the owner's SMS carries the words, the number and the link; long words are cut", () => {
    expect(voicemailSms({ lang: 'vi', from: '+15125550100', text: 'Chị Lan, muốn đặt 3h chiều mai', link: 'https://api.twilio.com/x.mp3' }))
      .toBe('Lời nhắn thoại mới từ +15125550100: "Chị Lan, muốn đặt 3h chiều mai"\nNghe: https://api.twilio.com/x.mp3');
    expect(voicemailSms({ lang: 'en', from: '', text: null, link: 'L' })).toBe('New voicemail from a caller\nListen: L');
    expect(voicemailSms({ lang: 'en', from: 'x', text: 'a'.repeat(400), link: 'L' }).length).toBeLessThan(300);
    expect(voicemailTask('vi', null)).toMatch(/chưa chép được lời/);
  });

  it('transcribes with the platform key, sends the language, and never throws', async () => {
    const calls: { url: string; init?: Record<string, unknown> }[] = [];
    const fake = async (url: string, init?: Record<string, unknown>) => {
      calls.push({ url, init });
      if (url.startsWith('https://api.twilio.com/')) return { ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(5000), json: async () => ({}) };
      return { ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(0), json: async () => ({ text: '  Hi, this is Anna,   call me back ' }) };
    };
    const env = { OPENAI_API_KEY: 'k', TWILIO_ACCOUNT_SID: 'AC1', TWILIO_AUTH_TOKEN: 't' };
    expect(await transcribeRecording('https://api.twilio.com/2010/Rec/RE1.mp3', 'vi', env, fake as never)).toBe('Hi, this is Anna, call me back');
    expect((calls[0].init?.headers as Record<string, string>).Authorization).toMatch(/^Basic /);
    expect((calls[1].init?.body as FormData).get('language')).toBe('vi');
    // No key, a foreign URL, or a failure → null, nothing thrown.
    expect(await transcribeRecording('https://api.twilio.com/x.mp3', 'en', {}, fake as never)).toBeNull();
    expect(await transcribeRecording('https://evil.example/x.mp3', 'en', env, fake as never)).toBeNull();
    expect(await transcribeRecording('https://api.twilio.com/x.mp3', 'en', env, (async () => { throw new Error('down'); }) as never)).toBeNull();
  });

  it('wired in: the voicemail answers at once, the rest follows; tenant-scoped writes', () => {
    const s = readFileSync(join(__dirname, 'voice.service.ts'), 'utf8');
    expect(s).toMatch(/void this\.voicemailFollowUp\(/);
    expect(s).toMatch(/voiceCall\.findFirst\(\{ where: \{ callSid: o\.callSid, tenantId: o\.tenantId \}/);
    expect(s).toMatch(/'voicemail', voicemailTask\(o\.lang, text\)/);
    expect(s).not.toMatch(/Please leave your name, number and message after the beep/);
  });
});
