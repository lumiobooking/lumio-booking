'use client';

import { useCallback, useEffect, useState } from 'react';
import { GoogleDriveCard } from '../../../components/GoogleDriveCard';
import { StoreSweepCard } from '../../../components/StoreSweepCard';
import { StoreR2Card } from '../../../components/StoreR2Card';
import { PinterestCard } from '../../../components/PinterestCard';
import MarketBadge from '../../../components/MarketBadge';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../../lib/auth';
import { apiFetch } from '../../../lib/api';

interface Status {
  stripe: { hasKey: boolean; hasWebhook: boolean; hasPublishable?: boolean; live: boolean };
  paypal: { hasClient: boolean; hasWebhook: boolean; env: string };
  email?: { hasKey: boolean; senderEmail: string; senderName: string; replyTo?: string };
  inbound?: { domain: string; forwardTo: string; webhookUrl: string; ready: boolean };
  storage?: { host: string; port: string; user: string; hasPass: boolean; secure: boolean; basePath: string; publicBase: string; configured: boolean };
  webhookStripeUrl: string;
  webhookPaypalUrl: string;
}

interface Diag {
  ok: boolean;
  key: { ok: boolean; detail: string };
  sender: { ok: boolean; detail: string };
  domain: { ok: boolean; detail: string };
  advice: string;
}

export default function GatewaysPage() {
  const { token, user, ready } = useAuth();
  const router = useRouter();
  const [st, setSt] = useState<Status | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Stripe inputs
  const [stripeKey, setStripeKey] = useState('');
  const [stripeHook, setStripeHook] = useState('');
  const [stripePub, setStripePub] = useState('');
  // PayPal inputs
  const [ppId, setPpId] = useState('');
  const [ppSecret, setPpSecret] = useState('');
  const [ppHook, setPpHook] = useState('');
  const [ppEnv, setPpEnv] = useState('live');
  // Invoice email (Brevo) inputs
  const [brevoKey, setBrevoKey] = useState('');
  const [brevoSender, setBrevoSender] = useState('');
  const [brevoName, setBrevoName] = useState('');
  const [replyTo, setReplyTo] = useState('');
  // Image storage (Hostinger FTP/FTPS)
  const [stHost, setStHost] = useState(''); const [stPort, setStPort] = useState('21');
  const [stUser, setStUser] = useState(''); const [stPass, setStPass] = useState('');
  const [stSecure, setStSecure] = useState(true); const [stBase, setStBase] = useState('');
  const [stPublic, setStPublic] = useState(''); const [stTest, setStTest] = useState<{ ok: boolean; message: string } | null>(null);
  const [inDomain, setInDomain] = useState('');
  const [inFwd, setInFwd] = useState('');
  const [testEmail, setTestEmail] = useState('');
  const [diag, setDiag] = useState<Diag | null>(null);

  useEffect(() => {
    if (!ready) return;
    if (!token) router.replace('/login');
    else if (user && user.role !== 'SUPER_ADMIN') router.replace('/');
  }, [ready, token, user, router]);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const s = await apiFetch<Status>('/billing/config', { token });
      setSt(s); setPpEnv(s.paypal.env || 'live');
      setBrevoSender(s.email?.senderEmail || ''); setBrevoName(s.email?.senderName || ''); setReplyTo(s.email?.replyTo || ''); setInDomain(s.inbound?.domain || ''); setInFwd(s.inbound?.forwardTo || '');
      if (s.storage) { setStHost(s.storage.host || ''); setStPort(s.storage.port || '21'); setStUser(s.storage.user || ''); setStSecure(s.storage.secure); setStBase(s.storage.basePath || ''); setStPublic(s.storage.publicBase || ''); }
    }
    catch (e) { setErr(e instanceof Error ? e.message : 'Failed to load'); }
  }, [token]);
  useEffect(() => { if (ready && token && user?.role === 'SUPER_ADMIN') load(); }, [ready, token, user, load]);

  async function testNow() {
    setBusy(true); setErr(null); setMsg(null);
    try {
      const r = await apiFetch<{ stripe: string; paypal: string }>('/billing/config/test', { token });
      const fmt = (v: string) => v === 'ok' ? '✓ working' : v === 'not configured' ? 'not set' : `✗ ${v}`;
      setMsg(`Test — Stripe: ${fmt(r.stripe)}  ·  PayPal: ${fmt(r.paypal)}`);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Test failed'); }
    finally { setBusy(false); }
  }

  async function save(body: Record<string, string>) {
    setBusy(true); setErr(null); setMsg(null);
    try {
      const s = await apiFetch<Status>('/billing/config', { method: 'POST', token, body });
      setSt(s);
      setMsg('✓ Saved. Connection status updated below.');
      setStripeKey(''); setStripeHook(''); setPpId(''); setPpSecret(''); setPpHook('');
    } catch (e) { setErr(e instanceof Error ? e.message : 'Save failed'); }
    finally { setBusy(false); }
  }

  async function testStorage() {
    setBusy(true); setStTest(null); setErr(null);
    try {
      // Save first so the test uses the freshest values, then ping the host.
      await save({ storageFtpHost: stHost, storageFtpPort: stPort, storageFtpUser: stUser, storageFtpPass: stPass, storageFtpSecure: String(stSecure), storageFtpBasePath: stBase, storagePublicBase: stPublic });
      setStPass('');
      setStTest(await apiFetch<{ ok: boolean; message: string }>('/uploads/storage/test', { method: 'POST', token }));
    } catch (e) { setStTest({ ok: false, message: e instanceof Error ? e.message : 'Failed' }); }
    finally { setBusy(false); }
  }

  async function diagnose() {
    setBusy(true); setErr(null); setMsg(null); setDiag(null);
    try {
      setDiag(await apiFetch<Diag>('/admin/invoices/email-diagnose', { method: 'POST', token }));
    } catch (e) { setErr(e instanceof Error ? e.message : 'Check failed'); }
    finally { setBusy(false); }
  }

  async function sendTest() {
    setBusy(true); setErr(null); setMsg(null);
    try {
      const r = await apiFetch<{ sent: boolean; via: string; error?: string }>('/admin/invoices/test-email', { method: 'POST', token, body: { email: testEmail } });
      if (r.sent) setMsg(`✓ Test email sent to ${testEmail} (via ${r.via}). Check the inbox / spam folder.`);
      else setErr(`Not sent: ${r.error || 'email not configured'} — via ${r.via}.`);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Test failed'); }
    finally { setBusy(false); }
  }

  if (!ready || !token || user?.role !== 'SUPER_ADMIN') {
    return <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', color: 'var(--c94a3b8)' }}>Loading…</div>;
  }

  const copy = (t: string) => navigator.clipboard?.writeText(t).then(() => { setMsg('✓ Webhook URL copied'); }).catch(() => {});
  const dot = (on: boolean) => <span style={{ color: on ? 'var(--ink-good)' : 'var(--ink-bad)', fontWeight: 600 }}>● {on ? 'Connected' : 'Not set'}</span>;

  return (
    <main style={{ maxWidth: 820, margin: '0 auto', padding: '32px 24px', color: 'var(--ce2e8f0)' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 20 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}><h1 style={{ fontSize: 24, margin: 0 }}>Cài đặt hệ thống</h1><MarketBadge /></div>
          {/* A map of the page. The image-storage panel is at the bottom and
              was unfindable: the sub-heading described only the first section,
              so anybody who did not already know it was here scrolled past. */}
          <p style={{ color: 'var(--c94a3b8)', margin: '4px 0 0', fontSize: 14, lineHeight: 1.6 }}>
            Thanh toán (Stripe · PayPal) · Email hệ thống · Nhận diện thư trả lời ·{' '}
            <a href="#image-storage" style={{ color: 'var(--ca5b4fc)' }}>Kho lưu ảnh (Hostinger / FTP)</a>
            {' · '}
            <a href="#google-drive" style={{ color: 'var(--ca5b4fc)' }}>Google Drive</a>
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={testNow} disabled={busy} style={ghost}>Test connection</button>
          <a href="/super-admin/tenants" style={ghost}>← Salons</a>
        </div>
      </header>

      {err && <Banner color="var(--cfecaca)" bg="var(--c7f1d1d)">{err}</Banner>}
      {msg && <Banner color="var(--cbbf7d0)" bg="var(--c14532d)">{msg}</Banner>}

      {/* Stripe */}
      <section style={card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ fontSize: 18, margin: 0 }}>💳 Stripe (cards)</h2>
          <span style={{ fontSize: 13 }}>{st ? dot(st.stripe.hasKey && st.stripe.hasWebhook) : '…'}{st?.stripe.live ? ' · LIVE' : st?.stripe.hasKey ? ' · TEST' : ''}</span>
        </div>
        <p style={{ color: 'var(--c94a3b8)', fontSize: 13, margin: '8px 0 12px' }}>From Stripe → Developers → API keys (Secret key) and Webhooks (signing secret).</p>
        <label style={lbl}>Secret key {st?.stripe.hasKey && <span style={savedTag}>saved</span>}</label>
        <input style={inp} type="password" value={stripeKey} onChange={(e) => setStripeKey(e.target.value)} placeholder={st?.stripe.hasKey ? '•••••••• (leave blank to keep)' : 'sk_live_… or sk_test_…'} />
        <label style={lbl}>Webhook signing secret {st?.stripe.hasWebhook && <span style={savedTag}>saved</span>}</label>
        <input style={inp} type="password" value={stripeHook} onChange={(e) => setStripeHook(e.target.value)} placeholder={st?.stripe.hasWebhook ? '•••••••• (leave blank to keep)' : 'whsec_…'} />
        <label style={lbl}>Publishable key {st?.stripe.hasPublishable && <span style={savedTag}>saved</span>} <span style={{ color: 'var(--c64748b)', fontWeight: 400 }}>— for the in-page card form (pk_…, not secret)</span></label>
        <input style={inp} value={stripePub} onChange={(e) => setStripePub(e.target.value)} placeholder={st?.stripe.hasPublishable ? '•••• (leave blank to keep)' : 'pk_live_… or pk_test_…'} />
        <button onClick={() => save({ stripeSecretKey: stripeKey, stripeWebhookSecret: stripeHook, stripePublishableKey: stripePub })} disabled={busy} style={primaryBtn}>Save Stripe</button>

        <div style={hintBox}>
          <div style={{ fontSize: 12, color: 'var(--c94a3b8)', marginBottom: 4 }}>Add this webhook URL in Stripe (events: checkout.session.completed, customer.subscription.updated/deleted, invoice.payment_failed):</div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <code style={codeBox}>{st?.webhookStripeUrl}</code>
            <button onClick={() => st && copy(st.webhookStripeUrl)} style={ghost}>Copy</button>
          </div>
        </div>
      </section>

      {/* PayPal */}
      <section style={card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ fontSize: 18, margin: 0 }}>PayPal</h2>
          <span style={{ fontSize: 13 }}>{st ? dot(st.paypal.hasClient && st.paypal.hasWebhook) : '…'}{st ? ` · ${(st.paypal.env || 'live').toUpperCase()}` : ''}</span>
        </div>
        <p style={{ color: 'var(--c94a3b8)', fontSize: 13, margin: '8px 0 12px' }}>From developer.paypal.com → your REST app (Client ID + Secret) and Webhooks (Webhook ID).</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: 10 }}>
          <div><label style={lbl}>Client ID {st?.paypal.hasClient && <span style={savedTag}>saved</span>}</label>
            <input style={inp} value={ppId} onChange={(e) => setPpId(e.target.value)} placeholder={st?.paypal.hasClient ? '•••• (keep)' : 'AY…'} /></div>
          <div><label style={lbl}>Secret</label>
            <input style={inp} type="password" value={ppSecret} onChange={(e) => setPpSecret(e.target.value)} placeholder={st?.paypal.hasClient ? '•••• (keep)' : 'EL…'} /></div>
          <div><label style={lbl}>Webhook ID {st?.paypal.hasWebhook && <span style={savedTag}>saved</span>}</label>
            <input style={inp} value={ppHook} onChange={(e) => setPpHook(e.target.value)} placeholder="2W9…" /></div>
          <div><label style={lbl}>Environment</label>
            <select style={inp} value={ppEnv} onChange={(e) => setPpEnv(e.target.value)}><option value="live">Live</option><option value="sandbox">Sandbox (test)</option></select></div>
        </div>
        <button onClick={() => save({ paypalClientId: ppId, paypalSecret: ppSecret, paypalWebhookId: ppHook, paypalEnv: ppEnv })} disabled={busy} style={{ ...primaryBtn, marginTop: 12 }}>Save PayPal</button>

        <div style={{ ...hintBox, marginBottom: 8 }}>
          <div style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.6 }}>
            <b style={{ color: 'var(--ce2e8f0)' }}>In-page card form (salons type the card in Lumio, no PayPal account):</b> in developer.paypal.com open this REST app → Features → tick <b>Advanced Credit and Debit Card Payments</b> and <b>Vault</b> (Save payment methods). PayPal may review the account for a few days; until then the form says the gateway is not ready and the PayPal checkout page is used instead.
          </div>
        </div>
        <div style={hintBox}>
          <div style={{ fontSize: 12, color: 'var(--c94a3b8)', marginBottom: 4 }}>Add this webhook URL in PayPal (subscription + payment events):</div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <code style={codeBox}>{st?.webhookPaypalUrl}</code>
            <button onClick={() => st && copy(st.webhookPaypalUrl)} style={ghost}>Copy</button>
          </div>
        </div>
      </section>

      {/* Invoice email (Brevo) — Lumio → salons */}
      <section style={card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ fontSize: 18, margin: 0 }}>✉ Platform email — invoices AND email marketing</h2>
          <span style={{ fontSize: 13 }}>{st ? dot(!!st.email?.hasKey) : '…'}</span>
        </div>
        <p style={{ color: 'var(--c94a3b8)', fontSize: 13, margin: '8px 0 12px' }}>
          The address <b>every Lumio email goes out FROM</b> — month-end invoices, renewal invoices, and <b>every Email marketing campaign you send</b>.
          Free key at brevo.com → SMTP &amp; API → API Keys (~300 emails/day free).
          Verify your sender address in Brevo first (Senders &amp; IP → Senders), and authenticate your domain (SPF/DKIM) or your campaigns will land in spam.
          A personal @gmail.com address cannot be used as the sender for bulk mail — use an address on your own domain.
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: 10 }}>
          <div style={{ gridColumn: '1 / -1' }}><label style={lbl}>Brevo API key {st?.email?.hasKey && <span style={savedTag}>saved</span>}</label>
            <input style={inp} type="password" value={brevoKey} onChange={(e) => setBrevoKey(e.target.value)} placeholder={st?.email?.hasKey ? '•••••••• (leave blank to keep)' : 'xkeysib-…'} /></div>
          <div><label style={lbl}>Sender email (verified in Brevo)</label>
            <input style={inp} value={brevoSender} onChange={(e) => setBrevoSender(e.target.value)} placeholder="billing@yourdomain.com" /></div>
          <div><label style={lbl}>Sender name</label>
            <input style={inp} value={brevoName} onChange={(e) => setBrevoName(e.target.value)} placeholder="Viet Nguyen · Lumio Agency" /></div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={lbl}>Reply-to — where customer replies land</label>
            <input style={inp} value={replyTo} onChange={(e) => setReplyTo(e.target.value)} placeholder="vietnguyen.lumio@gmail.com" />
            <div style={{ fontSize: 12, color: 'var(--c64748b)', marginTop: -6, marginBottom: 8 }}>
              The address a customer's “Reply” goes to. Used for every Lumio email — invoices and campaigns — unless a campaign sets its own. Leave the campaign's Reply-to box empty and it uses this one.
            </div>
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 8, background: 'var(--c0f172a)', border: '1px solid var(--c334155)', marginBottom: 4 }}>
              <span style={{ fontSize: 20, fontWeight: 700, color: '#2563eb', letterSpacing: '-0.4px' }}>Lumio Agency</span>
              <span style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.5 }}>
                Email header. It is a text wordmark, not an image — image logos get blocked or squashed by mail clients, so the header used to look broken. Text renders the same everywhere.
              </span>
            </div>
          </div>
        </div>
        <button onClick={() => save({ brevoApiKey: brevoKey, brevoSenderEmail: brevoSender, brevoSenderName: brevoName, replyTo })} disabled={busy} style={primaryBtn}>Save email</button>

        <div style={hintBox}>
          <div style={{ fontSize: 12, color: 'var(--c94a3b8)', marginBottom: 6 }}>Send yourself a test to confirm it works before month-end:</div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <input style={{ ...inp, marginBottom: 0, flex: 1, minWidth: 200 }} value={testEmail} onChange={(e) => setTestEmail(e.target.value)} placeholder="your@email.com" />
            <button onClick={sendTest} disabled={busy || !testEmail} style={ghost}>Send test</button>
            <button onClick={diagnose} disabled={busy} style={{ ...ghost, borderColor: '#6366f1', color: 'var(--ca5b4fc)' }}>
              Check setup with Brevo
            </button>
          </div>

          {/* "I pressed send and nothing arrived" — ask Brevo itself why. */}
          {diag && (
            <div style={{ marginTop: 12, display: 'grid', gap: 8 }}>
              {([
                ['API key', diag.key],
                ['Sender verified', diag.sender],
                ['Domain (SPF/DKIM)', diag.domain],
              ] as [string, { ok: boolean; detail: string }][]).map(([label, r]) => (
                <div key={label} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '10px 12px', borderRadius: 8,
                  background: 'var(--c0f172a)', border: `1px solid ${r.ok ? 'var(--c166534)' : 'var(--c7f1d1d)'}` }}>
                  <span style={{ flexShrink: 0, fontSize: 14 }}>{r.ok ? '✅' : '❌'}</span>
                  <span style={{ minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--ce2e8f0)' }}>{label}</span>
                    <span style={{ display: 'block', fontSize: 12, color: 'var(--ccbd5e1)', lineHeight: 1.55, marginTop: 2 }}>{r.detail}</span>
                  </span>
                </div>
              ))}
              <div style={{ padding: '10px 12px', borderRadius: 8, background: 'rgba(245,158,11,0.10)', border: '1px solid #b45309', color: 'var(--cfde68a)', fontSize: 12, lineHeight: 1.55 }}>
                <b>Next:</b> {diag.advice}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Auto-detecting replies. Without this, "replied" has to be ticked by hand —
          and a follow-up robot that keeps chasing someone who already answered is
          the fastest way to lose a prospect. */}
      <section style={card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ fontSize: 18, margin: 0 }}>↩ Auto-detect replies (stops the follow-up robot)</h2>
          <span style={{ fontSize: 13 }}>{st ? dot(!!st.inbound?.ready) : '…'}</span>
        </div>
        <p style={{ color: 'var(--c94a3b8)', fontSize: 13, margin: '8px 0 12px', lineHeight: 1.7 }}>
          Today a reply lands in your Gmail and the system never sees it — so you have to tick “Replied” by hand.
          Point a <b>subdomain</b> at Brevo&rsquo;s inbound parsing and every reply comes back through Lumio instead:
          the contact is marked as replied automatically, the follow-up stops for them forever, and the message is
          forwarded to your real inbox so nothing is lost.
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: 10 }}>
          <div>
            <label style={lbl}>Reply subdomain</label>
            <input style={inp} value={inDomain} onChange={(e) => setInDomain(e.target.value)} placeholder="reply.lumioagency.com" />
          </div>
          <div>
            <label style={lbl}>Forward replies to</label>
            <input style={inp} value={inFwd} onChange={(e) => setInFwd(e.target.value)} placeholder="service.lumioagency@gmail.com" />
          </div>
        </div>
        <button onClick={() => save({ inboundDomain: inDomain, inboundForwardTo: inFwd })} disabled={busy} style={primaryBtn}>
          Save reply detection
        </button>

        {st?.inbound?.webhookUrl && (
          <div style={hintBox}>
            <div style={{ fontSize: 12, color: 'var(--c94a3b8)', marginBottom: 8 }}>
              Two things to do once, in Brevo &amp; your DNS:
            </div>
            <ol style={{ margin: 0, paddingLeft: 18, color: 'var(--ccbd5e1)', fontSize: 12, lineHeight: 1.9 }}>
              <li>
                DNS: add an <b>MX record</b> for <code style={code}>{inDomain || 'reply.yourdomain.com'}</code> pointing to{' '}
                <code style={code}>in.mailin.fr</code> (priority 10). Brevo shows the exact host under
                Senders &amp; IP → Inbound parsing.
              </li>
              <li>
                Brevo → <b>Inbound parsing</b> → set the webhook URL to:
                <div style={{ display: 'flex', gap: 8, marginTop: 6, alignItems: 'center' }}>
                  <code style={{ ...code, flex: 1, wordBreak: 'break-all' }}>{st.inbound.webhookUrl}</code>
                  <button onClick={() => navigator.clipboard?.writeText(st.inbound!.webhookUrl)} style={ghost}>Copy</button>
                </div>
                <span style={{ color: 'var(--cf87171)' }}>Treat this URL as a password — anyone holding it can mark contacts as replied.</span>
              </li>
            </ol>
          </div>
        )}
      </section>

      {/* -------- rt744: the media store (Cloudflare R2), and what of it nothing uses -------- */}
      <StoreR2Card token={token} />
      <StoreSweepCard token={token} />

      {/* -------- Image storage (Hostinger FTP) -------- */}
      <section id="image-storage" style={card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <h2 style={{ fontSize: 18, margin: 0 }}>🖼 Image storage (Hostinger / FTP)</h2>
          <span style={{ fontSize: 13 }}>{st ? dot(!!st.storage?.configured) : '…'}</span>
        </div>
        <p style={{ color: 'var(--c94a3b8)', fontSize: 13, marginTop: 0 }}>
          Optional. Point uploads at your own Hostinger space so photos are served from your domain instead of the database.
          Leave empty to keep small photos stored inline.
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: 10 }}>
          <div style={{ gridColumn: '1 / -1' }}><label style={lbl}>Public URL of the upload folder</label>
            <input style={inp} value={stPublic} onChange={(e) => setStPublic(e.target.value)} placeholder="https://lumioagency.com/uploads" />
            <div style={{ fontSize: 12, color: 'var(--c64748b)', marginTop: -6, marginBottom: 8 }}>Where the folder below is reachable on the web. A photo becomes &lt;this&gt;/&lt;salon&gt;/&lt;file&gt;.jpg.</div>
          </div>
          <div><label style={lbl}>FTP host</label><input style={inp} value={stHost} onChange={(e) => setStHost(e.target.value)} placeholder="ftp.lumioagency.com" /></div>
          <div><label style={lbl}>Port</label><input style={inp} value={stPort} onChange={(e) => setStPort(e.target.value)} placeholder="21" /></div>
          <div><label style={lbl}>FTP username</label><input style={inp} value={stUser} onChange={(e) => setStUser(e.target.value)} placeholder="u123456.uploads" /></div>
          <div><label style={lbl}>FTP password {st?.storage?.hasPass && <span style={savedTag}>saved</span>}</label>
            <input style={inp} type="password" value={stPass} onChange={(e) => setStPass(e.target.value)} placeholder={st?.storage?.hasPass ? '•••••••• (leave blank to keep)' : ''} /></div>
          <div><label style={lbl}>Folder path on the server</label><input style={inp} value={stBase} onChange={(e) => setStBase(e.target.value)} placeholder="/public_html/uploads" /></div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingTop: 22 }}>
            <input id="ftps" type="checkbox" checked={stSecure} onChange={(e) => setStSecure(e.target.checked)} style={{ width: 16, height: 16 }} />
            <label htmlFor="ftps" style={{ fontSize: 13, color: 'var(--ccbd5e1)' }}>Use FTPS (secure) — recommended</label>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
          <button onClick={() => save({ storageFtpHost: stHost, storageFtpPort: stPort, storageFtpUser: stUser, storageFtpPass: stPass, storageFtpSecure: String(stSecure), storageFtpBasePath: stBase, storagePublicBase: stPublic })} disabled={busy} style={primaryBtn}>Save storage</button>
          <button onClick={testStorage} disabled={busy} style={{ ...ghost, borderColor: '#6366f1', color: 'var(--ca5b4fc)' }}>Test connection</button>
        </div>
        {/* whiteSpace pre-line, because the test now reports a WALK: where the
            FTP account landed, what was there, whether the folder existed
            without being created, and whether the file could be read back over
            the web. Collapsed onto one line, that walk is unreadable and the
            step that failed is impossible to spot. */}
        {stTest && (
          <div style={{ marginTop: 10, padding: '10px 12px', borderRadius: 8, background: stTest.ok ? 'rgba(34,197,94,0.12)' : 'rgba(239,68,68,0.12)', color: stTest.ok ? 'var(--c4ade80)' : 'var(--cfca5a5)', fontSize: 13, lineHeight: 1.7, whiteSpace: 'pre-line', wordBreak: 'break-word' }}>
            {stTest.message}
          </div>
        )}
        <div style={hintBox}>
          <div style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.6 }}>
            <b>Hostinger setup:</b> hPanel → Files → FTP Accounts → create an account, note the <b>host, username, password</b>.
            Set the folder to a public one (e.g. <code style={code}>/public_html/uploads</code>) and the Public URL to the matching web address
            (e.g. <code style={code}>https://yourdomain.com/uploads</code>). Press <b>Test connection</b> — a green tick means uploads will land there.
          </div>
        </div>
      </section>

      {/* -------- Google Drive archive -------- */}
      <GoogleDriveCard
        token={token}
        onSaveClient={async (googleClientId, googleClientSecret) => {
          await apiFetch('/billing/config', { method: 'POST', token, body: { googleClientId, googleClientSecret } });
        }}
      />

      {/* -------- Pinterest Trends, one account for every salon -------- */}
      <PinterestCard token={token} />

      {/* -------- rt449: Google Maps rank, area grid, AI mentions -------- */}
      <VisibilityKeysCard token={token} />
      <InstagramAppCard token={token} />

      <p style={{ color: 'var(--c64748b)', fontSize: 12 }}>Tip: start with Stripe TEST keys + the test card 4242 4242 4242 4242 to verify, then switch to LIVE keys to receive real money. Renewals are automatic.</p>
    </main>
  );
}

/**
 * rt449 — the keys the growth report measures with: DataForSEO (Maps position,
 * 5×5 area grid, ChatGPT / Gemini / Claude answers) and a Google Maps browser key
 * for the zoomable map. Typed here, saved to platform_config, shown back masked.
 */
function VisibilityKeysCard({ token }: { token: string | null }) {
  type S = { dataforseoLogin: string | null; dataforseoPassword: string | null; mapsKey: string | null };
  const [st, setSt] = useState<S | null>(null);
  const [login, setLogin] = useState('');
  const [pass, setPass] = useState('');
  const [maps, setMaps] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => { if (token) apiFetch<S>('/admin/visibility-keys', { token }).then(setSt).catch(() => undefined); }, [token]);
  const save = async () => {
    setBusy(true); setMsg(null);
    try {
      setSt(await apiFetch<S>('/admin/visibility-keys', { method: 'PATCH', token, body: { dataforseoLogin: login, dataforseoPassword: pass, mapsKey: maps } }));
      setLogin(''); setPass(''); setMaps('');
      setMsg({ ok: true, text: 'Đã lưu.' });
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'Chưa lưu được.' }); }
    finally { setBusy(false); }
  };
  const test = async () => {
    setBusy(true); setMsg(null);
    try { const r = await apiFetch<{ ok: boolean; message: string }>('/admin/visibility-keys/test', { method: 'POST', token }); setMsg({ ok: r.ok, text: r.message }); }
    catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'Chưa kiểm tra được.' }); }
    finally { setBusy(false); }
  };
  const tag = (v: string | null | undefined) => (v ? <span style={savedTag}>Đã nhập trong app</span> : null);
  const ph = (v: string | null | undefined, empty: string) => (v ? `Hiện tại: ${v} — nhập để thay đổi` : empty);
  return (
    <section id="visibility-keys" style={card}>
      <h2 style={{ fontSize: 18, margin: '0 0 6px' }}>📍 Báo cáo tăng trưởng — Google Maps &amp; AI</h2>
      <p style={{ color: 'var(--c94a3b8)', fontSize: 13, marginTop: 0 }}>
        Dùng cho mục 04 của Báo cáo tăng trưởng: vị trí trên Google Maps theo từ khoá, lưới 5×5 quanh tiệm, và ChatGPT / Gemini / Claude có giới thiệu tiệm không. Có thể dùng lại khoá của phần mềm audit.
      </p>
      <label style={lbl}>DataForSEO — Login (email API) {tag(st?.dataforseoLogin)}</label>
      <input style={inp} value={login} onChange={(e) => setLogin(e.target.value)} placeholder={ph(st?.dataforseoLogin, 'email API ở app.dataforseo.com → API Access')} autoComplete="off" />
      <label style={lbl}>DataForSEO — API password {tag(st?.dataforseoPassword)}</label>
      <input style={inp} type="password" value={pass} onChange={(e) => setPass(e.target.value)} placeholder={ph(st?.dataforseoPassword, 'API password (khác mật khẩu đăng nhập)')} autoComplete="new-password" />
      <label style={lbl}>Google Maps — khoá bản đồ cho trình duyệt {tag(st?.mapsKey)}</label>
      <input style={inp} type="password" value={maps} onChange={(e) => setMaps(e.target.value)} placeholder={ph(st?.mapsKey, 'AIza… — để trống thì dùng bản đồ tĩnh')} autoComplete="new-password" />
      <div style={{ fontSize: 12, color: 'var(--c64748b)', marginTop: -6, marginBottom: 12, lineHeight: 1.6 }}>
        Khoá này hiện trong trình duyệt của người xem báo cáo, nên BẮT BUỘC giới hạn trong Google Cloud: Websites = <code style={code}>lumiobooking.com/*</code> và <code style={code}>*.lumiobooking.com/*</code>; API = chỉ Maps JavaScript API.
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <button type="button" style={primaryBtn} disabled={busy || !(login || pass || maps)} onClick={save}>Lưu</button>
        <button type="button" style={ghost} disabled={busy} onClick={test}>Kiểm tra kết nối DataForSEO</button>
        {msg && <span style={{ fontSize: 13, color: msg.ok ? 'var(--ink-good)' : 'var(--ink-bad)' }}>{msg.text}</span>}
      </div>
    </section>
  );
}

/** rt500 — the Instagram app (Instagram API with Instagram Login): an Instagram with no Facebook Page. */
function InstagramAppCard({ token }: { token: string | null }) {
  type S = { appId: string | null; appSecret: string | null; redirectUri: string; encryption: boolean };
  const [st, setSt] = useState<S | null>(null);
  const [id, setId] = useState('');
  const [secret, setSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => { if (token) apiFetch<S>('/admin/instagram-app', { token }).then(setSt).catch(() => undefined); }, [token]);
  const save = async () => {
    setBusy(true); setMsg(null);
    try { setSt(await apiFetch<S>('/admin/instagram-app', { method: 'PATCH', token, body: { appId: id, appSecret: secret } })); setId(''); setSecret(''); setMsg({ ok: true, text: 'Đã lưu.' }); }
    catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'Chưa lưu được.' }); }
    finally { setBusy(false); }
  };
  const tag = (v: string | null | undefined) => (v ? <span style={savedTag}>Đã nhập trong app</span> : null);
  const ph = (v: string | null | undefined, empty: string) => (v ? `Hiện tại: ${v} — nhập để thay đổi` : empty);
  return (
    <section id="instagram-app" style={card}>
      <h2 style={{ fontSize: 18, margin: '0 0 6px' }}>📸 Instagram không cần Facebook</h2>
      <p style={{ color: 'var(--c94a3b8)', fontSize: 13, marginTop: 0 }}>
        Cho tiệm có Instagram KHÔNG liên kết Trang Facebook. Lấy ở Meta for Developers → app Lumio → Instagram → “API setup with Instagram login” → Instagram app ID và Instagram app secret (khác App ID của Facebook).
      </p>
      <label style={lbl}>Instagram app ID {tag(st?.appId)}</label>
      <input style={inp} value={id} onChange={(e) => setId(e.target.value)} placeholder={ph(st?.appId, 'Instagram app ID')} autoComplete="off" />
      <label style={lbl}>Instagram app secret {tag(st?.appSecret)}</label>
      <input style={inp} type="password" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={ph(st?.appSecret, 'Instagram app secret')} autoComplete="new-password" />
      <div style={{ fontSize: 12, color: 'var(--c64748b)', marginTop: -6, marginBottom: 12, lineHeight: 1.6 }}>
        Dán địa chỉ này vào “Valid OAuth Redirect URIs” trong phần Business login settings của Instagram: <code style={code}>{st?.redirectUri ?? '…/api/instagram-direct/callback'}</code>
        {st && !st.encryption && <div style={{ color: 'var(--ink-bad)' }}>Máy chủ chưa có PAYMENT_ENC_KEY nên chưa cất token an toàn được — kết nối sẽ bị chặn.</div>}
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <button type="button" style={primaryBtn} disabled={busy || !(id || secret)} onClick={save}>Lưu</button>
        {msg && <span style={{ fontSize: 13, color: msg.ok ? 'var(--ink-good)' : 'var(--ink-bad)' }}>{msg.text}</span>}
      </div>
    </section>
  );
}

function Banner({ children, color, bg }: { children: React.ReactNode; color: string; bg: string }) {
  return <div style={{ background: bg, color, padding: '10px 14px', borderRadius: 8, fontSize: 14, marginBottom: 14 }}>{children}</div>;
}

const card: React.CSSProperties = { background: 'var(--c1e293b)', border: '1px solid var(--c334155)', borderRadius: 14, padding: 20, marginBottom: 18 };
const inp: React.CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '9px 11px', borderRadius: 8, border: '1px solid var(--c475569)', background: 'var(--c0f172a)', color: 'var(--ce2e8f0)', fontSize: 14, marginBottom: 10 };
const lbl: React.CSSProperties = { display: 'block', fontSize: 13, color: 'var(--ccbd5e1)', marginBottom: 4 };
const primaryBtn: React.CSSProperties = { padding: '9px 16px', borderRadius: 8, border: 'none', background: '#6366f1', color: '#fff', fontWeight: 600, fontSize: 14, cursor: 'pointer' };
const ghost: React.CSSProperties = { padding: '7px 12px', borderRadius: 8, border: '1px solid var(--c475569)', background: 'transparent', color: 'var(--ce2e8f0)', fontSize: 13, cursor: 'pointer', textDecoration: 'none' };
const code: React.CSSProperties = { background: 'var(--c0f172a)', border: '1px solid var(--c334155)', borderRadius: 6, padding: '3px 7px', fontFamily: 'ui-monospace, monospace', fontSize: 12, color: 'var(--ca5b4fc)' };
const hintBox: React.CSSProperties = { marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--c334155)' };
const codeBox: React.CSSProperties = { flex: 1, background: 'var(--c0f172a)', border: '1px solid var(--c334155)', borderRadius: 6, padding: '6px 10px', fontSize: 12, color: 'var(--ccbd5e1)', overflowX: 'auto', whiteSpace: 'nowrap' };
const savedTag: React.CSSProperties = { marginLeft: 6, fontSize: 11, color: 'var(--ink-good)', border: '1px solid #22c55e', borderRadius: 999, padding: '0 6px' };
