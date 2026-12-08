import { igCropBox, isHeic, laplacianVariance } from './autopilot-media';

describe('rt357 laplacianVariance (sharpness)', () => {
  it('a flat picture has no edges; a sharp checkerboard scores high; a soft gradient low', () => {
    const w = 16; const h = 16;
    const flat = new Array(w * h).fill(128);
    expect(laplacianVariance(flat, w, h)).toBe(0);
    const checker = Array.from({ length: w * h }, (_, i) => (((i % w) + Math.floor(i / w)) % 2 ? 255 : 0));
    const soft = Array.from({ length: w * h }, (_, i) => (i % w) * 8);
    expect(laplacianVariance(checker, w, h)).toBeGreaterThan(1000);
    expect(laplacianVariance(soft, w, h)).toBeLessThan(60);
  });
  it('refuses a picture too small to measure', () => {
    expect(laplacianVariance([1, 2, 3, 4], 2, 2)).toBe(0);
  });
});

describe('rt359 Instagram crop box', () => {
  it('a 9:16 phone photo becomes 4:5, a little above centre', () => {
    const b = igCropBox(1080, 1920);
    expect(b).toEqual({ sx: 0, sy: Math.round((1920 - 1350) * 0.4), sw: 1080, sh: 1350 });
    expect(b.sw / b.sh).toBeCloseTo(0.8, 2);
  });
  it('3:4 is still too tall; 4:5, square and 16:9 are kept', () => {
    expect(igCropBox(1500, 2000).sh).toBe(1875);
    expect(igCropBox(1080, 1350)).toEqual({ sx: 0, sy: 0, sw: 1080, sh: 1350 });
    expect(igCropBox(1000, 1000).sw).toBe(1000);
    expect(igCropBox(1920, 1080).sw).toBe(1920);
  });
  it('a panorama is cut to 1.91:1, centred', () => {
    expect(igCropBox(4000, 1000)).toEqual({ sx: 1045, sy: 0, sw: 1910, sh: 1000 });
  });
  it('knows an iPhone HEIC', () => {
    expect(isHeic({ name: 'IMG_1.HEIC', type: '' })).toBe(true);
    expect(isHeic({ name: 'a.jpg', type: 'image/heif' })).toBe(true);
    expect(isHeic({ name: 'a.jpg', type: 'image/jpeg' })).toBe(false);
  });
});
