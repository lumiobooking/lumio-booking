import { staleBuild } from './build-check';
import { readFileSync } from 'fs';
import { join } from 'path';

describe('rt703 — a page left open after a deploy says so', () => {
  it('the same commit (short or long) is not stale; another commit is; a local build or a missing answer says nothing', () => {
    expect(staleBuild('64402fc1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7', '64402fc')).toBe(false); expect(staleBuild('64402fc', '64402fc')).toBe(false);
    expect(staleBuild('1a12524aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '64402fc')).toBe(true);
    expect(staleBuild('1798343909361', '64402fc')).toBe(false); expect(staleBuild('64402fc', 'dev')).toBe(false); expect(staleBuild(null, '64402fc')).toBe(false); expect(staleBuild('64402fc', undefined)).toBe(false);
  });
  it('the post window checks it and offers to reload before a design is done again', () => {
    const src = readFileSync(join(__dirname, '..', 'components', 'PostDetailModal.tsx'), 'utf8');
    expect(src).toContain('staleBuild('); expect(src).toMatch(/Tải lại trang/); expect(src).toContain('location.reload');
  });
});
