'use client';

/**
 * rt430 / rt450 — Báo cáo tăng trưởng of this salon: see components/office/GrowthBook.
 * Below it, the specialist's working sheet (log, keywords, Search Console settings)
 * where the report's sections 07–11 are kept up to date.
 */
import { SalonShell } from '../../../../components/SalonShell';
import { GrowthBook } from '../../../../components/office/GrowthBook';
import { SeoReport } from '../../../../components/office/SeoReport';

export default function GrowthPage() {
  return (
    <SalonShell>
      <div style={{ maxWidth: 1100, display: 'grid', gap: 28 }}>
        <GrowthBook />
        <details style={{ borderTop: '1px solid #e1e5eb', paddingTop: 16 }}>
          <summary style={{ cursor: 'pointer', fontSize: 15, fontWeight: 600 }}>Bảng làm việc của chuyên viên: nhật ký, từ khoá, bài viết, nối Google</summary>
          <div style={{ marginTop: 14 }}><SeoReport bare /></div>
        </details>
      </div>
    </SalonShell>
  );
}
