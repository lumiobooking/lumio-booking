import { cleanStory, splitScenes, storyAsk, storyKind } from './reel-story';

describe('rt639 a reel tells its post\'s story on the screen', () => {
  it('the subject decides the story; a photo day has none', () => {
    expect(storyKind({ topic: 'Quy trình pedicure tại tiệm', format: 'video' })).toBe('steps');
    expect(storyKind({ topic: '3 mẹo giữ móng bền', format: 'reel' })).toBe('tips');
    expect(storyKind({ topic: 'Hỏi đáp: gel có hại móng không', format: 'video' })).toBe('ask');
    expect(storyKind({ topic: 'Bộ sưu tập mùa lễ', format: 'video' })).toBe('detail');
    expect(storyKind({ topic: 'Hôm nay ở tiệm', pillar: 'behind', format: 'video' })).toBe('steps');
    expect(storyKind({ topic: 'Quy trình pedicure', format: 'photo' })).toBeNull();
  });
  it('the lines come off the reply and the caption is left clean', () => {
    const r = splitScenes('Feet deserve attention.\n\nBook your pedicure online.\n\nSCENES:\n1. Warm soak\n- Gentle scrub\nFoot massage\nFresh polish.', 'steps');
    expect(r.body).toBe('Feet deserve attention.\n\nBook your pedicure online.');
    expect(r.lines).toEqual(['Warm soak', 'Gentle scrub', 'Foot massage', 'Fresh polish']);
  });
  it('a line with a number, a price, a link or too many words is dropped; one line alone is no story', () => {
    expect(splitScenes('Cap.\n\nSCENES:\nSave 20% today\nLasts 3 weeks\nSoft cuticles', 'tips').lines).toEqual([]);
    expect(splitScenes('Cap.\n\nSCENES:\nWarm soak\nThis line is far too long to sit on a phone screen at all\nFresh polish', 'steps').lines).toEqual(['Warm soak', 'Fresh polish']);
    expect(splitScenes('Cap with no scenes', 'steps')).toEqual({ body: 'Cap with no scenes', lines: [] });
  });
  it('a photo post asked nothing: stray scenes are cut off the caption and not kept', () => {
    expect(splitScenes('Cap.\n\nSCENES:\nA\nBee line', null)).toEqual({ body: 'Cap.', lines: [] });
  });
  it('a question keeps its question mark and may be longer', () => {
    expect(splitScenes('Cap.\n\nSCENES:\nDoes gel damage your natural nails?\nNot when removed gently\nWe soak, never peel', 'ask').lines[0]).toBe('Does gel damage your natural nails?');
  });
  it('the request forbids numbers, prices and promises for every kind', () => {
    for (const k of ['steps', 'tips', 'ask', 'detail'] as const) { expect(storyAsk(k)).toMatch(/No numbers, no prices, no promises/); expect(storyAsk(k)).toMatch(/SCENES:/); }
  });
  it('a stored story is trusted only by its shape', () => {
    expect(cleanStory({ kind: 'steps', lines: ['Soak', 'Scrub', 5, ''] })).toEqual({ kind: 'steps', lines: ['Soak', 'Scrub'] });
    expect(cleanStory({ kind: 'dance', lines: ['a b', 'c d'] })).toBeNull(); expect(cleanStory({ kind: 'tips', lines: ['only'] })).toBeNull(); expect(cleanStory(null)).toBeNull();
  });
});

describe('rt641 the customer\'s side', () => {
  it('a post about being there is told as a POV, and its first line may be longer', () => {
    expect(storyKind({ topic: 'Trải nghiệm một buổi chiều thư giãn', format: 'video' })).toBe('pov');
    expect(storyKind({ topic: 'Quy trình thư giãn', format: 'video' })).toBe('steps'); // a process stays a process
    const r = splitScenes('Cap.\n\nSCENES:\nPOV: your Sunday reset has finally begun\nWarm towels\nQuiet room', 'pov');
    expect(r.lines).toEqual(['POV: your Sunday reset has finally begun', 'Warm towels', 'Quiet room']);
  });
});

describe('rt642 before/after, and a line on its own clip', () => {
  const { isBeforeAfter, baStory, clipAsk, splitClipScenes } = require('./reel-story');
  it('knows a transformation day in three languages, and not an ordinary one', () => {
    for (const t of ['Trước và sau khi làm gel', 'Before & after: builder gel', 'Biến hoá bộ móng cũ', 'Avant / après']) expect(isBeforeAfter({ topic: t })).toBe(true);
    expect(isBeforeAfter({ topic: 'Quy trình pedicure' })).toBe(false); expect(isBeforeAfter({ topic: 'Chăm sóc sau khi làm móng' })).toBe(false);
  });
  it('its two words are fixed and in the post language', () => { expect(baStory('en').lines).toEqual(['Before', 'After']); expect(baStory('vi').lines).toEqual(['Trước', 'Sau']); expect(baStory('fr').kind).toBe('ba'); });
  it('the request names each clip and asks for one numbered line per clip, with no number in the words', () => {
    const a = clipAsk('steps', ['ngâm chân trong bồn', 'massage bắp chân', 'sơn móng chân']);
    expect(a).toMatch(/Clip 1 shows: ngâm chân/); expect(a).toMatch(/Clip 3 shows: sơn móng chân/); expect(a).toMatch(/order the service really happens/); expect(a).toMatch(/No numbers in the words, no prices, no promises/);
  });
  it('reads the lines with their clip and the order they were given in', () => {
    const r = splitClipScenes('Cap.\n\nSCENES:\n2 | Warm soak\n1 | Calf massage\n3 | Fresh polish', 'steps', 3);
    expect(r).toEqual({ body: 'Cap.', lines: ['Warm soak', 'Calf massage', 'Fresh polish'], order: [1, 0, 2] });
  });
  it('drops a line for a clip that does not exist, a clip named twice, or words with a number; fewer than two = not aligned', () => {
    expect(splitClipScenes('Cap.\n\nSCENES:\n1 | Soak\n1 | Soak again\n5 | Nothing\n2 | Scrub', 'steps', 3)!.order).toEqual([0, 1]);
    expect(splitClipScenes('Cap.\n\nSCENES:\n1 | Lasts 3 weeks\n2 | Scrub', 'steps', 2)).toBeNull();
    expect(splitClipScenes('Cap.\n\nSCENES:\nWarm soak\nScrub', 'steps', 2)).toBeNull(); expect(splitClipScenes('Cap only', 'steps', 2)).toBeNull();
  });
});
