import { fixNote, fixPrompt } from './design-fix';
import { readFileSync } from 'fs';
import { join } from 'path';

describe('rt698 — "Sửa chỗ sai" is said plainly and kept apart from "Thiết kế lại toàn bộ"', () => {
  it('a request is one tidy sentence; a few letters are not a request', () => { expect(fixPrompt('  đổi   "a"  thành "b" ')).toBe('đổi "a" thành "b"'); expect(fixPrompt('ab')).toBeNull(); expect(fixPrompt('x'.repeat(900))!.length).toBe(500); });
  it('corrected: says what changed; nothing corrected: says the post is untouched and why', () => {
    const ok = fixNote({ ok: true, applied: ['Sửa tiêu đề: "A" → "B"'], skipped: [] }); expect(ok.good).toBe(true); expect(ok.lines).toHaveLength(1); expect(ok.head).toMatch(/giữ nguyên thiết kế/);
    const no = fixNote({ ok: false, applied: [], cannot: 'Đây là yêu cầu đổi kiểu thiết kế.' }); expect(no.good).toBe(false); expect(no.head).toMatch(/giữ nguyên/); expect(no.warn).toEqual(['Đây là yêu cầu đổi kiểu thiết kế.']);
    expect(fixNote({ ok: false }).warn[0]).toMatch(/Ghi rõ/);
    const part = fixNote({ ok: true, applied: ['x'], skipped: ['y'] }); expect(part.good).toBe(true); expect(part.warn).toEqual(['y']);
    expect(fixNote({ ok: true, applied: ['x'] }, 'Trình duyệt này không dựng được video.').good).toBe(false);
  });
  it('both post windows offer the two things separately: correct a detail, or design the whole post again', () => {
    for (const f of ['PostDetailModal.tsx', 'MachinePost.tsx']) {
      const src = readFileSync(join(__dirname, '..', 'components', f), 'utf8');
      expect(src).toContain('<DesignFix'); expect(src).toMatch(/Thiết kế lại toàn bộ/);
    }
    const box = readFileSync(join(__dirname, '..', 'components', 'DesignFix.tsx'), 'utf8');
    expect(box).toMatch(/giữ nguyên thiết kế/); expect(box).not.toMatch(/redesign\(/); // the fix box never asks for a redesign
  });
});
