/** rt744 — clearing the media host: only what nothing in the database names, only old, only Lumio's own names, and never on a doubtful search. */
import { KEEP_DAYS, countStore, hostDate, namesSql, searched, type HostFile } from './store-sweep';
import { StoreSweepService } from './store-sweep.service';
import { StoreNamesService } from './store-names.service';

const NOW = new Date('2026-12-30T12:00:00Z'); const ago = (d: number) => new Date(NOW.getTime() - d * 86_400_000);
const id = (n: number) => `${String(n).padStart(8, '0')}-1111-4111-8111-111111111111`; const file = (n: number, x: Partial<HostFile> = {}): HostFile => ({ folder: 'A', name: `${id(n)}.jpg`, size: 1000, at: ago(30), ...x });
const shops = new Map([['A', 'Shop A'], ['B', 'Shop B']]);

describe('rt744 what may go', () => {
  it('a file nothing names goes; one that is named, wherever it stands, stays', () => { const { go, count } = countStore([file(1), file(2), file(3, { folder: 'B' })], new Set([`${id(2)}.jpg`]), shops, NOW); expect(go.map((f) => f.name)).toEqual([`${id(1)}.jpg`, `${id(3)}.jpg`]); expect(count.unused).toEqual({ files: 2, bytes: 2000 }); expect(count.shops.find((s) => s.tenantId === 'B')!.unused.files).toBe(1); });
  it.each<[string, Partial<HostFile>]>([['young', { at: ago(KEEP_DAYS - 1) }], ['of no known age', { at: null }], ['in a folder of no business here', { folder: 'other' }], ['the music\'s folder', { folder: 'lumio-music' }], ['not named by Lumio', { name: 'logo.png' }], ['a web page\'s file', { name: 'index.php' }]])('stays: %s', (_n, x) => { expect(countStore([file(1, x), file(2)], new Set(['z']), shops, NOW).go.map((f) => f.name)).toEqual([`${id(2)}.jpg`]); });
  it('a search that found nothing at all, or calls nearly everything unused, deletes nothing', () => {
    expect(countStore([file(1)], new Set(), shops, NOW)).toMatchObject({ go: [], count: { stop: expect.any(String) } });
    const many = Array.from({ length: 60 }, (_, i) => file(i)); expect(countStore(many, new Set([many[0].name]), shops, NOW).go).toEqual([]); expect(countStore(many, new Set(many.slice(0, 30).map((f) => f.name)), shops, NOW).go).toHaveLength(30);
  });
  it('the host\'s dates, read on the safe side', () => {
    expect(hostDate({ rawModifiedAt: 'Dec 26 18:38' }, NOW)!.getTime()).toBeGreaterThan(Date.UTC(2026, 11, 26, 18, 38)); expect(hostDate({ rawModifiedAt: 'Jan 12 10:00' }, new Date('2027-01-05T00:00:00Z'))!.getUTCFullYear()).toBe(2026); expect(hostDate({ rawModifiedAt: 'Nov 02 2025' }, NOW)!.getUTCFullYear()).toBe(2025); expect(hostDate({ rawModifiedAt: 'yesterday' }, NOW)).toBeNull();
  });
});
describe('rt744 the search', () => {
  it('reads every table but the history, whole rows; a strange name stops it', () => { expect(searched('customers')).toBe(true); expect(searched('audit_logs')).toBe(false); expect(searched('x"; drop')).toBeNull(); expect(() => namesSql('x"; drop')).toThrow(); expect(namesSql('customers')).toContain('x::text'); });
  it('a post long out keeps the pictures it went out with, not the looks it did not take', () => { const q = namesSql('scheduled_posts'); expect(q).toMatch(/'posted' AND x\."postedAt" < now\(\) - interval '3 days' THEN concat_ws\(' ', x\."media"::text, x\."imageUrl"\) ELSE x::text/); });
  it('one table that cannot be read ends it', async () => { const s = new StoreNamesService({ $queryRawUnsafe: async (q: string) => { if (/information_schema/.test(q)) return [{ t: 'scheduled_posts' }, { t: 'tenants' }]; if (/"tenants"/.test(q)) throw new Error('timeout'); return []; } } as never); await expect(s.used()).rejects.toThrow('timeout'); });
});
describe('rt744 the run', () => {
  const make = (files: HostFile[], used: () => Promise<Set<string>>) => { const asked: string[][] = []; const notes: Record<string, unknown>[] = [];
    const s = new StoreSweepService({ tenant: { findMany: async () => [...shops].map(([i, name]) => ({ id: i, name })) }, auditLog: { create: async (a: { data: Record<string, unknown> }) => { notes.push(a.data); } } } as never, { get: async () => null, setMany: async () => undefined } as never, { listStore: async () => files, deleteListed: async (p: string[]) => { asked.push(p); return p; } } as never, { used } as never); return { s, asked, notes }; };
  const old = (n: number, folder = 'A') => file(n, { folder, at: new Date(Date.now() - 40 * 86_400_000) });
  it('looking deletes nothing; clearing needs a look first, and searches again', async () => {
    let used = new Set([`${id(9)}.jpg`]); const w = make([old(1), old(2), old(9), old(3, 'B')], async () => used);
    await expect(w.s.startClean('u')).rejects.toThrow('Kiểm tra kho'); await w.s.run(false, null); expect(w.asked).toEqual([]); expect((await w.s.view()).count!.unused.files).toBe(3);
    used = new Set([`${id(9)}.jpg`, `${id(2)}.jpg`]); await w.s.run(true, 'u'); // put to use between the look and the press
    expect(w.asked.flat()).toEqual([`A/${id(1)}.jpg`, `B/${id(3)}.jpg`]); expect(w.notes.map((n) => [n.tenantId, (n.metadata as { files: number }).files])).toEqual([['A', 1], ['B', 1]]);
  });
  it('a search that fails deletes nothing and says so', async () => { const w = make([old(1)], async () => { throw new Error('db'); }); const j = await w.s.run(true, 'u'); expect(j.state).toBe('error'); expect(j.error).not.toMatch(/db/); expect(w.asked).toEqual([]); });
});
