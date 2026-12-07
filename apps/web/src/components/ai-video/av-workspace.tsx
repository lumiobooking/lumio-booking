"use client";

import { avFetch } from "@/components/ai-video/av-lumio";
import { useEffect, useRef, useState } from "react";

import type { ScriptTweak } from "@/lib/ai-video/materialize";
import type { EditScript } from "@/lib/ai-video/script";
import { fmtClock, type Timeline } from "@/lib/ai-video/timeline";
import type { AvDetail, UploadTicketDto } from "@/lib/ai-video/types";
import { probeAudio, uploadFile } from "@/components/ai-video/av-upload";

// =====================================================================
// KHUNG LÀM VIỆC TỐI của trình dựng (thanh công cụ trái + thư viện cảnh / footage / nhạc).
// Chỉ là giao diện: mọi thay đổi đi qua onApply / onSeek của trình dựng như cũ.
// =====================================================================

/** Nút / ô dùng chung trong khung tối */
export const DK = {
  btn: "inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[#2d3344] bg-[#171b24] px-3 text-[12.5px] font-semibold text-[#e7eaf0] transition hover:border-[#3d4560] hover:bg-[#1d2230] disabled:opacity-45",
  pri: "inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-gradient-to-br from-[#4f8cff] to-[#7c5cff] px-3.5 text-[12.5px] font-semibold text-white transition hover:brightness-110 disabled:opacity-45",
  panel: "min-h-0 overflow-hidden border-[#232836] bg-[#12151c]",
  head: "flex items-center justify-between gap-2 px-3 pb-2 pt-3",
  h: "text-[11.5px] font-bold uppercase tracking-[0.06em] text-[#9aa3b5]",
  sub: "text-[11px] text-[#646d80]",
} as const;

export type LeftMode = "scenes" | "media" | "music";

const ICONS: Record<string, React.ReactNode> = {
  scenes: <path d="M4 6h16M4 12h16M4 18h10" />,
  media: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M10 9l5 3-5 3z" />
    </>
  ),
  music: (
    <>
      <path d="M9 18V5l12-2v13" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="18" cy="16" r="3" />
    </>
  ),
  look: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 3a9 9 0 000 18z" fill="currentColor" />
    </>
  ),
  text: <path d="M4 7V4h16v3M9 20h6M12 4v16" />,
  brain: <path d="M9 4a3 3 0 00-3 3v1a3 3 0 00-2 5 3 3 0 002 5 3 3 0 006 0V7a3 3 0 00-3-3zM15 4a3 3 0 013 3v1a3 3 0 012 5 3 3 0 01-2 5 3 3 0 01-6 0" />,
};

function RailBtn({ icon, label, on, onClick }: { icon: string; label: string; on: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} title={label} className={`grid h-[46px] w-10 place-items-center gap-0.5 rounded-[9px] pt-1 text-[9.5px] leading-none ${on ? "bg-[#1b2030] text-[#8db4ff]" : "text-[#646d80] hover:bg-[#1b2030] hover:text-[#e7eaf0]"}`}>
      <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {ICONS[icon]}
      </svg>
      {label}
    </button>
  );
}

/** Thanh công cụ dọc bên trái: đổi thư viện bên trái, hoặc nhảy tới bảng bên phải. */
export function Rail({ left, onLeft, onTab }: { left: LeftMode; onLeft: (m: LeftMode) => void; onTab: (t: "color" | "mixer" | "texts" | "brain") => void }) {
  return (
    <nav className="hidden flex-col items-center gap-1 border-r border-[#232836] bg-[#0e1117] py-2 xl:flex">
      <RailBtn icon="scenes" label="Cảnh" on={left === "scenes"} onClick={() => onLeft("scenes")} />
      <RailBtn icon="media" label="Footage" on={left === "media"} onClick={() => onLeft("media")} />
      <RailBtn icon="music" label="Nhạc" on={left === "music"} onClick={() => onLeft("music")} />
      <span className="my-1 h-px w-7 bg-[#232836]" />
      <RailBtn icon="look" label="Màu" on={false} onClick={() => onTab("color")} />
      <RailBtn icon="music" label="Bàn trộn" on={false} onClick={() => onTab("mixer")} />
      <RailBtn icon="text" label="Chữ trên video" on={false} onClick={() => onTab("texts")} />
      <RailBtn icon="brain" label="Bộ não" on={false} onClick={() => onTab("brain")} />
    </nav>
  );
}

const ROLE: Record<string, [string, string]> = { hook: ["Mở đầu", "bg-[#3a1530] text-[#f472b6]"], body: ["Thân", "bg-[#16213a] text-[#8db4ff]"], outro: ["Kết", "bg-[#10291c] text-[#4ade80]"] };

/** Danh sách cảnh — bấm để nhảy tới. */
export function ScenesPanel({ script, tl, frame, summary, onSeek }: { script: EditScript; tl: Timeline; frame: number; summary: string; onSeek: (f: number) => void }) {
  const item = (on: boolean) => `grid gap-1 rounded-[10px] border px-2.5 py-2 text-left transition ${on ? "border-[#4f8cff] bg-[#16213a]" : "border-[#232836] bg-[#171b24] hover:border-[#3d4560]"}`;
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className={DK.head}>
        <b className={DK.h}>Kịch bản theo cảnh</b>
        <span className={DK.sub}>{tl.scenes.length} cảnh</span>
      </div>
      <p className="px-3 pb-2 text-[11.5px] leading-[16px] text-[#8a93a6]">{script.meta.montage ? "Video ghép cảnh — không phụ đề theo lời nói." : summary ? `AI đã cắt: ${summary}` : "Không cắt đoạn nào."}</p>
      <div className="grid min-h-0 flex-1 content-start gap-1.5 overflow-y-auto px-2.5 pb-3">
        {tl.scenes.map((sc, i) => {
          const on = frame >= sc.startFrame && frame < sc.startFrame + sc.frames;
          const [vi, cls] = ROLE[sc.role] ?? [sc.role, "bg-[#232a3a] text-[#a9b2c3]"];
          return (
            <button key={sc.id} type="button" onClick={() => onSeek(sc.startFrame)} className={item(on)}>
              <span className="flex items-center gap-1.5 text-[11px] text-[#8a93a6]">
                <span className={`rounded-full px-2 text-[10.5px] font-semibold leading-[18px] ${cls}`}>{vi}</span>
                <span className="font-mono tabular-nums">
                  {fmtClock(sc.startMs)}–{fmtClock(sc.startMs + sc.durationMs)}
                </span>
                <span className="ml-auto">{script.scenes[i]?.clips.length ?? 0} đoạn</span>
              </span>
              <span className="text-[12.5px] leading-[17px] text-[#e7eaf0] [overflow-wrap:anywhere]">{sc.label || `Cảnh ${i + 1}`}</span>
            </button>
          );
        })}
        {script.cta.enabled ? (
          <button type="button" onClick={() => onSeek(tl.speechFrames)} className={item(frame >= tl.speechFrames)}>
            <span className="flex items-center gap-1.5 text-[11px] text-[#8a93a6]">
              <span className="rounded-full bg-[#0f2f2c] px-2 text-[10.5px] font-semibold leading-[18px] text-[#5eead4]">Kêu gọi</span>
              <span className="font-mono tabular-nums">
                {fmtClock((tl.speechFrames * 1000) / tl.fps)}–{fmtClock(tl.totalMs)}
              </span>
            </span>
            <span className="text-[12.5px] leading-[17px] text-[#e7eaf0]">{script.cta.headline || "Màn kêu gọi cuối video"}</span>
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** Footage của dự án: hình thu nhỏ thật (khung đầu của video / ảnh), nhãn loại, bấm để nhảy tới chỗ đang dùng. */
export function MediaPanel({ footage, script, tl, onSeek, onRemove, onReorder }: { footage: AvDetail["footage"]; script: EditScript; tl: Timeline; onSeek: (f: number) => void; onRemove?: (footageId: string, sourceId: string | null, used: boolean, name: string) => void; onReorder?: (footageIds: string[]) => void }) {
  const files = footage.filter((f) => f.status === "ready");
  const [dragId, setDragId] = useState<string | null>(null);
  const move = (id: string, to: number) => {
    const ids = files.map((f) => f.id).filter((x) => x !== id);
    ids.splice(Math.max(0, Math.min(ids.length, to)), 0, id);
    onReorder?.(ids);
  };
  const srcOf = new Map(script.sources.map((s) => [s.footageId, s.id] as const));
  const firstUse = (footageId: string): number | null => {
    const sid = srcOf.get(footageId);
    const seg = sid ? tl.segments.find((s) => s.sourceId === sid || s.visual?.sourceId === sid) : undefined;
    return seg ? seg.startFrame : null;
  };
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className={DK.head}>
        <b className={DK.h}>Footage dự án</b>
        <span className={DK.sub}>
          {files.length} file · {fmtClock(files.reduce((n, f) => n + (f.mime.startsWith("image/") ? 0 : f.durationMs), 0))}
        </span>
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-2 content-start gap-2 overflow-y-auto px-2.5 pb-3">
        {onReorder && files.length > 1 ? <p className="col-span-2 text-[11px] leading-4 text-[#8db4ff]">↕ Kéo thả (hoặc ◀ ▶) để đổi THỨ TỰ video / ảnh — các cảnh trong bản dựng xếp lại theo thứ tự này (phiên bản mới, hoàn tác được).</p> : null}
        {files.map((f, i) => {
          const image = f.mime.startsWith("image/");
          const audio = !image && f.width === 0;
          const at = firstUse(f.id);
          const tag = image ? "ẢNH" : audio ? "GIỌNG ĐỌC" : "VIDEO";
          return (
            <div
              key={f.id}
              className={`relative min-w-0 ${dragId === f.id ? "opacity-40" : ""}`}
              draggable={Boolean(onReorder)}
              onDragStart={(e) => {
                setDragId(f.id);
                e.dataTransfer.setData("application/x-av-footage", f.id);
                e.dataTransfer.effectAllowed = "move";
              }}
              onDragEnd={() => setDragId(null)}
              onDragOver={(e) => {
                if (e.dataTransfer.types.includes("application/x-av-footage")) e.preventDefault();
              }}
              onDrop={(e) => {
                const id = e.dataTransfer.getData("application/x-av-footage");
                if (!id) return;
                e.preventDefault();
                setDragId(null);
                if (id !== f.id) move(id, i);
              }}
            >
            {files.length > 1 ? <span className="absolute left-1 top-7 z-10 grid h-5 min-w-5 place-items-center rounded-full bg-[#4f8cff] px-1 text-[10.5px] font-bold text-white shadow">{i + 1}</span> : null}
            {onReorder && files.length > 1 ? (
              <span className="absolute right-1 top-8 z-10 flex gap-0.5">
                <button type="button" disabled={i === 0} onClick={() => move(f.id, i - 1)} title="Đưa lên trước" className="grid h-5 w-5 place-items-center rounded bg-black/70 text-[10px] font-bold text-white disabled:opacity-30">
                  ◀
                </button>
                <button type="button" disabled={i === files.length - 1} onClick={() => move(f.id, i + 1)} title="Đưa ra sau" className="grid h-5 w-5 place-items-center rounded bg-black/70 text-[10px] font-bold text-white disabled:opacity-30">
                  ▶
                </button>
              </span>
            ) : null}
            {onRemove ? (
              <button
                type="button"
                onClick={() => onRemove(f.id, srcOf.get(f.id) ?? null, at !== null, f.fileName)}
                className="absolute right-1 top-1 z-10 grid h-6 w-6 place-items-center rounded-full border border-[#2d3344] bg-[#1d2230] text-[12px] font-bold text-[#ff8a8a] shadow hover:bg-[#2d1517]"
                title={at !== null ? "Bỏ khỏi video (hoàn tác được)" : "Xoá file này"}
                aria-label="Xoá"
              >
                ✕
              </button>
            ) : null}
            <button type="button" data-av-src={srcOf.get(f.id) ?? ""} disabled={at === null} onClick={() => at !== null && onSeek(at)} title={at === null ? "Chưa dùng trong bản dựng" : "Bấm để nhảy tới chỗ dùng"} className="block w-full min-w-0 overflow-hidden rounded-[9px] border border-[#232836] bg-[#171b24] text-left transition enabled:hover:-translate-y-px enabled:hover:border-[#3d4560] disabled:opacity-60">
              <span className="relative block aspect-[3/4] bg-gradient-to-br from-[#1b2030] to-[#0e1117]">
                {f.url && image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={f.url} alt={f.fileName} className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
                ) : f.url && !audio ? (
                  <video src={`${f.url}#t=0.5`} muted playsInline preload="metadata" className="absolute inset-0 h-full w-full object-cover" />
                ) : (
                  <span className="absolute inset-0 grid place-items-center text-[26px] text-[#646d80]">{audio ? "🎙" : "🎞"}</span>
                )}
                <span className="absolute left-1.5 top-1.5 rounded bg-black/65 px-1.5 text-[9.5px] font-bold leading-4 text-white">{tag}</span>
                {!image ? <span className="absolute bottom-1.5 right-1.5 rounded bg-black/65 px-1 font-mono text-[10px] leading-4 text-white">{fmtClock(f.durationMs)}</span> : null}
                {at !== null ? <span className="absolute bottom-1.5 left-1.5 h-2.5 w-2.5 rounded-full bg-[#2fd07f] shadow-[0_0_0_2px_rgba(0,0,0,.5)]" title="Đang dùng trong bản dựng" /> : null}
              </span>
              <span className="block truncate px-2 py-1.5 text-[11px] text-[#9aa3b5]">{f.fileName}</span>
            </button>
            </div>
          );
        })}
        {!files.length ? <p className="col-span-2 px-1 text-[12px] text-[#8a93a6]">Footage gốc đã hết hạn lưu trữ.</p> : null}
      </div>
    </div>
  );
}

/** Thư viện nhạc: nghe thử + đổi nhạc nền (lưu thành phiên bản mới). */
const LICENSES = ["Tự sản xuất", "Đã mua bản quyền", "Thư viện miễn phí (YouTube Audio Library, Pixabay…)", "Khách cung cấp"];

/** NHẬP NHẠC / HIỆU ỨNG ÂM THANH ngay trong trình dựng: chọn file -> chọn nguồn bản quyền -> tải lên thư viện -> dùng luôn. */
function AudioImport({ onImported }: { onImported: (id: string, kind: "music" | "sfx", title: string) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [kind, setKind] = useState<"music" | "sfx">("music");
  const [title, setTitle] = useState("");
  const [lic, setLic] = useState("");
  const [busy, setBusy] = useState(false);
  const [pct, setPct] = useState(0);
  const [msg, setMsg] = useState("");
  const input = useRef<HTMLInputElement | null>(null);
  const pick = (f: File | null) => {
    setMsg("");
    if (!f) return;
    if (!/\.(mp3|m4a|aac|wav|ogg)$/i.test(f.name)) return setMsg("Chỉ nhận file âm thanh MP3, M4A, AAC, WAV hoặc OGG.");
    if (f.size > 100 * 1024 * 1024) return setMsg("File tối đa 100 MB.");
    setFile(f);
    setTitle(f.name.replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ").trim().slice(0, 120));
    // file ngắn (< 6 giây) thường là hiệu ứng âm thanh
    void probeAudio(f).then((ms) => setKind(ms > 0 && ms < 6000 ? "sfx" : "music"));
  };
  const upload = async () => {
    if (!file || !title.trim() || !lic) return;
    setBusy(true);
    setMsg("");
    try {
      const durationMs = await probeAudio(file);
      const r = await avFetch("/api/ai-video/library", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, fileName: file.name, size: file.size, title: title.trim(), licenseSource: lic }) });
      const j = (await r.json().catch(() => ({}))) as { id?: string; ticket?: UploadTicketDto; error?: string };
      if (!r.ok || !j.id || !j.ticket) throw new Error(j.error || "Không tạo được chỗ lưu file.");
      const ticket = j.ticket;
      await uploadFile({ file, getTicket: async () => ticket, onProgress: (l, t) => setPct(t ? Math.round((l / t) * 100) : 0) });
      const done = await avFetch("/api/ai-video/library", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: j.id, uploaded: { durationMs } }) });
      if (!done.ok) throw new Error(((await done.json().catch(() => ({}))) as { error?: string }).error || "Tải xong nhưng chưa lưu được.");
      onImported(j.id, kind, title.trim());
      setFile(null);
      setTitle("");
      setLic("");
      setPct(0);
      setMsg(kind === "music" ? "Đã nhập — đang đặt làm nhạc nền." : "Đã nhập — đang thêm vào video tại đầu phát.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Không nhập được file.");
    }
    setBusy(false);
  };
  const chip = (on: boolean) => `rounded-full border px-2 py-0.5 text-[11px] font-semibold ${on ? "border-[#4f8cff] bg-[#16213a] text-white" : "border-[#2d3344] text-[#9aa3b5]"}`;
  return (
    <div className="grid gap-1.5 rounded-[10px] border border-dashed border-[#3d4560] bg-[#12151c] p-2">
      <input ref={input} type="file" accept=".mp3,.m4a,.aac,.wav,.ogg,audio/*" className="hidden" onChange={(e) => pick(e.target.files?.[0] ?? null)} />
      {!file ? (
        <button
          type="button"
          onClick={() => input.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            pick(e.dataTransfer.files?.[0] ?? null);
          }}
          className="min-h-[40px] rounded-lg text-[12.5px] font-semibold text-[#8db4ff]"
        >
          ＋ Nhập nhạc / âm thanh từ máy
          <span className="block text-[10.5px] font-normal text-[#646d80]">MP3 · M4A · WAV · OGG — kéo thả hoặc bấm chọn</span>
        </button>
      ) : (
        <>
          <span className="truncate text-[11.5px] text-[#cfd5e1]">🎵 {file.name}</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="Tên hiển thị" className="h-8 w-full min-w-0 rounded-md border border-[#2d3344] bg-[#171b24] px-2 text-[12.5px] text-[#e7eaf0] outline-none focus:border-[#4f8cff]" />
          <div className="flex gap-1">
            <button type="button" onClick={() => setKind("music")} className={chip(kind === "music")}>
              Nhạc nền
            </button>
            <button type="button" onClick={() => setKind("sfx")} className={chip(kind === "sfx")}>
              Hiệu ứng âm thanh
            </button>
          </div>
          <span className="text-[10.5px] font-semibold text-[#7f889b]">Nguồn bản quyền (bắt buộc)</span>
          <div className="flex flex-wrap gap-1">
            {LICENSES.map((l) => (
              <button key={l} type="button" onClick={() => setLic(l)} className={chip(lic === l)}>
                {l}
              </button>
            ))}
          </div>
          <div className="flex gap-1.5">
            <button type="button" disabled={busy} onClick={() => setFile(null)} className="rounded-md border border-[#2d3344] px-2.5 text-[12px] font-semibold leading-8 text-[#cfd5e1]">
              Huỷ
            </button>
            <button type="button" disabled={busy || !title.trim() || !lic} onClick={() => void upload()} className="flex-1 rounded-md bg-[#4f8cff] text-[12.5px] font-semibold leading-8 text-white disabled:opacity-40">
              {busy ? `Đang tải ${pct}%…` : "Tải lên & dùng"}
            </button>
          </div>
        </>
      )}
      {msg ? <span className="text-[11px] leading-4 text-[#8a93a6]">{msg}</span> : null}
      <span className="text-[10px] leading-[14px] text-[#646d80]">Chỉ dùng nhạc có quyền sử dụng thương mại. File vào thư viện chung, người quản lý xem / tắt được.</span>
    </div>
  );
}

export function MusicPanel({ library, script, editable, onApply, frameMs = 0, onReload }: { library: AvDetail["library"]; script: EditScript; editable: boolean; onApply: (t: ScriptTweak, note: string) => void; frameMs?: number; onReload?: () => Promise<void> | void }) {
  const [playing, setPlaying] = useState<string | null>(null);
  const [view, setView] = useState<"music" | "sfx">("music");
  const audioRef = useRef<HTMLAudioElement | null>(null);
  useEffect(() => () => audioRef.current?.pause(), []);
  const cur = script.audio.music;
  const listen = (id: string, url: string | null) => {
    audioRef.current?.pause();
    if (playing === id || !url) {
      setPlaying(null);
      return;
    }
    const a = new Audio(url);
    a.volume = 0.7;
    a.onended = () => setPlaying(null);
    void a.play().catch(() => setPlaying(null));
    audioRef.current = a;
    setPlaying(id);
  };
  const use = (id: string, title: string) =>
    onApply({ music: { assetId: id, volume: cur?.volume ?? 0.6, duckVolume: cur?.duckVolume ?? 0.18, fadeInMs: cur?.fadeInMs ?? 400, fadeOutMs: cur?.fadeOutMs ?? 900 } }, `Đổi nhạc nền: ${title}`);
  const addSfx = (id: string, title: string) => onApply({ sfx: [...script.audio.sfx, { assetId: id, atMs: Math.max(0, Math.round(frameMs)), volume: 0.8 }].sort((a, b) => a.atMs - b.atMs).slice(0, 40) }, `Thêm âm thanh “${title}” tại ${fmtClock(frameMs)}`);
  const list = view === "music" ? library.music : library.sfx;
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className={DK.head}>
        <div className="flex gap-1">
          {(["music", "sfx"] as const).map((k) => (
            <button key={k} type="button" onClick={() => setView(k)} className={`rounded-md px-2 py-0.5 text-[11.5px] font-bold uppercase tracking-[0.04em] ${view === k ? "bg-[#1b2030] text-[#e7eaf0]" : "text-[#646d80]"}`}>
              {k === "music" ? `Nhạc nền · ${library.music.length}` : `Âm thanh · ${library.sfx.length}`}
            </button>
          ))}
        </div>
      </div>
      <div className="grid min-h-0 min-w-0 flex-1 content-start gap-1.5 overflow-y-auto overflow-x-hidden px-2.5 pb-3">
        {editable ? (
          <AudioImport
            onImported={(id, kind, title) => {
              // tải lại thư viện rồi dùng luôn file vừa nhập
              void Promise.resolve(onReload?.()).then(() => (kind === "music" ? use(id, title) : addSfx(id, title)));
              setView(kind);
            }}
          />
        ) : null}
        {list.map((m) => {
          const on = view === "music" && cur?.assetId === m.id;
          return (
            <div key={m.id} className={`flex min-w-0 items-center gap-2 rounded-[9px] border px-2 py-1.5 ${on ? "border-[#4f8cff] bg-[#16213a]" : "border-[#232836] bg-[#171b24]"}`}>
              <button type="button" onClick={() => listen(m.id, m.url)} disabled={!m.url} className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-[#2a1b2a] text-[12px] text-[#ec4899] disabled:opacity-40" aria-label={playing === m.id ? "Dừng nghe thử" : "Nghe thử"}>
                {playing === m.id ? "■" : "▶"}
              </button>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12px] text-[#e7eaf0]">{m.title}</span>
                <span className="block truncate text-[10.5px] text-[#646d80]">
                  {[m.moods.slice(0, 2).join(", "), fmtClock(m.durationMs)].filter(Boolean).join(" · ")}
                </span>
              </span>
              {on ? (
                <span className="shrink-0 text-[11px] font-semibold text-[#8db4ff]">Đang dùng</span>
              ) : (
                <button type="button" disabled={!editable} onClick={() => (view === "music" ? use(m.id, m.title) : addSfx(m.id, m.title))} className="shrink-0 rounded-md border border-[#2d3344] px-2 text-[11px] font-semibold leading-6 text-[#cfd5e1] hover:border-[#4f8cff] disabled:opacity-40" title={view === "sfx" ? "Thêm vào video tại đầu phát" : "Đặt làm nhạc nền"}>
                  {view === "music" ? "Dùng" : "＋ Thêm"}
                </button>
              )}
            </div>
          );
        })}
        {!list.length ? <p className="px-1 text-[12px] leading-[17px] text-[#8a93a6]">{view === "music" ? "Chưa có nhạc — bấm “Nhập nhạc / âm thanh từ máy” ở trên." : "Chưa có hiệu ứng âm thanh tải lên. Hệ thống vẫn có sẵn 13 tiếng (pop, whoosh…) ở tab Hiệu ứng."}</p> : null}
        {view === "sfx" && list.length ? <p className="px-1 text-[11px] text-[#646d80]">“＋ Thêm” đặt âm thanh đúng tại đầu phát ({fmtClock(frameMs)}) — kéo trên timeline để dời.</p> : null}
        {view === "music" && cur && editable ? (
          <button type="button" onClick={() => onApply({ music: null }, "Bỏ nhạc nền")} className="mt-1 justify-self-start text-[11.5px] font-semibold text-[#ff8a8a]">
            Bỏ nhạc nền
          </button>
        ) : null}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- KẾT QUẢ SAU KHI ĐĂNG (để AI học kiểu video nào hiệu quả)
type StatsForm = { platform: string; url: string; views: string; watchPct: string; likes: string; shares: string; comments: string };

export function StatsBox({ projectId, stats, onSaved }: { projectId: string; stats: { platform: string; url: string; views: number; watchPct: number; likes: number; shares: number; comments: number } | null; onSaved: () => void }) {
  const [f, setF] = useState<StatsForm>({ platform: stats?.platform ?? "TikTok", url: stats?.url ?? "", views: String(stats?.views ?? ""), watchPct: String(stats?.watchPct ?? ""), likes: String(stats?.likes ?? ""), shares: String(stats?.shares ?? ""), comments: String(stats?.comments ?? "") });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const n = (v: string) => Math.max(0, Number(v.replace(/[^\d.]/g, "")) || 0);
  const save = async () => {
    setBusy(true);
    setMsg("");
    const r = await avFetch(`/api/ai-video/projects/${projectId}/stats`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ platform: f.platform, url: f.url, views: n(f.views), watchPct: Math.min(100, n(f.watchPct)), likes: n(f.likes), shares: n(f.shares), comments: n(f.comments) }) });
    const j = (await r.json().catch(() => ({}))) as { error?: string; lessons?: string[] };
    setBusy(false);
    if (!r.ok) return setMsg(j.error || "Không lưu được.");
    setMsg(j.lessons?.length ? `Đã lưu. AI rút ra bài học (ghi vào bộ não của khách): ${j.lessons.join(" · ")}` : "Đã lưu. Khi khách có từ 3 video có số liệu, AI sẽ tự so sánh và rút bài học.");
    onSaved();
  };
  const inp = "h-8 rounded-lg border border-[#2d3344] bg-[#171b24] px-2 text-[12.5px] text-[#e7eaf0] outline-none focus:border-[#4f8cff]";
  const field = (k: keyof StatsForm, label: string, w = "w-24") => (
    <label className="grid gap-0.5 text-[10.5px] font-semibold uppercase tracking-wide text-[#7f889b]">
      {label}
      <input value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} className={`${inp} ${w}`} />
    </label>
  );
  return (
    <div className="grid gap-2 rounded-xl border border-[#232836] bg-[#12151c] p-3">
      <b className="text-[12.5px] text-[#e7eaf0]">📈 Kết quả sau khi đăng — AI học kiểu video nào hiệu quả với khách này</b>
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid gap-0.5 text-[10.5px] font-semibold uppercase tracking-wide text-[#7f889b]">
          Nền tảng
          <select value={f.platform} onChange={(e) => setF({ ...f, platform: e.target.value })} className={inp}>
            {["TikTok", "Facebook Reels", "Instagram Reels", "YouTube Shorts"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        {field("views", "Lượt xem")}
        {field("watchPct", "% xem hết", "w-20")}
        {field("likes", "Thích", "w-20")}
        {field("shares", "Chia sẻ", "w-20")}
        {field("comments", "Bình luận", "w-20")}
        {field("url", "Link bài đăng", "w-56")}
        <button type="button" disabled={busy || !f.views} onClick={() => void save()} className={DK.pri}>
          {busy ? "Đang lưu & phân tích…" : "Lưu"}
        </button>
      </div>
      {msg ? <p className="text-[12px] leading-[18px] text-[#a9b2c3]">{msg}</p> : null}
    </div>
  );
}
