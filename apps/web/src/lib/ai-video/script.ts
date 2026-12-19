import { z } from "@/lib/ai-video/z";

// =====================================================================
// AI VIDEO — "KỊCH BẢN DỰNG" (EditScript): nguồn sự thật duy nhất của 1 video.
//  - AI KHÔNG sửa file video; AI chỉ tạo / sửa JSON này.
//  - Schema CHẶT: sai là từ chối (không tự điền mặc định), không lưu bản hỏng.
//  - Thời gian tính bằng mili-giây trên footage GỐC; dòng thời gian xuất ra suy từ danh sách đoạn giữ lại.
//  - Chừa chỗ mở rộng: sources.kind (broll…), scene.layout (circle_cam, split…).
// =====================================================================

export const AV_FPS = 30;
export const AV_WIDTH = 1080;
export const AV_HEIGHT = 1920;
/** KHUNG HÌNH: dọc 9:16 (TikTok / Reels / Shorts) · ngang 16:9 (YouTube / web / TV) · vuông 1:1 (bài đăng Facebook / Instagram) */
export const AV_ASPECTS = ["9:16", "16:9", "1:1"] as const;
export type AvAspect = (typeof AV_ASPECTS)[number];
export const AV_SIZE: Record<AvAspect, { w: number; h: number }> = { "9:16": { w: 1080, h: 1920 }, "16:9": { w: 1920, h: 1080 }, "1:1": { w: 1080, h: 1080 } };
export const AV_ASPECT_VI: Record<AvAspect, string> = { "9:16": "Dọc 9:16", "16:9": "Ngang 16:9", "1:1": "Vuông 1:1" };
export const isAspect = (v: unknown): v is AvAspect => typeof v === "string" && (AV_ASPECTS as readonly string[]).includes(v);
/** Khung hình của kịch bản (kịch bản cũ = dọc 9:16). */
export function aspectOf(meta: { width: number; height: number }): AvAspect {
  return meta.width > meta.height ? "16:9" : meta.width === meta.height ? "1:1" : "9:16";
}
export const SCRIPT_VERSION = 1;
/** Tổng thời lượng xuất tối đa (giây) — video ngắn 9:16 */
/** video thường ≤ 3 phút; chế độ làm sạch kênh cá nhân cho tới 15 phút */
export const MAX_OUTPUT_SEC = 900;
/** Sai số cho phép khi so mốc thời gian với thời lượng footage (ms) */
export const TIME_TOLERANCE_MS = 80;

const ms = z.number().int().min(0).max(3_600_000);
const idStr = z.string().min(1).max(64);
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Màu phải dạng #RRGGBB");

/** "pill" = hộp bo tròn màu kem, chữ gõ kiểu máy chữ */
export const CAPTION_PRESETS = ["bold_pop", "karaoke", "clean", "pill", "highlight"] as const;
/** kiểu chữ của từ khoá chính trong cụm 3 tầng */
/** "card" = thẻ giấy ghi chú (tiêu đề + câu trích), dùng cho quy tắc / định nghĩa / ví dụ */
export const CALLOUT_STYLES = ["white", "gold", "accent", "outline", "card", "big", "chapter"] as const;
export const CALLOUT_STYLES_VI: Record<(typeof CALLOUT_STYLES)[number], string> = { outline: "Chữ hẹp viền đen", white: "Trắng đậm", gold: "Vàng nổi", accent: "Đỏ viền trắng", card: "Thẻ giấy ghi chú", big: "Chữ động cỡ lớn", chapter: "Số chương (1, 2, 3…)" };
/** tông màu hình (chỉnh màu toàn video) */
export const LOOK_PRESETS = ["none", "warm", "cool", "vivid", "film", "bright", "bw"] as const;
export const LOOK_PRESETS_VI: Record<(typeof LOOK_PRESETS)[number], string> = { none: "Giữ màu gốc", warm: "Ấm (vàng nhẹ)", cool: "Mát (xanh nhẹ)", vivid: "Rực rỡ", film: "Phim (trầm, cổ điển)", bright: "Sáng trong", bw: "Đen trắng" };
export const lookSchema = z
  .object({ preset: z.enum(LOOK_PRESETS), brightness: z.number().min(0.6).max(1.5), contrast: z.number().min(0.6).max(1.5), saturation: z.number().min(0).max(2) })
  .strict();
export type Look = z.infer<typeof lookSchema>;
export const MAX_CALLOUTS = 40;
/** bố cục màn kêu gọi cuối: plain = nền màu thương hiệu · photo = hình nền từ footage + chữ lớn phía dưới · card = hình nền + thẻ thông tin ở giữa */
export const CTA_LAYOUTS = ["plain", "photo", "card"] as const;
/** hiệu ứng vào cảnh (áp dụng ở vài khung hình đầu của cảnh) */
export const TRANSITIONS = ["none", "fade", "flash", "punch", "slide", "zoom", "whip", "glitch", "shake", "light", "spin", "blur", "burn", "bounce", "rgb"] as const;
export const TRANSITIONS_VI: Record<(typeof TRANSITIONS)[number], string> = { none: "Cắt thẳng", fade: "Mờ dần", flash: "Loé trắng", punch: "Giật phóng", slide: "Trượt", zoom: "Lao vào (nhoè)", whip: "Lia nhanh", glitch: "Nhiễu điện tử", shake: "Rung máy", light: "Vệt sáng ấm", spin: "Xoay lao vào", blur: "Nhoè mềm", burn: "Cháy phim", bounce: "Rơi nảy", rgb: "Lệch màu RGB" };
/** hiệu ứng âm thanh có sẵn — hệ thống tự tổng hợp nên không vướng bản quyền. Mã dùng trong kịch bản: "builtin:<tên>" */
export const BUILTIN_SFX = ["pop", "whoosh", "ding", "click", "riser", "boom", "swipe", "sparkle", "shutter", "cash", "glitch", "drop", "typing"] as const;
export const BUILTIN_SFX_VI: Record<(typeof BUILTIN_SFX)[number], string> = {
  pop: "Bụp nhẹ (chữ bật lên)",
  whoosh: "Vút (chuyển cảnh)",
  ding: "Ting (ý hay, ưu đãi)",
  click: "Tách (bấm nút)",
  riser: "Dâng dần (trước ý chốt)",
  boom: "Bùm trầm (chữ lớn, mở đầu, câu chốt)",
  swipe: "Vụt nhanh (lướt, chuyển cảnh nhanh)",
  sparkle: "Lấp lánh (đẹp, mới, sang)",
  shutter: "Tách máy ảnh (khoe hình, trước/sau)",
  cash: "Ching ching (giá, giảm giá, tiết kiệm)",
  glitch: "Nhiễu điện tử (chuyển cảnh glitch)",
  drop: "Rơi trầm (sau đoạn dâng, vào cao trào)",
  typing: "Gõ phím (chữ gõ dần, danh sách)",
};
export const builtinSfxId = (name: (typeof BUILTIN_SFX)[number]) => `builtin:${name}`;
export const builtinSfxName = (assetId: string): (typeof BUILTIN_SFX)[number] | null => BUILTIN_SFX.find((n) => assetId === `builtin:${n}`) ?? null;
export const POSITIONS = ["tl", "tr", "bl", "br"] as const;
export const CAPTION_POSITIONS = ["bottom", "middle", "top"] as const;
export const SCENE_ROLES = ["hook", "body", "outro"] as const;
export const SCENE_LAYOUTS = ["full", "circle_cam", "board"] as const;
export const SCENE_LAYOUTS_VI: Record<(typeof SCENE_LAYOUTS)[number], string> = { full: "Toàn khung", circle_cam: "Cảnh minh hoạ + người nói trong vòng tròn", board: "Bảng trắng: hình trong khung + dải phụ đề đen" };
export const REMOVE_REASONS = ["silence", "filler", "stutter", "content", "manual"] as const;

/**
 * 1 đoạn giữ lại. TIẾNG luôn lấy từ sourceId (inMs–outMs).
 * visual (nếu có) = lấy HÌNH từ footage khác (cảnh minh hoạ không lời), bắt đầu ở visual.inMs — dùng cho video ghép cảnh + giọng đọc.
 */
export const clipSchema = z.object({ sourceId: idStr, inMs: ms, outMs: ms, visual: z.object({ sourceId: idStr, inMs: ms }).strict().optional() }).strict();

export const sceneSchema = z
  .object({
    id: idStr,
    role: z.enum(SCENE_ROLES),
    label: z.string().max(240),
    clips: z.array(clipSchema).min(1).max(60),
    /**
     * bố cục cảnh: "full" = 1 hình toàn khung · "circle_cam" = CẢNH MINH HOẠ toàn khung + NGƯỜI NÓI trong vòng tròn
     * (chỉ có tác dụng ở đoạn có clips[].visual và footage người nói có hình)
     */
    layout: z.enum(SCENE_LAYOUTS),
    /** phóng gần hình (1 = giữ nguyên) — tạo nhịp như đổi góc máy. Bỏ trống = 1. */
    zoom: z.number().min(1).max(1.5).optional(),
    /** hiệu ứng vào cảnh. Bỏ trống = cắt thẳng. */
    transition: z.enum(TRANSITIONS).optional(),
  })
  .strict();

/**
 * CỤM TỪ KHOÁ 3 TẦNG (nhãn nhỏ · chữ to · dòng viết tay) hiện đúng lúc người nói nói tới ý đó.
 * Mốc thời gian tính trên footage GỐC (như phụ đề) nên cắt lại video vẫn khớp lời.
 */
export const calloutSchema = z
  .object({
    id: idStr,
    sourceId: idStr,
    startMs: ms,
    endMs: ms,
    /** nhãn nhỏ phía trên, trong hộp bo tròn — được để rỗng */
    kicker: z.string().max(40),
    /** từ khoá chính (chữ to) */
    main: z.string().min(1).max(40),
    /** dòng viết tay phía dưới — được để rỗng */
    sub: z.string().max(50),
    style: z.enum(CALLOUT_STYLES),
    position: z.enum(CAPTION_POSITIONS),
    /** chữ nằm SAU người trong hình (hệ thống tách người khỏi nền) — kịch bản cũ không có */
    behind: z.boolean().optional(),
  })
  .strict();

/** STICKER: emoji động hoặc ẢNH bay vào khung. Mốc trên footage gốc như cụm từ khoá. */
export const STICKER_ANIMS = ["pop", "bounce", "fly_left", "fly_right", "fly_up", "spin", "float"] as const;
export const STICKER_ANIMS_VI: Record<(typeof STICKER_ANIMS)[number], string> = { pop: "Bật lên", bounce: "Nảy", fly_left: "Bay vào từ trái", fly_right: "Bay vào từ phải", fly_up: "Bay lên từ dưới", spin: "Xoay vào", float: "Lơ lửng" };
export const stickerSchema = z
  .object({
    id: idStr,
    sourceId: idStr,
    startMs: ms,
    endMs: ms,
    kind: z.enum(["emoji", "photo", "icon"]),
    /** emoji (1-3 ký tự) · mã nguồn ẢNH (photo) · tên icon (icon) */
    value: z.string().min(1).max(64),
    /** chữ đi kèm icon (vd "3 tuần", "4.9/5") */
    label: z.string().max(40).optional(),
    /** tâm sticker theo tỉ lệ khung 0..1 */
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
    /** bề rộng theo tỉ lệ khung */
    size: z.number().min(0.05).max(0.8),
    anim: z.enum(STICKER_ANIMS),
  })
  .strict();
export type Sticker = z.infer<typeof stickerSchema>;
/** Bộ icon vector có sẵn (vẽ bằng bộ vẽ của hệ thống — không vướng bản quyền) */
export const ICON_NAMES = ["clock", "star", "heart", "phone", "calendar", "pin", "tag", "gift", "sparkle", "check", "percent", "scissors", "crown", "camera", "shield", "thumbs", "leaf", "cup", "snow", "fire", "bell", "diamond", "smile"] as const;
export const ICON_VI: Record<(typeof ICON_NAMES)[number], string> = { clock: "đồng hồ (bền lâu, nhanh, giờ mở cửa)", star: "ngôi sao (đánh giá, nổi bật)", heart: "trái tim (yêu thích)", phone: "điện thoại (gọi đặt lịch)", calendar: "lịch (đặt lịch, ngày ưu đãi)", pin: "định vị (địa chỉ)", tag: "nhãn giá (giá, ưu đãi)", gift: "hộp quà (quà tặng, ưu đãi)", sparkle: "lấp lánh (mới, đẹp)", check: "dấu tích (cam kết, ưu điểm)", percent: "phần trăm (giảm giá)", scissors: "kéo (cắt tóc, làm móng)", crown: "vương miện (cao cấp, VIP)", camera: "máy ảnh (sống ảo, check-in)", shield: "khiên (an toàn, vệ sinh)", thumbs: "like (khách khen)", leaf: "lá (tự nhiên, thư giãn)", cup: "ly nước (đồ uống, tiếp đãi)", snow: "bông tuyết (mùa đông, Giáng sinh)", fire: "lửa (hot, bán chạy)", bell: "chuông (thông báo, nhắc lịch)", diamond: "kim cương (sang trọng)", smile: "mặt cười (hài lòng)" };

/** HẠT HIỆU ỨNG phủ khung: lấp lánh, pháo giấy, tuyết, tim. */
export const PARTICLE_KINDS = ["sparkle", "confetti", "snow", "hearts"] as const;
export const PARTICLE_KINDS_VI: Record<(typeof PARTICLE_KINDS)[number], string> = { sparkle: "Lấp lánh", confetti: "Pháo giấy", snow: "Tuyết rơi", hearts: "Tim bay" };
export const particleSchema = z.object({ id: idStr, sourceId: idStr, startMs: ms, endMs: ms, kind: z.enum(PARTICLE_KINDS) }).strict();
export type Particle = z.infer<typeof particleSchema>;

/** LÀM ĐẸP HÌNH & TIẾNG: làm nét, khử nhiễu hạt, chống rung, làm trong giọng nói. */
export const enhanceSchema = z.object({ sharpen: z.number().min(0).max(1), denoise: z.number().min(0).max(1), stabilize: z.boolean(), voice: z.boolean(), /** chống rung MẠNH (bù cả xoay, phóng 15%) */ strong: z.boolean().optional() }).strict();
export type Enhance = z.infer<typeof enhanceSchema>;

export const captionWordSchema = z
  .object({
    text: z.string().min(1).max(80),
    sourceId: idStr,
    startMs: ms,
    endMs: ms,
    emphasis: z.boolean(),
  })
  .strict();

export const captionStyleSchema = z
  .object({
    preset: z.enum(CAPTION_PRESETS),
    font: z.string().min(1).max(60),
    /** 1 = cỡ chuẩn; từ khoá to hơn theo emphasisScale */
    sizeScale: z.number().min(0.6).max(1.8),
    emphasisScale: z.number().min(1).max(1.8),
    position: z.enum(CAPTION_POSITIONS),
    color: hex,
    highlightColor: hex,
    uppercase: z.boolean(),
    maxWordsPerLine: z.number().int().min(1).max(7),
  })
  .strict();

export const editScriptSchema = z
  .object({
    meta: z
      .object({
        schemaVersion: z.literal(SCRIPT_VERSION),
        fps: z.literal(AV_FPS),
        width: z.union([z.literal(1080), z.literal(1920)]),
        height: z.union([z.literal(1080), z.literal(1920)]),
        language: z.enum(["vi", "en"]),
        targetSec: z.number().int().min(5).max(MAX_OUTPUT_SEC),
        title: z.string().max(200),
        /** video ghép cảnh không lời (footage không lời / ảnh + chữ kịch bản + nhạc) — không có phụ đề theo lời nói */
        montage: z.boolean().optional(),
        /** chế độ LÀM SẠCH – kênh cá nhân (giữ đủ nội dung, cắt lặng / đệm / nói lại) */
        clean: z.enum(["tight", "normal"]).optional(),
        /** phóng gần xen kẽ ở mỗi chỗ cắt (jump cut) */
        jumpZoom: z.boolean().optional(),
      })
      .strict(),
    sources: z
      .array(z.object({ id: idStr, footageId: idStr, kind: z.enum(["footage"]), durationMs: ms.min(200) }).strict())
      .min(1)
      .max(20),
    scenes: z.array(sceneSchema).min(1).max(60),
    /** đoạn đã cắt + lý do — để nhân viên thấy AI cắt gì */
    removed: z.array(z.object({ sourceId: idStr, inMs: ms, outMs: ms, reason: z.enum(REMOVE_REASONS) }).strict()).max(600),
    captions: z
      .object({
        enabled: z.boolean(),
        style: captionStyleSchema,
        /** cụm từ cần tô màu (AI chọn) — giữ lại để dựng lại phụ đề sau mỗi lần sửa */
        keywords: z.array(z.string().min(1).max(60)).max(20),
        /** sửa chữ nghe sai: thay nguyên 1 từ */
        fixes: z.array(z.object({ from: z.string().min(1).max(60), to: z.string().min(1).max(60) }).strict()).max(60),
        words: z.array(captionWordSchema).max(6000),
        /** chữ nhân viên sửa tay (theo mốc của từ trên footage gốc; text rỗng = bỏ từ) — giữ lại qua các lần AI dựng lại */
        edits: z.array(z.object({ sourceId: idStr, startMs: ms, text: z.string().max(80) }).strict()).max(600).optional(),
        /** dòng phụ đề ngôn ngữ thứ hai (bản dịch), mốc trên footage gốc */
        second: z.array(z.object({ sourceId: idStr, startMs: ms, endMs: ms, text: z.string().min(1).max(160) }).strict()).max(400).optional(),
        /** true = lời nói khác ngôn ngữ video: phụ đề chính (words) dựng từ bản dịch ở "second", không vẽ thêm dòng thứ hai */
        translated: z.boolean().optional(),
      })
      .strict(),
    audio: z
      .object({
        voiceVolume: z.number().min(0).max(2),
        music: z
          .object({
            assetId: idStr,
            volume: z.number().min(0).max(1),
            /** âm lượng nhạc khi có lời nói (tự nhỏ lại) */
            duckVolume: z.number().min(0).max(1),
            fadeInMs: ms.max(5000),
            fadeOutMs: ms.max(5000),
          })
          .strict()
          .nullable(),
        /** atMs = thời điểm trên dòng thời gian XUẤT RA */
        sfx: z.array(z.object({ assetId: idStr, atMs: ms, volume: z.number().min(0).max(1) }).strict()).max(40),
        /** mốc phách nhạc (ms trên dòng thời gian XUẤT RA) — đo từ bài nhạc nền */
        beats: z.array(ms).max(800).optional(),
        /** hình "đập" nhẹ theo phách nhạc */
        beatPulse: z.boolean().optional(),
      })
      .strict(),
    overlays: z
      .object({
        logo: z
          .object({ ref: z.string().min(1).max(300), position: z.enum(POSITIONS), scale: z.number().min(0.06).max(0.5), opacity: z.number().min(0.1).max(1) })
          .strict()
          .nullable(),
        /** chữ mở đầu (hook) hiện vài giây đầu */
        hook: z.object({ text: z.string().min(1).max(120), durationMs: ms.min(800).max(8000) }).strict().nullable(),
      })
      .strict(),
    /** màn hình kêu gọi hành động cuối video */
    cta: z
      .object({
        enabled: z.boolean(),
        headline: z.string().max(120),
        subline: z.string().max(160),
        phone: z.string().max(40),
        address: z.string().max(200),
        durationMs: ms.min(1500).max(8000),
        /** bố cục — kịch bản cũ không có trường này (= plain) */
        layout: z.enum(CTA_LAYOUTS).optional(),
        /** hình nền của màn kêu gọi: lấy từ footage, bắt đầu ở inMs */
        visual: z.object({ sourceId: idStr, inMs: ms }).strict().optional(),
      })
      .strict(),
    brand: z.object({ name: z.string().max(120), primary: hex, secondary: hex, font: z.string().min(1).max(60) }).strict(),
    /** cụm từ khoá 3 tầng — kịch bản cũ không có trường này */
    callouts: z.array(calloutSchema).max(MAX_CALLOUTS).optional(),
    /** chỉnh màu toàn video — kịch bản cũ không có trường này (= giữ màu gốc) */
    look: lookSchema.optional(),
    stickers: z.array(stickerSchema).max(40).optional(),
    particles: z.array(particleSchema).max(20).optional(),
    enhance: enhanceSchema.optional(),
    /** AI ghi lại đã làm gì (hiện trong chat) */
    notes: z.string().max(1200),
  })
  .strict()
  .superRefine((s, ctx) => {
    const err = (message: string, path: Array<string | number>) => ctx.addIssue({ code: "custom", message, path });
    const dur = new Map<string, number>();
    for (const [i, src] of s.sources.entries()) {
      if (dur.has(src.id)) err(`Trùng mã nguồn "${src.id}"`, ["sources", i, "id"]);
      dur.set(src.id, src.durationMs);
    }
    const sceneIds = new Set<string>();
    const bySource = new Map<string, Array<{ inMs: number; outMs: number }>>();
    let total = 0;
    for (const [si, sc] of s.scenes.entries()) {
      if (sceneIds.has(sc.id)) err(`Trùng mã cảnh "${sc.id}"`, ["scenes", si, "id"]);
      sceneIds.add(sc.id);
      for (const [ci, c] of sc.clips.entries()) {
        const p = ["scenes", si, "clips", ci];
        const d = dur.get(c.sourceId);
        if (d === undefined) {
          err(`Đoạn dùng nguồn không tồn tại "${c.sourceId}"`, [...p, "sourceId"]);
          continue;
        }
        if (c.visual && !dur.has(c.visual.sourceId)) err(`Cảnh minh hoạ dùng nguồn không tồn tại "${c.visual.sourceId}"`, [...p, "visual", "sourceId"]);
        if (c.outMs - c.inMs < 150) err("Đoạn phải dài ít nhất 150ms (inMs < outMs)", [...p, "outMs"]);
        if (c.outMs > d + TIME_TOLERANCE_MS) err(`outMs ${c.outMs} vượt thời lượng footage ${d}ms`, [...p, "outMs"]);
        total += Math.max(0, c.outMs - c.inMs);
        bySource.set(c.sourceId, [...(bySource.get(c.sourceId) ?? []), { inMs: c.inMs, outMs: c.outMs }]);
      }
    }
    for (const [sourceId, list] of bySource) {
      const sorted = [...list].sort((a, b) => a.inMs - b.inMs);
      for (let i = 1; i < sorted.length; i++) if (sorted[i].inMs < sorted[i - 1].outMs - 1) err(`Hai đoạn của nguồn "${sourceId}" chồng lên nhau (${sorted[i - 1].inMs}–${sorted[i - 1].outMs} và ${sorted[i].inMs}–${sorted[i].outMs})`, ["scenes"]);
    }
    if (s.cta.visual && !dur.has(s.cta.visual.sourceId)) err(`Hình nền màn kêu gọi dùng nguồn không tồn tại "${s.cta.visual.sourceId}"`, ["cta", "visual", "sourceId"]);
    const ctaMs = s.cta.enabled ? s.cta.durationMs : 0;
    if (total + ctaMs > MAX_OUTPUT_SEC * 1000) err(`Video dài ${Math.round((total + ctaMs) / 1000)}s — tối đa ${MAX_OUTPUT_SEC}s`, ["scenes"]);
    if (total < 1000) err("Video quá ngắn (dưới 1 giây nội dung)", ["scenes"]);
    for (const [i, r] of s.removed.entries()) {
      if (!dur.has(r.sourceId)) err(`Đoạn cắt dùng nguồn không tồn tại "${r.sourceId}"`, ["removed", i, "sourceId"]);
      if (r.outMs <= r.inMs) err("Đoạn cắt phải có inMs < outMs", ["removed", i]);
    }
    // phụ đề chỉ nằm trong đoạn được giữ
    for (const [i, w] of s.captions.words.entries()) {
      if (w.endMs < w.startMs) err("Từ phụ đề có endMs < startMs", ["captions", "words", i]);
      const kept = (bySource.get(w.sourceId) ?? []).some((c) => w.startMs >= c.inMs - TIME_TOLERANCE_MS && w.startMs < c.outMs);
      if (!kept) err(`Từ phụ đề "${w.text}" (${w.startMs}ms) nằm ngoài các đoạn được giữ`, ["captions", "words", i]);
    }
    for (const [i, l] of (s.captions.second ?? []).entries()) {
      if (l.endMs - l.startMs < 200) err("Dòng phụ đề thứ hai phải dài ít nhất 200ms", ["captions", "second", i]);
      const kept = (bySource.get(l.sourceId) ?? []).some((k) => l.startMs >= k.inMs - TIME_TOLERANCE_MS && l.startMs < k.outMs);
      if (!kept) err(`Dòng phụ đề thứ hai (${l.startMs}ms) nằm ngoài các đoạn được giữ`, ["captions", "second", i]);
    }
    // cụm từ khoá: bắt đầu trong đoạn được giữ, đủ dài để đọc, không chồng nhau
    const seenCallout = new Set<string>();
    const calloutsBySource = new Map<string, Array<{ startMs: number; endMs: number }>>();
    for (const [i, c] of (s.callouts ?? []).entries()) {
      if (seenCallout.has(c.id)) err(`Trùng mã cụm từ khoá "${c.id}"`, ["callouts", i, "id"]);
      seenCallout.add(c.id);
      if (c.endMs - c.startMs < 300) err("Cụm từ khoá phải hiện ít nhất 300ms", ["callouts", i, "endMs"]);
      const kept = (bySource.get(c.sourceId) ?? []).some((k) => c.startMs >= k.inMs - TIME_TOLERANCE_MS && c.startMs < k.outMs);
      if (!kept) err(`Cụm từ khoá "${c.main}" (${c.startMs}ms) nằm ngoài các đoạn được giữ`, ["callouts", i, "startMs"]);
      calloutsBySource.set(c.sourceId, [...(calloutsBySource.get(c.sourceId) ?? []), { startMs: c.startMs, endMs: c.endMs }]);
    }
    for (const [sourceId, list] of calloutsBySource) {
      const sorted = [...list].sort((a, b) => a.startMs - b.startMs);
      for (let i = 1; i < sorted.length; i++) if (sorted[i].startMs < sorted[i - 1].endMs) err(`Hai cụm từ khoá của nguồn "${sourceId}" chồng thời gian (${sorted[i - 1].startMs}–${sorted[i - 1].endMs} và ${sorted[i].startMs}–${sorted[i].endMs})`, ["callouts"]);
    }
    const inKept = (sourceId: string, at: number) => (bySource.get(sourceId) ?? []).some((k) => at >= k.inMs - TIME_TOLERANCE_MS && at < k.outMs);
    for (const [i, x] of (s.stickers ?? []).entries()) {
      if (x.endMs - x.startMs < 300) err("Sticker phải hiện ít nhất 300ms", ["stickers", i, "endMs"]);
      if (!inKept(x.sourceId, x.startMs)) err(`Sticker (${x.startMs}ms) nằm ngoài các đoạn được giữ`, ["stickers", i, "startMs"]);
      if (x.kind === "photo" && !dur.has(x.value)) err(`Sticker ảnh dùng nguồn không tồn tại "${x.value}"`, ["stickers", i, "value"]);
    }
    for (const [i, x] of (s.particles ?? []).entries()) {
      if (x.endMs - x.startMs < 300) err("Hạt hiệu ứng phải hiện ít nhất 300ms", ["particles", i, "endMs"]);
      if (!inKept(x.sourceId, x.startMs)) err(`Hạt hiệu ứng (${x.startMs}ms) nằm ngoài các đoạn được giữ`, ["particles", i, "startMs"]);
    }
    for (const [i, x] of s.audio.sfx.entries()) if (x.atMs > total + ctaMs) err(`Hiệu ứng âm thanh ở ${x.atMs}ms nằm sau khi video kết thúc`, ["audio", "sfx", i, "atMs"]);
  });

export type EditScript = z.infer<typeof editScriptSchema>;
export type EditClip = z.infer<typeof clipSchema>;
export type EditScene = z.infer<typeof sceneSchema>;
export type CaptionWord = z.infer<typeof captionWordSchema>;
export type CaptionStyle = z.infer<typeof captionStyleSchema>;
export type Callout = z.infer<typeof calloutSchema>;

/** Lỗi schema dạng 1 dòng / lỗi — đưa lại cho AI để sửa, hoặc hiện cho người dùng */
export function scriptIssues(error: z.ZodError, max = 12): string[] {
  return error.issues.slice(0, max).map((i) => `${i.path.join(".") || "(gốc)"}: ${i.message}`);
}

export function parseEditScript(raw: unknown): { ok: true; script: EditScript } | { ok: false; issues: string[] } {
  const r = editScriptSchema.safeParse(raw);
  return r.success ? { ok: true, script: r.data } : { ok: false, issues: scriptIssues(r.error) };
}

// =====================================================================
// KẾ HOẠCH GỌN AI trả về (AiPlan). AI không phải chép lại từng từ phụ đề:
// máy chủ dựng phụ đề theo từ + danh sách đoạn cắt từ transcript (materialize.ts).
// Mọi trường đều bắt buộc (structured outputs của Claude).
// =====================================================================

export const aiPlanSchema = z
  .object({
    title: z.string().max(200),
    hookText: z.string().max(120),
    scenes: z
      .array(
        z
          .object({
            role: z.enum(SCENE_ROLES),
            label: z.string().max(240),
            clips: z
              .array(z.object({ source: z.number().int().min(0).max(19), startMs: z.number().min(0), endMs: z.number().min(0), visual: z.number().int().min(-1).max(19).optional(), visualStartMs: z.number().min(0).optional() }).strict())
              .min(1)
              .max(60),
            /** phóng gần hình của cảnh (1 = giữ nguyên) */
            zoom: z.number().optional(),
            transition: z.enum(TRANSITIONS).optional(),
            /** bố cục: circle_cam = cảnh minh hoạ toàn khung + người nói trong vòng tròn (AI dự phòng có thể bỏ sót -> "full") */
            layout: z.enum(SCENE_LAYOUTS).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(60),
    keywords: z.array(z.string().max(60)).max(20),
    captionFixes: z.array(z.object({ from: z.string().max(60), to: z.string().max(60) }).strict()).max(60),
    caption: z
      .object({
        enabled: z.boolean(),
        preset: z.enum(CAPTION_PRESETS),
        position: z.enum(CAPTION_POSITIONS),
        sizeScale: z.number(),
        uppercase: z.boolean(),
        maxWordsPerLine: z.number(),
      })
      .strict(),
    music: z.object({ assetId: z.string().max(64), volume: z.number() }).strict(),
    sfx: z.array(z.object({ assetId: z.string().max(64), atMs: z.number().min(0) }).strict()).max(40),
    logo: z.object({ show: z.boolean(), position: z.enum(POSITIONS), scale: z.number() }).strict(),
    cta: z
      .object({ enabled: z.boolean(), headline: z.string().max(120), subline: z.string().max(160), durationMs: z.number(), layout: z.enum(CTA_LAYOUTS).optional(), visual: z.number().int().min(-1).max(19).optional(), visualStartMs: z.number().min(0).optional() })
      .strict(),
    /** cụm từ khoá 3 tầng — AI dự phòng (không có structured outputs) có thể bỏ sót trường này -> coi như mảng rỗng */
    callouts: z
      .array(
        z
          .object({
            source: z.number().int().min(0).max(19),
            startMs: z.number().min(0),
            endMs: z.number().min(0),
            kicker: z.string().max(80),
            main: z.string().max(80),
            sub: z.string().max(100),
            style: z.enum(CALLOUT_STYLES),
            position: z.enum(CAPTION_POSITIONS),
            behind: z.boolean().default(false),
          })
          .strict(),
      )
      .max(80)
      .default([]),
    stickers: z
      .array(z.object({ source: z.number().int().min(0).max(19), startMs: z.number().min(0), endMs: z.number().min(0), emoji: z.string().max(16), photo: z.number().int().min(-1).max(19), icon: z.string().max(20).default(""), label: z.string().max(60).default(""), x: z.number(), y: z.number(), size: z.number(), anim: z.enum(STICKER_ANIMS) }).strict())
      .max(60)
      .default([]),
    particles: z.array(z.object({ source: z.number().int().min(0).max(19), startMs: z.number().min(0), endMs: z.number().min(0), kind: z.enum(PARTICLE_KINDS) }).strict()).max(30).default([]),
    enhance: z.object({ sharpen: z.number(), denoise: z.number(), stabilize: z.boolean(), voice: z.boolean(), strong: z.boolean().default(false) }).strict().default({ sharpen: 0, denoise: 0, stabilize: false, voice: false, strong: false }),
    /** phụ đề ngôn ngữ thứ hai (bản dịch từng câu) — mảng rỗng nếu không dùng */
    subtitles2: z.array(z.object({ source: z.number().int().min(0).max(19), startMs: z.number().min(0), endMs: z.number().min(0), text: z.string().max(300) }).strict()).max(600).default([]),
    /** chế độ làm sạch: khúc AI chỉ ra để bỏ (nói hỏng rồi nói lại, cụm đệm "kiểu như là", "nói chung là"…) */
    dropRanges: z.array(z.object({ source: z.number().int().min(0).max(19), startMs: z.number().min(0), endMs: z.number().min(0), why: z.string().max(80) }).strict()).max(400).default([]),
    /** true = video ghép cảnh không lời (montage) */
    montage: z.boolean().default(false),
    /** âm lượng tiếng gốc của footage (chỉ dùng khi montage) */
    voiceVolume: z.number().default(1),
    look: z.object({ preset: z.enum(LOOK_PRESETS), brightness: z.number(), contrast: z.number(), saturation: z.number() }).strict().default({ preset: "none", brightness: 1, contrast: 1, saturation: 1 }),
    notes: z.string().max(1200),
  })
  .strict();

export type AiPlan = z.infer<typeof aiPlanSchema>;

/**
 * KẾ HOẠCH CỦA AI -> SỬA LỖI VẶT TRƯỚC KHI KIỂM TRA (structured outputs không ép được độ dài / số phần tử / số âm):
 * cắt chuỗi quá dài, bớt mảng quá nhiều, mốc âm -> 0, giá trị lựa chọn lạ -> giá trị mặc định / bỏ.
 * Không đổi ý nghĩa kế hoạch — chỉ để 1 lỗi vặt không đánh hỏng cả video.
 */
export function lenientPlan(raw: unknown): unknown {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
  const o: Record<string, unknown> = { ...(raw as Record<string, unknown>) };
  const str = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : v);
  const pos = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, v) : v);
  const pick = <T extends readonly string[]>(v: unknown, list: T, d: T[number]) => (typeof v === "string" && (list as readonly string[]).includes(v) ? v : d);
  const objs = (v: unknown, max: number) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object").slice(0, max).map((x) => ({ ...(x as Record<string, unknown>) })) : v);
  const times = (x: Record<string, unknown>) => {
    for (const k of ["startMs", "endMs", "atMs", "visualStartMs"]) if (k in x) x[k] = pos(x[k]);
  };
  o.title = str(o.title, 200);
  o.hookText = str(o.hookText, 120);
  o.notes = str(o.notes, 1200);
  if (Array.isArray(o.scenes)) {
    o.scenes = (objs(o.scenes, 60) as Array<Record<string, unknown>>).map((sc) => {
      sc.role = pick(sc.role, SCENE_ROLES, "body");
      sc.label = typeof sc.label === "string" ? sc.label.slice(0, 240) : "";
      if (sc.transition !== undefined && !(TRANSITIONS as readonly string[]).includes(String(sc.transition))) delete sc.transition;
      if (Array.isArray(sc.clips)) sc.clips = (objs(sc.clips, 60) as Array<Record<string, unknown>>).map((c) => (times(c), c));
      return sc;
    });
  }
  if (Array.isArray(o.keywords)) o.keywords = o.keywords.filter((x) => typeof x === "string").slice(0, 20).map((x) => (x as string).slice(0, 60));
  if (Array.isArray(o.captionFixes)) o.captionFixes = (objs(o.captionFixes, 60) as Array<Record<string, unknown>>).map((f) => ({ from: str(f.from, 60), to: str(f.to, 60) }));
  if (o.caption && typeof o.caption === "object") {
    const c = { ...(o.caption as Record<string, unknown>) };
    c.preset = pick(c.preset, CAPTION_PRESETS, "bold_pop");
    c.position = pick(c.position, CAPTION_POSITIONS, "bottom");
    o.caption = c;
  }
  if (o.music && typeof o.music === "object") o.music = { ...(o.music as Record<string, unknown>), assetId: str((o.music as Record<string, unknown>).assetId, 64) ?? "" };
  if (Array.isArray(o.sfx)) o.sfx = (objs(o.sfx, 40) as Array<Record<string, unknown>>).map((x) => (times(x), { ...x, assetId: str(x.assetId, 64) }));
  if (o.logo && typeof o.logo === "object") o.logo = { ...(o.logo as Record<string, unknown>), position: pick((o.logo as Record<string, unknown>).position, POSITIONS, "tr") };
  if (o.cta && typeof o.cta === "object") {
    const c = { ...(o.cta as Record<string, unknown>) };
    c.headline = str(c.headline, 120);
    c.subline = str(c.subline, 160);
    if (c.layout !== undefined && !(CTA_LAYOUTS as readonly string[]).includes(String(c.layout))) delete c.layout;
    if (c.visualStartMs !== undefined) c.visualStartMs = pos(c.visualStartMs);
    o.cta = c;
  }
  if (Array.isArray(o.callouts))
    o.callouts = (objs(o.callouts, 80) as Array<Record<string, unknown>>).map((x) => (times(x), { ...x, kicker: str(x.kicker, 80) ?? "", main: str(x.main, 80), sub: str(x.sub, 100) ?? "", style: pick(x.style, CALLOUT_STYLES, "white"), position: pick(x.position, CAPTION_POSITIONS, "middle") }));
  if (Array.isArray(o.stickers))
    o.stickers = (objs(o.stickers, 60) as Array<Record<string, unknown>>).map((x) => (times(x), { ...x, emoji: str(x.emoji, 16), icon: str(x.icon, 20), label: str(x.label, 60), anim: pick(x.anim, STICKER_ANIMS, "pop") }));
  if (Array.isArray(o.particles)) o.particles = (objs(o.particles, 30) as Array<Record<string, unknown>>).filter((x) => (PARTICLE_KINDS as readonly string[]).includes(String(x.kind))).map((x) => (times(x), x));
  if (Array.isArray(o.subtitles2)) o.subtitles2 = (objs(o.subtitles2, 600) as Array<Record<string, unknown>>).map((x) => (times(x), { ...x, text: str(x.text, 300) }));
  if (Array.isArray(o.dropRanges)) o.dropRanges = (objs(o.dropRanges, 400) as Array<Record<string, unknown>>).map((x) => (times(x), { ...x, why: str(x.why, 80) ?? "" }));
  if (o.look && typeof o.look === "object") o.look = { ...(o.look as Record<string, unknown>), preset: pick((o.look as Record<string, unknown>).preset, LOOK_PRESETS, "none") };
  return o;
}

/** JSON Schema gửi cho Claude (structured outputs): chỉ dùng tính năng được hỗ trợ — không min/max, mọi trường required. */
export const AI_PLAN_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "hookText", "scenes", "keywords", "captionFixes", "caption", "music", "sfx", "logo", "cta", "callouts", "subtitles2", "montage", "voiceVolume", "look", "stickers", "particles", "enhance", "dropRanges", "notes"],
  properties: {
    title: { type: "string", description: "Tên ngắn của video" },
    hookText: { type: "string", description: "Chữ mở đầu hiện 2-3 giây đầu (≤ 60 ký tự). Chuỗi rỗng nếu không cần." },
    montage: { type: "boolean", description: "true = video GHÉP CẢNH không lời: footage không lời / ảnh + chữ kịch bản + nhạc, không phụ đề theo lời nói" },
    voiceVolume: { type: "number", description: "Âm lượng tiếng gốc của footage 0 đến 1 (montage: 0 nếu tiếng gốc là nói chuyện linh tinh, 0.2-0.4 nếu là tiếng không gian; video người nói: 1)" },
    caption: {
      type: "object",
      additionalProperties: false,
      required: ["enabled", "preset", "position", "sizeScale", "uppercase", "maxWordsPerLine"],
      properties: {
        enabled: { type: "boolean" },
        preset: { type: "string", enum: [...CAPTION_PRESETS] },
        position: { type: "string", enum: [...CAPTION_POSITIONS] },
        sizeScale: { type: "number", description: "0.6 đến 1.8 (1 = chuẩn)" },
        uppercase: { type: "boolean" },
        maxWordsPerLine: { type: "integer", description: "1 đến 7" },
      },
    },
    music: {
      type: "object",
      additionalProperties: false,
      required: ["assetId", "volume"],
      properties: { assetId: { type: "string", description: "id nhạc trong THƯ VIỆN; chuỗi rỗng = không nhạc" }, volume: { type: "number", description: "0 đến 1" } },
    },
    logo: {
      type: "object",
      additionalProperties: false,
      required: ["show", "position", "scale"],
      properties: { show: { type: "boolean" }, position: { type: "string", enum: [...POSITIONS] }, scale: { type: "number", description: "0.06 đến 0.5 (tỉ lệ chiều rộng khung)" } },
    },
    cta: {
      type: "object",
      additionalProperties: false,
      required: ["enabled", "headline", "subline", "durationMs", "layout", "visual", "visualStartMs"],
      properties: {
        enabled: { type: "boolean" },
        headline: { type: "string", description: "Câu kêu gọi chính, tối đa 18 ký tự (vd: GIẢM 10%, ĐẶT LỊCH NGAY)" },
        subline: { type: "string", description: "Dòng phụ, tối đa 45 ký tự" },
        durationMs: { type: "integer", description: "1500 đến 8000" },
        layout: { type: "string", enum: [...CTA_LAYOUTS], description: "plain = nền màu; photo = hình nền từ footage + chữ lớn phía dưới; card = hình nền + thẻ thông tin ở giữa" },
        visual: { type: "integer", description: "Chỉ số footage làm hình nền màn kêu gọi (photo / card); -1 = để hệ thống tự chọn cảnh cuối" },
        visualStartMs: { type: "integer", description: "Mốc bắt đầu lấy hình nền trên footage đó (ms); 0 nếu visual = -1" },
      },
    },
    look: {
      type: "object",
      additionalProperties: false,
      required: ["preset", "brightness", "contrast", "saturation"],
      properties: {
        preset: { type: "string", enum: [...LOOK_PRESETS], description: "Tông màu: none = giữ gốc, warm = ấm, cool = mát, vivid = rực rỡ, film = phim, bright = sáng trong, bw = đen trắng" },
        brightness: { type: "number", description: "Độ sáng 0.8 đến 1.25 (1 = giữ nguyên)" },
        contrast: { type: "number", description: "Tương phản 0.8 đến 1.25 (1 = giữ nguyên)" },
        saturation: { type: "number", description: "Độ đậm màu 0 đến 1.5 (1 = giữ nguyên)" },
      },
    },
    enhance: {
      type: "object",
      additionalProperties: false,
      required: ["sharpen", "denoise", "stabilize", "voice", "strong"],
      properties: {
        sharpen: { type: "number", description: "Làm nét 0..1 (0.3-0.5 cho clip điện thoại hơi mềm; 0 nếu đã nét)" },
        denoise: { type: "number", description: "Khử nhiễu hạt 0..1 (0.3-0.6 cho clip quay thiếu sáng; 0 nếu sáng đẹp)" },
        stabilize: { type: "boolean", description: "Chống rung cho clip quay cầm tay bị rung" },
        voice: { type: "boolean", description: "Làm trong giọng nói (lọc ù, nổi giọng) — true cho video có người nói" },
        strong: { type: "boolean", description: "Chống rung MẠNH (bù cả xoay, hình phóng 15%) — chỉ khi clip rung nặng (ổn định 1/5) mà vẫn phải dùng" },
      },
    },
    keywords: { type: "array", items: { type: "string" }, description: "3-8 cụm từ khoá cần tô màu trong phụ đề, viết đúng như trong lời nói" },
    captionFixes: {
      type: "array",
      description: "Sửa từ nghe sai trong phụ đề (thay nguyên 1 từ). Mảng rỗng nếu không có.",
      items: { type: "object", additionalProperties: false, required: ["from", "to"], properties: { from: { type: "string" }, to: { type: "string" } } },
    },
    scenes: {
      type: "array",
      minItems: 1,
      description: "Các cảnh theo thứ tự xuất hiện. Mỗi cảnh gồm các đoạn GIỮ LẠI trên footage gốc.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["role", "label", "zoom", "transition", "layout", "clips"],
        properties: {
          role: { type: "string", enum: [...SCENE_ROLES] },
          layout: { type: "string", enum: [...SCENE_LAYOUTS], description: "full = 1 hình toàn khung. circle_cam = HÌNH cảnh minh hoạ (clips[].visual) toàn khung + NGƯỜI NÓI thu nhỏ trong VÒNG TRÒN (vẫn thấy người nói) — dùng cho cảnh có visual khi người nói đang giải thích chi tiết (cận sản phẩm, móng, món ăn, thao tác). Cảnh không có visual thì full hoặc board. board = BẢNG TRẮNG: hình nằm trong khung ảnh viền đen trên nền trắng, phụ đề chữ IN HOA ở dải đen phía dưới (kiểu video review / chia sẻ chuyên nghiệp) — chỉ khung dọc 9:16." },
          label: { type: "string", description: "Tóm tắt nội dung cảnh (1 câu)" },
          zoom: { type: "number", description: "Phóng gần hình của cảnh: 1 = giữ nguyên, 1.08 đến 1.2 = phóng gần. Xen kẽ giữa các cảnh để tạo nhịp." },
          transition: { type: "string", enum: [...TRANSITIONS], description: "Hiệu ứng vào cảnh: none = cắt thẳng, punch = giật phóng, flash = loé trắng, slide = trượt, fade = mờ dần, zoom = lao vào nhoè rồi nét, whip = lia nhanh ngang, glitch = nhiễu điện tử, shake = rung máy, light = vệt sáng ấm quét qua" },
          clips: {
            type: "array",
            minItems: 1,
            items: {
              type: "object",
              additionalProperties: false,
              required: ["source", "startMs", "endMs", "visual", "visualStartMs"],
              properties: {
                visual: { type: "integer", description: "Chỉ số footage CẢNH MINH HOẠ dùng làm HÌNH cho đoạn này; -1 = dùng hình của chính footage có lời" },
                visualStartMs: { type: "integer", description: "Mốc bắt đầu lấy hình trên footage cảnh minh hoạ (ms); 0 nếu visual = -1" },
                source: { type: "integer", description: "Chỉ số footage CÓ LỜI NÓI (0 = footage đầu tiên)" },
                startMs: { type: "integer", description: "Mốc bắt đầu trên footage gốc (ms)" },
                endMs: { type: "integer", description: "Mốc kết thúc trên footage gốc (ms), lớn hơn startMs" },
              },
            },
          },
        },
      },
    },
    callouts: {
      type: "array",
      description: "Cụm từ khoá 3 tầng hiện đúng lúc người nói nói tới ý đó. Mảng rỗng nếu không dùng.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["source", "startMs", "endMs", "kicker", "main", "sub", "style", "position", "behind"],
        properties: {
          source: { type: "integer", description: "Chỉ số footage (0 = footage đầu tiên)" },
          startMs: { type: "integer", description: "Mốc bắt đầu của từ đầu tiên trong cụm, trên footage gốc (ms)" },
          endMs: { type: "integer", description: "Mốc tắt trên footage gốc (ms): startMs + 1500 đến 3200" },
          kicker: { type: "string", description: "Nhãn nhỏ phía trên, 1-3 từ. Chuỗi rỗng nếu không cần." },
          main: { type: "string", description: "Từ khoá chính (chữ to), 1-3 từ, tối đa 14 ký tự (kiểu big: câu ngắn tối đa 40 ký tự)" },
          sub: { type: "string", description: "Dòng phụ phía dưới, 1-4 từ. Chuỗi rỗng nếu không cần." },
          style: { type: "string", enum: [...CALLOUT_STYLES] },
          position: { type: "string", enum: [...CAPTION_POSITIONS] },
          behind: { type: "boolean", description: "true = chữ nằm SAU người trong hình (người che một phần chữ) — chỉ cho chữ lớn ở cảnh có người rõ, tối đa 2 lần mỗi video" },
        },
      },
    },
    sfx: {
      type: "array",
      description: "Hiệu ứng âm thanh từ THƯ VIỆN; atMs tính trên dòng thời gian xuất ra. Mảng rỗng nếu không dùng.",
      items: { type: "object", additionalProperties: false, required: ["assetId", "atMs"], properties: { assetId: { type: "string" }, atMs: { type: "integer" } } },
    },
    stickers: {
      type: "array",
      description: "Sticker emoji động hoặc ẢNH bay vào khung. Mảng rỗng nếu không dùng.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["source", "startMs", "endMs", "emoji", "photo", "icon", "label", "x", "y", "size", "anim"],
        properties: {
          source: { type: "integer", description: "Chỉ số footage của đoạn đang hiện (mốc trên footage gốc như callouts)" },
          startMs: { type: "integer" },
          endMs: { type: "integer", description: "startMs + 1200 đến 4000" },
          emoji: { type: "string", description: "1 emoji (vd 💅 ✨ 🔥 🎁 ❤️ ⭐ 💯); chuỗi rỗng nếu là ảnh" },
          photo: { type: "integer", description: "Chỉ số footage ẢNH TĨNH bay vào khung (sản phẩm, kết quả); -1 nếu là emoji" },
          icon: { type: "string", enum: ["", ...ICON_NAMES], description: "Icon vector động (huy hiệu tròn màu thương hiệu, nét tự vẽ ra) kèm chữ label; chuỗi rỗng nếu là emoji / ảnh" },
          label: { type: "string", description: "Chữ cạnh icon, 1-3 từ (vd \"3 tuần\", \"4.9/5\", \"Free tea\"); rỗng nếu không cần" },
          x: { type: "number", description: "Tâm ngang 0..1 (tránh mặt người, tránh cột nút bên phải > 0.82)" },
          y: { type: "number", description: "Tâm dọc 0..1 (0.15-0.75)" },
          size: { type: "number", description: "Bề rộng 0.08-0.2 cho emoji, 0.3-0.55 cho ảnh" },
          anim: { type: "string", enum: [...STICKER_ANIMS] },
        },
      },
    },
    particles: {
      type: "array",
      description: "Hạt hiệu ứng phủ khung. Mảng rỗng nếu không dùng.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["source", "startMs", "endMs", "kind"],
        properties: { source: { type: "integer" }, startMs: { type: "integer" }, endMs: { type: "integer", description: "startMs + 1500 đến 5000" }, kind: { type: "string", enum: [...PARTICLE_KINDS] } },
      },
    },
    subtitles2: {
      type: "array",
      description: "Phụ đề ngôn ngữ thứ hai (bản dịch), mỗi phần tử 1 câu ngắn. Mảng rỗng nếu không được yêu cầu.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["source", "startMs", "endMs", "text"],
        properties: { source: { type: "integer" }, startMs: { type: "integer", description: "mốc bắt đầu câu trên footage gốc (ms)" }, endMs: { type: "integer", description: "mốc kết thúc câu trên footage gốc (ms)" }, text: { type: "string", description: "bản dịch, tối đa 60 ký tự" } },
      },
    },
    dropRanges: {
      type: "array",
      description: "CHỈ dùng ở CHẾ ĐỘ LÀM SẠCH: các khúc cần bỏ mà máy không tự thấy — câu nói hỏng rồi nói lại (bỏ lần hỏng), cụm đệm vô nghĩa ('kiểu như là', 'nói chung là', 'thì là', 'cái gì nhỉ') khi chỉ để ậm ừ, lặp ý y hệt. Mốc theo LỜI NÓI. Chế độ khác: mảng rỗng.",
      items: { type: "object", additionalProperties: false, required: ["source", "startMs", "endMs", "why"], properties: { source: { type: "integer" }, startMs: { type: "integer" }, endMs: { type: "integer" }, why: { type: "string" } } },
    },
    notes: { type: "string", description: "1-3 câu tiếng Việt: đã cắt / đổi gì (hiện cho nhân viên)" },
  },
} as const;

export const DEFAULT_CAPTION_STYLE: CaptionStyle = {
  preset: "bold_pop",
  font: "Be Vietnam Pro",
  sizeScale: 1,
  emphasisScale: 1.25,
  position: "bottom",
  color: "#FFFFFF",
  highlightColor: "#FDE047",
  uppercase: true,
  maxWordsPerLine: 4,
};

export const AV_STATUSES = ["draft", "processing", "ready", "in_review", "approved", "done", "failed"] as const;
export type AvStatus = (typeof AV_STATUSES)[number];
export const AV_STATUS_VI: Record<AvStatus, string> = {
  draft: "Nháp — chưa dựng",
  processing: "AI đang dựng",
  ready: "Chờ nhân viên sửa",
  in_review: "Chờ duyệt",
  approved: "Đã duyệt — chờ xuất",
  done: "Đã xuất MP4",
  failed: "Lỗi — cần thử lại",
};
