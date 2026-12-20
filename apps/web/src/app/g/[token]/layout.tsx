import type { Metadata } from 'next';

/** rt532 — a gift page is private to whoever holds the link: never indexed. */
export const metadata: Metadata = {
  title: 'A gift for you',
  robots: { index: false, follow: false },
};

export default function GiftLayout({ children }: { children: React.ReactNode }) { return children; }
