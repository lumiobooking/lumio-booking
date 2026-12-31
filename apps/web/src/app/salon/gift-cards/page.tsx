'use client';

import { Fragment, useCallback, useEffect, useState, FormEvent } from 'react';
import { SalonShell } from '../../../components/SalonShell';
import { useAuth } from '../../../lib/auth';
import { CardExtra, useCardExtra } from '../../../components/GiftCardExtra';
import { apiFetch } from '../../../lib/api';
import { ui, formatPrice, toMinorUnits, fromMinorUnits } from '../../../lib/ui';
import { useLang, tr } from '../../../lib/i18n';
import { SearchBox, matchesQuery, sortNewest, usePaged, Pager } from '../../../components/ListFilter';
import { BarcodeScanner } from '../../../components/BarcodeScanner';
import { GiftCardFace, GIFT_THEMES, asGiftTheme, type GiftTheme } from '../../../components/GiftCardFace';

interface GiftCard {
  id: string; code: string; initialCents: number; balanceCents: number; currency: string;
  status: 'ACTIVE' | 'REDEEMED' | 'VOID';
  purchaserName?: string | null; recipientName?: string | null; recipientContact?: string | null;
  note?: string | null; expiresAt?: string | null; createdAt?: string;
  /** rt532: what the giver wrote; shown on the recipient's gift page. */
  giftMessage?: string | null;
}

export default function GiftCardsPage() {
  return (
    <SalonShell>
      <Inner />
    </SalonShell>
  );
}

function Inner() {
  const { token, user } = useAuth();
  const { lang } = useLang();
  const t = (k: string) => tr(k, lang);
  const [cards, setCards] = useState<GiftCard[]>([]);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [justIssued, setJustIssued] = useState<GiftCard | null>(null);
  // rt300: the card being edited (details, balance, history).
  const [editing, setEditing] = useState<GiftCard | null>(null);
  // rt526: the salon's card finish, its name on the card, and list vs table.
  const vi = lang === 'vi';
  const L = (v: string, e: string) => (vi ? v : e);
  const [theme, setTheme] = useState<GiftTheme>('noir');
  const [shop, setShop] = useState('');
  const [cardVi, setCardVi] = useState(false);
  const [view, setView] = useState<'cards' | 'table'>(() => {
    try { return (typeof window !== 'undefined' && localStorage.getItem('lumio_gc_view') === 'table') ? 'table' : 'cards'; } catch { return 'cards'; }
  });
  const pickView = (v: 'cards' | 'table') => { setView(v); try { localStorage.setItem('lumio_gc_view', v); } catch { /* private mode */ } };
  const canStyle = user?.role !== 'STAFF' || !!(user as { supportSession?: boolean } | null)?.supportSession;
  useEffect(() => {
    if (!token) return;
    apiFetch<{ theme: string }>('/gift-cards/theme', { token }).then((r) => setTheme(asGiftTheme(r?.theme))).catch(() => {});
    apiFetch<{ name?: string; market?: string }>('/me/tenant', { token }).then((r) => { setShop(r?.name ?? ''); setCardVi(r?.market === 'VN'); }).catch(() => {});
  }, [token]);
  async function chooseTheme(next: GiftTheme) {
    const prev = theme; setTheme(next);
    try { await apiFetch('/gift-cards/theme', { method: 'PATCH', token, body: { theme: next } }); }
    catch (err) { setTheme(prev); setError(err instanceof Error ? err.message : 'Could not save'); }
  }

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const list = await apiFetch<GiftCard[]>('/gift-cards', { token });
      setCards(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load gift cards');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { load(); }, [load]);

  async function voidCard(id: string) {
    if (!confirm(t('gc.confirmVoid'))) return;
    try {
      await apiFetch(`/gift-cards/${id}/void`, { method: 'POST', token });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Void failed');
    }
  }

  const visible = sortNewest(
    cards.filter((c) => matchesQuery(`${c.code} ${c.recipientName ?? ''} ${c.purchaserName ?? ''}`, q)),
    (c) => c.createdAt,
  );
  const pg = usePaged(visible, 25);

  const statusColor = (s: GiftCard['status']) => (s === 'ACTIVE' ? '#22c55e' : s === 'REDEEMED' ? 'var(--c94a3b8)' : '#ef4444');
  // rt526: where each card is in its life, for the pill on the card.
  const phase = (c: GiftCard): { text: string; bg: string; fg: string } => {
    if (c.status === 'VOID') return { text: L('Đã huỷ', 'Void'), bg: 'rgba(239,68,68,.12)', fg: '#b91c1c' };
    if (c.status === 'REDEEMED' || c.balanceCents <= 0) return { text: L('Đã dùng hết', 'Fully used'), bg: 'rgba(148,163,184,.18)', fg: 'var(--c94a3b8)' };
    if (c.balanceCents >= c.initialCents) return { text: L('Chưa dùng', 'Unused'), bg: 'rgba(34,197,94,.12)', fg: '#15803d' };
    if (c.balanceCents <= c.initialCents * 0.2) return { text: L('Sắp hết', 'Low balance'), bg: 'rgba(245,158,11,.15)', fg: '#b45309' };
    return { text: L('Đang dùng', 'In use'), bg: 'rgba(59,130,246,.12)', fg: '#1d4ed8' };
  };
  const cur = cards[0]?.currency ?? 'USD';
  const live = cards.filter((c) => c.status !== 'VOID');
  const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
  const kpis = [
    { k: L('Thẻ đang lưu hành', 'Active cards'), v: String(cards.filter((c) => c.status === 'ACTIVE' && c.balanceCents > 0).length) },
    { k: L('Số dư khách đang giữ', 'Outstanding balance'), v: formatPrice(live.reduce((a, c) => a + Math.max(0, c.balanceCents), 0), cur) },
    { k: L('Bán tháng này', 'Sold this month'), v: formatPrice(live.filter((c) => c.createdAt && new Date(c.createdAt) >= monthStart).reduce((a, c) => a + c.initialCents, 0), cur) },
    { k: L('Đã dùng (tất cả)', 'Redeemed to date'), v: formatPrice(live.reduce((a, c) => a + Math.max(0, c.initialCents - c.balanceCents), 0), cur) },
  ];
  const statusLabel = (s: GiftCard['status']) => (s === 'ACTIVE' ? t('gc.stActive') : s === 'REDEEMED' ? t('gc.stRedeemed') : t('gc.stVoid'));

  return (
    <section>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8, flexWrap: 'wrap', gap: 10 }}>
        <h1 style={{ fontSize: 22, margin: 0 }}>{t('gc.title')}</h1>
        <button onClick={() => { setShowForm((s) => !s); setJustIssued(null); }} style={ui.primaryBtn}>{showForm ? t('gc.close') : t('gc.sell')}</button>
      </div>
      <p style={{ color: 'var(--c94a3b8)', fontSize: 13, marginTop: 0 }}>{t('gc.intro')}</p>
      {user?.role !== 'STAFF' && <OnlineSale token={token!} vi={lang === 'vi'} />}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(160px, 100%), 1fr))', gap: 10, margin: '12px 0 16px' }}>
        {kpis.map((x) => (
          <div key={x.k} style={{ ...ui.card, padding: '12px 14px', margin: 0 }}>
            <div style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{x.k}</div>
            <div style={{ fontSize: 22, fontWeight: 700, marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>{x.v}</div>
          </div>
        ))}
      </div>

      {canStyle && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
          <span style={{ fontSize: 13, fontWeight: 600 }}>{L('Mẫu thẻ của tiệm', 'Card design')}</span>
          <div role="radiogroup" aria-label={L('Mẫu thẻ của tiệm', 'Card design')} style={{ display: 'flex', gap: 8 }}>
            {GIFT_THEMES.map((g) => (
              <button key={g.key} type="button" role="radio" aria-checked={theme === g.key} title={vi ? g.vi : g.en} aria-label={vi ? g.vi : g.en} onClick={() => void chooseTheme(g.key)}
                style={{ width: 34, height: 24, borderRadius: 6, background: g.swatch, cursor: 'pointer', border: theme === g.key ? '2px solid var(--ink-link)' : '1px solid var(--c334155)', boxShadow: theme === g.key ? '0 0 0 2px var(--c0f172a) inset' : 'none' }} />
            ))}
          </div>
          <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{L('Khách thấy đúng mẫu này trong tài khoản của họ.', 'Clients see this design in their account.')}</span>
        </div>
      )}

      {error && <div style={ui.banner}>{error}</div>}

      {justIssued && (
        <div style={{ ...ui.card, border: '1px solid #22c55e', marginBottom: 16 }}>
          <strong style={{ color: 'var(--ink-good)' }}>{t('gc.issued')}</strong>
          <div style={{ maxWidth: 340, margin: '10px 0 4px' }}>
            <GiftCardFace theme={theme} shop={shop || 'Gift Card'} amount={formatPrice(justIssued.balanceCents, justIssued.currency)} code={justIssued.code} label={cardVi ? 'Giá trị' : 'Value'} sub={justIssued.recipientName ? `${cardVi ? 'Tặng' : 'For'} ${justIssued.recipientName}` : null} vi={cardVi} />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginTop: 8 }}>
            <code style={{ fontSize: 20, fontWeight: 700, letterSpacing: 1, background: 'var(--c0f172a)', padding: '8px 14px', borderRadius: 8, color: 'var(--ca5f3fc)' }}>{justIssued.code}</code>
            <span style={{ fontSize: 16, color: 'var(--ce2e8f0)' }}>{formatPrice(justIssued.balanceCents, justIssued.currency)}</span>
            <button onClick={() => navigator.clipboard?.writeText(justIssued.code)} style={{ ...ui.primaryBtn, padding: '6px 12px', fontSize: 13 }}>{t('gc.copyCode')}</button>
          </div>
          <p style={{ color: 'var(--c94a3b8)', fontSize: 12, margin: '8px 0 0' }}>{t('gc.issuedHint')}</p>
        </div>
      )}

      {showForm && <IssueForm token={token!} theme={theme} shop={shop} cardVi={cardVi} currency={cards[0]?.currency ?? 'USD'} onDone={async (card) => { setShowForm(false); setJustIssued(card); await load(); }} />}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, margin: '16px 0' }}>
        <SearchBox value={q} onChange={setQ} placeholder={t('gc.searchPh')} />
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
          <span style={{ color: 'var(--c94a3b8)', fontSize: 13 }}>{visible.length} {t('gc.cardsWord')}</span>
          <span role="group" aria-label={L('Kiểu xem', 'View')} style={{ display: 'inline-flex', border: '1px solid var(--c334155)', borderRadius: 8, overflow: 'hidden' }}>
            {(['cards', 'table'] as const).map((v) => (
              <button key={v} type="button" aria-pressed={view === v} onClick={() => pickView(v)}
                style={{ padding: '6px 12px', fontSize: 13, fontWeight: 600, border: 0, cursor: 'pointer', background: view === v ? 'var(--ink-link)' : 'transparent', color: view === v ? '#fff' : 'inherit' }}>
                {v === 'cards' ? L('▦ Thẻ', '▦ Cards') : L('☰ Bảng', '☰ Table')}
              </button>
            ))}
          </span>
        </span>
      </div>

      {loading ? <p style={{ color: 'var(--c94a3b8)' }}>{t('gc.loading')}</p> : view === 'cards' ? (
        <div>
          {visible.length === 0 && <p style={{ color: 'var(--c94a3b8)' }}>{t('gc.empty')}</p>}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(220px, 100%), 1fr))', gap: 18 }}>
            {pg.paged.map((c) => {
              const ph = phase(c);
              return (
                <div key={c.id} style={{ minWidth: 0 }}>
                  <button type="button" onClick={() => setEditing(c)} aria-label={`${L('Sửa thẻ', 'Edit card')} ${c.code}`} style={{ all: 'unset', display: 'block', width: '100%', cursor: 'pointer' }}>
                    <GiftCardFace theme={theme} shop={shop || 'Gift Card'} name={c.recipientName || c.purchaserName || shop || undefined}
                      amount={formatPrice(Math.max(0, c.balanceCents), c.currency)} code={c.code} masked vi={cardVi} dim={c.status === 'VOID'} />
                  </button>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginTop: 8, fontSize: 13 }}>
                    <span style={{ color: 'var(--c94a3b8)', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {L('Mệnh giá', 'Original')} <b style={{ color: 'inherit' }}>{formatPrice(c.initialCents, c.currency)}</b> · <span style={{ fontFamily: 'monospace' }}>{c.code}</span>
                    </span>
                    <span style={{ padding: '3px 9px', borderRadius: 999, fontWeight: 700, fontSize: 12, background: ph.bg, color: ph.fg, whiteSpace: 'nowrap' }}>{ph.text}</span>
                  </div>
                  {c.status !== 'VOID' && (
                    <div style={{ display: 'flex', gap: 12, marginTop: 4, fontSize: 13 }}>
                      <button type="button" onClick={() => setEditing(c)} style={{ all: 'unset', cursor: 'pointer', color: 'var(--ink-link)', fontWeight: 600 }}>✎ {L('Sửa · nạp · lịch sử', 'Edit · top up · history')}</button>
                      <button type="button" onClick={() => voidCard(c.id)} style={{ all: 'unset', cursor: 'pointer', color: 'var(--ink-bad)', fontWeight: 600 }}>{t('gc.void')}</button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div style={{ padding: '8px 0 0' }}><Pager paged={pg} /></div>
        </div>
      ) : (
        <div style={{ border: '1px solid var(--c334155)', borderRadius: 12, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
            <thead><tr style={{ background: 'var(--c1e293b)' }}>
              <th style={ui.th}>{t('gc.colCode')}</th><th style={ui.th}>{t('gc.colBalance')}</th><th style={ui.th}>{t('gc.colRecipient')}</th><th style={ui.th}>{t('gc.colStatus')}</th><th style={ui.th}>{t('gc.colActions')}</th>
            </tr></thead>
            <tbody>
              {visible.length === 0 && <tr><td style={ui.td} colSpan={5}>{t('gc.empty')}</td></tr>}
              {pg.paged.map((c) => (
                <Fragment key={c.id}>
                  <tr style={{ borderTop: '1px solid var(--c334155)' }}>
                    <td style={{ ...ui.td, fontFamily: 'monospace', fontWeight: 600, color: 'var(--ca5f3fc)' }}>{c.code}</td>
                    <td style={ui.td}>
                      <span style={{ fontWeight: 600 }}>{formatPrice(c.balanceCents, c.currency)}</span>
                      <span style={{ color: 'var(--c64748b)', fontSize: 12 }}> / {formatPrice(c.initialCents, c.currency)}</span>
                    </td>
                    <td style={{ ...ui.td, color: 'var(--ccbd5e1)', fontSize: 13 }}>{c.recipientName || '—'}{c.recipientContact ? <div style={{ color: 'var(--c64748b)' }}>{c.recipientContact}</div> : null}</td>
                    <td style={ui.td}><span style={{ color: statusColor(c.status), fontWeight: 600 }}>{statusLabel(c.status)}</span></td>
                    <td style={ui.td}>
                      <span style={{ display: 'inline-flex', gap: 8, flexWrap: 'wrap' }}>
                        <button onClick={() => setEditing(c)} style={{ ...ui.dangerBtn, borderColor: 'var(--ink-link)', color: 'var(--ink-link)' }}>✎ {lang === 'vi' ? 'Sửa' : 'Edit'}</button>
                        {c.status !== 'VOID' && <button onClick={() => voidCard(c.id)} style={ui.dangerBtn}>{t('gc.void')}</button>}
                      </span>
                    </td>
                  </tr>
                </Fragment>
              ))}
            </tbody>
          </table>
          <div style={{ padding: '0 14px 12px' }}><Pager paged={pg} /></div>
        </div>
      )}
      {editing && token && (
        <GiftCardEditor token={token} card={editing} vi={lang === 'vi'} onClose={() => setEditing(null)}
          onSaved={(c) => { setEditing(c); setCards((cs) => cs.map((x) => (x.id === c.id ? { ...x, ...c } : x))); }} />
      )}
    </section>
  );
}

function IssueForm({ token, onDone, currency = 'USD', theme, shop, cardVi }: { token: string; onDone: (card: GiftCard) => void; currency?: string; theme: GiftTheme; shop: string; cardVi: boolean }) {
  const { lang } = useLang();
  const t = (k: string) => tr(k, lang);
  const [form, setForm] = useState({ amount: '', code: '', recipientName: '', recipientContact: '', purchaserName: '', paymentMethod: 'CASH' as 'CASH' | 'CARD' | 'OTHER', note: '', expiresAt: '', giftMessage: '' });
  const [notify, setNotify] = useState(true); const vnd = currency.toUpperCase() === 'VND';
  const extra = useCardExtra(token, form.amount, currency);
  const [scan, setScan] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const amountCents = toMinorUnits(form.amount, currency);
    if (amountCents <= 0) { setError(t('gc.amountRequired')); return; }
    setSaving(true); setError(null);
    try {
      const card = await apiFetch<GiftCard>('/gift-cards', {
        method: 'POST', token,
        body: {
          amountCents, ...(extra.use ? { withBonus: true } : {}),
          code: form.code.trim() || undefined,
          paymentMethod: form.paymentMethod,
          recipientName: form.recipientName || undefined,
          recipientContact: form.recipientContact || undefined,
          purchaserName: form.purchaserName || undefined,
          note: form.note || undefined,
          giftMessage: form.giftMessage.trim() || undefined,
          expiresAt: form.expiresAt || undefined,
        },
      });
      // rt465: tell the recipient they have it (SMS or email, with the link to their wallet).
      if (notify && form.recipientContact.trim()) await apiFetch(`/customer-wallet/gift-card/${encodeURIComponent(card.code)}/notify`, { method: 'POST', token }).catch(() => undefined);
      onDone(card);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not issue gift card');
    } finally { setSaving(false); }
  }

  return (
    <form onSubmit={submit} style={{ ...ui.card, marginBottom: 16, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))', gap: 22, alignItems: 'start' }}>
     <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
      <div role="group" aria-label={t('gc.amount')} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {(vnd ? [300_000, 500_000, 1_000_000, 2_000_000] : [50, 100, 150, 200]).map((n) => {
          const on = Number(form.amount) === n;
          return <button key={n} type="button" aria-pressed={on} onClick={() => setForm({ ...form, amount: String(n) })}
            style={{ padding: '7px 14px', borderRadius: 999, fontWeight: 700, fontSize: 13, cursor: 'pointer', border: on ? '2px solid var(--ink-link)' : '1px solid var(--c334155)', background: on ? 'var(--ink-link)' : 'transparent', color: on ? '#fff' : 'inherit' }}>{formatPrice(n * 100, currency)}</button>;
        })}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(160px, 100%), 1fr))', gap: 12 }}>
        <label><span style={ui.label}>{t('gc.amount')} <span style={{ color: 'var(--ink-bad)' }}>*</span></span>
          <input style={ui.input} type="number" min={0} step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} required /></label>
        <label><span style={ui.label}>{t('gc.payMethod')}</span>
          <select style={ui.input} value={form.paymentMethod} onChange={(e) => setForm({ ...form, paymentMethod: e.target.value as 'CASH' | 'CARD' | 'OTHER' })}>
            <option value="CASH">{t('gc.mCash')}</option>
            <option value="CARD">{t('gc.mCard')}</option>
            <option value="OTHER">{t('gc.mOther')}</option>
          </select></label>
      </div>
      <CardExtra x={extra} currency={currency} vi={lang === 'vi'} />

      <div>
        <span style={ui.label}>{t('gc.code')}</span>
        <div style={{ display: 'flex', gap: 6 }}>
          <input style={{ ...ui.input, flex: 1 }} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder={t('gc.codePh')} />
          <button type="button" onClick={() => setScan(true)} style={{ ...ui.input, width: 'auto', padding: '8px 12px', cursor: 'pointer', whiteSpace: 'nowrap' }}>📷 {t('gc.scan')}</button>
        </div>
        <p style={{ color: 'var(--c64748b)', fontSize: 12, margin: '4px 0 0' }}>{t('gc.codeHint')}</p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(160px, 100%), 1fr))', gap: 12 }}>
        <label><span style={ui.label}>{t('gc.recipientName')}</span>
          <input style={ui.input} value={form.recipientName} onChange={(e) => setForm({ ...form, recipientName: e.target.value })} /></label>
        <label><span style={ui.label}>{t('gc.recipientContact')}</span>
          <input style={ui.input} value={form.recipientContact} onChange={(e) => setForm({ ...form, recipientContact: e.target.value })} /></label>
        <label><span style={ui.label}>{t('gc.expiry')}</span>
          <input lang="en-US" style={ui.input} type="date" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} /></label>
      </div>

      {/* rt532: a card bought for someone else carries who it is from and a few words. */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(160px, 100%), 1fr))', gap: 12 }}>
        <label><span style={ui.label}>{lang === 'vi' ? 'Người tặng' : 'From'}</span>
          <input style={ui.input} value={form.purchaserName} maxLength={120} onChange={(e) => setForm({ ...form, purchaserName: e.target.value })} /></label>
      </div>
      <label><span style={ui.label}>{lang === 'vi' ? 'Lời nhắn của người tặng (hiện trên trang quà người nhận mở)' : 'Message from the giver (shown on the gift page)'}</span>
        <textarea style={{ ...ui.input, minHeight: 72, resize: 'vertical', fontFamily: 'inherit' }} maxLength={300} value={form.giftMessage}
          placeholder={lang === 'vi' ? 'Happy birthday! Enjoy a day just for you.' : 'Happy birthday! Enjoy a day just for you.'}
          onChange={(e) => setForm({ ...form, giftMessage: e.target.value })} /></label>

      {form.recipientContact.trim() && (
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}>
          <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
          {lang === 'vi' ? 'Gửi tin báo cho người nhận (SMS hoặc email, kèm link xem thẻ)' : 'Tell the recipient (SMS or email, with a link to their card)'}
        </label>
      )}
      {error && <div style={ui.banner}>{error}</div>}
      <button type="submit" disabled={saving} style={ui.primaryBtn}>{saving ? t('gc.issuing') : t('gc.issueBtn')}</button>
     </div>
     <div style={{ minWidth: 0, position: 'sticky', top: 12 }}>
      <GiftCardFace theme={theme} shop={shop || 'Gift Card'} amount={formatPrice(extra.worth, currency)}
        code={form.code.trim() || null} label={cardVi ? 'Giá trị' : 'Value'} vi={cardVi}
        sub={form.recipientName.trim() ? `${cardVi ? 'Tặng' : 'For'} ${form.recipientName.trim()}` : null} />
      {form.giftMessage.trim() && (
        <p style={{ margin: '12px 4px 0', fontStyle: 'italic', fontSize: 14, lineHeight: 1.5, whiteSpace: 'pre-line', textAlign: 'center' }}>
          “{form.giftMessage.trim()}”{form.purchaserName.trim() ? <><br /><span style={{ fontStyle: 'normal', fontSize: 13, color: 'var(--c94a3b8)' }}>— {form.purchaserName.trim().split(/\s+/)[0]}</span></> : null}
        </p>
      )}
      <p style={{ color: 'var(--c94a3b8)', fontSize: 12, textAlign: 'center', margin: '10px 0 0' }}>
        {lang === 'vi' ? 'Xem trước — người nhận thấy đúng thẻ này trong tài khoản của họ.' : 'Preview: the recipient sees this card in their account.'}
      </p>
     </div>

      {scan && (
        <BarcodeScanner
          title={t('gc.scanTitle')}
          hint={t('gc.scanHint')}
          errorText={t('gc.scanError')}
          onDetect={(code) => { setScan(false); setForm((f) => ({ ...f, code })); }}
          onClose={() => setScan(false)}
        />
      )}
    </form>
  );
}

interface CardEvent { at: string; kind: string; amountCents: number; note: string | null; by: string | null; orderNumber: number | null }

/** "YYYY-MM-DD" of an expiry, in this device's time (the salon's own screen). */
function dayOf(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * rt300 — edit a gift card: its details (code, buyer, recipient, contact, note,
 * expiry), its balance (top up / take off, with a reason that goes in its
 * history) and what happened to it (sold, used on which bill, adjusted, voided).
 */
function GiftCardEditor({ token, card, vi, onClose, onSaved }: { token: string; card: GiftCard; vi: boolean; onClose: () => void; onSaved: (c: GiftCard) => void }) {
  const L = (v: string, e: string) => (vi ? v : e);
  const [f, setF] = useState({
    code: card.code, purchaserName: card.purchaserName ?? '', recipientName: card.recipientName ?? '',
    recipientContact: card.recipientContact ?? '', note: card.note ?? '', expiresAt: dayOf(card.expiresAt), giftMessage: card.giftMessage ?? '',
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [mode, setMode] = useState<'plus' | 'minus'>('plus');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [events, setEvents] = useState<CardEvent[] | null>(null);

  const loadHistory = useCallback(async () => {
    try { setEvents(await apiFetch<CardEvent[]>(`/gift-cards/${card.id}/history`, { token })); } catch { setEvents([]); }
  }, [card.id, token]);
  useEffect(() => { void loadHistory(); }, [loadHistory]);

  const dirty = f.code.trim().toUpperCase() !== card.code || f.purchaserName !== (card.purchaserName ?? '') || f.recipientName !== (card.recipientName ?? '')
    || f.recipientContact !== (card.recipientContact ?? '') || f.note !== (card.note ?? '') || f.expiresAt !== dayOf(card.expiresAt)
    || f.giftMessage !== (card.giftMessage ?? '');

  async function save(e?: FormEvent) {
    e?.preventDefault();
    setBusy(true); setErr(null); setOk(null);
    try {
      const next = await apiFetch<GiftCard>(`/gift-cards/${card.id}`, { method: 'PATCH', token, body: f });
      onSaved(next); setOk(L('Đã lưu.', 'Saved.'));
    } catch (e2) {
      const m = e2 instanceof Error ? e2.message : String(e2);
      setErr(m === 'GIFT_CODE_TAKEN' ? L('Mã này đã có thẻ khác dùng.', 'Another card already uses this code.') : m);
    } finally { setBusy(false); }
  }

  const cents = Math.abs(toMinorUnits(amount || '0', card.currency));
  async function adjust() {
    if (!cents || !reason.trim()) return;
    setBusy(true); setErr(null); setOk(null);
    try {
      const next = await apiFetch<GiftCard>(`/gift-cards/${card.id}/adjust`, { method: 'POST', token, body: { amountCents: mode === 'plus' ? cents : -cents, reason: reason.trim() } });
      onSaved(next); setAmount(''); setReason(''); setOk(L('Đã cập nhật số dư.', 'Balance updated.'));
      void loadHistory();
    } catch (e2) { setErr(e2 instanceof Error ? e2.message : String(e2)); } finally { setBusy(false); }
  }

  const kindLabel = (k: string, n: number | null) => k === 'ISSUE' ? L('Bán thẻ', 'Sold') : k === 'REDEEM' ? `${L('Dùng thanh toán', 'Used on bill')}${n ? ` #${n}` : ''}` : k === 'ADJUST' ? L('Chỉnh số dư', 'Adjusted') : k === 'VOID' ? L('Huỷ thẻ', 'Voided') : k;
  const field = (label: string, key: keyof typeof f, props: Record<string, unknown> = {}) => (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 13, fontWeight: 600, minWidth: 0 }}>
      {label}
      <input value={f[key]} onChange={(e) => setF((x) => ({ ...x, [key]: e.target.value }))} style={{ ...ui.input, minHeight: 42 }} {...props} />
    </label>
  );

  return (
    <div role="dialog" aria-modal="true" aria-label={L(`Sửa thẻ ${card.code}`, `Edit card ${card.code}`)} style={{ position: 'fixed', inset: 0, zIndex: 60, display: 'flex', justifyContent: 'flex-end' }}>
      <div onClick={onClose} style={{ position: 'absolute', inset: 0, background: 'rgba(15,23,42,.35)' }} />
      <form onSubmit={save} style={{ position: 'relative', width: 'min(470px, 100vw)', height: '100%', background: 'var(--c0f172a)', boxShadow: '-20px 0 40px -20px rgba(15,23,42,.45)', display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '16px 20px', borderBottom: '1px solid var(--c334155)' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
            <b style={{ fontSize: 18 }}>{L('Sửa thẻ', 'Edit card')} {card.code}</b>
            <span style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{card.createdAt ? `${L('Bán ngày', 'Sold')} ${new Date(card.createdAt).toLocaleDateString(vi ? 'vi-VN' : 'en-US')}` : ''}</span>
          </div>
          <button type="button" aria-label={L('Đóng', 'Close')} onClick={onClose} style={{ ...ui.dangerBtn, borderColor: 'var(--c334155)', color: 'inherit', width: 42, height: 42, padding: 0 }}>✕</button>
        </div>
        <div style={{ flex: 1, overflowY: 'auto', padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
            {field(L('Mã thẻ', 'Code'), 'code', { style: { ...ui.input, minHeight: 42, fontFamily: 'monospace' }, maxLength: 40 })}
            {field(L('Hạn dùng (để trống = không hết hạn)', 'Expires (blank = never)'), 'expiresAt', { type: 'date' })}
            {field(L('Người mua', 'Bought by'), 'purchaserName', { maxLength: 120 })}
            {field(L('Người nhận', 'For'), 'recipientName', { maxLength: 120 })}
          </div>
          {field(L('SĐT hoặc email người nhận', 'Recipient phone or email'), 'recipientContact', { maxLength: 160 })}
          {field(L('Ghi chú (chỉ tiệm thấy)', 'Note (salon only)'), 'note', { maxLength: 300 })}
          {field(L('Lời nhắn của người tặng', 'Message from the giver'), 'giftMessage', { maxLength: 300 })}
          {card.status !== 'VOID' && <ShareGift token={token} id={card.id} vi={vi} />}
          <button type="submit" disabled={busy || !dirty} style={{ ...ui.primaryBtn, minHeight: 44, opacity: dirty ? 1 : 0.5 }}>{L('Lưu thông tin', 'Save details')}</button>

          {card.status !== 'VOID' && (
            <div style={{ border: '1px solid var(--c334155)', borderRadius: 14, padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
                <b style={{ fontSize: 14 }}>{L('Số dư', 'Balance')}</b>
                <span><b style={{ fontSize: 22 }}>{formatPrice(card.balanceCents, card.currency)}</b> <span style={{ color: 'var(--c94a3b8)', fontSize: 13 }}>/ {formatPrice(card.initialCents, card.currency)}</span></span>
              </div>
              <div role="group" aria-label={L('Nạp hay trừ', 'Add or take off')} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                {(['plus', 'minus'] as const).map((m) => (
                  <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)}
                    style={{ ...ui.dangerBtn, minHeight: 40, fontWeight: 700, borderColor: mode === m ? 'var(--ink-link)' : 'var(--c334155)', color: mode === m ? 'var(--ink-link)' : 'inherit', borderWidth: mode === m ? 2 : 1 }}>
                    {m === 'plus' ? L('+ Nạp thêm', '+ Add') : L('− Trừ bớt', '− Take off')}
                  </button>
                ))}
                <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="0" aria-label={L('Số tiền', 'Amount')} style={{ ...ui.input, width: 120, minHeight: 40 }} />
              </div>
              <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder={L('Lý do (bắt buộc), vd: khách nạp thêm tại quầy', 'Reason (required), e.g. topped up at the desk')} aria-label={L('Lý do', 'Reason')} style={{ ...ui.input, minHeight: 40 }} />
              <button type="button" disabled={busy || !cents || !reason.trim()} onClick={() => void adjust()} style={{ ...ui.primaryBtn, minHeight: 42, opacity: cents && reason.trim() ? 1 : 0.5 }}>
                {cents ? `${mode === 'plus' ? L('Nạp thêm', 'Add') : L('Trừ bớt', 'Take off')} ${formatPrice(cents, card.currency)}` : L('Nhập số tiền', 'Enter an amount')}
              </button>
              <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{L('Mọi thay đổi số dư được ghi vào lịch sử thẻ kèm người làm và lý do.', 'Every balance change is kept in the card history with who and why.')}</span>
            </div>
          )}
          {err && <span role="alert" style={{ color: 'var(--ink-bad)', fontWeight: 600, fontSize: 14 }}>{err}</span>}
          {ok && <span role="status" style={{ color: 'var(--ink-good)', fontWeight: 600, fontSize: 14 }}>{ok}</span>}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <b style={{ fontSize: 14 }}>{L('Lịch sử', 'History')}</b>
            {events === null ? <span style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>…</span>
              : events.length === 0 ? <span style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{L('Chưa có gì.', 'Nothing yet.')}</span>
              : events.map((ev, i) => (
                <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13, padding: '7px 0', borderBottom: '1px solid var(--c334155)' }}>
                  <span style={{ minWidth: 0 }}>
                    {new Date(ev.at).toLocaleDateString(vi ? 'vi-VN' : 'en-US')} · {kindLabel(ev.kind, ev.orderNumber)}{ev.by ? ` · ${ev.by}` : ''}
                    {ev.note ? <span style={{ display: 'block', color: 'var(--c94a3b8)' }}>{ev.note}</span> : null}
                  </span>
                  <b style={{ whiteSpace: 'nowrap', color: ev.amountCents < 0 ? 'var(--ink-bad)' : 'inherit' }}>{ev.amountCents > 0 ? '+' : ev.amountCents < 0 ? '−' : ''}{formatPrice(Math.abs(ev.amountCents), card.currency)}</b>
                </div>
              ))}
          </div>
        </div>
      </form>
    </div>
  );
}

/**
 * rt532 — the recipient's gift page: copy the link to send it yourself (Zalo,
 * iMessage…), or open it to see what they will see.
 */
function ShareGift({ token, id, vi }: { token: string; id: string; vi: boolean }) {
  const L = (v: string, e: string) => (vi ? v : e);
  const [url, setUrl] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  async function get(): Promise<string | null> {
    if (url) return url;
    try { const r = await apiFetch<{ url: string }>(`/gift-cards/${id}/share`, { method: 'POST', token }); setUrl(r.url); return r.url; }
    catch (e) { setMsg(e instanceof Error ? e.message : String(e)); return null; }
  }
  async function copy() {
    const u = await get(); if (!u) return;
    try { await navigator.clipboard.writeText(u); setMsg(L('Đã chép link trang quà.', 'Gift page link copied.')); }
    catch { setMsg(u); }
  }
  return (
    <div style={{ border: '1px solid var(--c334155)', borderRadius: 14, padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <b style={{ fontSize: 15 }}>🎁 {L('Trang quà cho người nhận', 'Gift page for the recipient')}</b>
      <span style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{L('Thẻ, lời nhắn, số dư và nút đặt lịch. Gửi link qua tin nhắn, hoặc bấm “Gửi tin báo” khi phát hành thẻ.', 'The card, the message, the balance and a Book button. Send the link yourself, or tick “Tell the recipient” when issuing.')}</span>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" onClick={() => void copy()} style={{ ...ui.input, width: 'auto', cursor: 'pointer', fontWeight: 600 }}>🔗 {L('Chép link', 'Copy link')}</button>
        <button type="button" onClick={async () => { const u = await get(); if (u) window.open(u, '_blank', 'noopener'); }} style={{ ...ui.input, width: 'auto', cursor: 'pointer', fontWeight: 600 }}>{L('Xem trang quà', 'Preview')}</button>
      </div>
      {msg && <span style={{ fontSize: 13, wordBreak: 'break-all' }}>{msg}</span>}
    </div>
  );
}

/**
 * rt546 — selling gift cards online: the salon picks the amounts and a bonus
 * ("pay $100, get $115") and shares its shop link. Payment goes through the
 * salon's own online provider; a card exists only once that payment is checked.
 */
function OnlineSale({ token, vi }: { token: string; vi: boolean }) {
  const L = (v: string, e: string) => (vi ? v : e);
  const [open, setOpen] = useState(false);
  const [s, setS] = useState<{ enabled: boolean; amounts: number[]; bonusPercent: number; message: string; shopUrl: string | null; paymentReady?: boolean; currency?: string } | null>(null); const cur = s?.currency || 'USD'; const show = (list: number[], c: string) => list.map((a) => (c === 'VND' ? String(a) : String(a / 100))).join(', ');
  const [amounts, setAmounts] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  // rt563: loaded up front so the header says whether the shop is really selling.
  useEffect(() => {
    if (s) return;
    apiFetch<{ enabled: boolean; amounts: number[]; bonusPercent: number; message: string; shopUrl: string | null; paymentReady?: boolean; currency?: string }>('/gift-cards/sale', { token })
      .then((r) => { setS(r); setAmounts(show(r.amounts, r.currency || 'USD')); }).catch(() => setMsg(L('Không tải được cài đặt.', 'Could not load the settings.')));
  }, [s, token]); // eslint-disable-line react-hooks/exhaustive-deps
  const live = !!s && s.enabled && !!s.paymentReady;
  const status = !s ? null
    : live ? { c: 'var(--ink-good)', t: L('Đang bán online', 'Selling online') }
      : s.enabled ? { c: 'var(--ink-warn)', t: L('Đã bật nhưng chưa bán được: tiệm chưa nối cổng thanh toán online', 'On, but not selling yet: no online payment connected') }
        : { c: 'var(--c94a3b8)', t: L('Đang tắt', 'Off') };
  async function save() {
    if (!s) return;
    setBusy(true); setMsg('');
    try {
      const list = amounts.split(/[,\s]+/).map((x) => (cur === 'VND' ? Math.round(Number(x.replace(/\./g, '')) || 0) : Math.round(parseFloat(x) * 100))).filter((x) => x > 0);
      const r = await apiFetch<typeof s>('/gift-cards/sale', { method: 'PATCH', token, body: { enabled: s.enabled, amounts: list, bonusPercent: s.bonusPercent, message: s.message } });
      setS(r); setAmounts(show(r!.amounts, r!.currency || cur)); setMsg(L('✓ Đã lưu', '✓ Saved'));
    } catch (e) { setMsg(e instanceof Error ? e.message : 'Save failed'); }
    finally { setBusy(false); }
  }
  return (
    <div style={{ ...ui.card, margin: '0 0 14px' }}>
      <button type="button" onClick={() => setOpen((o) => !o)} style={{ background: 'none', border: 'none', color: 'var(--ce2e8f0)', fontSize: 15, fontWeight: 600, cursor: 'pointer', padding: 0, fontFamily: 'inherit' }}>
        {open ? '▾' : '▸'} {L('Bán thẻ quà online', 'Sell gift cards online')}
      </button>
      {status && <span style={{ marginLeft: 10, fontSize: 13, fontWeight: 600, color: status.c }}>● {status.t}</span>}
      {s && s.enabled && !s.paymentReady && (
        <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--ink-warn)', lineHeight: 1.5 }}>
          {L('Khách chưa mua được vì tiệm chưa có cổng thanh toán online. Vào mục Máy quẹt thẻ để nối Helcim (hoặc cổng khác có thanh toán online), trang mua thẻ sẽ tự mở.',
            'Customers cannot buy yet: no online payment is connected. Connect Helcim (or another provider with online checkout) under Card terminals and the shop opens by itself.')}
        </p>
      )}
      {live && s?.shopUrl && !open && (
        <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--c94a3b8)' }}>{L('Link trang mua thẻ:', 'Shop link:')} <span style={{ color: 'var(--ce2e8f0)', wordBreak: 'break-all', userSelect: 'all' }}>{s.shopUrl}</span></p>
      )}
      {open && s && (
        <div style={{ marginTop: 10, display: 'grid', gap: 10 }}>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--c94a3b8)', lineHeight: 1.5 }}>
            {L('Khách tự mua thẻ trên trang của tiệm và trả bằng tài khoản thanh toán online của tiệm (Helcim…). Thẻ chỉ có hiệu lực khi tiền đã vào. Cần đã nối cổng thanh toán online ở mục Máy quẹt thẻ.',
              'Customers buy a card on the salon\'s page and pay through the salon\'s online provider (Helcim…). A card exists only once the payment is confirmed. Needs an online provider connected under Card terminals.')}
          </p>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}>
            <input type="checkbox" checked={s.enabled} onChange={(e) => setS({ ...s, enabled: e.target.checked })} /> {L('Bật bán online', 'Sell online')}
          </label>
          <label style={{ display: 'block' }}>
            <span style={ui.label}>{cur === 'VND' ? L('Các mệnh giá khách được chọn (đồng, cách nhau bằng dấu phẩy)', 'Amounts customers can buy (đồng, comma-separated)') : L('Các mệnh giá khách được chọn ($, cách nhau bằng dấu phẩy)', 'Amounts customers can buy ($, comma-separated)')}</span>
            <input style={ui.input} value={amounts} onChange={(e) => setAmounts(e.target.value)} placeholder={cur === 'VND' ? '300000, 500000, 1000000' : '50, 100, 150'} />
          </label>
          <label style={{ display: 'block' }}>
            <span style={ui.label}>{cur === 'VND' ? L('Tặng thêm (%), ví dụ 15: trả 500.000đ được dùng 575.000đ', 'Bonus (%), e.g. 15: pay 500,000đ, get 575,000đ') : L('Tặng thêm (%) — ví dụ 15: trả $100 được dùng $115', 'Bonus (%) — e.g. 15: pay $100, get $115')}</span>
            <input style={{ ...ui.input, maxWidth: 140 }} type="number" min={0} max={50} value={s.bonusPercent} onChange={(e) => setS({ ...s, bonusPercent: parseInt(e.target.value, 10) || 0 })} />
          </label>
          <label style={{ display: 'block' }}>
            <span style={ui.label}>{L('Dòng giới thiệu trên trang mua', 'One line on the shop page')}</span>
            <input style={ui.input} value={s.message} maxLength={160} onChange={(e) => setS({ ...s, message: e.target.value })} placeholder="The perfect holiday gift" />
          </label>
          {s.shopUrl && (
            <div style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>
              {L('Link trang mua thẻ để đăng lên Facebook, Instagram, website:', 'Shop link for Facebook, Instagram, the website:')}{' '}
              <span style={{ color: 'var(--ce2e8f0)', wordBreak: 'break-all', userSelect: 'all' }}>{s.shopUrl}</span>
            </div>
          )}
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <button type="button" onClick={() => void save()} disabled={busy} style={ui.primaryBtn}>{busy ? '…' : L('Lưu', 'Save')}</button>
            {msg && <span style={{ fontSize: 13, color: msg.startsWith('✓') ? 'var(--ink-good)' : 'var(--cf87171)' }}>{msg}</span>}
          </div>
        </div>
      )}
      {open && !s && msg && <p style={{ fontSize: 13, color: 'var(--cf87171)' }}>{msg}</p>}
    </div>
  );
}
