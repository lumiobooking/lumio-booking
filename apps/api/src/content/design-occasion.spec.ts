import { occasionOf } from './design-occasion';
import { coverPlan } from './plan-folders';
import { foldersFor } from './plan-folders';

describe('rt598 — which posts are dressed for an occasion', () => {
  it('a post about the occasion, in its season, is', () => {
    expect(occasionOf('2026-12-24', 'Christmas nails — three looks')).toBe('christmas');
    expect(occasionOf('2026-12-20', 'Móng Giáng sinh đỏ xanh')).toBe('christmas');
    expect(occasionOf('2026-12-31', 'New Year looks')).toBe('newyear');
    expect(occasionOf('2027-01-02', 'Chào năm mới 2027')).toBe('newyear');
    expect(occasionOf('2027-02-10', 'Valentine nails for two')).toBe('valentine');
    expect(occasionOf('2027-01-28', 'Móng Tết 2027')).toBe('tet');
    expect(occasionOf('2027-05-05', "Mother's Day gift cards")).toBe('mothers');
    expect(occasionOf('2026-11-26', 'Thanksgiving hours')).toBe('thanksgiving');
    expect(occasionOf('2026-11-27', 'Black Friday deal')).toBe('blackfriday');
    expect(occasionOf('2026-10-28', 'Halloween nail art')).toBe('halloween');
  });
  it('"năm mới" means the calendar year in late December and Tết from the second week of January', () => {
    expect(occasionOf('2026-12-30', 'Đón năm mới')).toBe('newyear');
    expect(occasionOf('2027-01-25', 'Đón năm mới')).toBe('tet');
  });
  it('an ordinary post in December is not a Christmas post', () => {
    expect(occasionOf('2026-12-24', 'Cách giữ móng gel bền 3 tuần')).toBeNull();
  });
  it('the word out of season is not an occasion either', () => {
    expect(occasionOf('2026-07-10', 'Christmas in July sale')).toBeNull();
    expect(occasionOf('2027-03-10', 'Valentine recap')).toBeNull();
  });
  it('Valentine wins over Tết when a February post names it', () => {
    expect(occasionOf('2027-02-12', 'Valentine đầu xuân')).toBe('valentine');
  });
  it('a bad day or empty text is no occasion', () => {
    expect(occasionOf('', 'Christmas')).toBeNull(); expect(occasionOf('2026-12-24', '')).toBeNull();
  });
});

describe('rt598 — the library tells photos from clips', () => {
  const defs = foldersFor('NAIL');
  const photo = { id: 'p', url: 'https://m/p.jpg', mediaType: 'photo', category: 'result' };
  const clip = { id: 'c', url: 'https://m/c.mp4', mediaType: 'video', category: 'result' };
  const reel = { day: '2027-01-07', topic: 'Reel', first: 'main' as const, alt: null, done: false, video: true };
  it('a Reel day with only photos is covered, but flagged: it will be a reel of stills', () => {
    const c = coverPlan([reel], [photo], defs, () => photo, new Set());
    expect(c.days[0]).toMatchObject({ state: 'ok', video: true, stills: true });
    expect(c.days[0].note).toContain('chưa có clip');
    expect(c.clipShort).toBe(1);
    expect(c.folders.find((f) => f.key === 'main')).toMatchObject({ photos: 1, clips: 0, clipDays: ['2027-01-07'], short: 0 });
  });
  it('with a clip in the folder nothing is flagged', () => {
    const c = coverPlan([reel], [photo, clip], defs, () => clip, new Set());
    expect(c.days[0]).toMatchObject({ state: 'ok', stills: false, note: '' });
    expect(c.clipShort).toBe(0);
    expect(c.folders.find((f) => f.key === 'main')).toMatchObject({ photos: 1, clips: 1, clipDays: [] });
  });
  it('a photo day never asks for a clip', () => {
    const c = coverPlan([{ ...reel, video: false }], [photo], defs, () => photo, new Set());
    expect(c.days[0].stills).toBe(false); expect(c.clipShort).toBe(0);
  });
});
