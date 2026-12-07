/** The guest check's printer text, read line by line for the on-screen copy. Pure. */
import { QR_LINE } from './vietqr';

const TWO_COL = /^(.*?\S)\s{2,}(\S(?:.*\S)?)$/;
const TITLE = /^(HÓA ĐƠN|HOÁ ĐƠN|SALES RECEIPT|PHIẾU TÍNH TIỀN|PHIẾU TẠM TÍNH|BÀN |MANG VỀ|GUEST CHECK|TABLE )/i;

/** rt293: "[[ROW:a<TAB>b…]]" — a line in columns (see the API's print-devices.logic ROW_LINE). */
export const ROW_LINE = /^\[\[ROW([!+]?):(.*)\]\]$/;

/** rt352: a dish in the ruled table — name | qty | unit | price | amount ('!' = the header). */
export const GRID_LINE = /^\[\[GRID(!?):(.*)\]\]$/;

/** rt295: the boxed table + title, and the transfer details beside the QR. */
export const HEAD_LINE = /^\[\[HEAD:(.*)\]\]$/;
export const QRTEXT_LINE = /^\[\[QRTEXT:(.*)\]\]$/;

type SlipRow = { kind: 'rule' | 'qr' | 'line' | 'cols' | 'head' | 'grid'; head?: boolean; text: string; right?: string; cells?: string[]; side?: string[]; centre?: boolean; size?: 'title' | 'bold' | 'normal' };

export function slipRows(text: string): SlipRow[] {
  const rows = slipRowsRaw(text);
  const out: SlipRow[] = [];
  for (const r of rows) {
    if (r.kind === 'line' && r.text.startsWith('\u0000QT')) {
      const prev = out[out.length - 1];
      if (prev && prev.kind === 'qr') prev.side = r.cells;
      else for (const l of r.cells ?? []) out.push({ kind: 'line', text: l, centre: true, size: 'normal' });
      continue;
    }
    out.push(r);
  }
  return out;
}

function slipRowsRaw(text: string): SlipRow[] {
  const lines = String(text ?? '').replace(/\r/g, '').split('\n').map((l) => l.replace(/\s+$/, ''));
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  // Centred the way the printer decides it: as much space on the left as on the right.
  const cols = Math.max(32, Math.min(48, lines.reduce((m, l) => (QR_LINE.test(l) || ROW_LINE.test(l) || GRID_LINE.test(l) || HEAD_LINE.test(l) || QRTEXT_LINE.test(l) ? m : Math.max(m, l.length)), 0)));
  let first = true;
  return lines.map((l) => {
    const qr = QR_LINE.exec(l);
    if (qr) return { kind: 'qr' as const, text: qr[1] };
    const hd = HEAD_LINE.exec(l);
    if (hd) { first = false; const [box, ...rest] = hd[1].split('\t'); return { kind: 'head' as const, text: box ?? '', cells: rest, size: 'title' as const }; }
    const qt = QRTEXT_LINE.exec(l);
    if (qt) return { kind: 'line' as const, text: '\u0000QT', cells: qt[1].split('\t') };
    const gr = GRID_LINE.exec(l);
    if (gr) {
      first = false;
      const [name = '', ...rest] = gr[2].split('\t');
      return { kind: 'grid' as const, text: name, cells: rest.slice(0, 4), head: !!gr[1], size: gr[1] ? 'bold' as const : 'normal' as const };
    }
    const cr = ROW_LINE.exec(l);
    if (cr) {
      first = false;
      const cells = cr[2].split('\t');
      const size = cr[1] === '+' ? 'title' as const : cr[1] ? 'bold' as const : 'normal' as const;
      if (cells.length >= 3) return { kind: 'cols' as const, text: cells[0], cells: cells.slice(1, 4), size };
      return { kind: 'line' as const, text: cells[0] ?? '', right: cells[1], size };
    }
    // rt352c: a row of dots is a dotted rule between the bill's sections.
    if (/^\s*([-=_]{8,}|\.{8,})\s*$/.test(l)) return { kind: 'rule' as const, text: l.trim().startsWith('.') ? '.' : '' };
    const body = l.trim();
    const lead = l.length - l.trimStart().length;
    const centre = !!body && lead >= 2 && [cols, 32, 48].some((w) => Math.abs(lead - (w - lead - body.length)) <= 2);
    const size = body && first ? 'title' : centre && TITLE.test(body) ? 'title' : /^(TỔNG|TOTAL)/i.test(body) ? 'bold' : 'normal';
    if (body) first = false;
    const m = !centre ? TWO_COL.exec(l) : null;
    return m && /\d/.test(m[2]) ? { kind: 'line' as const, text: m[1], right: m[2], size } : { kind: 'line' as const, text: centre ? body : l, centre, size };
  });
}

