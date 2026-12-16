/**
 * rt437 — the season on the salon's admin screens, beyond the band (rt434):
 * the menu's "current page" pill and accents take the season's colour, and
 * at Christmas the menu gets a garland along its top and a Santa hat on the
 * logo. Only colour and light decoration: layout, text and contrast stay as
 * they are, in light and dark mode alike.
 */
import type { Season } from './season';

const svg = (s: string) => `url("data:image/svg+xml,${encodeURIComponent(s)}")`;

/** A strip of fir with baubles, tiled along the top edge of the menu. */
function garland(a: string, b: string): string {
  const needles = Array.from({ length: 14 }, (_, i) => {
    const x = 4 + i * 9; const y = 9 + Math.sin(i * 0.9) * 2;
    return `<line x1="${x}" y1="${y}" x2="${x - 6}" y2="${y - 6}" stroke="#2f6b42" stroke-width="2.2" stroke-linecap="round"/><line x1="${x}" y1="${y}" x2="${x + 5}" y2="${y + 7}" stroke="#3f7d4f" stroke-width="2.2" stroke-linecap="round"/>`;
  }).join('');
  return svg(`<svg xmlns="http://www.w3.org/2000/svg" width="126" height="30" viewBox="0 0 126 30"><path d="M0 9 Q31 15 63 9 T126 9" stroke="#285c37" stroke-width="2.4" fill="none"/>${needles}<line x1="30" y1="12" x2="30" y2="17" stroke="#d8c98f"/><circle cx="30" cy="21" r="4.6" fill="${a}"/><circle cx="28.6" cy="19.6" r="1.2" fill="#fff" opacity=".7"/><line x1="92" y1="11" x2="92" y2="15" stroke="#d8c98f"/><circle cx="92" cy="19" r="4.2" fill="${b}"/><circle cx="90.8" cy="17.8" r="1.1" fill="#fff" opacity=".7"/></svg>`);
}

/** A small Santa hat that sits on the logo's top-right. */
const SANTA_HAT = svg(`<svg xmlns="http://www.w3.org/2000/svg" width="40" height="34" viewBox="0 0 40 34"><path d="M6 26 C10 10 22 4 32 9 C27 12 25 18 27 26Z" fill="#c8202f"/><rect x="3" y="24" width="27" height="7" rx="3.5" fill="#fff"/><circle cx="33" cy="9" r="4.2" fill="#fff"/></svg>`);

/** A few snowflakes, faint, low in the menu. */
const SNOW = svg(`<svg xmlns="http://www.w3.org/2000/svg" width="180" height="160" viewBox="0 0 180 160" stroke="#9fb3cc" stroke-width="1.2" stroke-linecap="round" fill="none" opacity=".5">${[[24, 30, 5], [120, 18, 4], [70, 80, 6], [150, 96, 4], [36, 128, 4], [110, 140, 5]].map(([x, y, r]) => `<g transform="translate(${x} ${y})"><line x1="-${r}" y1="0" x2="${r}" y2="0"/><line x1="-${r}" y1="0" x2="${r}" y2="0" transform="rotate(60)"/><line x1="-${r}" y1="0" x2="${r}" y2="0" transform="rotate(120)"/></g>`).join('')}</svg>`);

function darker(hex: string, k = 0.25): string {
  const n = parseInt(hex.replace('#', ''), 16);
  const f = (c: number) => Math.round(c * (1 - k)).toString(16).padStart(2, '0');
  return `#${f((n >> 16) & 255)}${f((n >> 8) & 255)}${f(n & 255)}`;
}

/** Extra CSS for the classic menu (classes from SalonShell's SN_CSS). Empty when no season. */
export function seasonAdminCss(s: Season | null): string {
  if (!s) return '';
  const a = s.accent; const d = darker(a); const dd = darker(a, 0.42);
  let css = `
.sn-band.on,.sn-row.on{background:linear-gradient(135deg,${a},${d} 55%,${dd})!important;box-shadow:0 8px 18px ${a}59!important}
.on .sn-count{color:${d}}
.sn-lang button[aria-pressed="true"]{background:${d}}
.sn-wm b span{color:${a}}`;
  if (s.key === 'christmas' || s.key === 'newyear' || s.key === 'winter') {
    css += `
.sn-side::after{content:"";position:absolute;left:0;right:0;bottom:0;height:220px;background:${SNOW} repeat-x left bottom;pointer-events:none;opacity:.55}`;
  }
  if (s.key === 'christmas') {
    css += `
.sn-side::before,.sn-top::after{content:"";position:absolute;left:0;right:0;height:30px;background:${garland(a, s.accent2 === '#1f6b45' ? '#f1c64a' : s.accent2)} repeat-x left top;pointer-events:none;z-index:1}
.sn-side::before{top:0}
.sn-top::after{top:100%;height:22px;background-size:auto 22px;opacity:.9}
.sn-mk{position:relative}
.sn-mk::after{content:"";position:absolute;top:-20px;right:-14px;width:46px;height:40px;background:${SANTA_HAT} no-repeat center/contain;transform:rotate(18deg);pointer-events:none}`;
  }
  return css;
}
