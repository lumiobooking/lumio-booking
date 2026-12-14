'use client';

import { Fragment, useCallback, useEffect, useState, FormEvent } from 'react';
import MarketBadge from '../../../components/MarketBadge';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../../lib/auth';
import { apiFetch } from '../../../lib/api';

interface Plan {
  id: string;
  name: string;
  description: string | null;
  priceCents: number;
  currency: string;
  maxStaff: number | null;
  maxBookingsPerMonth: number | null;
  maxAdBuildsPerMonth?: number | null;
  posEnabled: boolean;
  onlinePaymentEnabled: boolean;
  multiLocationEnabled: boolean;
  whiteLabelEnabled: boolean;
  isActive: boolean;
  priceMonthlyCents: number;
  priceYearlyCents: number;
  trialDays: number;
  tagline: string | null;
  featuresJson: unknown;
  publicVisible: boolean;
  highlighted: boolean;
  sortOrder: number;
  stripePriceMonthlyId: string | null;
  stripePriceYearlyId: string | null;
  paypalPlanMonthlyId: string | null;
  paypalPlanYearlyId: string | null;
}

export default function PlansPage() {
  const { token, user, ready, logout } = useAuth();
  const router = useRouter();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  useEffect(() => {
    if (!ready) return;
    if (!token) router.replace('/login');
    else if (user && user.role !== 'SUPER_ADMIN') router.replace('/');
  }, [ready, token, user, router]);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true); setError(null);
    try { setPlans(await apiFetch<Plan[]>('/tenants/plans', { token })); }
    catch (err) { setError(err instanceof Error ? err.message : 'Failed to load plans'); }
    finally { setLoading(false); }
  }, [token]);

  useEffect(() => { if (ready && token && user?.role === 'SUPER_ADMIN') load(); }, [ready, token, user, load]);

  // The 3 standard Lumio plans (must match the public pricing page).
  async function resetToStandard() {
    if (!token) return;
    if (typeof window !== 'undefined' && !window.confirm('This DELETES all current plans and creates the 3 standard plans (Starter / Pro / Premium). Salons on a deleted plan become "no plan". Continue?')) return;
    setSeeding(true); setError(null);
    const standard = [
      // rt256: Starter keeps the basic till (76 salons check out with it); staff limits are enforced; no booking cap.
      { name: 'Starter', tagline: 'Small & new salons', priceMonthlyCents: 2900, priceYearlyCents: 29000, trialDays: 14, maxStaff: 5, maxBookingsPerMonth: null, maxSmsPerMonth: 100, posEnabled: true, onlinePaymentEnabled: true, multiLocationEnabled: false, whiteLabelEnabled: false, isActive: true, publicVisible: true, highlighted: false, sortOrder: 1, features: ['Online booking 24/7', 'Calendar & customer CRM', 'Basic POS & checkout', 'Email confirmations', 'Google review QR', 'Up to 5 staff', '100 SMS / month (160 characters each)'] },
      { name: 'Pro', tagline: 'Full-service salons', priceMonthlyCents: 6900, priceYearlyCents: 69000, trialDays: 14, maxStaff: 15, maxBookingsPerMonth: null, maxSmsPerMonth: 500, posEnabled: true, onlinePaymentEnabled: true, multiLocationEnabled: false, whiteLabelEnabled: false, isActive: true, publicVisible: true, highlighted: true, sortOrder: 2, features: ['Everything in Starter', 'Walk-ins & waitlist', 'Payroll & tips', 'Messenger AI booking bot + inbox', 'Marketing, reviews & referrals', 'Up to 15 staff', '500 SMS / month', 'AI Hotline add-on: $49/mo incl. 150 min'] },
      { name: 'Premium', tagline: 'Multi-location + full AI', priceMonthlyCents: 14900, priceYearlyCents: 149000, trialDays: 14, maxStaff: null, maxBookingsPerMonth: null, maxSmsPerMonth: 1500, posEnabled: true, onlinePaymentEnabled: true, multiLocationEnabled: true, whiteLabelEnabled: true, isActive: true, publicVisible: true, highlighted: false, sortOrder: 3, features: ['Everything in Pro', 'AI Hotline included (300 min)', 'Multi-branch + reports', 'Unlimited staff', 'Priority support', 'White-label ready', '1,500 SMS / month'] },
    ];
    try {
      const existing = await apiFetch<Plan[]>('/tenants/plans', { token });
      for (const pl of existing) { await apiFetch('/tenants/plans/' + pl.id, { method: 'DELETE', token }).catch(() => undefined); }
      for (const plan of standard) { await apiFetch('/tenants/plans', { method: 'POST', token, body: plan }); }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reset plans');
    } finally {
      setSeeding(false);
    }
  }

  async function deletePlan(id: string, name: string) {
    if (!token) return;
    if (typeof window !== 'undefined' && !window.confirm('Delete plan "' + name + '"? Any salon on it will be set to no plan.')) return;
    setError(null);
    try {
      await apiFetch('/tenants/plans/' + id, { method: 'DELETE', token });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete plan');
    }
  }

  if (!ready || !token || user?.role !== 'SUPER_ADMIN') {
    return <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', color: 'var(--c94a3b8)' }}>Loading…</div>;
  }

  return (
    <main style={{ maxWidth: 1000, margin: '0 auto', padding: '32px 24px', color: 'var(--ce2e8f0)' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 24 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}><h1 style={{ fontSize: 24, margin: 0 }}>Plans</h1><MarketBadge /></div>
          <p style={{ color: 'var(--c94a3b8)', margin: '4px 0 0', fontSize: 14 }}>Define what each subscription package unlocks.</p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <a href="/super-admin/tenants" style={ghost}>← Salons</a>
          <button onClick={resetToStandard} disabled={seeding} style={ghost}>{seeding ? 'Working…' : '↺ Standard plans'}</button>
          <button onClick={() => { setShowForm((s) => !s); setEditId(null); }} style={primary}>{showForm ? 'Close' : '+ New plan'}</button>
          <button onClick={logout} style={ghost}>Log out</button>
        </div>
      </header>

      {error && <Banner>{error}</Banner>}

      <UsageRates token={token} />

      {showForm && <PlanForm token={token} onDone={async () => { setShowForm(false); await load(); }} />}

      {loading ? <p style={{ color: 'var(--c94a3b8)' }}>Loading…</p> : (
        <div style={{ overflowX: 'auto', border: '1px solid var(--c334155)', borderRadius: 12 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
            <thead><tr style={{ background: 'var(--c1e293b)', textAlign: 'left' }}>
              <th style={th}>Plan</th><th style={th}>Price</th><th style={th}>Includes</th><th style={th}>Status</th><th style={th}>Actions</th>
            </tr></thead>
            <tbody>
              {plans.length === 0 && <tr><td style={td} colSpan={5}>No plans yet. Click “+ New plan”.</td></tr>}
              {plans.map((p) => (
                <Fragment key={p.id}>
                  <tr style={{ borderTop: '1px solid var(--c334155)' }}>
                    <td style={td}><strong>{p.name}</strong>{p.description ? <div style={{ color: 'var(--c94a3b8)', fontSize: 12 }}>{p.description}</div> : null}</td>
                    <td style={td}>
                      ${((p.priceMonthlyCents || p.priceCents) / 100).toFixed(0)}/mo
                      {p.priceYearlyCents ? <div style={{ color: 'var(--c94a3b8)', fontSize: 12 }}>${(p.priceYearlyCents / 100).toFixed(0)}/yr</div> : null}
                    </td>
                    <td style={td}>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <Tag on={p.publicVisible}>On website</Tag>
                        <Tag on={p.posEnabled}>POS suite</Tag>
                        <Tag on={p.onlinePaymentEnabled}>Online pay</Tag>
                        <Tag on={p.multiLocationEnabled}>Multi-location</Tag>
                        <Tag on={p.whiteLabelEnabled}>White-label</Tag>
                      </div>
                    </td>
                    <td style={td}><span style={{ color: p.isActive ? 'var(--ink-good)' : 'var(--c94a3b8)' }}>{p.isActive ? 'Active' : 'Inactive'}</span></td>
                    <td style={td}><div style={{ display: 'flex', gap: 6 }}><button onClick={() => setEditId(editId === p.id ? null : p.id)} style={{ ...primary, padding: '6px 12px', fontSize: 12, background: editId === p.id ? 'var(--c475569)' : '#6366f1' }}>{editId === p.id ? 'Close' : 'Edit'}</button><button onClick={() => deletePlan(p.id, p.name)} style={{ ...ghost, padding: '6px 10px', fontSize: 12, borderColor: 'var(--c7f1d1d)', color: 'var(--cfca5a5)' }}>Delete</button></div></td>
                  </tr>
                  {editId === p.id && (
                    <tr><td colSpan={5} style={{ padding: 16, background: 'var(--c0f172a)' }}>
                      <PlanForm token={token} plan={p} onDone={async () => { setEditId(null); await load(); }} />
                    </td></tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}

function PlanForm({ token, plan, onDone }: { token: string; plan?: Plan; onDone: () => void }) {
  const [form, setForm] = useState({
    name: plan?.name ?? '',
    description: plan?.description ?? '',
    price: plan ? ((plan.priceMonthlyCents || plan.priceCents) / 100).toString() : '',
    priceYearly: plan && plan.priceYearlyCents ? (plan.priceYearlyCents / 100).toString() : '',
    trialDays: plan?.trialDays != null ? String(plan.trialDays) : '14',
    maxStaff: plan?.maxStaff != null ? String(plan.maxStaff) : '',
    maxBookingsPerMonth: plan?.maxBookingsPerMonth != null ? String(plan.maxBookingsPerMonth) : '',
    maxAdBuildsPerMonth: plan?.maxAdBuildsPerMonth != null ? String(plan.maxAdBuildsPerMonth) : '',
    posEnabled: plan?.posEnabled ?? false,
    onlinePaymentEnabled: plan?.onlinePaymentEnabled ?? false,
    multiLocationEnabled: plan?.multiLocationEnabled ?? false,
    whiteLabelEnabled: plan?.whiteLabelEnabled ?? false,
    isActive: plan?.isActive ?? true,
    tagline: plan?.tagline ?? '',
    features: Array.isArray(plan?.featuresJson) ? (plan!.featuresJson as string[]).join('\n') : '',
    publicVisible: plan?.publicVisible ?? false,
    highlighted: plan?.highlighted ?? false,
    sortOrder: plan?.sortOrder != null ? String(plan.sortOrder) : '0',
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true); setError(null);
    try {
      const body = {
        name: form.name,
        description: form.description || undefined,
        priceMonthlyCents: Math.round((parseFloat(form.price) || 0) * 100),
        priceYearlyCents: Math.round((parseFloat(form.priceYearly) || 0) * 100),
        trialDays: parseInt(form.trialDays, 10) || 0,
        maxStaff: form.maxStaff === '' ? null : parseInt(form.maxStaff, 10),
        maxBookingsPerMonth: form.maxBookingsPerMonth === '' ? null : parseInt(form.maxBookingsPerMonth, 10),
        maxAdBuildsPerMonth: form.maxAdBuildsPerMonth === '' ? null : parseInt(form.maxAdBuildsPerMonth, 10),
        posEnabled: form.posEnabled,
        onlinePaymentEnabled: form.onlinePaymentEnabled,
        multiLocationEnabled: form.multiLocationEnabled,
        whiteLabelEnabled: form.whiteLabelEnabled,
        isActive: form.isActive,
        tagline: form.tagline || null,
        features: form.features.split('\n').map((s) => s.trim()).filter(Boolean),
        publicVisible: form.publicVisible,
        highlighted: form.highlighted,
        sortOrder: parseInt(form.sortOrder, 10) || 0,
      };
      if (plan) await apiFetch(`/tenants/plans/${plan.id}`, { method: 'PATCH', token, body });
      else await apiFetch('/tenants/plans', { method: 'POST', token, body });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally { setSaving(false); }
  }

  const chk = (k: keyof typeof form) => (
    <input type="checkbox" checked={form[k] as boolean} onChange={(e) => setForm({ ...form, [k]: e.target.checked })} />
  );

  return (
    <form onSubmit={submit} style={plan ? {} : { background: 'var(--c1e293b)', border: '1px solid var(--c334155)', borderRadius: 12, padding: 20, marginBottom: 20 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(160px, 100%), 1fr))', gap: 12 }}>
        <Field label="Plan name"><input style={inp} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required placeholder="Starter / Pro" /></Field>
        <Field label="Price $/month"><input style={inp} type="number" min={0} step="0.01" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></Field>
        <Field label="Price $/year"><input style={inp} type="number" min={0} step="0.01" value={form.priceYearly} onChange={(e) => setForm({ ...form, priceYearly: e.target.value })} /></Field>
        <Field label="Free trial (days)"><input style={inp} type="number" min={0} value={form.trialDays} onChange={(e) => setForm({ ...form, trialDays: e.target.value })} /></Field>
        <Field label="Max staff (blank = unlimited)"><input style={inp} type="number" min={0} value={form.maxStaff} onChange={(e) => setForm({ ...form, maxStaff: e.target.value })} /></Field>
        <Field label="Max bookings/mo (blank = unlimited)"><input style={inp} type="number" min={0} value={form.maxBookingsPerMonth} onChange={(e) => setForm({ ...form, maxBookingsPerMonth: e.target.value })} /></Field>
        <Field label="AI ad builds/mo (blank = default 30, 0 = none)"><input style={inp} type="number" min={0} max={1000} value={form.maxAdBuildsPerMonth} onChange={(e) => setForm({ ...form, maxAdBuildsPerMonth: e.target.value })} /></Field>
        <Field label="Sort order (low = first)"><input style={inp} type="number" value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: e.target.value })} /></Field>
      </div>
      <Field label="Description (internal)"><input style={inp} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Short internal summary" /></Field>

      <div style={{ marginTop: 16, fontWeight: 600, fontSize: 14, color: 'var(--ccbd5e1)' }}>Public marketing (landing page)</div>
      <p style={{ color: 'var(--c64748b)', fontSize: 12, margin: '2px 0 10px' }}>Shown on the homepage pricing section when “Show on website” is on.</p>
      <Field label="Tagline"><input style={inp} value={form.tagline} onChange={(e) => setForm({ ...form, tagline: e.target.value })} placeholder="e.g. For a single salon getting started" /></Field>
      <Field label="Selling points (one per line)"><textarea style={{ ...inp, minHeight: 90, resize: 'vertical', fontFamily: 'inherit' }} value={form.features} onChange={(e) => setForm({ ...form, features: e.target.value })} placeholder={'Online booking 24/7\nEmail reminders\nUp to 3 staff'} /></Field>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 6 }}>
        <label style={chkRow}>{chk('publicVisible')} <span><strong>Show on website</strong> — list this plan on the public pricing page</span></label>
        <label style={chkRow}>{chk('highlighted')} <span><strong>Highlight</strong> — show a “Most popular” badge</span></label>
      </div>

      <p style={{ color: 'var(--c64748b)', fontSize: 12, margin: '12px 0 0' }}>💳 No payment IDs needed — Stripe charges this amount directly and PayPal plans are created automatically. Just set the prices above and configure your Stripe/PayPal keys once in the server settings.</p>

      <div style={{ marginTop: 14, fontWeight: 600, fontSize: 14, color: 'var(--ccbd5e1)' }}>Features unlocked</div>
      <p style={{ color: 'var(--c64748b)', fontSize: 12, margin: '2px 0 10px' }}>Booking is always included. Tick what this plan adds on top.</p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <label style={chkRow}>{chk('posEnabled')} <span><strong>POS suite</strong> — Checkout, Products, Orders &amp; Sales report</span></label>
        <label style={chkRow}>{chk('onlinePaymentEnabled')} <span><strong>Online payments</strong> — card gateways at booking</span></label>
        <label style={chkRow}>{chk('multiLocationEnabled')} <span><strong>Multi-location</strong></span></label>
        <label style={chkRow}>{chk('whiteLabelEnabled')} <span><strong>White-label branding</strong></span></label>
        <label style={chkRow}>{chk('isActive')} <span><strong>Active</strong> — selectable for new salons</span></label>
      </div>

      {error && <Banner>{error}</Banner>}
      <button type="submit" disabled={saving} style={{ ...primary, marginTop: 16 }}>{saving ? 'Saving…' : plan ? 'Save plan' : 'Create plan'}</button>
    </form>
  );
}

function Tag({ on, children }: { on: boolean; children: React.ReactNode }) {
  return (
    <span style={{ fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 999, border: `1px solid ${on ? '#22c55e' : 'var(--c334155)'}`, color: on ? 'var(--ink-good)' : 'var(--c64748b)' }}>
      {on ? '✓ ' : '✕ '}{children}
    </span>
  );
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label style={{ display: 'block' }}><span style={{ display: 'block', fontSize: 12, color: 'var(--ccbd5e1)', marginBottom: 6, marginTop: 6 }}>{label}</span>{children}</label>;
}
function Banner({ children }: { children: React.ReactNode }) {
  return <div style={{ background: 'var(--c7f1d1d)', color: 'var(--cfecaca)', padding: '8px 12px', borderRadius: 8, fontSize: 13, margin: '12px 0' }}>{children}</div>;
}

const th: React.CSSProperties = { padding: '12px 14px', fontWeight: 600, color: 'var(--ccbd5e1)' };
const td: React.CSSProperties = { padding: '12px 14px' };
const inp: React.CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '9px 11px', borderRadius: 8, border: '1px solid var(--c475569)', background: 'var(--c0f172a)', color: 'var(--ce2e8f0)', fontSize: 14};
const primary: React.CSSProperties = { padding: '9px 14px', borderRadius: 8, border: 'none', background: '#6366f1', color: 'white', fontWeight: 600, fontSize: 13, cursor: 'pointer', textDecoration: 'none', display: 'inline-block' };
const ghost: React.CSSProperties = { padding: '9px 14px', borderRadius: 8, border: '1px solid var(--c475569)', background: 'transparent', color: 'var(--ce2e8f0)', fontSize: 13, cursor: 'pointer', textDecoration: 'none', display: 'inline-block' };
const chkRow: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 };

/**
 * rt255 — the platform's default overage prices. Until this card existed there
 * was no screen to set them, so every salon's SMS / minute overage read "not
 * priced yet" and month-end invoices billed nothing for it. A salon's own agreed
 * price (Super Admin › salon › AI Hotline limits) still wins over these.
 */
function UsageRates({ token }: { token: string }) {
  const [v, setV] = useState<{ sms: string; smsAu: string; min: string; chat: string; from: string }>({ sms: '', smsAu: '', min: '', chat: '', from: '' });
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toStr = (c: number | null) => (c == null ? '' : String(c / 100));
  useEffect(() => {
    if (!token) return;
    apiFetch<{ smsCents: number | null; smsCentsAu: number | null; minuteCents: number | null; chatReplyCents: number | null; from: string | null }>('/billing/usage-rates', { token })
      .then((r) => setV({ sms: toStr(r.smsCents), smsAu: toStr(r.smsCentsAu), min: toStr(r.minuteCents), chat: toStr(r.chatReplyCents), from: r.from ?? '' }))
      .catch((e) => setMsg(e instanceof Error ? e.message : 'error'));
  }, [token]);
  const cents = (s: string) => (s.trim() === '' ? undefined : Math.round(Number(s) * 100));
  async function save() {
    setBusy(true); setMsg(null);
    try {
      await apiFetch('/billing/usage-rates', { method: 'POST', token, body: { smsCents: cents(v.sms), smsCentsAu: cents(v.smsAu), minuteCents: cents(v.min), chatReplyCents: cents(v.chat), from: v.from.trim() || undefined } });
      setMsg('Đã lưu. Áp dụng cho hoá đơn vượt mức từ tháng này.');
    } catch (e) { setMsg(e instanceof Error ? e.message : 'error'); } finally { setBusy(false); }
  }
  const box = (label: string, hint: string, key: 'sms' | 'smsAu' | 'min' | 'chat') => (
    <label style={{ flex: '1 1 200px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
      <span style={{ fontWeight: 600 }}>{label}</span>
      <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>$<input inputMode="decimal" value={v[key]} placeholder="chưa đặt" onChange={(e) => setV({ ...v, [key]: e.target.value })} style={{ ...inp, width: 110 }} /></span>
      <span style={{ color: 'var(--c94a3b8)', fontSize: 12 }}>{hint}</span>
    </label>
  );
  return (
    <section style={{ border: '1px solid var(--c334155)', borderRadius: 12, padding: 16, marginBottom: 20 }}>
      <h2 style={{ fontSize: 16, margin: '0 0 4px' }}>Đơn giá vượt mức (mặc định toàn hệ thống)</h2>
      <p style={{ color: 'var(--c94a3b8)', fontSize: 13, margin: '0 0 12px', lineHeight: 1.5 }}>
        Tính cho phần dùng vượt số miễn phí của gói, cộng vào hoá đơn cuối tháng. Để trống = chưa tính phí (hoá đơn không thu, màn hình tiệm ghi “chưa định giá”). Giá riêng của từng tiệm (nếu có) được ưu tiên.
      </p>
      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
        {box('Mỗi phần SMS vượt mức (Mỹ/Canada)', 'Đề xuất 0.04. Twilio Mỹ ≈ $0.014/phần (160 ký tự).', 'sms')}
        {box('Mỗi phần SMS vượt mức (Úc)', 'Đề xuất 0.10. Twilio Úc ≈ $0.05/phần.', 'smsAu')}
        {box('Mỗi phút AI Hotline vượt mức', 'Ví dụ 0.25. Chỉ tính khi tiệm có số phút miễn phí.', 'min')}
        {box('Mỗi câu trả lời AI Chatbot vượt mức', 'Chỉ tính khi tiệm có gói chatbot có giới hạn.', 'chat')}
        <label style={{ flex: '1 1 200px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
          <span style={{ fontWeight: 600 }}>Áp dụng từ tháng</span>
          <input type="month" value={v.from} onChange={(e) => setV({ ...v, from: e.target.value })} style={{ ...inp, width: 170 }} />
          <span style={{ color: 'var(--c94a3b8)', fontSize: 12 }}>Các tháng trước đó không tính phí vượt mức, kể cả phí AI Hotline.</span>
        </label>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
        <button onClick={() => void save()} disabled={busy} style={primary}>{busy ? 'Đang lưu…' : 'Lưu đơn giá'}</button>
        {msg && <span style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{msg}</span>}
      </div>
    </section>
  );
}
