/**
 * rt594 — WHERE THE TEAM PUT A FILE IS A HINT, NOT A CHORE.
 *
 * The team drops photos and clips into the salon's Drive folder. They are not
 * asked to sort deeply: one level of plainly named folders is enough, and even
 * that is optional — the AI still looks at every picture. But when a folder's
 * (or a file's) name does say something, it is believed:
 *
 *   • a kind of content — "Thành phẩm", "Quá trình", "Không gian", "Đội ngũ",
 *     "Sản phẩm", "Khuyến mãi", "Món ăn" — or one of the plan's pillars
 *     ("Hậu trường", "Kiến thức", "Feedback"…) → the item's category;
 *   • a date — "24-12", "2026-12-24", "24.12 Noel" → the plan day it was shot for;
 *   • "Không đăng", "Riêng", "Nháp" → never brought in at all.
 *
 * Hints ride on the item's flags as `in:<category>`, `day:<MM-DD>` and
 * `dir:<folder>` (no new column). Pure; tested.
 */
import type { Category } from './autopilot';

export interface BinHint { category: Category | null; day: string | null; skip: boolean; label: string }

/** Lower-case, no Vietnamese marks, separators as spaces. */
export function plain(s: string): string {
  return String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/[_\-.,/\\()[\]+]+/g, ' ').replace(/\s+/g, ' ').trim();
}

const SKIP = /\b(khong dang|ko dang|dung dang|chua dang|rieng tu|rieng|private|noi bo|nhap|draft|do not post|dont post|no post)\b/;
// Order matters: the first that matches wins ("khuyến mãi món mới" is a promotion).
const KINDS: [Category, RegExp][] = [
  ['promo', /\b(khuyen mai|uu dai|giam gia|promo|promotion|sale|offer|deal|gift ?card|the qua|voucher|combo)\b/],
  ['process', /\b(qua trinh|quy trinh|dang lam|process|hau truong|behind|bts|making|kien thuc|education|meo|tips?|huong dan)\b/],
  ['interior', /\b(khong gian|interior|space|decor|phong|san vuon|mat tien|quay)\b/],
  ['team', /\b(doi ngu|nhan vien|team|staff|chu tiem|chu quan|tho|bac si|dau bep|ky thuat vien)\b/],
  ['product', /\b(san pham|product|nguyen lieu|my pham|mau son|retail|thiet bi|dung cu|may moc|equipment)\b/],
  ['food', /\b(mon an|mon|food|menu|thuc don|do uong|drink|nuoc|banh|dish)\b/],
  ['result', /\b(thanh pham|ket qua|result|finished|mau moi|mau|bo suu tap|collection|truoc sau|before after|feedback|danh gia|review|cam hung|inspiration|portfolio)\b/],
];

/** "2026-12-24", "24-12", "24.12 noel", "24_12_2026" → "12-24". Day first, the Vietnamese way, unless a year leads. */
export function dayIn(name: string): string | null {
  const t = String(name ?? '');
  const iso = /(?:^|\D)(20\d{2})[-_. /](\d{1,2})[-_. /](\d{1,2})(?:\D|$)/.exec(t);
  const dm = iso ? null : /(?:^|\D)(\d{1,2})[-_./](\d{1,2})(?:[-_./](?:20)?\d{2})?(?:\D|$)/.exec(t);
  const m = iso ? Number(iso[2]) : dm ? Number(dm[2]) : 0;
  const d = iso ? Number(iso[3]) : dm ? Number(dm[1]) : 0;
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
  return `${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** What a file's folder and name say about it. The folder speaks first; the file name fills what it left open. */
export function folderHint(folder: string | null | undefined, file?: string | null): BinHint {
  const f = plain(folder ?? ''); const n = plain(String(file ?? '').replace(/\.\w{2,5}$/, ''));
  const kind = (t: string) => KINDS.find(([, re]) => re.test(t))?.[0] ?? null;
  return {
    skip: SKIP.test(f) || SKIP.test(n),
    category: kind(f) ?? kind(n),
    day: dayIn(String(folder ?? '')) ?? dayIn(String(file ?? '').replace(/\.\w{2,5}$/, '').replace(/^(img|dsc|pxl|vid|mov|photo|video|screenshot)[-_ ]?\d{6,}.*/i, '')),
    label: String(folder ?? '').replace(/\s+/g, ' ').trim().slice(0, 40),
  };
}

/** The hint as flags to keep on the item. */
export function hintFlags(h: BinHint): string[] {
  return [...(h.category ? [`in:${h.category}`] : []), ...(h.day ? [`day:${h.day}`] : []), ...(h.label ? [`dir:${h.label}`] : [])];
}
export const isHintFlag = (f: string) => /^(in|day|dir):/.test(String(f));
/**
 * rt643: a folder the shop named for pictures taken BEFORE the service ("Trước khi làm", "Ảnh trước", "Before") — but
 * not a "trước sau / before after" folder, which holds finished comparisons.
 */
export const isBeforeDir = (label: string | null | undefined): boolean => { const t = plain(String(label ?? '')); return /\b(truoc khi lam|anh truoc|hinh truoc|before)\b/.test(t) && !/\b(sau|after)\b/.test(t); };
/**
 * rt643: a person MOVES a file to another folder. What they chose replaces every earlier hint of where it belongs
 * (the folder it was dropped in, what the AI took it for); the day it was shot for stays. Pure.
 */
export function movedFlags(flags: readonly string[] | null | undefined, folderName: string, category: string | null): string[] {
  const keep = (flags ?? []).map(String).filter((f) => !/^(in|dir):/.test(f));
  return [...keep, ...(category ? [`in:${category}`] : []), `dir:${String(folderName).slice(0, 40)}`];
}
/** Read the hint back off an item's flags. */
export function hintOf(flags: readonly string[] | null | undefined): { category: string | null; day: string | null; label: string } {
  const get = (p: string) => (flags ?? []).find((f) => String(f).startsWith(p))?.slice(p.length) ?? null;
  return { category: get('in:'), day: get('day:'), label: get('dir:') ?? '' };
}

const STOP = new Set(['cho', 'cua', 'cac', 'nhung', 'mot', 'voi', 'trong', 'tai', 'la', 'va', 'the', 'and', 'for', 'with', 'our', 'your', 'moi', 'nay', 'tuan', 'thang', 'ngay', 'khach', 'tiem', 'quan', 'this', 'new']);
/** The words of a line worth matching on: no marks, three letters or more, no filler. */
export function keyWords(s: string): string[] {
  return [...new Set(plain(s).split(' ').filter((w) => w.length >= 3 && !STOP.has(w) && !/^\d+$/.test(w)))];
}
/** How many of the day's subject words the item's own description (what the AI saw + its folder) shares. */
export function topicMatch(topic: string, about: string): number {
  const a = new Set(keyWords(about));
  return keyWords(topic).filter((w) => a.has(w)).length;
}
