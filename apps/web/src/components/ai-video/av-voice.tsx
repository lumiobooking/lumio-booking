"use client";

import { useEffect, useState } from "react";

import { api, areaCls, inputCls, labelCls } from "@/components/ai-video/av-shared";
import { UI } from "@/lib/ui-type";

type VoiceList = { voices: Array<{ id: string; label: string }>; maxChars: number };

/** GIỌNG ĐỌC AI: gõ lời đọc -> hệ thống tạo file tiếng -> dùng như 1 footage (không cần người quay clip). */
export function AvVoiceBox({ projectId, onCreated }: { projectId: string; onCreated: () => void }) {
  const base = `/api/ai-video/projects/${projectId}/voice`;
  const [list, setList] = useState<VoiceList | null>(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [voice, setVoice] = useState("Sulafat");
  const [style, setStyle] = useState("giọng MC tự nhiên, ấm áp, nhấn rõ ý chính, tốc độ vừa phải");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!open || list) return;
    let off = false;
    void api<VoiceList>(base).then((r) => {
      if (!off && r.ok) setList(r.data);
    });
    return () => {
      off = true;
    };
  }, [open, list, base]);

  async function create() {
    setBusy(true);
    setMsg({ ok: true, text: "Đang tạo giọng đọc (khoảng 20–90 giây)…" });
    const r = await api<{ durationMs: number }>(base, { method: "POST", body: { text, voice, style } });
    setBusy(false);
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    setMsg({ ok: true, text: `Đã tạo giọng đọc dài ${Math.round(r.data.durationMs / 1000)} giây. Nghe thử ở danh sách file, rồi bấm “Để AI dựng”.` });
    setText("");
    onCreated();
  }

  const max = list?.maxChars ?? 2500;
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className={`${UI.btn} justify-self-start`}>
        🎙 Không có clip? Tạo giọng đọc AI
      </button>
    );
  return (
    <div className="grid gap-2.5 rounded-[10px] border border-[#eaecf0] bg-[#f9fafb] p-3">
      <b className="text-[14px] font-semibold text-[#101828]">Giọng đọc AI</b>
      <p className="text-[12.5px] leading-[18px] text-[#667085]">Gõ đúng lời cần đọc (tiếng Việt hoặc tiếng Anh). Viết như đang nói; VIẾT HOA từ cần nhấn; dùng dấu phẩy và “...” cho chỗ ngắt. Video sẽ có nền màu thương hiệu, phụ đề và cụm từ khoá chạy theo giọng đọc.</p>
      {msg ? <p className={`rounded-lg px-2.5 py-2 text-[12.5px] leading-[18px] ${msg.ok ? "bg-[#ecfdf3] text-[#067647]" : "bg-[#fef3f2] text-[#b42318]"}`}>{msg.text}</p> : null}
      <label className="block">
        <span className={`${labelCls} flex justify-between`}>
          Lời đọc
          <span className="font-normal tabular-nums">
            {text.length} / {max}
          </span>
        </span>
        <textarea value={text} maxLength={max} onChange={(e) => setText(e.target.value)} rows={6} className={areaCls} placeholder="Chị em ơi, bộ gel cô dâu mới về rồi nè! Bền tới BA TUẦN, không bong tróc..." />
      </label>
      <div className="grid gap-2.5 sm:grid-cols-2">
        <label className="block">
          <span className={labelCls}>Giọng</span>
          <select value={voice} onChange={(e) => setVoice(e.target.value)} className={inputCls}>
            {(list?.voices ?? [{ id: "Sulafat", label: "Ấm áp" }]).map((v) => (
              <option key={v.id} value={v.id}>
                {v.id} — {v.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className={labelCls}>Cách đọc</span>
          <input value={style} maxLength={200} onChange={(e) => setStyle(e.target.value)} className={inputCls} />
        </label>
      </div>
      <button type="button" disabled={busy || text.trim().length < 20} onClick={() => void create()} className={`${UI.btnPri} justify-self-start`}>
        Tạo giọng đọc
      </button>
    </div>
  );
}
