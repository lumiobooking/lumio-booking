import { analyzeTranscript, type Range, type TWord } from "@/lib/ai-video/analyze";

// =====================================================================
// CHẾ ĐỘ "LÀM SẠCH – KÊNH CÁ NHÂN": GIỮ ĐỦ NỘI DUNG, chỉ bỏ khoảng lặng, tiếng đệm, câu nói hỏng / nói lại.
// Cắt do MÁY TÍNH làm theo mốc từng chữ (chính xác, không phụ thuộc AI); AI chỉ chỉ ra thêm các khúc
// "nói hỏng rồi nói lại", cụm đệm kiểu "kiểu như là", "nói chung là" (dropRanges) và lo phần chữ, nhạc, minh hoạ.
// Hàm thuần — kiểm thử được.
// =====================================================================

export type CleanLevel = "tight" | "normal";
export const CLEAN_OPTS: Record<CleanLevel, { silenceMs: number; padMs: number }> = {
  // nhịp nhanh kiểu vlog / TikTok: cắt mọi chỗ ngừng từ 0,28 giây
  tight: { silenceMs: 280, padMs: 60 },
  // nhịp tự nhiên: giữ chỗ ngừng ngắn để lấy hơi
  normal: { silenceMs: 520, padMs: 110 },
};
export const levelOfMode = (mode: string | null | undefined): CleanLevel | null => (mode === "clean_tight" ? "tight" : mode === "clean_normal" ? "normal" : null);

/** Bỏ các khoảng `drops` khỏi danh sách đoạn giữ (chia đôi đoạn nếu khoảng bỏ nằm giữa). */
export function subtractRanges(keep: Range[], drops: Range[]): Range[] {
  let out = keep.map((r) => ({ ...r }));
  for (const d of drops) {
    if (d.outMs <= d.inMs) continue;
    const next: Range[] = [];
    for (const r of out) {
      if (d.outMs <= r.inMs || d.inMs >= r.outMs) next.push(r);
      else {
        if (d.inMs > r.inMs) next.push({ inMs: r.inMs, outMs: d.inMs });
        if (d.outMs < r.outMs) next.push({ inMs: d.outMs, outMs: r.outMs });
      }
    }
    out = next;
  }
  return out;
}

/** Đoạn giữ của 1 file khi làm sạch: bỏ im lặng + tiếng đệm (máy) + các khúc AI chỉ ra; nối lại khe quá nhỏ, bỏ mẩu vụn. */
export function cleanKeeps(words: TWord[], durationMs: number, level: CleanLevel, drops: Range[] = []): Range[] {
  const o = CLEAN_OPTS[level];
  const a = analyzeTranscript({ sourceId: "x", durationMs, words }, { silenceMs: o.silenceMs, padMs: o.padMs });
  const cut = subtractRanges(a.keep, drops);
  const merged: Range[] = [];
  for (const r of cut) {
    const prev = merged[merged.length - 1];
    // khe < 80ms nghe như liền mạch -> nối luôn (đỡ 1 chỗ cắt)
    if (prev && r.inMs - prev.outMs < 80) prev.outMs = Math.max(prev.outMs, r.outMs);
    else merged.push({ ...r });
  }
  return merged.filter((r) => r.outMs - r.inMs >= 260);
}

export type CleanScene = { role: "hook" | "body" | "outro"; label: string; clips: Array<{ source: number; startMs: number; endMs: number }> };

/**
 * Gom các đoạn giữ (theo thứ tự file, thứ tự thời gian) thành cảnh ~30-45 giây (tối đa 60 cảnh, 60 đoạn / cảnh)
 * để timeline gọn; nhãn cảnh = vài chữ đầu của cảnh.
 */
export function cleanScenes(perSource: Array<{ index: number; keeps: Range[]; words: TWord[] }>): CleanScene[] {
  const all = perSource.flatMap((s) => s.keeps.map((r) => ({ source: s.index, r, words: s.words })));
  const total = all.reduce((n, x) => n + (x.r.outMs - x.r.inMs), 0);
  const target = Math.max(30_000, total / 55);
  const scenes: CleanScene[] = [];
  let cur: CleanScene | null = null;
  let curMs = 0;
  for (const x of all) {
    if (!cur || curMs >= target || cur.clips.length >= 60) {
      const first = x.words.filter((w) => w.startMs >= x.r.inMs - 20 && w.startMs < x.r.outMs).slice(0, 8).map((w) => w.text).join(" ");
      cur = { role: "body", label: first.slice(0, 120) || `Đoạn ${scenes.length + 1}`, clips: [] };
      scenes.push(cur);
      curMs = 0;
    }
    cur.clips.push({ source: x.source, startMs: Math.round(x.r.inMs), endMs: Math.round(x.r.outMs) });
    curMs += x.r.outMs - x.r.inMs;
  }
  if (scenes.length) {
    scenes[0].role = "hook";
    if (scenes.length > 1) scenes[scenes.length - 1].role = "outro";
  }
  return scenes.slice(0, 60);
}

/** Phóng gần xen kẽ ở mỗi chỗ cắt (jump cut) để người xem không thấy giật hình: 1 → 1,08 → 1,04 → 1 … */
export const jumpZoomAt = (segIndex: number) => [1, 1.08, 1.04][segIndex % 3];
