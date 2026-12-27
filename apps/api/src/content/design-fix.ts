/**
 * rt698 — FIX WHAT IS WRONG, AND ONLY THAT.
 *
 * Until now a design had one remedy: "Thiết kế lại", which draws the whole post again in another look. So a staff
 * member who saw one wrong word on a picture, or one clip that should not be in a reel, lost a design they liked to
 * get it fixed. This is the other remedy, kept apart from the first: the staff write what is wrong in a sentence;
 * the machine finds the part they mean and changes THAT part of the post's design; everything else — the look, the
 * layout, the reel's cut, its seed, the photos, the other words — is carried over untouched and the same design is
 * drawn again with the correction in it.
 *
 * What can be corrected is what a design is made of: its words (headline, invitation, service tag, rating line, the
 * reel's lines, the sheets of a word album or a before/after album), its accent colour, a reel's music, and which
 * clips a reel uses and which comes first. A request for another look is not a correction: it is answered with
 * nothing changed and a pointer to "Thiết kế lại toàn bộ".
 *
 * This file is pure: what can be fixed in a design, the question put to the model, reading its answer, and applying
 * the corrections. Every corrected word is checked the way a written one is (the shop's language, length, no flags).
 */
import { wrongLanguage, type PostLang } from './lang-guard';
import { cleanStory } from './reel-story';
import { cleanAlbum, cleanBeforeAfter } from './text-album';

export const FIX_ACTION = 'content.design_fix';
/** A shop's corrections in a day that may go to the model (a correction the machine reads itself — "A" thành "B" — is not counted). */
export const FIXES_PER_DAY = 40;

type Spec = Record<string, unknown>;
type Path = (string | number)[];
/** One piece of wording in a design that can be corrected. */
export interface FixField { id: string; where: string; text: string; path: Path; max: number; removable: boolean }
export interface FixClip { id: string; assetId: string; what: string }
export interface FixChange { id?: string; text?: string; remove?: boolean; accent?: string; music?: boolean; clip?: string; do?: 'first' | 'remove' }
export interface FixAsk { understood: string; changes: FixChange[]; cannot: string }

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const get = (o: unknown, path: Path): unknown => path.reduce<unknown>((a, k) => (a && typeof a === 'object' ? (a as Record<string | number, unknown>)[k] : undefined), o);
function set(o: Spec, path: Path, value: unknown) { let a: Record<string | number, unknown> = o; for (const k of path.slice(0, -1)) a = a[k] as Record<string | number, unknown>; a[path[path.length - 1]] = value; }
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null)) as T;
/** flags are never put on a design (two regional-indicator letters make one) */
const noFlags = (s: string) => s.replace(/[\u{1F1E6}-\u{1F1FF}]{2}/gu, '').replace(/\s+/g, ' ').trim();

/** Every piece of wording this design carries, in the order a person reads it. Pure. */
export function fixFields(spec: Spec | null | undefined): FixField[] {
  const s = spec ?? {}; const out: FixField[] = []; let n = 0;
  const add = (where: string, path: Path, max: number, removable = false) => { const text = str(get(s, path)).trim(); if (text) { n += 1; out.push({ id: `f${n}`, where, text, path, max, removable }); } };
  const album = cleanAlbum(s.text); const ba = cleanBeforeAfter(s.ba);
  if (album) {
    // (the lengths are the ones a stored album is held to — a longer word would be cut off when it is drawn)
    add('dòng nhỏ trên cùng của album', ['text', 'kicker'], 28); add('tiêu đề album', ['text', 'title'], 44); add('dòng phụ của album', ['text', 'sub'], 90);
    album.panels.forEach((p, i) => { add(`trang ${i + 2}: nhãn`, ['text', 'panels', i, 'label'], 28); add(`trang ${i + 2}: chữ lớn`, ['text', 'panels', i, 'word'], 18); p.points.forEach((_, j) => add(`trang ${i + 2}: ý ${j + 1}`, ['text', 'panels', i, 'points', j], 60)); });
    add('câu kết của album', ['text', 'close'], 110);
  } else if (ba) {
    add('câu hỏi (trang 1)', ['ba', 'question'], 90); add('dòng dẫn (trang 1)', ['ba', 'lead'], 70);
    ba.steps.forEach((_, i) => { add(`bước ${i + 1}: tên`, ['ba', 'steps', i, 'head'], 26); add(`bước ${i + 1}: mô tả`, ['ba', 'steps', i, 'line'], 70); });
  } else {
    add('tiêu đề trên thiết kế', ['headline'], 90); add('lời mời (nút hành động)', ['sub'], 40);
    if (s.kind === 'reel') {
      add('nhãn dịch vụ', ['tag'], 48, true); add('dòng đánh giá ở cuối video', ['proof'], 64, true);
      const story = cleanStory(s.story); (story?.lines ?? []).forEach((_, i) => add(`dòng chữ ${i + 1} trong video`, ['story', 'lines', i], 52, true));
    }
  }
  return out;
}

/** The clips and photos a reel is cut from, in order (only a reel's sources can be dropped or moved). Pure. */
export function fixClips(spec: Spec | null | undefined, assets: readonly { id: string; mediaType?: string | null; category?: string | null }[] = []): FixClip[] {
  const s = spec ?? {}; if (s.kind !== 'reel' || !Array.isArray(s.assetIds)) return [];
  return (s.assetIds as unknown[]).map(String).map((assetId, i) => { const a = assets.find((x) => String(x.id) === assetId); return { id: `c${i + 1}`, assetId, what: `${a?.mediaType === 'video' ? 'clip' : 'ảnh'} thứ ${i + 1}${a?.category ? ` (${a.category})` : ''}` }; });
}

/**
 * A correction the machine can read without asking a model: `"A" thành "B"` (also → , -> , bằng, to). Every field
 * that holds A gets B in its place. Null when the sentence is not of that shape or no field holds A. Pure.
 */
export function quickFix(prompt: string, fields: readonly FixField[]): FixAsk | null {
  const m = /["“'‘]([^"”'’]{1,90})["”'’]\s*(?:thành|thanh|bằng|sang|→|->|=>|to|with)\s*["“'‘]([^"”'’]{0,90})["”'’]/iu.exec(prompt);
  if (!m) return null; const a = m[1].trim(); const b = m[2].trim(); if (!a || a === b) return null;
  const esc = a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); const re = new RegExp(esc, 'giu');
  const changes: FixChange[] = fields.filter((f) => f.text.toLowerCase().includes(a.toLowerCase())).map((f) => ({ id: f.id, text: f.text.replace(re, b).replace(/\s+/g, ' ').trim() }));
  return changes.length ? { understood: `Đổi "${a}" thành "${b}".`, changes, cannot: '' } : null;
}

export const FIX_SYSTEM = [
  'You correct ONE detail of an already designed social post (a picture or a short video) for a small local business. A staff member tells you, in Vietnamese or English, what is wrong.',
  'You are given the design\'s pieces of wording (each with an id), and for a video its clips (each with an id), its accent colour and whether it has music.',
  'Change ONLY what the staff member asks for. Never touch a piece they did not point at. Never restyle, rephrase or "improve" anything else.',
  'A corrected piece of wording stays in the language of the business\'s customers (given below) even when the staff member writes in Vietnamese; keep its length close to the original; no flags, no prices or promises the staff member did not give.',
  'If they ask for another look, layout, template, font, effect, a different photo on a picture post, or anything that is not in the lists you were given, do not guess: leave "changes" empty and say so in "cannot".',
  'Reply with ONE JSON object and nothing else: {"understood":"<one short sentence in Vietnamese saying what you will correct>","changes":[...],"cannot":"<in Vietnamese: what they asked that cannot be corrected here, or empty>"}',
  'A change is one of: {"id":"f2","text":"<the corrected wording>"} | {"id":"f3","remove":true} | {"accent":"#RRGGBB"} | {"music":false} | {"clip":"c2","do":"remove"} | {"clip":"c3","do":"first"}.',
].join('\n');

/** What the model is told about this design and what the staff wrote. Pure. */
export function fixQuestion(o: { shop: string; trade: string; language: string; kind: string; fields: readonly FixField[]; clips: readonly FixClip[]; accent: string; music: boolean | null; prompt: string }): string {
  return [
    `Business: ${o.shop} — ${o.trade}. Its customers read: ${o.language}.`,
    `The post is ${o.kind}.`,
    'Wording on the design:', ...o.fields.map((f) => `${f.id} [${f.where}${f.removable ? '; may be removed' : ''}]: ${JSON.stringify(f.text)}`),
    ...(o.clips.length ? ['Clips, in order:', ...o.clips.map((c) => `${c.id}: ${c.what}`)] : []),
    `Accent colour: ${o.accent || 'unknown'}.${o.music === null ? '' : ` Music: ${o.music ? 'on' : 'off'}.`}`,
    `The staff member wrote: ${JSON.stringify(o.prompt)}`,
  ].join('\n');
}

/** The model's answer, read strictly: one JSON object; anything that is not a known change is dropped. Null when it cannot be read. Pure. */
export function parseFix(text: string): FixAsk | null {
  const a = text.indexOf('{'); const b = text.lastIndexOf('}'); if (a < 0 || b <= a) return null;
  let raw: unknown; try { raw = JSON.parse(text.slice(a, b + 1)); } catch { return null; }
  const r = raw as { understood?: unknown; changes?: unknown; cannot?: unknown } | null; if (!r || typeof r !== 'object') return null;
  const changes: FixChange[] = [];
  for (const c of (Array.isArray(r.changes) ? r.changes : []).slice(0, 12) as Record<string, unknown>[]) {
    if (!c || typeof c !== 'object') continue;
    if (typeof c.id === 'string' && /^f\d{1,3}$/.test(c.id)) { if (c.remove === true) changes.push({ id: c.id, remove: true }); else if (typeof c.text === 'string') changes.push({ id: c.id, text: c.text }); }
    else if (typeof c.accent === 'string' && /^#[0-9a-f]{6}$/i.test(c.accent.trim())) changes.push({ accent: c.accent.trim().toUpperCase() });
    else if (typeof c.music === 'boolean') changes.push({ music: c.music });
    else if (typeof c.clip === 'string' && /^c\d{1,2}$/.test(c.clip) && (c.do === 'first' || c.do === 'remove')) changes.push({ clip: c.clip, do: c.do });
  }
  return { understood: str(r.understood).slice(0, 240), changes, cannot: str(r.cannot).slice(0, 300) };
}

const LANG_VI: Record<string, string> = { vi: 'tiếng Việt', en: 'tiếng Anh', fr: 'tiếng Pháp' };

/**
 * The design with the corrections in it — and nothing else moved. Returns the new spec, what was corrected and what
 * was refused (each said in Vietnamese, for the person who asked). A picture post is pinned to the look it wears now,
 * so drawing it again gives the same design (`pinOf`). With nothing to correct the spec comes back as it was. Pure.
 */
export function applyFix(spec: Spec, ask: FixAsk, lang: PostLang, shopName?: string | null): { spec: Spec; applied: string[]; skipped: string[] } {
  const next = clone(spec); const fields = fixFields(spec); const applied: string[] = []; const skipped: string[] = [];
  const reel = spec.kind === 'reel'; const dropLines: number[] = [];
  for (const c of ask.changes) {
    if (c.id) {
      const f = fields.find((x) => x.id === c.id); if (!f) { skipped.push(`Không tìm thấy phần chữ "${c.id}".`); continue; }
      if (c.remove) {
        if (!f.removable) { skipped.push(`Không bỏ được ${f.where}: thiết kế cần có phần này.`); continue; }
        if (f.path[0] === 'story') dropLines.push(Number(f.path[2])); else { delete (next as Record<string, unknown>)[String(f.path[0])]; applied.push(`Bỏ ${f.where}: "${f.text}"`); }
        continue;
      }
      const text = noFlags(String(c.text ?? '')); if (!text || text === f.text) continue;
      if (text.length > f.max) { skipped.push(`${f.where}: chữ mới dài quá (${text.length} ký tự, tối đa ${f.max}).`); continue; }
      if (wrongLanguage(text, lang, shopName)) { skipped.push(`${f.where}: chữ mới không đúng ngôn ngữ của tiệm (${LANG_VI[lang] ?? lang}).`); continue; }
      set(next, f.path, text); applied.push(`Sửa ${f.where}: "${f.text}" → "${text}"`);
    } else if (c.accent) {
      if (String(spec.accent ?? '').toUpperCase() !== c.accent) { next.accent = c.accent; applied.push(`Đổi màu nhấn thành ${c.accent}`); }
    } else if (typeof c.music === 'boolean') {
      if (!reel) { skipped.push('Bài ảnh không có nhạc.'); continue; }
      if ((spec.music !== false) !== c.music) { next.music = c.music; applied.push(c.music ? 'Bật nhạc nền' : 'Tắt nhạc nền'); }
    } else if (c.clip) {
      if (!reel) { skipped.push('Chỉ bài video mới bỏ hoặc đổi thứ tự clip được ở đây.'); continue; }
      const start = (Array.isArray(spec.assetIds) ? spec.assetIds : []).map(String); const id = start[Number(c.clip.slice(1)) - 1]; const ids = (next.assetIds as string[]).map(String); const at = ids.indexOf(id);
      if (!id || at < 0) { skipped.push(`Không tìm thấy ${c.clip}.`); continue; }
      const story = next.story as { by?: string; lines?: string[] } | undefined; const byClip = story?.by === 'clip' && Array.isArray(story.lines);
      if (c.do === 'remove') {
        if (ids.length < 2) { skipped.push('Video chỉ còn một clip, không bỏ được.'); continue; }
        ids.splice(at, 1); if (byClip) story!.lines!.splice(at, 1); applied.push(`Bỏ clip thứ ${start.indexOf(id) + 1} khỏi video`);
      } else if (at > 0) { ids.unshift(ids.splice(at, 1)[0]); if (byClip && story!.lines![at] !== undefined) story!.lines!.unshift(story!.lines!.splice(at, 1)[0]); applied.push(`Đưa clip thứ ${start.indexOf(id) + 1} lên đầu video`); }
      next.assetIds = ids;
    }
  }
  // lines leave last (from the end, so the numbers the person saw still point at the right ones) — and a reel keeps at least two
  if (dropLines.length) {
    const story = next.story as { lines?: string[] } | undefined; const before = cleanStory(spec.story)?.lines ?? [];
    if (story?.lines && story.lines.length - new Set(dropLines).size >= 2) for (const i of [...new Set(dropLines)].sort((a, b) => b - a)) { applied.push(`Bỏ dòng chữ ${i + 1} trong video: "${before[i] ?? ''}"`); story.lines.splice(i, 1); }
    else skipped.push('Video cần ít nhất hai dòng chữ, nên không bỏ được dòng này. Muốn bỏ hết chữ trong video thì dùng "Thiết kế lại toàn bộ".');
  }
  // what was corrected must still be a sound design; otherwise nothing is changed at all
  const bad = (spec.text && !cleanAlbum(next.text)) || (spec.ba && !cleanBeforeAfter(next.ba)) || (cleanStory(spec.story) && !cleanStory(next.story)) || !str(next.headline ?? spec.headline ?? 'x').trim();
  if (bad) return { spec, applied: [], skipped: [...skipped, 'Phần sửa làm thiết kế không còn hợp lệ (chữ quá dài hoặc thiếu), nên bài được giữ nguyên.'] };
  if (!applied.length) return { spec, applied, skipped };
  // the same look, drawn once: a picture post keeps the look it wears now; what was drawn from the old words is cleared
  // (its looks are all drawn again as usual, and `pin` puts the one it wore back on the post — no second look picks another)
  if (!reel && Array.isArray(next.options) && next.options.length > 1) { const k = Number.isInteger(spec.chosen) ? Number(spec.chosen) : 0; next.pin = k >= 0 && k < next.options.length ? k : 0; }
  for (const k of ['rendered', 'chosen', 'pickedBy', 'judge', 'sized']) delete next[k];
  return { spec: next, applied, skipped };
}

/** The look a corrected picture post must keep (its index among the post's looks), or null when the post is free to be judged. Pure. */
export function pinOf(spec: unknown, n: number): number | null {
  const k = (spec as { pin?: unknown } | null)?.pin; return Number.isInteger(k) && Number(k) >= 0 && Number(k) < n ? Number(k) : null;
}
