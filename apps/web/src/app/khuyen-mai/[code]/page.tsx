'use client';

/**
 * rt711 — /khuyen-mai/<code>, sent to the shop's owner. They read Vietnamese wherever the shop is; what their customers
 * will read is shown as it is. One question, one green button; nothing runs until it is pressed.
 */
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { OwnerPromo, type OwnerPromoView } from '../../../components/OwnerPromo';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8005/api';

export default function PromoLinkPage() {
  const { code } = useParams<{ code: string }>();
  const [view, setView] = useState<OwnerPromoView | null>(null);
  const [gone, setGone] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState('');

  async function call(path: string, body?: unknown): Promise<OwnerPromoView> {
    const r = await fetch(`${API_URL}/public/promo/${encodeURIComponent(code)}${path}`, body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(typeof j?.message === 'string' ? j.message : 'Chưa làm được, thử lại sau ít phút.');
    return j as OwnerPromoView;
  }
  useEffect(() => {
    if (!code) return;
    call('').then(setView).catch((e) => setGone(e instanceof Error ? e.message : 'Link không còn hiệu lực.'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);
  const act = async (what: string, path: string, body: unknown) => { setBusy(what); setErr(''); try { setView(await call(path, body)); } catch (e) { setErr(e instanceof Error ? e.message : 'Chưa làm được, thử lại.'); } finally { setBusy(''); } };

  return <OwnerPromo view={view} gone={gone} err={err} busy={busy} onAgree={() => void act('agree', '/agree', {})} onChange={(note) => void act('change', '/change', { note })} />;
}
