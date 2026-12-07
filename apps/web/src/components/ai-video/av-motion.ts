import { loadMediabunny } from "@/components/ai-video/av-mediabunny";
// =====================================================================
// ẢNH → VIDEO CHUYỂN ĐỘNG MIỄN PHÍ: vẽ ngay trên trình duyệt (Canvas + Mediabunny), KHÔNG gọi AI, KHÔNG tốn phí.
// Máy quay ảo (tiến / lùi / lướt / xoay 2.5D / lấy nét / nhịp đập) + lớp hiệu ứng ánh sáng (lóe sáng,
// lấp lánh, bokeh, hơi nóng, ánh nắng ấm). Ảnh ngang / vuông -> nền mờ cùng ảnh + chuyển động lệch lớp (parallax).
// Kết quả là clip MP4 dọc 1080×1920, tải lên footage như clip bình thường.
// =====================================================================

export const MOTION_PRESETS = {
  orbit: "Xoay 3D quanh sản phẩm",
  reveal: "Zoom giật mở màn",
  push: "Tiến vào",
  pull: "Lùi ra (hé lộ)",
  pan_r: "Lướt sang phải",
  pan_l: "Lướt sang trái",
  tilt: "Lướt từ dưới lên",
  handheld: "Cầm tay tự nhiên",
  focus: "Lấy nét dần",
  pulse: "Nhịp đập (sôi động)",
} as const;
export type MotionPreset = keyof typeof MOTION_PRESETS;

export const MOTION_FX = {
  shine: "Vệt sáng lướt",
  sparkle: "Lấp lánh",
  bokeh: "Bokeh",
  steam: "Hơi nóng",
  warm: "Nắng ấm",
} as const;
export type MotionFx = keyof typeof MOTION_FX;

/** Gợi ý theo loại ảnh AI đã xem. */
export const MOTION_BY_KIND_FREE: Record<string, { preset: MotionPreset; fx: MotionFx[] }> = {
  product: { preset: "orbit", fx: ["sparkle", "shine"] },
  space: { preset: "pan_r", fx: ["warm", "bokeh"] },
  food: { preset: "push", fx: ["steam", "warm"] },
  people: { preset: "handheld", fx: ["bokeh"] },
  process: { preset: "handheld", fx: [] },
  before_after: { preset: "pan_r", fx: ["shine"] },
  text: { preset: "reveal", fx: ["shine"] },
  other: { preset: "push", fx: ["bokeh"] },
  talking: { preset: "push", fx: [] },
};

const W = 1080;
const H = 1920;
const FPS = 30;

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2); // easeInOutCubic
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Hạt giả ngẫu nhiên cố định (cùng ảnh -> cùng chuyển động). */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

type Cam = { scale: number; x: number; y: number; rot: number; rotY: number; blur: number; bright: number };

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const easeOutBack = (t: number) => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);
const sine = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2;

/** Rung tay rất nhẹ, tần số thấp (cộng nhiều sóng lệch pha) — làm máy quay ảo có "hơi thở" như người cầm. */
function hand(now: number, seed: number, amp: number) {
  const r = rng(seed + 101);
  const ph = Array.from({ length: 6 }, () => r() * 6.283);
  return {
    x: amp * 0.004 * (Math.sin(now * 1.9 + ph[0]) + 0.55 * Math.sin(now * 4.3 + ph[1])),
    y: amp * 0.003 * (Math.sin(now * 1.5 + ph[2]) + 0.5 * Math.sin(now * 3.7 + ph[3])),
    r: amp * 0.0022 * (Math.sin(now * 1.2 + ph[4]) + 0.4 * Math.sin(now * 2.9 + ph[5])),
  };
}

function camAt(p: MotionPreset, t: number, secs: number, seed: number): Cam {
  const e = ease(t);
  const now = t * secs;
  const c: Cam = { scale: 1.06, x: 0, y: 0, rot: 0, rotY: 0, blur: 0, bright: 1 };
  let shake = 1;
  switch (p) {
    case "push":
      // vào nhanh lúc đầu rồi chậm dần — giống máy quay dolly thật
      c.scale = lerp(1.03, 1.3, easeOut(t));
      c.y = lerp(0, -0.02, e);
      break;
    case "pull":
      c.scale = lerp(1.36, 1.04, easeOut(t));
      break;
    case "pan_r":
    case "pan_l": {
      const dir = p === "pan_r" ? 1 : -1;
      c.scale = 1.22;
      c.x = dir * lerp(-0.085, 0.085, sine(t));
      // lướt ngang kèm xoay phối cảnh nhẹ -> có chiều sâu, không phẳng như trượt ảnh
      c.rotY = dir * lerp(0.1, -0.1, sine(t));
      break;
    }
    case "tilt":
      c.scale = 1.2;
      c.y = lerp(0.075, -0.075, sine(t));
      break;
    case "orbit": {
      // xoay 3D thật (phối cảnh theo từng dải dọc): máy quay đi vòng cung quanh sản phẩm, đồng thời tiến vào
      const a = lerp(-1, 1, sine(t));
      c.rotY = a * 0.34;
      c.scale = lerp(1.16, 1.26, e);
      c.x = -a * 0.02;
      c.rot = a * 0.012;
      break;
    }
    case "reveal": {
      // 0,7 giây đầu: zoom giật từ rất gần ra (có nhoè chuyển động), sau đó trôi chậm
      const k = Math.min(1, now / 0.7);
      c.scale = k < 1 ? lerp(1.55, 1.1, easeOutBack(k)) : lerp(1.1, 1.18, (now - 0.7) / Math.max(0.1, secs - 0.7));
      c.blur = k < 1 ? (1 - k) * 10 : 0;
      c.bright = k < 1 ? lerp(1.25, 1, k) : 1;
      shake = 0.6;
      break;
    }
    case "handheld":
      c.scale = lerp(1.1, 1.18, e);
      c.x = lerp(-0.01, 0.012, e);
      shake = 3;
      break;
    case "focus":
      c.scale = lerp(1.12, 1.22, easeOut(t));
      c.blur = Math.max(0, 1 - t / 0.4) * 14;
      c.bright = lerp(1.18, 1, Math.min(1, t / 0.4));
      break;
    case "pulse": {
      // nhịp ~0,6 giây: đập nhanh rồi nhả mềm
      const beat = now / 0.6;
      const k = beat - Math.floor(beat);
      c.scale = 1.1 + 0.07 * Math.exp(-k * 7) + t * 0.05;
      c.rot = Math.sin(beat * Math.PI) * 0.006;
      shake = 0.5;
      break;
    }
  }
  const h = hand(now, seed, shake);
  c.x += h.x;
  c.y += h.y;
  c.rot += h.r;
  return c;
}

/** Vẽ ảnh có phối cảnh xoay quanh trục dọc (rotY, radian): cắt ảnh thành nhiều dải dọc, dải gần to hơn, dải xa nhỏ hơn. */
function drawPersp(ctx: CanvasRenderingContext2D, img: HTMLImageElement, dw: number, dh: number, rotY: number) {
  if (Math.abs(rotY) < 0.004) {
    ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
    return;
  }
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  const N = 64;
  const f = dw * 1.7;
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  const proj = (u: number) => {
    const x = u * dw;
    const sc = f / (f + x * sin);
    return { X: x * cos * sc, sc };
  };
  for (let i = 0; i < N; i++) {
    const u0 = i / N - 0.5;
    const u1 = (i + 1) / N - 0.5;
    const a = proj(u0);
    const b = proj(u1);
    const sc = (a.sc + b.sc) / 2;
    const h = dh * sc;
    ctx.drawImage(img, (i * iw) / N, 0, iw / N + 1, ih, a.X, -h / 2, b.X - a.X + 1.2, h);
  }
}

/** Các điểm sáng nhất trong ảnh (đá đính, mặt sơn bóng, ly, đèn…) -> chỗ đặt ánh lấp lánh cho tự nhiên. */
function findSpots(img: HTMLImageElement): Array<{ x: number; y: number; s: number }> {
  try {
    const w = 72;
    const h = Math.max(1, Math.round((w * img.naturalHeight) / img.naturalWidth));
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d", { willReadFrequently: true });
    if (!g) return [];
    g.drawImage(img, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data;
    const lum = (x: number, y: number) => {
      const i = (y * w + x) * 4;
      return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    };
    const cand: Array<{ x: number; y: number; v: number }> = [];
    for (let y = 1; y < h - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        const v = lum(x, y);
        if (v < 175) continue;
        // điểm sáng hơn hẳn xung quanh = ánh phản chiếu (không phải cả mảng nền trắng)
        const around = (lum(x - 1, y) + lum(x + 1, y) + lum(x, y - 1) + lum(x, y + 1)) / 4;
        if (v - around > 8 || v > 235) cand.push({ x, y, v: v + (v - around) * 2 });
      }
    cand.sort((p, q) => q.v - p.v);
    const out: Array<{ x: number; y: number; s: number }> = [];
    for (const p of cand) {
      if (out.length >= 14) break;
      if (out.some((o) => Math.hypot(o.x * w - p.x, o.y * h - p.y) < 6)) continue;
      out.push({ x: (p.x + 0.5) / w, y: (p.y + 0.5) / h, s: Math.min(1, (p.v - 175) / 120) });
    }
    return out;
  } catch {
    return [];
  }
}

/** Ánh lấp lánh hình sao 4 cánh tại điểm (x, y). */
function star(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, a: number, rot: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 1.6);
  g.addColorStop(0, `rgba(255,255,255,${a})`);
  g.addColorStop(0.35, `rgba(255,250,235,${a * 0.55})`);
  g.addColorStop(1, "rgba(255,240,220,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  for (let j = 0; j < 8; j++) {
    const rad = j % 2 ? size * 0.16 : size * 1.6;
    const ang = (j * Math.PI) / 4;
    ctx.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Ảnh có tỉ lệ gần 9:16 -> phủ kín; khác nhiều -> ảnh nằm giữa, nền là chính ảnh phóng to làm mờ. */
function layout(iw: number, ih: number) {
  const cover = Math.max(W / iw, H / ih);
  const contain = Math.min(W / iw, H / ih);
  const loss = 1 - (Math.min(W, iw * cover) * Math.min(H, ih * cover)) / (iw * cover * ih * cover);
  return { cover, contain, fill: loss < 0.3 };
}

function drawFx(ctx: CanvasRenderingContext2D, fx: MotionFx[], t: number, secs: number, seed: number, k: number, spotsUsed = false) {
  const now = t * secs;
  if (fx.includes("warm")) {
    const g = ctx.createRadialGradient(W * 0.85, H * 0.08, 0, W * 0.85, H * 0.08, H * 0.75);
    const a = 0.32 + 0.1 * Math.sin(now * 1.3);
    g.addColorStop(0, `rgba(255,190,110,${a})`);
    g.addColorStop(0.5, `rgba(255,140,80,${a * 0.35})`);
    g.addColorStop(1, "rgba(255,120,60,0)");
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = "source-over";
  }
  if (fx.includes("bokeh")) {
    const r = rng(seed + 11);
    ctx.globalCompositeOperation = "screen";
    for (let i = 0; i < 16; i++) {
      const bx = r() * W;
      const by = r() * H;
      const rad = 30 + r() * 80;
      const sp = 20 + r() * 40;
      const ph = r() * 6.28;
      const x = bx + Math.sin(now * 0.5 + ph) * 30;
      const y = (by - now * sp + H * 2) % (H + rad * 2) - rad;
      const a = 0.1 + 0.12 * (0.5 + 0.5 * Math.sin(now * 1.1 + ph));
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, `rgba(255,236,210,${a})`);
      g.addColorStop(0.7, `rgba(255,220,190,${a * 0.6})`);
      g.addColorStop(1, "rgba(255,220,190,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";
  }
  if (fx.includes("steam")) {
    const r = rng(seed + 29);
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.filter = `blur(${Math.max(2, 26 * k).toFixed(1)}px)`;
    for (let i = 0; i < 9; i++) {
      const life = 2.6 + r() * 1.4;
      const off = r() * life;
      const u = ((now + off) % life) / life; // 0..1 vòng đời
      const x = W * (0.36 + r() * 0.28) + Math.sin(u * 5 + i) * 50;
      const y = H * (0.62 - u * 0.42);
      const a = Math.sin(u * Math.PI) * 0.22;
      ctx.fillStyle = `rgba(255,255,255,${a})`;
      ctx.beginPath();
      ctx.ellipse(x, y, 60 + u * 90, 110 + u * 120, Math.sin(u * 3 + i) * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  if (fx.includes("shine")) {
    // vệt sáng chéo lướt qua 1 lần ở giữa clip (và lần nữa nếu clip dài)
    const period = secs > 6 ? secs / 2 : secs;
    const m = ((now % period) / period - 0.25) / 0.5;
    if (m > 0 && m < 1) {
      const cx = lerp(-W * 0.6, W * 1.6, ease(m));
      ctx.save();
      ctx.globalCompositeOperation = "soft-light";
      ctx.translate(cx, H / 2);
      ctx.rotate(-0.42);
      const g = ctx.createLinearGradient(-200, 0, 200, 0);
      g.addColorStop(0, "rgba(255,255,255,0)");
      g.addColorStop(0.5, "rgba(255,255,255,0.85)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(-200, -H * 1.5, 400, H * 3);
      // lõi sáng mềm (không có mép cứng)
      const core = ctx.createLinearGradient(-90, 0, 90, 0);
      core.addColorStop(0, "rgba(255,255,255,0)");
      core.addColorStop(0.5, "rgba(255,255,255,0.22)");
      core.addColorStop(1, "rgba(255,255,255,0)");
      ctx.globalCompositeOperation = "screen";
      ctx.fillStyle = core;
      ctx.fillRect(-90, -H * 1.5, 180, H * 3);
      ctx.restore();
    }
  }
  if (fx.includes("sparkle") && !spotsUsed) {
    const r = rng(seed + 47);
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    for (let i = 0; i < 14; i++) {
      const x = W * (0.12 + r() * 0.76);
      const y = H * (0.18 + r() * 0.62);
      const per = 1.4 + r() * 1.6;
      const ph = r() * per;
      const q = ((now + ph) % per) / per;
      const a = Math.max(0, Math.sin(q * Math.PI)) ** 3;
      if (a < 0.02) continue;
      const s = (14 + r() * 26) * (0.6 + 0.4 * a);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ph + now * 0.4);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, s * 1.6);
      g.addColorStop(0, `rgba(255,255,255,${a})`);
      g.addColorStop(1, "rgba(255,240,220,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      // ngôi sao 4 cánh
      for (let j = 0; j < 8; j++) {
        const rad = j % 2 ? s * 0.18 : s * 1.6;
        const ang = (j * Math.PI) / 4;
        ctx.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
}

export type MotionSrc = { img: HTMLImageElement; bg: HTMLCanvasElement | null; spots: Array<{ x: number; y: number; s: number }> };

/** Vẽ 1 khung hình (dùng cho cả xem thử lẫn xuất). */
export function drawMotionFrame(ctx: CanvasRenderingContext2D, src: MotionSrc, o: { preset: MotionPreset; fx: MotionFx[]; secs: number; seed: number }, t: number, k = 1) {
  const { img, bg, spots } = src;
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  const { cover, contain, fill } = layout(iw, ih);
  const c = camAt(o.preset, t, o.secs, o.seed);
  const now = t * o.secs;
  // k < 1: xem thử trên khung nhỏ (vẽ cùng toạ độ 1080×1920, thu nhỏ)
  ctx.setTransform(k, 0, 0, k, 0, 0);
  ctx.globalAlpha = 1;
  ctx.filter = "none";
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);
  if (bg) {
    // nền mờ chuyển động chậm hơn & ngược chiều nhẹ -> cảm giác có chiều sâu (cũng che mép khi xoay 3D)
    ctx.save();
    ctx.translate(W / 2 - c.x * W * 0.4 - c.rotY * W * 0.12, H / 2 - c.y * H * 0.4);
    ctx.scale(1.12 + (c.scale - 1) * 0.4, 1.12 + (c.scale - 1) * 0.4);
    ctx.drawImage(bg, -W / 2, -H / 2, W, H);
    ctx.restore();
  }
  ctx.save();
  ctx.translate(W / 2 + c.x * W, H / 2 + c.y * H);
  ctx.rotate(c.rot);
  const base = fill ? cover : contain * 0.98;
  // ảnh phủ kín khung: xoay 3D làm mép xa co lại -> phóng thêm chút để không lộ mép
  const s = base * c.scale * (fill ? 1 + 0.35 * Math.abs(Math.sin(c.rotY)) : 0.94);
  const dw = iw * s;
  const dh = ih * s;
  const f: string[] = [];
  if (c.blur > 0.3) f.push(`blur(${(c.blur * k).toFixed(1)}px)`);
  if (Math.abs(c.bright - 1) > 0.005) f.push(`brightness(${c.bright.toFixed(3)})`);
  f.push("contrast(1.05) saturate(1.08)");
  ctx.filter = f.join(" ");
  if (!fill) {
    // đổ bóng mềm cho ảnh nổi trên nền mờ
    ctx.shadowColor = "rgba(0,0,0,0.45)";
    ctx.shadowBlur = 60 * k;
    ctx.shadowOffsetY = 18 * k;
  }
  drawPersp(ctx, img, dw, dh, c.rotY);
  ctx.shadowColor = "transparent";
  ctx.filter = "none";
  // ánh lấp lánh ĐÚNG chỗ sáng thật của ảnh (đá đính, mặt sơn bóng…) — đi theo chuyển động máy quay
  const useSpots = o.fx.includes("sparkle") && spots.length > 0;
  if (useSpots) {
    ctx.globalCompositeOperation = "screen";
    const r = rng(o.seed + 7);
    const sinY = Math.sin(c.rotY);
    for (const sp of spots) {
      const per = 1.1 + r() * 1.4;
      const ph = r() * per;
      // khi xoay 3D, ánh phản chiếu "chạy" theo góc -> lấp lánh lúc bề mặt quay về phía máy
      const q = (((now + ph + sinY * (sp.x - 0.5) * 2) % per) + per) % per / per;
      const a = Math.max(0, Math.sin(q * Math.PI)) ** 4 * (0.55 + 0.45 * sp.s);
      if (a < 0.03) continue;
      const u = sp.x - 0.5;
      const ff = dw * 1.7;
      const sc = ff / (ff + u * dw * sinY);
      star(ctx, u * dw * Math.cos(c.rotY) * sc, (sp.y - 0.5) * dh * sc, (16 + 22 * sp.s) * (0.7 + 0.3 * a), a, ph + now * 0.6);
    }
    ctx.globalCompositeOperation = "source-over";
  }
  ctx.restore();
  drawFx(ctx, o.fx, t, o.secs, o.seed, k, useSpots);
  // viền tối nhẹ để mắt tập trung vào giữa
  const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.72);
  v.addColorStop(0, "rgba(0,0,0,0)");
  v.addColorStop(1, "rgba(0,0,0,0.3)");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
}

/** Nạp ảnh (cần CORS để xuất được file) + dựng sẵn nền mờ. */
export async function loadMotionImage(url: string): Promise<MotionSrc> {
  const img = await new Promise<HTMLImageElement>((res, rej) => {
    const el = new Image();
    el.crossOrigin = "anonymous";
    el.onload = () => (el.naturalWidth ? res(el) : rej(new Error("Ảnh lỗi.")));
    el.onerror = () => rej(new Error("Không tải được ảnh."));
    el.src = url;
  });
  const bg = document.createElement("canvas");
  bg.width = W / 4;
  bg.height = H / 4;
  const b = bg.getContext("2d");
  if (b) {
    const k = Math.max(bg.width / img.naturalWidth, bg.height / img.naturalHeight) * 1.1;
    b.filter = "blur(14px) brightness(0.62) saturate(1.2)";
    b.drawImage(img, (bg.width - img.naturalWidth * k) / 2, (bg.height - img.naturalHeight * k) / 2, img.naturalWidth * k, img.naturalHeight * k);
  }
  return { img, bg, spots: findSpots(img) };
}


export const motionSeed = (s: string) => Array.from(s).reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7);

/** Xuất clip MP4 chuyển động từ 1 ảnh (chạy trên máy người dùng, ~5–15 giây). */
export async function renderMotionClip(o: { url: string; preset: MotionPreset; fx: MotionFx[]; secs: number; seed: number; onProgress?: (r: number) => void }): Promise<Blob> {
  if (typeof window === "undefined" || !("VideoEncoder" in window)) throw new Error("Trình duyệt này chưa hỗ trợ tạo video (cần Chrome hoặc Edge bản mới trên máy tính).");
  const mb = await loadMediabunny();
  const ms = await loadMotionImage(o.url);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("Không tạo được khung vẽ.");
  const target = new mb.BufferTarget();
  const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: "in-memory" }), target });
  const src = new mb.CanvasSource(canvas, { codec: "avc", quality: mb.QUALITY_VERY_HIGH, keyFrameInterval: 1 });
  output.addVideoTrack(src, { frameRate: FPS });
  let done = false;
  try {
    await output.start();
    const n = Math.round(o.secs * FPS);
    for (let f = 0; f < n; f++) {
      drawMotionFrame(ctx, ms, o, n > 1 ? f / (n - 1) : 0);
      await src.add(f / FPS, 1 / FPS);
      if (f % 10 === 0) o.onProgress?.(f / n);
    }
    await output.finalize();
    done = true;
    if (!target.buffer) throw new Error("Không ghép được file MP4.");
    o.onProgress?.(1);
    return new Blob([target.buffer], { type: "video/mp4" });
  } finally {
    if (!done) await output.cancel().catch(() => undefined);
  }
}
