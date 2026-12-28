'use client';

/**
 * rt712 — the programs' line inside "Gửi link cho khách xem": what the client
 * sees now, and the way to the page where it is prepared. The old table's
 * editor stays only for a trade with no set of its own, or while a client is
 * still looking at the old table.
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { apiFetch } from '../../lib/api';
import { ClientProgramsSettings } from '../ClientProgramsSettings';

const SAYS: Record<string, string> = { draft: 'Khách chưa thấy.', sent: 'Khách đang xem, chưa chốt.', ask: 'Khách muốn điều chỉnh.', setup: 'Khách đã chốt, đang chuẩn bị.', running: 'Đang triển khai.' };

export function PlaysLinkRow({ token, vi }: { token: string | null; vi: boolean }) {
  const [p, setP] = useState<{ group: string | null; stage?: string; link?: string; linkWhy?: string | null } | null>(null);
  const [old, setOld] = useState(false);
  useEffect(() => {
    if (!token) return;
    apiFetch<{ group: string | null; stage?: string; link?: string; linkWhy?: string | null }>('/content/programs', { token, quiet: true }).then(setP).catch(() => setP(null));
    apiFetch<{ config: { enabled: boolean } }>('/content/client-programs', { token, quiet: true }).then((r) => setOld(r.config.enabled)).catch(() => undefined);
  }, [token]);
  if (!p) return null;
  if (!p.group) return <ClientProgramsSettings token={token} vi={vi} />;
  return (
    <>
      <div style={{ borderTop: '1px solid var(--c1f2937)', paddingTop: 10, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ marginRight: 'auto', minWidth: 0 }}>
          <b style={{ display: 'block', fontSize: 14, color: 'var(--ce2e8f0)' }}>Chương trình kéo khách</b>
          <span style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{p.link === 'auto' ? 'Khách đang xem, giá lấy từ menu. Cần kiểm tra giá.' : p.stage === 'draft' && old ? `Khách đang thấy bảng cũ. ${p.linkWhy ?? ''}` : SAYS[p.stage ?? 'draft']}</span>
        </div>
        <Link href="/salon/marketing/programs" style={{ fontSize: 14, fontWeight: 700, color: 'var(--ink-link)', minHeight: 40, display: 'inline-flex', alignItems: 'center' }}>Mở trang soạn</Link>
      </div>
      {p.stage === 'draft' && old && p.link !== 'auto' && <ClientProgramsSettings token={token} vi={vi} />}
    </>
  );
}
