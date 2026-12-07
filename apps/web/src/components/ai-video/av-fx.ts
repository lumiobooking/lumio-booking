import { readSmall } from "@/components/ai-video/av-pixels";
import { AV_HEIGHT, AV_WIDTH, type EditScript, type Particle, type Sticker } from "@/lib/ai-video/script";

// =====================================================================
// HIỆU ỨNG NÂNG CAO cho bộ vẽ (dùng chung xem thử + xuất MP4):
//  - làm nét / khử nhiễu bằng bộ lọc SVG trên canvas
//  - chống rung: đo chuyển động giữa 2 khung liên tiếp (ảnh thu nhỏ) rồi bù ngược, làm mượt
//  - hình "đập" theo phách nhạc
//  - sticker emoji / ảnh bay vào khung, hạt hiệu ứng (lấp lánh, pháo giấy, tuyết, tim)
// Mọi chuyển động tính theo số khung -> xem thử và bản xuất giống nhau.
// =====================================================================

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type Img = { image: CanvasImageSource; width: number; height: number };
// khung chuẩn theo khung hình của video (dọc 1080×1920 · ngang 1920×1080 · vuông 1080×1080) — bộ vẽ đặt trước khi vẽ
let W = AV_WIDTH;
let H = AV_HEIGHT;
export function setFxSize(w: number, h: number): void {
  W = w;
  H = h;
}
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const easeOutBack = (t: number) => {
  const u = clamp01(t) - 1;
  return 1 + 2.70158 * u * u * u + 1.70158 * u * u;
};
/** số giả ngẫu nhiên cố định 0..1 */
const rnd = (n: number, salt: number) => {
  const x = Math.sin(n * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

// ---------------------------------------------------------------- LÀM NÉT / KHỬ NHIỄU
/**
 * Bộ lọc SVG (làm mờ rất nhẹ để khử hạt, rồi tăng nét viền) — trả chuỗi `url(#…)` để gộp vào ctx.filter.
 * Trình duyệt không có DOM (máy chủ / kiểm thử) thì trả "" (bỏ qua).
 */
export function enhanceFilter(e: EditScript["enhance"] | undefined, k: number): string {
  if (!e || (!e.sharpen && !e.denoise) || typeof document === "undefined") return "";
  const s = Math.round(e.sharpen * 10) / 10;
  const d = Math.round(e.denoise * 10) / 10;
  const blur = Math.round(d * 1.1 * k * 100) / 100;
  const id = `avfx-s${s}-d${d}-k${Math.round(k * 100)}`.replace(/\./g, "_");
  if (!document.getElementById(id)) {
    let svg = document.getElementById("avfx-defs") as SVGSVGElement | null;
    if (!svg) {
      svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.id = "avfx-defs";
      svg.setAttribute("width", "0");
      svg.setAttribute("height", "0");
      svg.setAttribute("aria-hidden", "true");
      svg.style.position = "absolute";
      document.body.appendChild(svg);
    }
    const a = s * 0.7;
    const kernel = `0 ${-a} 0 ${-a} ${1 + 4 * a} ${-a} 0 ${-a} 0`;
    const f = document.createElementNS("http://www.w3.org/2000/svg", "filter");
    f.id = id;
    f.setAttribute("color-interpolation-filters", "sRGB");
    f.innerHTML = `${blur > 0 ? `<feGaussianBlur stdDeviation="${blur}" edgeMode="duplicate" result="b"/>` : ""}${s > 0 ? `<feConvolveMatrix order="3" kernelMatrix="${kernel}" edgeMode="duplicate" preserveAlpha="true"/>` : ""}`;
    svg.appendChild(f);
  }
  return `url(#${id})`;
}

// ---------------------------------------------------------------- CHỐNG RUNG
/**
 * Đo độ lệch giữa 2 ảnh xám thu nhỏ (khớp khối, tìm trong ±R điểm). Trả độ lệch (điểm ảnh của ảnh nhỏ).
 * Hàm thuần — kiểm thử được.
 */
export function estimateShift(prev: Uint8Array, cur: Uint8Array, w: number, h: number, r = 4, x0 = r, x1 = w - r): { dx: number; dy: number } {
  let best = Number.POSITIVE_INFINITY;
  let bx = 0;
  let by = 0;
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      let sad = 0;
      for (let y = r; y < h - r; y += 2) {
        const row = y * w;
        const row2 = (y + dy) * w;
        for (let x = Math.max(r, x0); x < Math.min(w - r, x1); x += 2) sad += Math.abs(cur[row + x] - prev[row2 + x + dx]);
      }
      // ưu tiên nhẹ "không lệch" để ảnh tĩnh không bị trôi
      sad *= 1 + 0.01 * (Math.abs(dx) + Math.abs(dy));
      if (sad < best) {
        best = sad;
        bx = dx;
        by = dy;
      }
    }
  }
  return { dx: bx, dy: by };
}

const SW = 64;
const SH = 114;
/**
 * Bộ chống rung theo thời gian thực: tích luỹ đường đi của máy quay (dịch ngang / dọc + XOAY), làm mượt, bù phần rung.
 * strong = chống rung mạnh: làm mượt sâu hơn, bù được nhiều hơn, có bù xoay (đo lệch dọc giữa nửa trái và nửa phải khung).
 */
export class Stabilizer {
  private prev: Uint8Array | null = null;
  private lastFrame = -9;
  private key = "";
  private px = 0;
  private py = 0;
  private pa = 0;
  private sx = 0;
  private sy = 0;
  private sa = 0;
  private out = { x: 0, y: 0, rot: 0 };
  constructor(private readonly strong = false) {}

  /** Độ bù (theo khung 1080×1920, góc radian) cho khung `frame` của đoạn `key`. */
  offset(draw: (c: Ctx2D, dx: number, dy: number, dw: number, dh: number) => void, frame: number, key: string): { x: number; y: number; rot: number } {
    if (frame === this.lastFrame) return this.out;
    // thu nhỏ trên GPU rồi mới đọc điểm ảnh (đọc thẳng khung video lớn mỗi khung -> lag)
    const data = readSmall(SW, SH, (c) => draw(c as Ctx2D, 0, 0, SW, SH));
    if (!data) return { x: 0, y: 0, rot: 0 };
    const gray = new Uint8Array(SW * SH);
    for (let i = 0; i < gray.length; i++) gray[i] = (data[i * 4] * 77 + data[i * 4 + 1] * 150 + data[i * 4 + 2] * 29) >> 8;
    // xem thử có thể nhảy 1-3 khung (máy chậm) — vẫn coi là liên tục; tua / sang đoạn khác thì làm lại từ đầu
    const cont = this.prev && key === this.key && frame > this.lastFrame && frame - this.lastFrame <= 3;
    const r = this.strong ? 6 : 4;
    const k = this.strong ? 0.05 : 0.12;
    if (!cont) {
      this.px = this.py = this.pa = this.sx = this.sy = this.sa = 0;
    } else if (this.prev) {
      const d = estimateShift(this.prev, gray, SW, SH, r);
      this.px += d.dx;
      this.py += d.dy;
      if (this.strong) {
        // xoay: nửa trái và nửa phải lệch dọc ngược nhau
        const L = estimateShift(this.prev, gray, SW, SH, r, r, SW / 2);
        const R = estimateShift(this.prev, gray, SW, SH, r, SW / 2, SW - r);
        this.pa += Math.atan2(R.dy - L.dy, SW / 2);
      }
      this.sx += (this.px - this.sx) * k;
      this.sy += (this.py - this.sy) * k;
      this.sa += (this.pa - this.sa) * k;
    }
    this.prev = gray;
    this.lastFrame = frame;
    this.key = key;
    const lim = this.strong ? 150 : 70;
    const rotLim = (4 * Math.PI) / 180;
    this.out = {
      x: Math.max(-lim, Math.min(lim, (this.sx - this.px) * (W / SW))),
      y: Math.max(-lim, Math.min(lim, (this.sy - this.py) * (H / SH))),
      rot: this.strong ? Math.max(-rotLim, Math.min(rotLim, this.sa - this.pa)) : 0,
    };
    return this.out;
  }
}

// ---------------------------------------------------------------- ĐẬP THEO NHẠC
/** Hệ số phóng tại thời điểm ms: vừa qua 1 phách nhạc thì "đập" nhẹ rồi trả về 1. */
export function beatZoom(beats: readonly number[] | undefined, ms: number): number {
  if (!beats?.length) return 1;
  let lo = 0;
  let hi = beats.length - 1;
  if (ms < beats[0]) return 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (beats[mid] <= ms) lo = mid;
    else hi = mid - 1;
  }
  const dt = ms - beats[lo];
  return dt < 200 ? 1 + 0.035 * (1 - dt / 200) * (1 - dt / 200) : 1;
}

// ---------------------------------------------------------------- STICKER
export type StickerSpan = Sticker & { outStartMs: number; outEndMs: number };
const EMOJI_FONT = `"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;

// ---------------------------------------------------------------- ICON VECTOR (tự vẽ, lưới 24×24)
const ICON_PATHS: Record<string, string> = {
  clock: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z M12 7v5l3 2",
  star: "M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z",
  heart: "M12 20s-7-4.4-9-8.6C1.6 8.3 3.4 5 6.6 5c2 0 3.4 1.1 5.4 3.4C14 6.1 15.4 5 17.4 5c3.2 0 5 3.3 3.6 6.4C19 15.6 12 20 12 20z",
  phone: "M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 3 5a2 2 0 0 1 2-2z",
  calendar: "M4 6h16v14H4z M4 10h16 M8 3v5 M16 3v5",
  pin: "M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z M12 7a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5z",
  tag: "M3 12V4h8l10 10-8 8z M7.5 7.5h.01",
  gift: "M3 9h18v4H3z M5 13h14v8H5z M12 9v12 M12 9c-2-4-6-4-6-1.5S10 9 12 9c2 0 6 .5 6-1.5S14 5 12 9z",
  sparkle: "M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z M19 3l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z",
  check: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z M8 12.5l3 3 5-6",
  percent: "M5 19L19 5 M7 5a2 2 0 1 0 0 4a2 2 0 1 0 0-4z M17 15a2 2 0 1 0 0 4a2 2 0 1 0 0-4z",
  scissors: "M6 4a3 3 0 1 0 0 6a3 3 0 1 0 0-6z M6 14a3 3 0 1 0 0 6a3 3 0 1 0 0-6z M8.5 8.5L20 19 M8.5 15.5L20 5",
  crown: "M3 19h18 M4 16l-1-9 5 4 4-7 4 7 5-4-1 9z",
  camera: "M3 8h4l2-3h6l2 3h4v12H3z M12 10a4 4 0 1 0 0 8a4 4 0 1 0 0-8z",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z M8.5 12l2.5 2.5 4.5-5",
  thumbs: "M7 10v11H3V10z M7 10l4-7c1.7 0 3 1.3 3 3v3h5a2 2 0 0 1 2 2.3l-1.4 8A2 2 0 0 1 17.6 21H7",
  leaf: "M5 19C5 9 12 4 20 4c0 8-5 15-15 15z M5 19l8-8",
  cup: "M4 8h13v6a6 6 0 0 1-6 6h-1a6 6 0 0 1-6-6z M17 10h2a2 2 0 0 1 0 4h-2 M8 2v3 M12 2v3",
  snow: "M12 2v20 M3.3 7l17.4 10 M3.3 17l17.4-10",
  fire: "M12 22c-4 0-7-3-7-7 0-4 4-6 4-10 3 2 5 5 5 8 1-1 2-2 2-4 2 2 3 4 3 6 0 4-3 7-7 7z",
  bell: "M6 16v-5a6 6 0 0 1 12 0v5l2 2H4z M10 20a2 2 0 0 0 4 0",
  diamond: "M6 3h12l4 6-10 12L2 9z M2 9h20 M12 21L9 9l3-6 3 6z",
  smile: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z M8 14c1 1.5 2.5 2.3 4 2.3s3-.8 4-2.3 M9 9.5h.01 M15 9.5h.01",
};
const pathCache = new Map<string, Path2D>();
function iconPath(name: string): Path2D | null {
  if (typeof Path2D === "undefined" || !ICON_PATHS[name]) return null;
  let p = pathCache.get(name);
  if (!p) {
    p = new Path2D(ICON_PATHS[name]);
    pathCache.set(name, p);
  }
  return p;
}

/** Huy hiệu icon: vòng tròn màu thương hiệu + icon trắng tự vẽ nét + nhãn chữ trượt ra bên phải. */
function drawIconBadge(ctx: Ctx2D, name: string, label: string | undefined, w: number, f: number, brand: string, sans = '"Be Vietnam Pro", sans-serif'): void {
  const r = w / 2;
  ctx.save();
  // vòng sáng toả nhẹ
  ctx.shadowColor = "rgba(0,0,0,0.4)";
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  const g = ctx.createLinearGradient(-r, -r, r, r);
  g.addColorStop(0, brand);
  g.addColorStop(1, "#111827");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.lineWidth = Math.max(3, r * 0.08);
  ctx.strokeStyle = "rgba(255,255,255,0.85)";
  ctx.beginPath();
  ctx.arc(0, 0, r - ctx.lineWidth / 2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp01(f / 14));
  ctx.stroke();
  const p = iconPath(name);
  if (p) {
    const k = (r * 1.15) / 24;
    ctx.save();
    ctx.translate(-12 * k, -12 * k);
    ctx.scale(k, k);
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#FFFFFF";
    // nét tự vẽ ra
    ctx.setLineDash([90, 90]);
    ctx.lineDashOffset = 90 * (1 - clamp01((f - 2) / 14));
    ctx.stroke(p);
    ctx.restore();
  }
  if (label) {
    const size = Math.max(28, r * 0.62);
    // phông thật của app (next/font đặt tên phông dạng mã) — trước đây ghi cứng tên nên nhãn icon luôn ra phông hệ thống
    ctx.font = `800 ${Math.round(size)}px ${sans}`;
    const tw = ctx.measureText(label).width;
    const reveal = clamp01((f - 6) / 10);
    const h = size * 1.5;
    ctx.save();
    ctx.beginPath();
    ctx.rect(r * 0.6, -h, (tw + size * 1.6) * reveal + 2, h * 2);
    ctx.clip();
    ctx.fillStyle = "rgba(255,255,255,0.96)";
    roundRect(ctx, r * 0.6, -h / 2, tw + size * 1.6, h, h / 2);
    ctx.fill();
    ctx.fillStyle = "#111827";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(label, r * 0.6 + size * 0.95, 2);
    ctx.restore();
  }
  ctx.restore();
}

export function drawStickers(ctx: Ctx2D, list: readonly StickerSpan[], ms: number, fps: number, images: Map<string, Img>, brand = "#4F8CFF", sans?: string): void {
  for (const s of list) {
    if (ms < s.outStartMs || ms >= s.outEndMs) continue;
    const f = ((ms - s.outStartMs) * fps) / 1000;
    const left = ((s.outEndMs - ms) * fps) / 1000;
    const inT = clamp01(f / 10);
    const outA = clamp01(left / 6);
    let x = s.x * W;
    let y = s.y * H;
    let scale = 1;
    let rot = 0;
    let alpha = outA;
    switch (s.anim) {
      case "pop":
        scale = 0.2 + 0.8 * easeOutBack(inT);
        alpha *= clamp01(f / 3);
        break;
      case "bounce":
        y -= Math.abs(Math.sin(f / 6)) * 40 * Math.max(0.3, 1 - f / 60);
        scale = 0.4 + 0.6 * easeOutBack(inT);
        break;
      case "fly_left":
        x = -W * 0.4 + (x + W * 0.4) * easeOutBack(inT);
        rot = -0.35 * (1 - inT) - 0.06;
        break;
      case "fly_right":
        x = W * 1.4 - (W * 1.4 - x) * easeOutBack(inT);
        rot = 0.35 * (1 - inT) + 0.06;
        break;
      case "fly_up":
        y = H * 1.2 - (H * 1.2 - y) * easeOutBack(inT);
        rot = 0.04;
        break;
      case "spin":
        rot = (1 - easeOutBack(inT)) * Math.PI * 1.5;
        scale = 0.3 + 0.7 * easeOutBack(inT);
        break;
      default:
        // float: lơ lửng nhẹ
        y += Math.sin(f / 14) * 14;
        alpha *= clamp01(f / 6);
        scale = 0.85 + 0.15 * clamp01(f / 8);
    }
    if (alpha <= 0.01) continue;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(scale, scale);
    // cỡ sticker theo cạnh ngắn của khung (ngang / vuông không bị to quá)
    const w = s.size * Math.min(W, H);
    if (s.kind === "icon") {
      drawIconBadge(ctx, s.value, s.label, Math.max(90, w), f, brand, sans);
    } else if (s.kind === "emoji") {
      ctx.font = `${Math.round(w)}px ${EMOJI_FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.shadowColor = "rgba(0,0,0,0.35)";
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 6;
      ctx.fillText(s.value, 0, 0);
    } else {
      const img = images.get(s.value);
      if (img) {
        const h = (w * img.height) / img.width;
        const pad = Math.max(10, w * 0.04);
        ctx.shadowColor = "rgba(0,0,0,0.45)";
        ctx.shadowBlur = 40;
        ctx.shadowOffsetY = 16;
        ctx.fillStyle = "#FFFFFF";
        roundRect(ctx, -w / 2 - pad, -h / 2 - pad, w + pad * 2, h + pad * 2, 22);
        ctx.fill();
        ctx.shadowColor = "transparent";
        ctx.save();
        roundRect(ctx, -w / 2, -h / 2, w, h, 14);
        ctx.clip();
        ctx.drawImage(img.image, -w / 2, -h / 2, w, h);
        ctx.restore();
      }
    }
    ctx.restore();
  }
}

function roundRect(ctx: Ctx2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ---------------------------------------------------------------- HẠT HIỆU ỨNG
export type ParticleSpan = Particle & { outStartMs: number; outEndMs: number };
const CONFETTI = ["#FF4D6D", "#FFD25A", "#4F8CFF", "#2FD07F", "#C084FC", "#FF9F45"];

function star(ctx: Ctx2D, r: number): void {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const rr = i % 2 ? r * 0.22 : r;
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
}
function heart(ctx: Ctx2D, s: number): void {
  ctx.beginPath();
  ctx.moveTo(0, s * 0.3);
  ctx.bezierCurveTo(-s, -s * 0.4, -s * 0.4, -s * 1.1, 0, -s * 0.45);
  ctx.bezierCurveTo(s * 0.4, -s * 1.1, s, -s * 0.4, 0, s * 0.3);
  ctx.closePath();
}

export function drawParticles(ctx: Ctx2D, list: readonly ParticleSpan[], ms: number): void {
  for (const p of list) {
    if (ms < p.outStartMs || ms >= p.outEndMs) continue;
    const t = (ms - p.outStartMs) / 1000;
    const fade = clamp01(t / 0.3) * clamp01((p.outEndMs - ms) / 400);
    const n = p.kind === "snow" ? 70 : p.kind === "sparkle" ? 26 : 46;
    ctx.save();
    for (let i = 0; i < n; i++) {
      const r1 = rnd(i, 1);
      const r2 = rnd(i, 2);
      const r3 = rnd(i, 3);
      if (p.kind === "sparkle") {
        const life = 1.1 + r3 * 0.8;
        const ph = (t + r1 * life) % life;
        const a = Math.sin((ph / life) * Math.PI);
        const x = (0.08 + r1 * 0.78) * W;
        const y = (0.08 + r2 * 0.8) * H;
        ctx.globalAlpha = fade * a;
        ctx.fillStyle = r3 > 0.5 ? "#FFF6D6" : "#FFFFFF";
        ctx.shadowColor = "rgba(255,230,150,0.9)";
        ctx.shadowBlur = 18;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(ph);
        star(ctx, 16 + r3 * 26);
        ctx.fill();
        ctx.restore();
      } else if (p.kind === "confetti") {
        const speed = 380 + r2 * 420;
        const y = ((-0.1 + r1 * 0.3) * H + t * speed) % (H * 1.15);
        const x = r3 * W + Math.sin(t * 3 + i) * 40;
        ctx.globalAlpha = fade;
        ctx.fillStyle = CONFETTI[i % CONFETTI.length];
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(t * (2 + r2 * 4) + i);
        ctx.scale(1, Math.abs(Math.cos(t * 5 + i)) + 0.2);
        ctx.fillRect(-9, -14, 18, 28);
        ctx.restore();
      } else if (p.kind === "snow") {
        const speed = 90 + r2 * 160;
        const y = (r1 * H + t * speed) % H;
        const x = r3 * W + Math.sin(t * 1.4 + i) * 30;
        ctx.globalAlpha = fade * (0.55 + r2 * 0.45);
        ctx.fillStyle = "#FFFFFF";
        ctx.beginPath();
        ctx.arc(x, y, 4 + r2 * 8, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const speed = 160 + r2 * 200;
        const y = H - ((r1 * H + t * speed) % (H * 0.9));
        const x = r3 * W + Math.sin(t * 2 + i) * 50;
        ctx.globalAlpha = fade * 0.9;
        ctx.fillStyle = i % 3 ? "#FF4D6D" : "#FF8FAB";
        ctx.save();
        ctx.translate(x, y);
        heart(ctx, 18 + r2 * 22);
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.restore();
  }
}
