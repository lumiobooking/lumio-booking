"use client";

import { agentTag, type AgentKey } from "@/lib/ai-video/agents";

// Nhãn con trỏ của đội AI (dùng chung cho khung xem, bàn điều khiển, timeline, thẻ kéo thả).

/** Mũi tên con trỏ theo màu nhóm. */
export function CursorArrow({ color, size = 15 }: { color: string; size?: number }) {
  return (
    <svg width={size} height={size + 2} viewBox="0 0 14 16" className="drop-shadow-[0_1px_2px_rgba(0,0,0,.8)]">
      <path d="M1 1 L1 13 L4.5 9.8 L7 15 L9 14 L6.6 8.9 L11 8.6 Z" fill={color} stroke="#0b0f14" strokeWidth="1" />
    </svg>
  );
}

/** Nhãn 2 dòng như phòng dựng thật: "AI 02 · hỗ trợ Dựng" / việc đang làm. */
export function AgentTag({ agent, text, className = "max-w-[190px]" }: { agent: AgentKey; text?: string; className?: string }) {
  const t = agentTag(agent);
  return (
    <span className={`block rounded-md px-1.5 py-0.5 leading-tight shadow-[0_2px_8px_rgba(0,0,0,.45)] ${className}`} style={{ background: t.color, color: t.ink }}>
      <b className="block whitespace-nowrap text-[10px] font-bold">{t.title}</b>
      {text ? <span className="block truncate text-[9.5px] font-medium opacity-80">{text}</span> : null}
    </span>
  );
}

