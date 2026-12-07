"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

import { readSmall } from "@/components/ai-video/av-pixels";
import { fmtClock } from "@/lib/ai-video/timeline";
import type { AvDetail } from "@/lib/ai-video/types";

// =====================================================================
// MẢNH "ĐANG DỰNG TRỰC TIẾP" dùng trong phòng dựng khi chưa có kịch bản:
// khung nguồn chạy footage THẬT, đo dạng sóng / màu từ khung hình thật, nhật ký từng AI theo giai đoạn máy chủ báo.
// =====================================================================

type Files = AvDetail["footage"];
export type Agent = "ear" | "eye" | "plan" | "lumio";
export const AG: Record<Agent, [string, string]> = { ear: ["Tai nghe", "#38bdf8"], eye: ["Mắt xem", "#a3e635"], plan: ["Đạo diễn", "#c084fc"], lumio: ["Lumio AI", "#4f8cff"] };
export type Line = { id: number; at: string; agent: Agent; text: string };

/** Việc đạo diễn đang làm — chỉ mô tả việc, không bịa kết quả */
const PLAN_LINES = ["đọc lại toàn bộ lời nói + mốc từng chữ", "đánh dấu khoảng im lặng, “ờ / à”, chỗ nói vấp", "đọc yêu cầu của anh/chị + bộ não của khách", "chọn câu / cảnh mạnh nhất làm mở đầu", "chia cảnh theo từng ý", "chọn khúc hình đẹp, ổn định cho từng cảnh", "đặt chữ nhấn cho ý chính, con số, ưu đãi", "chọn kiểu chuyển cảnh theo nhịp", "chọn nhạc nền hợp không khí", "đặt hiệu ứng âm thanh, sticker, hạt hiệu ứng", "chọn tông màu, độ nét đồng bộ", "soạn màn kêu gọi cuối video", "tự kiểm tra kịch bản trước khi giao"];

const clock = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;
};

/** Nhật ký các AI khi đang dựng (mỗi ~1 giây 1 dòng). */
export function useAgentLog(files: Files, cur: number, active: boolean, planning: boolean, videoRef: RefObject<HTMLVideoElement | null>): Line[] {
  const [lines, setLines] = useState<Line[]>([]);
  const seq = useRef(0);
  const planIdx = useRef(0);
  const planFrom = useRef(0);
  useEffect(() => {
    if (!active) return;
    if (planning && !planFrom.current) planFrom.current = Date.now();
    const t = window.setInterval(
      () => {
        const f = files[cur % Math.max(1, files.length)];
        if (!f) return;
        let line: Omit<Line, "id" | "at">;
        if (planning && planIdx.current >= PLAN_LINES.length) {
          // đã điểm qua hết các việc -> KHÔNG lặp lại; chỉ cập nhật 1 dòng "đang viết" kèm thời gian thật
          const sec = Math.round((Date.now() - planFrom.current) / 1000);
          const text = `đang viết kế hoạch dựng chi tiết… đã ${fmtClock(sec * 1000)} (video dài / nhiều yêu cầu có thể mất 2–3 phút)`;
          setLines((ls) => {
            const last = ls[ls.length - 1];
            if (last && last.agent === "plan" && last.text.startsWith("đang viết kế hoạch")) return [...ls.slice(0, -1), { ...last, text }];
            seq.current += 1;
            return [...ls.slice(-80), { id: seq.current, at: clock(), agent: "plan", text }];
          });
          return;
        }
        if (planning) line = { agent: "plan", text: PLAN_LINES[planIdx.current++] };
        else if (f.mime.startsWith("image/")) line = { agent: "eye", text: `xem ảnh ${f.fileName} · ${f.width}×${f.height}` };
        else {
          const v = videoRef.current;
          const at = v && Number.isFinite(v.currentTime) ? v.currentTime * 1000 : 0;
          line = seq.current % 2 === 0 || f.width === 0 ? { agent: "ear", text: `${f.sttStatus === "done" ? "đã nghe xong" : "đang nghe"} ${f.fileName} @ ${fmtClock(at)}` } : { agent: "eye", text: `quét khung hình ${f.fileName} @ ${fmtClock(at)}` };
        }
        seq.current += 1;
        const next: Line = { id: seq.current, at: clock(), ...line };
        setLines((ls) => [...ls.slice(-80), next]);
      },
      planning ? 1600 : 1000,
    );
    return () => window.clearInterval(t);
  }, [files, cur, active, planning, videoRef]);
  return lines;
}

/** Khung nguồn: chạy footage thật (video tắt tiếng / ảnh), có vệt quét + con trỏ AI khi đang dựng. */
export function LiveMonitor({ file, scanning, agent, videoRef, imgRef, aspect = "9:16" }: { file: Files[number] | undefined; scanning: boolean; agent: Agent; videoRef: RefObject<HTMLVideoElement | null>; imgRef: RefObject<HTMLImageElement | null>; aspect?: "9:16" | "16:9" | "1:1" }) {
  const vertical = aspect === "9:16";
  return (
    <div className={`relative overflow-hidden rounded-[14px] bg-black shadow-[0_0_0_1px_#2a3040,0_20px_60px_rgba(0,0,0,.6)] ${vertical ? "h-full max-h-full" : "w-full"}`} style={{ aspectRatio: aspect === "16:9" ? "16 / 9" : aspect === "1:1" ? "1 / 1" : "9 / 16" }}>
      {file?.url && file.mime.startsWith("image/") ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img ref={imgRef as RefObject<HTMLImageElement>} key={file.id} src={file.url} alt={file.fileName} crossOrigin="anonymous" className="h-full w-full object-cover" />
      ) : file?.url && file.width > 0 ? (
        <video ref={videoRef as RefObject<HTMLVideoElement>} key={file.id} src={file.url} crossOrigin="anonymous" muted autoPlay loop playsInline className="h-full w-full object-cover" />
      ) : file ? (
        <span className="grid h-full place-items-center text-[34px]">🎙</span>
      ) : (
        <span className="grid h-full place-items-center px-6 text-center text-[13px] leading-5 text-[#8a93a6]">Thả clip / ảnh vào cột Footage bên trái — footage sẽ chạy ở đây</span>
      )}
      {scanning ? (
        <>
          <span className="pointer-events-none absolute inset-x-0 h-1/3 animate-[avscan_2.4s_linear_infinite] bg-gradient-to-b from-transparent via-[#4f8cff]/25 to-transparent" />
          <Cursor agent={agent} />
        </>
      ) : null}
      {file ? <span className="absolute left-2 top-2 max-w-[80%] truncate rounded bg-black/55 px-1.5 text-[10.5px] text-white/85">{file.fileName}</span> : null}
    </div>
  );
}

/**
 * BẢNG ĐO HÌNH đo từ khung hình đang chạy (getSource trả video / ảnh / canvas đang hiện):
 * dạng sóng (độ sáng), vectorscope (màu), và khi full: parade (R·G·B riêng) + histogram.
 */
export function Scopes({ getSource, onTick, full = false }: { getSource: () => CanvasImageSource | null; onTick?: () => void; full?: boolean }) {
  const wfRef = useRef<HTMLCanvasElement | null>(null);
  const vsRef = useRef<HTMLCanvasElement | null>(null);
  const prRef = useRef<HTMLCanvasElement | null>(null);
  const hiRef = useRef<HTMLCanvasElement | null>(null);
  const [peak, setPeak] = useState<number | null>(null);
  useEffect(() => {
    let raf = 0;
    let last = 0;
    let lastPeak = -1;
    const loop = (ts: number) => {
      raf = requestAnimationFrame(loop);
      if (ts - last < 90) return;
      last = ts;
      const wf = wfRef.current?.getContext("2d");
      const vs = vsRef.current?.getContext("2d");
      const pr = prRef.current?.getContext("2d") ?? null;
      const hi = hiRef.current?.getContext("2d") ?? null;
      const src = getSource();
      if (!wf || !vs) return;
      onTick?.();
      wf.fillStyle = "rgba(14,17,23,0.55)";
      wf.fillRect(0, 0, 240, 90);
      vs.fillStyle = "rgba(14,17,23,0.45)";
      vs.fillRect(0, 0, 100, 100);
      vs.strokeStyle = "#262c3b";
      vs.beginPath();
      vs.arc(50, 50, 46, 0, Math.PI * 2);
      vs.stroke();
      // đường tông da (skin tone line) ~123°
      vs.strokeStyle = "rgba(251,191,36,0.35)";
      vs.beginPath();
      vs.moveTo(50, 50);
      vs.lineTo(50 + Math.cos((123 * Math.PI) / 180) * -46, 50 - Math.sin((123 * Math.PI) / 180) * 46);
      vs.stroke();
      if (pr) {
        pr.fillStyle = "rgba(14,17,23,0.55)";
        pr.fillRect(0, 0, 240, 90);
      }
      if (!src) return;
      // thu nhỏ trên GPU rồi mới đọc (đọc thẳng video gốc 4K mỗi lần rất nặng -> lag)
      const data = readSmall(48, 64, (c) => c.drawImage(src, 0, 0, 48, 64));
      if (!data) return;
      const hist = [new Array(64).fill(0), new Array(64).fill(0), new Array(64).fill(0)];
      let maxY = 0;
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const y = 0.299 * r + 0.587 * g + 0.114 * b;
        if (y > maxY) maxY = y;
        const col = (i / 4) % 48;
        wf.fillStyle = "rgba(74,222,128,0.35)";
        wf.fillRect(col * 5, 88 - (y / 255) * 84, 3, 2);
        const u = -0.169 * r - 0.331 * g + 0.5 * b;
        const vv = 0.5 * r - 0.419 * g - 0.081 * b;
        vs.fillStyle = `rgba(${r},${g},${b},0.75)`;
        vs.fillRect(50 + (u / 128) * 44, 50 - (vv / 128) * 44, 1.6, 1.6);
        if (pr) {
          // parade: 3 cột R · G · B, mỗi cột rộng 80px
          const x = (col / 48) * 74;
          pr.fillStyle = "rgba(248,113,113,0.4)";
          pr.fillRect(3 + x, 88 - (r / 255) * 84, 1.6, 1.6);
          pr.fillStyle = "rgba(74,222,128,0.4)";
          pr.fillRect(83 + x, 88 - (g / 255) * 84, 1.6, 1.6);
          pr.fillStyle = "rgba(96,165,250,0.45)";
          pr.fillRect(163 + x, 88 - (b / 255) * 84, 1.6, 1.6);
        }
        hist[0][r >> 2]++;
        hist[1][g >> 2]++;
        hist[2][b >> 2]++;
      }
      if (hi) {
        hi.clearRect(0, 0, 240, 90);
        hi.fillStyle = "#0e1117";
        hi.fillRect(0, 0, 240, 90);
        const mx = Math.max(1, ...hist[0], ...hist[1], ...hist[2]);
        hi.globalCompositeOperation = "lighter";
        (["rgba(248,113,113,0.55)", "rgba(74,222,128,0.55)", "rgba(96,165,250,0.6)"] as const).forEach((c, ch) => {
          hi.fillStyle = c;
          hist[ch].forEach((n, k) => {
            const hgt = (n / mx) * 84;
            hi.fillRect(k * 3.75, 88 - hgt, 3.4, hgt);
          });
        });
        hi.globalCompositeOperation = "source-over";
      }
      // mức sáng cao nhất (IRE) — báo khi đổi rõ
      const ire = Math.round((maxY / 255) * 100);
      if (Math.abs(ire - lastPeak) >= 3) {
        lastPeak = ire;
        setPeak(ire);
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [getSource, onTick]);
  const pane = "overflow-hidden rounded-lg border border-white/10 bg-[#0d1117]";
  const ph = "flex items-center justify-between border-b border-white/10 px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wide text-white/50";
  return (
    <>
      <div className={pane}>
        <div className={ph}>
          Dạng sóng {peak !== null ? <span className={`font-mono normal-case ${peak > 100 ? "text-[#f87171]" : "text-white/60"}`}>đỉnh {peak} IRE{peak > 100 ? " · cháy sáng" : ""}</span> : null}
        </div>
        <canvas ref={wfRef} width={240} height={90} className="h-[80px] w-full" />
      </div>
      <div className={full ? "grid grid-cols-2 gap-2" : ""}>
        <div className={pane}>
          <div className={ph}>Vectorscope</div>
          <div className="grid place-items-center p-1.5">
            <canvas ref={vsRef} width={100} height={100} className="h-[90px] w-[90px]" />
          </div>
        </div>
        {full ? (
          <div className={pane}>
            <div className={ph}>Histogram</div>
            <canvas ref={hiRef} width={240} height={90} className="mt-1.5 h-[90px] w-full" />
          </div>
        ) : null}
      </div>
      {full ? (
        <div className={pane}>
          <div className={ph}>Parade · R G B</div>
          <canvas ref={prRef} width={240} height={90} className="h-[80px] w-full" />
        </div>
      ) : null}
    </>
  );
}

function Cursor({ agent }: { agent: Agent }) {
  const [t, setT] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setT((x) => x + 1), 900);
    return () => window.clearInterval(id);
  }, []);
  const pts = [
    [30, 30],
    [68, 40],
    [55, 70],
    [25, 58],
  ];
  const [x, y] = pts[t % pts.length];
  return (
    <span className="pointer-events-none absolute z-10 transition-[left,top] duration-700 ease-out" style={{ left: `${x}%`, top: `${y}%` }}>
      <svg width="15" height="15" viewBox="0 0 24 24" fill={AG[agent][1]} className="drop-shadow">
        <path d="M3 2l7 19 2.5-8.5L21 10z" />
      </svg>
      <span className="ml-3 rounded px-1.5 font-mono text-[10px] font-bold text-[#0b0f14]" style={{ background: AG[agent][1] }}>
        {AG[agent][0]}
      </span>
    </span>
  );
}
