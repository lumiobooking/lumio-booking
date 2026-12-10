/**
 * What is trending in this trade, pulled every morning — the pure half.
 *
 * WHAT THIS REPLACES
 *
 * The Trends tab used to be ten links and a list of search terms. Nothing on it
 * changed from one day to the next, and the sentence at the top ("live data,
 * not a snapshot") was true only of the pages on the other side of the links.
 * For a nail salon a trend is a PICTURE of a set, not the name of a tool to go
 * and look one up in; the tab was asking the owner to do the research it was
 * supposed to have done.
 *
 * WHAT THIS IS
 *
 * Three feeds, each an official API, each turned into the same small shape so
 * one screen can rank them together:
 *
 *   - YouTube Data API      — videos published in the last week, by views
 *   - Google Trends         — searches rising in the salon's state (via DataForSEO)
 *   - Instagram Graph API   — top media on the trade's hashtags
 *
 * SHARED BY TRADE AND MARKET, NOT BY SALON
 *
 * "What is trending for nail salons in the US" is the same question for every
 * nail salon in the US, so the YouTube and Google pulls run once per (industry,
 * market) and every salon reads the same snapshot. What differs per salon is
 * the overlay: which items match a service THIS salon sells, and which holiday
 * is coming up in ITS state. That overlay is computed at read time from the
 * salon's own data and never stored in the shared row.
 *
 * Instagram is the exception, and the reason is the token: hashtag search runs
 * as a specific Instagram business account, with a cap of 30 hashtags a week
 * per account. So each salon's Instagram pull uses that salon's own connected
 * account and lands in that salon's own row — one tenant's token never fetches
 * on another's behalf.
 *
 * NOTHING HERE TOUCHES THE NETWORK
 *
 * This file knows the query for each trade, how to read each API's answer, and
 * how to rank and annotate what came back. The fetching lives in the service so
 * that every rule in here can be tested with a fixture and no key.
 */

import { bi, type Txt } from '../i18n';

export type TrendSource = 'youtube' | 'instagram' | 'google' | 'pinterest';

/** One trending thing, whichever feed it came from. */
export interface TrendItem {
  /** Stable within a source: video id, media id, or the query text. */
  id: string;
  source: TrendSource;
  /** What to print. A video title, a caption's first line, or the query. */
  title: string;
  url: string;
  /** A picture when the source has one. Google searches do not. */
  thumbUrl: string | null;
  /** Views for YouTube, likes for Instagram, null for a search term. */
  count: number | null;
  /**
   * Count per day since publish — the pace. This is what the feed ranks on: a
   * clip with 200K views posted yesterday is hotter than one with 400K posted
   * a month ago, and raw views would rank them the other way round.
   */
  perDay: number | null;
  /**
   * Change since the previous pull, in percent, for the SAME item. Null until
   * the item has been seen twice — one snapshot cannot say how fast a thing is
   * moving, and the first version of this screen printed "+100% this week" on
   * every card because it pretended otherwise.
   */
  growthPct: number | null;
  breakout: boolean;
  /** ISO time the item was published, when the source says. */
  publishedAt: string | null;
  /** Seconds, video only. */
  durationSec: number | null;
  /** The hashtag or query that surfaced it. */
  via: string | null;
  /** rt393: the whole caption (Instagram), for the relevance check — the title is only its first line. */
  text?: string;
}

/** A trend item as the screen receives it: the shared item plus this salon's overlay. */
export interface TrendCard extends TrendItem {
  /** A service this salon sells that the item is about, if any. */
  matchesService: string | null;
  /** A regional event this item is about, if any. */
  matchesEvent: Txt | null;
  /** Printable, short. */
  countLabel: string | null;
  perDayLabel: Txt | null;
  growthLabel: Txt | null;
  ageLabel: Txt | null;
}

/** One rising search, for the chip row. */
export interface RisingQuery {
  query: string;
  growthPct: number | null;
  breakout: boolean;
  matchesService: string | null;
}

// ---- what to ask each feed, per trade ---------------------------------------

export interface TradeQueries {
  /**
   * A result is about this trade only if its title says so. YouTube's search
   * ranks by views across everything the words appear in — a comedy channel's
   * "I didn't expect this" with #nailart in the tags outranks every real set —
   * so the title has to carry one of these before the item is kept.
   */
  mustMatch: RegExp;
  /**
   * rt393: words that make a result wrong for this trade's customers even when
   * it says the trade's word — a massage GUN, a BEARD "massage" (blackhead
   * removal), a post written for practitioners. Checked with GLOBAL_EXCLUDE.
   */
  exclude?: RegExp;
  /**
   * YouTube search terms. Each one costs a search.list call — 100 quota units
   * of the project's 10,000/day — plus a 1-unit videos.list. Six terms is
   * ~606 units per trade per market per day, which leaves the day's budget
   * mostly untouched even with every trade pulling. Well past a dozen and a
   * busy morning starts eating the quota that everything else shares.
   */
  youtube: string[];
  /**
   * Instagram hashtags, without '#'.
   *
   * THE LIMIT THAT MATTERS: an Instagram account may query 30 UNIQUE hashtags
   * in a rolling 7 days. These are fixed, so a week costs exactly as many
   * unique tags as there are entries here — seven leaves comfortable headroom.
   * What must never happen is rotating the list by day or by season: thirty
   * unique tags burn through in a few days and every remaining pull that week
   * fails for every salon at once. Grow this list slowly; never make it
   * dynamic.
   */
  hashtags: string[];
  /** Google Trends seed terms. Related rising queries come back for each. */
  google: string[];
  /**
   * Per-market overrides, merged over the base by queriesFor().
   *
   * A Vietnamese salon's customers do not search in English, and a feed asked
   * in the wrong language returns nothing useful — or worse, returns American
   * results and looks like it is working. Only the fields a market actually
   * changes appear here; everything else falls through to the base entry, so
   * a new trade does not have to be written twice.
   */
  byMarket?: Record<string, Partial<Omit<TradeQueries, 'byMarket'>>>;
  /**
   * Pinterest Trends interest facets, narrowing "growing keywords" to the
   * trade's corner of Pinterest. Values Pinterest does not recognise cost
   * nothing: the pull retries once without them.
   */
  pinterestInterests: string[];
}

const QUERIES: Record<string, TradeQueries> = {
  SALON: {
    // Widened to the vocabulary customers actually search in: dip powder,
    // ombre, BIAB, builder gel and shellac name services on their own, without
    // the word "nail" anywhere in the title, and were being filtered out of
    // YouTube results as off-topic. Terms that already contain "nail" —
    // coffin nails, french tip nails, russian manicure — need no entry: the
    // first alternative catches them.
    mustMatch: /\b(nails?|manicure|pedicure|gel[- ]?x|acrylics?|nail ?art|chrome|french tips?|dip powder|ombr[eé]|biab|builder gel|shellac)\b/i,
    // rt393: things a customer buys instead of booking, and gadget clips
    exclude: /\b(balayage|ombre hair|hair colou?r|nail fit|nail sizing|press[- ]?ons?|nail ?box|nail pens?|stickers?|nail wraps?|spaghetti|polish strips|nail printer|nail machine)\b/i,
    // Three evergreen terms plus the three design shapes with the largest
    // search volume behind them (coffin ~110k, french ~74k, chrome carrying
    // the icy-blue trend). Six searches, ~606 quota units a day.
    youtube: ['nail art', 'nail design ideas', 'nail trends', 'french tip nails', 'chrome nails', 'coffin nails'],
    // Seven fixed tags — see the limit note on the field. The four added ones
    // are where customers browse for a design to bring to the appointment.
    hashtags: ['nailart', 'nailsofinstagram', 'naildesign', 'nailinspo', 'frenchtipnails', 'chromenails', 'gelxnails'],
    // Two seeds asked what was rising around the shop; two more ask what is
    // rising around the WORK, which is what the content plan needs.
    google: ['nails', 'nail salon', 'nail designs', 'gel nails'],
    pinterestInterests: ['beauty'],
    // SALON is the enum value every existing tenant carries, VN ones included,
    // so it needs Vietnamese as much as the split-out trades do — a shop that
    // never picks a finer trade must not be served an American feed.
    byMarket: {
      VN: {
        mustMatch: /\b(nail|móng|tóc|toc|mi|spa|làm đẹp|thẩm mỹ|chân mày|massage)\b/i,
        youtube: ['mẫu nail đẹp', 'kiểu tóc đẹp', 'nối mi đẹp', 'xu hướng làm đẹp'],
        hashtags: ['naildep', 'tocdep', 'noimi', 'spavietnam', 'lamdep'],
        google: ['tiệm nail', 'salon tóc', 'spa làm đẹp'],
      },
    },
  },
  // ---- the beauty trades, split out of SALON -----------------------------
  //
  // SALON stays as the catch-all for a shop that does a bit of everything and
  // for every tenant already carrying that enum value. These entries are for
  // a shop that IS one thing: asking a lash studio's feed about "nail art"
  // returns a screen full of work it does not sell.
  //
  // Each new trade gets FOUR YouTube terms rather than six. One search.list is
  // 100 of the project's 10,000 daily units, and every trade with a live
  // tenant pulls every morning: eleven trades across two markets at six terms
  // would be 13,000 units and the day would end in quota errors. Four keeps
  // the whole table inside budget with room to add markets — the arithmetic
  // is pinned by a test rather than left to memory.

  NAIL: {
    // English only. The Vietnamese vocabulary belongs in byMarket.VN — putting
    // "móng" here made a Vietnamese title pass the US filter, which is how a
    // Texas shop ends up with a feed it cannot read.
    mustMatch: /\b(nails?|manicure|pedicure|gel[- ]?x|acrylics?|nail ?art|chrome|french tips?|dip powder|ombr[eé]|biab|builder gel|shellac)\b/i,
    // rt393: things a customer buys instead of booking, and gadget clips
    exclude: /\b(balayage|ombre hair|hair colou?r|nail fit|nail sizing|press[- ]?ons?|nail ?box|nail pens?|stickers?|nail wraps?|spaghetti|polish strips|nail printer|nail machine)\b/i,
    youtube: ['nail art', 'nail design ideas', 'nail trends', 'french tip nails'],
    hashtags: ['nailart', 'nailsofinstagram', 'naildesign', 'nailinspo', 'chromenails'],
    google: ['nails', 'nail salon', 'nail designs'],
    pinterestInterests: ['beauty'],
    byMarket: {
      VN: {
        mustMatch: /\b(nail|móng|mong tay|sơn gel|đắp bột|vẽ móng|làm nail|tiệm nail)\b/i,
        youtube: ['mẫu nail đẹp', 'nail xu hướng', 'vẽ móng nghệ thuật', 'sơn gel tại tiệm'],
        hashtags: ['nailvietnam', 'naildep', 'maunaildep', 'nailhanoi', 'nailsaigon'],
        google: ['tiệm nail', 'mẫu nail đẹp', 'làm nail'],
      },
    },
  },
  HAIR: {
    // rt393: bare "bob", "layers", "extensions" matched cakes, music and lashes
    mustMatch: /\b(hair|haircuts?|balayage|highlights|blow ?outs?|keratin|perms?|bob (cut|haircut)|layered (hair|cut)|hair extensions|updos?|bangs|curtain fringe)\b/i,
    exclude: /\b(hair loss|hair growth|rosemary oil|hair oil|shampoo|conditioner|dry shampoo|bald(ing)?|hair removal|leg hair|nose hair|ear hair|chest hair)\b/i,
    youtube: ['hair transformation', 'balayage tutorial', 'haircut trends', 'hair color ideas'],
    hashtags: ['hairstylist', 'balayage', 'haircolor', 'hairtransformation', 'hairinspo'],
    google: ['hair salon', 'haircut', 'hair color'],
    pinterestInterests: ['beauty'],
    byMarket: {
      VN: {
        mustMatch: /\b(tóc|toc|uốn|nhuộm|cắt tóc|duỗi|salon tóc|ép tóc|highlight)\b/i,
        youtube: ['kiểu tóc đẹp', 'nhuộm tóc xu hướng', 'uốn tóc salon', 'cắt tóc nữ'],
        hashtags: ['tocdep', 'salontoc', 'nhuomtoc', 'uontoc', 'kieutocdep'],
        google: ['salon tóc', 'cắt tóc', 'nhuộm tóc'],
      },
    },
  },
  LASH: {
    // rt393: bare "volume" and "extensions" matched music and hair
    mustMatch: /\b(lash(es)?|eyelash(es)?|volume lash(es)?|classic set|lash lift|mega volume|wispy lash(es)?|lash map(ping)?|lash extensions?)\b/i,
    exclude: /\b(mascara|falsies|strip lash(es)?|magnetic lash(es)?|cluster lash(es)?|diy lash(es)?|lash serum|lash glue review)\b/i,
    youtube: ['lash extensions', 'lash mapping', 'volume lashes', 'lash lift'],
    hashtags: ['lashextensions', 'lashartist', 'volumelashes', 'lashtech', 'lashinspo'],
    google: ['eyelash extensions', 'lash lift', 'lash salon'],
    pinterestInterests: ['beauty'],
    byMarket: {
      VN: {
        mustMatch: /\b(mi|nối mi|noi mi|uốn mi|mi volume|mi classic|nâng mi|mi hàn)\b/i,
        youtube: ['nối mi đẹp', 'nối mi volume', 'uốn mi hàn quốc', 'nâng mi'],
        hashtags: ['noimi', 'noimidep', 'noimivolume', 'mihanquoc', 'nangmi'],
        google: ['nối mi', 'nối mi đẹp', 'uốn mi'],
      },
    },
  },
  BROW: {
    // rt393: bare "tint" and "threading" matched window tint and sewing
    mustMatch: /\b(brows?|eyebrows?|microblading|brow lamination|eyebrow threading|brow threading|henna brows?|brow tint(ing)?|brow shap\w*|brow map\w*)\b/i,
    exclude: /\b(brow pencil|brow gel|makeup tutorial|grwm)\b/i,
    youtube: ['brow lamination', 'microblading', 'eyebrow shaping', 'brow mapping'],
    hashtags: ['browsonfleek', 'microblading', 'browlamination', 'browartist', 'browgoals'],
    google: ['eyebrow threading', 'microblading', 'brow salon'],
    pinterestInterests: ['beauty'],
    byMarket: {
      VN: {
        mustMatch: /\b(chân mày|chan may|lông mày|phun mày|điêu khắc|dáng mày|tỉa mày)\b/i,
        youtube: ['phun mày đẹp', 'điêu khắc chân mày', 'dáng mày chuẩn', 'tỉa chân mày'],
        hashtags: ['chanmay', 'phunmay', 'dieukhacchanmay', 'maydep', 'chanmaydep'],
        google: ['phun mày', 'điêu khắc chân mày', 'chân mày đẹp'],
      },
    },
  },
  SPA: {
    // rt393: bare "peel", "glow", "treatment" matched bananas, lamps and hospitals; a spa's clients book facials, not a routine at home
    mustMatch: /\b(facials?|esthetician|hydra ?facial|chemical peel|derma ?plan\w*|acne facial|led (mask|therapy)|microneedling|facial extractions?)\b/i,
    exclude: /\b(skin ?care routine|grwm|get ready with me|dupes?|sephora|drugstore|ulta|morning routine|night routine)\b/i,
    youtube: ['facial treatment', 'hydrafacial', 'esthetician day in the life', 'facial before and after'],
    hashtags: ['esthetician', 'facials', 'skincare', 'hydrafacial', 'glowingskin'],
    google: ['facial near me', 'day spa', 'skin care'],
    pinterestInterests: ['beauty'],
    byMarket: {
      VN: {
        mustMatch: /\b(spa|chăm sóc da|cham soc da|trị mụn|peel da|dưỡng da|nặn mụn|da mặt)\b/i,
        youtube: ['chăm sóc da mặt', 'trị mụn tại spa', 'peel da', 'quy trình chăm sóc da'],
        hashtags: ['chamsocda', 'trimun', 'spavietnam', 'duongda', 'dadep'],
        google: ['spa chăm sóc da', 'trị mụn', 'chăm sóc da mặt'],
      },
    },
  },
  MASSAGE: {
    // rt393: "therapy/therapist" and "stretch" alone matched physio, gym and
    // B2B posts; a massage client's feed is the massage, its setting, its result.
    mustMatch: /\b(massages?|deep tissue|swedish|hot stone|reflexolog\w*|shiatsu|cupping|thai massage|head spa|lymphatic|prenatal massage)\b/i,
    exclude: /\b(beard|massage (gun|chair|device|machine|tool|pillow|ball|roller)s?|massagers?|percussion|theragun|hypervolt|pimples?|blackheads?|for (massage )?therapists|for practitioners|acupuncturists|chiropractors|lmt exam|mblex|massage school)\b/i,
    youtube: ['massage therapy', 'deep tissue massage', 'relaxing massage', 'reflexology'],
    hashtags: ['massagetherapy', 'massagetherapist', 'deeptissuemassage', 'bodywork', 'swedishmassage'],
    google: ['massage near me', 'deep tissue massage', 'massage spa'],
    pinterestInterests: [],
    byMarket: {
      VN: {
        mustMatch: /\b(massage|mát xa|gội đầu|dưỡng sinh|bấm huyệt|xông hơi|massage body)\b/i,
        youtube: ['gội đầu dưỡng sinh', 'massage body thư giãn', 'bấm huyệt cổ vai gáy', 'massage chân'],
        hashtags: ['goidauduongsinh', 'massagebody', 'duongsinh', 'thugian', 'bamhuyet'],
        google: ['gội đầu dưỡng sinh', 'massage body', 'massage thư giãn'],
      },
    },
  },
  PMU: {
    mustMatch: /\b(permanent makeup|pmu|microblading|micropigment|lip blush|ombre (brows?|powder)|powder brows?|eyeliner tattoo|healed)\b/i,
    youtube: ['permanent makeup', 'lip blush tutorial', 'ombre powder brows', 'pmu healing process'],
    hashtags: ['permanentmakeup', 'pmuartist', 'lipblush', 'ombrebrows', 'powderbrows'],
    google: ['permanent makeup', 'lip blush', 'powder brows'],
    pinterestInterests: ['beauty'],
    byMarket: {
      VN: {
        mustMatch: /\b(phun xăm|phun môi|phun mày|điêu khắc|xăm thẩm mỹ|phun mí|collagen|thẩm mỹ)\b/i,
        youtube: ['phun môi collagen', 'phun xăm thẩm mỹ', 'phun mày ombre', 'phun mí mắt'],
        hashtags: ['phunxam', 'phunmoi', 'phunxamthammy', 'phunmoicollagen', 'phunmayombre'],
        google: ['phun môi', 'phun xăm thẩm mỹ', 'phun mày'],
      },
    },
  },

  RESTAURANT: {
    // rt396: "food", "recipe", "eat" and "cook" let in every stall, home cook and
    // food tour on the internet. A title now has to speak of a RESTAURANT.
    mustMatch: /\b(restaurant|chef|plating|plated|fine dining|bistro|steakhouse|tasting menu|dining|signature dish|nhà hàng|đầu bếp)\b/i,
    exclude: /\b(mukbang|eating challenge|food challenge|meal prep|grocery|costco|walmart|trader joe'?s|mcdonald'?s|burger king|taco bell|kfc|wendy'?s|chick-fil-a|popeyes|subway|domino'?s|street ?food|food stall|food cart|hawker|live ?stream(?:ing)?|asmr|eating show|food tour|food vlog|factory|mass production|home ?made|homemade|at home|recipe|village cooking|wedding food|lunch ?box|tiffin)\b/i,
    youtube: ['restaurant signature dish', 'chef plating restaurant', 'restaurant kitchen behind the scenes'],
    hashtags: ['foodie', 'foodporn', 'restaurant'],
    google: ['restaurant near me', 'food'],
    pinterestInterests: ['food_and_drink'],
  },
  // THE FOOD TRADES, EACH WITH ITS OWN EYES.
  //
  // They were all RESTAURANT, and before that they were all SALON — a bubble
  // tea shop asking the trend engine what to post got nail art. "Restaurant"
  // is not wrong for a café, it is just far too wide: what a coffee shop wants
  // to see is latte art and a new seasonal drink, not a chef plating a steak.
  // Each entry is deliberately narrow, and `mustMatch` is what keeps a feed
  // from drifting back into the generic food slop that outranks everything.
  CAFE: {
    mustMatch: /\b(coffee|cafe|café|latte|espresso|cold brew|matcha|barista|cà phê|cafe sữa)\b/i,
    youtube: ['coffee shop vlog', 'latte art', 'cafe menu ideas'],
    hashtags: ['coffeetok', 'latteart', 'cafevibes'],
    google: ['coffee shop near me', 'best coffee'],
    pinterestInterests: ['food_and_drink'],
  },
  BAKERY: {
    mustMatch: /\b(bakery|bake|cake|pastry|bread|croissant|dessert|cupcake|bánh|bánh mì)\b/i,
    youtube: ['bakery behind the scenes', 'cake decorating', 'bread baking'],
    hashtags: ['bakerylife', 'cakedecorating', 'baketok'],
    google: ['bakery near me', 'custom cakes'],
    pinterestInterests: ['food_and_drink'],
  },
  BUBBLE_TEA: {
    mustMatch: /\b(boba|bubble tea|milk tea|matcha|topping|brown sugar|trà sữa|tran chau)\b/i,
    youtube: ['boba shop', 'milk tea recipe', 'bubble tea menu'],
    hashtags: ['bobatok', 'bubbletea', 'milktea'],
    google: ['boba near me', 'bubble tea'],
    pinterestInterests: ['food_and_drink'],
  },
  FAST_FOOD: {
    mustMatch: /\b(takeout|takeaway|to go|drive thru|fast food|combo|delivery|mang đi|cơm hộp)\b/i,
    exclude: /\b(mukbang|eating challenge|food challenge|mcdonald'?s|burger king|taco bell|kfc|wendy'?s|chick-fil-a|popeyes|subway|domino'?s|delivery driver|doordash driver|ubereats driver)\b/i,
    youtube: ['takeout restaurant', 'food truck day', 'quick service restaurant'],
    hashtags: ['foodtok', 'takeout', 'foodtruck'],
    google: ['food near me', 'takeout near me'],
    pinterestInterests: ['food_and_drink'],
  },
  REAL_ESTATE: {
    mustMatch: /\b(house|home|real estate|realtor|listing|mortgage|apartment|condo|property|buyers?|sellers?)\b/i,
    youtube: ['house tour', 'real estate tips', 'home buying'],
    hashtags: ['realestate', 'hometour', 'realtor'],
    google: ['homes for sale', 'real estate'],
    pinterestInterests: ['home_decor'],
  },
  SERVICE: {
    mustMatch: /\b(before|after|small business|local|repair|clean|install|service|customer|shop)\b/i,
    youtube: ['home service before and after', 'small business marketing', 'local business'],
    hashtags: ['smallbusiness', 'beforeandafter', 'localbusiness'],
    google: ['near me', 'local services'],
    pinterestInterests: [],
  },
};

export function queriesFor(
  industry: string | null | undefined,
  market?: string | null,
): TradeQueries {
  const base = QUERIES[String(industry ?? '').toUpperCase()] ?? QUERIES.SALON;
  const over = base.byMarket?.[String(market ?? '').toUpperCase()];
  return over ? { ...base, ...over } : base;
}

/** Every trade this engine knows, for validation and for the picker. */
export function knownTrades(): string[] {
  return Object.keys(QUERIES);
}

/** The shared-snapshot key: one row per trade per market. */
export function scopeOf(industry: string | null | undefined, market: string | null | undefined): string {
  // Reading the table rather than a second hard-coded list: adding a trade in
  // one place used to leave scopeOf silently bucketing it into SALON, which
  // looks like the feed working and is the wrong shop's data.
  const ind = QUERIES[String(industry ?? '').toUpperCase()] ? String(industry).toUpperCase() : 'SALON';
  const mk = ['US', 'CA', 'AU', 'VN'].includes(String(market ?? '').toUpperCase()) ? String(market).toUpperCase() : 'US';
  return `${ind}:${mk}`;
}

/** YouTube's regionCode / DataForSEO's location for a market. */
export function marketCodes(market: string | null | undefined): { region: string; dataforseoLocation: number; lang: string; pinterestRegion: string | null } {
  switch (String(market ?? '').toUpperCase()) {
    case 'CA': return { region: 'CA', dataforseoLocation: 2124, lang: 'en', pinterestRegion: 'CA' };
    case 'AU': return { region: 'AU', dataforseoLocation: 2036, lang: 'en', pinterestRegion: 'AU' };
    // Pinterest Trends covers a short list of markets; VN is not on it, so the
    // source shows "not on" there instead of failing every morning.
    case 'VN': return { region: 'VN', dataforseoLocation: 2704, lang: 'vi', pinterestRegion: null };
    default: return { region: 'US', dataforseoLocation: 2840, lang: 'en', pinterestRegion: 'US' };
  }
}

// ---- reading each API's answer ----------------------------------------------

/** ISO-8601 duration ("PT1M42S") to seconds. */
export function isoDurationSec(s: string | null | undefined): number | null {
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(String(s ?? ''));
  if (!m) return null;
  return (Number(m[1] || 0) * 3600) + (Number(m[2] || 0) * 60) + Number(m[3] || 0);
}

/** Count per day since publish. Half a day at minimum, so a fresh upload is not infinite. */
export function perDayOf(count: number | null, publishedAt: string | null, now: Date): number | null {
  if (count == null || !publishedAt) return null;
  const ageDays = Math.max(0.5, (now.getTime() - Date.parse(publishedAt)) / 86_400_000);
  if (!Number.isFinite(ageDays)) return null;
  return Math.round(count / ageDays);
}

/**
 * Share of letters that are Latin. A US or Canadian salon's feed is in
 * English; a Japanese short with #ジェルネイル is real and trending and of no
 * use to a shop in Austin. Vietnamese is Latin script, so it passes — which
 * is right for this product.
 */
export function latinShare(text: string): number {
  const letters = Array.from(text).filter((ch) => /\p{L}/u.test(ch));
  if (!letters.length) return 1;
  const latin = letters.filter((ch) => /\p{Script=Latin}/u.test(ch)).length;
  return latin / letters.length;
}

/**
 * Keep only what is about the trade, in a script the market reads.
 *
 * Every market this product serves (US, CA, VN) reads Latin script, so the
 * script check is unconditional for now; the parameter is here so a market
 * that does not can switch it off without touching the callers.
 */
export function relevant(items: TrendItem[], industry: string | null | undefined, market?: string | null, queries?: TradeQueries | null): TrendItem[] {
  // The market decides the vocabulary a title is checked against: a Vietnamese
  // salon's results are Vietnamese, and an English-only pattern would throw
  // every one of them away as off-topic. A business with its own profile
  // hands its own vocabulary in.
  const q = queries ?? queriesFor(industry, market);
  return items.filter((it) => {
    // The TITLE has to say it. `via` is our own search term, and testing it
    // would pass everything the search returned — which is the whole problem.
    // rt393: the same goes for Instagram. "On-topic by construction" was not
    // true: #relaxation and #massagetherapist brought a bus trip in Tonga and
    // a post for practitioners to a massage salon's clients. A caption must
    // say the trade's word somewhere (the whole caption, not its first line).
    const said = it.source === 'instagram' ? `${it.title} ${it.text ?? ''}` : it.title;
    // rt393: in WORDS, not hashtags. "Printer 💅🏻 #nails #nailart" says
    // nothing about nails; the hashtags are the uploader's reach, not the topic.
    const words = said.replace(/#[\p{L}\p{N}_]+/gu, ' ');
    if (!q.mustMatch.test(words)) return false;
    if (GLOBAL_EXCLUDE.test(said) || (q.exclude && q.exclude.test(said))) return false;
    if (latinShare(it.title) < 0.6) return false;
    // rt393e: Latin script is not the same as the market's language — a Polish
    // caption ("JESIEŃ MA SWÓJ KOLOR…") passed. Letters that English and
    // Vietnamese never use mark a post the salon's customers cannot read.
    const mk = String(market ?? '').toUpperCase();
    if (mk !== 'VN' && FOREIGN_LETTERS.test(said)) return false;
    return true;
  });
}

/**
 * rt393: never a salon's reference, whatever the trade: popping and cysts,
 * pranks and compilations, unboxings and shopping hauls, and posts written for
 * people who do the work rather than people who book it.
 */
/** Letters of Polish, Czech, German, Nordic, Hungarian, Turkish, Romanian — never in English or Vietnamese text. */
export const FOREIGN_LETTERS = /[ąćęłńśźżĄĆĘŁŃŚŹŻřěšžčďťňŘĚŠŽČĎŤŇßåæøÅÆØőűŐŰğışĞİŞțșȚȘ]/;

export const GLOBAL_EXCLUDE = /\b(fails?|squish\w*|needoh|peel[- ]off|diy|at home|life ?hacks?|hacks?|testing|tested|product review|light ring|printer|(?:do|doing|paint|painting|style|styling)\b[^.!?\n]{0,30}\bwith me|grwm|get ready with me|the idea vs|pimple pop\w*|popping|cysts?|abscess|ingrown|prank\w*|compilation|unboxing|haul|amazon (finds|must)|for (practitioners|students|beginners in the industry)|ceu|continuing education|giveaway)\b/i;

/**
 * Real growth: the same item, seen in the previous pull, compared.
 *
 * Only this deserves a percent on the card. Everything without a previous
 * reading keeps growthPct null and the screen prints the pace instead.
 */
export function withGrowth(items: TrendItem[], previous: TrendItem[] | null | undefined): TrendItem[] {
  const before = new Map((previous ?? []).map((p) => [`${p.source}:${p.id}`, p.count]));
  return items.map((it) => {
    const old = before.get(`${it.source}:${it.id}`);
    if (old == null || it.count == null || old <= 0) return { ...it, growthPct: null };
    return { ...it, growthPct: Math.round(((it.count - old) / old) * 100) };
  });
}

interface YtVideo {
  id?: string;
  snippet?: { title?: string; publishedAt?: string; thumbnails?: Record<string, { url?: string }> };
  statistics?: { viewCount?: string };
  contentDetails?: { duration?: string };
}

/** `videos.list` items (with snippet, statistics, contentDetails) into trend items. */
export function parseYouTube(items: unknown, via: string, now = new Date()): TrendItem[] {
  const list = Array.isArray(items) ? (items as YtVideo[]) : [];
  return list.flatMap((v) => {
    const id = String(v.id ?? '');
    const title = String(v.snippet?.title ?? '').trim();
    if (!id || !title) return [];
    const count = v.statistics?.viewCount != null ? Number(v.statistics.viewCount) : null;
    const publishedAt = v.snippet?.publishedAt ?? null;
    const t = v.snippet?.thumbnails ?? {};
    const thumb = t.medium?.url ?? t.high?.url ?? t.default?.url ?? null;
    return [{
      id, source: 'youtube' as const, title,
      url: `https://www.youtube.com/watch?v=${id}`,
      thumbUrl: thumb ?? null,
      count: Number.isFinite(count as number) ? count : null,
      perDay: perDayOf(Number.isFinite(count as number) ? count : null, publishedAt, now),
      growthPct: null,
      breakout: false,
      publishedAt,
      durationSec: isoDurationSec(v.contentDetails?.duration),
      via,
    }];
  });
}

interface IgMedia {
  id?: string; media_type?: string; media_url?: string; thumbnail_url?: string;
  permalink?: string; like_count?: number; caption?: string; timestamp?: string;
}

/** `/{hashtag}/top_media` items into trend items. */
export function parseInstagram(items: unknown, hashtag: string, now = new Date()): TrendItem[] {
  const list = Array.isArray(items) ? (items as IgMedia[]) : [];
  return list.flatMap((m) => {
    const id = String(m.id ?? '');
    if (!id || !m.permalink) return [];
    const full = String(m.caption ?? '');
    const caption = full.split('\n')[0].trim();
    const title = caption ? caption.slice(0, 120) : `#${hashtag}`;
    // Hashtag media has no thumbnail_url field (asking for it is a #100), and
    // a VIDEO's media_url is an mp4 — not an image — so a video card goes
    // without a thumb rather than with a broken one.
    const thumb = m.media_type === 'VIDEO' ? (m.thumbnail_url ?? null) : (m.media_url ?? null);
    const count = typeof m.like_count === 'number' ? m.like_count : null;
    const publishedAt = m.timestamp ?? null;
    return [{
      id, source: 'instagram' as const, title,
      url: m.permalink, thumbUrl: thumb, count,
      perDay: perDayOf(count, publishedAt, now),
      growthPct: null,
      breakout: false, publishedAt, durationSec: null,
      via: `#${hashtag}`,
      text: full.slice(0, 600),
    }];
  });
}

interface DfsQuery { query?: string; value?: number | string | null }
interface DfsItem { type?: string; data?: { top?: DfsQuery[]; rising?: DfsQuery[] } }

/**
 * DataForSEO's Google Trends "explore" answer into rising queries.
 *
 * The rising list is what matters: "top" is the queries that are always big
 * (the salon's own name of the trade), "rising" is what changed this week.
 * Google marks a query with no meaningful baseline as "Breakout" rather than a
 * number; that is the strongest signal on the list, not a missing value.
 */
export function parseGoogleTrends(result: unknown): RisingQuery[] {
  const items = ((result as { items?: DfsItem[] } | null)?.items ?? []) as DfsItem[];
  const out: RisingQuery[] = [];
  for (const it of items) {
    if (it.type !== 'google_trends_queries_list') continue;
    for (const q of it.data?.rising ?? []) {
      const query = String(q.query ?? '').trim();
      if (!query) continue;
      const raw = q.value;
      const breakout = typeof raw === 'string' && /breakout/i.test(raw);
      const pct = typeof raw === 'number' ? raw : (typeof raw === 'string' && /^\d+/.test(raw) ? Number(raw.replace(/\D/g, '')) : null);
      out.push({ query, growthPct: breakout ? null : pct, breakout, matchesService: null });
    }
  }
  // Dedupe on the query text; keep the strongest reading.
  const byQuery = new Map<string, RisingQuery>();
  for (const r of out) {
    const k = r.query.toLowerCase();
    const cur = byQuery.get(k);
    if (!cur || r.breakout || (r.growthPct ?? 0) > (cur.growthPct ?? 0)) byQuery.set(k, r);
  }
  return Array.from(byQuery.values());
}

// ---- ranking and the per-salon overlay --------------------------------------

/**
 * Words that decide whether a trend is ABOUT a service, for matching.
 *
 * A service is named by the salon ("Luxury Manicure", "Colour (add-on)"), so
 * the match has to be on the meaningful words in that name, not on the whole
 * string. Generic words that appear in every service name are dropped; a match
 * on "add-on" would tag everything.
 */
// rt393: the trade's own generic words and the length of the visit say
// nothing about which service a video shows: "Therapeutic Massage 60 mins"
// tagged every massage clip on the internet "You offer: …".
const STOP = new Set(['phút', 'phut', 'giờ', 'gio', 'lần', 'gói', 'goi', 'với', 'của', 'cho', 'mát', 'thư', 'giãn', 'massage', 'massages', 'nail', 'nails', 'facial', 'hair', 'spa', 'body', 'salon', 'therapeutic', 'therapy', 'treatment', 'mins', 'min', 'minutes', 'minute', 'hour', 'hours', 'hr', 'hrs', 'add', 'on', 'add-on', 'the', 'and', 'with', 'for', 'of', 'a', 'an', 'set', 'full', 'basic', 'regular', 'classic', 'deluxe', 'luxury', 'premium', 'service', 'services', 'combo', 'package', 'special']);

export function serviceKeywords(name: string): string[] {
  return name.toLowerCase()
    .replace(/[()\[\],.:;!?/&+]/g, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3 && !STOP.has(w) && !/^\d+$/.test(w));
}

/** The first service whose meaningful words appear in the text. */
export function matchService(text: string, services: string[]): string | null {
  const hay = ` ${text.toLowerCase().replace(/[#_]/g, ' ')} `;
  for (const s of services) {
    const kws = serviceKeywords(s);
    if (!kws.length) continue;
    if (kws.some((k) => hay.includes(` ${k}`) || hay.includes(`${k} `))) return s;
  }
  return null;
}

/** Short count for a card: 412K, 1.2M, 980. */
export function shortCount(n: number | null): string | null {
  if (n == null) return null;
  // One decimal only while it carries information: 28.4K, but 96K and 1.2M,
  // never 96.0K.
  const trim = (x: number, digits: number) => x.toFixed(digits).replace(/\.0$/, '');
  if (n >= 1_000_000) return `${trim(n / 1_000_000, n >= 10_000_000 ? 0 : 1)}M`;
  if (n >= 1_000) return `${trim(n / 1_000, n >= 100_000 ? 0 : 1)}K`;
  return String(n);
}

export function growthLabel(pct: number | null, breakout: boolean): Txt | null {
  if (breakout) return bi('đột biến', 'breakout');
  if (pct == null) return null;
  const sign = pct >= 0 ? '+' : '';
  return bi(`${sign}${pct}% so với hôm qua`, `${sign}${pct}% since yesterday`);
}

export function perDayLabel(perDay: number | null, source: TrendSource): Txt | null {
  if (perDay == null) return null;
  const n = shortCount(perDay);
  return source === 'youtube'
    ? bi(`${n} lượt xem/ngày`, `${n} views/day`)
    : bi(`${n} lượt thích/ngày`, `${n} likes/day`);
}

export function ageLabel(publishedAt: string | null, now: Date): Txt | null {
  if (!publishedAt) return null;
  const days = Math.floor((now.getTime() - Date.parse(publishedAt)) / 86_400_000);
  if (!Number.isFinite(days)) return null;
  if (days <= 0) return bi('hôm nay', 'today');
  if (days === 1) return bi('hôm qua', 'yesterday');
  return bi(`${days} ngày trước`, `${days}d ago`);
}

/**
 * Rank across sources so the top of the screen is what is moving fastest,
 * whichever feed it came from. Pace (count per day) first, then raw count as
 * the tie-break; a picture beats no picture at the same score because a card
 * without one is a line of text the owner has to imagine.
 */
export function rankItems(items: TrendItem[]): TrendItem[] {
  return [...items].sort((a, b) => {
    const g = (b.perDay ?? -1) - (a.perDay ?? -1);
    if (g) return g;
    const c = (b.count ?? -1) - (a.count ?? -1);
    if (c) return c;
    return (b.thumbUrl ? 1 : 0) - (a.thumbUrl ? 1 : 0);
  });
}

/**
 * Keep the feed from being one creator's whole channel — AND from being one
 * platform's whole channel.
 *
 * WHY THE SOURCES TAKE TURNS
 *
 * rankItems sorts everything on `perDay`, but that number means views on
 * YouTube and likes on Instagram. A trending video earns views by the tens of
 * thousands a day; a very good nail-art post earns likes by the hundreds. On
 * one ladder YouTube therefore wins every rung, and Instagram — the feed a
 * nail salon actually wants to look at — was ranked out of a twelve-card
 * screen while its data sat in the table, fetched and fresh. The screen said
 * nothing was wrong because nothing had failed.
 *
 * So the sources take turns instead of competing on a scale they do not
 * share: each keeps its own ranking, and the screen is dealt round-robin.
 * A source with fewer items simply runs out and yields its remaining turns,
 * so no slot is ever wasted holding a seat. With one source present this is
 * byte-for-byte the old behaviour.
 *
 * The other two rules are unchanged: at most `perVia` items per search term
 * or hashtag, and no two cards with the same title.
 */
export function diversify(items: TrendItem[], perVia = 4, limit = 12): TrendItem[] {
  // Group by source, keeping the ranking each source arrived with.
  const lanes = new Map<string, TrendItem[]>();
  for (const it of items) {
    const k = it.source ?? '';
    lanes.set(k, [...(lanes.get(k) ?? []), it]);
  }

  const seenTitle = new Set<string>();
  const viaCount = new Map<string, number>();
  const out: TrendItem[] = [];
  const queues = [...lanes.values()];
  const cursor = queues.map(() => 0);

  // Deal one card from each lane per pass until the screen is full or every
  // lane is spent.
  let dealt = true;
  while (out.length < limit && dealt) {
    dealt = false;
    for (let i = 0; i < queues.length && out.length < limit; i += 1) {
      const q = queues[i];
      while (cursor[i] < q.length) {
        const it = q[cursor[i]];
        cursor[i] += 1;
        const t = it.title.toLowerCase();
        if (seenTitle.has(t)) continue;
        const n = viaCount.get(it.via ?? '') ?? 0;
        if (n >= perVia) continue;
        seenTitle.add(t);
        viaCount.set(it.via ?? '', n + 1);
        out.push(it);
        dealt = true;
        break;
      }
    }
  }
  return out;
}

export interface OverlayInput {
  /** The salon's own service names, busiest first. */
  services: string[];
  /** Upcoming regional events, bilingual name, with how far out. */
  events: { name: Txt; daysAway: number }[];
}

/** The shared items, annotated with what this salon sells and what is coming up. */
export function overlay(items: TrendItem[], input: OverlayInput, now = new Date()): TrendCard[] {
  const soon = input.events.filter((e) => e.daysAway >= -1 && e.daysAway <= 21);
  return items.map((it) => {
    const svc = matchService(`${it.title} ${it.text ?? ''}`, input.services);
    const ev = soon.find((e) => {
      const en = typeof e.name === 'string' ? e.name : e.name.en;
      const vi = typeof e.name === 'string' ? e.name : e.name.vi;
      const hay = it.title.toLowerCase();
      return hay.includes(en.toLowerCase()) || hay.includes(vi.toLowerCase());
    });
    return {
      ...it,
      matchesService: svc,
      matchesEvent: ev ? ev.name : null,
      countLabel: shortCount(it.count),
      perDayLabel: perDayLabel(it.perDay, it.source),
      growthLabel: growthLabel(it.growthPct, it.breakout),
      ageLabel: ageLabel(it.publishedAt, now),
    };
  });
}

interface PinTrend { keyword?: string; pct_growth_wow?: number | null }

/**
 * Pinterest's "growing keywords" answer into rising queries.
 *
 * The list is one interest facet of one market, so most of it is near the
 * trade rather than in it ("berry makeup" next to "chrome nails" for a nail
 * salon). Keywords the trade's own words appear in are shown first; the rest
 * still follow, because the adjacent aisle is exactly what a marketing board
 * is for — but capped, so it stays a garnish and not the meal.
 */
export function parsePinterest(body: unknown, industry: string | null | undefined, cap = 10, queries?: TradeQueries | null): RisingQuery[] {
  const list = (body as { trends?: PinTrend[] })?.trends;
  if (!Array.isArray(list)) return [];
  const q = queries ?? queriesFor(industry);
  const all: RisingQuery[] = list.flatMap((t) => {
    const kw = String(t?.keyword ?? '').trim();
    if (!kw) return [];
    const pct = typeof t?.pct_growth_wow === 'number' && Number.isFinite(t.pct_growth_wow) ? Math.round(t.pct_growth_wow) : null;
    return [{ query: kw, growthPct: pct, breakout: false, matchesService: null }];
  });
  const byGrowth = (a: RisingQuery, b: RisingQuery) => (b.growthPct ?? -1) - (a.growthPct ?? -1);
  const inTrade = all.filter((r) => q.mustMatch.test(r.query)).sort(byGrowth);
  const nearby = all.filter((r) => !q.mustMatch.test(r.query)).sort(byGrowth);
  return [...inTrade, ...nearby].slice(0, cap);
}

export function overlayQueries(qs: RisingQuery[], services: string[]): RisingQuery[] {
  return qs.map((q) => ({ ...q, matchesService: matchService(q.query, services) }));
}

/**
 * The keyword list a salon gets for free.
 *
 * WHY THIS EXISTS
 *
 * The two feeds that name rising SEARCHES both cost something a small agency
 * may not want to spend yet: Google Trends needs a paid DataForSEO account,
 * and Pinterest needs an app approval. Without them the whole "rising
 * keywords" strip is missing — which is most of the reason a salon opens the
 * board at all.
 *
 * But the answer is already sitting in the data. Every YouTube title and
 * Instagram caption pulled this morning is a sentence written by somebody
 * trying to be found for this trade. The phrases that recur across them ARE
 * the trade's live vocabulary, and they cost nothing extra: no new API, no
 * key, no approval, no undocumented endpoint that quietly starts returning
 * empty from a cloud IP.
 *
 * WHAT IT IS AND IS NOT
 *
 * This is NOT search volume. Nothing here says how many people typed a
 * phrase into Google. It says: of the posts doing well in this trade right
 * now, this many are about that. The screen must label it that way — calling
 * it "searches" would be a lie the numbers cannot back.
 *
 * The growth figure is honest in the same narrow way: an item's growthPct is
 * measured against the same item in yesterday's pull (see withGrowth), so a
 * phrase's growth is the median growth of the posts carrying it. A phrase
 * only earns a percentage when enough of its posts have one; otherwise it
 * shows with no number rather than a fabricated one.
 */

/** Words that carry no topic. Kept deliberately small: an over-eager stop
 *  list removes the very words that make a phrase specific ("press on").
 *  Named apart from the service-name STOP above — that one strips menu
 *  filler ("deluxe", "combo"), this one strips English filler, and merging
 *  them would quietly break both. */
const PHRASE_STOP = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'if', 'then', 'than', 'that', 'this',
  'these', 'those', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'am',
  'do', 'does', 'did', 'doing', 'have', 'has', 'had', 'will', 'would', 'can',
  'could', 'should', 'shall', 'may', 'might', 'must', 'to', 'of', 'in', 'on',
  'at', 'by', 'for', 'with', 'from', 'as', 'into', 'about', 'over', 'after',
  'before', 'you', 'your', 'yours', 'i', 'me', 'my', 'we', 'our', 'they',
  'them', 'their', 'it', 'its', 'he', 'she', 'his', 'her', 'how', 'what',
  'when', 'where', 'why', 'who', 'which', 'not', 'no', 'so', 'very', 'just',
  'get', 'got', 'make', 'makes', 'made', 'new', 'best', 'top', 'ep', 'part',
  'video', 'shorts', 'short', 'tutorial', 'diy', 'asmr', 'satisfying', 'vlog',
  'day', 'days', 'week', 'today', 'time', 'like', 'love', 'now', 'up', 'out',
  'one', 'two', 'all', 'more', 'most', 'much', 'some', 'any', 'try', 'trying',
]);

/** Title text to comparable words: lowercase, hashtags opened up, emoji and
 *  punctuation dropped, digits kept (they carry "3d", "90s"). */
function words(text: string): string[] {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[#_]/g, ' ')
    .replace(/[^\p{Letter}\p{Number}\s'-]/gu, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/^[''-]+|[''-]+$/g, ''))
    .filter(Boolean);
}

/** Every 1-, 2- and 3-word run that does not start or end on a stop word. A
 *  bigram is where the trade's real names live — "chrome nails", "cat eye",
 *  "builder gel" — so unigrams alone would flatten the list into noise. */
function phrasesOf(text: string): string[] {
  const w = words(text);
  const out: string[] = [];
  for (let n = 1; n <= 3; n += 1) {
    for (let i = 0; i + n <= w.length; i += 1) {
      const run = w.slice(i, i + n);
      if (PHRASE_STOP.has(run[0]) || PHRASE_STOP.has(run[run.length - 1])) continue;
      if (run.some((x) => x.length < 2)) continue;
      out.push(run.join(' '));
    }
  }
  return out;
}

function median(ns: number[]): number | null {
  if (!ns.length) return null;
  const s = [...ns].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}

export interface MinedPhrase extends RisingQuery {
  /** How many of this morning's posts carry the phrase. The honest unit. */
  posts: number;
}

/**
 * Mine the trade's live vocabulary out of the items already pulled.
 *
 * `seeds` are the terms we searched WITH (queriesFor().youtube / hashtags):
 * every result contains them by construction, so counting them would put our
 * own search box at the top of the list every single day.
 */
export function minePhrases(
  items: TrendItem[],
  opts: { seeds?: string[]; minPosts?: number; limit?: number } = {},
): MinedPhrase[] {
  const minPosts = opts.minPosts ?? 3;
  const limit = opts.limit ?? 12;
  const seedSet = new Set((opts.seeds ?? []).map((t) => words(t).join(' ')).filter(Boolean));

  // Count DISTINCT items per phrase, not raw occurrences: one title that says
  // "chrome" five times is one post about chrome, not five.
  const posts = new Map<string, number>();
  const growth = new Map<string, number[]>();
  for (const it of items) {
    const seen = new Set(phrasesOf(it.title));
    for (const p of seen) {
      if (seedSet.has(p)) continue;
      posts.set(p, (posts.get(p) ?? 0) + 1);
      if (typeof it.growthPct === 'number' && Number.isFinite(it.growthPct)) {
        growth.set(p, [...(growth.get(p) ?? []), it.growthPct]);
      }
    }
  }

  const kept = [...posts.entries()].filter(([, n]) => n >= minPosts);

  // A phrase wholly inside a longer phrase that appears just as often is the
  // same finding twice — keep the longer, more specific one ("chrome nails"
  // over "chrome"), drop the fragment.
  const byLength = [...kept].sort((a, b) => b[0].length - a[0].length);
  const chosen: [string, number][] = [];
  for (const [phrase, n] of byLength) {
    const swallowed = chosen.some(([longer, ln]) => longer.includes(phrase) && ln >= n);
    if (!swallowed) chosen.push([phrase, n]);
  }

  return chosen
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([query, n]) => {
      const gs = growth.get(query) ?? [];
      // One post's growth is that post's story, not the phrase's. Two is the
      // fewest that can disagree, which is what makes a median mean anything.
      const g = gs.length >= 2 ? median(gs) : null;
      return {
        query,
        growthPct: g != null && g > 0 ? g : null,
        breakout: false,
        matchesService: null,
        posts: n,
      };
    });
}

/** A snapshot older than this is shown with a warning rather than as today's. */
export const STALE_AFTER_HOURS = 36;

/** True when a pull for this scope should run now: never today yet, or older than a day. */
export function needsRefresh(fetchedAt: Date | string | null | undefined, now = new Date()): boolean {
  if (!fetchedAt) return true;
  const t = typeof fetchedAt === 'string' ? Date.parse(fetchedAt) : fetchedAt.getTime();
  if (!Number.isFinite(t)) return true;
  return now.getTime() - t >= 20 * 3_600_000;
}
