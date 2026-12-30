import { BadRequestException, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { Readable } from 'stream';
import { PrismaService } from '../prisma/prisma.service';
import { PlatformConfigService } from '../billing/platform-config.service';
import { StoreNamesService } from './store-names.service';
import { UploadsService } from './uploads.service';
import { PROBE_PNG } from './storage-probe';
import { accountOf, bucketOk, domainOf, monthlyUsd, r2Delete, r2List, r2Put, typeOf } from './r2';
import { planMove } from './store-move';
import type { HostFile } from './store-sweep';

const AT_ONCE = 2; const DAY = 86_400_000;
export interface MoveJob { running: boolean; step: string; total: number; done: number; bytes: number; bytesDone: number; failed: number; left: number; error: string | null; lastAt: number | null }
const idle = (): MoveJob => ({ running: false, step: '', total: 0, done: 0, bytes: 0, bytesDone: 0, failed: 0, left: 0, error: null, lastAt: null });

/** rt744 — setting up Cloudflare R2, switching to it, and bringing the old files over. Super Admin only (the controller). Keys are never sent back. */
@Injectable()
export class StoreMoveService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('StoreMove'); private timer: NodeJS.Timeout | null = null; private job = idle();
  constructor(private readonly prisma: PrismaService, private readonly platform: PlatformConfigService, private readonly uploads: UploadsService, private readonly names: StoreNamesService) {}

  onModuleInit() {
    if (process.env.NODE_ENV !== 'production') return;
    // a deploy or a restart stops the copying; it goes on from where it was, because what stands in R2 is asked of R2
    this.timer = setInterval(() => void this.tick(), 10 * 60_000); this.timer.unref?.();
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }
  private async tick() {
    if ((await this.platform.get('storage_move').catch(() => null)) === 'on') await this.run().catch(() => undefined);
    await this.weigh().catch(() => undefined);
  }

  async view() {
    const get = (k: string) => this.platform.get(k);
    const [acc, key, sec, bucket, domain, on, move, moved, budget, weight] = await Promise.all(['storage_r2_account', 'storage_r2_key', 'storage_r2_secret', 'storage_r2_bucket', 'storage_r2_domain', 'storage_r2_on', 'storage_move', 'storage_old_moved', 'storage_budget_usd', 'storage_weight'].map(get));
    const [set, old] = await Promise.all([this.uploads.r2Setup(), this.uploads.oldHost()]);
    let w: { bytes: number; files: number; at: number } | null = null; try { w = weight ? JSON.parse(weight) : null; } catch { w = null; }
    const usd = w ? monthlyUsd(w.bytes) : null; const cap = Number(budget) > 0 ? Number(budget) : 5; let oldName = ''; try { oldName = old ? new URL(old.publicBase).host : ''; } catch { oldName = ''; }
    return { account: acc ? `…${accountOf(acc)?.slice(-6) ?? ''}` : '', hasKeys: !!(key && sec), bucket: bucket ?? '', domain: domain ?? '', ready: !!set, on: on === 'on', move: move === 'on' || move === 'done' ? move : 'off', oldMoved: moved === 'on', oldName, job: this.job, weight: w, usd, budget: cap, over: usd !== null && usd > cap };
  }

  /** Save what was filled in (a blank keeps what is there), try the whole way round, and only then switch. */
  async setup(body: Record<string, unknown>, userId: string | null) {
    const str = (k: string) => String(body?.[k] ?? '').trim(); const put: Record<string, string> = {};
    if (str('account')) { const a = accountOf(str('account')); if (!a) throw new BadRequestException('Account ID chưa đúng. Đó là dãy 32 ký tự, hoặc dán nguyên địa chỉ S3 API mà Cloudflare hiện ra.'); put.storage_r2_account = a; }
    if (str('bucket')) { if (!bucketOk(str('bucket'))) throw new BadRequestException('Tên kho (bucket) chỉ gồm chữ thường, số và dấu gạch nối.'); put.storage_r2_bucket = str('bucket'); }
    if (str('domain')) { const d = domainOf(str('domain')); if (!d) throw new BadRequestException('Tên miền chưa đúng. Ví dụ: files.lumiobooking.com. Địa chỉ r2.dev chỉ để thử, không dùng được.'); put.storage_r2_domain = d; }
    for (const [k, to] of [['accessKey', 'storage_r2_key'], ['secret', 'storage_r2_secret']]) if (str(k)) { if (!/^[A-Za-z0-9_\-+/=]{16,128}$/.test(str(k))) throw new BadRequestException('Khoá dán vào có ký tự lạ. Chép lại từ Cloudflare rồi dán lần nữa.'); put[to] = str(k); }
    // files already written under one bucket or name would be lost sight of
    if ((await this.platform.get('storage_r2_on')) === 'on') for (const k of ['storage_r2_bucket', 'storage_r2_domain', 'storage_r2_account'] as const) { const was = await this.platform.get(k); if (put[k] && was && put[k] !== was) throw new BadRequestException('Kho mới đang chạy nên không đổi được tài khoản, tên kho hay tên miền. Chỉ thay được khoá.'); }
    const before = Object.fromEntries(await Promise.all(Object.keys(put).map(async (k) => [k, (await this.platform.get(k)) ?? '']))) as Record<string, string>;
    await this.platform.setMany(put); const t = await this.uploads.r2Test(); const wasOn = (await this.platform.get('storage_r2_on')) === 'on';
    if (!t.ok) { if (wasOn) await this.platform.setMany(before); return { ...t, view: await this.view() }; } // a running store keeps the keys that work
    if (!wasOn) { await this.platform.setMany({ storage_r2_on: 'on' }); await this.note(userId, 'storage.r2_on', { bucket: await this.platform.get('storage_r2_bucket') }); }
    return { ...t, view: await this.view() };
  }

  async startMove(userId: string | null) {
    const v = await this.view(); if (!v.on) throw new BadRequestException('Bật kho mới trước, rồi mới chuyển file cũ.'); if (v.oldMoved) throw new BadRequestException('Địa chỉ cũ đã trỏ sang kho mới, không còn gì để chuyển.');
    await this.platform.setMany({ storage_move: 'on' }); await this.note(userId, 'storage.move_started', {}); void this.run().catch(() => undefined); return this.view();
  }
  async stopMove(userId: string | null) { await this.platform.setMany({ storage_move: 'off' }); await this.note(userId, 'storage.move_paused', {}); return this.view(); }
  async setBudget(usd: unknown) { const n = Number(usd); if (!Number.isFinite(n) || n < 1 || n > 10_000) throw new BadRequestException('Nhập mức chi từ 1 USD trở lên.'); await this.platform.setMany({ storage_budget_usd: String(n) }); return this.view(); }

  /** One pass: what is in use on the old host and not yet in R2 is copied. Never deletes, never writes to the old host. */
  async run(): Promise<MoveJob> {
    if (this.job.running) return this.job; this.job = { ...idle(), running: true, step: 'Đọc danh sách file ở kho cũ', lastAt: Date.now() };
    try {
      const to = await this.uploads.r2Setup(); const old = await this.uploads.oldHost(); if (!to || !old || (await this.platform.get('storage_old_moved')) === 'on') throw new Error('not set up');
      const now = new Date(); const files = await this.uploads.listOld(now, (n, of) => { this.job.step = `Đọc kho cũ: ${n}/${of} thư mục`; }); if (!files.length) throw new Error('old host lists nothing');
      const stand = new Map((await r2List(to.r2)).filter((o) => o.key.startsWith(to.prefix)).map((o) => [o.key.slice(to.prefix.length), o.size]));
      const p = planMove(files, stand, await this.names.used((s) => { this.job.step = s; }), now); this.job.total = p.todo.length; this.job.bytes = p.bytes; this.job.step = 'Đang chuyển file';
      const line = [...p.todo]; let stopped = false; let streak = 0;
      const hand = async () => {
        for (let f = line.shift(); f && !stopped; f = line.shift()) {
          if ((this.job.done + this.job.failed) % 25 === 0 && (await this.platform.get('storage_move')) !== 'on') { stopped = true; return; }
          try { await this.copy(old.publicBase, f, to); this.job.done += 1; this.job.bytesDone += f.size; streak = 0; }
          catch (e) { this.job.failed += 1; streak += 1; this.log.warn(`copy ${f.folder}/${f.name}: ${e instanceof Error ? e.message : e}`); if (streak >= 20) { stopped = true; this.job.error = 'Kho cũ hoặc kho mới đang không trả lời. Hệ thống tự thử lại sau 10 phút.'; } }
        }
      };
      await Promise.all(Array.from({ length: AT_ONCE }, hand)); this.job.left = p.todo.length - this.job.done;
      if (!stopped && !this.job.left) { await this.platform.setMany({ storage_move: 'done' }); await this.note(null, 'storage.move_done', { copied: this.job.done, there: p.there, unused: p.unused, odd: p.odd }); await this.weigh(true).catch(() => undefined); }
    } catch (e) { this.log.warn(`store move: ${e instanceof Error ? e.message : e}`); this.job.error = 'Chưa đọc được kho cũ. Hệ thống tự thử lại sau 10 phút.'; }
    this.job.running = false; this.job.step = ''; this.job.lastAt = Date.now(); return this.job;
  }

  /** Read from the old public address, written to R2 as it arrives; a file whose length is not the one listed is not accepted. */
  private async copy(base: string, f: HostFile, to: NonNullable<Awaited<ReturnType<UploadsService['r2Setup']>>>) {
    const rel = f.folder ? `${f.folder}/${f.name}` : f.name;
    for (let i = 0; ; i += 1) {
      try {
        const res = await fetch(`${base}/${rel.split('/').map(encodeURIComponent).join('/')}`, { redirect: 'error', headers: { 'accept-encoding': 'identity' }, signal: AbortSignal.timeout(20 * 60_000) });
        const len = Number(res.headers.get('content-length')); if (!res.ok || !res.body || (len && len !== f.size)) { void res.body?.cancel().catch(() => undefined); throw new Error(`old host ${res.status}, ${len} of ${f.size} bytes`); }
        // R2 is told the listed length: bytes short of it or past it and the write is refused
        await r2Put(to.r2, `${to.prefix}${rel}`, { stream: Readable.fromWeb(res.body as never), size: f.size }, typeOf(f.name)!, 2 * 60_000); return;
      } catch (e) { if (i >= 2) throw e; await new Promise((r) => setTimeout(r, 2000 * (i + 1))); }
    }
  }

  /** Is the old address served by R2 now? A file written only to R2 is asked for at the old address. */
  async confirmOld(userId: string | null) {
    const to = await this.uploads.r2Setup(); const old = await this.uploads.oldHost(); if (!to || !old) throw new BadRequestException('Chưa cài kho mới.');
    if ((await this.platform.get('storage_move')) !== 'done') throw new BadRequestException('File cũ chưa chuyển xong. Đợi chuyển đủ rồi mới đổi địa chỉ.');
    const name = `lumio-probe-${randomUUID()}.png`; await r2Put(to.r2, `${to.prefix}${name}`, PROBE_PNG, 'image/png'); let ok = false;
    try { const res = await fetch(`${old.publicBase}/${name}`, { signal: AbortSignal.timeout(12_000) }); ok = res.ok && /^image\/png/i.test(res.headers.get('content-type') ?? ''); void res.body?.cancel().catch(() => undefined); } catch { ok = false; } finally { await r2Delete(to.r2, `${to.prefix}${name}`).catch(() => undefined); }
    if (ok) { await this.platform.setMany({ storage_old_moved: 'on' }); await this.note(userId, 'storage.old_address_moved', {}); }
    return { ok, message: ok ? 'Địa chỉ cũ đã chạy trên kho mới. Hostinger không còn phải chứa file.' : 'Địa chỉ cũ vẫn đang đọc từ Hostinger. Đổi trong Cloudflare xong, đợi vài phút rồi bấm kiểm tra lại.', view: await this.view() };
  }

  /** Once a day: what R2 holds, for the monthly cost on the screen. */
  private async weigh(again = false) {
    if ((await this.platform.get('storage_r2_on')) !== 'on') return; let last = 0; try { last = JSON.parse((await this.platform.get('storage_weight')) ?? '{}').at ?? 0; } catch { last = 0; }
    if (!again && Date.now() - last < DAY) return; const to = await this.uploads.r2Setup(); if (!to) return; const all = await r2List(to.r2);
    await this.platform.setMany({ storage_weight: JSON.stringify({ bytes: all.reduce((n, o) => n + o.size, 0), files: all.length, at: Date.now() }) });
  }
  private async note(userId: string | null, action: string, metadata: Record<string, unknown>) { await this.prisma.auditLog.create({ data: { tenantId: null, userId, action, resourceType: 'media_store', metadata: metadata as never } }).catch(() => undefined); }
}
