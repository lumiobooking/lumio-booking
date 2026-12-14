# Changelog — Lumio Booking plugin

## 1.8.1 (2026-12-14)
- NEW: long SEO articles. The post gets its category, and its SEO title,
  description and focus keyword are written for Rank Math or Yoast when the
  site runs one. Every picture in the article is copied into the media library
  (first one = featured image). Without an SEO plugin the post also carries
  BlogPosting structured data.

## 1.8.0 (2026-12-14)
- NEW: website articles. Add the salon's Lumio API key in Settings; articles the
  salon approved in Lumio are collected hourly (and at once when Lumio asks) and
  published as normal posts, with the salon's photo as the featured image, a
  meta description and question-and-answer structured data. The site asks Lumio
  with its own key; Lumio never logs in to WordPress.

## 1.7.4 (2026-10-22)
- FIX: the booking form's Share button works inside the embed — the iframe now
  grants `web-share` and `clipboard-write` (Permissions Policy). Call /
  Directions / Share also got fallbacks in the app itself.

## 1.7.3 (2026-07-23)
- SECURITY: conversion bridge now VALIDATES every message — origin must be the
  configured Lumio origin, schema_version must be 1, salon_slug must match this
  site's configured slug, transaction_id must be non-empty, and the sender must
  be an iframe this document owns pointing at the Lumio origin. Unverified
  messages are dropped silently. Idempotent per transaction_id.
- NEW: "Conversion delivery" setting (gtm | ga4 | none | auto). gtm always
  pushes booking_completed to the dataLayer (queued even before GTM loads);
  ga4 calls gtag purchase; auto keeps the legacy heuristic for old sites.
- NEW: first-party attribution store — first-touch + last-touch (utm_*, gclid,
  gbraid, wbraid, landing URL, referrer, captured_at) kept 30 days in
  localStorage, forwarded into the booking form so multi-page journeys keep
  their source; saved with the booking server-side.
- NEW: every Lumio iframe gets po= (this site's origin) so the form posts the
  conversion to a verified origin — postMessage("*") is gone.

## 1.7.2 (2026-07-23)
- Instant updates: Plugins screen re-checks the manifest on open; hourly cron
  self-installs new builds.

## 1.7.1 (2026-07-23)
- Forward embedded-form booking conversions into the site's GTM/GA4.
