import { SocialPublishService } from './social-publish.service';

/**
 * rt680 — a post the machine makes is scheduled on every channel the shop has connected. Run on the real method with
 * the four connection readers stubbed per tenant, so the rule is tested and no network is touched.
 */
type Conn = { fb?: boolean; ig?: boolean; google?: boolean; tiktok?: boolean; gate?: string | null };
function svc(by: Record<string, Conn>) {
  const asked: string[] = [];
  const of = (t: string) => { asked.push(t); return by[t] ?? {}; };
  const fake = {
    log: { warn: () => undefined },
    pageFor: async (t: string) => (of(t).fb ? { token: 'x', page: { pageId: `page-${t}`, igId: of(t).ig ? `ig-${t}` : null, igUsername: null, pageName: 'P', enabled: true } } : null),
    googleFor: async (t: string) => (of(t).google ? { parent: `accounts/1/locations/${t}`, name: 'G' } : null),
    tiktokFor: async (t: string) => (of(t).tiktok ? { connected: true, needsReconnect: false, displayName: 'T', username: 't', avatarUrl: null, creator: null } : null),
    igdFor: async () => null,
    googleGate: async (t: string) => of(t).gate ?? null,
  };
  const run = (tenantId: string, media: { url: string; kind: 'image' | 'video' }[], base: string[], strict = false) =>
    (SocialPublishService.prototype.autoChannels as (...a: unknown[]) => Promise<{ channels: string[]; skipped: { channel: string; why: string }[] }>)
      .call(fake, tenantId, { message: 'Fresh year, fresh feet. Our pedicure room is ready. Book online today.', media }, base, strict);
  return { run, asked };
}
const photo = [{ url: 'https://cdn.example.com/a.jpg', kind: 'image' as const }];
const clip = [{ url: 'https://cdn.example.com/a.mp4', kind: 'video' as const }];

describe('rt680 automatic posts go to every connected channel', () => {
  it('adds the connected channels the plan row did not name', async () => {
    const { run } = svc({ a: { fb: true, ig: true, google: true } });
    expect((await run('a', photo, ['facebook'])).channels).toEqual(['facebook', 'instagram', 'google']);
  });
  it('adds nothing the shop has not connected, and keeps what the post already had', async () => {
    const { run } = svc({ a: { fb: true } });
    expect((await run('a', photo, ['facebook', 'instagram'])).channels).toEqual(['facebook', 'instagram']);
  });
  it('reads one tenant\'s connections only: two shops get their own channels', async () => {
    const { run, asked } = svc({ a: { fb: true, google: true }, b: { fb: true, ig: true } });
    expect((await run('a', photo, ['facebook'])).channels).toEqual(['facebook', 'google']);
    expect(asked.every((t) => t === 'a')).toBe(true);
    expect((await run('b', photo, ['facebook'])).channels).toEqual(['facebook', 'instagram']);
  });
  it('when the post is locked on the calendar, a channel that would refuse it is left out with the reason', async () => {
    const { run } = svc({ a: { fb: true, ig: true, google: true, gate: 'Ảnh nhỏ hơn mức Google nhận.' } });
    const r = await run('a', photo, ['facebook'], true);
    expect(r.channels).toEqual(['facebook', 'instagram']);
    expect(r.skipped).toEqual([{ channel: 'google', why: 'Ảnh nhỏ hơn mức Google nhận.' }]);
  });
  it('TikTok is never added by the machine: the person publishing chooses each video\'s privacy', async () => {
    const { run } = svc({ a: { fb: true, tiktok: true } });
    const r = await run('a', clip, ['facebook'], true);
    expect(r.channels).not.toContain('tiktok');
    expect(r.skipped.map((x) => x.channel)).toEqual(['tiktok']);
    expect((await run('a', photo, ['facebook'])).skipped).toEqual([]);   // a photo post has nothing for TikTok
  });
});
