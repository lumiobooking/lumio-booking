'use client';

/**
 * rt717 — THE POST AS FACEBOOK SHOWS IT. An album is a grid on the page and
 * one large picture when a customer taps it; the person who approves it sees
 * both here, with the very pictures that will be sent (rt720: one to
 * six, by the post's subject). The tiles are drawn the way the Page itself
 * lays them: two side by side; a tall half and two squares; four squares; two
 * above three, the last one counting what is not shown.
 */
import { useState } from 'react';

/** Does this post go to Facebook as a grid the machine lays out for? Pure. */
export function hasFacebookGrid(p: { channels: string[]; media?: { kind: string }[] | null; status: string; mediaPurged?: boolean; skipped?: { channel: string }[]; designing?: boolean }): boolean {
  const m = p.media ?? [];
  return !p.mediaPurged && !p.designing && p.status !== 'posted' && p.status !== 'publishing' && p.channels.includes('facebook') && !p.skipped?.some((x) => x.channel === 'facebook')
    && m.length >= 2 && m.length <= 6 && m.every((x) => x.kind === 'image');
}

export function FacebookGrid({ pictures, vi, maxHeight }: { pictures: string[]; vi: boolean; maxHeight: string }) {
  const [big, setBig] = useState<number | null>(null);
  const three = pictures.length === 3;
  const tile = (i: number, style: React.CSSProperties, more = '') => (
    <button key={i} type="button" onClick={() => setBig(i)} aria-label={vi ? `Mở lớn ảnh ${i + 1}` : `Open picture ${i + 1}`}
      style={{ all: 'unset', cursor: 'pointer', overflow: 'hidden', minWidth: 0, minHeight: 0, position: 'relative', ...style }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={pictures[i]} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
      {more && <span aria-hidden="true" style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', background: 'rgba(0,0,0,.45)', color: '#fff', fontSize: 24, fontWeight: 700 }}>{more}</span>}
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
  const n = pictures.length; const five = n >= 5; const shown = Math.min(n, 5);
  const place = (i: number): React.CSSProperties => (three ? (i === 0 ? { gridRow: '1 / span 2' } : {}) : five ? { gridColumn: i < 2 ? 'span 3' : 'span 2' } : {});
  return (
    <div style={{ width: `min(100%, ${maxHeight})`, aspectRatio: n === 2 ? '2 / 1' : five ? '6 / 5' : '1 / 1', display: 'grid', gap: 2, background: '#ffffff', gridTemplateColumns: five ? 'repeat(6, minmax(0, 1fr))' : '1fr 1fr', gridTemplateRows: five ? '3fr 2fr' : n === 2 ? '1fr' : '1fr 1fr' }}>
      {Array.from({ length: shown }, (_, i) => tile(i, place(i), i === 4 && n > 5 ? `+${n - 5}` : ''))}
    </div>
  );
}
