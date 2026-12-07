// =====================================================================
// TÁCH NGƯỜI KHỎI NỀN (cho hiệu ứng "chữ nằm sau người").
// Dùng MediaPipe Selfie Segmenter chạy NGAY TRÊN TRÌNH DUYỆT (miễn phí, không gửi hình đi đâu).
// Thư viện + mô hình tải từ CDN lần đầu cần (~3 MB), sau đó trình duyệt tự lưu đệm.
// Tải không được -> hiệu ứng tự tắt, chữ vẽ phía trước như bình thường (không làm hỏng video).
// =====================================================================

const VER = "0.10.14";
const LIB = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VER}/vision_bundle.mjs`;
const WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VER}/wasm`;
const MODEL = "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite";

type MaskLike = { width: number; height: number; getAsFloat32Array: () => Float32Array; close: () => void };
type Segmenter = { segmentForVideo: (img: CanvasImageSource, ts: number, cb: (r: { confidenceMasks?: MaskLike[] }) => void) => void };

let segmenter: Segmenter | null = null;
let loading: Promise<boolean> | null = null;
let ts = 0;

/** Nạp bộ tách người (1 lần). Trả true nếu dùng được. */
export function loadSegmenter(): Promise<boolean> {
  if (segmenter) return Promise.resolve(true);
  if (loading) return loading;
  if (typeof window === "undefined") return Promise.resolve(false);
  loading = (async () => {
    try {
      // nạp thẳng từ CDN lúc chạy (không đưa vào gói của trang)
      const load = new Function("u", "return import(u)") as (u: string) => Promise<Record<string, unknown>>;
      const vision = (await load(LIB)) as { FilesetResolver: { forVisionTasks: (p: string) => Promise<unknown> }; ImageSegmenter: { createFromOptions: (f: unknown, o: unknown) => Promise<Segmenter> } };
      const fileset = await vision.FilesetResolver.forVisionTasks(WASM);
      segmenter = await vision.ImageSegmenter.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: MODEL, delegate: "GPU" },
        runningMode: "VIDEO",
        outputCategoryMask: false,
        outputConfidenceMasks: true,
      });
      warmUp();
      return true;
    } catch {
      loading = null;
      return false;
    }
  })();
  return loading;
}

export const segmenterReady = () => segmenter !== null;

/** Chạy thử 1 lần lúc máy rảnh: lần tách người ĐẦU TIÊN phải dựng chương trình GPU (~1–3 giây) — làm trước để lúc bấm Phát không bị đứng hình. */
function warmUp(): void {
  const run = () => {
    try {
      const c = Object.assign(document.createElement("canvas"), { width: 64, height: 112 });
      const g = c.getContext("2d");
      if (!g || !segmenter) return;
      g.fillStyle = "#888";
      g.fillRect(0, 0, 64, 112);
      ts += 33;
      segmenter.segmentForVideo(c, ts, (r) => r.confidenceMasks?.[0]?.close());
    } catch {
      /* bỏ qua */
    }
  };
  const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
  if (ric) ric(run, { timeout: 4000 });
  else window.setTimeout(run, 1500);
}

// khung chuẩn của video + kích thước ảnh nhỏ đưa vào bộ tách người (cùng tỉ lệ khung)
let FW = 1080;
let FH = 1920;
const MW = 256;
let MH = 456;
export function setSegSize(w: number, h: number): void {
  FW = w;
  FH = h;
  MH = Math.max(64, Math.round((MW * h) / w));
}
let small: HTMLCanvasElement | null = null;
let mask: HTMLCanvasElement | null = null;
let layer: HTMLCanvasElement | null = null;
let maskAt = 0;
let throttle = true;
/** Xuất file: tắt chế độ tiết kiệm (tách người đủ mọi khung). */
export function setSegThrottle(on: boolean): void {
  throttle = on;
  maskAt = 0;
}

function canvas(c: HTMLCanvasElement | null, w: number, h: number): HTMLCanvasElement {
  const el = c ?? document.createElement("canvas");
  if (el.width !== w) el.width = w;
  if (el.height !== h) el.height = h;
  return el;
}

/**
 * Vẽ lại PHẦN NGƯỜI lên trên `ctx` (sau khi đã vẽ chữ) -> chữ trông như nằm sau người.
 * `paint(c, scale)` vẽ đúng lớp hình video (cùng phóng / dịch / màu) lên canvas c với tỉ lệ scale (1 = khung 1080×1920).
 */
export function drawPersonOver(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, k: number, paint: (c: CanvasRenderingContext2D, scale: number) => void): boolean {
  if (!segmenter || typeof document === "undefined") return false;
  const fresh = throttle && mask !== null && performance.now() - maskAt < 70;
  mask = canvas(mask, MW, MH);
  const mc = mask.getContext("2d");
  if (!mc) return false;
  // xem thử: tách người tối đa ~15 lần / giây, giữa các lần dùng lại mặt nạ cũ -> bớt lag (xuất file thì tách mọi khung)
  let ok = fresh;
  if (!fresh) {
    small = canvas(small, MW, MH);
    const sc = small.getContext("2d");
    if (!sc) return false;
    sc.setTransform(1, 0, 0, 1, 0, 0);
    sc.clearRect(0, 0, MW, MH);
    paint(sc, MW / FW);
    try {
      ts += 33;
      segmenter.segmentForVideo(small, ts, (r) => {
        const m = r.confidenceMasks?.[0];
        if (!m) return;
        const conf = m.getAsFloat32Array();
        const img = mc.createImageData(m.width, m.height);
        for (let i = 0; i < conf.length; i++) {
          // viền mềm: 0.35..0.65 -> 0..1
          const a = Math.min(1, Math.max(0, (conf[i] - 0.35) / 0.3));
          img.data[i * 4 + 3] = Math.round(a * 255);
        }
        mc.putImageData(img, 0, 0);
        m.close();
        ok = true;
        maskAt = performance.now();
      });
    } catch {
      return false;
    }
  }
  if (!ok) return false;
  const w = Math.round(FW * k);
  const h = Math.round(FH * k);
  layer = canvas(layer, w, h);
  const lc = layer.getContext("2d");
  if (!lc) return false;
  lc.setTransform(1, 0, 0, 1, 0, 0);
  lc.globalCompositeOperation = "source-over";
  lc.clearRect(0, 0, w, h);
  paint(lc, k);
  lc.setTransform(1, 0, 0, 1, 0, 0);
  lc.globalCompositeOperation = "destination-in";
  lc.imageSmoothingEnabled = true;
  lc.drawImage(mask, 0, 0, w, h);
  lc.globalCompositeOperation = "source-over";
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(layer, 0, 0);
  ctx.restore();
  return true;
}

/**
 * Tỉ lệ diện tích có NGƯỜI trong từng dải ngang của khung (bands: [từ, đến] theo tỉ lệ chiều cao 0..1).
 * Dùng để đặt chữ vào chỗ TRỐNG (tường, nền) thay vì đè lên người. Chưa có bộ tách người -> null.
 */
export function personCoverage(paint: (c: CanvasRenderingContext2D, scale: number) => void, bands: Array<[number, number]>): number[] | null {
  if (!segmenter || typeof document === "undefined") return null;
  small = canvas(small, MW, MH);
  const sc = small.getContext("2d");
  if (!sc) return null;
  sc.setTransform(1, 0, 0, 1, 0, 0);
  sc.clearRect(0, 0, MW, MH);
  paint(sc, MW / FW);
  let out: number[] | null = null;
  try {
    ts += 33;
    segmenter.segmentForVideo(small, ts, (r) => {
      const m = r.confidenceMasks?.[0];
      if (!m) return;
      const conf = m.getAsFloat32Array();
      out = bands.map(([a, b]) => {
        const y0 = Math.floor(a * m.height);
        const y1 = Math.max(y0 + 1, Math.floor(b * m.height));
        let n = 0;
        for (let y = y0; y < y1; y++) for (let x = 0; x < m.width; x += 2) if (conf[y * m.width + x] > 0.5) n++;
        return n / (((y1 - y0) * m.width) / 2);
      });
      m.close();
    });
  } catch {
    return null;
  }
  return out;
}

/** Mép trên của người trong khung (tỉ lệ 0..1 theo chiều cao — thường là đỉnh đầu). Chưa có bộ tách người / không thấy người -> null. */
export function personTop(paint: (c: CanvasRenderingContext2D, scale: number) => void): number | null {
  if (!segmenter || typeof document === "undefined") return null;
  small = canvas(small, MW, MH);
  const sc = small.getContext("2d");
  if (!sc) return null;
  sc.setTransform(1, 0, 0, 1, 0, 0);
  sc.clearRect(0, 0, MW, MH);
  paint(sc, MW / FW);
  let top: number | null = null;
  try {
    ts += 33;
    segmenter.segmentForVideo(small, ts, (r) => {
      const m = r.confidenceMasks?.[0];
      if (!m) return;
      const conf = m.getAsFloat32Array();
      for (let y = 0; y < m.height; y++) {
        let n = 0;
        for (let x = 0; x < m.width; x++) if (conf[y * m.width + x] > 0.5) n++;
        // hàng đầu tiên có người chiếm > 4% bề ngang = đỉnh đầu
        if (n / m.width > 0.04) {
          top = y / m.height;
          break;
        }
      }
      m.close();
    });
  } catch {
    return null;
  }
  return top;
}
