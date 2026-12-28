'use client';

import { useState } from 'react';
import { bookLang } from '../lib/i18n-book';

/**
 * rt732 — what a restaurant, a clinic or an office offers today, on its booking page. The words are the ones its owner
 * agreed to; the staff keep them in person, so there is nothing to press. Empty until the team switched a line on.
 */
export function HouseCard({ list }: { list?: { title: string; sub: string }[] | null }) {
  const vi = bookLang() === 'vi'; const [all, setAll] = useState(false); const T = (v: string, e: string) => (vi ? v : e);
  if (!list?.length) return null;
  const more = list.length - 2;
  return (
    <section aria-label={T('Đang áp dụng', 'Good to know')} style={{ background: '#fff', border: '1px solid #dbe3ee', borderRadius: 14, padding: '14px 16px', margin: '0 0 14px', display: 'grid', gap: 10, textAlign: 'left' }}>
      <b style={{ fontSize: 16, fontWeight: 600, color: '#0f2a52', lineHeight: 1.35 }}>{T('Đang áp dụng', 'Good to know')}</b>
      {(all ? list : list.slice(0, 2)).map((l, i) => <div key={l.title} style={{ borderTop: i ? '1px solid #eef1f6' : 0, paddingTop: i ? 10 : 0 }}><b style={{ display: 'block', fontSize: 15, fontWeight: 600, color: '#0f2a52', lineHeight: 1.35 }}>{l.title}</b>{l.sub && <span style={{ fontSize: 14, color: '#64748b', lineHeight: 1.45 }}>{l.sub}</span>}</div>)}
      {more > 0 && <button type="button" aria-expanded={all} onClick={() => setAll(!all)} style={{ justifySelf: 'start', font: 'inherit', fontSize: 14, fontWeight: 600, minHeight: 44, padding: 0, border: 0, background: 'none', color: '#0f2a52', textDecoration: 'underline', textUnderlineOffset: 3, cursor: 'pointer' }}>{all ? T('Thu gọn', 'Show less') : T(`Xem thêm ${more} mục`, `${more} more`)}</button>}
    </section>
  );
}
