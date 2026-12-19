import { cleanHouseVideo, cleanKnobs, splitRecipe } from './av.brain';
import { materialize, type MaterializeCtx } from './core/materialize';
import type { AiPlan } from './core/script';
import type { TWord } from './core/analyze';

const W = (rows: Array<[string, number, number]>): TWord[] => rows.map(([text, startMs, endMs]) => ({ text, startMs, endMs }));
const WORDS = W([['Hello', 500, 900], ['book', 1000, 1400], ['your', 1450, 1700], ['brows', 1750, 2200], ['today', 3500, 4000], ['now', 4100, 4500]]);
const ctx = (over: Partial<MaterializeCtx> = {}): MaterializeCtx => ({
  sources: [{ id: 'src1', footageId: 'f1', durationMs: 6000, words: WORDS }],
  language: 'en', targetSec: 30,
  brand: { name: 'Brow Studio', primary: '#111111', secondary: '#FFFFFF', font: 'Be Vietnam Pro', logoRef: null, phone: '', address: '', cta: 'Book now' },
  library: { music: new Set<string>(), sfx: new Set<string>() },
  ...over,
});
const plan = (): AiPlan => ({
  title: 'Brows', hookText: '',
  scenes: [
    { role: 'hook', label: 'a', clips: [{ source: 0, startMs: 400, endMs: 2300 }] },
    { role: 'body', label: 'b', transition: 'flash', clips: [{ source: 0, startMs: 3400, endMs: 4600 }] },
  ],
  keywords: [], captionFixes: [],
  caption: { enabled: true, preset: 'highlight', position: 'bottom', sizeScale: 1, uppercase: true, maxWordsPerLine: 3 },
  music: { assetId: '', volume: 0.5 }, sfx: [], logo: { show: false, position: 'tr', scale: 0.16 },
  cta: { enabled: false, headline: '', subline: '', durationMs: 3000 },
  callouts: [], subtitles2: [], montage: false, dropRanges: [], voiceVolume: 1,
  look: { preset: 'none', brightness: 1, contrast: 1, saturation: 1 }, stickers: [], particles: [],
  enhance: { sharpen: 0, denoise: 0, stabilize: false, voice: false, strong: false }, notes: '',
} as unknown as AiPlan);

describe('rt522 the sample video steers the AI video editor', () => {
  it('reads the video part of the knobs and drops unknown values', () => {
    const v = cleanHouseVideo({ caption: 'pill', position: 'middle', uppercase: false, font: 'display', color: '#ffeedd', highlight: 'red', transitions: ['whip', 'nope', 'zoom'], jumpZoom: true });
    expect(v).toEqual({ caption: 'pill', position: 'middle', uppercase: false, font: 'display', color: '#FFEEDD', transitions: ['whip', 'zoom'], jumpZoom: true });
    expect(cleanHouseVideo({ caption: 'x' })).toBeUndefined();
    const { knobs } = splitRecipe('Phụ đề hộp kem ở giữa; cắt nhanh.\nKNOBS: {"pace":"fast","video":{"caption":"pill","transitions":["whip"]}}');
    expect(knobs.video).toEqual({ caption: 'pill', transitions: ['whip'] });
    expect(cleanKnobs({ video: 'junk' }).video).toBeUndefined();
  });

  it('first build takes captions, font, colours, transitions and jump zoom from the sample', () => {
    const r = materialize(plan(), ctx({ house: { caption: 'pill', position: 'middle', uppercase: false, font: 'display', color: '#FFEEDD', highlight: '#FF3366', transitions: ['whip'], jumpZoom: true } }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const st = r.script.captions.style;
    expect([st.preset, st.position, st.uppercase, st.font, st.color, st.highlightColor]).toEqual(['pill', 'middle', false, 'Anton', '#FFEEDD', '#FF3366']);
    expect(r.script.scenes[1].transition).toBe('whip');
    expect(r.script.meta.jumpZoom).toBe(true);
  });

  it('without samples the director’s choice stands; later edits are not overridden', () => {
    const a = materialize(plan(), ctx());
    expect(a.ok && a.script.captions.style.preset).toBe('highlight');
    expect(a.ok && a.script.scenes[1].transition).toBe('flash');
    if (!a.ok) return;
    const b = materialize(plan(), ctx({ base: a.script, house: { caption: 'pill', transitions: ['whip'] } }));
    expect(b.ok && b.script.captions.style.preset).toBe('highlight');
    expect(b.ok && b.script.scenes[1].transition).toBe('flash');
  });

  it('rt523: a board sample alternates framed-card scenes with full ones, only on 9:16', () => {
    const r = materialize(plan(), ctx({ house: { board: true } }));
    expect(r.ok && r.script.scenes.map((x) => x.layout)).toEqual(['board', 'full']);
    const wide = materialize(plan(), ctx({ aspect: '16:9', house: { board: true } }));
    expect(wide.ok && wide.script.scenes.map((x) => x.layout)).toEqual(['full', 'full']);
    expect(cleanHouseVideo({ board: true })).toEqual({ board: true });
  });

  it('rt523: "Dựng lại theo mẫu" applies the sample over an existing cut', () => {
    const a = materialize(plan(), ctx());
    if (!a.ok) throw new Error('first build failed');
    const b = materialize(plan(), ctx({ base: a.script, applyHouse: true, house: { caption: 'pill', board: true, transitions: ['whip'] } }));
    expect(b.ok && b.script.captions.style.preset).toBe('pill');
    expect(b.ok && b.script.scenes[0].layout).toBe('board');
    expect(b.ok && b.script.scenes[1].transition).toBe('whip');
  });
});
