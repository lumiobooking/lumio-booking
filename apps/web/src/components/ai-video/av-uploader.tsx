"use client";

import { useRef, useState } from "react";

import { api, btnSm, fmtBytes, Notice } from "@/components/ai-video/av-shared";
import { probeImage, probeVideo, uploadFile } from "@/components/ai-video/av-upload";
import { fmtClock } from "@/lib/ai-video/timeline";
import type { AvDetail, UploadTicketDto } from "@/lib/ai-video/types";

/** Ảnh lớn -> JPEG cạnh dài tối đa 2160px (giữ nguyên ảnh nhỏ / lỗi đọc thì gửi ảnh gốc). */
async function shrinkImage(file: File): Promise<File> {
  if (file.size < 1.5 * 1024 * 1024 || typeof createImageBitmap === "undefined") return file;
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 2160 / Math.max(bmp.width, bmp.height));
    if (k >= 1 && file.size < 4 * 1024 * 1024) return file;
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    c.getContext("2d")?.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.9));
    return blob ? new File([blob], file.name.replace(/\.[a-z0-9]+$/i, "") + ".jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}

type Job = { name: string; loaded: number; total: number; error: string; done: boolean };

/**
 * TẢI FOOTAGE: kéo thả nhiều file, có % từng file, rớt mạng tự tải tiếp.
 * File đang tải dở mà tải lại trang: chọn lại đúng file đó -> tải tiếp từ chỗ cũ.
 */
export function AvUploader({ projectId, footage, maxMb, editable, onChanged }: { projectId: string; footage: AvDetail["footage"]; maxMb: number; editable: boolean; onChanged: () => void }) {
  const [jobs, setJobs] = useState<Record<string, Job>>({});
  const [over, setOver] = useState(false);
  const [error, setError] = useState("");
  const aborts = useRef(new Map<string, AbortController>());
  const input = useRef<HTMLInputElement | null>(null);

  const patch = (key: string, p: Partial<Job>) => setJobs((j) => (j[key] ? { ...j, [key]: { ...j[key], ...p } } : j));

  async function one(file: File) {
    const key = `${file.name}:${file.size}`;
    if (aborts.current.has(key)) return;
    setJobs((j) => ({ ...j, [key]: { name: file.name, loaded: 0, total: file.size, error: "", done: false } }));
    const ctrl = new AbortController();
    aborts.current.set(key, ctrl);
    try {
      const meta = file.type.startsWith("image/") ? await probeImage(file) : await probeVideo(file);
      if (!meta.durationMs) throw new Error("Chrome trên máy này không đọc được file (thường là video HEVC của iPhone). Trên iPhone: Cài đặt → Camera → Định dạng → “Tương thích nhất”, hoặc đổi file sang MP4 (H.264) rồi tải lại.");
      let footageId = "";
      const getTicket = async (): Promise<UploadTicketDto> => {
        const r = await api<{ footageId: string; ticket: UploadTicketDto }>(`/api/ai-video/projects/${projectId}/upload`, { method: "POST", body: { kind: "footage", fileName: file.name, size: file.size } });
        if (!r.ok) throw new Error(r.error);
        footageId = r.data.footageId;
        return r.data.ticket;
      };
      await uploadFile({ file, getTicket, signal: ctrl.signal, onProgress: (loaded, total) => patch(key, { loaded, total }) });
      const done = await api(`/api/ai-video/projects/${projectId}/upload`, { method: "PUT", body: { kind: "footage", footageId, durationMs: meta.durationMs, width: meta.width, height: meta.height } });
      if (!done.ok) throw new Error(done.error);
      patch(key, { done: true, loaded: file.size });
      onChanged();
    } catch (e) {
      const aborted = e instanceof DOMException && e.name === "AbortError";
      patch(key, { error: aborted ? "Đã dừng — chọn lại file này để tải tiếp." : e instanceof Error ? e.message : "Tải lên lỗi." });
    } finally {
      aborts.current.delete(key);
    }
  }

  function add(list: FileList | null) {
    setError("");
    const files = Array.from(list ?? []);
    const bad = files.find((f) => !/\.(mp4|mov|m4v|webm|jpe?g|png|webp)$/i.test(f.name));
    if (bad) return setError(`“${bad.name}” không phải clip MP4 / MOV / M4V / WEBM hay ảnh JPG / PNG / WEBP.`);
    const big = files.find((f) => f.size > maxMb * 1024 * 1024);
    if (big) return setError(`“${big.name}” nặng ${fmtBytes(big.size)} — tối đa ${maxMb} MB.`);
    const room = 20 - footage.filter((f) => f.status !== "deleted").length;
    if (files.length > room) setError(`Mỗi video tối đa 20 file — chỉ tải ${Math.max(0, room)} file đầu.`);
    // ảnh điện thoại thường rất nặng: thu về cạnh dài 2160px trước khi tải (đủ nét cho video 1080×1920, tải nhanh hơn nhiều)
    // HÀNG ĐỢI: tải tối đa 3 file cùng lúc (trước đây cả 20 file cùng lúc -> nghẽn mạng điện thoại, dễ đứt giữa chừng)
    const queue = files.slice(0, Math.max(0, room));
    const worker = async () => {
      for (let f = queue.shift(); f; f = queue.shift()) await (f.type.startsWith("image/") ? shrinkImage(f).then(one) : one(f)).catch(() => undefined);
    };
    for (let i = 0; i < Math.min(3, queue.length); i++) void worker();
  }

  async function remove(footageId: string) {
    if (!confirm("Xoá footage này khỏi video?")) return;
    const r = await api(`/api/ai-video/projects/${projectId}/upload?footageId=${footageId}`, { method: "DELETE" });
    if (!r.ok) return setError(r.error);
    onChanged();
  }

  const active = Object.entries(jobs).filter(([, j]) => !j.done);
  const activeNames = new Set(active.map(([, j]) => j.name));

  return (
    <div className="grid gap-2.5">
      {editable ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            add(e.dataTransfer.files);
          }}
          onClick={() => input.current?.click()}
          className={`cursor-pointer rounded-xl border-2 border-dashed px-4 py-6 text-center transition ${over ? "border-[#1e77d8] bg-[#dbeafe]" : "border-[#b2ddff] bg-[#eff6ff]"}`}
        >
          <b className="block text-[15px] font-semibold text-[#175cd3]">Kéo thả clip / cả bộ ảnh vào đây, hoặc bấm để chọn</b>
          <span className="mt-1 block text-[12.5px] text-[#475467]">Clip MP4 / MOV hoặc ảnh JPG / PNG · tối đa {maxMb} MB mỗi file · rớt mạng vẫn tải tiếp được</span>
          <input
            ref={input}
            type="file"
            accept="video/mp4,video/quicktime,video/webm,image/jpeg,image/png,image/webp,.mp4,.mov,.m4v,.webm,.jpg,.jpeg,.png,.webp"
            multiple
            className="hidden"
            onChange={(e) => {
              add(e.target.files);
              e.target.value = "";
            }}
          />
        </div>
      ) : null}
      {error ? <Notice kind="err">{error}</Notice> : null}

      {active.map(([key, j]) => {
        const pct = j.total ? Math.round((j.loaded / j.total) * 100) : 0;
        return (
          <div key={key} className="rounded-[10px] border border-[#eaecf0] bg-white px-3 py-2.5">
            <div className="flex items-center gap-2 text-[13.5px]">
              <b className="min-w-0 flex-1 truncate font-medium text-[#101828]">{j.name}</b>
              <span className="tabular-nums text-[#667085]">
                {fmtBytes(j.loaded)} / {fmtBytes(j.total)} · {pct}%
              </span>
              {!j.error ? (
                <button type="button" className={btnSm} onClick={() => aborts.current.get(key)?.abort()}>
                  Dừng
                </button>
              ) : null}
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#f2f4f7]">
              <div className={`h-full rounded-full ${j.error ? "bg-[#f04438]" : "bg-[#1e77d8]"}`} style={{ width: `${pct}%` }} />
            </div>
            {j.error ? <p className="mt-1.5 text-[12.5px] leading-[18px] text-[#b42318]">{j.error}</p> : null}
          </div>
        );
      })}

      {footage
        .filter((f) => !(f.status === "uploading" && activeNames.has(f.fileName)))
        .map((f) => (
          <div key={f.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[10px] border border-[#eaecf0] bg-white px-3 py-2.5 text-[13.5px]">
            <b className="min-w-0 flex-1 truncate font-medium text-[#101828]">{f.fileName}</b>
            <span className="tabular-nums text-[#667085]">
              {fmtBytes(f.sizeBytes)}
              {f.durationMs ? ` · ${fmtClock(f.durationMs)}` : ""}
              {f.width ? ` · ${f.width}×${f.height}` : ""}
            </span>
            {f.status === "ready" ? (
              <span className="rounded-full bg-[#ecfdf3] px-2 text-[12px] font-semibold leading-[22px] text-[#067647]">✓ Đã tải</span>
            ) : (
              <span className="rounded-full bg-[#fffaeb] px-2 text-[12px] font-semibold leading-[22px] text-[#b54708]">Tải dở — chọn lại file này để tải tiếp</span>
            )}
            {editable ? (
              <button type="button" className="text-[12.5px] font-semibold text-[#b42318]" onClick={() => void remove(f.id)}>
                Xoá
              </button>
            ) : null}
          </div>
        ))}
    </div>
  );
}
