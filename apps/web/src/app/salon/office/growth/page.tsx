'use client';

/** rt430 / rt440 — Báo cáo tăng trưởng of this salon (the Google report is its section 04): see components/office/GrowthBook. */
import { SalonShell } from '../../../../components/SalonShell';
import { GrowthBook } from '../../../../components/office/GrowthBook';
import { SeoReport } from '../../../../components/office/SeoReport';

export default function GrowthPage() { return <SalonShell><div style={{ maxWidth: 1100 }}><GrowthBook googleSlot={<SeoReport bare />} /></div></SalonShell>; }
