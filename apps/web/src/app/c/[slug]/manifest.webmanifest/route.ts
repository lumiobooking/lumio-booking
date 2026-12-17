import { salonApp, shortName } from '../salon-app';

/**
 * rt462 — the home-screen app of one salon's client account. Each salon its
 * own app (its own id, name and icon), so two salons on one phone never mix.
 * `h` is the one-time sign-in the icon opens with the first time.
 */
export async function GET(req: Request, { params }: { params: { slug: string } }) {
  const s = await salonApp(params.slug);
  if (!s) return new Response('Not found', { status: 404 });
  const h = new URL(req.url).searchParams.get('h');
  const safeH = h && /^[A-Za-z0-9_\-.]{20,600}$/.test(h) ? h : null;
  const base = `/c/${encodeURIComponent(s.slug)}`;
  const body = {
    id: base,
    name: s.name,
    short_name: shortName(s.name),
    start_url: `${base}?app=1${safeH ? `&h=${encodeURIComponent(safeH)}` : ''}`,
    scope: '/',
    display: 'standalone',
    background_color: '#f4f6fa',
    theme_color: s.accent,
    icons: [
      { src: `${base}/icon?s=192`, sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: `${base}/icon?s=512`, sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: `${base}/icon?s=512&m=1`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
  return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': safeH ? 'no-store' : 'public, max-age=3600' } });
}
