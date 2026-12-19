"use client";

import { useEffect, useMemo, useState } from "react";

import type { ApplyTweak } from "@/components/ai-video/av-panels";
import { api, areaCls, btnSm, inputCls, labelCls } from "@/components/ai-video/av-shared";
import type { EditScript } from "@/lib/ai-video/script";
import { buildTimeline, fmtClock, outputMsOf } from "@/lib/ai-video/timeline";
import { UI } from "@/lib/ui-type";

// Hai bảng bên phải trình dựng:
//  - SỬA CHỮ: sửa / bỏ từng từ phụ đề. Chữ đã sửa tay được giữ lại qua các lần AI dựng lại.
//  - BỘ NÃO: từ điển riêng, ghi nhớ của khách, học phong cách từ video mẫu.

// ---------------------------------------------------------------- SỬA CHỮ PHỤ ĐỀ
type Row = { startMs: number; items: Array<{ index: number; text: string }> };

function wordRows(script: EditScript): Row[] {
  const tl = buildTimeline(script);
  const list = script.captions.words
    .map((w, index) => ({ index, text: w.text, at: outputMsOf(tl, w.sourceId, w.startMs), end: w.endMs - w.startMs }))
    .filter((w): w is { index: number; text: string; at: number; end: number } => w.at !== null)
    .sort((a, b) => a.at - b.at);
  const rows: Row[] = [];
  let prevEnd = -1;
  let prevText = "";
  for (const w of list) {
    const row = rows[rows.length - 1];
    if (!row || row.items.length >= 7 || w.at - prevEnd > 380 || /[.!?…]$/.test(prevText)) rows.push({ startMs: w.at, items: [{ index: w.index, text: w.text }] });
    else row.items.push({ index: w.index, text: w.text });
    prevEnd = w.at + Math.max(0, w.end);
    prevText = w.text.trim();
  }
  return rows;
}

export function SubEditPanel({ script, busy, onApply, onSeekMs }: { script: EditScript; busy: boolean; onApply: ApplyTweak; onSeekMs: (ms: number) => void }) {
  const rows = useMemo(() => wordRows(script), [script]);
  const [edits, setEdits] = useState<Record<number, string>>({});
  const changed = Object.entries(edits)
    .map(([k, text]) => ({ index: Number(k), text: text.trim() }))
    .filter((e) => e.text !== (script.captions.words[e.index]?.text ?? ""));
  const second = script.captions.translated ? 0 : (script.captions.second?.length ?? 0);
  return (
    <div className="grid content-start gap-2.5 overflow-y-auto p-3">
      <p className="text-[12.5px] leading-[18px] text-[#667085]">Sửa trực tiếp từng từ phụ đề. Xoá trắng một ô = bỏ từ đó khỏi phụ đề (tiếng nói vẫn giữ). Chữ đã sửa được giữ lại khi AI dựng lại.</p>
      {rows.length ? (
        rows.map((row) => (
          <div key={row.items[0].index} className="grid gap-1 rounded-lg bg-[#f9fafb] p-2">
            <button type="button" onClick={() => onSeekMs(row.startMs)} className="justify-self-start text-[11.5px] font-semibold tabular-nums text-[#175cd3]">
              ▶ {fmtClock(row.startMs)}
            </button>
            <div className="flex flex-wrap gap-1">
              {row.items.map((w) => {
                const value = edits[w.index] ?? w.text;
                const dirty = value.trim() !== w.text;
                return (
                  <input
                    key={w.index}
                    aria-label={`Từ phụ đề: ${w.text}`}
                    value={value}
                    maxLength={80}
                    onChange={(e) => setEdits((m) => ({ ...m, [w.index]: e.target.value }))}
                    style={{ width: `${Math.max(3, value.length + 2)}ch` }}
                    className={`h-8 rounded-md border px-1.5 text-[13.5px] outline-none focus:border-[#1e77d8] ${dirty ? "border-[#f79009] bg-[#fffaeb]" : "border-[#d0d5dd] bg-white"} ${value.trim() ? "text-[#101828]" : "text-[#b42318]"}`}
                    placeholder="bỏ"
                  />
                );
              })}
            </div>
          </div>
        ))
      ) : (
        <p className="text-[13px] text-[#667085]">Video này chưa có phụ đề.</p>
      )}
      <button type="button" disabled={busy || !changed.length} onClick={() => onApply({ wordEdits: changed }, `Sửa ${changed.length} từ phụ đề`)} className={UI.btnPri}>
        {changed.length ? `Lưu ${changed.length} chỗ sửa` : "Chưa sửa gì"}
      </button>
      {second ? (
        <div className="grid gap-1.5 rounded-lg border border-[#eaecf0] p-2.5">
          <span className="text-[12.5px] text-[#475467]">Đang có {second} dòng phụ đề song ngữ (bản dịch). Sửa câu dịch: dùng chat, ví dụ “sửa câu dịch ở giây 12 thành …”.</span>
          <button type="button" disabled={busy} onClick={() => onApply({ clearSecond: true }, "Bỏ phụ đề song ngữ")} className={`${btnSm} justify-self-start`}>
            Bỏ phụ đề song ngữ
          </button>
        </div>
      ) : (
        <p className="text-[12.5px] text-[#667085]">Muốn thêm phụ đề song ngữ: chat “thêm phụ đề tiếng Anh” (hoặc “thêm phụ đề tiếng Việt”).</p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- BỘ NÃO THEO KHÁCH
type Knobs = { layout?: string; type?: string; transition?: string; pace?: string; mood?: string; accent?: string; fx?: string[]; voice?: string };
type Brain = { terms: string[]; notes: string[]; samples: Array<{ id: string; title: string; recipe: string; createdAt: string; kind?: "video" | "photo" | "link"; source?: string; knobs?: Knobs }>; signature?: string; learned?: string[] };

/** rt518: what a sample taught the automatic designs, in words the owner reads. */
function knobWords(k?: Knobs): string {
  if (!k) return "";
  const W: Record<string, string> = { card: "khung thẻ", scrim: "chữ trên ảnh", band: "dải màu", editorial: "kiểu tạp chí", modern: "chữ hiện đại", friendly: "chữ tròn thân thiện", clinical: "chữ gọn gàng", fade: "chuyển mờ", slide: "chuyển trượt", zoom: "chuyển phóng", slow: "nhịp chậm", medium: "nhịp vừa", fast: "nhịp nhanh", soft: "nhẹ nhàng", calm: "thư thái", warm: "ấm áp", upbeat: "sôi động", elegant: "sang trọng", sparkle: "lấp lánh", grain: "hạt phim", scribble: "nét vẽ tay" };
  const parts = [k.layout, k.type === "editorial" ? "chữ có chân" : k.type, k.pace, k.mood, k.transition, ...(k.fx ?? [])].filter(Boolean).map((x) => W[x as string] ?? x);
  if (k.accent) parts.push(`màu nhấn ${k.accent}`);
  return parts.join(" · ");
}
type BrainRes = { brain: Brain; shared?: boolean; clientName?: string };

const toLines = (text: string) =>
  text
    .split("\n")
    .map((x) => x.trim())
    .filter(Boolean);

/** Chụp các khung hình cách đều từ file video mẫu (ảnh JPEG nhỏ, base64) — làm ngay trên trình duyệt, không tải video lên máy chủ. */
export async function grabFrames(file: File, count: number): Promise<string[]> {
  const url = URL.createObjectURL(file);
  try {
    const v = document.createElement("video");
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    v.src = url;
    await new Promise<void>((resolve, reject) => {
      v.onloadeddata = () => resolve();
      v.onerror = () => reject(new Error("Máy này không đọc được video mẫu (thử file MP4)."));
    });
    if (!Number.isFinite(v.duration) || v.duration <= 0 || !v.videoWidth) throw new Error("Không đọc được thời lượng video mẫu.");
    const w = 360;
    const h = Math.max(1, Math.round((w * v.videoHeight) / v.videoWidth));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Trình duyệt không tạo được khung vẽ.");
    const frames: string[] = [];
    for (let i = 0; i < count; i++) {
      v.currentTime = (v.duration * (i + 0.5)) / count;
      await new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, 4000);
        v.onseeked = () => {
          window.clearTimeout(timer);
          resolve();
        };
      });
      ctx.drawImage(v, 0, 0, w, h);
      frames.push(canvas.toDataURL("image/jpeg", 0.72).split(",")[1] ?? "");
    }
    return frames.filter((f) => f.length > 200);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Ảnh -> 1 khung JPEG thu nhỏ (cạnh dài tối đa 720px); video -> `videoFrames` khung cách đều. Dùng khi gửi kèm vào chat. */
export async function mediaToFrames(file: File, videoFrames: number): Promise<string[]> {
  if (!file.type.startsWith("image/")) return grabFrames(file, videoFrames);
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Không đọc được ảnh này."));
      img.src = url;
    });
    const k = Math.min(1, 720 / Math.max(img.naturalWidth, img.naturalHeight, 1));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * k));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * k));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Trình duyệt không tạo được khung vẽ.");
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL("image/jpeg", 0.7).split(",")[1] ?? "";
    return data.length > 200 ? [data] : [];
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function BrainPanel({ projectId, beforeBuild = false }: { projectId: string; beforeBuild?: boolean }) {
  const base = `/api/ai-video/projects/${projectId}/brain`;
  const [info, setInfo] = useState<{ shared: boolean; clientName: string } | null>(null);
  const [samples, setSamples] = useState<Brain["samples"]>([]);
  const [terms, setTerms] = useState("");
  const [notes, setNotes] = useState("");
  const [signature, setSignature] = useState("");
  const [learned, setLearned] = useState("");
  // bản đã lưu gần nhất — để biết có thay đổi chưa lưu (hiện thanh "Lưu" nổi bật)
  const [saved, setSaved] = useState("");
  const fill = (b: Brain) => {
    setTerms(b.terms.join("\n"));
    setNotes(b.notes.join("\n"));
    setSignature(b.signature ?? "");
    setLearned((b.learned ?? []).join("\n"));
    setSaved(JSON.stringify([b.terms.join("\n"), b.notes.join("\n"), b.signature ?? "", (b.learned ?? []).join("\n")]));
  };
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [photos, setPhotos] = useState<File[]>([]);
  const [link, setLink] = useState("");
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => {
    let off = false;
    void api<BrainRes>(base).then((r) => {
      if (off) return;
      if (!r.ok) return setMsg({ ok: false, text: r.error });
      setInfo({ shared: Boolean(r.data.shared), clientName: r.data.clientName ?? "" });
      setSamples(r.data.brain.samples);
      fill(r.data.brain);
    });
    return () => {
      off = true;
    };
  }, [base]);

  async function save() {
    setBusy(true);
    const r = await api<BrainRes>(base, { method: "PUT", body: { terms: toLines(terms), notes: toLines(notes), signature: signature.trim(), learned: toLines(learned) } });
    setBusy(false);
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    fill(r.data.brain);
    setMsg({ ok: true, text: "Đã lưu. AI sẽ dùng từ lần dựng / chat sửa tiếp theo." });
  }

  async function removeSample(id: string) {
    setBusy(true);
    const r = await api<BrainRes>(base, { method: "PUT", body: { removeSampleId: id } });
    setBusy(false);
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    setSamples(r.data.brain.samples);
  }

  /** rt518: a sample video, sample pictures, or a link — all learned into THIS salon's own brain. */
  async function learn() {
    if (!file && !photos.length && !link.trim()) return;
    setBusy(true);
    setMsg({ ok: true, text: "Đang gửi mẫu cho AI phân tích (khoảng 20–60 giây)…" });
    try {
      let body: Record<string, unknown>;
      if (link.trim()) {
        body = { link: link.trim(), title: title.trim(), note: note.trim() };
      } else if (photos.length) {
        const frames: string[] = [];
        for (const f of photos.slice(0, 6)) frames.push(...(await mediaToFrames(f, 1)));
        if (!frames.length) throw new Error("Không đọc được ảnh mẫu.");
        body = { kind: "photo", frames, title: title.trim() || photos[0].name.replace(/\.[a-z0-9]+$/i, ""), note: note.trim() };
      } else {
        const frames = await grabFrames(file as File, 12);
        if (frames.length < 4) throw new Error("Không chụp được khung hình từ video mẫu.");
        body = { title: title.trim() || (file as File).name.replace(/\.[a-z0-9]+$/i, ""), note: note.trim(), frames };
      }
      const r = await api<BrainRes>(base, { method: "POST", body });
      if (!r.ok) throw new Error(r.error);
      setSamples(r.data.brain.samples);
      setFile(null);
      setPhotos([]);
      setLink("");
      setTitle("");
      setNote("");
      setMsg({ ok: true, text: beforeBuild ? "Đã học xong mẫu — AI sẽ dựng theo phong cách này khi bấm “Dựng video”, và bài đăng tự động của tiệm cũng theo phong cách này." : "Đã học xong mẫu. Video AI và bài đăng tự động của tiệm sẽ theo phong cách này từ lần làm tiếp theo." });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Không học được mẫu." });
    } finally {
      setBusy(false);
    }
  }

  const dirty = Boolean(saved) && JSON.stringify([terms, notes, signature, learned]) !== saved;
  return (
    <div className="grid content-start gap-3 overflow-y-auto p-3">
      <p className="text-[12.5px] leading-[18px] text-[#667085]">
        {info ? "Phong cách của RIÊNG tiệm này — dùng cho mọi video AI và bài đăng tự động (ảnh, reel) của tiệm. Tiệm khác không thấy và không dùng." : "Đang tải bộ não…"}
      </p>
      {msg ? <p className={`rounded-lg px-2.5 py-2 text-[12.5px] leading-[18px] ${msg.ok ? "bg-[#ecfdf3] text-[#067647]" : "bg-[#fef3f2] text-[#b42318]"}`}>{msg.text}</p> : null}
      <label className="block">
        <span className={labelCls}>Phong cách riêng của khách (hệ thống tự gán khác các khách khác ở video đầu tiên — sửa được)</span>
        <textarea value={signature} onChange={(e) => setSignature(e.target.value)} rows={3} maxLength={400} className={areaCls} placeholder="Chưa có — sẽ được gán khi dựng video đầu tiên của khách" />
      </label>
      <label className="block">
        <span className={labelCls}>AI đã ghi nhận (tự thêm sau mỗi video được duyệt và khi chat có “lần sau…”, “luôn…”) — xoá dòng sai nếu có</span>
        <textarea value={learned} onChange={(e) => setLearned(e.target.value)} rows={4} className={areaCls} placeholder="Chưa có gì — AI sẽ tự ghi sau khi video đầu tiên được duyệt" />
      </label>
      <label className="block">
        <span className={labelCls}>Từ điển riêng — mỗi dòng 1 từ viết đúng (tên tiệm, tên dịch vụ, tên người)</span>
        <textarea value={terms} onChange={(e) => setTerms(e.target.value)} rows={4} className={areaCls} placeholder={"Orchid Nail Spa\nGel-X\nBS. Nguyễn Hoàng"} />
      </label>
      <label className="block">
        <span className={labelCls}>Ghi nhớ — mỗi dòng 1 quy định AI phải theo</span>
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={4} className={areaCls} placeholder={"Không dùng chữ màu đỏ\nLuôn kết bằng số điện thoại\nXưng “tụi mình”, gọi khách là “chị em”"} />
      </label>

      <div className="grid gap-2 rounded-[10px] border border-[#eaecf0] p-2.5">
        <b className="text-[13px] font-semibold text-[#101828]">Học phong cách từ mẫu ({samples.length}/8)</b>
        <p className="text-[12px] leading-[17px] text-[#667085]">Đưa mẫu tiệm thích: video, ảnh bài đã thiết kế, hoặc dán link (TikTok, YouTube, Instagram, Facebook, Pinterest). AI học kiểu chữ, bố cục, màu, nhịp và giọng viết — không chép nội dung. Không lưu video; ảnh chỉ gửi bản thu nhỏ.</p>
        <input value={link} onChange={(e) => { setLink(e.target.value); if (e.target.value) { setFile(null); setPhotos([]); } }} className={inputCls} placeholder="Dán link mẫu (https://www.tiktok.com/…)" aria-label="Link mẫu" inputMode="url" />
        <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-[#344054]">
          <label className="inline-flex items-center gap-1.5">Video mẫu:
            <input type="file" accept="video/*" aria-label="File video mẫu" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setPhotos([]); setLink(""); }} className="max-w-[210px] text-[12.5px]" />
          </label>
          <label className="inline-flex items-center gap-1.5">Ảnh mẫu (tối đa 6):
            <input type="file" accept="image/*" multiple aria-label="Ảnh mẫu" onChange={(e) => { setPhotos(Array.from(e.target.files ?? []).slice(0, 6)); setFile(null); setLink(""); }} className="max-w-[210px] text-[12.5px]" />
          </label>
        </div>
        {file || photos.length || link.trim() ? (
          <>
            <input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} className={inputCls} placeholder="Tên mẫu (vd: Reel tiệm X — chữ to, nhịp nhanh)" aria-label="Tên mẫu" />
            <input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} className={inputCls} placeholder="Muốn học điều gì ở mẫu này? (không bắt buộc)" aria-label="Ghi chú" />
            <button type="button" disabled={busy || !info} onClick={() => void learn()} className={UI.btn}>
              {link.trim() ? "Cho AI học link này" : photos.length ? `Cho AI học ${photos.length} ảnh này` : "Cho AI học video này"}
            </button>
          </>
        ) : null}
        {samples.map((s) => (
          <div key={s.id} className="grid gap-1 rounded-lg bg-[#f9fafb] p-2">
            <div className="flex items-center gap-2">
              <b className="min-w-0 flex-1 text-[13px] font-semibold text-[#101828] [overflow-wrap:anywhere]">{s.kind === "photo" ? "🖼 " : s.kind === "link" ? "🔗 " : "🎬 "}{s.title || "Mẫu"}</b>
              <button type="button" disabled={busy} onClick={() => void removeSample(s.id)} className={btnSm}>
                Xoá
              </button>
            </div>
            <p className="text-[12.5px] leading-[18px] text-[#475467] [overflow-wrap:anywhere]">{s.recipe}</p>
            {knobWords(s.knobs) || s.knobs?.voice ? (
              <p className="text-[12px] leading-[17px] text-[#067647] [overflow-wrap:anywhere]">Bài tự động sẽ theo: {[knobWords(s.knobs), s.knobs?.voice ? `giọng viết: ${s.knobs.voice}` : ""].filter(Boolean).join(" · ")}</p>
            ) : null}
          </div>
        ))}
      </div>
      {/* THANH LƯU luôn nằm ở đáy khung (không phải cuộn xuống mới thấy) */}
      <div className="sticky bottom-0 z-10 -mx-3 flex items-center gap-2 border-t border-[#eaecf0] bg-white px-3 py-2 backdrop-blur">
        <span className={`flex-1 text-[12px] ${dirty ? "font-semibold text-[#b54708]" : "text-[#667085]"}`}>{dirty ? "● Có thay đổi chưa lưu" : info ? "Đã lưu — AI dùng từ lần dựng / chat sửa tiếp theo" : "Đang tải…"}</span>
        <button type="button" disabled={busy || !info || !dirty} onClick={() => void save()} className={UI.btnPri}>
          {busy ? "Đang lưu…" : "💾 Lưu bộ não"}
        </button>
      </div>
    </div>
  );
}
