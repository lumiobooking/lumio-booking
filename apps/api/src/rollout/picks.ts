import { currencyOf } from '../content/ads-proposal';
import { tradeOf } from '../content/client-programs';
import { boardWaiting } from '../content/program-board';
import { buildPlays, chosenKeys, cleanPlays } from '../content/program-plays';
import type { Pick } from './rollout';

type Row = any; // eslint-disable-line @typescript-eslint/no-explicit-any
/** rt755 — the programs a shop's owner has chosen on the plan link, in the words they were shown. Pure. */
export function picksOf(raw: Row, industry: unknown, shop: { market?: string | null; businessType?: string | null }, today: string): { sent: boolean; picks: Pick[]; /** chosen, and not switched on yet; null = this older set cannot be read */ waiting: string[] | null } {
  if (!raw) return { sent: false, picks: [], waiting: null };
  const trade = raw.tradeOk === 'WASH' ? 'WASH' : tradeOf(industry as never, shop.businessType as never); const currency = currencyOf(shop.market as never);
  const c = cleanPlays(raw, trade, currency); if (!c.sent) return { sent: false, picks: [], waiting: null };
  const plays = buildPlays(trade, currency, c.nums, c.text, { board: c.board, extra: c.extra, today, south: String(shop.market ?? '').toUpperCase() === 'AU' });
  const off = c.board ? boardWaiting(c.decision?.picks ?? [], c.run).flatMap((k) => plays.find((x) => x.key === k)?.title ?? []) : null;
  return { sent: true, waiting: off, picks: chosenKeys(c.decision).flatMap((k) => { const p = plays.find((x) => x.key === k); return p ? [{ key: k, title: p.title, terms: String(c.decision!.terms[k] ?? '') }] : []; }) };
}
