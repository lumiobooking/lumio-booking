// Server component layout for the public booking page. Adds crawler- & AI-visible
// SEO: server-rendered <title>/description/Open Graph (generateMetadata) plus
// schema.org JSON-LD structured data (NailSalon, HairSalon, DaySpa, Restaurant…
// by the shop's trade — lib/booking-seo.ts). This is what lets a salon or restaurant show up in
// Google rich results and in AI assistants (ChatGPT/Gemini) — something the
// generic booking competitors don't do.
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { adsInlineSnippet } from '../../../lib/ads-tag';
import { staticMenuHtml, type SeoPolicy } from '../../../lib/static-menu';
import { seoText } from '../../../lib/booking-seo';
import { FixedPalette } from '../../../components/FixedPalette';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8005/api';
/** Just the scheme + host of the API, for the preconnect hint. */
function apiOrigin(): string {
  try { return new URL(API_URL).origin; } catch { return API_URL; }
}
const WEB_URL = (process.env.NEXT_PUBLIC_WEB_URL ?? 'https://lumiobooking.com').replace(/\/$/, '');

interface Seo {
  name: string;
  slug: string;
  businessType?: string;
  /** The trade the link preview names (api public/seo-trade.ts; older API builds do not send it). */
  trade?: string | null;
  timezone: string;
  contactPhone: string | null;
  contactEmail: string | null;
  address: string | null;
  website: string | null;
  accentColor: string;
  logoUrl: string | null;
  currency: string;
  priceFromCents: number | null;
  hours: { day: number; closed: boolean; open: string; close: string; intervals?: { open: string; close: string }[] }[];
  rating: { value: number; count: number } | null;
  analytics?: { ga4Id?: string; gtmId?: string; mode?: string; adsId?: string } | null;
  /** The bookable menu, for the server-rendered first paint (see staticMenuHtml). */
  menu?: { id: string; name: string; priceCents: number; priceFrom: boolean; durationMinutes: number; category: string | null }[];
  /** The salon's cancellation rule (older API builds do not send it). */
  policy?: SeoPolicy | null;
  /** rt412: the salon's own live questions and answers, and its profiles on other sites (older API builds send neither). */
  faqs?: { q: string; a: string }[];
  sameAs?: string[];
}

async function getSeo(slug: string): Promise<Seo | null> {
  try {
    const res = await fetch(`${API_URL}/public/salons/${encodeURIComponent(slug)}/seo`, { next: { revalidate: 3600 } });
    if (!res.ok) return null;
    return (await res.json()) as Seo;
  } catch {
    return null;
  }
}

/** Prices in the page's SEO description. Runs on the server, so the locale
 *  stays fixed; what must not stay fixed is the divide — the đồng has no
 *  sub-unit, so 250000 is 250,000₫ and dividing would advertise a hundredth of
 *  the price in search results. */
function money(minorUnits: number, currency: string): string {
  const code = currency || 'USD';
  try {
    const nf = new Intl.NumberFormat('en-US', { style: 'currency', currency: code, maximumFractionDigits: 0 });
    const zeroDecimal = new Intl.NumberFormat('en-US', { style: 'currency', currency: code })
      .resolvedOptions().maximumFractionDigits === 0;
    return nf.format(zeroDecimal ? minorUnits : minorUnits / 100);
  } catch {
    return `$${Math.round(minorUnits / 100)}`;
  }
}

function buildDescription(s: Seo): string {
  // The words follow the shop's trade (lib/booking-seo.ts) — a hair salon's
  // link no longer previews as "Book your nail appointment".
  const t = seoText(s);
  const parts: string[] = [t.lead];
  if (s.address) parts.push(`${t.vi ? 'Địa chỉ' : 'Located in'} ${s.address}`);
  if (s.priceFromCents && !t.table) parts.push(`${t.vi ? 'Dịch vụ từ' : 'Services from'} ${money(s.priceFromCents, s.currency)}`);
  parts.push(t.how);
  return parts.join('. ').replace(/\.\./g, '.').slice(0, 300);
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function buildJsonLd(s: Seo): Record<string, unknown> {
  const url = `${WEB_URL}/${s.slug}`;
  const isRestaurant = s.businessType === 'RESTAURANT';
  const words = seoText(s);
  const openingHoursSpecification = (s.hours ?? [])
    .filter((h) => !h.closed)
    .flatMap((h) => {
      const ivs = h.intervals && h.intervals.length ? h.intervals : [{ open: h.open, close: h.close }];
      return ivs.map((iv) => ({ '@type': 'OpeningHoursSpecification', dayOfWeek: DAY_NAMES[h.day], opens: iv.open, closes: iv.close }));
    });
  return {
    '@context': 'https://schema.org',
    '@type': words.schema,
    name: s.name,
    url,
    ...(s.contactPhone ? { telephone: s.contactPhone } : {}),
    ...(s.contactEmail ? { email: s.contactEmail } : {}),
    ...(sameAsOf(s).length ? { sameAs: sameAsOf(s) } : {}),
    ...(s.address ? { address: { '@type': 'PostalAddress', streetAddress: s.address } } : {}),
    ...(s.logoUrl && s.logoUrl.startsWith('http') ? { image: s.logoUrl, logo: s.logoUrl } : {}),
    priceRange: s.priceFromCents ? `${money(s.priceFromCents, s.currency)}+` : '$$',
    ...(isRestaurant ? { acceptsReservations: true } : {}),
    ...(openingHoursSpecification.length ? { openingHoursSpecification } : {}),
    potentialAction: { '@type': 'ReserveAction', name: isRestaurant ? 'Reserve a table' : 'Book an appointment', target: url },
    ...((s.menu ?? []).length && !isRestaurant ? {
      hasOfferCatalog: {
        '@type': 'OfferCatalog', name: 'Services',
        itemListElement: (s.menu ?? []).slice(0, 40).map((m) => ({
          '@type': 'Offer', itemOffered: { '@type': 'Service', name: m.name }, price: money(m.priceCents, s.currency).replace(/[^0-9.,]/g, ''), priceCurrency: s.currency || 'USD',
        })),
      },
    } : {}),
    ...(s.rating ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: s.rating.value, reviewCount: s.rating.count } } : {}),
  };
}

/** The salon's website and its profiles elsewhere: only well-formed https links, no duplicates. */
function sameAsOf(s: Seo): string[] {
  const all = [s.website, ...(Array.isArray(s.sameAs) ? s.sameAs : [])].filter((u): u is string => typeof u === 'string' && /^https:\/\/[^\s<>"]+$/.test(u));
  return [...new Set(all)].slice(0, 10);
}

/** rt412: questions and answers as schema.org FAQPage — the same sentences shown on the page below. */
function faqsOf(s: Seo | null): { q: string; a: string }[] {
  return (Array.isArray(s?.faqs) ? s!.faqs! : []).filter((f) => f && typeof f.q === 'string' && typeof f.a === 'string' && f.q.trim() && f.a.trim()).slice(0, 14);
}
function buildFaqLd(faqs: { q: string; a: string }[]): Record<string, unknown> {
  return { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) };
}

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const s = await getSeo(params.slug);
  if (!s) return { title: 'Book online' };
  const title = seoText(s).title;
  const description = buildDescription(s);
  const url = `${WEB_URL}/${s.slug}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, type: 'website', siteName: s.name, ...(s.logoUrl && s.logoUrl.startsWith('http') ? { images: [{ url: s.logoUrl }] } : {}) },
    twitter: { card: 'summary', title, description },
    robots: { index: true, follow: true },
  };
}

/**
 * THE PAGE A CRAWLER SEES.
 *
 * The booking page is a client app: until its script runs, the HTML held only
 * the <head>. Google's business-link check and the Actions Center review open
 * the link with a crawler and judge what is in the HTML — an empty page is "a
 * link where the customer cannot complete the action", and the "Book online"
 * button never shows. So the salon's menu is rendered here, on the server, as
 * plain HTML: name, address, hours, every bookable service with length and
 * price, and a button into the form — inside <noscript>, so a visitor whose
 * browser runs the app never sees it (no flash of a second page), while a
 * crawler without JavaScript reads the full menu. Same facts for everyone —
 * nothing is served to crawlers only.
 */
export default async function BookSlugLayout({ children, params }: { children: ReactNode; params: { slug: string } }) {
  const s = await getSeo(params.slug);
  const jsonLd = s ? buildJsonLd(s) : null;
  const faqs = faqsOf(s);
  // Validate the shape before it ever reaches the page — belt & suspenders XSS guard.
  const ga4IdRaw = /^G-[A-Z0-9]{4,20}$/i.test(s?.analytics?.ga4Id ?? '') ? s!.analytics!.ga4Id! : '';
  const gtmIdRaw = /^GTM-[A-Z0-9]{4,12}$/i.test(s?.analytics?.gtmId ?? '') ? s!.analytics!.gtmId! : '';
  // Exactly ONE tracking method per salon. Explicit mode wins; the legacy
  // '' (auto) prefers GTM when present — a GTM container usually already
  // includes the Google Tag, so loading GA4 alongside would double-count.
  const mode = s?.analytics?.mode ?? '';
  const effective = mode === 'none' ? 'none'
    : mode === 'ga4' ? (ga4IdRaw ? 'ga4' : 'none')
    : mode === 'gtm' ? (gtmIdRaw ? 'gtm' : 'none')
    : gtmIdRaw ? 'gtm' : ga4IdRaw ? 'ga4' : 'none';
  const ga4Id = effective === 'ga4' ? ga4IdRaw : '';
  const gtmId = effective === 'gtm' ? gtmIdRaw : '';
  // The salon's Google Ads tag, in the HTML (see adsInlineSnippet). '' unless
  // the stored id is well-formed — nothing else can reach the page.
  const adsSnippet = adsInlineSnippet(s?.analytics?.adsId ?? '');
  return (
    <>
      {/* rt249: the booking page has its own fixed light design — never the device's light/dark switch. */}
      <FixedPalette />
      {/* The booking page is the only thing a customer ever sees of the salon —
          it gets a real typeface, not the OS default. Plus Jakarta Sans is
          geometric, friendly and (unlike Poppins) ships a Vietnamese subset, so
          salon names with dấu render correctly. */}
      {/* The API is on another origin: open its connection while the HTML
          is still parsing, so the first data request does not pay DNS + TLS
          on top of everything else. */}
      <link rel="preconnect" href={apiOrigin()} crossOrigin="anonymous" />
      <link rel="dns-prefetch" href={apiOrigin()} />
      {/* And start THE data request itself with the HTML. The page's own
          fetch of /bootstrap could only begin once its script had downloaded
          and run — a second or more after the HTML arrived, then another
          second for the request. Preloaded here, the answer is already in the
          browser when the script asks for it (same URL, same credentials
          mode, so the browser hands over the preloaded response). */}
      <link rel="preload" href={`${API_URL}/public/salons/${encodeURIComponent(params.slug)}/bootstrap`} as="fetch" crossOrigin="anonymous" />
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=Nunito:wght@600;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap"
      />
      {jsonLd && (
        // eslint-disable-next-line react/no-danger
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      )}
      {faqs.length > 0 && (
        // eslint-disable-next-line react/no-danger
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(buildFaqLd(faqs)).replace(/</g, '\\u003c') }} />
      )}
      {/* Per-salon web analytics. Only well-formed IDs are injected (validated here and
          server-side) so a stored value can never smuggle in script. Each salon loads
          only its OWN GA4 / GTM, so measurement never mixes between shops. */}
      {/* Analytics run ONLY when this page is the top window (direct/GBP/ads
          traffic). Inside an IFRAME (form embedded on the salon's website) we
          stay silent: the parent site's own GTM/GA4 measures the session, and
          the booking conversion reaches it via postMessage — one session, one
          source, zero double-counting. */}
      {/* The /gbp campaign stamp used to live here as an inline <script>. It was
          in the page — you could find it in the DOM — and it never once ran:
          this is a nested layout, so React INSERTS its markup rather than the
          browser parsing it, and an inserted <script> element does not execute.
          Every Google Maps booking arrived with no campaign and was filed as an
          untagged hosted link for months.

          It now lives in the booking page's own effect, which is guaranteed to
          run — and the booking's attribution no longer depends on it at all:
          see gbp-source.ts, where the PATH is the evidence. */}
      {/* Consent Mode v2 defaults are pushed BEFORE any Google tag loads (US/CA
          market default = granted; an EU salon needs a CMP that calls
          window.lumioConsentUpdate). The __lumioTag guard hard-reloads if a
          client-side navigation ever lands on a DIFFERENT salon's tag id, so
          one document can never mix two tenants' containers. */}
      {ga4Id && (
        // eslint-disable-next-line react/no-danger
        <script dangerouslySetInnerHTML={{ __html: `(function(){try{if(window.self!==window.top)return}catch(e){return}if(window.__lumioTag&&window.__lumioTag!=='${ga4Id}'){location.reload();return}window.__lumioTag='${ga4Id}';window.dataLayer=window.dataLayer||[];window.gtag=window.gtag||function(){dataLayer.push(arguments)};window.gtag('consent','default',{ad_storage:'granted',ad_user_data:'granted',ad_personalization:'granted',analytics_storage:'granted',wait_for_update:500});window.lumioConsentUpdate=function(c){window.gtag('consent','update',c)};var s=document.createElement('script');s.async=true;s.src='https://www.googletagmanager.com/gtag/js?id=${ga4Id}';document.head.appendChild(s);window.gtag('js',new Date());window.gtag('config','${ga4Id}');})();` }} />
      )}
      {gtmId && (
        // eslint-disable-next-line react/no-danger
        <script dangerouslySetInnerHTML={{ __html: `(function(){try{if(window.self!==window.top)return}catch(e){return}if(window.__lumioTag&&window.__lumioTag!=='${gtmId}'){location.reload();return}window.__lumioTag='${gtmId}';window.dataLayer=window.dataLayer||[];function g(){dataLayer.push(arguments)}g('consent','default',{ad_storage:'granted',ad_user_data:'granted',ad_personalization:'granted',analytics_storage:'granted',wait_for_update:500});window.lumioConsentUpdate=function(c){g('consent','update',c)};(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${gtmId}');})();` }} />
      )}
      {/* This salon's Google Ads tag — after the GA4/GTM snippet, so it reuses
          their gtag.js and consent. The page's effect still calls loadAdsTag
          and finds __lumioAds already set. */}
      {adsSnippet && (
        // eslint-disable-next-line react/no-danger
        <script dangerouslySetInnerHTML={{ __html: adsSnippet }} />
      )}
      {/* Inside <noscript>: a browser running the app never shows it (no flash,
          nothing to remove), a crawler that runs no JavaScript gets the whole
          menu; one that does run JavaScript sees the real page. Same facts
          either way. */}
      {s && staticMenuHtml(s, WEB_URL) && <noscript dangerouslySetInnerHTML={{ __html: staticMenuHtml(s, WEB_URL) }} />}
      {/* The booking page is light from the very first paint. The app's own
          background is dark (root layout), and it showed around and behind the
          page until the booking UI had drawn. Inside an iframe the page stays
          transparent (Shell adds .lumio-embed to <html>). */}
      <style dangerouslySetInnerHTML={{ __html: 'html:not(.lumio-embed),html:not(.lumio-embed) body{background:#eef2f8 !important}' }} />
      <div id="book">{children}</div>
      {/* rt412: the salon's own questions and answers, in the HTML the server sends — a customer reads them
          under the booking form, and a search engine or AI assistant reads the same sentences. Text only
          (React escapes it); shown only for a salon that switched this on and put answers live. */}
      {faqs.length > 0 && (
        <section id="salon-faq" aria-label="Questions and answers" style={{ maxWidth: 760, margin: '0 auto', padding: '8px max(16px, env(safe-area-inset-right, 0px)) 40px max(16px, env(safe-area-inset-left, 0px))', fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif", color: '#0f172a' }}>
          <h2 style={{ fontSize: 20, margin: '0 0 10px', fontWeight: 800 }}>Questions &amp; answers</h2>
          {faqs.map((f) => (
            <details key={f.q} style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 12, padding: '0 14px', marginBottom: 8 }}>
              <summary style={{ cursor: 'pointer', fontSize: 15, fontWeight: 700, padding: '13px 0', minHeight: 44 }}>{f.q}</summary>
              <p style={{ margin: '0 0 14px', fontSize: 15, lineHeight: 1.55, color: '#334155' }}>{f.a}</p>
            </details>
          ))}
        </section>
      )}
    </>
  );
}
