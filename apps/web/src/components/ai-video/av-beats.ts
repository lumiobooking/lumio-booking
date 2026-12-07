// =====================================================================
// ĐO NHỊP NHẠC ngay trên trình duyệt: giải mã bài nhạc -> độ mạnh âm theo thời gian -> tìm nhịp (BPM) + phách đầu.
// Dùng để cắt cảnh khớp phách và cho hình "đập" theo nhạc.
// =====================================================================

const HOP = 512;

/**
 * Tìm lưới phách từ tín hiệu đơn kênh. Trả null nếu nhạc quá ngắn / không rõ nhịp.
 * Hàm thuần — kiểm thử được.
 */
export function beatGrid(mono: Float32Array, sampleRate: number): { bpm: number; offsetSec: number } | null {
  const frames = Math.floor(mono.length / HOP) - 1;
  if (frames < 200) return null;
  // độ mạnh âm (log) mỗi khung + mức tăng đột ngột (onset)
  const energy = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    let e = 0;
    for (let j = 0; j < HOP * 2 && i * HOP + j < mono.length; j += 2) {
      const v = mono[i * HOP + j];
      e += v * v;
    }
    energy[i] = Math.log(1e-6 + e);
  }
  const onset = new Float32Array(frames);
  for (let i = 1; i < frames; i++) onset[i] = Math.max(0, energy[i] - energy[i - 1]);
  const fps = sampleRate / HOP;
  // tự tương quan trong khoảng 70..170 BPM, ưu tiên nhẹ quanh 115 BPM (nhạc TikTok phổ biến)
  const minLag = Math.floor((60 / 170) * fps);
  const maxLag = Math.ceil((60 / 70) * fps);
  let bestLag = 0;
  let best = -1;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0;
    for (let i = lag; i < frames; i++) sum += onset[i] * onset[i - lag];
    const bpm = (60 * fps) / lag;
    const weight = Math.exp(-0.5 * ((bpm - 115) / 40) ** 2);
    const score = sum * (0.6 + 0.4 * weight);
    if (score > best) {
      best = score;
      bestLag = lag;
    }
  }
  if (!bestLag || best <= 0) return null;
  // pha: vị trí phách đầu khớp nhiều đỉnh nhất
  let bestOff = 0;
  let bestSum = -1;
  for (let off = 0; off < bestLag; off++) {
    let sum = 0;
    for (let i = off; i < frames; i += bestLag) sum += onset[i];
    if (sum > bestSum) {
      bestSum = sum;
      bestOff = off;
    }
  }
  return { bpm: Math.round(((60 * fps) / bestLag) * 10) / 10, offsetSec: bestOff / fps };
}

/** Mốc phách (ms) từ 0 tới totalMs; nhạc ngắn hơn video thì lặp lại như lúc phát. */
export function beatTimes(grid: { bpm: number; offsetSec: number }, musicSec: number, totalMs: number): number[] {
  const period = 60 / grid.bpm;
  const out: number[] = [];
  for (let loop = 0; loop * musicSec * 1000 < totalMs && out.length < 800; loop++) {
    for (let t = grid.offsetSec; t < musicSec; t += period) {
      const ms = Math.round((loop * musicSec + t) * 1000);
      if (ms >= totalMs || out.length >= 800) break;
      out.push(ms);
    }
  }
  return out;
}

/** Tải + giải mã bài nhạc rồi đo nhịp. */
export async function detectBeats(url: string, totalMs: number): Promise<{ bpm: number; beats: number[] } | null> {
  const res = await fetch(url);
  if (!res.ok) throw new Error("Không tải được bài nhạc để đo nhịp.");
  const data = await res.arrayBuffer();
  const ctx = new OfflineAudioContext(1, 44_100, 44_100);
  const buf = await ctx.decodeAudioData(data);
  // chỉ cần 90 giây đầu để đo
  const ch = buf.getChannelData(0).subarray(0, Math.min(buf.length, buf.sampleRate * 90));
  const grid = beatGrid(ch, buf.sampleRate);
  if (!grid) return null;
  return { bpm: grid.bpm, beats: beatTimes(grid, buf.duration, totalMs) };
}
