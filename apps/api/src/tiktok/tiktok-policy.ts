/**
 * WHAT MAY GO ON TIKTOK — checked while the post is written, again when it
 * is locked, and again when it is sent. Pure.
 *
 * TikTok removes a video, strikes the account, and after enough strikes bans
 * it — and a salon's TikTok is usually the owner's own. So the check is
 * stricter than Google's (gbp-policy.ts) and built the same way:
 *
 *   BLOCKER — TikTok's Community Guidelines forbid it and an account can be
 *     struck for it: nudity and sexual services, hate and harassment,
 *     weapons, drugs, tobacco and vapes for sale, gambling, a promise to cure
 *     a disease, dangerous acts, and a promotion that hides that it is one.
 *     Nobody overrides these.
 *
 *   RISK — TikTok RESTRICTS it: alcohol, cosmetic medicine (botox, filler),
 *     weight-loss claims, "like/share to win" engagement bait, giveaways,
 *     financial offers, politics. It may lose reach, be age-gated, or be
 *     removed. The writer sees the rule and has to accept it by name
 *     (`policyAck`, stored on the post).
 *
 *   WARNING — reach and good practice: superlatives nobody can prove, a wall
 *     of hashtags, ALL CAPS, contact details TikTok ranks down.
 *
 * And what a word list cannot see — the video itself: who is in it, the
 * music, a minor in a towel, a stunt — is a CHECKLIST the person posting
 * confirms (`confirmed`), as TikTok's own posting rules ask of every app that
 * posts for a creator. A post is not sent until it is ticked.
 *
 * Sources: TikTok Community Guidelines (Sensitive and Mature Themes, Regulated
 * Goods and Commercial Activities, Integrity and Authenticity, Safety and
 * Civility, Mental and Behavioral Health), the Branded Content Policy and the
 * Content Posting API's Music Usage Confirmation, as of Dec 2026.
 */

export type Level = 'hard' | 'risky' | 'warn';

export interface PolicyIssue {
  code: string;
  level: Level;
  vi: string;
  en: string;
  /** The words that tripped it, so the writer can find them. */
  match?: string;
}

export interface TikTokPolicyCheck {
  blockers: PolicyIssue[];
  risks: PolicyIssue[];
  warnings: PolicyIssue[];
  /** The checklist still to confirm (empty once `confirmed`). */
  checklist: { code: string; vi: string; en: string }[];
}

/** A whole word in any script — \b does not know Vietnamese letters. */
const word = (alts: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${alts})(?![\\p{L}\\p{N}])`, 'iu');

/** A price, a deal, a discount — what makes a post a promotion. */
export const PROMO_RE = word('giảm giá|giảm \\d+ ?%|khuyến mãi|khuyến mại|ưu đãi|miễn phí|free|sale|deal|combo|mua \\d+ tặng \\d+|buy \\d+ get|happy hour|\\d+ ?k|\\d+ ?(?:đ|vnd|usd)|\\$ ?\\d+|\\d+ ?%|tặng kèm|giá (?:chỉ|sốc|rẻ|ưu đãi)|only \\$?\\d+|coupon|voucher|book now|đặt lịch ngay|discount|% off|off \\d+');

interface Rule { code: string; re: RegExp; kind: Level | 'promo'; vi: string; en: string }

const RULES: Rule[] = [
  // ---- forbidden: TikTok removes it and strikes the account -----------------
  {
    code: 'adult', kind: 'hard',
    re: word('porn|khiêu dâm|escort|erotic|xxx|happy ending|onlyfans|strip(?:per|tease)|khỏa thân|khoả thân|nude (?:body|photo|massage)|sexual services?|dâm ô|mại dâm|sugar (?:daddy|baby)|massage kích dục|kích dục'),
    vi: 'TikTok cấm nội dung khiêu dâm, khoả thân và dịch vụ tình dục — video bị gỡ và tài khoản bị cảnh cáo (strike). Massage/spa chỉ được mô tả là dịch vụ thư giãn, trị liệu.',
    en: 'TikTok forbids sexual content, nudity and sexual services — the video is removed and the account struck. Describe massage/spa as relaxation or therapy only.',
  },
  {
    code: 'hate', kind: 'hard',
    re: word('kỳ thị|racist|con đĩ|đĩ|whore|slut|nigg\\w*|faggot|retard(?:ed)?|bê đê|pê đê|mọi rợ|kill (?:them|him|her|you)|giết (?:người|hại|chết)|đe doạ|đánh chết'),
    vi: 'Lời lẽ thù ghét, xúc phạm, quấy rối hoặc đe doạ bị TikTok cấm tuyệt đối.',
    en: 'Hateful, insulting, harassing or threatening language is strictly forbidden on TikTok.',
  },
  {
    code: 'weapons', kind: 'hard',
    re: word('súng|guns?|firearms?|ammo|ammunition|rifle|pistol|vũ khí|taser|dao găm|knife sale|bình xịt hơi cay|pepper spray'),
    vi: 'TikTok cấm quảng bá hay mua bán vũ khí.',
    en: 'TikTok forbids promoting or trading weapons.',
  },
  {
    code: 'drugs', kind: 'hard',
    re: word('cần sa|cannabis|marijuana|weed|thc|cocaine|ma túy|ma tuý|heroin|meth|opioid|thuốc lắc|bóng cười|nitrous|kratom'),
    vi: 'TikTok cấm nội dung về chất cấm, kể cả nói vui.',
    en: 'TikTok forbids content about illegal drugs, even in jest.',
  },
  {
    code: 'tobacco', kind: 'hard',
    re: word('thuốc lá|thuốc lào|vape|vaping|e-?cig(?:arette)?s?|shisha|hookah|cigar|xì gà|nicotine|tobacco|thuốc lá điện tử'),
    vi: 'TikTok cấm quảng bá thuốc lá, vape, shisha — kể cả tiệm có bán kèm. Bỏ khỏi caption và khỏi video.',
    en: 'TikTok forbids promoting tobacco, vapes and shisha — even when the shop sells them. Take it out of the caption and the video.',
  },
  {
    code: 'gambling', kind: 'hard',
    re: word('casino|sòng bài|cá cược|cá độ|betting|đánh bạc|lô đề|nhà cái|xổ số|lottery|slot machine|poker'),
    vi: 'TikTok cấm quảng bá cờ bạc, cá cược, xổ số.',
    en: 'TikTok forbids promoting gambling, betting and lotteries.',
  },
  {
    code: 'cure-claim', kind: 'hard',
    re: word('chữa (?:khỏi|dứt điểm|bệnh)|trị (?:dứt điểm|tận gốc|khỏi)|cures? (?:cancer|diabetes|covid|acne|fungus)|anti-?cancer|chống ung thư|trị ung thư|trị tiểu đường|diệt (?:khuẩn|virus|nấm) 100%|kills? (?:99|100)%|thuốc chữa|khỏi hẳn nấm|trị nấm móng dứt điểm'),
    vi: 'Hứa chữa khỏi bệnh là thông tin y tế sai lệch — TikTok gỡ video. Nói dịch vụ làm gì ("chăm sóc móng bị nấm cần bác sĩ"), không hứa kết quả y khoa.',
    en: 'Promising a cure is medical misinformation — TikTok removes it. Say what the service does; do not promise a medical result.',
  },
  {
    code: 'dangerous', kind: 'hard',
    re: word('thử thách nguy hiểm|dangerous challenge|tự làm (?:acid|axit)|tự tiêm|self[- ]inject|uống (?:thuốc tẩy|nước tẩy)|tự đốt|burn yourself|blackout challenge'),
    vi: 'TikTok cấm thử thách nguy hiểm và hướng dẫn tự làm thủ thuật gây hại (tự tiêm, dùng hoá chất).',
    en: 'TikTok forbids dangerous challenges and harmful do-it-yourself procedures (self-injecting, chemicals).',
  },
  {
    code: 'minor', kind: 'hard',
    re: word('bé gái sexy|trẻ em gợi cảm|underage|dưới 18 tuổi.*(?:massage|tắm)|kid(?:s)? in (?:bikini|towel)'),
    vi: 'Trẻ vị thành niên trong bối cảnh nhạy cảm bị TikTok cấm tuyệt đối — không đăng.',
    en: 'Minors in any sensitive context are strictly forbidden on TikTok — do not post.',
  },

  // ---- restricted: may lose reach, be age-gated, or removed -----------------
  {
    code: 'alcohol', kind: 'promo',
    re: word('bia|beer|rượu|wine|vang|cocktail|champagne|prosecco|vodka|whisky|whiskey|tequila|soju|sake|mimosa|nhậu|đồ uống có cồn|alcohol|liquor'),
    vi: 'TikTok không cho khuyến mãi hay rao bán đồ uống có cồn (bài có giá/ưu đãi cùng dòng). Nhắc tới (mời ly vang khi làm móng) thì được; ghi giá hay "free mimosa" thì bị giới hạn hoặc gỡ.',
    en: 'TikTok allows no promotion or sale of alcohol (a price or deal on the same line). Mentioning it is fine; "free mimosa" with a price is restricted or removed.',
  },
  {
    code: 'cosmetic-medical', kind: 'risky',
    re: word('botox|filler|tiêm (?:filler|botox|meso|trắng|tan mỡ|môi)|injections?|phẫu thuật|surgery|truyền (?:trắng|dịch)|iv drip|iv therapy|ozempic|semaglutide|steroids?|laser triệt|peel da hoá học|chemical peel'),
    vi: 'Thủ thuật thẩm mỹ y khoa bị TikTok hạn chế: video có kim tiêm, máu, cảnh trước/sau có thể bị giới hạn 18+ hoặc gỡ. Chỉ đăng nếu tiệm có giấy phép; không quay cận kim tiêm.',
    en: 'Cosmetic medical procedures are restricted on TikTok: needles, blood and before/after shots may be age-gated or removed. Only if the shop is licensed; no close-ups of needles.',
  },
  {
    code: 'body-claim', kind: 'risky',
    re: word('giảm \\d+ ?(?:kg|cân|lbs?|pounds?)|lose \\d+ ?(?:lbs?|kg|pounds)|giảm cân cấp tốc|thải độc (?:cơ thể|gan|máu)|xoá (?:hoàn toàn|vĩnh viễn) (?:mỡ|nếp nhăn|sẹo)|eo thon cấp tốc|trắng bật tông|trắng da cấp tốc|mập ú|xấu xí'),
    vi: 'TikTok hạn chế cam kết giảm cân/trắng da cấp tốc và nội dung chê ngoại hình (body shaming). Nói "hỗ trợ", "thường thấy", không hứa con số, không chê người khác.',
    en: 'TikTok restricts rapid weight-loss/whitening promises and body shaming. Say "helps" or "typically", promise no numbers, mock no one.',
  },
  {
    code: 'engagement-bait', kind: 'risky',
    re: word('(?:like|thả tim|share|chia sẻ|tag|follow|comment|bình luận)[^\\n]{0,30}(?:để|to) (?:nhận|được|win|get|trúng)|follow for follow|f4f|like for like|tag \\d+ (?:người|bạn|friends?)'),
    vi: '"Like/share/tag để nhận quà" là engagement bait — TikTok hạ phân phối, lặp lại có thể bị cảnh cáo. Mời khách đặt lịch hoặc ghé tiệm thay vì đổi like lấy quà.',
    en: '"Like/share/tag to win" is engagement bait — TikTok ranks it down and repeated use can earn a warning. Invite a booking or a visit instead.',
  },
  {
    code: 'giveaway', kind: 'risky',
    re: word('giveaway|quay số|bốc thăm|rút thăm|trúng thưởng|sweepstakes?|minigame|mini game'),
    vi: 'Giveaway trên TikTok phải ghi rõ thể lệ, thời hạn, "không cần mua hàng", và không yêu cầu like/share. Thiếu thể lệ dễ bị coi là lừa đảo.',
    en: 'A TikTok giveaway must state rules, end date and "no purchase necessary", and must not require likes/shares. Without rules it reads as a scam.',
  },
  {
    code: 'finance', kind: 'risky',
    re: word('vay (?:tiền|vốn|nhanh|nóng)|payday loans?|cho vay|crypto|bitcoin|forex|đầu tư sinh lời|guaranteed returns?|kiếm tiền online|làm giàu'),
    vi: 'Dịch vụ tài chính, đầu tư, "kiếm tiền nhanh" bị TikTok hạn chế và dễ bị coi là lừa đảo.',
    en: 'Financial services, investing and "get rich quick" are restricted on TikTok and often read as scams.',
  },
  {
    code: 'political', kind: 'risky',
    re: word('bầu cử|election|tranh cử|đảng cộng sản|communist party|political party|biểu tình|trump|biden|harris|chính trị'),
    vi: 'TikTok không cho tài khoản doanh nghiệp đăng nội dung chính trị — bài có thể bị giới hạn. Bài của tiệm nên chỉ nói về tiệm.',
    en: 'TikTok does not allow business accounts to post political content — it may be restricted. Keep the shop’s posts about the shop.',
  },
  {
    code: 'counterfeit', kind: 'risky',
    re: word('hàng fake|hàng nhái|replica|super fake|rep 1:1|like auth|hàng auth giá rẻ'),
    vi: 'Hàng nhái/giả thương hiệu bị TikTok cấm quảng bá.',
    en: 'TikTok forbids promoting counterfeit goods.',
  },

  // ---- advice: reach and trust ----------------------------------------------
  {
    code: 'superlative', kind: 'warn',
    re: word('#1|số 1|number one|tốt nhất|rẻ nhất|đẹp nhất|best in (?:town|the city|\\w+)|the best|duy nhất|cam kết 100%|100% guaranteed|guaranteed|đảm bảo 100%|top 1|uy tín nhất'),
    vi: '"Số 1 / tốt nhất / cam kết 100%" là claim không chứng minh được — TikTok xếp vào nội dung gây hiểu lầm khi có báo cáo. Nói cụ thể (số năm kinh nghiệm, loại sơn dùng) thay vì so sánh.',
    en: '"#1 / best / 100% guaranteed" cannot be proven and reads as misleading when reported. Be specific instead.',
  },
  {
    code: 'ai-mention', kind: 'warn',
    re: word('ai tạo|ai generated|ảnh ai|video ai|midjourney|dall-?e|sora|tạo bằng ai'),
    vi: 'Nếu ảnh/video do AI tạo, TikTok bắt buộc gắn nhãn — bật "Nội dung do AI tạo" trong tuỳ chọn TikTok của bài.',
    en: 'AI-generated media must be labelled on TikTok — switch on "AI-generated content" in the post’s TikTok options.',
  },
];

const HASHTAG_RE = /#[\p{L}\p{N}_]+/gu;
const EMOJI_RE = /\p{Extended_Pictographic}/gu;
const PHONE_RE = /(?:\+?\d[\d\s().-]{7,}\d)/g;
const URL_RE = /(?:https?:\/\/|www\.)[^\s]+/gi;
const EMAIL_RE = /[\w.+-]+@[\w-]+\.[\w.-]+/g;
/** Messaging apps and "inbox us" — sending the viewer somewhere else to talk or buy. */
const OFF_PLATFORM_RE = word('zalo|whats ?app|telegram|viber|wechat|kakao ?talk|line id|messenger|m\\.me|fb\\.com|facebook\\.com|instagram\\.com|nhắn (?:tin )?(?:qua|vào|cho) (?:zalo|fanpage|page|facebook|fb|messenger)|inbox (?:page|fanpage|facebook|fb|zalo)|ib (?:zalo|page|fb)|gọi (?:ngay )?(?:số|hotline)|hotline|dm (?:us )?on (?:instagram|facebook|whatsapp)|call (?:us )?(?:at|now)|text us');
const looksLikePhone = (m: string) => (m.match(/\d/g) ?? []).length >= 9 && !/[$€£₫%]/.test(m);

/** What the person posting confirms about the VIDEO — a word list cannot see it. */
export const TIKTOK_CHECKLIST: { code: string; vi: string; en: string }[] = [
  { code: 'no-nudity', vi: 'Video không có khoả thân, đồ lót/bikini lộ liễu, động tác gợi dục (kể cả khi quay massage, wax, spa).', en: 'No nudity, revealing underwear/bikini or sexual gestures (massage, wax and spa shots included).' },
  { code: 'consent', vi: 'Mọi người xuất hiện rõ mặt đã đồng ý lên hình; không có trẻ em trong cảnh nhạy cảm.', en: 'Everyone clearly shown agreed to be filmed; no children in a sensitive scene.' },
  { code: 'music', vi: 'Nhạc trong video là nhạc tiệm có quyền dùng, hoặc sẽ chọn nhạc thương mại (Commercial Music) — không dùng bài hát có bản quyền.', en: 'The music is licensed for the shop or will be TikTok Commercial Music — no copyrighted songs.' },
  { code: 'no-harm', vi: 'Không có máu, kim tiêm cận cảnh, vết thương, hoá chất nguy hiểm hay thao tác mất vệ sinh/không an toàn.', en: 'No blood, close-up needles, wounds, dangerous chemicals or unsafe/unhygienic handling.' },
  { code: 'own-content', vi: 'Ảnh/video do tiệm quay hoặc có quyền dùng — không lấy của người khác, không logo/thương hiệu khác chưa được phép.', en: 'The shop filmed it or may use it — nothing taken from others, no other brand’s logo without permission.' },
  { code: 'no-redirect', vi: 'Trong video không chèn số điện thoại, Zalo, link, mã QR hay "nhắn page" — TikTok không cho kéo khách ra ngoài (link đặt lịch để ở bio).', en: 'No phone number, messaging app, link or QR code shown in the video — TikTok does not allow sending viewers off-platform (the booking link lives in the bio).' },
  { code: 'true-claims', vi: 'Giá, ưu đãi, kết quả trong bài là thật và tiệm đang áp dụng.', en: 'Prices, offers and results in the post are real and current.' },
];

/**
 * Everything the text and the post's TikTok options say.
 * @param opts the post's TikTok options (disclosure, AI label, acks, checklist)
 */
export function checkTikTokPost(
  message: string,
  opts: { disclose?: boolean; yourBrand?: boolean; brandedContent?: boolean; aigc?: boolean; confirmed?: boolean } | null,
): TikTokPolicyCheck {
  const blockers: PolicyIssue[] = [];
  const risks: PolicyIssue[] = [];
  const warnings: PolicyIssue[] = [];
  const t = String(message ?? '');
  const lines = t.split(/\r?\n/);
  const seen = new Set<string>();
  const add = (list: PolicyIssue[], r: Rule, level: Level, match: string) => {
    if (seen.has(r.code)) return;
    seen.add(r.code);
    list.push({ code: r.code, level, vi: r.vi, en: r.en, match });
  };

  for (const r of RULES) {
    if (r.kind === 'promo') {
      for (const line of lines) {
        const m = r.re.exec(line);
        if (!m) continue;
        if (PROMO_RE.test(line)) add(risks, r, 'risky', m[0]);
        else add(warnings, r, 'warn', m[0]);
        break;
      }
      continue;
    }
    const m = r.re.exec(t);
    if (!m) continue;
    if (r.kind === 'hard') add(blockers, r, 'hard', m[0]);
    else if (r.kind === 'risky') add(risks, r, 'risky', m[0]);
    else add(warnings, r, 'warn', m[0]);
  }

  // ---- TikTok's commercial content rule ----------------------------------------
  // A post that sells — a price, a deal, "book now" — is commercial content,
  // and TikTok requires the creator to say so (the disclosure toggle →
  // "Your brand"). An undisclosed promotion is a Branded Content Policy
  // violation, not a style issue.
  const promo = PROMO_RE.exec(t);
  if (promo && !(opts?.disclose && (opts.yourBrand || opts.brandedContent))) {
    blockers.push({
      code: 'undisclosed-promo', level: 'hard', match: promo[0],
      vi: 'Bài có giá/ưu đãi/kêu gọi đặt lịch là NỘI DUNG THƯƠNG MẠI — TikTok bắt buộc khai báo. Trong tuỳ chọn TikTok của bài, bật "Nội dung thương mại" → chọn "Thương hiệu của tiệm".',
      en: 'A post with a price, an offer or "book now" is COMMERCIAL CONTENT — TikTok requires disclosure. In the post’s TikTok options switch on "Commercial content" → "Your brand".',
    });
  }

  // ---- how it is written ----------------------------------------------------------
  const tags = (t.match(HASHTAG_RE) ?? []).length;
  if (tags > 8) warnings.push({ code: 'hashtags', level: 'warn', vi: `Bài có ${tags} hashtag — TikTok coi nhồi hashtag là spam và hạ phân phối. Giữ 3–5 hashtag đúng chủ đề.`, en: `${tags} hashtags — TikTok treats stuffing as spam and ranks it down. Keep 3–5 relevant ones.` });
  const letters = t.replace(/[^\p{L}]/gu, '');
  const upper = letters.replace(/[^\p{Lu}]/gu, '');
  if (letters.length >= 20 && upper.length / letters.length > 0.7) warnings.push({ code: 'caps', level: 'warn', vi: 'Viết HOA toàn bộ trông như spam. Viết thường, in hoa vài từ nhấn.', en: 'ALL CAPS looks like spam. Write normally.' });
  if (/[!?]{3,}/.test(t)) warnings.push({ code: 'punctuation', level: 'warn', vi: 'Dấu "!!!" liên tiếp trông như spam. Một dấu là đủ.', en: '"!!!" looks like spam. One is enough.' });
  const emojis = (t.match(EMOJI_RE) ?? []).length;
  if (emojis > 12) warnings.push({ code: 'emoji', level: 'warn', vi: `Bài có ${emojis} emoji — quá nhiều, khó đọc. Giữ dưới 8.`, en: `${emojis} emoji — too many. Keep it under 8.` });
  // rt269b: sending viewers OFF TikTok — a phone number, a link, an email,
  // "nhắn Zalo / WhatsApp / inbox page" — is FORBIDDEN in a TikTok caption
  // here, not advice. TikTok keeps such videos off the For You feed and
  // treats repeated off-platform pushes as spam; the place for the booking
  // link is the profile (bio), and the caption says so.
  const phone = (t.match(PHONE_RE) ?? []).find(looksLikePhone);
  const link = (t.match(URL_RE) ?? [])[0];
  const email = (t.match(EMAIL_RE) ?? [])[0];
  const app = OFF_PLATFORM_RE.exec(t)?.[0];
  const off = phone ?? link ?? email ?? app;
  if (off) {
    blockers.push({
      code: 'off-platform', level: 'hard', match: off,
      vi: 'Không được kéo khách ra khỏi TikTok: bỏ số điện thoại, link, email, "nhắn Zalo/WhatsApp/Messenger/inbox page" khỏi caption. TikTok không cho bài này lên trang Đề xuất (For You) và coi đăng lặp lại là spam. Ghi "Đặt lịch qua link trong bio" — link đặt lịch để ở hồ sơ TikTok của tiệm.',
      en: 'Do not send viewers off TikTok: remove phone numbers, links, emails and "message us on Zalo/WhatsApp/Messenger" from the caption. TikTok keeps such posts off For You and treats repeats as spam. Write "Book via the link in bio" — the booking link lives on the shop’s TikTok profile.',
    });
  }

  const checklist = opts?.confirmed ? [] : TIKTOK_CHECKLIST;
  return { blockers, risks, warnings, checklist };
}

/** Risks nobody has accepted yet, by code. */
export function openRisks(c: TikTokPolicyCheck, ack: readonly string[] | null | undefined): PolicyIssue[] {
  const ok = new Set((ack ?? []).map(String));
  return c.risks.filter((r) => !ok.has(r.code));
}

/** One line for the planner: the first blocker, the first unaccepted risk, or the unconfirmed checklist. */
export function tiktokPolicyRefusal(
  message: string,
  opts: { disclose?: boolean; yourBrand?: boolean; brandedContent?: boolean; aigc?: boolean; confirmed?: boolean; policyAck?: readonly string[] } | null,
): string | null {
  const c = checkTikTokPost(message, opts);
  const first = c.blockers[0] ?? openRisks(c, opts?.policyAck)[0];
  if (first) {
    const where = first.match ? ` (từ "${first.match}")` : '';
    const how = first.level === 'risky' ? ' — nếu đã đọc và chắc chắn đúng, bấm "Tôi hiểu, vẫn đăng" ở mục Kiểm tra TikTok.' : '';
    return `TikTok: ${first.vi}${where}${how}`;
  }
  if (c.checklist.length) return 'TikTok: chưa xác nhận danh sách kiểm tra video (khoả thân, người trong hình, nhạc bản quyền, an toàn, quyền dùng, giá thật). Mở mục Kiểm tra TikTok và tick xác nhận.';
  return null;
}
