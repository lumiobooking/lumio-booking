// =====================================================================
// PHÂN TÍCH LỜI NÓI: tìm khoảng im lặng, từ đệm ("ờ", "à", "ừm"…), nói lặp / nói vấp
// từ mốc thời gian từng từ. Kết quả là GỢI Ý cho AI và là lý do hiển thị cho nhân viên —
// tiếng Việt có từ láy ("từ từ", "xinh xinh") nên lặp từ không tự động bị cắt.
// =====================================================================

export type TWord = { text: string; startMs: number; endMs: number; conf?: number };
export type Range = { inMs: number; outMs: number };
export type SourceTranscript = { sourceId: string; durationMs: number; words: TWord[] };

const FILLERS = new Set(["ờ", "ờm", "ờ ờ", "à", "ừm", "ừ", "ưm", "ùm", "ơ", "hừm", "ậm", "ầm", "ừa", "ò", "ư", "hử", "hmm", "um", "uh", "uhm", "umm", "er", "erm", "ah", "eh"]);

/** Chuẩn hoá 1 từ để so sánh: chữ thường, bỏ dấu câu (giữ chữ có dấu tiếng Việt và số). */
export const normToken = (t: string) => t.toLowerCase().normalize("NFC").replace(/[^\p{L}\p{N}%]+/gu, "");
export const isFiller = (t: string) => FILLERS.has(normToken(t));

export type Analysis = {
  /** khoảng im lặng (kể cả đầu / cuối file) */
  silences: Range[];
  /** chỉ số các từ đệm */
  fillers: number[];
  /** chỉ số từ bị lặp (từ đứng trước trong cặp lặp) */
  repeats: number[];
  /** đoạn nên giữ (đã bỏ im lặng + từ đệm) — gợi ý ban đầu cho AI */
  keep: Range[];
  speechMs: number;
};

export function analyzeTranscript(t: SourceTranscript, opts: { silenceMs?: number; padMs?: number } = {}): Analysis {
  const silenceMs = opts.silenceMs ?? 550;
  const pad = opts.padMs ?? 90;
  const words = t.words;
  const silences: Range[] = [];
  const fillers: number[] = [];
  const repeats: number[] = [];
  if (!words.length) return { silences: t.durationMs > 0 ? [{ inMs: 0, outMs: t.durationMs }] : [], fillers, repeats, keep: [], speechMs: 0 };

  if (words[0].startMs > 300) silences.push({ inMs: 0, outMs: words[0].startMs });
  for (let i = 0; i < words.length; i++) {
    if (isFiller(words[i].text)) fillers.push(i);
    const next = words[i + 1];
    if (!next) continue;
    if (next.startMs - words[i].endMs >= silenceMs) silences.push({ inMs: words[i].endMs, outMs: next.startMs });
    const a = normToken(words[i].text);
    if (a && a === normToken(next.text) && !isFiller(words[i].text)) repeats.push(i);
  }
  const last = words[words.length - 1];
  if (t.durationMs - last.endMs > 300) silences.push({ inMs: last.endMs, outMs: t.durationMs });

  // đoạn giữ: các từ liền nhau (không phải từ đệm), tách ở khoảng im lặng
  const fillerSet = new Set(fillers);
  const keep: Range[] = [];
  let cur: Range | null = null;
  let prevEnd = -1;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (fillerSet.has(i)) {
      if (cur) keep.push(cur);
      cur = null;
      continue;
    }
    if (cur && w.startMs - prevEnd >= silenceMs) {
      keep.push(cur);
      cur = null;
    }
    if (!cur) cur = { inMs: w.startMs, outMs: w.endMs };
    else cur.outMs = w.endMs;
    prevEnd = w.endMs;
  }
  if (cur) keep.push(cur);
  // nới mép cho tự nhiên, không chồng nhau, không vượt file
  const padded = keep.map((r) => ({ inMs: Math.max(0, r.inMs - pad), outMs: Math.min(t.durationMs, r.outMs + pad) }));
  for (let i = 1; i < padded.length; i++) {
    if (padded[i].inMs < padded[i - 1].outMs) {
      const mid = Math.round((keep[i - 1].outMs + keep[i].inMs) / 2);
      padded[i - 1].outMs = mid;
      padded[i].inMs = mid;
    }
  }
  const cleaned = padded.filter((r) => r.outMs - r.inMs >= 200);
  return { silences, fillers, repeats, keep: cleaned, speechMs: cleaned.reduce((n, r) => n + (r.outMs - r.inMs), 0) };
}

/** Transcript dạng gọn cho AI: mỗi từ 1 dòng "i|start|end|chữ" (+ dấu ~ nếu là từ đệm, = nếu lặp từ sau). */
export function transcriptForPrompt(t: SourceTranscript, a: Analysis): string {
  const f = new Set(a.fillers);
  const r = new Set(a.repeats);
  return t.words.map((w, i) => `${i}|${w.startMs}|${w.endMs}|${w.text}${f.has(i) ? " ~" : ""}${r.has(i) ? " =" : ""}`).join("\n");
}
