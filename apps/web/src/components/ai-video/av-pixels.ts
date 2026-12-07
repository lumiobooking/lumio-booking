// =====================================================================
// ĐỌC ĐIỂM ẢNH NHANH (chống lag).
// Đọc điểm ảnh (getImageData) thẳng trên khung vẽ chính / từ thẻ video làm trình duyệt:
//   - tắt tăng tốc phần cứng của khung vẽ chính -> mọi hiệu ứng (mờ, bóng, màu) chuyển sang CPU, rất chậm;
//   - phải chép NGUYÊN khung video gốc (có khi 4K) từ GPU về CPU mỗi lần -> mỗi khung tốn ~100 ms.
// Cách làm ở đây: thu nhỏ trên GPU vào 1 khung nhỏ (không bao giờ đọc trực tiếp khung này),
// rồi chép khung nhỏ đó sang 1 khung CPU tí hon để đọc -> chỉ vài nghìn điểm ảnh đi qua CPU.
// =====================================================================

type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;
type AnyCtx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

let gpu: AnyCanvas | null = null;
let gctx: AnyCtx | null = null;
let cpu: AnyCanvas | null = null;
let cctx: AnyCtx | null = null;

function make(w: number, h: number): AnyCanvas | null {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h);
  if (typeof document !== "undefined") return Object.assign(document.createElement("canvas"), { width: w, height: h });
  return null;
}
function fit(c: AnyCanvas, w: number, h: number): void {
  if (c.width < w) c.width = w;
  if (c.height < h) c.height = h;
}

/**
 * Vẽ (thu nhỏ) bằng `draw` vào khung w×h rồi trả điểm ảnh RGBA. Lỗi (CORS, chưa có hình) -> null.
 * w, h nên nhỏ (≤ 96) — đây là chỗ duy nhất chép điểm ảnh về CPU.
 */
export function readSmall(w: number, h: number, draw: (c: AnyCtx, w: number, h: number) => void): Uint8ClampedArray | null {
  w = Math.max(1, Math.round(w));
  h = Math.max(1, Math.round(h));
  try {
    if (!gpu) {
      gpu = make(128, 128);
      gctx = (gpu?.getContext("2d", { willReadFrequently: false }) as AnyCtx | null) ?? null;
    }
    if (!cpu) {
      cpu = make(128, 128);
      cctx = (cpu?.getContext("2d", { willReadFrequently: true }) as AnyCtx | null) ?? null;
    }
    if (!gpu || !gctx || !cpu || !cctx) return null;
    fit(gpu, w, h);
    fit(cpu, w, h);
    gctx.setTransform(1, 0, 0, 1, 0, 0);
    gctx.globalAlpha = 1;
    gctx.globalCompositeOperation = "source-over";
    gctx.filter = "none";
    gctx.clearRect(0, 0, w, h);
    draw(gctx, w, h);
    cctx.globalCompositeOperation = "copy";
    cctx.drawImage(gpu, 0, 0, w, h, 0, 0, w, h);
    cctx.globalCompositeOperation = "source-over";
    return cctx.getImageData(0, 0, w, h).data;
  } catch {
    return null;
  }
}
