'use client';

// ---------------------------------------------------------------------------
// Customer-facing checkout display — SECOND monitor (same PC as the register).
//
// Mirrors the cashier's register in real time via BroadcastChannel — same PC,
// same browser, no internet and no server. The register (/salon/pos) posts the
// live cart + totals; this page only renders what it receives.
//
// Customer-facing → English only. Every step carries a warm, prominent Google
// review call-to-action; the paid screen makes it the hero.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef, useState, CSSProperties } from 'react';
import { DisplayFeedback } from '../../components/feedback/DisplayFeedback';
import { OrderScreen, type TotalRow } from '../../components/display/OrderScreen';
import { uiLocale } from '../../lib/datetime';

type Line = { name: string; qty: number; lineCents: number; staff?: string };
// Walk-in self check-in shares this screen: reception flips the SAME customer
// monitor into a form instead of opening a second window.
type CheckInService = { id: string; name: string; priceCents: number; durationMinutes: number; category?: { id: string; name: string } | null };
type CheckInForm = { firstName: string; lastName: string; phone: string; email: string; birthDate: string; partySize: number };
type CheckInAddon = { id: string; name: string; priceCents: number; durationMinutes: number; askAtBooking?: boolean };
type CheckIn = {
  services: CheckInService[]; form: CheckInForm; picked: string[]; done?: boolean;
  /** The add-ons of the services picked, and the ones ticked (the desk owns both). */
  addons?: CheckInAddon[]; addonPicked?: string[];
  /** When set, the screen shows a big QR instead of the form: the customer
   *  fills it in on their own phone. */
  qr?: string;
  qrTitle?: string; qrHint?: string;
};

type DisplayState = {
  status: 'idle' | 'active' | 'paid' | 'checkin';
  currency: string;
  salonName?: string;
  salonLogo?: string;
  salonAccent?: string;
  salonWelcome?: string;
  lines: Line[];
  subtotalCents: number;
  savingsCents: number;
  tipCents: number;
  taxCents: number;
  giftCents: number;
  cardFeeCents?: number;
  cardFeePct?: number;
  dueCents: number;
  paidCents?: number;
  changeCents?: number;
  tippable?: boolean;
  tipBaseCents?: number;
  tipTechs?: { name: string; qr?: string; handle?: string }[];
  /** The visit's feedback token — the screen asks "how was it?" over the Paid view. */
  feedbackToken?: string;
  reviewUrl?: string;
  checkin?: CheckIn;
  /** Set by reception when it closes the form, to release the screen. */
  checkinExit?: boolean;
};

const TIP_PERCENTS = [15, 18, 20];
const GOLD = '#f59e0b';
const EMPTY: DisplayState = {
  status: 'idle', currency: 'USD', lines: [],
  subtotalCents: 0, savingsCents: 0, tipCents: 0, taxCents: 0, giftCents: 0, cardFeeCents: 0, dueCents: 0,
};

function money(cents: number, currency: string) {
  try { return new Intl.NumberFormat(uiLocale(), { style: 'currency', currency: currency || 'USD' }).format((cents || 0) / 100); }
  catch { return `$${((cents || 0) / 100).toFixed(2)}`; }
}

export default function PosDisplayPage() {
  const [s, setS] = useState<DisplayState>(EMPTY);
  const [keypad, setKeypad] = useState(false);
  const [pad, setPad] = useState('');
  const [tipped, setTipped] = useState(false);
  const [revealTip, setRevealTip] = useState(false);
  const [chosenTip, setChosenTip] = useState<number | null>(null);
  const [portrait, setPortrait] = useState(false);
  // 'tall' = clearly portrait (height > 1.1× width). Square/landscape → false, so
  // the review card splits 50/50; portrait → stacks (QR on top, text below).
  const [tall, setTall] = useState(false);
  const [menu, setMenu] = useState(false); // staff exit menu
  const chRef = useRef<BroadcastChannel | null>(null);
  // The salon this screen was opened for (`/pos-display?t=<tenantId>`). The
  // channel is shared by EVERY tab of this browser, and an agency working in
  // several salons at once has registers of several salons open: the screen
  // opened from "Lumio Salon" was greeting customers as "Glow nails and spa",
  // because that salon's register answered first. Messages from another salon
  // are ignored, and everything this screen sends is stamped with its salon
  // so the other side can do the same.
  const tenantRef = useRef('');
  const send = (msg: Record<string, unknown>) => chRef.current?.postMessage(tenantRef.current ? { ...msg, tenant: tenantRef.current } : msg);
  const tipPanelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (revealTip && tipPanelRef.current) tipPanelRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [revealTip]);

  useEffect(() => {
    const check = () => { setPortrait(window.innerHeight >= window.innerWidth); setTall(window.innerHeight > window.innerWidth * 1.1); };
    check();
    window.addEventListener('resize', check);
    window.addEventListener('orientationchange', check);
    return () => { window.removeEventListener('resize', check); window.removeEventListener('orientationchange', check); };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !('BroadcastChannel' in window)) return;
    const ch = new BroadcastChannel('lumio-pos-display');
    chRef.current = ch;
    try { tenantRef.current = new URLSearchParams(window.location.search).get('t') || ''; } catch { tenantRef.current = ''; }
    const mine = tenantRef.current;
    const hello = () => ch.postMessage(mine ? { type: 'request', tenant: mine } : { type: 'request' });
    let mode: 'mirror' | 'paid' | 'checkin' = 'mirror';
    let lastSig = '';
    // The register's own screen (welcome image, salon name, review QR). Kept so
    // that leaving check-in restores exactly what was there before — not a bare
    // fallback welcome with no review QR.
    let lastRegister: DisplayState | null = null;
    // `fallback` comes from whoever released the screen (the walk-in board sends
    // the salon's real welcome + review QR), so a display that has never seen the
    // register still lands on the proper home screen instead of a bare Welcome.
    const restore = (fallback?: Partial<DisplayState>) => {
      mode = 'mirror';
      lastSig = '';
      setS(lastRegister ?? { ...EMPTY, ...(fallback ?? {}) });
      // Ask whichever register is open to replay its live state on top.
      hello();
    };
    ch.onmessage = (e) => {
      const d = e.data;
      // Another salon's register (same browser, another tab) — not ours.
      if (mine && d?.tenant && d.tenant !== mine) return;
      // The register just opened, or reception closed the check-in — either way
      // the screen goes back to what the register was showing.
      if (d?.type === 'claim' || d?.type === 'checkinRelease') { if (mode === 'checkin') restore(d.fallback); return; }
      if (!d || d.type !== 'state' || !d.state) return;
      // Ignore identical re-pushes (the register heartbeats the same paid state).
      // Re-rendering on every heartbeat is what made the Tip button occasionally
      // miss a tap — so skip when nothing actually changed.
      const sig = JSON.stringify(d.state);
      if (sig === lastSig) return;
      lastSig = sig;
      const stt = d.state.status;
      // This is the CHECKOUT screen. Check-in has a screen of its own now
      // (/checkin, opened from the walk-in board), so a check-in message — from
      // a walk-in tab still running the old page — never takes this one over.
      if (stt === 'checkin') return;
      // Remember the register's own view so check-in can hand it straight back.
      lastRegister = { ...EMPTY, ...d.state };
      if (mode === 'checkin') {
        const realSale = stt === 'paid' || (stt === 'active' && (d.state.lines?.length ?? 0) > 0);
        if (!realSale && !d.state.checkinExit) return;   // ignore the register's idle heartbeat
        mode = 'mirror';                                  // reception closed it, or a sale started
      }
      if (stt === 'active' && (d.state.lines?.length ?? 0) > 0) {
        mode = 'mirror'; setTipped(false); setRevealTip(false); setChosenTip(null); setKeypad(false);
        setS({ ...EMPTY, ...d.state }); return;
      }
      if (stt === 'paid') {
        if (mode !== 'paid') { mode = 'paid'; setTipped(false); setRevealTip(false); setChosenTip(null); setKeypad(false); }
        setS({ ...EMPTY, ...d.state }); return;
      }
      if (mode === 'paid') return;
      setS({ ...EMPTY, ...d.state });
    };
    hello();
    return () => { ch.close(); chRef.current = null; };
  }, []);

  const sendTipDirect = (amountCents: number) => { send({ type: 'tipDirect', amountCents: Math.max(0, Math.round(amountCents)) }); setTipped(true); setKeypad(false); setPad(''); };

  const cur = s.currency;
  const accent = s.salonAccent || '#6366f1';
  const hasTip = (s.tipTechs?.length ?? 0) > 0;
  // "How was your visit?" — laid over the Paid screen when the till sent a token.
  // Closed per token, so the next sale asks again.
  const [fbClosed, setFbClosed] = useState<string | null>(null);
  const fbToken = s.status === 'paid' ? s.feedbackToken : undefined;
  const closeFb = useCallback(() => setFbClosed(fbToken ?? null), [fbToken]);

  // The totals card's lines, in the order the till sends them.
  const totalRows: TotalRow[] = [
    { k: 'Subtotal', v: money(s.subtotalCents, cur) },
    ...(s.savingsCents > 0 ? [{ k: 'You saved', v: `− ${money(s.savingsCents, cur)}`, color: '#bbf7d0' }] : []),
    ...(s.tipCents > 0 ? [{ k: 'Tip', v: money(s.tipCents, cur) }] : []),
    ...(s.taxCents > 0 ? [{ k: 'Tax', v: money(s.taxCents, cur) }] : []),
    ...((s.cardFeeCents ?? 0) > 0 ? [{ k: `Card fee${s.cardFeePct ? ` (${s.cardFeePct}%)` : ''}`, v: money(s.cardFeeCents!, cur), color: '#fde68a' }] : []),
    ...(s.giftCents > 0 ? [{ k: 'Gift card', v: `− ${money(s.giftCents, cur)}`, color: '#bbf7d0' }] : []),
  ];

  const brand = (s.salonName || s.salonLogo) ? (
    <div style={brandBar}>
      {s.salonLogo
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={s.salonLogo} alt="" style={{ height: 'clamp(34px, 5.2vh, 54px)', width: 'auto', objectFit: 'contain', borderRadius: 8 }} />
        : null}
      {s.salonName ? <div style={{ fontSize: 'clamp(18px, 2.6vw, 28px)', fontWeight: 700, color: 'var(--c1e293b)' }}>{s.salonName}</div> : null}
    </div>
  ) : null;

  // Walk-in self check-in takes over the same monitor — no second window.
  if (s.status === 'checkin' && s.checkin) {
    return <CheckInScreen st={s.checkin} salonName={s.salonName} logo={s.salonLogo} send={(type, payload) => send({ type, payload })} />;
  }

  const imgWelcome = (s.status === 'idle' || (s.status === 'active' && s.lines.length === 0)) && !!s.salonWelcome;
  return (
    <div style={{ ...page, ...(imgWelcome ? { padding: 0 } : null) }}>
      <style dangerouslySetInnerHTML={{ __html: `
        @import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@500;600&display=swap');
        @keyframes lumioFade{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
        @keyframes lumioPop{0%{opacity:0;transform:scale(.6)}60%{opacity:1;transform:scale(1.08)}100%{transform:scale(1)}}
        @keyframes lumioStar{0%{opacity:0;transform:scale(.2) rotate(-25deg)}70%{opacity:1;transform:scale(1.25)}100%{transform:scale(1) rotate(0)}}
        @keyframes lumioPulse{0%,100%{transform:scale(1);opacity:.55}50%{transform:scale(1.05);opacity:.12}}
        @keyframes lumioFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-10px)}}
        @keyframes lumioGlow{0%,100%{opacity:.45;transform:scale(1)}50%{opacity:.82;transform:scale(1.06)}}
      ` }} />
      {imgWelcome ? (
        <WelcomeImageScreen image={s.salonWelcome!} logo={s.salonLogo} salonName={s.salonName} reviewUrl={s.reviewUrl} tall={tall} />
      ) : (<>
      {brand}
      <div style={contentArea}>
        <div style={{ ...scrollInner, ...(s.status === 'active' && s.lines.length > 0 ? { height: '100%', minHeight: 0, padding: 0, justifyContent: 'flex-start' } : { justifyContent: 'center' }) }}>

          {s.status === 'idle' || (s.status === 'active' && s.lines.length === 0) ? (
            (!tall && s.reviewUrl) ? (
              // WELCOME · landscape → split: message (left) | review QR (right)
              <div style={{ width: '100%', maxWidth: 1300, margin: '0 auto', display: 'flex', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: '3vw', animation: 'lumioFade .4s ease both' }}>
                <div style={{ flex: '1 1 0%' }}>
                  <WelcomeHero accent={accent} salonName={s.salonName} image={s.salonWelcome} logo={s.salonLogo} />
                </div>
                <div style={{ flex: '1 1 0%', display: 'flex', justifyContent: 'center' }}>
                  <ReviewCard url={s.reviewUrl} accent={accent} full />
                </div>
              </div>
            ) : (
              // WELCOME · portrait (or no review) → stacked
              <div style={centerBox}>
                <WelcomeHero accent={accent} salonName={s.salonName} image={s.salonWelcome} logo={s.salonLogo} />
                {s.reviewUrl && <div style={{ marginTop: 'clamp(18px, 3vh, 30px)' }}><ReviewCard url={s.reviewUrl} accent={accent} stack={tall} /></div>}
              </div>
            )

          ) : s.status === 'paid' ? (
            <div style={{ ...centerBox, maxWidth: 1040 }}>
              {s.reviewUrl ? (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14, marginBottom: 2, animation: 'lumioFade .5s ease both' }}>
                  <div style={checkCircle(true)}>✓</div>
                  <div style={{ textAlign: 'left' }}>
                    <div style={{ fontSize: 'clamp(26px, 4.6vw, 44px)', fontWeight: 700, color: '#16a34a', lineHeight: 1.05 }}>Thank you!</div>
                    <div style={{ fontSize: 'clamp(14px, 2.1vw, 20px)', color: 'var(--c475569)', marginTop: 3 }}>
                      Paid <strong>{money(s.paidCents ?? s.dueCents, cur)}</strong>{(s.changeCents ?? 0) > 0 ? ` · change ${money(s.changeCents!, cur)}` : ''}
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  <div style={checkCircle(false)}>✓</div>
                  <div style={{ fontSize: 'clamp(32px, 6vw, 54px)', fontWeight: 700, color: '#16a34a' }}>Thank you!</div>
                  <div style={{ fontSize: 'clamp(18px, 2.8vw, 28px)', color: 'var(--c1e293b)', marginTop: 12 }}>Paid <strong>{money(s.paidCents ?? s.dueCents, cur)}</strong></div>
                  {(s.changeCents ?? 0) > 0 && <div style={{ fontSize: 'clamp(15px, 2.2vw, 22px)', color: 'var(--c64748b)', marginTop: 6 }}>Change {money(s.changeCents!, cur)}</div>}
                </>
              )}

              {s.reviewUrl && !(hasTip && revealTip && !tipped) && <ReviewCard url={s.reviewUrl} accent={accent} stack={tall} big />}

              {tipped ? (
                <div style={{ marginTop: 18, fontSize: 'clamp(16px, 2.2vw, 22px)', color: '#16a34a', fontWeight: 600 }}>You&rsquo;re so kind — thank you! 💛</div>
              ) : hasTip && revealTip ? (
                <div ref={tipPanelRef} style={{ marginTop: 6 }}>
                  <AfterTip s={s} cur={cur} accent={accent} chosen={chosenTip}
                    onChoose={setChosenTip}
                    onCustom={() => { setPad(''); setKeypad(true); }}
                    onConfirm={() => { if (chosenTip != null) sendTipDirect(chosenTip); }}
                    onSkip={() => { setRevealTip(false); setChosenTip(null); }} />
                  {s.reviewUrl && <div style={{ fontSize: 'clamp(12px, 1.5vw, 15px)', color: 'var(--c94a3b8)', marginTop: 12 }}>The Google review QR comes back after 💛</div>}
                </div>
              ) : hasTip ? (
                <button type="button" onPointerDown={() => setRevealTip(true)} onClick={() => setRevealTip(true)} style={{ ...softTipLink(accent), marginTop: 20 }}>
                  💝 Tip {s.tipTechs!.length === 1 ? s.tipTechs![0].name : 'your tech'}? <span style={{ opacity: 0.6, fontWeight: 500 }}>· optional</span>
                </button>
              ) : (
                <div style={{ marginTop: 16, fontSize: 'clamp(15px, 2vw, 20px)', color: 'var(--c94a3b8)' }}>See you again soon 💕</div>
              )}
            </div>

          ) : (
            // ORDER — fits the glass: the ticket scrolls inside its card, totals stay put.
            <OrderScreen
              lines={s.lines} rows={totalRows} due={money(s.dueCents, cur)} accent={accent}
              money={(c) => money(c, cur)} tall={tall} vi={uiLocale().startsWith('vi')}
              reviewUrl={s.reviewUrl}
            />
          )}

        </div>
      </div>
      </>)}

      {fbToken && fbClosed !== fbToken && !(revealTip && !tipped) && (
        <DisplayFeedback
          key={fbToken}
          token={fbToken}
          salonName={s.salonName}
          salonLogo={s.salonLogo}
          paidLine={(
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 14 }}>
              <span style={{ width: 58, height: 58, borderRadius: '50%', background: '#dcfce7', color: '#16a34a', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 30, fontWeight: 800 }}>✓</span>
              <span style={{ textAlign: 'left' }}>
                <span style={{ display: 'block', fontSize: 36, fontWeight: 700, color: '#16a34a', lineHeight: 1.05 }}>Thank you!</span>
                <span style={{ fontSize: 18, color: '#6f6a64' }}>Paid <b style={{ color: '#1c1917' }}>{money(s.paidCents ?? s.dueCents, cur)}</b></span>
              </span>
            </div>
          )}
          tipFooter={hasTip && !tipped ? (
            <button type="button" onClick={() => setRevealTip(true)} style={{ background: 'none', border: 'none', font: '600 17px system-ui', color: accent, cursor: 'pointer' }}>
              💝 Tip {s.tipTechs!.length === 1 ? s.tipTechs![0].name : 'your tech'}? <span style={{ opacity: 0.6, fontWeight: 500 }}>· optional</span>
            </button>
          ) : undefined}
          onDone={closeFb}
        />
      )}
      {keypad && (
        <div style={keypadOverlay} onClick={() => { setKeypad(false); setPad(''); }}>
          <div style={keypadCard} onClick={(e) => e.stopPropagation()}>
            <div style={{ fontSize: 'clamp(17px, 2.4vw, 24px)', fontWeight: 700, color: 'var(--c1e293b)', textAlign: 'center' }}>Enter tip amount</div>
            <div style={{ fontSize: 'clamp(34px, 6vw, 52px)', fontWeight: 700, color: accent, textAlign: 'center', margin: '8px 0 16px' }}>{money(Math.round((parseFloat(pad) || 0) * 100), cur)}</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
              {['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '←'].map((k) => (
                <button key={k} onClick={() => setPad((p) => padPress(p, k))} style={keypadKey}>{k}</button>
              ))}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 12 }}>
              <button onClick={() => { setKeypad(false); setPad(''); }} style={{ ...keypadKey, background: 'var(--cf1f5f9)', color: 'var(--c475569)', fontWeight: 600 }}>Cancel</button>
              <button onClick={() => { const v = Math.round((parseFloat(pad) || 0) * 100); if (v > 0) { setChosenTip(v); setKeypad(false); setPad(''); } }} style={{ ...keypadKey, background: accent, color: 'white', fontWeight: 700 }}>Use this amount</button>
            </div>
          </div>
        </div>
      )}

      {/* Discreet staff exit — a faint gear (top-left) opens the exit menu. */}
      <button onClick={() => setMenu(true)} aria-label="Staff menu"
        style={{ position: 'fixed', top: 8, left: 8, width: 40, height: 40, borderRadius: 10, border: 'none', background: 'rgba(148,163,184,0.12)', color: 'rgba(100,116,139,0.5)', fontSize: 20, cursor: 'pointer', zIndex: 90, display: 'grid', placeItems: 'center' }}>⚙</button>
      {menu && (
        <div style={keypadOverlay} onClick={() => setMenu(false)}>
          <div style={{ ...keypadCard, width: 'min(90vw, 360px)' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ fontSize: 19, fontWeight: 700, color: 'var(--c1e293b)', textAlign: 'center' }}>Staff menu</div>
            <div style={{ fontSize: 13, color: 'var(--c94a3b8)', textAlign: 'center', margin: '4px 0 18px' }}>For salon staff only</div>
            <button onClick={() => { window.location.href = '/login'; }} style={{ ...menuBtn, background: '#4f46e5', color: '#fff' }}>Sign in / Admin</button>
            <button onClick={() => { window.location.href = '/salon/pos'; }} style={{ ...menuBtn, background: 'var(--cf8fafc)', color: 'var(--c334155)', border: '1px solid var(--ce2e8f0)' }}>Back to register</button>
            <button onClick={() => setMenu(false)} style={{ ...menuBtn, background: 'var(--cf1f5f9)', color: 'var(--c64748b)' }}>Cancel</button>
          </div>
        </div>
      )}
      <div style={{ position: 'fixed', bottom: 6, right: 10, fontSize: 10, color: 'var(--ccbd5e1)', pointerEvents: 'none', userSelect: 'none' }}>pos-display v4</div>
    </div>
  );
}

// --- After-payment tip (QR to the tech) -------------------------------------
function AfterTip({ s, cur, accent, chosen, onChoose, onCustom, onConfirm, onSkip }: {
  s: DisplayState; cur: string; accent: string; chosen: number | null;
  onChoose: (cents: number | null) => void; onCustom: () => void; onConfirm: () => void; onSkip: () => void;
}) {
  const base = s.tipBaseCents ?? 0;
  const techName = s.tipTechs && s.tipTechs.length === 1 ? s.tipTechs[0].name : 'your tech';
  return (
    <div style={afterTipCard}>
      <div style={{ fontSize: 'clamp(16px, 2.1vw, 21px)', fontWeight: 600, color: 'var(--c334155)' }}>A little thank-you for your tech</div>
      <div style={{ fontSize: 'clamp(12.5px, 1.5vw, 15px)', color: 'var(--c94a3b8)', margin: '4px 0 14px' }}>Totally optional 💛 100% goes straight to them.</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, justifyContent: 'center' }}>
        {s.tipTechs!.map((t, i) => (
          <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5 }}>
            {t.qr
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={t.qr} alt={`${t.name} tip QR`} style={{ width: 'clamp(120px, 20vw, 168px)', height: 'auto', borderRadius: 12, background: '#fff', padding: 7, border: chosen != null ? `2px solid ${accent}` : '1px solid #eef2f7' }} />
              : <div style={{ fontSize: 'clamp(12px, 1.5vw, 15px)', color: 'var(--c94a3b8)', padding: '18px 8px' }}>Ask {t.name} for their tip QR</div>}
            <div style={{ fontSize: 'clamp(13px, 1.6vw, 16px)', fontWeight: 600, color: 'var(--c475569)' }}>{t.name}</div>
            {t.handle && <div style={{ fontSize: 'clamp(11px, 1.4vw, 14px)', color: 'var(--c94a3b8)' }}>{t.handle}</div>}
          </div>
        ))}
      </div>
      {chosen == null ? (
        <>
          {base > 0 && <div style={{ fontSize: 'clamp(12.5px, 1.5vw, 15px)', color: 'var(--c64748b)', margin: '14px 0 8px' }}>Scan the QR to tip any amount — or pick one:</div>}
          {base > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
              {TIP_PERCENTS.map((pct) => (
                <button key={pct} onClick={() => onChoose(Math.round((base * pct) / 100))} style={quietChip(accent)}>{money(Math.round((base * pct) / 100), cur)}</button>
              ))}
              <button onClick={onCustom} style={quietChip(accent)}>Other</button>
            </div>
          )}
          <button onClick={onSkip} style={{ ...skipBtn, marginTop: 14 }}>No thanks</button>
        </>
      ) : (
        <>
          <div style={{ fontSize: 'clamp(15px, 1.9vw, 20px)', color: 'var(--c334155)', margin: '14px 0 3px' }}>Scan to send <strong style={{ color: accent }}>{money(chosen, cur)}</strong> to {techName}</div>
          <div style={{ fontSize: 'clamp(12.5px, 1.5vw, 15px)', color: 'var(--c94a3b8)', marginBottom: 14 }}>Open your camera or payment app, scan &amp; send — <strong>then</strong> tap below.</div>
          <button onClick={onConfirm} style={{ width: '100%', maxWidth: 320, boxSizing: 'border-box', padding: 'clamp(11px, 1.6vw, 15px)', borderRadius: 12, border: 'none', background: accent, color: '#fff', fontSize: 'clamp(15px, 1.8vw, 19px)', fontWeight: 700, cursor: 'pointer' }}>✓ I&rsquo;ve sent it</button>
          <div style={{ display: 'flex', gap: 20, justifyContent: 'center', marginTop: 14 }}>
            <button onClick={() => onChoose(null)} style={skipBtn}>Change amount</button>
            <button onClick={onSkip} style={skipBtn}>No thanks</button>
          </div>
        </>
      )}
    </div>
  );
}

const skipBtn: CSSProperties = { background: 'none', border: 'none', color: 'var(--c94a3b8)', fontSize: 'clamp(13px, 1.5vw, 15px)', cursor: 'pointer', textDecoration: 'underline', textUnderlineOffset: 3 };

// --- Google review invite ---------------------------------------------------
function GoogleWord({ size }: { size: number }) {
  const letters: [string, string][] = [['G', '#4285F4'], ['o', '#EA4335'], ['o', '#FBBC05'], ['g', '#4285F4'], ['l', '#34A853'], ['e', '#EA4335']];
  return (
    <span style={{ fontWeight: 700, fontSize: size, letterSpacing: '-0.01em' }}>
      {letters.map(([ch, c], i) => <span key={i} style={{ color: c }}>{ch}</span>)}
    </span>
  );
}
function Stars({ size, align = 'center' }: { size: number | string; align?: string }) {
  return (
    <div style={{ display: 'flex', gap: 5, justifyContent: align }}>
      {[0, 1, 2, 3, 4].map((i) => (
        <span key={i} style={{ fontSize: size, color: GOLD, animation: `lumioStar .5s ${0.06 * i}s both`, filter: 'drop-shadow(0 2px 4px rgba(245,158,11,0.35))' }}>★</span>
      ))}
    </div>
  );
}
// Google review invite. Portrait (stack) → QR on top, text below, centered.
// Landscape / square → a 50/50 split: QR fills one half, invitation the other.
const LUMIO_SERIF = "'Playfair Display', 'Georgia', 'Times New Roman', serif";
/** Full-bleed elegant welcome using a salon-supplied hero image (matches the
 *  reference: gradient panel · logo top-left · arced photo · serif "Welcome"
 *  bottom-left · gold-framed review card on a cream panel). */
function WelcomeImageScreen({ image, logo, salonName, reviewUrl, tall }: { image: string; logo?: string; salonName?: string; reviewUrl?: string; tall?: boolean }) {
  const qr = (px: number, url: string) => `https://api.qrserver.com/v1/create-qr-code/?size=${px}x${px}&margin=1&data=${encodeURIComponent(url)}`;
  const card = { background: 'linear-gradient(160deg, #ffffff, #fffdf7)', borderRadius: 26, boxShadow: `0 22px 60px rgba(15,23,42,0.12), inset 0 0 0 2px ${GOLD}66, inset 0 0 0 7px #ffffff, inset 0 0 0 8px ${GOLD}2e` } as const;
  // Portrait (an iPad standing upright, or one that will not turn): the photo
  // on top, the review card underneath. The side-by-side design below, squeezed
  // into a portrait screen, broke "Welcome" into "Wel / co / me" and ran the
  // salon name over the photo.
  if (tall) {
    return (
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', background: '#faf6ee', animation: 'lumioFade .5s ease both' }}>
        <div style={{ flex: reviewUrl ? '1.2 1 0%' : '1 1 0%', minHeight: 0, position: 'relative', overflow: 'hidden', background: '#29385a' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={image} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
          <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to bottom, rgba(15,23,42,0.38) 0%, rgba(15,23,42,0) 24%, rgba(15,23,42,0) 48%, rgba(15,23,42,0.66) 100%)' }} />
          <div style={{ position: 'absolute', top: 'clamp(22px, 3.4vh, 44px)', left: 'clamp(24px, 5vw, 52px)', right: 'clamp(24px, 5vw, 52px)', display: 'flex', alignItems: 'center', gap: 12, zIndex: 2 }}>
            {logo && /* eslint-disable-next-line @next/next/no-img-element */ <img src={logo} alt="" style={{ height: 'clamp(34px, 4.6vh, 56px)', width: 'auto', objectFit: 'contain', borderRadius: 10, background: 'rgba(255,255,255,0.92)', padding: 4 }} />}
            {salonName && <span style={{ fontWeight: 700, fontSize: 'clamp(19px, 2.6vh, 32px)', color: '#ffffff', textShadow: '0 2px 12px rgba(0,0,0,0.45)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{salonName}</span>}
          </div>
          <div style={{ position: 'absolute', bottom: 'clamp(26px, 4vh, 52px)', left: 'clamp(24px, 5vw, 56px)', right: 'clamp(24px, 5vw, 56px)', zIndex: 2 }}>
            <div style={{ fontFamily: LUMIO_SERIF, fontSize: 'clamp(56px, 11vw, 128px)', fontWeight: 500, color: '#ffffff', lineHeight: 0.95, textShadow: '0 6px 26px rgba(0,0,0,0.3)' }}>Welcome</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: 'clamp(12px, 1.8vh, 20px) 0' }}>
              <div style={{ width: 'clamp(56px, 9vw, 96px)', height: 2, background: GOLD }} /><span style={{ color: GOLD, fontSize: 'clamp(13px, 1.6vh, 18px)' }}>✦</span>
            </div>
            <div style={{ fontSize: 'clamp(16px, 2.3vh, 26px)', color: 'rgba(255,255,255,0.94)', textShadow: '0 2px 10px rgba(0,0,0,0.4)' }}>Sit back and relax — we&rsquo;ll take care of you.</div>
          </div>
        </div>
        {reviewUrl && (
          <div style={{ flex: '0 0 auto', display: 'flex', justifyContent: 'center', padding: 'clamp(18px, 2.8vh, 36px) clamp(18px, 5vw, 52px) clamp(22px, 3.4vh, 42px)' }}>
            <div style={{ ...card, width: '100%', maxWidth: 720, display: 'flex', alignItems: 'center', gap: 'clamp(16px, 3.4vw, 36px)', padding: 'clamp(20px, 2.8vh, 34px) clamp(20px, 3.6vw, 38px)' }}>
              <div style={{ flex: '1 1 0%', minWidth: 0, textAlign: 'left' }}>
                <Stars size="clamp(22px, 3.6vw, 36px)" align="flex-start" />
                <div style={{ fontFamily: LUMIO_SERIF, fontWeight: 600, fontSize: 'clamp(26px, 4.4vw, 44px)', color: '#0f172a', lineHeight: 1.1, marginTop: 8 }}>Enjoying your visit?</div>
                <div style={{ fontSize: 'clamp(14px, 2.2vw, 20px)', color: '#475569', margin: 'clamp(8px, 1.2vh, 12px) 0 clamp(12px, 1.8vh, 18px)', lineHeight: 1.5 }}>Leave us a quick <strong>5-star Google review</strong> — it truly makes our day 💛</div>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#fff', borderRadius: 999, padding: '9px 16px', border: '1px solid #eef2f7', boxShadow: '0 4px 14px rgba(15,23,42,0.06)' }}>
                  <span style={{ fontSize: 15 }}>📱</span><span style={{ fontSize: 'clamp(13px, 1.9vw, 16px)', color: '#334155', fontWeight: 600 }}>Point your camera to review on</span><GoogleWord size={16} />
                </div>
              </div>
              <div style={{ flexShrink: 0, background: '#fff', borderRadius: 18, padding: 'clamp(10px, 1.4vh, 16px)', boxShadow: '0 12px 34px rgba(15,23,42,0.13)' }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={qr(460, reviewUrl)} alt="Google review QR" style={{ width: 'clamp(150px, 27vw, 250px)', height: 'auto', display: 'block' }} />
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', background: '#faf6ee', animation: 'lumioFade .5s ease both' }}>
      <div style={{ flex: reviewUrl ? '1.62 1 0%' : '1 1 0%', position: 'relative', overflow: 'hidden', background: 'linear-gradient(158deg, #eef1fb 0%, #e1e7f4 46%, #3a4a6e 82%, #29385a 100%)' }}>
        <div style={{ position: 'absolute', top: 0, bottom: 0, right: 0, width: '66%', borderRadius: '46% 0 0 46% / 100% 0 0 100%', overflow: 'hidden', boxShadow: '-22px 0 54px rgba(15,23,42,0.14)' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={image} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        </div>
        <div style={{ position: 'absolute', top: 'clamp(22px, 4vh, 46px)', left: 'clamp(26px, 3vw, 50px)', display: 'flex', alignItems: 'center', gap: 12, zIndex: 2 }}>
          {logo && /* eslint-disable-next-line @next/next/no-img-element */ <img src={logo} alt="" style={{ height: 'clamp(30px, 5vh, 54px)', width: 'auto', objectFit: 'contain', borderRadius: 8 }} />}
          {salonName && <span style={{ fontWeight: 700, fontSize: 'clamp(17px, 2.6vh, 30px)', color: '#1e293b' }}>{salonName}</span>}
        </div>
        <div style={{ position: 'absolute', bottom: 'clamp(34px, 7vh, 78px)', left: 'clamp(26px, 3vw, 52px)', maxWidth: '64%', zIndex: 2 }}>
          <div style={{ fontFamily: LUMIO_SERIF, fontSize: 'clamp(52px, 13vh, 150px)', fontWeight: 500, color: '#fff', lineHeight: 0.95, textShadow: '0 6px 26px rgba(0,0,0,0.26)' }}>Welcome</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: 'clamp(12px, 2.2vh, 22px) 0' }}>
            <div style={{ width: 'clamp(52px, 7vw, 96px)', height: 2, background: GOLD }} /><span style={{ color: GOLD, fontSize: 'clamp(12px, 1.6vh, 18px)' }}>✦</span>
          </div>
          <div style={{ fontSize: 'clamp(14px, 2.2vh, 25px)', color: 'rgba(255,255,255,0.9)' }}>Sit back and relax — we&rsquo;ll take care of you.</div>
        </div>
      </div>
      {reviewUrl && (
        <div style={{ flex: '1 1 0%', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 'clamp(14px, 2.6vw, 46px)' }}>
          <div style={{ ...card, width: '100%', maxWidth: 430, padding: 'clamp(20px, 3vh, 40px) clamp(18px, 2.2vw, 34px)', textAlign: 'center' }}>
            <div style={{ marginBottom: 8 }}><Stars size="clamp(24px, 3.2vw, 40px)" /></div>
            <div style={{ fontFamily: LUMIO_SERIF, fontWeight: 600, fontSize: 'clamp(28px, 3.6vw, 50px)', color: '#0f172a' }}>Enjoying your visit?</div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, margin: '9px 0 14px' }}>
              <div style={{ width: 40, height: 1.5, background: `${GOLD}88` }} /><span style={{ color: GOLD, fontSize: 12 }}>✦</span><div style={{ width: 40, height: 1.5, background: `${GOLD}88` }} />
            </div>
            <div style={{ fontSize: 'clamp(13px, 1.55vw, 19px)', color: '#475569', margin: '0 0 clamp(14px, 2vh, 22px)', lineHeight: 1.5 }}>Leave us a quick <strong>5-star Google review</strong> — it truly makes our day 💛</div>
            <div style={{ display: 'inline-block', background: '#fff', borderRadius: 18, padding: 'clamp(10px, 1.6vh, 16px)', boxShadow: '0 12px 34px rgba(15,23,42,0.13)' }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qr(460, reviewUrl)} alt="Google review QR" style={{ width: 'clamp(150px, 22vh, 280px)', height: 'auto', display: 'block' }} />
            </div>
            <div style={{ marginTop: 'clamp(12px, 2vh, 20px)', display: 'inline-flex', alignItems: 'center', gap: 6, background: '#fff', borderRadius: 999, padding: '9px 16px', border: '1px solid #eef2f7', boxShadow: '0 4px 14px rgba(15,23,42,0.06)' }}>
              <span style={{ fontSize: 15 }}>📱</span><span style={{ fontSize: 'clamp(12px, 1.4vw, 15px)', color: '#334155', fontWeight: 600 }}>Point your camera to review on</span><GoogleWord size={16} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
function WelcomeHero({ accent, salonName, image, logo }: { accent: string; salonName?: string; image?: string; logo?: string }) {
  // Custom hero image (salon-supplied) → an editorial full-bleed panel with the
  // logo/name top-left and a serif "Welcome" over a soft scrim bottom-left.
  if (image) {
    return (
      <div style={{ position: 'relative', width: '100%', height: 'clamp(300px, 74vh, 780px)', borderRadius: 30, overflow: 'hidden', boxShadow: '0 26px 74px rgba(15,23,42,0.20)', animation: 'lumioFade .55s ease both' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={image} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
        <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '30%', background: 'linear-gradient(to bottom, rgba(0,0,0,0.42), rgba(0,0,0,0))' }} />
        <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: '58%', background: 'linear-gradient(to top, rgba(0,0,0,0.62), rgba(0,0,0,0))' }} />
        <div style={{ position: 'absolute', top: 'clamp(16px, 3vh, 32px)', left: 'clamp(18px, 3vw, 40px)', display: 'flex', alignItems: 'center', gap: 12 }}>
          {logo && /* eslint-disable-next-line @next/next/no-img-element */ <img src={logo} alt="" style={{ height: 'clamp(30px, 5vh, 52px)', width: 'auto', objectFit: 'contain', borderRadius: 8, background: 'rgba(255,255,255,0.9)', padding: 4 }} />}
          {salonName && <span style={{ color: '#fff', fontWeight: 700, fontSize: 'clamp(16px, 2.6vh, 30px)', textShadow: '0 2px 10px rgba(0,0,0,0.45)' }}>{salonName}</span>}
        </div>
        <div style={{ position: 'absolute', bottom: 'clamp(22px, 5vh, 52px)', left: 'clamp(20px, 4vw, 56px)', right: 'clamp(20px, 4vw, 56px)', textAlign: 'left' }}>
          <div style={{ fontFamily: LUMIO_SERIF, fontSize: 'clamp(46px, 12vh, 130px)', fontWeight: 500, color: '#fff', lineHeight: 0.98, textShadow: '0 6px 26px rgba(0,0,0,0.4)' }}>Welcome</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: 'clamp(10px, 2vh, 20px) 0' }}>
            <div style={{ width: 'clamp(44px, 6vw, 80px)', height: 2, background: GOLD }} />
            <span style={{ color: GOLD, fontSize: 'clamp(12px, 1.6vh, 18px)' }}>✦</span>
          </div>
          <div style={{ fontSize: 'clamp(14px, 2.2vh, 24px)', color: 'rgba(255,255,255,0.94)', textShadow: '0 2px 10px rgba(0,0,0,0.45)' }}>Sit back and relax — we&rsquo;ll take care of you.</div>
        </div>
      </div>
    );
  }
  const chips: [string, string][] = [['✨', 'Relax & unwind'], ['💅', 'Expert care'], ['🌸', 'Pamper time']];
  return (
    <div style={{ textAlign: 'center', animation: 'lumioFade .5s ease both' }}>
      <div style={{ position: 'relative', display: 'inline-grid', placeItems: 'center', marginBottom: 'clamp(8px, 1.6vh, 18px)' }}>
        <div style={{ position: 'absolute', width: 'clamp(130px, 22vh, 210px)', height: 'clamp(130px, 22vh, 210px)', borderRadius: '50%', background: `radial-gradient(circle, ${accent}26, ${accent}00 70%)`, animation: 'lumioGlow 3.5s ease-in-out infinite', pointerEvents: 'none' }} />
        <div style={{ position: 'relative', fontSize: 'clamp(56px, 13vh, 108px)', animation: 'lumioFloat 4s ease-in-out infinite', filter: 'drop-shadow(0 10px 22px rgba(15,23,42,0.18))' }}>💅</div>
      </div>
      {salonName ? (
        <>
          <div style={{ fontSize: 'clamp(13px, 1.7vh, 20px)', fontWeight: 700, color: accent, letterSpacing: '0.18em', textTransform: 'uppercase', marginBottom: 'clamp(4px, 0.8vh, 8px)' }}>Welcome to</div>
          <div style={{ fontSize: 'clamp(30px, 6.4vh, 68px)', fontWeight: 700, color: 'var(--c0f172a)', letterSpacing: '-0.02em', lineHeight: 1.03 }}>{salonName}</div>
        </>
      ) : (
        <div style={{ fontSize: 'clamp(34px, 7vh, 76px)', fontWeight: 700, color: 'var(--c0f172a)', letterSpacing: '-0.02em', lineHeight: 1.02 }}>Welcome</div>
      )}
      <div style={{ fontSize: 'clamp(14px, 2.3vh, 24px)', color: 'var(--c64748b)', marginTop: 'clamp(8px, 1.6vh, 16px)' }}>Sit back and relax — we&rsquo;ll take care of you 💛</div>
      <div style={{ display: 'flex', gap: 'clamp(7px, 1.2vw, 13px)', justifyContent: 'center', flexWrap: 'wrap', marginTop: 'clamp(16px, 2.8vh, 28px)' }}>
        {chips.map(([e, t]) => (
          <div key={t} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, background: 'rgba(255,255,255,0.78)', border: '1px solid #eef2f7', borderRadius: 999, padding: 'clamp(7px,1.2vh,11px) clamp(13px,1.7vw,19px)', boxShadow: '0 4px 16px rgba(15,23,42,0.05)', fontSize: 'clamp(12px, 1.55vh, 16px)', fontWeight: 600, color: 'var(--c334155)' }}>
            <span style={{ fontSize: '1.2em' }}>{e}</span>{t}
          </div>
        ))}
      </div>
    </div>
  );
}

function ReviewCard({ url, accent, stack, big, full }: { url: string; accent: string; stack?: boolean; big?: boolean; full?: boolean }) {
  const qr = (px: number) => `https://api.qrserver.com/v1/create-qr-code/?size=${px}x${px}&margin=1&data=${encodeURIComponent(url)}`;
  const col = stack || full; // column layout (QR on top, text below)
  // Cap by viewport HEIGHT (vh) too, so the QR never overflows a short landscape.
  const qrW = full
    ? 'min(42vh, 300px)'
    : big
      ? (stack ? 'min(56vw, 40vh, 300px)' : 'min(26vw, 38vh, 320px)')
      : (stack ? 'min(50vw, 34vh, 260px)' : 'min(22vw, 30vh, 240px)');
  return (
    <div style={{
      display: 'flex', flexDirection: col ? 'column' : 'row', alignItems: 'center', justifyContent: 'center',
      gap: col ? 'clamp(8px, 1.8vh, 20px)' : 'clamp(18px, 3vw, 48px)',
      width: full ? '100%' : (stack ? 'min(94vw, 520px)' : 'min(96vw, 940px)'),
      maxWidth: full ? 460 : '100%', margin: full ? '0 auto' : '18px auto 0',
      background: 'linear-gradient(160deg, #ffffff, #fffdf5)', border: `1px solid ${GOLD}33`,
      borderRadius: 26, padding: 'clamp(14px, 2.2vh, 30px)',
      boxShadow: big ? `0 22px 60px rgba(15,23,42,0.14), inset 0 0 0 2px ${GOLD}44` : `0 14px 44px rgba(15,23,42,0.10), inset 0 0 0 1.5px ${GOLD}33`,
      animation: 'lumioFade .55s ease both', boxSizing: 'border-box',
    }}>
      <div style={{ flex: col ? 'none' : '1 1 0%', display: 'flex', justifyContent: col ? 'center' : 'flex-end' }}>
        <div style={{ position: 'relative' }}>
          {big && <div style={{ position: 'absolute', inset: -9, borderRadius: 26, border: `3px solid ${accent}`, animation: 'lumioPulse 2s ease-in-out infinite', pointerEvents: 'none' }} />}
          <div style={{ position: 'relative', background: '#fff', borderRadius: 20, padding: 14, boxShadow: '0 12px 34px rgba(15,23,42,0.13)', border: '1px solid #eef2f7' }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr(big ? 460 : 360)} alt="Google review QR" style={{ width: qrW, height: 'auto', display: 'block' }} />
          </div>
        </div>
      </div>
      <div style={{ flex: col ? 'none' : '1 1 0%', textAlign: col ? 'center' : 'left', maxWidth: col ? 480 : 440 }}>
        <div style={{ marginBottom: 10 }}><Stars size={big ? 'clamp(28px, 4.5vw, 46px)' : 'clamp(22px, 3vw, 34px)'} align={col ? 'center' : 'flex-start'} /></div>
        <div style={{ fontFamily: LUMIO_SERIF, fontSize: big ? 'clamp(30px, 4vw, 50px)' : 'clamp(24px, 3vw, 34px)', fontWeight: 600, color: 'var(--c0f172a)', letterSpacing: '-0.005em' }}>
          {big ? 'Loved your visit?' : 'Enjoying your visit?'}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: col ? 'center' : 'flex-start', gap: 8, margin: '8px 0 4px' }}>
          <div style={{ width: 34, height: 1.5, background: `${GOLD}88` }} /><span style={{ color: GOLD, fontSize: 12 }}>✦</span><div style={{ width: 34, height: 1.5, background: `${GOLD}88` }} />
        </div>
        <div style={{ fontSize: big ? 'clamp(15px, 1.9vw, 21px)' : 'clamp(14px, 1.7vw, 18px)', color: 'var(--c475569)', margin: '8px 0 16px', lineHeight: 1.5 }}>
          Leave us a quick <strong>5-star Google review</strong> — it truly makes our day 💛
        </div>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#fff', borderRadius: 999, padding: '8px 15px', border: '1px solid #eef2f7', boxShadow: '0 4px 14px rgba(15,23,42,0.06)' }}>
          <span style={{ fontSize: 15 }}>📱</span>
          <span style={{ fontSize: 'clamp(12.5px, 1.5vw, 15px)', color: 'var(--c334155)', fontWeight: 600 }}>Point your camera to review on</span>
          <GoogleWord size={16} />
        </div>
      </div>
    </div>
  );
}

function padPress(p: string, k: string): string {
  if (k === '←') return p.slice(0, -1);
  if (k === '.') return p.includes('.') ? p : (p === '' ? '0.' : p + '.');
  if (p.includes('.') && p.split('.')[1].length >= 2) return p;
  if (p.replace('.', '').length >= 6) return p;
  return p + k;
}

function Row({ k, v, color }: { k: string; v: string; color?: string }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '7px 0' }}>
      <span style={{ fontSize: 'clamp(15px, 2vw, 21px)', color: 'rgba(255,255,255,0.85)' }}>{k}</span>
      <span style={{ fontSize: 'clamp(15px, 2vw, 21px)', fontWeight: 600, color: color || 'white', whiteSpace: 'nowrap' }}>{v}</span>
    </div>
  );
}

function checkCircle(small: boolean): CSSProperties {
  const d = small ? 'clamp(52px, 8vh, 72px)' : 'clamp(84px, 13vh, 116px)';
  return {
    width: d, height: d, borderRadius: '50%', background: '#dcfce7', color: '#16a34a',
    fontSize: small ? 'clamp(28px, 5vh, 42px)' : 'clamp(46px, 8vh, 66px)',
    display: 'grid', placeItems: 'center', margin: small ? 0 : '0 auto 16px',
    animation: 'lumioPop .55s cubic-bezier(.2,.8,.3,1.2) both', flexShrink: 0,
    boxShadow: '0 12px 34px rgba(22,163,74,0.28), 0 0 0 10px rgba(34,197,94,0.08)',
  };
}

const page: CSSProperties = {
  position: 'fixed', inset: 0, background: 'radial-gradient(1100px 550px at 12% -8%, var(--ce0e7ff) 0%, rgba(224,231,255,0) 55%), radial-gradient(900px 480px at 108% 6%, #ede9fe 0%, rgba(237,233,254,0) 52%), linear-gradient(160deg, var(--cf8fafc) 0%, #eef2ff 100%)',
  display: 'flex', flexDirection: 'column', padding: '2.5vw',
  fontFamily: 'var(--font-app), system-ui, -apple-system, Segoe UI, Roboto, sans-serif', overflow: 'hidden',
};
const contentArea: CSSProperties = { flex: 1, minHeight: 0, width: '100%', overflowY: 'auto' };
const scrollInner: CSSProperties = { minHeight: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'safe center', padding: '0.5rem 0', boxSizing: 'border-box' };
const brandBar: CSSProperties = { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 16, padding: '2px 0 12px', flexShrink: 0 };
const centerBox: CSSProperties = { textAlign: 'center', maxWidth: 760, margin: '0 auto', animation: 'lumioFade .5s ease both' };
function softTipLink(accent: string): CSSProperties {
  return {
    border: `1.5px solid ${accent}55`, background: `${accent}0d`, color: accent,
    borderRadius: 999, padding: 'clamp(12px, 1.6vw, 16px) clamp(22px, 3vw, 32px)',
    fontSize: 'clamp(14px, 1.8vw, 19px)', fontWeight: 600, cursor: 'pointer',
    touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent', userSelect: 'none',
  };
}
function quietChip(accent: string): CSSProperties {
  return {
    border: `1.5px solid ${accent}55`, background: '#fff', color: accent, borderRadius: 999,
    padding: 'clamp(8px, 1.2vw, 12px) clamp(14px, 2vw, 20px)', cursor: 'pointer',
    fontSize: 'clamp(14px, 1.7vw, 18px)', fontWeight: 600, touchAction: 'manipulation',
  };
}
const afterTipCard: CSSProperties = {
  margin: '20px auto 0', width: 'min(94vw, 500px)', background: '#fff', borderRadius: 20,
  padding: 'clamp(18px, 3vw, 28px)', border: '1px solid #eef2f7',
  boxShadow: '0 12px 40px rgba(15,23,42,0.08)', textAlign: 'center',
};
const keypadOverlay: CSSProperties = {
  position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.45)', zIndex: 100,
  display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '4vw',
};
const keypadCard: CSSProperties = {
  background: 'white', borderRadius: 24, padding: 'clamp(18px, 3vw, 32px)',
  width: 'min(92vw, 420px)', boxShadow: '0 30px 80px rgba(0,0,0,0.40)',
};
const keypadKey: CSSProperties = {
  padding: 'clamp(12px, 2vw, 20px)', fontSize: 'clamp(20px, 3vw, 28px)', fontWeight: 600,
  borderRadius: 14, border: '1px solid var(--ce2e8f0)', background: 'var(--cf8fafc)', color: 'var(--c1e293b)', cursor: 'pointer', touchAction: 'manipulation',
};
const menuBtn: CSSProperties = {
  display: 'block', width: '100%', boxSizing: 'border-box', marginBottom: 10,
  padding: '13px 14px', borderRadius: 12, border: 'none',
  fontSize: 15, fontWeight: 600, cursor: 'pointer',
};


/**
 * Customer-facing walk-in check-in, rendered on the register's own display.
 * Everything the customer touches is posted straight back to reception, which
 * owns the session and does the saving — this screen never calls the API.
 */
const CHECKIN_CSS = `
  .lumio-xscroll{scrollbar-width:none;-ms-overflow-style:none}
  .lumio-xscroll::-webkit-scrollbar{display:none}
  .lumio-yscroll::-webkit-scrollbar{width:10px}
  .lumio-yscroll::-webkit-scrollbar-thumb{background:var(--ccbd5e1);border-radius:5px}
  .lumio-yscroll::-webkit-scrollbar-track{background:transparent}
`;

function CheckInScreen({ st, salonName, logo, send }: {
  st: CheckIn; salonName?: string; logo?: string;
  send: (type: string, payload?: unknown) => void;
}) {
  const [cat, setCat] = useState<string | null>(null);
  // Tap feedback must be instant. The desk is authoritative, but waiting for its
  // echo made the cards look unresponsive, so paint the choice immediately and
  // let the next push from reception confirm it.
  const [local, setLocal] = useState<string[]>(st.picked);
  useEffect(() => { setLocal(st.picked); }, [st.picked]);
  const isOn = (id: string) => local.includes(id);
  const [localAdd, setLocalAdd] = useState<string[]>(st.addonPicked ?? []);
  useEffect(() => { setLocalAdd(st.addonPicked ?? []); }, [st.addonPicked]);
  const tapAddon = (id: string) => {
    setLocalAdd((v) => (v.includes(id) ? v.filter((x) => x !== id) : [...v, id]));
    send('toggleAddon', id);
  };
  const offered = st.addons ?? [];
  const pickedAdds = offered.filter((a) => localAdd.includes(a.id));
  const tap = (id: string) => {
    setLocal((v) => (v.includes(id) ? v.filter((x) => x !== id) : [...v, id]));
    send('toggleService', id);
  };
  const cats: { id: string; name: string }[] = [];
  const seen = new Set<string>();
  for (const sv of st.services) if (sv.category && !seen.has(sv.category.id)) { seen.add(sv.category.id); cats.push(sv.category); }
  const shown = st.services.filter((sv) => !cat || sv.category?.id === cat);
  const picked = local.map((id) => st.services.find((x) => x.id === id)).filter(Boolean) as CheckInService[];
  const total = picked.reduce((sum, x) => sum + x.priceCents, 0) + pickedAdds.reduce((sum, a) => sum + a.priceCents, 0);
  const mins = picked.reduce((sum, x) => sum + x.durationMinutes, 0) + pickedAdds.reduce((sum, a) => sum + (a.durationMinutes || 0), 0);
  const f = st.form;

  // "Scan and use your own phone" — the same check-in, on the customer's device.
  if (st.qr) {
    const src = `https://api.qrserver.com/v1/create-qr-code/?size=520x520&margin=1&data=${encodeURIComponent(st.qr)}`;
    return (
      <div style={{ ...page, alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
        <div style={{ maxWidth: 760 }}>
          <div style={{ fontSize: 'clamp(28px, 4.6vw, 46px)', fontWeight: 700, color: 'var(--c0f172a)', marginBottom: 10 }}>
            {st.qrTitle || 'Scan to check in'}
          </div>
          <div style={{ fontSize: 'clamp(16px, 2.2vw, 22px)', color: 'var(--c475569)', marginBottom: 26 }}>
            {st.qrHint || 'Point your camera here, then fill in your details on your phone.'}
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt="Check-in QR" style={{ width: 'min(46vh, 420px)', height: 'min(46vh, 420px)', background: '#fff', borderRadius: 22, padding: 16, boxShadow: '0 18px 44px rgba(15,23,42,0.16)' }} />
          <div style={{ fontSize: 'clamp(14px, 1.8vw, 18px)', color: 'var(--c94a3b8)', marginTop: 22 }}>
            Prefer not to? Just tell the front desk — we&rsquo;ll do it for you.
          </div>
        </div>
      </div>
    );
  }

  if (st.done) {
    return (
      <div style={{ ...page, alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
        <div>
          <div style={{ width: 128, height: 128, borderRadius: '50%', background: '#16a34a', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 64, margin: '0 auto 26px' }}>✓</div>
          <div style={{ fontSize: 'clamp(30px, 5vw, 52px)', fontWeight: 700, color: 'var(--c0f172a)' }}>You&rsquo;re checked in</div>
          <div style={{ fontSize: 'clamp(17px, 2.4vw, 24px)', color: 'var(--c475569)', marginTop: 12 }}>
            {f.firstName ? `Thank you, ${f.firstName}. ` : ''}Please take a seat — we&rsquo;ll call you shortly.
          </div>
        </div>
      </div>
    );
  }

  const input: React.CSSProperties = {
    width: '100%', boxSizing: 'border-box', padding: 'clamp(13px, 2.2vw, 16px)', borderRadius: 14,
    border: '1px solid var(--ccbd5e1)', background: '#fff', color: 'var(--c0f172a)',
    // Never below 16px: iOS Safari zooms the whole page when a smaller field
    // takes focus, which on a wall-mounted display looks like a glitch.
    fontSize: 'clamp(17px, 2.1vw, 19px)', minHeight: 56,
  };
  const chip = (on: boolean): React.CSSProperties => ({
    border: `2px solid ${on ? '#4f46e5' : 'var(--ce2e8f0)'}`, background: on ? '#4f46e5' : '#fff',
    color: on ? '#fff' : 'var(--c475569)', borderRadius: 999, padding: '13px 20px',
    fontSize: 16.5, fontWeight: 600, cursor: 'pointer', minHeight: 54, whiteSpace: 'nowrap',
  });

  return (
    <div style={{ ...page, padding: 0, display: 'flex', flexDirection: 'column' }}>
      <style dangerouslySetInnerHTML={{ __html: CHECKIN_CSS }} />
      <div style={{
        display: 'flex', alignItems: 'center', gap: 12,
        padding: 'clamp(12px, 2.4vw, 18px) clamp(14px, 2.6vw, 28px)',
        borderBottom: '1px solid var(--ce2e8f0)', flexShrink: 0, background: '#fff',
      }}>
        {logo
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={logo} alt="" style={{ height: 42, width: 'auto', borderRadius: 10 }} />
          : <span style={{ width: 42, height: 42, borderRadius: 13, background: '#4f46e5', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 21 }}>✦</span>}
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 'clamp(18px, 2.4vw, 24px)', fontWeight: 700, color: 'var(--c0f172a)' }}>{salonName || 'Welcome'}</div>
          <div style={{ fontSize: 15, color: 'var(--c64748b)' }}>Please fill this in — or let us do it for you</div>
        </div>
      </div>

      <div style={{
        flex: 1, minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain',
        WebkitOverflowScrolling: 'touch',
        padding: 'clamp(16px, 2.6vw, 22px) clamp(14px, 2.6vw, 28px)',
      }} className="lumio-yscroll">
        <div style={{ fontSize: 'clamp(20px, 2.6vw, 27px)', fontWeight: 700, color: 'var(--c0f172a)', marginBottom: 16 }}>Your details</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 250px), 1fr))', gap: 13, marginBottom: 26 }}>
          <label><span style={lbl}>First name <span style={{ color: '#ef4444' }}>*</span></span>
            <input value={f.firstName} onChange={(e) => send('form', { firstName: e.target.value })} placeholder="Anna" style={input} autoCapitalize="words" autoComplete="off" enterKeyHint="next" /></label>
          <label><span style={lbl}>Last name</span>
            <input value={f.lastName} onChange={(e) => send('form', { lastName: e.target.value })} placeholder="Nguyen" style={input} autoCapitalize="words" autoComplete="off" enterKeyHint="next" /></label>
          <label><span style={lbl}>Mobile number</span>
            <input value={f.phone} onChange={(e) => send('form', { phone: e.target.value })} placeholder="+1 512 886 8189" style={input} inputMode="tel" type="tel" autoComplete="off" enterKeyHint="next" /></label>
          <label><span style={lbl}>Email</span>
            <input value={f.email} onChange={(e) => send('form', { email: e.target.value })} placeholder="anna@email.com" style={input} inputMode="email" type="email" autoComplete="off" autoCapitalize="off" autoCorrect="off" enterKeyHint="next" /></label>
          <label><span style={lbl}>Birthday</span>
            <input type="date" max={new Date().toISOString().slice(0, 10)} value={f.birthDate} onChange={(e) => send('form', { birthDate: e.target.value })} style={input} /></label>
          <label><span style={lbl}>How many of you?</span>
            <div style={{ display: 'flex', gap: 9 }}>
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} onClick={() => send('form', { partySize: n })} style={{ ...chip(f.partySize === n), flex: 1, padding: '13px 0' }}>{n}{n === 5 ? '+' : ''}</button>
              ))}
            </div></label>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
          <span style={{ fontSize: 'clamp(20px, 2.6vw, 27px)', fontWeight: 700, color: 'var(--c0f172a)' }}>What would you like today?</span>
          <span style={{
            fontSize: 15.5, fontWeight: 700, borderRadius: 999, padding: '6px 14px',
            background: picked.length ? '#4f46e5' : 'var(--ce2e8f0)', color: picked.length ? '#fff' : 'var(--c64748b)',
          }}>{picked.length} selected</span>
        </div>
        {picked.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
            {picked.map((sv) => (
              <button key={sv.id} onClick={() => tap(sv.id)}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 8, background: '#eef2ff', border: '1px solid var(--cc7d2fe)', color: '#3730a3', borderRadius: 999, padding: '9px 14px', fontSize: 15.5, fontWeight: 600, cursor: 'pointer' }}>
                {sv.name}<span style={{ color: '#6366f1', fontSize: 17 }}>✕</span>
              </button>
            ))}
          </div>
        )}
        {picked.length > 0 && offered.length > 0 && (
          <div style={{ border: '2px dashed var(--cc7d2fe)', background: '#fff', borderRadius: 16, padding: '12px 14px', marginBottom: 14 }}>
            <div style={{ fontSize: 15.5, fontWeight: 700, color: 'var(--c0f172a)', marginBottom: 10 }}>Add to your visit?</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 9 }}>
              {offered.map((a) => {
                const on = localAdd.includes(a.id);
                return (
                  <button key={a.id} onClick={() => tapAddon(a.id)} style={{ ...chip(on), display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    {on ? '✓' : '+'} {a.askAtBooking ? `Would you like ${a.name}?` : a.name}
                    <span style={{ fontWeight: 700, color: on ? '#fff' : '#16a34a' }}>+{money(a.priceCents, 'USD')}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {cats.length > 0 && (
          <div className="lumio-xscroll" style={{ display: 'flex', gap: 9, overflowX: 'auto', paddingBottom: 10 }}>
            <button onClick={() => setCat(null)} style={chip(cat === null)}>All</button>
            {cats.map((c) => <button key={c.id} onClick={() => setCat(c.id)} style={chip(cat === c.id)}>{c.name}</button>)}
          </div>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(46%, 215px), 1fr))', gap: 'clamp(9px, 1.6vw, 13px)', marginTop: 8 }}>
          {shown.map((sv) => {
            const on = isOn(sv.id);
            return (
              <button key={sv.id} onClick={() => tap(sv.id)}
                style={{
                  position: 'relative', textAlign: 'left', borderRadius: 16, padding: '15px 17px', cursor: 'pointer',
                  background: on ? '#4f46e5' : '#fff',
                  border: `3px solid ${on ? '#4f46e5' : 'var(--ce2e8f0)'}`,
                  boxShadow: on ? '0 8px 20px rgba(79,70,229,0.28)' : 'none',
                  minHeight: 100, display: 'flex', flexDirection: 'column', gap: 8,
                  transition: 'background .12s ease, box-shadow .12s ease',
                }}>
                {on && (
                  <span style={{
                    position: 'absolute', top: -12, right: -10, width: 34, height: 34, borderRadius: '50%',
                    background: '#16a34a', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 19, fontWeight: 700, border: '3px solid #fff',
                  }}>✓</span>
                )}
                <span style={{ fontSize: 17.5, fontWeight: 600, color: on ? '#fff' : 'var(--c0f172a)', lineHeight: 1.25 }}>{sv.name}</span>
                <span style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 'auto' }}>
                  <span style={{ fontSize: 18.5, fontWeight: 700, color: on ? '#fff' : '#16a34a' }}>{money(sv.priceCents, 'USD')}</span>
                  <span style={{ fontSize: 14, color: on ? 'rgba(255,255,255,0.75)' : 'var(--c94a3b8)' }}>{sv.durationMinutes} min</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div style={{
        display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', flexShrink: 0,
        padding: 'clamp(12px, 2.4vw, 16px) clamp(14px, 2.6vw, 28px)',
        paddingBottom: 'max(clamp(12px, 2.4vw, 16px), env(safe-area-inset-bottom))',
        borderTop: '1px solid var(--ce2e8f0)', background: 'var(--cf8fafc)',
      }}>
        <span style={{ fontSize: 16.5, color: 'var(--c475569)' }}>
          {picked.length > 0
            ? <><strong style={{ color: '#4f46e5' }}>{picked.length} service{picked.length > 1 ? 's' : ''}{pickedAdds.length ? ` + ${pickedAdds.length} add-on${pickedAdds.length > 1 ? 's' : ''}` : ''}</strong> · <strong style={{ color: '#16a34a' }}>{money(total, 'USD')}</strong> · about {mins} min</>
            : 'Pick anything you like — or tell us at the chair'}
        </span>
        <span style={{ flex: 1 }} />
        <button onClick={() => send('submit')} disabled={!f.firstName.trim()}
          style={{ border: 'none', background: '#4f46e5', color: '#fff', borderRadius: 14, padding: '15px clamp(22px, 4vw, 38px)', fontSize: 'clamp(17px, 2.2vw, 19px)', fontWeight: 600, cursor: 'pointer', minHeight: 58, flex: '1 1 150px', opacity: f.firstName.trim() ? 1 : 0.45 }}>
          I&rsquo;m done
        </button>
      </div>
    </div>
  );
}

const lbl: React.CSSProperties = { display: 'block', fontSize: 15, color: 'var(--c475569)', marginBottom: 7, fontWeight: 600 };
