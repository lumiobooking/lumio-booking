import { BUILTIN_SFX } from "@/lib/ai-video/script";

// =====================================================================
// HIỆU ỨNG ÂM THANH CÓ SẴN — tổng hợp bằng Web Audio (dao động + tiếng ồn lọc), không dùng file thu sẵn
// nên không vướng bản quyền. Dùng chung cho xem thử (AudioContext) và xuất file (OfflineAudioContext).
// =====================================================================

export type BuiltinSfx = (typeof BUILTIN_SFX)[number];

const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>();
function noise(ctx: BaseAudioContext): AudioBuffer {
  const hit = noiseCache.get(ctx);
  if (hit) return hit;
  const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = buf.getChannelData(0);
  // dãy giả ngẫu nhiên cố định -> xem thử và bản xuất nghe giống nhau
  let seed = 22_222;
  for (let i = 0; i < data.length; i++) {
    seed = (seed * 16_807) % 2_147_483_647;
    data[i] = (seed / 2_147_483_647) * 2 - 1;
  }
  noiseCache.set(ctx, buf);
  return buf;
}

function envelope(ctx: BaseAudioContext, dest: AudioNode, at: number, peak: number, attack: number, decay: number): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.linearRampToValueAtTime(Math.max(0.0002, peak), at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
  g.connect(dest);
  return g;
}

function tone(ctx: BaseAudioContext, dest: AudioNode, at: number, type: OscillatorType, f0: number, f1: number, dur: number): void {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, at);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), at + dur);
  o.connect(dest);
  o.start(at);
  o.stop(at + dur + 0.05);
}

function sweep(ctx: BaseAudioContext, dest: AudioNode, at: number, kind: BiquadFilterType, f0: number, f1: number, f2: number, dur: number, q: number): void {
  const src = ctx.createBufferSource();
  src.buffer = noise(ctx);
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = kind;
  f.Q.value = q;
  f.frequency.setValueAtTime(f0, at);
  f.frequency.exponentialRampToValueAtTime(f1, at + dur * 0.55);
  f.frequency.exponentialRampToValueAtTime(f2, at + dur);
  src.connect(f);
  f.connect(dest);
  src.start(at);
  src.stop(at + dur + 0.05);
}

// ---------------------------------------------------------------- "PHÒNG THU": vang nhẹ + đặt trái / phải (nghe dày, chuyên nghiệp như hiệu ứng thu sẵn)
const verbCache = new WeakMap<BaseAudioContext, ConvolverNode>();
/** Vang ngắn (~1,1 giây) tạo bằng tiếng ồn tắt dần — cố định, xem thử và bản xuất giống nhau. */
function reverb(ctx: BaseAudioContext, dest: AudioNode): AudioNode {
  let c = verbCache.get(ctx);
  if (!c) {
    const len = Math.round(ctx.sampleRate * 1.1);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    let seed = 7_777;
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        seed = (seed * 16_807) % 2_147_483_647;
        d[i] = ((seed / 2_147_483_647) * 2 - 1) * Math.pow(1 - i / len, 3.2);
      }
    }
    c = ctx.createConvolver();
    c.buffer = buf;
    verbCache.set(ctx, c);
  }
  // mỗi lần nối 1 lượng vang riêng; convolver dùng chung
  try {
    c.connect(dest);
  } catch {
    /* đã nối */
  }
  return c;
}
/**
 * Đầu ra của 1 hiệu ứng: lớp khô (đặt trái / phải, có thể quét) + 1 phần vang.
 * pan0 -> pan1 trong `dur` giây (vd whoosh bay từ trái sang phải).
 */
function bus(ctx: BaseAudioContext, dest: AudioNode, at: number, wet: number, pan0 = 0, pan1 = pan0, dur = 0.3): AudioNode {
  const input = ctx.createGain();
  let dry: AudioNode = input;
  if (typeof ctx.createStereoPanner === "function" && (pan0 || pan1)) {
    const pn = ctx.createStereoPanner();
    pn.pan.setValueAtTime(pan0, at);
    pn.pan.linearRampToValueAtTime(pan1, at + dur);
    input.connect(pn);
    dry = pn;
  }
  dry.connect(dest);
  if (wet > 0) {
    const send = ctx.createGain();
    send.gain.value = wet;
    dry.connect(send);
    send.connect(reverb(ctx, dest));
  }
  return input;
}

/** Lên lịch phát 1 hiệu ứng tại thời điểm `at` (giây, theo đồng hồ của ctx). */
export function playBuiltinSfx(ctx: BaseAudioContext, dest0: AudioNode, name: BuiltinSfx, at: number, volume: number): void {
  const v = Math.min(1, Math.max(0, volume));
  const t = Math.max(0, at);
  // mỗi kiểu có chỗ đứng + độ vang riêng (whoosh bay trái -> phải, swipe phải -> trái, boom / drop có đuôi vang)
  const place: Record<string, [number, number, number, number]> = {
    whoosh: [0.25, -0.7, 0.7, 0.5],
    swipe: [0.15, 0.8, -0.8, 0.25],
    boom: [0.3, 0, 0, 0],
    drop: [0.35, 0, 0, 0],
    riser: [0.2, -0.3, 0.3, 1],
    sparkle: [0.45, -0.4, 0.5, 0.6],
    ding: [0.35, 0.15, 0.15, 0],
    cash: [0.25, 0.2, 0.2, 0],
    pop: [0.12, 0, 0, 0],
    glitch: [0.1, -0.5, 0.5, 0.2],
    shutter: [0.15, 0, 0, 0],
  };
  const [wet, p0, p1, pd] = place[name] ?? [0.12, 0, 0, 0];
  const dest = bus(ctx, dest0, t, wet, p0, p1, pd || 0.3);
  // lớp "đập" (transient) ngắn để tiếng có độ bắt tai — dùng cho boom / drop / pop
  const click = (gain: number) => sweep(ctx, envelope(ctx, dest, t, gain * v, 0.001, 0.025), t, "highpass", 3000, 5000, 3500, 0.03, 0.7);
  switch (name) {
    case "boom":
      click(0.35);
      tone(ctx, envelope(ctx, dest, t, 0.95 * v, 0.003, 0.9), t, "sine", 110, 32, 0.9);
      tone(ctx, envelope(ctx, dest, t, 0.4 * v, 0.002, 0.14), t, "triangle", 240, 60, 0.14);
      sweep(ctx, envelope(ctx, dest, t, 0.4 * v, 0.003, 0.35), t, "lowpass", 1800, 420, 140, 0.36, 0.8);
      return;
    case "drop":
      click(0.4);
      tone(ctx, envelope(ctx, dest, t, 0.95 * v, 0.008, 1.3), t, "sine", 85, 26, 1.3);
      tone(ctx, envelope(ctx, dest, t, 0.25 * v, 0.004, 0.5), t, "sawtooth", 170, 45, 0.5);
      sweep(ctx, envelope(ctx, dest, t, 0.45 * v, 0.004, 0.7), t, "lowpass", 3200, 600, 110, 0.7, 0.7);
      return;
    case "riser":
      // dồn lên ~1 giây (đặt 1 giây trước câu chốt rồi "drop")
      sweep(ctx, envelope(ctx, dest, t, 0.32 * v, 0.85, 0.1), t, "bandpass", 300, 2400, 7000, 0.95, 1.3);
      sweep(ctx, envelope(ctx, dest, t, 0.12 * v, 0.85, 0.1), t, "highpass", 2000, 6000, 11000, 0.95, 0.7);
      tone(ctx, envelope(ctx, dest, t, 0.13 * v, 0.85, 0.08), t, "sawtooth", 160, 900, 0.95);
      return;
    case "whoosh":
      // 2 lớp: thân (bandpass) + "gió" (highpass), bay trái -> phải
      sweep(ctx, envelope(ctx, dest, t, 0.5 * v, 0.17, 0.32), t, "bandpass", 280, 2400, 480, 0.5, 1.1);
      sweep(ctx, envelope(ctx, dest, t, 0.18 * v, 0.15, 0.25), t, "highpass", 3000, 7000, 4000, 0.42, 0.6);
      return;
    case "swipe":
      sweep(ctx, envelope(ctx, dest, t, 0.55 * v, 0.05, 0.15), t, "bandpass", 900, 6400, 2000, 0.22, 1.6);
      sweep(ctx, envelope(ctx, dest, t, 0.15 * v, 0.04, 0.1), t, "highpass", 5000, 9000, 6000, 0.16, 0.7);
      return;
    case "pop":
      click(0.18);
      tone(ctx, envelope(ctx, dest, t, 0.55 * v, 0.003, 0.12), t, "sine", 700, 200, 0.12);
      return;
  }
  playBasic(ctx, dest, name, t, v);
}

/** Các hiệu ứng còn lại (giữ như cũ, đi qua "phòng thu" ở trên). */
function playBasic(ctx: BaseAudioContext, dest: AudioNode, name: BuiltinSfx, t: number, v: number): void {
  switch (name) {
    case "pop":
      tone(ctx, envelope(ctx, dest, t, 0.55 * v, 0.004, 0.11), t, "sine", 620, 190, 0.11);
      break;
    case "click":
      sweep(ctx, envelope(ctx, dest, t, 0.4 * v, 0.001, 0.03), t, "highpass", 2400, 3200, 2600, 0.035, 0.7);
      tone(ctx, envelope(ctx, dest, t, 0.25 * v, 0.001, 0.03), t, "square", 1800, 900, 0.03);
      break;
    case "ding":
      tone(ctx, envelope(ctx, dest, t, 0.38 * v, 0.003, 0.7), t, "sine", 1318.5, 1318.5, 0.7);
      tone(ctx, envelope(ctx, dest, t, 0.16 * v, 0.003, 0.45), t, "sine", 2637, 2637, 0.45);
      break;
    case "riser":
      sweep(ctx, envelope(ctx, dest, t, 0.3 * v, 0.6, 0.12), t, "bandpass", 400, 2200, 5200, 0.72, 1.4);
      tone(ctx, envelope(ctx, dest, t, 0.14 * v, 0.6, 0.1), t, "sawtooth", 180, 720, 0.7);
      break;
    case "boom":
      // cú đánh trầm: sóng sine rơi tần số + tiếng ồn trầm ngắn
      tone(ctx, envelope(ctx, dest, t, 0.9 * v, 0.004, 0.75), t, "sine", 120, 34, 0.75);
      tone(ctx, envelope(ctx, dest, t, 0.35 * v, 0.002, 0.12), t, "triangle", 260, 60, 0.12);
      sweep(ctx, envelope(ctx, dest, t, 0.35 * v, 0.003, 0.25), t, "lowpass", 1400, 400, 160, 0.26, 0.8);
      break;
    case "swipe":
      sweep(ctx, envelope(ctx, dest, t, 0.55 * v, 0.06, 0.14), t, "bandpass", 900, 6200, 2200, 0.21, 1.6);
      break;
    case "sparkle":
      // chuỗi nốt cao lấp lánh (âm giai ngũ cung)
      [2093, 2637, 3136, 3951, 4186, 3136].forEach((f, i) => tone(ctx, envelope(ctx, dest, t + i * 0.055, 0.16 * v, 0.002, 0.32), t + i * 0.055, "sine", f, f, 0.32));
      sweep(ctx, envelope(ctx, dest, t, 0.08 * v, 0.05, 0.4), t, "highpass", 6000, 9000, 7000, 0.45, 0.7);
      break;
    case "shutter":
      sweep(ctx, envelope(ctx, dest, t, 0.5 * v, 0.001, 0.05), t, "highpass", 2600, 4200, 3000, 0.06, 0.8);
      sweep(ctx, envelope(ctx, dest, t + 0.09, 0.42 * v, 0.001, 0.07), t + 0.09, "highpass", 2200, 3800, 2600, 0.08, 0.8);
      tone(ctx, envelope(ctx, dest, t, 0.18 * v, 0.001, 0.04), t, "square", 900, 400, 0.04);
      break;
    case "cash":
      // tiếng ngăn kéo + 2 tiếng chuông "ching ching"
      sweep(ctx, envelope(ctx, dest, t, 0.3 * v, 0.002, 0.08), t, "bandpass", 1800, 2600, 1500, 0.09, 2);
      [0.08, 0.22].forEach((d) => {
        tone(ctx, envelope(ctx, dest, t + d, 0.3 * v, 0.002, 0.5), t + d, "sine", 2349, 2349, 0.5);
        tone(ctx, envelope(ctx, dest, t + d, 0.18 * v, 0.002, 0.35), t + d, "sine", 3520, 3520, 0.35);
      });
      break;
    case "glitch":
      [0, 0.045, 0.1, 0.13, 0.19].forEach((d, i) => {
        tone(ctx, envelope(ctx, dest, t + d, 0.22 * v, 0.001, 0.035), t + d, "square", 220 * (i + 2), 180 * (i + 1), 0.035);
        sweep(ctx, envelope(ctx, dest, t + d, 0.25 * v, 0.001, 0.03), t + d, "bandpass", 1200 + i * 700, 3000, 900, 0.04, 3);
      });
      break;
    case "drop":
      tone(ctx, envelope(ctx, dest, t, 0.85 * v, 0.01, 1.1), t, "sine", 90, 28, 1.1);
      sweep(ctx, envelope(ctx, dest, t, 0.4 * v, 0.005, 0.5), t, "lowpass", 2600, 500, 120, 0.5, 0.7);
      break;
    case "typing":
      for (let i = 0; i < 7; i++) {
        const at2 = t + i * 0.085 + ((i * 37) % 11) / 400;
        sweep(ctx, envelope(ctx, dest, at2, 0.28 * v, 0.001, 0.025), at2, "highpass", 2600, 3400, 2800, 0.03, 0.8);
      }
      break;
    default:
      // whoosh
      sweep(ctx, envelope(ctx, dest, t, 0.5 * v, 0.16, 0.3), t, "bandpass", 320, 2600, 520, 0.46, 1.1);
  }
}
