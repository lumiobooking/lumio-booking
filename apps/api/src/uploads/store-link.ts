/**
 * rt742 — ONE DOOR TO THE MEDIA HOST.
 *
 * Every picture and clip is written to the same shared host over FTP: a post's photos, a clip a person uploads, what the
 * machine draws at night. Each write opened its own connection, as many at once as there was work, and tried exactly
 * once: one dropped connection and the shop read "Không tải lên được. Thử lại giúp em", with nothing to say why
 * (Kampai Sushi, 30/12/2026 — a TikTok clip that had already reached our server). Here:
 *   - at most a few connections are open at a time, the rest wait their turn;
 *   - a connection that drops, times out or is told "too many" is tried again on a fresh one;
 *   - a refusal that trying again cannot mend (wrong password, disk full) is not repeated, and is said in plain words with
 *     a short code, so a screenshot is enough to know what happened. The host's own words go to the log only.
 */
import type { Client } from 'basic-ftp';

export type StoreFault = 'BUSY' | 'LINK' | 'LOGIN' | 'FULL' | 'DENIED' | 'OTHER';

/** What went wrong, from the host's reply code first and its words second. Pure. */
export function storeFault(e: unknown): StoreFault {
  const code = Number((e as { code?: unknown })?.code); const net = String((e as { code?: unknown })?.code ?? ''); const m = String((e as { message?: unknown })?.message ?? e ?? '').toLowerCase();
  if (code === 552 || code === 452 || /quota|no space|disk full|insufficient storage/.test(m)) return 'FULL';
  if (code === 421 || /too many (connections|users)|maximum number|connection limit|max.* clients/.test(m)) return 'BUSY';
  if (code === 530 || code === 430 || /login (incorrect|authentication failed)|not logged in/.test(m)) return 'LOGIN';
  if (code === 550 || code === 553 || /permission denied/.test(m)) return 'DENIED';
  if ([425, 426, 450, 451].includes(code) || /^(ECONN|ETIMEDOUT|EPIPE|ENOTFOUND|EAI_AGAIN|EHOST|ENET)/.test(net) || /timeout|timed out|socket|closed|econnreset|econnrefused|epipe|server sent fin|network|connection/.test(m)) return 'LINK';
  return 'OTHER';
}
/** Trying again on a fresh connection can mend these; a wrong password or a full disk it cannot. */
export const worthRetry = (f: StoreFault): boolean => f === 'BUSY' || f === 'LINK' || f === 'OTHER';

export const STORE_SAYS: Record<StoreFault, string> = {
  BUSY: 'Kho file đang quá nhiều lượt gửi cùng lúc. Đợi khoảng 1 phút rồi bấm gửi lại.',
  LINK: 'Mất kết nối với kho file, đã tự thử lại mà chưa được. Đợi khoảng 1 phút rồi bấm gửi lại.',
  LOGIN: 'Kho file từ chối đăng nhập. Gửi lại cũng không được, báo Lumio kiểm tra giúp.',
  FULL: 'Kho file đã hết chỗ. Gửi lại cũng không được, báo Lumio kiểm tra giúp.',
  DENIED: 'Kho file không cho ghi vào thư mục này. Báo Lumio kiểm tra giúp.',
  OTHER: 'Kho file không nhận được file này. Thử lại một lần, vẫn lỗi thì báo Lumio.',
};
export const storeMessage = (f: StoreFault): string => `${STORE_SAYS[f]} (mã KHO-${f})`;

/** The host said no. `message` is fit for a person; the host's own words are in `raw`, for the log. */
export class StoreError extends Error {
  constructor(readonly fault: StoreFault, readonly raw: string, readonly tries: number) { super(storeMessage(fault)); this.name = 'StoreError'; }
}

export const OPEN_AT_ONCE = 3;
export const WAITS_MS = [1_500, 5_000];
let open = 0; const line: (() => void)[] = [];
async function enter() { if (open < OPEN_AT_ONCE) { open += 1; return; } await new Promise<void>((r) => line.push(r)); }
function leave() { const next = line.shift(); if (next) next(); else open -= 1; }

const seen: { lastOkAt: number | null; lastFailAt: number | null; fault: StoreFault | null; streak: number } = { lastOkAt: null, lastFailAt: null, fault: null, streak: 0 };
const ago = (t: number | null, now: number) => (t === null ? null : Math.round((now - t) / 1000));
/** For the public health probe: is the media host taking files? The kind of failure only — no address, no salon, no reply text. */
export const storeReport = (now = Date.now()) => ({ ok: seen.streak === 0, fault: seen.streak ? seen.fault : null, failuresInARow: seen.streak, lastOkAgoSec: ago(seen.lastOkAt, now), lastFailAgoSec: ago(seen.lastFailAt, now), open, waiting: line.length });

/**
 * Run `work` on a connection of its own, in turn, again on a fresh one when that can help. `once` is for work that
 * cannot be repeated (a stream already part-read): it says so by returning false.
 */
export async function onStore<T>(make: () => Client, login: (c: Client) => Promise<unknown>, work: (c: Client) => Promise<T>, o: { again?: () => boolean; log?: (m: string) => void; wait?: (ms: number) => Promise<void> } = {}): Promise<T> {
  const wait = o.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  await enter();
  try {
    for (let i = 0; ; i += 1) {
      const c = make();
      try {
        await login(c); const out = await work(c);
        seen.lastOkAt = Date.now(); seen.streak = 0; seen.fault = null; return out;
      } catch (e) {
        const fault = storeFault(e); const raw = e instanceof Error ? e.message : String(e);
        o.log?.(`media host ${fault} (try ${i + 1}): ${raw}`);
        if (worthRetry(fault) && i < WAITS_MS.length && (o.again?.() ?? true)) { c.close(); await wait(WAITS_MS[i]); continue; }
        seen.lastFailAt = Date.now(); seen.streak += 1; seen.fault = fault;
        throw new StoreError(fault, raw, i + 1);
      } finally { c.close(); }
    }
  } finally { leave(); }
}
