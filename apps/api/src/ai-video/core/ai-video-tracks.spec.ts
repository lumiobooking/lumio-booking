
import { parseEditScript, type EditScript } from "./script";
import { buildTracks, editScenes } from "./tracks";

const base = (): EditScript => {
  const raw = {
    meta: { schemaVersion: 1, fps: 30, width: 1080, height: 1920, language: "vi", targetSec: 30, title: "t" },
    sources: [
      { id: "a", footageId: "fa", kind: "footage", durationMs: 20000 },
      { id: "b", footageId: "fb", kind: "footage", durationMs: 8000 },
    ],
    scenes: [
      { id: "s1", role: "hook", label: "Mở", layout: "full", clips: [{ sourceId: "a", inMs: 1000, outMs: 4000 }] },
      { id: "s2", role: "body", label: "Thân", layout: "full", clips: [{ sourceId: "a", inMs: 6000, outMs: 10000 }] },
    ],
    removed: [],
    captions: { enabled: true, style: { preset: "bold_pop", font: "Be Vietnam Pro", sizeScale: 1, emphasisScale: 1.25, position: "bottom", color: "#FFFFFF", highlightColor: "#FDE047", uppercase: true, maxWordsPerLine: 4 }, keywords: [], fixes: [], words: [{ text: "xin", sourceId: "a", startMs: 1200, endMs: 1500, emphasis: false }, { text: "chào", sourceId: "a", startMs: 6200, endMs: 6600, emphasis: true }] },
    audio: { voiceVolume: 1, music: null, sfx: [{ assetId: "builtin:pop", atMs: 500, volume: 0.6 }] },
    overlays: { logo: null, hook: { text: "Hook", durationMs: 2000 } },
    cta: { enabled: true, headline: "ĐẶT LỊCH", subline: "", phone: "", address: "", durationMs: 2000 },
    brand: { name: "x", primary: "#1E77D8", secondary: "#FDE047", font: "Be Vietnam Pro" },
    notes: "",
  };
  const r = parseEditScript(raw);
  if (!r.ok) throw new Error(r.issues.join("; "));
  return r.script;
};

describe("timeline nhiều lớp (Studio)", () => {
  it("dựng đủ 7 lớp, đúng mốc thời gian xuất ra", () => {
    const t = buildTracks(base(), { a: "take1.mp4" });
    expect(t.map((x) => x.key)).toEqual(["video", "broll", "text", "caption", "voice", "music", "sfx"]);
    const v = t[0].items;
    expect(v.map((x) => [x.startMs, x.endMs])).toEqual([[0, 3000], [3000, 7000], [7000, 9000]]);
    expect(v[1].ref).toEqual({ scene: 1, clip: 0 });
    expect(t[2].items[0].ref.hook).toBe(true);
    expect(t[4].items).toHaveLength(2); // 2 từ trong đoạn giữ
    expect(t[6].items[0].startMs).toBe(500);
  });
  it("cắt đôi tại đầu phát", () => {
    const r = editScenes(base(), { kind: "split", atMs: 4000 });
    expect(r.ok && r.scenes[1].clips.map((c) => [c.inMs, c.outMs])).toEqual([[6000, 7000], [7000, 10000]]);
    expect(editScenes(base(), { kind: "split", atMs: 3050 }).ok).toBe(false); // sát mép
  });
  it("xén / kéo dài mép, không chồng đoạn khác cùng footage", () => {
    const longer = editScenes(base(), { kind: "trim", scene: 0, clip: 0, edge: "out", deltaMs: 5000 });
    expect(longer.ok && longer.scenes[0].clips[0].outMs).toBe(6000); // chạm đầu đoạn sau
    const shorter = editScenes(base(), { kind: "trim", scene: 1, clip: 0, edge: "in", deltaMs: 1000 });
    expect(shorter.ok && shorter.scenes[1].clips[0].inMs).toBe(7000);
    expect(editScenes(base(), { kind: "trim", scene: 0, clip: 0, edge: "in", deltaMs: -5000 }).ok && true).toBe(true);
  });
  it("xoá đoạn / B-roll", () => {
    const del = editScenes(base(), { kind: "delete", scene: 0, clip: 0 });
    expect(del.ok && del.scenes.length).toBe(1);
    const br = editScenes(base(), { kind: "broll", scene: 1, clip: 0, visual: { sourceId: "b", inMs: 7000 } });
    expect(br.ok && br.scenes[1].clips[0].visual).toEqual({ sourceId: "b", inMs: 4000 }); // không lố cuối footage b
    expect(editScenes(base(), { kind: "broll", scene: 1, clip: 0, visual: { sourceId: "a", inMs: 0 } }).ok).toBe(false);
  });
});
// Drawing-engine checks (colour grade, transitions, beats, stabiliser, springs) live with the web engine.
