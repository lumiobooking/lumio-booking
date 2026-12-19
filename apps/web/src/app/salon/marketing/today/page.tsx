'use client';

/** rt530 — "Hôm nay": every job due today for this salon. See components/office/TodayBoard. */
import { SalonShell } from '../../../../components/SalonShell';
import { TodayBoard } from '../../../../components/office/TodayBoard';

export default function MarketingTodayPage() {
  return <SalonShell><TodayBoard /></SalonShell>;
}
