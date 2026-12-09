import { pickVoice } from './speak';

describe('rt378b read aloud in the right language', () => {
  const en = { lang: 'en-US', name: 'Microsoft David', default: true };
  it('never hands Vietnamese text to an English voice', () => {
    expect(pickVoice([en], 'vi-VN')).toBeNull();
  });
  it('finds a Vietnamese voice however the device writes its language', () => {
    expect(pickVoice([en, { lang: 'vi_VN', name: 'An' }], 'vi-VN')?.name).toBe('An');
    expect(pickVoice([en, { lang: 'vi', name: 'Linh' }], 'vi-VN')?.name).toBe('Linh');
  });
  it('prefers a natural / online voice', () => {
    expect(pickVoice([{ lang: 'vi-VN', name: 'Microsoft An' }, { lang: 'vi-VN', name: 'Microsoft HoaiMy Online (Natural)' }], 'vi-VN')?.name).toBe('Microsoft HoaiMy Online (Natural)');
  });
});
