import { hasFlag, stripFlags } from './no-flags';
import { designSpecFor } from './autopilot';
import * as fs from 'fs';
import * as path from 'path';

describe('rt601 — no national flag in anything Lumio writes or designs', () => {
  it('a country flag emoji is taken out of a caption, and the sentence is left tidy', () => {
    expect(stripFlags('Proudly Vietnamese-owned 🇻🇳 in Houston 🇺🇸!')).toBe('Proudly Vietnamese-owned in Houston!');
    expect(stripFlags('Chào năm mới 🇻🇳\nĐặt lịch nhé')).toBe('Chào năm mới\nĐặt lịch nhé');
    expect(stripFlags('🇨🇦 Open on Canada Day').trim()).toBe('Open on Canada Day');
  });
  it('the tagged flags (England, Scotland, Wales) and the crossed flags of Japan go too', () => {
    expect(hasFlag('🏴\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}')).toBe(true);
    expect(stripFlags('Sakura nails 🎌').trim()).toBe('Sakura nails');
  });
  it('every other emoji, and plain text, is left exactly as written', () => {
    for (const t of ['Fresh set this week 💅✨', 'Giáng sinh an lành 🎄', 'Grand opening 🚩🏁', 'No emoji at all.', '']) { expect(stripFlags(t)).toBe(t); expect(hasFlag(t)).toBe(false); }
  });
  it('the headline drawn on a design never carries one', () => {
    const spec = designSpecFor({ kind: 'photo', assetIds: ['a'] }, 0, { headline: 'Tết nails 🇻🇳', lang: 'en', accent: '#5B3FD9', salon: 'S', link: 'l' });
    expect(hasFlag(spec.headline)).toBe(false); expect(spec.headline.trim()).toBe('Tết nails');
  });
  it('the designer\'s own drawing code holds no flag emoji and draws no flag', () => {
    const lib = path.join(__dirname, '../../../web/src/lib');
    for (const f of fs.readdirSync(lib).filter((n) => /^design-.*\.ts$/.test(n) && !n.endsWith('.spec.ts'))) {
      const src = fs.readFileSync(path.join(lib, f), 'utf8');
      expect(hasFlag(src)).toBe(false);
      expect(/quốc kỳ|national flag|drawFlag|flagOf/i.test(src)).toBe(false);
    }
  });
});
