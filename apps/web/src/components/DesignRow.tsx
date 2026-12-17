'use client';

/**
 * rt469 — the client's design photo, for the desk and the technician.
 *
 * One line in the appointment's details: two thumbnails, "Mẫu khách gửi · 2
 * ảnh", the level and the range the client agreed to, and whether the tech has
 * looked. Nothing at all when there is no design. Tap the line for the photos
 * full size, the note, and "✓ Đã xem".
 */
import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../lib/auth';
import { markDesignSeen, useDesignMark } from '../lib/design-marks';

interface Design {
  photos: string[]; level: string | null; levelName: string | null; note: string;
  priceMinCents: number | null; priceMaxCents: number | null; extraMinutes: number;
  seen: boolean; currency: string;
}

function money(cents: number, cur: string, vi: boolean): string {
  try {
    return new Intl.NumberFormat(cur === 'VND' ? 'vi-VN' : 'en-US', { style: 'currency', currency: cur || 'USD', maximumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
  } catch { return `$${(cents / 100).toFixed(0)}`; }
}
export function designRangeText(d: Pick<Design, 'priceMinCents' | 'priceMaxCents' | 'currency'>, vi: boolean): string | null {
  if (d.priceMinCents == null || d.priceMaxCents == null) return null;
  const a = money(d.priceMinCents, d.currency, vi);
  return d.priceMinCents === d.priceMaxCents ? `+${a}` : `+${a} – ${money(d.priceMaxCents, d.currency, vi)}`;
}

export function DesignRow({ appointmentId, vi, at = 'bottom' }: { appointmentId: string; vi: boolean; /** where its spacing goes: under it (detail drawer) or above it (staff sheet) */ at?: 'top' | 'bottom' }) {
  const { token } = useAuth();
  const [d, setD] = useState<Design | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!token || !appointmentId) return;
    let gone = false;
    setD(null);
    apiFetch<Design | null>(`/appointment-designs/${encodeURIComponent(appointmentId)}`, { token })
      .then((x) => { if (!gone) setD(x && (x.photos?.length || x.note) ? x : null); })
      .catch(() => undefined);
    return () => { gone = true; };
  }, [token, appointmentId]);

  const seen = useCallback(async () => {
    if (!token) return;
    await apiFetch(`/appointment-designs/${encodeURIComponent(appointmentId)}/seen`, { method: 'POST', token }).catch(() => undefined);
    setD((x) => (x ? { ...x, seen: true } : x));
    markDesignSeen(appointmentId);
  }, [token, appointmentId]);

  if (!d) return null;
  const range = designRangeText(d, vi);
  const meta = [d.levelName, range, d.extraMinutes ? `+${d.extraMinutes} ${vi ? 'phút' : 'min'}` : null].filter(Boolean).join(' · ');

  return (
    <>
      <button type="button" onClick={() => setOpen(true)}
        style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '9px 10px', margin: at === 'top' ? '12px 0 0' : '0 0 12px', borderRadius: 12, border: '1px solid rgba(236,72,153,.28)', background: 'rgba(236,72,153,.07)', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', color: 'var(--cf1f5f9)' }}>
        {d.photos.length ? (
          <span style={{ display: 'flex', flexShrink: 0 }}>
            {d.photos.slice(0, 2).map((p, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={p} src={p} alt="" style={{ width: 36, height: 36, borderRadius: 8, objectFit: 'cover', border: '2px solid var(--c111827)', marginLeft: i ? -12 : 0, background: 'var(--c1e293b)' }} />
            ))}
          </span>
        ) : <span aria-hidden style={{ fontSize: 20 }}>📝</span>}
        <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', lineHeight: 1.35 }}>
          <b style={{ fontSize: 13 }}>{vi ? 'Mẫu khách gửi' : 'Client design'}{d.photos.length ? ` · ${d.photos.length} ${vi ? 'ảnh' : d.photos.length > 1 ? 'photos' : 'photo'}` : ''}</b>
          {(meta || d.note) && (
            <span style={{ fontSize: 12, color: 'var(--c94a3b8)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {meta}{meta && d.note ? ' · ' : ''}{d.note ? `“${d.note}”` : ''}
            </span>
          )}
          <span style={{ fontSize: 12, fontWeight: 700, color: d.seen ? 'var(--ink-good)' : 'var(--ink-warn)' }}>
            {d.seen ? (vi ? '✓ Thợ đã xem' : '✓ Tech has seen it') : (vi ? '● Thợ chưa xem' : '● Not seen yet')}
          </span>
        </span>
        <span aria-hidden style={{ color: 'var(--c94a3b8)', fontSize: 18 }}>›</span>
      </button>
      {open && <DesignViewer d={d} vi={vi} range={range} onClose={() => setOpen(false)} onSeen={() => { void seen(); setOpen(false); }} />}
    </>
  );
}

function DesignViewer({ d, vi, range, onClose, onSeen }: { d: Design; vi: boolean; range: string | null; onClose: () => void; onSeen: () => void }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') setI((x) => Math.min(d.photos.length - 1, x + 1));
      if (e.key === 'ArrowLeft') setI((x) => Math.max(0, x - 1));
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [d.photos.length, onClose]);

  return (
    <div role="dialog" aria-modal="true" style={{ position: 'fixed', inset: 0, zIndex: 120, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 'max(12px, env(safe-area-inset-top, 0px)) 12px max(12px, env(safe-area-inset-bottom, 0px))' }}>
      <div onClick={onClose} style={{ position: 'absolute', inset: 0, background: 'rgba(2,6,23,.78)' }} />
      <div style={{ position: 'relative', width: '100%', maxWidth: 520, maxHeight: '100%', overflowY: 'auto', borderRadius: 18, background: 'var(--c111827)', color: 'var(--cf1f5f9)', padding: 14, display: 'flex', flexDirection: 'column', gap: 10, boxShadow: '0 20px 60px rgba(0,0,0,.45)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <b style={{ fontSize: 16 }}>{vi ? 'Mẫu khách gửi' : 'Client design'}</b>
          <button type="button" onClick={onClose} aria-label={vi ? 'Đóng' : 'Close'} style={{ border: 'none', background: 'none', color: 'var(--c94a3b8)', fontSize: 24, cursor: 'pointer', minWidth: 40, minHeight: 40 }}>×</button>
        </div>
        {d.photos.length > 0 && (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={d.photos[i]} alt="" style={{ width: '100%', maxHeight: '58dvh', objectFit: 'contain', borderRadius: 12, background: 'var(--c0b1120)' }} />
            {d.photos.length > 1 && (
              <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
                {d.photos.map((p, k) => (
                  <button key={p} type="button" onClick={() => setI(k)} aria-label={`${k + 1}`}
                    style={{ padding: 0, border: k === i ? '2px solid #ec4899' : '2px solid transparent', borderRadius: 9, background: 'none', cursor: 'pointer', opacity: k === i ? 1 : 0.6 }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p} alt="" style={{ width: 48, height: 48, borderRadius: 7, objectFit: 'cover', display: 'block' }} />
                  </button>
                ))}
              </div>
            )}
          </>
        )}
        {(d.note || d.levelName || range) && (
          <div style={{ borderRadius: 12, background: 'var(--c1e293b)', padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 4 }}>
            {d.note && <span style={{ fontSize: 14 }}>“{d.note}”</span>}
            {(d.levelName || range) && (
              <span style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>
                {vi ? 'Khách chọn: ' : 'Client chose: '}<b style={{ color: 'var(--cf1f5f9)' }}>{[d.levelName, range].filter(Boolean).join(' · ')}</b>
                {d.extraMinutes ? ` · +${d.extraMinutes} ${vi ? 'phút' : 'min'}` : ''}
              </span>
            )}
            {range && (
              <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>
                {vi ? 'Khách đã thấy khoảng giá này. Tính trong khoảng thì không cần hỏi lại.' : 'The client saw this range. Inside it, no need to ask again.'}
              </span>
            )}
          </div>
        )}
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" onClick={onClose}
            style={{ flex: 1, minHeight: 46, borderRadius: 12, border: '1px solid var(--c334155)', background: 'var(--c111827)', color: 'var(--cf1f5f9)', fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }}>
            {vi ? 'Đóng' : 'Close'}
          </button>
          {!d.seen && (
            <button type="button" onClick={onSeen}
              style={{ flex: 1, minHeight: 46, borderRadius: 12, border: 'none', background: '#4f46e5', color: '#fff', fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }}>
              {vi ? '✓ Đã xem, làm được' : '✓ Seen, can do'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** rt469: the small "📷 Mẫu" on a technician's list — her cue to open the booking. */
export function DesignPill({ id, vi }: { id: string; vi: boolean }) {
  const d = useDesignMark(id);
  if (!d) return null;
  return (
    <span title={vi ? 'Khách gửi ảnh mẫu' : 'Client sent a design'}
      style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0, fontSize: 12, fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: 'rgba(236,72,153,.14)', color: 'var(--cf1f5f9)' }}>
      📷 {vi ? 'Mẫu' : 'Design'}{!d.seen && <span style={{ width: 6, height: 6, borderRadius: 9, background: '#ec4899' }} />}
    </span>
  );
}
