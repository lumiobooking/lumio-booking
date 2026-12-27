import type { Metadata, Viewport } from 'next';

// rt711 — the page behind the owner's link: one promotion, one "Đồng ý". Phone-first, no account.
export const metadata: Metadata = { title: 'Khuyến mãi của tiệm', robots: { index: false, follow: false } };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#edf1f7' };

export default function PromoLinkLayout({ children }: { children: React.ReactNode }) { return children; }
