import { balancedLines, inkForFill } from './design-draw';

// rt591: type set like a designer's — no lone last word, ink that reads on the salon's colour.
const m = (t: string) => t.length * 10;

describe('balanced headline lines', () => {
  it('evens out the lines instead of leaving one word alone', () => {
    // greedy at 200px: "Phở bò tái nạm gầu" + "đặc biệt"… ; balanced keeps 2 lines, the last fuller
    const greedy = ['Weekday Special Monday', 'only'];
    const got = balancedLines(m, 'Weekday Special Monday only', 230, 3);
    expect(got).toHaveLength(2);
    expect(got[got.length - 1].split(' ').length).toBeGreaterThan(1);
    expect(got).not.toEqual(greedy);
  });
  it('a short headline stays on one line', () => {
    expect(balancedLines(m, 'New Collection', 400, 3)).toEqual(['New Collection']);
  });
  it('never more than the limit', () => {
    expect(balancedLines(m, 'a b c d e f g h i j k l m n o p', 30, 3)).toHaveLength(3);
  });
});

describe('ink on the salon colour', () => {
  it('white on deep colours, dark on light ones', () => {
    expect(inkForFill('#9F1239')).toBe('#FFFFFF');
    expect(inkForFill('#C2410C')).toBe('#FFFFFF');
    expect(inkForFill('#FDE68A')).toBe('#14171F');
    expect(inkForFill('#F5D0E0')).toBe('#14171F');
  });
});
