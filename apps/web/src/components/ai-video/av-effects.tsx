"use client";

import { useState } from "react";

import type { ScriptTweak } from "@/lib/ai-video/materialize";
import { PARTICLE_KINDS_VI, STICKER_ANIMS_VI, type EditScript } from "@/lib/ai-video/script";
import { buildOverlaySpans, fmtClock, type Timeline } from "@/lib/ai-video/timeline";

// =====================================================================
// BẢNG "HIỆU ỨNG": làm đẹp hình & tiếng · nhịp nhạc · sticker · hạt hiệu ứng.
// Thêm mới bằng chat (AI chọn chỗ hợp), xoá / bật tắt tay ngay tại đây.
// =====================================================================

const ASK = ["Thêm icon minh hoạ cho các ý chính", "Thêm sticker emoji hợp nội dung", "Cho ảnh sản phẩm bay vào khung", "Thêm hạt lấp lánh ở cảnh đẹp nhất", "Chữ mở đầu nằm sau người", "Thêm pháo giấy ở đoạn ưu đãi"];

export function EffectsPanel({
  script,
  tl,
  names,
  hasMusic,
  editable,
  busy,
  onApply,
  onBeats,
  onChat,
}: {
  script: EditScript;
  tl: Timeline;
  names: Record<string, string>;
  hasMusic: boolean;
  editable: boolean;
  busy: boolean;
  onApply: (t: ScriptTweak, note: string) => void;
  onBeats: () => void;
  onChat: (message: string) => void;
}) {
  const e0 = { sharpen: script.enhance?.sharpen ?? 0, denoise: script.enhance?.denoise ?? 0, stabilize: Boolean(script.enhance?.stabilize), voice: Boolean(script.enhance?.voice), strong: Boolean(script.enhance?.strong) };
  const [e, setE] = useState(e0);
  const stickers = buildOverlaySpans(script.stickers ?? [], tl);
  const particles = buildOverlaySpans(script.particles ?? [], tl);
  const off = !editable || busy;
  const h = "text-[11.5px] font-bold uppercase tracking-[0.06em] text-[#9aa3b5]";
  const box = "grid gap-2.5 rounded-xl border border-[#232836] bg-[#12151c] p-3";
  const row = "flex items-center justify-between gap-2 text-[12.5px] text-[#cfd5e1]";
  const btn = "rounded-lg border border-[#2d3344] px-2.5 py-1 text-[12px] font-semibold text-[#e7eaf0] hover:border-[#4f8cff] disabled:opacity-40";
  const changed = JSON.stringify(e) !== JSON.stringify(e0);

  return (
    <div className="grid content-start gap-3 overflow-y-auto p-3">
      <div className={box}>
        <b className={h}>Làm đẹp hình & tiếng</b>
        <label className={row}>
          Làm nét
          <input type="range" min={0} max={1} step={0.05} value={e.sharpen} disabled={off} onChange={(x) => setE({ ...e, sharpen: Number(x.target.value) })} className="w-36 accent-[#4f8cff]" />
          <span className="w-9 text-right tabular-nums">{Math.round(e.sharpen * 100)}%</span>
        </label>
        <label className={row}>
          Khử nhiễu hạt
          <input type="range" min={0} max={1} step={0.05} value={e.denoise} disabled={off} onChange={(x) => setE({ ...e, denoise: Number(x.target.value) })} className="w-36 accent-[#4f8cff]" />
          <span className="w-9 text-right tabular-nums">{Math.round(e.denoise * 100)}%</span>
        </label>
        <label className="flex items-center gap-2 text-[12.5px] text-[#cfd5e1]">
          <input type="checkbox" checked={e.stabilize} disabled={off} onChange={(x) => setE({ ...e, stabilize: x.target.checked })} className="accent-[#4f8cff]" />
          Chống rung (clip quay cầm tay) — hình phóng thêm 8%
        </label>
        <label className="flex items-center gap-2 pl-5 text-[12.5px] text-[#cfd5e1]">
          <input type="checkbox" checked={e.strong} disabled={off || !e.stabilize} onChange={(x) => setE({ ...e, strong: x.target.checked })} className="accent-[#4f8cff]" />
          Chống rung MẠNH (bù cả xoay / nghiêng — hình phóng 15%)
        </label>
        <label className="flex items-center gap-2 text-[12.5px] text-[#cfd5e1]">
          <input type="checkbox" checked={e.voice} disabled={off} onChange={(x) => setE({ ...e, voice: x.target.checked })} className="accent-[#4f8cff]" />
          Làm trong giọng nói (lọc ù, giọng rõ — nghe được ngay khi xem thử và trong file MP4)
        </label>
        <button type="button" disabled={off || !changed} onClick={() => {
            const { strong, ...rest } = e;
            onApply({ enhance: e.sharpen || e.denoise || e.stabilize || e.voice ? { ...rest, ...(strong && e.stabilize ? { strong: true } : {}) } : null }, "Làm đẹp hình & tiếng");
          }} className="h-8 rounded-lg bg-gradient-to-br from-[#4f8cff] to-[#7c5cff] text-[12.5px] font-semibold text-white disabled:opacity-40">
          Áp dụng
        </button>
      </div>

      <div className={box}>
        <b className={h}>Nhịp nhạc</b>
        {hasMusic ? (
          <>
            <p className="text-[12px] leading-[17px] text-[#8a93a6]">
              {script.audio.beats?.length ? `Đã đo ${script.audio.beats.length} phách.` : "Chưa đo nhịp bài nhạc."} {script.meta.montage ? "Video ghép cảnh: mỗi lần đổi hình sẽ rơi đúng phách." : "Video người nói: giữ nguyên chỗ cắt theo lời, chỉ cho hình đập theo nhạc."}
            </p>
            <button type="button" disabled={off} onClick={onBeats} className={btn}>
              🎵 Đo nhịp {script.meta.montage ? "& cắt cảnh theo nhạc" : "bài nhạc"}
            </button>
            <label className="flex items-center gap-2 text-[12.5px] text-[#cfd5e1]">
              <input type="checkbox" checked={Boolean(script.audio.beatPulse)} disabled={off || !script.audio.beats?.length} onChange={(x) => onApply({ beatPulse: x.target.checked }, x.target.checked ? "Bật hình đập theo nhịp nhạc" : "Tắt hình đập theo nhịp nhạc")} className="accent-[#4f8cff]" />
              Hình “đập” nhẹ theo từng phách
            </label>
          </>
        ) : (
          <p className="text-[12px] text-[#8a93a6]">Chưa có nhạc nền — chọn nhạc ở thanh trái (Nhạc) trước.</p>
        )}
      </div>

      <div className={box}>
        <b className={h}>Sticker & ảnh bay vào ({stickers.length})</b>
        {stickers.map((s) => (
          <div key={s.id} className="flex items-center gap-2 text-[12.5px] text-[#cfd5e1]">
            <span className="grid h-7 w-7 place-items-center rounded-md bg-[#1d2230] text-[15px]">{s.kind === "emoji" ? s.value : s.kind === "icon" ? "◎" : "🖼"}</span>
            <span className="min-w-0 flex-1 truncate">
              {s.kind === "photo" ? (names[s.value] ?? "Ảnh") : s.kind === "icon" ? `Icon ${s.value}${s.label ? ` “${s.label}”` : ""}` : "Emoji"} · {STICKER_ANIMS_VI[s.anim]} · <span className="font-mono">{fmtClock(s.outStartMs)}</span>
            </span>
            <button type="button" disabled={off} onClick={() => onApply({ stickers: (script.stickers ?? []).filter((x) => x.id !== s.id) }, "Xoá sticker")} className="text-[12px] font-semibold text-[#ff8a8a] disabled:opacity-40">
              Xoá
            </button>
          </div>
        ))}
        <b className={`${h} mt-1`}>Hạt hiệu ứng ({particles.length})</b>
        {particles.map((pt) => (
          <div key={pt.id} className="flex items-center gap-2 text-[12.5px] text-[#cfd5e1]">
            <span className="min-w-0 flex-1 truncate">
              {PARTICLE_KINDS_VI[pt.kind]} · <span className="font-mono">{fmtClock(pt.outStartMs)}–{fmtClock(pt.outEndMs)}</span>
            </span>
            <button type="button" disabled={off} onClick={() => onApply({ particles: (script.particles ?? []).filter((x) => x.id !== pt.id) }, "Xoá hạt hiệu ứng")} className="text-[12px] font-semibold text-[#ff8a8a] disabled:opacity-40">
              Xoá
            </button>
          </div>
        ))}
        <span className="text-[11.5px] text-[#646d80]">Thêm nhanh (AI chọn chỗ hợp nhất):</span>
        <div className="flex flex-wrap gap-1.5">
          {ASK.map((a) => (
            <button key={a} type="button" disabled={off} onClick={() => onChat(a)} className={btn}>
              ＋ {a}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
