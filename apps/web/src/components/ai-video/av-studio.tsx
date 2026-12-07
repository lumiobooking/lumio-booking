"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from "react";

import type { ScriptTweak } from "@/lib/ai-video/materialize";
import { CALLOUT_STYLES, CALLOUT_STYLES_VI, SCENE_LAYOUTS, SCENE_LAYOUTS_VI, TRANSITIONS, TRANSITIONS_VI, type EditScript } from "@/lib/ai-video/script";
import { buildTracks, TRACK_META, type SceneOp, type Track, type TrackItem } from "@/lib/ai-video/tracks";
import { AgentTag, CursorArrow } from "@/components/ai-video/av-tag";
import { AGENTS, agentTag, type AgentKey, type AgentOp } from "@/lib/ai-video/agents";
import { fmtClock, musicVolumeAt, segmentAt, type Timeline } from "@/lib/ai-video/timeline";

// =====================================================================
// STUDIO — timeline NHIỀU LỚP kiểu phần mềm dựng phim (tối màu):
//   V1 Video · V2 B-roll · T1 Chữ nổi bật · T2 Phụ đề · A1 Giọng · A2 Nhạc · A3 SFX
//   Bấm chọn · kéo mép đoạn video để xén / kéo dài · kéo chữ nổi bật / SFX để dời · cắt đôi tại đầu phát (S) · xoá (Delete)
//   Phóng to / thu nhỏ timeline · bấm thước để nhảy tới · Space = phát / dừng.
// =====================================================================

export type StudioSel = { track: TrackItem["track"]; id: string } | null;
const ROW_H: Record<TrackItem["track"], number> = { video: 38, broll: 28, text: 30, caption: 26, voice: 24, music: 24, sfx: 26 };
const HEAD_W = 112;
const fmtT = (ms: number) => `${fmtClock(ms)}.${String(Math.floor((ms % 1000) / 100))}`;

type Drag = { item: TrackItem; mode: "trim-in" | "trim-out" | "move"; x0: number; dx: number };

/** Một lớp (hàng) của timeline — để ở cấp module (không định nghĩa component trong render). */
function TrackRow({ track, pps, sel, drag, editable, onDown }: { track: Track; pps: number; sel: StudioSel; drag: Drag | null; editable: boolean; onDown: (e: RPointerEvent<HTMLElement>, item: TrackItem, mode: Drag["mode"]) => void }) {
  const h = ROW_H[track.key];
  const px = (ms: number) => (ms / 1000) * pps;
  const dense = track.key === "voice";
  return (
    <div className="relative border-b border-white/5" style={{ height: h }}>
      {track.items.map((it) => {
        const on = sel?.id === it.id && sel.track === it.track;
        const isDrag = drag?.item.id === it.id;
        let left = px(it.startMs);
        let width = Math.max(dense ? 2 : 4, px(it.endMs - it.startMs));
        if (isDrag && drag) {
          if (drag.mode === "move") left += drag.dx;
          if (drag.mode === "trim-in") {
            left += drag.dx;
            width -= drag.dx;
          }
          if (drag.mode === "trim-out") width += drag.dx;
          width = Math.max(4, width);
        }
        const trimmable = editable && it.track === "video" && it.ref.scene !== undefined;
        const movable = editable && ((it.track === "text" && it.ref.callout) || it.track === "sfx");
        return (
          <div
            key={it.id}
            data-item
            onPointerDown={(e) => onDown(e, it, "move")}
            title={`${it.label} · ${fmtT(it.startMs)}–${fmtT(it.endMs)}`}
            className={`absolute top-[3px] overflow-hidden whitespace-nowrap rounded-[5px] text-[10.5px] font-medium leading-none text-white ${dense ? "" : "px-1.5 pt-[5px]"} ${on ? "z-10 ring-2 ring-white" : ""} ${movable ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"}`}
            style={{ left, width, bottom: 3, background: it.color, opacity: dense ? 0.85 : 1 }}
          >
            {dense ? null : it.label}
            {trimmable ? (
              <>
                <span onPointerDown={(e) => onDown(e, it, "trim-in")} className="absolute inset-y-0 left-0 w-[7px] cursor-ew-resize bg-white/25 hover:bg-white/60" title="Kéo để xén / kéo dài đầu đoạn" />
                <span onPointerDown={(e) => onDown(e, it, "trim-out")} className="absolute inset-y-0 right-0 w-[7px] cursor-ew-resize bg-white/25 hover:bg-white/60" title="Kéo để xén / kéo dài cuối đoạn" />
              </>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

export function StudioTimeline({
  script,
  tl,
  frame,
  names,
  editable: editableProp,
  sel,
  onSelect,
  onSeek,
  onScenes,
  onApply,
  onToggle,
  replay,
}: {
  script: EditScript;
  tl: Timeline;
  frame: number;
  names: Record<string, string>;
  /** đang phát lại bầy agent: chỉ hiện phần đã "dựng" tới bước step + con trỏ từng agent */
  replay?: { ops: AgentOp[]; step: number } | null;
  editable: boolean;
  sel: StudioSel;
  onSelect: (s: StudioSel) => void;
  onSeek: (frame: number) => void;
  onScenes: (op: SceneOp) => void;
  onApply: (tweak: ScriptTweak, note: string) => void;
  onToggle: () => void;
}) {
  const allTracks = useMemo(() => buildTracks(script, names, tl), [script, names, tl]);
  // PHÁT LẠI: lớp nào agent đã làm tới đâu thì hiện tới đó (giọng nói đi theo lớp video)
  const tracks = useMemo(() => {
    if (!replay) return allTracks;
    const until: Partial<Record<TrackItem["track"], number>> = {};
    replay.ops.slice(0, replay.step + 1).forEach((o) => {
      // hiện tới CHỖ agent đang đứng (không theo điểm kết thúc — thao tác dài như màn kêu gọi sẽ lộ hết lớp)
      until[o.track] = Math.max(until[o.track] ?? -1, o.atMs + 1);
    });
    return allTracks.map((t) => {
      const lim = until[t.key === "voice" ? "video" : t.key];
      return { ...t, items: lim === undefined ? [] : t.items.filter((it) => it.startMs < lim) };
    });
  }, [allTracks, replay]);
  const editable = editableProp && !replay;
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [fit, setFit] = useState(60);
  const [zoom, setZoom] = useState(1);
  const [drag, setDrag] = useState<Drag | null>(null);
  const pps = Math.max(8, fit * zoom);
  const totalW = (tl.totalMs / 1000) * pps;
  const headMs = (frame * 1000) / tl.fps;

  // vừa khung: tính lại khi đổi kích thước
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setFit(Math.max(8, (el.clientWidth - HEAD_W - 16) / Math.max(1, tl.totalMs / 1000))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [tl.totalMs]);

  const selected = useMemo(() => (sel ? tracks.find((t) => t.key === sel.track)?.items.find((i) => i.id === sel.id) ?? null : null), [sel, tracks]);

  // phím tắt: Space phát/dừng · S cắt đôi · Delete xoá đoạn · +/- phóng
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => undefined);
  useEffect(() => {
    keyRef.current = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      // đang đứng trên nút / link / thanh kéo: Space phải bấm nút đó, không phát video; S không được tự cắt đôi
      if (t && (t.tagName === "BUTTON" || t.tagName === "A" || t.getAttribute("role") === "slider" || t.closest("[role=dialog]"))) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === "Space") {
        e.preventDefault();
        onToggle();
      } else if (editable && (e.key === "s" || e.key === "S")) onScenes({ kind: "split", atMs: Math.round(headMs) });
      else if (editable && (e.key === "Delete" || e.key === "Backspace") && selected?.track === "video" && selected.ref.scene !== undefined && selected.ref.clip !== undefined) onScenes({ kind: "delete", scene: selected.ref.scene, clip: selected.ref.clip });
      else if (e.key === "+" || e.key === "=") setZoom((z) => Math.min(16, z * 1.4));
      else if (e.key === "-") setZoom((z) => Math.max(0.5, z / 1.4));
    };
  });
  useEffect(() => {
    const h = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  const seekAt = (clientX: number) => {
    const el = boxRef.current?.querySelector("[data-lane]") as HTMLElement | null;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const ms = ((clientX - r.left) / pps) * 1000;
    onSeek(Math.round((Math.max(0, Math.min(tl.totalMs, ms)) * tl.fps) / 1000));
  };

  const onDown = (e: RPointerEvent<HTMLElement>, item: TrackItem, mode: Drag["mode"]) => {
    e.stopPropagation();
    onSelect({ track: item.track, id: item.id });
    const canTrim = editable && item.track === "video" && item.ref.scene !== undefined;
    const canMove = editable && ((item.track === "text" && item.ref.callout) || item.track === "sfx");
    if ((mode !== "move" && !canTrim) || (mode === "move" && !canMove)) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDrag({ item, mode, x0: e.clientX, dx: 0 });
  };
  const onMove = (e: RPointerEvent<HTMLDivElement>) => {
    if (drag) setDrag({ ...drag, dx: e.clientX - drag.x0 });
  };
  const onUp = (e: RPointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    const d = drag;
    setDrag(null);
    // lấy vị trí THẢ thật (kéo nhanh thì lần cập nhật dx cuối có thể chưa kịp vẽ)
    const deltaMs = Math.round(((e.clientX - d.x0) / pps) * 1000);
    if (Math.abs(deltaMs) < 40) return;
    const it = d.item;
    if ((d.mode === "trim-in" || d.mode === "trim-out") && it.ref.scene !== undefined && it.ref.clip !== undefined) {
      onScenes({ kind: "trim", scene: it.ref.scene, clip: it.ref.clip, edge: d.mode === "trim-in" ? "in" : "out", deltaMs });
      return;
    }
    if (it.track === "sfx" && it.ref.sfx !== undefined) {
      const atMs = Math.max(0, Math.min(tl.totalMs - 100, it.startMs + deltaMs));
      onApply({ sfx: script.audio.sfx.map((x, i) => (i === it.ref.sfx ? { ...x, atMs } : x)) }, `Dời hiệu ứng âm thanh tới ${fmtT(atMs)}`);
      return;
    }
    if (it.track === "text" && it.ref.callout) {
      const item = (script.callouts ?? []).find((c) => c.id === it.ref.callout);
      const at = it.startMs + deltaMs;
      const seg = tl.segments.find((sg) => at >= sg.outStartMs && at < sg.outStartMs + (sg.outMs - sg.inMs));
      if (!item || !seg) return;
      const startMs = Math.round(seg.inMs + (at - seg.outStartMs));
      onApply({ callouts: (script.callouts ?? []).map((c) => (c.id === item.id ? { ...item, sourceId: seg.sourceId, startMs, endMs: startMs + (item.endMs - item.startMs) } : c)) }, `Dời chữ “${item.main}” tới ${fmtT(at)}`);
    }
  };

  const step = pps >= 120 ? 1 : pps >= 50 ? 2 : pps >= 20 ? 5 : 10;
  const marks = Array.from({ length: Math.floor(tl.totalMs / 1000 / step) + 1 }, (_, i) => i * step);
  const sceneBtn = "inline-flex h-7 items-center gap-1 rounded-md border border-white/15 bg-white/5 px-2 text-[12px] font-semibold text-white/90 hover:bg-white/10 disabled:opacity-40";
  const canDelete = editable && selected?.track === "video" && selected.ref.scene !== undefined;

  return (
    <div ref={boxRef} className="overflow-hidden rounded-xl border border-white/10 bg-[#0d1117] text-white" onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => setDrag(null)}>
      {/* thanh công cụ */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-white/10 px-3 py-2">
        <span className="mr-1 font-mono text-[13px] tabular-nums text-[#a3e635]">{fmtT(headMs)}</span>
        <span className="font-mono text-[12px] tabular-nums text-white/45">/ {fmtT(tl.totalMs)}</span>
        <span className="mx-1 h-4 w-px bg-white/15" />
        <button type="button" onClick={onToggle} className={sceneBtn} title="Phát / dừng (Space)">
          ▶❚❚
        </button>
        <button type="button" disabled={!editable} onClick={() => onScenes({ kind: "split", atMs: Math.round(headMs) })} className={sceneBtn} title="Cắt đôi đoạn tại đầu phát (S)">
          ✂ Cắt đôi
        </button>
        <button type="button" disabled={!canDelete} onClick={() => selected && selected.ref.scene !== undefined && selected.ref.clip !== undefined && onScenes({ kind: "delete", scene: selected.ref.scene, clip: selected.ref.clip })} className={sceneBtn} title="Xoá đoạn đang chọn (Delete)">
          🗑 Xoá đoạn
        </button>
        <span className="ml-auto flex items-center gap-1.5 text-[12px] text-white/60">
          <button type="button" onClick={() => setZoom((z) => Math.max(0.5, z / 1.4))} className={sceneBtn} title="Thu nhỏ (-)">
            −
          </button>
          <input type="range" min={0.5} max={16} step={0.1} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="w-28 accent-[#a3e635]" aria-label="Phóng timeline" />
          <button type="button" onClick={() => setZoom((z) => Math.min(16, z * 1.4))} className={sceneBtn} title="Phóng to (+)">
            +
          </button>
          <button type="button" onClick={() => setZoom(1)} className={sceneBtn}>
            Vừa khung
          </button>
        </span>
      </div>

      <div className="flex">
        {/* tên lớp */}
        <div className="shrink-0 border-r border-white/10 bg-[#0b0f14]" style={{ width: HEAD_W }}>
          <div className="h-6 border-b border-white/10" />
          {tracks.map((t) => (
            <div key={t.key} className="flex items-center gap-1.5 border-b border-white/5 px-2 text-[11px]" style={{ height: ROW_H[t.key] }}>
              <span className="rounded px-1 font-mono text-[10px] font-bold" style={{ background: `${TRACK_META[t.key].color}33`, color: TRACK_META[t.key].color }}>
                {t.short}
              </span>
              <span className="truncate text-white/70">{t.label}</span>
            </div>
          ))}
        </div>
        {/* các lớp */}
        <div className="min-w-0 flex-1 overflow-x-auto">
          <div data-lane className="relative" style={{ width: Math.max(totalW + 40, 200) }}>
            <div className="relative h-6 cursor-pointer border-b border-white/10 bg-[#0b0f14]" onPointerDown={(e) => seekAt(e.clientX)} title="Bấm để nhảy tới">
              {marks.map((s) => (
                <span key={s} className="absolute top-0 h-full border-l border-white/15 pl-1 font-mono text-[10px] leading-6 text-white/45" style={{ left: s * pps }}>
                  {fmtClock(s * 1000)}
                </span>
              ))}
            </div>
            <div
              onPointerDown={(e) => {
                if ((e.target as HTMLElement).closest("[data-item]")) return;
                onSelect(null);
                seekAt(e.clientX);
              }}
            >
              {tracks.map((t) => (
                <TrackRow key={t.key} track={t} pps={pps} sel={sel} drag={drag} editable={editable} onDown={onDown} />
              ))}
            </div>
            {replay ? <AgentCursors ops={replay.ops} step={replay.step} pps={pps} /> : null}
            <div className="pointer-events-none absolute bottom-0 top-0 w-px bg-[#a3e635]" style={{ left: (headMs / 1000) * pps }}>
              <span className="absolute -left-[5px] top-0 h-2.5 w-[11px] rounded-b bg-[#a3e635]" />
            </div>
          </div>
        </div>
      </div>
      <p className="border-t border-white/10 px-3 py-1.5 text-[11.5px] text-white/45">
        {editable ? "Kéo mép đoạn video để xén / kéo dài · kéo chữ nổi bật, SFX để dời · S = cắt đôi tại đầu phát · Delete = xoá đoạn chọn · Space = phát / dừng · +/− phóng timeline. Mỗi thao tác là 1 phiên bản — không ưng bấm Hoàn tác." : "Timeline chỉ để xem."}
      </p>
    </div>
  );
}

/** MỨC TRỘN tại đầu phát (theo kịch bản): giọng nói / nhạc nền — để thấy nhạc có lấn giọng không. */
export function MixMeter({ script, tl, frame }: { script: EditScript; tl: Timeline; frame: number }) {
  const ms = (frame * 1000) / tl.fps;
  const seg = segmentAt(tl, frame);
  const talking = seg ? script.captions.words.some((w) => w.sourceId === seg.sourceId && seg.inMs + (ms - seg.outStartMs) >= w.startMs - 60 && seg.inMs + (ms - seg.outStartMs) <= w.endMs + 60) : false;
  const voice = seg ? (talking ? 0.85 : 0.12) * script.audio.voiceVolume : 0;
  const music = script.audio.music ? musicVolumeAt(frame, tl, script.audio.music) : 0;
  const bar = (label: string, v: number, color: string) => (
    <div className="grid grid-cols-[44px_minmax(0,1fr)_42px] items-center gap-2 text-[11px] text-white/70">
      <span>{label}</span>
      <div className="h-2 overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full transition-[width] duration-100" style={{ width: `${Math.round(Math.min(1, v) * 100)}%`, background: color }} />
      </div>
      <span className="text-right font-mono tabular-nums">{v > 0.001 ? `${(20 * Math.log10(v)).toFixed(1)}` : "−∞"} dB</span>
    </div>
  );
  return (
    <div className="grid gap-1.5 rounded-lg border border-white/10 bg-[#0d1117] p-2.5">
      <b className="text-[11px] font-semibold uppercase tracking-wide text-white/50">Mức trộn</b>
      {bar("Giọng", voice, "#22c55e")}
      {bar("Nhạc", music, "#a855f7")}
    </div>
  );
}

/** BẢNG THUỘC TÍNH của đoạn / chữ / SFX đang chọn trên timeline. */
export function ClipInspector({
  script,
  tl,
  sel,
  names,
  frame,
  editable,
  onScenes,
  onApply,
  onWords,
  onTexts,
}: {
  onTexts?: () => void;
  script: EditScript;
  tl: Timeline;
  sel: StudioSel;
  names: Record<string, string>;
  frame: number;
  editable: boolean;
  onScenes: (op: SceneOp) => void;
  onApply: (tweak: ScriptTweak, note: string) => void;
  onWords: () => void;
}) {
  const tracks = useMemo(() => buildTracks(script, names, tl), [script, names, tl]);
  const item = sel ? tracks.find((t) => t.key === sel.track)?.items.find((i) => i.id === sel.id) ?? null : null;
  const [brollSrc, setBrollSrc] = useState("");
  const [brollAt, setBrollAt] = useState("0");
  const inp = "h-9 w-full rounded-lg border border-[#d0d5dd] px-2.5 text-[13.5px]";
  const btn = "inline-flex h-8 items-center justify-center rounded-lg border border-[#d0d5dd] bg-white px-2.5 text-[12.5px] font-semibold text-[#344054] hover:bg-[#f9fafb] disabled:opacity-40";
  const lab = "text-[12px] font-medium text-[#667085]";

  if (!item) {
    return (
      <div className="grid content-start gap-2 overflow-y-auto p-3.5 text-[13px] leading-5 text-[#475467]">
        <b className="text-[14px] text-[#101828]">Chọn một khối trên timeline</b>
        <p>Bấm vào đoạn video, chữ nổi bật, phụ đề hoặc SFX để xem và sửa thuộc tính ở đây.</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>Kéo mép đoạn video: xén bớt / kéo dài (phụ đề tự dựng lại theo lời nói).</li>
          <li>Phím <b>S</b>: cắt đôi tại đầu phát · <b>Delete</b>: xoá đoạn · <b>Space</b>: phát / dừng.</li>
          <li>Kéo chữ nổi bật / SFX sang trái phải để đổi thời điểm.</li>
        </ul>
      </div>
    );
  }

  const head = (
    <div className="flex items-center gap-2">
      <span className="rounded px-1.5 font-mono text-[10.5px] font-bold text-white" style={{ background: TRACK_META[item.track].color }}>
        {TRACK_META[item.track].short}
      </span>
      <b className="text-[14px] text-[#101828]">{TRACK_META[item.track].label}</b>
      <span className="ml-auto font-mono text-[12px] tabular-nums text-[#667085]">
        {fmtT(item.startMs)} → {fmtT(item.endMs)}
      </span>
    </div>
  );

  if ((item.track === "video" || item.track === "broll") && item.ref.scene !== undefined && item.ref.clip !== undefined) {
    const sc = script.scenes[item.ref.scene];
    const c = sc?.clips[item.ref.clip];
    if (!sc || !c) return null;
    const s = item.ref.scene;
    const k = item.ref.clip;
    const others = script.sources.filter((x) => x.id !== c.sourceId);
    const trim = (edge: "in" | "out", d: number) => onScenes({ kind: "trim", scene: s, clip: k, edge, deltaMs: d });
    return (
      <div className="grid content-start gap-3 overflow-y-auto p-3.5">
        {head}
        <div className="rounded-lg bg-[#f9fafb] px-3 py-2 text-[12.5px] leading-5 text-[#475467]">
          <b className="text-[#101828]">{sc.label || `Cảnh ${s + 1}`}</b>
          <br />
          Footage: {names[c.sourceId] ?? c.sourceId} · đoạn gốc {fmtT(c.inMs)} → {fmtT(c.outMs)} ({((c.outMs - c.inMs) / 1000).toFixed(1)}s)
          {c.visual ? (
            <>
              <br />
              Cảnh minh hoạ: {names[c.visual.sourceId] ?? c.visual.sourceId} từ {fmtT(c.visual.inMs)}
            </>
          ) : null}
        </div>
        {sc.clips.some((x) => x.visual) ? (
          <label className="grid gap-1">
            <span className={lab}>Bố cục cảnh có cảnh minh hoạ</span>
            <select value={sc.layout ?? "full"} disabled={!editable} onChange={(e) => onScenes({ kind: "layout", scene: s, layout: e.target.value as (typeof SCENE_LAYOUTS)[number] })} className={inp}>
              {SCENE_LAYOUTS.map((l) => (
                <option key={l} value={l}>
                  {SCENE_LAYOUTS_VI[l]}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {s > 0 ? (
          <label className="grid gap-1">
            <span className={lab}>Chuyển cảnh vào {sc.label ? `“${sc.label.slice(0, 30)}”` : `cảnh ${s + 1}`}</span>
            <select value={sc.transition ?? "none"} disabled={!editable} onChange={(e) => onScenes({ kind: "transition", scene: s, transition: e.target.value as (typeof TRANSITIONS)[number] })} className={inp}>
              {TRANSITIONS.map((t) => (
                <option key={t} value={t}>
                  {TRANSITIONS_VI[t]}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <div className="grid grid-cols-2 gap-2">
          <div className="grid gap-1">
            <span className={lab}>Đầu đoạn</span>
            <div className="flex gap-1">
              <button type="button" disabled={!editable} className={btn} onClick={() => trim("in", -200)} title="Kéo dài đầu 0,2 giây">
                ◀ 0,2s
              </button>
              <button type="button" disabled={!editable} className={btn} onClick={() => trim("in", 200)} title="Xén bớt đầu 0,2 giây">
                0,2s ▶
              </button>
            </div>
          </div>
          <div className="grid gap-1">
            <span className={lab}>Cuối đoạn</span>
            <div className="flex gap-1">
              <button type="button" disabled={!editable} className={btn} onClick={() => trim("out", -200)} title="Xén bớt cuối 0,2 giây">
                ◀ 0,2s
              </button>
              <button type="button" disabled={!editable} className={btn} onClick={() => trim("out", 200)} title="Kéo dài cuối 0,2 giây">
                0,2s ▶
              </button>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" disabled={!editable} className={btn} onClick={() => onScenes({ kind: "split", atMs: Math.round((frame * 1000) / tl.fps) })}>
            ✂ Cắt đôi tại đầu phát
          </button>
          <button type="button" disabled={!editable} className={`${btn} !text-[#b42318]`} onClick={() => onScenes({ kind: "delete", scene: s, clip: k })}>
            🗑 Xoá đoạn
          </button>
        </div>
        <div className="grid gap-1.5 rounded-lg border border-[#eaecf0] p-2.5">
          <span className={lab}>Cảnh minh hoạ — giữ tiếng gốc, thay hình</span>
          {others.length ? (
            <>
              <select value={brollSrc || c.visual?.sourceId || ""} onChange={(e) => setBrollSrc(e.target.value)} className={inp} disabled={!editable}>
                <option value="">— chọn footage —</option>
                {others.map((x) => (
                  <option key={x.id} value={x.id}>
                    {names[x.id] ?? x.id} ({(x.durationMs / 1000).toFixed(1)}s)
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-2 text-[12.5px] text-[#475467]">
                Bắt đầu lấy hình ở giây
                <input value={brollAt} onChange={(e) => setBrollAt(e.target.value)} inputMode="decimal" className="h-8 w-20 rounded-lg border border-[#d0d5dd] px-2 text-[13px]" disabled={!editable} />
              </label>
              <div className="flex gap-1.5">
                <button type="button" disabled={!editable || !(brollSrc || c.visual)} className={btn} onClick={() => onScenes({ kind: "broll", scene: s, clip: k, visual: { sourceId: brollSrc || c.visual!.sourceId, inMs: Math.round((Number(brollAt.replace(",", ".")) || 0) * 1000) } })}>
                  Đặt cảnh minh hoạ
                </button>
                {c.visual ? (
                  <button type="button" disabled={!editable} className={btn} onClick={() => onScenes({ kind: "broll", scene: s, clip: k, visual: null })}>
                    Bỏ cảnh minh hoạ
                  </button>
                ) : null}
              </div>
            </>
          ) : (
            <p className="text-[12px] text-[#98a2b3]">Tải thêm footage cảnh tiệm / sản phẩm để dùng làm cảnh minh hoạ.</p>
          )}
        </div>
      </div>
    );
  }

  if (item.track === "text" && item.ref.callout) {
    const c = (script.callouts ?? []).find((x) => x.id === item.ref.callout);
    if (!c) return null;
    return <CalloutEditor key={c.id} head={head} callout={c} editable={editable} all={script.callouts ?? []} onApply={onApply} />;
  }
  if (item.track === "text" && item.ref.hook && script.overlays.hook) {
    return <HookEditor key={script.overlays.hook.text} head={head} hook={script.overlays.hook} editable={editable} onApply={onApply} />;
  }
  if (item.track === "sfx" && item.ref.sfx !== undefined) {
    const i = item.ref.sfx;
    const x = script.audio.sfx[i];
    if (!x) return null;
    return (
      <div className="grid content-start gap-3 overflow-y-auto p-3.5">
        {head}
        <p className="text-[13px] text-[#475467]">{names[x.assetId] ?? x.assetId.replace(/^builtin:/, "Có sẵn: ")}</p>
        <label className="grid gap-1">
          <span className={lab}>Âm lượng {Math.round(x.volume * 100)}%</span>
          <input type="range" min={0} max={1} step={0.05} defaultValue={x.volume} disabled={!editable} onPointerUp={(e) => onApply({ sfx: script.audio.sfx.map((y, j) => (j === i ? { ...y, volume: Number((e.target as HTMLInputElement).value) } : y)) }, "Đổi âm lượng hiệu ứng âm thanh")} />
        </label>
        <button type="button" disabled={!editable} className={`${btn} !text-[#b42318]`} onClick={() => onApply({ sfx: script.audio.sfx.filter((_, j) => j !== i) }, "Xoá hiệu ứng âm thanh")}>
          🗑 Xoá hiệu ứng âm thanh
        </button>
      </div>
    );
  }
  return (
    <div className="grid content-start gap-3 overflow-y-auto p-3.5">
      {head}
      <p className="text-[13px] leading-5 text-[#344054]">{item.label}</p>
      {item.track === "caption" || item.track === "voice" ? (
        <button type="button" className={btn} onClick={onWords}>
          ✏️ Sửa phụ đề
        </button>
      ) : null}
      {item.track === "music" ? <p className="text-[12.5px] text-[#667085]">Đổi nhạc / âm lượng ở tab 🎵 Âm thanh.</p> : null}
      {onTexts && (item.track === "text" || item.track === "video") ? (
        <button type="button" className={btn} onClick={onTexts}>
          ✏️ Sửa chữ trên video (màn kêu gọi, chữ nổi bật…)
        </button>
      ) : null}
    </div>
  );
}

function CalloutEditor({ head, callout, all, editable, onApply }: { head: ReactNode; callout: NonNullable<EditScript["callouts"]>[number]; all: NonNullable<EditScript["callouts"]>; editable: boolean; onApply: (t: ScriptTweak, note: string) => void }) {
  const [f, setF] = useState({ kicker: callout.kicker, main: callout.main, sub: callout.sub, style: callout.style, behind: Boolean(callout.behind) });
  const inp = "h-9 w-full rounded-lg border border-[#d0d5dd] px-2.5 text-[13.5px]";
  const lab = "text-[12px] font-medium text-[#667085]";
  const btn = "inline-flex h-8 items-center justify-center rounded-lg border border-[#d0d5dd] bg-white px-2.5 text-[12.5px] font-semibold text-[#344054] hover:bg-[#f9fafb] disabled:opacity-40";
  return (
    <div className="grid content-start gap-2.5 overflow-y-auto p-3.5">
      {head}
      <label className="grid gap-1">
        <span className={lab}>Nhãn nhỏ phía trên</span>
        <input value={f.kicker} maxLength={40} onChange={(e) => setF({ ...f, kicker: e.target.value })} className={inp} disabled={!editable} />
      </label>
      <label className="grid gap-1">
        <span className={lab}>Chữ chính (to)</span>
        <input value={f.main} maxLength={40} onChange={(e) => setF({ ...f, main: e.target.value })} className={inp} disabled={!editable} />
      </label>
      <label className="grid gap-1">
        <span className={lab}>Dòng phụ</span>
        <input value={f.sub} maxLength={50} onChange={(e) => setF({ ...f, sub: e.target.value })} className={inp} disabled={!editable} />
      </label>
      <label className="grid gap-1">
        <span className={lab}>Kiểu chữ</span>
        <select value={f.style} onChange={(e) => setF({ ...f, style: e.target.value as typeof f.style })} className={inp} disabled={!editable}>
          {CALLOUT_STYLES.map((s) => (
            <option key={s} value={s}>
              {CALLOUT_STYLES_VI[s]}
            </option>
          ))}
        </select>
      </label>
      <label className="flex cursor-pointer items-center gap-2 text-[12.5px] text-[#344054]">
        <input type="checkbox" checked={f.behind} disabled={!editable} onChange={(e) => setF({ ...f, behind: e.target.checked })} className="accent-[#1e77d8]" />
        Chữ nằm SAU người (tự tách người khỏi nền — cần cảnh có người rõ)
      </label>
      <div className="flex gap-1.5">
        <button type="button" disabled={!editable || !f.main.trim()} className={`${btn} !border-[#1e77d8] !bg-[#1e77d8] !text-white`} onClick={() => onApply({ callouts: all.map((c) => (c.id === callout.id ? { ...c, kicker: f.kicker.trim(), main: f.main.trim(), sub: f.sub.trim(), style: f.style, behind: f.behind || undefined } : c)) }, `Sửa chữ “${f.main.trim()}”`)}>
          Lưu
        </button>
        <button type="button" disabled={!editable} className={`${btn} !text-[#b42318]`} onClick={() => onApply({ callouts: all.filter((c) => c.id !== callout.id) }, `Xoá chữ “${callout.main}”`)}>
          🗑 Xoá
        </button>
      </div>
    </div>
  );
}

function HookEditor({ head, hook, editable, onApply }: { head: ReactNode; hook: NonNullable<EditScript["overlays"]["hook"]>; editable: boolean; onApply: (t: ScriptTweak, note: string) => void }) {
  const [text, setText] = useState(hook.text);
  const [sec, setSec] = useState(String(hook.durationMs / 1000));
  const btn = "inline-flex h-8 items-center justify-center rounded-lg border border-[#d0d5dd] bg-white px-2.5 text-[12.5px] font-semibold text-[#344054] hover:bg-[#f9fafb] disabled:opacity-40";
  return (
    <div className="grid content-start gap-2.5 overflow-y-auto p-3.5">
      {head}
      <label className="grid gap-1">
        <span className="text-[12px] font-medium text-[#667085]">Chữ mở đầu</span>
        <textarea value={text} maxLength={120} rows={2} onChange={(e) => setText(e.target.value)} className="w-full rounded-lg border border-[#d0d5dd] px-2.5 py-2 text-[13.5px]" disabled={!editable} />
      </label>
      <label className="flex items-center gap-2 text-[12.5px] text-[#475467]">
        Hiện trong
        <input value={sec} onChange={(e) => setSec(e.target.value)} inputMode="decimal" className="h-8 w-16 rounded-lg border border-[#d0d5dd] px-2 text-[13px]" disabled={!editable} />
        giây
      </label>
      <div className="flex gap-1.5">
        <button type="button" disabled={!editable || !text.trim()} className={`${btn} !border-[#1e77d8] !bg-[#1e77d8] !text-white`} onClick={() => onApply({ hook: { text: text.trim(), durationMs: Math.round(Math.min(8, Math.max(0.8, Number(sec.replace(",", ".")) || 3)) * 1000) } }, "Sửa chữ mở đầu")}>
          Lưu
        </button>
        <button type="button" disabled={!editable} className={`${btn} !text-[#b42318]`} onClick={() => onApply({ hook: null }, "Bỏ chữ mở đầu")}>
          🗑 Bỏ
        </button>
      </div>
    </div>
  );
}

const SRC_TAG: Record<string, [string, string]> = { ai: ["AI dựng", "#a3e635"], chat: ["AI sửa", "#38bdf8"], manual: ["Sửa tay", "#f472b6"], restore: ["Hoàn tác", "#fbbf24"] };

/** NHẬT KÝ DỰNG: mỗi lần AI dựng / AI sửa theo chat / nhân viên sửa trên timeline = 1 dòng (mới nhất trên cùng). */
export function ActivityLog({ versions, current, users }: { versions: Array<{ version: number; source: string; note: string; createdBy: string | null; createdAt: string }>; current: number; users: Array<{ id: string; name: string }> }) {
  const name = new Map(users.map((u) => [u.id, u.name] as const));
  const list = [...versions].sort((a, b) => b.version - a.version).slice(0, 40);
  return (
    <div className="grid max-h-[260px] gap-0.5 overflow-y-auto rounded-xl border border-white/10 bg-[#0d1117] p-2 font-mono text-[11px] leading-[16px]">
      <b className="px-1 pb-1 font-sans text-[11px] font-semibold uppercase tracking-wide text-white/50">Nhật ký dựng</b>
      {list.length ? (
        list.map((v) => {
          const [tag, color] = SRC_TAG[v.source] ?? [v.source, "#94a3b8"];
          const t = new Date(v.createdAt);
          return (
            <div key={v.version} className={`grid grid-cols-[38px_62px_minmax(0,1fr)] gap-1.5 rounded px-1 py-0.5 ${v.version === current ? "bg-white/10" : ""}`}>
              <span className="tabular-nums text-white/40">{`${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}`}</span>
              <span className="truncate" style={{ color }}>
                ▍{tag}
              </span>
              <span className="truncate text-white/75" title={`v${v.version} · ${v.note}${v.createdBy && name.get(v.createdBy) ? ` · ${name.get(v.createdBy)}` : ""}`}>
                v{v.version} {v.note || "—"}
              </span>
            </div>
          );
        })
      ) : (
        <span className="px-1 text-white/40">Chưa có thao tác.</span>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- BẦY AGENT: con trỏ trên timeline + bảng hoạt động

const TRACK_ORDER: TrackItem["track"][] = ["video", "broll", "text", "caption", "voice", "music", "sfx"];
export const rowTop = (k: TrackItem["track"]) => 24 + TRACK_ORDER.slice(0, TRACK_ORDER.indexOf(k)).reduce((n, x) => n + ROW_H[x], 0) + ROW_H[k] / 2;

/** Mỗi agent 1 con trỏ màu, đứng ở thao tác gần nhất của nó (trượt mượt giữa các vị trí). */
function AgentCursors({ ops, step, pps }: { ops: AgentOp[]; step: number; pps: number }) {
  const last = new Map<AgentKey, AgentOp>();
  ops.slice(0, step + 1).forEach((o) => last.set(o.agent, o));
  return (
    <>
      {[...last.entries()].map(([k, o]) => (
        <div key={k} className="pointer-events-none absolute z-20 transition-[left,top] duration-150 ease-out" style={{ left: Math.max(0, (Math.min(o.atMs, o.endMs) / 1000) * pps), top: rowTop(o.track) - 6 }}>
          <CursorArrow color={agentTag(k).color} size={14} />
          <span className="absolute left-3 top-3.5">
            {/* thao tác mới nhất có thêm dòng việc đang làm */}
            <AgentTag agent={k} text={o === ops[step] ? o.text : undefined} />
          </span>
        </div>
      ))}
    </>
  );
}

/** BẢNG "SWARM ACTIVITY": từng thao tác của từng agent + kết quả tự kiểm tra (QA ✓ / ⚠). */
export function SwarmPanel({ ops, step, running, onPlay, onStop, onFinish }: { ops: AgentOp[]; step: number; running: boolean; onPlay: () => void; onStop: () => void; onFinish: () => void }) {
  const shown = step < 0 ? [] : ops.slice(0, step + 1);
  const done = step >= ops.length - 1;
  const qaOps = ops.filter((o) => o.agent === "qa");
  const qaOk = qaOps.filter((o) => o.qa.ok).length;
  const warn = ops.filter((o) => !o.qa.ok);
  const agents = new Set(ops.map((o) => o.agent)).size;
  return (
    <div className="grid gap-1.5 rounded-xl border border-white/10 bg-[#0d1117] p-2 font-mono text-[11px] leading-[16px]">
      <div className="flex items-center gap-2 px-1">
        <b className="font-sans text-[11px] font-semibold uppercase tracking-wide text-white/50">Nhật ký AI</b>
        <span className="text-[10.5px] text-white/35">{running ? `đang dựng · bước ${step + 1}/${ops.length}` : `${agents} agent · ${ops.length} thao tác`}</span>
        <span className="ml-auto flex gap-1 font-sans">
          {running ? (
            <>
              <button type="button" onClick={onFinish} className="rounded border border-white/15 px-1.5 text-[10.5px] text-white/80 hover:bg-white/10">
                Bỏ qua
              </button>
              <button type="button" onClick={onStop} className="rounded border border-white/15 px-1.5 text-[10.5px] text-white/80 hover:bg-white/10">
                Dừng
              </button>
            </>
          ) : (
            <button type="button" onClick={onPlay} className="rounded border border-[#a3e635]/50 px-1.5 text-[10.5px] font-semibold text-[#a3e635] hover:bg-white/10">
              ▶ Xem AI dựng
            </button>
          )}
        </span>
      </div>
      <div className="flex flex-wrap gap-1 px-1">
        {(Object.keys(AGENTS) as AgentKey[]).map((k) => (
          <span key={k} className="rounded px-1 font-sans text-[9.5px] font-bold" style={{ background: agentTag(k).color, color: agentTag(k).ink, opacity: shown.some((o) => o.agent === k) || step < 0 ? 1 : 0.35 }} title={AGENTS[k].vi}>
            {agentTag(k).title}
          </span>
        ))}
      </div>
      <div className="grid max-h-[220px] gap-px overflow-y-auto">
        {step < 0 ? (
          <span className="px-1 text-white/40">Bấm “Xem AI dựng” để xem từng trợ lý AI cắt, chèn cảnh minh hoạ, làm phụ đề, chữ nổi bật, âm thanh và tự kiểm tra trên timeline.</span>
        ) : (
          [...shown].reverse().slice(0, 60).map((o, i) => (
            <div key={`${shown.length - i}`} className="grid grid-cols-[34px_minmax(0,104px)_minmax(0,1fr)_auto] gap-1.5 px-1">
              <span className="tabular-nums text-white/35">{fmtClock(o.atMs)}</span>
              <span className="truncate font-sans" style={{ color: agentTag(o.agent).color }} title={agentTag(o.agent).title}>
                ▍{agentTag(o.agent).title}
              </span>
              <span className="truncate text-white/75" title={o.text}>
                {o.text}
              </span>
              <span className={o.qa.ok ? "text-[#a3e635]" : "text-[#fbbf24]"} title={o.qa.note}>
                {o.qa.ok ? "QA ✓" : "QA ⚠"}
              </span>
            </div>
          ))
        )}
      </div>
      {done && step >= 0 ? (
        <div className="rounded-md border border-[#a3e635]/30 bg-[#a3e635]/10 px-2 py-1 font-sans text-[11.5px] text-[#d9f99d]">
          ✓ Xong · {agents} agent · {ops.length - qaOps.length} thao tác · kiểm tra {qaOk}/{qaOps.length} đạt
          {warn.length ? <span className="block text-[#fde68a]">⚠ Cần xem: {warn.slice(0, 3).map((o) => o.qa.note).join(" · ")}</span> : null}
        </div>
      ) : null}
    </div>
  );
}
