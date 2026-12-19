"use client";

import { avFetch } from "@/components/ai-video/av-lumio";
import { friendlyAvError } from "@/lib/ai-video/errors";
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";

import { BrainPanel } from "@/components/ai-video/av-brain";
import { AG, LiveMonitor, Scopes, useAgentLog, type Agent } from "@/components/ai-video/av-live";
import { AvUploader } from "@/components/ai-video/av-uploader";
import { AvVoiceBox } from "@/components/ai-video/av-voice";
import { DK } from "@/components/ai-video/av-workspace";
import { drawMotionFrame, loadMotionImage, MOTION_BY_KIND_FREE, MOTION_FX, MOTION_PRESETS, motionSeed, renderMotionClip, type MotionFx, type MotionPreset, type MotionSrc } from "@/components/ai-video/av-motion";
import { api } from "@/components/ai-video/av-shared";
import { uploadFile } from "@/components/ai-video/av-upload";
import { useAutoVision } from "@/components/ai-video/av-vision";
import { fmtClock } from "@/lib/ai-video/timeline";
import { SHOT_KINDS_VI } from "@/lib/ai-video/vision";
import type { AvDetail, UploadTicketDto } from "@/lib/ai-video/types";

// =====================================================================
// PHÒNG DỰNG KHI CHƯA CÓ KỊCH BẢN — cùng bố cục với trình dựng:
//  trái = thả footage · giữa = khung xem (footage thật chạy) + đo hình · phải = AI Chat (nhắn yêu cầu, bấm Dựng)
//  dưới = timeline. Bấm Dựng -> ngay tại đây thấy các AI làm việc; kịch bản xong -> các AI đặt từng phần lên timeline.
// =====================================================================

export type SetupValues = { brief: string; templateId: string | null; targetSec: number; language: "vi" | "en"; cta: string; mode: "talking_head" | "clean_tight" | "clean_normal"; aspect: "9:16" | "16:9" | "1:1" };

const LENGTHS = [15, 30, 45, 60, 90, 120, 180, 300];
const lenLabel = (n: number) => (n < 60 ? `${n}s` : n % 60 ? `${Math.floor(n / 60)}p${n % 60}s` : `${n / 60} phút`);
const QUICK = ["Nhấn mạnh ưu đãi / giảm giá", "Khoe kết quả đẹp nhất ở đầu", "Nhạc vui, nhịp nhanh", "Nhẹ nhàng, sang trọng", "Nhiều chuyển cảnh, âm thanh, sticker", "Chữ mở đầu nằm sau người", "Bỏ đoạn nói về giá"];
const STORY = "Cảnh 1: \nCảnh 2: \nCảnh 3: \nCảnh 4: ";

export function AvSetup({ d, busy, onReload, onBuild }: { d: AvDetail; busy: boolean; onReload: () => void; onBuild: (v: SetupValues) => void }) {
  const p = d.project;
  const draft = p.status === "draft" || p.status === "failed";
  const processing = p.status === "processing";
  const planning = d.steps.find((s) => s.key === "plan")?.state === "run";
  // THỨ TỰ FOOTAGE do nhân viên kéo sắp (AI dựng theo đúng thứ tự này). Hiện ngay khi kéo, lưu lên máy chủ.
  const [order, setOrder] = useState<string[] | null>(null);
  const files = useMemo(() => {
    const list = d.footage.filter((f) => f.status === "ready");
    if (!order) return list;
    const pos = new Map(order.map((id, i) => [id, i] as const));
    return [...list].sort((a, b) => (pos.get(a.id) ?? 999) - (pos.get(b.id) ?? 999));
  }, [d.footage, order]);
  const [dragId, setDragId] = useState<string | null>(null);
  const moveFootage = (id: string, toIndex: number) => {
    const ids = files.map((f) => f.id).filter((x) => x !== id);
    ids.splice(Math.max(0, Math.min(ids.length, toIndex)), 0, id);
    setOrder(ids);
    void avFetch(`/api/ai-video/projects/${p.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "reorder", footageIds: ids }) }).catch(() => undefined);
  };
  // AI tự XEM từng footage mới (chụp khung hình trên trình duyệt -> lập bảng phân cảnh)
  const vision = useAutoVision(p.id, files, onReload);
  const toggleKeep = async (footageId: string, keep: boolean) => {
    await avFetch(`/api/ai-video/projects/${p.id}/analyze`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ footageId, keep }) }).catch(() => undefined);
    onReload();
  };
  const uploading = d.footage.some((f) => f.status === "uploading");

  const [brief, setBrief] = useState(p.brief);
  const [templateId, setTemplateId] = useState<string | null>(p.templateId ?? d.templates[0]?.id ?? null);
  const [targetSec, setTargetSec] = useState(p.targetSec);
  const [language, setLanguage] = useState<"vi" | "en">(p.language);
  const [cta, setCta] = useState(p.brand.cta);
  const [aspect, setAspect] = useState<SetupValues["aspect"]>(p.brand.aspect ?? "9:16");
  // chọn khung hình: đổi khung xem ngay + lưu luôn (thanh tiêu đề cập nhật)
  const pickAspect = (k: SetupValues["aspect"]) => {
    setAspect(k);
    void avFetch(`/api/ai-video/projects/${p.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "update", aspect: k }) })
      .then(() => onReload())
      .catch(() => undefined);
  };
  const [mode, setMode] = useState<SetupValues["mode"]>(p.mode === "clean_tight" || p.mode === "clean_normal" ? p.mode : "talking_head");
  const clean = mode !== "talking_head";
  // TỰ LƯU yêu cầu / bộ mẫu / độ dài / ngôn ngữ / câu kêu gọi / kiểu dựng (trước đây chỉ lưu khi bấm Dựng -> tải lại trang là mất)
  useEffect(() => {
    if (!draft) return;
    const same = brief === p.brief && targetSec === p.targetSec && language === p.language && cta === p.brand.cta && (templateId ?? null) === (p.templateId ?? null) && mode === (p.mode === "clean_tight" || p.mode === "clean_normal" ? p.mode : "talking_head");
    if (same) return;
    const t = window.setTimeout(() => {
      void avFetch(`/api/ai-video/projects/${p.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "update", brief, targetSec, language, cta, mode, ...(templateId ? { templateId } : {}) }) }).catch(() => undefined);
    }, 900);
    return () => window.clearTimeout(t);
  }, [draft, brief, targetSec, language, cta, templateId, mode, p.id, p.brief, p.targetSec, p.language, p.brand.cta, p.templateId, p.mode]);
  const [tab, setTab] = useState<"chat" | "brain">("chat");
  const [cur, setCur] = useState(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const file = files.length ? files[cur % files.length] : undefined;
  const lines = useAgentLog(files, cur, processing, planning, videoRef);
  const agent: Agent = planning ? "plan" : lines.length ? lines[lines.length - 1].agent : "eye";
  const getSource = useCallback((): CanvasImageSource | null => {
    const v = videoRef.current;
    return v && v.readyState >= 2 ? v : imgRef.current?.complete ? imgRef.current : null;
  }, []);
  // cả bộ ẢNH (không clip, không giọng đọc) -> tự chọn kiểu "Ảnh → video thiết kế" nếu nhân viên chưa tự chọn kiểu
  const [touchedTpl, setTouchedTpl] = useState(false);
  const allImages = files.length > 0 && files.every((f) => f.mime.startsWith("image/"));
  const imgTpl = d.templates.find((t) => /^ảnh/i.test(t.name.trim()));
  const effTpl = !touchedTpl && allImages && imgTpl ? imgTpl.id : templateId;
  const tpl = d.templates.find((t) => t.id === effTpl);
  const logBox = useRef<HTMLDivElement | null>(null);
  // đang dựng: nhật ký các AI luôn cuộn tới dòng mới nhất
  useEffect(() => {
    const el = logBox.current;
    if (processing && el) el.scrollTop = el.scrollHeight;
  }, [processing, lines.length]);

  const chip = (on: boolean) => `rounded-full border px-2.5 py-1 text-[11.5px] font-semibold transition ${on ? "border-[#4f8cff] bg-[#16213a] text-white" : "border-[#2d3344] text-[#9aa3b5] hover:border-[#3d4560] hover:text-[#e7eaf0]"}`;
  const field = "w-full rounded-[10px] border border-[#2d3344] bg-[#171b24] px-3 text-[13.5px] text-[#e7eaf0] outline-none placeholder:text-[#5f687b] focus:border-[#4f8cff]";
  const lab = "text-[10.5px] font-bold uppercase tracking-[0.06em] text-[#7f889b]";
  const addLine = (t: string) => setBrief((b) => (b.includes(t) ? b : `${b.trim()}${b.trim() ? "\n" : ""}${t}`));
  // cả bộ ảnh: luôn dựng kiểu ghép cảnh (không có lời để "làm sạch")
  const build = () => onBuild({ brief: brief.trim(), templateId: effTpl, targetSec, language, cta: cta.trim(), mode: allImages ? "talking_head" : mode, aspect });

  return (
    <>
      <div className="grid xl:h-[calc(100dvh_-_150px)] xl:max-h-[760px] xl:min-h-[560px] xl:grid-cols-[52px_230px_minmax(0,1fr)_340px] 2xl:max-h-[900px] 2xl:grid-cols-[52px_280px_minmax(0,1fr)_400px]">
        {/* thanh dọc */}
        <nav className="hidden flex-col items-center gap-1 border-r border-[#232836] bg-[#0e1117] py-2 xl:flex">
          {(
            [
              ["chat", "AI Chat", "M4 5h16v11H8l-4 4z"],
              ["brain", "Bộ não", "M9 4a3 3 0 00-3 3v1a3 3 0 00-2 5 3 3 0 002 5 3 3 0 006 0V7a3 3 0 00-3-3zM15 4a3 3 0 013 3v1a3 3 0 012 5 3 3 0 01-2 5 3 3 0 01-6 0"],
            ] as const
          ).map(([k, label, path]) => (
            <button key={k} type="button" onClick={() => setTab(k)} className={`grid h-[46px] w-10 place-items-center gap-0.5 rounded-[9px] pt-1 text-[9.5px] leading-none ${tab === k ? "bg-[#1b2030] text-[#8db4ff]" : "text-[#646d80] hover:bg-[#1b2030] hover:text-[#e7eaf0]"}`}>
              <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d={path} />
              </svg>
              {label}
            </button>
          ))}
        </nav>

        {/* FOOTAGE */}
        <aside id="av-footage" className={`${DK.panel} ${files.length ? "order-3" : "order-1"} flex min-w-0 flex-col border-t xl:order-none xl:border-r xl:border-t-0`}>
          <div className={DK.head}>
            <b className={DK.h}>Footage</b>
            <span className={DK.sub}>{files.length ? `${files.length} file · ${fmtClock(files.reduce((n, f) => n + (f.mime.startsWith("image/") ? 0 : f.durationMs), 0))}` : "chưa có file"}</span>
          </div>
          <div className="grid min-h-0 min-w-0 flex-1 content-start gap-2.5 overflow-y-auto overflow-x-hidden px-2.5 pb-3 [&>*]:min-w-0">
            {files.length ? (
              <div className="grid grid-cols-3 gap-1.5">
                {files.map((f, i) => {
                  const a = f.analysis;
                  const best = a ? Math.max(...a.shots.map((x) => x.score), 1) : 0;
                  return (
                    <div
                      key={f.id}
                      className={`relative ${dragId === f.id ? "opacity-40" : ""}`}
                      draggable={draft}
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
                        e.stopPropagation();
                        setDragId(null);
                        if (id !== f.id) moveFootage(id, i);
                      }}
                    >
                      {files.length > 1 ? <span className="absolute left-0.5 top-0.5 z-10 grid h-5 min-w-5 place-items-center rounded-full bg-[#4f8cff] px-1 text-[10.5px] font-bold text-white shadow">{i + 1}</span> : null}
                      {draft && files.length > 1 ? (
                        <span className="absolute right-0.5 top-6 z-10 flex gap-0.5">
                          <button type="button" disabled={i === 0} onClick={() => moveFootage(f.id, i - 1)} title="Đưa lên trước" className="grid h-5 w-5 place-items-center rounded bg-black/70 text-[10px] font-bold text-white disabled:opacity-30">
                            ◀
                          </button>
                          <button type="button" disabled={i === files.length - 1} onClick={() => moveFootage(f.id, i + 1)} title="Đưa ra sau" className="grid h-5 w-5 place-items-center rounded bg-black/70 text-[10px] font-bold text-white disabled:opacity-30">
                            ▶
                          </button>
                        </span>
                      ) : null}
                      <button type="button" onClick={() => setCur(i)} title={a ? `${a.summary}\n${a.tags.join(", ")}` : f.fileName} className={`relative block aspect-[3/4] w-full overflow-hidden rounded-md bg-[#171b24] outline outline-2 transition ${i === cur % files.length ? "outline-[#4f8cff]" : "outline-transparent"}`}>
                        {f.url && f.mime.startsWith("image/") ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={f.url} alt={f.fileName} className="h-full w-full object-cover" />
                        ) : f.url && f.width > 0 ? (
                          <video src={`${f.url}#t=0.5`} muted playsInline preload="metadata" className="h-full w-full object-cover" />
                        ) : (
                          <span className="grid h-full place-items-center text-[18px]">🎙</span>
                        )}
                        <span className="absolute bottom-0.5 left-0.5 rounded bg-black/65 px-1 text-[8.5px] font-bold text-white">{f.mime.startsWith("image/") ? "ẢNH" : f.width === 0 ? "GIỌNG" : fmtClock(f.durationMs)}</span>
                        {f.fileName.startsWith(STOCK_PREFIX) ? <span className="absolute bottom-0.5 right-0.5 rounded bg-[#f59e0b] px-1 text-[8.5px] font-bold text-black" title="Cảnh kho miễn phí — không phải sản phẩm của tiệm">KHO</span> : null}
                        {a ? <span className="absolute inset-x-0 top-0 truncate bg-gradient-to-b from-black/75 to-transparent px-1 pb-2 pt-0.5 text-left text-[8.5px] font-bold text-white">{SHOT_KINDS_VI[a.kind]} · {"⭐".repeat(Math.min(5, best))}</span> : null}
                        {vision.busyId === f.id ? <span className="absolute inset-0 grid place-items-center bg-black/55 text-[9.5px] font-bold text-[#a3e635]">👁 AI đang xem…</span> : null}
                        {f.sttStatus === "done" ? <span className="absolute bottom-1 right-1 h-2 w-2 rounded-full bg-[#2fd07f]" title="AI đã nghe xong" /> : null}
                      </button>
                      {p.pmProjectId && a ? (
                        <button type="button" onClick={() => void toggleKeep(f.id, !f.keep)} title={f.keep ? "Đang lưu trong kho của khách — bấm để bỏ" : "Lưu vào kho của khách (dùng lại cho video sau)"} className={`absolute -right-1 -top-1 grid h-5 w-5 place-items-center rounded-full text-[11px] shadow ${f.keep ? "bg-[#ffc83a] text-[#2b1d00]" : "bg-[#1d2230] text-[#9aa3b5]"}`}>
                          {f.keep ? "★" : "☆"}
                        </button>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ) : null}
            {draft ? <AvUploader projectId={p.id} footage={d.footage} maxMb={d.settings.maxFootageMb} editable onChanged={onReload} /> : null}
            {draft ? <AvVoiceBox projectId={p.id} onCreated={onReload} /> : null}
            {draft && p.pmProjectId ? <ClientLibrary projectId={p.id} clientName={p.clientName} version={files.length} onAdded={onReload} /> : null}
            {draft ? <StockBox projectId={p.id} audios={files.filter((f) => f.mime.startsWith("audio/") && f.status === "ready").map((f) => ({ id: f.id, name: f.fileName, durationMs: f.durationMs }))} images={files.filter((f) => f.mime.startsWith("image/")).map((f) => ({ id: f.id, url: f.url, name: f.fileName, kind: f.analysis?.kind ?? null, summary: f.analysis?.summary ?? "" }))} freeMotion={d.perms.freeMotion} paidMedia={d.perms.paidMedia} onAdded={onReload} /> : null}
            {draft && files.length > 1 ? <p className="text-[11.5px] leading-4 text-[#8db4ff]">↕ Kéo thả (hoặc bấm ◀ ▶) để sắp THỨ TỰ footage — AI dựng theo đúng thứ tự 1 → {files.length}.</p> : null}
            {vision.error ? <p className="text-[11.5px] leading-4 text-[#fbbf24]">👁 {vision.error}</p> : files.some((f) => f.analysis) ? <p className="text-[11.5px] leading-4 text-[#8a93a6]">👁 AI đã xem hình: nhãn loại cảnh + ⭐ độ đẹp. {p.pmProjectId ? "☆ = lưu vào kho của khách." : ""}</p> : null}
          </div>
        </aside>

        {/* KHUNG XEM */}
        <section className="order-1 flex min-h-0 min-w-0 flex-col bg-[radial-gradient(ellipse_at_50%_30%,#141824,#0b0d12_70%)] xl:order-none">
          <div className="flex items-center gap-2 px-4 py-2 text-[12px] text-[#9aa3b5]">
            {processing ? (
              <>
                <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[#ff4d4f]" />
                <b className="text-[#e7eaf0]">AI đang dựng trực tiếp</b>
                <span className="rounded-full bg-[#16213a] px-2 font-semibold leading-5 text-[#8db4ff]">{planning ? "Đạo diễn đang lập kịch bản" : "Đang xem & nghe footage"}</span>
              </>
            ) : (
              <b className="text-[#e7eaf0]">Xem footage</b>
            )}
            <VideoClock videoRef={videoRef} />
          </div>
          <div className={`flex min-h-[420px] flex-1 flex-col items-center justify-center gap-4 px-4 pb-4 ${aspect === "9:16" ? "lg:flex-row lg:items-stretch" : "2xl:flex-row 2xl:items-stretch"}`}>
            {/* khung xem đổi ngay theo khung hình đã chọn (dọc / ngang / vuông) */}
            <div className={`flex shrink-0 justify-center ${aspect === "9:16" ? "h-[460px] lg:h-auto" : aspect === "1:1" ? "w-full max-w-[min(440px,92vw)]" : "w-full max-w-[min(720px,100%)]"}`}>
              <LiveMonitor file={file} scanning={processing} agent={agent} videoRef={videoRef} imgRef={imgRef} aspect={aspect} />
            </div>
            <div className="grid w-full max-w-[300px] content-start gap-2.5 lg:w-[230px]">
              <Scopes getSource={getSource} />
              <div className="grid gap-1.5 rounded-lg border border-white/10 bg-[#0d1117] p-2.5 text-[12px]">
                <b className="text-[10.5px] font-semibold uppercase tracking-wide text-white/50">Tiến độ AI</b>
                {d.steps.map((s) => (
                  <div key={s.key} className="flex items-center gap-2">
                    <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[10px] font-bold ${s.state === "done" ? "bg-[#10291c] text-[#4ade80]" : s.state === "run" ? "animate-pulse bg-[#4f8cff] text-white" : s.state === "error" ? "bg-[#2d1517] text-[#ff8a8a]" : "bg-[#1d2230] text-[#646d80]"}`}>{s.state === "done" ? "✓" : s.state === "error" ? "!" : "•"}</span>
                    <span className={s.state === "wait" ? "text-[#646d80]" : "text-[#cfd5e1]"}>{s.label}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* AI CHAT / BỘ NÃO */}
        <aside className={`${DK.panel} order-2 grid h-[min(720px,85dvh)] min-w-0 grid-rows-[auto_minmax(0,1fr)] border-t xl:order-none xl:h-auto xl:border-l xl:border-t-0`}>
          <div className="flex border-b border-[#232836] px-1.5">
            {(
              [
                ["chat", "✦ AI Chat"],
                ["brain", "Bộ não · video mẫu"],
              ] as const
            ).map(([k, label]) => (
              <button key={k} type="button" onClick={() => setTab(k)} className={`border-b-2 px-2.5 pb-2.5 pt-3 text-[12.5px] font-semibold ${tab === k ? "border-[#4f8cff] text-[#e7eaf0]" : "border-transparent text-[#646d80] hover:text-[#cfd5e1]"}`}>
                {label}
              </button>
            ))}
          </div>

          {tab === "brain" ? (
            <div className="min-h-0 overflow-y-auto [&>div]:p-3">
              <BrainPanel projectId={p.id} beforeBuild={draft} />
            </div>
          ) : (
            <div className="grid min-h-0 grid-rows-[minmax(0,1fr)_auto]">
              {/* tin nhắn + chọn kiểu (cuộn chung) */}
              <div ref={logBox} className="flex min-h-0 flex-col gap-2 overflow-y-auto p-3">
                <div className="max-w-[92%] self-start rounded-xl rounded-bl-sm border border-[#232836] bg-[#171b24] px-3 py-2 text-[12.5px] leading-[19px] text-[#cfd5e1]">
                  {allImages ? `Đã có ${files.length} ảnh — em sẽ dựng thành video quảng cáo: tiêu đề chữ động, mỗi ảnh 1 dòng chữ, ảnh chuyển động + chuyển cảnh, nhạc, hiệu ứng âm thanh và màn kêu gọi. Nhắn thêm ý (ưu đãi, tên món / dịch vụ, giá…) rồi bấm “✨ Dựng video”.` : files.length ? "Footage đã sẵn sàng. Nhắn cho em muốn video thế nào (hoặc bấm các gợi ý), chọn kiểu video rồi bấm “✨ Dựng video” — anh/chị sẽ thấy các AI làm việc ngay tại đây." : "Chào anh/chị! Thả clip hoặc ảnh vào cột Footage bên trái, nhắn cho em muốn video thế nào, rồi bấm “✨ Dựng video”."}
                </div>
                {processing || p.brief ? (
                  <div className="max-w-[88%] self-end whitespace-pre-wrap rounded-xl rounded-br-sm bg-[#1f3a6e] px-3 py-2 text-[12.5px] leading-[19px] text-white">{p.brief || "(Để AI tự quyết)"}{tpl ? `\n— ${tpl.name} · ${p.targetSec}s · ${p.language === "en" ? "English" : "Tiếng Việt"}` : ""}</div>
                ) : null}
                {processing ? (
                  <div className="grid gap-0.5 self-stretch rounded-xl border border-[#232836] bg-[#0d1117] p-2 font-mono text-[11px] leading-[17px]">
                    {lines.slice(-18).map((l) => (
                      <div key={l.id} className="truncate">
                        <span className="text-[#4b5366]">{l.at}</span> <b style={{ color: AG[l.agent][1] }}>{AG[l.agent][0]}</b> <span className="text-[#cfd5e1]">{l.text}</span>
                      </div>
                    ))}
                    {!lines.length ? <span className="text-[#646d80]">Các AI đang vào việc…</span> : null}
                  </div>
                ) : null}
                {p.status === "failed" && p.error ? (
                  <div className="rounded-xl border border-[#5c2326] bg-[#2d1517] px-3 py-2 text-[12.5px] text-[#ff8a8a]" title={p.error}>
                    <b>Lần dựng trước lỗi:</b> {friendlyAvError(p.error).text}
                    <span className="block text-[#ffc2c2]">👉 {friendlyAvError(p.error).next}</span>
                  </div>
                ) : null}
                {draft ? (
                  <div className="mt-1 grid gap-3 rounded-xl border border-[#232836] bg-[#0e1117] p-3">
                    <div className="grid gap-1.5">
                      <span className={lab}>1 · Loại video</span>
                      <div className="flex flex-wrap gap-1.5">
                        {d.templates.map((t) => (
                          <button key={t.id} type="button" title={t.hint} onClick={() => { setTouchedTpl(true); setTemplateId(t.id); }} className={chip(effTpl === t.id)}>
                            {t.name}
                          </button>
                        ))}
                      </div>
                      {tpl?.hint ? <span className="text-[11px] leading-4 text-[#7f889b]">{tpl.hint}</span> : null}
                    </div>
                    <div className="grid gap-1.5">
                      <span className={lab}>Khung hình</span>
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            ["9:16", "▯ Dọc 9:16", "TikTok · Reels · Shorts"],
                            ["16:9", "▭ Ngang 16:9", "YouTube · web · TV"],
                            ["1:1", "□ Vuông 1:1", "Facebook · Instagram"],
                          ] as const
                        ).map(([k, label, hint]) => (
                          <button key={k} type="button" onClick={() => pickAspect(k)} className={`grid rounded-lg border px-1.5 py-1.5 text-center leading-4 ${aspect === k ? "border-[#4f8cff] bg-[#16213a] text-white" : "border-[#2d3344] text-[#9aa3b5]"}`}>
                            <b className="text-[12px]">{label}</b>
                            <span className="text-[10px] opacity-70">{hint}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                    {!allImages ? (
                      <div className="grid gap-1.5">
                        <span className={lab}>2 · Cách cắt</span>
                        <div className="grid grid-cols-3 gap-1">
                          {(
                            [
                              ["talking_head", "✂ Rút gọn", "AI chọn ý hay nhất cho vừa độ dài"],
                              ["clean_normal", "🧹 Sạch · vừa", "Giữ đủ nội dung, bỏ lặng / ậm ừ — nhịp tự nhiên"],
                              ["clean_tight", "🧹 Sạch · gắt", "Giữ đủ nội dung, cắt mọi chỗ ngừng — nhịp vlog"],
                            ] as const
                          ).map(([k, label, hint]) => (
                            <button key={k} type="button" onClick={() => setMode(k)} title={hint} className={`rounded-lg border px-1.5 py-1.5 text-center text-[11.5px] font-semibold leading-4 ${mode === k ? "border-[#4f8cff] bg-[#16213a] text-white" : "border-[#2d3344] text-[#9aa3b5]"}`}>
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : null}
                    <div className="grid gap-1.5">
                      <span className={lab}>{allImages ? "2" : "3"} · Độ dài</span>
                      {clean ? (
                        <span className="text-[11.5px] leading-4 text-[#8a93a6]">Theo clip gốc (tối đa 15 phút) — chỉ bỏ khoảng lặng, “ờ à”, câu nói hỏng.</span>
                      ) : (
                        <div className="flex flex-wrap items-center gap-1">
                          {LENGTHS.map((n) => (
                            <button key={n} type="button" onClick={() => setTargetSec(n)} className={chip(targetSec === n)}>
                              {lenLabel(n)}
                            </button>
                          ))}
                          <label className={`flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11.5px] font-semibold ${LENGTHS.includes(targetSec) ? "border-[#2d3344] text-[#9aa3b5]" : "border-[#4f8cff] bg-[#16213a] text-white"}`}>
                            Khác
                            <input type="number" min={10} max={900} value={targetSec} onChange={(e) => setTargetSec(Math.min(900, Math.max(10, Math.round(Number(e.target.value) || 30))))} className="w-12 bg-transparent text-right outline-none [appearance:textfield]" aria-label="Độ dài khác (giây)" />
                            giây
                          </label>
                        </div>
                      )}
                    </div>
                    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2">
                      <span className={lab}>Chữ</span>
                      <div className="flex gap-1">
                        <button type="button" onClick={() => setLanguage("en")} className={chip(language === "en")}>
                          🇺🇸 English
                        </button>
                        <button type="button" onClick={() => setLanguage("vi")} className={chip(language === "vi")}>
                          🇻🇳 Tiếng Việt
                        </button>
                      </div>
                      <span className={lab}>CTA</span>
                      <input value={cta} maxLength={120} onChange={(e) => setCta(e.target.value)} className={`${field} h-8 !text-[12.5px]`} placeholder={language === "en" ? "Book now — 10% off" : "Đặt lịch hôm nay — giảm 10%"} />
                    </div>
                    <div className="grid gap-1.5">
                      <span className={lab}>Yêu cầu thêm (không bắt buộc)</span>
                      <div className="flex flex-wrap gap-1">
                        {QUICK.map((q) => (
                          <button key={q} type="button" onClick={() => addLine(q)} className={chip(brief.includes(q))}>
                            ＋ {q}
                          </button>
                        ))}
                        <button type="button" onClick={() => setBrief((b) => (b.includes("Cảnh 1:") ? b : `${b.trim()}${b.trim() ? "\n" : ""}${STORY}`))} className={chip(brief.includes("Cảnh 1:"))}>
                          ✎ Chữ từng cảnh
                        </button>
                      </div>
                      <textarea value={brief} maxLength={3000} rows={3} onChange={(e) => setBrief(e.target.value)} className={`${field} resize-y py-2 leading-[19px]`} placeholder="Nhắn cho AI như nhắn cho thợ dựng… vd: mở đầu bằng bộ nail cô dâu, nhấn mạnh “bền 3 tuần”, nhạc vui." />
                    </div>
                  </div>
                ) : null}
              </div>

              {/* nút Dựng: luôn nhìn thấy */}
              {draft ? (
                <div className="grid gap-1 border-t border-[#232836] bg-[#12151c] p-3">
                  <button type="button" disabled={busy || !files.length || uploading} onClick={build} className={`${DK.pri} !h-11 !rounded-xl !text-[14.5px]`}>
                    {busy ? "Đang gửi…" : `✨ ${p.status === "failed" ? "Dựng lại" : "Dựng video"}`}
                  </button>
                  {!files.length || uploading ? <p className="text-center text-[11.5px] text-[#8a93a6]">{uploading ? "Có file đang tải dở — đợi tải xong; nếu file đó đã dừng thì chọn lại file để tải tiếp hoặc bấm ✕ để xoá." : (
                        <button type="button" onClick={() => document.getElementById("av-footage")?.scrollIntoView({ behavior: "smooth", block: "start" })} className="underline">
                          Thêm ít nhất 1 clip hoặc ảnh ở khung Footage
                        </button>
                      )}</p> : null}
                </div>
              ) : (
                <p className="border-t border-[#232836] p-3 text-[12px] leading-[18px] text-[#8a93a6]">Rời trang được — kịch bản xong, các AI sẽ đặt từng clip / chữ / màu / nhạc lên timeline ngay tại đây và anh/chị chat sửa tiếp.</p>
              )}
            </div>
          )}
        </aside>
      </div>

      {/* TIMELINE (chờ kịch bản) */}
      <div className="border-t border-[#232836] p-2">
        <div className="relative overflow-hidden rounded-lg border border-white/10 bg-[#0d1117]">
          <div className="flex h-6 border-b border-white/10 pl-[110px] font-mono text-[10px] text-white/40">
            {Array.from({ length: 16 }, (_, i) => (
              <span key={i} className="flex-1 border-l border-white/10 pl-1 leading-6">
                0:{String(i * 2).padStart(2, "0")}
              </span>
            ))}
          </div>
          {[
            ["V1", "Video chính"],
            ["T", "Chữ nổi bật"],
            ["C", "Phụ đề"],
            ["M", "Nhạc nền"],
            ["S", "SFX"],
          ].map(([k, n]) => (
            <div key={k} className="flex h-[26px] items-center border-b border-white/5 text-[11px]">
              <span className="flex w-[110px] items-center gap-1.5 border-r border-white/10 px-2 text-white/60">
                <b className="rounded bg-white/10 px-1 font-mono text-[10px]">{k}</b>
                {n}
              </span>
              {processing ? <span className="ml-2 h-[14px] flex-1 animate-pulse rounded bg-white/[0.04]" /> : null}
            </div>
          ))}
          {processing && file && file.durationMs > 0 ? <Playhead videoRef={videoRef} durationMs={file.durationMs} /> : null}
          <p className="border-t border-white/10 px-3 py-1.5 text-[11.5px] text-white/45">{processing ? "Kịch bản xong là các AI bắt đầu đặt từng phần lên đây." : "Timeline sẽ được các AI lấp đầy sau khi bấm “Dựng video”."}</p>
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- đồng hồ + vạch chạy: tự đọc thời gian video (không bắt cả trang vẽ lại)
function useVideoTime(videoRef: RefObject<HTMLVideoElement | null>, cb: (sec: number) => void) {
  useEffect(() => {
    let last = -1;
    const t = window.setInterval(() => {
      const sec = videoRef.current?.currentTime ?? 0;
      if (Math.abs(sec - last) >= 0.1) {
        last = sec;
        cb(sec);
      }
    }, 200);
    return () => window.clearInterval(t);
  }, [videoRef, cb]);
}
function VideoClock({ videoRef }: { videoRef: RefObject<HTMLVideoElement | null> }) {
  const el = useRef<HTMLSpanElement | null>(null);
  const set = useCallback((sec: number) => {
    if (el.current) el.current.textContent = fmtClock(sec * 1000);
  }, []);
  useVideoTime(videoRef, set);
  return (
    <span ref={el} className="ml-auto font-mono tabular-nums">
      0:00
    </span>
  );
}
function Playhead({ videoRef, durationMs }: { videoRef: RefObject<HTMLVideoElement | null>; durationMs: number }) {
  const el = useRef<HTMLSpanElement | null>(null);
  const set = useCallback(
    (sec: number) => {
      if (el.current) el.current.style.left = `calc(110px + (100% - 110px) * ${Math.min(1, (sec * 1000) / Math.max(1, durationMs))})`;
    },
    [durationMs],
  );
  useVideoTime(videoRef, set);
  return <span ref={el} className="pointer-events-none absolute bottom-0 top-0 w-px bg-[#a3e635]" style={{ left: "110px" }} />;
}

// ---------------------------------------------------------------- KHO CỦA KHÁCH (footage đẹp từ các video trước)
type LibItem = { id: string; fileName: string; mime: string; durationMs: number; width: number; projectTitle: string; url: string | null; kind: string | null; summary: string; tags: string[]; score: number };

function ClientLibrary({ projectId, clientName, version, onAdded }: { projectId: string; clientName: string; version: number; onAdded: () => void }) {
  const [items, setItems] = useState<LibItem[] | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  useEffect(() => {
    if (!open) return;
    let off = false;
    void avFetch(`/api/ai-video/projects/${projectId}/library`)
      .then((r) => r.json())
      .then((j: { items?: LibItem[] }) => {
        if (!off) setItems(j.items ?? []);
      })
      .catch(() => {
        if (!off) setItems([]);
      });
    return () => {
      off = true;
    };
  }, [open, projectId, version]);
  const add = async (id: string) => {
    setBusy(id);
    const r = await avFetch(`/api/ai-video/projects/${projectId}/library`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ footageId: id }) });
    const j = (await r.json().catch(() => ({}))) as { error?: string };
    setBusy("");
    setMsg(r.ok ? "Đã thêm vào video." : j.error || "Không thêm được.");
    if (r.ok) onAdded();
  };
  return (
    <div className="rounded-xl border border-[#232836] bg-[#0e1117]">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-2 px-2.5 py-2 text-left text-[12px] font-semibold text-[#cfd5e1]">
        📦 Kho của {clientName || "khách"}
        <span className="ml-auto shrink-0 whitespace-nowrap text-[11px] text-[#8db4ff]">{open ? "Thu gọn ▴" : "Mở ▾"}</span>
      </button>
      {open ? (
        <div className="grid gap-1.5 border-t border-[#232836] p-2">
          {items === null ? <span className="text-[11.5px] text-[#8a93a6]">Đang tải…</span> : null}
          {items && !items.length ? <span className="text-[11.5px] leading-4 text-[#8a93a6]">Kho trống. Footage / ảnh đẹp (AI chấm cao) sẽ tự lưu vào kho sau khi AI xem; bấm ☆ trên hình để lưu tay.</span> : null}
          <div className="grid grid-cols-3 gap-1.5">
            {(items ?? []).map((it) => (
              <button key={it.id} type="button" disabled={Boolean(busy)} onClick={() => void add(it.id)} title={`${it.summary}\n${it.tags.join(", ")}\nTừ video: ${it.projectTitle}`} className="relative aspect-[3/4] overflow-hidden rounded-md bg-[#171b24] disabled:opacity-50">
                {it.url && it.mime.startsWith("image/") ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={it.url} alt={it.fileName} className="h-full w-full object-cover" />
                ) : it.url ? (
                  <video src={`${it.url}#t=0.5`} muted playsInline preload="metadata" className="h-full w-full object-cover" />
                ) : null}
                <span className="absolute inset-x-0 bottom-0 bg-black/70 px-1 text-[9px] font-bold text-white">{busy === it.id ? "Đang thêm…" : "＋ Dùng"}</span>
              </button>
            ))}
          </div>
          {msg ? <span className="text-[11px] text-[#8a93a6]">{msg}</span> : null}
        </div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- HÌNH MINH HOẠ BÊN NGOÀI: stock miễn phí (Pexels) + ảnh AI tạo
type StockItem = { type: "photo" | "video"; id: number; thumb: string; author: string; durationMs: number };

/** Gợi ý chuyển động theo loại ảnh AI đã xem (miễn phí, không gọi AI). */
const MOTION_BY_KIND: Record<string, string[]> = {
  product: ["bàn tay xoay nhẹ cổ tay, các ngón khẽ xoè ra rồi khép lại để khoe móng; ánh sáng lấp lánh chạy trên mặt sơn bóng và đá đính; máy quay chậm vòng cung quanh tay", "máy quay từ từ tiến sát móng, nền mờ dần, ánh sáng lướt qua mặt sơn bóng, đá đính lấp lánh", "máy quay xoay chậm quanh sản phẩm, ánh sáng lấp lánh lướt qua bề mặt"],
  space: ["máy quay lướt chậm qua không gian từ trái sang phải, ánh đèn ấm áp", "máy quay từ từ tiến vào phòng, rèm và cây lá khẽ lay động"],
  food: ["hơi nóng bốc lên nhẹ, máy quay chậm tiến lại gần món ăn", "nước sốt rưới chậm lên món, máy quay xoay nhẹ"],
  people: ["người trong ảnh khẽ mỉm cười và chuyển động tự nhiên, máy quay đứng yên", "máy quay chậm tiến vào, tóc và áo khẽ bay"],
  process: ["bàn tay thợ chuyển động tự nhiên đang làm dịch vụ, máy quay cận cảnh đứng yên"],
  before_after: ["máy quay chậm lướt ngang từ trái sang phải, ánh sáng sáng dần"],
  text: ["máy quay chậm tiến vào, ánh sáng lấp lánh nhẹ trên bề mặt"],
  other: ["máy quay chậm tiến vào, ánh sáng lung linh nhẹ"],
  talking: ["máy quay chậm tiến vào, ánh sáng lung linh nhẹ"],
};

type StockImage = { id: string; url: string | null; name: string; kind: string | null; summary: string };

/** Lưới chọn 1 ảnh trong footage. */
function ImagePicker({ images, picks, onToggle, onAll }: { images: StockImage[]; picks: string[]; onToggle: (im: StockImage) => void; onAll: (all: boolean) => void }) {
  if (!images.length) return <span className="text-[11.5px] text-[#8a93a6]">Thả ít nhất 1 ảnh vào footage trước, rồi chọn ảnh ở đây.</span>;
  const all = picks.length === images.length;
  return (
    <div className="grid gap-1">
      <div className="flex items-center text-[10.5px] text-[#7f889b]">
        <span>Bấm chọn 1 hoặc nhiều ảnh{picks.length ? ` · đã chọn ${picks.length}` : ""}</span>
        <button type="button" onClick={() => onAll(!all)} className="ml-auto font-semibold text-[#8db4ff]">
          {all ? "Bỏ chọn" : "Chọn tất cả"}
        </button>
      </div>
      <div className="grid grid-cols-4 gap-1">
        {images.map((im) => {
          const n = picks.indexOf(im.id);
          return (
            <button key={im.id} type="button" title={im.summary || im.name} onClick={() => onToggle(im)} className={`relative aspect-[3/4] overflow-hidden rounded-md outline outline-2 ${n >= 0 ? "outline-[#4f8cff]" : "outline-transparent"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {im.url ? <img src={im.url} alt={im.name} crossOrigin="anonymous" className="h-full w-full object-cover" /> : null}
              {n >= 0 ? <span className="absolute right-0.5 top-0.5 grid h-4 w-4 place-items-center rounded-full bg-[#4f8cff] text-[9.5px] font-bold text-white">{n + 1}</span> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Thêm 1 clip đã dựng trên máy vào footage (xin mã tải -> tải -> báo xong). */
async function uploadClip(projectId: string, blob: Blob, fileName: string, durationMs: number) {
  let footageId = "";
  await uploadFile({
    file: blob,
    getTicket: async () => {
      const r = await api<{ footageId: string; ticket: UploadTicketDto }>(`/api/ai-video/projects/${projectId}/upload`, { method: "POST", body: { kind: "footage", fileName, size: blob.size } });
      if (!r.ok) throw new Error(r.error);
      footageId = r.data.footageId;
      return r.data.ticket;
    },
  });
  const done = await api(`/api/ai-video/projects/${projectId}/upload`, { method: "PUT", body: { kind: "footage", footageId, durationMs, width: 1080, height: 1920 } });
  if (!done.ok) throw new Error(done.error);
}

/**
 * ẢNH → CHUYỂN ĐỘNG MIỄN PHÍ: chọn ảnh, kiểu máy quay, hiệu ứng ánh sáng, độ dài -> xem thử chạy ngay -> tạo clip MP4
 * (vẽ trên máy, không gọi AI) rồi tải lên footage như clip bình thường.
 */
function MotionFree({ projectId, images, onAdded }: { projectId: string; images: StockImage[]; onAdded: () => void }) {
  const [picks, setPicks] = useState<string[]>([]);
  // nhiều ảnh: mỗi ảnh tự chọn kiểu máy quay + ánh sáng hợp với loại ảnh (hoặc dùng chung 1 kiểu)
  const [auto, setAuto] = useState(true);
  const [view, setView] = useState(0);
  const [preset, setPreset] = useState<MotionPreset>("push");
  const [fx, setFx] = useState<MotionFx[]>(["bokeh"]);
  const [secs, setSecs] = useState(5);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const loaded = useRef<({ id: string } & MotionSrc) | null>(null);
  const chosen = picks.map((id) => images.find((x) => x.id === id)).filter((x): x is StockImage => Boolean(x?.url));
  const im = chosen.length ? chosen[view % chosen.length] : null;
  const imId = im?.id ?? "";
  const imUrl = im?.url ?? "";
  const multi = chosen.length > 1;
  const styleOf = (x: StockImage): { preset: MotionPreset; fx: MotionFx[] } => (multi && auto ? (MOTION_BY_KIND_FREE[x.kind ?? "other"] ?? MOTION_BY_KIND_FREE.other) : { preset, fx });
  const cur = im ? styleOf(im) : { preset, fx };
  // xem thử nhiều ảnh: tự chuyển sang ảnh kế sau mỗi lượt
  useEffect(() => {
    if (chosen.length < 2) return;
    const t = window.setInterval(() => setView((v) => v + 1), secs * 1000);
    return () => window.clearInterval(t);
  }, [chosen.length, secs]);

  // xem thử: vẽ lặp liên tục trên khung nhỏ (cùng bộ vẽ với file xuất ra)
  useEffect(() => {
    if (!imId || !imUrl) return;
    let raf = 0;
    let dead = false;
    const t0 = performance.now();
    const run = async () => {
      if (loaded.current?.id !== imId) {
        try {
          const r = await loadMotionImage(imUrl);
          loaded.current = { id: imId, ...r };
        } catch {
          setMsg("Không đọc được ảnh này để xem thử.");
          return;
        }
      }
      const tick = (now: number) => {
        if (dead) return;
        const c = canvas.current?.getContext("2d");
        const L = loaded.current;
        if (c && L) drawMotionFrame(c, L, { preset: cur.preset, fx: cur.fx, secs, seed: motionSeed(imId) }, (((now - t0) / 1000) % secs) / secs, 270 / 1080);
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    };
    void run();
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
    };
  }, [imId, imUrl, cur.preset, cur.fx, secs]);

  const make = async () => {
    if (!chosen.length) return;
    setBusy(true);
    let ok = 0;
    try {
      for (const [i, x] of chosen.entries()) {
        const st = styleOf(x);
        const tag = chosen.length > 1 ? `Ảnh ${i + 1}/${chosen.length}: ` : "";
        const blob = await renderMotionClip({ url: x.url as string, preset: st.preset, fx: st.fx, secs, seed: motionSeed(x.id), onProgress: (r) => setMsg(`${tag}đang dựng trên máy… ${Math.round(r * 100)}%`) });
        setMsg(`${tag}đang tải clip lên…`);
        await uploadClip(projectId, blob, `chuyen-dong-${st.preset}-${x.id.slice(0, 6)}-${Date.now().toString(36).slice(-4)}.mp4`, secs * 1000);
        ok += 1;
        onAdded();
      }
      setMsg(`Đã thêm ${ok} clip ${secs} giây vào footage — miễn phí.`);
    } catch (e) {
      setMsg(`${ok ? `Đã thêm ${ok} clip. ` : ""}${e instanceof Error ? e.message : "Không tạo được clip."}`);
    }
    setBusy(false);
  };

  const chip = (on: boolean) => `rounded-full border px-2 py-0.5 text-[10.5px] font-semibold ${on ? "border-[#3fb68b] bg-[#12291f] text-white" : "border-[#2d3344] text-[#9aa3b5]"}`;
  return (
    <>
      <ImagePicker
        images={images}
        picks={picks}
        onToggle={(x) => {
          setMsg("");
          if (picks.includes(x.id)) return setPicks(picks.filter((id) => id !== x.id));
          if (!picks.length) {
            // ảnh đầu tiên: tự chọn kiểu hợp với loại ảnh AI đã xem (đổi lại được)
            const g = MOTION_BY_KIND_FREE[x.kind ?? "other"] ?? MOTION_BY_KIND_FREE.other;
            setPreset(g.preset);
            setFx(g.fx);
          }
          setPicks([...picks, x.id]);
        }}
        onAll={(all) => setPicks(all ? images.filter((x) => x.url).map((x) => x.id) : [])}
      />
      {multi ? (
        <div className="flex gap-1">
          <button type="button" onClick={() => setAuto(true)} className={chip(auto)}>
            ✨ Mỗi ảnh tự chọn kiểu hợp
          </button>
          <button type="button" onClick={() => setAuto(false)} className={chip(!auto)}>
            Dùng chung 1 kiểu
          </button>
        </div>
      ) : null}
      {im ? (
        <div className="flex gap-2">
          <canvas ref={canvas} width={270} height={480} className="h-[200px] w-[112px] shrink-0 rounded-md bg-black" />
          <div className="grid content-start gap-1.5">
            {multi && auto ? <span className="text-[10.5px] leading-[14px] text-[#8a93a6]">Đang xem ảnh {(view % chosen.length) + 1}/{chosen.length}: {MOTION_PRESETS[cur.preset]}{cur.fx.length ? ` + ${cur.fx.map((k) => MOTION_FX[k]).join(", ")}` : ""}</span> : null}
            <span className="text-[10.5px] font-semibold uppercase text-[#646d80]">Máy quay</span>
            <div className="flex flex-wrap gap-1">
              {(Object.keys(MOTION_PRESETS) as MotionPreset[]).map((k) => (
                <button key={k} type="button" onClick={() => { setPreset(k); setAuto(false); }} className={chip(!(multi && auto) && preset === k)}>
                  {MOTION_PRESETS[k]}
                </button>
              ))}
            </div>
            <span className="text-[10.5px] font-semibold uppercase text-[#646d80]">Ánh sáng / hiệu ứng</span>
            <div className="flex flex-wrap gap-1">
              {(Object.keys(MOTION_FX) as MotionFx[]).map((k) => (
                <button key={k} type="button" onClick={() => { setFx((f) => (f.includes(k) ? f.filter((x) => x !== k) : [...f, k])); setAuto(false); }} className={chip(!(multi && auto) && fx.includes(k))}>
                  {MOTION_FX[k]}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1">
              <span className="text-[10.5px] font-semibold uppercase text-[#646d80]">Dài</span>
              {[3, 5, 8].map((n) => (
                <button key={n} type="button" onClick={() => setSecs(n)} className={chip(secs === n)}>
                  {n}s
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}
      <button type="button" disabled={busy || !chosen.length} onClick={() => void make()} className="h-8 rounded-lg bg-gradient-to-br from-[#1f9d6e] to-[#3fb68b] text-[12px] font-semibold text-white disabled:opacity-40">
        🎞 {chosen.length > 1 ? `Tạo ${chosen.length} clip chuyển động` : "Tạo clip chuyển động"} · Miễn phí
      </button>
      <span className="text-[10.5px] leading-[14px] text-[#646d80]">Máy quay ảo + ánh sáng vẽ ngay trên máy anh/chị (Chrome / Edge), không gọi AI, không tốn phí. Sản phẩm trong ảnh giữ nguyên 100%.</span>
      {msg ? <span className="text-[11px] leading-4 text-[#8a93a6]">{msg}</span> : null}
    </>
  );
}

/** rt524: tên file của cảnh kho miễn phí bắt đầu bằng chữ này (giống phía máy chủ, av.stock.ts). */
const STOCK_PREFIX = "Cảnh kho · ";

/** rt524: tự thêm cảnh kho khi footage ngắn hơn độ dài video — tiệm tắt / mở được (chủ tiệm). */
function StockAuto() {
  const [s, setS] = useState<{ enabled: boolean; available: boolean; canEdit: boolean } | null>(null);
  useEffect(() => {
    let off = false;
    void avFetch("/api/ai-video/stock-settings").then((r) => (r.ok ? r.json() : null)).then((j) => { if (!off && j) setS(j); }).catch(() => undefined);
    return () => { off = true; };
  }, []);
  if (!s) return null;
  if (!s.available) return <span className="text-[10.5px] leading-[14px] text-[#f0b54a]">Máy chủ chưa có khoá kho cảnh miễn phí (Pixabay) — báo Lumio để bật.</span>;
  const toggle = async () => {
    const r = await avFetch("/api/ai-video/stock-settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled: !s.enabled }) });
    if (r.ok) setS(await r.json());
  };
  return (
    <label className="flex items-start gap-1.5 text-[11px] leading-4 text-[#cfd5e1]">
      <input type="checkbox" checked={s.enabled} disabled={!s.canEdit} onChange={() => void toggle()} className="mt-0.5" />
      Tự thêm cảnh kho khi footage ngắn hơn độ dài video (lúc bấm Dựng). Cảnh kho có nhãn KHO, bỏ được.
    </label>
  );
}

function StockBox({ projectId, images, audios = [], freeMotion, paidMedia, onAdded }: { projectId: string; images: StockImage[]; audios?: Array<{ id: string; name: string; durationMs: number }>; freeMotion: boolean; paidMedia: boolean; onAdded: () => void }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"stock" | "motion" | "ai" | "video" | "avatar">("stock");
  const modes = (["stock", "motion", "ai", "video", "avatar"] as const).filter((m) => (m === "motion" ? freeMotion : m === "ai" || m === "video" || m === "avatar" ? paidMedia : true));
  // NHÂN VẬT AI NÓI: 1 ảnh chân dung + 1 file tiếng
  const [avImg, setAvImg] = useState<string[]>([]);
  const [avAudio, setAvAudio] = useState("");
  const [avConsent, setAvConsent] = useState(false);
  const [picks, setPicks] = useState<string[]>([]);
  const [motion, setMotion] = useState("máy quay chậm tiến vào, ánh sáng lung linh nhẹ");
  const [provider, setProvider] = useState<"google" | "runway">("google");
  const [q, setQ] = useState("");
  const [items, setItems] = useState<StockItem[]>([]);
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const call = async (method: "GET" | "POST", body?: unknown, query = "") => {
    const r = await avFetch(`/api/ai-video/projects/${projectId}/media${query}`, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
    const j = (await r.json().catch(() => ({}))) as { error?: string; items?: StockItem[] };
    if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
    return j;
  };
  const search = async () => {
    setBusy("search");
    setMsg("");
    try {
      setItems((await call("GET", undefined, `?q=${encodeURIComponent(q)}`)).items ?? []);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Không tìm được.");
    }
    setBusy("");
  };
  const add = async (it: StockItem) => {
    setBusy(`${it.type}${it.id}`);
    try {
      await call("POST", { action: "stock", type: it.type, id: it.id });
      setMsg("Đã thêm vào footage — AI sẽ tự xem hình.");
      onAdded();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Không thêm được.");
    }
    setBusy("");
  };
  const gen = async () => {
    setBusy("ai");
    setMsg("AI đang tạo ảnh (20–60 giây)…");
    try {
      await call("POST", { action: "ai", prompt });
      setMsg("Đã tạo ảnh và thêm vào footage.");
      onAdded();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Không tạo được ảnh.");
    }
    setBusy("");
  };
  // ẢNH -> VIDEO AI: làm lần lượt từng ảnh đã chọn (Google trả kết quả luôn; Runway hỏi tiến độ mỗi 6 giây)
  const animateOne = async (footageId: string, tag: string) => {
    const r = (await call("POST", { action: "aivideo", footageId, prompt: motion, provider })) as { taskId?: string; done?: boolean };
    if (r.done) return;
    if (!r.taskId) throw new Error("Không nhận được mã tác vụ.");
    for (let i = 0; i < 40; i++) {
      await new Promise((res) => setTimeout(res, 6000));
      const st = (await call("GET", undefined, `?task=${encodeURIComponent(r.taskId)}`)) as { status?: string; progress?: number; error?: string };
      if (st.status === "done") return;
      if (st.status === "failed") throw new Error(st.error || "AI không tạo được video.");
      setMsg(`${tag}AI đang tạo video… ${st.progress ? `${st.progress}%` : ""}`);
    }
    throw new Error("AI tạo video quá lâu — thử lại sau.");
  };
  const animate = async () => {
    if (!picks.length) return;
    if (picks.length > 1 && !window.confirm(`Tạo ${picks.length} video AI (khoảng $${(picks.length * 0.35).toFixed(2)}${provider === "runway" ? " — Runway tính theo credit" : ""})?`)) return;
    setBusy("video");
    let ok = 0;
    try {
      for (const [i, id] of picks.entries()) {
        const tag = picks.length > 1 ? `Ảnh ${i + 1}/${picks.length}: ` : "";
        setMsg(provider === "google" ? `${tag}Google đang tạo video 5 giây (1–3 phút, giữ trang mở)…` : `${tag}đang gửi ảnh cho AI…`);
        await animateOne(id, tag);
        ok += 1;
        onAdded();
      }
      setMsg(`Đã tạo ${ok} video AI và thêm vào footage.`);
    } catch (e) {
      setMsg(`${ok ? `Đã tạo ${ok} video. ` : ""}${e instanceof Error ? e.message : "Không tạo được video AI."}`);
    }
    setBusy("");
  };
  const makeAvatar = async () => {
    const audio = audios.find((a) => a.id === avAudio);
    if (!avImg[0] || !audio) return;
    if (!window.confirm(`Tạo video nhân vật nói ${Math.round(audio.durationMs / 1000)} giây (ước tính ~$${((audio.durationMs / 1000) * 0.06).toFixed(2)}, tính theo giây trên fal.ai)?`)) return;
    setBusy("avatar");
    setMsg("Đang gửi ảnh + giọng cho fal.ai…");
    try {
      const r = (await call("POST", { action: "avatar", imageId: avImg[0], audioId: audio.id, consent: avConsent })) as { fal?: { statusUrl: string; responseUrl: string } };
      if (!r.fal) throw new Error("Không nhận được mã tác vụ.");
      // nhớ tác vụ (đã trả tiền) trên máy này: lỡ đóng trang / quá giờ chờ thì mở lại mục này là hỏi tiếp
      try {
        window.localStorage.setItem(`av-fal-${projectId}`, JSON.stringify({ ...r.fal, audioId: audio.id }));
      } catch {
        /* bỏ qua */
      }
      // hỏi tiến độ mỗi 8 giây, tối đa ~10 phút (giữ trang mở)
      for (let i = 0; i < 75; i++) {
        await new Promise((res) => setTimeout(res, 8000));
        const st = (await call("GET", undefined, `?falStatus=${encodeURIComponent(r.fal.statusUrl)}&falResponse=${encodeURIComponent(r.fal.responseUrl)}&falAudio=${encodeURIComponent(audio.id)}`)) as { status?: string; error?: string; queue?: number | null };
        if (st.status === "done") {
          try {
            window.localStorage.removeItem(`av-fal-${projectId}`);
          } catch {
            /* bỏ qua */
          }
          setMsg("Đã tạo video nhân vật nói và thêm vào footage (file giọng đọc gốc đã được bỏ để không trùng lời). Bấm dựng như video người thật.");
          onAdded();
          setBusy("");
          return;
        }
        if (st.status === "failed") throw new Error(st.error || "Không tạo được video nhân vật.");
        setMsg(`AI đang tạo nhân vật nói${st.queue ? ` (đang xếp hàng #${st.queue})` : ""}… ${Math.round(((i + 1) * 8) / 60)} phút — giữ trang mở`);
      }
      throw new Error("Tạo quá lâu — mở lại mục này sau, video sẽ được thêm khi xong.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Không tạo được video nhân vật.");
    }
    setBusy("");
  };
  const field = "w-full rounded-lg border border-[#2d3344] bg-[#171b24] px-2.5 text-[12.5px] text-[#e7eaf0] outline-none placeholder:text-[#5f687b] focus:border-[#4f8cff]";
  return (
    <div className="rounded-xl border border-[#232836] bg-[#0e1117]">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-2 px-2.5 py-2 text-left text-[12px] font-semibold text-[#cfd5e1]">
        <span className="min-w-0 truncate">🖼 Thiếu hình? Thêm ảnh / clip</span>
        <span className="ml-auto shrink-0 whitespace-nowrap text-[11px] text-[#8db4ff]">{open ? "Thu gọn ▴" : "Mở ▾"}</span>
      </button>
      {open ? (
        <div className="grid gap-2 border-t border-[#232836] p-2">
          <div className="grid grid-cols-2 gap-1">
            {modes.map((m) => (
              <button key={m} type="button" onClick={() => setMode(m)} className={`truncate rounded-md border px-2 py-1 text-[11.5px] font-semibold ${mode === m ? "border-[#4f8cff] bg-[#16213a] text-[#e7eaf0]" : "border-[#2d3344] text-[#8a93a6]"}`}>
                {m === "stock" ? "Stock" : m === "motion" ? "Chuyển động · Free" : m === "ai" ? "Ảnh AI · $" : m === "avatar" ? "Nhân vật AI nói · $" : "Ảnh → video AI · $"}
              </button>
            ))}
          </div>
          {mode === "motion" && freeMotion ? (
            <MotionFree projectId={projectId} images={images} onAdded={onAdded} />
          ) : mode === "stock" ? (
            <>
              <div className="flex gap-1.5">
                <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void search()} placeholder="vd: manicure, nail salon, spa" className={`${field} h-8`} />
                <button type="button" disabled={busy === "search" || q.trim().length < 2} onClick={() => void search()} className="rounded-lg bg-[#1f3a6e] px-2.5 text-[12px] font-semibold text-white disabled:opacity-40">
                  Tìm
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {items.map((it) => (
                  <button key={`${it.type}${it.id}`} type="button" disabled={Boolean(busy)} onClick={() => void add(it)} title={`${it.type === "video" ? "Video" : "Ảnh"} của ${it.author} (kho miễn phí)`} className="relative aspect-[3/4] overflow-hidden rounded-md bg-[#171b24] disabled:opacity-50">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={it.thumb} alt="" className="h-full w-full object-cover" />
                    <span className="absolute left-0.5 top-0.5 rounded bg-black/65 px-1 text-[8.5px] font-bold text-white">{it.type === "video" ? `▶ ${Math.round(it.durationMs / 1000)}s` : "ẢNH"}</span>
                    <span className="absolute inset-x-0 bottom-0 bg-black/70 px-1 text-[9px] font-bold text-white">{busy === `${it.type}${it.id}` ? "Đang tải…" : "＋ Thêm"}</span>
                  </button>
                ))}
              </div>
              <span className="text-[10.5px] leading-[14px] text-[#646d80]">Ảnh / video từ kho miễn phí (Pixabay) — dùng thương mại được. Chỉ dùng làm cảnh không khí, chuyển đoạn; không dùng làm “kết quả” của tiệm.</span>
              <StockAuto />
            </>
          ) : mode === "avatar" ? (
            <>
              <span className="text-[11px] leading-4 text-[#9aa3b5]">1) Chọn 1 ẢNH chân dung rõ mặt, nhìn thẳng (ảnh nhân vật AI hoặc ảnh người thật ĐÃ ĐỒNG Ý):</span>
              <ImagePicker images={images} picks={avImg} onToggle={(im) => setAvImg(avImg[0] === im.id ? [] : [im.id])} onAll={() => undefined} />
              <span className="text-[11px] leading-4 text-[#9aa3b5]">2) Chọn GIỌNG ĐỌC AI (tạo ở mục Giọng đọc AI, mỗi đoạn ≤ 60 giây):</span>
              {audios.length ? (
                <select value={avAudio} onChange={(e) => setAvAudio(e.target.value)} className={`${field} h-8`}>
                  <option value="">— chọn file tiếng —</option>
                  {audios.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} · {Math.round(a.durationMs / 1000)}s
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-[11px] text-[#f0b54a]">Chưa có giọng đọc — tạo “Giọng đọc AI” từ kịch bản trước (mỗi đoạn ≤ 60 giây).</span>
              )}
              <label className="flex items-start gap-1.5 text-[11px] leading-4 text-[#cfd5e1]">
                <input type="checkbox" checked={avConsent} onChange={(e) => setAvConsent(e.target.checked)} className="mt-0.5" />
                Tôi xác nhận: đây là nhân vật AI tự thiết kế, HOẶC đã có đồng ý bằng văn bản của người trong ảnh / giọng nói. Video đăng lên mạng phải gắn nhãn “nội dung do AI tạo”.
              </label>
              <button type="button" disabled={busy === "avatar" || !avImg.length || !avAudio || !avConsent} onClick={() => void makeAvatar()} className="h-8 rounded-lg bg-gradient-to-br from-[#4f8cff] to-[#7c5cff] text-[12px] font-semibold text-white disabled:opacity-40">
                🗣 Tạo video nhân vật nói
              </button>
              <button
                type="button"
                disabled={busy === "avatar"}
                onClick={async () => {
                  let job: { statusUrl: string; responseUrl: string; audioId?: string } | null = null;
                  try {
                    job = JSON.parse(window.localStorage.getItem(`av-fal-${projectId}`) ?? "null");
                  } catch {
                    job = null;
                  }
                  if (!job) return setMsg("Không có video nhân vật nào đang chờ trên máy này.");
                  try {
                    const st = (await call("GET", undefined, `?falStatus=${encodeURIComponent(job.statusUrl)}&falResponse=${encodeURIComponent(job.responseUrl)}&falAudio=${encodeURIComponent(job.audioId ?? "")}`)) as { status?: string; error?: string };
                    if (st.status === "done") {
                      window.localStorage.removeItem(`av-fal-${projectId}`);
                      setMsg("Đã thêm video nhân vật nói vào footage.");
                      onAdded();
                    } else setMsg(st.status === "failed" ? st.error || "fal.ai không tạo được video." : "Vẫn đang tạo — thử lại sau ít phút.");
                  } catch (e) {
                    setMsg(e instanceof Error ? e.message : "Không kiểm tra được.");
                  }
                }}
                className="h-7 rounded-lg border border-[#2d3344] text-[11.5px] font-semibold text-[#cfd5e1] disabled:opacity-40"
              >
                ↻ Kiểm tra video nhân vật đang tạo dở
              </button>
              <span className="text-[10.5px] leading-[14px] text-[#646d80]">fal.ai (Kling AI Avatar) — cần khoá fal.ai trong Admin → Cài đặt & AI. Tính tiền theo giây video; thường 2–6 phút cho 30 giây. Không tạo nhân vật giống người nổi tiếng.</span>
            </>
          ) : mode === "video" ? (
            <>
              <ImagePicker
                images={images}
                picks={picks}
                onToggle={(im) => {
                  if (picks.includes(im.id)) return setPicks(picks.filter((id) => id !== im.id));
                  // ảnh đầu tiên: tự điền gợi ý chuyển động hợp với loại ảnh (sửa lại được)
                  if (!picks.length) setMotion((MOTION_BY_KIND[im.kind ?? "other"] ?? MOTION_BY_KIND.other)[0]);
                  setPicks([...picks, im.id]);
                }}
                onAll={(all) => setPicks(all ? images.map((x) => x.id) : [])}
              />
              <div className="flex gap-1">
                {(["google", "runway"] as const).map((pv) => (
                  <button key={pv} type="button" onClick={() => setProvider(pv)} className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${provider === pv ? "border-[#4f8cff] bg-[#16213a] text-white" : "border-[#2d3344] text-[#9aa3b5]"}`}>
                    {pv === "google" ? "Google (Gemini) · ~$0,35/clip" : "Runway"}
                  </button>
                ))}
              </div>
              <input value={motion} onChange={(e) => setMotion(e.target.value)} maxLength={500} placeholder="Chuyển động mong muốn" className={`${field} h-8`} />
              {picks.length ? (
                <div className="flex flex-wrap gap-1">
                  {(MOTION_BY_KIND[images.find((x) => x.id === picks[0])?.kind ?? "other"] ?? MOTION_BY_KIND.other).map((m) => (
                    <button key={m} type="button" onClick={() => setMotion(m)} className={`rounded-full border px-2 py-0.5 text-[10.5px] ${motion === m ? "border-[#4f8cff] text-white" : "border-[#2d3344] text-[#9aa3b5]"}`}>
                      {m}
                    </button>
                  ))}
                </div>
              ) : null}
              <button type="button" disabled={busy === "video" || !picks.length || motion.trim().length < 4} onClick={() => void animate()} className="h-8 rounded-lg bg-gradient-to-br from-[#4f8cff] to-[#7c5cff] text-[12px] font-semibold text-white disabled:opacity-40">
                🎬 {picks.length > 1 ? `Làm ${picks.length} video 5 giây (~$${(picks.length * 0.35).toFixed(2)})` : "Làm thành video 5 giây"}
              </button>
              <span className="text-[10.5px] leading-[14px] text-[#646d80]">{provider === "google" ? "Google Gemini Omni Flash, video dọc 720p ≈ $0,07/giây — dùng Gemini key sẵn có (cần gói trả phí)." : "Runway — tốn credit theo giây, cần khoá Runway trong Admin → Cài đặt & AI."} Giữ đúng sản phẩm / không gian trong ảnh; không dùng để giả kết quả dịch vụ.</span>
            </>
          ) : (
            <>
              <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={3} maxLength={600} placeholder="Mô tả cảnh cần tạo, vd: bàn làm nail sang trọng tông hồng pastel, ánh sáng ấm, có bình hoa và lọ sơn móng" className={`${field} resize-none py-1.5`} />
              <button type="button" disabled={busy === "ai" || prompt.trim().length < 8} onClick={() => void gen()} className="h-8 rounded-lg bg-gradient-to-br from-[#4f8cff] to-[#7c5cff] text-[12px] font-semibold text-white disabled:opacity-40">
                ✨ Tạo ảnh
              </button>
              <span className="text-[10.5px] leading-[14px] text-[#646d80]">Dùng cho cảnh nền / minh hoạ. Không tạo người thật, chữ hay logo; không dùng để giả kết quả dịch vụ của tiệm.</span>
            </>
          )}
          {msg ? <span className="text-[11px] leading-4 text-[#8a93a6]">{msg}</span> : null}
        </div>
      ) : null}
    </div>
  );
}
