'use client';

/** /seo-report/{token}: the report link's first address (rt416), still served so a link already sent keeps working (the link the salon or its agency sends out). */
import { useParams } from 'next/navigation';
import { SeoReport } from '../../../components/office/SeoReport';

export default function PublicSeoReportPage() {
  const params = useParams();
  const token = String((params as { token?: string })?.token ?? '');
  return <div style={{ minHeight: '100vh', background: '#eef2f8', padding: '16px max(12px, env(safe-area-inset-right, 0px)) 32px max(12px, env(safe-area-inset-left, 0px))' }}><div style={{ maxWidth: 1180, margin: '0 auto' }}><SeoReport publicToken={token} /></div></div>;
}
