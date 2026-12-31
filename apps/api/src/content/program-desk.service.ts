import { ForbiddenException, Injectable } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { PrismaService } from '../prisma/prisma.service';
import { PROMO_RUNS_KEY, currentRun, readStore } from '../promotions/promo-run';
import { capsFor, levelOf } from '../support/support-scope';
import { cleanTeam } from '../support/support-teams';
import { currencyOf } from './ads-proposal';
import { tradeOf } from './client-programs';
import { EVENT_AHEAD, boardWaiting } from './program-board';
import { CLIENT_PLAYS_KEY, buildPlays, changedSince, cleanPlays } from './program-plays';

type Row = any; // eslint-disable-line @typescript-eslint/no-explicit-any
export interface DeskShop { id: string; name: string; /** the owner asked for something and waits for Lumio */ asks: number; /** agreed, and one press away from running */ start: number; /** seasons whose posts are due */ events: string[]; /** Lumio answered or changed something, the owner has not said yes yet */ owner: number; running: number }

/**
 * rt753 — "Chương trình của khách" on the agency page: across the shops of my team, who waits for Lumio, what is agreed and
 * not running yet, which season has to be prepared, who has something to answer. Names and counts only, read from each
 * shop's own row; the work itself is done inside that shop. One read of the settings, no AI and no timer.
 */
@Injectable()
export class ProgramDeskService {
  constructor(private readonly prisma: PrismaService) {}
  private get db(): Row { return this.prisma as Row; }

  async list(user: AuthenticatedUser): Promise<{ items: DeskShop[] }> {
    if (user.role !== UserRole.SUPER_ADMIN && (user.role as string) !== 'SUPPORT') throw new ForbiddenException('Mục này chỉ dành cho đội Lumio.');
    const me: Row = user.userId ? await this.db.user.findUnique({ where: { id: user.userId }, select: { supportTeam: true, supportLevel: true, supportCaps: true } }).catch(() => null) : null;
    const boss = user.role === UserRole.SUPER_ADMIN; const team = cleanTeam(me?.supportTeam) || null;
    if (!boss && !capsFor(levelOf(me?.supportLevel ?? null), me?.supportCaps ?? null).includes('marketing' as never)) return { items: [] };
    const mine = boss && !team ? {} : { OR: [...(team ? [{ supportTeam: team }] : []), { supportTeam: null }, { supportTeam: '' }] };
    const shops: Row[] = await this.db.tenant.findMany({ where: { deletedAt: null, status: 'ACTIVE', ...mine }, select: { id: true, name: true, market: true, businessType: true }, take: 2000 });
    if (!shops.length) return { items: [] };
    const rows: Row[] = await this.db.setting.findMany({ where: { tenantId: { in: shops.map((s) => s.id) }, key: { in: [CLIENT_PLAYS_KEY, 'industry', PROMO_RUNS_KEY] } }, select: { tenantId: true, key: true, value: true } });
    const of = (id: string, key: string) => rows.find((r) => r.tenantId === id && r.key === key)?.value ?? null; const today = new Date().toISOString().slice(0, 10);
    const items = shops.flatMap((t): DeskShop[] => {
      const raw = of(t.id, CLIENT_PLAYS_KEY); if (!raw) return [];
      const trade = raw.tradeOk === 'WASH' ? 'WASH' : tradeOf(of(t.id, 'industry'), t.businessType); const currency = currencyOf(t.market); const c = cleanPlays(raw, trade, currency); if (!c.sent) return [];
      const plays = buildPlays(trade, currency, c.nums, c.text, { board: c.board, extra: c.extra, today, south: String(t.market ?? '').toUpperCase() === 'AU' }); const picks = c.decision?.picks ?? [];
      const old = changedSince(plays, c.decision); const cur = currentRun(readStore(of(t.id, PROMO_RUNS_KEY)), today);
      const events = plays.filter((p) => { const sp = p.board?.span; if (!sp || p.board?.how !== 'event' || !picks.includes(p.key) || old.includes(p.key)) return false; const days = Math.round((Date.parse(sp.from) - Date.parse(today)) / 86_400_000); return days <= EVENT_AHEAD && sp.to >= today && !cur; }).map((p) => p.title);
      const ready = boardWaiting(picks, c.run).filter((k) => !old.includes(k) && plays.some((p) => p.key === k)).length + c.due.length; const edits = Object.values(c.edits);
      const x: DeskShop = { id: t.id, name: String(t.name ?? ''), asks: edits.filter((e) => e.state === 'new').length + (c.ask ? 1 : 0), start: ready, events, owner: edits.filter((e) => e.state === 'offer').length + (old.length ? 1 : 0) + (!c.decision && !c.ask ? 1 : 0), running: Object.values(c.run).filter((r) => !r.to).length };
      return x.asks || x.start || x.events.length || x.owner || x.running ? [x] : [];
    });
    const rank = (x: DeskShop) => (x.asks ? 0 : x.start ? 1 : x.events.length ? 2 : x.owner ? 3 : 4);
    return { items: items.sort((a, b) => rank(a) - rank(b) || b.asks - a.asks || b.start - a.start || a.name.localeCompare(b.name)) };
  }
}
