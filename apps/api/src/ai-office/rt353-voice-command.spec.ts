import 'reflect-metadata';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { AiOfficeService } from './ai-office.service';
import { AiOfficeController } from './ai-office.controller';
import { agentFromSpeech } from './assignment';
import { AGENTS } from './agents';
import { transcribeBytes } from '../common/transcribe';
import type { AuthenticatedUser } from '../common/tenant/tenant-context';

/** rt353: a job given to the AI office out loud. */
const audits: Record<string, unknown>[] = [];
const audit = { log: async (x: Record<string, unknown>) => { audits.push(x); } } as never;
const svc = () => new AiOfficeService({} as never, audit);
const owner = (tenantId: string, userId = 'u1'): AuthenticatedUser => ({ userId, tenantId, role: 'SALON_ADMIN', email: 'a@b.c' } as unknown as AuthenticatedUser);
const tech = (tenantId: string): AuthenticatedUser => ({ userId: 'u2', tenantId, role: 'STAFF', staffRole: 'TECHNICIAN', email: 's@b.c' } as unknown as AuthenticatedUser);
const audio = Buffer.alloc(4000, 7).toString('base64');
const team = AGENTS.map((a) => ({ key: a.key, name: a.name }));

describe('rt353 who the spoken job is for', () => {
  it('a name at the start picks the assistant and is taken off', () => {
    expect(agentFromSpeech('Mây ơi, đăng bài khuyến mãi cuối tuần', team)).toEqual({ agent: 'may', text: 'Đăng bài khuyến mãi cuối tuần' });
    expect(agentFromSpeech('Nhờ Vy nhắn khách lâu chưa quay lại', team)).toEqual({ agent: 'vy', text: 'Nhắn khách lâu chưa quay lại' });
    expect(agentFromSpeech('mây, đăng bài noel', team).agent).toBe('may');
  });
  it('no name, or a name later in the sentence → nobody picked, words unchanged', () => {
    expect(agentFromSpeech('Đăng bài cho Mây xem', team)).toEqual({ agent: null, text: 'Đăng bài cho Mây xem' });
    expect(agentFromSpeech('Năm nay doanh thu thế nào', team)).toEqual({ agent: null, text: 'Năm nay doanh thu thế nào' });
    expect(agentFromSpeech('Mấy giờ tiệm mở cửa', team).agent).toBeNull();
    expect(agentFromSpeech('Nam ơi, xem lịch chiều nay', team).agent).toBe('nam');
    expect(agentFromSpeech('Lanh dao', team).agent).toBeNull();
  });
});

describe('rt353 POST /ai-office/voice', () => {
  const realFetch = global.fetch;
  afterEach(() => { global.fetch = realFetch; });

  it('is a route of the AI office (same switch and roles)', () => {
    expect(typeof AiOfficeController.prototype.voice).toBe('function');
  });
  it('only the owner or a manager; a technician is refused before anything is heard', async () => {
    global.fetch = jest.fn() as never;
    await expect(svc().voiceCommand(tech('t1'), { audio }, { OPENAI_API_KEY: 'k' })).rejects.toThrow(ForbiddenException);
    expect(global.fetch).not.toHaveBeenCalled();
  });
  it('no speech engine → says so, sends nothing out', async () => {
    global.fetch = jest.fn() as never;
    expect(await svc().voiceCommand(owner('t1'), { audio }, {})).toMatchObject({ text: null, reason: 'NO_SPEECH_ENGINE' });
    expect(global.fetch).not.toHaveBeenCalled();
  });
  it('turns speech into the words and the assistant named, logged for this salon only', async () => {
    const f = jest.fn(async () => ({ ok: true, status: 200, json: async () => ({ text: 'Mây ơi, đăng bài Noel nhé' }) }));
    global.fetch = f as never;
    audits.length = 0;
    const r = await svc().voiceCommand(owner('t1'), { audio, mime: 'audio/webm;codecs=opus', lang: 'vi' }, { OPENAI_API_KEY: 'k' });
    expect(r).toEqual({ text: 'Đăng bài Noel nhé', agent: 'may', reason: null });
    expect(f).toHaveBeenCalledWith('https://api.openai.com/v1/audio/transcriptions', expect.anything());
    expect(audits).toEqual([expect.objectContaining({ tenantId: 't1', action: 'ai_office.voice_command' })]);
  });
  it('refuses empty or oversized audio, and brakes a stuck microphone', async () => {
    global.fetch = jest.fn(async () => ({ ok: true, status: 200, json: async () => ({ text: 'xin chào' }) })) as never;
    const s = svc();
    await expect(s.voiceCommand(owner('t1'), {}, { OPENAI_API_KEY: 'k' })).rejects.toThrow(BadRequestException);
    await expect(s.voiceCommand(owner('t1'), { audio: 'A'.repeat(4_300_000) }, { OPENAI_API_KEY: 'k' })).rejects.toThrow('AUDIO_TOO_LONG');
    for (let i = 0; i < 30; i++) await s.voiceCommand(owner('t1'), { audio }, { OPENAI_API_KEY: 'k' });
    await expect(s.voiceCommand(owner('t1'), { audio }, { OPENAI_API_KEY: 'k' })).rejects.toThrow('TOO_MANY_VOICE_COMMANDS');
    // Another salon's owner has their own allowance.
    await expect(s.voiceCommand(owner('t2'), { audio }, { OPENAI_API_KEY: 'k' })).resolves.toMatchObject({ reason: null });
  });
  it('transcribeBytes: no key or a tiny clip → null without a call', async () => {
    const f = jest.fn();
    expect(await transcribeBytes(Buffer.alloc(4000), 'audio/webm', {}, {}, f as never)).toBeNull();
    expect(await transcribeBytes(Buffer.alloc(10), 'audio/webm', {}, { OPENAI_API_KEY: 'k' }, f as never)).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });
});
