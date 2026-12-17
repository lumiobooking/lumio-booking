import { ImageResponse } from 'next/og';
import { initials, salonApp } from '../salon-app';

/**
 * rt462 — the salon's icon on the client's home screen: its logo on white, or
 * its initials on its own colour. Square PNG, the size the phone asks for.
 */
export async function GET(req: Request, { params }: { params: { slug: string } }) {
  const s = await salonApp(params.slug);
  const q = new URL(req.url).searchParams;
  const size = Math.min(512, Math.max(64, Number(q.get('s')) || 180));
  const pad = q.get('m') === '1' ? 0.2 : 0.1; // maskable icons keep a safe margin
  const accent = s?.accent ?? '#6366f1';
  const inner = Math.round(size * (1 - pad * 2));
  return new ImageResponse(
    s?.logoUrl ? (
      <div style={{ width: size, height: size, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#ffffff' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={s.logoUrl} width={inner} height={inner} style={{ objectFit: 'contain' }} alt="" />
      </div>
    ) : (
      <div style={{ width: size, height: size, display: 'flex', alignItems: 'center', justifyContent: 'center', background: accent, color: '#ffffff', fontSize: Math.round(inner * 0.46), fontWeight: 700, letterSpacing: -1 }}>
        {initials(s?.name ?? 'Lumio')}
      </div>
    ),
    { width: size, height: size, headers: { 'Cache-Control': 'public, max-age=86400' } },
  );
}
