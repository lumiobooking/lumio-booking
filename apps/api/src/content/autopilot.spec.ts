import 'reflect-metadata';

// The model is never called from a unit test.
const llmReply: { text: string | null } = { text: null };
jest.mock('../common/llm', () => ({
  chat: jest.fn(async () => (llmReply.text === null
    ? { ok: false, status: null, body: '', kind: 'network', provider: 'anthropic', fellBack: false }
    : { ok: true, reply: { stop_reason: 'end_turn', content: [{ type: 'text', text: llmReply.text }], provider: 'anthropic' } })),
}));

import { ForbiddenException, NotFoundException } from '@nestjs/common';
import {
  type Asset, DEFAULT_SETTINGS, autopilotMayPublish, captionProblems, cleanSettings, fallbackCaption, hamming, judgeAsset,
  captionLanguage, mondayOf, parseAssetReading, planSlots, similarity, weekSlots, weeksAhead,
} from './autopilot';
import { AutopilotService } from './autopilot.service';
import { AutopilotController } from './autopilot.controller';
import { FEATURE_KEY_META } from '../feature-policy/requires-feature.decorator';
import type { AuthenticatedUser } from '../common/tenant/tenant-context';

const T0 = new Date('2026-12-01T10:00:00Z');
const asset = (o: Partial<Asset> = {}): Asset => ({
  id: 'a1', mediaType: 'photo', width: 1440, height: 1800, durationSec: null, phash: 'ffff0000ffff0000', sharpness: 200,
  category: 'result', subject: 'móng đỏ', quality: 8, flags: [], faceOk: false, status: 'ready', createdAt: T0, ...o,
});

describe('rt357 autopilot — settings', () => {
  it('cleans the settings and never trusts what is sent', () => {
    expect(cleanSettings({})).toEqual(DEFAULT_SETTINGS);
    const s = cleanSettings({ mode: 'auto', language: 'de', perWeek: 20, channels: ['tiktok', 'instagram'], times: ['25:00', '09:15'] });
    expect(s).toEqual({ mode: 'auto', language: 'auto', useExisting: true, driveFolder: '', music: true, voice: false, perWeek: 7, channels: ['instagram'], times: ['09:15'] });
    expect(cleanSettings({ language: 'fr' }).language).toBe('fr');
    expect(cleanSettings({ mode: 'everything', perWeek: 1 }).mode).toBe('off');
    expect(cleanSettings({ perWeek: 1 }).perWeek).toBe(3);
  });
});

describe('rt359 caption language', () => {
  it('the owner’s pick wins; auto reads the salon', () => {
    expect(captionLanguage('en', { market: 'VN' })).toBe('en');
    expect(captionLanguage('auto', { market: 'VN' })).toBe('vi');
    expect(captionLanguage('auto', { market: 'CA', region: 'QC', name: 'Pro Nails' })).toBe('fr');
    expect(captionLanguage('auto', { market: 'CA', region: null, name: 'Ongles Sexy' })).toBe('fr');
    expect(captionLanguage('auto', { market: 'CA', region: 'ON', name: 'Lucky Nails' })).toBe('en');
    expect(captionLanguage('auto', { market: 'US', name: 'Ongles Paris' })).toBe('en');
    expect(captionLanguage('auto', { market: 'AU', name: 'Fremantle Nail Spa' })).toBe('en');
  });
  it('a French fallback caption', () => {
    expect(fallbackCaption('Ongles Sexy', 'result', [], 'fr')).toMatch(/^Tout frais sorti de chez Ongles Sexy\. Réservez en ligne/);
  });
});

describe('rt357 autopilot — the gate on each item', () => {
  it('passes a clear, good photo', () => {
    expect(judgeAsset(asset(), [])).toEqual({ status: 'ready', reason: null });
  });
  it('drops a blurry, small or weak photo, and says why', () => {
    expect(judgeAsset(asset({ sharpness: 20 }), []).reason).toMatch(/mờ/);
    expect(judgeAsset(asset({ width: 400, height: 500 }), []).reason).toMatch(/nhỏ/);
    expect(judgeAsset(asset({ quality: 4 }), []).reason).toMatch(/4\/10/);
    expect(judgeAsset(asset({ flags: ['blurry'] }), []).status).toBe('rejected');
  });
  it('drops a clip too long for Reels, or too short', () => {
    expect(judgeAsset(asset({ mediaType: 'video', durationSec: 140 }), []).reason).toMatch(/140 giây.*90/);
    expect(judgeAsset(asset({ mediaType: 'video', durationSec: 2 }), []).status).toBe('rejected');
    expect(judgeAsset(asset({ mediaType: 'video', durationSec: 25, sharpness: null }), []).status).toBe('ready');
  });
  it('another shop’s name is never posted', () => {
    expect(judgeAsset(asset({ flags: ['other_shop'] }), []).status).toBe('rejected');
  });
  it('a customer’s face waits for the salon’s yes', () => {
    expect(judgeAsset(asset({ flags: ['face'] }), [])).toEqual({ status: 'wait', reason: expect.stringMatching(/mặt khách/) });
    expect(judgeAsset(asset({ flags: ['face'], faceOk: true }), []).status).toBe('ready');
  });
  it('finds the same picture re-saved — the later one is the duplicate', () => {
    const old = { id: 'old', phash: 'ffff0000ffff0001', status: 'ready', createdAt: new Date(T0.getTime() - 1000) };
    expect(hamming('ffff0000ffff0000', 'ffff0000ffff0001')).toBe(1);
    expect(judgeAsset(asset(), [old]).reason).toMatch(/Trùng ảnh đã có/);
    expect(judgeAsset(asset(), [{ ...old, status: 'used', createdAt: new Date(T0.getTime() + 1000) }]).reason).toMatch(/đã đăng/);
    // the older one is not the duplicate of the newer
    expect(judgeAsset(asset({ id: 'old', createdAt: old.createdAt }), [{ id: 'a1', phash: 'ffff0000ffff0000', status: 'ready', createdAt: T0 }]).status).toBe('ready');
    expect(judgeAsset(asset(), [{ ...old, phash: '0000ffff0000ffff' }]).status).toBe('ready');
  });
  it('reads the model’s answer safely', () => {
    expect(parseAssetReading('ok {"category":"interior","subject":"ghế  pedicure","quality":"7","flags":["face","laser"]}'))
      .toEqual({ category: 'interior', subject: 'ghế pedicure', quality: 7, flags: ['face'], framing: null });
    expect(parseAssetReading('{"category":"weird","quality":40}')).toEqual({ category: 'other', subject: '', quality: null, flags: [], framing: null });
    expect(parseAssetReading('no json')).toBeNull();
  });
});

describe('rt357 autopilot — the two-week plan', () => {
  const tz = 'America/Phoenix';
  it('Monday of the week, this week and next', () => {
    const tue = new Date('2026-12-08T19:00:00Z'); // Tue noon in Phoenix
    expect(mondayOf(tue, tz)).toBe('2026-12-07');
    expect(mondayOf(new Date('2026-12-13T19:00:00Z'), tz)).toBe('2026-12-07'); // Sunday belongs to the week before
    expect(weeksAhead(tue, tz)).toEqual(['2026-12-07', '2026-12-14']);
  });
  it('slots: three a week on Tue/Thu/Sat, alternate times, none in the past', () => {
    const now = new Date('2026-12-08T19:00:00Z'); // Tue 12:00 Phoenix — Tue 11:30 has gone
    const s = weekSlots('2026-12-07', { ...DEFAULT_SETTINGS, perWeek: 3 }, tz, now);
    expect(s.map((x) => `${x.day} ${x.time}`)).toEqual(['2026-12-10 18:30', '2026-12-12 11:30']);
    expect(s[0].at.toISOString()).toBe('2026-12-11T01:30:00.000Z');
  });
  const slots = weekSlots('2026-12-14', { ...DEFAULT_SETTINGS, perWeek: 5 }, tz, new Date('2026-12-08T19:00:00Z'));
  it('fills slots: a clip about every third post, carousels of the same kind, no kind twice in a row, each item once', () => {
    const pool: Asset[] = [
      asset({ id: 'r1', quality: 9 }), asset({ id: 'r2', quality: 8 }), asset({ id: 'r3', quality: 7 }),
      asset({ id: 'i1', category: 'interior', quality: 8 }),
      asset({ id: 'v1', mediaType: 'video', durationSec: 20, category: 'process', quality: 8 }),
      asset({ id: 't1', category: 'team', quality: 7 }),
    ];
    const plan = planSlots(slots, pool);
    expect(plan.posts[0]).toMatchObject({ kind: 'carousel', assetIds: ['r1', 'r2', 'r3'], category: 'result' });
    expect(plan.posts[1]).toMatchObject({ kind: 'video', assetIds: ['v1'] });
    expect(plan.posts[2].category).not.toBe(plan.posts[1].category);
    const all = plan.posts.flatMap((p) => p.assetIds);
    expect(new Set(all).size).toBe(all.length);
    expect(plan.posts.length + plan.short).toBe(slots.length);
    expect(plan.short).toBe(1);
  });
  it('only ready items are planned', () => {
    const plan = planSlots(slots, [asset({ id: 'x', status: 'rejected' }), asset({ id: 'y', status: 'used' })]);
    expect(plan.posts).toHaveLength(0);
    expect(plan.short).toBe(slots.length);
  });
});

describe('rt357 autopilot — the caption gate', () => {
  it('passes a plain, true caption', () => {
    expect(captionProblems('Bộ móng đỏ nhung cho mùa lễ, bóng và bền. Đặt lịch online để giữ chỗ cuối tuần nhé!', 0, [])).toEqual([]);
  });
  it('fails a caption with another salon’s facts, gaps, hashtags, or repeating a recent post', () => {
    const t = 'Bộ móng đỏ nhung cho mùa lễ, bóng và bền. Đặt lịch online để giữ chỗ cuối tuần nhé!';
    expect(captionProblems(t, 1, [])).toEqual([expect.stringMatching(/không phải của tiệm/)]);
    expect(captionProblems('Ưu đãi [giá] cho khách mới tại tiệm, đặt lịch ngay hôm nay nhé các bạn', 0, []).join()).toMatch(/chỗ trống/);
    expect(captionProblems(`${t} #nails`, 0, []).join()).toMatch(/Hashtag/);
    expect(captionProblems(t, 0, [t.replace('nhé!', 'nha!')]).join()).toMatch(/Trùng ý/);
    expect(captionProblems('Đẹp quá', 0, []).join()).toMatch(/ngắn/);
  });
  it('similarity ignores links and short words', () => {
    expect(similarity('Móng đỏ đẹp https://a.b/x', 'móng ĐỎ đẹp')).toBe(1);
    expect(similarity('', 'x')).toBe(0);
  });
  it('the fallback caption is always true and never names a number', () => {
    const c = fallbackCaption('Vy Vy Nails', 'result', ['móng đỏ nhung'], true);
    expect(c).toMatch(/Vy Vy Nails — móng đỏ nhung/);
    expect(c).not.toMatch(/\d{3}/);
    expect(fallbackCaption('Vy Vy Nails', 'interior', [], false)).toMatch(/^Your spot to unwind: Vy Vy Nails\./);
  });
});

describe('rt357 autopilot — nothing goes out unapproved', () => {
  it('holds an autopilot post until approved; other posts are not affected', () => {
    expect(autopilotMayPublish({ autopilot: true, approvedAt: null })).toBe(false);
    expect(autopilotMayPublish({ autopilot: true, approvedAt: new Date() })).toBe(true);
    expect(autopilotMayPublish({ autopilot: false, approvedAt: null })).toBe(true);
    expect(autopilotMayPublish({})).toBe(true);
  });
  it('the publish sweep runs that check before sending', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const src = require('fs').readFileSync(require('path').join(__dirname, 'social-publish.service.ts'), 'utf8') as string;
    const sweep = src.slice(src.indexOf('async runDue('), src.indexOf('// ---- storage retention'));
    expect(sweep.indexOf('autopilotMayPublish(')).toBeGreaterThan(0);
    expect(sweep.indexOf('autopilotMayPublish(')).toBeLessThan(sweep.indexOf('this.deliver('));
  });
});

// ---------------------------------------------------------------- isolation

type Query = { model: string; op: string; args: Record<string, unknown> };

function recordingPrisma(queries: Query[]) {
  const model = (name: string) => new Proxy({}, {
    get: (_t, op: string) => (args: Record<string, unknown> = {}) => {
      queries.push({ model: name, op, args });
      const w = (args.where ?? {}) as Record<string, unknown>;
      if (op === 'findMany') return Promise.resolve([]);
      if (op === 'count') return Promise.resolve(0);
      if (op === 'findFirst' || op === 'findUnique') {
        if (name === 'tenant') return Promise.resolve({ name: 'Salon A', timezone: 'America/Phoenix', market: 'US', businessType: 'SALON' });
        if ((name === 'autopilotAsset' || name === 'scheduledPost') && w.tenantId === 'tenant-A' && w.id === 'own') {
          return Promise.resolve({ id: 'own', status: name === 'scheduledPost' ? 'scheduled' : 'ready', readAt: null, mediaType: 'photo', flags: [], createdAt: T0 });
        }
        return Promise.resolve(null);
      }
      if (op === 'updateMany' || op === 'deleteMany') return Promise.resolve({ count: w.tenantId === 'tenant-A' ? 1 : 0 });
      if (op === 'create' || op === 'upsert') return Promise.resolve({ id: 'new1', ...((args.create ?? args.data) as object) });
      return Promise.resolve(null);
    },
  });
  return new Proxy({}, { get: (_t, name: string) => model(name) }) as never;
}

const audit = { log: async () => undefined } as never;
const publish = { postKitFor: async () => ({ shop: { name: 'Salon A', phone: null, address: null, city: null, instagram: null, website: null, bookingUrl: null }, kit: { starter: '', contactBlock: '', hashtags: [], missing: [] } }) } as never;
const svc = (q: Query[]) => new AutopilotService(recordingPrisma(q), audit, publish);
const owner = (tenantId: string): AuthenticatedUser => ({ userId: 'u1', tenantId, role: 'SALON_ADMIN', email: 'a@b.c' } as unknown as AuthenticatedUser);
const staff = (tenantId: string, staffRole: string): AuthenticatedUser => ({ userId: 'u2', tenantId, role: 'STAFF', staffRole, email: 's@b.c' } as unknown as AuthenticatedUser);

function tenantIdsIn(args: unknown): unknown[] {
  const out: unknown[] = [];
  const walk = (v: unknown) => {
    if (!v || typeof v !== 'object') return;
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) { if (k === 'tenantId') out.push(x); else walk(x); }
  };
  walk(args);
  return out;
}

describe('rt357 autopilot — tenant isolation', () => {
  it('is behind the aiOffice switch', () => {
    expect(Reflect.getMetadata(FEATURE_KEY_META, AutopilotController)).toEqual(['aiOffice']);
  });

  it('every query of every action carries the caller’s own tenant', async () => {
    const q: Query[] = [];
    const s = svc(q);
    await s.view(owner('tenant-A'));
    await s.addAssets(owner('tenant-A'), { items: [{ url: 'https://media.lumiobooking.com/t/a.jpg', mediaType: 'photo', phash: 'ffff0000ffff0000' }] });
    await s.updateAsset(owner('tenant-A'), 'own', { faceOk: true });
    await s.removeAsset(owner('tenant-A'), 'own');
    await s.saveSettings(owner('tenant-A'), { mode: 'review' });
    await s.approveWeek(owner('tenant-A'), '2026-12-14');
    await s.dropPost(owner('tenant-A'), 'own');
    await new Promise((r) => setTimeout(r, 20));
    const scoped = q.filter((x) => x.model !== 'tenant' && x.op !== 'create' && x.op !== 'upsert');
    expect(scoped.length).toBeGreaterThan(10);
    for (const x of scoped) {
      const ids = tenantIdsIn(x.args);
      expect({ m: x.model, op: x.op, ids: ids.length > 0 && ids.every((i) => i === 'tenant-A') }).toEqual({ m: x.model, op: x.op, ids: true });
    }
    for (const x of q.filter((x) => x.op === 'create')) expect((x.args.data as { tenantId: string }).tenantId).toBe('tenant-A');
  });

  it('another salon’s item or post is "not found"', async () => {
    const s = svc([]);
    await expect(s.updateAsset(owner('tenant-B'), 'own', { faceOk: true })).rejects.toBeInstanceOf(NotFoundException);
    await expect(s.removeAsset(owner('tenant-B'), 'own')).rejects.toBeInstanceOf(NotFoundException);
    await expect(s.dropPost(owner('tenant-B'), 'own')).rejects.toBeInstanceOf(NotFoundException);
    await expect(s.postNow(owner('tenant-B'), 'own')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rt371 "Đăng ngay": owner only, scoped to the salon, moves the post to now and counts as the yes', async () => {
    const q: Query[] = [];
    const s = svc(q);
    await expect(s.postNow(staff('tenant-A', 'MANAGER'), 'own')).rejects.toBeInstanceOf(ForbiddenException);
    await s.postNow(owner('tenant-A'), 'own').catch(() => undefined);
    for (const x of q.filter((x) => x.model === 'scheduledPost')) expect(tenantIdsIn(x.args).every((i) => i === 'tenant-A') && tenantIdsIn(x.args).length > 0).toBe(true);
  });

  it('staff cannot open it; a manager can look but only the owner changes the mode or approves', async () => {
    const s = svc([]);
    expect(() => s.scope(staff('tenant-A', 'TECHNICIAN'))).toThrow(ForbiddenException);
    await expect(s.view(staff('tenant-A', 'MANAGER'))).resolves.toBeTruthy();
    await expect(s.saveSettings(staff('tenant-A', 'MANAGER'), { mode: 'auto' })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(s.approveWeek(staff('tenant-A', 'MANAGER'), '2026-12-14')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('only https files are taken into the bin', async () => {
    const q: Query[] = [];
    const r = await svc(q).addAssets(owner('tenant-A'), { items: [{ url: 'http://x/a.jpg' }, { url: 'javascript:alert(1)' }] });
    expect(r.added).toBe(0);
    expect(q.some((x) => x.op === 'create')).toBe(false);
  });
});

// ---------------------------------------------------------------- rt360

import { qaPicks, weekReadyPush } from './autopilot';
import { AutopilotQaController } from './autopilot-qa.controller';
import { BadRequestException } from '@nestjs/common';

describe('rt360 Lumio spot check and the owner heads-up', () => {
  it('a new salon: every post is checked; afterwards one per run', () => {
    expect(qaPicks(3, true, 0.9)).toEqual([true, true, true]);
    expect(qaPicks(3, false, 0.5)).toEqual([false, true, false]);
    expect(qaPicks(3, false, 0.999)).toEqual([false, false, true]);
    expect(qaPicks(0, false, 0.1)).toEqual([]);
  });
  it('tells the owner how many posts wait, in their language; nothing when none', () => {
    expect(weekReadyPush(3, 'vi')?.body).toMatch(/^3 bài/);
    expect(weekReadyPush(2, 'fr')?.title).toMatch(/approuver/);
    expect(weekReadyPush(0, 'en')).toBeNull();
  });
  it('the queue is for Lumio staff only — never a salon login', () => {
    const roles = (m: string) => Reflect.getMetadata('roles', (AutopilotQaController.prototype as never)[m]) as string[];
    for (const m of ['queue', 'decide']) {
      expect(roles(m)).toEqual(expect.arrayContaining(['SUPPORT', 'SUPER_ADMIN']));
      expect(roles(m)).not.toContain('SALON_ADMIN');
      expect(roles(m)).not.toContain('STAFF');
    }
  });

  function qaPrisma(log: Query[]) {
    return new Proxy({}, { get: (_t, model: string) => new Proxy({}, { get: (_x, op: string) => async (args: Record<string, unknown> = {}) => {
      log.push({ model, op, args });
      if (model === 'scheduledPost' && op === 'findFirst') return (args.where as { id?: string }).id === 'p1' ? { id: 'p1', tenantId: 'tenant-A' } : null;
      if (op === 'updateMany') return { count: 1 };
      return null;
    } }) }) as never;
  }
  const lumio = { userId: 's1', email: 'qa@lumio', role: 'SUPPORT', tenantId: null } as unknown as AuthenticatedUser;

  it('a flag needs a reason, clears the approval and holds the post, audited under the salon', async () => {
    const log: Query[] = []; const audits: Record<string, unknown>[] = [];
    const s = new AutopilotService(qaPrisma(log), { log: async (a: Record<string, unknown>) => { audits.push(a); } } as never, publish);
    await expect(s.qaDecide(lumio, 'p1', { ok: false, note: '  ' })).rejects.toBeInstanceOf(BadRequestException);
    await s.qaDecide(lumio, 'p1', { ok: false, note: 'Ảnh có logo tiệm khác ở góc' });
    const up = log.find((x) => x.op === 'updateMany')!.args as { where: Record<string, unknown>; data: Record<string, unknown> };
    expect(up.where).toMatchObject({ id: 'p1', tenantId: 'tenant-A', qaState: 'pending' });
    expect(up.data).toMatchObject({ qaState: 'flagged', approvedAt: null, lastError: expect.stringMatching(/logo/) });
    expect(audits[0]).toMatchObject({ tenantId: 'tenant-A', action: 'autopilot.qa_flagged' });
    await expect(s.qaDecide(lumio, 'nope', { ok: true })).rejects.toBeInstanceOf(NotFoundException);
  });

  it('a bulk yes (Duyệt hết / Tự làm hết) never sweeps up a flagged post', async () => {
    const q: Query[] = [];
    await svc(q).approveWeek(owner('tenant-A'), '2026-12-14');
    const up = q.find((x) => x.model === 'scheduledPost' && x.op === 'updateMany')!.args as { where: { OR: unknown[] } };
    expect(up.where.OR).toEqual([{ qaState: null }, { qaState: { not: 'flagged' } }]);
  });
});

// ---------------------------------------------------------------- rt361

import { designSpecFor, fallbackHeadline, printedLink, splitHeadline } from './autopilot';

describe('rt361 designed version', () => {
  it('splits "headline, blank line, caption" and drops a bad headline', () => {
    expect(splitHeadline('Móng đỏ mùa lễ\n\nBộ móng đỏ nhung cho mùa lễ. Đặt lịch online nhé!'))
      .toEqual({ headline: 'Móng đỏ mùa lễ', caption: 'Bộ móng đỏ nhung cho mùa lễ. Đặt lịch online nhé!' });
    expect(splitHeadline('Headline: Fresh set\n\nA caption here.').headline).toBe('Fresh set');
    expect(splitHeadline('Giảm 20% hôm nay\n\nCaption').headline).toBeNull();
    expect(splitHeadline('Just one paragraph, no headline.')).toEqual({ headline: null, caption: 'Just one paragraph, no headline.' });
  });
  it('fallback headlines in three languages, never a number', () => {
    expect(fallbackHeadline('result', 'vi')).toBe('Móng mới tuần này');
    expect(fallbackHeadline('interior', 'fr')).toBe('Votre coin détente');
    expect(fallbackHeadline('weird', 'en')).toBe('See you soon');
  });
  it('the spec: reel for clips, photo cover otherwise; looks rotate; a bad colour falls back', () => {
    const o = { headline: 'Fresh set', lang: 'en' as const, accent: 'red', salon: 'Vy Vy Nails', link: printedLink('https://lumiobooking.com/book/vy-vy-nails/') };
    expect(designSpecFor({ kind: 'video', assetIds: ['a', 'b', 'c', 'd'] }, 0, o)).toEqual({
      kind: 'reel', headline: 'Fresh set', lang: 'en', sub: 'Book online', look: 'clean', accent: '#5B3FD9', salon: 'Vy Vy Nails', link: 'lumiobooking.com/book/vy-vy-nails', assetIds: ['a', 'b', 'c'], music: true,
    });
    expect(designSpecFor({ kind: 'carousel', assetIds: ['a'] }, 1, { ...o, accent: '#D9467A', lang: 'vi' })).toMatchObject({ kind: 'photo', look: 'dark', accent: '#D9467A', sub: 'Đặt lịch online' });
  });
  it('a reel is cut from up to three clips, same kind first', () => {
    const now = new Date('2026-12-08T19:00:00Z');
    const slots = weekSlots('2026-12-14', { ...DEFAULT_SETTINGS, perWeek: 3 }, 'America/Phoenix', now);
    const v = (id: string, category: string, q = 8) => asset({ id, mediaType: 'video', durationSec: 10, category, quality: q });
    const plan = planSlots(slots, [asset({ id: 'p1' }), v('v1', 'process', 9), v('v2', 'interior'), v('v3', 'process'), v('v4', 'process', 6)]);
    expect(plan.posts[1]).toMatchObject({ kind: 'video', assetIds: ['v1', 'v3', 'v4'] });
  });

  function designPrisma(log: Query[], post: Record<string, unknown> | null) {
    return new Proxy({}, { get: (_t, model: string) => new Proxy({}, { get: (_x, op: string) => async (args: Record<string, unknown> = {}) => {
      log.push({ model, op, args });
      const w = (args.where ?? {}) as Record<string, unknown>;
      if (model === 'tenant') return { name: 'A', timezone: 'UTC', market: 'US' };
      if (model === 'scheduledPost' && op === 'findFirst') return w.tenantId === 'tenant-A' && w.id === 'p1' ? post : null;
      if (model === 'autopilotAsset' && op === 'findFirst') return null;
      if (op === 'updateMany') return { count: 1 };
      return null;
    } }) }) as never;
  }

  it('the drawn cover replaces the first slide; a reel replaces the clips; another salon gets "not found"', async () => {
    const log: Query[] = [];
    const s = new AutopilotService(designPrisma(log, { id: 'p1', media: [{ url: 'https://m/a.jpg', kind: 'image' }, { url: 'https://m/b.jpg', kind: 'image' }], designSpec: { kind: 'photo' } }), audit, publish);
    await s.designDone(owner('tenant-A'), 'p1', { url: 'https://m/cover.jpg' });
    const up = log.find((x) => x.op === 'updateMany')!.args as { where: Record<string, unknown>; data: Record<string, unknown> };
    expect(up.where).toMatchObject({ id: 'p1', tenantId: 'tenant-A', designState: 'todo' });
    // rt596: the cover's address is recorded with the design, so a wide version drawn for it is used only while it stands
    expect(up.data).toEqual({ media: [{ url: 'https://m/cover.jpg', kind: 'image' }, { url: 'https://m/b.jpg', kind: 'image' }], designState: 'done', designSpec: { kind: 'photo', cover: 'https://m/cover.jpg' } });
    await expect(s.designDone(owner('tenant-B'), 'p1', { url: 'https://m/x.jpg' })).rejects.toBeInstanceOf(NotFoundException);
    await expect(s.designDone(owner('tenant-A'), 'p1', { url: 'javascript:x' })).rejects.toBeInstanceOf(BadRequestException);

    const log2: Query[] = [];
    const s2 = new AutopilotService(designPrisma(log2, { id: 'p1', media: [{ url: 'https://m/v1.mp4', kind: 'video' }], designSpec: { kind: 'reel' } }), audit, publish);
    await s2.designDone(owner('tenant-A'), 'p1', { url: 'https://m/reel.mp4' });
    expect((log2.find((x) => x.op === 'updateMany')!.args as { data: { media: unknown } }).data.media).toEqual([{ url: 'https://m/reel.mp4', kind: 'video' }]);
  });

  it('bytes of a bin item only from the caller’s own salon', async () => {
    const log: Query[] = [];
    const s = new AutopilotService(designPrisma(log, null), audit, publish);
    await expect(s.assetBytes(owner('tenant-A'), 'x')).rejects.toBeInstanceOf(NotFoundException);
    const q = log.find((x) => x.model === 'autopilotAsset')!.args as { where: Record<string, unknown> };
    expect(q.where).toMatchObject({ tenantId: 'tenant-A', id: 'x' });
    expect(() => s.scope(staff('tenant-A', 'TECHNICIAN'))).toThrow(ForbiddenException);
  });
});

// ---------------------------------------------------------------- rt362

import { BIN_MAX, KEEP_DAYS, purgePlan } from './autopilot';

describe('rt362 keeping the media host from filling', () => {
  const now = new Date('2026-12-31T00:00:00Z');
  const daysAgo = (d: number) => new Date(now.getTime() - d * 24 * 3600 * 1000);
  const a = (id: string, status: string, o: Partial<{ createdAt: Date; postId: string | null; purgedAt: Date | null }> = {}) =>
    ({ id, status, createdAt: o.createdAt ?? daysAgo(40), usedAt: null, purgedAt: o.purgedAt ?? null, postId: o.postId ?? null });
  it('clears a used item 30 days after its post went out; never one whose post is still to go', () => {
    const posts = [
      { id: 'old', status: 'posted', postedAt: daysAgo(KEEP_DAYS + 1), updatedAt: now },
      { id: 'new', status: 'posted', postedAt: daysAgo(3), updatedAt: now },
      { id: 'next', status: 'scheduled', postedAt: null, updatedAt: now },
    ];
    const plan = purgePlan([a('u1', 'used', { postId: 'old' }), a('u2', 'used', { postId: 'new' }), a('u3', 'used', { postId: 'next' }), a('u4', 'used', { postId: 'old', purgedAt: daysAgo(1) })], posts, now);
    expect(plan).toEqual([{ id: 'u1', drop: false }]);
  });
  it('drops a rejected item after 30 days, row and all; ready and new items are never touched', () => {
    const plan = purgePlan([a('r1', 'rejected'), a('r2', 'rejected', { createdAt: daysAgo(5) }), a('k1', 'ready'), a('n1', 'new')], [], now);
    expect(plan).toEqual([{ id: 'r1', drop: true }]);
  });

  function countPrisma(waiting: number) {
    return new Proxy({}, { get: (_t, model: string) => new Proxy({}, { get: (_x, op: string) => async () => (op === 'count' ? waiting : op === 'findMany' ? [] : null) }) }) as never;
  }
  it('a full bin refuses more, and says how to make room', async () => {
    const s = new AutopilotService(countPrisma(BIN_MAX), audit, publish);
    await expect(s.addAssets(owner('tenant-A'), { items: [{ url: 'https://m/a.jpg' }] })).rejects.toThrow(/tối đa 300/);
  });

  it('the render station is Lumio staff only', () => {
    const roles = (m: string) => Reflect.getMetadata('roles', (AutopilotQaController.prototype as never)[m]) as string[];
    for (const m of ['renderTodo', 'renderBytes', 'renderDone']) {
      expect(roles(m)).toEqual(expect.arrayContaining(['SUPPORT', 'SUPER_ADMIN']));
      expect(roles(m)).not.toContain('SALON_ADMIN');
    }
  });

  function stationPrisma(log: Query[]) {
    return new Proxy({}, { get: (_t, model: string) => new Proxy({}, { get: (_x, op: string) => async (args: Record<string, unknown> = {}) => {
      log.push({ model, op, args });
      const w = (args.where ?? {}) as Record<string, unknown>;
      if (model === 'scheduledPost' && op === 'findFirst') {
        if (w.id === 'p1') return { id: 'p1', tenantId: 'tenant-B', media: [{ url: 'https://m/1.jpg', kind: 'image' }], designSpec: { kind: 'photo' } };
        return null;
      }
      if (model === 'autopilotAsset' && op === 'findFirst') return w.id === 'loose' ? { tenantId: 'tenant-B', postId: 'gone' } : null;
      if (op === 'updateMany') return { count: 1 };
      return null;
    } }) }) as never;
  }
  it('the finished file is stored in the POST’s own salon folder, never one the station names', async () => {
    const log: Query[] = []; const stored: string[] = [];
    const uploads = { uploadFile: async (tenantId: string) => { stored.push(tenantId); return { url: 'https://m/cover.jpg', kind: 'image' }; } } as never;
    const s = new AutopilotService(stationPrisma(log), audit, publish, undefined, undefined, uploads);
    const lumio = { userId: 's1', email: 'qa@lumio', role: 'SUPPORT', tenantId: null } as unknown as AuthenticatedUser;
    await s.stationDone(lumio, 'p1', { buffer: Buffer.from('x'), mimetype: 'image/jpeg' }, false);
    expect(stored).toEqual(['tenant-B']);
    const up = log.find((x) => x.op === 'updateMany')!.args as { where: Record<string, unknown> };
    expect(up.where).toMatchObject({ id: 'p1', tenantId: 'tenant-B', designState: 'todo' });
    await expect(s.stationDone(lumio, 'nope', undefined, true)).rejects.toBeInstanceOf(NotFoundException);
  });
  it('the station reads only items a post is still waiting to be designed with', async () => {
    const s = new AutopilotService(stationPrisma([]), audit, publish);
    await expect(s.stationBytes('loose')).rejects.toBeInstanceOf(NotFoundException);
    await expect(s.stationBytes('unknown')).rejects.toBeInstanceOf(NotFoundException);
  });
});


// ---------------------------------------------------------------- rt364

import { driveFolderId, newCandidates, ownsFile, type Candidate } from './autopilot';

describe('rt364 the salon’s existing resources and Drive', () => {
  it('reads a Drive folder id from a link or the id itself; anything else is none', () => {
    expect(driveFolderId('https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUv?usp=sharing')).toBe('1AbCdEfGhIjKlMnOpQrStUv');
    expect(driveFolderId('https://drive.google.com/open?id=1AbCdEfGhIjKlMnOp')).toBe('1AbCdEfGhIjKlMnOp');
    expect(driveFolderId('1AbCdEfGhIjKlMnOpQrStUvWx')).toBe('1AbCdEfGhIjKlMnOpQrStUvWx');
    expect(driveFolderId('hello')).toBeNull();
    expect(cleanSettings({ driveFolder: 'https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUv' }).driveFolder).toBe('1AbCdEfGhIjKlMnOpQrStUv');
    expect(cleanSettings({ driveFolder: '' }).driveFolder).toBe('');
  });
  it('imports each item once — by source id or by address — https only', () => {
    const c = (source: Candidate['source'], ref: string, url: string): Candidate => ({ source, sourceRef: ref, url, mediaType: 'photo', faceOk: false, durationSec: null });
    const all = [c('library', 'L1', 'https://m/1.jpg'), c('library', 'L2', 'https://m/2.jpg'), c('footage', 'F1', 'https://m/1.jpg'), c('shop_sent', 'S1:0', 'http://x/3.jpg'), c('library', 'L3', 'https://m/4.jpg')];
    const known = [{ source: 'library', sourceRef: 'L2', url: 'https://m/old.jpg' }];
    expect(newCandidates(all, known).map((x) => x.sourceRef)).toEqual(['L1', 'L3']);
    expect(newCandidates(all, [], 1)).toHaveLength(1);
  });
  it('never deletes a file another part of Lumio owns; a Drive item keeps its row so it is not imported again', () => {
    expect(ownsFile('bin')).toBe(true); expect(ownsFile('drive')).toBe(true); expect(ownsFile(undefined)).toBe(true);
    expect(ownsFile('library')).toBe(false); expect(ownsFile('footage')).toBe(false); expect(ownsFile('shop_sent')).toBe(false);
    const now = new Date('2026-12-31T00:00:00Z');
    const old = new Date('2026-10-01T00:00:00Z');
    const plan = purgePlan([
      { id: 'lib', status: 'rejected', createdAt: old, usedAt: null, purgedAt: null, postId: null, source: 'library' },
      { id: 'drv', status: 'rejected', createdAt: old, usedAt: null, purgedAt: null, postId: null, source: 'drive' },
      { id: 'bin', status: 'rejected', createdAt: old, usedAt: null, purgedAt: null, postId: null, source: 'bin' },
    ], [], now);
    expect(plan).toEqual([{ id: 'drv', drop: false }, { id: 'bin', drop: true }]);
  });
  it('a reel slot with no clips becomes a photo reel of 3–5 pictures', () => {
    const now = new Date('2026-12-08T19:00:00Z');
    const slots = weekSlots('2026-12-14', { ...DEFAULT_SETTINGS, perWeek: 3 }, 'America/Phoenix', now);
    const pool = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id, i) => asset({ id, quality: 9 - (i % 3), category: i < 5 ? 'result' : 'interior' }));
    const plan = planSlots(slots, pool);
    expect(plan.posts[1].kind).toBe('slideshow');
    expect(plan.posts[1].assetIds.length).toBeGreaterThanOrEqual(3);
    expect(plan.posts[1].assetIds.length).toBeLessThanOrEqual(5);
    expect(designSpecFor({ kind: 'slideshow', assetIds: ['1', '2', '3', '4', '5', '6'] }, 0, { headline: 'H', lang: 'en', accent: '#112233', salon: 'S', link: '' })).toMatchObject({ kind: 'reel', assetIds: ['1', '2', '3', '4', '5'] });
  });
});


// ---------------------------------------------------------------- rt365

import { captionWords } from './autopilot';

describe('rt365 subtitles and music', () => {
  it('keeps real words with their times; drops fillers, unsure words and broken times', () => {
    expect(captionWords([
      { text: 'Hôm', startMs: 100, endMs: 300 }, { text: 'ờ', startMs: 300, endMs: 400 }, { text: 'nay', startMs: 400, endMs: 600 },
      { text: 'xx', startMs: 700, endMs: 650 }, { text: 'mờ', startMs: 800, endMs: 900, conf: 0.2 },
    ])).toEqual([{ t: 'Hôm', s: 100, e: 300 }, { t: 'nay', s: 400, e: 600 }]);
    expect(captionWords([])).toEqual([]);
  });
  it('music is on unless the salon turns it off', () => {
    expect(cleanSettings({}).music).toBe(true);
    expect(cleanSettings({ music: false }).music).toBe(false);
    expect(designSpecFor({ kind: 'video', assetIds: ['a'] }, 0, { headline: 'H', lang: 'en', accent: '#112233', salon: 'S', link: '', music: false }).music).toBe(false);
  });
});

describe('rt620 the market decides the language, not the shop’s name or a hand pick', () => {
  it('a Vietnamese-named shop in the US, Canada or Australia posts in English', () => {
    for (const market of ['US', 'CA', 'AU']) {
      expect(captionLanguage('auto', { market, name: 'Tiệm Nail Mộc Lan' })).toBe('en');
      expect(captionLanguage('vi', { market, name: 'Tiệm Nail Mộc Lan' })).toBe('en'); // a hand pick of Vietnamese does not count there
    }
    expect(captionLanguage('vi', { market: 'CA', region: 'QC', name: 'Phở Hà Nội' })).toBe('fr');
  });
  it('Vietnam stays Vietnamese, and the other hand picks are kept', () => {
    expect(captionLanguage('vi', { market: 'VN' })).toBe('vi');
    expect(captionLanguage('fr', { market: 'CA', region: 'ON' })).toBe('fr');
    expect(captionLanguage('vi', { market: null })).toBe('vi'); // market not known yet: nothing is overruled
  });
});

describe('rt636 clips are muted unless the project keeps their sound', () => {
  const { cleanSettings: clean, DEFAULT_SETTINGS: D } = require('./autopilot');
  it('is off for every shop until someone turns it on', () => {
    expect(D.voice).toBe(false); expect(clean({}).voice).toBe(false);
    expect(clean({ music: false }, { ...D, voice: undefined }).voice).toBe(false); // settings saved before this rule
  });
  it('is kept once on, and only a boolean changes it', () => {
    expect(clean({ voice: true }).voice).toBe(true);
    expect(clean({ voice: 'yes' }, { ...D, voice: true }).voice).toBe(true);
    expect(clean({ voice: false }, { ...D, voice: true }).voice).toBe(false);
  });
});
