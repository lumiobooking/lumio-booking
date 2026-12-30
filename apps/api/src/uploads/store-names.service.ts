import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { namesSql, searched } from './store-sweep';

/** rt744 — every file name the database speaks of, table by table. One table that cannot be read stops the whole thing. */
@Injectable()
export class StoreNamesService {
  constructor(private readonly prisma: PrismaService) {}
  async used(tell?: (step: string) => void): Promise<Set<string>> {
    const tables = await this.prisma.$queryRawUnsafe<{ t: string }[]>(`SELECT table_name AS t FROM information_schema.tables WHERE table_schema = current_schema() AND table_type = 'BASE TABLE' ORDER BY 1`);
    const names = tables.map((r) => String(r.t)); if (!names.includes('scheduled_posts') || !names.includes('tenants')) throw new Error('table list not readable');
    const used = new Set<string>();
    for (const [i, t] of names.entries()) {
      const s = searched(t); if (s === null) throw new Error('unexpected table name'); if (!s) continue;
      tell?.(`Đối chiếu dữ liệu ${i + 1}/${names.length}`);
      for (const r of await this.prisma.$queryRawUnsafe<{ n: string }[]>(namesSql(t))) used.add(r.n);
    }
    return used;
  }
}
