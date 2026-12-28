'use client';

import { useCallback, useEffect, useState } from 'react';
import { fmtInTz } from '../../../lib/datetime';
import { SalonShell } from '../../../components/SalonShell';
import { useAuth } from '../../../lib/auth';
import { apiFetch } from '../../../lib/api';
import { ui } from '../../../lib/ui';
import { useLang, tr } from '../../../lib/i18n';
import { useLiveRefresh } from '../../../lib/useLiveRefresh';
import { useLiveTopics } from '../../../lib/useLiveEvents';
import { useIsMobile, CARD_LIST_MAX } from '../../../lib/responsive';
import { MList, MCard, MHead, MRow, MActions } from '../../../components/MobileCard';
import { usePaged, Pager } from '../../../components/ListFilter';
import { useBulkSelect, BulkBar, BulkAllBox, BulkRowBox, runBulkDelete } from '../../../components/BulkDelete';
import { uiLocale } from '../../../lib/datetime';

interface Entry {
  id: string; customerName: string; phone: string | null; email: string | null;
  preferredDate: string | null; note: string | null; status: string;
  createdAt: string; notifiedAt: string | null; service: { name: string } | null;
}

const STATUS_COLORS: Record<string, string> = { WAITING: '#eab308', NOTIFIED: '#3b82f6', CONVERTED: '#22c55e', CANCELLED: 'var(--c94a3b8)' };

export default function WaitlistPage() {
  return <SalonShell><Inner /></SalonShell>;
}

function Inner() {
  const { token } = useAuth();
  const { lang } = useLang();
  const t = (k: string) => tr(k, lang);
  // Cards up to tablet width — an iPad gets every field, not a squeezed table.
  const cardList = useIsMobile(CARD_LIST_MAX);
  const [rows, setRows] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true); setError(null);
    try { setRows(await apiFetch<Entry[]>('/waitlist', { token })); }
    catch (e) { setError(e instanceof Error ? e.message : 'Failed to load'); }
    finally { setLoading(false); }
  }, [token]);
  useEffect(() => { load(); }, [load]);
  useLiveRefresh(load);
  useLiveTopics(['waitlist'], token, load);

  async function notify(e: Entry) {
    if (!e.phone && !e.email) { setError(t('wl.noContact')); return; }
    setMsg(null); setError(null);
    try { await apiFetch(`/waitlist/${e.id}/notify`, { method: 'POST', token }); setMsg(t('wl.notified').replace('{name}', e.customerName)); await load(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Failed'); }
  }
  async function setStatus(e: Entry, status: string) {
    try { await apiFetch(`/waitlist/${e.id}`, { method: 'PATCH', token, body: { status } }); await load(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Failed'); }
  }
  async function remove(e: Entry) {
    if (!confirm(t('wl.confirmRemove').replace('{name}', e.customerName))) return;
    try { await apiFetch(`/waitlist/${e.id}`, { method: 'DELETE', token }); await load(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Failed'); }
  }

  // rt727: tell the list by itself when a time is cancelled (the salon's own switch)
  const [auto, setAuto] = useState<boolean | null>(null);
  useEffect(() => { if (token) apiFetch<{ enabled: boolean }>('/waitlist/auto', { token }).then((r) => setAuto(r.enabled)).catch(() => setAuto(null)); }, [token]);
  async function flip(on: boolean) {
    setAuto(on);
    try { setAuto((await apiFetch<{ enabled: boolean }>('/waitlist/auto', { method: 'PATCH', token, body: { enabled: on } })).enabled); }
    catch (err) { setAuto(!on); setError(err instanceof Error ? err.message : 'Failed'); }
  }

  const pg = usePaged(rows, 20);
  const bulk = useBulkSelect(pg.paged.map((r) => r.id));

  return (
    <section>
      <h1 style={{ fontSize: 24, margin: '0 0 4px' }}>{t('wl.title')}</h1>
      <p style={{ color: 'var(--c94a3b8)', margin: '0 0 16px', fontSize: 14 }}>{t('wl.subA')}<strong>{t('wl.notifyWord')}</strong>{t('wl.subB')}</p>

      {auto !== null && (
        <label style={{ display: 'flex', gap: 10, alignItems: 'center', minHeight: 44, marginBottom: 14, fontSize: 14, lineHeight: 1.5, cursor: 'pointer' }}>
          <input type="checkbox" checked={auto} onChange={(e) => void flip(e.target.checked)} style={{ width: 18, height: 18, flex: 'none' }} />
          <span>{lang === 'vi' ? 'Tự báo khi có khách hủy lịch. Mỗi giờ trống báo tối đa ba khách đang chờ.' : 'Tell waiting clients automatically when a booking is cancelled. Up to three hear about each freed time.'}</span>
        </label>
      )}
      {error && <div style={ui.banner}>{error}</div>}
      {msg && <div style={{ background: 'var(--c064e3b)', color: 'var(--ca7f3d0)', padding: '10px 14px', borderRadius: 8, fontSize: 14, marginBottom: 14 }}>{msg}</div>}

      {loading && rows.length === 0 ? <p style={{ color: 'var(--c94a3b8)' }}>{t('wl.loading')}</p> : cardList ? (
        <>
          <MList>
            {rows.length === 0 && <p style={{ color: 'var(--c64748b)', fontSize: 13 }}>{t('wl.empty')}</p>}
            {pg.paged.map((e) => (
              <MCard key={e.id}>
                <MHead right={<span style={{ color: STATUS_COLORS[e.status] ?? 'var(--c94a3b8)', border: `1px solid ${STATUS_COLORS[e.status] ?? 'var(--c94a3b8)'}`, borderRadius: 999, padding: '2px 10px', fontSize: 12, fontWeight: 600 }}>{e.status}</span>}>
                  {e.customerName}
                </MHead>
                {e.note && <div style={{ color: 'var(--c64748b)', fontSize: 12 }}>{e.note}</div>}
                <MRow label={t('wl.colContact')}>{e.phone || e.email || '—'}</MRow>
                <MRow label={t('wl.colService')}>{e.service?.name || t('wl.any')}</MRow>
                <MRow label={t('wl.colWants')}>{e.preferredDate || t('wl.anyDay')}</MRow>
                <MRow label={t('wl.colAdded')}>{fmtInTz(e.createdAt, { dateStyle: 'short' })}</MRow>
                <MActions>
                  <button onClick={() => notify(e)} style={mini('#22c55e')}>{t('wl.notify')}</button>
                  {e.status !== 'CONVERTED' && <button onClick={() => setStatus(e, 'CONVERTED')} style={mini('#6366f1')}>{t('wl.booked')}</button>}
                  <button onClick={() => remove(e)} style={mini('#ef4444')}>{t('wl.remove')}</button>
                </MActions>
              </MCard>
            ))}
          </MList>
          <Pager paged={pg} />
        </>
      ) : (
        <div>
          <BulkBar count={bulk.count} ids={bulk.sel} onClear={bulk.clear} onDelete={(ids) => runBulkDelete(ids, (id) => apiFetch(`/waitlist/${id}`, { method: 'DELETE', token }), load)} />
          <div style={{ border: '1px solid var(--c334155)', borderRadius: 12, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
            <thead><tr style={{ background: 'var(--c1e293b)' }}>
              <th style={{ ...ui.th, width: 34 }}><BulkAllBox on={bulk.allOn} onChange={bulk.toggleAll} /></th>
              <th style={ui.th}>{t('wl.colAdded')}</th><th style={ui.th}>{t('wl.colCustomer')}</th><th style={ui.th}>{t('wl.colContact')}</th>
              <th style={ui.th}>{t('wl.colService')}</th><th style={ui.th}>{t('wl.colWants')}</th><th style={ui.th}>{t('wl.colStatus')}</th><th style={ui.th}>{t('wl.colActions')}</th>
            </tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td style={ui.td} colSpan={8}>{t('wl.empty')}</td></tr>}
              {pg.paged.map((e) => (
                <tr key={e.id} style={{ borderTop: '1px solid var(--c334155)', background: bulk.has(e.id) ? 'var(--c1e1b4b)' : undefined }}>
                  <td style={{ ...ui.td, width: 34 }}><BulkRowBox on={bulk.has(e.id)} onChange={() => bulk.toggle(e.id)} /></td>
                  <td style={{ ...ui.td, color: 'var(--c94a3b8)', whiteSpace: 'nowrap' }}>{fmtInTz(e.createdAt, { dateStyle: 'short' })}</td>
                  <td style={ui.td}>{e.customerName}{e.note ? <div style={{ color: 'var(--c64748b)', fontSize: 12 }}>{e.note}</div> : null}</td>
                  <td style={{ ...ui.td, color: 'var(--ccbd5e1)' }}>{e.phone || e.email || '—'}</td>
                  <td style={{ ...ui.td, color: 'var(--ccbd5e1)' }}>{e.service?.name || t('wl.any')}</td>
                  <td style={{ ...ui.td, color: 'var(--ccbd5e1)' }}>{e.preferredDate || t('wl.anyDay')}</td>
                  <td style={ui.td}><span style={{ color: STATUS_COLORS[e.status] ?? 'var(--c94a3b8)', border: `1px solid ${STATUS_COLORS[e.status] ?? 'var(--c94a3b8)'}`, borderRadius: 999, padding: '2px 10px', fontSize: 12, fontWeight: 600 }}>{e.status}</span></td>
                  <td style={ui.td}>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button onClick={() => notify(e)} style={mini('#22c55e')} title={t('wl.notifyTitle')}>{t('wl.notify')}</button>
                      {e.status !== 'CONVERTED' && <button onClick={() => setStatus(e, 'CONVERTED')} style={mini('#6366f1')} title={t('wl.bookedTitle')}>{t('wl.booked')}</button>}
                      <button onClick={() => remove(e)} style={mini('#ef4444')}>{t('wl.remove')}</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ padding: '0 14px 12px' }}><Pager paged={pg} /></div>
          </div>
        </div>
      )}
    </section>
  );
}

function mini(color: string): React.CSSProperties {
  return { padding: '5px 11px', borderRadius: 8, border: `1px solid ${color}`, background: 'transparent', color, fontSize: 12, fontWeight: 600, cursor: 'pointer' };
}
