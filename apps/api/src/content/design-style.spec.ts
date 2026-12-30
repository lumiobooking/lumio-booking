import { accentFor, cleanFraming, INDUSTRY_STYLES, layoutFor, leadRank, lookFor, placeFor, styleFor } from './design-style';
import { designSpecFor, fallbackHeadline, parseAssetReading, planSlots, weekSlots, DEFAULT_SETTINGS, type Asset } from './autopilot';

/** rt367: every design follows the trade's house style and the picture's composition. */
describe('rt367 design by trade', () => {
  it('every trade Lumio sells has a house style with its own call to action in three languages', () => {
    for (const key of ['NAIL', 'LASH', 'HAIR', 'SPA', 'MASSAGE', 'DENTAL', 'RESTAURANT', 'FAST_FOOD', 'CAFE', 'REAL_ESTATE', 'SERVICE']) {
      const st = INDUSTRY_STYLES[key];
      expect(st).toBeDefined();
      expect(st.cta.vi && st.cta.en && st.cta.fr).toBeTruthy();
      expect(st.layouts.length).toBeGreaterThan(0);
      expect(st.accent).toMatch(/^#[0-9a-f]{6}$/i);
    }
    expect(styleFor('unknown').key).toBe('SERVICE'); // rt738: never "Book your nails" on a trade we do not know
    expect(styleFor('').key).toBe('NAIL'); expect(styleFor('SALON').key).toBe('NAIL');
    expect(styleFor('restaurant').key).toBe('RESTAURANT');
  });

  it('trades differ where it matters: a spa is slow and quiet, fast food is quick and loud', () => {
    const spa = styleFor('SPA'); const ff = styleFor('FAST_FOOD');
    expect(spa.photoHold).toBeGreaterThan(ff.photoHold);
    expect(spa.motion).toBeLessThan(ff.motion);
    expect(spa.mood).toBe('calm'); expect(ff.mood).toBe('upbeat');
    expect(spa.transition).toBe('fade'); expect(ff.transition).toBe('zoom');
    expect(styleFor('RESTAURANT').cta.vi).toBe('Đặt bàn ngay');
    expect(styleFor('DENTAL').cta.en).toBe('Book a visit');
  });

  it('reads the AI composition safely; anything missing means "subject in the middle"', () => {
    expect(cleanFraming({ focus: [0.3, 0.8], tone: 'dark', shot: 'closeup' })).toEqual({ fx: 0.3, fy: 0.8, tone: 'dark', shot: 'closeup' });
    expect(cleanFraming({ focus: [7, -2], tone: 'neon', shot: 'drone' })).toEqual({ fx: 1, fy: 0, tone: 'light', shot: 'other' });
    expect(cleanFraming({})).toEqual({ fx: 0.5, fy: 0.5, tone: 'light', shot: 'other' });
    expect(cleanFraming(null)).toBeNull();
    const r = parseAssetReading('{"category":"food","subject":"phở bò","quality":8,"flags":[],"focus":[0.5,0.7],"tone":"dark","shot":"closeup"}');
    expect(r?.framing).toEqual({ fx: 0.5, fy: 0.7, tone: 'dark', shot: 'closeup' });
  });

  it('the words go where the subject is not', () => {
    expect(placeFor({ fx: 0.5, fy: 0.75, tone: 'light', shot: 'closeup' })).toBe('top');
    expect(placeFor({ fx: 0.5, fy: 0.3, tone: 'light', shot: 'closeup' })).toBe('bottom');
    expect(placeFor(null)).toBe('bottom');
  });

  it('layouts rotate in the trade\'s own set; a before/after keeps a band; dark busy close-ups never get loose type', () => {
    const hair = styleFor('HAIR');
    expect([0, 1, 2].map((i) => layoutFor(hair, null, i))).toEqual(['scrim', 'band', 'card']);
    expect(layoutFor(hair, { fx: 0.5, fy: 0.5, tone: 'light', shot: 'before_after' }, 0)).toBe('band');
    expect(layoutFor(styleFor('SPA'), { fx: 0.5, fy: 0.5, tone: 'light', shot: 'before_after' }, 0)).toBe('card');
    expect(layoutFor(styleFor('LASH'), { fx: 0.5, fy: 0.5, tone: 'dark', shot: 'closeup' }, 0)).toBe('scrim');
    expect(lookFor('band', null)).toBe('bold');
    expect(lookFor('editorial', { fx: 0.5, fy: 0.5, tone: 'dark', shot: 'wide' })).toBe('dark');
  });

  it('the salon\'s own colour wins; otherwise the trade\'s', () => {
    expect(accentFor(styleFor('CAFE'), '#112233')).toBe('#112233');
    expect(accentFor(styleFor('CAFE'), 'pink')).toBe(styleFor('CAFE').accent);
  });

  it('the spec carries the house style: a restaurant cover says "Reserve a table", in its layout, clear of the dish', () => {
    const spec = designSpecFor({ kind: 'photo', assetIds: ['a'] }, 0, {
      headline: 'Phở tái nạm', lang: 'en', accent: '', salon: 'Phở 99', link: 'x.com/b',
      style: styleFor('RESTAURANT'), framing: { fx: 0.4, fy: 0.72, tone: 'dark', shot: 'closeup' },
    });
    expect(spec).toMatchObject({
      kind: 'photo', sub: 'Reserve a table', industry: 'RESTAURANT', layout: 'scrim', look: 'dark', place: 'top',
      type: 'editorial', transition: 'zoom', mood: 'warm', accent: styleFor('RESTAURANT').accent, focus: [0.4, 0.72],
    });
    // older callers without a style keep today's spec exactly
    expect(designSpecFor({ kind: 'photo', assetIds: ['a'] }, 0, { headline: 'H', lang: 'en', accent: '', salon: 'S', link: '' }).industry).toBeUndefined();
  });

  it('a fallback headline uses the trade\'s words — no nails for a restaurant or a hair salon', () => {
    expect(fallbackHeadline('result', 'vi', 'NAIL')).toBe('Móng mới tuần này');
    expect(fallbackHeadline('result', 'vi', 'HAIR')).toBe('Kiểu tóc mới tuần này');
    expect(fallbackHeadline('result', 'en', 'RESTAURANT')).toBe('On the table today');
    expect(fallbackHeadline('result', 'fr', 'LASH')).toBe('Nouveaux cils de la semaine');
    expect(fallbackHeadline('team', 'en', 'DENTAL')).toBe('Meet the team');
  });

  it('the lead picture is the kind the trade leads with, among the good ones', () => {
    const tz = 'America/Phoenix';
    const slots = weekSlots('2026-12-14', { ...DEFAULT_SETTINGS, perWeek: 3 }, tz, new Date('2026-12-08T19:00:00Z'));
    const a = (id: string, category: string, quality: number): Asset => ({
      id, mediaType: 'photo', width: 1080, height: 1350, durationSec: null, phash: null, sharpness: null, category, subject: id,
      quality, flags: [], faceOk: false, status: 'ready', createdAt: new Date('2026-12-01T00:00:00Z'),
    });
    const pool = [a('room', 'interior', 9), a('dish', 'food', 8), a('blurry-dish', 'food', 5)];
    expect(planSlots(slots, pool, null, styleFor('RESTAURANT')).posts[0].assetIds[0]).toBe('dish');
    expect(planSlots(slots, pool, null, styleFor('SPA')).posts[0].assetIds[0]).toBe('room');
    // a weak picture of the right kind never beats a good one
    expect(planSlots(slots, [a('room', 'interior', 8), a('blurry-dish', 'food', 5)], null, styleFor('RESTAURANT')).posts[0].assetIds[0]).toBe('room');
    expect(leadRank(styleFor('NAIL'), 'result')).toBe(0);
  });
});

import { readSa } from './drive-sa';

describe('rt367 the Drive key as people paste it', () => {
  const key = { client_email: 'reader@lumio-drive.iam.gserviceaccount.com', private_key: '-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----\n' };
  it('reads the JSON itself, wrapped in quotes, base64-encoded, or with \\n written out', () => {
    const json = JSON.stringify(key);
    expect(readSa({ GOOGLE_SA_JSON: json }).state).toBe('ok');
    expect(readSa({ GOOGLE_SA_JSON: `'${json}'` }).state).toBe('ok');
    expect(readSa({ GOOGLE_SA_JSON: Buffer.from(json).toString('base64') }).state).toBe('ok');
    expect(readSa({ GOOGLE_SA_JSON: JSON.stringify(json) }).state).toBe('ok');
    const escaped = json.replace(/\\n/g, '\\\\n');
    const r = readSa({ GOOGLE_SA_JSON: escaped });
    expect(r.state).toBe('ok');
    expect(r.sa?.private_key).toContain('\n');
  });
  it('says what is wrong: nothing set, or set but not a key', () => {
    expect(readSa({}).state).toBe('missing');
    expect(readSa({ GOOGLE_SA_JSON: 'reader@lumio-drive.iam.gserviceaccount.com' }).state).toBe('invalid');
    expect(readSa({ GOOGLE_SA_JSON: '{"client_email":"x"}' }).state).toBe('invalid');
    expect(readSa({ GOOGLE_SA_JSON: '{"client_email":"x","private_key":"not a key"}' }).state).toBe('invalid');
  });
});

import { TREND_PACK } from './design-style';

describe('rt368 the current trend pack', () => {
  it('every design names the trend pack it follows, and carries the trade\'s touches', () => {
    expect(TREND_PACK).toBe('2026-w');
    const spec = designSpecFor({ kind: 'video', assetIds: ['a'] }, 0, { headline: 'H', lang: 'vi', accent: '', salon: 'S', link: '', style: styleFor('NAIL') });
    expect(spec.trend).toBe(TREND_PACK);
    expect(spec.fx).toEqual(['sparkle', 'scribble']);
    expect(styleFor('RESTAURANT').fx).toContain('grain');
    expect(styleFor('DENTAL').fx).toEqual([]); // a clinic stays clean
  });
});

describe('rt369 the Drive key: why it does not read, and the secret-file way', () => {
  const key = { client_email: 'reader@lumio-drive.iam.gserviceaccount.com', private_key: '-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----\n' };
  const none = () => { throw new Error('no file'); };
  it('says which problem it is, and how long the value is (never the value)', () => {
    expect(readSa({ GOOGLE_SA_JSON: '{"type": "service_acc' }, none)).toMatchObject({ state: 'invalid', problem: 'not_json', length: 21 });
    expect(readSa({ GOOGLE_SA_JSON: '{"type":"service_account"}' }, none).problem).toBe('not_a_key_file');
    expect(readSa({ GOOGLE_SA_JSON: '{"client_email":"x","private_key":"oops"}' }, none).problem).toBe('bad_private_key');
  });
  it('reads a pretty-printed file whose key line breaks arrived as real line breaks', () => {
    const broken = `{\n  "type": "service_account",\n  "client_email": "${key.client_email}",\n  "private_key": "-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----\n"\n}`;
    const r = readSa({ GOOGLE_SA_JSON: broken }, none);
    expect(r.state).toBe('ok');
    expect(r.sa?.client_email).toBe(key.client_email);
  });
  it('falls back to a Render Secret File when the variable is empty', () => {
    expect(readSa({}, () => JSON.stringify(key)).state).toBe('ok');
    expect(readSa({}, none).state).toBe('missing');
  });
});

import { driveError } from './drive-sa';

describe('rt371 Drive says what to fix', () => {
  it('turns Google answers into the owner\'s next step', () => {
    expect(driveError(403, 'Google Drive API has not been used in project 1 before or it is disabled')).toMatch(/chưa bật/);
    expect(driveError(404)).toMatch(/chưa được chia sẻ/);
    expect(driveError(403, 'The user does not have sufficient permissions')).toMatch(/chia sẻ/);
    expect(driveError(500, 'Backend Error')).toBe('Drive báo lỗi: Backend Error');
  });
});

import { driveImportPlan } from './autopilot';
import { driveRef, isDriveRef } from './drive-sa';

describe('rt373 phones\' own files from Drive are taken, not turned away', () => {
  const base = { video: false, size: 3_000_000, durationSec: null, mimeType: 'image/jpeg', hasThumb: true };
  it('an iPhone HEIC photo comes in as Google\'s JPEG rendering of it', () => {
    expect(driveImportPlan({ ...base, mimeType: 'image/heic' })).toEqual({ take: 'jpeg' });
    expect(driveImportPlan({ ...base, size: 25_000_000 })).toEqual({ take: 'jpeg' });
    expect(driveImportPlan({ ...base, mimeType: 'image/heif', hasThumb: false }).take).toBe('reject');
    expect(driveImportPlan(base)).toEqual({ take: 'copy' });
  });
  it('a short 4K clip is kept on Drive and streamed when designed; small clips are copied; only >90 s or >400 MB are turned away', () => {
    const v = { video: true, mimeType: 'video/quicktime', hasThumb: true };
    expect(driveImportPlan({ ...v, size: 180_000_000, durationSec: 25 })).toEqual({ take: 'ref' });
    expect(driveImportPlan({ ...v, size: 40_000_000, durationSec: 22 })).toEqual({ take: 'copy' });
    expect(driveImportPlan({ ...v, size: 50_000_000, durationSec: 120 }).take).toBe('reject');
    expect(driveImportPlan({ ...v, size: 500_000_000, durationSec: 60 }).take).toBe('reject');
  });
  it('a kept-on-Drive address is recognised (and is never one of Lumio\'s media-host files)', () => {
    expect(isDriveRef(driveRef('abc'))).toBe(true);
    expect(isDriveRef('https://media.lumiobooking.com/t/a.mp4')).toBe(false);
  });
});

import { judgeAsset } from './autopilot';

describe('rt374 a logo or contact card is not a post', () => {
  it('turns away a picture the AI marks as only a logo / contact info, and reads the new flag', () => {
    const a = { id: 'x', mediaType: 'photo' as const, width: 1080, height: 1350, durationSec: null, phash: null, sharpness: null, category: 'promo', subject: 'Logo tiệm', quality: 7, flags: ['logo_only'], faceOk: false, status: 'new', createdAt: new Date() };
    expect(judgeAsset(a, [])).toEqual({ status: 'rejected', reason: 'Ảnh chỉ có logo / thông tin liên hệ — không hợp làm bài đăng.' });
    expect(parseAssetReading('{"category":"promo","quality":7,"flags":["logo_only","text"]}')?.flags).toEqual(['logo_only', 'text']);
  });
});
