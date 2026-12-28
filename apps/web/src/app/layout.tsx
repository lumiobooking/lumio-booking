import type { ReactNode } from 'react';
import { Be_Vietnam_Pro, Source_Serif_4 } from 'next/font/google';
import './globals.css';
import { AuthProvider } from '../lib/auth';
import { ThemeSync } from '../components/ThemeToggle';
import { LangProvider } from '../lib/i18n';
import { PwaRegister } from '../components/PwaRegister';
import { themeCss } from '../lib/theme';
import { THEME_BOOT_SCRIPT } from '../lib/theme-boot';
import { TZ_FIX_SCRIPT, installTzFix } from '../lib/tz-fix';

// rt428: the server renders Alberta times with the same rule the browser gets below.
installTzFix();
import { FeedbackToasts } from '../components/FeedbackToasts';
import { NavProgress } from '../components/NavProgress';
import { NativeBridge } from '../components/NativeBridge';
import { ChatHeartbeat } from '../components/ChatHeartbeat';
import { NoAutofill } from '../components/NoAutofill';
import { HeicInputs } from '../components/HeicInputs';

/**
 * THE TYPEFACE.
 *
 * The app ran on `system-ui`, which is not one typeface but three: Segoe UI on
 * Windows, SF Pro on an iPhone, Roboto on Android. Three shops looking at the
 * same screen saw three different screens, and the one that suffered most was
 * Vietnamese — Segoe UI sets the stacked marks (ẫ, ợ, ễ) high and loose, so a
 * list of customer names looked ragged for no reason anybody could name.
 *
 * Be Vietnam Pro was drawn for Vietnamese: the marks sit tight to the letter
 * and the tone marks are spaced for it. next/font downloads it at BUILD time
 * and serves it from our own domain, so there is no request to Google from a
 * customer's browser and no flash of a different face on load.
 */
const appFont = Be_Vietnam_Pro({
  subsets: ['latin', 'vietnamese'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
  variable: '--font-app',
  // Metric-matched fallback: if the font is still arriving, the substitute is
  // scaled to occupy the same space, so nothing on the page shifts when it
  // lands. Without this a whole inbox jumps once per cold load.
  adjustFontFallback: true,
});

/**
 * rt485: the serif of the client document (titles and figures only). It has the
 * Vietnamese marks; it is not preloaded, so pages that never show the document
 * do not pay for it.
 */
const docFont = Source_Serif_4({
  subsets: ['latin', 'vietnamese'],
  weight: ['400', '600', '700'],
  style: ['normal', 'italic'],
  display: 'swap',
  variable: '--font-doc',
  preload: false,
});

export const metadata = {
  title: 'Lumio Booking',
  description: 'Online booking, calendar, checkout and appointment reminders for nail and beauty salons in the United States and Canada. By Lumio Agency LLC.',
  manifest: '/manifest.webmanifest',
  // rt678: <meta name="google" content="notranslate"> — see the note on <html> below
  other: { google: 'notranslate' },
  appleWebApp: {
    capable: true,
    title: 'Lumio',
    // 'default' = iOS draws its own opaque status bar and the app starts
    // BELOW it. 'black-translucent' laid the page under the clock and notch,
    // and nothing on the ~100 screens pads for that, so an installed app's
    // header sat behind the status bar.
    statusBarStyle: 'default' as const,
  },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: '48x48' },
      { url: '/icons/favicon-16.png', sizes: '16x16', type: 'image/png' },
      { url: '/icons/favicon-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    shortcut: '/favicon.ico',
    apple: '/icons/apple-touch-icon.png',
  },
};

// Critical for mobile: scale to device width + app theme color.
export const viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  // Lets env(safe-area-inset-*) report the iPhone home indicator and the
  // landscape notch, so the bottom tab bar and page edges can pad for them
  // (MobileTabBar, SalonShell, StaffShell and globals.css already do).
  viewportFit: 'cover' as const,
  // The brand blue of the mark, so the phone's status bar and the install
  // splash match the icon on the home screen.
  themeColor: '#0a80f5',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // rt678 — NO AUTOMATIC TRANSLATION. The app writes its own Vietnamese and English; the page says lang="en-US", so
    // Chrome on a Vietnamese computer offered to translate it — and a shop that pressed "always translate" got a page
    // whose text nodes the browser had replaced. React then removes a node that is no longer where it put it and the
    // screen dies with "removeChild … not a child of this node" (a till at a shop, 25/12/2026, again and again).
    // translate="no" + the notranslate class + the google meta below are the three switches browsers read.
    <html lang="en-US" translate="no" className={`notranslate ${appFont.variable} ${docFont.variable}`}>
      <head>
        {/* The two palettes. Dark sits on :root with the ORIGINAL hex values,
            so a browser that never runs the boot script renders exactly what
            shipped before this feature existed. */}
        <style dangerouslySetInnerHTML={{ __html: themeCss() }} />
        {/* Runs before paint. Reading localStorage after hydration would show
            a dark flash to every light-mode user on every single page load —
            the kind of flicker people describe as "the app feels broken". */}
        <script dangerouslySetInnerHTML={{ __html: TZ_FIX_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body
        style={{
          margin: 0,
          fontFamily:
            'var(--font-app), system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif',
          background: 'var(--c0f172a)',
          color: 'var(--ce2e8f0)',
        }}
      >
        <AuthProvider><LangProvider>{children}<PwaRegister /><NativeBridge /><ChatHeartbeat /><ThemeSync /><NoAutofill /></LangProvider></AuthProvider>
        <NavProgress />
        <FeedbackToasts />
        <HeicInputs />
      </body>
    </html>
  );
}
