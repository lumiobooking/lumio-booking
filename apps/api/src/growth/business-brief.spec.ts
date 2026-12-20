import { briefReady, cleanBrief, needsBrief, tradeWithBrief } from './business-brief';
import { gateFor } from './growth.service';
import { contentCalendar } from './content-calendar';
import { contentMix } from './content-mix';
import { tradeChannels } from './playbook';

const AKITA = cleanBrief({
  products: ['Tùng La Hán Nhật Bản cổ thụ', 'Thông đen, đèn đá', 'Thi công, cẩu lắp, trồng cây'],
  price: 'premium', buyers: ['person', 'architect', 'business', 'nope'], action: 'viewing', project: true,
  peaks: ['Trước Tết'], keywords: ['Tùng La Hán Nhật Bản', 'tùng la hán cổ thụ'], places: ['Hà Nội', 'Hải Phòng', 'TP.HCM'],
});

describe('rt536 — the business brief', () => {
  it('cleans what the team typed', () => {
    expect(AKITA.buyers).toEqual(['person', 'architect', 'business']);
    expect(AKITA.keywords).toEqual(['tùng la hán nhật bản', 'tùng la hán cổ thụ']);
    expect(briefReady(AKITA)).toBe(true);
    expect(briefReady(cleanBrief({ products: ['x'] }))).toBe(false);
    expect(cleanBrief({ price: 'luxury', action: 'fly' })).toMatchObject({ price: null, action: null });
  });

  it('a premium garden gets its own route; a nail salon is never asked', () => {
    expect(tradeWithBrief('GARDEN', AKITA)).toBe('GARDEN_PRO');
    expect(tradeWithBrief('GARDEN', cleanBrief({ price: 'budget' }))).toBe('GARDEN');
    expect(tradeWithBrief('NAIL', AKITA)).toBe('NAIL');
    expect(needsBrief('NAIL')).toBe(false);
    expect(gateFor('GARDEN', null).ok).toBe(false);
    expect(gateFor('GARDEN_PRO', AKITA).ok).toBe(true);
    expect(gateFor('SERVICE', AKITA).ok).toBe(true);
    expect(gateFor('NAIL', null).ok).toBe(true);
  });

  it('the route speaks to villa owners and architects — no Noel, no salon words, no small-plant talk', () => {
    const cal = contentCalendar({
      trade: 'GARDEN_PRO', services: AKITA.products, monthStart: '2026-12-01', daysInMonth: 31, today: '2026-12-01', region: 'VN',
      perWeek: 4, posted: {}, has: { facebook: true, instagram: true, tiktok: false, youtube: true, gbp: true, website: true, sms: true }, assets: 10, clips: 3,
    } as never);
    const text = JSON.stringify(cal.days.map((d) => [d.title, d.show, d.value, d.measure]));
    expect(/Giáng sinh|Noel|thợ|tiệm làm đẹp|ship cây|cây cảnh văn phòng|hợp mệnh|Book Now/i.test(text)).toBe(false);
    expect(text).toMatch(/[Đđ]ặt lịch xem cây/);
    expect(/menu|Winter Special|Cây mùa đông/.test(text)).toBe(false);
    expect(cal.theme.offer).not.toMatch(/Noel|Christmas/);
    expect(contentMix('GARDEN_PRO' as never, true).pillars[0].label).toBe('Hồ sơ từng cây');
  });

  it('channels: search by tree name, website, video, the viewing, architects', () => {
    const t = tradeChannels('retail', { pro: true, architects: true, websites: 1, byChannel: {}, gbp: null, gbpConnected: true, googleAds: false, metaAds: false, posts: 0, tiktok: false, sms: 0, loyaltyOn: false } as never);
    const keys = t.rows.map((r) => r.key);
    expect(keys).toEqual(expect.arrayContaining(['web', 'youtube', 'architect', 'booking', 'gads']));
    expect(t.rows.find((r) => r.key === 'booking')!.name).toBe('Đặt lịch xem cây');
    expect(keys).not.toContain('loyalty');
  });
});
