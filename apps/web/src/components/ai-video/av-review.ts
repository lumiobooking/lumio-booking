import { buildRenderModel, drawFrame, imageFrame, type FrameSource } from "@/components/ai-video/av-draw";
import { AV_FONTS } from "@/components/ai-video/av-fonts";
import type { EditScript } from "@/lib/ai-video/script";
import { segmentAt } from "@/lib/ai-video/timeline";
import type { AvAssetUrls } from "@/lib/ai-video/types";

// =====================================================================
// STORYBOARD để AI TỰ DUYỆT: vẽ ~8 khung hình THẬT của bản dựng (đủ chữ, icon, màu…) bằng đúng bộ vẽ xuất MP4,
// thu nhỏ 270×480, gửi AI xem như editor trưởng xem bản dựng.
// =====================================================================

// ảnh khung gửi AI duyệt: cạnh dài 480px, đúng tỉ lệ khung hình của video
const LONG = 480;

function pickTimes(script: EditScript, tl: ReturnType<typeof buildTimelineOf>): number[] {
  const t: number[] = [Math.min(900, tl.totalMs / 4)];
  for (const sc of tl.scenes) t.push(sc.startMs + sc.durationMs * 0.55);
  if (script.cta.enabled) t.push(tl.totalMs - script.cta.durationMs / 2);
  const uniq = [...new Set(t.map((x) => Math.round(x / 100) * 100))].filter((x) => x >= 0 && x < tl.totalMs).sort((a, b) => a - b);
  if (uniq.length <= 8) return uniq;
  // giữ 8 mốc trải đều
  return Array.from({ length: 8 }, (_, i) => uniq[Math.round((i * (uniq.length - 1)) / 7)]);
}
const buildTimelineOf = (m: Awaited<ReturnType<typeof buildRenderModel>>) => m.tl;

async function seek(v: HTMLVideoElement, sec: number): Promise<void> {
  if (v.readyState < 1) {
    await new Promise<void>((resolve, reject) => {
      v.onloadedmetadata = () => resolve();
      v.onerror = () => reject(new Error("Không đọc được footage."));
    });
  }
  v.currentTime = Math.max(0, sec);
  await new Promise<void>((resolve) => {
    const timer = window.setTimeout(resolve, 4000);
    v.onseeked = () => {
      window.clearTimeout(timer);
      resolve();
    };
  });
}

export async function storyboardFrames(script: EditScript, assets: AvAssetUrls): Promise<{ frames: string[]; timesMs: number[] }> {
  const model = await buildRenderModel(script, assets, AV_FONTS);
  const tl = model.tl;
  const sw = script.meta.width || 1080;
  const sh = script.meta.height || 1920;
  const W = Math.round((LONG * sw) / Math.max(sw, sh));
  const H = Math.round((LONG * sh) / Math.max(sw, sh));
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Trình duyệt không tạo được khung vẽ.");
  const videos = new Map<string, HTMLVideoElement>();
  const videoFor = (id: string) => {
    let v = videos.get(id);
    if (!v && assets.sources[id]) {
      v = document.createElement("video");
      v.crossOrigin = "anonymous";
      v.muted = true;
      v.playsInline = true;
      v.preload = "auto";
      v.src = assets.sources[id];
      videos.set(id, v);
    }
    return v;
  };
  const frames: string[] = [];
  const timesMs: number[] = [];
  try {
    for (const ms of pickTimes(script, tl)) {
      const frame = Math.min(tl.totalFrames - 1, Math.round((ms * tl.fps) / 1000));
      const seg = segmentAt(tl, frame);
      let source: FrameSource | null = null;
      const picId = seg ? (seg.visual?.sourceId ?? seg.sourceId) : script.cta.visual?.sourceId;
      if (picId) {
        const still = imageFrame(model, picId, seg && seg.frames > 1 ? (frame - seg.startFrame) / (seg.frames - 1) : 0.5, seg?.index ?? 0);
        if (still) source = still;
        else {
          const v = videoFor(picId);
          if (v) {
            const at = seg ? (seg.visual ? seg.visual.inMs : seg.inMs) + (ms - seg.outStartMs) : (script.cta.visual?.inMs ?? 0) + (ms - (tl.speechFrames * 1000) / tl.fps);
            await seek(v, at / 1000).catch(() => undefined);
            if (v.readyState >= 2) source = { width: v.videoWidth, height: v.videoHeight, draw: (c, dx, dy, dw, dh) => c.drawImage(v, dx, dy, dw, dh) };
          }
        }
      }
      drawFrame(ctx, model, frame, source, W / sw);
      const data = canvas.toDataURL("image/jpeg", 0.75).split(",")[1] ?? "";
      if (data.length > 200) {
        frames.push(data);
        timesMs.push(Math.round(ms));
      }
    }
  } finally {
    for (const v of videos.values()) {
      v.removeAttribute("src");
      v.load();
    }
  }
  return { frames, timesMs };
}
