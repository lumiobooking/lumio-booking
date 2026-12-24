import { checkRecipe } from './recipe-check';
import { ADMIT, EXAMPLE, KEEP, PASS_SCORE, admitted, cleanLearned, groupOf, learnQuestion, monthOf, parseMarks, parseProposals, usable, withLearned } from './recipe-learn';

const proposal = (key: string, groups: unknown = ['NAIL', 'CAFE']) => ({ ...JSON.parse(JSON.stringify(EXAMPLE)), key, groups });

describe('rt613 the monthly refresh — asking', () => {
  it('shows the model a form that itself passes the check', () => { expect(checkRecipe(JSON.parse(JSON.stringify(EXAMPLE))).ok).toBe(true); });
  it('names the keys in use and forbids writing words', () => {
    const q = learnQuestion(['mag-cover', 'ticket']);
    expect(q).toContain('mag-cover, ticket'); expect(q).toContain('you cannot write any text yourself');
  });
  it('finds the array in a chatty reply; nonsense is no proposals', () => {
    expect(parseProposals(`Sure!\n[${JSON.stringify(proposal('a-new-one'))}]\nDone.`)).toHaveLength(1);
    expect(parseProposals('no json here')).toEqual([]); expect(parseProposals('[1,2')).toEqual([]); expect(parseProposals(null)).toEqual([]);
  });
});

describe('rt613 the monthly refresh — what survives', () => {
  it('keeps a checked proposal with a new key and a manner; drops a used key, a broken one, one with no manner, and a repeat', () => {
    const broken = proposal('broken-one'); broken.layers = broken.layers.filter((l: { role?: string }) => l.role !== 'headline');
    const out = usable([proposal('fresh-look'), proposal('ticket'), broken, proposal('no-manner', ['PETS']), proposal('fresh-look'), 'junk'], new Set(['ticket']));
    expect(out.map((x) => x.recipe.key)).toEqual(['fresh-look']); expect(out[0].groups).toEqual(['NAIL', 'CAFE']);
  });
  it('a proposal cannot smuggle words in: an invented text layer is refused, an extra field is dropped', () => {
    const a = proposal('with-words'); a.layers.push({ k: 'text', role: 'headline', text: 'GIẢM 50% CAM KẾT', face: 'display', c: 'ink', x: 100, y: 100, w: 500, h: 100, max: 80 });
    expect(usable([a], new Set())).toEqual([]);
    const b = proposal('extra-field'); b.layers[0].caption = 'Best salon in town';
    expect(JSON.stringify(usable([b], new Set()))).not.toContain('Best salon');
  });
  it('reads the marks; a reply for the wrong number of drawings is no marks', () => {
    expect(parseMarks('{"designs":[{"score":9,"bad":false},{"score":4,"bad":true}]}', 2)).toEqual([{ score: 9, bad: false }, { score: 4, bad: true }]);
    expect(parseMarks('{"designs":[{"score":9}]}', 2)).toBeNull(); expect(parseMarks('{"designs":[{"score":12}]}', 1)).toBeNull(); expect(parseMarks('fine', 1)).toBeNull();
  });
  it(`admits only drawings without a defect at ${PASS_SCORE} or more, the best ${ADMIT}`, () => {
    const out = admitted(['a', 'b', 'c', 'd', 'e'], [{ score: 9, bad: true }, { score: 8, bad: false }, { score: 7.9, bad: false }, { score: 10, bad: false }, { score: 8.5, bad: false }]);
    expect(out.map((x) => x.item)).toEqual(['d', 'e', 'b']);
    expect(admitted(['a'], [])).toEqual([]);
  });
});

describe('rt613 the monthly refresh — the stored library and what a post is offered', () => {
  const stored = (key: string, groups = ['NAIL']) => ({ recipe: proposal(key), groups, month: '2026-12', score: 9 });
  it('checks every stored recipe again on the way out, and keeps a bounded library', () => {
    const bad = stored('gone-bad'); bad.recipe.layers = [];
    expect(cleanLearned([stored('look-one'), bad, stored('look-one'), 'x']).map((l) => l.recipe.key)).toEqual(['look-one']);
    expect(cleanLearned(Array.from({ length: 30 }, (_, i) => stored(`look-n${i}`)))).toHaveLength(KEEP);
    expect(cleanLearned(null)).toEqual([]);
  });
  const opts = [{ recipe: 'a', name: 'A', compose: 'poster' }, { recipe: 'b', name: 'B', compose: 'poster' }, { recipe: 'c', name: 'C', compose: 'poster' }];
  it('puts a learned look in the LAST place on one day in three, with its recipe travelling along; two proven looks stay', () => {
    const learned = cleanLearned([stored('look-one')]);
    const out = withLearned(opts, learned, 'NAIL', 1, 3);
    expect(out.slice(0, 2)).toEqual(opts.slice(0, 2));
    expect(out[2]).toMatchObject({ recipe: 'look-one', name: 'Thẻ mời', compose: 'poster' }); expect((out[2] as { data?: { key: string } }).data?.key).toBe('look-one');
    expect(withLearned(opts, learned, 'NAIL', 1, 4)).toEqual(opts); expect(withLearned(opts, learned, 'NAIL', 1, 5)).toEqual(opts);
  });
  it('only offers a look to the trades it suits, and only when the post has the photos', () => {
    const learned = cleanLearned([stored('look-one', ['FOOD'])]);
    expect(withLearned(opts, learned, 'NAIL', 1, 3)).toEqual(opts);
    expect(withLearned(opts, learned, 'RESTAURANT', 1, 3)[2].recipe).toBe('look-one');
    const two = stored('needs-two', ['NAIL']); two.recipe.photos = [2, 2];
    expect(withLearned(opts, cleanLearned([two]), 'NAIL', 1, 3)).toEqual(opts);
  });
  it('knows each trade\'s manner, and the month', () => {
    expect(groupOf('lash')).toBe('BEAUTY'); expect(groupOf('SPA')).toBe('CALM'); expect(groupOf('fast_food')).toBe('FOOD'); expect(groupOf('DENTAL')).toBe('CLEAN'); expect(groupOf(null)).toBe('CLEAN');
    expect(monthOf(new Date('2027-01-03T00:00:00Z'))).toBe('2027-01');
  });
});
