import { boxesOf, writeMp4 } from './mp4-write';

const bytes = (n: number, fill: number) => new Uint8Array(n).fill(fill);
const avcC = new Uint8Array([1, 0x64, 0, 0x28, 0xff, 0xe1, 0, 2, 0x67, 0x64, 1, 0, 2, 0x68, 0xee]);
const inside = (f: Uint8Array, path: string[]) => {
  let from = 0; let to = f.length; let hit: { type: string; at: number; size: number } | undefined;
  for (const type of path) { hit = boxesOf(f, from, to).find((b) => b.type === type); if (!hit) throw new Error(`no ${type}`); from = hit.at + 8; to = hit.at + hit.size; }
  return hit!;
};
const u32 = (f: Uint8Array, at: number) => new DataView(f.buffer, f.byteOffset).getUint32(at);

describe('rt625 a reel is written frame by frame into an MP4', () => {
  const frames = [bytes(40, 1), bytes(10, 2), bytes(12, 3), bytes(30, 4)].map((data, i) => ({ data, key: i === 0 || i === 3 }));
  const file = writeMp4({ width: 1080, height: 1920, avcC, fps: 30 }, frames);

  it('is a whole file: the three boxes, each exactly its stated size, nothing left over', () => {
    const top = boxesOf(file); expect(top.map((b) => b.type)).toEqual(['ftyp', 'mdat', 'moov']);
    expect(top.reduce((n, b) => n + b.size, 0)).toBe(file.length);
  });
  it('every frame is in the file where the index says, at its size, in order', () => {
    const stbl = ['moov', 'trak', 'mdia', 'minf', 'stbl']; const stsz = inside(file, [...stbl, 'stsz']); const stco = inside(file, [...stbl, 'stco']);
    expect(u32(file, stsz.at + 16)).toBe(4); expect(u32(file, stco.at + 12)).toBe(4);
    frames.forEach((fr, i) => {
      const size = u32(file, stsz.at + 20 + i * 4); const off = u32(file, stco.at + 16 + i * 4);
      expect(size).toBe(fr.data.length); expect(Array.from(file.slice(off, off + size))).toEqual(Array.from(fr.data));
    });
  });
  it('every frame lasts exactly one thirtieth of a second — there is no room for a frozen stretch', () => {
    const stts = inside(file, ['moov', 'trak', 'mdia', 'minf', 'stbl', 'stts']);
    expect([u32(file, stts.at + 12), u32(file, stts.at + 16), u32(file, stts.at + 20)]).toEqual([1, 4, 1000]); // one run: 4 frames of 1000/30000 s
    const mdhd = inside(file, ['moov', 'trak', 'mdia', 'mdhd']); expect([u32(file, mdhd.at + 20), u32(file, mdhd.at + 24)]).toEqual([30000, 4000]);
  });
  it('marks the key frames, and carries the encoder’s own configuration', () => {
    const stss = inside(file, ['moov', 'trak', 'mdia', 'minf', 'stbl', 'stss']); expect([u32(file, stss.at + 12), u32(file, stss.at + 16), u32(file, stss.at + 20)]).toEqual([2, 1, 4]);
    const text = Array.from(file).map((b) => String.fromCharCode(b)).join(''); const at = text.indexOf('avcC');
    expect(Array.from(file.slice(at + 4, at + 4 + avcC.length))).toEqual(Array.from(avcC));
  });
  it('with sound: a second track, its frames interleaved by time and found where its index says', () => {
    const sound = [bytes(7, 9), bytes(8, 8), bytes(9, 7)].map((data) => ({ data }));
    const f = writeMp4({ width: 1080, height: 1920, avcC, fps: 30 }, frames, { sampleRate: 48000, channels: 2, asc: new Uint8Array([0x11, 0x90]) }, sound);
    const moov = boxesOf(f).find((b) => b.type === 'moov')!; const traks = boxesOf(f, moov.at + 8, moov.at + moov.size).filter((b) => b.type === 'trak'); expect(traks.length).toBe(2);
    const a = traks[1]; const text = Array.from(f.slice(a.at, a.at + a.size)).map((b) => String.fromCharCode(b)).join('');
    expect(text).toContain('soun'); expect(text).toContain('mp4a'); expect(text).toContain('esds');
    const stco = a.at + text.indexOf('stco') - 4; const stsz = a.at + text.indexOf('stsz') - 4;
    sound.forEach((s, i) => { const off = u32(f, stco + 16 + i * 4); expect(u32(f, stsz + 20 + i * 4)).toBe(s.data.length); expect(Array.from(f.slice(off, off + s.data.length))).toEqual(Array.from(s.data)); });
    expect(boxesOf(f).reduce((n, b) => n + b.size, 0)).toBe(f.length);
  });
  it('refuses to write a reel with no frames', () => { expect(() => writeMp4({ width: 1080, height: 1920, avcC, fps: 30 }, [])).toThrow(); });
});
