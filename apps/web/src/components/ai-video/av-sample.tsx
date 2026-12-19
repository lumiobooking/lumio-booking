"use client";

// rt523 — TAB "🎯 Làm giống mẫu" trong phòng dựng: học mẫu và dựng theo mẫu ở CÙNG một chỗ.
// Kéo thả video / ảnh / link mẫu → Ngọc rút ra phong cách (lưu RIÊNG cho tiệm này) → xem Ngọc sẽ áp gì
// → bấm "Dựng lại theo mẫu" (đi qua AI Chat như mọi lần sửa: có phiên bản, hoàn tác được).

import { useEffect, useState, type DragEvent } from "react";
import { grabFrames, mediaToFrames } from "@/components/ai-video/av-brain";
import { api } from "@/components/ai-video/av-shared";

type HouseVideo = { caption?: string; position?: string; uppercase?: boolean; font?: string; color?: string; highlight?: string; transitions?: string[]; jumpZoom?: boolean; board?: boolean };
type Sample = { id: string; title: string; recipe: string; createdAt: string; kind?: "video" | "photo" | "link"; knobs?: { video?: HouseVideo; voice?: string; accent?: string } };
type BrainRes = { brain: { samples: Sample[] } };

const CAPTION: Record<string, string> = { bold_pop: "chữ to viền đen", karaoke: "karaoke tô từ đang nói", clean: "chữ gọn không viền", pill: "hộp kem chữ nhỏ", highlight: "khung màu trượt theo từ" };
const POS: Record<string, string> = { bottom: "dưới", middle: "giữa", top: "trên" };
const FONT: Record<string, string> = { sans: "hiện đại", display: "cao hẹp (Anton)", hand: "viết tay" };
const TRANS: Record<string, string> = { none: "cắt thẳng", fade: "mờ dần", flash: "loé trắng", punch: "giật phóng", slide: "trượt", zoom: "lao vào", whip: "lia nhanh", glitch: "nhiễu", shake: "rung", light: "vệt sáng", spin: "xoay", blur: "nhoè", burn: "cháy phim", bounce: "nảy", rgb: "tách màu" };

/** Những gì Ngọc sẽ áp khi dựng theo mẫu, thành từng dòng dễ đọc. */
function applies(v?: HouseVideo): Array<[string, string]> {
  if (!v) return [];
  const out: Array<[string, string]> = [];
  if (v.board) out.push(["Bố cục", "bảng trắng: hình trong khung + dải phụ đề đen, xen với người nói toàn khung"]);
  if (v.caption) out.push(["Phụ đề", `${CAPTION[v.caption] ?? v.caption}${v.position ? `, ở ${POS[v.position] ?? v.position}` : ""}${v.uppercase === undefined ? "" : v.uppercase ? ", IN HOA" : ", chữ thường"}`]);
  if (v.font) out.push(["Mặt chữ", FONT[v.font] ?? v.font]);
  if (v.color || v.highlight) out.push(["Màu chữ", [v.color ? `chữ ${v.color}` : "", v.highlight ? `từ nhấn ${v.highlight}` : ""].filter(Boolean).join(" · ")]);
  if (v.transitions?.length) out.push(["Chuyển cảnh", v.transitions.map((t) => TRANS[t] ?? t).join(", ")]);
  if (v.jumpZoom) out.push(["Nhịp cắt", "phóng nhẹ ở mỗi chỗ cắt"]);
  return out;
}

const swatch = (hex?: string) => (hex ? <span className="ml-1 inline-block h-3 w-3 rounded-sm align-middle ring-1 ring-black/10" style={{ background: hex }} /> : null);

export function SamplePanel({ projectId, editable, busy, onRebuild }: { projectId: string; editable: boolean; busy: boolean; onRebuild: (message: string) => void }) {
  const base = `/api/ai-video/projects/${projectId}/brain`;
  const [samples, setSamples] = useState<Sample[] | null>(null);
  const [working, setWorking] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [link, setLink] = useState("");
  const [over, setOver] = useState(false);

  useEffect(() => {
    let off = false;
    void api<BrainRes>(base).then((r) => {
      if (off) return;
      if (!r.ok) return setMsg({ ok: false, text: r.error });
      setSamples(r.data.brain.samples);
    });
    return () => {
      off = true;
    };
  }, [base]);

  async function post(body: Record<string, unknown>) {
    setWorking(true);
    setMsg({ ok: true, text: "Ngọc đang xem mẫu (khoảng 20–60 giây)…" });
    try {
      const r = await api<BrainRes>(base, { method: "POST", body });
      if (!r.ok) throw new Error(r.error);
      setSamples(r.data.brain.samples);
      setLink("");
      setMsg({ ok: true, text: "Đã học xong mẫu. Xem bên dưới Ngọc sẽ áp những gì, rồi bấm “Dựng lại theo mẫu”." });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Không học được mẫu." });
    } finally {
      setWorking(false);
    }
  }

  async function learnFiles(files: File[]) {
    const video = files.find((f) => f.type.startsWith("video/"));
    const pics = files.filter((f) => f.type.startsWith("image/")).slice(0, 6);
    try {
      if (video) {
        const frames = await grabFrames(video, 24);
        if (frames.length < 4) throw new Error("Không chụp được khung hình từ video mẫu.");
        return post({ title: video.name.replace(/\.[a-z0-9]+$/i, ""), frames });
      }
      if (pics.length) {
        const frames: string[] = [];
        for (const f of pics) frames.push(...(await mediaToFrames(f, 1)));
        return post({ kind: "photo", title: pics[0].name.replace(/\.[a-z0-9]+$/i, ""), frames });
      }
      setMsg({ ok: false, text: "Chỉ nhận video hoặc ảnh." });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Không đọc được file mẫu." });
    }
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setOver(false);
    if (working || !editable) return;
    const files = Array.from(e.dataTransfer.files ?? []);
    if (files.length) return void learnFiles(files);
    const url = (e.dataTransfer.getData("text/uri-list") || e.dataTransfer.getData("text/plain") || "").split("\n").map((x) => x.trim()).find((x) => /^https?:\/\//i.test(x));
    if (url) void post({ link: url });
  }

  async function remove(id: string) {
    setWorking(true);
    const r = await api<BrainRes>(base, { method: "PUT", body: { removeSampleId: id } });
    setWorking(false);
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    setSamples(r.data.brain.samples);
  }

  const list = samples ?? [];
  const usable = list.find((s) => s.knobs?.video);
  const room = list.length < 8;
  const rebuildMsg = "Dựng lại toàn bộ video theo PHONG CÁCH VIDEO MẪU của tiệm: bố cục, kiểu phụ đề, mặt chữ, màu chữ, kiểu chuyển cảnh và nhịp cắt như mẫu. Giữ đúng nội dung lời nói và thông tin tiệm, không chép chữ của mẫu.";

  return (
    <div className="grid content-start gap-3 overflow-y-auto p-3">
      <p className="text-[12.5px] leading-[18px] text-[#667085]">Đưa video tiệm muốn giống. Ngọc học phong cách (lưu riêng cho tiệm này, video sau tự theo) rồi dựng lại clip của tiệm theo mẫu.</p>
      {msg ? <p className={`rounded-lg px-2.5 py-2 text-[12.5px] leading-[18px] ${msg.ok ? "bg-[#ecfdf3] text-[#067647]" : "bg-[#fef3f2] text-[#b42318]"}`}>{msg.text}</p> : null}

      {editable && room ? (
        <div
          onDragOver={(e) => { e.preventDefault(); if (!over) setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={onDrop}
          className={`grid justify-items-center gap-2 rounded-xl border-2 border-dashed px-3 py-5 text-center transition-colors ${over ? "border-[#6d5cf6] bg-[#f4f3ff]" : "border-[#d0d5dd] bg-[#f9fafb]"}`}
        >
          <span className="text-[22px] leading-none" aria-hidden>{working ? "⏳" : "⬇"}</span>
          <b className="text-[13.5px] font-semibold text-[#101828]">{working ? "Ngọc đang xem mẫu…" : "Kéo thả video mẫu vào đây"}</b>
          <span className="text-[12px] leading-[17px] text-[#667085]">Hoặc ảnh bài thiết kế (tối đa 6), hoặc link TikTok / Instagram / YouTube. Video không bị tải lên máy chủ.</span>
          <label className={`inline-flex cursor-pointer items-center rounded-lg bg-[#6d5cf6] px-3 py-1.5 text-[12.5px] font-semibold text-white ${working ? "pointer-events-none opacity-60" : ""}`}>
            Chọn file trên máy
            <input type="file" accept="video/*,image/*" multiple className="hidden" disabled={working} onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ""; if (fs.length) void learnFiles(fs); }} />
          </label>
          <div className="flex w-full gap-1.5">
            <input value={link} onChange={(e) => setLink(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && link.trim()) void post({ link: link.trim() }); }} inputMode="url" placeholder="Dán link mẫu rồi Enter" aria-label="Link mẫu"
              className="min-w-0 flex-1 rounded-lg border border-[#d0d5dd] bg-white px-2.5 py-1.5 text-[12.5px] text-[#101828]" />
            <button type="button" disabled={working || !link.trim()} onClick={() => void post({ link: link.trim() })} className="rounded-lg border border-[#d0d5dd] bg-white px-2.5 text-[12.5px] font-semibold text-[#344054] disabled:opacity-50">Học</button>
          </div>
        </div>
      ) : null}

      {samples === null ? <p className="text-[12.5px] text-[#667085]">Đang tải mẫu của tiệm…</p> : null}
      {samples && !list.length ? <p className="text-[12.5px] text-[#667085]">Tiệm chưa có mẫu nào — video đang dựng theo kiểu mặc định của ngành.</p> : null}

      {list.map((s) => {
        const rows = applies(s.knobs?.video);
        return (
          <div key={s.id} className="grid gap-1.5 rounded-[10px] border border-[#eaecf0] p-2.5">
            <div className="flex items-center gap-2">
              <b className="min-w-0 flex-1 text-[13px] font-semibold text-[#101828] [overflow-wrap:anywhere]">{s.kind === "photo" ? "🖼 " : s.kind === "link" ? "🔗 " : "🎬 "}{s.title || "Mẫu"}</b>
              {editable ? <button type="button" disabled={working} onClick={() => void remove(s.id)} className="text-[12px] font-semibold text-[#b42318] disabled:opacity-50">Bỏ</button> : null}
            </div>
            {rows.length ? (
              <dl className="grid grid-cols-[auto_1fr] gap-x-2.5 gap-y-1 text-[12.5px] leading-[17px]">
                {rows.map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-[#667085]">{k}</dt>
                    <dd className="m-0 text-[#101828] [overflow-wrap:anywhere]">{v}{k === "Màu chữ" ? <>{swatch(s.knobs?.video?.color)}{swatch(s.knobs?.video?.highlight)}</> : null}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="text-[12px] leading-[17px] text-[#b54708]">Mẫu này học trước bản mới nên chưa có thông số dựng — bấm “Bỏ” rồi kéo thả lại để Ngọc học đủ.</p>
            )}
            <details>
              <summary className="cursor-pointer text-[12px] font-semibold text-[#6d5cf6]">Công thức Ngọc rút ra</summary>
              <p className="mt-1 text-[12px] leading-[17px] text-[#475467] [overflow-wrap:anywhere]">{s.recipe}</p>
            </details>
          </div>
        );
      })}

      <div className="sticky bottom-0 -mx-3 grid gap-1.5 border-t border-[#eaecf0] bg-white px-3 py-2">
        <button type="button" disabled={!editable || busy || working || !usable} onClick={() => onRebuild(rebuildMsg)}
          className="rounded-lg bg-[#6d5cf6] px-3 py-2 text-[13.5px] font-semibold text-white disabled:opacity-50">
          {busy ? "Ngọc đang dựng…" : "Dựng lại video theo mẫu"}
        </button>
        {!usable && list.length ? <span className="text-[11.5px] text-[#667085]">Cần ít nhất 1 mẫu có thông số dựng.</span> : null}
      </div>
    </div>
  );
}
