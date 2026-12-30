/**
 * rt597 — ONE LINE FROM THE PLAN TO THE LIBRARY.
 *
 * The month plan is fifteen fixed subjects (growth/content-calendar). Until
 * now the picture for a day was guessed from words in its title, so "Giới
 * thiệu thương hiệu" looked for staff photos and an English title fell back to
 * "any finished result". This file is the missing table: each of the fifteen
 * subjects names the FOLDER its picture comes from, the one folder that may
 * stand in when that is empty, or none — a team introduction with no photo of
 * the team is not a post, so nothing stands in for it and the shop is asked.
 *
 * The same table then answers everything else about the library:
 *   • which folders a shop of this trade has, and what to put in each;
 *   • whether the library covers the plan ahead (coverPlan) — worked out by
 *     running the very picker the drafts use, so the count is what will happen;
 *   • what is missing, for which day, and by when it must arrive.
 *
 * Folders are the bin's own categories under names the trade uses (a kitchen
 * has "Món ăn", a clinic "Kết quả điều trị"). No new table, no new column.
 * All pure.
 */
import { hintOf, plain } from './bin-hint';

export type FolderKey = 'main' | 'process' | 'space' | 'team' | 'product' | 'promo' | 'customer';
export type SlotKey = 'brand' | 'hero' | 'tips' | 'result' | 'problem' | 'team' | 'review' | 'new' | 'process' | 'home' | 'faq' | 'space' | 'engage' | 'offer' | 'book';
/** rt738: body = spa, massage, head wash: nothing "finished" to photograph, so their own table below */
export type Family = 'beauty' | 'body' | 'food' | 'clinic' | 'service';

export interface FolderDef {
  key: FolderKey;
  /** the folder's name — on the screen and on the shop's Drive */
  name: string;
  /** a few words: what goes in */
  put: string;
  /** rt668: what to shoot, in a shop owner's own words — the subject and the moment, never camera technique. */
  ask: string;
  /** how to shoot it, for the shop */
  guide: string;
  /** the bin categories it holds */
  cats: string[];
}

/** Days before the posting day by which a missing picture must arrive: time to design and approve. */
export const DUE_DAYS_BEFORE = 3;
/** How far ahead the library is checked against the plan. */
export const COVER_DAYS = 21;

export function familyOf(styleKey: string): Family {
  const k = String(styleKey || '').toUpperCase();
  if (['SPA', 'MASSAGE'].includes(k)) return 'body';
  if (['NAIL', 'LASH', 'HAIR'].includes(k)) return 'beauty';
  if (['RESTAURANT', 'FAST_FOOD', 'CAFE'].includes(k)) return 'food';
  if (k === 'DENTAL') return 'clinic';
  return 'service';
}

const CUSTOMER: FolderDef = { key: 'customer', name: 'Khách hàng', put: 'Khách khen, khách quay lại', ask: 'Tin nhắn khách khen (chụp màn hình), hoặc khách vui vẻ sau khi dùng dịch vụ.', guide: 'Ảnh chụp màn hình lời khen của khách, hoặc ảnh khách vui vẻ sau khi dùng dịch vụ (khách đã đồng ý cho đăng).', cats: [] };
const PROMO: FolderDef = { key: 'promo', name: 'Khuyến mãi', put: 'Ảnh cho chương trình ưu đãi', ask: 'Dịch vụ hoặc món đang giảm giá, tặng quà.', guide: 'Ảnh muốn dùng cho chương trình ưu đãi đang chạy. Không cần chèn chữ, Lumio tự thiết kế.', cats: ['promo'] };
const FOLDERS: Record<Family, FolderDef[]> = {
  beauty: [
    { key: 'main', name: 'Thành phẩm', put: 'Kết quả đã làm xong', ask: 'Kết quả vừa làm xong cho khách. Xong khách nào, chụp khách đó.', guide: 'Ảnh hoặc clip kết quả đã làm xong, chụp gần, rõ nét, đủ sáng. Mỗi mẫu 2–3 góc là đủ.', cats: ['result'] },
    { key: 'process', name: 'Quá trình', put: 'Thợ đang làm cho khách', ask: 'Lúc đang làm cho khách. Quay một đoạn ngắn là được.', guide: 'Ảnh hoặc clip 10–30 giây lúc thợ đang làm. Không cần thấy mặt khách.', cats: ['process'] },
    { key: 'space', name: 'Không gian', put: 'Góc tiệm, bàn ghế, bảng hiệu', ask: 'Tiệm mình: bàn ghế, quầy, bảng hiệu, mặt tiền.', guide: 'Ảnh tiệm sạch, gọn, chụp ngang tầm mắt. Có một ảnh mặt tiền và bảng hiệu.', cats: ['interior'] },
    { key: 'team', name: 'Đội ngũ', put: 'Thợ, nhân viên, chủ tiệm', ask: 'Thợ, nhân viên, chủ tiệm. Đang làm hoặc đứng chung.', guide: 'Ảnh thợ, nhân viên: từ ngang ngực trở lên, đủ sáng, đang cười hoặc đang làm.', cats: ['team'] },
    { key: 'product', name: 'Sản phẩm', put: 'Sản phẩm tiệm dùng và bán', ask: 'Đồ tiệm đang dùng hoặc đang bán.', guide: 'Ảnh sản phẩm trên nền sạch, thấy rõ nhãn.', cats: ['product'] },
    PROMO, CUSTOMER,
  ],
  body: [
    { key: 'main', name: 'Thành phẩm', put: 'Khoảnh khắc sau buổi làm', ask: 'Sau buổi làm: khách uống trà, tóc vừa sấy xong, da sau khi chăm sóc.', guide: 'Ảnh hoặc clip ngay sau buổi làm. Chỉ chụp mặt khách khi khách đồng ý.', cats: ['result'] },
    { key: 'process', name: 'Quá trình', put: 'Tay kỹ thuật viên đang làm', ask: 'Tay kỹ thuật viên đang làm, nước, khăn, tinh dầu. Quay một đoạn ngắn là được.', guide: 'Ảnh hoặc clip 10–30 giây lúc đang làm, quay tay và dụng cụ, không thấy mặt khách.', cats: ['process'] },
    { key: 'space', name: 'Không gian', put: 'Phòng, giường, mặt tiền', ask: 'Tiệm mình: phòng đã chuẩn bị, khăn gấp, góc uống trà, mặt tiền.', guide: 'Ảnh phòng sạch, đèn dịu, chụp ngang tầm mắt. Có một ảnh mặt tiền và bảng hiệu.', cats: ['interior'] },
    { key: 'team', name: 'Đội ngũ', put: 'Kỹ thuật viên, chủ tiệm', ask: 'Kỹ thuật viên, nhân viên, chủ tiệm. Đang chuẩn bị hoặc đứng chung.', guide: 'Ảnh từ ngang ngực trở lên, đủ sáng, đang cười hoặc đang chuẩn bị.', cats: ['team'] },
    { key: 'product', name: 'Sản phẩm', put: 'Tinh dầu, thảo dược, mỹ phẩm', ask: 'Tinh dầu, thảo dược, sản phẩm tiệm đang dùng hoặc đang bán.', guide: 'Ảnh sản phẩm trên nền sạch, thấy rõ nhãn.', cats: ['product'] },
    PROMO, CUSTOMER,
  ],
  food: [
    { key: 'main', name: 'Món ăn', put: 'Món, đồ uống đã lên đĩa', ask: 'Món, đồ uống vừa làm xong, lúc mới bưng ra.', guide: 'Ảnh hoặc clip món vừa ra, chụp chéo 45 độ hoặc từ trên xuống, gần cửa sổ cho đủ sáng.', cats: ['food', 'result'] },
    { key: 'process', name: 'Bếp đang làm', put: 'Đang nấu, đang pha chế', ask: 'Lúc bếp đang nấu, đang pha. Quay một đoạn ngắn là được.', guide: 'Ảnh hoặc clip 10–30 giây lúc bếp đang nấu, đang pha, đang bày món.', cats: ['process'] },
    { key: 'space', name: 'Không gian quán', put: 'Bàn ghế, mặt tiền, bảng hiệu', ask: 'Quán mình: bàn ghế, quầy, bảng hiệu, mặt tiền.', guide: 'Ảnh quán sạch, gọn, chụp ngang tầm mắt. Có một ảnh mặt tiền và bảng hiệu.', cats: ['interior'] },
    { key: 'team', name: 'Đội ngũ', put: 'Đầu bếp, nhân viên, chủ quán', ask: 'Đầu bếp, nhân viên, chủ quán. Đang làm hoặc đứng chung.', guide: 'Ảnh đầu bếp, nhân viên: từ ngang ngực trở lên, đủ sáng, đang cười hoặc đang làm.', cats: ['team'] },
    { key: 'product', name: 'Nguyên liệu', put: 'Nguyên liệu, hàng mang về', ask: 'Nguyên liệu tươi, món đóng gói mang về.', guide: 'Ảnh nguyên liệu tươi, món đóng gói mang về, trên nền sạch.', cats: ['product'] },
    PROMO, CUSTOMER,
  ],
  clinic: [
    { key: 'main', name: 'Kết quả điều trị', put: 'Kết quả sau điều trị', ask: 'Kết quả sau khi điều trị cho khách.', guide: 'Ảnh kết quả sau điều trị (khách đã đồng ý cho đăng), chụp gần, đủ sáng, nền gọn.', cats: ['result'] },
    { key: 'process', name: 'Quy trình', put: 'Bác sĩ đang làm việc', ask: 'Lúc bác sĩ, kỹ thuật viên đang làm. Quay một đoạn ngắn là được.', guide: 'Ảnh hoặc clip 10–30 giây lúc bác sĩ, kỹ thuật viên đang làm. Không cần thấy mặt khách.', cats: ['process'] },
    { key: 'space', name: 'Phòng khám', put: 'Phòng, quầy, bảng hiệu', ask: 'Phòng khám mình: phòng, quầy, bảng hiệu, mặt tiền.', guide: 'Ảnh phòng khám sạch, gọn, sáng. Có một ảnh mặt tiền và bảng hiệu.', cats: ['interior'] },
    { key: 'team', name: 'Bác sĩ, đội ngũ', put: 'Bác sĩ, kỹ thuật viên, lễ tân', ask: 'Bác sĩ, kỹ thuật viên, lễ tân. Đang làm hoặc đứng chung.', guide: 'Ảnh bác sĩ, nhân viên: từ ngang ngực trở lên, đủ sáng, mặc đồng phục.', cats: ['team'] },
    { key: 'product', name: 'Thiết bị', put: 'Máy móc, dụng cụ, sản phẩm', ask: 'Máy móc, dụng cụ, sản phẩm phòng khám đang dùng.', guide: 'Ảnh thiết bị, dụng cụ sạch, sắp gọn; sản phẩm thấy rõ nhãn.', cats: ['product'] },
    PROMO, CUSTOMER,
  ],
  service: [
    { key: 'main', name: 'Kết quả', put: 'Việc đã làm xong cho khách', ask: 'Việc vừa làm xong cho khách. Xong việc nào, chụp việc đó.', guide: 'Ảnh hoặc clip kết quả đã làm xong cho khách, chụp rõ, đủ sáng.', cats: ['result', 'food'] },
    { key: 'process', name: 'Quá trình', put: 'Đang làm việc', ask: 'Lúc đang làm việc cho khách. Quay một đoạn ngắn là được.', guide: 'Ảnh hoặc clip 10–30 giây lúc đang làm việc cho khách.', cats: ['process'] },
    { key: 'space', name: 'Không gian', put: 'Văn phòng, cửa hàng, bảng hiệu', ask: 'Nơi làm việc: văn phòng, cửa hàng, bảng hiệu.', guide: 'Ảnh nơi làm việc sạch, gọn. Có một ảnh mặt tiền và bảng hiệu.', cats: ['interior'] },
    { key: 'team', name: 'Đội ngũ', put: 'Nhân viên, chủ doanh nghiệp', ask: 'Nhân viên, chủ doanh nghiệp. Đang làm hoặc đứng chung.', guide: 'Ảnh nhân viên: từ ngang ngực trở lên, đủ sáng, đang cười hoặc đang làm.', cats: ['team'] },
    { key: 'product', name: 'Sản phẩm', put: 'Sản phẩm, dụng cụ', ask: 'Sản phẩm, dụng cụ đang dùng hoặc đang bán.', guide: 'Ảnh sản phẩm trên nền sạch, thấy rõ nhãn.', cats: ['product'] },
    PROMO, CUSTOMER,
  ],
};

/** The folders a shop of this trade has, in the order they are shown. Pure. */
export function foldersFor(styleKey: string): FolderDef[] { return FOLDERS[familyOf(styleKey)]; }

/**
 * THE TABLE: for each of the plan's fifteen subjects, the folder its picture
 * comes from, and the one that may stand in. `alt: null` = nothing stands in.
 */
export const SLOT_FOLDERS: Record<SlotKey, { first: FolderKey; alt: FolderKey | null }> = {
  brand: { first: 'space', alt: 'team' },
  hero: { first: 'main', alt: 'process' },
  tips: { first: 'process', alt: 'main' },
  result: { first: 'main', alt: null },
  problem: { first: 'main', alt: 'process' },
  team: { first: 'team', alt: null },
  review: { first: 'customer', alt: 'main' },
  new: { first: 'main', alt: 'product' },
  process: { first: 'process', alt: null },
  home: { first: 'product', alt: 'main' },
  faq: { first: 'process', alt: 'main' },
  space: { first: 'space', alt: null },
  engage: { first: 'main', alt: 'space' },
  offer: { first: 'promo', alt: 'main' },
  book: { first: 'main', alt: 'space' },
};

/**
 * rt647 — the table as ONE TRADE reads it. A clinic's "Mẹo chăm sóc tại nhà" was drawn over a photo of its machines
 * (its `product` folder is "Thiết bị"); advice for home sits better on a finished result, the machines second.
 */
const FAMILY_SLOTS: Partial<Record<Family, Partial<Record<SlotKey, { first: FolderKey; alt: FolderKey | null }>>>> = {
  clinic: { home: { first: 'main', alt: 'product' } },
  // rt738: "Hình ảnh thực tế" asked a massage or head-wash shop for a finished result it can never send, so the day stayed empty
  body: { hero: { first: 'process', alt: 'space' }, result: { first: 'process', alt: 'main' }, problem: { first: 'process', alt: 'space' }, review: { first: 'customer', alt: 'space' }, engage: { first: 'space', alt: 'process' }, book: { first: 'space', alt: 'process' }, offer: { first: 'promo', alt: 'process' } },
};
const familyOfDefs = (defs: readonly FolderDef[]): Family | null => (Object.keys(FOLDERS) as Family[]).find((f) => FOLDERS[f] === defs) ?? null;
export function slotFoldersFor(slot: SlotKey, defs?: readonly FolderDef[] | null): { first: FolderKey; alt: FolderKey | null } {
  const fam = defs ? familyOfDefs(defs) : null;
  return (fam && FAMILY_SLOTS[fam]?.[slot]) || SLOT_FOLDERS[slot];
}
/** The day of the month each of the fifteen subjects is planned on (growth/content-calendar MONTH_SLOTS). */
export const SLOT_DAY: Record<SlotKey, number> = { brand: 1, hero: 3, tips: 5, result: 7, problem: 9, team: 11, review: 13, new: 15, process: 17, home: 19, faq: 21, space: 23, engage: 25, offer: 27, book: 29 };
/** rt647: which days of the month's route take their picture from this folder first — shown on the folder so the plan and the library read as one. Pure. */
export function planDaysOf(folder: FolderKey, defs?: readonly FolderDef[] | null): number[] {
  return (Object.keys(SLOT_DAY) as SlotKey[]).filter((s) => slotFoldersFor(s, defs).first === folder).map((s) => SLOT_DAY[s]).sort((x, y) => x - y);
}

// The subject's name as the route writes it at the head of a day's brief. Order matters: "ưu đãi hoặc dịch vụ nổi bật" is the offer.
const SLOT_WORDS: [SlotKey, RegExp][] = [
  ['offer', /\buu dai\b/], ['brand', /\bthuong hieu\b/], ['hero', /\bnoi bat\b/], ['tips', /\bkien thuc\b/],
  ['result', /\b(ket qua|hinh anh thuc te)\b/], ['problem', /\bvan de\b/], ['team', /\bdoi ngu\b/], ['review', /\breview\b/],
  ['process', /\bquy trinh\b/], ['home', /\btai nha\b/], ['faq', /\bcau hoi\b/],
  ['space', /\bkhong gian\b/], ['engage', /\btuong tac\b/], ['book', /\b(dat lich|dat ban|dat hen|quay lai|moi dat)\b/],
  // last: without its marks "mời" (invite) reads the same as "mới" (new)
  ['new', /\bmoi\b/],
];

/**
 * Which of the fifteen subjects a plan day is — read from the line the route
 * writes at the head of its brief ("Chủ đề: Giới thiệu đội ngũ · Mục tiêu: …").
 * A day the team wrote itself has no such line and is null. Pure.
 */
export function slotOfEntry(e: { detail?: string | null } | null | undefined): SlotKey | null {
  const m = /^Chủ đề:\s*(.+?)\s*·\s*Mục tiêu:/.exec(String(e?.detail ?? ''));
  if (!m) return null;
  const t = plain(m[1]);
  return SLOT_WORDS.find(([, re]) => re.test(t))?.[0] ?? null;
}

const CUSTOMER_DIR = /\b(khach hang|khach khen|review|feedback|danh gia|cam nhan|testimonial)\b/;

/** The folder a library item sits in: a "Khách hàng" folder by its name, every other by what the item shows. Pure. */
export function folderOfItem(a: { category?: string | null; flags?: readonly string[] | null }, defs: readonly FolderDef[]): FolderKey | null {
  const h = hintOf(a.flags ?? []);
  if (h.label && CUSTOMER_DIR.test(plain(h.label))) return 'customer';
  const cat = String(a.category ?? '');
  return defs.find((d) => d.cats.includes(cat))?.key ?? null;
}

/** How well an item answers a day: from the day's own folder, from the stand-in, or neither. Pure. */
export function fitOf(a: { category?: string | null; flags?: readonly string[] | null }, want: { first: FolderKey; alt: FolderKey | null } | null, defs: readonly FolderDef[]): 'first' | 'alt' | 'other' {
  if (!want) return 'first';
  const f = folderOfItem(a, defs);
  return f === want.first ? 'first' : want.alt && f === want.alt ? 'alt' : 'other';
}

/** `day` minus the days needed to design and approve — the last day a missing picture can arrive. Pure. */
export function dueFor(day: string): string {
  const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - DUE_DAYS_BEFORE);
  return d.toISOString().slice(0, 10);
}
export function daysBetween(from: string, to: string): number {
  return Math.round((new Date(`${to}T12:00:00Z`).getTime() - new Date(`${from}T12:00:00Z`).getTime()) / 86_400_000);
}

export type DayCover = 'done' | 'ok' | 'alt' | 'missing';
export interface CoverDay { day: string; topic: string; folder: FolderKey; folderName: string; state: DayCover; due: string; note: string; itemId: string | null; /** rt598: a Reel day */ video: boolean; /** …that has photos but no clip, so the reel will be made of stills */ stills: boolean }
export interface CoverFolder { key: FolderKey; name: string; put: string; ask: string; guide: string; have: number; need: number; short: number; state: 'ok' | 'tight' | 'short' | 'idle'; due: string | null; days: string[]; /** rt598: what it holds, by kind, and the Reel days still without a clip */ photos: number; clips: number; clipDays: string[] }
export interface Cover { days: CoverDay[]; folders: CoverFolder[]; covered: number; total: number; short: number; firstDue: string | null; /** rt598: Reel days that will go out as stills for want of a clip */ clipShort: number }

interface CoverItem { id: string; url: string; mediaType?: string | null; category?: string | null; flags?: readonly string[] | null }
interface CoverEntry { day: string; topic: string; first: FolderKey; alt: FolderKey | null; done: boolean; video?: boolean }

/**
 * Does the library cover the plan ahead? `entries` are the plan's coming days
 * in date order, each already told which folder it wants; `pick(day, taken)`
 * is the drafts' own picker (so a day gets here exactly the picture it would
 * get there) returning the item it would use, or null. A day that already has
 * its post is `done` and takes nothing. Pure.
 */
export function coverPlan(
  entries: readonly CoverEntry[], items: readonly CoverItem[], defs: readonly FolderDef[],
  pick: (day: string, taken: Set<string>) => CoverItem | null, takenNow: ReadonlySet<string>,
): Cover {
  const name = (k: FolderKey) => defs.find((d) => d.key === k)?.name ?? k;
  const taken = new Set(takenNow);
  const days: CoverDay[] = entries.map((e) => {
    const base = { day: e.day, topic: e.topic, folder: e.first, folderName: name(e.first), due: dueFor(e.day), video: !!e.video, stills: false };
    if (e.done) return { ...base, state: 'done' as const, note: 'Đã có bài', itemId: null };
    const it = pick(e.day, taken);
    if (!it) return { ...base, state: 'missing' as const, note: e.alt ? `Thư mục ${name(e.first)} và ${name(e.alt)} đều chưa có ảnh dùng được` : `Thư mục ${name(e.first)} chưa có ảnh dùng được — bài này không lấy ảnh loại khác thay`, itemId: null };
    taken.add(it.url);
    const fit = fitOf(it, { first: e.first, alt: e.alt }, defs);
    // rt598: a Reel day that found photos but no clip is still covered — as a reel of stills — and says so
    const stills = !!e.video && it.mediaType !== 'video';
    // rt643: …and a photo day whose folder holds only clips goes out as a short video cut from them
    const asClip = !e.video && it.mediaType === 'video';
    const clipNote = stills ? `Bài Reel nhưng thư mục ${name(e.first)} chưa có clip — máy sẽ dựng reel từ ảnh` : asClip ? `Plan ghi bài ảnh, thư mục ${name(e.first)} đang có clip — máy dựng thành video ngắn từ clip` : '';
    if (fit === 'first') return { ...base, stills, state: 'ok' as const, note: clipNote, itemId: it.id };
    const from = folderOfItem(it, defs);
    return { ...base, stills, state: 'alt' as const, note: `Ảnh thay thế lấy từ ${from ? name(from) : 'loại khác'} vì thư mục ${name(e.first)} chưa có`, itemId: it.id };
  });
  const free = items.filter((a) => !takenNow.has(a.url));
  const folders: CoverFolder[] = defs.map((d) => {
    const mine = days.filter((x) => x.folder === d.key && x.state !== 'done');
    const lacking = mine.filter((x) => x.state !== 'ok');
    const inIt = free.filter((a) => folderOfItem(a, defs) === d.key); const have = inIt.length;
    const clips = inIt.filter((a) => a.mediaType === 'video').length;
    const clipDays = mine.filter((x) => x.video && (x.stills || x.state === 'missing')).map((x) => x.day);
    const due = lacking.map((x) => x.due).sort()[0] ?? null;
    return {
      key: d.key, name: d.name, put: d.put, ask: d.ask, guide: d.guide, have, need: mine.length, short: lacking.length,
      state: lacking.length ? 'short' : !mine.length ? 'idle' : have === mine.length ? 'tight' : 'ok',
      due, days: lacking.map((x) => x.day), photos: have - clips, clips, clipDays,
    };
  });
  const open = days.filter((x) => x.state !== 'done');
  const lack = open.filter((x) => x.state !== 'ok');
  return { days, folders, covered: days.length - lack.length, total: days.length, short: lack.length, firstDue: lack.map((x) => x.due).sort()[0] ?? null, clipShort: open.filter((x) => x.stills).length };
}
