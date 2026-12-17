import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { FixedPalette } from '../../../components/FixedPalette';
import { salonApp, shortName } from './salon-app';

/**
 * rt432 — the salon client's own account page (same fixed light design as /appt). It is drawn in
 * its own fixed light design, so it must not follow the light/dark switch of
 * whoever last used this browser (the theme variables flip in light mode and
 * would turn its pale greys dark).
 *
 * rt462 — it is also the salon's app on the client's home screen: the
 * manifest, the icon and the name under it.
 */
export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const s = await salonApp(params.slug);
  const base = `/c/${encodeURIComponent(params.slug)}`;
  return {
    title: s ? s.name : 'My account',
    manifest: `${base}/manifest.webmanifest`,
    icons: { apple: [{ url: `${base}/icon?s=180`, sizes: '180x180' }] },
    appleWebApp: { capable: true, title: s ? shortName(s.name) : 'Book', statusBarStyle: 'default' },
    robots: { index: false, follow: false },
  };
}

export async function generateViewport({ params }: { params: { slug: string } }): Promise<Viewport> {
  const s = await salonApp(params.slug);
  return { themeColor: s?.accent ?? '#6366f1' };
}

export default function CustomerPageLayout({ children }: { children: ReactNode }) {
  return <><FixedPalette />{children}</>;
}
