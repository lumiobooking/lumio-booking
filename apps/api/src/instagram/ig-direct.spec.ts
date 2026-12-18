import { alreadyLive, captionKey, cleanIgDirect, duplicateOf, igAuthorizeUrl, igTakenBy, needsRefresh, publicIg } from './ig-direct';

describe('rt500 — Instagram without a Facebook Page', () => {
  it('asks Instagram itself for publishing rights', () => {
    const u = igAuthorizeUrl({ appId: 'a1', redirectUri: 'https://api.x/api/instagram-direct/callback', state: 's' });
    expect(u).toContain('https://www.instagram.com/oauth/authorize?');
    expect(u).toContain('instagram_business_content_publish');
    expect(u).toContain('enable_fb_login=0');
  });

  it('never shows the token, and says when the Page already carries the account', () => {
    const s = cleanIgDirect({ igUserId: '17', username: 'lumio', accountType: 'BUSINESS', tokenEnc: 'x', connectedAt: '2026-12-18T00:00:00Z' })!;
    const p = publicIg(s, { igId: '17', igUsername: 'lumio' });
    expect(JSON.stringify(p)).not.toContain('"x"');
    expect(p).toMatchObject({ connected: true, viaPage: true, samePage: true });
    expect(cleanIgDirect({ igUserId: '1' })).toBeNull();
  });

  it('refreshes the 60-day token in time', () => {
    const now = new Date('2026-12-18T00:00:00Z');
    expect(needsRefresh({ igUserId: '1', username: '', accountType: '', tokenEnc: 't', expiresAt: '2026-12-25T00:00:00Z', connectedAt: '2026-10-20T00:00:00Z' }, now)).toBe(true);
    expect(needsRefresh({ igUserId: '1', username: '', accountType: '', tokenEnc: 't', expiresAt: '2027-02-10T00:00:00Z', connectedAt: '2026-12-12T00:00:00Z' }, now)).toBe(false);
  });

  it('one Instagram, one salon — branches of one owner may share', () => {
    expect(igTakenBy('17', { tenantId: 'a', groupId: null }, [{ tenantId: 'b', groupId: null }])).toBe('b');
    expect(igTakenBy('17', { tenantId: 'a', groupId: 'g' }, [{ tenantId: 'b', groupId: 'g' }])).toBeNull();
    expect(igTakenBy('17', { tenantId: 'a', groupId: null }, [])).toBeNull();
  });

  it('recognises a post that already went live, so a retry does not post it twice', () => {
    const since = new Date('2026-12-18T09:00:00Z');
    const recent = [{ id: 'm1', caption: 'Mint green nails for the holidays  #nails #xmas', timestamp: '2026-12-18T09:00:30Z', permalink: 'https://instagram.com/p/x' }];
    expect(alreadyLive(recent, 'Mint green nails for the holidays #nail', since)?.id).toBe('m1');
    expect(alreadyLive(recent, 'Something else', since)).toBeNull();
    expect(alreadyLive([{ ...recent[0], timestamp: '2026-12-10T00:00:00Z' }], recent[0].caption, since)).toBeNull();
    expect(captionKey('A  b https://x.y/z #t')).toBe('a b');
  });

  it('flags the same post twice on the same network within a week', () => {
    const base = { message: 'Three looks for the holidays, book now at our salon', firstMedia: 'https://m/1.jpg', channels: ['instagram'], status: 'scheduled', when: new Date('2026-12-19') };
    const a = { id: 'a', ...base, status: 'posted', when: new Date('2026-12-17') };
    expect(duplicateOf({ id: 'b', ...base }, [a])?.id).toBe('a');
    expect(duplicateOf({ id: 'b', ...base, message: 'Other text entirely, still long', firstMedia: 'https://m/2.jpg' }, [a])).toBeNull();
    expect(duplicateOf({ id: 'b', ...base, channels: ['tiktok'] }, [a])).toBeNull();
    expect(duplicateOf({ id: 'b', ...base, when: new Date('2027-01-10') }, [a])).toBeNull();
    expect(duplicateOf({ id: 'b', ...base }, [{ ...a, status: 'cancelled' }])).toBeNull();
  });
});

import { planPublish } from '../content/social-publish';
describe('rt500 — the planner picks one Instagram path, never two', () => {
  const draft = { channels: ['instagram' as const], message: 'Holiday nails', media: [{ url: 'https://m.example/1.jpg', kind: 'image' as const }] };
  it('no Page Instagram → the Instagram Login target', () => {
    const p = planPublish(draft, null, null, null, { igId: '17', username: 'lumio' });
    expect(p.ready).toBe(true);
    expect(p.plans[0].targetId).toBe('igd:17');
  });
  it('the Page carries an Instagram → the Page path, the direct one stays idle', () => {
    const page = { pageId: 'p1', igId: '99', igUsername: 'shop', pageName: 'Shop', enabled: true };
    expect(planPublish(draft, page, null, null, { igId: '17', username: 'lumio' }).plans[0].targetId).toBe('99');
  });
  it('neither → a sentence that names both ways in', () => {
    const p = planPublish(draft, null);
    expect(p.ready).toBe(false);
    expect(p.problems[0]).toContain('không cần Facebook');
  });
});
