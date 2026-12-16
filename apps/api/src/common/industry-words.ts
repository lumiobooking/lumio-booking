/**
 * rt429 — THE SALON'S OWN WORDS IN WHAT THE SERVER SENDS.
 *
 * The screens already speak each trade's language (web lib/ui-industry.ts): a massage studio
 * sees "therapist", a clinic "dentist". The confirmation emails, texts and notices the SERVER
 * writes still said "Technician" and "assigned by the salon" — nail words — to a massage
 * client (An Sen). The same rules, copied from the web file so both sides agree, now rewrite
 * the server's own labels. NAIL is the identity: nothing changes for a nail salon.
 *
 * Never touched: %placeholders% and {placeholders}, and the names passed in (salon, client,
 * staff, services). Keep this table in step with web/src/lib/ui-industry.ts.
 */
export type IndustryKey = 'NAIL' | 'LASH' | 'HAIR' | 'SPA' | 'MASSAGE' | 'DENTAL' | 'RESTAURANT' | 'FAST_FOOD' | 'CAFE' | 'REAL_ESTATE' | 'SERVICE';
const KEYS = new Set<string>(['NAIL', 'LASH', 'HAIR', 'SPA', 'MASSAGE', 'DENTAL', 'RESTAURANT', 'FAST_FOOD', 'CAFE', 'REAL_ESTATE', 'SERVICE']);
const asKey = (k: unknown): IndustryKey => (typeof k === 'string' && KEYS.has(k.toUpperCase()) ? (k.toUpperCase() as IndustryKey) : 'NAIL');

type Pair = [from: string, to: string];

/** The words every non-nail trade swaps, given its own nouns. */
function nouns(o: { staffVi: string; venueVi: string; staffEn: string; staffsEn: string; venueEn: string; venuesEn: string }): Pair[] {
  return [
    ['tiệm nail', o.venueVi], ['thợ nail', o.staffVi], ['đội thợ', `đội ${o.staffVi}`], ['thợ', o.staffVi], ['tiệm', o.venueVi],
    ['nail salons', o.venuesEn], ['nail salon', o.venueEn], ['nail technicians', o.staffsEn], ['nail technician', o.staffEn],
    ['nail techs', o.staffsEn], ['nail tech', o.staffEn],
    ['technicians', o.staffsEn], ['technician', o.staffEn], ['techs', o.staffsEn], ['tech', o.staffEn],
    ['salons', o.venuesEn], ['salon', o.venueEn],
  ];
}
const food = (venueVi: string, venueEn: string, venuesEn: string): Pair[] => [
  ...nouns({ staffVi: 'nhân viên', venueVi, staffEn: 'staff member', staffsEn: 'staff', venueEn, venuesEn }),
  ['đặt lịch', 'đặt bàn'], ['lịch hẹn', 'lịch đặt bàn'], ['appointments', 'reservations'], ['appointment', 'reservation'],
  ['clients', 'guests'], ['client', 'guest'],
];

const RULES: Record<IndustryKey, Pair[]> = {
  NAIL: [],
  LASH: [['tiệm nail', 'tiệm mi'], ['thợ nail', 'thợ mi'], ['nail salons', 'lash studios'], ['nail salon', 'lash studio'], ['nail techs', 'lash artists'], ['nail tech', 'lash artist']],
  HAIR: [['tiệm nail', 'tiệm tóc'], ['thợ nail', 'thợ tóc'], ['nail salons', 'hair salons'], ['nail salon', 'hair salon'],
    ['nail techs', 'stylists'], ['nail tech', 'stylist'], ['technicians', 'stylists'], ['technician', 'stylist'], ['techs', 'stylists'], ['tech', 'stylist']],
  SPA: [...nouns({ staffVi: 'kỹ thuật viên', venueVi: 'spa', staffEn: 'therapist', staffsEn: 'therapists', venueEn: 'spa', venuesEn: 'spas' }),
    ['ghế', 'phòng'], ['chairs', 'rooms'], ['chair', 'room']],
  MASSAGE: [...nouns({ staffVi: 'kỹ thuật viên', venueVi: 'tiệm', staffEn: 'therapist', staffsEn: 'therapists', venueEn: 'studio', venuesEn: 'studios' }).filter(([f]) => f !== 'tiệm'),
    ['ghế', 'phòng'], ['chairs', 'rooms'], ['chair', 'room']],
  DENTAL: [...nouns({ staffVi: 'bác sĩ', venueVi: 'phòng khám', staffEn: 'dentist', staffsEn: 'dentists', venueEn: 'clinic', venuesEn: 'clinics' }),
    ['khách vãng lai', 'bệnh nhân không hẹn'], ['khách hàng', 'bệnh nhân'], ['khách', 'bệnh nhân'], ['lịch hẹn', 'lịch khám'],
    ['customers', 'patients'], ['customer', 'patient'], ['clients', 'patients'], ['client', 'patient']],
  RESTAURANT: food('nhà hàng', 'restaurant', 'restaurants'),
  FAST_FOOD: food('quán', 'eatery', 'eateries'),
  CAFE: food('quán', 'café', 'cafés'),
  REAL_ESTATE: [...nouns({ staffVi: 'môi giới', venueVi: 'văn phòng', staffEn: 'agent', staffsEn: 'agents', venueEn: 'office', venuesEn: 'offices' }),
    ['lịch hẹn', 'lịch tư vấn'], ['appointments', 'consultations'], ['appointment', 'consultation']],
  SERVICE: nouns({ staffVi: 'nhân viên', venueVi: 'cửa hàng', staffEn: 'staff member', staffsEn: 'staff', venueEn: 'business', venuesEn: 'businesses' }),
};

const BOUND = '[\\p{L}\\p{M}\\p{N}]';
const compiled = new Map<IndustryKey, { re: RegExp; map: Map<string, string> } | null>();
function compile(k: IndustryKey) {
  if (compiled.has(k)) return compiled.get(k)!;
  const pairs = RULES[k] ?? [];
  if (!pairs.length) { compiled.set(k, null); return null; }
  const map = new Map(pairs.map(([f, t]) => [f.toLowerCase(), t]));
  const alts = [...map.keys()].sort((a, b) => b.length - a.length).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  // No lookbehind: Safari before 16.4 (older salon iPads) cannot parse it, and
  // a regex that fails to compile would take every screen down with it. The
  // character before the word is captured instead and put back.
  const c = { re: new RegExp(`(^|[^${BOUND.slice(1, -1)}])(${alts.join('|')})(?!${BOUND})`, 'giu'), map };
  compiled.set(k, c);
  return c;
}

/**
 * Rewrite one label into an industry's words. Pure; exported for tests.
 *
 * Two things are never touched: {placeholders} ("{salon}" is a slot the page
 * fills, not a word), and proper names — the business's own name. "Lumio
 * Salon" is a name; a clinic called that is still called that.
 */
export function industryText(text: string, industry: unknown, names: string[] = []): string {
  const k = asKey(industry);
  if (!text || k === 'NAIL') return text;
  const c = compile(k);
  if (!c) return text;
  const keep = keepPattern(names);
  return text.split(keep).map((part, i) => (i % 2 === 1 ? part : rewrite(part, c))).join('');
}

const keepCache = new Map<string, RegExp>();
function keepPattern(names: string[]): RegExp {
  const clean = [...new Set(names.map((n) => String(n ?? '').trim()).filter((n) => n.length >= 2))].sort((a, b) => b.length - a.length);
  const key = clean.join('\u0001');
  let re = keepCache.get(key);
  if (!re) {
    const alts = ['<[^<>]*>', 'https?://\\S+', '\\{[^{}]*\\}', '%[A-Za-z0-9_]+%', ...clean.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))];
    re = new RegExp(`(${alts.join('|')})`, 'giu');
    keepCache.set(key, re);
  }
  re.lastIndex = 0;
  return re;
}

function rewrite(text: string, c: { re: RegExp; map: Map<string, string> }): string {
  return text.replace(c.re, (_all, pre: string, m: string) => {
    const to = c.map.get(m.toLowerCase()) ?? m;
    if (m.length > 1 && m === m.toUpperCase() && m !== m.toLowerCase()) return pre + to.toUpperCase();
    const first = m.charAt(0);
    return pre + (first !== first.toLowerCase() ? to.charAt(0).toUpperCase() + to.slice(1) : to);
  });
}

