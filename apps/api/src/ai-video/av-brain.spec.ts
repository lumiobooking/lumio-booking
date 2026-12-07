import { brainPrompt, patchBrain, readBrain, reflect, signatureFor, SIGNATURES, standingNote } from './av.brain';

describe('AI Video — Ngọc\'s memory of one salon (rt340)', () => {
  it('reads safely, dedupes and caps', () => {
    const b = readBrain({ terms: ['Gel X', 'Gel X', ' ', 7], notes: 'x', samples: [{ id: 's', recipe: 'r' }, { id: 1 }], learned: ['a'] });
    expect(b.terms).toEqual(['Gel X']);
    expect(b.notes).toEqual([]);
    expect(b.samples).toHaveLength(1);
  });
  it('new lessons go first and the oldest fall off', () => {
    let b = readBrain({});
    for (let i = 0; i < 30; i++) b = patchBrain(b, { addLearned: [`điều ${i}`] });
    expect(b.learned).toHaveLength(24);
    expect(b.learned[0]).toBe('điều 29');
  });
  it('a standing instruction is kept, a one-off is not', () => {
    expect(standingNote('Lần sau luôn để số điện thoại ở cuối')).toBeTruthy();
    expect(standingNote('cắt giây 12 đến 15')).toBeNull();
  });
  it('a salon gets a stable house style from its own id', () => {
    expect(SIGNATURES).toContain(signatureFor('t-1'));
    expect(signatureFor('t-1')).toBe(signatureFor('t-1'));
  });
  it('the prompt carries every part, and nothing when empty', () => {
    expect(brainPrompt(readBrain({}))).toBe('');
    const p = brainPrompt(readBrain({ terms: ['Gel X'], notes: ['Không chữ đỏ'], signature: 'Sang', learned: ['Phụ đề to'] }));
    expect(p).toMatch(/Gel X/);
    expect(p).toMatch(/Không chữ đỏ/);
    expect(p).toMatch(/PHONG CÁCH RIÊNG/);
  });
  it('reflect: up to 3 lessons, KHONG means none, no key means no call', async () => {
    const f = (text: string) => (async () => ({ ok: true, json: async () => ({ content: [{ type: 'text', text }], usage: {} }) })) as unknown as typeof fetch;
    expect((await reflect('m', readBrain({}), ['to hơn'], 's', f('- Phụ đề to\n- Luôn có giá\n- Nhịp nhanh\n- Thừa'), { ANTHROPIC_API_KEY: 'k' }))?.added).toHaveLength(3);
    expect((await reflect('m', readBrain({}), ['x'], 's', f('KHONG'), { ANTHROPIC_API_KEY: 'k' }))?.added).toEqual([]);
    const never = jest.fn() as unknown as typeof fetch;
    expect(await reflect('m', readBrain({}), ['x'], 's', never, {})).toBeNull();
    expect(never).not.toHaveBeenCalled();
  });
});

import { synthVoice, wavDurationMs } from './av.voice';
describe('AI Video — voice-over (rt342)', () => {
  const wav = (ms: number) => {
    const bytes = Math.round(48000 * ms / 1000);
    const b = Buffer.alloc(44 + bytes);
    b.write('RIFF', 0); b.writeUInt32LE(36 + bytes, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16);
    b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(24000, 24); b.writeUInt32LE(48000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
    b.write('data', 36); b.writeUInt32LE(bytes, 40);
    return b;
  };
  it('reads a WAV length', () => { expect(wavDurationMs(wav(2000))).toBe(2000); expect(wavDurationMs(Buffer.from('nope'))).toBe(0); });
  it('Gemini first; OpenAI when Gemini fails', async () => {
    const calls: string[] = [];
    const f = (async (u: string) => {
      calls.push(u);
      if (u.includes('googleapis')) return { ok: false, status: 500, json: async () => ({ error: { message: 'down' } }) };
      return { ok: true, status: 200, arrayBuffer: async () => wav(1500) };
    }) as unknown as typeof fetch;
    const r = await synthVoice({ text: 'xin chào cả nhà', voice: 'Kore', style: '' }, f, { GEMINI_API_KEY: 'g', OPENAI_API_KEY: 'o' });
    expect(r.provider).toBe('openai');
    expect(r.durationMs).toBe(1500);
    expect(calls).toHaveLength(2);
  });
  it('no key: a clear message and no call', async () => {
    const never = jest.fn() as unknown as typeof fetch;
    await expect(synthVoice({ text: 'x', voice: 'Kore', style: '' }, never, {})).rejects.toThrow(/giọng đọc/);
    expect(never).not.toHaveBeenCalled();
  });
});
