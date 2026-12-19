import { STOCK_PREFIX, downloadStock, isStockName, pickFile, pickPixabay, searchStock, stockIdOf, stockNeeded, stockQueries, stockSource } from './av.stock';

describe('rt524 free stock scenes for the AI video', () => {
  it('asks for atmosphere by trade, never finished work', () => {
    for (const t of ['NAIL', 'LASH', 'MASSAGE', 'SPA', 'DENTAL', 'RESTAURANT', 'CAFE', 'SERVICE', '']) {
      const q = stockQueries(t).join(' ');
      expect(q).not.toMatch(/manicure|nail art|eyebrow|brows|lash extension|plated|dish|before after/i);
      expect(stockQueries(t).length).toBeGreaterThan(1);
    }
    expect(stockQueries('RESTAURANT')).toContain('restaurant ambience');
    expect(stockQueries('MASSAGE')).toContain('spa candles');
  });

  it('picks a portrait MP4 near 720p for 9:16, none in the wrong shape', () => {
    const v = { video_files: [
      { link: 'https://videos.pexels.com/a.mp4', width: 2160, height: 3840, file_type: 'video/mp4' },
      { link: 'https://videos.pexels.com/b.mp4', width: 720, height: 1280, file_type: 'video/mp4' },
      { link: 'https://videos.pexels.com/c.mp4', width: 1280, height: 720, file_type: 'video/mp4' },
    ] };
    expect(pickFile(v, true)?.link).toBe('https://videos.pexels.com/b.mp4');
    expect(pickFile(v, false)?.link).toBe('https://videos.pexels.com/c.mp4');
    expect(pickFile({ video_files: [{ link: 'https://x/c.mp4', width: 1280, height: 720, file_type: 'video/mp4' }] }, true)).toBeNull();
  });

  it('fills only the missing length, at most 4 clips', () => {
    expect(stockNeeded(40_000, 30, 0)).toBe(0);
    expect(stockNeeded(12_000, 30, 0)).toBe(3);
    expect(stockNeeded(0, 60, 0)).toBe(4);
    expect(stockNeeded(0, 60, 3)).toBe(1);
  });

  it('names stock files so staff and the director can tell them apart', () => {
    const name = `${STOCK_PREFIX}Pixabay · spa candles · Anna #123456.mp4`;
    expect(isStockName('Cảnh kho · Pexels · spa · Anna #99999.mp4')).toBe(true);
    expect(isStockName(name)).toBe(true);
    expect(isStockName('clip.mp4')).toBe(false);
    expect(stockIdOf(name)).toBe(123456);
  });

  it('does nothing without a key, and downloads from Pexels only', async () => {
    const f = jest.fn();
    expect(await searchStock('spa', { tall: true }, f as never, {})).toEqual([]);
    expect(f).not.toHaveBeenCalled();
    expect(await downloadStock('https://evil.example.com/x.mp4', f as never)).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });

  it('reads a Pexels search answer into clips, skipping repeats and odd lengths', async () => {
    const body = { videos: [
      { id: 111, duration: 8, url: 'https://www.pexels.com/video/111/', user: { name: 'Anna' }, video_files: [{ link: 'https://videos.pexels.com/111.mp4', width: 720, height: 1280, file_type: 'video/mp4' }] },
      { id: 222, duration: 1, video_files: [{ link: 'https://videos.pexels.com/222.mp4', width: 720, height: 1280, file_type: 'video/mp4' }] },
      { id: 333, duration: 9, video_files: [{ link: 'https://videos.pexels.com/333.mp4', width: 720, height: 1280, file_type: 'video/mp4' }] },
    ] };
    const f = jest.fn().mockResolvedValue({ ok: true, json: async () => body });
    const r = await searchStock('spa candles', { tall: true, skip: new Set([333]) }, f as never, { PEXELS_API_KEY: 'test-key' });
    expect(r.map((x) => x.id)).toEqual([111]);
    expect(r[0]).toMatchObject({ durationMs: 8000, author: 'Anna', width: 720, height: 1280 });
    expect(String(f.mock.calls[0][0])).toContain('orientation=portrait');
  });

  it('rt524b: Pixabay when there is no Pexels key', async () => {
    expect(stockSource({})).toBeNull();
    expect(stockSource({ PIXABAY_API_KEY: 'k' })).toBe('pixabay');
    expect(stockSource({ PIXABAY_API_KEY: 'k', PEXELS_API_KEY: 'p' })).toBe('pexels');
    const hit = { id: 777, duration: 10, user: 'Mai', pageURL: 'https://pixabay.com/videos/id-777/', videos: {
      large: { url: 'https://cdn.pixabay.com/l.mp4', width: 2160, height: 3840, size: 90_000_000 },
      medium: { url: 'https://cdn.pixabay.com/m.mp4', width: 720, height: 1280, size: 6_000_000, thumbnail: 'https://cdn.pixabay.com/m.jpg' },
      small: { url: 'https://cdn.pixabay.com/s.mp4', width: 540, height: 960, size: 3_000_000 },
    } };
    expect(pickPixabay(hit, true)?.url).toBe('https://cdn.pixabay.com/m.mp4');
    const f = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ hits: [hit] }) });
    const r = await searchStock('spa candles', { tall: true }, f as never, { PIXABAY_API_KEY: 'test-key' });
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ source: 'pixabay', id: 777, link: 'https://cdn.pixabay.com/m.mp4', author: 'Mai' });
    expect(String(f.mock.calls[0][0])).toContain('pixabay.com/api/videos/');
    const g = jest.fn().mockResolvedValue({ ok: false, headers: { get: () => null } });
    await downloadStock('https://cdn.pixabay.com/m.mp4', g as never);
    expect(g).toHaveBeenCalled();
  });
});
