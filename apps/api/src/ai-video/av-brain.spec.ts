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
