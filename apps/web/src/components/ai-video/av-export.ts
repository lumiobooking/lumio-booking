import { buildRenderModel } from "@/components/ai-video/av-draw";
import { loadSegmenter, setSegThrottle } from "@/components/ai-video/av-segment";
import { AV_FONTS } from "@/components/ai-video/av-fonts";
import { renderToMp4 } from "@/components/ai-video/av-render";
import type { EditScript } from "@/lib/ai-video/script";
import type { AvAssetUrls } from "@/lib/ai-video/types";

/**
 * XUẤT MP4 1080 × 1920 NGAY TRÊN TRÌNH DUYỆT bằng bộ dựng riêng của hệ thống (xem av-render.ts).
 * Khi có máy render riêng: thay hàm này bằng việc tạo job "render" trong bảng av_jobs — giao diện không đổi.
 */
export async function exportMp4(o: { script: EditScript; assets: AvAssetUrls; onProgress: (ratio: number) => void; signal?: AbortSignal }): Promise<{ blob: Blob; durationMs: number }> {
  // nạp font tiếng Việt + logo trước để chữ trong bản xuất đúng như xem thử
  const model = await buildRenderModel(o.script, o.assets, AV_FONTS);
  // chữ sau người: chờ bộ tách người nạp xong (không được thì chữ vẽ phía trước như thường)
  if ((o.script.callouts ?? []).length) await loadSegmenter();
  setSegThrottle(false);
  try {
    return await renderToMp4({ model, assets: o.assets, onProgress: (r) => o.onProgress(Math.min(1, Math.max(0, r))), signal: o.signal });
  } finally {
    setSegThrottle(true);
  }
}
