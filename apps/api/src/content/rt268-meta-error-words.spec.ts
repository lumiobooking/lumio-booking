/**
 * rt268 — "Facebook/Instagram không nhận được file này" was shown for errors
 * that had nothing to do with the file (Graph's "Unsupported post request" is
 * about the account). Each cause now gets its own sentence.
 */
import { explainMetaError } from './social-publish';

describe('rt268 Meta error sentences', () => {
  it('"Unsupported post request" points at the account link, not the photo', () => {
    const t = explainMetaError('instagram: (#100) Unsupported post request. Object with ID \'1784\' does not exist, cannot be loaded due to missing permissions, or does not support this operation.')!;
    expect(t).toMatch(/không phải lỗi ảnh/);
    expect(t).not.toMatch(/không nhận được file/);
  });
  it('an aspect-ratio refusal says which ratios Instagram takes and that a 9:16 video cannot sit in a carousel', () => {
    const t = explainMetaError('instagram: (#36003) The aspect ratio is not supported. (2207009)')!;
    expect(t).toMatch(/4:5/);
    expect(t).toMatch(/9:16/);
  });
  it('a genuinely unsupported file still gets the file sentence', () => {
    expect(explainMetaError('instagram: Only photo or video can be accepted as media_type')).toMatch(/không nhận được file/);
  });
});
