/**
 * The sidebar's icon set — one hand, one weight, one grid.
 *
 * WHY NOT EMOJI (what was there before)
 *
 * Emoji are pictures drawn by the operating system: Windows, macOS and Android
 * each render a different 🗓, at a different visual size, in colours no theme
 * can touch. Nineteen of them stacked in a sidebar look like nineteen stickers
 * from nineteen sheets — the exact "lộn xộn, giống AI" the owner named. Every
 * serious product (Fresha, Linear, KiotViet) draws its nav icons as line art
 * in ONE stroke weight that inherits `currentColor`, so the icon obeys the
 * theme, the hover state and the active state like text does.
 *
 * WHY HAND-DRAWN AND NOT A LIBRARY
 *
 * lucide-react would be the normal answer, but it is not in the dependency
 * tree and the icons below are 24×24 outlines a few paths each — cheaper to
 * own than to add a package for. All on the same 24 grid, stroke 1.7, round
 * caps, so they read as one family.
 */

import { iconFor, uiIndustry } from '../lib/ui-industry';

const P: Record<string, React.ReactNode> = {
  office: <><rect x="3" y="8.5" width="18" height="12.5" rx="2.5" /><path d="M8.5 8.5V6.5a3.5 3.5 0 0 1 7 0v2" /><circle cx="9" cy="14" r="1.3" /><circle cx="15" cy="14" r="1.3" /><path d="M8.5 18h7" /></>,
  home: <><path d="M3 10.5 12 3l9 7.5" /><path d="M5.5 8.8V21h13V8.8" /><path d="M9.5 21v-6h5v6" /></>,
  calendar: <><rect x="3.5" y="5" width="17" height="16" rx="2.5" /><path d="M3.5 10h17M8 2.8V7M16 2.8V7" /></>,
  calendarCheck: <><rect x="3.5" y="5" width="17" height="16" rx="2.5" /><path d="M3.5 10h17M8 2.8V7M16 2.8V7" /><path d="m8.8 15.3 2.2 2.2 4.2-4.3" /></>,
  walk: <><circle cx="13" cy="4.5" r="2" /><path d="M10 20.5 12 15l-2-3 1-5 4 2 3 1.5" /><path d="m12 15 3 2 1 3.5M10 9.5 7 12l-2 1" /></>,
  pulse: <path d="M3 12h4l2.5-6 4 12L16 12h5" />,
  utensils: <><path d="M7 3v7c0 1.2-.9 2-2 2s-2-.8-2-2V3M5 12v9" /><path d="M14 3v18M14 3c3 0 5 2.5 5 6v4h-5" /></>,
  bowl: <><path d="M4 12h16a8 8 0 0 1-16 0Z" /><path d="M9 8c0-1.5 1-1.5 1-3M14 8c0-1.5 1-1.5 1-3" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7v5.2l3.4 2" /></>,
  receipt: <><path d="M6 3h12v18l-2-1.4L14 21l-2-1.4L10 21l-2-1.4L6 21V3Z" /><path d="M9.5 8h5M9.5 12h5" /></>,
  clipboard: <><rect x="5" y="4.5" width="14" height="16.5" rx="2" /><path d="M9 4.5a3 3 0 0 1 6 0M9 10.5h6M9 14.5h6" /></>,
  users: <><circle cx="9" cy="8.5" r="3.2" /><path d="M3.5 19.5c0-3 2.5-5 5.5-5s5.5 2 5.5 5" /><path d="M15.5 5.8a3.2 3.2 0 0 1 0 5.9M17 14.8c2.1.6 3.5 2.3 3.5 4.7" /></>,
  sparkle: <><path d="M12 4l1.8 4.6L18.5 10l-4.7 1.7L12 16.5l-1.8-4.8L5.5 10l4.7-1.4L12 4Z" /><path d="M18.5 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2Z" /></>,
  bag: <><path d="M5.5 8h13l-1 13h-11l-1-13Z" /><path d="M9 10.5V6.8a3 3 0 0 1 6 0v3.7" /></>,
  // rt436: bán thêm — a basket with a plus.
  upsell: <><path d="M4 9h16l-1.6 9.2a2 2 0 0 1-2 1.8H7.6a2 2 0 0 1-2-1.8Z" /><path d="M8.5 9 11 4M15.5 9 13 4" /><path d="M12 12.5v4M10 14.5h4" /></>,
  // rt462: a phone with a QR square.
  qrPhone: <><rect x="6" y="2.5" width="12" height="19" rx="2.5" /><path d="M9 7h2.5v2.5H9ZM12.5 7H15v2.5h-2.5ZM9 10.5h2.5V13H9ZM13 11h2M13 13h1.5" /><path d="M10.5 18.5h3" /></>,
  tag: <><path d="M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7l8.3 8.3a1.4 1.4 0 0 1 0 2l-6.2 6.2a1.4 1.4 0 0 1-2 0Z" /><circle cx="8" cy="8" r="1.6" /></>,
  gift: <><rect x="4" y="10" width="16" height="11" rx="1.5" /><path d="M4 13.5h16M12 10v11M12 10c-4.5 0-5.5-2-5.5-3.5a2 2 0 0 1 4-.5c.4.9 1 2.4 1.5 4 .5-1.6 1.1-3.1 1.5-4a2 2 0 0 1 4 .5C17.5 8 16.5 10 12 10Z" /></>,
  scissors: <><circle cx="6.5" cy="6.5" r="2.5" /><circle cx="6.5" cy="17.5" r="2.5" /><path d="m8.7 8 11.8 8.5M8.7 16 20.5 7.5" /></>,
  chair: <><path d="M6.5 12V5.5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2V12" /><path d="M4.5 15.5a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v2h-15v-2ZM6 17.5v3M18 17.5v3" /></>,
  megaphone: <><path d="M4 10.5v3.5h3l7.5 4.5v-13L7 10H4Z" /><path d="M18 9.5a4 4 0 0 1 0 5.5M7.5 14.5 9 20" /></>,
  chart: <><path d="M4 20.5h16.5" /><path d="M7 20.5V12M12 20.5V6.5M17 20.5V9.5" /></>,
  pie: <><path d="M12 3.5a8.5 8.5 0 1 0 8.5 8.5H12V3.5Z" /><path d="M15 3.9A8.5 8.5 0 0 1 20.1 9H15V3.9Z" /></>,
  mail: <><rect x="3.5" y="5.5" width="17" height="13.5" rx="2" /><path d="m4.5 7.5 7.5 6 7.5-6" /></>,
  heart: <path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.3a4.3 4.3 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20Z" />,
  // rt647: "Gửi ảnh cho Lumio" — a camera
  camera: <><path d="M4 8h3.2l1.5-2.5h6.6L16.8 8H20v11H4V8Z" /><circle cx="12" cy="13.2" r="3.4" /></>,
  star: <path d="m12 3.8 2.6 5.2 5.8.8-4.2 4.1 1 5.7-5.2-2.7-5.2 2.7 1-5.7L3.6 9.8l5.8-.8L12 3.8Z" />,
  check: <><circle cx="12" cy="12" r="8.5" /><path d="m8.3 12.2 2.5 2.6 4.9-5.4" /></>,
  chat: <path d="M4 5.5h16v11H10l-4.5 4v-4H4v-11Z" />,
  inboxTray: <><path d="M4 4.5h16V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19V4.5Z" /><path d="M4 13h4.5c0 1.6 1.5 3 3.5 3s3.5-1.4 3.5-3H20" /></>,
  bot: <><rect x="4.5" y="8" width="15" height="11" rx="3" /><path d="M12 8V4.5M12 4.5a1.3 1.3 0 1 0-.01 0Z" /><circle cx="9" cy="13" r="1" fill="currentColor" stroke="none" /><circle cx="15" cy="13" r="1" fill="currentColor" stroke="none" /><path d="M9.5 16.2h5" /></>,
  phone: <path d="M5 4.5C5 3.7 5.7 3 6.5 3h2L10 7.5 8 9c.9 2.4 2.7 4.2 5 5l1.5-2 4.5 1.5v2c0 .8-.7 1.5-1.5 1.5C10 17 7 14 5 6.5v-2Z" />,
  dollar: <><circle cx="12" cy="12" r="8.5" /><path d="M15 9.3c-.5-1-1.6-1.6-3-1.6-1.7 0-2.8.9-2.8 2.1 0 3 6 1.5 6 4.4 0 1.3-1.3 2.2-3.2 2.2-1.5 0-2.7-.7-3.2-1.7M12 6.2v11.6" /></>,
  card: <><rect x="3.5" y="6" width="17" height="12.5" rx="2" /><path d="M3.5 10h17M7 15h4" /></>,
  fileText: <><path d="M6.5 3h8L19 7.5V21h-12.5V3Z" /><path d="M14 3v5h5M9.5 12h5M9.5 15.5h5" /></>,
  trendUp: <><path d="M4 18.5 10 12l3.5 3.5L20 9" /><path d="M15.5 9H20v4.5" /></>,
  banknote: <><rect x="3.5" y="7" width="17" height="10.5" rx="1.8" /><circle cx="12" cy="12.2" r="2.4" /><path d="M6.5 10v.01M17.5 14.4v.01" /></>,
  box: <><path d="m12 3 8 4.2v9.6L12 21l-8-4.2V7.2L12 3Z" /><path d="m4.3 7.5 7.7 4 7.7-4M12 11.5V21" /></>,
  bell: <><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.8 2H4.2l1.8-2Z" /><path d="M10 20.5a2 2 0 0 0 4 0" /></>,
  puzzle: <path d="M10 4.5a1.8 1.8 0 1 1 3.6 0H17a1.5 1.5 0 0 1 1.5 1.5v3.2a1.8 1.8 0 1 0 0 3.6V16a1.5 1.5 0 0 1-1.5 1.5h-3.2a1.8 1.8 0 1 0-3.6 0H7A1.5 1.5 0 0 1 5.5 16v-3.4a1.8 1.8 0 1 1 0-3.6V6A1.5 1.5 0 0 1 7 4.5h3Z" />,
  plug: <><path d="M9 3.5V8M15 3.5V8" /><path d="M6.5 8h11v3.5A5.5 5.5 0 0 1 12 17a5.5 5.5 0 0 1-5.5-5.5V8ZM12 17v4" /></>,
  // The old gear read as a sun at 17px; a toothed cog reads as settings.
  gear: <><circle cx="12" cy="12" r="2.8" /><path d="M10.4 3.5h3.2l.5 2.4 1.7 1 2.3-.8 1.6 2.8-1.8 1.6v2l1.8 1.6-1.6 2.8-2.3-.8-1.7 1-.5 2.4h-3.2l-.5-2.4-1.7-1-2.3.8-1.6-2.8 1.8-1.6v-2L4.3 8.9l1.6-2.8 2.3.8 1.7-1 .5-2.4Z" /></>,
  trash: <><path d="M5 6.5h14M9.5 6.5V4.5h5v2M7 6.5 8 21h8l1-14.5" /><path d="M10.2 10.5v6.5M13.8 10.5v6.5" /></>,

  // ── 2026-10: one icon per screen (no two screens share one), drawn for a nail salon ──
  // Areas of the new rail
  store: <><path d="M4 9.5 5.6 4.5h12.8L20 9.5" /><path d="M4 9.5c0 1.5 1.2 2.6 2.7 2.6s2.6-1.1 2.6-2.6c0 1.5 1.2 2.6 2.7 2.6s2.7-1.1 2.7-2.6c0 1.5 1.1 2.6 2.6 2.6S20 11 20 9.5" /><path d="M5.5 12v8.5h13V12M10 20.5v-5h4v5" /></>,
  tooth: <><path d="M7.2 3.5c-2.3 0-3.7 1.9-3.7 4.4 0 2 .8 3.3 1.4 5 .6 1.8.7 4 1.3 6 .4 1.3 1 2.1 1.9 2.1 1.3 0 1.4-2 1.7-3.8.3-1.6.8-2.7 1.9-2.7h.6c1.1 0 1.6 1.1 1.9 2.7.3 1.8.4 3.8 1.7 3.8.9 0 1.5-.8 1.9-2.1.6-2 .7-4.2 1.3-6 .6-1.7 1.4-3 1.4-5 0-2.5-1.4-4.4-3.7-4.4-1.9 0-2.9 1.1-4.8 1.1S9.1 3.5 7.2 3.5Z" /></>,
  nailPolish: <><rect x="9.5" y="2.8" width="5" height="5.4" rx="1" /><path d="M6.8 11.4a3.2 3.2 0 0 1 3.2-3.2h4a3.2 3.2 0 0 1 3.2 3.2V19a2 2 0 0 1-2 2H8.8a2 2 0 0 1-2-2v-7.6Z" /><path d="M9.8 12.5v5" /></>,
  wallet: <><path d="M17 7.5V5.8A1.3 1.3 0 0 0 15.5 4.5L5.3 6.4A1.6 1.6 0 0 0 4 8" /><rect x="4" y="7.5" width="16" height="12.5" rx="2" /><path d="M20 11.5h-3.5a2 2 0 0 0 0 4H20" /></>,
  cog: <><circle cx="12" cy="12" r="2.8" /><path d="M10.4 3.5h3.2l.5 2.4 1.7 1 2.3-.8 1.6 2.8-1.8 1.6v2l1.8 1.6-1.6 2.8-2.3-.8-1.7 1-.5 2.4h-3.2l-.5-2.4-1.7-1-2.3.8-1.6-2.8 1.8-1.6v-2L4.3 8.9l1.6-2.8 2.3.8 1.7-1 .5-2.4Z" /></>,
  // Operations
  calendarDays: <><rect x="3.5" y="5" width="17" height="16" rx="2.5" /><path d="M3.5 10h17M8 2.8V7M16 2.8V7" /><circle cx="8" cy="13.6" r=".9" fill="currentColor" stroke="none" /><circle cx="12" cy="13.6" r=".9" fill="currentColor" stroke="none" /><circle cx="16" cy="13.6" r=".9" fill="currentColor" stroke="none" /><circle cx="8" cy="17.3" r=".9" fill="currentColor" stroke="none" /><circle cx="12" cy="17.3" r=".9" fill="currentColor" stroke="none" /></>,
  hourglass: <><path d="M6.5 3.5h11M6.5 20.5h11" /><path d="M8 3.5c0 4 4 5.3 4 8.5s-4 4.5-4 8.5M16 3.5c0 4-4 5.3-4 8.5s4 4.5 4 8.5" /><path d="M10 18.5h4" /></>,
  register: <><rect x="4" y="11" width="16" height="9.5" rx="1.8" /><path d="M7 11V5.3A1.3 1.3 0 0 1 8.3 4h7.4A1.3 1.3 0 0 1 17 5.3V11" /><path d="M9.5 7.5h5M8 14.2h.01M12 14.2h.01M16 14.2h.01M8 17.3h8" /></>,
  // Clients & catalog
  thumbs: <><path d="M7.5 10.5v9.5h-3v-9.5h3Z" /><path d="M7.5 10.5 11 4.3a1.7 1.7 0 0 1 3.1 1.2l-.7 4h5a1.8 1.8 0 0 1 1.8 2.1l-1.3 6.8a2 2 0 0 1-2 1.6H7.5" /></>,
  userBadge: <><circle cx="10" cy="8" r="3.3" /><path d="M3.8 19.5c0-3.2 2.8-5.4 6.2-5.4 1.2 0 2.3.3 3.2.7" /><rect x="14.5" y="13.5" width="6.5" height="7" rx="1.3" /><path d="M16.5 16.4h2.5M16.5 18.4h1.6" /></>,
  // Marketing & AI
  wand: <><path d="m4 20 10.5-10.5" /><path d="m12.8 7.8 3.4 3.4" /><path d="M17.5 3v3M16 4.5h3M20.5 9.5v2.2M19.4 10.6h2.2M9.5 3.5v2M8.5 4.5h2" /></>,
  film: <><rect x="3" y="5" width="14" height="14" rx="2.5" /><path d="m17 10 4-2.5v9L17 14" /><path d="m8.5 9.5 3.5 2.5-3.5 2.5z" /></>,
  share: <><circle cx="6.5" cy="12" r="2.5" /><circle cx="17.5" cy="6" r="2.5" /><circle cx="17.5" cy="18" r="2.5" /><path d="m8.7 10.8 6.6-3.6M8.7 13.2l6.6 3.6" /></>,
  docCheck: <><path d="M6.5 3h8L19 7.5V21h-12.5V3Z" /><path d="M14 3v5h5" /><path d="m9.3 14.6 2 2 3.8-4.1" /></>,
  formSign: <><rect x="5" y="4.5" width="14" height="16.5" rx="2" /><path d="M9 4.5V3h6v1.5" /><path d="M8.5 10h7M8.5 13.2h4.5" /><path d="M8.3 17.8c1-1.4 1.9-1.4 2.4-.3.4.9 1.1.9 1.8-.1l.9-1" /></>,
  award: <><circle cx="12" cy="9" r="5.5" /><circle cx="12" cy="9" r="2.2" /><path d="m9 13.7-1.5 7.3 4.5-2.4 4.5 2.4-1.5-7.3" /></>,
  starChat: <><path d="M4 5h16v11.5h-9.5L6 20.5v-4H4V5Z" /><path d="m12 7.6 1.1 2.2 2.4.3-1.8 1.7.5 2.4-2.2-1.2-2.2 1.2.5-2.4-1.8-1.7 2.4-.3L12 7.6Z" /></>,
  // The salon's one AI brain: two hemispheres with a spark.
  brain: <><path d="M9.5 4.5a3 3 0 0 0-3 3 3 3 0 0 0-2 5.2 3.2 3.2 0 0 0 1.8 5.6 3 3 0 0 0 5.7.2V6.3a2.6 2.6 0 0 0-2.5-1.8Z" /><path d="M14.5 4.5a3 3 0 0 1 3 3 3 3 0 0 1 2 5.2 3.2 3.2 0 0 1-1.8 5.6 3 3 0 0 1-5.7.2V6.3a2.6 2.6 0 0 1 2.5-1.8Z" /><path d="M12 6.3v12.2M7 12.5h5M12 10h5" /></>,
  headset: <><path d="M4.5 14v-2a7.5 7.5 0 0 1 15 0v2" /><rect x="3.5" y="13" width="4" height="6" rx="1.5" /><rect x="16.5" y="13" width="4" height="6" rx="1.5" /><path d="M18.5 19c0 1.3-1.5 2-4 2H13" /></>,
  // Finance & account
  terminal: <><rect x="6" y="2.8" width="12" height="18.4" rx="2.2" /><rect x="8.5" y="5.5" width="7" height="4.3" rx=".8" /><path d="M9 13.3h.01M12 13.3h.01M15 13.3h.01M9 16.6h.01M12 16.6h.01M15 16.6h.01" /></>,
  crown: <><path d="m4 8 4 3.5L12 5l4 6.5L20 8l-1.6 9.5H5.6L4 8Z" /><path d="M5.6 20.5h12.8" /></>,
  // A reception counter with the service bell on it.
  desk: <><path d="M3.5 20.5h17M5 20.5v-6h14v6" /><path d="M8 12a4 4 0 0 1 8 0M12 8V6.5M10.5 6.5h3" /></>,
  drawer: <><path d="M3.5 13.5 5.5 6h13l2 7.5" /><rect x="3.5" y="13.5" width="17" height="6.5" rx="1.5" /><path d="M10 16.7h4M8.5 9.5h7" /></>,
};

/** Is there a drawing for this name? (Unknown names fall back to the cog.) */
export const hasNavIcon = (name: string): boolean => Object.prototype.hasOwnProperty.call(P, name);

export function NavIcon({ name, size = 17 }: { name: string; size?: number }) {
  // The trade's own icon where one names the trade (nail polish → tooth for a clinic).
  const paths = P[iconFor(name, uiIndustry())] ?? P[name] ?? P.cog;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden
      style={{ flexShrink: 0, display: 'block' }}>
      {paths}
    </svg>
  );
}
