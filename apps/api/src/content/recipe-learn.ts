/**
 * rt613 — THE LIBRARY GROWS BY ITSELF, ONCE A MONTH.
 *
 * Twenty-eight hand-made looks will look tired in a year. Once a month a model
 * is asked for a few NEW layouts, written in the same recipe data the
 * hand-made ones use. Nothing it writes is trusted:
 *   1. each proposal is rebuilt and checked by recipe-check (a layout cannot
 *      carry words of its own, leave the sheet, or hide the headline);
 *   2. each survivor is DRAWN on a sample photo by the API itself;
 *   3. a vision model looks at the drawings and marks them; only the best few,
 *      without a defect and above the pass mark, are kept;
 *   4. a kept look is offered as ONE of a post's three designs on some days —
 *      two proven looks always stand beside it, and the post's own second
 *      look (rt609) can still pass it over.
 * Cost by construction: one text call and one vision call a MONTH for the
 * whole platform (not per salon), marked before it runs so it cannot repeat.
 *
 * What this is not: it does not read Canva, Pinterest or any website. The
 * model works from what it knows and from the principles below. Pure file.
 */
import { checkRecipe, type CheckedRecipe } from './recipe-check';
import { stripFlags } from './no-flags';

export const LEARNED_KEY = 'design.recipes.learned';
export const LEARN_RUN_KEY = 'design.recipes.learned.month';
export const LEARN_ACTION = 'design.recipes_learned';
/** asked for a month · kept a month at most · kept in all (the oldest leave) · the mark a drawing must reach */
export const PROPOSE = 6; export const ADMIT = 3; export const KEEP = 18; export const PASS_SCORE = 8;

/** A trade's manner; a learned look says which manners it suits. */
export const GROUPS = ['NAIL', 'BEAUTY', 'CALM', 'FOOD', 'CAFE', 'CLEAN'] as const;
export type Group = (typeof GROUPS)[number];
const GROUP_OF: Record<string, Group> = { NAIL: 'NAIL', LASH: 'BEAUTY', HAIR: 'BEAUTY', SPA: 'CALM', MASSAGE: 'CALM', RESTAURANT: 'FOOD', FAST_FOOD: 'FOOD', CAFE: 'CAFE' };
export function groupOf(tradeKey: unknown): Group { return GROUP_OF[String(tradeKey ?? '').toUpperCase()] ?? 'CLEAN'; }

export interface Learned { recipe: CheckedRecipe; groups: Group[]; month: string; score: number }

export function monthOf(d: Date): string { return d.toISOString().slice(0, 7); }

/** One hand-made recipe, shown to the model as the form to write in. */
export const EXAMPLE = {
  key: 'ticket', name: { vi: 'Thẻ mời', en: 'Invitation card' }, photos: [1, 1], seal: [0.84, 0.14], sealWide: [0.14, 0.26],
  layers: [
    { k: 'photo', x: 0, y: 0, w: 1080, h: 1350 }, { k: 'scrim', side: 'bottom', size: 600, a: 0.42 },
    { k: 'rect', c: 'cream', x: 90, y: 810, w: 900, h: 440, r: 20 }, { k: 'rect', c: 'ink', stroke: 2, x: 110, y: 830, w: 860, h: 400, r: 10 },
    { k: 'text', role: 'salon', face: 'mono', c: 'accentDeep', x: 150, y: 866, w: 780, h: 36, max: 22, lines: 1, align: 'center', cas: 'upper', track: 0.22 },
    { k: 'text', role: 'headline', face: 'soft', c: 'ink', x: 150, y: 916, w: 780, h: 190, max: 78, lines: 2, align: 'center', valign: 'middle' },
    { k: 'wave', x: 440, y: 1128, w: 200, c: 'accent', t: 5 },
    { k: 'text', role: 'cta', face: 'bodyBold', c: 'ink', x: 150, y: 1156, w: 780, h: 46, max: 30, lines: 1, align: 'center', arrow: true },
  ],
  wide: [
    { k: 'photo', x: 0, y: 0, w: 1200, h: 900 },
    { k: 'rect', c: 'cream', x: 640, y: 140, w: 490, h: 620, r: 18 }, { k: 'rect', c: 'ink', stroke: 2, x: 658, y: 158, w: 454, h: 584, r: 10 },
    { k: 'text', role: 'salon', face: 'mono', c: 'accentDeep', x: 690, y: 200, w: 390, h: 34, max: 20, lines: 1, align: 'center', cas: 'upper', track: 0.2 },
    { k: 'text', role: 'headline', face: 'soft', c: 'ink', x: 690, y: 256, w: 390, h: 320, max: 62, lines: 5, align: 'center', valign: 'middle' },
    { k: 'wave', x: 795, y: 600, w: 180, c: 'accent', t: 5 },
    { k: 'text', role: 'cta', face: 'bodyBold', c: 'ink', x: 690, y: 640, w: 390, h: 44, max: 28, lines: 1, align: 'center', arrow: true },
  ],
};

export const LEARN_SYSTEM = 'You are a senior social-media designer who writes post layouts as data for a rendering engine. Reply with ONE JSON array only, no prose.';

/** The brief. `taken` are the keys already in use (a new look needs a new key and a different idea). Pure. */
export function learnQuestion(taken: string[]): string {
  return [
    `Design ${PROPOSE} NEW layouts for social posts of small local businesses (nail salons, lash and hair studios, spas, restaurants, cafés, clinics). Each layout is a "recipe": layers drawn in order on a 1080×1350 sheet ("layers") and the same idea on a 1200×900 sheet ("wide").`,
    'What looks current: things that look made by hand (tape, paper labels, cut-out type, slight tilts of 1–4 degrees), archive and scrapbook feeling, bold condensed capitals against soft serif italics, checks and plaid, one confident block of colour, colour taken from the photo itself, the photo large and the work in it never covered. Avoid: centred text on a plain gradient, thin grey type, anything that looks like a stock template.',
    'LAYERS you may use (all numbers are pixels on the sheet unless said):',
    '- {k:"fill",c} whole sheet · {k:"grain",a:0.03-0.09} paper grain',
    '- {k:"photo",x,y,w,h, i?:0-2, shape?:"rect"|"round"|"arch"|"circle"|"pill", r?, rot?:-12..12, shadow?:true, border?, borderC?, blur?, dim?:0-0.6, zoom?:1-2.5, polaroid?:true}',
    '- {k:"rect",c,x,y,w,h, r?, rot?, a?:0.05-1, stroke?} · {k:"ring",x,y,r,c,w?} · {k:"dot",x,y,r,c} · {k:"star",x,y,r,c}',
    '- {k:"scrim",side:"bottom"|"top"|"left",size,a?} a dark fade over a photo so light type reads',
    '- {k:"tape",x,y,w,rot?} · {k:"wave",x,y,w,c,t?} · {k:"zigzag",x,y,w,c} · {k:"checker",x,y,w,h,n,c1,c2} · {k:"plaid",x,y,w,h,c,c2} · {k:"holes",x,y,h,n,c}',
    '- {k:"text",role,face,c,x,y,w,h,max, min?, lines?, lh?, align?:"left"|"center"|"right", valign?:"top"|"middle"|"bottom", cas?:"upper"|"lower", track?:0-0.4, rot?, shadow?:true, outline?, chip?:colour, arrow?:true}. The box x,y,w,h is where the words are fitted; "max" is the largest size in px. "chip" puts a block of colour behind each line.',
    'role is ONLY one of "headline","cta","salon","link" — the post supplies the words; you cannot write any text yourself. face is one of "display" (condensed capitals),"soft","softItalic","fine","fineItalic" (serifs),"body","bodyBold","mono","hand" (handwriting).',
    'A colour c is a named tone or a #RRGGBB hex. Tones: "accent","accentDeep","accentSoft","onAccent" (reads on accent) — the shop\'s colour; "tone","toneDeep" — a pale and a deep colour taken from the photo; "paper","ink","cream","white","black".',
    'RULES (a layout that breaks one is thrown away):',
    '- each sheet has at least one photo, and "headline", "salon" and "cta" exactly once; "link" at most once',
    '- every text box stays 40px inside the sheet; on the wide sheet every text box stays between y=112 and y=788 (a phone crops the rest)',
    '- headline max ≥ 64 on the feed sheet and ≥ 54 on the wide sheet; no text max below 20 (18 on wide)',
    '- type must be readable: dark on light, light on dark; put a scrim, a chip or a block behind type that sits on a photo; never put type or a shape over the middle of the main photo',
    '- "photos":[min,max] with max ≤ 3; a photo layer\'s i must be below max; most layouts should need only 1 photo',
    '- "seal":[x,y] and "sealWide":[x,y] as shares 0–1 of the sheet: a free spot ON the photo, away from all type, for a small round seasonal badge (sealWide y between 0.24 and 0.76)',
    '- at most 20 layers a sheet. "key": a new lower-case slug. "name": {"vi","en"} a short plain name. "groups": which of ["NAIL","BEAUTY","CALM","FOOD","CAFE","CLEAN"] it suits (CALM = spas, CLEAN = clinics and services).',
    `Keys already used (do not reuse, and do not repeat these ideas): ${taken.join(', ')}.`,
    'The form, as one existing recipe:', JSON.stringify(EXAMPLE),
    `Return a JSON array of ${PROPOSE} objects in exactly that form, each with an added "groups" array. Make the ${PROPOSE} clearly different from each other.`,
  ].join('\n');
}

/** The proposals in the model's reply: the first JSON array found, at most twice what was asked. Pure. */
export function parseProposals(text: unknown): unknown[] {
  const s = String(text ?? ''); const a = s.indexOf('['); const b = s.lastIndexOf(']');
  if (a < 0 || b <= a) return [];
  try { const v = JSON.parse(s.slice(a, b + 1)); return Array.isArray(v) ? v.slice(0, PROPOSE * 2) : []; } catch { return []; }
}

const groupsOf = (v: unknown): Group[] => [...new Set((Array.isArray(v) ? v : []).filter((g): g is Group => (GROUPS as readonly string[]).includes(String(g))))];

/** The proposals that may be drawn: checked, with a new key and at least one manner they suit. Pure. */
export function usable(proposals: unknown[], taken: ReadonlySet<string>): { recipe: CheckedRecipe; groups: Group[] }[] {
  const seen = new Set(taken); const out: { recipe: CheckedRecipe; groups: Group[] }[] = [];
  for (const p of proposals) {
    const c = checkRecipe(p, seen); const groups = groupsOf((p as { groups?: unknown } | null)?.groups);
    if (!c.ok || !groups.length) continue;
    seen.add(c.recipe.key); out.push({ recipe: c.recipe, groups });
  }
  return out.slice(0, PROPOSE);
}

export const MARK_SYSTEM = 'You are a senior social-media designer reviewing layout templates. Reply with ONE JSON object only.';
export function markQuestion(n: number): string {
  return `These are ${n} layout templates (numbered 0 to ${n - 1}, in the order sent), each drawn with sample words on a sample photo. Would a professional designer be content to publish posts in this layout for a small local business? Mark each:\n`
    + '- "score" 1-10: the photo is the hero and nothing covers its subject; every line of type is easy to read; the composition is balanced and deliberate; it looks current and made by a person, not a stock template.\n'
    + '- "bad": true for a real defect — type or a shape over the subject, type hard to read or overlapping other type or cut off, large empty areas, a clumsy or broken composition.\n'
    + 'Be strict: 8 or more means you would use it as it is.\n'
    + `Return JSON: {"designs":[{"score":n,"bad":true|false} × ${n}]}`;
}

/** The marks for `n` drawings, or null when the reply cannot be read. Pure. */
export function parseMarks(text: unknown, n: number): { score: number; bad: boolean }[] | null {
  const m = /\{[\s\S]*\}/.exec(String(text ?? ''));
  if (!m || n < 1) return null;
  let o: { designs?: unknown }; try { o = JSON.parse(m[0]); } catch { return null; }
  const list = Array.isArray(o?.designs) ? (o.designs as { score?: unknown; bad?: unknown }[]) : [];
  if (list.length !== n) return null;
  const out = list.map((d) => ({ score: Number(d?.score), bad: d?.bad === true }));
  return out.some((d) => !Number.isFinite(d.score) || d.score < 1 || d.score > 10) ? null : out;
}

/** Which drawings are kept: no defect, at or above the pass mark, the best few. Pure. */
export function admitted<T>(items: T[], marks: { score: number; bad: boolean }[]): { item: T; score: number }[] {
  return items.map((item, i) => ({ item, score: marks[i]?.score ?? 0, bad: marks[i]?.bad ?? true }))
    .filter((x) => !x.bad && x.score >= PASS_SCORE).sort((a, b) => b.score - a.score).slice(0, ADMIT).map(({ item, score }) => ({ item, score }));
}

/** The stored library, read back: every recipe is checked AGAIN, so a stored one that no longer passes is simply not offered. Pure. */
export function cleanLearned(raw: unknown): Learned[] {
  const out: Learned[] = []; const seen = new Set<string>();
  for (const x of Array.isArray(raw) ? raw : []) {
    const c = checkRecipe((x as { recipe?: unknown } | null)?.recipe, seen); const groups = groupsOf((x as { groups?: unknown } | null)?.groups);
    if (!c.ok || !groups.length) continue;
    seen.add(c.recipe.key);
    out.push({ recipe: { ...c.recipe, name: { vi: stripFlags(c.recipe.name.vi), en: stripFlags(c.recipe.name.en) } }, groups, month: /^\d{4}-\d{2}$/.test(String((x as { month?: unknown }).month)) ? String((x as { month?: unknown }).month) : '', score: Number((x as { score?: unknown }).score) || 0 });
  }
  return out.slice(0, KEEP);
}

/**
 * A post's three looks, with a learned one in the last place on one day in
 * three — when the trade has learned looks and the post has the photos. Two
 * proven looks always stay. `index` is the day. Pure.
 */
export function withLearned<T extends { recipe: string; name: string }>(options: T[], learned: Learned[], tradeKey: unknown, photos: number, index: number): (T | (T & { data: CheckedRecipe }))[] {
  const g = groupOf(tradeKey);
  const fit = learned.filter((l) => l.groups.includes(g) && photos >= l.recipe.photos[0] && !options.some((o) => o.recipe === l.recipe.key));
  if (options.length < 3 || !fit.length || index % 3 !== 0) return options;
  const l = fit[Math.floor(index / 3) % fit.length];
  return [...options.slice(0, -1), { ...options[options.length - 1], recipe: l.recipe.key, name: l.recipe.name.vi, data: l.recipe }];
}
