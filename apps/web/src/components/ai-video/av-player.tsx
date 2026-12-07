"use client";

import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";

import { buildRenderModel } from "@/components/ai-video/av-draw";
import { AvEngine, type EngineState } from "@/components/ai-video/av-engine";
import { AV_FONTS } from "@/components/ai-video/av-fonts";
import type { EditScript } from "@/lib/ai-video/script";
import { buildTimeline, fmtClock } from "@/lib/ai-video/timeline";
import type { AvAssetUrls } from "@/lib/ai-video/types";

export type AvPlayerHandle = { pause: () => void; seekTo: (frame: number) => void; toggle: () => void };

const IDLE: EngineState = { frame: 0, playing: false, waiting: false, error: null, muted: false };

/**
 * KHUNG XEM THỬ 9:16 — bộ vẽ riêng của hệ thống đọc đúng kịch bản dựng hiện tại (cùng hàm vẽ với bản xuất MP4).
 * Vùng an toàn (chỗ TikTok / Reels che bởi nút và chú thích) là lớp phủ của giao diện, KHÔNG nằm trong video.
 */
export function AvPlayer({ script, assets, showSafe, playerRef, onFrame, compare = null, onCompare }: { script: EditScript; assets: AvAssetUrls; showSafe: boolean; playerRef: Ref<AvPlayerHandle>; onFrame?: (frame: number) => void; compare?: number | null; onCompare?: (v: number) => void }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<AvEngine | null>(null);
  const onFrameRef = useRef(onFrame);
  const compareRef = useRef(compare);
  const [st, setSt] = useState<EngineState>(IDLE);
  const tl = useMemo(() => buildTimeline(script), [script]);
  const cw = script.meta.width || 1080;
  const ch = script.meta.height || 1920;
  const vertical = ch > cw;
  const last = Math.max(1, tl.totalFrames - 1);

  useEffect(() => {
    onFrameRef.current = onFrame;
  }, [onFrame]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let sent = -10;
    const engine = new AvEngine(canvas, (s) => {
      setSt(s);
      // báo vị trí cho trang dựng thưa hơn (3 khung / lần) để không vẽ lại cả trang 30 lần mỗi giây
      if (!s.playing || Math.abs(s.frame - sent) >= 3) {
        sent = s.frame;
        onFrameRef.current?.(s.frame);
      }
    });
    engineRef.current = engine;
    return () => {
      engineRef.current = null;
      engine.destroy();
    };
  }, []);

  useEffect(() => {
    compareRef.current = compare;
    engineRef.current?.setCompare(compare);
  }, [compare]);

  useEffect(() => {
    let off = false;
    void buildRenderModel(script, assets, AV_FONTS).then((model) => {
      model.compare = compareRef.current;
      if (!off) engineRef.current?.setModel(model, assets);
    });
    return () => {
      off = true;
    };
  }, [script, assets]);

  useImperativeHandle(playerRef, () => ({ pause: () => engineRef.current?.pause(), seekTo: (frame: number) => engineRef.current?.seek(frame), toggle: () => engineRef.current?.toggle() }), []);

  const toggle = () => engineRef.current?.toggle();

  return (
    <div style={{ position: "relative", margin: "0 auto", width: "100%", maxWidth: vertical ? 340 : undefined, overflow: "hidden", borderRadius: 18, background: "#000", boxShadow: "0 12px 30px rgba(0,0,0,.35)", aspectRatio: `${cw} / ${ch}` }}>
      {/* preview at half the real frame size */}
      <canvas ref={canvasRef} width={cw / 2} height={ch / 2} onClick={toggle} style={{ display: "block", width: "100%", height: "100%", cursor: "pointer" }} />
      {showSafe && vertical ? (
        <div style={{ pointerEvents: "none", position: "absolute", inset: 0 }}>
          {/* safe area: top 7% · bottom 18% · left 6% · right 12% */}
          <div style={{ position: "absolute", borderRadius: 6, border: "1.5px dashed rgba(255,255,255,.5)", top: "7%", bottom: "18%", left: "6%", right: "12%" }} />
          <span style={{ position: "absolute", left: "6%", top: "3.2%", borderRadius: 4, background: "rgba(0,0,0,.45)", padding: "0 6px", fontSize: 10, fontWeight: 500, color: "rgba(255,255,255,.85)" }}>vùng an toàn</span>
        </div>
      ) : null}
      {compare !== null ? (
        <div
          style={{ position: "absolute", inset: 0, zIndex: 10, cursor: "ew-resize", touchAction: "none" }}
          onPointerDown={(e) => {
            const el = e.currentTarget;
            el.setPointerCapture(e.pointerId);
            const r = el.getBoundingClientRect();
            onCompare?.(Math.min(0.95, Math.max(0.05, (e.clientX - r.left) / r.width)));
          }}
          onPointerMove={(e) => {
            if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
            const r = e.currentTarget.getBoundingClientRect();
            onCompare?.(Math.min(0.95, Math.max(0.05, (e.clientX - r.left) / r.width)));
          }}
          title="Kéo để so sánh hình gốc và hình đã chỉnh"
        />
      ) : null}
      {st.error ? <p style={{ position: "absolute", left: 12, right: 12, top: "33%", borderRadius: 8, background: "rgba(0,0,0,.75)", padding: 12, textAlign: "center", fontSize: 13, lineHeight: "18px", color: "#fecaca" }}>{st.error}</p> : null}
      {st.playing && st.waiting ? <p style={{ pointerEvents: "none", position: "absolute", left: 0, right: 0, top: "50%", textAlign: "center", fontSize: 13, color: "rgba(255,255,255,.85)" }}>Đang tải video…</p> : null}
      {!st.playing && !st.error ? (
        <button type="button" aria-label="Phát" onClick={toggle} style={{ position: "absolute", left: "50%", top: "50%", transform: "translate(-50%,-50%)", display: "grid", placeItems: "center", width: 56, height: 56, borderRadius: "50%", background: "rgba(0,0,0,.55)", paddingLeft: 4, fontSize: 22, color: "#fff", border: 0, cursor: "pointer" }}>
          ▶
        </button>
      ) : null}
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, display: "flex", alignItems: "center", gap: 8, background: "linear-gradient(to top, rgba(0,0,0,.8), transparent)", padding: "28px 10px 8px" }}>
        <button type="button" aria-label={st.playing ? "Tạm dừng" : "Phát"} onClick={toggle} style={CTRL}>
          {st.playing ? "❚❚" : "▶"}
        </button>
        <input type="range" aria-label="Thanh thời gian" min={0} max={last} step={1} value={Math.min(st.frame, last)} onChange={(e) => engineRef.current?.seek(Number(e.target.value))} style={{ height: 4, minWidth: 0, flex: 1, cursor: "pointer", accentColor: "#fff" }} />
        <span style={{ flexShrink: 0, fontSize: 11, fontVariantNumeric: "tabular-nums", color: "rgba(255,255,255,.9)" }}>
          {fmtClock((st.frame * 1000) / tl.fps)} / {fmtClock(tl.totalMs)}
        </span>
        <button type="button" aria-label={st.muted ? "Bật tiếng" : "Tắt tiếng"} onClick={() => engineRef.current?.setMuted(!st.muted)} style={CTRL}>
          {st.muted ? "🔇" : "🔊"}
        </button>
      </div>
    </div>
  );
}

/** Player controls sit on the video itself (always dark), so their colours do not follow the theme. */
const CTRL = { display: "grid", placeItems: "center", width: 28, height: 28, flexShrink: 0, borderRadius: "50%", background: "rgba(255,255,255,.2)", fontSize: 11, color: "#fff", border: 0, cursor: "pointer" } as const;
