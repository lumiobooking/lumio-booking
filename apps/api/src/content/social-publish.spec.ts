import {
  planPublish, dueNow, usableMediaUrl, sharePageProblem, guessKind, shapeOf, crowding, igGrid, explainMetaError, metaErrorText,
  releasesHold, gbpLanguage, priorSuccesses, stillDue, retryable, whyWaiting, SWEEP_STALE_MS,
  IG_CAPTION_MAX, IG_HASHTAG_MAX, IG_CAROUSEL_MAX, POST_MEDIA_MAX, instagramMedia, GBP_SUMMARY_MAX, MAX_ATTEMPTS, LATE_GRACE_MS, CROWDING_MS,
  type ConnectedPage, type PostDraft, type QueuedPost, type MediaItem, type Channel, type GoogleLocation,
} from './social-publish';

const PAGE: ConnectedPage = {
  pageId: '1010', igId: '2020', igUsername: 'luxnails', pageName: 'Lux Nail Spa', enabled: true,
};
const GBP: GoogleLocation = { parent: 'accounts/1/locations/2', title: 'Lux Nail Spa' };
const img = (n = 1): MediaItem => ({ url: `https://cdn.lumio.app/p/${n}.jpg`, kind: 'image' });
const vid = (n = 1): MediaItem => ({ url: `https://cdn.lumio.app/p/${n}.mp4`, kind: 'video' });
const many = (n: number) => Array.from({ length: n }, (_, i) => img(i));

const draft = (o: Partial<PostDraft> = {}): PostDraft => ({
  channels: ['facebook', 'instagram'], message: 'Còn giờ trống thứ Ba sáng', media: [img()], ...o,
});

describe('what the post IS, read off its media rather than stored twice', () => {
  it.each([
    [[], 'text'],
    [[img()], 'image'],
    [[vid()], 'video'],
    [[img(1), img(2)], 'carousel'],
    [[img(1), vid(2)], 'carousel'],
  ])('%#: %j is a %s', (media, shape) => {
    // Storing the shape as its own column means a post can claim to be a
    // carousel while holding one photo. Deriving it makes that unrepresentable.
    expect(shapeOf(media as MediaItem[])).toBe(shape);
  });

  it('guesses image or video from a link, as a starting point only', () => {
    expect(guessKind('https://cdn/x.MP4')).toBe('video');
    expect(guessKind('https://cdn/x.mov?sig=abc')).toBe('video');
    expect(guessKind('https://cdn/x.jpg')).toBe('image');
    // A signed CDN path with no extension tells us nothing — the salon's own
    // choice in the picker is what publishing uses, not this.
    expect(guessKind('https://cdn/a1b2c3')).toBe('image');
  });
});

describe('a post goes everywhere it was promised, or it waits', () => {
  it('publishes to both when both can take it', () => {
    const p = planPublish(draft(), PAGE);
    expect(p.ready).toBe(true);
    expect(p.plans.find((x) => x.channel === 'facebook')!.targetId).toBe('1010');
    expect(p.plans.find((x) => x.channel === 'instagram')!.targetId).toBe('2020');
  });

  it('refuses the whole post when one of the two channels cannot take it', () => {
    // Publishing to Facebook alone and calling it a success would tell the salon
    // their Instagram is being kept alive when it is not. Half-delivery that
    // reports success is worse than a refusal somebody can act on.
    const p = planPublish(draft({ media: [] }), PAGE);
    expect(p.ready).toBe(false);
    expect(p.plans.find((x) => x.channel === 'facebook')!.ok).toBe(true);
    expect(p.plans.find((x) => x.channel === 'instagram')!.ok).toBe(false);
  });

  it('lets a Facebook-only post through with no media at all', () => {
    expect(planPublish(draft({ channels: ['facebook'], media: [] }), PAGE).ready).toBe(true);
  });

  it('is not ready when no channel was chosen at all', () => {
    expect(planPublish(draft({ channels: [] }), PAGE).ready).toBe(false);
  });
});

describe('video and carousel', () => {
  it('takes a single video to both channels', () => {
    const p = planPublish(draft({ media: [vid()] }), PAGE);
    expect(p.shape).toBe('video');
    expect(p.ready).toBe(true);
  });

  it('rt276: up to 30 items; Instagram gets the first 10; a 31st is refused', () => {
    expect(planPublish(draft({ media: many(IG_CAROUSEL_MAX) }), PAGE).ready).toBe(true);
    expect(planPublish(draft({ media: many(25) }), PAGE).ready).toBe(true);
    expect(instagramMedia(many(25))).toHaveLength(IG_CAROUSEL_MAX);
    expect(instagramMedia(many(25))[0]).toEqual(many(25)[0]);
    const over = planPublish(draft({ media: many(POST_MEDIA_MAX + 1) }), PAGE);
    expect(over.problems.join(' ')).toMatch(/tối đa 30/);
  });

  it('refuses to mix a video with photos in one Facebook post', () => {
    // The Graph API has no single call that does it, and quietly dropping the
    // video would publish something the salon never wrote.
    const p = planPublish(draft({ channels: ['facebook'], media: [img(1), vid(2)] }), PAGE);
    expect(p.problems.join(' ')).toMatch(/không đăng chung video với ảnh/);
  });

  it('allows that same mix on Instagram, where a carousel does hold both', () => {
    expect(planPublish(draft({ channels: ['instagram'], media: [img(1), vid(2)] }), PAGE).ready).toBe(true);
  });

  it('takes several photos on Facebook', () => {
    expect(planPublish(draft({ channels: ['facebook'], media: many(4) }), PAGE).ready).toBe(true);
  });
});

describe('Instagram’s rules are checked while the writer is still looking at the post', () => {
  it('says plainly that Instagram cannot post text alone', () => {
    const p = planPublish(draft({ channels: ['instagram'], media: [] }), PAGE);
    expect(p.problems[0]).toMatch(/bắt buộc phải có ảnh hoặc video/);
  });

  it('refuses a caption past the platform ceiling', () => {
    expect(planPublish(draft({ message: 'a'.repeat(IG_CAPTION_MAX + 1) }), PAGE).problems.join(' '))
      .toContain(String(IG_CAPTION_MAX));
  });

  it('accepts a caption exactly at the ceiling', () => {
    expect(planPublish(draft({ message: 'a'.repeat(IG_CAPTION_MAX) }), PAGE).ready).toBe(true);
  });

  it('counts hashtags and refuses past thirty', () => {
    const tags = Array.from({ length: IG_HASHTAG_MAX + 1 }, (_, i) => `#nail${i}`).join(' ');
    expect(planPublish(draft({ message: `Đẹp quá ${tags}` }), PAGE).problems.join(' ')).toMatch(/31 hashtag/);
  });

  it('counts Vietnamese hashtags too', () => {
    const tags = Array.from({ length: 31 }, (_, i) => `#móngđẹp${i}`).join(' ');
    expect(planPublish(draft({ message: tags }), PAGE).ready).toBe(false);
  });

  it('does not mistake a colour code or a lone # for a hashtag', () => {
    expect(planPublish(draft({ message: 'Màu #  và # — mã #ff0088' }), PAGE).ready).toBe(true);
  });

  it('explains what to fix when the Page has no Instagram linked', () => {
    expect(planPublish(draft({ channels: ['instagram'] }), { ...PAGE, igId: null }).problems[0]).toMatch(/liên kết tài khoản Instagram/);
  });
});

describe('the media has to be something Meta’s own servers can fetch', () => {
  it('accepts a public https url', () => {
    expect(usableMediaUrl('https://cdn.lumio.app/a.jpg')).toBe(true);
  });

  it.each([
    ['http://cdn.lumio.app/a.jpg', 'plain http'],
    ['https://localhost:3000/a.jpg', 'localhost'],
    ['https://127.0.0.1/a.mp4', 'loopback ip'],
    ['https://mac-studio.local/a.jpg', 'an mDNS name'],
    ['', 'nothing at all'],
  ])('rejects %s (%s)', (url) => {
    expect(usableMediaUrl(url)).toBe(false);
  });

  it('refuses the post when any ONE item in a carousel is unreachable', () => {
    // Nine good photos and one localhost link is still a post that dies in the
    // middle of publishing, with some containers already created.
    const media = [...many(9), { url: 'http://localhost/x.jpg', kind: 'image' as const }];
    expect(planPublish(draft({ media }), PAGE).ready).toBe(false);
  });
});

describe('a post with no connected Page tells the salon where to go', () => {
  it('names the screen instead of saying "not configured"', () => {
    expect(planPublish(draft(), null).problems[0]).toMatch(/Cài đặt → Messenger/);
  });

  it('refuses when the salon has switched the page off', () => {
    expect(planPublish(draft(), { ...PAGE, enabled: false }).ready).toBe(false);
  });

  it('refuses a post that is empty in every sense', () => {
    expect(planPublish(draft({ message: '   ', media: [] }), PAGE).problems[0]).toBe('Bài chưa có nội dung.');
  });
});

// ---------------------------------------------------------------------------

const q = (o: Partial<QueuedPost> = {}): QueuedPost =>
  ({ id: 'p1', status: 'scheduled', scheduledAt: new Date('2026-09-01T14:00:00Z'), attempts: 0, ...o });
const NOW = new Date('2026-09-01T14:00:00Z');

describe('Google Business Profile is a third place, with Google’s own rules', () => {
  it('posts to Google alongside Facebook when a location is connected', () => {
    const p = planPublish(draft({ channels: ['facebook', 'google'] }), PAGE, GBP);
    expect(p.ready).toBe(true);
    expect(p.plans.find((x) => x.channel === 'google')!.targetId).toBe('accounts/1/locations/2');
  });

  it('needs no Facebook Page at all for a Google-only post', () => {
    // A restaurant on Maps with no Page is a real customer.
    expect(planPublish(draft({ channels: ['google'] }), null, GBP).ready).toBe(true);
  });

  it('sends the salon to the Google reviews screen when nothing is connected', () => {
    const p = planPublish(draft({ channels: ['google'] }), PAGE, null);
    expect(p.ready).toBe(false);
    expect(p.problems[0]).toMatch(/đánh giá Google/);
  });

  it('accepts a video for Google — it goes to the profile\'s Photos & videos, the text goes out as the post', () => {
    const p = planPublish(draft({ channels: ['google'], media: [vid()] }), PAGE, GBP);
    expect(p.ready).toBe(true);
  });

  it('refuses a caption past 1,500 characters and a photo with no words', () => {
    expect(planPublish(draft({ channels: ['google'], message: 'x'.repeat(GBP_SUMMARY_MAX + 1) }), PAGE, GBP).ready).toBe(false);
    expect(planPublish(draft({ channels: ['google'], message: 'x'.repeat(GBP_SUMMARY_MAX) }), PAGE, GBP).ready).toBe(true);
    expect(planPublish(draft({ channels: ['google'], message: '' }), PAGE, GBP).problems[0]).toMatch(/phải có chữ/);
  });

  it('lets a text-only post through — Google does not need a picture', () => {
    expect(planPublish(draft({ channels: ['google'], media: [] }), null, GBP).ready).toBe(true);
  });

  it('holds the whole post when Google cannot take it but Facebook can', () => {
    // A video with no words: Facebook posts it, Google needs text.
    const p = planPublish(draft({ channels: ['facebook', 'google'], message: '', media: [vid()] }), PAGE, GBP);
    expect(p.ready).toBe(false);
    expect(p.plans.find((x) => x.channel === 'facebook')!.ok).toBe(true);
  });

  it('files a Vietnamese caption as vi and everything else as en', () => {
    expect(gbpLanguage('Còn giờ trống thứ Ba')).toBe('vi');
    expect(gbpLanguage('Tuesday morning slots open')).toBe('en');
  });

  it('old callers that never heard of Google still work unchanged', () => {
    expect(planPublish(draft(), PAGE).ready).toBe(true);
  });
});

describe('TikTok is a fourth place, with its own rulebook', () => {
  const TT = { connected: true, needsReconnect: false, displayName: 'Lux', username: 'lux', avatarUrl: null, creator: { privacyOptions: ['PUBLIC_TO_EVERYONE', 'SELF_ONLY'] as ('PUBLIC_TO_EVERYONE' | 'SELF_ONLY')[], maxDurationSec: 600, commentDisabled: false, duetDisabled: false, stitchDisabled: false, checkedAt: '2026-09-10T00:00:00Z' } };
  // rt269: the video checklist confirmed for the clip the post carries.
  const opts = { privacy: 'PUBLIC_TO_EVERYONE' as const, allowComment: true, allowDuet: true, allowStitch: true, disclose: false, yourBrand: false, brandedContent: false, aigc: false, policyAck: [] as string[], confirmed: true, confirmedFor: vid().url };

  it('posts a video to TikTok alongside Facebook', () => {
    const p = planPublish(draft({ channels: ['facebook', 'tiktok'], media: [vid()], tiktok: opts }), PAGE, null, TT);
    expect(p.ready).toBe(true);
  });

  it('needs no Facebook Page for a TikTok-only post', () => {
    expect(planPublish(draft({ channels: ['tiktok'], media: [vid()], tiktok: opts }), null, null, TT).ready).toBe(true);
  });

  it('refuses a photo post, a post with no privacy choice, and a disconnected account', () => {
    expect(planPublish(draft({ channels: ['tiktok'], media: [img()], tiktok: opts }), PAGE, null, TT).problems[0]).toMatch(/cần một video/);
    expect(planPublish(draft({ channels: ['tiktok'], media: [vid()] }), PAGE, null, TT).problems[0]).toMatch(/quyền riêng tư/);
    expect(planPublish(draft({ channels: ['tiktok'], media: [vid()], tiktok: opts }), PAGE, null, null).problems[0]).toMatch(/Kết nối TikTok/);
  });

  it('holds the whole post when TikTok cannot take it but Facebook can', () => {
    const p = planPublish(draft({ channels: ['facebook', 'tiktok'], media: [img()], tiktok: opts }), PAGE, null, TT);
    expect(p.ready).toBe(false);
    expect(p.plans.find((x) => x.channel === 'facebook')!.ok).toBe(true);
  });
});

describe('rt709 — a channel the shop has not connected is left out, and never stops the others', () => {
  const TT = { connected: true, needsReconnect: false, displayName: 'Lux', username: 'lux', avatarUrl: null, creator: null };
  const names = (p: ReturnType<typeof planPublish>) => [p.plans.map((x) => x.channel), p.skipped.map((x) => x.channel)];
  it('Facebook, Instagram and TikTok asked for, TikTok not connected: the two go out, TikTok is named', () => {
    const p = planPublish(draft({ channels: ['facebook', 'instagram', 'tiktok'], media: [vid()] }), PAGE);
    expect(p.ready).toBe(true); expect(p.problems).toEqual([]); expect(names(p)).toEqual([['facebook', 'instagram'], ['tiktok']]); expect(p.skipped[0].reason).toBe('chưa kết nối TikTok');
  });
  it('any one of the four missing leaves the rest', () => {
    const all = { channels: ['facebook', 'instagram', 'google', 'tiktok'] as never, media: [vid()], tiktok: { privacy: 'SELF_ONLY' as const, allowComment: false, allowDuet: false, allowStitch: false, disclose: false, yourBrand: false, brandedContent: false, aigc: false, policyAck: [] as string[], confirmed: true, confirmedFor: vid().url } };
    expect(names(planPublish(draft(all), PAGE, null, TT))).toEqual([['facebook', 'instagram', 'tiktok'], ['google']]);
    expect(names(planPublish(draft(all), { ...PAGE, igId: null }, GBP, TT))).toEqual([['facebook', 'google', 'tiktok'], ['instagram']]);
    expect(names(planPublish(draft(all), null, GBP, TT))).toEqual([['google', 'tiktok'], ['facebook', 'instagram']]);
    expect(names(planPublish(draft(all), null, GBP, TT, { igId: '9', username: 'x' }))).toEqual([['instagram', 'google', 'tiktok'], ['facebook']]);
    expect(names(planPublish(draft(all), PAGE, GBP, { ...TT, needsReconnect: true }))).toEqual([['facebook', 'instagram', 'google'], ['tiktok']]);
  });
  it('nothing connected at all: there is nowhere to post, and it is said', () => {
    const p = planPublish(draft({ channels: ['facebook', 'tiktok'], media: [vid()] }), null); expect(p.ready).toBe(false); expect(p.skipped).toEqual([]); expect(p.problems.length).toBe(2);
  });
  it('what a CONNECTED channel refuses still holds the post', () => {
    const p = planPublish(draft({ channels: ['facebook', 'tiktok'], media: [img()] }), PAGE, null, TT); expect(p.ready).toBe(false); expect(p.skipped).toEqual([]);
  });
  it('a TikTok nobody chose a privacy level for: asked for while somebody is there, left out when the clock sends it', () => {
    const d = { channels: ['facebook', 'tiktok'] as never, media: [vid()] };
    expect(planPublish(draft(d), PAGE, null, TT).problems[0]).toMatch(/quyền riêng tư/);
    const p = planPublish(draft({ ...d, unattended: true }), PAGE, null, TT); expect(p.ready).toBe(true); expect(names(p)).toEqual([['facebook'], ['tiktok']]);
  });
});

describe('the scheduler sends what is due and nothing else', () => {
  it('sends a post whose moment has arrived', () => {
    expect(dueNow([q()], NOW).send).toHaveLength(1);
  });

  it('leaves a post scheduled for later alone', () => {
    expect(dueNow([q({ scheduledAt: new Date('2026-09-01T14:00:01Z') })], NOW).send).toHaveLength(0);
  });

  it('ignores drafts, cancelled posts and ones already sent', () => {
    const rows = ['draft', 'cancelled', 'posted', 'publishing', 'failed'].map((status, i) => q({ id: `p${i}`, status }));
    expect(dueNow(rows, NOW).send).toHaveLength(0);
  });

  it('stops retrying a post that has already failed three times', () => {
    expect(dueNow([q({ attempts: MAX_ATTEMPTS })], NOW).send).toHaveLength(0);
  });

  it('waits on a held post — an open client comment outranks the clock', () => {
    const r = dueNow([q({ heldAt: new Date('2026-09-01T13:50:00Z') })], NOW);
    expect(r.send).toHaveLength(0);
    expect(r.expired).toHaveLength(0);
  });

  // Unfinished work does not publish itself. statusFor already keeps a row in
  // 'draft' while it is being written or designed, so in normal life the stage
  // and the status agree — this is the second lock, for the day they do not.
  it('will not send a post still being written or designed, whatever the status says', () => {
    expect(dueNow([q({ stage: 'writing' })], NOW).send).toHaveLength(0);
    expect(dueNow([q({ stage: 'design' })], NOW).send).toHaveLength(0);
    expect(dueNow([q({ stage: 'ready' })], NOW).send).toHaveLength(1);
  });

  it('still sends a row from before the workflow existed — no stage means it was ready', () => {
    expect(dueNow([q({ stage: null })], NOW).send).toHaveLength(1);
    expect(dueNow([q()], NOW).send).toHaveLength(1);
  });

  describe('what closes a client request, and what only acknowledges it', () => {
    it('a reply does not release the hold — answering is not fixing', () => {
      // The one that matters. If this ever flips back to true, a post goes out
      // with the client's correction still unmade and a green tick beside it.
      expect(releasesHold('team-reply')).toBe(false);
    });

    it('a second client comment leaves it held', () => {
      expect(releasesHold('client-comment')).toBe(false);
    });

    it('releases only on an act that changed something', () => {
      expect(releasesHold('team-resolved')).toBe(true);
      expect(releasesHold('post-edited')).toBe(true);
      expect(releasesHold('client-approved')).toBe(true);
    });

    it('reopening a settled request holds the post again', () => {
      expect(releasesHold('team-reopened')).toBe(false);
    });

    it('a released post is back in the queue on the clock alone', () => {
      // The other half of the promise: red goes away and the post publishes
      // normally, with nothing else to press.
      const r = dueNow([q({ heldAt: null })], NOW);
      expect(r.send).toHaveLength(1);
    });
  });

  it('expires rather than publishes a post from two days ago', () => {
    // A server down for two days must not suddenly post Tuesday's offer on
    // Thursday — the offer is wrong and the salon looks asleep at the wheel.
    const late = dueNow([q({ scheduledAt: new Date(NOW.getTime() - 2 * 86_400_000) })], NOW);
    expect(late.send).toHaveLength(0);
    expect(late.expired).toHaveLength(1);
  });

  it('still sends this morning’s post after a short outage', () => {
    expect(dueNow([q({ scheduledAt: new Date(NOW.getTime() - (LATE_GRACE_MS - 1000)) })], NOW).send).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------

const at = (iso: string, id: string, channels: Channel[] = ['instagram']) =>
  ({ id, scheduledAt: new Date(iso), channels });

describe('planning a month ahead, the queue points out where it fights itself', () => {
  it('flags two posts on the same channel within three hours', () => {
    const w = crowding([at('2026-09-05T09:00:00Z', 'a'), at('2026-09-05T10:30:00Z', 'b')]);
    expect(w).toHaveLength(1);
    expect(w[0].id).toBe('b'); // the later one is the one you would move
    expect(w[0].minutesApart).toBe(90);
  });

  it('says nothing about posts a comfortable distance apart', () => {
    expect(crowding([at('2026-09-05T09:00:00Z', 'a'), at('2026-09-05T13:00:00Z', 'b')])).toHaveLength(0);
  });

  it('does not treat one post on Facebook and one on Instagram as crowding', () => {
    // Different audiences, different feeds. Warning here would train the salon
    // to ignore the warning.
    const w = crowding([
      at('2026-09-05T09:00:00Z', 'a', ['facebook']),
      at('2026-09-05T09:30:00Z', 'b', ['instagram']),
    ]);
    expect(w).toHaveLength(0);
  });

  it('flags a post that crowds on BOTH channels once per channel', () => {
    const w = crowding([
      at('2026-09-05T09:00:00Z', 'a', ['facebook', 'instagram']),
      at('2026-09-05T09:30:00Z', 'b', ['facebook', 'instagram']),
    ]);
    expect(w.map((x) => x.id)).toEqual(['b', 'b']);
  });

  it('is advice, not a refusal — a crowded post still publishes', () => {
    // A salon running a flash offer at 11 and a follow-up at 12 knows something
    // this code does not.
    const p = planPublish(draft(), PAGE);
    expect(p.ready).toBe(true);
    expect(CROWDING_MS).toBeGreaterThan(0);
  });
});

describe('the Instagram grid shows the profile as it will look', () => {
  const row = (id: string, iso: string, o: Partial<{ channels: Channel[]; media: MediaItem[]; status: string }> = {}) =>
    ({ id, scheduledAt: new Date(iso), channels: ['instagram'] as Channel[], media: [img()], status: 'scheduled', ...o });

  it('puts the newest first, the way a profile page does', () => {
    const g = igGrid([row('a', '2026-09-01T09:00:00Z'), row('c', '2026-09-03T09:00:00Z'), row('b', '2026-09-02T09:00:00Z')]);
    expect(g.map((x) => x.id)).toEqual(['c', 'b', 'a']);
  });

  it('leaves out Facebook-only posts', () => {
    // A grid that shows a post which will never appear on the profile is a grid
    // that lies about what the profile will look like.
    expect(igGrid([row('a', '2026-09-01T09:00:00Z', { channels: ['facebook'] })])).toHaveLength(0);
  });

  it('leaves out posts with no media, and cancelled or expired ones', () => {
    const rows = [
      row('a', '2026-09-01T09:00:00Z', { media: [] }),
      row('b', '2026-09-02T09:00:00Z', { status: 'cancelled' }),
      row('c', '2026-09-03T09:00:00Z', { status: 'expired' }),
      row('d', '2026-09-04T09:00:00Z'),
    ];
    expect(igGrid(rows).map((x) => x.id)).toEqual(['d']);
  });

  it('keeps posts that have already published — they are what is on the profile now', () => {
    expect(igGrid([row('a', '2026-08-01T09:00:00Z', { status: 'posted' })])).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------

describe('Meta’s error becomes the one thing the salon can do about it', () => {
  const REAL_200 = '(#200) If posting to a group, requires app being installed in the group, and either publish_to_groups permission with user token, or both pages_read_engagement and pages_manage_posts permission with page token; If posting to a page, requires both pages_read_engagement and pages_manage_posts as an admin with sufficient administrative permission';

  it('turns the real #200 into "reconnect the Page"', () => {
    // Four clauses about groups the salon is not posting to, and the actual
    // cause is none of them: the stored Page token was minted before
    // pages_manage_posts was ever requested, so it does not carry it. Adding the
    // permission in the Meta dashboard changes nothing for an existing token.
    const fix = explainMetaError(REAL_200)!;
    expect(fix).toMatch(/KẾT NỐI LẠI Trang/);
    expect(fix).toMatch(/Cài đặt → Messenger/);
    // And it says why the obvious move — adding the permission in Meta — will
    // not work on its own, because that is what somebody tries first.
    expect(fix).toMatch(/thêm quyền ở Meta không sửa được kết nối cũ/i);
  });

  it('names the lost Page role / Business 2FA behind Meta\'s "impersonate" sentence', () => {
    const IMPERSONATE = 'The user must be an administrator, editor, or moderator of the page in order to impersonate it. If the page business requires Two Factor Authentication, the user also needs to enable Two Factor Authentication.';
    const fix = explainMetaError(IMPERSONATE)!;
    expect(fix).toMatch(/xác thực 2 lớp/);
    expect(fix).toMatch(/Kết nối lại/);
    expect(fix).not.toMatch(/impersonate/i);
    // Without the 2FA half it is the role that went.
    expect(explainMetaError('(#190) The user must be an administrator, editor, or moderator of the page in order to impersonate it.')).toMatch(/vai trò/);
  });

  it('never mentions groups, which is the half of Meta’s text that misleads', () => {
    expect(explainMetaError(REAL_200)).not.toMatch(/group|nhóm/i);
  });

  it('names the Instagram permission separately', () => {
    expect(explainMetaError('(#10) instagram_content_publish permission is required')).toMatch(/Instagram/);
  });

  it('a restricted account is told where the restriction is lifted — not to reconnect', () => {
    // Meta's whole answer for the An Sen posts: no code in the stored text.
    const fix = explainMetaError('instagram: User access is restricted')!;
    expect(fix).toMatch(/HẠN CHẾ/);
    expect(fix).toMatch(/instagram\.com/);
    expect(fix).toMatch(/đăng tay/);
    expect(fix).toMatch(/bỏ Instagram/);
    expect(fix).toMatch(/kết nối lại không giúp/i);
    // With the code kept, the digits alone are enough.
    expect(explainMetaError('Something changed (#368/2207050)')).toMatch(/HẠN CHẾ/);
    expect(metaErrorText({ message: 'User access is restricted', code: 368, error_subcode: 2207050 }, 'x')).toBe('User access is restricted (#368/2207050)');
    expect(metaErrorText({ message: 'Bad', code: 100 }, 'x')).toBe('Bad (#100)');
    expect(metaErrorText(undefined, 'Instagram 500')).toBe('Instagram 500');
  });

  it('separates an expired connection from a missing permission', () => {
    // Both end in "reconnect", but one is the salon changing their password and
    // the other is us never having asked. Telling them apart is what stops a
    // support conversation going in circles.
    expect(explainMetaError('Error validating access token: Session has expired')).toMatch(/hết hạn/);
    expect(explainMetaError('(#190) Error validating access token')).toMatch(/thu hồi/);
  });

  it('says wait, not reconnect, when the Page is being rate limited', () => {
    const fix = explainMetaError('(#4) Application request limit reached — rate limit')!;
    expect(fix).toMatch(/Chờ/);
    expect(fix).toMatch(/không phải lỗi nội dung/);
  });

  it('points at the link when Meta could not fetch the file', () => {
    expect(explainMetaError('The video_url could not be downloaded')).toMatch(/tab ẩn danh/);
  });

  it('returns null rather than inventing advice for an error it does not know', () => {
    // A confident wrong instruction costs more than none: the salon follows it,
    // it does not help, and the real cause is now buried under a false lead.
    expect(explainMetaError('some brand new failure nobody has seen')).toBeNull();
    expect(explainMetaError('')).toBeNull();
    expect(explainMetaError(null)).toBeNull();
  });
});

describe('a link to a sharing PAGE is not a link to a file', () => {
  const drive = 'https://drive.google.com/file/d/1uWxgKKeSyIYW4amFYmCKFMqXzWL1EY5q/view?usp=sharing';

  it('refuses the Google Drive share link, which is the one everybody uses', () => {
    // It opens a picture in a browser, so it looks exactly like an image link.
    // Meta fetches it and receives Google's HTML viewer page, and the post dies
    // hours later for a link the salon watched load correctly in their own tab.
    expect(usableMediaUrl(drive)).toBe(false);
    expect(sharePageProblem(drive)).toMatch(/trang xem, không phải file ảnh/);
  });

  it('says what to do instead, not just what is wrong', () => {
    expect(sharePageProblem(drive)).toMatch(/Tải ảnh lên/);
  });

  it('surfaces that sentence as the post’s blocker, not the generic https one', () => {
    const p = planPublish(draft({ media: [{ url: drive, kind: 'image' }] }), PAGE);
    expect(p.ready).toBe(false);
    // "must be a public https link" is exactly what a Drive share link IS, so
    // the generic message would read as already satisfied.
    expect(p.problems[0]).not.toMatch(/https công khai/);
    expect(p.problems[0]).toMatch(/Google Drive/);
  });

  it.each([
    ['https://www.dropbox.com/s/abc/photo.jpg?dl=0', /Dropbox/],
    ['https://1drv.ms/i/s!Abc', /OneDrive/],
    ['https://photos.app.goo.gl/abc', /Google Photos/],
    ['https://salon.com/gallery/nails.html', /trang web/],
  ])('refuses %s', (url, expected) => {
    expect(sharePageProblem(url)).toMatch(expected);
  });

  it('lets a Dropbox link through once it points at the raw file', () => {
    expect(sharePageProblem('https://www.dropbox.com/s/abc/photo.jpg?raw=1')).toBeNull();
  });

  it('leaves an ordinary CDN link alone', () => {
    expect(sharePageProblem('https://cdn.lumio.app/p/1.jpg')).toBeNull();
    expect(sharePageProblem('https://luxnails.com/wp-content/uploads/nail.jpg')).toBeNull();
  });
});

describe('the Instagram error that names the wrong thing', () => {
  it('explains "Media ID is not available" as a media problem, not an id problem', () => {
    // The words point at the container id. The cause is almost never the id: it
    // is a container that is not finished, or a picture Instagram will not take.
    const fix = explainMetaError('instagram: Media ID is not available')!;
    expect(fix).toMatch(/JPG/);
    expect(fix).toMatch(/320–1440px/);
    expect(fix).toMatch(/4:5/);
  });

  it('is matched case-insensitively, since Meta varies the wording', () => {
    expect(explainMetaError('MEDIA ID IS NOT AVAILABLE')).not.toBeNull();
  });
});

describe('a retry never sends the same post to the same network twice', () => {
  const stored = [
    { channel: 'facebook', id: '1010_777', url: 'https://www.facebook.com/1010_777', error: null },
    { channel: 'instagram', id: null, url: null, error: 'Media ID is not available' },
  ];
  it('reads the live posts out of the stored results', () => {
    expect(priorSuccesses(stored).map((r) => r.channel)).toEqual(['facebook']);
    expect(priorSuccesses(null)).toEqual([]);
    expect(priorSuccesses([{ channel: 'facebook', id: '1', error: 'x' }])).toEqual([]);   // an id WITH an error is not a live post
  });
  it('sends only the network that has no post yet', () => {
    const plans = [{ channel: 'facebook', targetId: '1010' }, { channel: 'instagram', targetId: '2020' }];
    expect(stillDue(plans, priorSuccesses(stored)).map((p) => p.channel)).toEqual(['instagram']);
    expect(stillDue(plans, [])).toHaveLength(2);
  });
  it('stops retrying on its own when a network did not answer', () => {
    expect(retryable([{ channel: 'facebook', id: null, url: null, error: 'timeout', unsure: true }])).toBe(false);
    expect(retryable([{ channel: 'facebook', id: null, url: null, error: '(#100) bad url' }])).toBe(true);
    expect(retryable([])).toBe(true);
  });
});

describe('why a due post is still waiting, in words', () => {
  const now = new Date('2026-09-15T15:10:00Z');
  const due = { status: 'scheduled', scheduledAt: new Date('2026-09-15T15:00:00Z'), attempts: 0, heldAt: null, stage: 'ready' as const };
  const fresh = new Date(now.getTime() - 30_000);

  it('says nothing about a post that is not due, or not scheduled', () => {
    expect(whyWaiting({ ...due, scheduledAt: new Date('2026-09-15T16:00:00Z') }, now, fresh)).toBeNull();
    expect(whyWaiting({ ...due, status: 'posted' }, now, fresh)).toBeNull();
  });
  it('names the step, the hold and the sleeping server — the three "no error" cases', () => {
    expect(whyWaiting({ ...due, stage: 'design' }, now, fresh)!.vi).toMatch(/Thiết kế/);
    expect(whyWaiting({ ...due, heldAt: new Date() }, now, fresh)!.vi).toMatch(/yêu cầu/);
    expect(whyWaiting(due, now, new Date(now.getTime() - SWEEP_STALE_MS - 60_000))!.vi).toMatch(/server đang ngủ/);
    expect(whyWaiting(due, now, null)!.vi).toMatch(/server đang ngủ/);
  });
  it('a due post with a live sweeper is simply next', () => {
    expect(whyWaiting(due, now, fresh)!.vi).toMatch(/lần quét tới/);
  });
});

describe('explainMetaError — #368 is told apart by channel and subcode (Top Nails 16/11)', () => {
  const FB_ID = 'facebook: Bạn cần xác nhận danh tính của mình rồi mới có thể đăng dưới tên Trang này. Hãy mở ứng dụng Facebook trên điện thoại và làm theo hướng dẫn. (#368/4854002)';
  it('identity confirmation on Facebook names Facebook and the connecting account, never Instagram', () => {
    const fix = explainMetaError(FB_ID)!;
    expect(fix).toMatch(/^FACEBOOK \(không phải Instagram\)/);
    expect(fix).toMatch(/KHÔNG có mục xác minh/);
    expect(fix).not.toMatch(/instagram\.com/);
  });
  it('a bare Facebook #368 is a Facebook block, not the Instagram text', () => {
    expect(explainMetaError('facebook: The action attempted has been deemed abusive (#368)')).toMatch(/^FACEBOOK đang tạm chặn/);
  });
  it('Instagram #368 still gets the Instagram fix', () => {
    expect(explainMetaError('instagram: Something (#368)')).toMatch(/Instagram đang HẠN CHẾ/);
  });
});
