import type { Metadata, Viewport } from 'next';

// rt482 — the page behind the counter QR: a technician sends a photo of the
// work just finished. Phone-first, no account, nothing to install.
export const metadata: Metadata = { title: 'Gửi ảnh cho tiệm', robots: { index: false, follow: false } };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#f5f7fa' };

export default function PhotoDropLayout({ children }: { children: React.ReactNode }) { return children; }
