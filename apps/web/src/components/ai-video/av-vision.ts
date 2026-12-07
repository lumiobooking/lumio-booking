import { avFetch } from "@/components/ai-video/av-lumio";
import { useEffect, useRef, useState } from "react";

// =====================================================================
// CHỤP KHUNG HÌNH để AI XEM footage (chạy trên trình duyệt, gửi ảnh nhỏ — không gửi cả video).
// Video: ~1 khung / 2 giây (4..16 khung, rộng 320px). Ảnh: 1 khung (cạnh dài 720px).
// =====================================================================

export async function captureFrames(url: string, image: boolean, durationMs: number): Promise<{ frames: string[]; timesMs: number[] }> {
  if (image) {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = url;
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Không đọc được ảnh."));
    });
    const k = Math.min(1, 720 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
    return { frames: [c.toDataURL("image/jpeg", 0.78).split(",")[1] ?? ""], timesMs: [0] };
  }
  const v = document.createElement("video");
  v.crossOrigin = "anonymous";
  v.muted = true;
  v.playsInline = true;
  v.preload = "auto";
  v.src = url;
  await new Promise<void>((resolve, reject) => {
    v.onloadeddata = () => resolve();
    v.onerror = () => reject(new Error("Không đọc được video."));
  });
  const dur = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : durationMs / 1000;
  const count = Math.min(16, Math.max(4, Math.ceil(dur / 2)));
  const w = 320;
  const h = Math.max(1, Math.round((w * (v.videoHeight || 16)) / (v.videoWidth || 9)));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("Trình duyệt không tạo được khung vẽ.");
  const frames: string[] = [];
  const timesMs: number[] = [];
  for (let i = 0; i < count; i++) {
    const t = (dur * (i + 0.5)) / count;
    v.currentTime = t;
    await new Promise<void>((resolve) => {
      const timer = window.setTimeout(resolve, 4000);
      v.onseeked = () => {
        window.clearTimeout(timer);
        resolve();
      };
    });
    ctx.drawImage(v, 0, 0, w, h);
    const data = c.toDataURL("image/jpeg", 0.72).split(",")[1] ?? "";
    if (data.length > 200) {
      frames.push(data);
      timesMs.push(Math.round(t * 1000));
    }
  }
  v.removeAttribute("src");
  v.load();
  return { frames, timesMs };
}

// ---------------------------------------------------------------- tự cho AI xem footage chưa được xem (lần lượt từng file)
type VisionFile = { id: string; url: string | null; mime: string; width: number; durationMs: number; analysis: unknown };

export function useAutoVision(projectId: string, files: readonly VisionFile[], onDone: () => void): { busyId: string | null; error: string } {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const tried = useRef(new Set<string>());
  const running = useRef(false);
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  }, [onDone]);
  useEffect(() => {
    if (running.current) return;
    const f = files.find((x) => !x.analysis && x.url && !tried.current.has(x.id) && (x.mime.startsWith("image/") || x.width > 0));
    if (!f || !f.url) return;
    running.current = true;
    tried.current.add(f.id);
    const url = f.url;
    void Promise.resolve()
      .then(() => setBusyId(f.id))
      .then(() => captureFrames(url, f.mime.startsWith("image/"), f.durationMs))
      .then(async ({ frames, timesMs }) => {
        if (!frames.length) throw new Error("Không chụp được khung hình.");
        const res = await avFetch(`/api/ai-video/projects/${projectId}/analyze`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ footageId: f.id, frames, timesMs }) });
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
        setError("");
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "AI chưa xem được hình."))
      .finally(() => {
        running.current = false;
        setBusyId(null);
        doneRef.current();
      });
  }, [files, projectId]);
  return { busyId, error };
}
