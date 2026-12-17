'use client';

/**
 * rt469 — "Have a design in mind?" for the client, after booking.
 *
 * One small card under the booking summary. Most clients ignore it; the ones
 * who tap "Send" get a sheet: up to three photos, the salon's design levels
 * with their price range ("Medium +$15 – $25 · +20 min"), a short note and the
 * estimated total. Sent, the card becomes one line with the photos and the
 * range they agreed to. The same card sits on the appointment's self-service
 * page (/appt/<token>), so a client who forgot can send it later.
 *
 * The key is the appointment's signed self-service token; nothing else.
 */
import { useEffect, useRef, useState } from 'react';
import { bt, btf } from '@/lib/i18n-book';
import { compressImageToFit } from '@/lib/image';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8005/api';
const INK = '#0f1f3d';
const MUTED = '#64748b';
const UNSURE = 'unsure';

interface Level { key: string; name: string; example: string; minCents: number; maxCents: number; minutes: number }
interface Design { photos: string[]; level: string | null; levelName: string | null; note: string; priceMinCents: number | null; priceMaxCents: number | null; extraMinutes: number }
interface Info {
  enabled: boolean; open: boolean; showPrices: boolean; levels: Level[]; currency: string;
  servicePriceCents: number; tech: string | null; maxPhotos: number; design: Design | null;
}

function money(cents: number, cur: string): string {
  try {
    return new Intl.NumberFormat(cur === 'VND' ? 'vi-VN' : 'en-US', { style: 'currency', currency: cur || 'USD', maximumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
  } catch { return `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`; }
}
const range = (a: number, b: number, cur: string) => (a === b ? money(a, cur) : `${money(a, cur)} – ${money(b, cur)}`);

export function DesignPhotoCard({ token, accent = '#b3203a' }: { token: string; accent?: string }) {
  const [info, setInfo] = useState<Info | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!token) return;
    let gone = false;
    fetch(`${API_URL}/public/design/${encodeURIComponent(token)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!gone) setInfo(d); })
      .catch(() => undefined);
    return () => { gone = true; };
  }, [token]);

  if (!info || !info.enabled) return null;
  const sent = info.design && (info.design.photos.length > 0 || info.design.note) ? info.design : null;
  if (!info.open && !sent) return null;
  const cur = info.currency;
  const lo = info.levels.length ? Math.min(...info.levels.map((l) => l.minCents)) : 0;
  const hi = info.levels.length ? Math.max(...info.levels.map((l) => l.maxCents)) : 0;

  return (
    <>
      {sent ? (
        <div style={{ border: '1px solid #e6eaf2', borderRadius: 16, padding: '12px 14px', background: '#fff' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Stack photos={sent.photos} />
            <span style={{ flex: 1, minWidth: 0 }}>
              <b style={{ display: 'block', fontSize: 14, color: INK }}>
                {info.tech ? btf('Design sent to {name} ✓', { name: info.tech }) : bt('Design sent ✓')}
              </b>
              <span style={{ fontSize: 13, color: MUTED }}>
                {sent.levelName ? `${sent.levelName}` : bt('Photo sent')}
                {sent.priceMinCents != null && sent.priceMaxCents != null ? <> · <b style={{ color: INK }}>+{range(sent.priceMinCents, sent.priceMaxCents, cur)}</b></> : null}
                {sent.extraMinutes ? ` · +${sent.extraMinutes} min` : ''}
              </span>
            </span>
            {info.open && (
              <button type="button" onClick={() => setOpen(true)} style={{ border: 'none', background: 'none', color: accent, fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit', minHeight: 40 }}>{bt('Edit')}</button>
            )}
          </div>
          {sent.priceMinCents != null && sent.priceMaxCents != null && info.servicePriceCents > 0 && (
            <div style={{ marginTop: 9, paddingTop: 9, borderTop: '1px solid #eef1f6', display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
              <span style={{ color: MUTED }}>{bt('Estimated total')}</span>
              <b style={{ color: INK }}>{range(info.servicePriceCents + sent.priceMinCents, info.servicePriceCents + sent.priceMaxCents, cur)}</b>
            </div>
          )}
        </div>
      ) : (
        <div style={{ border: `1.5px dashed ${accent}55`, background: `${accent}0d`, borderRadius: 16, padding: '12px 14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span aria-hidden style={{ fontSize: 22 }}>📷</span>
            <span style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
              <b style={{ display: 'block', fontSize: 15, color: INK }}>{bt('Have a design in mind?')}</b>
              <span style={{ fontSize: 13, color: MUTED }}>
                {info.tech ? btf('Send a photo so {name} can get ready · optional', { name: info.tech }) : bt('Send a photo so your tech can get ready · optional')}
              </span>
            </span>
            <button type="button" onClick={() => setOpen(true)} style={{ border: 'none', borderRadius: 999, background: accent, color: '#fff', fontWeight: 700, fontSize: 14, padding: '0 16px', minHeight: 40, cursor: 'pointer', fontFamily: 'inherit' }}>{bt('Send')}</button>
          </div>
          {info.showPrices && info.levels.length > 0 && (
            <div style={{ marginTop: 9, paddingTop: 9, borderTop: `1px solid ${accent}22`, fontSize: 13, color: '#475569', lineHeight: 1.5, textAlign: 'left' }}>
              💅 {bt('Design:')} <b style={{ color: INK }}>+{range(lo, hi, cur)}</b> {bt('by level. Your tech charges within the range you see — no surprises.')}
            </div>
          )}
        </div>
      )}
      {open && <DesignSheet token={token} info={info} accent={accent} onClose={() => setOpen(false)} onSaved={(d) => { setInfo({ ...info, design: d }); setOpen(false); }} />}
    </>
  );
}

function Stack({ photos }: { photos: string[] }) {
  if (!photos.length) return <span aria-hidden style={{ fontSize: 22 }}>📝</span>;
  return (
    <span style={{ display: 'flex', flexShrink: 0 }}>
      {photos.slice(0, 2).map((p, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={p} src={p} alt="" style={{ width: 38, height: 38, borderRadius: 9, objectFit: 'cover', border: '2px solid #fff', marginLeft: i ? -12 : 0, background: '#f1f5f9' }} />
      ))}
    </span>
  );
}

function DesignSheet({ token, info, accent, onClose, onSaved }: { token: string; info: Info; accent: string; onClose: () => void; onSaved: (d: Design) => void }) {
  const d0 = info.design;
  const [photos, setPhotos] = useState<string[]>(d0?.photos ?? []);
  const [level, setLevel] = useState<string | null>(d0?.level ?? null);
  const [note, setNote] = useState(d0?.note ?? '');
  const [busy, setBusy] = useState<'upload' | 'send' | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const cur = info.currency;
  const prices = info.showPrices && info.levels.length > 0;
  // A sheet from the bottom on a phone, a centred card on a computer.
  const [wide] = useState(() => typeof window !== 'undefined' && window.matchMedia?.('(min-width: 640px)').matches);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', esc); };
  }, [onClose]);

  async function add(files: File[]) {
    if (!files.length) return;
    setErr(null); setBusy('upload');
    try {
      for (const f of files.slice(0, info.maxPhotos - photos.length)) {
        const dataUrl = await compressImageToFit(f, { maxSide: 1280, maxChars: 1_400_000, quality: 0.85 });
        const r = await fetch(`${API_URL}/public/design/${encodeURIComponent(token)}/photo`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dataUrl }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.message || bt('Could not upload the photo.'));
        setPhotos((p) => [...p, j.url].slice(0, info.maxPhotos));
      }
    } catch (e) { setErr(e instanceof Error ? e.message : bt('Could not upload the photo.')); }
    finally { setBusy(null); if (fileRef.current) fileRef.current.value = ''; }
  }

  async function send() {
    setErr(null); setBusy('send');
    try {
      const r = await fetch(`${API_URL}/public/design/${encodeURIComponent(token)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ photos, level, note }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.message || bt('Could not send. Please try again.'));
      onSaved(j.design);
    } catch (e) { setErr(e instanceof Error ? e.message : bt('Could not send. Please try again.')); setBusy(null); }
  }

  const chosen = level === UNSURE
    ? { min: Math.min(...info.levels.map((l) => l.minCents)), max: Math.max(...info.levels.map((l) => l.maxCents)) }
    : (() => { const l = info.levels.find((x) => x.key === level); return l ? { min: l.minCents, max: l.maxCents } : null; })();
  const canSend = (photos.length > 0 || note.trim().length > 0) && busy === null;

  return (
    <div role="dialog" aria-modal="true" aria-label={bt('Design photo')} style={{ position: 'fixed', inset: 0, zIndex: 1000, display: 'flex', alignItems: wide ? 'center' : 'flex-end', justifyContent: 'center', padding: wide ? 16 : 0 }}>
      <div onClick={onClose} style={{ position: 'absolute', inset: 0, background: 'rgba(15,23,42,.45)' }} />
      <div style={{ position: 'relative', width: '100%', maxWidth: 480, maxHeight: '92dvh', overflowY: 'auto', background: '#fff', borderRadius: wide ? 22 : '22px 22px 0 0', padding: '10px 16px calc(16px + env(safe-area-inset-bottom, 0px))', color: INK, boxShadow: '0 -10px 40px rgba(15,23,42,.18)' }}>
        {!wide && <div style={{ width: 40, height: 5, borderRadius: 9, background: '#e2e8f0', margin: '0 auto 10px' }} />}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <b style={{ fontSize: 18 }}>{bt('Design photo')}</b>
          <button type="button" onClick={onClose} aria-label={bt('Close')} style={{ border: 'none', background: 'none', fontSize: 22, color: '#94a3b8', cursor: 'pointer', minWidth: 40, minHeight: 40 }}>✕</button>
        </div>
        <div style={{ fontSize: 13, color: MUTED, margin: '0 0 10px' }}>
          {info.tech ? btf('For {name} · up to {n} photos', { name: info.tech, n: info.maxPhotos }) : btf('Up to {n} photos', { n: info.maxPhotos })}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
          {photos.map((p) => (
            <div key={p} style={{ position: 'relative', aspectRatio: '1.2', borderRadius: 12, overflow: 'hidden', background: '#f1f5f9' }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              <button type="button" aria-label={bt('Remove')} onClick={() => setPhotos((x) => x.filter((y) => y !== p))}
                style={{ position: 'absolute', top: 4, right: 4, width: 26, height: 26, borderRadius: 999, border: 'none', background: 'rgba(15,23,42,.6)', color: '#fff', fontSize: 13, cursor: 'pointer' }}>✕</button>
            </div>
          ))}
          {photos.length < info.maxPhotos && (
            <button type="button" onClick={() => fileRef.current?.click()} disabled={busy !== null}
              style={{ aspectRatio: '1.2', borderRadius: 12, border: '1.5px dashed #cbd5e1', background: '#fff', color: '#94a3b8', fontSize: busy === 'upload' ? 12 : 26, cursor: 'pointer', fontFamily: 'inherit' }}>
              {busy === 'upload' ? bt('Uploading…') : '＋'}
            </button>
          )}
        </div>
        <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => void add(Array.from(e.target.files ?? []))} />

        {prices && (
          <>
            <div style={{ margin: '14px 0 6px', fontSize: 13, fontWeight: 700, color: '#334155' }}>{bt('How detailed is it?')}</div>
            <div style={{ display: 'grid', gap: 6 }}>
              {[...info.levels.map((l) => ({ key: l.key, name: l.name, ex: l.example, price: `+${range(l.minCents, l.maxCents, cur)}`, min: l.minutes ? `+${l.minutes} min` : '' })),
                { key: UNSURE, name: bt('Not sure'), ex: bt('Your tech picks the level from the photo'), price: range(Math.min(...info.levels.map((l) => l.minCents)), Math.max(...info.levels.map((l) => l.maxCents)), cur), min: '' }]
                .map((o) => {
                  const on = level === o.key;
                  return (
                    <button key={o.key} type="button" onClick={() => setLevel(o.key)}
                      style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 12, border: `1.5px solid ${on ? accent : '#e2e8f0'}`, background: on ? `${accent}0f` : '#fff', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', color: INK }}>
                      <span style={{ width: 18, height: 18, borderRadius: '50%', border: `2px solid ${on ? accent : '#cbd5e1'}`, display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                        {on && <span style={{ width: 8, height: 8, borderRadius: '50%', background: accent }} />}
                      </span>
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <b style={{ fontSize: 14 }}>{o.name}</b>
                        {o.ex && <span style={{ display: 'block', fontSize: 12, color: MUTED }}>{o.ex}</span>}
                      </span>
                      <span style={{ textAlign: 'right', flexShrink: 0 }}>
                        <b style={{ fontSize: 14 }}>{o.price}</b>
                        {o.min && <span style={{ display: 'block', fontSize: 11, color: '#94a3b8' }}>{o.min}</span>}
                      </span>
                    </button>
                  );
                })}
            </div>
          </>
        )}

        <input value={note} onChange={(e) => setNote(e.target.value.slice(0, 300))} placeholder={bt('Note for your tech (shape, length, colour…)')}
          style={{ width: '100%', boxSizing: 'border-box', marginTop: 12, border: '1.5px solid #e2e8f0', borderRadius: 12, padding: '11px 12px', fontSize: 16, fontFamily: 'inherit', color: INK, background: '#fff', outline: 'none' }} />

        {prices && chosen && info.servicePriceCents > 0 && (
          <div style={{ marginTop: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 14 }}>
            <span style={{ color: MUTED }}>{bt('Estimated total')}</span>
            <b>{money(info.servicePriceCents, cur)} + {range(chosen.min, chosen.max, cur)}</b>
          </div>
        )}
        {err && <p style={{ margin: '10px 0 0', color: '#b91c1c', fontSize: 13 }}>{err}</p>}

        <button type="button" onClick={() => void send()} disabled={!canSend}
          style={{ width: '100%', marginTop: 12, minHeight: 50, border: 'none', borderRadius: 999, background: accent, color: '#fff', fontWeight: 800, fontSize: 16, cursor: canSend ? 'pointer' : 'default', opacity: canSend ? 1 : 0.55, fontFamily: 'inherit' }}>
          {busy === 'send' ? bt('Sending…') : bt('Send to salon')}
        </button>
        {prices && (
          <p style={{ textAlign: 'center', fontSize: 12, color: MUTED, margin: '8px 0 0', lineHeight: 1.45 }}>
            {bt('Your tech charges within this range. Only above it would they ask you first.')}
          </p>
        )}
      </div>
    </div>
  );
}
