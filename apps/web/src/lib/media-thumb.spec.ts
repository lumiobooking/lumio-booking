import { thumbOf } from './media-thumb';
describe('rt748 the picture shown for a file a shop sent', () => {
  const view = 'https://drive.google.com/file/d/10T5_LstSi_hbXD--7xGBZrNAsZk-mCe-/view'; const small = 'https://drive.google.com/thumbnail?id=10T5_LstSi_hbXD--7xGBZrNAsZk-mCe-&sz=w800';
  it('a Drive page is never used as a picture', () => { expect(thumbOf({ url: view, kind: 'image' })).toBe(small); expect(thumbOf({ url: view, kind: 'video' })).toBe(small); expect(thumbOf({ url: 'https://files.x/a.mp4', kind: 'video', driveUrl: view })).toBe(small); });
  it('its own small picture first; a photo on our host as it is; a clip with neither has none', () => { expect(thumbOf({ url: view, kind: 'image', thumbUrl: 'https://t/1' })).toBe('https://t/1'); expect(thumbOf({ url: 'https://files.x/a.jpg', kind: 'image' })).toBe('https://files.x/a.jpg'); expect(thumbOf({ url: 'https://files.x/a.mp4', kind: 'video' })).toBeNull(); });
  it('an address that only looks like Drive is left alone', () => { for (const u of ['https://drive.google.com.evil.io/file/d/10T5_LstSi_hbXD/view', 'not a url']) expect(thumbOf({ url: u, kind: 'image' })).toBe(u); });
});
