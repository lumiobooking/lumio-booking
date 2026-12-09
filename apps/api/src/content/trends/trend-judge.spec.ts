import 'reflect-metadata';

const chat = jest.fn();
jest.mock('../../common/llm', () => ({ chat: (...a: unknown[]) => chat(...a) }));

import { TrendFeedService } from './trend-feed.service';
import type { TrendItem } from './trend-feed';

const item = (title: string, i: number): TrendItem => ({ id: String(i), source: 'youtube', title, url: 'u', thumbUrl: null, count: 1, perDay: 1, growthPct: null, breakout: false, publishedAt: null, durationSec: null, via: null });
const profile = { trade: { vi: 'tiệm gội đầu dưỡng sinh', en: 'head spa' }, dailySources: [], postTypes: [], habits: [], youtube: ['head spa'], mustMatch: ['head spa'], hashtags: ['headspa'], google: [], generatedFrom: 'x', generatedAt: '2026-12-01' };
const prisma = { setting: { findFirst: jest.fn(async () => ({ value: profile })) } };
const svc = () => new TrendFeedService(prisma as never, {} as never);
const items = ['Deep tissue massage', 'Massage school exam tips', 'Hot stone massage', 'Head spa ASMR'].map(item);

describe('rt393 the morning judge', () => {
  beforeEach(() => chat.mockReset());
  it('keeps what the model keeps, telling it the trade', async () => {
    chat.mockResolvedValue({ ok: true, reply: { content: [{ type: 'text', text: '{"keep":[0,2,3]}' }] } });
    const out = await svc().judge('MASSAGE:AU', items);
    expect(out.map((i) => i.title)).toEqual(['Deep tissue massage', 'Hot stone massage', 'Head spa ASMR']);
    expect(String(chat.mock.calls[0][0].messages[0].content)).toMatch(/massage/i);
  });
  it('fails open: no model or a bad answer leaves the word filter\'s list', async () => {
    chat.mockResolvedValue({ ok: false, kind: 'overloaded' });
    expect(await svc().judge('MASSAGE:AU', items)).toHaveLength(4);
    chat.mockResolvedValue({ ok: true, reply: { content: [{ type: 'text', text: 'sorry' }] } });
    expect(await svc().judge('MASSAGE:AU', items)).toHaveLength(4);
  });
  it('trusts a real answer even when it keeps little — a short true list beats a long wrong one', async () => {
    chat.mockResolvedValue({ ok: true, reply: { content: [{ type: 'text', text: '{"keep":[2, 99, -1]}' }] } });
    expect((await svc().judge('MASSAGE:AU', items)).map((i) => i.title)).toEqual(['Hot stone massage']);
  });
  it('reads every item, in batches of 60', async () => {
    const many = Array.from({ length: 130 }, (_, i) => item(`Deep tissue massage ${i}`, i));
    chat.mockImplementation(async () => ({ ok: true, reply: { content: [{ type: 'text', text: '{"keep":[0]}' }] } }));
    const out = await svc().judge('MASSAGE:AU', many);
    expect(chat).toHaveBeenCalledTimes(3);
    expect(out.map((i) => i.id)).toEqual(['0', '60', '120']);
  });
  it('a business with its own profile is judged as that business', async () => {
    chat.mockResolvedValue({ ok: true, reply: { content: [{ type: 'text', text: '{"keep":[3]}' }] } });
    expect((await svc().judge('CUSTOM-abc:US', items)).map((i) => i.title)).toEqual(['Head spa ASMR']);
    expect(String(chat.mock.calls[0][0].messages[0].content)).toMatch(/head spa/);
    expect(prisma.setting.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { tenantId: 'abc', key: expect.any(String) } }));
  });
  it('an unknown trade with no profile is left to the word filter', async () => {
    expect(await svc().judge('SERVICE:US', items)).toHaveLength(4);
    expect(chat).not.toHaveBeenCalled();
  });
});
