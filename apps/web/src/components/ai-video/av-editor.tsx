"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { BrainPanel, SubEditPanel, mediaToFrames } from "@/components/ai-video/av-brain";
import { exportMp4 } from "@/components/ai-video/av-export";
import { AudioPanel, BrandPanel, CaptionPanel, ChatPanel, VersionsPanel } from "@/components/ai-video/av-panels";
import type { AvPlayerHandle } from "@/components/ai-video/av-player";
import { api, fmtUsd, Notice, StatusPill } from "@/components/ai-video/av-shared";
import { uploadFile } from "@/components/ai-video/av-upload";
import { AvSetup, type SetupValues } from "@/components/ai-video/av-setup";
import { DK, MediaPanel, MusicPanel, Rail, ScenesPanel, StatsBox, type LeftMode } from "@/components/ai-video/av-workspace";
import type { ScriptTweak } from "@/lib/ai-video/materialize";
import { aspectOf, type EditScript } from "@/lib/ai-video/script";
import { buildTimeline, fmtClock } from "@/lib/ai-video/timeline";
import { editScenes, snapToBeats, type SceneOp } from "@/lib/ai-video/tracks";
import { detectBeats } from "@/components/ai-video/av-beats";
import { EffectsPanel } from "@/components/ai-video/av-effects";
import { GrowPanel } from "@/components/ai-video/av-grow";
import { SamplePanel } from "@/components/ai-video/av-sample";
import { ActivityLog, ClipInspector, MixMeter, StudioTimeline, SwarmPanel, type StudioSel } from "@/components/ai-video/av-studio";
import { AGENTS, buildAgentOps, partialScript, swarmOrder, type AgentOp } from "@/lib/ai-video/agents";
import { AgentsLiveBar, DragGhosts, ProgramCursors, SwarmDesk } from "@/components/ai-video/av-desk";
import { ColorSuite } from "@/components/ai-video/av-color";
import { TextsPanel } from "@/components/ai-video/av-texts";
import { AvMixer } from "@/components/ai-video/av-mixer";
import { storyboardFrames } from "@/components/ai-video/av-review";
import { Scopes } from "@/components/ai-video/av-live";
import { useAutoVision } from "@/components/ai-video/av-vision";
import type { AvDetail, UploadTicketDto } from "@/lib/ai-video/types";
import { useLive } from "@/lib/use-live";
import { friendlyAvError } from "@/lib/ai-video/errors";

// Khung xem thử vẽ bằng canvas — chỉ chạy trên trình duyệt
const AvPlayer = dynamic(() => import("@/components/ai-video/av-player").then((m) => m.AvPlayer), { ssr: false, loading: () => <div className="mx-auto aspect-[9/16] w-full max-w-[340px] animate-pulse rounded-[18px] bg-[#1d2939]" /> });

type Tab = "sample" | "grow" | "swarm" | "clip" | "chat" | "fx" | "words" | "caption" | "audio" | "brand" | "brain" | "versions" | "color" | "mixer" | "texts";
const TABS: Array<[Tab, string]> = [
  ["chat", "✦ AI Chat"],
  ["sample", "🎯 Làm giống mẫu"],
  ["grow", "🚀 Đăng & ý tưởng"],
  ["texts", "✏️ Chữ trên video"],
  ["swarm", "Nhật ký AI"],
  ["color", "Màu"],
  ["mixer", "Bàn trộn"],
  ["clip", "Thuộc tính"],
  ["fx", "Hiệu ứng"],
  ["words", "Sửa phụ đề"],
  ["caption", "Phụ đề"],
  ["audio", "Âm thanh"],
  ["brand", "Logo & kêu gọi"],
  ["brain", "Bộ não"],
  ["versions", "Phiên bản"],
];
/** CHẾ ĐỘ ĐƠN GIẢN (mặc định): chỉ các tab người làm nội dung cần. Bật "Chuyên sâu" để thấy đủ công cụ dựng. */
const SIMPLE_TABS = new Set<Tab>(["chat", "sample", "grow", "texts", "caption", "audio", "brand", "versions"]);
const PRO_KEY = "av-pro-mode";
const proSubscribe = (cb: () => void) => {
  window.addEventListener("storage", cb);
  window.addEventListener("av-pro", cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener("av-pro", cb);
  };
};
const proRead = () => {
  try {
    return window.localStorage.getItem(PRO_KEY) === "1";
  } catch {
    return false;
  }
};
const proWrite = (on: boolean) => {
  try {
    window.localStorage.setItem(PRO_KEY, on ? "1" : "0");
  } catch {
    /* trình duyệt chặn bộ nhớ: bỏ qua */
  }
  window.dispatchEvent(new Event("av-pro"));
};
/** tên việc trong bảng chi phí AI (rê chuột vào số tiền trên thanh tiêu đề để xem) */
const COST_VI: Record<string, string> = { initial: "Dựng lần đầu", chat: "Chat sửa (model chính)", "chat-fast": "Chat sửa (model nhanh)", review: "Tự duyệt & sửa", "review-check": "Tự duyệt (xem hình)", concept: "Nghĩ ý tưởng", vision: "AI xem hình footage", stt: "Tách lời nói", reflect: "Học từ bản duyệt", "learn-sample": "Học video mẫu", "ai-image": "Ảnh AI", "google-image-to-video": "Ảnh → video Google", "runway-image-to-video": "Ảnh → video Runway", "learn-stats": "Học số liệu đăng", "post-kit": "Bộ đăng bài", tts: "Giọng đọc AI", "fal-avatar": "Nhân vật AI nói (fal.ai)", render: "Xuất file" };
const REASON_VI: Record<string, string> = { silence: "im lặng", filler: "từ đệm (ờ, à…)", stutter: "nói vấp / lặp", content: "ý thừa", manual: "cắt tay" };

/** Tóm tắt AI đã cắt gì: "9 đoạn im lặng (6.2s) · 4 từ đệm…" */
function cutSummary(script: EditScript): string {
  const by = new Map<string, { n: number; ms: number }>();
  for (const r of script.removed) {
    const x = by.get(r.reason) ?? { n: 0, ms: 0 };
    by.set(r.reason, { n: x.n + 1, ms: x.ms + (r.outMs - r.inMs) });
  }
  return [...by.entries()].map(([k, v]) => `${v.n} ${REASON_VI[k] ?? k} (${(v.ms / 1000).toFixed(1)}s)`).join(" · ");
}

// ---------------------------------------------------------------- TRÌNH DỰNG
export function AvEditor({ initial }: { initial: AvDetail }) {
  const id = initial.project.id;
  const router = useRouter();
  const [d, setD] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [chatBusy, setChatBusy] = useState(false);
  const [note, setNote] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [tab, setTab] = useState<Tab>("chat");
  // CHỮ TRÊN VIDEO đang sửa dở: không cho bản mới (vd AI tự duyệt chạy ngầm) xoá mất chữ đang gõ
  const [textsDirty, setTextsDirty] = useState(false);
  const [textsKey, setTextsKey] = useState(initial.project.currentVersion);
  if (!textsDirty && textsKey !== d.project.currentVersion) setTextsKey(d.project.currentVersion);
  const [left, setLeft] = useState<LeftMode>("scenes");
  // máy tính bảng / điện thoại: 1 bảng hiện tại 1 lúc, đổi bằng thanh tab ở đáy
  const [mView, setMView] = useState<"edit" | "timeline" | "library" | "team">("edit");
  const [showStats, setShowStats] = useState(false);
  const [showSafe, setShowSafe] = useState(true);
  // so sánh trước / sau (chỉ xem thử): null = tắt, số = vị trí đường chia
  const [compare, setCompare] = useState<number | null>(null);
  const [frame, setFrame] = useState(0);
  const [exp, setExp] = useState<{ phase: string; ratio: number } | null>(null);
  // MÀN HÌNH RỘNG (máy tính): chỉ khi đó mới chạy bảng đo hình (Scopes) — trên điện thoại bảng bị ẩn mà vẫn chạy, tốn pin
  const pro = useSyncExternalStore(proSubscribe, proRead, () => false);
  const wide = useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia("(min-width: 768px)");
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia("(min-width: 768px)").matches,
    () => false,
  );
  // lỗi xuất file: hiện CỐ ĐỊNH kèm nút Thử lại (trước đây tự ẩn sau 9 giây)
  const [exportFail, setExportFail] = useState<string | null>(null);
  // ĐANG XUẤT: cảnh báo khi đóng / tải lại tab (mất tiến độ)
  useEffect(() => {
    if (!exp) return;
    const guard = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [exp]);
  const playerRef = useRef<AvPlayerHandle | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const p = d.project;
  const script = d.script;
  const tl = useMemo(() => (script ? buildTimeline(script) : null), [script]);

  const say = useCallback((kind: "ok" | "err", text: string) => {
    setNote({ kind, text });
    window.setTimeout(() => setNote((n) => (n?.text === text ? null : n)), kind === "ok" ? 4000 : 9000);
  }, []);

  const reload = useCallback(async () => {
    const r = await api<AvDetail>(`/api/ai-video/projects/${id}`);
    if (r.ok) setD(r.data);
  }, [id]);

  // đang dựng: cứ 5 giây nhắc máy chủ chạy tiếp + tải lại trạng thái (kể cả khi realtime không hoạt động)
  const [nowMs, setNowMs] = useState(0);
  useEffect(() => {
    if (p.status !== "processing") return;
    const t = window.setInterval(() => {
      setNowMs(Date.now());
      void api(`/api/ai-video/projects/${id}`, { method: "PATCH", body: { action: "tick" } });
      void reload();
    }, 5000);
    return () => window.clearInterval(t);
  }, [p.status, id, reload]);

  // rt350 (Lumio): footage cut before the AI could SEE it gets looked at now, so the next chat edit plans from the picture too
  useAutoVision(id, d.footage, () => void reload());

  useLive(["av"], (_topic, payload) => {
    if (!payload.id || payload.id === id) void reload();
  });

  async function act(body: Record<string, unknown>, okText: string) {
    setBusy(true);
    const r = await api<AvDetail>(`/api/ai-video/projects/${id}`, { method: "PATCH", body });
    setBusy(false);
    if (!r.ok) return say("err", r.error);
    if (r.data.project) setD(r.data);
    if (okText) say("ok", okText);
  }
  const applyTweak = (tweak: ScriptTweak, text: string) => void act({ action: "tweak", tweak, note: text }, "Đã lưu thành phiên bản mới.");
  // STUDIO: thao tác trên timeline (cắt đôi / xén / xoá / B-roll) -> máy chủ dựng lại phụ đề theo lời nói
  const [sel, setSel] = useState<StudioSel>(null);
  const applyScenes = (op: SceneOp) => {
    if (!script) return;
    const r = editScenes(script, op);
    if (!r.ok) return say("err", r.error);
    setSel(null);
    void act({ action: "scenes", scenes: r.scenes, note: r.note }, `${r.note} — đã lưu phiên bản mới.`);
  };
  const names = useMemo(() => {
    const out: Record<string, string> = {};
    const files = new Map(d.footage.map((f) => [f.id, f.fileName] as const));
    for (const s of script?.sources ?? []) out[s.id] = files.get(s.footageId) ?? s.id;
    for (const a of [...d.library.music, ...d.library.sfx]) out[a.id] = a.title;
    return out;
  }, [d.footage, d.library, script]);

  // BẦY AGENT: phát lại bản dựng hiện tại theo từng agent trên timeline (tự chạy ngay sau khi AI dựng / AI sửa xong)
  const ops = useMemo(() => (script && tl ? swarmOrder(buildAgentOps(script, names, tl)) : []), [script, names, tl]);
  const [rp, setRp] = useState<{ step: number; running: boolean }>({ step: -1, running: false });
  const startReplay = () => {
    setRp({ step: 0, running: true });
    setTab("swarm");
    setLeft("media");
    setMView("team");
  };
  // khung bản dựng (canvas của trình xem) — để đo dạng sóng / màu sắc trực tiếp
  const stageRef = useRef<HTMLDivElement | null>(null);
  const programSource = useCallback((): CanvasImageSource | null => stageRef.current?.querySelector("canvas") ?? null, []);
  const [seenV, setSeenV] = useState(p.currentVersion);
  if (seenV !== p.currentVersion) {
    setSeenV(p.currentVersion);
    const cv = d.versions.find((v) => v.version === p.currentVersion);
    const src = cv?.source;
    // chỉ phát lại "đội AI dựng" ở BẢN ĐẦU TIÊN; bản sửa bằng chat thì ở yên khung chat, xem ngay kết quả đầy đủ
    if (src === "ai" && d.versions.length <= 1) {
      setRp({ step: 0, running: true });
      setTab("swarm");
      setLeft("media");
      setMView("team");
    }
  }
  // BẢN DỰNG DỞ DANG: trong lúc đội AI làm việc, khung xem chỉ có những gì các agent đã đặt vào -> video lớn dần trước mắt
  // video dài (nhiều thao tác): dựng lại khung xem mỗi 6 bước cho nhẹ máy
  // dựng lại khung xem tối đa ~1,5 lần / giây (trước đây mỗi bước 1 lần -> máy yếu bị treo)
  const stepMs = Math.min(420, Math.max(ops.length > 250 ? 40 : 140, Math.round(42_000 / Math.max(1, ops.length))));
  const every = Math.max(1, Math.ceil(650 / stepMs));
  const shownStep = rp.step >= ops.length - 1 ? rp.step : Math.floor(rp.step / every) * every;
  const shown = useMemo(() => (script && rp.running ? partialScript(script, ops, shownStep) : script), [script, ops, rp.running, shownStep]);
  // BƯỚC 4: AI TỰ DUYỆT bản dựng đầu tiên bằng khung hình thật (1 lần, chạy ngầm sau khi xem đội AI dựng xong)
  const [reviewing, setReviewing] = useState(false);
  const reviewTried = useRef(false);
  useEffect(() => {
    if (reviewTried.current || !script || rp.running || p.status !== "ready") return;
    const onlyFirst = d.versions.length === 1 && d.versions[0]?.source === "ai";
    if (!onlyFirst || d.chat.some((c) => c.content.startsWith("🔍"))) return;
    reviewTried.current = true;
    // đã thử tự duyệt bản này rồi (kể cả lần lỗi) -> không chạy lại mỗi lần mở trang (tốn tiền AI)
    const triedKey = `av-review-tried:${id}:${p.currentVersion}`;
    try {
      if (window.localStorage.getItem(triedKey)) return;
      window.localStorage.setItem(triedKey, "1");
    } catch {
      /* trình duyệt chặn lưu -> vẫn chạy */
    }
    void Promise.resolve()
      .then(() => setReviewing(true))
      .then(() => storyboardFrames(script, d.assets))
      .then(async ({ frames, timesMs }) => {
        if (frames.length < 3) return;
        const r = await api<{ ok: boolean; error: string; detail: AvDetail | null }>(`/api/ai-video/projects/${id}/chat`, { method: "POST", body: { message: `Mốc các khung (giây trên dòng thời gian xuất ra): ${timesMs.map((t, i) => `khung ${i + 1} @${(t / 1000).toFixed(1)}s`).join(", ")}`, images: frames, review: true } });
        if (r.ok && r.data.detail) setD(r.data.detail);
      })
      .catch(() => undefined)
      .finally(() => setReviewing(false));
  }, [script, rp.running, p.status, p.currentVersion, d.versions, d.chat, d.assets, id]);
  const clipOf = useCallback(
    (op: AgentOp) => {
      const seg = tl && op.ref ? tl.segments[op.ref.seg ?? op.ref.broll ?? -1] : undefined;
      const sid = seg ? (op.ref?.broll !== undefined ? (seg.visual?.sourceId ?? seg.sourceId) : seg.sourceId) : null;
      return sid ? { sourceId: sid, url: d.assets.sources[sid] ?? null, image: Boolean(d.assets.imageSources?.includes(sid)) } : null;
    },
    [tl, d.assets],
  );
  useEffect(() => {
    if (!rp.running) return;
    const t = window.setInterval(() => setRp((r) => (r.step >= ops.length - 1 ? { step: r.step, running: false } : { step: r.step + 1, running: true })), stepMs);
    return () => window.clearInterval(t);
  }, [rp.running, ops.length, stepMs]);
  // khung xem nhảy tới đúng chỗ agent vừa đặt vào
  useEffect(() => {
    if (!rp.running || !tl) return;
    // nhảy khung xem cùng nhịp với lúc dựng lại khung (không tua video ở mỗi bước nhỏ)
    const o = ops[shownStep];
    if (o) playerRef.current?.seekTo(Math.round((Math.min(o.atMs, tl.totalMs - 1) * tl.fps) / 1000));
  }, [rp.running, shownStep, ops, tl]);

  /**
   * ✕ trên ảnh / video ở cột Footage:
   *  - đang dùng trong bản dựng -> bỏ mọi đoạn dùng file đó (cảnh minh hoạ thì chỉ bỏ hình, giữ tiếng) = phiên bản mới, hoàn tác được;
   *  - chưa dùng -> xoá hẳn file.
   */
  async function removeMedia(footageId: string, sourceId: string | null, used: boolean, fileName: string) {
    if (!script) return;
    if (used && sourceId) {
      if (!window.confirm(`Bỏ “${fileName}” khỏi video?\nCác đoạn dùng file này sẽ bị bỏ — bấm Hoàn tác nếu đổi ý.`)) return;
      const scenes = script.scenes
        .map((sc) => ({
          ...sc,
          clips: sc.clips
            .filter((c) => c.sourceId !== sourceId)
            .map((c) => {
              if (c.visual?.sourceId !== sourceId) return c;
              const { visual: _v, ...rest } = c;
              void _v;
              return rest;
            }),
        }))
        .filter((sc) => sc.clips.length > 0);
      if (!scenes.length) return say("err", "Video phải còn ít nhất 1 đoạn — không bỏ hết được.");
      await act({ action: "scenes", scenes, note: `Bỏ “${fileName.slice(0, 60)}” khỏi video` }, `Đã bỏ “${fileName}” khỏi video — bấm Hoàn tác nếu đổi ý.`);
      return;
    }
    if (!window.confirm(`Xoá hẳn file “${fileName}”? (file chưa dùng trong video)`)) return;
    setBusy(true);
    const r = await api(`/api/ai-video/projects/${id}/upload?footageId=${encodeURIComponent(footageId)}`, { method: "DELETE" });
    setBusy(false);
    if (!r.ok) return say("err", r.error);
    await reload();
    say("ok", `Đã xoá file “${fileName}”.`);
  }

  /**
   * ĐỔI THỨ TỰ FOOTAGE sau khi đã dựng: lưu thứ tự + XẾP LẠI CÁC CẢNH theo thứ tự đó
   * (cảnh dùng video / ảnh trước lên trước; trong cùng 1 file giữ nguyên thứ tự cũ) = phiên bản mới, hoàn tác được.
   */
  async function reorderFootage(ids: string[]) {
    if (!script) return;
    await api(`/api/ai-video/projects/${id}`, { method: "PATCH", body: { action: "reorder", footageIds: ids } });
    const rankOf = new Map(ids.map((fid, i) => [fid, i] as const));
    const fidOf = new Map(script.sources.map((s) => [s.id, s.footageId] as const));
    const rank = (sc: (typeof script.scenes)[number]) => {
      const c = sc.clips[0];
      const sid = c?.visual?.sourceId ?? c?.sourceId;
      return rankOf.get(fidOf.get(sid ?? "") ?? "") ?? 999;
    };
    const scenes = script.scenes.map((sc, i) => ({ sc, i })).sort((a, b) => rank(a.sc) - rank(b.sc) || a.i - b.i).map((x) => x.sc);
    if (scenes.every((sc, i) => sc === script.scenes[i])) {
      await reload();
      return say("ok", "Đã lưu thứ tự footage.");
    }
    await act({ action: "scenes", scenes, note: "Xếp lại cảnh theo thứ tự footage" }, "Đã xếp lại các cảnh theo thứ tự mới — bấm Hoàn tác nếu muốn quay lại.");
  }

  /** Màn chuẩn bị: lưu bộ mẫu / yêu cầu / độ dài / ngôn ngữ / câu kêu gọi rồi cho AI dựng. */
  async function build(v: SetupValues) {
    setBusy(true);
    const saved = await api(`/api/ai-video/projects/${id}`, { method: "PATCH", body: { action: "update", brief: v.brief, targetSec: v.targetSec, language: v.language, cta: v.cta, mode: v.mode, aspect: v.aspect, ...(v.templateId ? { templateId: v.templateId } : {}) } });
    setBusy(false);
    if (!saved.ok) return say("err", saved.error);
    await act({ action: "process" }, "AI bắt đầu dựng — thường mất 2–5 phút.");
    // đưa khung xem + nhật ký các AI lên đầu màn hình
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /** Đo nhịp bài nhạc nền (trên trình duyệt) -> lưu phách + bật hình đập; video ghép cảnh thì cắt lại cho đổi hình đúng phách. */
  async function syncBeats() {
    if (!script || !tl || !d.assets.music) return;
    setBusy(true);
    try {
      const got = await detectBeats(d.assets.music, tl.totalMs);
      if (!got) throw new Error("Bài nhạc này không rõ nhịp — thử bài khác.");
      const r1 = await api<AvDetail>(`/api/ai-video/projects/${id}`, { method: "PATCH", body: { action: "tweak", tweak: { beats: got.beats, beatPulse: true }, note: `Đo nhịp nhạc: ${Math.round(got.bpm)} BPM` } });
      if (!r1.ok) throw new Error(r1.error);
      setD(r1.data);
      const cur = r1.data.script;
      if (cur?.meta.montage) {
        const images = new Set(cur.sources.filter((src) => d.footage.find((f) => f.id === src.footageId)?.mime.startsWith("image/")).map((src) => src.id));
        const snap = snapToBeats(cur, got.beats, images);
        if (snap.ok) {
          const r2 = await api<AvDetail>(`/api/ai-video/projects/${id}`, { method: "PATCH", body: { action: "scenes", scenes: snap.scenes, note: snap.note } });
          if (!r2.ok) throw new Error(r2.error);
          setD(r2.data);
          return say("ok", `${snap.note} (${Math.round(got.bpm)} BPM) — đã lưu phiên bản mới.`);
        }
      }
      say("ok", `Đã đo nhịp ${Math.round(got.bpm)} BPM — hình đập nhẹ theo từng phách.`);
    } catch (e) {
      say("err", e instanceof Error ? e.message : "Không đo được nhịp nhạc.");
    } finally {
      setBusy(false);
    }
  }

  /** true = đã gửi tới máy chủ (khung chat được xoá chữ); false = lỗi mạng / file -> GIỮ chữ để gửi lại */
  async function send(message: string, files: File[] = [], opts: { house?: boolean } = {}): Promise<boolean> {
    setChatBusy(true);
    // ảnh gửi nguyên (đã thu nhỏ); video được chụp thành vài khung hình cách đều — tổng tối đa 12 hình cho AI xem
    const images: string[] = [];
    try {
      for (const f of files) images.push(...(await mediaToFrames(f, files.length > 1 ? 4 : 8)));
    } catch (e) {
      setChatBusy(false);
      say("err", e instanceof Error ? e.message : "Không đọc được file gửi kèm.");
      return false;
    }
    const r = await api<{ ok: boolean; error: string; detail: AvDetail | null }>(`/api/ai-video/projects/${id}/chat`, { method: "POST", body: { message, images: images.slice(0, 12), ...(opts.house ? { house: true } : {}) } });
    setChatBusy(false);
    if (!r.ok) {
      say("err", r.error);
      return false;
    }
    if (r.data.detail) setD(r.data.detail);
    if (!r.data.ok) say("err", r.data.error);
    return true;
  }

  async function remove() {
    if (!confirm(`Xoá video “${p.title}”? Footage và file đã xuất trên kho cũng bị xoá, không khôi phục được.`)) return;
    setBusy(true);
    const r = await api(`/api/ai-video/projects/${id}`, { method: "DELETE" });
    setBusy(false);
    if (!r.ok) return say("err", r.error);
    router.push("/salon/office/video");
  }

  async function doExport() {
    if (!script || !tl) return;
    const missing = script.sources.filter((s) => !d.assets.sources[s.id]).length;
    if (missing) return say("err", "Footage gốc đã bị xoá theo hạn lưu trữ nên không xuất lại được.");
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setExportFail(null);
    setExp({ phase: "Đang xin quyền xuất…", ratio: 0 });
    // GIỮ MÀN HÌNH SÁNG trong lúc xuất (máy tắt màn hình / ngủ là trình duyệt dừng dựng)
    let wake: { release: () => Promise<void> } | null = null;
    try {
      wake = (await (navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request("screen").catch(() => null)) ?? null;
    } catch {
      wake = null;
    }
    try {
      const version = p.currentVersion;
      const getTicket = async (path?: string): Promise<UploadTicketDto> => {
        const r = await api<{ ticket: UploadTicketDto }>(`/api/ai-video/projects/${id}/upload`, { method: "POST", body: { kind: "render", version, ...(path ? { path } : {}) } });
        if (!r.ok) throw new Error(r.error);
        return r.data.ticket;
      };
      const first = await getTicket();
      playerRef.current?.pause();
      setExp({ phase: "Đang dựng MP4 trên trình duyệt — giữ tab này mở", ratio: 0 });
      const { blob, durationMs } = await exportMp4({ script, assets: d.assets, signal: ctrl.signal, onProgress: (ratio) => setExp({ phase: "Đang dựng MP4 trên trình duyệt — giữ tab này mở", ratio }) });
      // tải ngay về máy (dù bước lưu lên hệ thống có lỗi thì nhân viên vẫn có file)
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${p.title.replace(/[^\p{L}\p{N} _-]+/gu, "").trim() || "video"}-v${version}.mp4`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setExp({ phase: "Đang lưu MP4 vào hệ thống", ratio: 0 });
      let used = false;
      await uploadFile({
        file: blob,
        signal: ctrl.signal,
        getTicket: async () => {
          if (!used) {
            used = true;
            return first;
          }
          // xin lại mã cho ĐÚNG file đang tải (trước đây xin file mới rồi gán đường dẫn cũ -> lưu lỗi)
          return getTicket(first.path);
        },
        onProgress: (loaded, total) => setExp({ phase: "Đang lưu MP4 vào hệ thống", ratio: total ? loaded / total : 0 }),
      });
      const done = await api(`/api/ai-video/projects/${id}/upload`, { method: "PUT", body: { kind: "render", path: first.path, version, durationMs } });
      if (!done.ok) throw new Error(done.error);
      await reload();
      say("ok", `Đã xuất MP4 ${sizeLabel} — file đã tải về máy và lưu trong hệ thống.`);
    } catch (e) {
      const aborted = e instanceof DOMException && e.name === "AbortError";
      if (aborted) say("err", "Đã dừng xuất file.");
      else {
        // lỗi dễ hiểu cho người dùng (chi tiết kỹ thuật vẫn giữ ở cuối để báo kỹ thuật)
        const raw = e instanceof Error ? e.message : String(e);
        const friendly = /memory|bộ nhớ|allocation|RangeError/i.test(raw)
          ? "Máy không đủ bộ nhớ để xuất video này. Đóng bớt tab / ứng dụng khác, hoặc xuất trên máy tính mạnh hơn."
          : /Chrome|Edge|trình duyệt|WebCodecs|codec|decode/i.test(raw)
            ? raw
            : /network|fetch|mạng|HTTP/i.test(raw)
              ? "Mất kết nối khi lưu file — file đã tải về máy (nếu dựng xong). Kiểm tra mạng rồi bấm Thử lại."
              : "Xuất file chưa thành công. Bấm Thử lại; nếu vẫn lỗi hãy thử trình duyệt Chrome trên máy tính.";
        setExportFail(`${friendly}${friendly === raw ? "" : ` (chi tiết: ${raw.slice(0, 160)})`}`);
      }
    } finally {
      abortRef.current = null;
      setExp(null);
      await wake?.release().catch(() => undefined);
    }
  }

  // khung hình của bản dựng: dọc 9:16 / ngang 16:9 / vuông 1:1
  const sizeLabel = script ? `${script.meta.width}×${script.meta.height}` : "1080×1920";
  const aspect = script ? aspectOf(script.meta) : (p.brand.aspect ?? "9:16");
  const vertical = aspect === "9:16";
  const seek = (f: number) => playerRef.current?.seekTo(Math.max(0, Math.min((tl?.totalFrames ?? 1) - 1, f)));
  const editable = Boolean(script) && ["ready", "in_review", "approved", "done"].includes(p.status);
  const canExport = Boolean(script) && (p.status === "approved" || p.status === "done" || !d.settings.requireApproval || d.perms.approve);
  const curMeta = d.versions.find((v) => v.version === p.currentVersion);
  const undoTo = curMeta?.parentVersion ?? d.versions.find((v) => v.version < p.currentVersion)?.version ?? null;
  const name = new Map(d.users.map((u) => [u.id, u.name] as const));
  const lastRender = d.renders[0];

  const tabBtn = (k: Tab, label: string) => (
    <button key={k} type="button" onClick={() => {
      if (k !== tab && tab === "texts" && textsDirty && !window.confirm("Chữ trên video đã sửa nhưng CHƯA LƯU. Bỏ các thay đổi đó?")) return;
      if (k !== tab && tab === "texts") setTextsDirty(false);
      setTab(k);
    }} className={`shrink-0 whitespace-nowrap border-b-2 px-2.5 pb-2.5 pt-3 text-[12.5px] font-semibold transition ${tab === k ? "border-[#4f8cff] text-[#e7eaf0]" : "border-transparent text-[#646d80] hover:text-[#cfd5e1]"}`}>
      {label}
    </button>
  );

  return (
    <div className={`av-dark grid min-h-screen min-w-0 content-start overflow-hidden rounded-[14px] [&>*]:min-w-0 ${script ? "pb-32 xl:pb-0" : ""}`}>
      {/* THANH TRÊN */}
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-[#232836] bg-[#0e1117] px-4 py-2.5">
        <Link href="/salon/office/video" onClick={(e) => { if (exp && !confirm("Đang xuất video — rời trang sẽ MẤT tiến độ. Vẫn rời?")) e.preventDefault(); }} className="flex items-center gap-2 text-[13px] font-semibold text-[#9aa3b5] hover:text-[#e7eaf0]">
          <i className="block h-[22px] w-[22px] rounded-md bg-gradient-to-br from-[#4f8cff] to-[#7c5cff]" />
          AI Video
        </Link>
        <span className="text-[#3d4560]">/</span>
        <h1 className="min-w-0 text-[15px] font-semibold text-[#e7eaf0] [overflow-wrap:anywhere]">{p.title}</h1>
        <StatusPill status={p.status} />
        {reviewing ? <span className="animate-pulse rounded-full border border-[#5a4513] bg-[#2b2210] px-2.5 text-[11.5px] font-semibold leading-[22px] text-[#fbbf24]">🔍 AI đang tự duyệt bản dựng…</span> : null}
        {rp.running ? (
          <span className="flex items-center gap-1.5 rounded-full border border-[#1f4d33] bg-[#10291c] px-2.5 text-[11.5px] font-semibold leading-[22px] text-[#4ade80]">
            <span className="flex gap-0.5">
              {Object.values(AGENTS).map((a) => (
                <i key={a.name} className="block h-2 w-2 animate-pulse rounded-full" style={{ background: a.color }} />
              ))}
            </span>
            {Object.keys(AGENTS).length} trợ lý AI đang dựng
          </span>
        ) : null}
        <span className="rounded-full border border-[#24365c] bg-[#16213a] px-2.5 text-[11.5px] font-semibold leading-[22px] text-[#8db4ff]">
          {p.language === "vi" ? "Tiếng Việt" : "🇺🇸 English"} · {aspect}{tl ? ` · ${fmtClock(tl.totalMs)}` : ""}
          {script?.meta.montage ? " · ghép cảnh" : ""}
        </span>
        <span className="text-[12px] text-[#646d80]">
          {p.clientName || p.brand.name || "Video của tiệm"} · {d.templateName}
          {p.currentVersion ? ` · v${p.currentVersion}` : ""}
          {d.costUsd ? (
            <span title={(d.costParts ?? []).map((x) => `${COST_VI[x.what] ?? x.what}: ${x.n} lần · ${fmtUsd(x.usd)}`).join("\n")} className="cursor-help underline decoration-dotted">
              {` · AI ${fmtUsd(d.costUsd)}`}
            </span>
          ) : null}
        </span>
        <span className="ml-auto flex flex-wrap items-center gap-2">
          {editable && undoTo ? (
            <button type="button" disabled={busy || chatBusy} onClick={() => void act({ action: "restore", version: undoTo }, `Đã quay về phiên bản ${undoTo}.`)} className={DK.btn}>
              ↶ Hoàn tác
            </button>
          ) : null}
          {script && ops.length ? (
            <button type="button" disabled={rp.running} onClick={startReplay} className={DK.btn} title="Phát lại từng bước các AI dựng video này">
              ▶ Xem AI dựng
            </button>
          ) : null}
          {p.status === "ready" && d.settings.requireApproval && !d.perms.approve ? (
            <button type="button" disabled={busy} onClick={() => void act({ action: "submit" }, "Đã gửi duyệt.")} className={DK.btn}>
              Gửi duyệt
            </button>
          ) : null}
          {(p.status === "in_review" || (p.status === "ready" && d.settings.requireApproval)) && d.perms.approve ? (
            <button type="button" disabled={busy} onClick={() => void act({ action: "approve" }, "Đã duyệt — xuất MP4 được rồi.")} className={DK.btn}>
              ✓ Duyệt
            </button>
          ) : null}
          {(p.status === "in_review" || p.status === "approved") && d.perms.approve ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                const why = prompt("Lý do trả lại (nhân viên sẽ thấy):", "");
                if (why !== null) void act({ action: "reject", note: why }, "Đã trả lại để sửa.");
              }}
              className={DK.btn}
            >
              Trả lại sửa
            </button>
          ) : null}
          {script ? (
            <button type="button" disabled={!canExport || Boolean(exp) || busy || chatBusy || reviewing} onClick={() => void doExport()} className={DK.pri} title={reviewing ? "AI đang tự duyệt — đợi bản sửa xong rồi xuất" : canExport ? `Xuất MP4 ${sizeLabel}` : "Cần duyệt trước khi xuất"}>
              ⬇ Xuất MP4
            </button>
          ) : null}
          {script ? (
            <button type="button" onClick={() => setShowStats((v) => !v)} className={DK.btn} title="Nhập lượt xem, % xem hết… để AI học">
              📈 Kết quả đăng{p.stats ? ` · ${p.stats.views.toLocaleString("en-US")}` : ""}
            </button>
          ) : null}
          {d.perms.remove ? (
            <button type="button" disabled={busy || Boolean(exp)} onClick={() => void remove()} className="px-1 text-[12.5px] font-semibold text-[#ff8a8a] hover:text-[#ffb4b4]">
              Xoá
            </button>
          ) : null}
        </span>
      </header>

      {showStats && script ? (
        <div className="px-4 pt-3">
          <StatsBox projectId={id} stats={p.stats} onSaved={() => void reload()} />
        </div>
      ) : null}
      {note || (p.status === "failed" && p.error && script) || (p.status === "processing" && nowMs > 0 && nowMs - Date.parse(p.updatedAt) > 12 * 60_000) || (p.status === "in_review" && !d.perms.approve) || (p.status === "ready" && p.reviewNote) || (script && !canExport) ? (
        <div className="grid gap-2 px-4 pt-3">
          {note ? <Notice kind={note.kind}>{note.text}</Notice> : null}
          {p.status === "processing" && nowMs && nowMs - Date.parse(p.updatedAt) > 12 * 60_000 ? (
            <Notice kind="err">
              Có vẻ lần dựng bị kẹt (hơn 12 phút không tiến triển).{" "}
              <button type="button" disabled={busy} onClick={() => void act({ action: "reset" }, "Đã dừng — bấm ✨ Dựng lại.")} className="ml-1 rounded-md bg-[#ff8a8a] px-2 py-0.5 text-[12px] font-bold text-[#2d1517]">
                Dừng &amp; dựng lại
              </button>
            </Notice>
          ) : null}
          {p.status === "failed" && p.error && script ? (
            <Notice kind="err">
              <span title={p.error}>
                Lần dựng trước bị lỗi: {friendlyAvError(p.error).text} {friendlyAvError(p.error).next}
              </span>
            </Notice>
          ) : null}
          {p.status === "in_review" && !d.perms.approve ? <Notice kind="warn">Video đang chờ duyệt{p.submittedBy && name.get(p.submittedBy) ? ` (gửi bởi ${name.get(p.submittedBy)})` : ""}. Nếu chat sửa tiếp, video sẽ quay về “Chờ nhân viên sửa” và phải gửi duyệt lại.</Notice> : null}
          {p.status === "ready" && p.reviewNote ? <Notice kind="warn">Người duyệt trả lại: {p.reviewNote}</Notice> : null}
          {script && !canExport ? <Notice kind="warn">Video cần được duyệt trước khi xuất MP4.</Notice> : null}
        </div>
      ) : null}

      {/* CHƯA DỰNG / ĐANG DỰNG: màn chuẩn bị — footage · nói cho AI biết · AI dựng */}
      {/* chưa có kịch bản: phòng dựng (thả footage · nhắn AI · bấm Dựng) — đang dựng thì xem các AI làm việc ngay tại chỗ */}
      {!script ? <AvSetup d={d} busy={busy} onReload={() => void reload()} onBuild={(v) => void build(v)} /> : null}

      {/* ĐÃ CÓ KỊCH BẢN: thư viện trái · màn xem · bảng sửa · timeline */}
      {script && tl ? (
        <>
          <div className="grid xl:h-[min(680px,calc(100dvh_-_330px))] xl:min-h-[560px] xl:grid-cols-[52px_220px_minmax(0,1fr)_340px] 2xl:grid-cols-[52px_250px_minmax(0,1fr)_370px]">
            <Rail left={left} onLeft={setLeft} onTab={setTab} />

            <aside className={`${DK.panel} order-3 border-t xl:order-none xl:block xl:border-r xl:border-t-0 ${mView === "library" ? "" : "hidden"}`}>
              <div className="flex gap-1 border-b border-[#232836] px-2 py-1.5 xl:hidden">
                {(["scenes", "media", "music"] as const).map((m) => (
                  <button key={m} type="button" onClick={() => setLeft(m)} className={`rounded-md px-2.5 py-1 text-[12px] font-semibold ${left === m ? "bg-[#1b2030] text-[#e7eaf0]" : "text-[#646d80]"}`}>
                    {m === "scenes" ? "Cảnh" : m === "media" ? "Footage" : "Nhạc"}
                  </button>
                ))}
              </div>
              <div className="h-[min(520px,60dvh)] xl:h-full">
                {left === "scenes" ? <ScenesPanel script={script} tl={tl} frame={frame} summary={cutSummary(script)} onSeek={seek} /> : null}
                {left === "media" ? <MediaPanel footage={d.footage} script={script} tl={tl} onSeek={seek} onRemove={editable && !busy && !chatBusy ? (fid, sid, used, fname) => void removeMedia(fid, sid, used, fname) : undefined} onReorder={editable && !busy && !chatBusy ? (ids) => void reorderFootage(ids) : undefined} /> : null}
                {left === "music" ? <MusicPanel library={d.library} script={script} editable={editable && !busy && !chatBusy} onApply={applyTweak} frameMs={(frame * 1000) / tl.fps} onReload={reload} /> : null}
              </div>
            </aside>

            {/* MÀN XEM */}
            <section className="order-1 flex min-h-0 min-w-0 flex-col bg-[radial-gradient(ellipse_at_50%_30%,#141824,#0b0d12_70%)] xl:order-none">
              <div className="flex flex-wrap items-center gap-2 px-4 py-2 text-[12px] text-[#9aa3b5]">
                <span className="font-mono text-[13px] font-semibold tabular-nums text-[#e7eaf0]">
                  {fmtClock((frame * 1000) / tl.fps)} <span className="text-[#646d80]">/ {fmtClock(tl.totalMs)}</span>
                </span>
                <span className="ml-auto" />
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input type="checkbox" checked={compare !== null} onChange={(e) => setCompare(e.target.checked ? 0.5 : null)} className="accent-[#f59e0b]" />
                  Trước / sau
                </label>
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input type="checkbox" checked={showSafe} onChange={(e) => setShowSafe(e.target.checked)} className="accent-[#4f8cff]" />
                  Vùng an toàn
                </label>
                {lastRender?.url ? (
                  <a href={lastRender.url} download className="rounded-md border border-[#1f4d33] bg-[#10291c] px-2 py-0.5 text-[11.5px] font-semibold text-[#4ade80]">
                    ⬇ MP4 đã xuất (v{lastRender.version})
                  </a>
                ) : null}
              </div>
              <div className={`flex min-h-0 flex-1 flex-col items-center justify-center gap-4 px-4 pb-4 ${vertical ? "lg:flex-row lg:items-stretch" : "2xl:flex-row 2xl:items-stretch"}`}>
                <div ref={stageRef} className={`relative w-full shrink-0 self-center ${vertical ? "max-w-[min(300px,72vw)] sm:max-w-[300px] 2xl:max-w-[330px]" : aspect === "1:1" ? "max-w-[min(440px,92vw)]" : "max-w-[min(720px,100%)]"}`}>
                  <AvPlayer script={shown ?? script} assets={d.assets} showSafe={showSafe && compare === null} playerRef={playerRef} onFrame={setFrame} compare={compare} onCompare={setCompare} />
                  <ProgramCursors ops={ops} step={rp.step} running={rp.running} script={script} />
                  {exportFail && !exp ? (
                    <div className="mt-2 grid gap-1.5 rounded-lg border border-[#7f1d1d] bg-[#2a1215] p-2.5 text-[12px] text-[#fca5a5]">
                      <span>{exportFail}</span>
                      <div className="flex gap-2">
                        <button type="button" className="rounded bg-[#a3e635] px-2.5 py-1 text-[11.5px] font-bold text-[#11151d]" onClick={() => void doExport()}>
                          Thử lại
                        </button>
                        <button type="button" className="rounded border border-[#2d3344] px-2.5 py-1 text-[11.5px] text-[#cdd3df]" onClick={() => setExportFail(null)}>
                          Đóng
                        </button>
                      </div>
                    </div>
                  ) : null}
                  {exp ? (
                    <div className="absolute inset-x-[-14px] bottom-10 z-30 grid gap-1.5 rounded-xl border border-[#2d3344] bg-[#12151c]/95 p-3 shadow-[0_20px_60px_rgba(0,0,0,.7)] backdrop-blur">
                      <div className="flex items-center gap-2">
                        <b className="text-[13px] text-[#e7eaf0]">
                          Đang xuất <span className="font-mono text-[#8db4ff]">{p.title.replace(/[^\p{L}\p{N} _-]+/gu, "").trim().slice(0, 24) || "video"}.mp4</span>
                        </b>
                        <span className="ml-auto font-mono text-[12px] tabular-nums text-[#a3e635]">{Math.round(exp.ratio * 100)}%</span>
                      </div>
                      <span className="font-mono text-[10.5px] text-[#8a93a6]">{sizeLabel} · H.264 · 30 fps · chữ & phụ đề in sẵn</span>
                      <div className="h-1.5 overflow-hidden rounded-full bg-[#1f2533]">
                        <div className="h-full rounded-full bg-[#a3e635] transition-[width]" style={{ width: `${Math.round(exp.ratio * 100)}%` }} />
                      </div>
                      <div className="flex items-center gap-2 text-[11px] text-[#9aa3b5]">
                        <span className="min-w-0 flex-1 truncate">{exp.phase}</span>
                        <button type="button" className="rounded border border-[#2d3344] px-2 text-[11px] font-semibold text-[#e7eaf0]" onClick={() => abortRef.current?.abort()}>
                          Dừng
                        </button>
                      </div>
                    </div>
                  ) : null}
                  {script.sources.some((s) => !d.assets.sources[s.id]) ? <p className="mt-2 text-center text-[11.5px] text-[#fca5a5]">Footage gốc đã bị xoá theo hạn lưu trữ — vẫn xem được kịch bản nhưng không xem / xuất lại video.</p> : null}
                </div>
                <div className="hidden w-full min-w-0 max-w-[340px] content-start gap-2.5 overflow-y-auto md:grid lg:w-[240px] 2xl:w-[280px]">
                  {wide ? <Scopes getSource={programSource} full /> : null}
                  <SwarmPanel ops={ops} step={rp.step} running={rp.running} onPlay={startReplay} onStop={() => setRp((r) => ({ ...r, running: false }))} onFinish={() => setRp({ step: ops.length - 1, running: false })} />
                  <ActivityLog versions={d.versions} current={p.currentVersion} users={d.users} />
                </div>
              </div>
            </section>

            {/* BẢNG SỬA */}
            <aside data-av-right className={`${DK.panel} order-2 h-[min(640px,64dvh)] grid-rows-[auto_minmax(0,1fr)] border-t xl:order-none xl:grid xl:h-auto xl:border-l xl:border-t-0 ${mView === "edit" || mView === "team" ? "grid" : "hidden"}`}>
              <div className="flex overflow-x-auto overflow-y-hidden border-b border-[#232836] px-1.5 [scrollbar-width:none]">{TABS.filter(([k]) => pro || SIMPLE_TABS.has(k) || k === tab).map(([k, label]) => tabBtn(k, label))}
                <button type="button" onClick={() => proWrite(!pro)} title={pro ? "Ẩn bớt công cụ chuyên sâu" : "Hiện đủ công cụ: màu, bàn trộn, hiệu ứng, thuộc tính clip, sửa phụ đề, bộ não, nhật ký AI"} className="ml-auto shrink-0 whitespace-nowrap px-2.5 pb-2.5 pt-3 text-[11.5px] font-semibold text-[#8db4ff] hover:text-[#cfd5e1]">
                  {pro ? "◂ Đơn giản" : "Chuyên sâu ▸"}
                </button>
              </div>
              <div className="min-h-0 overflow-hidden [&>*]:h-full">
                {tab === "texts" ? <TextsPanel key={textsKey} onDirty={setTextsDirty} script={script} tl={tl} editable={editable && !busy && !chatBusy} onApply={applyTweak} onSeekMs={(ms) => seek(Math.round((ms * tl.fps) / 1000))} onWords={() => setTab("words")} /> : null}
                {tab === "color" ? <ColorSuite key={p.currentVersion} script={script} editable={editable && !busy && !chatBusy} onApply={applyTweak} /> : null}
                {tab === "mixer" ? (
                  <div className="grid content-start gap-2.5 overflow-y-auto p-3">
                    <AvMixer script={script} tl={tl} frame={frame} editable={editable && !busy && !chatBusy} onApply={applyTweak} />
                    <p className="text-[11px] leading-4 text-[#7f889b]">Cột đo chạy theo khung đang xem — bấm ▶ để nghe và nhìn mức giọng / nhạc / hiệu ứng âm thanh. Kéo cần rồi thả để lưu phiên bản mới.</p>
                  </div>
                ) : null}
                {tab === "clip" ? <ClipInspector script={script} tl={tl} sel={sel} names={names} frame={frame} editable={editable && !busy && !chatBusy} onScenes={applyScenes} onApply={applyTweak} onWords={() => setTab("words")} onTexts={() => setTab("texts")} /> : null}
                {tab === "swarm" ? <SwarmDesk script={script} ops={ops} step={rp.step} running={rp.running} meter={<MixMeter script={script} tl={tl} frame={frame} />} /> : null}
                {tab === "fx" ? <EffectsPanel key={p.currentVersion} script={script} tl={tl} names={names} hasMusic={Boolean(script.audio.music && d.assets.music)} editable={editable && !chatBusy} busy={busy} onApply={applyTweak} onBeats={() => void syncBeats()} onChat={(m) => { setTab("chat"); void send(m); }} /> : null}
                {tab === "sample" ? <SamplePanel projectId={id} editable={editable && !busy} busy={chatBusy} onRebuild={(m) => { setTab("chat"); void send(m, [], { house: true }); }} /> : null}
                {tab === "grow" ? <GrowPanel projectId={id} editable={editable && !busy && !chatBusy} onChat={(m) => { setTab("chat"); void send(m); }} /> : null}
                {tab === "chat" ? <ChatPanel chat={d.chat} busy={chatBusy} editable={editable && !busy} onSend={(m, files) => send(m, files)} /> : null}
                {tab === "words" ? <SubEditPanel key={p.currentVersion} script={script} busy={busy || chatBusy || !editable} onApply={applyTweak} onSeekMs={(ms) => seek(Math.round((ms * tl.fps) / 1000))} /> : null}
                {tab === "brain" ? <BrainPanel projectId={id} /> : null}
                {tab === "audio" ? <AudioPanel key={p.currentVersion} script={script} library={d.library} busy={busy || chatBusy || !editable} onApply={applyTweak} /> : null}
                {tab === "caption" ? <CaptionPanel key={p.currentVersion} script={script} busy={busy || chatBusy || !editable} onApply={applyTweak} /> : null}
                {tab === "brand" ? <BrandPanel key={p.currentVersion} script={script} logoRef={p.brand.logoRef} busy={busy || chatBusy || !editable} onApply={applyTweak} /> : null}
                {tab === "versions" ? <VersionsPanel versions={d.versions} current={p.currentVersion} users={d.users} busy={busy || chatBusy} editable={editable} onRestore={(v) => void act({ action: "restore", version: v }, `Đã quay về phiên bản ${v}.`)} /> : null}
              </div>
            </aside>
          </div>

          <div className={`border-t border-[#232836] p-2 md:block [&>div]:rounded-lg ${mView === "timeline" ? "" : "hidden"}`}>
            <StudioTimeline
              script={script}
              tl={tl}
              frame={frame}
              names={names}
              editable={editable && !busy && !chatBusy}
              sel={sel}
              onSelect={(s) => {
                setSel(s);
                if (s) {
                  setTab("clip");
                  // máy tính bảng / điện thoại: mở ngay bảng sửa của khối vừa chọn
                  setMView("edit");
                }
              }}
              onSeek={seek}
              onScenes={applyScenes}
              onApply={applyTweak}
              onToggle={() => playerRef.current?.toggle()}
              replay={rp.running ? { ops, step: rp.step } : null}
            />
          </div>
          <DragGhosts ops={ops} step={rp.step} running={rp.running} totalMs={tl.totalMs} clipOf={clipOf} />

          {/* máy tính: thanh trạng thái đội AI dưới cùng */}
          <div className="sticky bottom-0 z-30 hidden px-2 pb-2 xl:block">
            <AgentsLiveBar live={rp.running} tasks={rp.running ? rp.step + 1 : ops.length} current={rp.running ? ops[rp.step] : null} />
          </div>

          {/* máy tính bảng / điện thoại: trạng thái đội AI + thanh tab đáy (nút to, bấm bằng ngón tay) */}
          <div className="fixed inset-x-0 bottom-0 z-40 grid gap-1.5 border-t border-[#232836] bg-[#0b0d12] px-2 pb-[max(8px,env(safe-area-inset-bottom))] pt-1.5 xl:hidden" style={{ bottom: "var(--tabbar-h, 0px)" }}>
            <AgentsLiveBar live={rp.running} tasks={rp.running ? rp.step + 1 : ops.length} current={rp.running ? ops[rp.step] : null} />
            <nav className="grid grid-cols-5 gap-1 md:grid-cols-4">
              {(
                [
                  ["chat", "💬", "Chat AI"],
                  ["edit", "✂", "Sửa"],
                  ["timeline", "🎞", "Timeline"],
                  ["library", "📁", "Thư viện"],
                  ["team", "🤖", "Đội AI"],
                ] as const
              ).map(([k, icon, label]) => {
                const on = k === "chat" ? mView === "edit" && tab === "chat" : k === "edit" ? mView === "edit" && tab !== "chat" : mView === k;
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      if (k === "chat") {
                        setMView("edit");
                        setTab("chat");
                      } else if (k === "edit") {
                        setMView("edit");
                        if (tab === "chat" || tab === "swarm") setTab("clip");
                      } else if (k === "team") {
                        setMView("team");
                        setTab("swarm");
                      } else setMView(k);
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    className={`grid min-h-[48px] place-items-center rounded-lg text-[11px] font-semibold ${k === "timeline" ? "md:hidden" : ""} ${on ? "bg-[#16213a] text-white" : "text-[#8a93a6]"}`}
                  >
                    <span className="text-[17px] leading-none">{icon}</span>
                    {label}
                  </button>
                );
              })}
            </nav>
          </div>
        </>
      ) : null}
    </div>
  );
}
