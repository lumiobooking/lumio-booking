/**
 * rt744 — WHAT FILLS THE MEDIA HOST, AND WHAT OF IT NOTHING USES.
 *
 * On 30/12/2026 the host answered "full" and no salon could send a picture. Files went in and only some came out: a post
 * that went live was cleared after a month, but the looks a post did not take (two of every three drawn), the pictures of
 * an earlier drawing and a file sent and never saved stayed for ever, with no record of where they were.
 *
 * The rule here is the reverse of a list of what to delete: the host is listed, the WHOLE database is searched for file
 * names, and a file is unused only when its name stands nowhere. Names are random ids, so a name found is a use. Then:
 *   - only files Lumio itself named (an id and an extension), in the folder of a business that is in this database;
 *   - only files at least KEEP_DAYS old, by the host's own clock; a file whose age is not known stays;
 *   - any part of the search failing, or an answer that looks wrong (no names at all, nearly everything unused) → nothing goes;
 *   - the search is made again in the moment before deleting.
 */
export const KEEP_DAYS = 7;
/** a post that went out this long ago no longer needs the looks it did not take */
export const POSTED_DAYS = 3;
/** more than this share of the host "unused" is a search gone wrong, not a dirty host */
export const MOST_UNUSED = 0.9;
/** a count a person looked at is acted on within the half hour, or made again */
export const PLAN_MINUTES = 30;

const ID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
/** the names Lumio gives (uploads.service), as Postgres and as this file read them */
export const NAME_SQL = `${ID}\\.[a-z0-9]{2,5}`;
const NAME = new RegExp(`^${ID}\\.[a-z0-9]{2,5}$`);
export const isLumioName = (n: string): boolean => NAME.test(n);

/** Tables whose mentions are history, not use. */
const HISTORY = new Set(['audit_logs', '_prisma_migrations']);
const TABLE = /^[A-Za-z0-9_]+$/;
/** Is this table searched? One with a name we would not put in a query stops everything (null). Pure. */
export function searched(table: string): boolean | null { return !TABLE.test(table) ? null : !HISTORY.has(table); }

/** The search of one table: every file name standing anywhere in its rows. Pure. */
export function namesSql(table: string): string {
  if (searched(table) !== true) throw new Error('table name');
  const find = (what: string) => `(regexp_matches(${what}, '${NAME_SQL}', 'g'))[1]`.replace(`'${NAME_SQL}'`, `'(${NAME_SQL})'`);
  // a post long gone out holds the pictures it went out with; the looks it did not take are not a use
  if (table === 'scheduled_posts') return `SELECT DISTINCT ${find(`CASE WHEN x."status" = 'posted' AND x."postedAt" < now() - interval '${POSTED_DAYS} days' THEN concat_ws(' ', x."media"::text, x."imageUrl") ELSE x::text END`)} AS n FROM "scheduled_posts" x`;
  return `SELECT DISTINCT ${find('x::text')} AS n FROM "${table}" x`;
}

export interface HostFile { folder: string; name: string; size: number; at: Date | null }
export interface FileSum { files: number; bytes: number }
export interface StoreCount {
  total: FileSum; unused: FileSum; video: FileSum; image: FileSum; other: FileSum;
  /** unused but young, or of an age the host does not say: left */
  waiting: FileSum;
  shops: ({ name: string; tenantId: string } & FileSum & { unused: FileSum })[];
  /** why nothing may be deleted, in words for a person */
  stop: string | null;
}
const zero = (): FileSum => ({ files: 0, bytes: 0 });
const add = (s: FileSum, f: HostFile) => { s.files += 1; s.bytes += f.size; };
const VIDEO = /\.(mp4|mov|webm|m4v)$/; const IMAGE = /\.(jpe?g|png|webp|gif|avif|heic)$/;

/** The host's date for a file: its machine date when it gives one, else the listing's ("Dec 26 18:38", "Nov 02 2026"). Pure. */
export function hostDate(f: { modifiedAt?: Date; rawModifiedAt?: string }, now: Date): Date | null {
  if (f.modifiedAt instanceof Date && Number.isFinite(f.modifiedAt.getTime())) return f.modifiedAt;
  const raw = String(f.rawModifiedAt ?? '').trim(); const m = raw.match(/^([A-Za-z]{3})\s+(\d{1,2})\s+(?:(\d{4})|(\d{1,2}):(\d{2}))$/); if (!m) return null;
  const mon = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(m[1].toLowerCase()); if (mon < 0) return null;
  // a time and no year is a date of the last half year; the host's zone is not known, so the file is taken as a day younger
  let at = Date.UTC(m[3] ? Number(m[3]) : now.getUTCFullYear(), mon, Number(m[2]), Number(m[4] ?? 23), Number(m[5] ?? 59));
  if (!m[3] && at > now.getTime() + 86_400_000) at = Date.UTC(now.getUTCFullYear() - 1, mon, Number(m[2]), Number(m[4]), Number(m[5]));
  return new Date(at + 86_400_000);
}

/** What the host holds, whose it is, and which files may go. `used` holds every name the database speaks of. Pure. */
export function countStore(files: readonly HostFile[], used: ReadonlySet<string>, shops: ReadonlyMap<string, string>, now: Date): { count: StoreCount; go: HostFile[] } {
  const c: StoreCount = { total: zero(), unused: zero(), video: zero(), image: zero(), other: zero(), waiting: zero(), shops: [], stop: null }; const go: HostFile[] = [];
  const by = new Map<string, StoreCount['shops'][number]>(); const cut = now.getTime() - KEEP_DAYS * 86_400_000; let ours = 0;
  for (const f of files) {
    add(c.total, f); const low = f.name.toLowerCase(); add(VIDEO.test(low) ? c.video : IMAGE.test(low) ? c.image : c.other, f);
    const shop = shops.get(f.folder); if (shop === undefined) continue;
    const row = by.get(f.folder) ?? { name: shop, tenantId: f.folder, ...zero(), unused: zero() }; by.set(f.folder, row); add(row, f);
    if (!isLumioName(f.name)) continue; ours += 1; if (used.has(f.name)) continue;
    if (!f.at || f.at.getTime() > cut) { add(c.waiting, f); continue; }
    add(c.unused, f); add(row.unused, f); go.push(f);
  }
  c.shops = [...by.values()].sort((a, b) => b.bytes - a.bytes);
  if (!files.length) c.stop = 'Không đọc được file nào trên kho.';
  else if (go.length && !used.size) c.stop = 'Không tìm thấy tên file nào trong dữ liệu, nên chưa được xoá gì.';
  else if (ours >= 50 && go.length > ours * MOST_UNUSED) c.stop = 'Gần như toàn bộ kho bị tính là thừa. Kết quả này đáng ngờ, nên hệ thống không cho xoá.';
  return { count: c, go: c.stop ? [] : go };
}
