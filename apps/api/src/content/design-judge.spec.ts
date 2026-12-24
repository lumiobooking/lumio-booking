import { judgeQuestion, mayJudge, parseVerdict, pickBest } from './design-judge';

describe('rt609 the best of the drawn looks', () => {
  it('takes the highest score', () => { expect(pickBest([6, 9, 7], [false, false, false])).toBe(1); });
  it('never takes a look with a defect while a clean one exists, however high it scored', () => {
    expect(pickBest([9, 6, 7], [true, false, false])).toBe(2);
  });
  it('takes the highest when every look has a defect', () => { expect(pickBest([4, 6, 5], [true, true, true])).toBe(1); });
  it('keeps the earlier look on a tie', () => { expect(pickBest([8, 8, 8], [false, false, false])).toBe(0); });
});

describe('rt609 reading the answer', () => {
  const ok = '{"designs":[{"score":6,"bad":false},{"score":8.5,"bad":false},{"score":9,"bad":true}],"why":"Móng rõ, chữ dễ đọc."}';
  it('reads scores, defects and the reason, and picks from them — not from a "pick" the model volunteers', () => {
    const v = parseVerdict(`Here you go:\n${ok.replace('}]', '}],"pick":2')}`, 3)!;
    expect(v.pick).toBe(1); expect(v.scores).toEqual([6, 8.5, 9]); expect(v.bad).toEqual([false, false, true]);
    expect(v.why).toBe('Móng rõ, chữ dễ đọc.');
  });
  it('is no verdict when the count is wrong, a score is out of range, or it is not JSON', () => {
    expect(parseVerdict(ok, 2)).toBeNull();
    expect(parseVerdict('{"designs":[{"score":11},{"score":5}]}', 2)).toBeNull();
    expect(parseVerdict('{"designs":[{"score":"high"},{"score":5}]}', 2)).toBeNull();
    expect(parseVerdict('the second one', 3)).toBeNull();
    expect(parseVerdict(null, 3)).toBeNull();
  });
  it('strips a national flag from the reason and keeps it short', () => {
    const v = parseVerdict(`{"designs":[{"score":7},{"score":5}],"why":"Đẹp \u{1F1FB}\u{1F1F3} ${'x'.repeat(300)}"}`, 2)!;
    expect(v.why).not.toMatch(/[\u{1F1E6}-\u{1F1FF}]/u); expect(v.why.length).toBeLessThanOrEqual(140);
  });
  it('asks about every picture, by number, and for one JSON object', () => {
    const q = judgeQuestion('nail salon', 3);
    expect(q).toContain('3 finished designs'); expect(q).toContain('0 to 2'); expect(q).toContain('"designs"');
  });
});

describe('rt609 which posts are looked at', () => {
  const spec = { kind: 'photo', options: [{}, {}, {}], rendered: ['https://m/1.jpg', 'https://m/2.jpg', 'https://m/3.jpg'] };
  it('a finished drawing with all its looks, still editable', () => {
    expect(mayJudge({ status: 'draft', designState: 'done', designSpec: spec })).toHaveLength(3);
    expect(mayJudge({ status: 'scheduled', designState: 'done', designSpec: spec })).toHaveLength(3);
  });
  it('never twice: a post that already has a verdict is left alone', () => {
    expect(mayJudge({ status: 'draft', designState: 'done', designSpec: { ...spec, judge: { pick: 1 } } })).toBeNull();
  });
  it('never over a person: a look the team picked stays', () => {
    expect(mayJudge({ status: 'draft', designState: 'done', designSpec: { ...spec, pickedBy: 'team' } })).toBeNull();
  });
  it('not while drawing, not once posted, not a reel, not a single look, not a missing picture', () => {
    expect(mayJudge({ status: 'draft', designState: 'todo', designSpec: spec })).toBeNull();
    expect(mayJudge({ status: 'posted', designState: 'done', designSpec: spec })).toBeNull();
    expect(mayJudge({ status: 'draft', designState: 'done', designSpec: { ...spec, kind: 'reel' } })).toBeNull();
    expect(mayJudge({ status: 'draft', designState: 'done', designSpec: { kind: 'photo', options: [{}], rendered: ['https://m/1.jpg'] } })).toBeNull();
    expect(mayJudge({ status: 'draft', designState: 'done', designSpec: { ...spec, rendered: ['https://m/1.jpg', null, 'https://m/3.jpg'] } })).toBeNull();
  });
});

describe('rt617 the reason never leans on a design\u2019s number', () => {
  it('"Thiết kế 0 để móng tay nổi bật" reads as "Mẫu này để móng tay nổi bật"', () => {
    const v = parseVerdict('{"designs":[{"score":9},{"score":5}],"why":"Thiết kế 0 để móng tay nổi bật, chữ rõ ràng."}', 2)!;
    expect(v.why).toBe('Mẫu này để móng tay nổi bật, chữ rõ ràng.');
    expect(parseVerdict('{"designs":[{"score":9},{"score":5}],"why":"Design #1 keeps the nails clear."}', 2)!.why).toBe('Mẫu này keeps the nails clear.');
  });
});
