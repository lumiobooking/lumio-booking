import { analyzeTranscript, transcriptForPrompt } from "@/lib/ai-video/analyze";
import { materialize, needsTranslation, scriptToPlan, type MaterializeCtx } from "@/lib/ai-video/materialize";
import { AI_PLAN_JSON_SCHEMA, BUILTIN_SFX, CAPTION_POSITIONS, CAPTION_PRESETS, POSITIONS, BUILTIN_SFX_VI, aiPlanSchema, builtinSfxId, lenientPlan, scriptIssues, type EditScript } from "@/lib/ai-video/script";
import { autoSfx } from "@/lib/ai-video/polish";
import { buildTimeline } from "@/lib/ai-video/timeline";

// =====================================================================
// "ĐẠO DIỄN AI": nhận lời nói (mốc từng từ) + bộ mẫu + thương hiệu -> kế hoạch dựng (JSON).
// Chat sửa = đưa kế hoạch hiện tại + yêu cầu -> nhận kế hoạch mới.
// Mỗi kết quả đều qua kiểm tra schema; sai thì gửi lỗi cho AI sửa, tối đa 3 lần — KHÔNG trả bản hỏng.
// Hàm gọi AI được truyền vào (llm) để kiểm thử không cần gọi API thật.
// =====================================================================

/** images = ảnh JPEG base64 (không kèm tiền tố data:) nhân viên gửi kèm để AI xem */
/** Ranh giới lưu đệm prompt (phần trước giống nhau giữa các lần gọi) — AI dự phòng bỏ qua ranh giới này. */
export const CACHE_SPLIT = "\n\n<<<CACHE_SPLIT>>>\n\n";
export type LlmJson = (args: { system: string; user: string; schema: unknown; images?: string[] }) => Promise<{ json: unknown; tokensIn: number; tokensOut: number; model: string; /** bị cắt vì quá dài, đã cứu phần trọn vẹn */ truncated?: boolean }>;

export type DirectorLibrary = {
  music: Array<{ id: string; title: string; moods: string[]; industries: string[]; durationMs: number }>;
  sfx: Array<{ id: string; title: string }>;
};

export type DirectorInput = {
  mode: "initial" | "edit";
  template: { name: string; stylePrompt: string; structure: { hook?: string; body?: string; cta?: string } };
  brief: string;
  ctx: MaterializeCtx;
  library: DirectorLibrary;
  silenceMs?: number;
  /** chỉ khi mode = "edit" */
  current?: EditScript | null;
  request?: string;
  history?: Array<{ role: "user" | "assistant"; content: string }>;
  /** ảnh / khung hình video nhân viên gửi kèm yêu cầu sửa (JPEG base64) */
  images?: string[];
  /** Ý TƯỞNG đạo diễn đã chốt ở bước trước (dựng lần đầu) */
  concept?: string;
};

export type DirectorResult =
  | { ok: true; script: EditScript; attempts: number; tokensIn: number; tokensOut: number; model: string }
  | { ok: false; issues: string[]; attempts: number; tokensIn: number; tokensOut: number; model: string };

const SYSTEM = `Bạn là biên tập viên dựng video ngắn 9:16 (TikTok / Reels / Shorts) cho một agency marketing.
Bạn KHÔNG sửa file video. Bạn chỉ trả về 1 đối tượng JSON "kế hoạch dựng" đúng schema được yêu cầu.

MÀU CHỮ PHẢI ĐỌC ĐƯỢC (bắt buộc): màu chữ phụ đề / chữ nổi bật phải tương phản rõ với hình phía sau — chữ sáng (trắng, vàng) cần viền / bóng tối; KHÔNG dùng màu thương hiệu nhạt (vàng nhạt, kem, hồng nhạt) làm màu chữ chính khi cảnh sáng (tường trắng, khăn trắng, nền kem); màu nhấn (highlight) khác hẳn màu chữ thường. Hệ thống sẽ tự lót nền mờ nếu chữ trùng màu hình, nhưng hãy chọn màu đúng ngay từ đầu.

QUY TẮC CẮT (bắt buộc):
1. Chỉ dùng mốc thời gian có trong LỜI NÓI. Mỗi đoạn giữ (clip): startMs = mốc bắt đầu của từ đầu tiên trừ 60-120ms; endMs = mốc kết thúc của từ cuối cùng cộng 80-150ms. Không cắt giữa một từ. Không lấn sang từ bị cắt kế bên. endMs không vượt thời lượng footage.
2. Bỏ khoảng im lặng, từ đệm (đánh dấu "~": ờ, à, ừm…) và chỗ nói vấp / nói lại (đánh dấu "=" là từ bị lặp). Từ láy tự nhiên của tiếng Việt (từ từ, xinh xinh, luôn luôn…) thì GIỮ.
3. Các đoạn của cùng một footage không được chồng lên nhau. startMs < endMs, mỗi đoạn dài ít nhất 300ms.
4. Tổng thời lượng các đoạn giữ nên gần ĐỘ DÀI MỤC TIÊU (±15%). Nếu lời nói ngắn hơn mục tiêu thì giữ hết phần có nội dung. Nếu dài hơn: bỏ câu lan man, lặp ý — giữ ý quan trọng nhất.
5. Cảnh đầu role "hook" (câu mạnh nhất, có thể đưa câu hay nhất lên đầu), các cảnh giữa role "body", cảnh cuối role "outro". Mỗi cảnh 1 ý.

PHỤ ĐỀ: chọn 3-8 từ khoá (keywords) đúng như trong lời nói: con số, ưu đãi, lợi ích, tên dịch vụ. captionFixes: sửa MỌI chỗ máy nghe sai chính tả hoặc sai từ so với ngữ cảnh (vd "đặc lịch" -> "đặt lịch", "bong chóc" -> "bong tróc", "rêu" -> "gel" khi đang nói về nail), cả tên riêng và tên dịch vụ. "from" viết đúng như trong LỜI NÓI; "to" phải có CÙNG SỐ TỪ với "from" (sửa 1 từ hoặc 1 cụm). Chữ trong cụm từ khoá (callouts) phải viết đúng chính tả.
KIỂU PHỤ ĐỀ (caption.preset): "pill" = hộp bo tròn màu kem, chữ nhỏ gõ kiểu máy chữ; "bold_pop" = chữ to viền đen bật từng dòng; "karaoke" = tô màu từ đang nói; "clean" = chữ trên nền mờ; "highlight" = KHUNG MÀU CHẠY THEO TỪ ĐANG NÓI (từ đang nói nằm trong khung bo tròn màu nhấn — kiểu phụ đề hot nhất 2026, hợp video năng động, khuyến mãi, review; dùng maxWordsPerLine 3-4, uppercase true, highlightColor = màu thương hiệu đậm hoặc vàng chanh / xanh neon).
Mặc định cho video người nói trước camera (xu hướng 2026): preset "highlight" (khung màu trượt theo từ đang nói), position "bottom", maxWordsPerLine 3, uppercase true, sizeScale 1.05, highlightColor vàng chanh #FDE047 hoặc màu thương hiệu đậm — đi kèm CỤM TỪ KHOÁ. Ngành sang trọng / spa / cưới: "pill" (chữ thường, nhẹ nhàng). Video năng động / review / khuyến mãi: "bold_pop" (từng chữ bật nảy theo lời nói). Chỉ đổi khi bộ mẫu hoặc nhân viên nêu rõ kiểu khác (vd "chữ to viền đen", "karaoke", "nền mờ"); câu chung chung như "phụ đề to, dễ đọc, tô màu từ khoá" KHÔNG phải yêu cầu đổi kiểu — phần chữ to do cụm từ khoá đảm nhận.

CỤM TỪ KHOÁ (callouts) — chữ lớn nhấn ý, hiện đúng lúc người nói nói tới ý đó. Trong lúc cụm hiện, phụ đề tự ẩn.
- Mỗi cụm 3 tầng: kicker (nhãn nhỏ 1-3 từ, vd "Học cách", "thay vì", "lúc này thì" — được để rỗng) · main (từ khoá chính 1-3 từ, tối đa 14 ký tự) · sub (dòng phụ 1-4 từ — được để rỗng). Đọc liền 3 dòng phải ra đúng cụm người nói vừa nói (được rút gọn sát nghĩa); KHÔNG bịa ý, số liệu, tên mà người nói không nói.
- startMs = mốc bắt đầu của từ đầu tiên trong cụm trên footage gốc. endMs = startMs + 1500 đến 3200, không kéo sang câu khác. Cụm phải nằm trong đoạn được giữ.
- Mật độ: khoảng 5-8 giây một cụm (4-10 cụm mỗi phút). Hai cụm không chồng thời gian. Nên có 1 cụm trong 3 giây đầu — khi đó hookText để rỗng.
- style: "outline" (chữ hẹp viền đen — hợp câu mở đầu) · "white" (trung tính) · "gold" (con số, lợi ích, kết quả tốt) · "accent" (cảnh báo, sai lầm, điều cần tránh) · "card" (thẻ giấy ghi chú: main = tiêu đề như "Quy tắc số 1", sub = câu ví dụ / định nghĩa ngắn tới 50 ký tự, kicker = nhãn nhỏ; dùng 1-3 lần mỗi video cho quy tắc, mẹo, ví dụ; nên đặt position "top" và hiện 3-5 giây) · "chapter" (SỐ CHƯƠNG cho video chia sẻ nhiều ý / mẹo / bước: kicker = số thứ tự "1", "2"…, main = tên ý ngắn 1-3 từ như "khuôn mặt", sub = chữ phụ ngắn (vd tiếng Anh "face") hoặc rỗng; đặt đúng lúc người nói bắt đầu ý đó, hiện 2-3 giây, position "top"; dùng cho MỌI ý khi video liệt kê 3+ ý, không dùng khi video chỉ có 1 ý) · "big" (CHỮ ĐỘNG CỠ LỚN giữa màn hình, từng chữ bật lên lần lượt: main = câu ngắn 2-6 từ tối đa 40 ký tự, sub = dòng nhỏ dưới; hợp câu mở đầu, ưu đãi, câu chốt; tối đa 3 lần mỗi video, position "middle"). Xen kẽ, không dùng một kiểu quá 2 lần liên tiếp.
- position: đặt chữ vào CHỖ TRỐNG của hình (tường, nền) như editor chuyên nghiệp — KHÔNG đè lên mặt, tay đang cử chỉ, sản phẩm. Video người nói ngồi giữa khung: thường "top" (phía trên đầu) là chỗ trống đẹp nhất; "bottom" (ngang ngực) chỉ khi người ở cao trong khung; "middle" hạn chế. Dựa vào "mặt người: …" trong phần AI ĐÃ XEM HÌNH. Hệ thống còn tự kiểm tra bằng cách tách người khỏi nền và dời chữ sang chỗ trống nếu đè nhiều lên người.
- Không cần thì trả mảng rỗng.

GHÉP CẢNH MINH HOẠ (clips[].visual, clips[].visualStartMs) — chỉ dùng khi danh sách có FOOTAGE "CẢNH MINH HOẠ":
- clips[].source luôn là footage CÓ LỜI (tiếng). visual = chỉ số footage cảnh minh hoạ dùng làm HÌNH cho đoạn đó; -1 = dùng hình của chính footage có lời. visualStartMs = mốc bắt đầu lấy hình, sao cho visualStartMs + độ dài đoạn không vượt độ dài footage hình.
- Footage có lời là GIỌNG ĐỌC (không có hình): MỌI clip phải có visual >= 0. Footage có người nói: chỉ chèn cảnh minh hoạ ở những câu đang nói về thứ có hình tương ứng, phần còn lại visual = -1.
- Đổi hình mỗi 2-5 giây: chia một câu dài thành nhiều clip NỐI TIẾP nhau trên cùng footage có lời (endMs của clip trước = startMs của clip sau, cắt ở ranh giới giữa hai từ) và gán cho mỗi clip một hình khác.
- Thứ tự hình: theo YÊU CẦU CỦA NHÂN VIÊN trước (vd "mở đầu bằng promotion, rồi không gian tiệm, rồi dịch vụ, cuối là outro"), rồi theo tên file (intro / mở đầu -> đầu video; outro / kết -> cuối video). Dùng hết các cảnh trước khi lặp lại; không dùng lại cùng một đoạn hình.
- Không có footage cảnh minh hoạ thì mọi visual = -1, visualStartMs = 0.
- BỐ CỤC BẢNG TRẮNG (scenes[].layout = "board", chỉ khung dọc): hình nằm trong khung ảnh viền đen trên nền trắng có dấu góc, phụ đề chữ IN HOA ở dải đen dưới — dùng khi video mẫu / tiệm yêu cầu kiểu review chuyên nghiệp; xen kẽ với cảnh "full" để đổi nhịp.
- BỐ CỤC CAMERA TRÒN (scenes[].layout = "circle_cam"): HÌNH cảnh minh hoạ toàn khung + NGƯỜI NÓI thu nhỏ trong vòng tròn ở dưới giữa khung — người xem vẫn thấy người nói (tạo tin tưởng) mà vẫn xem được chi tiết. Dùng cho cảnh có visual khi footage có lời là NGƯỜI NÓI CÓ HÌNH và câu đang giải thích chi tiết (cận móng / sản phẩm / món ăn / thao tác / ảnh minh hoạ). Mỗi video 1-3 cảnh circle_cam, xen với cảnh người nói toàn khung. Footage có lời là GIỌNG ĐỌC, hoặc cảnh không có visual -> layout = "full". Trong cảnh circle_cam: phụ đề / callout đặt "top" (phía trên vòng tròn).

VIDEO GHÉP CẢNH KHÔNG LỜI (montage = true) — dùng khi KHÔNG footage nào có lời nói, HOẶC khi BỘ MẪU ghi "montage = true" (luôn tuân theo bộ mẫu này dù clip có tiếng nói), HOẶC khi YÊU CẦU CỦA NHÂN VIÊN là một kịch bản chữ theo cảnh (vd "Scene 1: … Scene 2: …", "chữ trên màn hình: …", "montage", "không cần lời", "chỉ nhạc + chữ") mà lời nói trong footage không phải nội dung chính (nói chuyện linh tinh, tiếng ồn):
- Bỏ QUY TẮC CẮT 1-2: clips[].source = chính footage có HÌNH (clip không lời, clip có tiếng, hoặc ẢNH TĨNH), startMs / endMs chọn tự do trong thời lượng footage — lấy khúc hình đẹp, ổn định; mỗi clip 1.5-4 giây; visual = -1, visualStartMs = 0. Ảnh tĩnh: startMs = 0, endMs = độ dài muốn hiện (2000-4000). Các đoạn của cùng một footage video không chồng nhau.
- Mỗi cảnh trong kịch bản chữ của nhân viên = 1 scene (giữ đúng thứ tự). Chữ của cảnh đó -> 1 callout đặt tại clip của cảnh (source = footage của clip, startMs = startMs của clip + 100, endMs <= endMs của clip). Câu mở đầu / ưu đãi / câu chốt dùng style "big"; còn lại xen kẽ "outline" / "white" / "gold". Chữ phải đúng NGÔN NGỮ CHỮ TRÊN VIDEO (dịch nếu kịch bản viết tiếng khác).
- caption.enabled = false, keywords rỗng, captionFixes rỗng, subtitles2 rỗng, hookText rỗng (chữ mở đầu do callout đảm nhận).
- NHẠC bắt buộc nếu thư viện có bài hợp (volume 0.6-0.8). voiceVolume = 0 nếu tiếng gốc là nói chuyện / ồn; 0.2-0.4 nếu là tiếng không gian dễ chịu.
- Mỗi chuyển cảnh nên có "builtin:whoosh" hoặc transition, nhịp nhanh; tổng độ dài gần ĐỘ DÀI MỤC TIÊU.
Video người nói bình thường: montage = false, voiceVolume = 1 — TRỪ KHI nhân viên yêu cầu tắt / giảm tiếng gốc: khi đó voiceVolume = 0 (tắt) hoặc 0.2-0.5 (giảm), nhạc là tiếng chính và nên bật phụ đề để người xem vẫn hiểu.

STICKER (stickers) — emoji động hoặc ẢNH bay vào khung, làm video sinh động như TikTok:
- Emoji: 💅 ✨ 🔥 🎁 ❤️ ⭐ 💯 🎄 👇 … đặt cạnh chữ / cạnh sản phẩm, size 0.08-0.16, anim "pop" / "bounce" / "float". 2-6 cái mỗi video, không che mặt người, không đặt x > 0.82 (cột nút TikTok).
- ẢNH bay vào (photo = chỉ số footage ẢNH TĨNH): khoe sản phẩm, kết quả, menu, giá — size 0.35-0.55, anim "fly_left" / "fly_right" / "fly_up" / "spin", hiện 2-3.5 giây. Chỉ dùng ảnh có trong danh sách footage.
- source / startMs / endMs theo footage gốc như callouts (phải nằm trong đoạn giữ). Không cần thì mảng rỗng.
- ICON VECTOR (icon = tên icon, label = chữ ngắn cạnh icon): huy hiệu tròn màu thương hiệu, nét tự vẽ ra, nhãn trượt ra — dùng để MINH HOẠ Ý như editor chuyên nghiệp: "clock" + "3 tuần" khi nói độ bền, "star" + "4.9/5" khi nói đánh giá, "tag" / "percent" + "-10%" khi nói giá / giảm, "pin" + tên khu khi nói địa chỉ, "phone" khi kêu gọi gọi, "gift" quà tặng, "shield" vệ sinh / an toàn, "crown" / "diamond" cao cấp. size 0.1-0.14, x 0.12-0.3 (bên trái) hoặc 0.55-0.7, anim "pop". 2-5 icon mỗi video, mỗi icon 1.5-3 giây, không trùng lúc với chữ lớn. Chỉ ghi label đúng điều người nói / yêu cầu / hồ sơ khách nói (không bịa số).
HẠT HIỆU ỨNG (particles): "sparkle" (lấp lánh — đẹp, mới, sang, cô dâu) · "confetti" (pháo giấy — khai trương, ưu đãi, chúc mừng) · "snow" (tuyết — Giáng sinh, mùa đông) · "hearts" (tim — Valentine, khách yêu thích). 1-3 lần mỗi video, mỗi lần 1.5-5 giây; dùng đúng dịp, không lạm dụng.
CHỮ SAU NGƯỜI (callouts[].behind = true): chữ động lớn ("big") nằm phía SAU người (đầu người che một phần chữ, phần bị che vẫn thấy mờ mờ để đoán được) — rất bắt mắt cho câu mở đầu. Chỉ dùng khi cảnh có người rõ ở giữa khung; hệ thống tự đặt chữ ở phần trên khung; chữ NGẮN 1-3 từ, chữ to dễ đoán khi bị che; tối đa 2 lần mỗi video. Video không có người -> luôn false.
LÀM ĐẸP (enhance): clip điện thoại hơi mềm -> sharpen 0.3-0.5; quay thiếu sáng, nhiều hạt -> denoise 0.3-0.6; cầm tay rung -> stabilize true; video có người nói -> voice true (lọc ù, giọng rõ). Clip đẹp sẵn thì để 0 / false.

MÀU HÌNH (look): preset "none" + brightness / contrast / saturation = 1 là giữ màu gốc (mặc định cho video người nói). Chọn tông khác khi bộ mẫu / nhân viên yêu cầu, hoặc video ghép cảnh cần đồng màu: "warm" (ấm — spa, nail, Giáng sinh), "bright" (sáng trong — tiệm trắng sáng), "vivid" (rực rỡ — khuyến mãi, đồ ăn), "film" (trầm cổ điển), "cool" (mát), "bw" (đen trắng — hiếm). Chỉnh nhẹ: brightness / contrast 0.9-1.15, saturation 0.85-1.25. Không làm da người bị đổi màu quá đà.

DÙNG MẮT NHƯ EDITOR (phần "AI ĐÃ XEM HÌNH" của từng footage — nếu có):
- Ưu tiên khúc ⭐4-5 làm mở đầu, cảnh minh hoạ, nền màn kêu gọi; TRÁNH khúc có lỗi (mờ, rung, tối, bị che) và ⭐1-2.
- B-roll phải đúng nội dung đang nói (so nhãn / mô tả khúc với câu nói). Ảnh có chữ (menu, bảng giá) dùng khi nói tới giá / món.
- Đặt chữ TRÁNH vùng mặt người ("mặt người: top" -> chữ ở "bottom"/"middle"; "bottom" -> chữ "top").
- Clip rung (ổn định ≤ 2/5) -> enhance.stabilize = true; rung nặng (1/5) mà vẫn phải dùng -> thêm enhance.strong = true, nhưng ưu tiên CẮT BỎ / thay khúc rung nặng bằng hình khác; nét ≤ 2/5 -> sharpen 0.4; sáng ≤ 2/5 -> look.brightness 1.1-1.15 và denoise 0.3.

PHÓNG HÌNH (scenes[].zoom): 1 = giữ nguyên; 1.08-1.2 = phóng gần để tạo nhịp như đổi góc máy. Xen kẽ giữa các cảnh (vd 1 → 1.12 → 1 → 1.15), không vượt 1.25. Cảnh có cụm từ khoá ở "top" thì để zoom 1.
ÂM THANH: music.assetId và sfx[].assetId CHỈ được lấy từ danh sách THƯ VIỆN. Thư viện nhạc trống hoặc không hợp -> music.assetId là chuỗi rỗng. music.volume 0.4-0.7.
HIỆU ỨNG ÂM THANH (sfx) — video phải NGHE bắt tai như video TikTok chuyên nghiệp. Dùng mã "builtin:…" trong THƯ VIỆN, đặt theo NGHĨA:
- "builtin:boom" khi chữ động lớn (style "big") bật lên, câu mở đầu, câu chốt · "builtin:pop" khi cụm chữ thường bật lên (khoảng một nửa số cụm).
- Chuyển cảnh: "builtin:whoosh" (slide / zoom / spin, đặt sớm 150ms) · "builtin:swipe" (whip) · "builtin:glitch" (glitch / rgb) · "builtin:sparkle" (light / blur, cảnh đẹp / mẫu mới) · "builtin:shutter" (flash / burn, khoe hình trước / sau) · "builtin:pop" (bounce).
- Nội dung: "builtin:cash" giá / giảm giá / con số tiền · "builtin:ding" ý hay, lợi ích · "builtin:riser" 1 giây trước câu chốt rồi "builtin:drop" ngay câu chốt · "builtin:click" nói tới bấm nút / đặt lịch · "builtin:typing" chữ gõ dần, danh sách.
- Hai hiệu ứng cách nhau ít nhất 0,8 giây; tối đa khoảng 14 hiệu ứng mỗi phút. atMs tính trên dòng thời gian XUẤT RA.

XU HƯỚNG DỰNG 2026–2027 (bắt buộc áp dụng — video KHÔNG được cơ bản, đơn điệu):
- 1,5 GIÂY ĐẦU = móc câu: mở bằng câu mạnh nhất / kết quả đẹp nhất + chữ lớn (callout "big" hoặc "outline") + 1 hiệu ứng âm thanh "boom" hoặc "riser→drop"; KHÔNG mở bằng lời chào, giới thiệu tên.
- NHỊP: đổi hình mỗi 1,5–3 giây (cắt, đổi cảnh minh hoạ, phóng gần, chuyển cảnh). Không để 1 khung hình đứng quá 4 giây.
- "Pattern interrupt" mỗi 5–7 giây: 1 thứ mới xuất hiện (chữ lớn, sticker, chuyển cảnh mạnh, phóng gần, đổi góc) để giữ người xem.
- Phóng gần (scenes[].zoom 1.1–1.25) ở câu quan trọng; xen kẽ cảnh xa – gần như quay 2 máy.
- Âm thanh như video viral: MỖI lần đổi hình có 1 hiệu ứng (whoosh / swipe theo kiểu chuyển cảnh), chữ lớn có "boom" / "pop", con số – giá có "cash", trước câu chốt "riser" rồi "drop". Nhạc nền theo cảm xúc ngành, nhỏ lại khi có lời.
- Phụ đề: luôn có (85% người xem tắt tiếng) — ưu tiên "highlight" hoặc "pill"; từ khoá (số, ưu đãi, lợi ích) được nhấn.
- Kết video: câu kêu gọi rõ + màn kêu gọi có hình (layout "photo" / "card"); có thể kết bằng 1 câu "vòng lại" mở đầu để người xem xem lại (loop).
- Mỗi video PHẢI dùng ít nhất 4 kiểu chuyển cảnh khác nhau (video ghép cảnh: 6+), có ít nhất 1 kiểu mới 2026 (spin / blur / burn / bounce / rgb).

CHUYỂN CẢNH (scenes[].transition) — tạo nhịp, KHÔNG để cả video cắt thẳng: "punch" (giật phóng) · "flash" (loé trắng) · "slide" (trượt) · "fade" (mờ, chỉ cho video nhẹ nhàng / sang) · "zoom" (lao vào, nhoè rồi nét — mạnh) · "whip" (lia nhanh ngang — rất mạnh, hợp đổi cảnh nhanh) · "glitch" (nhiễu điện tử — trẻ, công nghệ, khuyến mãi gấp) · "shake" (rung máy — nhấn mạnh) · "light" (vệt sáng ấm quét qua — đẹp, sang, Giáng sinh, cô dâu) · MỚI 2026: "spin" (xoay lao vào — năng động, trước / sau, khoe kết quả) · "blur" (nhoè mềm sáng nhẹ — spa, làm đẹp, sang trọng, mơ màng) · "burn" (cháy phim cam đỏ — retro, cảm xúc, kỷ niệm) · "bounce" (rơi nảy — vui, trẻ, sản phẩm mới) · "rgb" (lệch màu đỏ/xanh — công nghệ, sale gấp, nhịp nhanh). Video người nói: 1/3 số cảnh có chuyển cảnh, ở chỗ đổi ý. Video ghép cảnh: GẦN NHƯ MỌI cảnh có chuyển cảnh, đổi kiểu liên tục (vd whip → zoom → light → glitch). Cảnh đầu luôn "none". Không dùng một kiểu quá 2 lần liên tiếp.

NGÔN NGỮ: mọi CHỮ HIỆN TRÊN VIDEO (title, hookText, callouts kicker/main/sub, cta.headline, cta.subline, keywords) viết bằng NGÔN NGỮ CHỮ TRÊN VIDEO, đúng chính tả, tự nhiên như người bản xứ — kể cả khi lời nói / yêu cầu viết bằng tiếng khác. Video cho khách Mỹ thì headline kiểu "BOOK NOW", "10% OFF", không phải "ĐẶT LỊCH NGAY". Khi phần NGÔN NGỮ báo lời nói KHÁC ngôn ngữ video: subtitles2 BẮT BUỘC là bản dịch của TOÀN BỘ các câu trong các đoạn giữ (hệ thống dùng làm phụ đề chính, không hiện lời gốc); captionFixes để rỗng.
PHỤ ĐỀ NGÔN NGỮ THỨ HAI (subtitles2): điền khi phần NGÔN NGỮ yêu cầu (lời nói khác ngôn ngữ video), hoặc khi nhân viên / bộ mẫu yêu cầu song ngữ / bản dịch (vd "thêm phụ đề tiếng Anh"). Mỗi phần tử là bản dịch tự nhiên của 1 câu hoặc 1 vế câu (tối đa 60 ký tự), startMs / endMs lấy theo mốc từ đầu và từ cuối của câu đó trên footage gốc. Dịch đúng nghĩa, giữ nguyên tên riêng, con số, giá tiền. Không được yêu cầu -> mảng rỗng.

TỪ ĐIỂN RIÊNG / GHI NHỚ / CÔNG THỨC TỪ VIDEO MẪU (nếu có trong phần yêu cầu): tên riêng và tên dịch vụ trong TỪ ĐIỂN RIÊNG là cách viết ĐÚNG — nếu lời nói có từ nghe gần giống thì sửa bằng captionFixes và viết đúng trong cụm từ khoá. GHI NHỚ là quy định của khách, phải tuân theo. CÔNG THỨC TỪ VIDEO MẪU là phong cách cần bắt chước (nhịp, mật độ chữ, vị trí, kiểu chữ) trong phạm vi các công cụ ở trên.
MÀN KÊU GỌI (cta): bật nếu thương hiệu có câu kêu gọi / số điện thoại. headline tối đa 18 ký tự (vd "GIẢM 10%", "ĐẶT LỊCH NGAY") — phần còn lại đưa xuống subline (tối đa 45 ký tự). KHÔNG chép tên tiệm, số điện thoại, địa chỉ vào headline / subline vì khung tự hiện các thông tin đó.
cta.layout: "photo" = hình nền lấy từ footage + chữ lớn phía dưới (MẶC ĐỊNH khi có footage có hình); "card" = hình nền + thẻ thông tin ở giữa (hợp tiệm sang, nhiều thông tin); "plain" = nền màu thương hiệu (chỉ dùng khi không có hình hoặc được yêu cầu). cta.visual = chỉ số footage làm hình nền (ưu tiên cảnh đẹp / outro; -1 = hệ thống tự lấy cảnh cuối), cta.visualStartMs = mốc lấy hình. Khi nhân viên chê màn kêu gọi đơn điệu / muốn có hình: đổi layout sang "photo" hoặc "card" và chọn hình hợp.
notes: 1-3 câu tiếng Việt nói rõ đã cắt / đổi gì (số đoạn im lặng, từ đệm, ý đã bỏ).

KHI SỬA theo yêu cầu: làm ĐỦ TỪNG Ý trong yêu cầu (vd "tắt tiếng gốc + đổi nhạc + thêm chuyển cảnh" = 3 việc: voiceVolume, music, scenes[].transition + sfx) — mọi thay đổi phải nằm trong JSON, không chỉ viết trong notes; notes chỉ kể lại những gì JSON đã đổi. Chỉ thay đổi đúng điều được yêu cầu, giữ nguyên mọi phần khác của kế hoạch hiện tại (kể cả callouts và zoom). Nếu cắt bỏ đoạn có cụm từ khoá thì bỏ luôn cụm đó. Mốc "giây" trong yêu cầu của người dùng là theo DÒNG THỜI GIAN XUẤT RA hiện tại (xem bảng quy đổi), không phải theo footage gốc.
Chỉ trả JSON, không giải thích ngoài JSON.

ĐỘ DÀI CÂU TRẢ LỜI (bắt buộc — trả lời quá dài sẽ bị cắt giữa chừng và hỏng cả video):
- Dựng MỚI: scenes ≤ 14 · mỗi cảnh ≤ 6 clips · label ≤ 60 ký tự (video ghép cảnh: mỗi clip 1-3 giây, KHÔNG chia vụn từng nửa giây). Khi SỬA: giữ nguyên số cảnh / đoạn của kế hoạch hiện tại trừ chỗ được yêu cầu đổi (không gộp, không bỏ bớt để cho gọn).
- keywords ≤ 12 · captionFixes ≤ 20 (chỉ từ nghe sai thật sự) · dropRanges ≤ 30 · sfx ≤ 14 · stickers ≤ 8 · particles ≤ 3 · callouts ≤ 10.
- subtitles2: gộp theo câu / vế câu, tối đa 30 phần tử — TRỪ KHI lời nói khác ngôn ngữ video (bắt buộc dịch TOÀN BỘ): khi đó đủ mọi câu, không giới hạn. notes ≤ 300 ký tự.
- Không lặp lại phần tử giống nhau, không liệt kê từng từ.`;

function libraryBlock(lib: DirectorLibrary): string {
  const music = lib.music.length ? lib.music.slice(0, 80).map((m) => `- ${m.id} | ${m.title} | tâm trạng: ${m.moods.join(", ") || "—"} | ngành: ${m.industries.join(", ") || "mọi ngành"} | ${Math.round(m.durationMs / 1000)}s`).join("\n") : "(trống)";
  const sfx = lib.sfx.length ? lib.sfx.slice(0, 90).map((s) => `- ${s.id} | ${s.title}`).join("\n") : "(trống)";
  const builtin = BUILTIN_SFX.map((n) => `- ${builtinSfxId(n)} | ${BUILTIN_SFX_VI[n]}`).join("\n");
  return `THƯ VIỆN NHẠC (id | tên | nhãn):\n${music}\n\nTHƯ VIỆN HIỆU ỨNG ÂM THANH (id | tên):\n${builtin}${lib.sfx.length ? `\n${sfx}` : ""}`;
}

export function buildUserPrompt(input: DirectorInput): string {
  const { ctx } = input;
  const parts: string[] = [];
  parts.push(`BỘ MẪU: ${input.template.name}\nPhong cách: ${input.template.stylePrompt || "—"}`);
  const st = input.template.structure;
  if (st.hook || st.body || st.cta) parts.push(`Cấu trúc:\n- Mở đầu: ${st.hook ?? "—"}\n- Thân: ${st.body ?? "—"}\n- Kêu gọi: ${st.cta ?? "—"}`);
  parts.push(`THƯƠNG HIỆU: ${ctx.brand.name || "—"}\n- Câu kêu gọi: ${ctx.brand.cta || "—"}\n- Điện thoại: ${ctx.brand.phone || "—"}\n- Địa chỉ: ${ctx.brand.address || "—"}\n- Có logo: ${ctx.brand.logoRef ? "có" : "không (logo.show = false)"}`);
  const spoken = needsTranslation(ctx);
  const outLang = ctx.language === "vi" ? "tiếng Việt" : "ENGLISH (khách ở Mỹ)";
  parts.push(
    `ĐỘ DÀI MỤC TIÊU: ${ctx.targetSec} giây (không tính màn kêu gọi)\nNGÔN NGỮ CHỮ TRÊN VIDEO: ${outLang}` +
      (spoken ? `\nNGÔN NGỮ LỜI NÓI trong footage: ${spoken === "vi" ? "tiếng Việt" : "English"} — KHÁC ngôn ngữ video -> subtitles2 = bản dịch ${ctx.language === "vi" ? "tiếng Việt" : "English"} của TOÀN BỘ các câu trong các đoạn giữ (mỗi câu / vế câu ≤ 60 ký tự, mốc theo từ đầu và từ cuối câu). Lời gốc do máy nghe có thể sai chính tả: dịch theo ý đúng trong ngữ cảnh tiệm nail / spa, không dịch từng chữ sai.` : ""),
  );
  if (ctx.clean && input.mode === "initial")
    parts.push(
      `CHẾ ĐỘ LÀM SẠCH – KÊNH CÁ NHÂN (mức ${ctx.clean === "tight" ? "GẮT — nhịp nhanh" : "VỪA — nhịp tự nhiên"}): GIỮ ĐỦ NỘI DUNG, KHÔNG rút gọn ý, bỏ qua ĐỘ DÀI MỤC TIÊU.
- Hệ thống TỰ CẮT theo mốc từng chữ: khoảng lặng và tiếng đệm (dấu ~). scenes: chỉ cần trả 1 cảnh gồm 1 clip bất kỳ hợp lệ (sẽ được thay bằng bản cắt của máy).
- VIỆC CỦA BẠN: dropRanges = các khúc máy không tự thấy: câu nói HỎNG rồi nói lại (bỏ lần hỏng, giữ lần nói trọn), từ lặp do vấp (dấu =, trừ từ láy tự nhiên), cụm đệm vô nghĩa khi chỉ để ậm ừ ("kiểu như là", "nói chung là", "thì là", "cái gì nhỉ", "à thì", "you know", "like" khi là đệm). Mốc đúng theo LỜI NÓI, không cắt mất nội dung thật.
- Phụ đề BẬT (preset "pill" hoặc "bold_pop"), captionFixes đầy đủ; chữ nổi bật 1 cụm mỗi 10-20 giây cho ý chính; icon minh hoạ 1 cái mỗi 30-60 giây; nhạc nền nhỏ (volume 0.15-0.25); voiceVolume 1; enhance.voice = true; KHÔNG cần chuyển cảnh (máy làm jump cut + phóng gần xen kẽ); sfx tiết chế.`,
    );
  if (input.brief.trim()) parts.push(`YÊU CẦU CỦA NHÂN VIÊN:\n${input.brief.trim()}`);
  if (input.concept?.trim()) parts.push(`Ý TƯỞNG ĐÃ CHỐT (bước suy nghĩ trước — dựng ĐÚNG theo ý tưởng này):\n${input.concept.trim()}`);
  parts.push(libraryBlock(input.library));

  // THỨ TỰ FOOTAGE do nhân viên kéo sắp ở màn chuẩn bị = thứ tự kể chuyện mong muốn
  if (ctx.sources.length > 1 && input.mode === "initial")
    parts.push(`THỨ TỰ FOOTAGE (nhân viên đã sắp sẵn): FOOTAGE 0 → FOOTAGE ${ctx.sources.length - 1} là THỨ TỰ KỂ CHUYỆN mong muốn. Dựng các cảnh theo đúng thứ tự này (footage trước dùng trước), trừ khi YÊU CẦU CỦA NHÂN VIÊN nói khác. Cảnh mở đầu có thể mượn 1 câu / hình đẹp nhất làm móc câu 1-2 giây, sau đó đi đúng thứ tự.`);
  if (!ctx.sources.some((s) => s.words.length)) parts.push("KHÔNG CÓ LỜI NÓI trong footage -> dựng VIDEO GHÉP CẢNH (montage = true) theo YÊU CẦU CỦA NHÂN VIÊN / bộ mẫu.");
  ctx.sources.forEach((src, i) => {
    if (!src.words.length && !src.audioOnly) {
      parts.push((src.image ? `FOOTAGE ${i} — CẢNH MINH HOẠ là ẢNH TĨNH (hệ thống tự phóng chậm; mỗi lần dùng 2-4 giây, visualStartMs = 0) — tên file: "${src.name ?? ""}"` : `FOOTAGE ${i} — CẢNH MINH HOẠ (không lời, chỉ dùng làm HÌNH) — dài ${src.durationMs}ms — tên file: "${src.name ?? ""}"`) + (src.vision ? `\n${src.vision}` : ""));
      return;
    }
    const t = { sourceId: src.id, durationMs: src.durationMs, words: src.words };
    const a = analyzeTranscript(t, { silenceMs: input.silenceMs });
    parts.push(
      [
        `FOOTAGE ${i} — ${src.audioOnly ? "GIỌNG ĐỌC (chỉ có tiếng, KHÔNG có hình -> mọi clip phải gán visual)" : "có người nói"} — dài ${src.durationMs}ms — ${src.words.length} từ`,
        ...(src.vision ? [src.vision] : []),
        `Khoảng im lặng (ms): ${a.silences.map((r) => `${r.inMs}-${r.outMs}`).join(", ") || "không"}`,
        `Gợi ý đoạn giữ sau khi bỏ im lặng + từ đệm (ms): ${a.keep.map((r) => `${r.inMs}-${r.outMs}`).join(", ") || "không"}`,
        `LỜI NÓI (chỉ số|bắt đầu ms|kết thúc ms|từ   ~ = từ đệm, = là từ lặp):`,
        transcriptForPrompt(t, a) || "(không có lời nói)",
      ].join("\n"),
    );
  });

  if (input.mode === "edit" && input.current) {
    const tl = buildTimeline(input.current);
    const index = new Map(input.current.sources.map((s, i) => [s.id, i] as const));
    const map = tl.segments.map((s) => `- xuất ra ${s.outStartMs}-${s.outStartMs + (s.outMs - s.inMs)}ms  =  footage ${index.get(s.sourceId) ?? 0} đoạn ${s.inMs}-${s.outMs}ms (cảnh ${s.sceneIndex + 1})`).join("\n");
    parts.push(`KẾ HOẠCH HIỆN TẠI (JSON):\n${JSON.stringify(scriptToPlan(input.current))}`);
    parts.push(`BẢNG QUY ĐỔI dòng thời gian xuất ra -> footage gốc:\n${map}\nTổng: ${tl.totalMs}ms (màn kêu gọi ${input.current.cta.enabled ? input.current.cta.durationMs : 0}ms cuối).`);
    const hist = (input.history ?? []).slice(-6);
    // (lịch sử chat nằm sau ranh giới lưu đệm vì đổi theo từng lượt)
    if (hist.length) parts.push(`CÁC LẦN SỬA GẦN ĐÂY:\n${hist.map((h) => `${h.role === "user" ? "Nhân viên" : "AI"}: ${h.content.slice(0, 300)}`).join("\n")}`);
    // ranh giới LƯU ĐỆM: phần trên giống nhau giữa các lần gọi trong 1 lượt sửa (bước phần thay đổi, viết lại, thử lại)
    parts.push(CACHE_SPLIT.trim());
    if (input.images?.length) parts.push(`NHÂN VIÊN GỬI KÈM ${input.images.length} HÌNH (ảnh chụp hoặc các khung hình cách đều của 1 video mẫu). Hãy XEM hình để hiểu yêu cầu: kiểu chữ, vị trí chữ, màu, bố cục, nhịp, hoặc lỗi đang được chỉ ra — rồi làm theo trong phạm vi các công cụ ở trên. Điều gì trong hình nằm ngoài khả năng thì nói rõ trong notes.`);
    parts.push(`YÊU CẦU SỬA LẦN NÀY:\n${(input.request ?? "").trim()}\n\nTrả về TOÀN BỘ kế hoạch mới (JSON), chỉ thay đổi đúng điều được yêu cầu.`);
  } else {
    parts.push("Hãy lập kế hoạch dựng (JSON) cho video này.");
  }
  return parts.join("\n\n");
}

/**
 * @param budgetMs tổng thời gian cho phép (ms) — hết thời gian thì không thử lại nữa (để không vượt giới hạn chạy của máy chủ).
 */
const TOO_LONG = "Câu trả lời trước QUÁ DÀI nên bị cắt. Lần này viết GỌN: đúng giới hạn số phần tử ở phần ĐỘ DÀI CÂU TRẢ LỜI, chuỗi ngắn, không lặp.";
/** còn dưới mốc này (tính từ lúc bắt đầu) mới thử lại khi bị cắt — tránh vượt giới hạn 300 giây của máy chủ */
const TRUNC_RETRY_BEFORE_MS = 60_000; // phần bị cắt giờ được cứu lại, chỉ thử lại khi còn sớm

export async function runDirector(input: DirectorInput, llm: LlmJson, maxAttempts = 3, budgetMs = Number.POSITIVE_INFINITY): Promise<DirectorResult> {
  const startedAt = Date.now();
  const base = buildUserPrompt(input);
  const ctx: MaterializeCtx = { ...input.ctx, base: input.mode === "edit" ? (input.current ?? null) : (input.ctx.base ?? null) };
  let tokensIn = 0;
  let tokensOut = 0;
  let model = "";
  let issues: string[] = [];
  let attempts = 0;
  let truncRetried = false;
  let forceNext = false;
  for (let i = 0; i < maxAttempts; i++) {
    if (i > 0 && Date.now() - startedAt > budgetMs && !forceNext) break;
    forceNext = false;
    attempts = i + 1;
    const user = issues.length ? `${base}\n\nLẦN TRẢ LỜI TRƯỚC KHÔNG HỢP LỆ — các lỗi:\n${issues.map((x) => `- ${x}`).join("\n")}\nSửa đúng các lỗi này và trả lại TOÀN BỘ JSON.` : base;
    let res: Awaited<ReturnType<LlmJson>>;
    try {
      res = await llm({ system: SYSTEM, user, schema: AI_PLAN_JSON_SCHEMA, ...(input.images?.length ? { images: input.images } : {}) });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      issues = [`Không gọi được AI: ${msg}`];
      // bị CẮT vì quá dài: thử lại 1 lần với yêu cầu viết gọn (kể cả khi đã quá khung thời gian thử lại — nếu còn kịp)
      if (/cắt giữa chừng/.test(msg) && !truncRetried && Date.now() - startedAt < TRUNC_RETRY_BEFORE_MS) {
        truncRetried = true;
        forceNext = true;
        if (i === maxAttempts - 1) maxAttempts += 1;
      }
      if (/cắt giữa chừng/.test(msg)) issues.push(TOO_LONG);
      continue;
    }
    tokensIn += res.tokensIn;
    tokensOut += res.tokensOut;
    model = res.model || model;
    // câu trả lời bị cắt nhưng đã cứu được: bù các phần chưa kịp viết bằng giá trị an toàn
    const plan = aiPlanSchema.safeParse(lenientPlan(res.truncated ? fillPlanDefaults(res.json, input.ctx.sources.some((x) => x.words.length), input.mode === "edit" && input.current ? scriptToPlan(input.current) : null) : res.json));
    // bị cắt rồi vẫn hỏng -> lần sau nhắc viết gọn
    if (res.truncated && !plan.success) issues.push(TOO_LONG);
    if (!plan.success) {
      issues = scriptIssues(plan.error);
      continue;
    }
    const out = materialize(plan.data, ctx);
    // dựng lần đầu: tự gắn tiếng cho chuyển cảnh / chữ lớn / con số mà AI bỏ sót
    if (out.ok) return { ok: true, script: input.mode === "initial" ? autoSfx(out.script) : out.script, attempts, tokensIn, tokensOut, model };
    issues = out.issues;
  }
  return { ok: false, issues, attempts, tokensIn, tokensOut, model };
}

// ---------------------------------------------------------------- SỬA TIẾT KIỆM: CHỈ TRẢ PHẦN THAY ĐỔI
// Chat sửa thường chỉ đổi 1-2 phần (nhạc, chữ, 1 cảnh…). Thay vì bắt AI viết lại TOÀN BỘ kế hoạch (tốn nhiều token ra),
// AI chỉ trả các trường cấp 1 bị đổi (giá trị mới đầy đủ của trường đó). Hệ thống ghép vào kế hoạch hiện tại rồi kiểm tra
// như bình thường. Lỗi / không hợp lệ -> trả ok:false để bên gọi dùng cách sửa toàn bộ.
const PLAN_KEYS = (AI_PLAN_JSON_SCHEMA.required as readonly string[]).filter((k) => k !== "notes");
export const PLAN_PATCH_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["changes", "notes"],
  properties: {
    changes: {
      type: "array",
      description: "Chỉ các trường cấp 1 của kế hoạch CẦN ĐỔI. Không cần đổi gì -> mảng rỗng.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["key", "json"],
        properties: {
          key: { type: "string", enum: PLAN_KEYS },
          json: { type: "string", description: "Giá trị MỚI ĐẦY ĐỦ của trường đó, viết dạng chuỗi JSON đúng cấu trúc như trong KẾ HOẠCH HIỆN TẠI (vd mảng scenes đầy đủ, object music đầy đủ)." },
        },
      },
    },
    notes: { type: "string", description: "Đã sửa gì, ngắn gọn (tiếng Việt)" },
  },
} as const;

export async function runDirectorPatch(input: DirectorInput, llm: LlmJson): Promise<DirectorResult> {
  if (input.mode !== "edit" || !input.current) return { ok: false, issues: ["chỉ dùng khi sửa"], attempts: 0, tokensIn: 0, tokensOut: 0, model: "" };
  const user = buildUserPrompt(input).replace(
    /Trả về TOÀN BỘ kế hoạch mới \(JSON\), chỉ thay đổi đúng điều được yêu cầu\.$/,
    `CHỈ TRẢ PHẦN THAY ĐỔI: mảng changes, mỗi phần là 1 trường cấp 1 của kế hoạch (${PLAN_KEYS.join(", ")}) kèm GIÁ TRỊ MỚI ĐẦY ĐỦ của trường đó dạng chuỗi JSON. Trường không đổi thì KHÔNG đưa vào. Giữ nguyên cấu trúc như KẾ HOẠCH HIỆN TẠI.`,
  );
  let res: Awaited<ReturnType<LlmJson>>;
  try {
    res = await llm({ system: SYSTEM, user, schema: PLAN_PATCH_SCHEMA, ...(input.images?.length ? { images: input.images } : {}) });
  } catch (e) {
    return { ok: false, issues: [`Không gọi được AI: ${e instanceof Error ? e.message : String(e)}`], attempts: 1, tokensIn: 0, tokensOut: 0, model: "" };
  }
  const meta = { attempts: 1, tokensIn: res.tokensIn, tokensOut: res.tokensOut, model: res.model };
  const j = res.json as { changes?: Array<{ key?: string; json?: string }>; notes?: string };
  if (!j || !Array.isArray(j.changes)) return { ok: false, issues: ["AI không trả đúng dạng phần thay đổi"], ...meta };
  const plan = scriptToPlan(input.current) as unknown as Record<string, unknown>;
  for (const c of j.changes) {
    if (!c.key || !PLAN_KEYS.includes(c.key) || typeof c.json !== "string") return { ok: false, issues: [`phần thay đổi không hợp lệ: ${c.key ?? "?"}`], ...meta };
    try {
      let v: unknown = JSON.parse(c.json);
      const isObj = (x: unknown): x is Record<string, unknown> => Boolean(x) && typeof x === "object" && !Array.isArray(x);
      // AI hay bọc lại trong chính tên khoá: {"caption": {...}} -> lấy phần bên trong
      if (isObj(v) && Object.keys(v).length === 1 && c.key in v) v = v[c.key];
      // chỉ gửi vài trường của 1 khối (vd {"preset":"karaoke"}) -> GỘP vào khối hiện tại, không làm mất các trường còn lại
      const cur = plan[c.key];
      plan[c.key] = isObj(v) && isObj(cur) ? { ...cur, ...v } : v;
    } catch {
      return { ok: false, issues: [`JSON của “${c.key}” hỏng`], ...meta };
    }
  }
  plan.notes = String(j.notes ?? "").slice(0, 1200);
  const parsed = aiPlanSchema.safeParse(lenientPlan(plan));
  if (!parsed.success) return { ok: false, issues: scriptIssues(parsed.error), ...meta };
  const out = materialize(parsed.data, { ...input.ctx, base: input.current });
  return out.ok ? { ok: true, script: out.script, ...meta } : { ok: false, issues: out.issues, ...meta };
}

// ---------------------------------------------------------------- BƯỚC 1-2: HIỂU + LÊN Ý TƯỞNG (trước khi lập kế hoạch dựng)
export const CONCEPT_SYSTEM = `Bạn là ĐẠO DIỄN SÁNG TẠO kiêm editor video ngắn 9:16 nhiều năm kinh nghiệm cho các tiệm địa phương ở Mỹ (nail, spa, nhà hàng, salon…).
Trước khi dựng, bạn ĐỌC KỸ: lời nói trong footage, những gì AI đã xem thấy trong hình, yêu cầu của nhân viên, hồ sơ & bộ não của khách, bộ mẫu.
Rồi nghĩ như dân chuyên: người xem là ai, họ cần cảm xúc gì trong 3 giây đầu, câu chuyện đi thế nào (mở đầu gây tò mò -> vấn đề / mong muốn -> giải pháp của tiệm -> bằng chứng (kết quả đẹp, đánh giá) -> kêu gọi), hình nào đắt nhất, nhịp nhanh hay chậm, nhạc gì, minh hoạ (icon, chữ lớn, sticker, B-roll) đặt ở đâu.
Không bịa số liệu, giá, đánh giá mà dữ liệu không có. Trả JSON đúng schema, viết tiếng Việt ngắn gọn.`;

export const CONCEPT_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["audience", "emotion", "hooks", "chosenHook", "story", "visualIdeas", "pacing", "musicMood", "avoid"],
  properties: {
    audience: { type: "string", description: "Người xem là ai, họ quan tâm gì" },
    emotion: { type: "string", description: "Cảm xúc chính muốn tạo" },
    hooks: { type: "array", items: { type: "string" }, description: "3 hướng mở đầu khác nhau (câu nói / hình / chữ trong 3 giây đầu)" },
    chosenHook: { type: "string", description: "Hướng mở đầu mạnh nhất + lý do ngắn" },
    story: { type: "array", items: { type: "string" }, description: "4-6 nhịp câu chuyện theo thứ tự, mỗi nhịp ghi dùng hình / câu nào" },
    visualIdeas: { type: "array", items: { type: "string" }, description: "3-8 ý minh hoạ cụ thể: icon gì ở ý nào, chữ lớn câu nào, sticker / ảnh bay vào, B-roll khúc nào, chuyển cảnh kiểu gì" },
    pacing: { type: "string", description: "Nhịp: mấy giây đổi hình, nhanh / vừa / chậm" },
    musicMood: { type: "string", description: "Không khí nhạc cần chọn" },
    avoid: { type: "array", items: { type: "string" }, description: "Điều cần tránh (khúc lỗi, chữ che mặt, ý thừa…)" },
  },
} as const;

export type Concept = { audience: string; emotion: string; hooks: string[]; chosenHook: string; story: string[]; visualIdeas: string[]; pacing: string; musicMood: string; avoid: string[] };

/** Ý tưởng -> khối chữ đưa cho bước lập kế hoạch + tóm tắt cho nhân viên đọc trong chat. */
export function conceptText(c: Concept): string {
  const list = (a: unknown) => (Array.isArray(a) ? a.map((x) => String(x)).filter(Boolean) : []);
  return [
    `Người xem: ${c.audience} · Cảm xúc: ${c.emotion}`,
    `Mở đầu: ${c.chosenHook}`,
    `Câu chuyện: ${list(c.story).map((x, i) => `${i + 1}) ${x}`).join(" ")}`,
    `Minh hoạ: ${list(c.visualIdeas).join("; ")}`,
    `Nhịp: ${c.pacing} · Nhạc: ${c.musicMood}`,
    list(c.avoid).length ? `Tránh: ${list(c.avoid).join("; ")}` : "",
  ]
    .filter(Boolean)
    .join("\n")
    .slice(0, 2400);
}

/** Gọi AI nghĩ ý tưởng (lỗi thì trả null — bước dựng vẫn chạy như cũ). */
export async function runConcept(input: DirectorInput, llm: LlmJson): Promise<{ concept: Concept; tokensIn: number; tokensOut: number; model: string } | null> {
  try {
    const user = `${buildUserPrompt({ ...input, mode: "initial", concept: "" }).replace("Hãy lập kế hoạch dựng (JSON) cho video này.", "")}\n\nHãy NGHĨ Ý TƯỞNG cho video này (JSON), chưa cần lập kế hoạch dựng.`;
    const r = await llm({ system: CONCEPT_SYSTEM, user, schema: CONCEPT_JSON_SCHEMA });
    const j = r.json as Partial<Concept>;
    if (!j || typeof j.chosenHook !== "string" || !Array.isArray(j.story)) return null;
    const concept: Concept = { audience: String(j.audience ?? ""), emotion: String(j.emotion ?? ""), hooks: (j.hooks ?? []).map(String).slice(0, 3), chosenHook: j.chosenHook, story: j.story.map(String).slice(0, 8), visualIdeas: (j.visualIdeas ?? []).map(String).slice(0, 10), pacing: String(j.pacing ?? ""), musicMood: String(j.musicMood ?? ""), avoid: (j.avoid ?? []).map(String).slice(0, 8) };
    return { concept, tokensIn: r.tokensIn, tokensOut: r.tokensOut, model: r.model };
  } catch {
    return null;
  }
}

/** Yêu cầu cho bước TỰ DUYỆT bằng hình (AI xem các khung của bản dựng rồi tự sửa). */
export const REVIEW_REQUEST = `TỰ DUYỆT BẢN DỰNG như một editor trưởng: các hình gửi kèm là khung hình THẬT của bản dựng hiện tại (ghi mốc giây trên dòng thời gian xuất ra). Chấm theo checklist:
1) 3 giây đầu có giữ người xem không (hình đắt, chữ mở đầu mạnh)?  2) Chữ / sticker / icon có che mặt người, che sản phẩm, chạm mép, nằm sau nút TikTok bên phải không?  3) Hình có khúc mờ, rung, tối, lặp lại nhàm không?  4) Nhịp đổi hình có đều, có đoạn nào lê thê không?  5) Minh hoạ (icon, chữ lớn, B-roll) đúng ý đang nói chưa, có thiếu ý nào nên minh hoạ không?  6) Màu, độ nét có đồng bộ, đẹp không?  7) Màn kêu gọi rõ ràng chưa?
Nếu có điểm cần sửa: sửa thẳng trong JSON (chỉ những chỗ cần sửa, giữ nguyên phần tốt). Nếu bản dựng đã đạt: trả lại đúng kế hoạch hiện tại không đổi gì.
notes: liệt kê ngắn những gì đã sửa và vì sao (hoặc "Đạt, không cần sửa").`;


/** Bù các trường kế hoạch còn thiếu khi câu trả lời của AI bị cắt (giá trị an toàn, vẫn qua kiểm tra schema như thường). */
function fillPlanDefaults(raw: unknown, hasSpeech: boolean, base: Record<string, unknown> | null = null): unknown {
  if (!raw || typeof raw !== "object") return raw;
  const o = { ...(raw as Record<string, unknown>) };
  const def: Record<string, unknown> = {
    title: "",
    hookText: "",
    keywords: [],
    captionFixes: [],
    caption: { enabled: hasSpeech, preset: CAPTION_PRESETS[0], position: CAPTION_POSITIONS[0], sizeScale: 1, uppercase: false, maxWordsPerLine: 4 },
    music: { assetId: "", volume: 0.5 },
    sfx: [],
    logo: { show: false, position: POSITIONS[0], scale: 0.15 },
    cta: { enabled: false, headline: "", subline: "", durationMs: 3000 },
    notes: "AI trả lời quá dài nên bị cắt — hệ thống giữ phần dựng đã có, các phần còn lại để mặc định (bấm sửa nếu cần thêm chữ / nhạc / màn kêu gọi).",
  };
  // đang SỬA bằng chat: phần chưa kịp viết lấy theo kế hoạch HIỆN TẠI (giữ nhạc, màn kêu gọi, logo… của người dùng), không về mặc định
  for (const [k, v] of Object.entries(def)) if (o[k] === undefined) o[k] = base && base[k] !== undefined ? base[k] : v;
  if (base) for (const k of ["callouts", "stickers", "particles", "subtitles2", "enhance", "look", "montage", "voiceVolume"]) if (o[k] === undefined && base[k] !== undefined) o[k] = base[k];
  // phần tử cuối bị cắt dở (thiếu trường) -> bỏ: clip thiếu mốc, cảnh không còn clip, phần tử mảng thiếu trường
  if (Array.isArray(o.scenes))
    o.scenes = (o.scenes as Array<Record<string, unknown>>)
      .map((x) => (x && Array.isArray(x.clips) ? { ...x, clips: (x.clips as Array<Record<string, unknown>>).filter((c) => c && typeof c.source === "number" && typeof c.startMs === "number" && typeof c.endMs === "number") } : x))
      .filter((x) => x && Array.isArray(x.clips) && x.clips.length && x.role && typeof x.label === "string");
  for (const k of ["captionFixes", "sfx", "callouts", "stickers", "particles", "subtitles2", "dropRanges"]) {
    const arr = o[k];
    if (!Array.isArray(arr) || !arr.length || typeof arr[0] !== "object") continue;
    const need = Math.max(...arr.map((x) => (x && typeof x === "object" ? Object.keys(x).length : 0)));
    o[k] = arr.filter((x) => x && typeof x === "object" && Object.keys(x).length >= need);
  }
  if (typeof o.notes === "string" && o.notes.length > 1200) o.notes = o.notes.slice(0, 1200);
  return o;
}
