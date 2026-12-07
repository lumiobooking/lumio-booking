"use client";

import { useState } from "react";

import { api, fmtUsd } from "@/components/ai-video/av-shared";

// =====================================================================
// TAB "🚀 Đăng & ý tưởng" trong phòng dựng:
//  1) Bộ đăng bài: caption EN / VI, hashtag, từ khoá SEO địa phương (copy 1 bấm)
//  2) 3 câu mở đầu thay thế (giá · cảm xúc · kết quả) — bấm "Áp dụng" là AI sửa 3 giây đầu
//  3) Review Google 4-5 sao THẬT của tiệm -> bấm "Đưa vào video"
//  4) Kiểu dựng nhanh: Before/After · Bảng giá / menu · 3 lý do · Hậu trường…
// Mọi thay đổi video đều đi qua AI Chat (có phiên bản, hoàn tác được như sửa bình thường).
// =====================================================================

type Kit = { captionEn: string; captionVi: string; hashtags: string[]; keywords: string[]; hooks: Array<{ style: string; text: string }>; broll?: Array<{ shot: string; prompt: string; say: string }>; costUsd: number };
type Reviews = { reviews: Array<{ author: string; rating: number; text: string; when: string }>; place: string; rating: number | null; total: number | null };

const HOOK_VI: Record<string, string> = { gia: "💲 Giá / ưu đãi", camxuc: "💬 Cảm xúc / tò mò", ketqua: "✨ Kết quả" };

/** Kiểu dựng nhanh: gửi yêu cầu dựng lại theo khuôn có sẵn (AI dùng footage hiện có). */
const PRESETS: Array<[string, string]> = [
  [
    "🎓 Chuyên gia chia sẻ",
    "Dựng lại kiểu CHUYÊN GIA CHIA SẺ (người nói trước camera, nhịp chuyên nghiệp): mở đầu câu móc mạnh nhất + chữ lớn đặt SAU người; mỗi ý chính dùng callout kiểu SỐ CHƯƠNG (chapter: kicker = 1, 2, 3…, main = tên ý 1-3 từ, sub = chữ phụ ngắn); phụ đề tô vàng từ khoá; những câu nói về chi tiết thì chèn CẢNH MINH HOẠ toàn khung với bố cục camera tròn (circle_cam: người nói trong vòng tròn) nếu có footage minh hoạ; màu ấm; đổi góc (zoom) xen kẽ; kết bằng màn kêu gọi. Giữ nguyên nội dung lời nói.",
  ],
  [
    "🔀 Before / After",
    "Dựng lại theo kiểu BEFORE / AFTER: mở đầu bằng cảnh TRƯỚC (chữ lớn “BEFORE”), chuyển cảnh mạnh có tiếng “whoosh” sang cảnh SAU đẹp nhất (chữ lớn “AFTER”), phóng gần chi tiết thành phẩm, kết bằng màn kêu gọi. Nhịp nhanh, nhạc sôi động. Nếu không rõ cảnh nào là trước / sau thì lấy cảnh đang làm làm TRƯỚC, cảnh hoàn thiện làm SAU.",
  ],
  [
    "🧾 Bảng giá / menu",
    "Dựng lại kiểu GIỚI THIỆU BẢNG GIÁ / MENU: mỗi món / dịch vụ 1 cảnh 1.5-2.5 giây, chữ lớn tên + giá (chỉ dùng giá thấy trong hình / lời nói, KHÔNG bịa), sắp xếp từ giá thấp đến cao, tiếng “pop” mỗi lần đổi món, kết bằng màn kêu gọi.",
  ],
  [
    "3️⃣ 3 lý do chọn tiệm",
    "Dựng lại kiểu “3 LÝ DO NÊN ĐẾN TIỆM”: mở đầu câu hỏi gây tò mò, sau đó 3 phần đánh số 1-2-3 (chữ lớn), mỗi phần 1 lợi ích thấy được trong footage, kết bằng màn kêu gọi.",
  ],
  [
    "🎥 Hậu trường",
    "Dựng lại kiểu HẬU TRƯỜNG (behind the scenes): nhịp tự nhiên, nhiều cảnh tay thợ đang làm, chữ nhỏ chú thích từng bước, nhạc nhẹ, kết bằng thành phẩm + màn kêu gọi.",
  ],
  [
    "⚡ Trend nhanh 15s",
    "Rút gọn thành bản TREND 15 GIÂY: chỉ giữ cảnh đẹp nhất, cắt khớp phách nhạc, chữ mở đầu ≤ 6 từ, không phụ đề dài, kết bằng màn kêu gọi ngắn.",
  ],
];

const box = "rounded-xl border border-[#232836] bg-[#11151d] p-3";
const btn = "rounded-lg bg-[#2563eb] px-3 py-1.5 text-[12.5px] font-bold text-white disabled:opacity-50";
const ghost = "rounded-md border border-[#2d3344] px-2 py-0.5 text-[11px] font-semibold text-[#cdd3df] hover:border-[#4b5468] disabled:opacity-50";

function Copy({ text }: { text: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      className={ghost}
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setOk(true);
          window.setTimeout(() => setOk(false), 1500);
        });
      }}
    >
      {ok ? "✓ Đã chép" : "Chép"}
    </button>
  );
}

export function GrowPanel({ projectId, editable, onChat }: { projectId: string; editable: boolean; onChat: (message: string) => void }) {
  const [kit, setKit] = useState<Kit | null>(null);
  const [rv, setRv] = useState<Reviews | null>(null);
  const [busy, setBusy] = useState<"kit" | "reviews" | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function load(action: "kit" | "reviews") {
    setBusy(action);
    setErr(null);
    const r = await api<Kit | Reviews>(`/api/ai-video/projects/${projectId}/grow`, { method: "POST", body: { action } });
    setBusy(null);
    if (!r.ok) return setErr(r.error);
    if (action === "kit") setKit(r.data as Kit);
    else setRv(r.data as Reviews);
  }

  const short = (t: string) => (t.length > 130 ? `${t.slice(0, 127).replace(/\s+\S*$/, "")}…` : t);

  return (
    <div className="grid content-start gap-2.5 overflow-y-auto p-3 text-[12.5px] text-[#cdd3df]">
      {err ? <p className="rounded-lg bg-[#3b1d1d] px-2.5 py-1.5 text-[#fca5a5]">{err}</p> : null}

      {/* 1-2. BỘ ĐĂNG BÀI + 3 CÂU MỞ ĐẦU */}
      <section className={box}>
        <div className="flex items-center gap-2">
          <b className="flex-1 text-[13px] text-[#e7eaf0]">🚀 Bộ đăng bài</b>
          <button type="button" className={btn} disabled={busy !== null} onClick={() => void load("kit")}>
            {busy === "kit" ? "Đang viết…" : kit ? "Viết lại" : "✨ Viết caption + hashtag"}
          </button>
        </div>
        <p className="mt-1 text-[11px] text-[#7f889b]">Caption EN / VI, hashtag, từ khoá tìm kiếm địa phương và 3 câu mở đầu để thử — AI đọc lời nói trong video + thông tin tiệm.</p>
        {kit ? (
          <div className="mt-2.5 grid gap-2.5">
            {(
              [
                ["Caption tiếng Anh", kit.captionEn],
                ["Caption tiếng Việt", kit.captionVi],
                ["Hashtag", kit.hashtags.join(" ")],
                ["Từ khoá tìm kiếm (tiêu đề / Google Business)", kit.keywords.join(" · ")],
              ] as const
            ).map(([label, text]) =>
              text ? (
                <div key={label}>
                  <div className="mb-0.5 flex items-center gap-2">
                    <span className="flex-1 text-[11px] font-bold uppercase tracking-wide text-[#7f889b]">{label}</span>
                    <Copy text={text} />
                  </div>
                  <p className="whitespace-pre-wrap rounded-lg bg-[#0b0e14] px-2.5 py-1.5 text-[#e7eaf0]">{text}</p>
                </div>
              ) : null,
            )}
            {kit.hooks.length ? (
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wide text-[#7f889b]">3 câu mở đầu để thử (3 giây đầu)</span>
                <div className="mt-1 grid gap-1.5">
                  {kit.hooks.map((h, i) => (
                    <div key={i} className="flex items-center gap-2 rounded-lg bg-[#0b0e14] px-2.5 py-1.5">
                      <span className="w-28 shrink-0 text-[11px] text-[#8db4ff]">{HOOK_VI[h.style] ?? h.style}</span>
                      <b className="min-w-0 flex-1 text-[#e7eaf0]">{h.text}</b>
                      <button type="button" className={ghost} disabled={!editable} onClick={() => onChat(`Đổi chữ mở đầu (3 giây đầu) thành đúng câu: “${h.text}”. Giữ nguyên mọi phần khác của video.`)}>
                        Áp dụng
                      </button>
                    </div>
                  ))}
                </div>
                <p className="mt-1 text-[11px] text-[#7f889b]">Mẹo: áp dụng từng câu → xuất 3 bản → đăng thử, bản nào nhiều lượt xem thì dùng kiểu đó. Mỗi lần áp dụng tạo 1 phiên bản (hoàn tác ở tab Phiên bản).</p>
              </div>
            ) : null}
            <span className="text-right text-[10.5px] text-[#5f687a]">chi phí AI {fmtUsd(kit.costUsd)}</span>
          </div>
        ) : null}
      </section>

      {/* 2b. CẢNH MINH HOẠ NÊN THÊM (cho bố cục camera tròn) */}
      {kit?.broll?.length ? (
        <section className={box}>
          <b className="text-[13px] text-[#e7eaf0]">🎞 Cảnh minh hoạ nên thêm (camera tròn)</b>
          <p className="mt-1 text-[11px] text-[#7f889b]">Quay cận theo gợi ý, hoặc chép câu lệnh vào “Ảnh AI” ở mục Footage (video nháp) để tạo ảnh minh hoạ. Có cảnh minh hoạ thì bấm kiểu “🎓 Chuyên gia chia sẻ” — người nói sẽ hiện trong vòng tròn trên cảnh cận.</p>
          <div className="mt-2 grid gap-1.5">
            {kit.broll.map((b, i) => (
              <div key={i} className="rounded-lg bg-[#0b0e14] px-2.5 py-2">
                <div className="flex items-center gap-2">
                  <b className="min-w-0 flex-1 text-[#e7eaf0]">{b.shot}</b>
                  <Copy text={b.prompt} />
                </div>
                {b.say ? <p className="mt-0.5 text-[11px] text-[#7f889b]">khi nói: “{b.say}”</p> : null}
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* 3. REVIEW GOOGLE THẬT */}
      <section className={box}>
        <div className="flex items-center gap-2">
          <b className="flex-1 text-[13px] text-[#e7eaf0]">⭐ Review Google của tiệm</b>
          <button type="button" className={btn} disabled={busy !== null} onClick={() => void load("reviews")}>
            {busy === "reviews" ? "Đang lấy…" : rv ? "Lấy lại" : "Lấy review 4-5 sao"}
          </button>
        </div>
        <p className="mt-1 text-[11px] text-[#7f889b]">Review THẬT trên Google Maps (Google trả tối đa 5 review). Bấm “Đưa vào video” để AI thêm thẻ review ⭐ trước màn kêu gọi.</p>
        {rv ? (
          <div className="mt-2 grid gap-1.5">
            <span className="text-[11.5px] text-[#9aa3b5]">
              {rv.place}
              {rv.rating ? ` · ${rv.rating}★` : ""}
              {rv.total ? ` · ${rv.total} review` : ""}
            </span>
            {rv.reviews.length ? (
              rv.reviews.map((r, i) => (
                <div key={i} className="rounded-lg bg-[#0b0e14] px-2.5 py-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[#facc15]">{"★".repeat(r.rating)}</span>
                    <b className="min-w-0 flex-1 truncate text-[#e7eaf0]">{r.author}</b>
                    <span className="text-[10.5px] text-[#5f687a]">{r.when}</span>
                  </div>
                  <p className="mt-1 text-[#cdd3df]">{short(r.text)}</p>
                  <div className="mt-1.5 flex justify-end">
                    <button
                      type="button"
                      className={ghost}
                      disabled={!editable}
                      onClick={() => onChat(`Thêm review THẬT của khách vào video: thẻ chữ nổi ${"⭐".repeat(r.rating)} hiện 3-4 giây ngay trước màn kêu gọi, nội dung (giữ nguyên ý, có thể rút gọn ≤ 120 ký tự, ${"không dịch nếu video cùng ngôn ngữ"}): “${short(r.text)}” — ${r.author}. Thêm tiếng “ding” nhẹ khi thẻ hiện. Giữ nguyên mọi phần khác.`)}
                    >
                      Đưa vào video
                    </button>
                  </div>
                </div>
              ))
            ) : (
              <p className="text-[#9aa3b5]">Chưa có review 4-5 sao đủ dài để dùng.</p>
            )}
          </div>
        ) : null}
      </section>

      {/* 4. KIỂU DỰNG NHANH */}
      <section className={box}>
        <b className="text-[13px] text-[#e7eaf0]">🎬 Kiểu dựng nhanh</b>
        <p className="mt-1 text-[11px] text-[#7f889b]">AI dựng lại video theo khuôn có sẵn bằng footage hiện có (tạo phiên bản mới, hoàn tác được).</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {PRESETS.map(([label, msg]) => (
            <button key={label} type="button" disabled={!editable} onClick={() => confirm(`Dựng lại video theo kiểu “${label}”?`) && onChat(msg)} className="rounded-full border border-[#2d3344] bg-[#0b0e14] px-2.5 py-1 text-[12px] font-semibold text-[#e7eaf0] hover:border-[#4b5468] disabled:opacity-50">
              {label}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
