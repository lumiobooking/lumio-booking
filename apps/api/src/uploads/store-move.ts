/**
 * rt744 — MOVING THE OLD HOST'S FILES INTO R2 WITHOUT CHANGING ONE ADDRESS.
 *
 * A post already on the calendar names its pictures by the old host's address. Nothing in the database is rewritten: every
 * file still in use is copied to the same path in R2, and when all of them stand there the old address itself is pointed at
 * R2 (one change in Cloudflare, by a person). Until then the old host goes on serving them, and until a person deletes
 * them there, nothing is lost: this only ever copies.
 */
import { typeOf } from './r2';
import { KEEP_DAYS, isLumioName, type HostFile } from './store-sweep';

/** a file larger than this is not a post's picture or clip */
export const COPY_MAX = 1_000_000_000;
export interface MovePlan { todo: HostFile[]; there: number; unused: number; odd: number; bytes: number }

/**
 * What is still to be copied. Left behind: what nothing in the database names (the same rule as the clearing), and what is
 * not a picture, a clip or a sound (a web page's own files). A file already in R2 at its full size is done. Pure.
 */
export function planMove(files: readonly HostFile[], inR2: ReadonlyMap<string, number>, used: ReadonlySet<string>, now: Date): MovePlan {
  const p: MovePlan = { todo: [], there: 0, unused: 0, odd: 0, bytes: 0 }; const cut = now.getTime() - KEEP_DAYS * 86_400_000;
  for (const f of files) {
    const rel = f.folder ? `${f.folder}/${f.name}` : f.name;
    if (!typeOf(f.name) || !f.size || f.size > COPY_MAX || !/^[A-Za-z0-9_. -]+$/.test(f.name)) { p.odd += 1; continue; }
    if (inR2.get(rel) === f.size) { p.there += 1; continue; }
    if (isLumioName(f.name) && !used.has(f.name) && f.at && f.at.getTime() < cut) { p.unused += 1; continue; }
    p.todo.push(f); p.bytes += f.size;
  }
  // the smallest first: most of the pictures stand there within minutes, the long clips follow
  p.todo.sort((a, b) => a.size - b.size); return p;
}
