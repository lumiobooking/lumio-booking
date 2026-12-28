'use client';

/**
 * rt717 — THE POST AS FACEBOOK SHOWS IT. An album is a grid on the page and
 * one large picture when a customer taps it; the person who approves it sees
 * both here, with the very pictures that will be sent (rt719: four squares
 * for a designed post). Three photos put up by hand are drawn the way the
 * Page itself cuts them: a tall half and two squares.
 */
import { useState } from 'react';

/** Does this post go to Facebook as a grid the machine lays out for? Pure. */
export function hasFacebookGrid(p: { channels: string[]; media?: { kind: string }[] | null; status: string; mediaPurged?: boolean; skipped?: { channel: string }[]; designing?: boolean }): boolean {
  const m = p.media ?? [];
  return !p.mediaPurged && !p.designing && p.status !== 'posted' && p.status !== 'publishing' && p.channels.includes('facebook') && !p.skipped?.some((x) => x.channel === 'facebook')
    && (m.length === 3 || m.length === 4) && m.every((x) => x.kind === 'image');
}

export function FacebookGrid({ pictures, vi, maxHeight }: { pictures: string[]; vi: boolean; maxHeight: string }) {
  const [big, setBig] = useState<number | null>(null);
  const three = pictures.length === 3;
  const tile = (i: number, style: React.CSSProperties) => (
    <button key={i} type="button" onClick={() => setBig(i)} aria-label={vi ? `Mở lớn ảnh ${i + 1}` : `Open picture ${i + 1}`}
      style={{ all: 'unset', cursor: 'pointer', overflow: 'hidden', minWidth: 0, minHeight: 0, ...style }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={pictures[i]} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
    </button>
  );
  if (big !== null) {
    return (
      <button type="button" onClick={() => setBig(null)} aria-label={vi ? 'Quay lại lưới' : 'Back to the grid'} style={{ all: 'unset', cursor: 'pointer', display: 'flex', justifyContent: 'center', maxWidth: '100%' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={pictures[big]} alt="" style={{ maxWidth: '100%', maxHeight, objectFit: 'contain', display: 'block' }} />
      </button>
    );
  }
  return (
    <div style={{ width: `min(100%, ${maxHeight})`, aspectRatio: '1 / 1', display: 'grid', gap: 2, background: '#ffffff', gridTemplateColumns: '1fr 1fr', gridTemplateRows: '1fr 1fr' }}>
      {three ? <>{tile(0, { gridRow: '1 / span 2' })}{tile(1, {})}{tile(2, {})}</> : pictures.map((_, i) => tile(i, {}))}
    </div>
  );
}
