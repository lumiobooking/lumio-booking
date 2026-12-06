import { SentenceCutter } from './stream-reply';

describe('rt322 — a streamed sentence is not cut at an abbreviation', () => {
  it('"9 a.m." and "Dr." stay inside their sentence', () => {
    const c = new SentenceCutter();
    const out = [...c.push('We open at 9 a.m. on Saturday and Dr. Lee is in. '), ...c.push('Would you like a time? ')];
    expect(out).toEqual(['We open at 9 a.m. on Saturday and Dr. Lee is in.', 'Would you like a time?']);
  });
  it('the salon address with "Ste." reads as one sentence', () => {
    const c = new SentenceCutter();
    expect(c.push('We are at 5900 Balcones Dr. Ste. 100 in Austin. ')).toEqual(['We are at 5900 Balcones Dr. Ste. 100 in Austin.']);
  });
  it('ordinary sentences are still cut as they come', () => {
    const c = new SentenceCutter();
    expect(c.push('Sure, I can help with that. Which day works for you? ')).toEqual(['Sure, I can help with that.', 'Which day works for you?']);
  });
});
