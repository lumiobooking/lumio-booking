'use client';

/**
 * rt432 / rt439 — the season's decoration for the client-facing pages. Only
 * motifs: nothing here moves a button, a line of text or the layout. It sits
 * behind the header's text (absolute, no pointer events, hidden from screen
 * readers). Christmas (rt439, the approved mockup): string lights along the
 * top edge, slow snow, a fir garland along the bottom edge, a Santa hat on the
 * logo, holly on the season line, a garland with a bow on the salon card, and
 * faint snowflakes on the page. Movement stops for people who ask their device
 * for less motion.
 */
import type { Season } from '../lib/season';

function Snow({ x, y, r, o }: { x: number; y: number; r: number; o: number }) {
  return (
    <g transform={`translate(${x} ${y})`} stroke="#fff" strokeWidth={1.2} strokeLinecap="round" opacity={o}>
      {[0, 60, 120].map((a) => <line key={a} x1={-r} y1={0} x2={r} y2={0} transform={`rotate(${a})`} />)}
    </g>
  );
}



const uri = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;

/** One repeat of the string lights: a sagging wire and four bulbs that twinkle in turn. */
function lightsTile(animated: boolean): string {
  const cols = ['#ffd166', '#ff6b6b', '#7bdcb5', '#8ecbff'];
  const bulbs = cols.map((c, i) => {
    const x = 20 + i * 40; const y = i % 2 ? 7 : 5;
    const tw = animated ? `<animate attributeName="opacity" values="1;.35;1" dur="2.6s" begin="${i * 0.6}s" repeatCount="indefinite"/>` : '';
    return `<g><ellipse cx="${x}" cy="${y + 4}" rx="5.5" ry="6" fill="${c}" opacity=".22">${tw}</ellipse><ellipse cx="${x}" cy="${y + 4}" rx="2.4" ry="3.4" fill="${c}">${tw}</ellipse><rect x="${x - 1.2}" y="${y - 0.5}" width="2.4" height="2.2" rx=".8" fill="#3a2a20"/></g>`;
  }).join('');
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="18" viewBox="0 0 160 18"><path d="M0 2 Q20 9 40 5 T80 5 T120 5 T160 2" stroke="rgba(40,10,10,.5)" stroke-width="1" fill="none"/>${bulbs}</svg>`);
}

/** One repeat of the fir garland, with a red and a gold bauble. */
function garlandTile(): string {
  let n = '';
  for (let i = 0; i < 12; i++) {
    const x = i * 8 + 4; const y = 8 + Math.sin(i * 0.7) * 1.5;
    n += `<line x1="${x}" y1="${y.toFixed(1)}" x2="${x - 5}" y2="${(y - 5).toFixed(1)}" stroke="#2f6b42" stroke-width="2" stroke-linecap="round"/><line x1="${x}" y1="${y.toFixed(1)}" x2="${x + 4}" y2="${(y + 6).toFixed(1)}" stroke="#3f8a55" stroke-width="2" stroke-linecap="round"/>`;
  }
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="22" viewBox="0 0 96 22">${n}<circle cx="22" cy="15" r="3.6" fill="#e23b4a"/><circle cx="70" cy="15" r="3.6" fill="#f1c64a"/></svg>`);
}

/** Faint snowflakes for the page behind the booking form. */
export const SNOW_PATTERN = uri(`<svg xmlns="http://www.w3.org/2000/svg" width="140" height="140"><g stroke="#dde3ee" stroke-width="1.2" stroke-linecap="round"><path d="M24 16v12M18 22h12M20 18l8 8M28 18l-8 8"/><path d="M100 84v10M95 89h10M96.5 85.5l7 7M103.5 85.5l-7 7"/></g></svg>`);

const FLAKES = [[4, 9, 10, 0], [12, 12, 8, 4], [21, 11, 12, 2], [30, 14, 9, 7], [39, 10, 10, 1], [47, 13, 8, 5], [55, 12, 11, 3], [63, 9, 9, 8], [71, 15, 10, 6], [79, 11, 8, 2], [87, 13, 12, 9], [95, 10, 9, 4]];
const XMAS_CSS = `
.lb-flake{position:absolute;top:-14px;color:#fff;opacity:.75;line-height:1;animation:lb-fall linear infinite}
@keyframes lb-fall{to{transform:translateY(150px) translateX(14px) rotate(160deg)}}
@media (prefers-reduced-motion:reduce){.lb-flake{animation:none;top:auto}.lb-lights{background-image:var(--lb-lights-still)!important}}`;

function Christmas() {
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: XMAS_CSS }} />
      <span className="lb-lights" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 18, backgroundImage: lightsTile(true), backgroundRepeat: 'repeat-x', ['--lb-lights-still' as string]: lightsTile(false) } as Record<string, string | number>} />
      {FLAKES.map(([x, dur, size, delay], i) => (
        <span key={i} className="lb-flake" style={{ left: `${x}%`, fontSize: size, animationDuration: `${dur}s`, animationDelay: `-${delay}s`, }}>❄</span>
      ))}
      <span style={{ position: 'absolute', left: 0, right: 0, bottom: -3, height: 22, backgroundImage: garlandTile(), backgroundRepeat: 'repeat-x' }} />
    </>
  );
}

export function SeasonDecor({ season }: { season: Season | null }) {
  if (!season || season.deco === 'none') return null;
  if (season.deco === 'pine') {
    return (
      <span aria-hidden="true" style={{ position: 'absolute', inset: 0, overflow: 'hidden', borderRadius: 'inherit', pointerEvents: 'none', zIndex: -1 }}>
        <Christmas />
      </span>
    );
  }
  const flakes = season.deco === 'snow';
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

/** A small Santa hat for the salon's logo (Christmas only). Place inside a relatively positioned box. */
export function SantaHat({ size = 26 }: { size?: number }) {
  return (
    <svg aria-hidden="true" width={size * 1.15} height={size} viewBox="0 0 40 34" style={{ position: 'absolute', top: -size * 0.5, right: -size * 0.42, transform: 'rotate(18deg)', pointerEvents: 'none', zIndex: 1 }}>
      <path d="M6 26 C10 10 22 4 32 9 C27 12 25 18 27 26Z" fill="#d1283a" /><rect x="3" y="24" width="27" height="7" rx="3.5" fill="#fff" /><circle cx="33" cy="9" r="4.2" fill="#fff" />
    </svg>
  );
}

/** The mark at the start of the season line: holly at Christmas, a small diamond otherwise. */
export function SeasonMark({ season }: { season: Season }) {
  if (season.deco === 'pine') {
    return (
      <svg aria-hidden="true" width="22" height="18" viewBox="0 0 22 18" style={{ flexShrink: 0 }}>
        <path d="M2 9 C5 3 9 3 11 8 C8 8 6 11 7 15 C4 14 2 12 2 9Z" fill="#2f7a4a" /><path d="M20 9 C17 3 13 3 11 8 C14 8 16 11 15 15 C18 14 20 12 20 9Z" fill="#3f8a55" />
        <circle cx="9.5" cy="9" r="2.4" fill="#d1283a" /><circle cx="12.5" cy="9" r="2.4" fill="#e23b4a" /><circle cx="11" cy="11.4" r="2.4" fill="#b01e30" />
      </svg>
    );
  }
  return <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 2, background: season.accent2, transform: 'rotate(45deg)', flexShrink: 0 }} />;
}

/** A garland with a bow across the top edge of a card (Christmas only). Place inside a relatively positioned box. */
export function SeasonCardTop({ season }: { season: Season | null }) {
  if (!season || season.deco !== 'pine') return null;
  return (
    <span aria-hidden="true" style={{ position: 'absolute', left: 14, right: 14, top: -8, height: 22, pointerEvents: 'none', zIndex: 2, backgroundImage: garlandTile(), backgroundRepeat: 'repeat-x' }}>
      <svg width="52" height="24" viewBox="0 0 86 40" style={{ position: 'absolute', left: '50%', top: -2, transform: 'translateX(-50%)' }}>
        <path d="M43 20 C30 2 8 6 14 20 C8 34 30 38 43 20Z" fill="#d1283a" /><path d="M43 20 C56 2 78 6 72 20 C78 34 56 38 43 20Z" fill="#b01e30" /><circle cx="43" cy="20" r="7" fill="#8e1324" />
      </svg>
    </span>
  );
}
