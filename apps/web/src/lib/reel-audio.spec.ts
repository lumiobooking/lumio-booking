import { captionLines, lineAt, pickFormat, speechWindow } from './reel-audio';

const W = (t: string, s: number, e: number) => ({ t, s, e });

describe('rt365 subtitles', () => {
  const words = [W('Hôm', 300, 600), W('nay', 600, 900), W('tiệm', 900, 1200), W('có', 1200, 1400), W('mẫu', 1500, 1800), W('mới.', 1800, 2100), W('Đặt', 3200, 3500), W('lịch', 3500, 3800)];
  it('groups words into short lines, breaking at 4 words, sentence ends and pauses', () => {
    expect(captionLines(words).map((l) => l.text)).toEqual(['Hôm nay tiệm có', 'mẫu mới.', 'Đặt lịch']);
    expect(captionLines([])).toEqual([]);
  });
  it('shows the line being spoken, a beat longer after it ends', () => {
    const lines = captionLines(words);
    expect(lineAt(lines, 700)).toBe('Hôm nay tiệm có');
    expect(lineAt(lines, 2200)).toBe('mẫu mới.');
    expect(lineAt(lines, 2900)).toBeNull();
  });
  it('a speaking clip is cut from just before the first word to just after the last, capped', () => {
    expect(speechWindow(words, 10, 15)).toEqual({ start: expect.closeTo(0.05, 5), len: expect.closeTo(4.15, 2) });
    expect(speechWindow(words, 10, 2)!.len).toBeCloseTo(2, 5);
    expect(speechWindow([], 10, 15)).toBeNull();
  });
});

describe('rt365 recorder format', () => {
  it('MP4 with sound first; silent MP4 over WebM (Facebook takes MP4); WebM last', () => {
    expect(pickFormat(() => true)).toEqual({ mime: 'video/mp4;codecs=avc1,mp4a.40.2', ext: 'mp4', audio: true });
    expect(pickFormat((m) => m === 'video/mp4;codecs=avc1' || m.startsWith('video/webm'))).toEqual({ mime: 'video/mp4;codecs=avc1', ext: 'mp4', audio: false });
    expect(pickFormat((m) => m.startsWith('video/webm'))).toMatchObject({ ext: 'webm', audio: true });
    expect(pickFormat(() => false)).toBeNull();
  });
});
