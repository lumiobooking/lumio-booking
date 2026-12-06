import { FloodGuard, FLOOD } from './abuse-guard';
import { ownerAllowsSilence, silenceNeedsSecondLook } from './silence-check';

describe('rt320 — the chat AI does not go quiet on a question by its own choice', () => {
  it('a question, or an answer to the AI\'s own question, is looked at again', () => {
    expect(silenceNeedsSecondLook({ customer: 'how much is a gel fill?', lastBot: null, ownerTexts: [] })).toBe(true);
    expect(silenceNeedsSecondLook({ customer: 'Saturday morning works', lastBot: 'Which day suits you?', ownerTexts: [] })).toBe(true);
    expect(silenceNeedsSecondLook({ customer: 'giá sơn gel bao nhiêu vậy', lastBot: null, ownerTexts: [] })).toBe(true);
  });

  it('a goodbye, a thanks, a thumbs-up stay quiet', () => {
    for (const c of ['no thanks', 'ok cảm ơn em', '👍', 'bye']) expect(silenceNeedsSecondLook({ customer: c, lastBot: 'Anything else?', ownerTexts: [] })).toBe(false);
  });

  it('the owner\'s own "do not reply" is respected', () => {
    expect(ownerAllowsSilence(['Khách hỏi đặt lịch thì không trả lời, để nhân viên xử lý'])).toBe(true);
    expect(ownerAllowsSilence(['Do not reply to job applications'])).toBe(true);
    expect(ownerAllowsSilence(['Luôn xưng em, gọi khách là chị'])).toBe(false);
    expect(silenceNeedsSecondLook({ customer: 'cho chị đặt lịch 3h chiều mai được không', lastBot: null, ownerTexts: ['Khách hỏi đặt lịch thì đừng trả lời'] })).toBe(false);
  });
});

describe('rt320 — short repeats are a normal chat, not a flood', () => {
  it('"dạ" five times in ten minutes does not pause the AI', () => {
    const g = new FloodGuard(); let t = 0;
    for (let i = 0; i < 6; i++) { t += 60_000; expect(g.note('th1', 'dạ', t)).toBe('ok'); }
  });
  it('the same long message five times still does', () => {
    const g = new FloodGuard(); let t = 0; let last = 'ok';
    for (let i = 0; i < FLOOD.same; i++) { t += 60_000; last = g.note('th2', 'CHECK OUT MY PAGE www.spam.example', t); }
    expect(last).toBe('tripped');
    g.release('th2');
    expect(g.isPaused('th2', t)).toBe(false);
  });
  it('one thread\'s flood never pauses another thread', () => {
    const g = new FloodGuard(); let t = 0;
    for (let i = 0; i < FLOOD.same; i++) { t += 1_000; g.note('a', 'CHECK OUT MY PAGE www.spam.example', t); }
    expect(g.isPaused('a', t)).toBe(true);
    expect(g.note('b', 'hello there', t)).toBe('ok');
  });
});

import { leaksCorrection, stripLeak } from './correction-guard';
describe('rt320 — thinking aloud about pronouns is never sent', () => {
  it('the golden draft is caught, and the good part survives', () => {
    const d = 'Dạ chào chị Lan... — the customer\'s pronoun is not settled, so I must use "anh/chị" throughout. Dạ chào anh/chị Lan, em là Trang bên Lumio ạ.';
    expect(leaksCorrection(d)).toBe(true);
    expect(leaksCorrection('Dạ chào anh/chị Lan, em là Trang bên Lumio ạ. Em ghi nhận tiệm Sunny Nails ở Houston rồi ạ.')).toBe(false);
    // A normal sentence to a customer stays sendable.
    expect(leaksCorrection('I need to use your phone number to confirm the booking. I should call you back within the hour.')).toBe(false);
  });
});
