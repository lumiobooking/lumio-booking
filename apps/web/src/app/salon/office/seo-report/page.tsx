'use client';

/** The first address of the report (rt416). It lives at /salon/office/report now. */
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function OldReportPage() { const r = useRouter(); useEffect(() => { r.replace('/salon/office/report'); }, [r]); return null; }
