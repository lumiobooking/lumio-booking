export type PolicyMode = 'salon' | 'platform';

export interface FeatureDef {
  key: string;
  label: string;
  hrefs: string[]; // salon nav routes hidden when platform-managed
  default: PolicyMode;
  /**
   * Where this key's value comes from when nobody has set it explicitly.
   *
   * Splitting one switch into two is otherwise a silent downgrade: a salon that
   * was sold "Marketing" and had the monthly report with it would lose the
   * report the moment the report got a switch of its own, because the new key
   * has no stored value and would fall back to its own default. Inheriting from
   * the key it was split out of means the split changes NOTHING for anyone
   * already running — which is the only acceptable way to ship it.
   */
  fallbackKey?: string;
}

/**
 * Curated list of salon-facing features whose access can be centrally governed.
 * 'platform' = hidden from the salon UI and write-blocked at the API (protects
 * Lumio's internal process). Keep this list small and intentional — do NOT add a
 * flag for every setting.
 */
/**
 * Since 08/2026 the deep/AI screens default to 'platform': a salon account sees
 * and configures only the basics (company, hours, services, staff, daily ops).
 * Lumio staff set the rest up through SUPPORT sessions; Super Admin can still
 * hand any single feature back to a salon that pays for the add-on.
 *
 * Hiding a CONFIG screen never stops the FEATURE: the Messenger webhook, the
 * public review page, campaign links and existing API keys all keep running.
 */
export const FEATURE_DEFS: FeatureDef[] = [
  // ---- the "Marketing & AI" menu, one switch per line the salon sees --------
  // Nine entries for nine menu items, so a salon can be sold the marketing plan
  // without being handed the phone bot. All default to 'platform': turning a
  // switch ON is a decision someone makes per salon, never a side effect of a
  // deploy.
  { key: 'contentPlan', label: 'Marketing plan & posts', hrefs: ['/salon/content'], default: 'platform' },
  /**
   * The ONE screen that ships open, and the reason it is allowed to.
   *
   * It used to follow the content-plan switch, which meant a salon had to be
   * given the agency's own kitchen before it could see its own dining room —
   * and nobody was going to do that, so in practice the client screen was off
   * everywhere. It is also the screen a client is told about when the contract
   * is signed, which makes "somebody remembered to flip it" the wrong thing for
   * it to depend on.
   *
   * Opening it by default is safe for a specific reason, not a general one:
   * every part of it is EMPTY until the agency itself puts something there — a
   * suggestion a staff member sent, a post the team scheduled. A salon nobody
   * runs marketing for opens it and sees the empty state. No data is revealed
   * by the default; only a door.
   *
   * No `fallbackKey`, deliberately. A fallback would let the content-plan
   * switch decide this one again, which is the behaviour being removed.
   */
  { key: 'postApproval', label: 'Client screen (suggestions + approval)', hrefs: ['/salon/approve-posts'], default: 'salon' },
  // rt329: the AI office — built, NOT announced. Platform (hidden + API-blocked) for every salon until
  // launch; Super Admin can open it per salon for the pilot. Never in a plan's opens before launch.
  { key: 'aiOffice', label: 'AI office (unannounced)', hrefs: ['/salon/office'], default: 'platform' },
  { key: 'marketing', label: 'Marketing & campaigns', hrefs: ['/salon/marketing'], default: 'platform' },
  // Split out of 'marketing' — inherits it until someone sets it on its own.
  { key: 'marketingReport', label: 'Marketing report (monthly)', hrefs: ['/salon/marketing/monthly'], default: 'platform', fallbackKey: 'marketing' },
  { key: 'emailMarketing', label: 'Email marketing (bulk campaigns)', hrefs: ['/salon/email'], default: 'platform' },
  { key: 'reviews', label: 'Reviews & rewards (anti-fraud)', hrefs: ['/salon/reviews'], default: 'platform' },
  // Also split out of 'reviews'. Replying to your own customers is the salon's
  // own voice, so this is the one most likely to be handed over on its own.
  { key: 'googleReviews', label: 'Google reviews (reply to customers)', hrefs: ['/salon/reviews-replies'], default: 'platform', fallbackKey: 'reviews' },
  { key: 'inbox', label: 'Inbox (customer messages)', hrefs: ['/salon/inbox'], default: 'platform' },
  { key: 'messengerAi', label: 'Messenger bot', hrefs: ['/salon/messenger'], default: 'platform' },
  { key: 'voiceAi', label: 'AI Hotline (phone bot)', hrefs: ['/salon/voice'], default: 'platform' },
  // The knowledge both bots read (menu facts, tone, call-backs, customer
  // memories). It was the one screen of the "AI assistant" group with no
  // switch, so the whole group stayed in every salon's menu.
  { key: 'aiBrain', label: 'AI brain (what the bots know)', hrefs: ['/salon/ai'], default: 'platform' },

  // ---- connecting outside accounts ----------------------------------------
  // The salon plugging in its own Facebook / Instagram / TikTok / Zalo / web
  // chat. Lumio connects these during setup in a support session; a salon gets
  // the screen only when Super Admin hands it over.
  { key: 'channels', label: 'Social channels (connect Facebook, TikTok, Zalo…)', hrefs: ['/salon/channels'], default: 'platform' },
  // The salon entering its own SMS / Zalo ZNS gateway keys (Twilio, eSMS) in
  // Settings › Notifications. Not a menu route — the keys block inside that
  // section is what hides, and the API ignores those keys from a salon account.
  { key: 'messagingGateway', label: 'Email & SMS / Zalo sending accounts (Brevo, SMTP, Gmail, Twilio, eSMS)', hrefs: [], default: 'platform' },

  // ---- everything else -----------------------------------------------------
  // Nav-hide only (no API block): the basic Connections page shares this API
  // to issue the WordPress license key.
  { key: 'integrations', label: 'Integrations & API keys', hrefs: ['/salon/integrations'], default: 'platform' },
  // Plan add-ons: hidden from the menu until sold. APIs stay open (their data
  // is the salon's own — this tier is packaging, not secrecy).
  { key: 'payroll', label: 'Payroll & commissions', hrefs: ['/salon/payroll'], default: 'platform' },
  { key: 'chain', label: 'Multi-location (chain)', hrefs: ['/salon/chain'], default: 'platform' },
  { key: 'terminals', label: 'Payment terminals', hrefs: ['/salon/payment-terminals'], default: 'platform' },
];

/**
 * One tenant's stored overrides + the built-in defaults, resolved.
 *
 * Pure on purpose: the interesting rules (an unset key inheriting from the key
 * it was split out of, and the market veto that cannot be outvoted) are worth
 * testing without a database in the room.
 */
export function resolvePolicy(
  stored: Record<string, unknown> | null | undefined,
  isAvailable: (key: string) => boolean = () => true,
  /** rt255: what the salon's plan opens when nobody set the switch (see planFeatureDefaults). */
  planOpens: ReadonlySet<string> = new Set(),
): Record<string, PolicyMode> {
  const raw = stored ?? {};
  const read = (k: string): PolicyMode | null => {
    const v = raw[k];
    return v === 'platform' || v === 'salon' ? v : null;
  };
  const out: Record<string, PolicyMode> = {};
  for (const f of FEATURE_DEFS) {
    const resolved = read(f.key) ?? (f.fallbackKey ? read(f.fallbackKey) : null) ?? (planOpens.has(f.key) ? 'salon' : f.default);
    out[f.key] = isAvailable(f.key) ? resolved : 'platform';
  }
  return out;
}

/**
 * The switches allowed to ship ON, and nothing else.
 *
 * Pinned as a list rather than left to each entry's own `default`, so opening a
 * second screen by accident is a test failure rather than a one-word diff
 * nobody reviews. Anything added here has to clear the same bar as the first
 * entry: the screen must be empty until the agency itself puts something on it.
 */
export const OPEN_BY_DEFAULT: string[] = ['postApproval'];

/** Every salon nav route that has a switch, whatever that switch currently says. */
export const GOVERNED_HREFS: string[] = FEATURE_DEFS.flatMap((f) => f.hrefs);

export const FEATURE_KEYS = FEATURE_DEFS.map((f) => f.key);

/**
 * rt255 — "gói nào thì chỉ show đúng tính năng của gói đó".
 *
 * The screens a plan opens by itself, matching what the pricing page sells:
 *  - Starter: the basics only (booking, calendar, clients, POS…) — nothing here.
 *  - Pro: "Messenger AI booking bot", "Marketing & referrals", "Payroll & tips"
 *    → the inbox, the Messenger bot and what it knows, marketing + its report,
 *    reviews, payroll.
 *  - Premium: everything in Pro + "AI Hotline included" + "Multi-branch".
 * The AI Hotline is also opened for any plan once the salon has a live line
 * (the Pro add-on). A switch Super Admin set by hand for one salon always wins,
 * either way, and the market veto still applies after.
 */
export type PlanTier = 'starter' | 'pro' | 'premium' | null;

export function planTierOf(planName: string | null | undefined): PlanTier {
  const n = String(planName ?? '').toLowerCase();
  if (/premium|enterprise|business/.test(n)) return 'premium';
  if (/\bpro\b|growth|professional/.test(n)) return 'pro';
  if (/starter|basic|free|trial/.test(n)) return 'starter';
  return null;
}

const PRO_OPENS = ['inbox', 'messengerAi', 'aiBrain', 'marketing', 'marketingReport', 'reviews', 'googleReviews', 'payroll'];
const PREMIUM_OPENS = [...PRO_OPENS, 'voiceAi', 'chain'];

export function planFeatureDefaults(planName: string | null | undefined, opts: { hotlineLive?: boolean } = {}): Set<string> {
  const tier = planTierOf(planName);
  const keys = new Set<string>(tier === 'premium' ? PREMIUM_OPENS : tier === 'pro' ? PRO_OPENS : []);
  if (opts.hotlineLive) keys.add('voiceAi');
  return keys;
}
