'use client';

/**
 * rt432 — "Tài khoản của tôi": a salon client's own page.
 *
 * Sign in with the phone or email used when booking and a 6-digit code (no
 * password). Inside: appointments (change / cancel / book again), points,
 * wallet (gift cards and codes held), and the invite-a-friend link. One
 * account per salon: the session is for this salon's address only.
 */
import { GiftCardFace, asGiftTheme } from '../../../components/GiftCardFace';
import { useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { useParams } from 'next/navigation';
import { bookLangForCountry } from '../../../lib/i18n-book';
import { isZeroDecimalCurrency } from '../../../lib/money';
import { neighborPerks, type NeighborDeal } from '../../../lib/neighbor';
import { seasonCountry, seasonFor, seasonLine } from '../../../lib/season';
import { SantaHat, SeasonDecor, SeasonMark } from '../../../components/SeasonDecor';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8005/api';
const INK = '#0f2a52'; const MUTE = '#5b6b85'; const LINE = '#e6eaf2'; const BG = '#f4f6fa';

type Salon = { industry?: string; giftShop?: boolean; name: string; slug: string; timezone: string; country?: string; contactPhone?: string | null; branding?: { accentColor?: string; logoUrl?: string; seasonalTheme?: string; seasonBanner?: string; seasonPickedAt?: string }; booking?: { currency?: string } };
type Appt = { when: string; status: string; services: string[]; staff: string | null; priceCents: number; currency: string; rebookUrl: string; manageUrl?: string };
type Me = {
  renew?: string;
  salon: { name: string; slug: string; bookUrl: string; giftTheme?: string };
  me: { firstName: string; lastName: string | null; phone: string | null; email: string | null };
  upcoming: Appt[]; past: Appt[]; deals?: Deals | null;
  points: { enabled: boolean; points: number; worthCents: number; minRedeem: number; toNext: number; nextRewardCents: number; earnPerDollar: number; history: { points: number; reason: string; at: string }[] };
  wallet: { giftCards: { code: string; balanceCents: number; initialCents: number; currency: string; expiresAt: string | null }[]; offers: { code: string; label: string; until: string | null; bookUrl: string }[] };
  referral: { enabled: boolean; link?: string | null; youGet?: number; friendGets?: number; invited?: number; rewarded?: number };
};
type Deal = { kind: 'first' | 'birthday'; gift: string } | { kind: 'fix'; days: number; until: string | null; words?: { vi: string; en: string } } | { kind: 'ahead'; points: number; worthCents: number; by: string | null } | { kind: 'gain'; cents: number; left: number; min: number; until: string } | { kind: 'redo'; days: number; until: string | null; words?: { vi: string; en: string } } | { kind: 'event'; gift: string; what: string | null; until: string } | { kind: 'eventCard'; percent: number; until: string } | { kind: 'weekday'; days: number[]; percent: number; online: boolean } | { kind: 'group'; tiers: { minSize: number; percent: number }[] };
/** rt725: this client's way to the next reward, and what the salon runs today */
type Deals = { visits: { made: number; tiers: { visit: number; percent: number }[]; next: { visit: number; percent: number; left: number } | null } | null; now: Deal[]; neighbor?: NeighborDeal | null };
type Tab = 'appts' | 'deals' | 'points' | 'wallet' | 'invite';

function tint(hex: string, a: number): string {
  const h = hex.replace('#', ''); const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

export default function CustomerAccountPage() {
  const slug = String(useParams()?.slug ?? '');
  const KEY = `lumio_cust_${slug}`;
  const [salon, setSalon] = useState<Salon | null>(null);
  const [missing, setMissing] = useState(false);
  const [token, setToken] = useState<string>('');
  const [me, setMe] = useState<Me | null>(null);
  const [tab, setTab] = useState<Tab>('appts');
  const [contact, setContact] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const vi = bookLangForCountry(salon?.country) === 'vi';
  const L = (v: string, e: string) => (vi ? v : e);
  const season = useMemo(() => seasonFor(salon?.branding?.seasonalTheme, new Date(), { country: seasonCountry(salon?.country, salon?.timezone), pickedAt: salon?.branding?.seasonPickedAt }), [salon]);
  const accent = season?.accent ?? salon?.branding?.accentColor ?? '#6366f1';
  const currency = salon?.booking?.currency || 'USD';
  const money = (c: number, cur = currency) => {
    const zero = isZeroDecimalCurrency(cur);
    try { return new Intl.NumberFormat(vi ? 'vi-VN' : 'en-US', { style: 'currency', currency: cur, maximumFractionDigits: zero ? 0 : 2, minimumFractionDigits: 0 }).format(zero ? c : c / 100); }
    catch { return `${(zero ? c : c / 100).toFixed(zero ? 0 : 2)} ${cur}`; }
  };
  const when = (iso: string) => new Date(iso).toLocaleString(vi ? 'vi-VN' : 'en-US', { timeZone: salon?.timezone || undefined, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

  useEffect(() => {
    if (!slug) return;
    let stored = '';
    try { stored = localStorage.getItem(KEY) || ''; } catch { /* private window */ }
    setToken(stored);
    // rt462: the icon on the home screen opens with a one-time link the first time.
    const h = new URLSearchParams(window.location.search).get('h');
    if (h) {
      const clean = () => { try { window.history.replaceState(null, '', `/c/${slug}`); } catch { /* ignore */ } };
      if (stored || !standalone()) { if (stored && standalone()) clean(); }
      else {
        fetch(`${API_URL}/public/account/${encodeURIComponent(slug)}/app`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ h }) })
          .then(async (r) => { if (!r.ok) return; const d = await r.json(); try { localStorage.setItem(KEY, d.token); } catch { /* still works this time */ } setToken(d.token); })
          .catch(() => undefined).finally(clean);
      }
    }
    fetch(`${API_URL}/public/salons/${encodeURIComponent(slug)}`).then(async (r) => {
      if (!r.ok) { setMissing(true); return; }
      setSalon(await r.json());
    }).catch(() => setMissing(true));
  }, [slug, KEY]);

  const signOut = useCallback(() => { try { localStorage.removeItem(KEY); } catch { /* ignore */ } setToken(''); setMe(null); setSentTo(''); setCode(''); }, [KEY]);

  const loadMe = useCallback(async (tok: string) => {
    const r = await fetch(`${API_URL}/public/account/${encodeURIComponent(slug)}/me`, { headers: { 'x-lumio-customer': tok } });
    if (r.status === 401) { signOut(); return; }
    if (r.ok) {
      const d = (await r.json()) as Me;
      if (d.renew) { try { localStorage.setItem(KEY, d.renew); } catch { /* ignore */ } }
      setMe(d);
    }
  }, [slug, signOut, KEY]);
  useEffect(() => { if (token) void loadMe(token); }, [token, loadMe]);

  const post = async (path: string, body: object, headers: Record<string, string> = {}) => {
    const r = await fetch(`${API_URL}/public/account/${encodeURIComponent(slug)}/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(typeof d?.message === 'string' ? d.message : L('Có lỗi, thử lại sau.', 'Something went wrong. Try again.'));
    return d;
  };
  const sendCode = async () => {
    setBusy(true); setErr('');
    try {
      const d = await post('code', { contact });
      if (d.notFound) { setErr(L(`${d.to || contact} chưa có lịch hẹn ở ${salon?.name ?? 'tiệm'}. Dùng đúng số hoặc email đã đặt lịch, hoặc đặt lịch lần đầu.`, `${d.to || contact} has no bookings at ${salon?.name ?? 'this salon'}. Use the phone or email you booked with, or book your first visit.`)); return; }
      if (d.failed) { setErr(L('Không gửi được tin nhắn tới số này. Thử lại sau ít phút, hoặc đăng nhập bằng email.', 'The text could not be sent to this number. Try again in a few minutes, or sign in with your email.')); return; }
      setSentTo(d.to || contact); setCode('');
    }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const verify = async () => {
    setBusy(true); setErr('');
    try {
      const d = await post('verify', { contact, code });
      try { localStorage.setItem(KEY, d.token); } catch { /* the session still works for this visit */ }
      setToken(d.token);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  if (missing) return <Page><div style={{ ...card, padding: 24, textAlign: 'center', color: MUTE }}>{L('Không tìm thấy tiệm.', 'Salon not found.')}</div></Page>;
  if (!salon) return <Page><div style={{ padding: 40, textAlign: 'center', color: MUTE }}>…</div></Page>;

  const bookUrl = `/book/${encodeURIComponent(slug)}`;
  const header = (
    <div style={{ position: 'relative', isolation: 'isolate', overflow: 'hidden', borderRadius: 18, padding: '16px 18px', color: '#fff', display: 'flex', alignItems: 'center', gap: 12,
      background: `linear-gradient(120deg, ${accent} 0%, ${tint(accent, 0.85)} 100%)` }}>
      <SeasonDecor season={season} />
      {salon.branding?.logoUrl && /^https?:\/\//.test(salon.branding.logoUrl) && (
        <span style={{ position: 'relative', display: 'inline-flex', flexShrink: 0 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={salon.branding.logoUrl} alt="" width={40} height={40} style={{ width: 40, height: 40, borderRadius: 10, background: '#fff', objectFit: 'contain' }} />
          {season?.deco === 'pine' && <SantaHat size={22} />}
        </span>
      )}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 12, opacity: 0.85, fontWeight: 600, letterSpacing: '.04em', textTransform: 'uppercase' }}>{L('Tài khoản của tôi', 'My account')}</div>
        <div style={{ fontSize: 20, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{salon.name}</div>
      </div>
      <a href={bookUrl} style={{ padding: '9px 14px', borderRadius: 999, background: '#fff', color: accent, fontWeight: 700, fontSize: 14, textDecoration: 'none', whiteSpace: 'nowrap' }}>{L('Đặt lịch', 'Book')}</a>
    </div>
  );
  const band = season && (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderRadius: 12, background: tint(season.accent, 0.07), border: `1px solid ${tint(season.accent, 0.25)}`, color: INK, fontSize: 14, fontWeight: 600 }}>
      <SeasonMark season={season} />
      {seasonLine(season, vi ? 'vi' : 'en', salon.branding?.seasonBanner, salon.industry)}
    </div>
  );

  // ---------- sign in ----------
  if (!token || !me) {
    return (
      <Page>
        {header}{band}
        <div style={{ ...card, padding: '22px 20px', display: 'grid', gap: 14 }}>
          {!token ? (
            !sentTo ? (
              <>
                <div>
                  <h1 style={{ margin: 0, fontSize: 22, color: INK }}>{L('Đăng nhập', 'Sign in')}</h1>
                  <p style={{ margin: '4px 0 0', color: MUTE, fontSize: 15 }}>{L('Nhập số điện thoại hoặc email bạn đã dùng khi đặt lịch. Tiệm sẽ gửi cho bạn một mã 6 số.', 'Enter the phone or email you booked with. We will send you a 6-digit code.')}</p>
                </div>
                <input value={contact} onChange={(e) => setContact(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && contact.trim()) void sendCode(); }}
                  inputMode="email" autoComplete="tel email" placeholder={L('Số điện thoại hoặc email', 'Phone or email')} style={input} />
                <button type="button" disabled={busy || !contact.trim()} onClick={() => void sendCode()} style={primary(accent, busy || !contact.trim())}>{busy ? '…' : L('Gửi mã', 'Send code')}</button>
                <p style={{ margin: 0, fontSize: 14, color: MUTE }}>{L('Chưa từng đặt lịch ở tiệm?', 'Never booked here?')} <a href={bookUrl} style={{ color: accent, fontWeight: 600 }}>{L('Đặt lịch lần đầu', 'Book your first visit')}</a></p>
              </>
            ) : (
              <>
                <div>
                  <h1 style={{ margin: 0, fontSize: 22, color: INK }}>{L('Nhập mã', 'Enter the code')}</h1>
                  <p style={{ margin: '4px 0 0', color: MUTE, fontSize: 15 }}>{L(`Đã gửi mã 6 số tới ${sentTo}. Mã đến trong khoảng 1 phút.`, `A 6-digit code is on its way to ${sentTo}. It arrives within a minute.`)}</p>
                </div>
                <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} onKeyDown={(e) => { if (e.key === 'Enter' && code.length === 6) void verify(); }}
                  inputMode="numeric" autoComplete="one-time-code" placeholder="••••••" style={{ ...input, fontSize: 24, letterSpacing: 8, textAlign: 'center' }} />
                <button type="button" disabled={busy || code.length !== 6} onClick={() => void verify()} style={primary(accent, busy || code.length !== 6)}>{busy ? '…' : L('Đăng nhập', 'Sign in')}</button>
                <div style={{ display: 'flex', gap: 16, fontSize: 14 }}>
                  <button type="button" onClick={() => void sendCode()} disabled={busy} style={link(accent)}>{L('Gửi lại mã', 'Send again')}</button>
                  <button type="button" onClick={() => { setSentTo(''); setCode(''); setErr(''); }} style={link(MUTE)}>{L('Đổi số / email', 'Use another')}</button>
                </div>
              </>
            )
          ) : (
            <div style={{ color: MUTE, textAlign: 'center' }}>…</div>
          )}
          {err && <div style={{ color: '#b42318', fontSize: 14 }}>{err}</div>}
        </div>
      </Page>
    );
  }

  // ---------- signed in ----------
  const tabs: [Tab, string][] = [['appts', L('Lịch hẹn', 'Visits')], ['deals', L('Ưu đãi', 'Offers')], ['points', L('Điểm', 'Points')], ['wallet', L('Ví', 'Wallet')], ['invite', L('Rủ bạn', 'Invite')]];
  return (
    <Page>
      {header}{band}
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, padding: '0 4px' }}>
        <div style={{ fontSize: 20, fontWeight: 700, color: INK }}>{L('Chào', 'Hi')} {me.me.firstName}</div>
        <button type="button" onClick={signOut} style={link(MUTE)}>{L('Đăng xuất', 'Sign out')}</button>
      </div>
      <nav role="tablist" style={{ display: 'grid', gridTemplateColumns: `repeat(${tabs.length}, minmax(0,1fr))`, background: '#fff', border: `1px solid ${LINE}`, borderRadius: 12, padding: 4, gap: 4 }}>
        {tabs.map(([k, t]) => (
          <button key={k} role="tab" aria-selected={tab === k} type="button" onClick={() => setTab(k)}
            style={{ border: 0, borderRadius: 9, padding: '10px 4px', fontSize: 14, fontWeight: tab === k ? 700 : 500, background: tab === k ? accent : 'transparent', color: tab === k ? '#fff' : MUTE, cursor: 'pointer' }}>{t}</button>
        ))}
      </nav>

      {tab === 'appts' && (
        <>
          {me.deals?.visits?.next && me.deals.visits.next.left <= 1 && (
            <button type="button" onClick={() => setTab('deals')} style={{ ...card, font: 'inherit', padding: '12px 16px', textAlign: 'left', cursor: 'pointer', color: INK, fontSize: 15, lineHeight: 1.45 }}>
              <b style={{ fontWeight: 600 }}>{me.deals.visits.next.left === 0 ? L(`Lần tới bạn được giảm ${me.deals.visits.next.percent}%`, `Your next visit: ${me.deals.visits.next.percent}% off`) : L(`Còn một lần nữa là được giảm ${me.deals.visits.next.percent}%`, `One more visit, then ${me.deals.visits.next.percent}% off`)}</b>
              <span style={{ display: 'block', color: MUTE, fontSize: 14 }}>{L('Xem ưu đãi của bạn', 'See your offers')}</span>
            </button>
          )}
          {me.past[0] && (
            <a href={me.past[0].rebookUrl} style={{ ...card, padding: '16px 18px', display: 'grid', gap: 4, textDecoration: 'none', background: tint(accent, 0.06), borderColor: tint(accent, 0.35) }}>
              <span style={{ fontSize: 13, fontWeight: 600, color: MUTE }}>{L('Đặt lại như lần trước', 'Book the same again')}</span>
              <span style={{ fontSize: 18, fontWeight: 700, color: INK }}>{me.past[0].services.join(' + ')}{me.past[0].staff ? ` · ${me.past[0].staff}` : ''}</span>
              <span style={{ ...primary(accent, false), display: 'flex', alignItems: 'center', justifyContent: 'center', marginTop: 8 }}>{L('Chọn giờ', 'Pick a time')}</span>
            </a>
          )}
          <InstallCard slug={slug} token={token} accent={accent} L={L} />
          <Section title={L('Sắp tới', 'Coming up')}>
            {me.upcoming.length === 0 ? <Empty>{L('Chưa có lịch hẹn nào sắp tới.', 'No upcoming visits.')} <a href={bookUrl} style={{ color: accent, fontWeight: 600 }}>{L('Đặt lịch', 'Book now')}</a></Empty> : me.upcoming.map((a, i) => (
              <div key={i} style={{ ...card, padding: '14px 16px', display: 'grid', gap: 8, borderLeft: `4px solid ${accent}` }}>
                <div style={{ fontWeight: 700, color: INK, fontSize: 16 }}>{when(a.when)}</div>
                <div style={{ color: INK, fontSize: 15 }}>{a.services.join(' + ')}</div>
                <div style={{ color: MUTE, fontSize: 14 }}>{[a.staff ? L(`Thợ: ${a.staff}`, `With ${a.staff}`) : null, a.priceCents > 0 ? money(a.priceCents, a.currency) : null].filter(Boolean).join(' · ')}</div>
                {a.manageUrl && <a href={a.manageUrl} style={{ ...secondary(accent), justifySelf: 'start' }}>{L('Xác nhận, đổi hoặc huỷ', 'Confirm, change or cancel')}</a>}
              </div>
            ))}
          </Section>
          {me.past.length > 0 && (
            <Section title={L('Đã làm', 'Past visits')}>
              <div style={{ ...card, padding: '2px 16px' }}>
                {me.past.map((a, i) => (
                  <div key={i} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', gap: 10, alignItems: 'center', padding: '12px 0', borderTop: i ? `1px solid ${LINE}` : 0 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ color: INK, fontSize: 15, fontWeight: 600 }}>{a.services.join(' + ')}</div>
                      <div style={{ color: MUTE, fontSize: 13 }}>{when(a.when)}{a.staff ? ` · ${a.staff}` : ''}</div>
                    </div>
                    <a href={a.rebookUrl} style={secondary(accent)}>{L('Đặt lại', 'Book again')}</a>
                  </div>
                ))}
              </div>
            </Section>
          )}
        </>
      )}

      {tab === 'deals' && me.deals?.neighbor && <NeighborCard n={me.deals.neighbor} slug={slug} token={token} accent={accent} L={L} vi={vi} money={money} onJoined={() => void loadMe(token)} />}
      {tab === 'deals' && <Offers deals={me.deals ?? null} accent={accent} L={L} vi={vi} bookUrl={bookUrl} money={money} />}

      {tab === 'points' && (
        <Section title={L('Điểm tích luỹ', 'Points')}>
          {!me.points.enabled ? <Empty>{L('Tiệm chưa bật chương trình tích điểm.', 'This salon has no points program yet.')}</Empty> : (
            <>
              <div style={{ ...card, padding: '18px 18px', display: 'grid', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                  <span style={{ fontSize: 40, fontWeight: 800, color: INK, lineHeight: 1 }}>{me.points.points}</span>
                  <span style={{ color: MUTE, fontSize: 15 }}>{L('điểm', 'points')}</span>
                </div>
                {me.points.worthCents > 0
                  ? <div style={{ fontSize: 15, color: INK }}>{L(`Đổi được ${money(me.points.worthCents)} ở lần đến tiếp theo. Báo quầy khi tính tiền.`, `Worth ${money(me.points.worthCents)} off your next visit. Ask at checkout.`)}</div>
                  : <>
                      <div style={{ height: 10, background: BG, borderRadius: 6, overflow: 'hidden' }}><div style={{ width: `${Math.min(100, (me.points.points / me.points.minRedeem) * 100)}%`, height: '100%', background: accent }} /></div>
                      <div style={{ fontSize: 15, color: INK }}>{L(`Còn ${me.points.toNext} điểm nữa để được giảm ${money(me.points.nextRewardCents)}.`, `${me.points.toNext} more points to get ${money(me.points.nextRewardCents)} off.`)}</div>
                    </>}
                <div style={{ fontSize: 13, color: MUTE }}>{currency === 'VND'
                  // rt549: đồng have no cents — points are counted per 100đ, so say it per 10.000đ
                  ? L(`Mỗi 10.000đ chi tiêu được ${Math.round(me.points.earnPerDollar * 100 * 100) / 100} điểm.`, `You earn ${Math.round(me.points.earnPerDollar * 100 * 100) / 100} points per 10,000₫ spent.`)
                  : L(`Mỗi $1 chi tiêu được ${me.points.earnPerDollar} điểm.`, `You earn ${me.points.earnPerDollar} point per $1 spent.`)}</div>
              </div>
              {me.points.history.length > 0 && (
                <div style={{ ...card, padding: '2px 16px' }}>
                  {me.points.history.map((h, i) => (
                    <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '11px 0', borderTop: i ? `1px solid ${LINE}` : 0, fontSize: 14 }}>
                      <span style={{ color: INK }}>{reasonVi(h.reason, vi)}<span style={{ color: MUTE }}> · {new Date(h.at).toLocaleDateString(vi ? 'vi-VN' : 'en-US', { day: 'numeric', month: 'short' })}</span></span>
                      <b style={{ color: h.points >= 0 ? '#17723f' : '#b42318', fontVariantNumeric: 'tabular-nums' }}>{h.points >= 0 ? '+' : ''}{h.points}</b>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </Section>
      )}

      {tab === 'wallet' && <Wallet me={me} accent={accent} money={money} L={L} slug={slug} token={token} vi={vi} giftShop={!!salon?.giftShop} />}

      {tab === 'invite' && (
        <Section title={L('Rủ bạn', 'Invite a friend')}>
          {!me.referral.enabled || !me.referral.link ? <Empty>{L('Tiệm chưa bật chương trình giới thiệu bạn.', 'This salon has no referral program yet.')}</Empty> : (
            <div style={{ ...card, padding: '18px 18px', display: 'grid', gap: 12 }}>
              <div style={{ fontSize: 16, color: INK, lineHeight: 1.5 }}>
                {L(`Gửi link này cho bạn bè. Khi bạn của bạn đến tiệm lần đầu, bạn nhận ${me.referral.youGet} điểm và bạn của bạn nhận ${me.referral.friendGets} điểm.`,
                  `Send this link to friends. When a friend makes their first visit, you get ${me.referral.youGet} points and they get ${me.referral.friendGets}.`)}
              </div>
              <CopyBox text={me.referral.link} accent={accent} L={L} />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <Stat n={me.referral.invited ?? 0} label={L('bạn đã đặt lịch qua link', 'friends booked')} />
                <Stat n={me.referral.rewarded ?? 0} label={L('lần bạn được thưởng', 'rewards earned')} />
              </div>
            </div>
          )}
        </Section>
      )}
    </Page>
  );
}

/** rt728 — "Khách khu vực": what a neighbour gets here; not one yet → join with a postal code, or one tap where nobody knows theirs. */
function NeighborCard({ n, slug, token, accent, L, vi, money, onJoined }: { n: NeighborDeal; slug: string; token: string; accent: string; L: (v: string, e: string) => string; vi: boolean; money: (c: number) => string; onJoined: () => void }) {
  const [zip, setZip] = useState(''); const [busy, setBusy] = useState(false); const [note, setNote] = useState('');
  const join = async () => {
    setBusy(true); setNote('');
    try {
      const r = await fetch(`${API_URL}/public/account/${encodeURIComponent(slug)}/neighbor`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-lumio-customer': token }, body: JSON.stringify({ zip: n.ask === 'tick' ? 'near' : zip }) });
      const d = (await r.json().catch(() => null)) as { joined?: boolean } | null;
      if (r.ok && d?.joined) onJoined(); else setNote(r.ok ? L('Mã này ngoài khu vực quanh tiệm.', 'This code is outside our neighborhood.') : L('Chưa lưu được. Bạn thử lại nhé.', 'That did not go through. Please try again.'));
    } catch { setNote(L('Chưa lưu được. Bạn thử lại nhé.', 'That did not go through. Please try again.')); }
    finally { setBusy(false); }
  };
  return (
    <Section title={L('Khách khu vực', 'Neighbors')}>
      <div style={{ ...card, padding: '16px 18px', display: 'grid', gap: 10, border: `1px solid ${n.member ? accent : LINE}` }}>
        <div style={{ color: INK, fontSize: 18, fontWeight: 600, lineHeight: 1.35 }}>{n.member ? L('Bạn là thành viên khu vực của tiệm', 'You are our neighbor') : L('Bạn sống hoặc làm gần tiệm?', 'Live or work nearby?')}</div>
        <div style={{ display: 'grid', gap: 4 }}>{neighborPerks(n, money, vi).map((x) => <div key={x} style={{ display: 'flex', gap: 8, color: INK, fontSize: 15, lineHeight: 1.45 }}><span aria-hidden style={{ color: accent, fontWeight: 600 }}>✓</span><span>{x}</span></div>)}</div>
        {!n.member && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {n.ask === 'zip' && <input value={zip} maxLength={10} autoComplete="postal-code" aria-label={L('Mã bưu chính', 'ZIP or postal code')} placeholder={L('Mã bưu chính', 'ZIP or postal code')} onChange={(e) => setZip(e.target.value)} style={{ flex: '1 1 150px', minWidth: 0, minHeight: 46, boxSizing: 'border-box', borderRadius: 11, border: `1px solid ${LINE}`, padding: '0 13px', font: 'inherit', fontSize: 16, color: INK, background: '#fff' }} />}
            <button type="button" disabled={busy || (n.ask === 'zip' && zip.trim().length < 3)} onClick={() => void join()} style={{ ...primary(accent, busy || (n.ask === 'zip' && zip.trim().length < 3)), flex: '1 1 130px' }}>{n.ask === 'zip' ? L('Đăng ký', 'Join') : L('Đúng, đăng ký cho tôi', 'Yes, sign me up')}</button>
          </div>
        )}
        {note && <div role="status" style={{ color: MUTE, fontSize: 14 }}>{note}</div>}
      </div>
    </Section>
  );
}

const DAY_VI = ['Chủ nhật', 'thứ Hai', 'thứ Ba', 'thứ Tư', 'thứ Năm', 'thứ Sáu', 'thứ Bảy'];
const DAY_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const listOf = (xs: string[], and: string) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ${and} ${xs[xs.length - 1]}`);

/** rt725 — "Ưu đãi": the way to the next reward, then what the salon runs today. Only what a booking really applies. */
function Offers({ deals, accent, L, vi, bookUrl, money }: { money: (c: number) => string; deals: Deals | null; accent: string; L: (v: string, e: string) => string; vi: boolean; bookUrl: string }) {
  const v = deals?.visits ?? null; const now = deals?.now ?? [];
  const till = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(vi ? 'vi-VN' : 'en-US', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  const say = (d: Deal): [string, string] => {
    if (d.kind === 'first') return [L(`Quà lần đầu: ${d.gift}`, `First visit gift: ${d.gift}`), L('Áp dụng cho lần đến đầu tiên của bạn.', 'With your very first visit.')];
    if (d.kind === 'fix') return [L(d.words?.vi ?? 'Gãy một móng, tiệm sửa miễn phí', d.words?.en ?? 'One broken nail, fixed free'), d.until ? L(`Đến hết ${till(d.until)}. Bạn chỉ cần ghé tiệm.`, `Until ${till(d.until)}. Just stop by.`) : L(`Trong ${d.days} ngày sau mỗi lần làm.`, `Within ${d.days} days of each visit.`)];
    if (d.kind === 'ahead') { const worth = d.worthCents > 0 ? ` (${money(d.worthCents)})` : ''; return [L(`Đặt sẵn lần tới, thêm ${d.points} điểm${worth}`, `Book ahead: ${d.points} extra points${worth}`), d.by ? L(`Đặt trước hết ${till(d.by)}. Điểm cộng sau khi bạn đến.`, `Book by ${till(d.by)}. Added after that visit.`) : L('Khi đặt trước lúc về, hoặc trong hai ngày sau khi làm.', 'When you book before leaving, or within two days.')]; }
    if (d.kind === 'gain') return [d.left === 1 ? L(`Lần tới bớt ${money(d.cents)}`, `${money(d.cents)} off your next visit`) : L(`${d.left} lần tới, mỗi lần bớt ${money(d.cents)}`, `${money(d.cents)} off each of your next ${d.left} visits`), `${d.min > 0 ? L(`Cho hóa đơn từ ${money(d.min)}. `, `On a bill of ${money(d.min)} or more. `) : ''}${L(`Đến hết ${till(d.until)}. Tiệm tự trừ khi bạn đặt lịch.`, `Until ${till(d.until)}. Taken off when you book.`)}`];
    if (d.kind === 'redo') return [L(d.words?.vi ?? 'Chưa ưng bộ móng, tiệm sửa lại miễn phí', d.words?.en ?? 'Not happy with your set? Fixed free'), d.until ? L(`Đến hết ${till(d.until)}. Bạn chỉ cần ghé tiệm.`, `Until ${till(d.until)}. Just stop by.`) : L(`Trong ${d.days} ngày sau lần đầu.`, `Within ${d.days} days of your first visit.`)];
    if (d.kind === 'event') return [d.gift, `${d.what ? L(`Khi làm ${d.what}. `, `With ${d.what}. `) : ''}${L(`Đến hết ${till(d.until)}.`, `Until ${till(d.until)}.`)}`];
    if (d.kind === 'eventCard') return [L(`Mua thẻ quà, tặng thêm ${d.percent}%`, `Gift cards: ${d.percent}% extra`), L(`Đến hết ${till(d.until)}.`, `Until ${till(d.until)}.`)];
    if (d.kind === 'weekday') { const days = listOf(d.days.map((x) => (vi ? DAY_VI : DAY_EN)[x]), vi ? 'và' : 'and'); return [`${days.charAt(0).toUpperCase()}${days.slice(1)}: ${L(`giảm ${d.percent}%`, `${d.percent}% off`)}`, d.online ? L('Khi đặt lịch online.', 'When you book online.') : L('Cho lịch hẹn vào những ngày này.', 'For visits on these days.')]; }
    if (d.kind === 'group') return [L('Đi cùng bạn bè', 'Come with friends'), d.tiers.map((t) => L(`Từ ${t.minSize} người giảm ${t.percent}%`, `${t.minSize}+ people: ${t.percent}% off`)).join(L('. ', '. ')) + '.'];
    return [L(`Sinh nhật: ${d.gift}`, `Birthday: ${d.gift}`), L('Tiệm gửi mã vào ngày sinh nhật của bạn.', 'We send it on your birthday.')];
  };
  if (!v && !now.length && deals?.neighbor) return null;
  if (!v && !now.length) return <Section title={L('Ưu đãi', 'Offers')}><Empty>{L('Tiệm chưa có chương trình nào lúc này.', 'No offers right now.')}</Empty></Section>;
  const goal = v?.next?.visit ?? 0;
  return (
    <>
      {v && (
        <Section title={L('Ưu đãi theo lần đến', 'Visit rewards')}>
          <div style={{ ...card, padding: '18px 18px', display: 'grid', gap: 12 }}>
            <div>
              <div style={{ color: MUTE, fontSize: 14 }}>{v.made === 0 ? L('Bạn chưa đến lần nào', 'No visits yet') : L(`Bạn đã đến ${v.made} lần`, `${v.made} visit${v.made === 1 ? '' : 's'} so far`)}</div>
              <div style={{ color: INK, fontSize: 20, fontWeight: 600, lineHeight: 1.35 }}>{!v.next ? L('Bạn đã nhận hết ưu đãi theo lần đến', 'You have had every visit reward') : v.next.left === 0 ? L(`Lần tới bạn được giảm ${v.next.percent}%`, `Your next visit: ${v.next.percent}% off`) : L(`Còn ${v.next.left} lần nữa, rồi giảm ${v.next.percent}%`, `${v.next.left} more, then ${v.next.percent}% off`)}</div>
            </div>
            {goal > 0 && <div role="img" aria-label={L(`${v.made} trên ${goal} lần`, `${v.made} of ${goal} visits`)} style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.min(goal, 20)}, 1fr)`, gap: goal > 10 ? 3 : 6 }}>{Array.from({ length: Math.min(goal, 20) }, (_, i) => <span key={i} style={{ height: 8, borderRadius: 4, background: i < v.made ? accent : tint(accent, 0.16) }} />)}</div>}
            <div style={{ display: 'grid' }}>{v.tiers.map((t) => { const past = t.visit <= v.made; return <div key={t.visit} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '9px 0', borderTop: `1px solid ${LINE}`, fontSize: 15, color: past ? MUTE : INK }}><span>{L(`Lần ${t.visit}`, `Visit ${t.visit}`)}</span><span style={{ fontWeight: past ? 400 : 600 }}>{past ? L('Đã qua', 'Done') : L(`Giảm ${t.percent}%`, `${t.percent}% off`)}</span></div>; })}</div>
            <a href={bookUrl} style={{ ...primary(accent, false), display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}>{L('Đặt lịch', 'Book')}</a>
            <div style={{ color: MUTE, fontSize: 13, lineHeight: 1.45 }}>{L('Tiệm tự đếm theo số điện thoại hoặc email khi bạn đặt lịch.', 'Counted by the phone or email you book with.')}</div>
          </div>
        </Section>
      )}
      {now.length > 0 && (
        <Section title={L('Đang có ở tiệm', 'On now')}>
          <div style={{ ...card, padding: '2px 16px' }}>{now.map((d, i) => { const [t, b] = say(d); const a = t.charAt(0).toUpperCase() + t.slice(1); return <div key={i} style={{ padding: '12px 0', borderTop: i ? `1px solid ${LINE}` : 0 }}><div style={{ color: INK, fontSize: 15, fontWeight: 600 }}>{a}</div><div style={{ color: MUTE, fontSize: 14 }}>{b}</div></div>; })}</div>
          <div style={{ color: MUTE, fontSize: 13, padding: '0 4px' }}>{L('Mỗi lần chỉ áp dụng một mức giảm, tiệm lấy mức cao nhất cho bạn.', 'One discount per visit: you get the highest one.')}</div>
        </Section>
      )}
    </>
  );
}

/** rt462: opened from the icon on the home screen. */
function standalone(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}
type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

/**
 * rt462 — "Lưu tiệm vào điện thoại". The icon opens signed in: the link it
 * starts from carries a one-time sign-in.
 *
 * rt487: the steps are always written out. Before, Android showed one button
 * and nothing else (the browser's own box either opened or did not), other
 * Android browsers and computers showed no card at all. Now every device gets
 * its own numbered steps; a computer gets the two short lines for iPhone and
 * Android.
 */
type Device = 'android' | 'ios' | 'ios-other' | 'android-other' | 'desktop';
function InstallCard({ slug, token, accent, L }: { slug: string; token: string; accent: string; L: (v: string, e: string) => string }) {
  const [kind, setKind] = useState<Device | null>(null);
  const [evt, setEvt] = useState<InstallEvent | null>(null);
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (standalone()) return;
    const ua = navigator.userAgent;
    const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    const inApp = /FBAN|FBAV|Instagram|Line\/|Zalo|Messenger|TikTok/.test(ua);
    const android = /Android/i.test(ua);
    const onPrompt = (e: Event) => { e.preventDefault(); setEvt(e as InstallEvent); if (android) setKind('android'); };
    window.addEventListener('beforeinstallprompt', onPrompt);
    if (ios) setKind(inApp ? 'ios-other' : 'ios');
    else if (android) setKind(inApp ? 'android-other' : 'android');
    else setKind('desktop');
    // The address the icon will open: this page with a one-time sign-in.
    fetch(`${API_URL}/public/account/${encodeURIComponent(slug)}/app-link`, { headers: { 'x-lumio-customer': token } })
      .then(async (r) => {
        if (!r.ok) return;
        const { h } = await r.json() as { h: string };
        try { window.history.replaceState(null, '', `/c/${slug}?h=${encodeURIComponent(h)}`); } catch { /* ignore */ }
        const link = document.querySelector('link[rel="manifest"]') as HTMLLinkElement | null;
        if (link) link.href = `/c/${slug}/manifest.webmanifest?h=${encodeURIComponent(h)}`;
      }).catch(() => undefined);
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, [slug, token]);
  if (!kind) return null;

  const box: CSSProperties = { ...card, padding: '16px 18px', display: 'grid', gap: 12 };
  const title = <div style={{ fontSize: 16, fontWeight: 700, color: INK }}>📲 {L('Lưu tiệm vào màn hình điện thoại', 'Add the salon to your home screen')}</div>;
  const why = <div style={{ fontSize: 14, color: MUTE }}>{L('Lần sau bấm icon của tiệm là đặt lịch, xem điểm và thẻ quà. Không cần tìm trên Google, không phải đăng nhập lại.', 'Next time, tap the salon icon to book and see your points and gift cards. No searching, no signing in again.')}</div>;
  const Steps = ({ items }: { items: ReactNode[] }) => (
    <ol style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: 10 }}>
      {items.map((x, i) => (
        <li key={i} style={{ display: 'grid', gridTemplateColumns: '28px minmax(0,1fr)', gap: 10, alignItems: 'start', fontSize: 15, color: INK, lineHeight: 1.45 }}>
          <span style={{ width: 26, height: 26, borderRadius: 13, background: tint(accent, 0.12), color: accent, fontWeight: 700, fontSize: 14, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>{i + 1}</span>
          <span style={{ minWidth: 0 }}>{x}</span>
        </li>
      ))}
    </ol>
  );
  const finish = <>{L('Mở icon vừa thêm', 'Open the new icon')} <b>{L('một lần', 'once')}</b> {L('để hoàn tất. Từ đó bạn không phải đăng nhập lại.', 'to finish. You stay signed in from then on.')}</>;
  const iosSteps = [
    <>{L('Bấm nút Chia sẻ', 'Tap Share')} <ShareGlyph /> {L('ở thanh dưới (hoặc trên) của Safari.', 'at the bottom (or top) of Safari.')}</>,
    <>{L('Kéo xuống, chọn', 'Scroll down and choose')} <b>{L('“Thêm vào MH chính”', '“Add to Home Screen”')}</b> <AddGlyph />.</>,
    <>{L('Bấm', 'Tap')} <b>{L('Thêm', 'Add')}</b> {L('ở góc trên bên phải.', 'at the top right.')}</>,
    finish,
  ];
  const androidSteps = [
    <>{L('Bấm nút menu', 'Tap the menu')} <b>⋮</b> {L('ở góc trên bên phải trình duyệt (Samsung Internet: nút', 'at the top right of the browser (Samsung Internet: the')} <b>≡</b> {L('ở dưới).', 'button at the bottom).')}</>,
    <>{L('Chọn', 'Choose')} <b>{L('“Thêm vào màn hình chính”', '“Add to Home screen”')}</b> {L('hoặc', 'or')} <b>{L('“Cài đặt ứng dụng”', '“Install app”')}</b>.</>,
    <>{L('Bấm', 'Tap')} <b>{L('Thêm', 'Add')}</b> {L('hoặc', 'or')} <b>{L('Cài đặt', 'Install')}</b>.</>,
    finish,
  ];

  if (done) return (
    <div style={box}>{title}
      <div style={{ fontSize: 15, color: INK }}>✓ {L('Đã thêm vào điện thoại.', 'Added to your phone.')} {finish}</div>
    </div>
  );
  if (kind === 'ios-other' || kind === 'android-other') return (
    <div style={box}>{title}{why}
      <Steps items={[
        <>{L('Bấm', 'Tap')} <b>•••</b> {L('ở góc trên bên phải.', 'at the top right.')}</>,
        <>{L('Chọn', 'Choose')} <b>{kind === 'ios-other' ? L('“Mở trong Safari”', '“Open in Safari”') : L('“Mở trong trình duyệt”', '“Open in browser”')}</b>.</>,
        <>{L('Trên trang vừa mở, làm theo các bước lưu tiệm hiện ra ở đây.', 'On the page that opens, follow the steps shown there.')}</>,
      ]} />
    </div>
  );
  if (kind === 'desktop') return (
    <div style={{ ...box, gap: 8 }}>{title}
      <div style={{ fontSize: 14, color: INK, lineHeight: 1.6 }}>
        <b>iPhone:</b> {L('mở trang này trong Safari, bấm Chia sẻ', 'open this page in Safari, tap Share')} <ShareGlyph /> → <b>{L('“Thêm vào MH chính”', '“Add to Home Screen”')}</b>.<br />
        <b>Android:</b> {L('bấm', 'tap')} <b>⋮</b> → <b>{L('“Thêm vào màn hình chính”', '“Add to Home screen”')}</b>.
      </div>
    </div>
  );
  if (kind === 'android') return (
    <div style={box}>{title}{why}
      {evt && (
        <button type="button" style={primary(accent, false)} onClick={async () => { await evt.prompt(); const c = await evt.userChoice.catch(() => ({ outcome: '' })); if (c.outcome === 'accepted') setDone(true); }}>{L('Lưu vào điện thoại', 'Add to phone')}</button>
      )}
      {evt && <div style={{ fontSize: 13, color: MUTE }}>{L('Bấm nút trên là xong. Nếu không thấy hộp hỏi, làm theo các bước dưới:', 'Tap the button above. If no box appears, follow these steps:')}</div>}
      <Steps items={androidSteps} />
    </div>
  );
  return (
    <div style={box}>{title}{why}
      <Steps items={iosSteps} />
    </div>
  );
}
function AddGlyph() {
  return <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden style={{ verticalAlign: '-3px' }}><rect x="1.5" y="1.5" width="13" height="13" rx="3" fill="none" stroke="#0f2a52" strokeWidth="1.5" /><path d="M8 4.5v7M4.5 8h7" stroke="#0f2a52" strokeWidth="1.5" strokeLinecap="round" /></svg>;
}
function ShareGlyph() {
  return <svg width="16" height="18" viewBox="0 0 16 20" aria-hidden style={{ verticalAlign: '-3px' }}><path d="M8 1v11M4.5 4.5 8 1l3.5 3.5M3 8H1.5v10.5h13V8H13" fill="none" stroke="#0a84ff" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

function reasonVi(r: string, vi: boolean): string {
  if (!vi) return r;
  if (/^Earned/i.test(r)) return 'Tích điểm khi thanh toán';
  if (/Referral reward/i.test(r)) return 'Thưởng giới thiệu bạn';
  if (/welcome/i.test(r)) return 'Quà chào mừng';
  if (/redeem/i.test(r)) return 'Đổi điểm';
  if (/revers/i.test(r)) return 'Hoàn điểm';
  return r;
}

function Wallet({ me, accent, money, L, slug, token, vi, giftShop }: { me: Me; accent: string; money: (c: number, cur?: string) => string; L: (v: string, e: string) => string; slug: string; token: string; vi: boolean; giftShop?: boolean }) {
  const [code, setCode] = useState('');
  const [found, setFound] = useState<{ code: string; balanceCents: number; currency: string } | null>(null);
  const [msg, setMsg] = useState('');
  const check = async () => {
    setMsg(''); setFound(null);
    const r = await fetch(`${API_URL}/public/account/${encodeURIComponent(slug)}/gift-card`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-lumio-customer': token }, body: JSON.stringify({ code }) });
    const d = await r.json().catch(() => ({}));
    if (r.ok) setFound(d); else setMsg(typeof d?.message === 'string' ? d.message : L('Không tìm thấy thẻ.', 'Card not found.'));
  };
  const date = (s: string) => new Date(s).toLocaleDateString(vi ? 'vi-VN' : 'en-US', { day: 'numeric', month: 'short', year: 'numeric' });
  return (
    <>
      <Section title={L('Mã giảm giá của bạn', 'Your codes')}>
        {me.wallet.offers.length === 0 ? <Empty>{L('Bạn chưa có mã giảm giá nào.', 'No codes right now.')}</Empty> : me.wallet.offers.map((o) => (
          <div key={o.code} style={{ ...card, padding: '14px 16px', display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', gap: 10, alignItems: 'center', borderStyle: 'dashed', borderColor: tint(accent, 0.5) }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 18, fontWeight: 800, color: accent, letterSpacing: 1 }}>{o.code}</div>
              <div style={{ fontSize: 14, color: INK }}>{o.label}</div>
              {o.until && <div style={{ fontSize: 13, color: MUTE }}>{L('Dùng trước', 'Use by')} {date(o.until)}</div>}
            </div>
            <a href={o.bookUrl} style={secondary(accent)}>{L('Dùng mã', 'Use it')}</a>
          </div>
        ))}
      </Section>
      <Section title={L('Thẻ quà tặng', 'Gift cards')}>
        {me.wallet.giftCards.length > 1 && (
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 15, color: INK, padding: '2px 4px' }}>
            <span>{L('Tổng còn lại', 'Total balance')}</span><b>{money(me.wallet.giftCards.reduce((a, g) => a + g.balanceCents, 0), me.wallet.giftCards[0].currency)}</b>
          </div>
        )}
        {me.wallet.giftCards.map((g) => {
          const used = Math.max(0, g.initialCents - g.balanceCents);
          const pct = g.initialCents > 0 ? Math.min(100, Math.round((used / g.initialCents) * 100)) : 0;
          return (
            <div key={g.code} style={{ display: 'grid', gap: 10 }}>
              <GiftCardFace theme={asGiftTheme(me.salon.giftTheme)} shop={me.salon.name} amount={money(g.balanceCents, g.currency)} code={g.code}
                label={L('Số dư', 'Balance')} sub={g.expiresAt ? `${L('HSD', 'Valid to')} ${date(g.expiresAt)}` : null} vi={vi} />
              {g.initialCents > g.balanceCents && (
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: MUTE }}>
                    <span>{L('Đã dùng', 'Used')} {money(used, g.currency)}</span><span>{L('Mệnh giá', 'Original')} {money(g.initialCents, g.currency)}</span>
                  </div>
                  <div style={{ height: 5, borderRadius: 99, background: LINE, marginTop: 6, overflow: 'hidden' }}><div style={{ width: `${pct}%`, height: '100%', background: 'linear-gradient(90deg,#c9a24a,#e9d39a)' }} /></div>
                </div>
              )}
              <div style={{ ...card, padding: '12px 14px', display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', gap: 10, alignItems: 'center' }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13, color: MUTE }}>{L('Đưa mã này cho quầy khi thanh toán', 'Show this code at checkout')}</div>
                  <div style={{ fontFamily: 'ui-monospace, Menlo, monospace', fontSize: 18, fontWeight: 700, letterSpacing: 2, color: INK, userSelect: 'all', wordBreak: 'break-all' }}>{g.code}</div>
                </div>
                <a href={me.salon.bookUrl} style={secondary(accent)}>{L('Đặt lịch', 'Book')}</a>
              </div>
            </div>
          );
        })}
        <div style={{ ...card, padding: '14px 16px', display: 'grid', gap: 8 }}>
          <div style={{ fontSize: 14, color: MUTE }}>{L('Có thẻ quà tặng của tiệm? Nhập mã để xem số dư.', 'Have a gift card from this salon? Check its balance.')}</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder={L('Mã thẻ', 'Card code')} style={{ ...input, flex: 1, minWidth: 0 }} />
            <button type="button" disabled={!code.trim()} onClick={() => void check()} style={{ ...primary(accent, !code.trim()), width: 'auto', padding: '0 16px' }}>{L('Xem', 'Check')}</button>
          </div>
          {found && <div style={{ maxWidth: 360 }}><GiftCardFace theme={asGiftTheme(me.salon.giftTheme)} shop={me.salon.name} amount={money(found.balanceCents, found.currency)} code={found.code} label={L('Số dư', 'Balance')} vi={vi} /></div>}
          {msg && <div style={{ fontSize: 14, color: '#b42318' }}>{msg}</div>}
        </div>
        {/* rt546: the salon sells gift cards online — buy one for someone from here. */}
        {giftShop && (
          <a href={`/gift-shop/${encodeURIComponent(slug)}`} style={{ ...primary(accent, false), display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}>
            🎁 {L('Mua thẻ quà tặng người thân', 'Buy a gift card for someone')}
          </a>
        )}
      </Section>
    </>
  );
}

function CopyBox({ text, accent, L }: { text: string; accent: string; L: (v: string, e: string) => string }) {
  const [done, setDone] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1800); } catch { /* the text stays selectable */ } };
  const share = async () => { try { await (navigator as Navigator & { share?: (d: object) => Promise<void> }).share?.({ url: text }); } catch { /* cancelled */ } };
  const canShare = typeof navigator !== 'undefined' && 'share' in navigator;
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <div style={{ padding: '11px 12px', borderRadius: 10, background: BG, border: `1px solid ${LINE}`, fontSize: 14, color: INK, wordBreak: 'break-all', userSelect: 'all' }}>{text}</div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" onClick={() => void copy()} style={{ ...primary(accent, false), flex: 1 }}>{done ? L('Đã chép', 'Copied') : L('Chép link', 'Copy link')}</button>
        {canShare && <button type="button" onClick={() => void share()} style={{ ...secondary(accent), flex: 1, textAlign: 'center' }}>{L('Chia sẻ', 'Share')}</button>}
      </div>
    </div>
  );
}

function Stat({ n, label }: { n: number; label: string }) {
  return <div style={{ background: BG, borderRadius: 12, padding: '12px 14px' }}><div style={{ fontSize: 24, fontWeight: 800, color: INK }}>{n}</div><div style={{ fontSize: 13, color: MUTE }}>{label}</div></div>;
}
function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section style={{ display: 'grid', gap: 10 }}><h2 style={{ margin: '6px 4px 0', fontSize: 16, color: INK }}>{title}</h2>{children}</section>;
}
function Empty({ children }: { children: ReactNode }) {
  return <div style={{ ...card, padding: '16px', color: MUTE, fontSize: 15 }}>{children}</div>;
}
function Page({ children }: { children: ReactNode }) {
  return (
    <main style={{ minHeight: '100vh', background: BG, padding: '16px max(16px, env(safe-area-inset-right, 0px)) 40px max(16px, env(safe-area-inset-left, 0px))', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <div style={{ maxWidth: 640, margin: '0 auto', display: 'grid', gap: 14 }}>{children}</div>
    </main>
  );
}

const card: CSSProperties = { background: '#fff', border: `1px solid ${LINE}`, borderRadius: 14 };
const input: CSSProperties = { width: '100%', boxSizing: 'border-box', minHeight: 48, padding: '0 14px', borderRadius: 12, border: `1.5px solid ${LINE}`, fontSize: 16, color: INK, background: '#fff' };
const primary = (accent: string, off: boolean): CSSProperties => ({ width: '100%', minHeight: 48, borderRadius: 12, border: 0, background: accent, color: '#fff', fontSize: 16, fontWeight: 700, cursor: off ? 'default' : 'pointer', opacity: off ? 0.55 : 1 });
const secondary = (accent: string): CSSProperties => ({ display: 'inline-block', padding: '9px 14px', borderRadius: 10, border: `1.5px solid ${accent}`, color: accent, background: '#fff', fontSize: 14, fontWeight: 700, textDecoration: 'none', whiteSpace: 'nowrap', cursor: 'pointer' });
const link = (color: string): CSSProperties => ({ border: 0, background: 'none', padding: 0, color, fontSize: 14, fontWeight: 600, textDecoration: 'underline', cursor: 'pointer' });
