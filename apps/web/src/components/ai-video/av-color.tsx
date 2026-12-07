"use client";

import { useState } from "react";

import type { ScriptTweak } from "@/lib/ai-video/materialize";
import { LOOK_PRESETS, LOOK_PRESETS_VI, type EditScript, type Look } from "@/lib/ai-video/script";

// =====================================================================
// BỘ CHỈNH MÀU (kiểu DaVinci): sơ đồ ô xử lý màu (node), bánh xe Lift/Gamma/Gain, đường cong RGB,
// chọn tông màu + thanh trượt sáng / tương phản / độ đậm, làm nét / khử nhiễu / chống rung.
// Mọi thay đổi = phiên bản mới (hoàn tác được). Sơ đồ & đường cong vẽ theo đúng thông số đang áp dụng.
// =====================================================================

const NEUTRAL: Look = { preset: "none", brightness: 1, contrast: 1, saturation: 1 };
const HUE: Record<Look["preset"], [number, number]> = { warm: [38, 0.55], cool: [215, 0.5], film: [28, 0.35], vivid: [0, 0], bright: [55, 0.15], bw: [0, 0], none: [0, 0] };
/** lệch kênh R / B theo tông (để vẽ đường cong RGB) */
const TINT: Record<Look["preset"], [number, number]> = { warm: [0.06, -0.05], cool: [-0.05, 0.07], film: [0.03, -0.02], vivid: [0, 0], bright: [0.02, 0.02], bw: [0, 0], none: [0, 0] };

function curvePath(look: Look, shift: number): string {
  const pts: string[] = [];
  for (let i = 0; i <= 24; i++) {
    const x = i / 24;
    let y = ((x - 0.5) * look.contrast + 0.5) * look.brightness + shift * Math.sin(Math.PI * x);
    y = Math.max(0, Math.min(1, y));
    pts.push(`${(x * 100).toFixed(1)},${(100 - y * 100).toFixed(1)}`);
  }
  return `M${pts.join(" L")}`;
}

function Slider({ label, value, min, max, step, fmt, disabled, onCommit }: { label: string; value: number; min: number; max: number; step: number; fmt: (v: number) => string; disabled: boolean; onCommit: (v: number) => void }) {
  const [v, setV] = useState(value);
  return (
    <label className="grid grid-cols-[78px_minmax(0,1fr)_42px] items-center gap-2 text-[11.5px] text-[#9aa3b5]">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={v} disabled={disabled} onChange={(e) => setV(Number(e.target.value))} onPointerUp={() => v !== value && onCommit(v)} onKeyUp={() => v !== value && onCommit(v)} className="h-6 w-full accent-[#4f8cff] disabled:opacity-40" />
      <span className="text-right font-mono tabular-nums text-[#cfd5e1]">{fmt(v)}</span>
    </label>
  );
}

export function ColorSuite({ script, editable, onApply }: { script: EditScript; editable: boolean; onApply: (t: ScriptTweak, note: string) => void }) {
  const look = script.look ?? NEUTRAL;
  const enh = script.enhance ?? { sharpen: 0, denoise: 0, stabilize: false, voice: false };
  const [hue, strength] = HUE[look.preset];
  const [tr, tb] = TINT[look.preset];
  const setLook = (p: Partial<Look>, note: string) => onApply({ look: { ...look, ...p } }, note);
  const setEnh = (p: Partial<typeof enh>, note: string) => onApply({ enhance: { ...enh, ...p } }, note);

  // SƠ ĐỒ Ô XỬ LÝ (node): ô sáng = đang có tác dụng
  const nodes: Array<{ id: string; label: string; val: string; on: boolean; x: number; y: number }> = [
    { id: "in", label: "Nguồn", val: "clip", on: true, x: 4, y: 40 },
    { id: "nr", label: "Khử nhiễu", val: enh.denoise ? `${Math.round(enh.denoise * 100)}%` : "tắt", on: enh.denoise > 0, x: 22, y: 12 },
    { id: "st", label: "Chống rung", val: enh.stabilize ? (enh.strong ? "mạnh" : "vừa") : "tắt", on: enh.stabilize, x: 22, y: 68 },
    { id: "ex", label: "Sáng · tương phản", val: `${look.brightness.toFixed(2)} · ${look.contrast.toFixed(2)}`, on: look.brightness !== 1 || look.contrast !== 1, x: 42, y: 40 },
    { id: "lut", label: "Tông màu", val: look.preset === "none" ? "gốc" : LOOK_PRESETS_VI[look.preset].split(" (")[0], on: look.preset !== "none", x: 62, y: 12 },
    { id: "sat", label: "Độ đậm", val: look.saturation.toFixed(2), on: look.saturation !== 1, x: 62, y: 68 },
    { id: "sh", label: "Làm nét", val: enh.sharpen ? `${Math.round(enh.sharpen * 100)}%` : "tắt", on: enh.sharpen > 0, x: 80, y: 40 },
  ];
  const links: Array<[string, string]> = [
    ["in", "nr"],
    ["in", "st"],
    ["nr", "ex"],
    ["st", "ex"],
    ["ex", "lut"],
    ["ex", "sat"],
    ["lut", "sh"],
    ["sat", "sh"],
  ];
  const at = (id: string) => nodes.find((n) => n.id === id)!;
  const box = "grid gap-2 rounded-xl border border-[#232836] bg-[#12151c] p-2.5";
  const h = "flex items-center justify-between text-[10.5px] font-bold uppercase tracking-[0.06em] text-[#7f889b]";

  return (
    <div className="grid content-start gap-2.5 overflow-y-auto p-3">
      {/* NODE */}
      <div className={box}>
        <div className={h}>
          Sơ đồ xử lý màu <span className="font-mono normal-case tracking-normal text-[#f59e0b]">{nodes.filter((n) => n.on && n.id !== "in").length} ô đang bật</span>
        </div>
        <div className="relative aspect-[2.2/1] w-full rounded-lg bg-[#0b0d12]">
          <svg viewBox="0 0 100 46" className="absolute inset-0 h-full w-full" preserveAspectRatio="none">
            {links.map(([a, b]) => {
              const A = at(a);
              const B = at(b);
              const on = A.on && B.on;
              return <path key={`${a}${b}`} d={`M${A.x + 14} ${(A.y + 10) * 0.46} C ${A.x + 20} ${(A.y + 10) * 0.46}, ${B.x - 6} ${(B.y + 10) * 0.46}, ${B.x} ${(B.y + 10) * 0.46}`} fill="none" stroke={on ? "#a3e635" : "#3d4560"} strokeWidth="0.5" />;
            })}
          </svg>
          {nodes.map((n) => (
            <div key={n.id} className="absolute w-[17%] rounded-md border px-1 py-0.5 text-center" style={{ left: `${n.x}%`, top: `${n.y}%`, borderColor: n.on ? "#f59e0b" : "#2d3344", background: n.on ? "#2b1d08" : "#171b24" }}>
              <b className="block truncate text-[9.5px]" style={{ color: n.on ? "#fbbf24" : "#7f889b" }}>
                {n.label}
              </b>
              <span className="block truncate font-mono text-[9px] text-[#cfd5e1]">{n.val}</span>
            </div>
          ))}
        </div>
      </div>

      {/* BÁNH XE + ĐƯỜNG CONG */}
      <div className="grid gap-2.5 sm:grid-cols-2">
        <div className={box}>
          <div className={h}>Bánh xe màu</div>
          <div className="flex justify-around">
            {["Lift", "Gamma", "Gain"].map((n, i) => {
              const a = ((hue + (i === 0 && look.preset === "film" ? 170 : 0)) * Math.PI) / 180;
              const r = strength * (i === 1 ? 1 : 0.6) * 20;
              return (
                <div key={n} className="grid justify-items-center gap-1">
                  <span className="relative block h-[52px] w-[52px] rounded-full" style={{ background: "conic-gradient(from 90deg, #ff3b3b, #ffd23b, #3bff6a, #3bf0ff, #3b5bff, #ff3bf0, #ff3b3b)" }}>
                    <span className="absolute inset-[5px] rounded-full bg-[radial-gradient(#12151c_25%,transparent_75%)]" />
                    <span className="absolute left-1/2 top-1/2 h-2 w-2 rounded-full bg-white shadow-[0_0_0_2px_#000]" style={{ transform: `translate(calc(-50% + ${Math.cos(a) * r}px), calc(-50% - ${Math.sin(a) * r}px))` }} />
                  </span>
                  <span className="font-mono text-[9.5px] text-[#7f889b]">{n}</span>
                </div>
              );
            })}
          </div>
        </div>
        <div className={box}>
          <div className={h}>Đường cong</div>
          <svg viewBox="0 0 100 100" className="aspect-square max-h-[120px] w-full rounded-md bg-[#0b0d12]">
            {[25, 50, 75].map((g) => (
              <g key={g} stroke="#1f2533" strokeWidth="0.6">
                <line x1={g} y1="0" x2={g} y2="100" />
                <line x1="0" y1={g} x2="100" y2={g} />
              </g>
            ))}
            <line x1="0" y1="100" x2="100" y2="0" stroke="#2d3344" strokeWidth="0.6" strokeDasharray="2 2" />
            {look.preset === "bw" ? (
              <path d={curvePath(look, 0)} fill="none" stroke="#e7eaf0" strokeWidth="1.4" />
            ) : (
              <>
                <path d={curvePath(look, tr)} fill="none" stroke="#f87171" strokeWidth="1.2" />
                <path d={curvePath(look, 0)} fill="none" stroke="#4ade80" strokeWidth="1.2" />
                <path d={curvePath(look, tb)} fill="none" stroke="#60a5fa" strokeWidth="1.2" />
              </>
            )}
          </svg>
        </div>
      </div>

      {/* ĐIỀU KHIỂN */}
      <div className={box}>
        <div className={h}>Tông màu</div>
        <div className="flex flex-wrap gap-1.5">
          {LOOK_PRESETS.map((p) => (
            <button key={p} type="button" disabled={!editable} onClick={() => p !== look.preset && setLook({ preset: p }, `Tông màu: ${LOOK_PRESETS_VI[p]}`)} className={`min-h-[32px] rounded-full border px-2.5 text-[12px] font-semibold disabled:opacity-40 ${look.preset === p ? "border-[#f59e0b] bg-[#2b1d08] text-[#fbbf24]" : "border-[#2d3344] text-[#9aa3b5]"}`}>
              {LOOK_PRESETS_VI[p].split(" (")[0]}
            </button>
          ))}
        </div>
        <Slider key={`b${look.brightness}`} label="Độ sáng" value={look.brightness} min={0.6} max={1.5} step={0.01} fmt={(v) => v.toFixed(2)} disabled={!editable} onCommit={(v) => setLook({ brightness: v }, `Độ sáng ${v.toFixed(2)}`)} />
        <Slider key={`c${look.contrast}`} label="Tương phản" value={look.contrast} min={0.6} max={1.5} step={0.01} fmt={(v) => v.toFixed(2)} disabled={!editable} onCommit={(v) => setLook({ contrast: v }, `Tương phản ${v.toFixed(2)}`)} />
        <Slider key={`s${look.saturation}`} label="Độ đậm màu" value={look.saturation} min={0} max={2} step={0.01} fmt={(v) => v.toFixed(2)} disabled={!editable} onCommit={(v) => setLook({ saturation: v }, `Độ đậm màu ${v.toFixed(2)}`)} />
        <Slider key={`sh${enh.sharpen}`} label="Làm nét" value={enh.sharpen} min={0} max={1} step={0.05} fmt={(v) => `${Math.round(v * 100)}%`} disabled={!editable} onCommit={(v) => setEnh({ sharpen: v }, `Làm nét ${Math.round(v * 100)}%`)} />
        <Slider key={`dn${enh.denoise}`} label="Khử nhiễu" value={enh.denoise} min={0} max={1} step={0.05} fmt={(v) => `${Math.round(v * 100)}%`} disabled={!editable} onCommit={(v) => setEnh({ denoise: v }, `Khử nhiễu ${Math.round(v * 100)}%`)} />
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ["off", "Không chống rung"],
              ["on", "Chống rung vừa"],
              ["strong", "Chống rung mạnh"],
            ] as const
          ).map(([k, label]) => {
            const cur = !enh.stabilize ? "off" : enh.strong ? "strong" : "on";
            return (
              <button key={k} type="button" disabled={!editable} onClick={() => cur !== k && setEnh({ stabilize: k !== "off", strong: k === "strong" }, label)} className={`min-h-[32px] rounded-full border px-2.5 text-[12px] font-semibold disabled:opacity-40 ${cur === k ? "border-[#4f8cff] bg-[#16213a] text-white" : "border-[#2d3344] text-[#9aa3b5]"}`}>
                {label}
              </button>
            );
          })}
          <button type="button" disabled={!editable || (look.preset === "none" && look.brightness === 1 && look.contrast === 1 && look.saturation === 1)} onClick={() => onApply({ look: null }, "Về màu gốc")} className="min-h-[32px] rounded-full border border-[#2d3344] px-2.5 text-[12px] font-semibold text-[#9aa3b5] disabled:opacity-40">
            ↺ Về màu gốc
          </button>
        </div>
        <p className="text-[11px] leading-4 text-[#7f889b]">Mẹo: bật “So sánh trước / sau” trên khung xem rồi kéo đường chia để thấy khác biệt.</p>
      </div>
    </div>
  );
}
