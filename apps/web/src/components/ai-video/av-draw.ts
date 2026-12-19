import { loadAvFonts } from "@/components/ai-video/av-fonts";
import { AV_HEIGHT, AV_WIDTH, type EditScript } from "@/lib/ai-video/script";
import { beatZoom, drawParticles, drawStickers, enhanceFilter, setFxSize, Stabilizer, type ParticleSpan, type StickerSpan } from "@/components/ai-video/av-fx";
import { readSmall } from "@/components/ai-video/av-pixels";
import { drawPersonOver, loadSegmenter, personCoverage, personTop, segmenterReady, setSegSize } from "@/components/ai-video/av-segment";
import { jumpZoomAt } from "@/lib/ai-video/clean";
import { buildCallouts, buildCaptionChunks, buildOverlaySpans, buildSecondLines, buildTimeline, msToFrames, segmentAt, type CalloutSpan, type CaptionChunk, type SecondLine, type Timeline } from "@/lib/ai-video/timeline";
import type { AvAssetUrls } from "@/lib/ai-video/types";

// =====================================================================
// BỘ VẼ KHUNG HÌNH (Canvas 2D) — tự viết, không dùng thư viện dựng video trả phí.
// Đọc đúng 1 thứ: kịch bản dựng (JSON) + link file. CÙNG 1 hàm drawFrame cho XEM THỬ và XUẤT MP4
// -> thấy sao xuất vậy. Mọi kích thước tính theo khung 1080 × 1920; `k` là tỉ lệ điểm ảnh thật / khung chuẩn
// (xem thử vẽ ở 540 × 960 -> k = 0.5, xuất file k = 1).
// Vùng an toàn TikTok / Reels: tránh ~13% trên, ~25% dưới, ~12% phải, ~8% trái.
// =====================================================================

export type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
/** Tên font dùng cho canvas (đã nạp sẵn): chữ thường · chữ hẹp đậm cho từ khoá · chữ viết tay. */
export type AvFonts = { sans: string; display: string; hand: string };
/** Nguồn hình của 1 khung: thẻ video (xem thử) hoặc khung đã giải mã (xuất file). */
export type FrameSource = { width: number; height: number; draw: (ctx: Ctx2D, dx: number, dy: number, dw: number, dh: number) => void };
export type RenderModel = {
  script: EditScript;
  tl: Timeline;
  chunks: CaptionChunk[];
  callouts: CalloutSpan[];
  second: SecondLine[];
  fonts: AvFonts;
  logo: { image: CanvasImageSource; width: number; height: number } | null;
  /** các nguồn là ảnh tĩnh, đã nạp sẵn (mã nguồn -> ảnh) */
  images: Map<string, { image: CanvasImageSource; width: number; height: number }>;
  /** sticker / hạt hiệu ứng theo thời gian xuất ra — kịch bản cũ không có */
  stickers?: StickerSpan[];
  particles?: ParticleSpan[];
  /** bộ chống rung (giữ trạng thái giữa các khung liên tiếp) */
  stab?: Stabilizer;
  /** vị trí chữ đã chọn theo chỗ trống trong hình (mã cụm chữ -> vị trí) */
  place?: Map<string, CalloutSpan["position"]>;
  /** chữ sau người: đỉnh đầu (px khung chuẩn) đo được ở đầu cụm chữ */
  behindAt?: Map<string, number | null>;
  /** phóng gần xen kẽ ở các chỗ cắt nhảy (jump cut) của video người nói — theo từng đoạn */
  jumps?: number[];
  /** CHỈ XEM THỬ: so sánh trước / sau — vị trí đường chia (0..1); bên trái là hình gốc chưa chỉnh màu / làm nét */
  compare?: number | null;
  /** CHUYỂN CẢNH MƯỢT: ảnh chụp khung cuối của cảnh trước (để cảnh cũ trượt / phóng / mờ ra trong lúc cảnh mới vào) */
  snap?: { canvas: HTMLCanvasElement | OffscreenCanvas; scene: number; frame: number } | null;
};

/**
 * Ảnh tĩnh -> nguồn hình có chuyển động phóng chậm (Ken Burns). progress 0..1 = vị trí trong đoạn đang hiện.
 * Trả null nếu nguồn không phải ảnh.
 */
export function imageFrame(m: RenderModel, sourceId: string | undefined, progress: number, seed = 0): FrameSource | null {
  applyScriptSize(m.script);
  const img = sourceId ? m.images.get(sourceId) : undefined;
  if (!img) return null;
  // chuyển động máy quay mượt (ease in-out): lần lượt đẩy vào / kéo ra, lia trái / phải theo từng đoạn
  const e = easeInOutSine(progress);
  const kind = seed % 4;
  const k = kind === 1 ? 1.14 - 0.12 * e : 1.02 + 0.12 * e;
  const pan = kind === 2 ? -1 : kind === 3 ? 1 : 0;
  return {
    width: img.width,
    height: img.height,
    draw: (c, dx, dy, dw, dh) => {
      const ox = pan * (dw * (k - 1)) * (e - 0.5);
      c.drawImage(img.image, dx - (dw * (k - 1)) / 2 + ox, dy - (dh * (k - 1)) / 2, dw * k, dh * k);
    },
  };
}

// KHUNG CHUẨN theo khung hình của kịch bản: dọc 1080×1920 (mặc định) · ngang 1920×1080 · vuông 1080×1080.
// Đặt lại ở đầu mỗi lần vẽ / dựng model (vẽ là đồng bộ nên không lẫn giữa các video).
let W: number = AV_WIDTH;
let H: number = AV_HEIGHT;
/** Đặt khung chuẩn theo kịch bản (gọi trước khi vẽ). Trả về kích thước để nơi khác dùng (canvas, xuất file). */
export function applyScriptSize(script: Pick<EditScript, "meta">): { w: number; h: number } {
  const w = script.meta.width || AV_WIDTH;
  const h = script.meta.height || AV_HEIGHT;
  if (w !== W || h !== H) {
    W = w;
    H = h;
    // dọc: lệch trái tránh cột nút TikTok · ngang / vuông: giữa khung
    SAFE_CX = h > w ? 518 : w / 2;
    setFxSize(w, h);
    setSegSize(w, h);
  }
  return { w, h };
}
/** tâm ngang của vùng an toàn (lệch trái vì cột nút bên phải) */
let SAFE_CX = 518;
/** vị trí dọc (px) thiết kế cho khung cao 1920 -> quy theo chiều cao khung thật (ngang / vuông vẫn đúng chỗ) */
const Y = (v: number) => (v * H) / 1920;
/** khoảng cách tính từ ĐÁY khung (thiết kế cho cao 1920) */
const YB = (fromBottom: number) => H - (fromBottom * H) / 1920;
const CREAM = "#F3E2B8";
const INK = "#1A1A1A";
const GOLD = "#FFD25A";

type Painter = { ctx: Ctx2D; k: number; fonts: AvFonts; grade?: Grade | null; enh?: string; compare?: number | null };

/** Chỉnh màu: bộ lọc canvas + lớp phủ màu nhẹ (soft-light). Trình duyệt không hỗ trợ ctx.filter thì chỉ còn lớp phủ. */
export type Grade = { filter: string; tint: string | null };
const LOOK_BASE: Record<NonNullable<EditScript["look"]>["preset"], Grade> = {
  none: { filter: "", tint: null },
  warm: { filter: "sepia(0.12) saturate(1.1)", tint: "rgba(255,166,82,0.16)" },
  cool: { filter: "saturate(1.02)", tint: "rgba(70,140,255,0.16)" },
  vivid: { filter: "saturate(1.35) contrast(1.08)", tint: null },
  film: { filter: "contrast(1.08) saturate(0.82) sepia(0.14)", tint: "rgba(24,52,70,0.14)" },
  bright: { filter: "brightness(1.08) contrast(0.96) saturate(1.05)", tint: "rgba(255,255,255,0.06)" },
  bw: { filter: "grayscale(1) contrast(1.1)", tint: null },
};
export function gradeOf(look: EditScript["look"] | undefined | null): Grade | null {
  if (!look) return null;
  const base = LOOK_BASE[look.preset] ?? LOOK_BASE.none;
  const extra = [look.brightness !== 1 ? `brightness(${look.brightness})` : "", look.contrast !== 1 ? `contrast(${look.contrast})` : "", look.saturation !== 1 ? `saturate(${look.saturation})` : ""].filter(Boolean).join(" ");
  const filter = [base.filter, extra].filter(Boolean).join(" ");
  return filter || base.tint ? { filter, tint: base.tint } : null;
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
/** nội suy tuyến tính, chặn hai đầu */
const ramp = (x: number, x0: number, x1: number, y0: number, y1: number) => (x1 === x0 ? y1 : y0 + (y1 - y0) * clamp01((x - x0) / (x1 - x0)));
const easeOutBack = (t: number) => {
  const u = clamp01(t) - 1;
  return 1 + 2.70158 * u * u * u + 1.70158 * u * u;
};
/** lò xo (dao động tắt dần) — chuyển động "có đà" như motion graphics chuyên nghiệp. t tính bằng khung hình. */
export const spring = (t: number, freq = 0.32, damp = 0.22) => (t <= 0 ? 0 : 1 - Math.exp(-damp * t) * Math.cos(freq * t));
const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * clamp01(t)));
const easeInOutSine = (t: number) => -(Math.cos(Math.PI * clamp01(t)) - 1) / 2;

function setFont(p: Painter, weight: number, size: number, family: string): void {
  p.ctx.font = `${weight} ${Math.round(size * 100) / 100}px ${family}`;
}
/** Bóng đổ không chịu ảnh hưởng của phép co giãn canvas nên phải tự nhân k. */
function setShadow(p: Painter, color: string, blur: number, offsetY: number): void {
  p.ctx.shadowColor = color;
  p.ctx.shadowBlur = blur * p.k;
  p.ctx.shadowOffsetX = 0;
  p.ctx.shadowOffsetY = offsetY * p.k;
}
function clearShadow(p: Painter): void {
  p.ctx.shadowColor = "rgba(0,0,0,0)";
  p.ctx.shadowBlur = 0;
  p.ctx.shadowOffsetY = 0;
}

type TextPaint = { fill: string | CanvasGradient; stroke?: string; strokeWidth?: number; shadow?: readonly [color: string, blur: number, offsetY: number]; /** vẽ từng chữ / từng từ rời: tự lót nền ở cấp cả khối, không lót từng mẩu */ noPlate?: boolean };

// ---------------------------------------------------------------- CHỮ LUÔN ĐỌC ĐƯỢC
// Đo độ sáng THẬT của nền ngay sau dòng chữ (hình video / hộp màu đã vẽ). Chữ và nền quá giống nhau
// (chữ trắng trên tường trắng, chữ màu thương hiệu trên hộp cùng màu…) -> lót 1 tấm nền mờ màu ngược lại sau chữ.
let FRAME_NO = 0;
const bgCache = new Map<string, { lum: number; at: number }>();
/** độ sáng 0..1 của màu chữ ("#rrggbb" / "rgb(a)"); dải màu (gradient) coi như sáng */
function lumOfFill(f: string | CanvasGradient): number | null {
  if (typeof f !== "string") return 0.85;
  const h = /^#([0-9a-f]{6})$/i.exec(f);
  if (h) {
    const n = parseInt(h[1], 16);
    return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  }
  const r = /^rgba?\((\d+)[ ,]+(\d+)[ ,]+(\d+)/i.exec(f);
  return r ? (0.299 * Number(r[1]) + 0.587 * Number(r[2]) + 0.114 * Number(r[3])) / 255 : null;
}
/** độ sáng trung bình của vùng (toạ độ khung chuẩn, theo phép biến đổi hiện tại của ctx) */
function regionLum(ctx: Ctx2D, x0: number, y0: number, x1: number, y1: number): number | null {
  try {
    const t = ctx.getTransform();
    const pts = [
      [x0, y0],
      [x1, y0],
      [x0, y1],
      [x1, y1],
    ].map(([x, y]) => [t.a * x + t.c * y + t.e, t.b * x + t.d * y + t.f]);
    const cw = ctx.canvas.width;
    const ch = ctx.canvas.height;
    const L = Math.max(0, Math.floor(Math.min(...pts.map((q) => q[0]))));
    const T = Math.max(0, Math.floor(Math.min(...pts.map((q) => q[1]))));
    const R = Math.min(cw, Math.ceil(Math.max(...pts.map((q) => q[0]))));
    const B = Math.min(ch, Math.ceil(Math.max(...pts.map((q) => q[1]))));
    if (R - L < 2 || B - T < 2) return null;
    // KHÔNG đọc thẳng khung vẽ chính (làm mất tăng tốc phần cứng -> lag): thu nhỏ trên GPU rồi mới đọc
    const sw = Math.min(48, R - L);
    const sh = Math.max(1, Math.min(32, Math.round(((B - T) * sw) / (R - L))));
    const d = readSmall(sw, sh, (c) => c.drawImage(ctx.canvas as CanvasImageSource, L, T, R - L, B - T, 0, 0, sw, sh));
    if (!d) return null;
    const step = 4;
    let sum = 0;
    let n = 0;
    for (let i = 0; i < d.length; i += step) {
      sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      n++;
    }
    return n ? sum / n / 255 : null;
  } catch {
    // khung bị "nhiễm" nguồn khác (CORS) -> bỏ qua, vẽ như cũ
    return null;
  }
}
/** như regionLum nhưng nhớ kết quả ~12 khung hình (đọc điểm ảnh tốn thời gian) */
function cachedLum(ctx: Ctx2D, key: string, x0: number, y0: number, x1: number, y1: number): number | null {
  const hit = bgCache.get(key);
  if (hit && FRAME_NO - hit.at <= 20 && FRAME_NO >= hit.at) return hit.lum;
  const lum = regionLum(ctx, x0, y0, x1, y1);
  if (lum === null) return null;
  if (bgCache.size > 400) bgCache.clear();
  bgCache.set(key, { lum, at: FRAME_NO });
  return lum;
}
function ensureLegible(p: Painter, text: string, x: number, y: number, o: TextPaint): void {
  const fl = lumOfFill(o.fill);
  if (fl === null || !text.trim()) return;
  const { ctx } = p;
  const m = ctx.measureText(text);
  const asc = m.actualBoundingBoxAscent || parseFloat(ctx.font) * 0.8;
  const desc = m.actualBoundingBoxDescent || parseFloat(ctx.font) * 0.2;
  const w = m.width;
  const left = ctx.textAlign === "center" ? x - w / 2 : ctx.textAlign === "right" || ctx.textAlign === "end" ? x - w : x;
  const top = ctx.textBaseline === "middle" ? y - (asc + desc) / 2 : ctx.textBaseline === "top" ? y : y - asc;
  const h = asc + desc;
  const key = `${text}|${Math.round(left / 40)}|${Math.round(top / 40)}`;
  let hit = bgCache.get(key);
  if (!hit || FRAME_NO - hit.at > 12 || FRAME_NO < hit.at) {
    const lum = regionLum(ctx, left, top, left + w, top + h);
    if (lum === null) return;
    hit = { lum, at: FRAME_NO };
    if (bgCache.size > 400) bgCache.clear();
    bgCache.set(key, hit);
  }
  // viền đậm ngược màu cũng giúp đọc được: chữ sáng có viền tối đủ dày thì chỉ cần nền không quá sáng
  const strongStroke = Boolean(o.stroke && (o.strokeWidth ?? 0) >= 10);
  const diff = Math.abs(fl - hit.lum);
  if (diff >= (strongStroke ? 0.18 : 0.38)) return;
  const pad = h * 0.28;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0)";
  ctx.beginPath();
  ctx.roundRect(left - pad * 1.2, top - pad, w + pad * 2.4, h + pad * 2, Math.min(h * 0.45, 26));
  ctx.fillStyle = fl > 0.5 ? "rgba(8,10,16,0.58)" : "rgba(255,255,255,0.78)";
  ctx.fill();
  ctx.restore();
}

/** Vẽ chữ: viền trước (kèm bóng), tô sau — giống paint-order: stroke fill. Tự lót nền khi chữ trùng màu nền. */
function paintText(p: Painter, text: string, x: number, y: number, o: TextPaint): void {
  const { ctx } = p;
  if (!o.noPlate) ensureLegible(p, text, x, y, o);
  // chữ tối + viền tối (hoặc chữ sáng + viền sáng) -> đổi viền sang màu ngược lại
  const fl = lumOfFill(o.fill);
  const sl = o.stroke ? lumOfFill(o.stroke) : null;
  if (o.stroke && fl !== null && sl !== null && Math.abs(fl - sl) < 0.35) o = { ...o, stroke: fl > 0.5 ? "rgba(0,0,0,0.75)" : "rgba(255,255,255,0.9)" };
  if (o.stroke && o.strokeWidth) {
    ctx.lineJoin = "round";
    ctx.lineWidth = o.strokeWidth;
    ctx.strokeStyle = o.stroke;
    if (o.shadow) setShadow(p, o.shadow[0], o.shadow[1], o.shadow[2]);
    ctx.strokeText(text, x, y);
    clearShadow(p);
    ctx.fillStyle = o.fill;
    ctx.fillText(text, x, y);
    return;
  }
  if (o.shadow) setShadow(p, o.shadow[0], o.shadow[1], o.shadow[2]);
  ctx.fillStyle = o.fill;
  ctx.fillText(text, x, y);
  clearShadow(p);
}

function fillRound(p: Painter, x: number, y: number, w: number, h: number, r: number, fill: string): void {
  const { ctx } = p;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
  ctx.fillStyle = fill;
  ctx.fill();
}

/** Ngắt 1 câu thành nhiều dòng vừa bề ngang (font phải đặt trước). */
function wrapLines(ctx: Ctx2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let cur = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = cur ? `${cur} ${word}` : word;
    if (cur && ctx.measureText(next).width > maxWidth) {
      lines.push(cur);
      cur = word;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines;
}

/** Giữ màu chữ nếu đủ tương phản với nền, không thì đổi sang đen / trắng. */
function readableOn(fg: string, bg: string): string {
  const a = lumOfFill(fg);
  const b = lumOfFill(bg);
  return a === null || b === null || Math.abs(a - b) >= 0.4 ? fg : inkOn(bg);
}

/** Màu chữ dễ đọc trên nền màu thương hiệu. */
function inkOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.62 ? "#101828" : "#FFFFFF";
}

// ---------------------------------------------------------------- CAMERA TRÒN (người nói trên cảnh minh hoạ)
/**
 * Người nói thu nhỏ trong VÒNG TRÒN viền trắng, đặt dưới giữa khung (dọc) hoặc góc phải dưới (ngang / vuông).
 * Cắt khung quanh vùng mặt (38% chiều cao), bật vào kiểu "pop" ở đầu cảnh.
 */
function drawCircleCam(p: Painter, src: FrameSource, nIn: number): void {
  const ctx = p.ctx;
  const vertical = H > W;
  const D = Math.round((vertical ? W * 0.36 : Math.min(W, H) * 0.34) * Math.min(1, easeOutBack(Math.min(1, Math.max(0, nIn) / 9))));
  if (D < 8) return;
  const r = D / 2;
  const cx = vertical ? W / 2 : W - r - Math.round(W * 0.04);
  const cy = vertical ? Math.round(H * 0.63) : H - r - Math.round(H * 0.08);
  const s = Math.max(D / src.width, D / src.height) * 1.35;
  const dw = src.width * s;
  const dh = src.height * s;
  const dx = cx - dw / 2;
  const dy = Math.min(cy - r, Math.max(cy + r - dh, cy - dh * 0.38));
  ctx.save();
  // bóng mềm dưới vòng tròn để tách khỏi nền
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.arc(cx, cy, r + 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  const g = p.grade;
  const filter = [p.enh ?? "", g?.filter ?? ""].filter(Boolean).join(" ");
  if (filter && "filter" in ctx) ctx.filter = filter;
  src.draw(ctx, dx, dy, dw, dh);
  if (filter && "filter" in ctx) ctx.filter = "none";
  ctx.restore();
}

// ---------------------------------------------------------------- HÌNH NGƯỜI NÓI
/** Phủ kín khung 9:16; phóng gần quanh điểm 40% chiều cao (vùng mặt) để không cắt mất đầu. */
function drawVideo(p: Painter, src: FrameSource, zoom: number, shiftX = 0, shiftY = 0, blur = 0, rot = 0): void {
  const s = Math.max(W / src.width, H / src.height) * zoom;
  const dw = src.width * s;
  const dh = src.height * s;
  const g = p.grade;
  const filter = [p.enh ?? "", g?.filter ?? "", blur > 0.3 ? `blur(${Math.round(blur * 10) / 10}px)` : ""].filter(Boolean).join(" ");
  if (filter && "filter" in p.ctx) p.ctx.filter = filter;
  if (rot) {
    p.ctx.save();
    p.ctx.translate(W / 2, H / 2);
    p.ctx.rotate(rot);
    p.ctx.translate(-W / 2, -H / 2);
  }
  src.draw(p.ctx, (W - dw) / 2 + shiftX, H * 0.4 - dh * 0.4 + shiftY, dw, dh);
  if (rot) p.ctx.restore();
  if (filter && "filter" in p.ctx) p.ctx.filter = "none";
  if (g?.tint) {
    const prev = p.ctx.globalCompositeOperation;
    p.ctx.globalCompositeOperation = "soft-light";
    p.ctx.fillStyle = g.tint;
    p.ctx.fillRect(0, 0, W, H);
    p.ctx.globalCompositeOperation = prev;
  }
  // SO SÁNH TRƯỚC / SAU (chỉ khi xem thử): vẽ lại phần bên trái bằng hình GỐC (không chỉnh màu, không làm nét)
  if (p.compare !== null && p.compare !== undefined) {
    const cx = W * Math.min(0.95, Math.max(0.05, p.compare));
    p.ctx.save();
    p.ctx.beginPath();
    p.ctx.rect(0, 0, cx, H);
    p.ctx.clip();
    if (blur > 0.3 && "filter" in p.ctx) p.ctx.filter = `blur(${Math.round(blur * 10) / 10}px)`;
    if (rot) {
      p.ctx.translate(W / 2, H / 2);
      p.ctx.rotate(rot);
      p.ctx.translate(-W / 2, -H / 2);
    }
    src.draw(p.ctx, (W - dw) / 2 + shiftX, H * 0.4 - dh * 0.4 + shiftY, dw, dh);
    p.ctx.restore();
    if ("filter" in p.ctx) p.ctx.filter = "none";
    p.ctx.fillStyle = "rgba(255,255,255,0.9)";
    p.ctx.fillRect(cx - 2, 0, 4, H);
    setFont(p, 800, 30, p.fonts.sans);
    p.ctx.textBaseline = "top";
    const tag = (txt: string, x: number, right: boolean) => {
      const w = p.ctx.measureText(txt).width + 28;
      const x0 = right ? x - w : x;
      p.ctx.fillStyle = "rgba(10,12,18,0.72)";
      p.ctx.fillRect(x0, 150, w, 48);
      p.ctx.fillStyle = "#FFFFFF";
      p.ctx.fillText(txt, x0 + 14, 160);
    };
    tag("GỐC", cx - 16, true);
    tag("ĐÃ CHỈNH", cx + 16, false);
  }
}

const TRANSITION_FRAMES = 9;
/** shiftY / blur / glitch / light chỉ có ở các hiệu ứng mới; bỏ trống = 0. */
export type SceneFx = { zoom: number; shiftX: number; overlay: string | null; alpha: number; shiftY?: number; blur?: number; glitch?: number; light?: number; smear?: number; rot?: number; burn?: number; rgb?: number; bright?: number };
/** số giả ngẫu nhiên cố định theo khung hình -> xem thử và bản xuất giống hệt nhau */
const jitter = (n: number, salt: number) => {
  const x = Math.sin(n * 12.9898 + salt * 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
};
/** Hiệu ứng vào cảnh ở vài khung hình đầu: giật phóng, loé sáng, trượt, mờ dần, phóng mờ, lia nhanh, nhiễu, rung, loé ánh sáng. */
export function sceneFx(kind: string, n: number): SceneFx {
  const frames = kind === "light" || kind === "burn" ? 14 : kind === "shake" || kind === "bounce" ? 12 : kind === "spin" ? 11 : TRANSITION_FRAMES;
  const t = clamp01(n / frames);
  const ease = 1 - (1 - t) * (1 - t) * (1 - t);
  if (n >= frames || kind === "none") return { zoom: 1, shiftX: 0, overlay: null, alpha: 0 };
  // giật phóng có đà (vượt nhẹ rồi về đúng khung)
  if (kind === "punch") return { zoom: 1.18 - 0.18 * spring(n, 0.5, 0.35), shiftX: 0, overlay: null, alpha: 0, blur: 5 * (1 - ease) };
  if (kind === "flash") return { zoom: 1.05 - 0.05 * ease, shiftX: 0, overlay: "#FFFFFF", alpha: 0.85 * (1 - ease) };
  // trượt: phóng nhẹ để mép hình không lộ nền đen khi dịch ngang
  if (kind === "slide") return { zoom: 1.12 - 0.12 * ease, shiftX: 90 * (1 - easeOutExpo(t)), overlay: null, alpha: 0, smear: 18 * (1 - t) };
  // phóng mờ: lao vào hình từ xa, nhoè rồi nét dần
  if (kind === "zoom") return { zoom: 1.45 - 0.45 * easeOutExpo(t), shiftX: 0, overlay: null, alpha: 0, blur: 14 * (1 - ease) };
  // lia nhanh: hình trượt mạnh sang ngang + nhoè chuyển động
  if (kind === "whip") {
    const x = 460 * (1 - easeOutExpo(t));
    return { zoom: 1.22 - 0.22 * ease, shiftX: x, overlay: null, alpha: 0, blur: 10 * (1 - ease), smear: x * 0.22 };
  }
  // nhiễu điện tử: xé ngang vài dải + lệch màu, giật nhẹ
  if (kind === "glitch") return { zoom: 1.06, shiftX: 26 * jitter(n, 1) * (1 - t), overlay: null, alpha: 0, glitch: 1 - t };
  // rung máy
  if (kind === "shake") return { zoom: 1.08, shiftX: 34 * jitter(n, 2) * (1 - t), shiftY: 26 * jitter(n, 3) * (1 - t), overlay: null, alpha: 0 };
  // loé ánh sáng ấm quét ngang
  if (kind === "light") return { zoom: 1.06 - 0.06 * ease, shiftX: 0, overlay: null, alpha: 0, light: t };
  // ===== CHUYỂN CẢNH XU HƯỚNG 2026 =====
  // xoay lao vào: hình xoay ~12° + phóng lớn rồi khoá về khung (kiểu "spin zoom" của CapCut)
  if (kind === "spin") return { zoom: 1.5 - 0.5 * easeOutExpo(t), shiftX: 0, overlay: null, alpha: 0, rot: 0.21 * (1 - easeOutExpo(t)), blur: 9 * (1 - ease) };
  // nhoè mềm: hình mới hiện ra từ nhoè + sáng nhẹ (chuyển cảnh "dreamy", hợp spa / làm đẹp / sang)
  if (kind === "blur") return { zoom: 1.08 - 0.08 * ease, shiftX: 0, overlay: null, alpha: 0, blur: 22 * (1 - ease), bright: 0.25 * (1 - ease) };
  // cháy phim: vệt cam đỏ loé + chớp sáng như cuộn phim cháy (retro / film)
  if (kind === "burn") return { zoom: 1.04 - 0.04 * ease, shiftX: 0, overlay: null, alpha: 0, burn: t };
  // rơi nảy: hình rơi từ trên xuống, nảy nhẹ rồi đứng
  if (kind === "bounce") return { zoom: 1.06, shiftX: 0, shiftY: -260 * (1 - spring(n, 0.55, 0.3)), overlay: null, alpha: 0, blur: 6 * (1 - ease) };
  // lệch màu RGB: tách kênh màu đỏ / xanh rồi khớp lại (năng động, công nghệ, sale)
  if (kind === "rgb") return { zoom: 1.08 - 0.08 * ease, shiftX: 0, overlay: null, alpha: 0, rgb: 1 - t };
  return { zoom: 1, shiftX: 0, overlay: "#000000", alpha: 1 - ease };
}

/** Số khung của 1 kiểu chuyển cảnh (khớp sceneFx). */
const transFrames = (kind: string) => (kind === "light" || kind === "burn" ? 14 : kind === "shake" || kind === "bounce" ? 12 : kind === "spin" ? 11 : TRANSITION_FRAMES);

/** Chụp khung hình hiện tại (chỉ phần hình, trước chữ) làm "cảnh cũ" cho chuyển cảnh kế tiếp. */
function snapFrame(m: RenderModel, ctx: Ctx2D, scene: number, frame: number): void {
  const src = ctx.canvas as HTMLCanvasElement | OffscreenCanvas;
  const w = Math.max(2, Math.round(src.width / 2));
  const h = Math.max(2, Math.round(src.height / 2));
  let c = m.snap?.canvas;
  if (!c || c.width !== w || c.height !== h) {
    if (typeof OffscreenCanvas !== "undefined") c = new OffscreenCanvas(w, h);
    else if (typeof document !== "undefined") {
      c = document.createElement("canvas");
      c.width = w;
      c.height = h;
    } else return;
  }
  const g = c.getContext("2d") as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!g) return;
  g.drawImage(src, 0, 0, w, h);
  m.snap = { canvas: c, scene, frame };
}

/**
 * CẢNH CŨ RỜI ĐI trong lúc cảnh mới vào (2 hình cùng chuyển động như CapCut / Premiere), thay vì cảnh mới chỉ "bật" lên:
 * lia / trượt: cảnh cũ bị đẩy ra · phóng / xoay: cảnh cũ lao qua người xem rồi tan · mờ / nhoè / cháy / sáng: hoà tan · rơi nảy: cảnh cũ rơi xuống.
 */
function drawOutgoing(p: Painter, snap: CanvasImageSource, kind: string, n: number): void {
  const { ctx } = p;
  const t = clamp01(n / transFrames(kind));
  if (t >= 1) return;
  const e = easeOutExpo(t);
  const ease = 1 - (1 - t) * (1 - t) * (1 - t);
  let x = 0;
  let y = 0;
  let sc = 1;
  let rot = 0;
  let alpha = 1;
  let blur = 0;
  switch (kind) {
    case "whip":
      x = -W * 1.05 * e;
      blur = 14 * Math.sin(Math.PI * Math.min(1, t * 1.4));
      break;
    case "slide":
      x = -W * 0.45 * e;
      alpha = 1 - ease;
      break;
    case "zoom":
    case "punch":
      sc = 1 + 0.55 * e;
      alpha = 1 - Math.min(1, t * 1.7);
      blur = 10 * t;
      break;
    case "spin":
      sc = 1 + 0.7 * e;
      rot = -0.3 * e;
      alpha = 1 - Math.min(1, t * 1.6);
      blur = 8 * t;
      break;
    case "glitch":
    case "rgb":
      x = 30 * Math.sin(n * 2.3) * (1 - t);
      alpha = 1 - t;
      break;
    case "bounce":
      y = H * 0.9 * e;
      break;
    default:
      // fade / blur / burn / light: hoà tan mềm
      alpha = 1 - ease;
      blur = kind === "blur" ? 18 * t : 0;
  }
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  if (blur > 0.5 && "filter" in ctx) ctx.filter = `blur(${(blur * p.k).toFixed(1)}px)`;
  ctx.translate(W / 2 + x, H / 2 + y);
  if (rot) ctx.rotate(rot);
  if (sc !== 1) ctx.scale(sc, sc);
  ctx.drawImage(snap, -W / 2, -H / 2, W, H);
  ctx.restore();
  if ("filter" in ctx) ctx.filter = "none";
}

/** Xé hình thành vài dải ngang lệch nhau + viền lệch màu hồng / xanh (hiệu ứng glitch). */
function drawGlitch(p: Painter, power: number, n: number): void {
  const { ctx } = p;
  if (power <= 0.02) return;
  const canvas = ctx.canvas as HTMLCanvasElement | OffscreenCanvas;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const cw = canvas.width;
  const ch = canvas.height;
  for (let i = 0; i < 6; i++) {
    const y = Math.floor(((jitter(n, 10 + i) + 1) / 2) * ch * 0.92);
    const h = Math.max(4, Math.floor(((jitter(n, 20 + i) + 1) / 2) * ch * 0.07));
    const dx = Math.round(jitter(n, 30 + i) * cw * 0.09 * power);
    ctx.drawImage(canvas, 0, y, cw, h, dx, y, cw, h);
  }
  ctx.globalCompositeOperation = "screen";
  ctx.globalAlpha = 0.35 * power;
  ctx.fillStyle = "#ff2d95";
  ctx.fillRect(Math.round(10 * p.k * power), 0, cw, ch);
  ctx.fillStyle = "#00e5ff";
  ctx.fillRect(-Math.round(10 * p.k * power), 0, cw, ch);
  ctx.restore();
}

/** Vệt sáng ấm quét chéo qua khung (light leak). t = 0..1 */
function drawLight(p: Painter, t: number): void {
  const { ctx } = p;
  const x = -W * 0.6 + t * W * 2.2;
  const g = ctx.createLinearGradient(x - 420, 0, x + 420, H * 0.35);
  g.addColorStop(0, "rgba(255,180,90,0)");
  g.addColorStop(0.45, "rgba(255,196,120,0.55)");
  g.addColorStop(0.55, "rgba(255,240,210,0.75)");
  g.addColorStop(1, "rgba(255,120,60,0)");
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  ctx.globalAlpha = Math.sin(Math.PI * t);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

/** Cháy phim: quầng cam đỏ loé từ mép + chớp sáng. t = 0..1 */
function drawBurn(p: Painter, t: number): void {
  const { ctx } = p;
  const a = Math.sin(Math.PI * t);
  if (a <= 0.01) return;
  const x = W * (0.85 - t * 0.6);
  const g = ctx.createRadialGradient(x, H * 0.3, 40, x, H * 0.3, H * 0.9);
  g.addColorStop(0, "rgba(255,236,190,0.95)");
  g.addColorStop(0.25, "rgba(255,140,40,0.75)");
  g.addColorStop(0.6, "rgba(200,40,20,0.45)");
  g.addColorStop(1, "rgba(80,0,0,0)");
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  ctx.globalAlpha = a;
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

/** Lệch màu RGB: chồng 2 bản hình dịch trái / phải nhuộm đỏ – xanh. power = 0..1 */
function drawRgb(p: Painter, power: number): void {
  const { ctx } = p;
  if (power <= 0.02) return;
  const canvas = ctx.canvas as HTMLCanvasElement | OffscreenCanvas;
  const d = Math.round(22 * p.k * power);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = "screen";
  ctx.globalAlpha = 0.45 * power;
  ctx.drawImage(canvas, d, 0);
  ctx.fillStyle = "#ff1744";
  ctx.globalCompositeOperation = "multiply";
  ctx.globalAlpha = 0.12 * power;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.globalCompositeOperation = "screen";
  ctx.globalAlpha = 0.45 * power;
  ctx.drawImage(canvas, -d, 0);
  ctx.restore();
}

/** Chữ động lớn vừa bật lên -> rung máy nhẹ vài khung (cảm giác "đập" theo chữ). */
function bigTextShake(m: RenderModel, ms: number, fps: number): { x: number; y: number } {
  const c = m.callouts.find((x) => x.style === "big" && ms >= x.startMs && ms < x.startMs + 300);
  if (!c) return { x: 0, y: 0 };
  const f = ((ms - c.startMs) * fps) / 1000;
  const k = 1 - clamp01(f / 8);
  return { x: 14 * jitter(f, 5) * k, y: 12 * jitter(f, 6) * k };
}

/** Nền cho đoạn không có hình (giọng đọc AI / file chỉ có tiếng): màu thương hiệu chuyển dần + 2 quầng sáng trôi chậm. */
function drawBackdrop(p: Painter, primary: string, secondary: string, frame: number): void {
  const { ctx } = p;
  const g = ctx.createLinearGradient(0, 0, W * 0.4, H);
  g.addColorStop(0, primary);
  g.addColorStop(1, "#0b1220");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const blobs: Array<[number, number, number, string, number]> = [
    [W * 0.78 + Math.sin(frame / 70) * 60, H * 0.22 + Math.cos(frame / 90) * 50, 520, secondary, 0.22],
    [W * 0.18 + Math.cos(frame / 80) * 50, H * 0.74 + Math.sin(frame / 60) * 60, 600, "#FFFFFF", 0.1],
  ];
  for (const [x, y, r, color, alpha] of blobs) {
    const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, color);
    rg.addColorStop(1, "rgba(0,0,0,0)");
    ctx.globalAlpha = alpha;
    ctx.fillStyle = rg;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------- rt523: BẢNG TRẮNG
/** Tâm dải phụ đề đen của cảnh bảng trắng đang vẽ (null = cảnh thường). */
let bandCenter: number | null = null;
const BOARD = { x: 0.075, y: 0.125, w: 0.85, h: 0.47, band: 0.68 } as const;

/** Nền bảng sáng + dấu góc, rồi khoá vùng vẽ vào khung ảnh và thu hình toàn khung vào khung. */
function boardBegin(p: Painter): void {
  const { ctx } = p;
  const g = ctx.createLinearGradient(0, 0, 0, H * BOARD.band);
  g.addColorStop(0, "#f4f4f5");
  g.addColorStop(1, "#e3e4e7");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // dấu góc như bản in
  ctx.strokeStyle = "#9aa0a8";
  ctx.lineWidth = Math.max(2, W * 0.003);
  const m = W * 0.035, L = W * 0.045, bot = H * BOARD.band - H * 0.03;
  for (const [x, y, dx, dy] of [[m, m, 1, 1], [W - m, m, -1, 1], [m, bot, 1, -1], [W - m, bot, -1, -1]] as const) {
    ctx.beginPath();
    ctx.moveTo(x, y + dy * L);
    ctx.lineTo(x, y);
    ctx.lineTo(x + dx * L, y);
    ctx.stroke();
  }
  const cx = W * BOARD.x, cy = H * BOARD.y, cw = W * BOARD.w, ch = H * BOARD.h;
  // bóng đổ + viền đen của khung ảnh
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = W * 0.03;
  ctx.shadowOffsetY = W * 0.012;
  ctx.fillStyle = "#111111";
  const bw = W * 0.011;
  ctx.fillRect(cx - bw, cy - bw, cw + bw * 2, ch + bw * 2);
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.rect(cx, cy, cw, ch);
  ctx.clip();
  const sc = Math.max(cw / W, ch / H);
  ctx.translate(cx + cw / 2, cy + ch / 2);
  ctx.scale(sc, sc);
  ctx.translate(-W / 2, -H * 0.42);
}

/** Thả vùng khung ảnh, vẽ dải phụ đề đen có thước kẻ. */
function boardEnd(p: Painter): void {
  const { ctx } = p;
  ctx.restore();
  const top = H * BOARD.band;
  ctx.fillStyle = "#0b0b0c";
  ctx.fillRect(0, top, W, H - top);
  ctx.fillStyle = "rgba(154,160,168,0.55)";
  const step = W / 54;
  for (let i = 0, x = step / 2; x < W; i++, x += step) ctx.fillRect(x, top, Math.max(1, W * 0.0015), i % 5 === 0 ? H * 0.012 : H * 0.006);
}

function drawNotice(p: Painter, text: string): void {
  const { ctx } = p;
  ctx.fillStyle = "#1d2939";
  ctx.fillRect(0, 0, W, H);
  setFont(p, 600, 44, p.fonts.sans);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#cbd5e1";
  wrapLines(ctx, text, W - 200).forEach((line, i, all) => ctx.fillText(line, W / 2, H / 2 + (i - (all.length - 1) / 2) * 60));
}

// ---------------------------------------------------------------- PHỤ ĐỀ
type WordBox = { text: string; size: number; width: number; highlight: boolean; startMs: number; endMs: number };

/** rt522: the caption face the salon's sample used — condensed display, handwritten, or the clean sans. */
function captionFamily(p: Painter, font: string | undefined): string {
  const f = String(font ?? "");
  if (/anton|display|condensed|impact/i.test(f)) return p.fonts.display;
  if (/patrick|hand|script/i.test(f)) return p.fonts.hand;
  return p.fonts.sans;
}

/** Kiểu "Đậm nổi" / "Karaoke" / "Gọn": chữ to canh giữa, bật nhẹ khi đổi dòng. */
function drawWordCaptions(p: Painter, m: RenderModel, chunk: CaptionChunk, ms: number, frame: number): number {
  const { ctx } = p;
  const st = m.script.captions.style;
  const fam = captionFamily(p, st.font);
  const clean = st.preset === "clean";
  const weight = clean ? 700 : 800;
  const base = 76 * st.sizeScale;
  const maxWidth = 840;
  const gap = base * 0.26;
  const boxes: WordBox[] = chunk.words.map((w) => {
    let size = w.emphasis ? base * st.emphasisScale : base;
    const text = st.uppercase ? w.text.toUpperCase() : w.text;
    setFont(p, weight, size, fam);
    let width = ctx.measureText(text).width;
    // 1 từ dài (chữ nhấn to, in hoa) vượt khung 9:16 -> thu nhỏ riêng từ đó cho vừa, không bị cắt mép
    if (width > maxWidth) {
      size *= maxWidth / width;
      setFont(p, weight, size, fam);
      width = ctx.measureText(text).width;
    }
    const active = ms >= w.startMs && ms < w.endMs + 60;
    return { text, size, width, highlight: st.preset === "karaoke" ? active || w.emphasis : st.preset === "highlight" ? active : w.emphasis, startMs: w.startMs, endMs: w.endMs };
  });
  const rows: Array<{ items: WordBox[]; width: number; height: number }> = [];
  for (const b of boxes) {
    const row = rows[rows.length - 1];
    if (row && row.width + gap + b.width <= maxWidth) {
      row.items.push(b);
      row.width += gap + b.width;
      row.height = Math.max(row.height, b.size * (st.uppercase ? 1.3 : 1.18));
    } else rows.push({ items: [b], width: b.width, height: b.size * (st.uppercase ? 1.3 : 1.18) });
  }
  const rowGap = 6;
  const blockH = rows.reduce((n, r) => n + r.height, 0) + rowGap * (rows.length - 1);
  const blockW = Math.max(...rows.map((r) => r.width));
  const top = bandCenter !== null ? bandCenter - blockH / 2 : st.position === "top" ? Y(330) : st.position === "middle" ? Y(860) : YB(440) - blockH;
  const cx = H > W ? 490 : W / 2;
  const pop = ramp(frame - msToFrames(chunk.startMs, m.tl.fps), 0, 4, 0.86, 1);
  ctx.save();
  ctx.translate(cx, top + blockH / 2);
  ctx.scale(pop, pop);
  ctx.translate(-cx, -(top + blockH / 2));
  // nền mờ sau phụ đề: kiểu "Nền mờ" luôn có; kiểu khác thì tự thêm khi chữ trùng độ sáng với hình phía sau
  const capLum = lumOfFill(st.color) ?? 1;
  const behind = clean ? null : cachedLum(ctx, `cap|${chunk.startMs}`, cx - blockW / 2, top, cx + blockW / 2, top + blockH);
  const needPlate = clean || (behind !== null && Math.abs(capLum - behind) < 0.32);
  if (needPlate) fillRound(p, cx - blockW / 2 - 26, top - 14, blockW + 52, blockH + 28, 22, capLum > 0.5 ? "rgba(0,0,0,0.58)" : "rgba(255,255,255,0.8)");
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  // ===== PHỤ ĐỀ ĐỘNG (xu hướng 2026) =====
  // 1) xếp chỗ từng từ
  const placed: Array<{ b: WordBox; x: number; baseline: number }> = [];
  let y = top;
  for (const row of rows) {
    let x = cx - row.width / 2;
    // chừa chỗ dấu tiếng Việt chồng trên chữ in hoa (Ệ, Ấ, Ở) — không chòi ra khỏi nền / dòng trên
    const baseline = y + row.height * (st.uppercase ? 0.84 : 0.81);
    for (const b of row.items) {
      placed.push({ b, x, baseline });
      x += b.width + gap;
    }
    y += row.height + rowGap;
  }
  const rectOf = (q: { b: WordBox; x: number; baseline: number }) => {
    const padX = q.b.size * 0.17;
    const padY = q.b.size * 0.1;
    return { x: q.x - padX, y: q.baseline - q.b.size * 0.86 - padY, w: q.b.width + padX * 2, h: q.b.size * 1.08 + padY * 2 };
  };
  // 2) "highlight": KHUNG MÀU TRƯỢT MƯỢT từ từ trước sang từ đang nói (không bật / tắt giật)
  let activeIdx = -1;
  for (let i = 0; i < placed.length; i++) if (ms >= placed[i].b.startMs - 20) activeIdx = i;
  if (st.preset === "highlight" && activeIdx >= 0) {
    const cur = rectOf(placed[activeIdx]);
    const prevQ = activeIdx > 0 ? placed[activeIdx - 1] : null;
    const k = clamp01((ms - placed[activeIdx].b.startMs + 20) / 110);
    const e = 1 - Math.pow(1 - k, 3);
    const from = prevQ && Math.abs(prevQ.baseline - placed[activeIdx].baseline) < 2 ? rectOf(prevQ) : { ...cur, x: cur.x + cur.w / 2, w: 0 };
    const r = { x: from.x + (cur.x - from.x) * e, y: from.y + (cur.y - from.y) * e, w: from.w + (cur.w - from.w) * e, h: from.h + (cur.h - from.h) * e };
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.35)";
    ctx.shadowBlur = 16 * p.k;
    ctx.shadowOffsetY = 5 * p.k;
    fillRound(p, r.x, r.y, r.w, r.h, placed[activeIdx].b.size * 0.22, st.highlightColor);
    ctx.restore();
  }
  // 3) vẽ chữ: "bold_pop" hiện TỪNG TỪ khi được nói (bật nảy); "karaoke" / "highlight" từ đang nói phóng nhẹ
  const reveal = st.preset === "bold_pop";
  for (let i = 0; i < placed.length; i++) {
    const { b, x, baseline } = placed[i];
    const age = ms - b.startMs;
    if (reveal && age < -40) continue;
    const isActive = i === activeIdx && ms < b.endMs + 120;
    let sc = 1;
    let alpha = 1;
    if (reveal && age < 170) {
      const k = clamp01((age + 40) / 170);
      sc = 0.5 + 0.5 * easeOutBack(k);
      alpha = clamp01(k * 2.2);
    } else if ((st.preset === "highlight" || st.preset === "karaoke") && isActive) {
      sc = 1 + 0.07 * Math.sin(Math.PI * clamp01((age + 20) / 160));
    }
    setFont(p, weight, b.size, fam);
    ctx.save();
    if (alpha < 1) ctx.globalAlpha = alpha;
    if (sc !== 1) {
      const cxw = x + b.width / 2;
      const cyw = baseline - b.size * 0.35;
      ctx.translate(cxw, cyw);
      ctx.scale(sc, sc);
      ctx.translate(-cxw, -cyw);
    }
    if (st.preset === "highlight" && i === activeIdx) {
      paintText(p, b.text, x, baseline, { noPlate: true, fill: (lumOfFill(st.highlightColor) ?? 1) > 0.6 ? "#111111" : "#FFFFFF" });
    } else {
      paintText(p, b.text, x, baseline, {
        noPlate: true,
        fill: b.highlight ? st.highlightColor : st.color,
        ...(clean ? {} : { stroke: "rgba(0,0,0,0.62)", strokeWidth: 7 }),
        shadow: ["rgba(0,0,0,0.55)", 18, 6],
      });
    }
    ctx.restore();
  }
  ctx.restore();
  return top + blockH + (clean ? 14 : 0);
}

/** Kiểu "Hộp kem": hộp bo tròn màu kem, chữ nhỏ gõ dần theo lời nói, có con trỏ. */
function drawPillCaption(p: Painter, m: RenderModel, chunk: CaptionChunk, ms: number, frame: number): number {
  const { ctx } = p;
  const st = m.script.captions.style;
  const fam = captionFamily(p, st.font);
  const texts = chunk.words.map((w) => (st.uppercase ? w.text.toUpperCase() : w.text));
  const full = texts.join(" ");
  let size = 46 * st.sizeScale;
  setFont(p, 700, size, fam);
  let fullW = ctx.measureText(full).width;
  const limit = 800;
  if (fullW > limit) {
    size *= limit / fullW;
    setFont(p, 700, size, fam);
    fullW = ctx.measureText(full).width;
  }
  // gõ chữ: từ đã nói xong hiện đủ, từ đang nói hiện dần
  let shown = "";
  let typing = false;
  for (let i = 0; i < chunk.words.length; i++) {
    const w = chunk.words[i];
    if (ms < w.startMs) break;
    const chars = Array.from(texts[i]);
    const n = Math.ceil(chars.length * clamp01((ms - w.startMs) / Math.max(60, Math.min(220, w.endMs - w.startMs))));
    shown += (i ? " " : "") + chars.slice(0, n).join("");
    if (n < chars.length) {
      typing = true;
      break;
    }
  }
  const last = chunk.words[chunk.words.length - 1];
  const cursor = typing || ms < last.endMs + 140;
  const padX = size * 0.62;
  const padY = size * 0.34;
  const cursorW = size * 0.44;
  const boxW = fullW + cursorW + size * 0.16 + padX * 2;
  const boxH = size * 1.18 + padY * 2;
  const cy = bandCenter !== null ? bandCenter : st.position === "top" ? Y(330) : st.position === "middle" ? Y(1130) : Y(1410);
  const x0 = SAFE_CX - boxW / 2;
  ctx.save();
  ctx.globalAlpha = ramp(frame - msToFrames(chunk.startMs, m.tl.fps), 0, 3, 0, 1);
  setShadow(p, "rgba(0,0,0,0.3)", 16, 5);
  fillRound(p, x0, cy - boxH / 2, boxW, boxH, boxH / 2, CREAM);
  clearShadow(p);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = INK;
  ctx.fillText(shown, x0 + padX, cy + size * 0.04);
  if (cursor) fillRound(p, x0 + padX + ctx.measureText(shown).width + size * 0.12, cy - size * 0.5, cursorW, size, size * 0.08, "#FFFDF4");
  ctx.restore();
  return cy + boxH / 2;
}

/** Dòng phụ đề ngôn ngữ thứ hai (bản dịch): chữ nhỏ trắng viền đen, ngay dưới phụ đề chính. */
function drawSecondLine(p: Painter, text: string, top: number): void {
  const { ctx } = p;
  const size = 40;
  ctx.save();
  setFont(p, 600, size, p.fonts.sans);
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  wrapLines(ctx, text, 820)
    .slice(0, 2)
    .forEach((line, i) => paintText(p, line, SAFE_CX, top + 22 + size * 0.9 + i * size * 1.2, { fill: "#FFFFFF", stroke: "rgba(0,0,0,0.78)", strokeWidth: 7, shadow: ["rgba(0,0,0,0.5)", 10, 3] }));
  ctx.restore();
}

// ---------------------------------------------------------------- CỤM TỪ KHOÁ 3 TẦNG
type MainLook = { family: string; weight: number; size: number; upper: boolean; lineH: number; paint: (top: number, bottom: number) => TextPaint; sub: string };

/**
 * CHỮ ĐỘNG CỠ LỚN: câu ngắn chữ hoa phủ ngang màn hình, từng chữ bật lên lần lượt (phóng từ nhỏ + nảy),
 * dòng cuối màu vàng; dòng phụ viết tay gõ dần phía dưới.
 */
/**
 * SỐ CHƯƠNG: số rất lớn màu vàng nghiêng (kicker, vd "1") + tiêu đề trắng đậm bên phải (main, vd "khuôn mặt")
 * + dòng phụ nghiêng nhỏ dưới tiêu đề (sub, vd "face"). Số trượt vào từ trái, tiêu đề hiện dần.
 */
function drawChapter(p: Painter, c: CalloutSpan, f: number, fadeOut: number): void {
  const { ctx } = p;
  const num = (c.kicker || "").trim().slice(0, 3) || "•";
  const title = c.main.trim();
  const numSize = 300;
  let titleSize = 118;
  setFont(p, 400, numSize, p.fonts.display);
  const nw = ctx.measureText(num).width;
  setFont(p, 700, titleSize, p.fonts.display);
  let tw = ctx.measureText(title).width;
  const maxTitle = 900 - nw - 30;
  if (tw > maxTitle) {
    titleSize = Math.max(56, titleSize * (maxTitle / tw));
    setFont(p, 700, titleSize, p.fonts.display);
    tw = ctx.measureText(title).width;
  }
  const subSize = 62;
  setFont(p, 400, subSize, p.fonts.hand);
  const sw = c.sub ? ctx.measureText(c.sub).width : 0;
  const groupW = nw + 24 + Math.max(tw, sw);
  const cy = c.bottomAt ? Math.max(300, c.bottomAt - 60) : c.position === "bottom" ? Y(1280) : c.position === "middle" ? Y(900) : Y(460);
  const x0 = SAFE_CX - groupW / 2;
  const out = 1 - fadeOut;
  // số: trượt vào từ trái + bật cỡ
  const sp = spring(Math.max(0, f - 1), 0.4, 0.32);
  ctx.save();
  ctx.globalAlpha = clamp01(f / 3) * fadeOut;
  ctx.translate(x0 + nw / 2 - (1 - sp) * 160, cy - out * 50);
  ctx.scale(0.6 + 0.4 * sp, 0.6 + 0.4 * sp);
  ctx.rotate(-0.08);
  setFont(p, 400, numSize, p.fonts.display);
  const gr = ctx.createLinearGradient(0, -numSize * 0.6, 0, numSize * 0.2);
  gr.addColorStop(0, "#FFE27A");
  gr.addColorStop(1, "#F5A800");
  paintText(p, num, -nw / 2, numSize * 0.32, { fill: gr, stroke: "#1A1000", strokeWidth: 14, shadow: ["rgba(0,0,0,0.55)", 28, 8], noPlate: true });
  ctx.restore();
  // tiêu đề: hiện dần từ trái sang (wipe) sau số ~4 khung
  const tx = x0 + nw + 24;
  const reveal = clamp01((f - 4) / 8);
  if (reveal > 0) {
    ctx.save();
    ctx.globalAlpha = fadeOut;
    ctx.beginPath();
    ctx.rect(tx - 10, cy - titleSize * 1.2 - out * 50, (Math.max(tw, sw) + 40) * reveal, titleSize * 1.2 + subSize * 1.6);
    ctx.clip();
    setFont(p, 700, titleSize, p.fonts.display);
    paintText(p, title, tx, cy - titleSize * 0.12 - out * 50, { fill: "#FFFFFF", stroke: "#111111", strokeWidth: 14, shadow: ["rgba(0,0,0,0.55)", 22, 6], noPlate: true });
    if (c.sub) {
      setFont(p, 400, subSize, p.fonts.hand);
      paintText(p, `(${c.sub.replace(/^\(|\)$/g, "")})`, tx + 6, cy + subSize * 0.85 - out * 50, { fill: GOLD, stroke: "rgba(0,0,0,0.78)", strokeWidth: 9, shadow: ["rgba(0,0,0,0.5)", 12, 4] });
    }
    ctx.restore();
  }
}

function drawBig(p: Painter, c: CalloutSpan, f: number, fadeOut: number): void {
  const { ctx } = p;
  const maxW = 900;
  const text = c.main.toUpperCase();
  let size = 230;
  let lines: string[] = [];
  // thu nhỏ tới khi vừa (≤ 3 dòng, câu dài cho tới 4 dòng) — trước đây dừng ở cỡ 96 rồi CẮT BỎ phần chữ thừa
  for (; size >= 60; size -= size > 96 ? 12 : 6) {
    setFont(p, 400, size, p.fonts.display);
    lines = wrapLines(ctx, text, maxW);
    if (lines.length <= (size > 96 ? 3 : 4) && lines.every((l) => ctx.measureText(l).width <= maxW)) break;
  }
  lines = lines.slice(0, 4);
  const lineH = size * 1.08;
  const subSize = 70;
  // chữ sau người: dòng phụ đưa LÊN TRÊN chữ to (không để đầu che dòng phụ nhỏ)
  const subAbove = Boolean(c.behind && c.sub);
  const block = lines.length * lineH + (c.sub ? subSize * 1.3 : 0);
  // có đỉnh đầu: đặt sao cho đáy dòng chữ to cuối nằm dưới đỉnh đầu ~35% chiều cao dòng (đầu che phần dưới, vẫn đọc được)
  const linesH = lines.length * lineH;
  const anchored = c.bottomAt ? Math.max(250 + (subAbove ? subSize * 1.3 : 0), c.bottomAt + lineH * 0.35 - linesH) : null;
  const centerY = anchored !== null ? anchored + linesH / 2 : c.position === "top" ? Y(520) : c.position === "bottom" ? Y(1300) : Y(900);
  // "thở" rất nhẹ suốt thời gian hiện
  const breathe = 1 + 0.018 * Math.sin(f / 9);
  // lúc rời: cả khối bay lên + mờ
  const out = 1 - fadeOut;
  let y = (anchored !== null ? anchored : centerY - block / 2 + (subAbove ? subSize * 1.3 : 0)) - out * 60;
  const subTop = y - subSize * 0.35;
  const chars = lines.reduce((n, l) => n + Array.from(l).length, 0);
  ctx.save();
  ctx.translate(SAFE_CX, centerY);
  ctx.scale(breathe, breathe);
  ctx.translate(-SAFE_CX, -centerY);
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  setFont(p, 400, size, p.fonts.display);
  let ci = 0;
  const stagger = Math.max(0.8, Math.min(1.8, 26 / Math.max(1, chars)));
  lines.forEach((line, li) => {
    const glyphs = Array.from(line);
    const widths = glyphs.map((g) => ctx.measureText(g).width);
    const lw = widths.reduce((a, b2) => a + b2, 0);
    let x = SAFE_CX - lw / 2;
    const baseline = y + lineH * 0.86;
    const last = li === lines.length - 1 && lines.length > 1;
    // vệt sáng lướt qua dòng vàng
    const sheen = ((f * 28) % (lw + 600)) - 300;
    glyphs.forEach((g, k) => {
      const t = f - 1 - ci * stagger;
      ci++;
      if (t > 0 && g !== " ") {
        const sp = spring(t, 0.42, 0.3);
        const rise = (1 - sp) * 70;
        const sc = 0.55 + 0.45 * sp;
        const blur = Math.max(0, 10 * (1 - t / 6));
        const cx = x + widths[k] / 2;
        const cy = baseline - size * 0.35;
        ctx.save();
        ctx.globalAlpha = clamp01(t / 3) * fadeOut;
        ctx.translate(cx, cy + rise);
        ctx.rotate((1 - sp) * 0.12 * (k % 2 ? 1 : -1));
        ctx.scale(sc, sc);
        ctx.translate(-cx, -cy);
        if (blur > 0.4 && "filter" in ctx) ctx.filter = `blur(${(blur * p.k).toFixed(1)}px)`;
        const paint: TextPaint = last
          ? (() => {
              const sx0 = SAFE_CX - lw / 2 + sheen;
              const gr = ctx.createLinearGradient(sx0 - 120, 0, sx0 + 120, 0);
              gr.addColorStop(0, "#F5A800");
              gr.addColorStop(0.5, "#FFF6D8");
              gr.addColorStop(1, "#F5A800");
              return { fill: gr, stroke: "#1A1000", strokeWidth: 16, shadow: ["rgba(0,0,0,0.55)", 26, 8] as const };
            })()
          : { fill: "#FFFFFF", stroke: "#111111", strokeWidth: 18, shadow: ["rgba(0,0,0,0.55)", 26, 8] as const };
        paintText(p, g, x, baseline, { ...paint, noPlate: true });
        if ("filter" in ctx) ctx.filter = "none";
        ctx.restore();
      }
      x += widths[k];
    });
    y += lineH;
  });
  if (c.sub) {
    const subChars = Array.from(c.sub);
    const start = 4 + chars * stagger;
    const shown = subChars.slice(0, Math.ceil(subChars.length * clamp01((f - start) / 12))).join("");
    if (shown) {
      setFont(p, 400, subSize, p.fonts.hand);
      const sw = ctx.measureText(c.sub).width;
      ctx.globalAlpha = fadeOut;
      paintText(p, shown, SAFE_CX - sw / 2, subAbove ? subTop : y + subSize * 1.02, { fill: GOLD, stroke: "rgba(0,0,0,0.78)", strokeWidth: 10, shadow: ["rgba(0,0,0,0.5)", 12, 4] });
    }
  }
  ctx.restore();
}

function mainLook(p: Painter, style: Exclude<CalloutSpan["style"], "card" | "big" | "chapter">): MainLook {
  const soft = ["rgba(0,0,0,0.6)", 22, 6] as const;
  switch (style) {
    case "gold":
      return {
        family: p.fonts.display,
        weight: 400,
        size: 170,
        upper: true,
        lineH: 1.26,
        sub: "#FFFFFF",
        paint: (top, bottom) => {
          const g = p.ctx.createLinearGradient(0, top, 0, bottom);
          g.addColorStop(0, "#FFEBA8");
          g.addColorStop(0.5, "#FFC83A");
          g.addColorStop(1, "#F09A00");
          return { fill: g, stroke: "rgba(70,36,0,0.6)", strokeWidth: 8, shadow: ["rgba(255,176,32,0.55)", 30, 0] };
        },
      };
    case "accent":
      return { family: p.fonts.sans, weight: 800, size: 124, upper: true, lineH: 1.2, sub: "#FFFFFF", paint: () => ({ fill: "#E5352B", stroke: "#FFFFFF", strokeWidth: 14, shadow: soft }) };
    case "outline":
      return { family: p.fonts.display, weight: 400, size: 170, upper: false, lineH: 1.26, sub: GOLD, paint: () => ({ fill: "#FFFFFF", stroke: "#111111", strokeWidth: 18, shadow: soft }) };
    default:
      return { family: p.fonts.sans, weight: 800, size: 124, upper: true, lineH: 1.2, sub: GOLD, paint: () => ({ fill: "#FFFFFF", stroke: "rgba(0,0,0,0.4)", strokeWidth: 6, shadow: soft }) };
  }
}

/** Thẻ giấy ghi chú: nền kem nghiêng nhẹ, kẹp ghim, tiêu đề đậm + câu trích viết tay. */
function drawCard(p: Painter, c: CalloutSpan, f: number, fadeOut: number): void {
  const { ctx } = p;
  const width = 640;
  const pad = 40;
  const titleSize = 62;
  const quoteSize = 50;
  setFont(p, 800, titleSize, p.fonts.sans);
  const titleLines = wrapLines(ctx, c.main, width - pad * 2).slice(0, 2);
  setFont(p, 400, quoteSize, p.fonts.hand);
  const quoteLines = c.sub ? wrapLines(ctx, `“${c.sub}”`, width - pad * 2).slice(0, 3) : [];
  const kickH = c.kicker ? 54 : 0;
  const height = pad + titleLines.length * titleSize * 1.18 + (kickH ? kickH + 8 : 0) + (quoteLines.length ? 14 + quoteLines.length * quoteSize * 1.22 : 0) + pad * 0.8;
  const x = 70;
  const y = c.position === "top" ? Y(270) : c.position === "middle" ? Y(880) : Y(1450) - height;
  const enter = easeOutBack(f / 9);
  ctx.save();
  ctx.globalAlpha = clamp01(f / 4) * fadeOut;
  ctx.translate(x + width / 2, y + height / 2);
  ctx.rotate(((-2.2 - (1 - clamp01(f / 9)) * 5) * Math.PI) / 180);
  ctx.scale(0.8 + 0.2 * enter, 0.8 + 0.2 * enter);
  ctx.translate(-width / 2, -height / 2);
  // tờ giấy phía sau (lệch nhẹ) + tờ chính
  fillRound(p, 10, 12, width, height, 10, "#E9DFC6");
  setShadow(p, "rgba(0,0,0,0.35)", 26, 10);
  fillRound(p, 0, 0, width, height, 10, "#FBF6E9");
  clearShadow(p);
  // kẹp ghim
  ctx.lineWidth = 7;
  ctx.strokeStyle = "#5B6470";
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.roundRect(34, -26, 26, 74, 13);
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  let ty = pad;
  setFont(p, 800, titleSize, p.fonts.sans);
  ctx.fillStyle = INK;
  for (const line of titleLines) {
    ty += titleSize * 1.18;
    ctx.fillText(line, width / 2, ty - titleSize * 0.24);
  }
  if (c.kicker) {
    setFont(p, 700, 30, p.fonts.sans);
    const kw = ctx.measureText(c.kicker).width + 36;
    fillRound(p, width / 2 - kw / 2, ty + 6, kw, 46, 8, "#F3D98B");
    ctx.fillStyle = INK;
    ctx.textBaseline = "middle";
    ctx.fillText(c.kicker, width / 2, ty + 6 + 24);
    ctx.textBaseline = "alphabetic";
    ty += kickH + 8;
  }
  if (quoteLines.length) {
    ty += 14;
    setFont(p, 400, quoteSize, p.fonts.hand);
    ctx.fillStyle = "#3B3B3B";
    for (const line of quoteLines) {
      ty += quoteSize * 1.22;
      ctx.fillText(line, width / 2, ty - quoteSize * 0.3);
    }
  }
  ctx.restore();
}

function drawCallout(p: Painter, c: CalloutSpan, ms: number, fps: number): void {
  const { ctx } = p;
  const f = ((ms - c.startMs) * fps) / 1000;
  const fadeOut = clamp01((((c.endMs - ms) * fps) / 1000) / 5);
  if (c.style === "card") {
    drawCard(p, c, f, fadeOut);
    return;
  }
  if (c.style === "big") {
    drawBig(p, c, f, fadeOut);
    return;
  }
  if (c.style === "chapter") {
    drawChapter(p, c, f, fadeOut);
    return;
  }
  const centered = c.position === "top";
  const maxW = 840;
  const look = mainLook(p, c.style);
  const mainText = look.upper ? c.main.toUpperCase() : c.main;
  let size = look.size;
  setFont(p, look.weight, size, look.family);
  let mainW = ctx.measureText(mainText).width;
  if (mainW > maxW) {
    // cụm chữ dài: thu nhỏ cho vừa khung (trước đây tối thiểu 64px nên chữ dài tràn ra ngoài)
    size = Math.max(40, size * (maxW / mainW));
    setFont(p, look.weight, size, look.family);
    mainW = ctx.measureText(mainText).width;
  }
  const kickSize = 40;
  const kickH = kickSize * 1.18 + 22;
  const subSize = 72;
  const kickBlock = c.kicker ? kickH + 16 : 0;
  const mainBlock = size * look.lineH;
  const subBlock = c.sub ? subSize * 1.2 : 0;
  const total = kickBlock + mainBlock + subBlock;
  const top = c.position === "top" ? Y(280) : c.position === "middle" ? Y(900) : Y(1460) - total;
  const anchorX = centered ? SAFE_CX : 96;
  ctx.save();
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";

  // tầng 1 — nhãn nhỏ trong hộp kem
  if (c.kicker) {
    const a = clamp01(f / 3) * fadeOut;
    setFont(p, 700, kickSize, p.fonts.sans);
    const tw = ctx.measureText(c.kicker).width;
    const bw = tw + 52;
    const bx = centered ? anchorX - bw / 2 : anchorX;
    const by = top + (1 - spring(f, 0.5, 0.35)) * 26;
    ctx.globalAlpha = a;
    setShadow(p, "rgba(0,0,0,0.3)", 14, 4);
    fillRound(p, bx, by, bw, kickH, kickH / 2, CREAM);
    clearShadow(p);
    ctx.textBaseline = "middle";
    ctx.fillStyle = INK;
    ctx.fillText(c.kicker, bx + 26, by + kickH / 2 + kickSize * 0.04);
    ctx.textBaseline = "alphabetic";
  }

  // tầng 2 — từ khoá chính, bật to dần
  const mainTop = top + kickBlock;
  // chừa chỗ phía trên cho dấu tiếng Việt của chữ hoa (Ả, Ỗ, Ế…) để không chạm nhãn nhỏ
  const baseline = mainTop + size * (look.lineH - 0.18);
  const mx = centered ? anchorX - mainW / 2 : anchorX;
  // vào: bung có đà + lộ dần từ trái (mặt nạ) + nét dần; ra: trượt nhẹ + mờ
  const sp = spring(f - 1, 0.45, 0.32);
  const pop = 0.7 + 0.3 * sp;
  const pivotX = centered ? anchorX : anchorX + mainW * 0.3;
  const pivotY = mainTop + mainBlock / 2;
  const reveal = easeOutExpo((f - 1) / 10);
  const blurIn = Math.max(0, 8 * (1 - (f - 1) / 6));
  ctx.save();
  ctx.globalAlpha = clamp01((f - 1) / 3) * fadeOut;
  ctx.translate(pivotX + (1 - fadeOut) * 50, pivotY);
  ctx.scale(pop, pop);
  ctx.translate(-pivotX, -pivotY);
  ctx.beginPath();
  ctx.rect(mx - 40, mainTop - size * 0.4, (mainW + 80) * reveal, mainBlock + size * 0.8);
  ctx.clip();
  if (blurIn > 0.4 && "filter" in ctx) ctx.filter = `blur(${(blurIn * p.k).toFixed(1)}px)`;
  setFont(p, look.weight, size, look.family);
  paintText(p, mainText, mx, baseline, look.paint(mainTop, mainTop + mainBlock));
  if ("filter" in ctx) ctx.filter = "none";
  ctx.restore();

  // tầng 3 — dòng viết tay, gõ dần
  if (c.sub) {
    const chars = Array.from(c.sub);
    const shown = chars.slice(0, Math.ceil(chars.length * clamp01((f - 7) / 12))).join("");
    if (shown) {
      setFont(p, 400, subSize, p.fonts.hand);
      const sw = ctx.measureText(c.sub).width;
      const sx = centered ? anchorX - sw / 2 : anchorX + 14;
      ctx.globalAlpha = fadeOut;
      paintText(p, shown, sx, mainTop + mainBlock + subSize * 0.92, { fill: look.sub, stroke: "rgba(0,0,0,0.78)", strokeWidth: 10, shadow: ["rgba(0,0,0,0.5)", 12, 4] });
    }
  }
  ctx.restore();
}

// ---------------------------------------------------------------- CHỮ MỞ ĐẦU · LOGO · MÀN KÊU GỌI
function drawHook(p: Painter, text: string, frame: number, frames: number): void {
  if (frame >= frames) return;
  const { ctx } = p;
  const size = 74;
  ctx.save();
  ctx.globalAlpha = Math.min(ramp(frame, 0, 6, 0, 1), ramp(frame, frames - 8, frames, 1, 0));
  ctx.translate(0, ramp(frame, 0, 8, 24, 0));
  setFont(p, 800, size, p.fonts.sans);
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  wrapLines(ctx, text, 820).forEach((line, i) => paintText(p, line, 70, 250 + size * 0.92 + i * size * 1.16, { fill: "#FFFFFF", stroke: "rgba(0,0,0,0.6)", strokeWidth: 7, shadow: ["rgba(0,0,0,0.5)", 20, 6] }));
  ctx.restore();
}

function drawLogo(p: Painter, logo: NonNullable<EditScript["overlays"]["logo"]>, img: NonNullable<RenderModel["logo"]>): void {
  const w = Math.round(W * logo.scale);
  const h = img.width > 0 ? (w * img.height) / img.width : w;
  const x = logo.position === "tl" || logo.position === "bl" ? 60 : logo.position === "tr" ? W - 60 - w : W - 190 - w;
  const y = logo.position === "tl" || logo.position === "tr" ? Y(110) : YB(400) - h;
  p.ctx.save();
  p.ctx.globalAlpha = logo.opacity;
  p.ctx.drawImage(img.image, x, y, w, h);
  p.ctx.restore();
}

function drawCta(p: Painter, m: RenderModel, frame: number, frames: number): void {
  const { ctx } = p;
  const { script } = m;
  const bg = script.brand.primary;
  const ink = inkOn(bg);
  const grad = ctx.createLinearGradient(0, 0, 0, H * 1.9);
  grad.addColorStop(0, bg);
  grad.addColorStop(1, "#0b1220");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  type Block = { height: number; draw: (top: number) => void };
  const blocks: Block[] = [];
  const maxW = W - 180;
  const textBlock = (text: string, weight: number, size: number, lineH: number, alpha: number): Block => {
    setFont(p, weight, size, p.fonts.sans);
    const lines = wrapLines(ctx, text, maxW);
    return {
      height: lines.length * size * lineH,
      draw: (top) => {
        setFont(p, weight, size, p.fonts.sans);
        ctx.fillStyle = ink;
        const keep = ctx.globalAlpha;
        ctx.globalAlpha = keep * alpha;
        lines.forEach((line, i) => ctx.fillText(line, W / 2, top + size * lineH * (i + 0.5)));
        ctx.globalAlpha = keep;
      },
    };
  };
  if (m.logo) {
    const img = m.logo;
    const s = Math.min(300 / Math.max(1, img.width), 300 / Math.max(1, img.height));
    blocks.push({ height: 300, draw: (top) => ctx.drawImage(img.image, W / 2 - (img.width * s) / 2, top + 150 - (img.height * s) / 2, img.width * s, img.height * s) });
  } else if (script.brand.name) blocks.push(textBlock(script.brand.name, 800, 64, 1.2, 1));
  if (script.cta.headline) blocks.push(textBlock(script.cta.headline, 800, 92, 1.12, 1));
  if (script.cta.subline) blocks.push(textBlock(script.cta.subline, 600, 52, 1.25, 0.92));
  if (script.cta.phone) {
    const phone = script.cta.phone;
    blocks.push({
      height: 78 * 1.2 + 36,
      draw: (top) => {
        setFont(p, 800, 78, p.fonts.sans);
        const bw = Math.min(maxW, ctx.measureText(phone).width + 88);
        fillRound(p, W / 2 - bw / 2, top, bw, 78 * 1.2 + 36, 28, script.brand.secondary);
        ctx.fillStyle = inkOn(script.brand.secondary);
        ctx.fillText(phone, W / 2, top + (78 * 1.2 + 36) / 2 + 4);
      },
    });
  }
  if (script.cta.address) blocks.push(textBlock(script.cta.address, 500, 42, 1.3, 0.9));

  const gap = 36;
  const total = blocks.reduce((n, b) => n + b.height, 0) + gap * Math.max(0, blocks.length - 1);
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.globalAlpha = Math.min(ramp(frame, 0, 8, 0, 1), ramp(frame, frames - 6, frames, 1, 0.92));
  let y = (H - total) / 2 + ramp(frame, 0, 10, 40, 0);
  for (const b of blocks) {
    b.draw(y);
    y += b.height + gap;
  }
  ctx.restore();
}

/** Màn kêu gọi có hình nền: hình phóng chậm + lớp tối; chữ lớn phía dưới (photo) hoặc thẻ thông tin ở giữa (card). */
function drawCtaPhoto(p: Painter, m: RenderModel, source: FrameSource, frame: number, frames: number, card: boolean): void {
  const { ctx } = p;
  const { script } = m;
  const t = frames > 1 ? frame / (frames - 1) : 0;
  drawVideo(p, source, 1.04 + 0.08 * t);
  const fadeIn = ramp(frame, 0, 8, 0, 1);
  const rise = ramp(frame, 0, 10, 40, 0);
  const maxW = card ? 700 : 880;
  const phone = script.cta.phone;
  const headline = script.cta.headline.toUpperCase();
  if (card) {
    ctx.fillStyle = "rgba(8,12,22,0.55)";
    ctx.fillRect(0, 0, W, H);
  } else {
    const g = ctx.createLinearGradient(0, H * 0.3, 0, H);
    g.addColorStop(0, "rgba(8,12,22,0)");
    g.addColorStop(0.55, "rgba(8,12,22,0.72)");
    g.addColorStop(1, "rgba(8,12,22,0.94)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  // đo các khối chữ
  let headSize = card ? 120 : 168;
  setFont(p, 400, headSize, p.fonts.display);
  let headLines = headline ? wrapLines(ctx, headline, maxW) : [];
  if (headLines.length > 2) {
    headSize *= 0.78;
    setFont(p, 400, headSize, p.fonts.display);
    headLines = wrapLines(ctx, headline, maxW).slice(0, 3);
  }
  const subSize = card ? 46 : 52;
  setFont(p, 600, subSize, p.fonts.sans);
  const subLines = script.cta.subline ? wrapLines(ctx, script.cta.subline, maxW).slice(0, 2) : [];
  const addrSize = 38;
  setFont(p, 500, addrSize, p.fonts.sans);
  const addrLines = script.cta.address ? wrapLines(ctx, script.cta.address, maxW).slice(0, 2) : [];
  const brandH = script.brand.name ? 62 : 0;
  const phoneH = phone ? 108 : 0;
  const total = (brandH ? brandH + 26 : 0) + headLines.length * headSize * 1.2 + (subLines.length ? 10 + subLines.length * subSize * 1.3 : 0) + (phoneH ? 30 + phoneH : 0) + (addrLines.length ? 26 + addrLines.length * addrSize * 1.3 : 0);
  ctx.save();
  ctx.globalAlpha = fadeIn;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  const ink = card ? INK : "#FFFFFF";
  let y: number;
  const cx = card ? W / 2 : SAFE_CX;
  if (card) {
    const cw = maxW + 110;
    const ch = total + 130;
    const top = (H - ch) / 2 - 40 + rise;
    ctx.translate(W / 2, top + ch / 2);
    ctx.rotate((-1.4 * Math.PI) / 180);
    ctx.translate(-W / 2, -(top + ch / 2));
    fillRound(p, (W - cw) / 2 + 14, top + 16, cw, ch, 34, script.brand.secondary);
    setShadow(p, "rgba(0,0,0,0.4)", 40, 14);
    fillRound(p, (W - cw) / 2, top, cw, ch, 34, "#FBF6E9");
    clearShadow(p);
    y = top + 65;
  } else y = Y(1500) - total + rise;
  if (brandH) {
    setFont(p, 700, 34, p.fonts.sans);
    const bw = Math.min(maxW, ctx.measureText(script.brand.name).width + 56);
    fillRound(p, cx - bw / 2, y, bw, brandH, brandH / 2, card ? script.brand.primary : CREAM);
    ctx.fillStyle = card ? inkOn(script.brand.primary) : INK;
    ctx.textBaseline = "middle";
    ctx.fillText(script.brand.name, cx, y + brandH / 2 + 2, maxW - 40);
    ctx.textBaseline = "alphabetic";
    y += brandH + 26;
  }
  setFont(p, 400, headSize, p.fonts.display);
  const pop = 0.82 + 0.18 * easeOutBack((frame - 2) / 9);
  for (const line of headLines) {
    y += headSize * 1.2;
    ctx.save();
    ctx.translate(cx, y - headSize * 0.5);
    ctx.scale(pop, pop);
    ctx.translate(-cx, -(y - headSize * 0.5));
    if (card) paintText(p, line, cx, y - headSize * 0.22, { fill: readableOn(script.brand.primary, "#FBF6E9") });
    else {
      const g = ctx.createLinearGradient(0, y - headSize, 0, y);
      g.addColorStop(0, "#FFEBA8");
      g.addColorStop(0.5, "#FFC83A");
      g.addColorStop(1, "#F09A00");
      paintText(p, line, cx, y - headSize * 0.22, { fill: g, stroke: "rgba(40,20,0,0.65)", strokeWidth: 8, shadow: ["rgba(0,0,0,0.55)", 24, 6] });
    }
    ctx.restore();
  }
  if (subLines.length) {
    y += 10;
    setFont(p, 600, subSize, p.fonts.sans);
    for (const line of subLines) {
      y += subSize * 1.3;
      paintText(p, line, cx, y - subSize * 0.3, card ? { fill: ink } : { fill: ink, shadow: ["rgba(0,0,0,0.6)", 12, 3] });
    }
  }
  if (phone) {
    y += 30;
    setFont(p, 800, 64, p.fonts.sans);
    const bw = Math.min(maxW, ctx.measureText(phone).width + 96);
    fillRound(p, cx - bw / 2, y, bw, phoneH, phoneH / 2, card ? script.brand.primary : script.brand.secondary);
    ctx.fillStyle = inkOn(card ? script.brand.primary : script.brand.secondary);
    ctx.textBaseline = "middle";
    ctx.fillText(phone, cx, y + phoneH / 2 + 3);
    ctx.textBaseline = "alphabetic";
    y += phoneH;
  }
  if (addrLines.length) {
    y += 26;
    setFont(p, 500, addrSize, p.fonts.sans);
    ctx.globalAlpha = fadeIn * 0.92;
    for (const line of addrLines) {
      y += addrSize * 1.3;
      paintText(p, line, cx, y - addrSize * 0.3, card ? { fill: "#3B3B3B" } : { fill: ink, shadow: ["rgba(0,0,0,0.6)", 10, 3] });
    }
  }
  ctx.restore();
  if (!card && script.overlays.logo && m.logo) drawLogo(p, script.overlays.logo, m.logo);
}

// ---------------------------------------------------------------- VẼ 1 KHUNG HÌNH
/**
 * @param source hình người nói ở khung này (null = chưa có / không có)
 * @param k      tỉ lệ điểm ảnh thật so với khung 1080 × 1920
 * @param missing footage gốc không còn (đã xoá theo hạn lưu trữ) -> hiện thông báo thay vì nền đen
 */
/**
 * Chọn vị trí chữ như editor: chữ SAU NGƯỜI luôn đặt cao (phần trên khung, đầu người che một phần);
 * chữ thường: nếu vị trí AI chọn đè nhiều lên người thì chuyển sang dải trống nhất (tường / nền). Quyết 1 lần cho mỗi cụm.
 */
function placeCallout(m: RenderModel, c: CalloutSpan, paint: ((c: CanvasRenderingContext2D, scale: number) => void) | null, ms: number): CalloutSpan {
  m.place ??= new Map();
  m.behindAt ??= new Map();
  if (c.behind) {
    // CHỮ SAU NGƯỜI: đáy chữ chạm đỉnh đầu -> đầu chỉ che phần dưới của dòng cuối (người che 100%, không làm mờ)
    // chỉ CHỐT khi bộ tách người đã sẵn sàng (xem thử và file xuất ra cùng 1 chỗ). Chưa sẵn sàng -> tạm vị trí mặc định, KHÔNG ghi nhớ
    if (!m.behindAt.has(c.id) && paint && segmenterReady()) {
      const top = personTop(paint);
      m.behindAt.set(c.id, top !== null && top > 0.2 ? top * H : null);
    }
    const at = m.behindAt.get(c.id);
    return { ...c, position: "top", ...(at ? { bottomAt: at } : {}) };
  }
  if (c.style === "card") return c;
  const done = m.place.get(c.id);
  if (done) return done === c.position ? c : { ...c, position: done };
  // chưa có hình / bộ tách người chưa sẵn sàng -> tạm vị trí AI chọn, KHÔNG ghi nhớ (trước đây ghi nhớ luôn nên xem thử khác file xuất)
  if (!paint || !segmenterReady()) return c;
  void ms;
  const bands: Array<[number, number]> = [
    [0.13, 0.36],
    [0.44, 0.6],
    [0.62, 0.8],
  ];
  const cov = personCoverage(paint, bands);
  if (!cov) return c;
  const order: CalloutSpan["position"][] = ["top", "middle", "bottom"];
  const want = order.indexOf(c.position);
  let pick = c.position;
  if (cov[want] > 0.28) {
    // dải trống nhất; hoà thì ưu tiên trên cao
    const best = cov.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0] || a[1] - b[1])[0];
    if (best[0] < cov[want] - 0.08) pick = order[best[1]];
  }
  m.place.set(c.id, pick);
  return pick === c.position ? c : { ...c, position: pick };
}

/** Chỗ cắt nhảy trong video người nói (cùng clip, bỏ một khúc ở giữa, không có hiệu ứng chuyển cảnh) -> đổi cỡ khung xen kẽ cho mượt. */
/** Phóng nhấn khi từ khoá được nói: 1 → 1,06 → 1 trong 350ms */
function punchAt(m: RenderModel, ms: number): number {
  const chunk = m.chunks.find((c) => ms >= c.startMs && ms < c.endMs);
  if (!chunk) return 1;
  const w = chunk.words.find((x) => x.emphasis && ms >= x.startMs && ms < x.startMs + 350);
  if (!w) return 1;
  const t = (ms - w.startMs) / 350;
  return 1 + 0.06 * Math.sin(Math.PI * Math.min(1, t * 1.6)) * (1 - t * 0.5);
}

function jumpCuts(script: EditScript, tl: Timeline): number[] {
  if (script.meta.montage || script.meta.jumpZoom) return [];
  const out: number[] = [];
  let n = 0;
  tl.segments.forEach((s, i) => {
    const prev = tl.segments[i - 1];
    const sceneStart = tl.scenes[s.sceneIndex]?.startFrame === s.startFrame;
    const hasTransition = sceneStart && Boolean(script.scenes[s.sceneIndex]?.transition);
    const jump = prev && prev.sourceId === s.sourceId && !s.visual && !prev.visual && s.inMs - prev.outMs >= 250 && !hasTransition;
    if (jump) n++;
    out.push(jump ? [1, 1.06, 1.03][n % 3] : (out[i - 1] ?? 1));
  });
  return out;
}

export function drawFrame(ctx: Ctx2D, m: RenderModel, frame: number, source: FrameSource | null, k = 1, missing = false, cam: FrameSource | null = null): void {
  applyScriptSize(m.script);
  FRAME_NO = frame;
  const p: Painter = { ctx, k, fonts: m.fonts, grade: gradeOf(m.script.look), enh: enhanceFilter(m.script.enhance, k), compare: m.compare ?? null };
  const { tl, script } = m;
  ctx.save();
  ctx.setTransform(k, 0, 0, k, 0, 0);
  ctx.globalAlpha = 1;
  clearShadow(p);
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, W, H);
  if (frame < tl.speechFrames) {
    const seg = segmentAt(tl, frame);
    const scene = seg ? tl.scenes[seg.sceneIndex] : undefined;
    const fx = sceneFx(scene && seg && seg.sceneIndex > 0 ? scene.transition : "none", scene ? frame - scene.startFrame : 99);
    const ms = (frame * 1000) / tl.fps;
    const kick = bigTextShake(m, ms, tl.fps);
    // chống rung: bù độ lệch máy quay (phóng thêm 8% để mép hình không lộ)
    const stab = source && script.enhance?.stabilize && m.stab && seg && !m.images.has(seg.visual?.sourceId ?? seg.sourceId) ? m.stab.offset(source.draw, frame, `${seg.index}`) : { x: 0, y: 0, rot: 0 };
    // trôi máy rất nhẹ trong mỗi đoạn video (đẩy vào 2,5%) — hình "sống" như quay bằng máy chuyên nghiệp
    const drift = seg && !m.images.has(seg.visual?.sourceId ?? seg.sourceId) ? 1 + 0.025 * easeInOutSine(seg.frames > 1 ? (frame - seg.startFrame) / (seg.frames - 1) : 0) : 1;
    // jump cut (chế độ làm sạch): mỗi chỗ cắt đổi cỡ khung 1 → 1,08 → 1,04 để không thấy giật hình
    const jump = seg ? (script.meta.jumpZoom ? jumpZoomAt(seg.index) : (m.jumps?.[seg.index] ?? 1)) : 1;
    // PHÓNG NHẤN THEO TỪ KHOÁ (xu hướng 2026): đúng lúc nói từ được nhấn, hình "đẩy" vào 6% rồi nhả trong ~0,35 giây
    const punch = !script.meta.montage && !script.meta.clean && script.captions.enabled && script.captions.style.preset !== "clean" ? punchAt(m, ms) : 1;
    const zoom = punch * jump * drift * (seg?.zoom ?? 1) * fx.zoom * (kick.x || kick.y ? 1.04 : 1) * (script.enhance?.stabilize ? (script.enhance.strong ? 1.15 : 1.08) : 1) * (script.audio.beatPulse ? beatZoom(script.audio.beats, ms) : 1);
    const vx = fx.shiftX + kick.x + stab.x;
    const vy = (fx.shiftY ?? 0) + kick.y + stab.y;
    // rt523: BẢNG TRẮNG — hình nằm trong khung ảnh trên nền sáng, phụ đề ở dải đen dưới (chỉ khung dọc)
    const board = Boolean(H > W && seg && script.scenes[seg.sceneIndex]?.layout === "board");
    bandCenter = board ? H * 0.815 : null;
    if (source) {
      if (board) boardBegin(p);
      // NHOÈ CHUYỂN ĐỘNG khi lia nhanh: vài lớp hình mờ dần phía sau hướng chuyển động
      if (fx.smear && fx.smear > 2) {
        for (let i = 3; i >= 1; i--) {
          ctx.globalAlpha = 0.18;
          drawVideo(p, source, zoom, vx + fx.smear * i, vy, (fx.blur ?? 0) + 4);
        }
        ctx.globalAlpha = 1;
      }
      drawVideo(p, source, zoom, vx, vy, fx.blur ?? 0, stab.rot + (fx.rot ?? 0));
      if (board) boardEnd(p);
    }
    else if (missing) drawNotice(p, "Footage gốc đã bị xoá theo hạn lưu trữ");
    else drawBackdrop(p, script.brand.primary, script.brand.secondary, frame);
    // CHUYỂN CẢNH 2 HÌNH: cảnh cũ (ảnh chụp khung cuối) rời đi trong lúc cảnh mới vào
    const kindIn = scene && seg && seg.sceneIndex > 0 ? (scene.transition ?? "none") : "none";
    const nIn = scene ? frame - scene.startFrame : 99;
    const outgoing = Boolean(m.snap && seg && m.snap.scene === seg.sceneIndex && kindIn !== "none" && kindIn !== "flash" && kindIn !== "shake" && nIn >= 0 && nIn < transFrames(kindIn));
    if (outgoing && m.snap) drawOutgoing(p, m.snap.canvas as CanvasImageSource, kindIn, nIn);
    // khung cuối cảnh hiện tại -> chụp lại cho chuyển cảnh kế tiếp (3 khung cuối, phòng khi xem thử bỏ qua khung)
    {
      const nextIdx = (seg?.sceneIndex ?? -1) + 1;
      const next = tl.scenes[nextIdx];
      const kindNext = script.scenes[nextIdx]?.transition ?? "none";
      if (next && seg && kindNext !== "none" && kindNext !== "flash" && kindNext !== "shake" && frame >= next.startFrame - 3 && frame < next.startFrame) snapFrame(m, ctx, nextIdx, frame);
    }
    // có cảnh cũ hoà tan thì bỏ lớp đen của kiểu "mờ dần"
    if (fx.overlay && fx.alpha > 0 && !(outgoing && kindIn === "fade")) {
      ctx.globalAlpha = fx.alpha;
      ctx.fillStyle = fx.overlay;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }
    if (fx.light !== undefined) drawLight(p, fx.light);
    if (fx.burn !== undefined) drawBurn(p, fx.burn);
    if (fx.bright) {
      ctx.globalAlpha = fx.bright;
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }
    if (fx.rgb) drawRgb(p, fx.rgb);
    if (fx.glitch) drawGlitch(p, fx.glitch, frame);
    // CAMERA TRÒN: đoạn có cảnh minh hoạ trong cảnh bố cục circle_cam -> người nói trong vòng tròn
    if (cam && seg?.visual && scene && script.scenes[seg.sceneIndex]?.layout === "circle_cam") {
      const firstVis = tl.segments.find((x) => x.sceneIndex === seg.sceneIndex && x.visual);
      drawCircleCam(p, cam, frame - (firstVis?.startFrame ?? scene.startFrame));
    }
    const callout = m.callouts.find((c) => ms >= c.startMs && ms < c.endMs) ?? null;
    const hook = script.overlays.hook;
    // không bao giờ để 2 lớp chữ đè nhau: cụm từ khoá đang hiện thì ẩn chữ mở đầu và phụ đề
    if (m.particles?.length) drawParticles(ctx, m.particles, ms);
    if (callout) {
      const paintVideo = (c: CanvasRenderingContext2D, scale: number) => {
        c.setTransform(scale, 0, 0, scale, 0, 0);
        if (source) drawVideo({ ...p, ctx: c, k: scale, enh: "" }, source, zoom, vx, vy, 0);
      };
      const placed = placeCallout(m, callout, source ? paintVideo : null, ms);
      drawCallout(p, placed, ms, tl.fps);
      // chữ sau người: vẽ lại phần người (đặc 100%) đè lên chữ — chữ được đặt sao cho đầu chỉ che phần dưới, vẫn đọc được
      if (placed.behind && source && !fx.glitch && !board) drawPersonOver(ctx, k, paintVideo);
    } else {
      const hookFrames = hook ? Math.max(1, Math.min(tl.speechFrames, msToFrames(hook.durationMs, tl.fps))) : 0;
      if (hook) drawHook(p, hook.text, frame, hookFrames);
      // phụ đề ĐẶT TRÊN CÙNG thì nhường chỗ cho chữ mở đầu trong lúc chữ mở đầu đang hiện (trước đây 2 lớp chữ đè nhau)
      const hookOn = Boolean(hook) && frame < hookFrames;
      const chunk = hookOn && script.captions.style.position === "top" ? undefined : m.chunks.find((c) => ms >= c.startMs && ms < c.endMs);
      const line2 = m.second.find((l) => ms >= l.startMs && ms < l.endMs);
      const pos = script.captions.style.position;
      let bottom = bandCenter !== null ? bandCenter + Y(60) : pos === "top" ? Y(400) : pos === "middle" ? Y(1180) : Y(1470);
      if (chunk) bottom = script.captions.style.preset === "pill" ? drawPillCaption(p, m, chunk, ms, frame) : drawWordCaptions(p, m, chunk, ms, frame);
      if (line2) drawSecondLine(p, line2.text, bottom);
    }
    if (m.stickers?.length) drawStickers(ctx, m.stickers, ms, tl.fps, m.images, script.brand.primary, p.fonts.sans);
    if (script.overlays.logo && m.logo) drawLogo(p, script.overlays.logo, m.logo);
  } else if (tl.ctaFrames > 0) {
    const layout = script.cta.layout ?? "plain";
    if (layout === "plain" || !source) drawCta(p, m, frame - tl.speechFrames, tl.ctaFrames);
    else drawCtaPhoto(p, m, source, frame - tl.speechFrames, tl.ctaFrames, layout === "card");
  }
  ctx.restore();
}

// ---------------------------------------------------------------- CHUẨN BỊ (font + logo)
/** Mọi chữ sẽ xuất hiện trong video — để nạp đúng phần font tiếng Việt cần dùng trước khi vẽ. */
function allText(script: EditScript): string {
  const parts = [script.overlays.hook?.text ?? "", script.cta.headline, script.cta.subline, script.cta.phone, script.cta.address, script.brand.name, "Footage gốc đã bị xoá theo hạn lưu trữ"];
  for (const w of script.captions.words) parts.push(w.text);
  for (const c of script.callouts ?? []) parts.push(c.kicker, c.main, c.sub);
  for (const l of script.captions.second ?? []) parts.push(l.text);
  // nhãn cạnh icon / sticker cũng cần phông tiếng Việt
  for (const s of script.stickers ?? []) if (s.label) parts.push(s.label);
  const text = parts.join(" ");
  return Array.from(new Set(Array.from(`${text} ${text.toUpperCase()} 0123456789`))).join("");
}

// GIỮ LỜI HỨA của lần nạp phông: người gọi thứ 2 (xem trước + xuất cùng lúc) phải ĐỢI nạp xong,
// không vẽ bằng phông hệ thống. Nạp lỗi -> bỏ khỏi bộ nhớ để lần sau nạp lại.
const fontsLoading = new Map<string, Promise<void>>();
function loadFonts(fonts: AvFonts, text: string): Promise<void> {
  if (typeof document === "undefined" || !document.fonts) return Promise.resolve();
  const key = `${fonts.sans}|${fonts.display}|${fonts.hand}|${text}`;
  const hit = fontsLoading.get(key);
  if (hit) return hit;
  const specs = [`600 40px ${fonts.sans}`, `700 40px ${fonts.sans}`, `800 40px ${fonts.sans}`, `400 40px ${fonts.display}`, `400 40px ${fonts.hand}`];
  const job = loadAvFonts()
    .then(() => Promise.all(specs.map((s) => document.fonts.load(s, text))))
    .then(() => undefined)
    .catch(() => {
      fontsLoading.delete(key);
    });
  if (fontsLoading.size > 300) fontsLoading.clear();
  fontsLoading.set(key, job);
  return job;
}

/** Ảnh đã nạp được giữ lại theo địa chỉ -> dựng lại khung xem không phải tải / giải mã ảnh lần nữa. */
const imgCache = new Map<string, Promise<RenderModel["logo"]>>();
function loadImage(url: string): Promise<RenderModel["logo"]> {
  const hit = imgCache.get(url);
  if (hit) return hit;
  const p = loadImageRaw(url).then((r) => {
    if (!r) imgCache.delete(url);
    return r;
  });
  if (imgCache.size > 200) imgCache.clear();
  imgCache.set(url, p);
  return p;
}
function loadImageRaw(url: string): Promise<RenderModel["logo"]> {
  return new Promise((resolve) => {
    const img = new Image();
    // cần CORS để khung vẽ không bị "nhiễm bẩn" (canvas nhiễm bẩn thì không xuất được file)
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img.naturalWidth > 0 ? { image: img, width: img.naturalWidth, height: img.naturalHeight } : null);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/** Dựng mọi thứ bộ vẽ cần từ kịch bản: dòng thời gian, dòng phụ đề, cụm từ khoá, font, logo. */
export async function buildRenderModel(script: EditScript, assets: AvAssetUrls, fonts: AvFonts): Promise<RenderModel> {
  applyScriptSize(script);
  const tl = buildTimeline(script);
  const [logo] = await Promise.all([assets.logo ? loadImage(assets.logo) : Promise.resolve(null), loadFonts(fonts, allText(script))]);
  const images: RenderModel["images"] = new Map();
  await Promise.all(
    (assets.imageSources ?? []).map(async (id) => {
      const url = assets.sources[id];
      const img = url ? await loadImage(url) : null;
      if (img) images.set(id, img);
    }),
  );
  // chữ sau người + chọn chỗ trống đặt chữ cần bộ tách người — nạp ngầm (xem thử); xuất file thì chờ nạp xong trước khi vẽ
  if ((script.callouts ?? []).length) void loadSegmenter();
  return {
    images,
    script,
    tl,
    chunks: buildCaptionChunks(script, tl),
    callouts: buildCallouts(script, tl),
    second: buildSecondLines(script, tl),
    fonts,
    logo,
    stickers: buildOverlaySpans(script.stickers ?? [], tl),
    particles: buildOverlaySpans(script.particles ?? [], tl),
    ...(script.enhance?.stabilize ? { stab: new Stabilizer(Boolean(script.enhance.strong)) } : {}),
    jumps: jumpCuts(script, tl),
  };
}
