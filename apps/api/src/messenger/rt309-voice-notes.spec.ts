import { readFileSync } from 'fs';
import { join } from 'path';
import { heardText, nonImageRule, describeMedia } from './inbound-media';
import { CHAT_AUDIO_HOSTS, allowedAudioUrl, transcribeAudio } from '../common/transcribe';

/** rt309 — a voice note on Messenger / Instagram / Zalo is written out and answered like a typed message. */
describe('rt309 voice notes are heard', () => {
  it('the turn reads "🎤 <words>"; typed words stay first; nothing heard → old behaviour', () => {
    const heard = [{ kind: 'audio' as const, url: 'https://cdn.fbsbx.com/a.mp4', text: 'cho em đặt 3 giờ chiều mai' }];
    expect(heardText(describeMedia(heard), heard)).toBe('🎤 cho em đặt 3 giờ chiều mai');
    expect(heardText('alo', heard)).toBe('alo\n🎤 cho em đặt 3 giờ chiều mai');
    expect(heardText('[Khách gửi tin nhắn thoại]', [{ kind: 'audio', url: 'x' }])).toBeNull();
  });

  it('the model is told to answer it and confirm names, times and numbers — not "I cannot hear"', () => {
    expect(nonImageRule([{ kind: 'audio', url: 'u', text: 'hi' }])).toMatch(/VOICE MESSAGE; its words were written out/);
    expect(nonImageRule([{ kind: 'audio', url: 'u', text: 'hi' }])).not.toMatch(/cannot hear/);
    expect(nonImageRule([{ kind: 'audio', url: 'u' }])).toMatch(/cannot hear/);
  });

  it('only the chat platforms\' own media hosts are fetched', () => {
    expect(allowedAudioUrl('https://cdn.fbsbx.com/v/t59/audio.mp4?x=1', CHAT_AUDIO_HOSTS)).toBe(true);
    expect(allowedAudioUrl('https://scontent.xx.fbcdn.net/a.mp4', CHAT_AUDIO_HOSTS)).toBe(true);
    expect(allowedAudioUrl('https://voice-talk.zadn.vn/x.amr', CHAT_AUDIO_HOSTS)).toBe(true);
    expect(allowedAudioUrl('https://evil.com/fbsbx.com.mp4', CHAT_AUDIO_HOSTS)).toBe(false);
    expect(allowedAudioUrl('http://cdn.fbsbx.com/a.mp4', CHAT_AUDIO_HOSTS)).toBe(false);
    expect(allowedAudioUrl('https://fbsbx.com.evil.io/a', CHAT_AUDIO_HOSTS)).toBe(false);
  });

  it('auto-detects the language for chat, names the file by its type, and fails quietly', async () => {
    const sent: FormData[] = [];
    const fake = async (url: string, init?: Record<string, unknown>) => {
      if (url.includes('openai')) { sent.push(init?.body as FormData); return { ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(0), json: async () => ({ text: 'xin chào' }) }; }
      return { ok: true, status: 200, headers: { get: () => 'audio/mp4' }, arrayBuffer: async () => new ArrayBuffer(4000), json: async () => ({}) };
    };
    expect(await transcribeAudio('https://cdn.fbsbx.com/a', { hosts: CHAT_AUDIO_HOSTS }, { OPENAI_API_KEY: 'k' }, fake as never)).toBe('xin chào');
    expect(sent[0].get('language')).toBeNull();
    expect((sent[0].get('file') as File).name).toBe('audio.m4a');
    const refused = async (url: string) => (url.includes('openai') ? { ok: false, status: 400, arrayBuffer: async () => new ArrayBuffer(0), json: async () => ({}) } : fake(url));
    expect(await transcribeAudio('https://voice-talk.zadn.vn/x.amr', { hosts: CHAT_AUDIO_HOSTS }, { OPENAI_API_KEY: 'k' }, refused as never)).toBeNull();
  });

  it('wired in after the page is routed and before the thread is written', () => {
    const s = readFileSync(join(__dirname, 'messenger.service.ts'), 'utf8');
    const h = s.indexOf('private async handleMessage(');
    const i = s.indexOf('media = await this.hearVoiceNotes(media);', h);
    expect(i).toBeGreaterThan(s.indexOf('if (!page.enabled) return;', h));
    expect(i).toBeLessThan(s.indexOf('const thread = await this.prisma.messengerThread.upsert(', h));
  });
});
