import 'reflect-metadata';

const chat = jest.fn();
jest.mock('../../common/llm', () => ({ chat: (...a: unknown[]) => chat(...a) }));

import { TrendFeedService } from './trend-feed.service';
import type { TrendItem } from './trend-feed';

const item = (title: string, i: number): TrendItem => ({ id: String(i), source: 'youtube', title, url: 'u', thumbUrl: null, count: 1, perDay: 1, growthPct: null, breakout: false, publishedAt: null, durationSec: null, via: null });
const svc = () => new TrendFeedService({} as never, {} as never);
const items = ['Deep tissue massage', 'Massage school exam tips', 'Hot stone massage', 'Head spa ASMR'].map(item);

describe('rt393 the morning judge', () => {
  beforeEach(() => chat.mockReset());
  it('keeps what the model keeps, telling it the trade', async () => {
    chat.mockResolvedValue({ ok: true, reply: { content: [{ type: 'text', text: '{"keep":[0,2,3]}' }] } });
    const out = await svc().judge('MASSAGE:AU', items);
    expect(out.map((i) => i.title)).toEqual(['Deep tissue massage', 'Hot stone massage', 'Head spa ASMR']);
    expect(String(chat.mock.calls[0][0].messages[0].content)).toMatch(/massage/i);
  });
  it('fails open: no model, a bad answer, or a near-empty keep leaves the word filter\'s list', async () => {
    chat.mockResolvedValue({ ok: false, kind: 'overloaded' });
    expect(await svc().judge('MASSAGE:AU', items)).toHaveLength(4);
    chat.mockResolvedValue({ ok: true, reply: { content: [{ type: 'text', text: 'sorry' }] } });
    expect(await svc().judge('MASSAGE:AU', items)).toHaveLength(4);
    chat.mockResolvedValue({ ok: true, reply: { content: [{ type: 'text', text: '{"keep":[1]}' }] } });
    expect(await svc().judge('MASSAGE:AU', items)).toHaveLength(4);
  });
  it('does not second-guess a business with its own trade profile', async () => {
    expect(await svc().judge('CUSTOM-abc:US', items)).toHaveLength(4);
    expect(chat).not.toHaveBeenCalled();
  });
});
