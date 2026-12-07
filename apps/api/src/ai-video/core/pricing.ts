// =====================================================================
// GIÁ CLAUDE (USD / 1 triệu token vào, ra) để ước tính chi phí AI Video — hàm thuần, kiểm thử được.
// =====================================================================

// Bảng giá chính thức platform.claude.com/docs/en/about-claude/pricing (đối chiếu 28/11/2026). Tên dài trước để khớp đúng.
const PRICE: Array<[string, number, number]> = [
  ["claude-sonnet-5-5", 2, 10],
  ["claude-opus-5-5", 4, 20],
  ["claude-haiku-5-5", 0.1, 0.5],
  ["claude-fable-5-2", 8, 40],
  ["claude-mythos-5-2", 8, 40],
  ["claude-fable-5-1", 10, 50],
  ["claude-fable-5", 10, 50],
  ["claude-opus-5", 5, 25],
  ["claude-sonnet-5", 2, 10],
  ["claude-opus-4", 5, 25],
  ["claude-sonnet-4", 3, 15],
  ["claude-haiku-4", 1, 5],
];
/** Model AI trả về thường kèm đuôi ngày (vd claude-sonnet-5-5-20261015) -> khớp theo tiền tố. AI dự phòng (Gemini) không tính ở đây. */
export const claudeCost = (model: string, tokensIn: number, tokensOut: number) => {
  const m = (model || "claude-sonnet-5-5").toLowerCase();
  const hit = PRICE.find(([k]) => m === k || m.startsWith(`${k}-`)) ?? PRICE[0];
  return (tokensIn * hit[1] + tokensOut * hit[2]) / 1_000_000;
};
