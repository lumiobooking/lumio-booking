'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8005/api';

interface Ctx {
  salonName: string;
  branding?: { accentColor?: string; logoUrl?: string };
  staff: { id: string; name: string; avatarUrl: string | null } | null;
  enabled: boolean;
  reviewMode?: 'direct' | 'rate_first';
  customerPoints: number;
  minRatingForGoogle: number;
  hasGoogle: boolean;
  googleUrl?: string | null;
}

type Phase = 'rate' | 'comment' | 'done';

// A stable anonymous per-device id (used server-side to dedupe reward counting).
function deviceId(): string {
  try {
    let id = localStorage.getItem('lumio_device_id');
    if (!id) { id = (crypto.randomUUID?.() ?? String(Math.random()).slice(2)) + Date.now().toString(36); localStorage.setItem('lumio_device_id', id); }
    return id;
  } catch { return ''; }
}

export default function ReviewPage() {
  const params = useParams();
  const slug = String(params?.slug ?? '');
  const staffId = String(params?.staffId ?? '');

  const [ctx, setCtx] = useState<Ctx | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>('rate');
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [phone, setPhone] = useState('');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ points: number; googleUrl: string | null; invited: boolean } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [googleWords, setGoogleWords] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetch(`${API_URL}/public/review/${encodeURIComponent(slug)}/${encodeURIComponent(staffId)}`)
      .then((r) => r.ok ? r.json() : Promise.reject())
      .then(setCtx)
      .catch(() => setLoadErr('This review link is not available.'));
  }, [slug, staffId]);

  const accent = ctx?.branding?.accentColor || '#6366f1';

  const submit = useCallback(async (stars: number, text: string) => {
    setBusy(true); setErr(null);
    try {
      const res = await fetch(`${API_URL}/public/review`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug, staffId, rating: stars, comment: text || undefined, phone: phone.trim() || undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Could not submit');
      setResult({ points: data.customerPointsAwarded ?? 0, googleUrl: data.googleReviewUrl ?? null, invited: data.invitedToGoogle !== false });
      setPhase('done');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not submit'); setBusy(false);
    }
  }, [slug, staffId, phone]);

  function tapStar(r: number) {
    if (busy) return;
    setRating(r);
    // High rating → submit instantly. Low rating → ask what went wrong first.
    if (ctx && r >= ctx.minRatingForGoogle) submit(r, '');
    else setPhase('comment');
  }

  // The Google links open from a REAL anchor tap, not a JS redirect: iOS only
  // honors the Google Maps universal link (opening the app, where the customer is
  // already signed in) on a genuine tap — a `window.location` redirect opens Safari
  // instead. So the buttons below are <a> elements and these helpers only do
  // best-effort side work (copying words / logging) without blocking navigation.

  function copyWords() {
    const words = googleWords.trim();
    if (words) { try { navigator.clipboard?.writeText(words); setCopied(true); } catch { /* ignore */ } }
  }

  // Fire-and-forget send log so the salon can still count this tap for the tech.
  function logSend() {
    try {
      const body = JSON.stringify({ slug, staffId, deviceId: deviceId() });
      if (navigator.sendBeacon) navigator.sendBeacon(`${API_URL}/public/review-send`, new Blob([body], { type: 'application/json' }));
      else fetch(`${API_URL}/public/review-send`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => undefined);
    } catch { /* ignore */ }
  }

  if (loadErr) return <Center accent="#6366f1"><p style={{ color: 'var(--c64748b)' }}>{loadErr}</p></Center>;
  if (!ctx) return <Center accent="#6366f1"><p style={{ color: 'var(--c94a3b8)' }}>Loading…</p></Center>;
  if (!ctx.enabled) return <Center accent={accent}><p style={{ color: 'var(--c64748b)' }}>Thank you for visiting {ctx.salonName}!</p></Center>;

  // ---- DIRECT MODE: one-tap straight to Google ----
  if (ctx.reviewMode === 'direct') {
    return (
      <Center accent={accent}>
        <div style={card}>
          <div style={{ textAlign: 'center' }}>
            {ctx.branding?.logoUrl
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={ctx.branding.logoUrl} alt={ctx.salonName} style={{ height: 40, objectFit: 'contain', marginBottom: 8 }} />
              : <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--c0f172a)' }}>{ctx.salonName}</div>}
          </div>
          <div style={{ textAlign: 'center', marginTop: 18 }}>
            {ctx.staff?.avatarUrl
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={ctx.staff.avatarUrl} alt={ctx.staff.name} width={84} height={84} style={{ borderRadius: '50%', objectFit: 'cover', border: `3px solid ${accent}22` }} />
              : <div style={{ width: 84, height: 84, borderRadius: '50%', background: `${accent}1a`, color: accent, display: 'grid', placeItems: 'center', fontSize: 32, fontWeight: 700, margin: '0 auto' }}>{(ctx.staff?.name || ctx.salonName).charAt(0).toUpperCase()}</div>}
            <h1 style={{ fontSize: 22, margin: '14px 0 4px', color: 'var(--c0f172a)', lineHeight: 1.25 }}>
              Thank you{ctx.staff ? <> for visiting <span style={{ color: accent }}>{ctx.staff.name}</span></> : ''}! 💛
            </h1>
            <p style={{ color: 'var(--c64748b)', fontSize: 14, margin: '0 0 20px' }}>A quick Google review would mean the world to us.</p>
          </div>
          {ctx.googleUrl ? (
            <>
              <a href={appDeepLink(ctx.googleUrl)} onClick={logSend} style={{ ...bigBtn, background: accent, display: 'block', textAlign: 'center', textDecoration: 'none' }}>
                ⭐ Leave a Google review
              </a>
              <p style={{ color: 'var(--c94a3b8)', fontSize: 12, margin: '12px 0 0', textAlign: 'center', lineHeight: 1.4 }}>
                Opens the Google Maps app on your phone — you&apos;re already signed in there, no password needed.
              </p>
            </>
          ) : (
            <p style={{ color: 'var(--c78350f)', fontSize: 13, textAlign: 'center', background: 'var(--cfef3c7)', borderRadius: 10, padding: 12 }}>
              The salon hasn&apos;t finished setting up Google reviews yet.
            </p>
          )}
          <div style={{ textAlign: 'center', marginTop: 22, fontSize: 11, color: 'var(--ccbd5e1)' }}>Powered by Lumio Booking</div>
        </div>
      </Center>
    );
  }

  return (
    <Center accent={accent}>
      <div style={card}>
        {/* Header */}
        <div style={{ textAlign: 'center' }}>
          {ctx.branding?.logoUrl
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={ctx.branding.logoUrl} alt={ctx.salonName} style={{ height: 40, objectFit: 'contain', marginBottom: 8 }} />
            : <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--c0f172a)' }}>{ctx.salonName}</div>}
        </div>

        {phase !== 'done' && (
          <>
            <div style={{ textAlign: 'center', marginTop: 18 }}>
              {ctx.staff?.avatarUrl
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={ctx.staff.avatarUrl} alt={ctx.staff.name} width={76} height={76} style={{ borderRadius: '50%', objectFit: 'cover', border: `3px solid ${accent}22` }} />
                : <div style={{ width: 76, height: 76, borderRadius: '50%', background: `${accent}1a`, color: accent, display: 'grid', placeItems: 'center', fontSize: 30, fontWeight: 700, margin: '0 auto' }}>{(ctx.staff?.name || ctx.salonName).charAt(0).toUpperCase()}</div>}
              <h1 style={{ fontSize: 22, margin: '14px 0 4px', color: 'var(--c0f172a)', lineHeight: 1.25 }}>
                How was your visit{ctx.staff ? <> with <span style={{ color: accent }}>{ctx.staff.name}</span></> : ''}?
              </h1>
              <p style={{ color: 'var(--c64748b)', fontSize: 14, margin: 0 }}>Tap to rate — it takes a second.</p>
            </div>

            {/* Stars */}
            <div style={{ display: 'flex', justifyContent: 'center', gap: 6, margin: '22px 0 6px' }}>
              {[1, 2, 3, 4, 5].map((n) => {
                const active = (hover || rating) >= n;
                return (
                  <button key={n} type="button" aria-label={`${n} star`} disabled={busy}
                    onMouseEnter={() => setHover(n)} onMouseLeave={() => setHover(0)} onClick={() => tapStar(n)}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 44, lineHeight: 1, padding: 2, color: active ? '#f59e0b' : 'var(--ce2e8f0)', transition: 'transform .1s', transform: active ? 'scale(1.05)' : 'none' }}>
                    ★
                  </button>
                );
              })}
            </div>

            {/* Optional phone for points */}
            {ctx.customerPoints > 0 && (
              <div style={{ marginTop: 14, background: '#f0fdf4', border: '1px solid var(--cbbf7d0)', borderRadius: 12, padding: 12 }}>
                <div style={{ fontSize: 13, color: '#15803d', fontWeight: 600, marginBottom: 6 }}>🎁 Enter your phone to earn {ctx.customerPoints} reward points</div>
                <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="Your phone (optional)"
                  style={{ width: '100%', boxSizing: 'border-box', padding: '11px 12px', borderRadius: 10, border: '1px solid var(--ccbd5e1)', fontSize: 16 }} />
              </div>
            )}

            {phase === 'comment' && (
              <div style={{ marginTop: 14 }}>
                <p style={{ fontSize: 14, color: 'var(--c0f172a)', fontWeight: 600, margin: '0 0 6px' }}>Sorry it wasn&apos;t perfect — how can we do better?</p>
                <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={3} placeholder="Your feedback goes privately to the salon"
                  style={{ width: '100%', boxSizing: 'border-box', padding: '11px 12px', borderRadius: 10, border: '1px solid var(--ccbd5e1)', fontSize: 16, resize: 'vertical', fontFamily: 'inherit' }} />
                <button onClick={() => submit(rating, comment)} disabled={busy}
                  style={{ ...bigBtn, background: accent, marginTop: 12 }}>{busy ? 'Sending…' : 'Send feedback'}</button>
              </div>
            )}

            {err && <p style={{ color: '#dc2626', fontSize: 13, textAlign: 'center', marginTop: 10 }}>{err}</p>}
          </>
        )}

        {phase === 'done' && result && (
          <div style={{ textAlign: 'center', marginTop: 18 }}>
            <div style={{ fontSize: 52 }}>🎉</div>
            <h1 style={{ fontSize: 22, margin: '6px 0 4px', color: 'var(--c0f172a)' }}>Thank you!</h1>
            {result.points > 0 && <p style={{ color: '#15803d', fontWeight: 600, margin: '0 0 4px' }}>You earned {result.points} reward points 🎁</p>}
            <p style={{ color: 'var(--c64748b)', fontSize: 14, margin: '0 0 18px' }}>We appreciate your feedback.</p>

            {result.googleUrl && !result.invited ? (
              // A low rating still gets the link — quietly. Google forbids
              // offering it only to happy customers.
              <>
                <p style={{ color: 'var(--c94a3b8)', fontSize: 13 }}>The salon will follow up with you shortly.</p>
                <p style={{ color: 'var(--c94a3b8)', fontSize: 12, marginTop: 18 }}>
                  You can also share your experience publicly <a href={appDeepLink(result.googleUrl)} style={{ color: 'var(--c94a3b8)' }}>on Google</a>.
                </p>
              </>
            ) : result.googleUrl ? (
              <>
                <p style={{ fontSize: 14, color: 'var(--c0f172a)', margin: '0 0 8px' }}>Loved your visit? A quick Google review means the world 💛</p>
                <textarea
                  value={googleWords}
                  onChange={(e) => setGoogleWords(e.target.value)}
                  rows={2}
                  placeholder="Optional — write a few words and we'll copy them for you"
                  style={{ width: '100%', boxSizing: 'border-box', padding: '11px 12px', borderRadius: 10, border: '1px solid var(--ccbd5e1)', fontSize: 15, resize: 'vertical', fontFamily: 'inherit', marginBottom: 10 }}
                />
                <a href={appDeepLink(result.googleUrl)} onClick={copyWords} style={{ ...bigBtn, background: accent, display: 'block', textAlign: 'center', textDecoration: 'none' }}>
                  ⭐ Open Google review
                </a>
                {copied && <p style={{ color: '#15803d', fontSize: 12, fontWeight: 600, margin: '10px 0 0' }}>✓ Your words are copied — just press &amp; hold to paste on Google</p>}
                <p style={{ color: 'var(--c94a3b8)', fontSize: 12, margin: '10px 0 0', lineHeight: 1.4 }}>
                  Opens the Google Maps app on your phone — you&apos;re already signed in there, no password needed.
                </p>
              </>
            ) : (
              <p style={{ color: 'var(--c94a3b8)', fontSize: 13 }}>The salon will follow up with you shortly.</p>
            )}
          </div>
        )}

        <div style={{ textAlign: 'center', marginTop: 22, fontSize: 11, color: 'var(--ccbd5e1)' }}>Powered by Lumio Booking</div>
      </div>
    </Center>
  );
}

// Maximise "opens the Google Maps app" on Android: for links the Maps app can
// handle (g.page / google.com/maps / maps.app.goo.gl), rewrite to an Android
// `intent://` that targets the Maps app, with a browser fallback if it isn't
// installed. iOS / desktop keep the plain universal link (opens the app if
// installed). Google still requires sign-in in a browser — the whole point of the
// app is that the customer is already signed in there.
function appDeepLink(url: string): string {
  if (typeof navigator === 'undefined') return url;
  if (!/Android/i.test(navigator.userAgent || '')) return url;
  if (!/(g\.page\/|google\.com\/maps|maps\.app\.goo\.gl|goo\.gl\/maps)/i.test(url)) return url;
  const stripped = url.replace(/^https?:\/\//i, '');
  return `intent://${stripped}#Intent;scheme=https;package=com.google.android.apps.maps;S.browser_fallback_url=${encodeURIComponent(url)};end`;
}

function Center({ children, accent }: { children: React.ReactNode; accent: string }) {
  return (
    <div style={{ minHeight: '100dvh', background: `linear-gradient(160deg, ${accent}14, var(--cf8fafc) 55%)`, display: 'grid', placeItems: 'center', padding: 16, fontFamily: 'var(--font-app), system-ui, -apple-system, Segoe UI, Roboto, sans-serif' }}>
      {children}
    </div>
  );
}

const card: React.CSSProperties = { width: '100%', maxWidth: 380, background: '#fff', borderRadius: 22, padding: '26px 22px', boxShadow: '0 12px 40px rgba(15,23,42,0.12)' };
const bigBtn: React.CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '15px', borderRadius: 12, border: 'none', color: '#fff', fontSize: 16, fontWeight: 600, cursor: 'pointer' };
