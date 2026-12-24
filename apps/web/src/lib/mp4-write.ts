/**
 * rt625 — AN MP4, WRITTEN FRAME BY FRAME.
 *
 * A reel used to be RECORDED: the page played the edit in real time while the
 * browser's recorder watched. Whenever the page could not keep up — a clip
 * slow to wake, a seek, a busy main thread — the recorder kept running and the
 * file got a frozen stretch (real posts, 24/12/2026: 14 s, 3.6 s, 1.6 s with
 * no frame). No amount of care on the page fixes that: a recording is a
 * recording of the stalls too.
 *
 * So the reel is now RENDERED: each frame is drawn, handed to the encoder with
 * the time it belongs at, and written here. However long a frame takes to
 * make, it sits exactly where it should in the file.
 *
 * This file is the container only — it lays encoded H.264 samples (and AAC,
 * when there is sound) into a plain, progressive MP4. No library: the box
 * layout is fixed and small. Pure (no browser API), so it is tested by
 * building a file and reading it back.
 */

const te = new TextEncoder();
const u8 = (...n: number[]) => new Uint8Array(n);
const u16 = (n: number) => u8((n >>> 8) & 255, n & 255);
const u32 = (n: number) => u8((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255);
const str = (s: string) => te.encode(s);

export function concat(parts: readonly Uint8Array[]): Uint8Array {
  let len = 0; for (const p of parts) len += p.length;
  const out = new Uint8Array(len); let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
/** A box: size, four letters, content. */
export function box(type: string, ...content: Uint8Array[]): Uint8Array {
  const body = concat(content);
  return concat([u32(body.length + 8), str(type), body]);
}
/** A full box: a box whose content starts with a version byte and three flag bytes. */
const full = (type: string, version: number, flags: number, ...content: Uint8Array[]) => box(type, u8(version, (flags >>> 16) & 255, (flags >>> 8) & 255, flags & 255), ...content);

export interface VideoTrack { width: number; height: number; /** the encoder's AVCDecoderConfigurationRecord */ avcC: Uint8Array; /** frames a second */ fps: number }
export interface AudioTrack { sampleRate: number; channels: number; /** the encoder's AudioSpecificConfig */ asc: Uint8Array; /** samples in one AAC frame */ frame?: number }
export interface Sample { data: Uint8Array; key?: boolean }

const MATRIX = concat([u32(0x00010000), u32(0), u32(0), u32(0), u32(0x00010000), u32(0), u32(0), u32(0), u32(0x40000000)]);

/** A length the way MPEG-4 descriptors write one (one byte is enough for everything here). */
function descriptor(tag: number, ...content: Uint8Array[]): Uint8Array {
  const body = concat(content);
  if (body.length > 127) throw new Error('descriptor too long');
  return concat([u8(tag, body.length), body]);
}

function stbl(entry: Uint8Array, count: number, delta: number, sizes: number[], offsets: number[], keys: number[] | null): Uint8Array {
  return box('stbl',
    full('stsd', 0, 0, u32(1), entry),
    full('stts', 0, 0, u32(1), u32(count), u32(delta)),
    ...(keys ? [full('stss', 0, 0, u32(keys.length), ...keys.map((k) => u32(k)))] : []),
    full('stsc', 0, 0, u32(1), u32(1), u32(1), u32(1)), // one sample to a chunk, all through
    full('stsz', 0, 0, u32(0), u32(sizes.length), ...sizes.map((s) => u32(s))),
    full('stco', 0, 0, u32(offsets.length), ...offsets.map((o) => u32(o))),
  );
}

function trak(id: number, kind: 'vide' | 'soun', timescale: number, ticks: number, movieTicks: number, w: number, h: number, media: Uint8Array, table: Uint8Array): Uint8Array {
  return box('trak',
    full('tkhd', 0, 3, u32(0), u32(0), u32(id), u32(0), u32(movieTicks), u32(0), u32(0), u16(0), u16(0), u16(kind === 'soun' ? 0x0100 : 0), u16(0), MATRIX, u32(w << 16), u32(h << 16)),
    box('mdia',
      full('mdhd', 0, 0, u32(0), u32(0), u32(timescale), u32(ticks), u16(0x55c4), u16(0)),
      full('hdlr', 0, 0, u32(0), str(kind), u32(0), u32(0), u32(0), str(kind === 'vide' ? 'Video\0' : 'Sound\0')),
      box('minf', media, box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))), table),
    ),
  );
}

/**
 * The whole file. Video samples are AVCC (length-prefixed) H.264 access units,
 * one per frame, in order, no B-frames; audio samples are raw AAC frames.
 */
export function writeMp4(video: VideoTrack, frames: readonly Sample[], audio?: AudioTrack | null, sound: readonly Sample[] = []): Uint8Array {
  if (!frames.length) throw new Error('no frames');
  const MOVIE = 1000; const vScale = 30000; const vDelta = Math.round(vScale / video.fps);
  const aFrame = audio?.frame ?? 1024; const hasSound = Boolean(audio && sound.length);
  const ftyp = box('ftyp', str('isom'), u32(0x200), str('isom'), str('iso2'), str('avc1'), str('mp41'));
  // the samples, interleaved by time so a player never has to reach far for sound
  const order: { v: boolean; i: number; t: number }[] = [];
  frames.forEach((_, i) => order.push({ v: true, i, t: i / video.fps }));
  if (hasSound) sound.forEach((_, i) => order.push({ v: false, i, t: (i * aFrame) / audio!.sampleRate }));
  order.sort((a, b) => a.t - b.t || Number(b.v) - Number(a.v));
  const vOff: number[] = []; const aOff: number[] = []; const body: Uint8Array[] = [];
  let at = ftyp.length + 8; // after ftyp and the mdat header
  for (const o of order) { const d = (o.v ? frames : sound)[o.i].data; (o.v ? vOff : aOff)[o.i] = at; body.push(d); at += d.length; }
  if (at > 0xffffffff) throw new Error('file too large');
  const mdat = box('mdat', ...body);

  const vTicks = frames.length * vDelta; const vMovie = Math.round((vTicks / vScale) * MOVIE);
  const aTicks = hasSound ? sound.length * aFrame : 0; const aMovie = hasSound ? Math.round((aTicks / audio!.sampleRate) * MOVIE) : 0;
  const keys = frames.map((f, i) => (f.key ? i + 1 : 0)).filter(Boolean);
  const avc1 = box('avc1', u32(0), u16(0), u16(1), u16(0), u16(0), u32(0), u32(0), u32(0), u16(video.width), u16(video.height), u32(0x00480000), u32(0x00480000), u32(0), u16(1),
    new Uint8Array(32), u16(0x0018), u16(0xffff), box('avcC', video.avcC));
  const vTrak = trak(1, 'vide', vScale, vTicks, vMovie, video.width, video.height, full('vmhd', 0, 1, u16(0), u16(0), u16(0), u16(0)),
    stbl(avc1, frames.length, vDelta, frames.map((f) => f.data.length), vOff, keys.length ? keys : [1]));
  const traks = [vTrak];
  if (hasSound) {
    const esds = full('esds', 0, 0, descriptor(3, u16(2), u8(0),
      descriptor(4, u8(0x40, 0x15), u8(0, 0, 0), u32(160000), u32(160000), descriptor(5, audio!.asc)),
      descriptor(6, u8(2))));
    const mp4a = box('mp4a', u32(0), u16(0), u16(1), u32(0), u32(0), u16(audio!.channels), u16(16), u16(0), u16(0), u32(audio!.sampleRate << 16 >>> 0), esds);
    traks.push(trak(2, 'soun', audio!.sampleRate, aTicks, aMovie, 0, 0, full('smhd', 0, 0, u16(0), u16(0)),
      stbl(mp4a, sound.length, aFrame, sound.map((s) => s.data.length), aOff, null)));
  }
  const moov = box('moov',
    full('mvhd', 0, 0, u32(0), u32(0), u32(MOVIE), u32(Math.max(vMovie, aMovie)), u32(0x00010000), u16(0x0100), u16(0), u32(0), u32(0), MATRIX, new Uint8Array(24), u32(traks.length + 1)),
    ...traks);
  return concat([ftyp, mdat, moov]);
}

/** Read a file's top-level boxes back (for the tests, and to refuse writing nonsense). */
export function boxesOf(file: Uint8Array, from = 0, to = file.length): { type: string; at: number; size: number }[] {
  const out: { type: string; at: number; size: number }[] = []; const dv = new DataView(file.buffer, file.byteOffset, file.byteLength);
  let at = from;
  while (at + 8 <= to) {
    const size = dv.getUint32(at); const type = String.fromCharCode(file[at + 4], file[at + 5], file[at + 6], file[at + 7]);
    if (size < 8 || at + size > to) break;
    out.push({ type, at, size }); at += size;
  }
  return out;
}
