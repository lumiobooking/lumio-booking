'use client';

import { useEffect } from 'react';

/**
 * rt526 — the salon's gift card, drawn like a real card: bank-card ratio,
 * foil lettering, guilloché, a thin gold rim. One face for every place a card
 * shows (client wallet, gift card page, issue preview, the till).
 *
 * Text on the face stays in English by default (US/CA/AU salons); pass
 * `vi` for Vietnamese salons. Sizes are container units, so the same face
 * reads right at 180px (a list) and at 600px (a preview).
 */
export type GiftTheme = 'noir' | 'champ' | 'rose' | 'emer';
export const GIFT_THEMES: { key: GiftTheme; swatch: string; vi: string; en: string }[] = [
  { key: 'noir', swatch: '#151310', vi: 'Đen nhũ vàng', en: 'Noir' },
  { key: 'champ', swatch: '#e8dcc4', vi: 'Ngà sâm panh', en: 'Champagne' },
  { key: 'rose', swatch: '#2a1a1c', vi: 'Vàng hồng', en: 'Rose' },
  { key: 'emer', swatch: '#0f2a23', vi: 'Lục bảo', en: 'Emerald' },
];
export function asGiftTheme(v: unknown): GiftTheme {
  return GIFT_THEMES.some((t) => t.key === v) ? (v as GiftTheme) : 'noir';
}

const FONT_HREF = 'https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@1,500;1,600&family=Bodoni+Moda:opsz,wght@6..96,600&family=Cinzel:wght@500;600&family=DM+Mono:wght@500&display=swap';

const CSS = `
.lgc{container-type:inline-size;position:relative;width:100%;aspect-ratio:1.586;border-radius:clamp(10px,5.5cqw,18px);overflow:hidden;isolation:isolate;
  --gold1:#f7e7b4;--gold2:#d4ae5a;--gold3:#8c6a2c;color:var(--gold1);
  box-shadow:0 1px 0 rgba(255,255,255,.08) inset,0 22px 40px -18px rgba(20,14,4,.55),0 6px 14px rgba(20,14,4,.18)}
.lgc::before{content:"";position:absolute;inset:0;z-index:-2;background:var(--base)}
.lgc::after{content:"";position:absolute;inset:0;z-index:-1;opacity:.5;pointer-events:none;
  background:repeating-radial-gradient(circle at 115% -10%,transparent 0 9px,rgba(255,255,255,.035) 9px 10px),
   repeating-radial-gradient(circle at -20% 120%,transparent 0 11px,rgba(255,255,255,.03) 11px 12px),
   linear-gradient(115deg,transparent 38%,rgba(255,255,255,.10) 48%,transparent 58%)}
.lgc .lgc-rim{position:absolute;inset:2.2cqw;border-radius:clamp(7px,4cqw,13px);border:1px solid rgba(232,203,135,.28)}
.lgc .lgc-top{position:absolute;left:7%;right:7%;top:10%;display:flex;justify-content:space-between;align-items:flex-start}
.lgc .lgc-mono{width:15%;aspect-ratio:1;border-radius:50%;display:grid;place-items:center;border:1.5px solid var(--gold2);
  font:600 7.5cqw/1 "Cinzel",Georgia,serif;background:radial-gradient(circle at 35% 30%,rgba(255,255,255,.12),transparent 60%)}
.lgc .lgc-foil{background-image:linear-gradient(100deg,var(--gold1) 0%,var(--gold2) 35%,#fff3cf 50%,var(--gold2) 65%,var(--gold3) 100%);-webkit-background-clip:text;background-clip:text;color:transparent}
.lgc .lgc-label{font:600 3.4cqw/1 "Cinzel",Georgia,serif;letter-spacing:.3em;text-transform:uppercase;text-align:right}
.lgc .lgc-label small{display:block;margin-top:1.8cqw;letter-spacing:.18em;font-weight:500;opacity:.75;font-size:2.8cqw}
.lgc .lgc-name{position:absolute;left:7%;right:7%;top:40%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font:italic 600 10cqw/1.15 "Playfair Display",Georgia,serif}
.lgc .lgc-bal{position:absolute;right:7%;bottom:12%;text-align:right}
.lgc .lgc-bal b{display:block;font:600 11.5cqw/1 "Bodoni Moda",Didot,Georgia,serif;font-variant-numeric:lining-nums tabular-nums}
.lgc .lgc-bal span{display:block;margin-top:1cqw;font:500 3cqw/1 system-ui,sans-serif;letter-spacing:.24em;text-transform:uppercase;opacity:.75}
.lgc .lgc-code{position:absolute;left:7%;bottom:12%;font:500 3.9cqw/1.3 "DM Mono",ui-monospace,Menlo,monospace;letter-spacing:.2em;max-width:48%;white-space:nowrap;overflow:hidden}
.lgc .lgc-code small{display:block;font:600 2.7cqw/1 "Cinzel",Georgia,serif;letter-spacing:.2em;opacity:.65;margin-bottom:1.6cqw}
.lgc.noir{--base:radial-gradient(120% 140% at 85% 0%,#2b2620 0%,#121110 45%,#070706 100%)}
.lgc.champ{--base:radial-gradient(130% 140% at 80% 0%,#fffaf0 0%,#efe4cf 55%,#dccaa6 100%);--gold1:#6e5220;--gold2:#a8853f;--gold3:#5a4116;color:#5a4116}
.lgc.champ .lgc-rim{border-color:rgba(120,90,40,.28)}
.lgc.champ .lgc-foil{background-image:linear-gradient(100deg,#5a4116,#a8853f 40%,#d9bd7a 52%,#a8853f 64%,#5a4116)}
.lgc.rose{--base:radial-gradient(130% 140% at 85% 0%,#3a2427 0%,#1d1314 55%,#0e0909 100%);--gold1:#f6d5c8;--gold2:#d59a86;--gold3:#8e5a4b}
.lgc.emer{--base:radial-gradient(130% 140% at 85% 0%,#14352c 0%,#0b1f1a 55%,#06110e 100%)}
.lgc.dim{filter:grayscale(.7);opacity:.55}
`;

let injected = false;
function useGiftCardStyles() {
  useEffect(() => {
    if (injected || typeof document === 'undefined') return;
    injected = true;
    const st = document.createElement('style');
    st.setAttribute('data-lumio', 'gift-card');
    st.textContent = CSS;
    document.head.appendChild(st);
    if (!document.querySelector(`link[href="${FONT_HREF}"]`)) {
      const l = document.createElement('link');
      l.rel = 'stylesheet'; l.href = FONT_HREF;
      document.head.appendChild(l);
    }
  }, []);
}

/** "LUMI4821K7Q" → "LUMI · 4821 · K7Q"; masked → "•••• K7Q". */
export function cardCodeShown(code: string, masked = false): string {
  const c = String(code || '').toUpperCase();
  if (masked) return c.length > 4 ? `•••• ${c.slice(-4)}` : c;
  return c.length >= 9 ? (c.match(/.{1,4}/g) ?? [c]).join(' · ') : c;
}

export function GiftCardFace({ theme, shop, name, amount, code, masked = false, label, sub, vi = false, dim = false, ariaLabel }: {
  theme: GiftTheme;
  shop: string;
  /** Big line on the card: the salon name (default) or the holder in a list. */
  name?: string;
  /** Already formatted, e.g. "$92.50". */
  amount: string;
  code?: string | null;
  masked?: boolean;
  /** Under the amount: Balance / Value. */
  label?: string;
  /** Under "GIFT CARD"; hidden when the card is small. */
  sub?: string | null;
  vi?: boolean;
  dim?: boolean;
  ariaLabel?: string;
}) {
  useGiftCardStyles();
  const initial = (shop.trim()[0] || 'L').toUpperCase();
  return (
    <div className={`lgc ${theme}${dim ? ' dim' : ''}`} role="img" aria-label={ariaLabel ?? `${vi ? 'Thẻ quà' : 'Gift card'} ${shop} ${amount}`}>
      <div className="lgc-rim" />
      <div className="lgc-top">
        <div className="lgc-mono lgc-foil">{initial}</div>
        <div className="lgc-label lgc-foil">Gift Card{sub ? <small>{sub}</small> : null}</div>
      </div>
      <div className="lgc-name lgc-foil">{name || shop}</div>
      {code ? <div className="lgc-code lgc-foil"><small>{vi ? 'Mã thẻ' : 'Card No.'}</small>{cardCodeShown(code, masked)}</div> : null}
      <div className="lgc-bal lgc-foil"><b>{amount}</b>{label ? <span>{label}</span> : null}</div>
    </div>
  );
}
