import { Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AiUsageService } from '../common/ai-usage.service';
import { chat as llmChat, type ChatMessage } from '../common/llm';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { AutopilotService } from './autopilot.service';
import { RECIPES_BY_TRADE } from './design-recipes';
import {
  KEEP, LEARNED_KEY, LEARN_ACTION, LEARN_RUN_KEY, LEARN_SYSTEM, MARK_SYSTEM, admitted, cleanLearned, learnQuestion, markQuestion, monthOf, parseMarks, parseProposals, usable,
  type Group, type Learned,
} from './recipe-learn';

type Row = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/** The sample photo a proposed look is drawn on, by the first manner it suits. Never published. */
const SAMPLE: Record<Group, string> = { NAIL: 'nail-mauve', BEAUTY: 'nail-mauve', CALM: 'spa', FOOD: 'pho', CAFE: 'matcha', CLEAN: 'spa' };
const WORDS = { headline: 'Fresh looks for the new season', sub: 'Book online', salon: 'Sample Studio', link: 'example.com/book', accent: '#B4533C', lang: 'en' };

function textOf(out: { ok: boolean; reply?: unknown }): string {
  if (!out.ok) return '';
  const c = (out.reply as { content?: unknown } | undefined)?.content;
  return Array.isArray(c) ? c.map((b) => (b && typeof b === 'object' && (b as { type?: string }).type === 'text' ? String((b as { text?: string }).text ?? '') : '')).join('') : String(c ?? '');
}

/**
 * rt613 — the library's monthly refresh (see recipe-learn.ts for the rules).
 * This is platform data, not a salon's: the learned looks live in
 * platform_config and are the same for every tenant; nothing of any salon —
 * no photo, no words, no name — goes to the model here.
 */
@Injectable()
export class RecipeLearnService {
  private readonly log = new Logger(RecipeLearnService.name);
  private cache: { at: number; list: Learned[] } | null = null;
  /** The model call and the sample folder, as fields so a test can stand in for them. */
  private ask: typeof llmChat = llmChat;
  private samples = path.join(__dirname, '..', '..', '..', 'assets', 'design-samples');

  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly autopilot: AutopilotService, @Optional() private readonly usage?: AiUsageService) {}
  private get db(): Row { return this.prisma as Row; }

  /** The learned looks, checked again on every read; held for ten minutes so a busy drafting night is not a read per post. */
  async learned(now = Date.now()): Promise<Learned[]> {
    if (this.cache && now - this.cache.at < 10 * 60_000) return this.cache.list;
    const row: Row = await this.db.platformConfig.findUnique({ where: { key: LEARNED_KEY } }).catch(() => null);
    let list: Learned[] = [];
    try { list = cleanLearned(row?.value ? JSON.parse(String(row.value)) : []); } catch { list = []; }
    this.cache = { at: now, list };
    return list;
  }

  private async write(list: Learned[]) {
    const value = JSON.stringify(list.slice(0, KEEP));
    await this.db.platformConfig.upsert({ where: { key: LEARNED_KEY }, create: { key: LEARNED_KEY, value }, update: { value } });
    this.cache = null;
  }

  /** For the designer-machine page: what has been learned (platform staff only — the controller says who). */
  async list() {
    const month: Row = await this.db.platformConfig.findUnique({ where: { key: LEARN_RUN_KEY } }).catch(() => null);
    return { lastMonth: month?.value ? String(month.value) : null, looks: (await this.learned(0)).map((l) => ({ key: l.recipe.key, name: l.recipe.name.vi, groups: l.groups, month: l.month, score: l.score })) };
  }

  /** Take a learned look out of the library (it stops being offered; posts already drawn keep their picture). */
  async remove(user: AuthenticatedUser, key: string) {
    const list = await this.learned(0);
    if (!list.some((l) => l.recipe.key === key)) throw new NotFoundException('Không tìm thấy mẫu này.');
    await this.write(list.filter((l) => l.recipe.key !== key));
    await this.audit.log({ tenantId: null, userId: user.userId, action: 'design.recipe_removed', resourceType: 'design_recipe', resourceId: key, metadata: {} }).catch(() => undefined);
    return { ok: true };
  }

  /**
   * Once a calendar month: ask for new looks, check them, draw them, have them
   * marked, keep the best. The month is written down BEFORE the first call, so
   * whatever happens there are at most two model calls a month. Where the API
   * cannot draw or has no model key, nothing runs and the month is not used up.
   */
  async runMonthly(now = new Date()): Promise<{ ran: boolean; kept: string[] }> {
    if (!process.env.ANTHROPIC_API_KEY && !process.env.OPENAI_API_KEY) return { ran: false, kept: [] };
    const drawer = this.autopilot.getDrawer();
    if (!drawer) return { ran: false, kept: [] };
    const month = monthOf(now);
    const last: Row = await this.db.platformConfig.findUnique({ where: { key: LEARN_RUN_KEY } }).catch(() => null);
    if (last && String(last.value) === month) return { ran: false, kept: [] };
    await this.db.platformConfig.upsert({ where: { key: LEARN_RUN_KEY }, create: { key: LEARN_RUN_KEY, value: month }, update: { value: month } });

    const have = await this.learned(0);
    const taken = new Set([...Object.values(RECIPES_BY_TRADE).flat().map((r) => r.key), ...have.map((l) => l.recipe.key)]);
    const asked = await this.ask({ system: LEARN_SYSTEM, messages: [{ role: 'user', content: learnQuestion([...taken]) }], max_tokens: 9000, timeoutMs: 120_000, retry: false });
    this.record(asked);
    const good = usable(parseProposals(textOf(asked)), taken);
    const done = async (kept: string[], note: Record<string, unknown>) => {
      await this.audit.log({ tenantId: null, userId: null, action: LEARN_ACTION, resourceType: 'design_recipe', resourceId: month, metadata: { kept, ...note } }).catch(() => undefined);
      return { ran: true, kept };
    };
    if (!good.length) return done([], { proposed: 0 });

    // drawn here, on a bundled sample photo — no salon's photo or words are involved
    const drawn: { item: (typeof good)[number]; jpg: Buffer }[] = [];
    for (const g of good) {
      try {
        const photo = fs.readFileSync(path.join(this.samples, `${SAMPLE[g.groups[0]]}.jpg`));
        const n = g.recipe.photos[0];
        drawn.push({ item: g, jpg: await drawer.draw(g.recipe as unknown as Record<string, unknown>, 'feed', Array.from({ length: n }, () => photo), WORDS) });
      } catch (e) { this.log.warn(`learn draw ${g.recipe.key}: ${e instanceof Error ? e.message : e}`); }
    }
    if (!drawn.length) return done([], { proposed: good.length, drawn: 0 });

    const marked = await this.ask({
      system: MARK_SYSTEM,
      messages: [{ role: 'user', content: [
        ...drawn.map((d) => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: d.jpg.toString('base64') } })),
        { type: 'text', text: markQuestion(drawn.length) },
      ] }] as unknown as ChatMessage[],
      max_tokens: 300, timeoutMs: 60_000, retry: false,
    });
    this.record(marked);
    const marks = parseMarks(textOf(marked), drawn.length);
    if (!marks) return done([], { proposed: good.length, drawn: drawn.length, marked: false });
    const keep = admitted(drawn.map((d) => d.item), marks);
    if (keep.length) await this.write([...keep.map((k) => ({ recipe: k.item.recipe, groups: k.item.groups, month, score: k.score })), ...have]);
    const kept = keep.map((k) => k.item.recipe.key);
    if (kept.length) this.log.log(`Learned ${kept.length} new look(s): ${kept.join(', ')}`);
    return done(kept, { proposed: good.length, drawn: drawn.length, scores: marks.map((m) => m.score) });
  }

  private record(out: { ok: boolean; reply?: { usage?: { model?: string; input?: number; output?: number } } }) {
    this.usage?.record({ feature: 'autopilot', tenantId: null as never, model: out.ok ? out.reply?.usage?.model ?? 'unknown' : 'unknown', input: out.ok ? out.reply?.usage?.input ?? 0 : 0, output: out.ok ? out.reply?.usage?.output ?? 0 : 0 });
  }
}
