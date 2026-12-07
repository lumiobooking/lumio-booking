"use client";

import { useEffect, useRef, useState } from "react";

import { rowTop } from "@/components/ai-video/av-studio";
import { AgentTag, CursorArrow } from "@/components/ai-video/av-tag";
import { AGENT_TEAM, AGENTS, agentTag, LEADS, SUPPORT_COUNT, type AgentKey, type AgentOp, type LeadKey } from "@/lib/ai-video/agents";
import type { EditScript } from "@/lib/ai-video/script";

// =====================================================================
// "BÀN ĐIỀU KHIỂN" của đội AI — nhìn như phòng dựng thật trong video mẫu:
//  - con trỏ từng agent chạy NGAY TRÊN KHUNG BẢN DỰNG (khoanh vùng chữ, cửa sổ B-roll, dấu kiểm tra…)
//  - bảng COLOR (bánh xe màu + thanh trượt), CAPTIONS (kiểu chữ), SWARM (tiến độ từng agent), LOUDNESS
//    mọi thông số chạy dần tới đúng giá trị THẬT của bản dựng theo tiến độ phát lại.
// =====================================================================

const hash = (n: number, s: number) => {
  const x = Math.sin(n * 91.7 + s * 17.3) * 43758.5453;
  return x - Math.floor(x);
};

/** Thanh trạng thái dưới cùng: "● 7 AGENTS LIVE · Đạo diễn · Dựng · Âm thanh · +4 AI hỗ trợ · 123 VIỆC". */
export function AgentsLiveBar({ live, tasks, current }: { live: boolean; tasks: number; current?: AgentOp | null }) {
  return (
    <div className="flex min-w-0 items-center gap-x-3 gap-y-1 overflow-x-auto whitespace-nowrap rounded-xl border border-[#232836] bg-[#0b0d12]/95 px-3 py-1.5 text-[11.5px] font-semibold text-[#cfd5e1] [scrollbar-width:none]">
      <span className="flex items-center gap-1.5">
        <i className={`block h-2 w-2 rounded-full ${live ? "animate-pulse bg-[#ff4d4f]" : "bg-[#3d4560]"}`} />
        <b className="text-[#e7eaf0]">{Object.keys(AGENTS).length} trợ lý AI {live ? "đang làm" : "sẵn sàng"}</b>
      </span>
      {(Object.keys(LEADS) as LeadKey[]).map((k) => (
        <span key={k} className="flex items-center gap-1">
          <i className="block h-2 w-2 rounded-full" style={{ background: LEADS[k].color }} />
          {LEADS[k].name}
        </span>
      ))}
      <span className="text-[#9aa3b5]">+{SUPPORT_COUNT} AI hỗ trợ</span>
      <span className="text-[#7f889b]">· {tasks.toLocaleString("en-US")} việc</span>
      {live && current ? (
        <span className="min-w-0 truncate text-[#9aa3b5]">
          · <b style={{ color: agentTag(current.agent).color }}>{agentTag(current.agent).title}</b>: {current.text}
        </span>
      ) : null}
    </div>
  );
}

/** Tiến độ 0..1 của từng agent tại bước phát lại hiện tại (chưa phát / đã xong = 1). */
export function agentProgress(ops: AgentOp[], step: number, running: boolean): Record<AgentKey, number> {
  const total = {} as Record<AgentKey, number>;
  const done = {} as Record<AgentKey, number>;
  (Object.keys(AGENTS) as AgentKey[]).forEach((k) => {
    total[k] = 0;
    done[k] = 0;
  });
  ops.forEach((o, i) => {
    total[o.agent]++;
    if (i <= step) done[o.agent]++;
  });
  const out = {} as Record<AgentKey, number>;
  (Object.keys(AGENTS) as AgentKey[]).forEach((k) => (out[k] = !running || !total[k] ? 1 : done[k] / total[k]));
  return out;
}

// ---------------------------------------------------------------- con trỏ trên khung bản dựng
export function ProgramCursors({ ops, step, running, script }: { ops: AgentOp[]; step: number; running: boolean; script: EditScript }) {
  if (!running || step < 0) return null;
  const recent = new Map<AgentKey, { op: AgentOp; i: number }>();
  ops.slice(Math.max(0, step - 10), step + 1).forEach((op, j) => recent.set(op.agent, { op, i: Math.max(0, step - 10) + j }));
  const capY = script.captions.style.position === "top" ? 22 : script.captions.style.position === "middle" ? 60 : 77;
  const base: Record<AgentKey, [number, number]> = { razor: [50, 48], caps: [46, capY], gfx: [42, 36], broll: [24, 20], grade: [72, 30], mix: [58, 88], qa: [84, 52] };
  const cur = ops[step];
  return (
    <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden rounded-[18px]">
      {/* vùng đang thao tác của agent hiện tại */}
      {cur?.agent === "gfx" ? <Zone x={12} y={26} w={76} h={20} color={AGENTS.gfx.color} label="chữ nổi bật" /> : null}
      {cur?.agent === "caps" ? <Zone x={10} y={capY - 6} w={80} h={11} color={AGENTS.caps.color} label="phụ đề" /> : null}
      {cur?.agent === "broll" ? <Zone x={6} y={8} w={42} h={24} color={AGENTS.broll.color} label="Cảnh minh hoạ" solid /> : null}
      {cur?.agent === "razor" ? <span className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-[#f97316]/70 shadow-[0_0_12px_#f97316]" /> : null}
      {cur?.agent === "qa" ? (
        <span className={`absolute right-3 top-1/2 -translate-y-1/2 rounded-md px-2 py-1 font-mono text-[11px] font-bold ${cur.qa.ok ? "bg-[#a3e635] text-[#0b0f14]" : "bg-[#fbbf24] text-[#0b0f14]"}`}>{cur.qa.ok ? "QA ✓" : "QA ⚠"}</span>
      ) : null}
      {[...recent.entries()].map(([k, { i, op }]) => {
        const [bx, by] = base[k];
        const x = Math.min(90, Math.max(4, bx + (hash(i, 1) - 0.5) * 18));
        const y = Math.min(86, Math.max(4, by + (hash(i, 2) - 0.5) * 12));
        return <Cursor key={k} agent={k} x={x} y={y} text={op.text} />;
      })}
    </div>
  );
}

function Zone({ x, y, w, h, color, label, solid = false }: { x: number; y: number; w: number; h: number; color: string; label: string; solid?: boolean }) {
  return (
    <span className="absolute animate-pulse rounded-md" style={{ left: `${x}%`, top: `${y}%`, width: `${w}%`, height: `${h}%`, border: `1.5px ${solid ? "solid" : "dashed"} ${color}`, background: solid ? "rgba(13,17,23,.55)" : "transparent", boxShadow: `0 0 18px ${color}55` }}>
      <span className="absolute -top-[18px] left-0 rounded px-1 font-mono text-[9.5px] font-bold text-[#0b0f14]" style={{ background: color }}>
        {label}
      </span>
    </span>
  );
}

function Cursor({ agent, x, y, text }: { agent: AgentKey; x: number; y: number; text?: string }) {
  return (
    <span className="absolute transition-[left,top] duration-300 ease-out" style={{ left: `${x}%`, top: `${y}%` }}>
      <CursorArrow color={agentTag(agent).color} />
      {/* nửa phải khung: nhãn lật sang trái để không bị cắt mép */}
      <span className={`absolute top-3.5 ${x > 50 ? "right-1" : "left-3"}`}>
        <AgentTag agent={agent} text={text} className="max-w-[150px]" />
      </span>
    </span>
  );
}

// ---------------------------------------------------------------- bàn điều khiển bên phải
const PRESET_VI: Record<string, string> = { pill: "Hộp kem", bold_pop: "Chữ to viền đen", karaoke: "Karaoke", clean: "Nền mờ" };
const LOOK_HUE: Record<string, [number, number]> = { warm: [38, 0.55], cool: [215, 0.5], film: [28, 0.35], vivid: [0, 0], bright: [55, 0.15], bw: [0, 0], none: [0, 0] };

export function SwarmDesk({ script, ops, step, running, meter }: { script: EditScript; ops: AgentOp[]; step: number; running: boolean; meter: React.ReactNode }) {
  const prog = agentProgress(ops, step, running);
  const g = prog.grade;
  const look = script.look ?? { preset: "none", brightness: 1, contrast: 1, saturation: 1 };
  const [hue, strength] = LOOK_HUE[look.preset] ?? [0, 0];
  const temp = (look.preset === "warm" ? 35 : look.preset === "cool" ? -35 : look.preset === "film" ? 12 : 0) * g;
  const sliders: Array<[string, number, number]> = [
    ["Nhiệt độ", temp, 100],
    ["Tương phản", (look.contrast - 1) * 200 * g, 100],
    ["Độ đậm màu", (look.preset === "bw" ? -100 : (look.saturation - 1) * 100) * g, 100],
    ["Phơi sáng", (look.brightness - 1) * 200 * g, 100],
    ["Làm nét", (script.enhance?.sharpen ?? 0) * 100 * g, 100],
  ];
  const cur = running ? ops[step] : undefined;
  const capsOn = prog.caps > 0;
  const styles = [...new Set((script.callouts ?? []).map((c) => c.style))];
  const box = "relative grid gap-2 rounded-xl border border-[#232836] bg-[#12151c] p-2.5";
  const h = "flex items-center justify-between text-[10.5px] font-bold uppercase tracking-[0.06em] text-[#7f889b]";
  return (
    <div className="grid content-start gap-2.5 overflow-y-auto p-3">
      {/* COLOR */}
      <div className={box}>
        <div className={h}>
          Màu sắc <span className="font-mono normal-case tracking-normal text-[#a78bfa]">LUT · {look.preset === "none" ? "gốc" : look.preset}</span>
        </div>
        <div className="flex justify-around">
          {["Lift", "Gamma", "Gain"].map((n, i) => {
            const a = ((hue + (i === 0 && look.preset === "film" ? 170 : 0)) * Math.PI) / 180;
            const r = strength * g * (i === 1 ? 1 : 0.6) * 22;
            return (
              <div key={n} className="grid justify-items-center gap-1">
                <span className="relative block h-[56px] w-[56px] rounded-full" style={{ background: "conic-gradient(from 90deg, #ff3b3b, #ffd23b, #3bff6a, #3bf0ff, #3b5bff, #ff3bf0, #ff3b3b)" }}>
                  <span className="absolute inset-[5px] rounded-full bg-[radial-gradient(#12151c_25%,transparent_75%)]" />
                  <span className="absolute left-1/2 top-1/2 h-2 w-2 rounded-full bg-white shadow-[0_0_0_2px_#000] transition-transform duration-300" style={{ transform: `translate(calc(-50% + ${Math.cos(a) * r}px), calc(-50% - ${Math.sin(a) * r}px))` }} />
                </span>
                <span className="font-mono text-[9.5px] text-[#7f889b]">{n}</span>
              </div>
            );
          })}
        </div>
        <div className="grid gap-1">
          {sliders.map(([n, v, max]) => (
            <div key={n} className="grid grid-cols-[66px_minmax(0,1fr)_34px] items-center gap-2 text-[11px] text-[#9aa3b5]">
              <span>{n}</span>
              <span className="relative h-1 rounded-full bg-[#232836]">
                <span className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#e7eaf0] shadow transition-[left] duration-300" style={{ left: `${50 + (Math.max(-max, Math.min(max, v)) / max) * 50}%` }} />
              </span>
              <span className="text-right font-mono tabular-nums">{Math.round(v)}</span>
            </div>
          ))}
        </div>
        {cur?.agent === "grade" ? <DeskCursor agent="grade" x={50 + hash(step, 3) * 30} y={30 + hash(step, 4) * 55} text={cur.text} /> : null}
      </div>

      {/* CAPTIONS */}
      <div className={box}>
        <div className={h}>
          Chữ & phụ đề <span className="font-mono normal-case tracking-normal text-[#eab308]">{script.captions.enabled ? `${script.captions.words.length} từ` : "ghép cảnh"}</span>
        </div>
        <div className="grid grid-cols-2 gap-1">
          {Object.keys(PRESET_VI).map((k) => {
            const on = capsOn && script.captions.enabled && script.captions.style.preset === k;
            return (
              <span key={k} className={`rounded-md border px-2 py-1 text-center text-[11px] font-semibold transition ${on ? "border-[#a3e635] bg-[#a3e635]/15 text-[#d9f99d]" : "border-[#2d3344] text-[#7f889b]"}`}>
                {PRESET_VI[k]}
              </span>
            );
          })}
        </div>
        <div className="flex items-center gap-2 text-[11px] text-[#9aa3b5]">
          Font <b className="text-[#e7eaf0]">{script.captions.style.font}</b>
          <span className="ml-auto flex gap-1">
            {[script.captions.style.color, script.captions.style.highlightColor, script.brand.primary, script.brand.secondary].map((c, i) => (
              <span key={i} className="h-3.5 w-3.5 rounded-full border border-white/20" style={{ background: c }} />
            ))}
          </span>
        </div>
        {styles.length ? (
          <div className="flex flex-wrap gap-1">
            {styles.map((s) => (
              <span key={s} className="rounded bg-[#2a1b33] px-1.5 font-mono text-[10px] text-[#e879f9]" style={{ opacity: prog.gfx > 0 ? 1 : 0.35 }}>
                {s}
              </span>
            ))}
          </div>
        ) : null}
        {cur && (cur.agent === "caps" || cur.agent === "gfx") ? <DeskCursor agent={cur.agent} x={15 + hash(step, 5) * 50} y={25 + hash(step, 6) * 45} text={cur.text} /> : null}
      </div>

      {/* SWARM */}
      <div className={box}>
        <div className={h}>
          Đội AI <span className="font-mono normal-case tracking-normal text-[#a3e635]">{running ? `${ops.length ? Math.round(((step + 1) / ops.length) * 100) : 0}%` : "xong"}</span>
        </div>
        {(Object.keys(LEADS) as LeadKey[]).map((lk) => (
          <div key={lk} className="grid gap-1">
            {(Object.keys(AGENTS) as AgentKey[])
              .filter((k) => AGENT_TEAM[k].lead === lk)
              .sort((a, b) => Number(AGENT_TEAM[b].leader) - Number(AGENT_TEAM[a].leader) || AGENT_TEAM[a].no - AGENT_TEAM[b].no)
              .map((k) => (
                <div key={k} className="grid grid-cols-[minmax(0,118px)_minmax(0,1fr)_28px] items-center gap-2 text-[10.5px]">
                  <span className={`truncate ${AGENT_TEAM[k].leader ? "font-bold" : "pl-3 text-[#9aa3b5]"}`} style={AGENT_TEAM[k].leader ? { color: LEADS[lk].color } : undefined} title={AGENTS[k].vi}>
                    {agentTag(k).title}
                  </span>
                  <span className="h-1.5 overflow-hidden rounded-full bg-[#232836]">
                    <span className="block h-full rounded-full transition-[width] duration-200" style={{ width: `${Math.round(prog[k] * 100)}%`, background: LEADS[lk].color }} />
                  </span>
                  <span className="text-right font-mono text-[#7f889b]">{Math.round(prog[k] * 100)}</span>
                </div>
              ))}
          </div>
        ))}
      </div>

      {/* LOUDNESS */}
      <div className="relative">
        {meter}
        {cur?.agent === "mix" ? <DeskCursor agent="mix" x={30 + hash(step, 7) * 30} y={40} text={cur.text} /> : null}
      </div>
    </div>
  );
}

function DeskCursor({ agent, x, y, text }: { agent: AgentKey; x: number; y: number; text?: string }) {
  return (
    <span className="pointer-events-none absolute z-10 transition-[left,top] duration-300 ease-out" style={{ left: `${Math.min(x, 62)}%`, top: `${y}%` }}>
      <CursorArrow color={agentTag(agent).color} size={14} />
      <span className="absolute left-3 top-3.5">
        <AgentTag agent={agent} text={text} />
      </span>
    </span>
  );
}

// ---------------------------------------------------------------- KÉO THẢ: agent nhặt clip / chữ / âm thanh và thả lên timeline
type Ghost = { key: number; op: AgentOp; fx: number; fy: number; tx: number; ty: number; phase: 0 | 1 | 2; thumb: { url: string; image: boolean } | null };

/**
 * Mỗi bước phát lại: 1 "thẻ" bay từ nơi agent lấy (ô footage bên trái / bàn điều khiển bên phải) tới ĐÚNG chỗ trên timeline,
 * con trỏ agent kéo theo; thao tác cắt hiện lưỡi kéo + vạch cắt đỏ đúng vị trí.
 * clipOf(op) = footage của thao tác (để lấy hình thu nhỏ + ô nguồn).
 */
export function DragGhosts({ ops, step, running, totalMs, clipOf }: { ops: AgentOp[]; step: number; running: boolean; totalMs: number; clipOf: (op: AgentOp) => { sourceId: string; url: string | null; image: boolean } | null }) {
  const [ghosts, setGhosts] = useState<Ghost[]>([]);
  const clipRef = useRef(clipOf);
  useEffect(() => {
    clipRef.current = clipOf;
  }, [clipOf]);
  useEffect(() => {
    if (!running || step < 0) return;
    const op = ops[step];
    if (!op) return;
    const key = step;
    let raf2 = 0;
    const timers: number[] = [];
    const raf = requestAnimationFrame(() => {
      const lane = document.querySelector("[data-lane]") as HTMLElement | null;
      if (!lane) return;
      const lr = lane.getBoundingClientRect();
      // timeline đang ẩn (điện thoại xem bảng khác) -> không bay thẻ
      if (lr.width < 40 || lr.height < 10) return;
      const pps = Math.max(1, lr.width - 40) / Math.max(1, totalMs / 1000);
      const tx = lr.left + (Math.min(op.atMs, totalMs) / 1000) * pps;
      const ty = lr.top + rowTop(op.track);
      const clip = op.agent === "razor" || op.agent === "broll" ? clipRef.current(op) : null;
      const srcEl = clip ? (document.querySelector(`[data-av-src="${clip.sourceId}"]`) as HTMLElement | null) : (document.querySelector("[data-av-right]") as HTMLElement | null);
      const sr = srcEl?.getBoundingClientRect();
      const cut = Boolean(op.ref?.cut);
      const fx = cut ? tx : sr ? sr.left + sr.width / 2 : tx;
      const fy = cut ? ty - 70 : sr ? sr.top + Math.min(sr.height / 2, 60) : ty - 120;
      setGhosts((g) => [...g.filter((x) => x.phase !== 2).slice(-3), { key, op, fx, fy, tx, ty, phase: 0, thumb: clip?.url ? { url: clip.url, image: clip.image } : null }]);
      raf2 = requestAnimationFrame(() => setGhosts((g) => g.map((x) => (x.key === key ? { ...x, phase: 1 } : x))));
      timers.push(window.setTimeout(() => setGhosts((g) => g.map((x) => (x.key === key ? { ...x, phase: 2 } : x))), 700));
      timers.push(window.setTimeout(() => setGhosts((g) => g.filter((x) => x.key !== key)), 1100));
    });
    return () => {
      cancelAnimationFrame(raf);
      cancelAnimationFrame(raf2);
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [ops, step, running, totalMs]);
  if (!running) return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-[60]">
      {ghosts.map((g) => {
        const color = agentTag(g.op.agent).color;
        const cut = Boolean(g.op.ref?.cut);
        const x = g.phase === 0 ? g.fx : g.tx;
        const y = g.phase === 0 ? g.fy : g.ty;
        return (
          <div key={g.key} className="absolute transition-[left,top,opacity,transform] duration-500 ease-[cubic-bezier(.3,.7,.2,1)]" style={{ left: x, top: y, opacity: g.phase === 2 ? 0 : 1, transform: `translate(-50%, -50%) scale(${g.phase === 1 ? 1 : 0.92})` }}>
            {cut ? (
              <div className="grid justify-items-center">
                <span className="text-[20px] drop-shadow-[0_2px_4px_rgba(0,0,0,.8)]">✂</span>
                <span className="h-10 w-0.5 bg-[#ff4d4f] shadow-[0_0_10px_#ff4d4f]" />
              </div>
            ) : (
              <div className="flex items-center gap-1.5 rounded-lg border bg-[#12151c]/95 p-1 pr-2 shadow-[0_10px_30px_rgba(0,0,0,.6)]" style={{ borderColor: color }}>
                {g.thumb ? (
                  g.thumb.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={g.thumb.url} alt="" className="h-10 w-8 rounded object-cover" />
                  ) : (
                    <video src={`${g.thumb.url}#t=0.5`} muted playsInline preload="metadata" className="h-10 w-8 rounded object-cover" />
                  )
                ) : (
                  <span className="grid h-7 w-7 place-items-center rounded font-mono text-[11px] font-bold text-[#0b0f14]" style={{ background: color }}>
                    {g.op.agent === "caps" ? "Aa" : g.op.agent === "gfx" ? "T" : g.op.agent === "mix" ? "♪" : g.op.agent === "grade" ? "◐" : "✓"}
                  </span>
                )}
                <span className="max-w-[180px] truncate font-mono text-[10.5px] text-[#e7eaf0]">{g.op.text}</span>
              </div>
            )}
            <span className="absolute -bottom-3 left-1/2">
              <CursorArrow color={agentTag(g.op.agent).color} />
              <span className="absolute left-3 top-3.5">
                <AgentTag agent={g.op.agent} text={cut ? g.op.text : undefined} />
              </span>
            </span>
          </div>
        );
      })}
    </div>
  );
}
