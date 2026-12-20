'use client';

/**
 * The office floor, drawn as one flat SVG in an isometric view.
 *
 * The mockup's CSS-3D scene could not paint people inside it, so this is the
 * same picture computed in 2D: every point goes through one projection, and
 * rooms, desks and people are drawn back to front. One SVG scales to any
 * width; on a phone the page shows the list instead (labels would be too
 * small to read), and with "reduce motion" nothing moves.
 */

import { useMemo } from 'react';
import { Agent, AgentKey, ROOM_ACCENT, ROOM_LABEL, Room, roleLabel } from './OfficeKit';

const P = (x: number, y: number, z = 0) => ({ x: (x - y) * 0.866, y: (x + y) * 0.5 - z });
const pts = (a: { x: number; y: number }[]) => a.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

const ROOMS: { id: Room; x: number; y: number; w: number; d: number }[] = [
  { id: 'owner', x: 0, y: 0, w: 232, d: 240 },
  { id: 'marketing', x: 240, y: 0, w: 242, d: 240 },
  { id: 'phone', x: 490, y: 0, w: 230, d: 240 },
  { id: 'front', x: 0, y: 250, w: 232, d: 270 },
  { id: 'floor', x: 240, y: 250, w: 322, d: 270 },
  { id: 'stock', x: 570, y: 250, w: 150, d: 270 },
];

/** Where each assistant sits on the floor plan. */
const SEAT: Record<AgentKey, { x: number; y: number }> = {
  thu: { x: 120, y: 130 },
  may: { x: 296, y: 86 }, ngoc: { x: 416, y: 86 }, khoa: { x: 296, y: 186 }, tu: { x: 416, y: 176 },
  ha: { x: 560, y: 108 }, vy: { x: 652, y: 172 },
  lan: { x: 120, y: 392 }, nam: { x: 400, y: 392 }, kim: { x: 646, y: 392 },
};

function Box({ x, y, w, d, h, z = 0, top, side, front }: { x: number; y: number; w: number; d: number; h: number; z?: number; top: string; side: string; front: string }) {
  const H = z + h;
  const t = [P(x, y, H), P(x + w, y, H), P(x + w, y + d, H), P(x, y + d, H)];
  const r = [P(x + w, y, z), P(x + w, y + d, z), P(x + w, y + d, H), P(x + w, y, H)];
  const f = [P(x, y + d, z), P(x + w, y + d, z), P(x + w, y + d, H), P(x, y + d, H)];
  return (
    <g>
      <polygon points={pts(r)} style={{ fill: side }} />
      <polygon points={pts(f)} style={{ fill: front }} />
      <polygon points={pts(t)} style={{ fill: top }} />
    </g>
  );
}

export function OfficeMap({ agents, industry, vi, selected, onSelect, busy }: {
  agents: Agent[]; industry: 'salon' | 'restaurant'; vi: boolean;
  selected: AgentKey | null; onSelect: (k: AgentKey) => void;
  /** Rooms to light up, in turn — the step of the day's flow being shown. */
  busy?: Room | null;
}) {
  const people = useMemo(() => [...agents].sort((a, b) => (SEAT[a.key].x + SEAT[a.key].y) - (SEAT[b.key].x + SEAT[b.key].y)), [agents]);
  const slab = [P(-14, -14), P(734, -14), P(734, 534), P(-14, 534)];
  const slabR = [P(734, -14), P(734, 534), P(734, 534, -12), P(734, -14, -12)];
  const slabF = [P(-14, 534), P(734, 534), P(734, 534, -12), P(-14, 534, -12)];

  return (
    <svg viewBox="-480 -70 1120 720" role="img" aria-label={vi ? 'Sơ đồ văn phòng AI' : 'AI office floor plan'} style={{ width: '100%', height: 'auto', display: 'block' }}>
      <style dangerouslySetInnerHTML={{ __html: `
        .of-pulse{transform-box:fill-box;transform-origin:center;animation:ofPulse 2.6s ease-out infinite}
        .of-glow{animation:ofGlow 2.4s ease-in-out infinite}
        @keyframes ofPulse{0%{opacity:.55;transform:scale(1)}100%{opacity:0;transform:scale(1.9)}}
        @keyframes ofGlow{0%,100%{opacity:.10}50%{opacity:.26}}
        @media (prefers-reduced-motion:reduce){.of-pulse,.of-glow{animation:none;opacity:0}}
        .of-person{cursor:pointer}
        .of-person:focus{outline:none}
        .of-person:focus-visible .of-ring{stroke-width:3}
      ` }} />

      {/* the slab */}
      <polygon points={pts(slabR)} style={{ fill: 'var(--c1e293b)' }} />
      <polygon points={pts(slabF)} style={{ fill: 'var(--c334155)' }} />
      <polygon points={pts(slab)} style={{ fill: 'var(--c0f172a)' }} />

      {/* rooms: floor tint, back walls, label */}
      {ROOMS.map((r) => {
        const k = ROOM_ACCENT[r.id];
        const floor = [P(r.x, r.y), P(r.x + r.w, r.y), P(r.x + r.w, r.y + r.d), P(r.x, r.y + r.d)];
        const wallBack = [P(r.x, r.y), P(r.x + r.w, r.y), P(r.x + r.w, r.y, 24), P(r.x, r.y, 24)];
        const wallLeft = [P(r.x, r.y), P(r.x, r.y + r.d), P(r.x, r.y + r.d, 24), P(r.x, r.y, 24)];
        return (
          <g key={r.id}>
            <polygon points={pts(floor)} style={{ fill: 'var(--c1e293b)', stroke: k, strokeOpacity: 0.55, strokeWidth: 1.5 }} />
            <polygon points={pts(floor)} style={{ fill: k, opacity: 0.1 }} className={busy === r.id ? 'of-glow' : undefined} />
            <polygon points={pts(wallBack)} style={{ fill: 'var(--c334155)', opacity: 0.7 }} />
            <polygon points={pts(wallLeft)} style={{ fill: 'var(--c475569)', opacity: 0.45 }} />
          </g>
        );
      })}

      {/* desks, back to front */}
      {people.map((a) => {
        const s = SEAT[a.key];
        return (
          <g key={`desk-${a.key}`}>
            <Box x={s.x - 56} y={s.y - 44} w={44} d={30} h={20} top="var(--c475569)" side="var(--c334155)" front="var(--c1e293b)" />
            <Box x={s.x - 50} y={s.y - 42} w={30} d={4} h={20} z={20} top="#1F2430" side="#1F2430" front="#3B5BA8" />
          </g>
        );
      })}

      {/* room signs, high on the back wall, drawn over the desks */}
      {ROOMS.map((r) => {
        // Back row: high on the back wall. Front row: its back wall hides behind the
        // back row's desks, so the sign sits on the floor near the front edge.
        const at = r.y === 0 ? P(r.x + r.w / 2, r.y, 34) : P(r.x + r.w / 2, r.y + r.d - 22, 0);
        return (
          <text key={`sign-${r.id}`} x={at.x} y={at.y} textAnchor="middle" style={{ fill: ROOM_ACCENT[r.id], fontSize: 12, fontWeight: 700, letterSpacing: '.08em', paintOrder: 'stroke', stroke: 'var(--c0f172a)', strokeWidth: 3 }}>
            {ROOM_LABEL[industry][r.id][vi ? 'vi' : 'en'].toUpperCase()}
          </text>
        );
      })}

      {/* people */}
      {people.map((a) => {
        const s = SEAT[a.key];
        const c = P(s.x, s.y, 30);
        const label = `${a.name} · ${roleLabel(a, vi)}`;
        const tw = Math.max(64, label.length * 6.4 + 16);
        const active = a.on && a.status === 'live' && (a.today?.n ?? 0) > 0;
        const sel = selected === a.key;
        return (
          <g key={a.key} className="of-person" role="button" tabIndex={0}
            aria-label={`${label}${a.today ? ` — ${a.today.n} ${a.today.label}` : ''}`}
            onClick={() => onSelect(a.key)}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(a.key); } }}>
            <ellipse cx={P(s.x, s.y).x} cy={P(s.x, s.y).y} rx={18} ry={8} style={{ fill: '#000', opacity: 0.25 }} />
            {active && <circle cx={c.x} cy={c.y} r={16} className="of-pulse" style={{ fill: a.color }} />}
            <circle cx={c.x} cy={c.y} r={16} className="of-ring" style={{ fill: a.color, opacity: a.on && a.status === 'live' ? 1 : 0.45, stroke: sel ? 'var(--cf8fafc)' : 'rgba(0,0,0,.25)', strokeWidth: sel ? 3 : 1 }} />
            <text x={c.x} y={c.y + 5} textAnchor="middle" style={{ fill: '#fff', fontSize: 14, fontWeight: 700, pointerEvents: 'none' }}>{a.name.slice(0, 1)}</text>
            <rect x={c.x - tw / 2} y={c.y + 21} width={tw} height={20} rx={10} style={{ fill: 'var(--c0f172a)', opacity: 0.92, stroke: sel ? a.color : 'var(--c334155)' }} />
            <text x={c.x} y={c.y + 35} textAnchor="middle" style={{ fill: 'var(--ce2e8f0)', fontSize: 12, fontWeight: 600, pointerEvents: 'none' }}>{label}</text>
            {a.today && a.today.n > 0 && (
              <g>
                <circle cx={c.x + 15} cy={c.y - 13} r={10} style={{ fill: '#ef4444' }} />
                <text x={c.x + 15} y={c.y - 9.5} textAnchor="middle" style={{ fill: '#fff', fontSize: 10, fontWeight: 700, pointerEvents: 'none' }}>{a.today.n > 99 ? '99+' : a.today.n}</text>
              </g>
            )}
            {a.status === 'soon' && (
              <text x={c.x} y={c.y + 54} textAnchor="middle" style={{ fill: 'var(--c94a3b8)', fontSize: 10, pointerEvents: 'none' }}>{vi ? 'sắp có' : 'coming'}</text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
