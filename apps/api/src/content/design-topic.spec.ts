import { PlanDraftService } from './plan-draft.service';
import { occasionOf, occasionText, photoInSeason, photoOccasion, type Occasion } from './design-occasion';
import { draftAsk, pickBin, sellsLine } from './plan-draft';
import { foldersFor, slotFoldersFor } from './plan-folders';
import { OFF_NOTE, judgeQuestion, parseVerdict, withOffNote } from './design-judge';
import { fallbackHeadline } from './autopilot';
import { WASH_BRIEF } from '../common/wash-house';
import { OCCASIONS } from '../../../web/src/lib/design-occasion';
import { holidaysOf, type Region } from '../growth/month-themes';

const item = (id: string, o: Record<string, unknown> = {}) => ({ id, url: `https://m/${id}.jpg`, posterUrl: null, mediaType: 'photo', category: 'result', subject: '', quality: 8, flags: [] as string[], faceOk: false, createdAt: new Date('2026-12-01'), framing: null, ...o }) as never;
const day = (d: string, o: Record<string, unknown> = {}) => ({ day: d, pillar: '', topic: '', detail: '', format: 'photo', ...o }) as never;

describe('rt738 — a design wears the holiday its post is about', () => {
  it('every holiday the month plan writes has clothes, in every market', () => {
    const plain = /Canada Day|4th of July|Boxing Day/; // national days: no flag, no seal — the shop's own clothes
    for (const r of ['US', 'CA', 'AU', 'VN'] as Region[]) for (let m = 1; m <= 12; m += 1) for (const h of holidaysOf(`2027-${String(m).padStart(2, '0')}`, r)) {
      const o = occasionOf(h.date, `Ưu đãi ${h.name}`, r);
      if (plain.test(h.short)) expect(o).toBeNull(); else expect([h.name, o]).toEqual([h.name, expect.any(String)]);
    }
  });
  it('the web can draw every one of them', () => {
    const all: Occasion[] = ['christmas', 'newyear', 'tet', 'valentine', 'women', 'easter', 'mothers', 'fathers', 'midautumn', 'vnwomen', 'halloween', 'teachers', 'thanksgiving', 'blackfriday'];
    expect([...OCCASIONS].sort()).toEqual([...all].sort());
  });
  it('20/10 and 20/11 are Vietnamese days; 8/3 is everybody\'s', () => {
    expect(occasionOf('2027-10-19', 'Quà 20/10', 'VN')).toBe('vnwomen'); expect(occasionOf('2027-10-19', 'Quà 20/10', 'US')).toBeNull();
    expect(occasionOf('2027-03-06', 'Quốc tế Phụ nữ 8/3', 'US')).toBe('women');
  });
  it('a date inside a price or another date is not a holiday', () => {
    expect(occasionOf('2027-03-01', 'Giờ mở cửa 18/3', 'VN')).toBeNull(); expect(occasionOf('2027-10-15', 'Từ 20/100 phút', 'VN')).toBeNull();
  });
  it('outside Vietnam "năm mới" in the team\'s notes is not Lunar New Year; naming Tết is', () => {
    expect(occasionOf('2027-01-15', 'Mẫu cho năm mới', 'US')).toBeNull(); expect(occasionOf('2027-01-25', 'Đón năm mới', 'VN')).toBe('tet');
    expect(occasionOf('2027-02-03', 'Lunar New Year nails', 'US')).toBe('tet'); expect(occasionOf('2027-02-03', 'Tết Nguyên Đán', 'CA')).toBe('tet');
  });
  it('Tết is over two weeks after it, whatever month it fell in', () => {
    expect(occasionOf('2027-02-18', 'Lì xì đầu xuân', 'VN')).toBe('tet'); expect(occasionOf('2027-02-26', 'Lì xì đầu xuân', 'VN')).toBeNull();
    expect(occasionOf('2028-01-02', 'Đặt lịch trước Tết', 'VN')).toBe('tet');
  });
});

describe('rt738 — "Gắn với" dresses only a post that can carry it', () => {
  const brief = (head: string) => `Chủ đề: ${head} · Mục tiêu: đặt lịch\nGắn với Valentine (14/2)`;
  it('an explanation, a question, a review, the team: the shop\'s own clothes', () => {
    for (const h of ['Kiến thức chuyên môn', 'Vấn đề khách gặp', 'Giới thiệu đội ngũ', 'Review khách hàng', 'Câu hỏi thường gặp']) expect(occasionOf('2027-02-11', occasionText({ topic: 'Có cần đặt lịch trước không?', detail: brief(h) }), 'US')).toBeNull();
  });
  it('an offer, an invitation, the month\'s look: dressed', () => {
    for (const h of ['Ưu đãi', 'Mời đặt lịch', 'Hình ảnh thực tế']) expect(occasionOf('2027-02-11', occasionText({ topic: 'Tuần này', detail: brief(h) }), 'US')).toBe('valentine');
  });
  it('a subject that names the holiday itself always counts', () => {
    expect(occasionOf('2027-02-11', occasionText({ topic: 'Mẹo giữ mẫu Valentine lâu', detail: brief('Kiến thức chuyên môn') }), 'US')).toBe('valentine');
  });
});

describe('rt738 — a holiday\'s picture is for that holiday', () => {
  it('reads it from what the photo shows', () => {
    expect(photoOccasion('móng Noel người tuyết')).toBe('christmas'); expect(photoOccasion('móng hồng nude')).toBeNull();
    expect(photoInSeason('móng Noel', '2026-12-20')).toBe(true); expect(photoInSeason('móng Noel', '2027-02-10')).toBe(false); expect(photoInSeason('móng hồng', '2027-02-10')).toBe(true);
    expect(photoInSeason('cành hoa mai, lì xì', '2027-02-01')).toBe(true); expect(photoInSeason('cành hoa mai, lì xì', '2027-06-01')).toBe(false);
  });
  const xmas = item('xmas', { subject: 'móng Noel tuần lộc', quality: 10 }); const nude = item('nude', { subject: 'móng nude', quality: 5 });
  it('a Christmas set is not used in February even when it is the best picture', () => {
    expect(pickBin([xmas, nude], day('2027-02-10', { topic: 'Mẫu móng' }), new Set()).map((a) => a.id)).toEqual(['nude']);
    expect(pickBin([xmas], day('2027-02-10', { topic: 'Mẫu móng' }), new Set())).toEqual([]);
  });
  it('and goes first on a Christmas post', () => {
    const plain = item('plain', { subject: 'móng đỏ', quality: 10 }); const x = item('x', { subject: 'móng Noel', quality: 4 });
    expect(pickBin([plain, x], day('2026-12-20', { topic: 'Ưu đãi Giáng sinh' }), new Set())[0]).toMatchObject({ id: 'x' });
  });
  it('unless the shop shot it for that very day', () => {
    const own = item('own', { subject: 'móng Noel', flags: ['day:02-10'] });
    expect(pickBin([own, nude], day('2027-02-10', { topic: 'Mẫu móng' }), new Set())[0]).toMatchObject({ id: 'own' });
  });
});

describe('rt738 — the trade', () => {
  it('a spa or massage day is never asked for a "finished" picture only', () => {
    for (const t of ['SPA', 'MASSAGE']) { const d = foldersFor(t); expect(slotFoldersFor('result', d)).toEqual({ first: 'process', alt: 'main' }); expect(d.map((f) => f.key)).toContain('process'); }
    expect(slotFoldersFor('result', foldersFor('NAIL')).first).toBe('main');
  });
  it('words that stand in when the model gives none fit a restaurant as well as a salon', () => {
    for (const c of ['promo', 'interior', 'product', 'other']) for (const l of ['vi', 'en'] as const) expect(fallbackHeadline(c, l, 'RESTAURANT')).not.toMatch(/tiệm|salon|thư giãn|unwind/i);
  });
  it('the caption is told what THIS shop sells, and only that', () => {
    expect(sellsLine('Quán phở gia đình.', ['Phở tái', 'Phở tái', ' Bún bò '])).toBe('Quán phở gia đình; menu includes Phở tái, Bún bò'); expect(sellsLine(null, [])).toBe('');
    const base = { shop: 'A', city: '', trade: 't', lang: 'vi' as const, topic: 'x', brief: '', month: 'January 2027', hasMedia: '' };
    expect(draftAsk({ ...base, sells: 'gội đầu, massage' } as never)).toContain('gội đầu, massage'); expect(draftAsk(base as never)).not.toContain('really offers');
  });
  it('a head-wash shop is not described as a skin clinic', () => { expect(WASH_BRIEF).toMatch(/Not a facial/); });
});

describe('rt738 — the look that already happens also says when the photo is off the subject', () => {
  const ans = (x: string) => `{"designs":[{"score":8,"bad":false},{"score":6,"bad":false}],"why":"Rõ."${x}}`;
  it('asks with the post\'s own words and day, and not at all without words', () => {
    expect(judgeQuestion('nail salon', 2, 'Valentine nails', '2027-02-10')).toMatch(/2027-02-10.*Valentine nails[\s\S]*"fit"/); expect(judgeQuestion('nail salon', 2)).not.toContain('"fit"');
  });
  it('reads the answer; silence is a fit', () => {
    expect(parseVerdict(ans(',"fit":false,"unfit":"móng Noel tuần lộc"'), 2)!.off).toBe('móng Noel tuần lộc'); expect(parseVerdict(ans(',"fit":true,"unfit":""'), 2)!.off).toBeUndefined(); expect(parseVerdict(ans(''), 2)!.off).toBeUndefined();
  });
  it('writes one line on the post for the staff, once, and takes it back', () => {
    const a = withOffNote('Ghi chú cũ', 'móng Noel'); expect(a).toBe(`${OFF_NOTE} (móng Noel). Nên đổi ảnh trước khi duyệt.\nGhi chú cũ`);
    expect(withOffNote(a, 'cây thông').match(new RegExp(OFF_NOTE, 'g'))).toHaveLength(1); expect(withOffNote(a)).toBe('Ghi chú cũ');
  });
});

describe('rt738 — one salon\'s menu never reaches another salon\'s words', () => {
  it('everything read for a post names that salon', async () => {
    const wheres: string[] = [];
    const rows = [{ tenantId: 'a', name: 'Gội đầu dưỡng sinh' }, { tenantId: 'b', name: 'Gel X' }];
    const see = (w: Record<string, unknown>) => { wheres.push(String(w.tenantId ?? w.id)); return w; };
    const prisma = {
      tenant: { findUnique: async ({ where }: { where: Record<string, unknown> }) => { see(where); return { name: 'A', timezone: 'Asia/Ho_Chi_Minh', market: 'VN', businessType: 'SALON' }; } },
      setting: { findFirst: async ({ where }: { where: Record<string, unknown> }) => { see(where); return null; } },
      service: { findMany: async ({ where }: { where: Record<string, unknown> }) => { see(where); return rows.filter((r) => r.tenantId === where.tenantId); } },
    };
    const info = await (new PlanDraftService(prisma as never, {} as never) as unknown as { info: (t: string) => Promise<{ sells: string }> }).info('a');
    expect(info.sells).toContain('Gội đầu'); expect(info.sells).not.toContain('Gel X'); expect(new Set(wheres)).toEqual(new Set(['a']));
  });
});
