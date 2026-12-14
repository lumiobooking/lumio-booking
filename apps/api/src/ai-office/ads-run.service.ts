import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, Optional, UnauthorizedException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser, resolveTenantScope } from '../common/tenant/tenant-context';
import { AiUsageService } from '../common/ai-usage.service';
import { agentModel, forModel } from '../common/ai-model';
import { type PlanInput } from './ads-plan';
import { firstJson } from './ads-json';
import {
  type Act, type LogLine, type RunStatus, type SheetStep, type Snap,
  BUILDER_SYSTEM, LIVE, MAX_ACTIONS, MAX_PER_STEP, PAIR_TTL_MIN, REVIEWER_SYSTEM, RUN_TTL_MIN,
  cleanSnapshot, hashSecret, makeAgentToken, makePairCode, mustHandOver, normalCode, onAdsSite, publicRun, reviewOf, runSheet, safeAct, screenText, statsOf, statsSheet,
} from './ads-run';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;

/** What the helper is told to do next. */
export type Tick =
  | { state: 'act'; step: { key: string; title: string; n: number; of: number }; act: Act }
  | { state: 'pause'; reason: string; step?: { key: string; title: string; n: number; of: number } }
  | { state: 'end'; status: RunStatus; note: string };

/**
 * rt404 — runs of the Lumio helper (rules: ./ads-run.ts).
 *
 * Two kinds of caller, never mixed:
 *   - the OWNER, signed in to Lumio: starts a run for an approved plan of
 *     their own salon, watches it, stops it;
 *   - the HELPER, holding the token of exactly one run: asks what to do next.
 * A helper token opens that run only; the salon comes from the run's row.
 */
@Injectable()
export class AdsRunService {
  private readonly log = new Logger(AdsRunService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Optional() private readonly usage?: AiUsageService,
  ) {}

  private get db(): Row { return this.prisma as Row; }

  private ownerScope(user: AuthenticatedUser): string {
    const tenantId = resolveTenantScope(user);
    if (!tenantId) throw new NotFoundException('No tenant context');
    if (user.role !== UserRole.SALON_ADMIN && user.role !== UserRole.SUPER_ADMIN) throw new ForbiddenException('Chỉ chủ tiệm mới cho AI dựng quảng cáo trên máy của mình.');
    return tenantId;
  }

  // ---------------------------------------------------------------- owner

  /** Start a run for an approved plan. The pairing code is shown once, here. */
  async start(user: AuthenticatedUser, planId: string, kindRaw?: unknown) {
    const kind = kindRaw === 'stats' ? 'stats' : 'build';
    const tenantId = this.ownerScope(user);
    const plan: Row = await this.db.adPlan.findFirst({ where: { id: String(planId || ''), tenantId } });
    if (!plan) throw new NotFoundException('Không tìm thấy kế hoạch.');
    // Building needs the owner's approval of this plan. Reading numbers back changes nothing, so any plan that was approved once may be read.
    if (kind === 'build' && !['approved', 'dry_run'].includes(plan.status)) throw new BadRequestException('Kế hoạch phải được chủ tiệm duyệt trước khi AI dựng.');
    if (kind === 'stats' && plan.status === 'draft') throw new BadRequestException('Kế hoạch này chưa được duyệt nên chưa có chiến dịch để đọc.');
    // One live run per salon: two AIs clicking in one ad account undo each other.
    await this.db.adRun.updateMany({ where: { tenantId, status: { in: LIVE } }, data: { status: 'stopped', note: 'Thay bằng lần chạy mới.', codeHash: null, tokenHash: null } });
    const code = makePairCode();
    const sheet = kind === 'stats' ? statsSheet(plan.input as PlanInput) : runSheet(plan.input as PlanInput);
    const row: Row = await this.db.adRun.create({
      data: {
        tenantId, planId: plan.id, kind, status: 'waiting', codeHash: hashSecret(normalCode(code)), sheet: sheet as never, stepKey: sheet[0].key,
        startedBy: user.userId ?? null, expiresAt: new Date(Date.now() + RUN_TTL_MIN * 60_000),
        log: [this.line('system', sheet[0].key, 'Đang chờ trình trợ giúp Lumio trên máy của anh/chị kết nối.')] as never,
      },
    });
    await this.audit.log({ tenantId, userId: user.userId, action: 'ads.run_started', resourceType: 'ad_run', resourceId: row.id, metadata: { planId: plan.id, kind } });
    return { ...publicRun(row), code, codeMinutes: PAIR_TTL_MIN };
  }

  async view(user: AuthenticatedUser, id: string) {
    const tenantId = this.ownerScope(user);
    const row: Row = await this.db.adRun.findFirst({ where: { id: String(id || ''), tenantId } });
    if (!row) throw new NotFoundException('Không tìm thấy lần chạy.');
    return publicRun(await this.expireIfDue(row));
  }

  /** The newest run of each plan of this salon (for the plans list). */
  async latest(user: AuthenticatedUser) {
    const tenantId = this.ownerScope(user);
    const rows: Row[] = await this.db.adRun.findMany({ where: { tenantId }, orderBy: { createdAt: 'desc' }, take: 40 });
    const seen = new Set<string>();
    return rows.filter((r) => { const k = `${r.planId}:${r.kind ?? 'build'}`; return seen.has(k) ? false : (seen.add(k), true); }).map(publicRun);
  }

  async stop(user: AuthenticatedUser, id: string) {
    const tenantId = this.ownerScope(user);
    const row: Row = await this.db.adRun.findFirst({ where: { id: String(id || ''), tenantId } });
    if (!row) throw new NotFoundException('Không tìm thấy lần chạy.');
    if (!LIVE.includes(row.status)) return publicRun(row);
    const done: Row = await this.finish(row, 'stopped', 'Chủ tiệm đã dừng.');
    await this.audit.log({ tenantId, userId: user.userId, action: 'ads.run_stopped', resourceType: 'ad_run', resourceId: row.id });
    return publicRun(done);
  }

  // --------------------------------------------------------------- helper

  /** The code the owner typed buys a token for that one run. Works once. */
  async pair(code: unknown) {
    const c = normalCode(code);
    if (c.length !== 8) throw new UnauthorizedException('Mã không đúng.');
    const row: Row = await this.db.adRun.findUnique({ where: { codeHash: hashSecret(c) } }).catch(() => null);
    if (!row || row.status !== 'waiting') throw new UnauthorizedException('Mã không đúng hoặc đã dùng.');
    if (Date.now() - new Date(row.createdAt).getTime() > PAIR_TTL_MIN * 60_000) {
      await this.finish(row, 'expired', 'Mã kết nối đã hết hạn.');
      throw new UnauthorizedException('Mã đã hết hạn. Bấm tạo mã mới trong Lumio.');
    }
    const token = makeAgentToken();
    const sheet = row.sheet as SheetStep[];
    await this.db.adRun.update({
      where: { id: row.id },
      data: { codeHash: null, tokenHash: hashSecret(token), pairedAt: new Date(), status: sheet[0].kind === 'review' ? 'reviewing' : 'building', log: this.push(row, this.line('system', sheet[0].key, 'Trình trợ giúp đã kết nối. AI bắt đầu.')) },
    });
    const t: Row = await this.db.tenant.findUnique({ where: { id: row.tenantId }, select: { name: true } }).catch(() => null);
    await this.audit.log({ tenantId: row.tenantId, userId: row.startedBy, action: 'ads.run_paired', resourceType: 'ad_run', resourceId: row.id });
    return { token, salon: String(t?.name || ''), steps: sheet.map((s) => ({ key: s.key, title: s.title })) };
  }

  private async byToken(token: unknown): Promise<Row> {
    const t = String(token ?? '');
    if (t.length < 20) throw new UnauthorizedException('Phiên trợ giúp không hợp lệ.');
    const row: Row = await this.db.adRun.findUnique({ where: { tokenHash: hashSecret(t) } }).catch(() => null);
    if (!row) throw new UnauthorizedException('Phiên trợ giúp không hợp lệ.');
    return row;
  }

  /**
   * One turn of the helper: "here is the screen, and what happened to the last
   * action" → the next single action, a pause, or the end.
   */
  async tick(token: unknown, body: { url?: unknown; text?: unknown; snapshot?: unknown; last?: unknown; resume?: unknown }): Promise<Tick> {
    let row: Row = await this.byToken(token);
    row = await this.expireIfDue(row);
    const sheet = row.sheet as SheetStep[];
    const stepOf = (key: string) => { const n = Math.max(0, sheet.findIndex((s) => s.key === key)); return { step: sheet[n], pos: { key: sheet[n].key, title: sheet[n].title, n: n + 1, of: sheet.length } }; };
    if (!LIVE.includes(row.status)) return { state: 'end', status: row.status, note: String(row.note || '') };
    const { step, pos } = stepOf(row.stepKey);

    if (row.status === 'needs_owner') {
      if (body.resume !== true) return { state: 'pause', reason: String(row.note || 'Đang chờ anh/chị.'), step: pos };
      row = await this.db.adRun.update({ where: { id: row.id }, data: { status: step.kind === 'review' ? 'reviewing' : 'building', note: null, stepTries: 0, log: this.push(row, this.line('system', step.key, 'Anh/chị đã bấm tiếp tục.')) } });
    }
    if (!onAdsSite(body.url)) return this.pause(row, step, 'Mở tab Trình quản lý quảng cáo của Facebook (adsmanager.facebook.com) rồi bấm "Tiếp tục".', pos);
    const hand = mustHandOver(body.url, body.text);
    if (hand) return this.pause(row, step, hand, pos);

    const last = (body.last ?? null) as { ok?: unknown; note?: unknown } | null;
    if (last && last.ok === false) row = await this.db.adRun.update({ where: { id: row.id }, data: { log: this.push(row, this.line(step.kind === 'review' ? 'reviewer' : 'builder', step.key, `Không làm được: ${String(last.note ?? '').slice(0, 120)}`, false)) } });

    if (row.actions >= MAX_ACTIONS) { const end = await this.finish(row, 'failed', 'AI đã thao tác quá số lần cho phép. Lumio dừng lại để an toàn.'); return { state: 'end', status: end.status, note: end.note }; }
    if (row.stepTries >= MAX_PER_STEP) return this.pause(row, step, `AI chưa làm xong bước "${step.title}". Anh/chị làm giúp bước này trên màn hình, rồi bấm "Tiếp tục".`, pos, true);

    const snap = cleanSnapshot(body.snapshot);
    if (!snap.length) return { state: 'act', step: pos, act: { do: 'wait', why: 'Đang chờ trang tải xong.' } };
    const plan: Row = await this.db.adPlan.findFirst({ where: { id: row.planId, tenantId: row.tenantId } });
    if (!plan) { const end = await this.finish(row, 'failed', 'Kế hoạch không còn.'); return { state: 'end', status: end.status, note: end.note }; }

    return step.kind === 'review' ? this.reviewTurn(row, sheet, step, pos, snap, plan.input as PlanInput) : this.buildTurn(row, sheet, step, pos, snap, plan.input as PlanInput);
  }

  private async buildTurn(row: Row, sheet: SheetStep[], step: SheetStep, pos: { key: string; title: string; n: number; of: number }, snap: Snap[], plan: PlanInput): Promise<Tick> {
    const recent = (row.log as LogLine[]).filter((l) => l.step === step.key && l.who === 'builder').slice(-6).map((l) => `- ${l.text}`).join('\n');
    const raw = await this.ask(row.tenantId, BUILDER_SYSTEM,
      `STEP ${pos.n}/${pos.of}: ${step.title}\nGOAL: ${step.goal}\n${recent ? `WHAT YOU ALREADY DID IN THIS STEP:\n${recent}\n` : ''}\nSCREEN:\n${screenText(snap)}`);
    if (!raw) return this.pause(row, step, 'AI đang bận, chưa trả lời được. Bấm "Tiếp tục" để thử lại.', pos);
    const safe = safeAct(raw, snap, step, plan);
    if ('refused' in safe) {
      await this.db.adRun.update({ where: { id: row.id }, data: { stepTries: { increment: 1 }, actions: { increment: 1 }, log: this.push(row, this.line('system', step.key, safe.refused, false)) } });
      return { state: 'act', step: pos, act: { do: 'wait', why: 'Lumio vừa chặn một thao tác không an toàn. AI thử lại.' } };
    }
    const act = safe.act;
    if (act.do === 'need_human') return this.pause(row, step, `AI cần anh/chị giúp: ${act.why}`, pos, true);
    if (act.do === 'step_done') {
      const next = sheet[sheet.findIndex((s) => s.key === step.key) + 1];
      await this.db.adRun.update({
        where: { id: row.id },
        data: { stepKey: next.key, stepTries: 0, status: next.kind === 'review' ? 'reviewing' : 'building', log: this.push(row, this.line('builder', step.key, `Xong: ${step.title}.`, true)) },
      });
      return { state: 'act', step: { key: next.key, title: next.title, n: pos.n + 1, of: pos.of }, act: { do: 'wait', why: next.kind === 'review' ? 'AI thứ hai bắt đầu đọc lại bản nháp.' : `Sang bước: ${next.title}.` } };
    }
    await this.db.adRun.update({ where: { id: row.id }, data: { stepTries: { increment: 1 }, actions: { increment: 1 }, log: this.push(row, this.line('builder', step.key, act.why)) } });
    return { state: 'act', step: pos, act };
  }

  private async reviewTurn(row: Row, _sheet: SheetStep[], step: SheetStep, pos: { key: string; title: string; n: number; of: number }, snap: Snap[], plan: PlanInput): Promise<Tick> {
    const fields = step.want.map((w) => `- ${w.field}: ${w.label}`).join('\n');
    const found = (row.review && !Array.isArray(row.review) ? (row.review as { found?: Record<string, string> }).found : null) ?? {};
    const raw = await this.ask(row.tenantId, REVIEWER_SYSTEM,
      `FIELDS TO READ:\n${fields}\n\nALREADY READ:\n${JSON.stringify(found)}\n\nSCREEN:\n${screenText(snap)}`);
    if (!raw) return this.pause(row, step, 'AI rà soát đang bận. Bấm "Tiếp tục" để thử lại.', pos);
    const o = raw as Record<string, unknown>;
    const why = String(o.why ?? '').replace(/\s+/g, ' ').slice(0, 160) || 'Đang đọc lại bản nháp.';
    const seen: Record<string, string> = { ...found };
    if (o.found && typeof o.found === 'object') for (const [k, v] of Object.entries(o.found as Record<string, unknown>)) if (step.want.some((w) => w.field === k) && String(v ?? '').trim()) seen[k] = String(v).slice(0, 300);
    if ((o.do === 'report' || row.stepTries + 1 >= MAX_PER_STEP) && row.kind === 'stats') {
      // rt405: a read of the running campaign's numbers. Nothing to compare; one thing to warn about.
      const st = statsOf(seen, plan);
      const end: Row = await this.db.adRun.update({
        where: { id: row.id },
        data: { status: 'passed', note: st.note, review: st.rows as never, tokenHash: null, log: this.push(row, this.line('reviewer', step.key, st.note, !st.over)) },
      });
      await this.audit.log({ tenantId: row.tenantId, userId: row.startedBy, action: st.over ? 'ads.run_overspend_seen' : 'ads.run_stats_read', resourceType: 'ad_run', resourceId: row.id, metadata: { spentCents: st.spentCents } });
      return { state: 'end', status: end.status, note: st.note };
    }
    if (o.do === 'report' || row.stepTries + 1 >= MAX_PER_STEP) {
      const rows = reviewOf(step.want, seen);
      const bad = rows.filter((r) => !r.ok);
      const status: RunStatus = bad.length ? 'review_failed' : 'passed';
      const note = bad.length
        ? `Có ${bad.length} cài đặt chưa khớp kế hoạch: ${bad.map((b) => b.label).join(', ')}. Đừng đăng; sửa trên màn hình hoặc cho AI dựng lại.`
        : 'Bản nháp khớp kế hoạch đã duyệt. Anh/chị xem lại rồi tự bấm Đăng (Publish) khi sẵn sàng.';
      const end: Row = await this.db.adRun.update({
        where: { id: row.id },
        data: { status, note, review: rows as never, tokenHash: null, log: this.push(row, this.line('reviewer', step.key, note, !bad.length)) },
      });
      await this.audit.log({ tenantId: row.tenantId, userId: row.startedBy, action: bad.length ? 'ads.run_review_failed' : 'ads.run_passed', resourceType: 'ad_run', resourceId: row.id, metadata: { bad: bad.map((b) => b.field) } });
      return { state: 'end', status: end.status, note };
    }
    // The reviewer may look around; it may never type, and never press a forbidden control.
    const safe = safeAct(o.do === 'click' ? { do: 'click', i: o.i, why } : o.do === 'scroll' ? { do: 'scroll', dir: o.dir, why } : { do: 'wait', why }, snap, step, {} as PlanInput);
    await this.db.adRun.update({ where: { id: row.id }, data: { stepTries: { increment: 1 }, actions: { increment: 1 }, review: { found: seen } as never, log: this.push(row, this.line('reviewer', step.key, 'refused' in safe ? safe.refused : why, 'refused' in safe ? false : undefined)) } });
    return { state: 'act', step: pos, act: 'refused' in safe ? { do: 'wait', why: 'Lumio vừa chặn một thao tác.' } : safe.act };
  }

  // -------------------------------------------------------------- helpers

  private line(who: LogLine['who'], step: string, text: string, ok?: boolean): LogLine {
    return { at: new Date().toISOString(), step, who, text: text.slice(0, 300), ...(ok === undefined ? {} : { ok }) };
  }
  private push(row: Row, l: LogLine): never {
    const log = Array.isArray(row.log) ? (row.log as LogLine[]) : [];
    return [...log, l].slice(-400) as never;
  }

  private async pause(row: Row, step: SheetStep, reason: string, pos: { key: string; title: string; n: number; of: number }, logIt = false): Promise<Tick> {
    if (row.status !== 'needs_owner' || row.note !== reason) {
      await this.db.adRun.update({ where: { id: row.id }, data: { status: 'needs_owner', note: reason, ...(logIt || row.note !== reason ? { log: this.push(row, this.line('system', step.key, reason)) } : {}) } });
    }
    return { state: 'pause', reason, step: pos };
  }

  private async finish(row: Row, status: RunStatus, note: string): Promise<Row> {
    const sheet = row.sheet as SheetStep[];
    return this.db.adRun.update({ where: { id: row.id }, data: { status, note, codeHash: null, tokenHash: null, log: this.push(row, this.line('system', String(row.stepKey || sheet[0].key), note, status === 'passed')) } });
  }

  private async expireIfDue(row: Row): Promise<Row> {
    if (!LIVE.includes(row.status) || new Date(row.expiresAt).getTime() > Date.now()) return row;
    return this.finish(row, 'expired', 'Lần chạy đã quá thời gian cho phép. Tạo lần chạy mới nếu cần.');
  }

  /** One model call that must answer with a JSON object. null = no usable answer. */
  private async ask(tenantId: string, system: string, user: string): Promise<Record<string, unknown> | null> {
    const key = process.env.ANTHROPIC_API_KEY;
    if (!key) return null;
    try {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify(forModel({ model: adsRunModel(), max_tokens: 500, system, messages: [{ role: 'user', content: user.slice(0, 60_000) }] })),
      });
      if (!res.ok) { this.usage?.record({ feature: 'ads-run', tenantId, model: 'unknown', input: 0, output: 0, failed: true }); return null; }
      const data = (await res.json()) as { content?: { text?: string }[]; model?: string; usage?: Record<string, number> };
      this.usage?.record({ feature: 'ads-run', tenantId, model: data.model || adsRunModel(), input: Number(data.usage?.input_tokens ?? 0) || 0, output: Number(data.usage?.output_tokens ?? 0) || 0 });
      return firstJson((data.content ?? []).map((c) => c.text ?? '').join(''));
    } catch (e) {
      this.log.warn(`ads-run model call failed: ${String(e).slice(0, 120)}`);
      return null;
    }
  }
}

/** The model that drives the browser: set ADS_RUN_MODEL, else the agent model. */
export function adsRunModel(): string { return process.env.ADS_RUN_MODEL || agentModel(); }

export { firstJson } from './ads-json';
