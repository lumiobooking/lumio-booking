'use client';

/** rt440: "Báo cáo & Lộ trình" is now section 04 of the one Báo cáo tăng trưởng. Old links land there. */
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function ReportPage() { const r = useRouter(); useEffect(() => { r.replace('/salon/office/growth#tim-thay'); }, [r]); return null; }
