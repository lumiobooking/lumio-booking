import { laplacianVariance } from './autopilot-media';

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
