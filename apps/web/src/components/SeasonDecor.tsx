'use client';

/**
 * rt432 — the season's light decoration for a client-facing header bar.
 * Sits behind the header's text (absolute, no pointer events, hidden from
 * screen readers), never moves, and only uses the right-hand part of the bar
 * so the salon name and buttons stay readable.
 */
import type { Season } from '../lib/season';

function Snow({ x, y, r, o }: { x: number; y: number; r: number; o: number }) {
  return (
    <g transform={`translate(${x} ${y})`} stroke="#fff" strokeWidth={1.2} strokeLinecap="round" opacity={o}>
      {[0, 60, 120].map((a) => <line key={a} x1={-r} y1={0} x2={r} y2={0} transform={`rotate(${a})`} />)}
    </g>
  );
}

function Pine({ s }: { s: Season }) {
  // A sprig of fir along the bottom-right edge, with a few baubles.
  const needles = Array.from({ length: 22 }, (_, i) => i);
  return (
    <>
      <path d="M40 74 C 110 58, 180 66, 260 52" stroke="#2f5e3b" strokeWidth={3} fill="none" strokeLinecap="round" />
      {needles.map((i) => {
        const t = i / 21;
        const x = 40 + t * 220; const y = 74 - t * 22 + Math.sin(t * 6) * 3;
        return (
          <g key={i}>
            <line x1={x} y1={y} x2={x - 9} y2={y - 11} stroke={i % 2 ? '#3f7d4f' : '#2f6b42'} strokeWidth={2.4} strokeLinecap="round" />
            <line x1={x} y1={y} x2={x + 7} y2={y + 9} stroke={i % 2 ? '#2f6b42' : '#3f7d4f'} strokeWidth={2.4} strokeLinecap="round" />
          </g>
        );
      })}
      {[[92, 72], [156, 64], [214, 60]].map(([x, y], i) => (
        <g key={i}>
          <line x1={x} y1={y - 6} x2={x} y2={y} stroke="#e9d9a6" strokeWidth={1} />
          <circle cx={x} cy={y + 5} r={6} fill={i === 1 ? '#f1c64a' : '#e23b4a'} />
          <circle cx={x - 2} cy={y + 3} r={1.6} fill="#fff" opacity={0.7} />
        </g>
      ))}
    </>
  );
}

export function SeasonDecor({ season }: { season: Season | null }) {
  if (!season || season.deco === 'none') return null;
  const flakes = season.deco === 'pine' || season.deco === 'snow';
  // Clipped by its own box (not the bar's), so menus that open below the bar are never cut off.
  // The bar sets `isolation: isolate`; z-index -1 keeps this behind the bar's text but above its background.
  return (
    <span aria-hidden="true" style={{ position: 'absolute', inset: 0, overflow: 'hidden', borderRadius: 'inherit', pointerEvents: 'none', zIndex: -1 }}>
    <svg focusable="false" viewBox="0 0 280 80" preserveAspectRatio="xMaxYMax meet"
      style={{ position: 'absolute', right: 0, bottom: 0, height: '100%', width: 'min(48%, 320px)' }}>
      {flakes && (
        <>
          <Snow x={70} y={14} r={4} o={0.55} /><Snow x={132} y={26} r={3} o={0.4} /><Snow x={190} y={12} r={5} o={0.5} />
          <Snow x={238} y={30} r={3} o={0.35} /><Snow x={262} y={10} r={4} o={0.45} /><Snow x={104} y={40} r={2.5} o={0.3} />
        </>
      )}
      {season.deco === 'pine' && <Pine s={season} />}
      {season.deco === 'confetti' && [[60, 20], [110, 50], [150, 18], [200, 44], [240, 22], [260, 56]].map(([x, y], i) => (
        <rect key={i} x={x} y={y} width={7} height={3} rx={1} fill={i % 2 ? season.accent2 : '#fff'} opacity={0.8} transform={`rotate(${i * 37} ${x} ${y})`} />
      ))}
      {season.deco === 'hearts' && [[150, 40, 1], [205, 22, 0.8], [250, 50, 1.2]].map(([x, y, k], i) => (
        <path key={i} transform={`translate(${x} ${y}) scale(${k})`} d="M0 6 C-8 -2,-14 6,0 16 C14 6,8 -2,0 6Z" fill="#fff" opacity={0.55} />
      ))}
      {(season.deco === 'leaves' || season.deco === 'flowers') && [[140, 44], [192, 24], [236, 50], [262, 22]].map(([x, y], i) => (
        season.deco === 'leaves'
          ? <path key={i} transform={`translate(${x} ${y}) rotate(${i * 50})`} d="M0 -9 C7 -4,7 4,0 9 C-7 4,-7 -4,0 -9Z" fill={i % 2 ? season.accent2 : '#f4b860'} opacity={0.75} />
          : <g key={i} transform={`translate(${x} ${y})`} opacity={0.75}>{[0, 72, 144, 216, 288].map((a) => <ellipse key={a} cx={0} cy={-5} rx={3} ry={5} fill="#fff" transform={`rotate(${a})`} />)}<circle r={2.5} fill={season.accent2} /></g>
      ))}
    </svg>
    </span>
  );
}
