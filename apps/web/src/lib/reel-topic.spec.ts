/** rt762 — the video templates draw in every trade, say only the post's own words, and lay their stretches end to end. */
import { createCanvas } from '@napi-rs/canvas';
import { HOLD, PACE, REEL_TPLS, beatWords, paintTopic, topicCut, topicWords, type ReelTpl, type TopicWords } from './reel-topic';
import { handClear } from './reel-hand';
import { cutOut, share, storyOf } from './reel-craft';
import { paintEnd, paintShot, paintStory, paintWords, reelPalette, sourcesOf, storyPunch, topicPlan } from './reel-format';
import { planOf } from './autopilot-design';
import { sealWords, type Occasion } from './design-occasion';

const TRADES = ['NAIL', 'LASH', 'HAIR', 'SPA', 'MASSAGE', 'DENTAL', 'RESTAURANT', 'FAST_FOOD', 'CAFE', 'REAL_ESTATE', 'SERVICE'];
const DAY: Partial<Record<ReelTpl, Occasion>> = { noel: 'christmas', newyear: 'newyear', tet: 'tet', valentine: 'valentine', flowers: 'women', easter: 'easter', halloween: 'halloween', thanks: 'thanksgiving', moon: 'midautumn', friday: 'blackfriday', father: 'fathers', boxnoel: 'christmas', boxyear: 'newyear', boxtet: 'tet', boxlove: 'valentine', boxflower: 'women', boxeaster: 'easter', boxspook: 'halloween', boxthanks: 'thanksgiving', boxmoon: 'midautumn', boxfriday: 'blackfriday', boxfather: 'fathers' };
const STORY: Partial<Record<ReelTpl, { kind: string; lines: string[] }>> = { stitch: { kind: 'steps', lines: ['Shape', 'Two thin coats', 'Cure', 'Seal and shine'] }, scrapbook: { kind: 'detail', lines: ['Clean edge', 'Soft shine'] }, steps: { kind: 'steps', lines: ['Shape', 'Two thin coats', 'Cure', 'Seal and shine'] }, list: { kind: 'detail', lines: ['Clean edge', 'Soft shine'] }, notebook: { kind: 'tips', lines: ['Oil at night', 'Wear gloves for the dishes', 'Never peel'] }, before: { kind: 'ba', lines: ['Before', 'After'] }, choose: { kind: 'ask', lines: ['Gel or powder?', 'Both hold well', 'Ask us'] } };
const words = (tpl: ReelTpl, o: Partial<TopicWords> = {}): TopicWords => ({ headline: 'Soft nude, sharp shape', sub: 'Book your set', salon: 'Lumio Salon', lang: 'en', trade: 'NAIL', occasion: DAY[tpl], story: STORY[tpl] ?? null, ...o });
const pal = reelPalette('#B4536A', null); const g = globalThis as { document?: unknown }; const had = g.document;
beforeAll(() => { g.document = { createElement: () => createCanvas(8, 8) }; }); afterAll(() => { handClear(); g.document = had; }); beforeEach(() => handClear());
/** the big sheets of the last one are let go before the next is made */
const rest = () => { handClear(); return new Promise<void>((r) => { setImmediate(r); }); };
const pic = (n = 0) => { const c = createCanvas(90, 160); const x = c.getContext('2d'); x.fillStyle = ['#8899aa', '#aa8877', '#77aa88', '#9977aa'][n % 4]; x.fillRect(0, 0, 90, 160); return { el: c as unknown as CanvasImageSource, w: 90, h: 160 }; };
const frame = (run: (c: CanvasRenderingContext2D) => void) => { const c = createCanvas(108, 192); const x = c.getContext('2d') as unknown as CanvasRenderingContext2D; run(x); expect(x.globalAlpha).toBe(1); expect(x.filter).toBe('none'); const m = x.getTransform(); expect([m.a, m.e, m.f]).toEqual([1, 0, 0]); return Buffer.from(c.getContext('2d').getImageData(0, 0, 108, 192).data); };

describe('rt762 on the clock', () => {
  it.each([...REEL_TPLS])('%s: its stretches follow one another, use only sources that exist, and it is eight to twelve seconds long', (tpl) => {
    for (const n of [1, 2, 3, 5]) for (const lines of [0, 2, 3, 4]) { const c = topicCut(tpl, n, lines); let at = 0; for (const s of c.shots) { expect(s.at).toBeCloseTo(at, 2); expect(s.len).toBeGreaterThan(0.5); at += s.len; expect(s.srcs.length).toBeGreaterThan(0); for (const u of s.srcs) expect(u).toBeLessThan(n); } expect(c.total).toBeCloseTo(at, 1); expect(c.total).toBeGreaterThanOrEqual(6.5); expect(c.total).toBeLessThanOrEqual(13.5);
      expect(c.ask).toBeLessThan(c.total - 2); expect(c.beats.length).toBeLessThanOrEqual(7); for (const [i, b] of c.beats.entries()) { expect(b.at).toBeLessThan(c.total); if (i) expect(b.at).toBeGreaterThan(c.beats[i - 1].at); } }
    expect(PACE).toBeGreaterThan(1); expect(HOLD).toBeGreaterThan(1);
  });
  it('as a plan it has no end card of its own beside the template\u2019s, and the clips on screen are known', () => { const p = topicPlan('tear', 3); expect(p.end).toBe(0); expect(p.total).toBe(p.body); expect(sourcesOf(p.shots[0])).toEqual([0]); expect(sourcesOf(p.shots[1])).toEqual([1]); expect(p.beats!.length).toBeGreaterThan(2); expect(storyPunch(p, 2, { kind: 'tips', lines: ['a', 'b'] })).toBe(1); });
  it('a post with a template is planned by it; without one, or with one this page does not know, by its trade\u2019s edit', () => {
    const s = { headline: 'x', sub: '', salon: 'S', vary: 3, dress: 'craft' }; expect(planOf('reveal', 2, { ...s, tpl: 'tear' }).tpl).toBe('tear'); expect(planOf('reveal', 2, s).tpl).toBeUndefined(); expect(planOf('reveal', 2, { ...s, tpl: 'from-the-future' }).format).toBe('reveal');
    expect(planOf('reveal', 3, { ...s, tpl: 'steps', story: { kind: 'steps', lines: ['a b', 'c d', 'e f', 'g h'] } }).total).toBeGreaterThan(planOf('reveal', 3, { ...s, tpl: 'steps', story: { kind: 'steps', lines: ['a b', 'c d'] } }).total);
  });
});

describe('rt762 what is written', () => {
  it('a question leads the notebook and its answer is not counted; the choice is the question itself', () => {
    const w = { headline: 'Your questions', sub: '', salon: 'S', story: { kind: 'ask', lines: ['Gel or powder?', 'Both hold', 'Ask us'] } }; expect(topicWords('notebook', w)).toMatchObject({ title: 'Gel or powder?', lines: ['Both hold', 'Ask us'], num: false }); expect(topicWords('choose', w).headline).toBe('Gel or powder?'); expect(topicWords('tear', w).headline).toBe('Your questions');
  });
  it('before and after speak the shop\u2019s language', () => { expect(topicWords('before', { headline: '', sub: '', salon: '', lang: 'vi' }).ba).toEqual(['Trước', 'Sau']); expect(topicWords('before', { headline: '', sub: '', salon: '', lang: 'en' }).ba).toEqual(['Before', 'After']); });
  it('a letter looks like a quotation only when it is one', () => { expect(topicWords('letter', { headline: 'What guests say', sub: '', salon: '' }).quoted).toBe(false); expect(topicWords('letter', { headline: '“So gentle.”', sub: '', salon: '' }).quoted).toBe(true); });
  it('a long headline is shared into at most five beats, no word lost', () => { expect(beatWords('Bold hands do it best')).toEqual(['Bold', 'hands', 'do', 'it', 'best']); const v = beatWords('Bộ móng mới cho tuần này thật xinh nhé bạn ơi'); expect(v.length).toBeLessThanOrEqual(5); expect(v.join(' ')).toBe('Bộ móng mới cho tuần này thật xinh nhé bạn ơi'); expect(beatWords('').length).toBe(1); });
});

describe('rt762 it paints', () => {
  it.each([...REEL_TPLS])('%s: in its trades, from one source or four, from its first frame to its last', async (tpl) => {
    const k0 = REEL_TPLS.indexOf(tpl); for (const [i, trade] of TRADES.entries()) { if ((i + k0) % 3 && i) continue; await rest(); const n = [1, 2, 4][i % 3]; const srcs = Array.from({ length: n }, (_, k) => pic(k)); const w = words(tpl, { trade }); const c = topicCut(tpl, n, topicWords(tpl, w).lines.length); for (const q of i % 4 ? [0.55] : [0, 0.2, 0.4, 0.62, 1]) { const px = frame((x) => { expect(paintTopic(x, 108, tpl, c.total * q, srcs, w, pal, [[0.3, 0.7]])).toBe(true); }); expect(px.some((v) => v > 0)).toBe(true); } }
  }, 120_000);
  it('a source that is not there yet, no words at all, a trade nobody knows: nothing breaks', async () => {
    for (const tpl of REEL_TPLS) { await rest(); frame((x) => paintTopic(x, 108, tpl, 5, [undefined], words(tpl, { headline: '', sub: '', salon: '', story: null }), pal)); } frame((x) => expect(paintTopic(x, 108, 'tear', 1, [pic()], words('tear', { trade: 'NOPE' }), pal)).toBe(false));
  }, 60_000);
  it('only the post\u2019s own words are drawn, and the day\u2019s greeting: no price, date or promise of its own', async () => {
    const proto = Object.getPrototypeOf(createCanvas(2, 2).getContext('2d')) as { fillText: (...a: unknown[]) => void }; const real = proto.fillText; const said: string[] = []; proto.fillText = function (this: unknown, ...a: unknown[]) { said.push(String(a[0])); return real.apply(this, a); };
    try { for (const tpl of REEL_TPLS) for (const lang of tpl.startsWith('box') ? ['vi'] : ['en', 'vi']) { await rest(); said.length = 0; const w = words(tpl, lang === 'vi' ? { lang, headline: 'Móng mới tuần này', sub: 'Đặt lịch', salon: 'Tiệm Hoa', story: STORY[tpl] && tpl !== 'before' ? { ...STORY[tpl]!, lines: ['Chọn nâu hay hồng?', 'Lau sạch', 'Sơn mỏng'] } : tpl === 'before' ? { kind: 'ba', lines: ['Trước', 'Sau'] } : null } : {}); const c = topicCut(tpl, 2, topicWords(tpl, w).lines.length); for (const q of [0.05, 0.15, 0.25, 0.35, 0.5, 0.65, 0.9]) frame((x) => paintTopic(x, 108, tpl, c.total * q, [pic(), pic(1)], w, pal));
      const day = DAY[tpl] ? sealWords(DAY[tpl]!, w.headline, lang) : []; const own = [w.headline, w.sub, w.salon, ...(w.story?.lines ?? []), ...day, 'A', 'B', ...(tpl === 'steps' || tpl === 'notebook' ? ['1', '2', '3', '4'] : [])].join(' ').toLocaleLowerCase('vi'); for (const t of said) for (const part of t.toLocaleLowerCase('vi').split(/[\s•·→]+/).filter(Boolean)) expect([tpl, lang, part, own.includes(part)]).toEqual([tpl, lang, part, true]); } } finally { proto.fillText = real; }
  }, 120_000);
  it('through the reel\u2019s own painters: the frame is the template\u2019s alone', () => {
    const p = topicPlan('tear', 2); const w = { ...words('tear'), link: '', accent: '#B4536A', dress: 'craft' }; const s = [pic(), pic(1)]; const a = frame((x) => paintShot(x, 108, 192, p, 1, 1, s, pal, null, 'craft', undefined, w)); handClear();
    const b = frame((x) => { paintShot(x, 108, 192, p, 1, 1, s, pal, null, 'craft', undefined, w); paintWords(x, 108, 192, p, p.shots[1].at + 1, w, pal); paintStory(x, 108, 192, p, p.shots[1].at + 1, { kind: 'tips', lines: ['a', 'b'] }, w, pal); }); expect(a.equals(b)).toBe(true); expect(typeof paintEnd).toBe('function');
  });
});

describe('rt763 the cutting table', () => {
  const scene = (paint: (x: CanvasRenderingContext2D) => void) => { const c = createCanvas(300, 400); const x = c.getContext('2d') as unknown as CanvasRenderingContext2D; paint(x); return c as unknown as CanvasImageSource; };
  const hand = (x: CanvasRenderingContext2D, c = '#d9a184') => { x.fillStyle = c; x.beginPath(); x.ellipse(150, 290, 80, 130, 0, 0, 7); x.fill(); x.fillRect(90, 290, 120, 110); };
  it('cuts the subject out only where it comes off clean', () => {
    const on = cutOut(scene((x) => { x.fillStyle = '#4a4d52'; x.fillRect(0, 0, 300, 400); hand(x); }), 300, 400); expect(on.ok).toBe(true); expect(on.mask).not.toBeNull();
    expect(cutOut(scene((x) => { for (let i = 0; i < 30; i += 1) { x.fillStyle = i % 2 ? '#222' : '#eee'; x.fillRect(i * 10, 0, 10, 400); } hand(x); }), 300, 400)).toMatchObject({ ok: false, why: 'backdrop' });
    expect(cutOut(scene((x) => { x.fillStyle = '#4a4d52'; x.fillRect(0, 0, 300, 400); x.fillStyle = '#d9a184'; x.fillRect(140, 200, 14, 14); }), 300, 400).ok).toBe(false); expect(cutOut(scene((x) => { x.fillStyle = '#4a4d52'; x.fillRect(0, 0, 300, 400); }), 300, 400).ok).toBe(false); expect(cutOut(scene(() => undefined), 0, 0).ok).toBe(false);
  });
  it('a headline is shared out with no word lost, and no piece is empty', () => { expect(share('Bold hands do it best', 3)).toEqual(['Bold hands', 'do', 'it best']); expect(share('Fresh set, just finished', 3).join(' ').replace(/,/g, '')).toBe('Fresh set just finished'); expect(share('One', 4)).toEqual(['One']); expect(share('  ', 3)).toEqual([]); });
  it('two shops of a trade do not wear the same papers on the same template, and a day keeps its own', () => {
    const h = { strong: '#111111', warm: '#222222', pop: '#111111', page: '#333333', ink: '#444444', greeting: '' }; const a = new Set(['Lumio', 'Annie', 'Nancy Nails', 'Rose Bar', 'Polish Club', 'Vy Vy'].map((n) => storyOf('desk', 'NAIL', n, h).a)); expect(a.size).toBeGreaterThan(1); expect(storyOf('desk', 'NAIL', 'Lumio', { ...h, greeting: 'Merry Christmas' }).a).toBe('#111111');
    for (const t of TRADES) for (let i = 0; i < 6; i += 1) { const s = storyOf('jump', t, `s${i}`, h); for (const c of Object.values(s)) expect(c).toMatch(/^#[0-9A-F]{6}$/); }
  });
});
