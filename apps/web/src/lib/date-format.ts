/** rt350: the one date helper the ported AI Video editor uses ("07/12 15:52"). */
export type DateLike = string | number | Date | null | undefined;
export function fmtDateTime(v: DateLike): string {
  if (v === null || v === undefined || v === '') return '';
  const d = v instanceof Date ? v : new Date(v);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
