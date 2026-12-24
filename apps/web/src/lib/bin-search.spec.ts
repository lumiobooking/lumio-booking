import { binMatch, plain } from './bin-search';

describe('rt634 finding a file in the library', () => {
  const a = { subject: 'Thợ đang làm pedicure cho khách', mediaType: 'video', flags: ['face', 'dir:Hậu trường'], reason: null };
  it('an empty search keeps everything', () => { expect(binMatch('  ', a)).toBe(true); });
  it('ignores accents and case', () => { expect(binMatch('PEDICURE khach', a)).toBe(true); expect(binMatch('hau truong', a)).toBe(true); expect(plain('Đường')).toBe('duong'); });
  it('needs every word', () => { expect(binMatch('pedicure gel', a)).toBe(false); });
  it('finds by kind of file and by the kind label', () => {
    expect(binMatch('video', a)).toBe(true); expect(binMatch('ảnh', a)).toBe(false);
    expect(binMatch('quy trình', a, 'Quy trình')).toBe(true);
  });
});
