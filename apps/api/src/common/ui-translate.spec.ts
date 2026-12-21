import { cleanStrings, parseReply, translateStrings, _clearTranslateCache } from './ui-translate';

describe('rt545 — translating the plan link', () => {
  beforeEach(() => _clearTranslateCache());

  it('keeps only Vietnamese lines, once each, within limits', () => {
    expect(cleanStrings(['Tóm tắt', 'Summary', 'Tóm tắt', 12, 'x'.repeat(700) + 'ă', '  Báo cáo  '])).toEqual(['Tóm tắt', 'Báo cáo']);
    expect(cleanStrings('nope')).toEqual([]);
  });

  it('reads a same-length JSON array only', () => {
    expect(parseReply('```json\n["Summary","Report"]\n```', 2)).toEqual(['Summary', 'Report']);
    expect(parseReply('["Summary"]', 2)).toBeNull();
    expect(parseReply('no json', 1)).toBeNull();
  });

  it('asks once per sentence, then serves it from the cache', async () => {
    let asked = 0;
    const ask = async (_s: string, user: string) => { asked += 1; const arr = JSON.parse(user) as string[]; return { text: JSON.stringify(arr.map((x) => `EN:${x}`)) }; };
    expect(await translateStrings(['Tóm tắt', 'Báo cáo'], ask)).toEqual({ 'Tóm tắt': 'EN:Tóm tắt', 'Báo cáo': 'EN:Báo cáo' });
    expect(await translateStrings(['Tóm tắt'], ask)).toEqual({ 'Tóm tắt': 'EN:Tóm tắt' });
    expect(asked).toBe(1);
  });

  it('a bad answer leaves the lines untranslated, not wrong', async () => {
    const ask = async () => ({ text: '["only one"]' });
    expect(await translateStrings(['Tóm tắt', 'Báo cáo'], ask)).toEqual({});
  });
});
