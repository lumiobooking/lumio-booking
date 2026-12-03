/**
 * rt269 — TikTok's rules, applied while a post is written and enforced when it
 * is locked and sent: forbidden words stop it, restricted ones need an
 * owner/team acceptance, a promotion must be disclosed, and the video
 * checklist must be confirmed for THIS video.
 */
import { checkTikTokPost, openRisks, tiktokPolicyRefusal } from './tiktok-policy';
import { cleanTikTokOptions, tiktokRefusal } from './tiktok';

const base = { privacy: 'PUBLIC_TO_EVERYONE', allowComment: true, disclose: true, yourBrand: true };
const VIDEO = 'https://media.example.com/t1/clip.mp4';
const ok = cleanTikTokOptions({ ...base, confirmed: true, confirmedFor: VIDEO })!;
const target = { connected: true, needsReconnect: false, displayName: 'Shop', username: 'shop', avatarUrl: null, creator: null } as never;
const draft = (text: string) => ({ text, media: [{ url: VIDEO, kind: 'video' as const }] });

describe('rt269 TikTok policy', () => {
  it('forbidden content stops the post, whatever was accepted', () => {
    for (const t of ['Massage happy ending cho anh em', 'Sale vape pod giá rẻ', 'Trị nấm móng dứt điểm 100%', 'Cá độ bóng đá']) {
      const c = checkTikTokPost(t, ok);
      expect(c.blockers.length).toBeGreaterThan(0);
      expect(tiktokRefusal(draft(t), target, cleanTikTokOptions({ ...base, confirmed: true, confirmedFor: VIDEO, policyAck: c.blockers.map((b) => b.code) }))).toMatch(/^TikTok:/);
    }
  });
  it('a promotion must be disclosed as commercial content', () => {
    const t = 'Giảm 20% gel tuần này, đặt lịch ngay!';
    expect(checkTikTokPost(t, cleanTikTokOptions({ privacy: 'PUBLIC_TO_EVERYONE', confirmed: true, confirmedFor: VIDEO })).blockers[0].code).toBe('undisclosed-promo');
    expect(checkTikTokPost(t, ok).blockers).toEqual([]);
  });
  it('a restricted topic needs acceptance; accepted, it passes', () => {
    const t = 'Like và share để nhận voucher làm móng';
    const c = checkTikTokPost(t, ok);
    expect(openRisks(c, []).map((r) => r.code)).toContain('engagement-bait');
    expect(tiktokPolicyRefusal(t, ok)).toMatch(/Tôi hiểu, vẫn đăng/);
    expect(tiktokPolicyRefusal(t, { ...ok, policyAck: c.risks.map((r) => r.code) })).toBeNull();
  });
  it('the video checklist must be confirmed — and only counts for the video it was confirmed for', () => {
    const t = 'Bộ móng mùa đông mới của tiệm';
    expect(tiktokRefusal(draft(t), target, cleanTikTokOptions(base))).toMatch(/danh sách kiểm tra video/);
    expect(tiktokRefusal(draft(t), target, ok)).toBeNull();
    const other = { text: t, media: [{ url: 'https://media.example.com/t1/other.mp4', kind: 'video' as const }] };
    expect(tiktokRefusal(other, target, ok)).toMatch(/danh sách kiểm tra video/);
  });
  it('ordinary salon words are not flagged', () => {
    const c = checkTikTokPost('Nude pink almond set, gel x cực xinh. Tẩm quất thư giãn sau giờ làm.', ok);
    expect(c.blockers).toEqual([]);
    expect(c.risks).toEqual([]);
  });
  it('advice: hashtag stuffing', () => {
    const c = checkTikTokPost('#a #b #c #d #e #f #g #h #i bộ móng mới', ok);
    expect(c.warnings.map((w) => w.code)).toContain('hashtags');
  });
  it('rt269b: sending viewers off TikTok is forbidden — phone, link, email, Zalo/WhatsApp/inbox page', () => {
    for (const t of ['Gọi 0901.933.273 để đặt lịch', 'Đặt lịch: https://booking.example.com/x', 'Nhắn Zalo shop để báo giá', 'Inbox page nhận ưu đãi', 'Email us: hi@shop.com', 'WhatsApp +1 (416) 555-0199']) {
      const c = checkTikTokPost(t, ok);
      expect(c.blockers.map((b) => b.code)).toContain('off-platform');
      expect(tiktokRefusal(draft(t), target, ok)).toMatch(/kéo khách ra khỏi TikTok/);
    }
  });
  it('"link in bio" and a price are fine', () => {
    expect(checkTikTokPost('Gel x chỉ $45 — đặt lịch qua link trong bio nha', ok).blockers).toEqual([]);
  });
});
