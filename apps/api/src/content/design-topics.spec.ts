/** rt740 — templates by event, subject and trade: twenty purposes, three sheets each, in the hand of eleven trades. */
import { TOPIC_TRADES, purposeOf, topicLooks, topicRefs } from './design-topics';
import { recipesFor, suitsCount } from './design-recipes';
import { MONTH_SLOTS } from '../growth/content-calendar';
import { TOPIC_PURPOSES, TOPIC_RECIPES } from '../../../web/src/lib/design-recipes-topic';
import { ART } from '../../../web/src/lib/design-art';
import { lockSettings } from '../../../web/src/lib/design-hand';
import { OCCASIONS } from '../../../web/src/lib/design-occasion';
import { GRID_SAFE_X, SHEET, greetingLine, legible, viFace, wordsFor, type Layer } from '../../../web/src/lib/design-recipe';

const purpose = (k: string) => k.split('-')[0];
describe('rt740 the library', () => {
  it('twenty purposes for every trade, ten of them days of the year, three sheets each', () => {
    expect(TOPIC_PURPOSES).toHaveLength(20); expect(TOPIC_PURPOSES.filter((p) => p.event)).toHaveLength(10); expect(TOPIC_TRADES).toHaveLength(11);
    for (const t of TOPIC_TRADES) { const r = topicRefs(t); expect(r).toHaveLength(60); expect(new Set(r.map((x) => purpose(x.key))).size).toBe(20); }
    expect(new Set(TOPIC_RECIPES.map((r) => r.key)).size).toBe(660);
  });
  it('no two sheets of the library are the same drawing', () => { expect(new Set(TOPIC_RECIPES.map((r) => JSON.stringify(r.layers))).size).toBe(660); });
  it('each trade shows its own tools, never another trade\'s', () => {
    const TOOLS: Record<string, string[]> = { nail: ['polish', 'nail'], lash: ['lash', 'comb'], hair: ['shears', 'comb'], spa: ['sprig', 'stones', 'candle'], massage: ['stones', 'towel', 'drop'], dental: ['tooth', 'brush'], rest: ['bowl', 'chopsticks', 'chili'], fast: ['burger', 'fries', 'glass'], cafe: ['cup', 'bean', 'glass'], home: ['house', 'key', 'mapspot'], serv: ['wrench', 'gear', 'hand'] };
    const every = new Set(Object.values(TOOLS).flat());
    for (const r of TOPIC_RECIPES) for (const l of [...r.layers, ...r.wide]) if (l.k === 'art') { expect(ART[l.s]).toBeDefined(); if (every.has(l.s)) expect(TOOLS[r.key.split('-')[1]]).toContain(l.s); }
  });
  it('an event sheet says its day itself; a subject sheet never does; nothing else can be printed', () => {
    for (const r of TOPIC_RECIPES) {
      const said = r.layers.filter((l): l is Extract<Layer, { k: 'text' }> => l.k === 'text').map((l) => l.role);
      expect(said.some((x) => x === 'greeting' || x === 'event')).toBe(!!r.event);
      for (const x of said) expect(['headline', 'cta', 'salon', 'link', 'greet', 'event', 'greeting']).toContain(x);
    }
  });
  it('feed type stays inside the band Facebook\'s grid keeps', () => {
    const lo = SHEET.w * GRID_SAFE_X; const hi = SHEET.w * (1 - GRID_SAFE_X);
    for (const r of TOPIC_RECIPES) for (const l of r.layers) if (l.k === 'text' && Math.abs(l.rot ?? 0) !== 90) { expect(l.x).toBeGreaterThanOrEqual(lo); expect(l.x + l.w).toBeLessThanOrEqual(hi); }
  });
});

describe('rt740 the greeting is the day\'s own, in the shop\'s language', () => {
  const w = { headline: 'x', sub: 'x', salon: 'x', link: '', accent: '#000000' };
  it('reads as a person would write it', () => {
    expect(wordsFor('greeting', { ...w, occasion: 'christmas', lang: 'en' })).toBe('Merry Christmas'); expect(wordsFor('greeting', { ...w, occasion: 'midautumn', lang: 'en' })).toBe('Happy Mid-Autumn');
    expect(wordsFor('greeting', { ...w, occasion: 'tet', lang: 'vi' })).toBe('Chúc mừng năm mới'); expect(wordsFor('greeting', { ...w, occasion: 'mothers', lang: 'fr' })).toBe('Bonne fête des mères'); expect(greetingLine('valentine', 'Mừng', 'VALENTINE')).toBe('Mừng Valentine');
  });
  it('and is empty when the post is for no day', () => { for (const r of ['greet', 'event', 'greeting'] as const) expect(wordsFor(r, w)).toBe(''); });
});

describe('rt740 the post chooses its sheets', () => {
  it('its day first, else its subject; every subject of the route has sheets; an unknown one has none', () => {
    expect(purposeOf('tet', 'offer')).toBe('tet'); expect(purposeOf(null, 'offer')).toBe('uudai'); expect(purposeOf(null, null)).toBeNull();
    for (const s of MONTH_SLOTS) expect(TOPIC_PURPOSES.map((p) => p.key)).toContain(purposeOf(null, s.slot));
    for (const o of OCCASIONS) { const p = purposeOf(o, 'offer'); if (o === 'fathers') expect(p).toBeNull(); else expect(TOPIC_PURPOSES.find((x) => x.key === p)?.event).toBe(true); }
  });
  it('a Christmas post of any trade is offered two Christmas sheets of its trade and one of the trade\'s own looks', () => {
    for (const t of TOPIC_TRADES) { const got = recipesFor(t, 1, 5, { id: 'shop' }, 1, 'noel'); expect(got).toHaveLength(3); expect(got.slice(0, 2).every((r) => purpose(r.key) === 'noel')).toBe(true); expect(purpose(got[2].key)).not.toBe('noel'); expect(topicRefs(t).map((r) => r.key)).toEqual(expect.arrayContaining(got.slice(0, 2).map((r) => r.key))); }
  });
  it('without a purpose nothing changes, and a day\'s sheet never turns up on an ordinary post', () => {
    const made = new Set(topicRefs('NAIL').map((r) => r.key));
    for (let d = 0; d < 60; d += 1) for (const r of recipesFor('NAIL', 1, d, { id: 's' })) expect(made.has(r.key)).toBe(false);
  });
  it('salons of one trade do not all open a day on the same sheet', () => {
    const first = new Set(Array.from({ length: 30 }, (_, i) => recipesFor('NAIL', 1, 3, { id: `salon-${i}` }, 1, 'noel')[0].key)); expect(first.size).toBe(3);
  });
  it('a salon is not offered again what it wore or was just offered', () => {
    const one = recipesFor('NAIL', 1, 3, { id: 's' }, 1, 'tet').map((r) => r.key); const two = recipesFor('NAIL', 1, 4, { id: 's', looks: one }, 1, 'tet').map((r) => r.key);
    expect(two.some((k) => one.includes(k))).toBe(false); expect(two).toHaveLength(3);
  });
  it('only sheets that stand up in a post of that many pictures', () => {
    for (const n of [2, 3, 4, 5, 6]) for (const p of TOPIC_PURPOSES) for (const r of topicLooks('CAFE', p.key, { suits: (k) => suitsCount(k, n), photos: n })) expect(suitsCount(r.key, n)).toBe(true);
  });
  it('an unknown trade wears the general service set, never nails', () => { expect(topicRefs('SOMETHING').every((r) => r.key.split('-')[1] === 'serv')).toBe(true); });
});

describe('rt741 a sheet looks made by hand, not stamped out', () => {
  type L = Record<string, unknown> & { k: string };
  const every = TOPIC_RECIPES.map((r) => [r.key, r.layers as unknown as L[], r.wide as unknown as L[]] as const);
  it('every sheet: the headline is a lock-up, at least three things on it are cut, torn, taped, drawn or printed, and it is scanned in last', () => {
    for (const [, feed, wide] of every) for (const ls of [feed, wide]) {
      expect(ls.find((l) => l.role === 'headline')?.lock).toBeTruthy(); expect(ls[ls.length - 1].k).toBe('scan');
      expect(ls.filter((l) => l.cut || l.torn || l.ink || ['window', 'burst', 'tape', 'pen', 'stamp', 'paper', 'rays'].includes(l.k)).length).toBeGreaterThanOrEqual(3);
    }
  });
  it('no two of a trade\'s three sheets for one purpose are built the same way', () => {
    const build = (ls: L[]) => ls.map((l) => l.k).join(' '); const by = new Map<string, string[]>();
    for (const [key, feed] of every) { const p = key.replace(/-[abc]$/, ''); by.set(p, [...(by.get(p) ?? []), build(feed)]); }
    for (const b of by.values()) expect(new Set(b).size).toBe(3);
  });
  it('a Vietnamese word is never split between a large and a small line', () => {
    const lines = (t: string) => lockSettings(t).map((s) => s.map((l) => l.t));
    for (const [t, words] of [['Cảm ơn bạn đã ghé', ['Cảm ơn']], ['Tuần này đi cùng bạn', ['Tuần này']], ['Khách quay lại cùng chị gái', ['quay lại', 'chị gái']], ['Bạn sẽ chọn kiểu nào?', ['kiểu nào?']], ['Màu mùa xuân', ['mùa xuân']]] as const) expect(lines(t).some((s) => words.every((x) => s.some((l) => l.includes(x))))).toBe(true);
    expect(lines('Cảm ơn bạn đã ghé').every((s) => s.some((l) => l.includes('Cảm ơn')))).toBe(true);
  });
  it('a lock-up says every word of the headline, once, in order', () => {
    for (const t of ['Holiday plans start here', 'One day only this year', 'Chỉ một ngày trong năm', 'Vì sao da đầu khô ngứa khi trời lạnh và cách chăm tại nhà', 'Hi', 'the of a']) for (const s of lockSettings(t)) { expect(s.map((l) => l.t).join(' ')).toBe(t); expect(s.some((l) => l.big)).toBe(true); }
  });
  it('type that would sink into what it lies on is brought out; type that reads is left alone', () => {
    expect(legible('#D3A98B', [140, 106, 79], 3)).not.toBe('#D3A98B'); expect(legible('#FFF6E6', [20, 20, 20], 3)).toBe('#FFF6E6'); expect(legible('#9C4A2B', [197, 143, 92], 3)).toMatch(/^#[0-9a-f]{6}$/); expect(legible('accent', [0, 0, 0], 3)).toBe('accent');
  });
  it('a long Vietnamese line is not set in the brush or the marker', () => {
    expect(viFace('brush', 'Vì sao da đầu khô ngứa khi trời lạnh', 'headline')).toBe('softItalic'); expect(viFace('marker', 'Đặt lịch', 'cta')).toBe('hand');
    expect(viFace('brush', 'Three ways to make it last longer', 'headline')).toBe('brush'); expect(viFace('brush', 'Chúc mừng năm mới', 'greeting')).toBe('brush');
  });
});
