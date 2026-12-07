import 'reflect-metadata';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { AiVideoService, isSmallEdit, lostContent } from './av.service';
import { AiVideoController, AiVideoFileController } from './av.controller';
import { readFileToken, signFile } from './av.files';
import { avSettings, checkStt, makeClaudeLlm, startStt } from './av.providers';
import { AV_TEMPLATES, templateOf } from './av.templates';
import { FEATURE_KEY_META } from '../feature-policy/requires-feature.decorator';
import { IS_PUBLIC_KEY } from '../auth/decorators/public.decorator';
import type { AuthenticatedUser } from '../common/tenant/tenant-context';

/**
 * AI Video keeps every salon's footage, transcripts, scripts and renders.
 * Every query the service makes is recorded here and every one must carry
 * the caller's own tenantId; another salon's video id must read as "not
 * found"; the file road must only ever open a token's own file.
 */

type Query = { model: string; op: string; args: Record<string, unknown> };
const A = 'tenant-A';
const OWN = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

function recordingPrisma(queries: Query[], project: Record<string, unknown> = {}) {
  const model = (name: string) =>
    new Proxy({}, {
      get: (_t, op: string) => (args: Record<string, unknown> = {}) => {
        queries.push({ model: name, op, args });
        const w = (args.where ?? {}) as Record<string, unknown>;
        if (name === 'avProject' && (op === 'findFirst' || op === 'findUnique')) {
          const mine = w.id === OWN && (op === 'findUnique' || w.tenantId === A);
          return Promise.resolve(mine ? { id: OWN, tenantId: A, title: 'Video', status: 'draft', stage: '', template: 'talking-head', mode: 'talking_head', language: 'vi', targetSec: 30, brand: {}, currentVersion: 0, createdAt: new Date(), updatedAt: new Date(), ...project } : null);
        }
        if (op === 'findMany') return Promise.resolve([]);
        if (op === 'aggregate') return Promise.resolve({ _sum: { costUsd: 0 } });
        if (op === 'updateMany' || op === 'deleteMany') return Promise.resolve({ count: w.tenantId === A || w.id === OWN ? 1 : 0 });
        if (op === 'create') return Promise.resolve({ id: 'new-1', createdAt: new Date(), updatedAt: new Date(), ...(args.data as object) });
        if (name === 'tenant') return Promise.resolve({ name: 'Salon A', contactPhone: '555', city: 'Garden Grove', region: 'CA', branding: { accentColor: '#112233' } });
        return Promise.resolve(null);
      },
    });
  return new Proxy({}, { get: (_t, name: string) => model(name) }) as never;
}

const audit = { log: async () => undefined } as never;
const uploads = { uploadFile: jest.fn(async (tenantId: string) => ({ url: `https://media.test/${tenantId}/x.mp4`, kind: 'video' })) } as never;
const svc = (q: Query[], project?: Record<string, unknown>) => new AiVideoService(recordingPrisma(q, project), audit, uploads);

const owner = (tenantId: string): AuthenticatedUser => ({ userId: 'u1', tenantId, role: 'SALON_ADMIN', email: 'a@b.c' } as unknown as AuthenticatedUser);
const staff = (tenantId: string, staffRole: string): AuthenticatedUser => ({ userId: 'u2', tenantId, role: 'STAFF', staffRole, email: 's@b.c' } as unknown as AuthenticatedUser);

function wheres(args: unknown): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  const walk = (v: unknown) => {
    if (!v || typeof v !== 'object') return;
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      if (k === 'where' && val && typeof val === 'object') out.push(val as Record<string, unknown>);
      else walk(val);
    }
  };
  walk(args);
  return out;
}

function expectFenced(queries: Query[], tenantId: string) {
  expect(queries.length).toBeGreaterThan(0);
  for (const q of queries) {
    if (q.model === 'tenant') {
      expect((q.args.where as Record<string, unknown>).id).toBe(tenantId);
      continue;
    }
    if (q.op === 'create') {
      const t = (q.args.data as Record<string, unknown>).tenantId;
      // Lumio's shared music library rows carry no tenant (added from a support session only)
      expect(t === tenantId || (q.model === 'avLibrary' && t === null)).toBe(true);
      continue;
    }
    if (q.op === 'upsert') {
      expect(((q.args.where as Record<string, Record<string, unknown>>).tenantId_key).tenantId).toBe(tenantId);
      expect((q.args.create as Record<string, unknown>).tenantId).toBe(tenantId);
      continue;
    }
    const ws = wheres(q.args);
    expect(ws.length).toBeGreaterThan(0);
    for (const w of ws) {
      if ('tenantId' in w) { expect(w.tenantId).toBe(tenantId); continue; }
      // the shared library: own rows OR Lumio's (tenantId null) — never another salon's
      const or = (w.OR ?? []) as Record<string, unknown>[];
      expect(or.length).toBeGreaterThan(0);
      for (const o of or) expect(o.tenantId === tenantId || o.tenantId === null).toBe(true);
    }
  }
}

const OLD_ENV = { ...process.env };
beforeEach(() => {
  process.env = { ...OLD_ENV, JWT_SECRET: 'test-secret-long-enough-0123456789', ANTHROPIC_API_KEY: '', ASSEMBLYAI_API_KEY: '' };
});
afterAll(() => { process.env = OLD_ENV; });

describe('AI Video — every query is the caller\'s own salon', () => {
  it('list, create, detail, update are fenced by tenantId', async () => {
    const q: Query[] = [];
    const s = svc(q);
    await s.list(owner(A));
    await s.create(owner(A), { title: 'Noel', template: 'ban-hang-uu-dai', aspect: '1:1' });
    await s.detail(owner(A), OWN);
    await s.update(owner(A), OWN, { title: 'Mới', cta: 'Đặt lịch ngay' });
    expectFenced(q, A);
  });

  it('footage upload goes to the salon\'s own media folder and its row carries tenantId', async () => {
    const q: Query[] = [];
    const s = svc(q);
    const f = await s.addFootage(owner(A), OWN, { buffer: Buffer.from('x'.repeat(2000)), mimetype: 'video/mp4', originalname: 'clip.mp4' }, { durationMs: 12000, width: 1080, height: 1920 });
    expect((uploads as unknown as { uploadFile: jest.Mock }).uploadFile).toHaveBeenCalledWith(A, expect.anything());
    expect(f.url).toMatch(/^\/ai-video\/file\?t=/);
    expectFenced(q, A);
  });

  it('another salon\'s video reads as not found — on every route', async () => {
    const s = svc([]);
    const B = owner('tenant-B');
    await expect(s.detail(B, OWN)).rejects.toBeInstanceOf(NotFoundException);
    await expect(s.update(B, OWN, { title: 'x' })).rejects.toBeInstanceOf(NotFoundException);
    await expect(s.addFootage(B, OWN, { buffer: Buffer.from('xx'), originalname: 'a.mp4' }, {})).rejects.toBeInstanceOf(NotFoundException);
    await expect(s.start(B, OWN)).rejects.toBeInstanceOf(NotFoundException);
    await expect(s.chat(B, OWN, { message: 'đổi chữ' })).rejects.toBeInstanceOf(NotFoundException);
    await expect(s.restore(B, OWN, 1)).rejects.toBeInstanceOf(NotFoundException);
    await expect(s.tweak(B, OWN, {})).rejects.toBeInstanceOf(NotFoundException);
    await expect(s.addRender(B, OWN, { buffer: Buffer.from('x') }, { version: 1 })).rejects.toBeInstanceOf(NotFoundException);
    await expect(s.remove(B, OWN)).rejects.toBeInstanceOf(NotFoundException);
    await expect(s.detail(owner(A), OTHER)).rejects.toBeInstanceOf(NotFoundException);
    await expect(s.detail(owner(A), 'not-a-uuid')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('a technician cannot open the desk; a manager can; only the owner deletes', async () => {
    const s = svc([]);
    await expect(s.list(staff(A, 'TECHNICIAN'))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(s.list(staff(A, 'MANAGER'))).resolves.toBeTruthy();
    await expect(s.remove(staff(A, 'MANAGER'), OWN)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('the export becomes Ngọc\'s media task in the same salon\'s tray', async () => {
    const q: Query[] = [];
    const s = svc(q, { status: 'ready', currentVersion: 2 });
    const r = await s.addRender(owner(A), OWN, { buffer: Buffer.from('mp4'), mimetype: 'video/mp4' }, { version: 2, durationMs: 15000 });
    expect(r.ok).toBe(true);
    const task = q.find((x) => x.model === 'aiTask' && x.op === 'create');
    const data = task?.args.data as Record<string, unknown>;
    expect(data.tenantId).toBe(A);
    expect(data.agentKey).toBe('ngoc');
    expect(data.kind).toBe('media');
    expect((data.payload as Record<string, unknown>).avProjectId).toBe(OWN);
    expectFenced(q, A);
  });

  it('an export of an old version is refused (the script changed)', async () => {
    const s = svc([], { status: 'ready', currentVersion: 3 });
    await expect(s.addRender(owner(A), OWN, { buffer: Buffer.from('mp4') }, { version: 2 })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('starting without the server keys says so, and spends nothing', async () => {
    const s = svc([]);
    await expect(s.start(owner(A), OWN)).rejects.toThrow(/Claude/);
  });

  it('the background tick reads the tenant from the project row and fences everything after', async () => {
    const q: Query[] = [];
    const s = svc(q, { status: 'processing' });
    await s.tick(OWN);
    const rest = q.filter((x) => !(x.model === 'avProject' && x.op === 'findUnique'));
    expectFenced(rest.filter((x) => !(x.model === 'avProject' && x.op === 'updateMany' && !wheres(x.args).some((w) => 'tenantId' in w) && 'lockUntil' in ((x.args.data ?? {}) as object))), A);
  });
});

describe('AI Video — memory and music library (rt340)', () => {
  it('memory is the salon\'s own settings row; a standing instruction is remembered', async () => {
    const q: Query[] = [];
    const s = svc(q);
    const b = await s.brain(owner(A));
    expect(b.brain.signature.length).toBeGreaterThan(10);
    await s.editBrain(owner(A), { terms: ['Lumio Nails', 'Gel X'], notes: ['Không dùng chữ đỏ'] });
    expectFenced(q, A);
    const up = q.find((x) => x.model === 'setting' && x.op === 'upsert');
    expect(((up?.args.create as Record<string, unknown>).value as Record<string, unknown>).terms).toEqual(['Lumio Nails', 'Gel X']);
  });

  it('only the owner changes memory; a manager reads it', async () => {
    const s = svc([]);
    await expect(s.brain(staff(A, 'MANAGER'))).resolves.toBeTruthy();
    await expect(s.editBrain(staff(A, 'MANAGER'), { notes: ['x'] })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(s.learnSample(owner(A), { frames: ['short'] })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('the library reads own + Lumio shared rows only; an upload needs a licence and the owner\'s word', async () => {
    const q: Query[] = [];
    const s = svc(q);
    await s.library(owner(A));
    const file = { buffer: Buffer.from('ID3'.padEnd(2000, 'x')), mimetype: 'audio/mpeg', originalname: 'nhac.mp3' };
    await expect(s.addLibrary(owner(A), file, { title: 'Vui', rights: 'true' })).rejects.toThrow(/bản quyền/);
    await expect(s.addLibrary(owner(A), file, { title: 'Vui', licenseSource: 'Epidemic' })).rejects.toThrow(/quyền dùng/);
    await expect(s.addLibrary(owner(A), file, { title: 'Vui', licenseSource: 'Epidemic', rights: 'true', shared: 'true' })).rejects.toBeInstanceOf(ForbiddenException);
    (uploads as unknown as { uploadAudio: jest.Mock }).uploadAudio = jest.fn(async (t: string) => ({ url: `https://media.test/${t}/a.mp3` }));
    const item = await s.addLibrary(owner(A), file, { title: 'Vui', licenseSource: 'Epidemic', rights: 'true', moods: 'vui, sôi động' });
    expect(item.shared).toBe(false);
    expect((uploads as unknown as { uploadAudio: jest.Mock }).uploadAudio).toHaveBeenCalledWith(A, expect.anything());
    await s.editLibrary(owner(A), 'lib-1', { active: false });
    await s.removeLibrary(owner(A), 'lib-1');
    expectFenced(q, A);
  });

  it('a support session may add to Lumio\'s shared library; a salon never edits a shared row', async () => {
    const q: Query[] = [];
    const s = svc(q);
    (uploads as unknown as { uploadAudio: jest.Mock }).uploadAudio = jest.fn(async () => ({ url: 'https://media.test/x.mp3' }));
    const support = { ...owner(A), supportSession: true } as AuthenticatedUser;
    const item = await s.addLibrary(support, { buffer: Buffer.from('x'.repeat(100)), mimetype: 'audio/mpeg' }, { title: 'Nhạc chung', licenseSource: 'Epidemic', rights: 'true', shared: 'true' });
    expect(item.shared).toBe(true);
    const q2: Query[] = [];
    await svc(q2).editLibrary(owner(A), 'lib-1', { active: false });
    expect((q2[0].args.where as Record<string, unknown>).tenantId).toBe(A);
  });
});

describe('AI Video — the file road', () => {
  it('a token opens exactly its own file, until it expires', () => {
    const t = signFile(A, 'https://media.test/tenant-A/a.mp4', 60, 1_000_000);
    expect(readFileToken(t, 1_000_000)).toEqual({ tenantId: A, url: 'https://media.test/tenant-A/a.mp4' });
    expect(readFileToken(t, 1_000_000 + 61_000)).toBeNull();
  });
  it('a tampered or forged token is refused', () => {
    const t = signFile(A, 'https://media.test/tenant-A/a.mp4', 60, 1_000_000);
    const [body, mac] = t.split('.');
    const evil = Buffer.from(JSON.stringify({ t: 'tenant-B', u: 'https://evil.test/x', e: 9e9 })).toString('base64url');
    expect(readFileToken(`${evil}.${mac}`, 1_000_000)).toBeNull();
    expect(readFileToken(`${body}.AAAA`, 1_000_000)).toBeNull();
    expect(readFileToken('', 1_000_000)).toBeNull();
  });
  it('only https files are signed for the road', () => {
    const t = signFile(A, 'http://169.254.169.254/latest', 60, 1_000_000);
    expect(readFileToken(t, 1_000_000)).toBeNull();
  });
  it('the desk sits behind the AI-office switch; only the file road is public', () => {
    expect(Reflect.getMetadata(FEATURE_KEY_META, AiVideoController)).toEqual(['aiOffice']);
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, AiVideoFileController.prototype.file)).toBe(true);
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, AiVideoController.prototype.detail)).toBeUndefined();
  });
});

describe('AI Video — providers and helpers', () => {
  it('settings default to the agency tool\'s models and a daily cap', () => {
    const s = avSettings({});
    expect(s.model).toBe('claude-sonnet-5-5');
    expect(s.fastModel).toBe('claude-haiku-5-5');
    expect(s.dailySalonBudgetUsd).toBe(5);
    expect(avSettings({ AI_VIDEO_MODEL: 'gpt-x', AI_VIDEO_DAILY_BUDGET_USD: '9' }).model).toBe('claude-sonnet-5-5');
    expect(avSettings({ AI_VIDEO_DAILY_BUDGET_USD: '9' }).dailySalonBudgetUsd).toBe(9);
  });

  it('Claude: a refused parameter steps back to plain JSON; the key never leaves the server', async () => {
    const calls: Array<{ body: Record<string, unknown>; headers: Record<string, string> }> = [];
    const fake = (async (_u: string, init: { body: string; headers: Record<string, string> }) => {
      calls.push({ body: JSON.parse(init.body), headers: init.headers });
      if (calls.length < 4) return { ok: false, status: 400, json: async () => ({ error: { message: 'bad param' } }) };
      return { ok: true, status: 200, json: async () => ({ content: [{ type: 'text', text: '{"a":1}' }], usage: { input_tokens: 10, output_tokens: 5 }, model: 'claude-x' }) };
    }) as unknown as typeof fetch;
    const r = await makeClaudeLlm('claude-sonnet-5-5', 5000, fake, { ANTHROPIC_API_KEY: 'k' })({ system: 's', user: 'u', schema: {} });
    expect(r.json).toEqual({ a: 1 });
    expect(calls).toHaveLength(4);
    expect(calls[3].body.output_config).toBeUndefined();
    expect(calls[0].headers['x-api-key']).toBe('k');
  });

  it('AssemblyAI: asks for word timings with stumbles kept, and reads them back', async () => {
    const sent: Record<string, unknown>[] = [];
    const post = (async (_u: string, init: { body: string }) => { sent.push(JSON.parse(init.body)); return { ok: true, status: 200, json: async () => ({ id: 'tx1' }) }; }) as unknown as typeof fetch;
    const r = await startStt('https://media.test/a.mp4', 'vi', post, { ASSEMBLYAI_API_KEY: 'k' });
    expect(r.id).toBe('tx1');
    expect(sent[0].disfluencies).toBe(true);
    expect(sent[0].audio_url).toBe('https://media.test/a.mp4');
    const get = (async () => ({ ok: true, status: 200, json: async () => ({ status: 'completed', text: 'xin chào', audio_duration: 3, language_code: 'vi', words: [{ text: 'xin', start: 100, end: 300 }, { text: 'chào', start: 320, end: 600, confidence: 0.9 }] }) })) as unknown as typeof fetch;
    const c = await checkStt('tx1', get, { ASSEMBLYAI_API_KEY: 'k' });
    expect(c.status).toBe('completed');
    if (c.status === 'completed') expect(c.words.map((w) => w.text)).toEqual(['xin', 'chào']);
  });

  it('no AssemblyAI key: a clear message, no request', async () => {
    const never = jest.fn() as unknown as typeof fetch;
    await expect(startStt('https://x', 'vi', never, {})).rejects.toThrow(/ASSEMBLYAI_API_KEY/);
    expect(never).not.toHaveBeenCalled();
  });

  it('templates: the agency tool\'s nine, talking head first', () => {
    expect(AV_TEMPLATES).toHaveLength(9);
    expect(AV_TEMPLATES[0].slug).toBe('talking-head');
    expect(templateOf('nope').slug).toBe('talking-head');
    expect(templateOf('ban-hang-uu-dai').name).toMatch(/ưu đãi/);
  });

  it('small edits go to the cheap model; a lossy rewrite is refused', () => {
    expect(isSmallEdit('đổi chữ ở giây 5 thành GIẢM 10%', 0, false)).toBe(true);
    expect(isSmallEdit('dựng lại toàn bộ', 0, false)).toBe(false);
    const s = (clips: number, music: boolean) => ({ scenes: [{ clips: Array.from({ length: clips }) }], callouts: [], audio: { music: music ? {} : null }, captions: { enabled: true } }) as never;
    expect(lostContent(s(10, true), s(3, true), 'đổi màu')).toBe(true);
    expect(lostContent(s(10, true), s(3, true), 'cắt bớt cho ngắn lại')).toBe(false);
    expect(lostContent(s(10, true), s(10, false), 'đổi chữ')).toBe(true);
  });
});

describe('AI Video — voice-over, ideas, numbers (rt342)', () => {
  it('voice-over: refuses short text before spending, and with no key says so', async () => {
    const s = svc([]);
    await expect(s.addVoice(owner(A), OWN, { text: 'ngắn' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(s.addVoice(owner(A), OWN, { text: 'Chị em ơi, bộ móng Noel mới về rồi nè, ghé tiệm nha!' })).rejects.toThrow(/giọng đọc/);
    await expect(s.addVoice(owner('tenant-B'), OWN, { text: 'Chị em ơi, bộ móng Noel mới về rồi nè, ghé tiệm nha!' })).rejects.toBeInstanceOf(NotFoundException);
  });
  it('numbers after posting are saved on the salon\'s own video only', async () => {
    const q: Query[] = [];
    const s = svc(q, { status: 'done', currentVersion: 2 });
    const r = await s.setStats(owner(A), OWN, { platform: 'tiktok', url: 'javascript:x', views: 1200, watchPct: 140 });
    expect(r.stats.url).toBe('');
    expect(r.stats.watchPct).toBe(100);
    expectFenced(q, A);
    await expect(s.setStats(owner('tenant-B'), OWN, { views: 1 })).rejects.toBeInstanceOf(NotFoundException);
  });
  it('ideas need the AI key', async () => {
    await expect(svc([]).ideas(owner(A))).rejects.toThrow(/khoá AI/);
  });

  describe('rt350 — the agency editor door and AI vision', () => {
    const frame = 'A'.repeat(300);
    it('analyze: another salon\'s project / footage is not found, every query fenced', async () => {
      const q: Query[] = [];
      await expect(svc(q).analyze(owner(A), OTHER, { footageId: 'f1', frames: [frame], timesMs: [0] })).rejects.toBeInstanceOf(NotFoundException);
      const q2: Query[] = [];
      // own project, but the footage row is not ours (findFirst returns null) → not found
      await expect(svc(q2).analyze(owner(A), OWN, { footageId: 'f-of-B', frames: [frame], timesMs: [0] })).rejects.toBeInstanceOf(NotFoundException);
      expectFenced(q2, A);
    });
    it('analyze: refuses without frames', async () => {
      await expect(svc([]).analyze(owner(A), OWN, { footageId: 'f1', frames: [], timesMs: [] })).rejects.toBeInstanceOf(BadRequestException);
    });
    it('act: reorder only touches this salon\'s footage; unknown / approval actions refused', async () => {
      const q: Query[] = [];
      await svc(q).act(owner(A), OWN, { action: 'reorder', footageIds: ['f1', 'f2'] });
      expectFenced(q, A);
      expect(q.filter((x) => x.model === 'avFootage' && x.op === 'updateMany').length).toBe(2);
      await expect(svc([]).act(owner(A), OWN, { action: 'approve' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(svc([]).act(owner(A), OWN, { action: 'drop-table' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(svc([]).act(owner(A), OTHER, { action: 'reorder', footageIds: ['f1'] })).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
