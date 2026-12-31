/** rt749 — do these first bytes open a clip? MP4/MOV/M4V/3GP: a known box name after its length; WebM: its own mark. Pure. */
export function clipHead(b: Buffer): boolean {
  if (b.length < 12) return false;
  return b.readUInt32BE(0) === 0x1a45dfa3 || ['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip', 'pnot'].includes(b.toString('latin1', 4, 8));
}
