/**
 * rt698 — "Sửa chỗ sai": what the staff see after asking the machine to correct one detail of a design.
 * (The correcting itself is the API's — content/design-fix.ts. This is only how its answer is said.) Pure.
 */
export interface FixResult { ok: boolean; understood?: string; applied?: string[]; skipped?: string[]; cannot?: string }

/** The request as it is sent: one tidy sentence, or null when it is too short to mean anything. */
export function fixPrompt(text: string): string | null { const t = text.replace(/\s+/g, ' ').trim().slice(0, 500); return t.length >= 4 ? t : null; }

/** What to tell the person: what was corrected, what was not and why — and, when nothing was, that the post is untouched. */
export function fixNote(r: FixResult, drawWhy?: string | null): { good: boolean; head: string; lines: string[]; warn: string[] } {
  const applied = (r.applied ?? []).filter(Boolean); const warn = [...(r.skipped ?? []), ...(r.cannot ? [r.cannot] : [])].filter(Boolean);
  if (!r.ok || !applied.length) return { good: false, head: 'Máy chưa sửa gì. Bài và thiết kế được giữ nguyên.', lines: [], warn: warn.length ? warn : ['Ghi rõ chỗ sai và muốn sửa thành gì, ví dụ: đổi "Pedcure" thành "Pedicure".'] };
  if (drawWhy) return { good: false, head: 'Máy đã ghi phần sửa nhưng chưa dựng lại được ngay.', lines: applied, warn: [...warn, drawWhy] };
  return { good: true, head: 'Đã sửa đúng chỗ này, giữ nguyên thiết kế.', lines: applied, warn };
}
