import { Injectable, Logger, Optional } from '@nestjs/common';
import { createWriteStream } from 'fs';
import { rm } from 'fs/promises';
import { randomUUID } from 'crypto';
import { tmpdir } from 'os';
import { join } from 'path';
import { Readable, Transform } from 'stream';
import { pipeline } from 'stream/promises';
import { PrismaService } from '../prisma/prisma.service';
import { AiUsageService } from '../common/ai-usage.service';
import { chat as llmChat, type ChatMessage } from '../common/llm';
import { UploadsService } from '../uploads/uploads.service';
import { cleanFraming } from './design-style';
import type { BinItem } from './plan-draft';
import type { SlotKey } from './plan-folders';
import {
  APART_DAYS, CLIP_MAX, FREE_KEY, FREE_SOURCE, FREE_STATUS, PHOTO_MAX, fallbackSearch, freeOn, freeSources, lookAsk, readLook, readSearches, searchAsk, searchFree, shortlist,
  type FreeHit, type Kind,
} from './free-media';

type Row = any; // eslint-disable-line @typescript-eslint/no-explicit-any
export interface FreeWant { trade: string; brief: string; sells?: string; market: string | null; topic: string; detail: string; slot: SlotKey | null; day: string; video: boolean; want: number }

/** rt764 — finds, looks at and fetches free pictures for one plan day of one shop (the rules: free-media.ts). */
@Injectable()
export class FreeMediaService {
  private readonly log = new Logger(FreeMediaService.name);
  constructor(private readonly prisma: PrismaService, @Optional() private readonly uploads?: UploadsService, @Optional() private readonly usage?: AiUsageService) {}
  private get db(): Row { return this.prisma as Row; }

  available(): boolean { return freeSources().length > 0 && !!this.uploads; }
  /** On unless the team or the shop switched it off for this shop. */
  async enabled(tenantId: string): Promise<boolean> {
    const row: Row = await this.db.setting.findFirst({ where: { tenantId, key: FREE_KEY }, select: { value: true } }).catch(() => null);
    return freeOn(row?.value ?? null);
  }

  /** One at a time on the whole server: each holds a few previews and one file on disk. */
  private tail: Promise<unknown> = Promise.resolve();
  find(tenantId: string, o: FreeWant): Promise<BinItem[]> {
    const run = this.tail.then(() => this.look(tenantId, o)); this.tail = run.catch(() => undefined); return run;
  }

  private async look(tenantId: string, o: FreeWant): Promise<BinItem[]> {
    if (!this.available() || !(await this.enabled(tenantId))) return [];
    const asked = readSearches(await this.ask(tenantId, 'You choose what to search for in stock photo libraries. Reply with JSON only.', [{ type: 'text', text: searchAsk({ trade: o.brief, sells: o.sells, country: o.market, topic: o.topic, brief: o.detail, slot: o.slot, date: o.day }) }], 120));
    const searches = [...new Set([...asked, ...fallbackSearch(o.trade, o.slot).slice(0, asked.length ? 1 : 3)])];
    const kinds: Kind[] = o.video ? ['video', 'photo'] : ['photo', 'video'];
    for (const kind of kinds) {
      const kept = await this.choose(tenantId, o, searches, kind); if (!kept.length) continue;
      const got: BinItem[] = [];
      for (const k of kept) { const a = await this.bring(tenantId, k.hit, k.see, k.cat, k.framing).catch((e) => { this.log.warn(`free ${k.hit.ref}: ${(e as Error).message}`); return null; }); if (a) got.push(a); }
      if (got.length) return got;
    }
    return [];
  }

  private async choose(tenantId: string, o: FreeWant, searches: string[], kind: Kind) {
    const lists: FreeHit[][] = []; for (const q of searches) { lists.push(await searchFree(q, kind)); if (lists.flat().length >= 60) break; }
    const refs = [...new Set(lists.flat().map((h) => h.ref))]; if (!refs.length) return [];
    // what this shop ever showed; and — the library's own numbers only, nothing of whose they are — what other shops wear now
    const [mine, others]: [Row[], Row[]] = await Promise.all([
      this.db.autopilotAsset.findMany({ where: { tenantId, source: FREE_SOURCE, sourceRef: { in: refs } }, select: { sourceRef: true } }),
      this.db.autopilotAsset.findMany({ where: { tenantId: { not: tenantId }, source: FREE_SOURCE, sourceRef: { in: refs }, createdAt: { gte: new Date(Date.now() - APART_DAYS * 86_400_000) } }, select: { sourceRef: true }, distinct: ['sourceRef'] }),
    ]);
    const short = shortlist(lists, new Set(mine.map((r) => String(r.sourceRef))), new Set(others.map((r) => String(r.sourceRef))));
    const seen: { hit: FreeHit; data: string; type: string }[] = [];
    for (const hit of short) { const p = await this.preview(hit.thumb); if (p) seen.push({ hit, ...p }); }
    if (!seen.length) return [];
    const text = await this.ask(tenantId, 'You are a careful picture editor for small businesses. Reply with JSON only.', [
      ...seen.map((s) => ({ type: 'image', source: { type: 'base64', media_type: s.type, data: s.data } })),
      { type: 'text', text: lookAsk({ trade: o.brief, topic: o.topic, slot: o.slot, n: seen.length, want: o.want, kind, market: o.market }) },
    ], 500);
    // nobody looked → nothing is used: an unseen stock picture is not put on a shop's page
    return readLook(text, seen.length, o.want).map((k) => ({ ...k, hit: seen[k.i].hit }));
  }

  private async ask(tenantId: string, system: string, content: unknown[], max: number): Promise<string> {
    if (!process.env.ANTHROPIC_API_KEY && !process.env.OPENAI_API_KEY) return '';
    const out = await llmChat({ system, messages: [{ role: 'user', content }] as unknown as ChatMessage[], max_tokens: max, timeoutMs: 30_000 }).catch(() => ({ ok: false }) as { ok: false });
    const reply = out.ok ? (out as Row).reply : null;
    this.usage?.record({ feature: 'autopilot', tenantId, model: reply?.usage?.model ?? 'unknown', input: reply?.usage?.input ?? 0, output: reply?.usage?.output ?? 0, failed: !out.ok });
    return ((reply?.content ?? []) as { type: string; text?: string }[]).filter((b) => b.type === 'text').map((b) => b.text || '').join('\n');
  }

  private async preview(url: string): Promise<{ data: string; type: string } | null> {
    const r = await fetch(url, { signal: AbortSignal.timeout(15_000) }).catch(() => null); if (!r?.ok) return null;
    const type = String(r.headers.get('content-type') ?? '').split(';')[0]; if (!/^image\/(jpeg|png|webp)$/.test(type) || Number(r.headers.get('content-length') ?? 0) > 900_000) return null;
    const b = Buffer.from(await r.arrayBuffer()); return b.length && b.length <= 900_000 ? { data: b.toString('base64'), type } : null;
  }

  /** Fetched once into the shop's own storage (the libraries do not allow linking to them); a clip by way of the disk, never whole in memory. */
  private async bring(tenantId: string, h: FreeHit, see: string, cat: string, framing: unknown): Promise<BinItem | null> {
    const path = join(tmpdir(), `free-${randomUUID()}`); const max = h.kind === 'photo' ? PHOTO_MAX : CLIP_MAX; let size = 0;
    let url = ''; let poster: string | null = null;
    try {
      const r = await fetch(h.link, { signal: AbortSignal.timeout(120_000), redirect: 'follow' }); if (!r.ok || !r.body || Number(r.headers.get('content-length') ?? 0) > max) return null;
      const count = new Transform({ transform(c, _e, cb) { size += c.length; cb(size > max ? new Error('file too large') : null, c); } });
      await pipeline(Readable.fromWeb(r.body as never), count, createWriteStream(path)); if (!size) return null;
      const type = String(r.headers.get('content-type') ?? '').split(';')[0]; const mimetype = h.kind === 'video' ? 'video/mp4' : /^image\/(jpeg|png|webp)$/.test(type) ? type : 'image/jpeg';
      url = (await this.uploads!.uploadFile(tenantId, { path, size, mimetype, originalname: h.kind === 'video' ? 'free.mp4' : 'free.jpg' } as never)).url;
      if (h.kind === 'video') { const p = await this.preview(h.thumb); if (p) poster = (await this.uploads!.uploadFile(tenantId, { buffer: Buffer.from(p.data, 'base64'), mimetype: p.type, originalname: 'free-still.jpg' } as never).catch(() => null))?.url ?? null; }
    } finally { await rm(path, { force: true }).catch(() => undefined); }
    const f = cleanFraming(framing);
    const a: Row = await this.db.autopilotAsset.create({ data: { tenantId, url, mediaType: h.kind, posterUrl: poster, width: h.width || null, height: h.height || null, durationSec: h.sec, category: cat, subject: see || h.words.slice(0, 90), quality: 8, flags: [], status: FREE_STATUS, source: FREE_SOURCE, sourceRef: h.ref, readAt: new Date(), framing: (f ?? undefined) as never, createdBy: `Lumio · ${h.ref.split(':')[0]}${h.author ? ` · ${h.author}` : ''}`.slice(0, 120) } });
    return { ...a, flags: [], createdAt: new Date(a.createdAt) } as BinItem;
  }
}
