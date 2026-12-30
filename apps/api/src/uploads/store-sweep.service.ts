import { BadRequestException, ConflictException, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { PlatformConfigService } from '../billing/platform-config.service';
import { UploadsService } from './uploads.service';
import { StoreNamesService } from './store-names.service';
import { PLAN_MINUTES, countStore, isLumioName, type HostFile, type StoreCount } from './store-sweep';

export const AUTO_KEY = 'storage_auto_clean';
const BATCH = 200;
export type Job = { state: 'idle' | 'counting' | 'cleaning' | 'done' | 'error'; step: string; startedAt: number; count: StoreCount | null; countedAt: number | null; cleaned: { files: number; bytes: number; failed: number } | null; error: string | null };

/** rt744 — counts the media host and clears what nothing uses (rules in store-sweep.ts). Platform staff only; the controller says who. */
@Injectable()
export class StoreSweepService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('StoreSweep');
  private job: Job = { state: 'idle', step: '', startedAt: 0, count: null, countedAt: null, cleaned: null, error: null };
  private timer: NodeJS.Timeout | null = null;
  constructor(private readonly prisma: PrismaService, private readonly platform: PlatformConfigService, private readonly uploads: UploadsService, private readonly names: StoreNamesService) {}

  onModuleInit() {
    if (process.env.NODE_ENV !== 'production') return;
    this.timer = setInterval(() => void this.nightly(), 60 * 60 * 1000); this.timer.unref?.();
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  private busy() { return this.job.state === 'counting' || this.job.state === 'cleaning'; }
  async view() { return { ...this.job, auto: (await this.platform.get(AUTO_KEY)) === 'on' }; }

  /** Off until a Super Admin turns it on. */
  async setAuto(on: boolean, userId: string | null) {
    await this.platform.setMany({ [AUTO_KEY]: on ? 'on' : 'off' });
    await this.note(null, userId, 'storage.auto_clean', { on }); return this.view();
  }

  /** 09:00 UTC: after the night's drawing, before the American day. */
  private async nightly() {
    if (new Date().getUTCHours() !== 9 || this.busy() || (await this.platform.get(AUTO_KEY).catch(() => null)) !== 'on') return;
    await this.run(true, null).catch(() => undefined);
  }

  /** Look, delete nothing. Returns at once; the page asks how it goes. */
  async startCount() { if (this.busy()) throw new ConflictException('Đang chạy rồi, đợi xong đã.'); void this.run(false, null).catch(() => undefined); return this.view(); }
  /** Delete what a person has just been shown. The search is made again first, so what came into use meanwhile stays. */
  async startClean(userId: string | null) {
    if (this.busy()) throw new ConflictException('Đang chạy rồi, đợi xong đã.');
    if (!this.job.countedAt || Date.now() - this.job.countedAt > PLAN_MINUTES * 60_000) throw new BadRequestException('Bấm "Kiểm tra kho" trước để xem số lượng, rồi mới dọn.');
    if (this.job.count?.stop) throw new BadRequestException(this.job.count.stop);
    void this.run(true, userId).catch(() => undefined); return this.view();
  }

  async run(clean: boolean, userId: string | null): Promise<Job> {
    if (this.busy()) return this.job;
    this.job = { ...this.job, state: clean ? 'cleaning' : 'counting', step: 'Đọc danh sách file trên kho', startedAt: Date.now(), cleaned: null, error: null };
    try {
      const now = new Date(); const shops = new Map((await this.prisma.tenant.findMany({ select: { id: true, name: true } })).map((t) => [t.id, t.name]));
      // the host first, the database after: a file that arrives in between is young, and one put to use in between is found
      const files: HostFile[] = await this.uploads.listStore(now, (n, of) => { this.job.step = `Đọc kho: ${n}/${of} thư mục`; });
      const { count, go } = countStore(files, await this.names.used((x) => { this.job.step = x; }), shops, now);
      if (clean && count.stop) throw new Error(count.stop);
      if (clean) {
        const done = { files: 0, bytes: 0, failed: 0 }; const per = new Map<string, { files: number; bytes: number }>();
        for (let i = 0; i < go.length; i += BATCH) {
          this.job.step = `Đang dọn ${i}/${go.length} file`;
          // said again at the last door: a Lumio name, in the folder of a business of this database
          const part = go.slice(i, i + BATCH).filter((f) => isLumioName(f.name) && shops.has(f.folder));
          const gone = new Set((await this.uploads.deleteListed(part.map((f) => `${f.folder}/${f.name}`))));
          for (const f of part) { if (!gone.has(`${f.folder}/${f.name}`)) { done.failed += 1; continue; } done.files += 1; done.bytes += f.size; const p = per.get(f.folder) ?? { files: 0, bytes: 0 }; p.files += 1; p.bytes += f.size; per.set(f.folder, p); }
          this.job.cleaned = { ...done }; if (!gone.size) break; // the host is not answering: no use asking a thousand times
        }
        for (const [tenantId, p] of per) await this.note(tenantId, userId, 'storage.cleaned', { ...p, auto: !userId });
        this.log.log(`Store cleaned: ${done.files} file(s), ${Math.round(done.bytes / 1e6)} MB, ${done.failed} not deleted.`);
        this.job.count = null; // what stood there no longer does: counted again when asked
        this.job.countedAt = null;
      } else { this.job.count = count; this.job.countedAt = Date.now(); }
      this.job.state = 'done'; this.job.step = '';
    } catch (e) {
      // the page is told it did not work; the host's and the database's own words stay in the log
      this.log.warn(`store sweep: ${e instanceof Error ? e.message : String(e)}`); this.job.state = 'error'; this.job.step = ''; this.job.countedAt = null;
      this.job.error = clean ? 'Dọn chưa xong, có bước không đọc được. File chưa chắc chắn thì hệ thống không xoá.' : 'Chưa kiểm tra được kho. Thử lại sau vài phút.';
    }
    return this.job;
  }

  private async note(tenantId: string | null, userId: string | null, action: string, metadata: Record<string, unknown>) {
    await this.prisma.auditLog.create({ data: { tenantId, userId, action, resourceType: 'media_store', metadata: metadata as never } }).catch(() => undefined);
  }
}
