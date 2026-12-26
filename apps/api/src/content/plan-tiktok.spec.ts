import { UserRole } from '@prisma/client';
import { planPublish } from './social-publish';
import { PlanDraftService } from './plan-draft.service';

/**
 * rt682 — TikTok on a plan post. TikTok's Content Sharing Guidelines: the person posting picks the privacy level from
 * the account's own options, no default. So the machine never adds TikTok by itself; the staff's pick at approval does.
 */
const video = [{ url: 'https://cdn.example.com/reel.mp4', kind: 'video' as const }];
const target = { connected: true, needsReconnect: false, displayName: 'Lumio Salon', username: 'lumiosalon', avatarUrl: null,
  creator: { privacyOptions: ['PUBLIC_TO_EVERYONE', 'SELF_ONLY'], maxDurationSec: 600, commentDisabled: false, duetDisabled: false, stitchDisabled: false, checkedAt: new Date().toISOString() } } as never;
const chosen = (o: Record<string, unknown> = {}) => ({ privacy: 'PUBLIC_TO_EVERYONE', allowComment: true, allowDuet: false, allowStitch: false, disclose: false, yourBrand: false, brandedContent: false, aigc: false, policyAck: [], confirmed: true, confirmedFor: video[0].url, ...o }) as never;
const fbText = 'Chrome is back, and it glows.\n\nFour chairs are open this afternoon.\n\n─────────────\n📞 (512) 555-0142\n🔗 https://lumiosalon.example/book';

describe('rt682 TikTok is judged on the caption it will receive', () => {
  it('the Facebook text (phone and link in its footer) is refused; the TikTok caption of the same post is taken', () => {
    expect(planPublish({ channels: ['tiktok'], message: fbText, media: video, tiktok: chosen() }, null, null, target).ready).toBe(false);
    expect(planPublish({ channels: ['tiktok'], message: fbText, media: video, tiktok: chosen(), tiktokText: 'Chrome is back, and it glows. Four chairs are open this afternoon.' }, null, null, target).ready).toBe(true);
  });
  it('never without a privacy level the person chose, nor one the account does not allow, nor an unconfirmed video', () => {
    const say = 'Chrome is back, and it glows.';
    expect(planPublish({ channels: ['tiktok'], message: say, media: video, tiktok: null, tiktokText: say }, null, null, target).problems.join(' ')).toMatch(/quyền riêng tư/);
    expect(planPublish({ channels: ['tiktok'], message: say, media: video, tiktok: chosen({ privacy: 'FOLLOWER_OF_CREATOR' }), tiktokText: say }, null, null, target).ready).toBe(false);
    expect(planPublish({ channels: ['tiktok'], message: say, media: video, tiktok: chosen({ confirmed: false }), tiktokText: say }, null, null, target).ready).toBe(false);
    expect(planPublish({ channels: ['tiktok'], message: say, media: [{ url: 'https://cdn.example.com/a.jpg', kind: 'image' }], tiktok: chosen(), tiktokText: say }, null, null, target).ready).toBe(false);
  });
});

describe('rt682 PlanDraftService: the staff choose TikTok at approval', () => {
  const day = '2099-06-11';
  const make = (refusal: string | null = null) => {
    const asked: string[] = [];
    const publisher = {
      save: jest.fn(async () => ({ id: 'p1' })), requestReview: jest.fn(async () => null),
      kitForTenant: async () => ({ kit: { starter: '' }, shop: null }),
      autoChannels: jest.fn(async (t: string, _d: unknown, base: string[]) => { asked.push(t); return { channels: base, skipped: [] }; }),
      tiktokCheck: jest.fn(async (t: string) => { asked.push(t); return refusal; }),
      tiktokFacts: jest.fn(async (t: string) => { asked.push(t); return { target, creator: (target as { creator: unknown }).creator }; }),
    };
    const prisma = {
      setting: { findFirst: jest.fn(async () => null) },
      scheduledPost: { findFirst: jest.fn(async () => ({ id: 'p1', status: 'draft', channels: ['facebook'], media: video, message: 'Chrome is back.', designState: 'done' })), updateMany: jest.fn(async () => null) },
      tenant: { findUnique: jest.fn(async () => ({ name: 'Lumio Salon', timezone: 'America/Chicago', market: 'US' })) },
    };
    const svc = new PlanDraftService(prisma as never, publisher as never);
    const x = svc as unknown as Record<string, unknown>;
    x.sheetOf = async () => ({ [day]: { day, topic: 'New shades', detail: '', postId: 'p1', air: [] } });
    x.viewOf = async () => ({});
    return { svc, publisher, asked };
  };
  const support = { userId: 'u2', tenantId: 'tA', role: UserRole.SALON_ADMIN, supportSession: true, email: 's@lumio' } as never;
  const body = (tiktok: unknown) => ({ action: 'send', message: 'Chrome is back, and it glows.', media: video, time: '18:30', tiktok });

  it('a choice with a privacy level puts the post on TikTok, confirmed for THIS video', async () => {
    const { svc, publisher, asked } = make();
    await svc.finish(support, day, body({ privacy: 'PUBLIC_TO_EVERYONE', allowComment: true, confirmed: true }));
    const saved = (publisher.save.mock.calls[0] as unknown[])[1] as { channels: string[]; tiktok: { privacy: string; confirmedFor: string } };
    expect(saved.channels).toEqual(['facebook', 'tiktok']);
    expect(saved.tiktok).toMatchObject({ privacy: 'PUBLIC_TO_EVERYONE', confirmedFor: video[0].url });
    expect(new Set(asked)).toEqual(new Set(['tA']));   // only the caller's shop was read
  });
  it('no privacy level → nothing is saved: the machine does not pick one for them', async () => {
    const { svc, publisher } = make();
    await expect(svc.finish(support, day, body({ allowComment: true, confirmed: true }))).rejects.toThrow(/chưa chọn quyền riêng tư/);
    expect(publisher.save).not.toHaveBeenCalled();
  });
  it('TikTok would refuse it → the person approving is told, and nothing is scheduled', async () => {
    const { svc, publisher } = make('Bài có giá/ưu đãi nhưng chưa bật nhãn quảng bá.');
    await expect(svc.finish(support, day, body({ privacy: 'SELF_ONLY', confirmed: true }))).rejects.toThrow(/TikTok: Bài có giá/);
    expect(publisher.save).not.toHaveBeenCalled();
  });
  it('left alone, a post is not put on TikTok', async () => {
    const { svc, publisher } = make();
    await svc.finish(support, day, { action: 'send', message: 'Chrome is back, and it glows.', media: video, time: '18:30' });
    const saved = (publisher.save.mock.calls[0] as unknown[])[1] as { channels: string[]; tiktok?: unknown };
    expect(saved.channels).toEqual(['facebook']);
    expect(saved.tiktok).toBeUndefined();
  });
});
