'use client';

/** rt430 — Sổ tăng trưởng of this salon: see components/office/GrowthBook. */
import { SalonShell } from '../../../../components/SalonShell';
import { GrowthBook } from '../../../../components/office/GrowthBook';

export default function GrowthPage() { return <SalonShell><div style={{ maxWidth: 1100 }}><GrowthBook /></div></SalonShell>; }
