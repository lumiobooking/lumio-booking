/**
 * rt270 — Amy's Lash and Brows: "the bot sends ONE saved answer word for word,
 * or nothing". The three failures they reported, as tests.
 */
import { pickSavedAnswer } from './answers-only';
import type { Instruction } from './instructions';

const A = (id: string, triggers: string[], text: string): Instruction => ({ id, kind: 'answer', text, triggers, mode: 'verbatim', channels: [], on: true });
const LIST: Instruction[] = [
  A('eyeliner-price', ['eyeliner giá bao nhiêu', 'eyeliner price', 'how much is eyeliner'], 'Eyeliner tattoo is $350, touch-up included.'),
  A('eyeliner-pain', ['eyeliner có đau không', 'does eyeliner hurt'], 'We numb the area first — most clients feel only light pressure.'),
  A('eyeliner-last', ['eyeliner giữ bao lâu', 'how long does eyeliner last'], 'Eyeliner usually lasts 2–3 years.'),
  A('smp', ['giá smp', 'smp price', 'xăm tóc da đầu', 'scalp micropigmentation'], 'SMP starts at $1,200 per session.'),
  A('plasma', ['giá plasma', 'plasma price', 'plasma pen'], 'Plasma fibroblast starts at $250.'),
  A('brows', ['phun mày giá', 'microblading price', 'brows price'], 'Microblading is $450.'),
  A('hours', ['mấy giờ mở cửa', 'opening hours', 'what time do you open'], 'We are open 10am–7pm, Monday to Saturday.'),
];

describe('rt270 saved answers only', () => {
  it('sends exactly one saved answer, its stored text unchanged', () => {
    const p = pickSavedAnswer(LIST, 'Eyeliner có đau không chị?', 'messenger');
    expect(p).toMatchObject({ kind: 'send', text: 'We numb the area first — most clients feel only light pressure.' });
  });
  it('1. a message asking several eyeliner things is never stitched: one stored answer, or silence', () => {
    const p = pickSavedAnswer(LIST, 'Eyeliner giá bao nhiêu, có đau không, giữ được bao lâu?', 'messenger');
    if (p.kind === 'send') expect(LIST.map((i) => i.text)).toContain(p.text);
    // Two answers fitting equally well is a guess — nothing is sent.
    const two = [A('x1', ['lash lift'], 'Lash lift is $90.'), A('x2', ['lash lift'], 'Lash lift takes 1 hour.')];
    expect(pickSavedAnswer(two, 'lash lift?', 'messenger')).toMatchObject({ kind: 'silent', reason: 'ambiguous' });
  });
  it('2. SMP asked → SMP answer, never plasma (common words like "giá" decide nothing)', () => {
    for (const q of ['Giá SMP bao nhiêu vậy?', 'smp price?', 'Xăm tóc da đầu giá sao chị']) {
      const p = pickSavedAnswer(LIST, q, 'messenger');
      expect(p.kind === 'send' && p.ins.id).toBe('smp');
    }
    expect(pickSavedAnswer(LIST, 'plasma pen bao nhiêu', 'messenger')).toMatchObject({ kind: 'send', text: 'Plasma fibroblast starts at $250.' });
  });
  it('3. a question with no saved answer gets nothing — not a price list', () => {
    for (const q of ['Có làm môi không?', 'Do you do lip blush?', 'giá bao nhiêu']) {
      expect(pickSavedAnswer(LIST, q, 'messenger').kind).toBe('silent');
    }
  });
  it('"đầu" (head) is not "đau" (hurt) when both are typed with accents', () => {
    const p = pickSavedAnswer(LIST, 'xăm da đầu có đau không', 'messenger');
    expect(p.kind === 'send' && p.ins.id).toBe('smp');
  });
  it('an answer switched off or for another channel is never sent', () => {
    const off = LIST.map((i) => (i.id === 'hours' ? { ...i, on: false } : i));
    expect(pickSavedAnswer(off, 'what time do you open', 'messenger').kind).toBe('silent');
    const voice = LIST.map((i) => (i.id === 'hours' ? { ...i, channels: ['voice' as const] } : i));
    expect(pickSavedAnswer(voice, 'what time do you open', 'instagram').kind).toBe('silent');
  });
});

import { defaultBrain, sanitizeBrain } from './brain-settings';
describe('rt270b the on/off switch', () => {
  it('flipping it changes only that switch; the rest of the brain is kept', () => {
    const base = defaultBrain('US');
    base.channels.chat.greeting = 'Hi from Amy';
    base.persona.agentName = 'Amy';
    const on = sanitizeBrain({ channels: { chat: { answersOnly: true } } }, base);
    expect(on.channels.chat.answersOnly).toBe(true);
    expect(on.channels.chat.greeting).toBe('Hi from Amy');
    expect(on.persona.agentName).toBe('Amy');
    expect(sanitizeBrain({ channels: { chat: { answersOnly: false } } }, on).channels.chat.answersOnly).toBe(false);
    expect(defaultBrain('US').channels.chat.answersOnly).toBe(false);
  });
});
