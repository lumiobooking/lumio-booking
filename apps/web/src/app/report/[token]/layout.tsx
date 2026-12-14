import type { Metadata } from 'next';

/** A private link: never in search results. */
export const metadata: Metadata = { title: 'Báo cáo & Lộ trình', robots: { index: false, follow: false } };
export default function Layout({ children }: { children: React.ReactNode }) { return children; }
