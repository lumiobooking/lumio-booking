"use client";

import { useState } from "react";

import type { ScriptTweak } from "@/lib/ai-video/materialize";
import type { EditScript } from "@/lib/ai-video/script";
import { musicVolumeAt, segmentAt, type Timeline } from "@/lib/ai-video/timeline";

// =====================================================================
// BÀN TRỘN ÂM THANH (kiểu Fairlight): mỗi kênh 1 cần gạt + cột đo theo thời gian thực của bản dựng.
// Kéo cần gạt rồi thả = lưu phiên bản mới (giọng / nhạc / SFX). Cột đo tính theo kịch bản ở khung đang xem
// (có lời nói chưa, nhạc đang nhỏ lại bao nhiêu, SFX vừa nổ) — để thấy giọng có bị nhạc lấn không.
// =====================================================================

const db = (v: number) => (v > 0.0005 ? 20 * Math.log10(v) : -Infinity);
const fmtDb = (v: number) => (v > 0.0005 ? `${db(v).toFixed(1)}` : "−∞");
const noise = (f: number, s: number) => {
  const x = Math.sin(f * 12.9898 + s * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

type Ch = { key: "voice" | "music" | "sfx" | "master"; name: string; color: string; level: number; gain: number; max: number; editable: boolean; note: string };

/** cột đo dọc: xanh -> vàng (-6 dB) -> đỏ (-1 dB) + vạch đỉnh giữ lại */
function Meter({ level, peak }: { level: number; peak: number }) {
  const pos = (v: number) => Math.max(0, Math.min(1, (db(v) + 48) / 48));
  return (
    <div className="relative h-full w-2.5 overflow-hidden rounded-sm bg-[#0b0d12]">
      <div className="absolute inset-x-0 bottom-0 transition-[height] duration-75" style={{ height: `${pos(level) * 100}%`, background: "linear-gradient(to top, #22c55e 0%, #22c55e 72%, #eab308 86%, #ef4444 97%)" }} />
      <div className="absolute inset-x-0 h-0.5 bg-white/80" style={{ bottom: `${pos(peak) * 100}%` }} />
    </div>
  );
}

function Fader({ value, max, color, disabled, onCommit }: { value: number; max: number; color: string; disabled: boolean; onCommit: (v: number) => void }) {
  // giá trị đổi từ ngoài (phiên bản mới) -> component được tạo lại nhờ key, không cần đồng bộ bằng effect
  const [v, setV] = useState(value);
  const [drag, setDrag] = useState(false);
  const set = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setV(Math.round(Math.max(0, Math.min(1, 1 - (e.clientY - r.top) / r.height)) * max * 100) / 100);
  };
  return (
    <div
      className={`relative h-full w-7 touch-none rounded-md bg-[#0b0d12] ${disabled ? "opacity-50" : "cursor-ns-resize"}`}
      onPointerDown={(e) => {
        if (disabled) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        setDrag(true);
        set(e);
      }}
      onPointerMove={(e) => drag && set(e)}
      onPointerUp={() => {
        if (!drag) return;
        setDrag(false);
        if (Math.abs(v - value) > 0.009) onCommit(v);
      }}
      role="slider"
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={v}
      title={disabled ? "Chỉ xem" : "Kéo lên / xuống rồi thả để lưu"}
    >
      <span className="absolute inset-y-2 left-1/2 w-0.5 -translate-x-1/2 bg-[#232836]" />
      <span className="absolute left-1/2 h-4 w-6 -translate-x-1/2 translate-y-1/2 rounded-sm border border-black/50 shadow" style={{ bottom: `${(v / max) * 100}%`, background: `linear-gradient(${color}, #9aa3b5)` }} />
      {drag ? <span className="absolute -top-5 left-1/2 -translate-x-1/2 rounded bg-black/80 px-1 font-mono text-[10px] text-white">{Math.round(v * 100)}%</span> : null}
    </div>
  );
}

export function AvMixer({ script, tl, frame, editable, onApply }: { script: EditScript; tl: Timeline; frame: number; editable: boolean; onApply: (t: ScriptTweak, note: string) => void }) {
  const m = script.audio.music;
  const voiceGain = script.audio.voiceVolume;
  const sfxGain = script.audio.sfx.length ? script.audio.sfx.reduce((n, x) => n + x.volume, 0) / script.audio.sfx.length : 0;
  /** mức từng kênh tại 1 khung (hàm thuần -> tính được cả vạch đỉnh của ~1 giây trước mà không cần state) */
  const levelsAt = (f: number) => {
    const ms = (f * 1000) / tl.fps;
    const seg = segmentAt(tl, f);
    const local = seg ? seg.inMs + (ms - seg.outStartMs) : 0;
    const talking = !script.meta.montage && seg ? script.captions.words.some((w) => w.sourceId === seg.sourceId && local >= w.startMs - 60 && local <= w.endMs + 60) : false;
    const voice = seg ? (talking ? 0.55 + noise(f, 1) * 0.3 : 0.04 + noise(f, 2) * 0.03) * voiceGain : 0;
    const music = m ? musicVolumeAt(f, tl, m) * (0.62 + noise(f, 3) * 0.25) : 0;
    const hit = script.audio.sfx.find((x) => ms >= x.atMs && ms < x.atMs + 450);
    const sfx = hit ? hit.volume * (1 - (ms - hit.atMs) / 450) * 0.9 : 0;
    return { talking, voice, music, sfx, master: Math.min(1.2, Math.sqrt(voice * voice + music * music + sfx * sfx)) };
  };
  const { talking, voice, music, sfx, master } = levelsAt(frame);
  const peaks: Record<string, { v: number }> = { voice: { v: 0 }, music: { v: 0 }, sfx: { v: 0 }, master: { v: 0 } };
  for (let f = Math.max(0, frame - tl.fps); f <= frame; f += 3) {
    const l = levelsAt(f);
    peaks.voice.v = Math.max(peaks.voice.v, l.voice);
    peaks.music.v = Math.max(peaks.music.v, l.music);
    peaks.sfx.v = Math.max(peaks.sfx.v, l.sfx);
    peaks.master.v = Math.max(peaks.master.v, l.master);
  }

  const chs: Ch[] = [
    { key: "voice", name: script.meta.montage ? "Giọng (tắt)" : "Giọng · VO", color: "#22c55e", level: voice, gain: voiceGain, max: 2, editable: editable && !script.meta.montage, note: talking ? "đang nói" : "lặng" },
    { key: "music", name: "Nhạc", color: "#a855f7", level: music, gain: m?.volume ?? 0, max: 1, editable: editable && Boolean(m), note: m ? `nhỏ lại ${Math.round((m.duckVolume ?? 0) * 100)}% khi có lời` : "chưa có nhạc" },
    { key: "sfx", name: "Hiệu ứng", color: "#f97316", level: sfx, gain: sfxGain, max: 1, editable: editable && script.audio.sfx.length > 0, note: `${script.audio.sfx.length} tiếng` },
    { key: "master", name: "Tổng", color: "#e7eaf0", level: master, gain: 1, max: 1, editable: false, note: master > 1 ? "quá to" : "" },
  ];
  const commit = (k: Ch["key"], v: number) => {
    if (k === "voice") onApply({ voiceVolume: v }, `Bàn trộn: giọng ${Math.round(v * 100)}%`);
    if (k === "music" && m) onApply({ music: { ...m, volume: v, duckVolume: Math.min(m.duckVolume, v) } }, `Bàn trộn: nhạc ${Math.round(v * 100)}%`);
    if (k === "sfx" && sfxGain > 0) onApply({ sfx: script.audio.sfx.map((x) => ({ ...x, volume: Math.max(0, Math.min(1, Math.round((x.volume * v) / sfxGain * 100) / 100)) })) }, `Bàn trộn: hiệu ứng âm thanh ${Math.round(v * 100)}%`);
  };
  const voiceOver = talking && music > voice * 0.7;
  const enh = script.enhance;

  return (
    <div className="grid gap-2 rounded-xl border border-[#232836] bg-[#12151c] p-2.5">
      <div className="flex items-center justify-between text-[10.5px] font-bold uppercase tracking-[0.06em] text-[#7f889b]">
        Bàn trộn âm thanh
        <span className={`font-mono normal-case tracking-normal ${master > 1 ? "text-[#f87171]" : "text-[#a3e635]"}`}>tổng {fmtDb(master)} dB · mục tiêu −14 LUFS</span>
      </div>
      <div className="grid grid-cols-4 gap-1.5">
        {chs.map((c) => (
          <div key={c.key} className="grid justify-items-center gap-1 rounded-lg bg-[#0e1117] px-1 py-1.5">
            <span className="w-full truncate text-center text-[10.5px] font-bold" style={{ color: c.color }}>
              {c.name}
            </span>
            <div className="flex h-[132px] items-stretch gap-1">
              <Meter level={c.level} peak={peaks[c.key]?.v ?? c.level} />
              {c.key === "master" ? <Meter level={c.level * 0.96} peak={(peaks.master?.v ?? c.level) * 0.96} /> : <Fader key={`${c.key}-${c.gain}`} value={c.gain} max={c.max} color={c.color} disabled={!c.editable} onCommit={(v) => commit(c.key, v)} />}
            </div>
            <span className="font-mono text-[10.5px] tabular-nums text-[#cfd5e1]">{fmtDb(c.level)}</span>
            <span className="w-full truncate text-center text-[9.5px] text-[#7f889b]">{c.key === "master" ? c.note || "ổn" : `${Math.round(c.gain * 100)}% · ${c.note}`}</span>
          </div>
        ))}
      </div>
      {voiceOver ? <p className="rounded-md bg-[#2b2210] px-2 py-1 text-[11px] text-[#fbbf24]">⚠ Nhạc đang gần bằng giọng ở đoạn này — kéo cần Nhạc xuống hoặc nhờ AI “nhạc nhỏ hơn khi có lời”.</p> : null}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          disabled={!editable || script.meta.montage}
          onClick={() => onApply({ enhance: { sharpen: enh?.sharpen ?? 0, denoise: enh?.denoise ?? 0, stabilize: enh?.stabilize ?? false, strong: enh?.strong, voice: !enh?.voice } }, enh?.voice ? "Tắt làm trong giọng" : "Bật làm trong giọng (EQ + nén)")}
          className={`rounded-md border px-2 py-1 text-[11px] font-semibold disabled:opacity-40 ${enh?.voice ? "border-[#22c55e] bg-[#10291c] text-[#4ade80]" : "border-[#2d3344] text-[#9aa3b5]"}`}
        >
          🎙 Làm trong giọng {enh?.voice ? "· BẬT" : ""}
        </button>
        {m ? (
          <span className="rounded-md border border-[#2d3344] px-2 py-1 text-[11px] text-[#9aa3b5]">
            Nhạc vào {Math.round(m.fadeInMs / 100) / 10}s · ra {Math.round(m.fadeOutMs / 100) / 10}s
          </span>
        ) : null}
      </div>
    </div>
  );
}
