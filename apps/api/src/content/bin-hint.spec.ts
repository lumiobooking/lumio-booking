/**
 * rt594 — the folder a file was dropped in is a hint the machine believes;
 * the team is never asked to sort deeply.
 */
import { dayIn, folderHint, hintFlags, hintOf, isHintFlag, keyWords, plain, topicMatch } from './bin-hint';
import { pickBin, type BinItem } from './plan-draft';
import { emptyEntry } from './plan-sheet';

const item = (id: string, o: Partial<BinItem> = {}): BinItem => ({ id, url: `https://m/${id}.jpg`, posterUrl: null, mediaType: 'photo', category: 'result', subject: '', quality: 8, flags: [], faceOk: false, createdAt: new Date('2026-12-01T00:00:00Z'), ...o });
const entry = (day: string, o: Record<string, unknown> = {}) => ({ ...emptyEntry(day), topic: 'Bộ móng mới', detail: '', pillar: 'inspiration', format: 'poster', ...o });

describe('rt594 folder hints', () => {
  it('reads plain Vietnamese folder names, with or without marks or numbering', () => {
    expect(folderHint('01 Thành phẩm').category).toBe('result');
    expect(folderHint('02_Qua trinh').category).toBe('process');
    expect(folderHint('Không gian tiệm').category).toBe('interior');
    expect(folderHint('ĐỘI NGŨ').category).toBe('team');
    expect(folderHint('Sản phẩm').category).toBe('product');
    expect(folderHint('Khuyến mãi tháng 12').category).toBe('promo');
    expect(folderHint('Món ăn').category).toBe('food');
    expect(folderHint('Menu').category).toBe('food');
  });
  it('reads the plan\'s own pillars as folder names', () => {
    expect(folderHint('Hậu trường').category).toBe('process');
    expect(folderHint('Kiến thức').category).toBe('process');
    expect(folderHint('Feedback khách').category).toBe('result');
    expect(folderHint('Cảm hứng').category).toBe('result');
    expect(folderHint('Promotion').category).toBe('promo');
  });
  it('a folder named for a day ties its files to that plan day', () => {
    expect(folderHint('24-12 Noel').day).toBe('12-24');
    expect(folderHint('2026-12-24').day).toBe('12-24');
    expect(folderHint('5.1 khai trương').day).toBe('01-05');
    expect(dayIn('24_12_2026')).toBe('12-24');
    expect(dayIn('Thành phẩm')).toBeNull();
    expect(dayIn('45-13')).toBeNull();
  });
  it('a camera\'s own file name is not mistaken for a date; a date the team typed is read', () => {
    expect(folderHint('', 'IMG_20261224_101500.jpg').day).toBeNull();
    expect(folderHint('', 'PXL_20261224.mp4').day).toBeNull();
    expect(folderHint('', '24-12 bộ đỏ.jpg').day).toBe('12-24');
  });
  it('never brings in what the team marked as not for posting', () => {
    expect(folderHint('Không đăng').skip).toBe(true);
    expect(folderHint('Riêng').skip).toBe(true);
    expect(folderHint('Nháp').skip).toBe(true);
    expect(folderHint('Thành phẩm', 'khong dang - khach chua dong y.jpg').skip).toBe(true);
    expect(folderHint('Thành phẩm').skip).toBe(false);
  });
  it('an unnamed or oddly named folder asks nothing: the AI decides', () => {
    expect(folderHint('').category).toBeNull();
    expect(folderHint('Tháng 12').category).toBeNull();
    expect(folderHint('New folder (2)')).toMatchObject({ category: null, day: null, skip: false });
  });
  it('the file name fills in what the folder left open', () => {
    expect(folderHint('Tháng 12', 'khong gian quay.jpg').category).toBe('interior');
    expect(folderHint('Thành phẩm', 'khong gian.jpg').category).toBe('result'); // the folder speaks first
  });
  it('the hint rides on the item\'s flags and reads back', () => {
    const f = hintFlags(folderHint('24-12 Thành phẩm'));
    expect(f).toEqual(['in:result', 'day:12-24', 'dir:24-12 Thành phẩm']);
    expect(f.every(isHintFlag)).toBe(true);
    expect(isHintFlag('face')).toBe(false);
    expect(hintOf(['face', ...f])).toEqual({ category: 'result', day: '12-24', label: '24-12 Thành phẩm' });
    expect(hintOf([])).toEqual({ category: null, day: null, label: '' });
  });
  it('matches a day\'s subject to what a picture shows', () => {
    expect(plain('Phở Bò Đặc_Biệt')).toBe('pho bo dac biet');
    expect(keyWords('Bộ móng đỏ rượu cho mùa Tết')).toEqual(['mong', 'ruou', 'mua', 'tet']);
    expect(topicMatch('Móng đỏ rượu mùa Tết', 'móng đỏ rượu vang, nail art tuyết')).toBe(2);
    expect(topicMatch('Không gian tiệm', 'móng nude')).toBe(0);
  });
});

describe('rt594 a plan day picks the right pictures', () => {
  it('what was shot for the day comes first, even over a better-rated picture', () => {
    const bin = [item('best', { quality: 10 }), item('forday', { quality: 7, flags: ['day:12-24', 'dir:24-12'] })];
    expect(pickBin(bin, entry('2026-12-24'), new Set()).map((a) => a.id)).toEqual(['forday']);
    expect(pickBin(bin, entry('2026-12-25'), new Set()).map((a) => a.id)).toEqual(['best']);
  });
  it('then the picture that shows the day\'s own subject', () => {
    const bin = [item('nude', { quality: 10, subject: 'móng nude hồng' }), item('red', { quality: 8, subject: 'móng đỏ rượu vang, kẻ tartan' })];
    expect(pickBin(bin, entry('2026-12-20', { topic: 'Bộ đỏ rượu tartan cho Noel' }), new Set()).map((a) => a.id)).toEqual(['red']);
  });
  it('the folder\'s name counts as a description too', () => {
    const bin = [item('a', { quality: 10 }), item('b', { quality: 6, flags: ['dir:Pedicure'] })];
    expect(pickBin(bin, entry('2026-12-20', { topic: 'Pedicure thư giãn cuối tuần' }), new Set()).map((a) => a.id)).toEqual(['b']);
  });
  it('an album stays in one folder, up to four pictures', () => {
    const bin = [item('s1', { flags: ['dir:Set do'], subject: 'móng đỏ' }), item('s2', { flags: ['dir:Set do'], quality: 7 }), item('s3', { flags: ['dir:Set do'], quality: 6 }), item('s4', { flags: ['dir:Set do'], quality: 5 }), item('x', { category: 'interior', quality: 10 })];
    expect(pickBin(bin, entry('2026-12-20', { topic: 'Bộ móng đỏ', format: 'album' }), new Set()).map((a) => a.id)).toEqual(['s1', 's2', 's3', 's4']);
  });
  it('a hint never lets through a face without consent or a picture another post holds', () => {
    const bin = [item('face', { flags: ['face', 'day:12-24'] }), item('taken', { flags: ['day:12-24'] }), item('ok', { quality: 5 })];
    expect(pickBin(bin, entry('2026-12-24'), new Set(['https://m/taken.jpg'])).map((a) => a.id)).toEqual(['ok']);
  });
});

describe('rt643 the folders a shop is shown are all understood, and a person can move a file', () => {
  const { foldersFor, folderOfItem } = require('./plan-folders');
  const { folderHint: hint, hintFlags: flagsOf, isBeforeDir, movedFlags } = require('./bin-hint');
  it('a file dropped in ANY folder of ANY trade lands in that folder', () => {
    for (const trade of ['NAIL', 'SPA', 'RESTAURANT', 'CAFE', 'DENTAL', 'REAL_ESTATE', 'SERVICE']) {
      const defs = foldersFor(trade);
      for (const d of defs) {
        const h = hint(d.name, 'IMG_1234.jpg');
        // what the AI would say is deliberately wrong here: the folder the person chose must decide
        const got = folderOfItem({ category: h.category ?? 'other', flags: flagsOf(h) }, defs);
        expect(`${trade}/${d.name} → ${got}`).toBe(`${trade}/${d.name} → ${d.key}`);
      }
    }
  });
  it('knows a "before" folder, and does not take a before/after folder for one', () => {
    for (const n of ['Trước khi làm', 'Ảnh trước', 'BEFORE', 'before pics']) expect(isBeforeDir(n)).toBe(true);
    for (const n of ['Trước sau', 'Before after', 'Thành phẩm', '', null]) expect(isBeforeDir(n)).toBe(false);
  });
  it('moving a file replaces where it was said to belong and keeps the day it was shot for', () => {
    expect(movedFlags(['face', 'in:result', 'dir:Thành phẩm', 'day:01-05'], 'Khuyến mãi', 'promo')).toEqual(['face', 'day:01-05', 'in:promo', 'dir:Khuyến mãi']);
    const defs = foldersFor('NAIL');
    expect(folderOfItem({ category: 'result', flags: movedFlags(['in:result', 'dir:Thành phẩm'], 'Khách hàng', null) }, defs)).toBe('customer');
    expect(folderOfItem({ category: 'promo', flags: movedFlags(['dir:Khách hàng'], 'Khuyến mãi', 'promo') }, defs)).toBe('promo');
  });
});
