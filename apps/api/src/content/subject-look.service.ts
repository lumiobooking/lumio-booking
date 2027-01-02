import { BadRequestException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AiUsageService } from '../common/ai-usage.service';
import { resolveIndustry, INDUSTRY_KEY } from '../common/industry';
import { chat as llmChat, type ChatMessage } from '../common/llm';
import { styleFor } from './design-style';
import { LOOKS_A_DAY, MAX_FRAMES, colName, gridOf, lookOf, readSubjects, subjectAsk, withLook, type Look, type Moment } from './subject-look';

type Row = any; // eslint-disable-line @typescript-eslint/no-explicit-any
type Canvas = { createCanvas: (w: number, h: number) => Row; loadImage: (b: Buffer) => Promise<Row> };
const MOST_BYTES = 30_000_000;

/** rt767 — asks once, for a file a design is made from, where the product is in it (the rules: subject-look.ts). Every read and write names the shop. */
@Injectable()
export class SubjectLookService {
  private readonly log = new Logger(SubjectLookService.name);
  private canvas: Canvas | null | undefined;
  /** files that could not be read or were not answered: not asked again for some hours */
  private readonly later = new Map<string, number>();
  private today = { day: '', n: 0 };
  /** one file at a time on the whole server: each is a decoded photo in memory */
  private tail: Promise<unknown> = Promise.resolve();
  constructor(private readonly prisma: PrismaService, @Optional() private readonly usage?: AiUsageService) {}
  private get db(): Row { return this.prisma as Row; }

  private lib(): Canvas | null {
    if (this.canvas === undefined) { try { this.canvas = require('@napi-rs/canvas') as Canvas; } catch { this.canvas = null; } } // eslint-disable-line @typescript-eslint/no-var-requires
    return this.canvas;
  }
  available(): boolean { return !!(process.env.ANTHROPIC_API_KEY || process.env.OPENAI_API_KEY) && !!this.lib(); }

  /** The photos a design is about to be made from: those not looked at yet are, now. Gives each row's framing as it stands after. Never throws. */
  async photos(tenantId: string, rows: Row[]): Promise<Map<string, unknown>> {
    const out = new Map<string, unknown>(rows.map((r) => [String(r.id), r.framing ?? null]));
    for (const r of rows.slice(0, 6)) {
      if (r.mediaType === 'video' || lookOf(r.framing).done || !/^https:\/\//i.test(String(r.url ?? ''))) continue;
      const f = await this.once(String(r.id), () => this.photo(tenantId, r)); if (f) out.set(String(r.id), f);
    }
    return out;
  }
  private async once<T>(id: string, job: () => Promise<T | null>): Promise<T | null> {
    const day = new Date().toISOString().slice(0, 10); if (this.today.day !== day) { this.today = { day, n: 0 }; this.later.clear(); }
    if (!this.available() || this.today.n >= LOOKS_A_DAY || (this.later.get(id) ?? 0) > Date.now()) return null;
    const run = this.tail.then(async () => { this.today.n += 1; return job(); }); this.tail = run.catch(() => undefined);
    const got = await run.catch((e) => { this.log.warn(`look ${id}: ${(e as Error).message}`); return null; }); if (!got) this.later.set(id, Date.now() + 6 * 3_600_000); return got;
  }

  private async photo(tenantId: string, r: Row): Promise<unknown | null> {
    const res = await fetch(String(r.url), { signal: AbortSignal.timeout(60_000), redirect: 'follow' }); if (!res.ok || Number(res.headers.get('content-length') ?? 0) > MOST_BYTES) return null;
    const b = Buffer.from(await res.arrayBuffer()); if (!b.length || b.length > MOST_BYTES) return null;
    const g = await this.gridded(b); const found = await this.ask(tenantId, [g], false); if (!found) return null;
    return this.keep(tenantId, String(r.id), { subject: found[0], size: [g.w, g.h] });
  }

  /** The moments of a clip (or a photo) a page is about to draw from, sent by that page. The file is this shop's, or it is not found. */
  async frames(tenantId: string, assetId: string, body: unknown): Promise<Look> {
    const a: Row = await this.db.autopilotAsset.findFirst({ where: { id: String(assetId ?? ''), tenantId }, select: { id: true, mediaType: true, framing: true } }); if (!a) throw new NotFoundException('Không tìm thấy ảnh/video.');
    const had = lookOf(a.framing); if (had.done) return had;
    const list = ((body as { frames?: unknown } | null)?.frames ?? []) as { t?: unknown; data?: unknown }[]; if (!Array.isArray(list) || !list.length || list.length > MAX_FRAMES) throw new BadRequestException('Thiếu khung hình.');
    const pics = list.map((f) => { const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]{200,700000})$/.exec(String(f?.data ?? '')); const t = Number(f?.t); if (!m || !Number.isFinite(t) || t < 0 || t > 7200) throw new BadRequestException('Khung hình không hợp lệ.'); return { t, b: Buffer.from(m[1], 'base64') }; });
    const video = a.mediaType === 'video';
    const f = await this.once(String(a.id), async () => {
      const grids = []; for (const p of video ? pics : pics.slice(0, 1)) grids.push(await this.gridded(p.b)); const found = await this.ask(tenantId, grids, video); if (!found) return null;
      const path = video ? found.flatMap((s, i): Moment[] => (s ? [{ t: pics[i].t, box: s.box, best: s.best }] : [])) : null;
      return this.keep(tenantId, String(a.id), video ? { path } : { subject: found[0], size: [grids[0].w, grids[0].h] });
    });
    return f ? lookOf(f) : had;
  }

  /** The framing read again just before it is written, so a reading that came in meanwhile is not lost. */
  private async keep(tenantId: string, id: string, found: Parameters<typeof withLook>[1]): Promise<unknown> {
    const now: Row = await this.db.autopilotAsset.findFirst({ where: { id, tenantId }, select: { framing: true } }); const framing = withLook(now?.framing ?? null, found);
    await this.db.autopilotAsset.updateMany({ where: { id, tenantId }, data: { framing: framing as never } }); return framing;
  }

  /** The picture, small, with the lettered squares over it. */
  private async gridded(b: Buffer): Promise<{ data: string; rows: number; w: number; h: number }> {
    const C = this.lib()!; const img = await C.loadImage(b); const w0 = Number(img.width); const h0 = Number(img.height); if (!(w0 > 40 && h0 > 40)) throw new Error('too small');
    const k = Math.min(1, 1000 / Math.max(w0, h0)); const w = Math.round(w0 * k); const h = Math.round(h0 * k); const c = C.createCanvas(w, h); const x = c.getContext('2d'); x.drawImage(img, 0, 0, w, h); const { cols, rows } = gridOf(w, h); const px = Math.max(11, Math.round(w / cols / 4.6));
    for (const [style, lw] of [['rgba(0,0,0,.55)', 3], ['rgba(255,255,255,.85)', 1]] as const) { x.strokeStyle = style; x.lineWidth = lw; x.beginPath(); for (let i = 1; i < cols; i += 1) { x.moveTo((i * w) / cols, 0); x.lineTo((i * w) / cols, h); } for (let j = 1; j < rows; j += 1) { x.moveTo(0, (j * h) / rows); x.lineTo(w, (j * h) / rows); } x.stroke(); }
    x.font = `bold ${px}px LumioSansBold, sans-serif`; x.textBaseline = 'top'; x.lineJoin = 'round';
    for (let j = 0; j < rows; j += 1) for (let i = 0; i < cols; i += 1) { const t = `${colName(i)}${j + 1}`; const X = (i * w) / cols + 3; const Y = (j * h) / rows + 2; x.strokeStyle = 'rgba(0,0,0,.85)'; x.lineWidth = 3; x.strokeText(t, X, Y); x.fillStyle = '#FFF34D'; x.fillText(t, X, Y); }
    return { data: (c.toBuffer('image/jpeg', 82) as Buffer).toString('base64'), rows, w: w0, h: h0 };
  }

  private async ask(tenantId: string, grids: { data: string; rows: number }[], video: boolean) {
    const t: Row = await this.db.tenant.findUnique({ where: { id: tenantId }, select: { businessType: true } }).catch(() => null); const ind: Row = await this.db.setting.findFirst({ where: { tenantId, key: INDUSTRY_KEY }, select: { value: true } }).catch(() => null);
    const style = styleFor(resolveIndustry(ind?.value ?? null, t?.businessType ?? null)); const rows = grids.map((g) => g.rows);
    const out = await llmChat({ system: 'You find things in pictures, exactly. Reply with JSON only.', messages: [{ role: 'user', content: [...grids.map((g) => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: g.data } })), { type: 'text', text: subjectAsk({ trade: style.key, brief: style.label, n: grids.length, rows, video }) }] }] as unknown as ChatMessage[], max_tokens: 200 + grids.length * 260, timeoutMs: 45_000 }).catch(() => ({ ok: false }) as { ok: false });
    const reply = out.ok ? (out as Row).reply : null; this.usage?.record({ feature: 'autopilot', tenantId, model: reply?.usage?.model ?? 'unknown', input: reply?.usage?.input ?? 0, output: reply?.usage?.output ?? 0, failed: !out.ok });
    return readSubjects(((reply?.content ?? []) as { type: string; text?: string }[]).filter((c) => c.type === 'text').map((c) => c.text || '').join('\n'), rows);
  }
}
