"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { areaCls, btnSm, inputCls, labelCls } from "@/components/ai-video/av-shared";
import type { ScriptTweak } from "@/lib/ai-video/materialize";
import { CAPTION_POSITIONS, CAPTION_PRESETS, POSITIONS, type EditScript } from "@/lib/ai-video/script";
import { fmtClock } from "@/lib/ai-video/timeline";
import type { AvDetail } from "@/lib/ai-video/types";
import { fmtDateTime } from "@/lib/date-format";
import { UI } from "@/lib/ui-type";

// Các bảng bên phải trình dựng: Chat sửa · Âm thanh · Phụ đề · Thương hiệu · Phiên bản.
// Mỗi lần bấm "Áp dụng" = 1 phiên bản mới (máy chủ kiểm tra schema rồi mới lưu).

export type ApplyTweak = (tweak: ScriptTweak, note: string) => void;

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className={labelCls}>{label}</span>
      {children}
    </label>
  );
}

function RangeRow({ label, value, min, max, step, onChange, show }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; show: string }) {
  return (
    <label className="block">
      <span className={`${labelCls} flex justify-between`}>
        {label} <b className="font-semibold tabular-nums text-[#101828]">{show}</b>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-[#1e77d8]" />
    </label>
  );
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 text-[13.5px] text-[#344054]">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-[#1e77d8]" />
      {label}
    </label>
  );
}

// ---------------------------------------------------------------- CHAT SỬA
/** AI ĐANG LÀM: đồng hồ đếm giây + đang ở bước nào (trước đây chỉ 1 dòng "20–90 giây" đứng im 3 phút -> tưởng AI không làm gì) */
function ChatWorking({ lastUser }: { lastUser: string }) {
  const [sec, setSec] = useState(0);
  useEffect(() => {
    const t0 = Date.now();
    const t = window.setInterval(() => setSec(Math.round((Date.now() - t0) / 1000)), 1000);
    return () => window.clearInterval(t);
  }, []);
  const big = /dựng lại|làm lại|toàn bộ|xu hướng|viết lại|đổi hết|ý tưởng|kịch bản mới/i.test(lastUser);
  const steps = big
    ? [
        [0, "🧠 Đạo diễn AI đọc lại lời nói, hình và kịch bản hiện tại"],
        [20, "✍️ Viết lại toàn bộ kịch bản: chia cảnh, nhịp, chuyển cảnh"],
        [70, "🔤 Đặt phụ đề, cụm chữ lớn, sticker"],
        [110, "🔊 Ghép hiệu ứng âm thanh, nhạc, màn kêu gọi"],
        [150, "✅ Kiểm tra kịch bản (mốc thời gian, chữ không đè người)"],
        [200, "⏳ Kịch bản dài — AI đang hoàn tất, sắp xong"],
      ]
    : [
        [0, "🧠 AI đọc yêu cầu và kịch bản hiện tại"],
        [12, "✍️ Sửa đúng phần được yêu cầu"],
        [45, "✅ Kiểm tra lại kịch bản"],
        [90, "⏳ Đang thử cách khác cho chắc — sắp xong"],
      ];
  const cur = [...steps].reverse().find(([at]) => sec >= (at as number))?.[1] ?? steps[0][1];
  return (
    <div className="max-w-[92%] rounded-xl rounded-bl-[4px] bg-[#eff6ff] px-3 py-2 text-[13.5px] text-[#1e3a8a]">
      <b className="flex items-center gap-2">
        <span className="h-2 w-2 animate-pulse rounded-full bg-[#1e77d8]" />
        {cur}
      </b>
      <span className="mt-0.5 block text-[12px] text-[#475467]">
        {sec}s · {big ? "dựng lại cả video thường mất 1–4 phút" : "sửa nhỏ thường mất 20–90 giây"} — cứ để trang mở, xong sẽ tự hiện bản mới.
      </span>
    </div>
  );
}

const SUGGEST = ["Thêm cụm từ khoá lớn cho ý chính", "Thêm phụ đề tiếng Anh", "Thêm hiệu ứng âm thanh và chuyển cảnh", "Dựng lại theo video mẫu", "Phóng gần ở cảnh 2", "Cắt giây 12 đến 15", "Bỏ câu cuối"];

export function ChatPanel({ chat, busy, editable, onSend }: { chat: AvDetail["chat"]; busy: boolean; editable: boolean; onSend: (message: string, files: File[]) => Promise<boolean> | void }) {
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [over, setOver] = useState(false);
  /** Nhận ảnh / video từ dán (Ctrl+V), kéo thả, hoặc nút 📎 — tối đa 3 file. Trả true nếu có file hợp lệ. */
  const addFiles = (list: FileList | File[] | null | undefined): boolean => {
    const picked = Array.from(list ?? []).filter((f) => f.type.startsWith("image/") || f.type.startsWith("video/"));
    if (picked.length) setFiles((cur) => [...cur, ...picked].slice(0, 3));
    return picked.length > 0;
  };
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = box.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chat.length, busy]);
  const send = () => {
    const m = text.trim();
    if (m.length < 2 || busy) return;
    // chỉ xoá chữ khi đã gửi được (lỗi mạng -> giữ nguyên để bấm gửi lại)
    const sentFiles = files;
    setText("");
    setFiles([]);
    void Promise.resolve(onSend(m, sentFiles)).then((ok) => {
      if (ok === false) {
        setText((t) => t || m);
        setFiles((f) => (f.length ? f : sentFiles));
      }
    });
  };
  return (
    <div
      className={`grid h-full min-h-0 grid-rows-[minmax(0,1fr)_auto_auto_auto] ${over ? "outline outline-2 -outline-offset-2 outline-[#1e77d8]" : ""}`}
      onDragOver={(e) => {
        if (!editable || busy || !e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        if (!editable || busy) return;
        e.preventDefault();
        setOver(false);
        addFiles(e.dataTransfer.files);
      }}
    >
      <div ref={box} className="grid content-start gap-2.5 overflow-y-auto p-3">
        {!chat.length ? <p className="text-[13px] text-[#667085]">Chưa có trao đổi. Gõ yêu cầu sửa bằng lời bình thường, vd “phụ đề to hơn”, “cắt giây 12 đến 15”.</p> : null}
        {chat.map((m) => (
          <div key={m.id} className={`max-w-[90%] rounded-xl px-3 py-2 text-[13.5px] leading-[19px] ${m.role === "user" ? "justify-self-end rounded-br-[4px] bg-[#1e77d8] text-white" : m.status === "error" ? "rounded-bl-[4px] bg-[#fef3f2] text-[#b42318]" : "rounded-bl-[4px] bg-[#f2f4f7] text-[#1d2939]"}`}>
            <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">{m.content}</span>
            {m.role === "assistant" && m.versionAfter ? (
              <span className="mt-1.5 block text-[11.5px] font-medium text-[#667085]">
                {m.versionBefore ? `v${m.versionBefore} → ` : ""}v{m.versionAfter}
              </span>
            ) : null}
          </div>
        ))}
        {busy ? <ChatWorking lastUser={[...chat].reverse().find((c) => c.role === "user")?.content ?? ""} /> : null}
      </div>
      {editable ? (
        <div className="flex flex-wrap gap-1.5 px-3 pb-2">
          {SUGGEST.map((s) => (
            <button key={s} type="button" onClick={() => setText(s)} className="rounded-full border border-[#d0d5dd] bg-white px-2.5 py-[3px] text-[12px] text-[#344054] hover:bg-[#f9fafb]">
              {s}
            </button>
          ))}
        </div>
      ) : null}
      {files.length ? (
        <div className="flex flex-wrap gap-1.5 px-3 pb-2">
          {files.map((f, i) => (
            <button key={`${f.name}-${i}`} type="button" onClick={() => setFiles((list) => list.filter((_, k) => k !== i))} className="max-w-full truncate rounded-full bg-[#eff6ff] px-2.5 py-[3px] text-[12px] text-[#175cd3]" title="Bấm để bỏ">
              📎 {f.name} ✕
            </button>
          ))}
        </div>
      ) : null}
      <div className="flex gap-2 border-t border-[#eaecf0] p-3">
        <label className={`grid h-10 w-10 shrink-0 cursor-pointer place-items-center self-end rounded-lg border border-[#d0d5dd] bg-white text-[17px] ${!editable || busy ? "pointer-events-none opacity-50" : "hover:bg-[#f9fafb]"}`} title="Gửi kèm ảnh hoặc video mẫu (tối đa 3 file) để AI xem">
          📎
          <input
            type="file"
            accept="image/*,video/*"
            multiple
            aria-label="Gửi kèm ảnh hoặc video"
            className="sr-only"
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = "";
            }}
          />
        </label>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onPaste={(e) => {
            // dán ảnh chụp màn hình / file đã copy -> gắn vào tin nhắn; dán chữ thì để nguyên
            if (addFiles(e.clipboardData.files)) e.preventDefault();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
          rows={2}
          disabled={!editable || busy}
          placeholder={editable ? "Gõ yêu cầu sửa… dán (Ctrl+V) hoặc kéo thả ảnh / video mẫu vào đây (Enter để gửi)" : "Video chưa có kịch bản để sửa"}
          className={`${areaCls} min-h-[44px] flex-1 resize-none`}
        />
        <button type="button" disabled={!editable || busy || text.trim().length < 2} onClick={send} className={`${UI.btnPri} self-end`}>
          Gửi
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- ÂM THANH
export function AudioPanel({ script, library, busy, onApply }: { script: EditScript; library: AvDetail["library"]; busy: boolean; onApply: ApplyTweak }) {
  const cur = script.audio.music;
  const [musicId, setMusicId] = useState(cur?.assetId ?? "");
  const [volume, setVolume] = useState(cur?.volume ?? 0.6);
  const [duck, setDuck] = useState(cur?.duckVolume ?? 0.18);
  const [voice, setVoice] = useState(script.audio.voiceVolume);
  const [preview, setPreview] = useState("");
  const sfxName = new Map(library.sfx.map((s) => [s.id, s.title] as const));
  const apply = () =>
    onApply(
      { music: musicId ? { assetId: musicId, volume, duckVolume: Math.min(volume, duck), fadeInMs: cur?.fadeInMs ?? 400, fadeOutMs: cur?.fadeOutMs ?? 900 } : null, voiceVolume: voice },
      musicId ? `Đổi nhạc: ${library.music.find((m) => m.id === musicId)?.title ?? ""}` : "Bỏ nhạc nền",
    );
  return (
    <div className="grid content-start gap-3 overflow-y-auto p-3">
      <div className="flex items-center gap-2">
        <b className="flex-1 text-[14px] font-semibold text-[#101828]">Nhạc nền</b>
        <Link href="/salon/office/video?tab=library" className="text-[12.5px] font-semibold text-[#1e77d8]">
          Thư viện ›
        </Link>
      </div>
      {!library.music.length ? <p className="rounded-lg bg-[#f9fafb] px-3 py-2 text-[12.5px] text-[#667085]">Thư viện chưa có nhạc. Người quản lý vào “Thư viện” để tải nhạc có bản quyền lên — nhân viên chỉ chọn từ thư viện.</p> : null}
      <div className="grid max-h-[230px] gap-1.5 overflow-y-auto">
        <button type="button" onClick={() => setMusicId("")} className={`rounded-lg border px-3 py-2 text-left text-[13px] ${musicId === "" ? "border-[#1e77d8] bg-[#eff6ff] font-semibold text-[#175cd3]" : "border-[#eaecf0] text-[#344054]"}`}>
          Không dùng nhạc
        </button>
        {library.music.map((m) => (
          <div key={m.id} className={`rounded-lg border px-3 py-2 ${musicId === m.id ? "border-[#1e77d8] bg-[#eff6ff]" : "border-[#eaecf0]"}`}>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setMusicId(m.id)} className="min-w-0 flex-1 text-left">
                <b className="block truncate text-[13.5px] font-medium text-[#101828]">{m.title}</b>
                <span className="block truncate text-[12px] text-[#667085]">
                  {fmtClock(m.durationMs)} · {m.moods.join(", ") || "—"} · {m.licenseSource}
                </span>
              </button>
              {m.url ? (
                <button type="button" className={btnSm} onClick={() => setPreview(preview === m.id ? "" : m.id)}>
                  {preview === m.id ? "Tắt" : "▶ Nghe"}
                </button>
              ) : null}
            </div>
            {preview === m.id && m.url ? <audio src={m.url} controls autoPlay className="mt-2 h-8 w-full" /> : null}
          </div>
        ))}
      </div>
      <RangeRow label="Âm lượng nhạc (lúc không có lời)" value={volume} min={0} max={1} step={0.05} onChange={setVolume} show={`${Math.round(volume * 100)}%`} />
      <RangeRow label="Âm lượng nhạc khi có lời nói (tự nhỏ lại)" value={Math.min(volume, duck)} min={0} max={Math.max(0.05, volume)} step={0.02} onChange={setDuck} show={`${Math.round(Math.min(volume, duck) * 100)}%`} />
      <RangeRow label="Âm lượng giọng nói" value={voice} min={0} max={1} step={0.05} onChange={setVoice} show={`${Math.round(voice * 100)}%`} />
      <button type="button" disabled={busy} onClick={apply} className={UI.btnPri}>
        Áp dụng âm thanh
      </button>
      <div className="border-t border-[#eaecf0] pt-3">
        <b className="text-[14px] font-semibold text-[#101828]">Hiệu ứng âm thanh trong video</b>
        {script.audio.sfx.length ? (
          <ul className="mt-1.5 grid gap-1 text-[13px] text-[#344054]">
            {script.audio.sfx.map((x, i) => (
              <li key={`${x.assetId}-${i}`} className="flex justify-between gap-2">
                <span className="truncate">{sfxName.get(x.assetId) ?? "hiệu ứng"}</span>
                <span className="tabular-nums text-[#667085]">{fmtClock(x.atMs)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-[12.5px] text-[#667085]">Chưa có. Thêm bằng chat, vd “thêm tiếng ting khi hiện chữ ở giây 5”.</p>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- PHỤ ĐỀ
const PRESET_VI: Record<(typeof CAPTION_PRESETS)[number], string> = { bold_pop: "Đậm nổi (từng chữ bật nảy theo lời nói)", karaoke: "Karaoke (từ đang nói đổi màu)", clean: "Gọn (nền mờ)", pill: "Hộp kem (chữ gõ kiểu máy chữ)", highlight: "Khung màu trượt theo từ đang nói (xu hướng 2026)" };
const POS_VI: Record<(typeof CAPTION_POSITIONS)[number], string> = { bottom: "Dưới", middle: "Giữa", top: "Trên" };

export function CaptionPanel({ script, busy, onApply }: { script: EditScript; busy: boolean; onApply: ApplyTweak }) {
  const [on, setOn] = useState(script.captions.enabled);
  const [st, setSt] = useState(script.captions.style);
  const set = <K extends keyof typeof st>(k: K, v: (typeof st)[K]) => setSt((s) => ({ ...s, [k]: v }));
  const pill = st.preset === "pill";
  // cụm từ khoá lớn sửa ở 1 chỗ duy nhất: tab "✏️ Chữ trên video" (trước đây 2 nơi cùng sửa -> lưu chỗ này ghi đè chỗ kia)
  const apply = () => onApply({ captionsEnabled: on, captionStyle: st }, "Chỉnh phụ đề");
  return (
    <div className="grid content-start gap-3 overflow-y-auto p-3">
      <Check label="Hiện phụ đề" checked={on} onChange={setOn} />
      <Field label="Kiểu phụ đề">
        <select value={st.preset} onChange={(e) => set("preset", e.target.value as typeof st.preset)} className={inputCls}>
          {CAPTION_PRESETS.map((p) => (
            <option key={p} value={p}>
              {PRESET_VI[p]}
            </option>
          ))}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-2.5">
        <Field label="Vị trí">
          <select value={st.position} onChange={(e) => set("position", e.target.value as typeof st.position)} className={inputCls}>
            {CAPTION_POSITIONS.map((p) => (
              <option key={p} value={p}>
                {POS_VI[p]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Số từ mỗi dòng">
          <select value={st.maxWordsPerLine} onChange={(e) => set("maxWordsPerLine", Number(e.target.value))} className={inputCls}>
            {[1, 2, 3, 4, 5, 6, 7].map((n) => (
              <option key={n} value={n}>
                {n} từ
              </option>
            ))}
          </select>
        </Field>
      </div>
      <RangeRow label="Cỡ chữ" value={st.sizeScale} min={0.6} max={1.8} step={0.05} onChange={(v) => set("sizeScale", v)} show={`${Math.round(st.sizeScale * 100)}%`} />
      {pill ? (
        <p className="text-[12.5px] text-[#667085]">Kiểu hộp kem dùng màu cố định (nền kem, chữ đen) và không tô màu từ khoá — ý chính được nhấn bằng cụm từ khoá lớn bên dưới.</p>
      ) : (
        <>
          <RangeRow label="Từ khoá to hơn chữ thường" value={st.emphasisScale} min={1} max={1.8} step={0.05} onChange={(v) => set("emphasisScale", v)} show={`×${st.emphasisScale.toFixed(2)}`} />
          <div className="grid grid-cols-2 gap-2.5">
            <Field label="Màu chữ">
              <input type="color" value={st.color} onChange={(e) => set("color", e.target.value)} className="h-9 w-full cursor-pointer rounded-lg border border-[#d0d5dd] bg-white p-1" />
            </Field>
            <Field label="Màu từ khoá">
              <input type="color" value={st.highlightColor} onChange={(e) => set("highlightColor", e.target.value)} className="h-9 w-full cursor-pointer rounded-lg border border-[#d0d5dd] bg-white p-1" />
            </Field>
          </div>
          <p className="text-[12.5px] text-[#667085]">
            Từ khoá đang tô: {script.captions.keywords.length ? script.captions.keywords.join(" · ") : "chưa có"}. Đổi từ khoá hoặc sửa chữ sai bằng chat.
          </p>
        </>
      )}
      <Check label="VIẾT HOA toàn bộ" checked={st.uppercase} onChange={(v) => set("uppercase", v)} />

      <p className="rounded-lg bg-[#f9fafb] px-3 py-2 text-[12.5px] text-[#667085]">Cụm từ khoá lớn ({script.callouts?.length ?? 0}) sửa ở tab <b>✏️ Chữ trên video</b>.</p>
      <button type="button" disabled={busy} onClick={apply} className={UI.btnPri}>
        Áp dụng phụ đề
      </button>
    </div>
  );
}

// ---------------------------------------------------------------- THƯƠNG HIỆU (logo · chữ mở đầu · màn kêu gọi)
const CORNER_VI: Record<(typeof POSITIONS)[number], string> = { tl: "Trên trái", tr: "Trên phải", bl: "Dưới trái", br: "Dưới phải" };

export function BrandPanel({ script, logoRef, busy, onApply }: { script: EditScript; logoRef: string | null; busy: boolean; onApply: ApplyTweak }) {
  const [logoOn, setLogoOn] = useState(Boolean(script.overlays.logo));
  const [logoPos, setLogoPos] = useState(script.overlays.logo?.position ?? "tr");
  const [logoScale, setLogoScale] = useState(script.overlays.logo?.scale ?? 0.16);
  const [ctaOn, setCtaOn] = useState(script.cta.enabled);
  const [ctaMs, setCtaMs] = useState(script.cta.durationMs);
  // chỉ LOGO + BẬT / TẮT màn kêu gọi ở đây. Màu hình -> tab "Màu"; chữ mở đầu / chữ màn kêu gọi -> tab "✏️ Chữ trên video"
  // (trước đây 3 nơi cùng sửa 1 thứ, giới hạn khác nhau -> lưu chỗ này ghi đè chỗ kia)
  const apply = () =>
    onApply(
      {
        logo: logoOn && logoRef ? { ref: logoRef, position: logoPos, scale: logoScale, opacity: script.overlays.logo?.opacity ?? 0.95 } : null,
        cta: { ...script.cta, enabled: ctaOn, durationMs: ctaMs },
      },
      "Chỉnh logo / màn kêu gọi",
    );
  return (
    <div className="grid content-start gap-3 overflow-y-auto p-3">
      <b className="text-[14px] font-semibold text-[#101828]">Logo</b>
      {logoRef ? (
        <>
          <Check label="Hiện logo trên video" checked={logoOn} onChange={setLogoOn} />
          <div className="grid grid-cols-2 gap-2.5">
            <Field label="Vị trí">
              <select value={logoPos} onChange={(e) => setLogoPos(e.target.value as typeof logoPos)} className={inputCls}>
                {POSITIONS.map((p) => (
                  <option key={p} value={p}>
                    {CORNER_VI[p]}
                  </option>
                ))}
              </select>
            </Field>
            <RangeRow label="Kích thước" value={logoScale} min={0.06} max={0.5} step={0.01} onChange={setLogoScale} show={`${Math.round(logoScale * 100)}%`} />
          </div>
        </>
      ) : (
        <p className="rounded-lg bg-[#f9fafb] px-3 py-2 text-[12.5px] text-[#667085]">Khách này chưa có logo trong bộ nhận diện (tab Tổng quan của dự án → Lưu ý &amp; thương hiệu).</p>
      )}

      <div className="grid gap-2.5 border-t border-[#eaecf0] pt-3">
        <b className="text-[14px] font-semibold text-[#101828]">Màn kêu gọi cuối video</b>
        <Check label="Hiện màn kêu gọi" checked={ctaOn} onChange={setCtaOn} />
        <RangeRow label="Thời lượng" value={ctaMs} min={1500} max={8000} step={500} onChange={setCtaMs} show={`${(ctaMs / 1000).toFixed(1)}s`} />
        <p className="text-[12.5px] text-[#667085]">Sửa câu kêu gọi, dòng phụ, số điện thoại, địa chỉ và chữ mở đầu ở tab <b>✏️ Chữ trên video</b> · màu hình ở tab <b>Màu</b>.</p>
      </div>
      <button type="button" disabled={busy} onClick={apply} className={UI.btnPri}>
        Áp dụng
      </button>
    </div>
  );
}

// ---------------------------------------------------------------- PHIÊN BẢN
const SOURCE_VI: Record<string, string> = { ai: "AI dựng", chat: "Chat sửa", manual: "Chỉnh tay", restore: "Hoàn tác" };

export function VersionsPanel({ versions, current, users, busy, editable, onRestore }: { versions: AvDetail["versions"]; current: number; users: AvDetail["users"]; busy: boolean; editable: boolean; onRestore: (version: number) => void }) {
  const name = new Map(users.map((u) => [u.id, u.name] as const));
  return (
    <div className="grid content-start gap-1.5 overflow-y-auto p-3">
      {versions.map((v) => (
        <div key={v.version} className={`rounded-lg border px-3 py-2 ${v.version === current ? "border-[#1e77d8] bg-[#eff6ff]" : "border-[#eaecf0]"}`}>
          <div className="flex items-center gap-2 text-[13.5px]">
            <b className="font-semibold text-[#101828]">Phiên bản {v.version}</b>
            <span className="rounded bg-[#f2f4f7] px-1.5 text-[11.5px] font-medium text-[#475467]">{SOURCE_VI[v.source] ?? v.source}</span>
            {v.version === current ? (
              <span className="ml-auto text-[12px] font-semibold text-[#175cd3]">đang dùng</span>
            ) : editable ? (
              <button type="button" disabled={busy} onClick={() => onRestore(v.version)} className={`${btnSm} ml-auto`}>
                ↶ Quay về
              </button>
            ) : null}
          </div>
          {v.note ? <p className="mt-0.5 text-[12.5px] leading-[18px] text-[#475467] [overflow-wrap:anywhere]">{v.note}</p> : null}
          <p className="mt-0.5 text-[12px] text-[#98a2b3]">
            {fmtDateTime(v.createdAt)}
            {v.createdBy && name.get(v.createdBy) ? ` · ${name.get(v.createdBy)}` : ""}
          </p>
        </div>
      ))}
      {!versions.length ? <p className="text-[13px] text-[#667085]">Chưa có phiên bản nào.</p> : null}
    </div>
  );
}
