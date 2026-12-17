/**
 * rt485 — one look for the client document ("Đánh giá · Chiến lược · Báo cáo").
 *
 * It is a document, not a dashboard: one sheet of paper, ruled lines instead of
 * cards, a serif for titles and figures, ink colours, and a status written as a
 * word beside a small square instead of a coloured pill. Every part of the
 * document takes its colours and its frame from here so they cannot drift.
 */
import type { CSSProperties } from 'react';

export const D = {
  ink: '#1c1b19', mute: '#57534c', faint: '#8b867c', line: '#e3ded3', soft: '#f6f3ec', panel: '#fff',
  go: '#1e6a43', goBg: '#eef5ef', warn: '#96560f', warnBg: '#fbf5e6', bad: '#a5301e', badBg: '#fbefec',
  blue: '#1f2d5e', blueBg: '#eef0f5', grey: '#cfc9bc',
};
/** titles and figures; the body stays in the app's face */
export const serif = 'var(--font-doc), Georgia, "Times New Roman", serif';
/** a frame on the sheet: hairline, square corners */
export const docBox: CSSProperties = { background: D.panel, border: `1px solid ${D.line}`, borderRadius: 3 };
/** a block title inside the document */
export const docH3: CSSProperties = { fontFamily: serif, fontSize: 20, fontWeight: 600, lineHeight: 1.3, margin: 0, letterSpacing: '-0.005em' };
/** a figure */
export const docNum: CSSProperties = { fontFamily: serif, fontWeight: 600, fontVariantNumeric: 'tabular-nums lining-nums', lineHeight: 1.1 };
/** the small label above a group */
export const docLabel: CSSProperties = { fontSize: 12, fontWeight: 600, letterSpacing: '.06em', textTransform: 'uppercase', color: D.faint };

/** A status: a small square and a word, in ink. */
export function Mark({ t, c }: { t: string; c: string }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600, color: c, whiteSpace: 'nowrap' }}>
      <i style={{ width: 7, height: 7, background: c, borderRadius: 1, flex: 'none' }} />{t}
    </span>
  );
}
