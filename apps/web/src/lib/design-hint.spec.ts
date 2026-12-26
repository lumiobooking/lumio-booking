/**
 * rt688 — what the hint panel sends to be learned. The rule is repeated here (the panel is a .tsx file the web test
 * runner does not load): pictures → kind 'photo'; a clip → frames with no kind (the server reads it as a video);
 * words only → kind 'text', and too few words → nothing is sent.
 */
function hintBody(note: string, frames: string[], fromVideo: boolean) {
  const n = note.replace(/\s+/g, ' ').trim().slice(0, 300);
  if (frames.length) return { ...(fromVideo ? {} : { kind: 'photo' as const }), frames, note: n, hint: true as const };
  return n.length >= 8 ? { kind: 'text' as const, note: n, hint: true as const } : null;
}
import { readFileSync } from 'fs';
import { join } from 'path';

describe('rt688 hintBody', () => {
  it('pictures, a clip, words — and nothing for a hint too short to mean anything', () => {
    expect(hintBody('  chữ to   ở trên ', ['f1'], false)).toEqual({ kind: 'photo', frames: ['f1'], note: 'chữ to ở trên', hint: true });
    expect(hintBody('', ['f1', 'f2'], true)).toEqual({ frames: ['f1', 'f2'], note: '', hint: true });
    expect(hintBody('nền sáng, ít chữ', [], false)).toEqual({ kind: 'text', note: 'nền sáng, ít chữ', hint: true });
    expect(hintBody('đẹp', [], false)).toBeNull();
  });
  it('is the same rule the panel ships', () => {
    const src = readFileSync(join(__dirname, '../components/DesignHint.tsx'), 'utf8');
    expect(src).toContain("if (frames.length) return { ...(fromVideo ? {} : { kind: 'photo' as const }), frames, note: n, hint: true };");
    expect(src).toContain("return n.length >= 8 ? { kind: 'text', note: n, hint: true } : null;");
  });
});
