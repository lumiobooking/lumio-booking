/**
 * rt462 — the salon's own icon on the client's home screen. What the phone
 * needs to install the account page as an app: a name, an icon and where it
 * opens. Read from the public salon details (cached an hour).
 */
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8005/api';

export type SalonApp = { name: string; slug: string; accent: string; logoUrl: string | null };

export async function salonApp(slug: string): Promise<SalonApp | null> {
  try {
    const r = await fetch(`${API_URL}/public/salons/${encodeURIComponent(slug)}/seo`, { next: { revalidate: 3600 } });
    if (!r.ok) return null;
    const s = (await r.json()) as { name: string; slug: string; accentColor?: string; logoUrl?: string | null };
    const accent = /^#[0-9a-f]{6}$/i.test(s.accentColor ?? '') ? s.accentColor! : '#6366f1';
    return { name: s.name, slug: s.slug, accent, logoUrl: s.logoUrl && /^https:\/\//.test(s.logoUrl) ? s.logoUrl : null };
  } catch {
    return null;
  }
}

/** The name under the icon: short enough not to be cut ("Vy Vy Nails & Spa" → "Vy Vy Nails"). */
export function shortName(name: string): string {
  const n = name.replace(/\s*(&|and|\+)\s*(spa|beauty|lounge|bar)\b.*$/i, '').trim();
  if (n.length <= 14) return n;
  const words = n.split(/\s+/);
  let out = '';
  for (const w of words) { if ((out + ' ' + w).trim().length > 14) break; out = (out + ' ' + w).trim(); }
  return out || n.slice(0, 14);
}

/** Two letters for an icon without a logo. */
export function initials(name: string): string {
  const w = name.replace(/[^\p{L}\p{N}\s]/gu, '').split(/\s+/).filter(Boolean);
  return ((w[0]?.[0] ?? '') + (w[1]?.[0] ?? '')).toUpperCase() || 'L';
}
