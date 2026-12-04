'use client';

/**
 * rt282 — the small popup on the booking page: "Lisa booked Acrylic Full set".
 *
 * For quiet salons: no counts, no times, first names only (the API decides
 * what may be said — public/social-proof.ts). This file decides WHEN, so it
 * never gets in the way:
 *   - rt284/285: first one 2 s after the page opens, each stays 4 s, 2 s
 *     between, rotating through every client for as long as the customer
 *     is choosing (lib/proof-queue.ts); ✕ stops them for the visit;
 *   - never while the customer is typing, and never on the confirm step;
 *   - only on the hosted page (inside a salon's website frame a fixed box
 *     would sit at the bottom of the frame, out of sight).
 * Order is shuffled per visit, so two customers do not see the same name.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { bt } from '../../../lib/i18n-book';

import { barLift } from '../../../lib/proof-place';
import { proofQueue, proofReviews, PROOF_FIRST_MS, PROOF_SHOW_MS, PROOF_GAP_MS, type Proof, type ProofItem as Item } from '../../../lib/proof-queue';

export function ProofPopup({ base, salonName, active, isMobile }: { base: string; salonName: string; active: boolean; isMobile: boolean }) {
  const [data, setData] = useState<Proof | null>(null);
  const [shown, setShown] = useState<Item | null>(null);
  const [stopped, setStopped] = useState(false);
  // Where we are in the queue for the WHOLE visit — moving from step 1 to 2
  // to 3 continues the list instead of starting it over.
  const nextIdx = useRef(0);

  useEffect(() => {
    let live = true;
    fetch(`${base}/proof`).then((r) => (r.ok ? r.json() : null)).then((j) => { if (live && j && Array.isArray(j.visits)) setData(j as Proof); }).catch(() => undefined);
    return () => { live = false; };
  }, [base]);

  // Shuffled once per visit.
  const queue = useMemo(() => proofQueue(data, salonName), [data, salonName]);
  const reviews = useMemo(() => proofReviews(data), [data]);
  // rt287: each review slot shows the NEXT review, so they rotate between rounds.
  const reviewIdx = useRef(0);

  useEffect(() => {
    if (!active || stopped || !queue.length) { setShown(null); return; }
    let timer: ReturnType<typeof setTimeout>;
    const typing = () => {
      const el = typeof document !== 'undefined' ? document.activeElement : null;
      return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT');
    };
    const next = () => {
      if (typing()) { timer = setTimeout(next, 2000); return; }
      // rt284: round and round — no cap; the list never runs out.
      const item = queue[nextIdx.current % queue.length];
      setShown(item.kind === 'review' && reviews.length ? reviews[reviewIdx.current++ % reviews.length] : item);
      nextIdx.current += 1;
      timer = setTimeout(() => { setShown(null); timer = setTimeout(next, PROOF_GAP_MS); }, PROOF_SHOW_MS);
    };
    // The first popup of the visit waits PROOF_FIRST_MS; after a step change, the usual gap.
    timer = setTimeout(next, nextIdx.current === 0 ? PROOF_FIRST_MS : PROOF_GAP_MS);
    return () => { clearTimeout(timer); setShown(null); };
  }, [active, stopped, queue, reviews]);

  // rt291: on a phone the popup sits just ABOVE the checkout bar, measured
  // live. At the top (rt289) it covered the salon's name, rating and buttons;
  // at a fixed bottom (rt282) the bar — whose height changes with "Just me /
  // Me + friends" or a group deal — hid it. Measuring the bar fixes both.
  const [lift, setLift] = useState<number | null>(null);
  useEffect(() => {
    if (!isMobile || !shown || typeof window === 'undefined') return;
    const measure = () => setLift(barLift(document, window.innerHeight));
    measure();
    const bar = document.querySelector('.lumio-bar');
    const ro = typeof ResizeObserver !== 'undefined' && bar ? new ResizeObserver(measure) : null;
    if (ro && bar) ro.observe(bar);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, { passive: true });
    return () => { ro?.disconnect(); window.removeEventListener('resize', measure); window.removeEventListener('scroll', measure); };
  }, [isMobile, shown]);

  if (!shown) return null;
  const visit = shown.kind === 'visit';
  return (
    <div role="status" aria-live="polite"
      style={{
        // rt289: on a phone the popup sits at the TOP, under the salon bar. At
        // the bottom it hid behind the checkout bar, whose height changes
        // ("Just me / Me + friends", a group deal) — on Nails5stars it was
        // covered completely. Above the bar's layer too, just in case.
        position: 'fixed', zIndex: 2147483100, left: isMobile ? 12 : 20, right: isMobile ? 12 : 'auto',
        ...(isMobile ? { bottom: lift ?? 'calc(150px + env(safe-area-inset-bottom, 0px))' } : { bottom: 20 }),
        width: isMobile ? 'auto' : 340,
        display: 'flex', alignItems: 'center', gap: 12, padding: isMobile ? '9px 10px 9px 12px' : '12px 12px 12px 14px', borderRadius: 16,
        background: '#ffffff', border: '1px solid #e9edf4', boxShadow: '0 18px 40px -16px rgba(15,42,82,.45)',
        fontFamily: 'inherit', color: '#0f2a52',
      }}>
      <span aria-hidden style={{ width: 36, height: 36, flexShrink: 0, borderRadius: 10, display: 'grid', placeItems: 'center', background: visit ? '#dcfce7' : '#fef3c7', color: visit ? '#16a34a' : '#b7791f' }}>
        {visit ? (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4M9 15l2 2 4-4" /></svg>
        ) : (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.8l2.8 6 6.5.7-4.9 4.4 1.4 6.4L12 17l-5.8 3.3 1.4-6.4-4.9-4.4 6.5-.7z" /></svg>
        )}
      </span>
      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontSize: isMobile ? 13 : 13.5, fontWeight: 700 }}>{shown.title}</span>
        <span style={{ fontSize: 12.5, color: '#64748b', lineHeight: 1.4, overflow: 'hidden', textOverflow: 'ellipsis', display: '-webkit-box', WebkitLineClamp: isMobile ? 1 : 2, WebkitBoxOrient: 'vertical' }}>{shown.sub}</span>
      </span>
      <button type="button" aria-label={bt('Close')} onClick={() => { setStopped(true); setShown(null); }}
        style={{ width: 32, height: 32, flexShrink: 0, borderRadius: '50%', border: 0, background: '#f1f5f9', color: '#64748b', fontSize: 13, cursor: 'pointer' }}>✕</button>
    </div>
  );
}
