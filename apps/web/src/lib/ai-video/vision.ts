import { z } from "@/lib/ai-video/z";

// =====================================================================
// AI NHÌN FOOTAGE: kết quả xem khung hình của 1 clip / ảnh -> "bảng phân cảnh" cho đạo diễn AI.
// Hàm thuần (schema, định dạng đưa vào prompt) — kiểm thử được.
// =====================================================================

export const SHOT_KINDS = ["talking", "product", "space", "process", "before_after", "people", "food", "text", "other"] as const;
export const SHOT_KINDS_VI: Record<(typeof SHOT_KINDS)[number], string> = {
  talking: "Người nói",
  product: "Sản phẩm",
  space: "Không gian",
  process: "Quy trình",
  before_after: "Trước / sau",
  people: "Khách / người",
  food: "Món ăn",
  text: "Chữ / menu",
  other: "Khác",
};

const score = z.number().int().min(1).max(5);
export const footageAnalysisSchema = z
  .object({
    kind: z.enum(SHOT_KINDS),
    summary: z.string().max(240),
    tags: z.array(z.string().max(30)).max(10),
    quality: z.object({ sharp: score, light: score, stable: score }).strict(),
    hasPeople: z.boolean(),
    /** mặt người thường nằm ở đâu trong khung 9:16 — để đặt chữ tránh che mặt */
    faceZone: z.enum(["top", "middle", "bottom", "none"]),
    /** chữ đọc được trong hình (menu, bảng giá, biển hiệu) */
    textOnImage: z.string().max(160),
    shots: z.array(z.object({ atMs: z.number().min(0), endMs: z.number().min(0), desc: z.string().max(100), score, issue: z.string().max(60) }).strict()).max(24),
    /** đáng giữ lại trong kho của khách để dùng cho video sau */
    keep: z.boolean(),
  })
  .strict();
export type FootageAnalysis = z.infer<typeof footageAnalysisSchema>;

export const FOOTAGE_ANALYSIS_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["kind", "summary", "tags", "quality", "hasPeople", "faceZone", "textOnImage", "shots", "keep"],
  properties: {
    kind: { type: "string", enum: [...SHOT_KINDS], description: "Loại cảnh chính" },
    summary: { type: "string", description: "1-2 câu tiếng Việt: trong clip / ảnh có gì" },
    tags: { type: "array", items: { type: "string" }, description: "3-8 nhãn ngắn tiếng Việt (vd: nail cô dâu, gel-x, ghế spa, mặt tiền)" },
    quality: {
      type: "object",
      additionalProperties: false,
      required: ["sharp", "light", "stable"],
      properties: { sharp: { type: "integer", description: "độ nét 1-5" }, light: { type: "integer", description: "ánh sáng 1-5" }, stable: { type: "integer", description: "độ ổn định (không rung) 1-5" } },
    },
    hasPeople: { type: "boolean" },
    faceZone: { type: "string", enum: ["top", "middle", "bottom", "none"], description: "Mặt người hay nằm ở phần nào của khung dọc" },
    textOnImage: { type: "string", description: "Chữ đọc được trong hình (menu, giá, biển hiệu); rỗng nếu không có" },
    shots: {
      type: "array",
      description: "Các khúc theo thời gian (mốc ms của khung hình được cho). Ảnh tĩnh: 1 phần tử atMs 0.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["atMs", "endMs", "desc", "score", "issue"],
        properties: { atMs: { type: "integer" }, endMs: { type: "integer" }, desc: { type: "string", description: "mô tả ngắn khúc này" }, score: { type: "integer", description: "độ đẹp để dùng trong video 1-5" }, issue: { type: "string", description: "lỗi nếu có: mờ, rung, tối, che, nghiêng… rỗng nếu ổn" } },
      },
    },
    keep: { type: "boolean", description: "true nếu hình đẹp, đáng lưu vào kho của khách để dùng lại" },
  },
} as const;

export const VISION_SYSTEM = `Bạn là biên tập viên video chuyên nghiệp, đang XEM footage của khách (tiệm nail / spa / nhà hàng / dịch vụ địa phương) để lập bảng phân cảnh trước khi dựng video ngắn 9:16.
Bạn nhận các khung hình chụp theo thứ tự thời gian, mỗi khung có ghi mốc thời gian (ms). Hãy đánh giá như dân chuyên: khúc nào đẹp (nét, đủ sáng, bố cục, chủ thể rõ) đáng dùng làm mở đầu / cảnh minh hoạ, khúc nào lỗi (mờ, rung, tối, bị che, lộ đồ lộn xộn) nên bỏ.
Chỉ mô tả điều THẤY trong hình, không đoán lời nói. Trả JSON đúng schema.`;

/** Kết quả xem hình -> 1 khối chữ gọn cho prompt đạo diễn. */
export function analysisPrompt(a: FootageAnalysis | null | undefined): string {
  if (!a) return "";
  const q = a.quality;
  const shots = a.shots
    .slice(0, 16)
    .map((s) => `${Math.round(s.atMs)}-${Math.round(s.endMs)}ms ${s.desc} ⭐${s.score}${s.issue ? ` (${s.issue})` : ""}`)
    .join(" | ");
  return [
    `AI ĐÃ XEM HÌNH: ${SHOT_KINDS_VI[a.kind]} — ${a.summary}`,
    `nhãn: ${a.tags.join(", ") || "—"} · nét ${q.sharp}/5 · sáng ${q.light}/5 · ổn định ${q.stable}/5 · mặt người: ${a.hasPeople ? a.faceZone : "không có"}${a.textOnImage ? ` · chữ trong hình: "${a.textOnImage}"` : ""}`,
    shots ? `khúc: ${shots}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/** Điểm chung của footage (để xếp hạng trong kho của khách). */
export const analysisScore = (a: FootageAnalysis | null | undefined) => (a ? Math.max(1, ...a.shots.map((s) => s.score)) * 2 + a.quality.sharp + a.quality.light + a.quality.stable : 0);
