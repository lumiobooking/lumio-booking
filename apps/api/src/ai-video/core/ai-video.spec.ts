
import { analyzeTranscript, isFiller, normToken, type TWord } from "./analyze";
import { runDirector, type DirectorInput, type LlmJson } from "./director";
import { applyTweak, lookOf, materialize, scriptToPlan, type MaterializeCtx } from "./materialize";
import { aiPlanSchema, parseEditScript, type AiPlan, type EditScript } from "./script";
import { buildCallouts, buildCaptionChunks, buildSecondLines, buildTimeline, musicVolumeAt, outputMsOf, segmentAt } from "./timeline";

/** Lời nói mẫu: mỗi phần tử [chữ, bắt đầu ms, kết thúc ms] */
const W = (rows: Array<[string, number, number]>): TWord[] => rows.map(([text, startMs, endMs]) => ({ text, startMs, endMs }));

const WORDS = W([
  ["Xin", 500, 700],
  ["chào", 720, 1000],
  ["ờ", 1100, 1300],
  ["cả", 1400, 1600],
  ["nhà", 1620, 2000],
  // im lặng 2000 -> 3500
  ["bộ", 3500, 3700],
  ["nail", 3720, 4000],
  ["này", 4020, 4300],
  ["này", 4350, 4600],
  ["bền", 4650, 4900],
  ["3", 4920, 5100],
  ["tuần.", 5120, 5500],
]);

const ctx = (over: Partial<MaterializeCtx> = {}): MaterializeCtx => ({
  sources: [{ id: "src1", footageId: "f1", durationMs: 6000, words: WORDS }],
  language: "vi",
  targetSec: 30,
  brand: { name: "Orchid's Nail", primary: "#9D174D", secondary: "#FBCFE8", font: "Be Vietnam Pro", logoRef: "sb:logos/2026-11/abc.png", phone: "(626) 766-6983", address: "1121 Grand Ave", cta: "Đặt lịch hôm nay" },
  library: { music: new Set(["m1"]), sfx: new Set(["x1"]) },
  ...over,
});

const plan = (over: Partial<AiPlan> = {}): AiPlan => ({
  title: "Nail bền 3 tuần",
  hookText: "Bền 3 tuần?",
  scenes: [
    { role: "hook", label: "Chào", clips: [{ source: 0, startMs: 420, endMs: 1050 }, { source: 0, startMs: 1340, endMs: 2100 }] },
    { role: "outro", label: "Lợi ích", clips: [{ source: 0, startMs: 3420, endMs: 5600 }] },
  ],
  keywords: ["3 tuần", "bền"],
  captionFixes: [{ from: "nail", to: "Nail" }],
  caption: { enabled: true, preset: "bold_pop", position: "bottom", sizeScale: 1.1, uppercase: true, maxWordsPerLine: 3 },
  music: { assetId: "m1", volume: 0.6 },
  sfx: [{ assetId: "x1", atMs: 100 }],
  logo: { show: true, position: "tr", scale: 0.16 },
  cta: { enabled: true, headline: "", subline: "Giảm 10% khách mới", durationMs: 3000 },
  callouts: [],
  subtitles2: [],
  montage: false,
  dropRanges: [],
  voiceVolume: 1,
  look: { preset: "none", brightness: 1, contrast: 1, saturation: 1 },
  stickers: [],
  particles: [],
  enhance: { sharpen: 0, denoise: 0, stabilize: false, voice: false, strong: false },
  notes: "Đã cắt 1 khoảng im lặng và 1 từ đệm.",
  ...over,
});

type PlanCallout = AiPlan["callouts"][number];
const callout = (over: Partial<PlanCallout> = {}): PlanCallout => ({ source: 0, startMs: 500, endMs: 1900, kicker: "Xin", main: "chào cả nhà", sub: "", style: "outline", position: "bottom", behind: false, ...over });

const built = (): EditScript => {
  const r = materialize(plan(), ctx());
  if (!r.ok) throw new Error(r.issues.join("; "));
  return r.script;
};

describe("AI Video — phân tích lời nói", () => {
  it("nhận ra từ đệm và chuẩn hoá từ", () => {
    expect(isFiller("Ờ,")).toBe(true);
    expect(isFiller("um")).toBe(true);
    expect(isFiller("ạ")).toBe(false);
    expect(normToken("Tuần.")).toBe("tuần");
  });

  it("tìm im lặng, từ đệm, từ lặp và gợi ý đoạn giữ không chồng nhau", () => {
    const a = analyzeTranscript({ sourceId: "src1", durationMs: 6000, words: WORDS });
    expect(a.fillers).toEqual([2]);
    expect(a.repeats).toEqual([7]);
    expect(a.silences.some((s) => s.inMs === 2000 && s.outMs === 3500)).toBe(true);
    expect(a.silences[0]).toEqual({ inMs: 0, outMs: 500 });
    expect(a.keep.length).toBe(3);
    for (let i = 1; i < a.keep.length; i++) expect(a.keep[i].inMs >= a.keep[i - 1].outMs).toBe(true);
    expect(a.keep[0].inMs).toBe(410);
    expect(a.keep[a.keep.length - 1].outMs).toBe(5590);
  });

  it("file không có lời nói -> cả file là im lặng", () => {
    const a = analyzeTranscript({ sourceId: "s", durationMs: 4000, words: [] });
    expect(a.keep).toEqual([]);
    expect(a.silences).toEqual([{ inMs: 0, outMs: 4000 }]);
  });
});

describe("AI Video — kế hoạch AI -> kịch bản dựng", () => {
  it("dựng kịch bản hợp lệ: phụ đề theo từ, bỏ từ đệm, tô từ khoá, sửa chữ", () => {
    const s = built();
    expect(s.meta.fps).toBe(30);
    expect(s.scenes.map((x) => x.id)).toEqual(["s1", "s2"]);
    const texts = s.captions.words.map((w) => w.text);
    expect(texts).not.toContain("ờ");
    expect(texts).toContain("Nail");
    const emph = s.captions.words.filter((w) => w.emphasis).map((w) => w.text);
    expect(emph).toEqual(["bền", "3", "tuần."]);
    expect(s.cta.headline).toBe("Đặt lịch hôm nay");
    expect(s.cta.phone).toBe("(626) 766-6983");
    expect(s.overlays.logo?.ref).toBe("sb:logos/2026-11/abc.png");
    expect(s.audio.music?.duckVolume).toBeLessThan(s.audio.music?.volume ?? 0);
  });

  it("ghi lại đoạn đã cắt kèm lý do", () => {
    const s = built();
    const reasons = s.removed.map((r) => `${r.inMs}-${r.outMs}:${r.reason}`);
    expect(reasons).toContain("0-420:silence");
    expect(reasons).toContain("1050-1340:filler");
    expect(reasons).toContain("2100-3420:silence");
  });

  it("nhạc / hiệu ứng không có trong thư viện -> BỎ đi, video vẫn dựng (ghi chú báo lại)", () => {
    const r = materialize(plan({ music: { assetId: "khong-co", volume: 0.5 } }), ctx());
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.script.audio.music).toBeNull();
      expect(r.script.notes).toContain("bỏ nhạc nền");
    }
    const r2 = materialize(plan({ sfx: [{ assetId: "zzz", atMs: 0 }] }), ctx());
    expect(r2.ok).toBe(true);
    if (r2.ok) expect(r2.script.audio.sfx.some((x) => x.assetId === "zzz")).toBe(false);
  });

  it("TỰ SỬA: footage không tồn tại -> bỏ đoạn; đoạn chồng nhau -> chia đôi chỗ chồng; đoạn vượt thời lượng -> kéo về cuối file", () => {
    // chỉ có đoạn chỉ tới footage không có -> không còn gì để dựng -> báo lỗi
    const bad1 = materialize(plan({ scenes: [{ role: "hook", label: "x", clips: [{ source: 3, startMs: 0, endMs: 1000 }] }] }), ctx());
    expect(bad1.ok).toBe(false);
    if (!bad1.ok) expect(bad1.issues.join(" ")).toContain("không còn đoạn hợp lệ");
    const r2 = materialize(plan({ scenes: [{ role: "hook", label: "x", clips: [{ source: 0, startMs: 400, endMs: 2000 }, { source: 0, startMs: 1500, endMs: 3000 }] }] }), ctx());
    expect(r2.ok).toBe(true);
    if (r2.ok) {
      const [a, b] = r2.script.scenes[0].clips;
      expect(a.outMs).toBeLessThanOrEqual(b.inMs);
      expect(r2.script.notes).toContain("chồng");
    }
    const r3 = materialize(plan({ scenes: [{ role: "hook", label: "x", clips: [{ source: 0, startMs: 400, endMs: 9000 }] }] }), ctx());
    expect(r3.ok).toBe(true);
    if (r3.ok) expect(r3.script.scenes[0].clips[0].outMs).toBe(6000);
  });

  it("mốc cuối lố nhẹ so với thời lượng file được kéo về cuối file", () => {
    const r = materialize(plan({ scenes: [{ role: "hook", label: "x", clips: [{ source: 0, startMs: 3420, endMs: 6200 }] }] }), ctx());
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.script.scenes[0].clips[0].outMs).toBe(6000);
  });

  it("đổi qua lại kịch bản <-> kế hoạch gọn không mất thông tin cắt", () => {
    const s = built();
    const again = materialize({ ...scriptToPlan(s), notes: "x" }, ctx({ base: s }));
    expect(again.ok).toBe(true);
    if (again.ok) {
      expect(again.script.scenes).toEqual(s.scenes);
      expect(again.script.captions.words).toEqual(s.captions.words);
    }
  });
});

describe("AI Video — schema kịch bản dựng (chặt chẽ)", () => {
  it("nhận kịch bản hợp lệ", () => {
    expect(parseEditScript(built()).ok).toBe(true);
  });

  it("từ chối trường lạ, màu sai, thiếu trường", () => {
    const s = built();
    expect(parseEditScript({ ...s, hack: 1 }).ok).toBe(false);
    expect(parseEditScript({ ...s, brand: { ...s.brand, primary: "red" } }).ok).toBe(false);
    const { cta: _cta, ...missing } = s;
    void _cta;
    expect(parseEditScript(missing).ok).toBe(false);
  });

  it("từ chối phụ đề nằm ngoài đoạn được giữ", () => {
    const s = built();
    const r = parseEditScript({ ...s, captions: { ...s.captions, words: [...s.captions.words, { text: "lạc", sourceId: "src1", startMs: 2500, endMs: 2700, emphasis: false }] } });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues.join(" ")).toContain("ngoài các đoạn được giữ");
  });

  it("từ chối đoạn có inMs >= outMs và nguồn không tồn tại", () => {
    const s = built();
    expect(parseEditScript({ ...s, scenes: [{ ...s.scenes[0], clips: [{ sourceId: "src1", inMs: 2000, outMs: 2000 }] }] }).ok).toBe(false);
    expect(parseEditScript({ ...s, scenes: [{ ...s.scenes[0], clips: [{ sourceId: "khac", inMs: 0, outMs: 1000 }] }] }).ok).toBe(false);
  });

  it("chỉnh tay hợp lệ thì nhận, sai thì từ chối và không đổi bản gốc", () => {
    const s = built();
    const ok = applyTweak(s, { captionStyle: { sizeScale: 1.4 }, cta: { headline: "Gọi ngay" } });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.script.captions.style.sizeScale).toBe(1.4);
      expect(ok.script.cta.headline).toBe("Gọi ngay");
    }
    const bad = applyTweak(s, { captionStyle: { sizeScale: 9 } });
    expect(bad.ok).toBe(false);
    expect(s.captions.style.sizeScale).toBe(1.1);
  });
});

describe("AI Video — dòng thời gian", () => {
  it("quy đổi footage gốc -> dòng thời gian xuất ra theo khung hình", () => {
    const s = built();
    const tl = buildTimeline(s);
    expect(tl.segments.length).toBe(3);
    expect(tl.segments[0].startFrame).toBe(0);
    expect(tl.segments[1].startFrame).toBe(tl.segments[0].frames);
    expect(tl.speechFrames).toBe(tl.segments.reduce((n, x) => n + x.frames, 0));
    expect(tl.ctaFrames).toBe(90);
    expect(tl.totalFrames).toBe(tl.speechFrames + 90);
    expect(outputMsOf(tl, "src1", 420)).toBe(0);
    expect(outputMsOf(tl, "src1", 2500)).toBe(null);
    expect(outputMsOf(tl, "src1", 1340)).toBe(tl.segments[1].outStartMs);
  });

  it("gom phụ đề thành dòng, không đè nhau, không vượt số từ tối đa", () => {
    const s = built();
    const chunks = buildCaptionChunks(s);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) expect(c.words.length <= 3).toBe(true);
    for (let i = 1; i < chunks.length; i++) expect(chunks[i].startMs >= chunks[i - 1].endMs).toBe(true);
    expect(chunks[chunks.length - 1].words.map((w) => w.text).join(" ")).toContain("tuần");
    expect(buildCaptionChunks({ ...s, captions: { ...s.captions, enabled: false } })).toEqual([]);
  });

  it("nhạc nhỏ khi có lời nói, to lên ở màn kêu gọi, fade đầu cuối", () => {
    const s = built();
    const tl = buildTimeline(s);
    const m = { volume: 0.6, duckVolume: 0.18, fadeInMs: 400, fadeOutMs: 900 };
    expect(musicVolumeAt(0, tl, m)).toBe(0);
    expect(musicVolumeAt(40, tl, m)).toBeCloseTo(0.18, 5);
    expect(musicVolumeAt(tl.speechFrames + 20, tl, m)).toBeCloseTo(0.6, 5);
    expect(musicVolumeAt(tl.totalFrames, tl, m)).toBe(0);
  });
});

describe("AI Video — chat sửa (AI trả JSON, có thử lại, không lưu bản hỏng)", () => {
  const input = (over: Partial<DirectorInput> = {}): DirectorInput => ({
    mode: "initial",
    template: { name: "Người nói trước camera", stylePrompt: "Nhịp nhanh", structure: { hook: "câu mạnh" } },
    brief: "",
    ctx: ctx(),
    library: { music: [{ id: "m1", title: "Sunny Pop", moods: ["vui"], industries: ["nail"], durationMs: 32000 }], sfx: [{ id: "x1", title: "whoosh" }] },
    ...over,
  });
  const llmOf = (answers: unknown[]) => {
    const calls: Array<{ system: string; user: string }> = [];
    const llm: LlmJson = async ({ system, user }) => {
      calls.push({ system, user });
      const a = answers[Math.min(calls.length - 1, answers.length - 1)];
      if (a instanceof Error) throw a;
      return { json: a, tokensIn: 100, tokensOut: 50, model: "test-model" };
    };
    return { llm, calls };
  };

  it("lần đầu hợp lệ -> trả kịch bản, 1 lượt gọi", async () => {
    const { llm, calls } = llmOf([plan()]);
    const r = await runDirector(input(), llm);
    expect(r.ok).toBe(true);
    expect(r.attempts).toBe(1);
    expect(calls.length).toBe(1);
    expect(calls[0].user).toContain("0|500|700|Xin");
    expect(calls[0].user).toContain("m1 | Sunny Pop");
  });

  it("JSON sai -> gửi lỗi cho AI và thử lại -> lần 2 hợp lệ", async () => {
    // không còn đoạn hợp lệ nào (footage không có) -> lỗi thật -> gửi lại cho AI sửa
    const broken = plan({ scenes: [{ role: "hook", label: "x", clips: [{ source: 9, startMs: 400, endMs: 2000 }] }] });
    const { llm, calls } = llmOf([broken, plan()]);
    const r = await runDirector(input(), llm);
    expect(r.ok).toBe(true);
    expect(r.attempts).toBe(2);
    expect(calls[1].user).toContain("KHÔNG HỢP LỆ");
    expect(calls[1].user).toContain("không còn đoạn hợp lệ");
    expect(r.tokensIn).toBe(200);
  });

  it("sai 3 lần liên tiếp -> báo lỗi, không có kịch bản nào được trả", async () => {
    const { llm, calls } = llmOf([{ khong: "dung schema" }]);
    const r = await runDirector(input(), llm);
    expect(r.ok).toBe(false);
    expect(calls.length).toBe(3);
    if (!r.ok) expect(r.issues.length).toBeGreaterThan(0);
    expect("script" in r).toBe(false);
  });

  it("AI lỗi mạng cả 3 lần -> báo lỗi rõ ràng", async () => {
    const { llm } = llmOf([new Error("timeout")]);
    const r = await runDirector(input(), llm);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues[0]).toContain("timeout");
  });

  it("chat sửa: gửi kế hoạch hiện tại + bảng quy đổi + yêu cầu; giữ kiểu phụ đề cũ", async () => {
    const current = built();
    const tweaked = applyTweak(current, { captionStyle: { highlightColor: "#FF0000" } });
    if (!tweaked.ok) throw new Error("tweak");
    const edited = { ...scriptToPlan(tweaked.script), caption: { ...scriptToPlan(tweaked.script).caption, sizeScale: 1.5 }, notes: "Đã tăng cỡ phụ đề." };
    const { llm, calls } = llmOf([edited]);
    const r = await runDirector(input({ mode: "edit", current: tweaked.script, request: "phụ đề to hơn" }), llm);
    expect(calls[0].user).toContain("KẾ HOẠCH HIỆN TẠI");
    expect(calls[0].user).toContain("BẢNG QUY ĐỔI");
    expect(calls[0].user).toContain("phụ đề to hơn");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.script.captions.style.sizeScale).toBe(1.5);
      expect(r.script.captions.style.highlightColor).toBe("#FF0000");
      expect(r.script.scenes).toEqual(current.scenes);
      expect(r.script.notes).toBe("Đã tăng cỡ phụ đề.");
    }
  });
});

describe("AI Video — cụm từ khoá 3 tầng, phóng hình, phụ đề hộp kem", () => {
  const withCallouts = (list: PlanCallout[], over: Partial<AiPlan> = {}): EditScript => {
    const r = materialize(plan({ callouts: list, ...over }), ctx());
    if (!r.ok) throw new Error(r.issues.join("; "));
    return r.script;
  };

  it("kịch bản cũ (không có cụm từ khoá, không có zoom) vẫn hợp lệ", () => {
    const s = built();
    expect(s.callouts).toBeUndefined();
    expect(s.scenes.every((sc) => sc.zoom === undefined)).toBe(true);
    expect(parseEditScript(s).ok).toBe(true);
    expect(buildCallouts(s)).toEqual([]);
  });

  it("giữ cụm hợp lệ, đánh mã k1.., gọn khoảng trắng; bỏ cụm rơi vào đoạn đã cắt và cụm không có chữ", () => {
    const s = withCallouts([
      callout({ kicker: "  Xin ", main: " chào   cả nhà " }),
      callout({ startMs: 2500, endMs: 3300, main: "trong im lặng" }),
      callout({ startMs: 4650, endMs: 5500, kicker: "", main: "   ", sub: "bỏ" }),
      callout({ startMs: 4650, endMs: 5500, kicker: "bền", main: "3 tuần", sub: "luôn", style: "gold", position: "top" }),
    ]);
    expect(s.callouts?.map((c) => [c.id, c.kicker, c.main, c.startMs])).toEqual([
      ["k1", "Xin", "chào cả nhà", 500],
      ["k2", "bền", "3 tuần", 4650],
    ]);
    expect(s.callouts?.[1]).toMatchObject({ style: "gold", position: "top", sub: "luôn", sourceId: "src1" });
    expect(parseEditScript(s).ok).toBe(true);
  });

  it("hai cụm chồng thời gian: rút ngắn cụm trước; quá sát nhau thì bỏ cụm sau", () => {
    const a = withCallouts([callout({ startMs: 3500, endMs: 5400, main: "bộ nail" }), callout({ startMs: 4650, endMs: 5500, main: "3 tuần" })]);
    expect(a.callouts?.map((c) => [c.main, c.startMs, c.endMs])).toEqual([
      ["bộ nail", 3500, 4650],
      ["3 tuần", 4650, 5550],
    ]);
    const b = withCallouts([callout({ startMs: 3500, endMs: 5400, main: "bộ nail" }), callout({ startMs: 3720, endMs: 5400, main: "nail này" })]);
    expect(b.callouts?.map((c) => c.main)).toEqual(["bộ nail"]);
  });

  it("thời lượng cụm được ép trong khoảng 0,9 – 6 giây", () => {
    const s = withCallouts([callout({ startMs: 500, endMs: 600 }), callout({ startMs: 3500, endMs: 60_000, main: "dài" })]);
    expect(s.callouts?.map((c) => c.endMs - c.startMs)).toEqual([900, 2500]);
  });

  it("schema từ chối cụm nằm ngoài đoạn giữ, cụm chồng nhau, cụm quá ngắn, kiểu lạ", () => {
    const s = withCallouts([callout()]);
    const c = s.callouts?.[0];
    if (!c) throw new Error("thiếu cụm");
    expect(parseEditScript({ ...s, callouts: [{ ...c, startMs: 2500, endMs: 3400 }] }).ok).toBe(false);
    expect(parseEditScript({ ...s, callouts: [c, { ...c, id: "k2", startMs: c.startMs + 100 }] }).ok).toBe(false);
    expect(parseEditScript({ ...s, callouts: [{ ...c, endMs: c.startMs + 100 }] }).ok).toBe(false);
    expect(parseEditScript({ ...s, callouts: [{ ...c, style: "neon" }] }).ok).toBe(false);
    expect(parseEditScript({ ...s, callouts: [{ ...c, main: "" }] }).ok).toBe(false);
    expect(parseEditScript({ ...s, callouts: [c, { ...c, startMs: 4650, endMs: 5500 }] }).ok).toBe(false); // trùng mã
  });

  it("quy đổi cụm từ khoá sang dòng thời gian xuất ra: đúng mốc, theo thứ tự, không chồng nhau", () => {
    const s = withCallouts([callout({ startMs: 4650, endMs: 5500, main: "3 tuần" }), callout()]);
    const tl = buildTimeline(s);
    const spans = buildCallouts(s, tl);
    expect(spans.map((c) => c.main)).toEqual(["chào cả nhà", "3 tuần"]);
    expect(spans[0].startMs).toBe(outputMsOf(tl, "src1", 500));
    expect(spans[1].startMs).toBe(outputMsOf(tl, "src1", 4650));
    for (let i = 1; i < spans.length; i++) expect(spans[i].startMs).toBeGreaterThanOrEqual(spans[i - 1].endMs);
    for (const c of spans) {
      expect(c.endMs).toBeGreaterThan(c.startMs);
      expect(c.endMs).toBeLessThanOrEqual((tl.speechFrames * 1000) / tl.fps + 1);
    }
  });

  it("phóng hình theo cảnh: giữ giá trị hợp lệ, bỏ 1, ép về tối đa 1.5; dòng thời gian mang theo zoom", () => {
    const base = plan();
    const s = withCallouts([], { scenes: [{ ...base.scenes[0], zoom: 1 }, { ...base.scenes[1], zoom: 3 }] });
    expect(s.scenes.map((sc) => sc.zoom)).toEqual([undefined, 1.5]);
    const z = withCallouts([], { scenes: [{ ...base.scenes[0], zoom: 1.123 }, base.scenes[1]] });
    expect(z.scenes[0].zoom).toBe(1.12);
    const tl = buildTimeline(z);
    expect(segmentAt(tl, 0)?.zoom).toBe(1.12);
    expect(segmentAt(tl, tl.speechFrames - 1)?.zoom).toBe(1);
    expect(segmentAt(tl, tl.speechFrames)).toBeNull();
  });

  it("kiểu phụ đề hộp kem được chấp nhận; kịch bản <-> kế hoạch gọn giữ nguyên cụm từ khoá và zoom", () => {
    const base = plan();
    const s = withCallouts([callout()], { caption: { ...base.caption, preset: "pill", position: "middle", uppercase: false }, scenes: [{ ...base.scenes[0], zoom: 1.15 }, base.scenes[1]] });
    expect(s.captions.style.preset).toBe("pill");
    const back = scriptToPlan(s);
    expect(back.callouts).toEqual([{ source: 0, startMs: 500, endMs: 1900, kicker: "Xin", main: "chào cả nhà", sub: "", style: "outline", position: "bottom", behind: false }]);
    expect(back.scenes.map((sc) => sc.zoom)).toEqual([1.15, 1]);
    const again = materialize({ ...back, notes: "x" }, ctx({ base: s }));
    expect(again.ok && again.script.callouts).toEqual(s.callouts);
    expect(again.ok && again.script.scenes).toEqual(s.scenes);
  });

  it("chỉnh tay cụm từ khoá: sửa chữ / xoá cụm thì nhận, chữ chính rỗng thì từ chối", () => {
    const s = withCallouts([callout(), callout({ startMs: 4650, endMs: 5500, main: "3 tuần" })]);
    const list = s.callouts ?? [];
    const edited = applyTweak(s, { callouts: [{ ...list[0], main: "Chào cả nhà", style: "gold" }] });
    expect(edited.ok && edited.script.callouts?.map((c) => [c.main, c.style])).toEqual([["Chào cả nhà", "gold"]]);
    const cleared = applyTweak(s, { callouts: [] });
    expect(cleared.ok && cleared.script.callouts).toEqual([]);
    expect(applyTweak(s, { callouts: [{ ...list[0], main: "" }] }).ok).toBe(false);
    expect(s.callouts?.length).toBe(2);
  });

  it("AI dự phòng bỏ sót trường callouts / zoom -> vẫn nhận, coi như không có cụm từ khoá", () => {
    const { callouts: _drop, ...rest } = plan();
    void _drop;
    const parsed = aiPlanSchema.safeParse(rest);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.callouts).toEqual([]);
      const r = materialize(parsed.data, ctx());
      expect(r.ok && r.script.callouts).toBeUndefined();
    }
  });
});

describe("AI Video — sửa chữ tay, song ngữ, chuyển cảnh, hiệu ứng âm thanh có sẵn", () => {
  const make = (over: Partial<AiPlan> = {}, c: Partial<MaterializeCtx> = {}): EditScript => {
    const r = materialize(plan(over), ctx(c));
    if (!r.ok) throw new Error(r.issues.join("; "));
    return r.script;
  };

  it("sửa chữ tay: đổi chữ, bỏ từ; bản gốc không đổi; chỉ số sai thì bỏ qua", () => {
    const s = built();
    const iNail = s.captions.words.findIndex((w) => w.text === "Nail");
    const iBo = s.captions.words.findIndex((w) => w.text === "bộ");
    const r = applyTweak(s, { wordEdits: [{ index: iNail, text: " Gel-X " }, { index: iBo, text: "" }, { index: 9999, text: "x" }] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.script.captions.words.some((w) => w.text === "Gel-X")).toBe(true);
    expect(r.script.captions.words.some((w) => w.text === "bộ")).toBe(false);
    expect(r.script.captions.words.length).toBe(s.captions.words.length - 1);
    expect(r.script.captions.edits?.map((e) => e.text).sort()).toEqual(["", "Gel-X"]);
    expect(s.captions.words[iNail].text).toBe("Nail");
    expect(s.captions.edits).toBeUndefined();
  });

  it("chữ đã sửa tay được giữ lại khi AI dựng lại (kể cả từ đã bỏ), và sửa lần 2 đè lần 1", () => {
    const s = built();
    const iNail = s.captions.words.findIndex((w) => w.text === "Nail");
    const iBo = s.captions.words.findIndex((w) => w.text === "bộ");
    const a = applyTweak(s, { wordEdits: [{ index: iNail, text: "Gel-X" }, { index: iBo, text: "" }] });
    if (!a.ok) throw new Error(a.issues.join("; "));
    const again = materialize({ ...scriptToPlan(a.script), notes: "dựng lại" }, ctx({ base: a.script }));
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    expect(again.script.captions.words.map((w) => w.text)).toEqual(a.script.captions.words.map((w) => w.text));
    expect(again.script.captions.edits).toEqual(a.script.captions.edits);
    const j = again.script.captions.words.findIndex((w) => w.text === "Gel-X");
    const b = applyTweak(again.script, { wordEdits: [{ index: j, text: "Gel X" }] });
    expect(b.ok && b.script.captions.edits?.filter((e) => e.text.startsWith("Gel")).map((e) => e.text)).toEqual(["Gel X"]);
  });

  it("phụ đề song ngữ: giữ dòng hợp lệ, bỏ dòng trong đoạn đã cắt / dòng trống; quy đổi sang dòng thời gian; bỏ được bằng chỉnh tay", () => {
    const s = make({
      subtitles2: [
        { source: 0, startMs: 3500, endMs: 5500, text: "  This set lasts   3 weeks. " },
        { source: 0, startMs: 2500, endMs: 3300, text: "in the silence" },
        { source: 0, startMs: 500, endMs: 2000, text: "Hi everyone" },
        { source: 0, startMs: 4000, endMs: 5000, text: "   " },
      ],
    });
    expect(s.captions.second?.map((l) => [l.text, l.startMs])).toEqual([
      ["Hi everyone", 500],
      ["This set lasts 3 weeks.", 3500],
    ]);
    expect(parseEditScript(s).ok).toBe(true);
    const tl = buildTimeline(s);
    const lines = buildSecondLines(s, tl);
    expect(lines.map((l) => l.text)).toEqual(["Hi everyone", "This set lasts 3 weeks."]);
    expect(lines[0].startMs).toBe(outputMsOf(tl, "src1", 500));
    expect(lines[1].startMs).toBeGreaterThanOrEqual(lines[0].endMs);
    expect(scriptToPlan(s).subtitles2.length).toBe(2);
    const off = applyTweak(s, { clearSecond: true });
    expect(off.ok && off.script.captions.second).toBeUndefined();
    const keep = applyTweak(s, { title: "Tên mới" });
    expect(keep.ok && keep.script.captions.second?.length).toBe(2);
    const bad = { ...s, captions: { ...s.captions, second: [{ sourceId: "src1", startMs: 2500, endMs: 3300, text: "x" }] } };
    expect(parseEditScript(bad).ok).toBe(false);
  });

  it("chuyển cảnh: cảnh đầu luôn cắt thẳng, cảnh sau giữ hiệu ứng; dòng thời gian mang theo; kiểu lạ bị từ chối", () => {
    const base = plan();
    const s = make({ scenes: [{ ...base.scenes[0], transition: "flash" }, { ...base.scenes[1], transition: "punch" }] });
    expect(s.scenes.map((sc) => sc.transition)).toEqual([undefined, "punch"]);
    expect(buildTimeline(s).scenes.map((sc) => sc.transition)).toEqual(["none", "punch"]);
    expect(scriptToPlan(s).scenes.map((sc) => sc.transition)).toEqual(["none", "punch"]);
    expect(aiPlanSchema.safeParse({ ...base, scenes: [{ ...base.scenes[0], transition: "xoay" }] }).success).toBe(false);
  });

  it("sửa cụm nhiều từ trong phụ đề khi số từ hai bên bằng nhau; lệch số từ thì bỏ qua", () => {
    const s = make({ captionFixes: [{ from: "cả nhà", to: "mọi người" }, { from: "3 tuần", to: "ba tuần lễ" }] });
    const text = s.captions.words.map((w) => w.text).join(" ");
    expect(text).toContain("chào mọi người");
    expect(text).toContain("3 tuần");
  });

  it("kiểu thẻ giấy ghi chú (card) được chấp nhận và giữ nguyên qua kế hoạch gọn", () => {
    const s = make({ callouts: [callout({ kicker: "Mẹo", main: "Quy tắc số 1", sub: "Khen vào chi tiết nhỏ", style: "card", position: "top" })] });
    expect(s.callouts?.[0]).toMatchObject({ style: "card", position: "top", main: "Quy tắc số 1" });
    expect(parseEditScript(s).ok).toBe(true);
    expect(scriptToPlan(s).callouts[0].style).toBe("card");
  });

  it("hiệu ứng âm thanh có sẵn (builtin:…) được nhận dù thư viện trống; mã lạ bị bỏ qua", () => {
    const empty = { music: new Set<string>(), sfx: new Set<string>() };
    const s = make({ music: { assetId: "", volume: 0.5 }, sfx: [{ assetId: "builtin:pop", atMs: 100 }, { assetId: "builtin:whoosh", atMs: 1500 }] }, { library: empty });
    expect(s.audio.sfx.map((x) => [x.assetId, x.volume])).toEqual([
      ["builtin:pop", 0.6],
      ["builtin:whoosh", 0.6],
    ]);
    const bad = materialize(plan({ music: { assetId: "", volume: 0.5 }, sfx: [{ assetId: "builtin:explosion", atMs: 100 }] }), ctx({ library: empty }));
    expect(bad.ok).toBe(true);
    if (bad.ok) expect(bad.script.audio.sfx.length).toBe(0);
  });
});

describe("AI Video — ghép cảnh minh hoạ + giọng đọc", () => {
  const voiceCtx = (): MaterializeCtx =>
    ctx({
      sources: [
        { id: "src1", footageId: "f1", durationMs: 6000, words: WORDS, name: "Giọng đọc AI.wav", audioOnly: true },
        { id: "src2", footageId: "f2", durationMs: 4000, words: [], name: "intro.mp4" },
        { id: "src3", footageId: "f3", durationMs: 1500, words: [], name: "khong-gian.mov" },
      ],
    });

  it("giọng đọc không có hình: AI quên gán hình thì hệ thống tự xếp lần lượt các cảnh minh hoạ, không lấy lố cuối clip", () => {
    const r = materialize(plan(), voiceCtx());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const clips = r.script.scenes.flatMap((sc) => sc.clips);
    expect(clips.map((c) => c.visual?.sourceId)).toEqual(["src2", "src3", "src2"]);
    for (const c of clips) {
      const v = c.visual;
      if (!v) throw new Error("thiếu hình");
      const dur = v.sourceId === "src2" ? 4000 : 1500;
      expect(v.inMs).toBeGreaterThanOrEqual(0);
      expect(v.inMs + Math.min(dur, c.outMs - c.inMs)).toBeLessThanOrEqual(dur);
    }
    expect(r.script.captions.words.every((w) => w.sourceId === "src1")).toBe(true);
    expect(buildTimeline(r.script).segments.map((s) => s.visual?.sourceId)).toEqual(["src2", "src3", "src2"]);
  });

  it("AI gán hình cụ thể thì giữ đúng; kịch bản <-> kế hoạch gọn giữ nguyên; nguồn hình không tồn tại bị từ chối", () => {
    const base = plan();
    const p2 = plan({
      scenes: [
        { ...base.scenes[0], clips: [{ source: 0, startMs: 420, endMs: 1050, visual: 2, visualStartMs: 300 }, { source: 0, startMs: 1340, endMs: 2100, visual: 1, visualStartMs: 1000 }] },
        { ...base.scenes[1], clips: [{ source: 0, startMs: 3420, endMs: 5600, visual: 1, visualStartMs: 3900 }] },
      ],
    });
    const r = materialize(p2, voiceCtx());
    if (!r.ok) throw new Error(r.issues.join("; "));
    const clips = r.script.scenes.flatMap((sc) => sc.clips);
    expect(clips.map((c) => [c.visual?.sourceId, c.visual?.inMs])).toEqual([
      ["src3", 300],
      ["src2", 1000],
      ["src2", 1820],
    ]);
    const back = scriptToPlan(r.script);
    expect(back.scenes.flatMap((sc) => sc.clips.map((c) => c.visual))).toEqual([2, 1, 1]);
    const again = materialize({ ...back, notes: "x" }, { ...voiceCtx(), base: r.script });
    expect(again.ok && again.script.scenes).toEqual(r.script.scenes);
    const bad = { ...r.script, scenes: r.script.scenes.map((sc, i) => (i ? sc : { ...sc, clips: sc.clips.map((c) => ({ ...c, visual: { sourceId: "khong-co", inMs: 0 } })) })) };
    expect(parseEditScript(bad).ok).toBe(false);
  });

  it("clip người nói bình thường: không tự gán cảnh minh hoạ", () => {
    const s = built();
    expect(s.scenes.flatMap((sc) => sc.clips).every((c) => c.visual === undefined)).toBe(true);
  });
});

describe("AI Video — kéo thả trên dòng thời gian", () => {
  it("đổi thứ tự cảnh: nhận hoán vị hợp lệ, cảnh đứng đầu bỏ hiệu ứng vào cảnh; thiếu / trùng / lạ mã thì từ chối", () => {
    const base = plan();
    const r = materialize(plan({ scenes: [base.scenes[0], { ...base.scenes[1], transition: "punch" }] }), ctx());
    if (!r.ok) throw new Error(r.issues.join("; "));
    const s = r.script;
    const swapped = applyTweak(s, { sceneOrder: ["s2", "s1"] });
    expect(swapped.ok && swapped.script.scenes.map((sc) => [sc.id, sc.transition])).toEqual([
      ["s2", undefined],
      ["s1", undefined],
    ]);
    expect(swapped.ok && swapped.script.captions.words.length).toBe(s.captions.words.length);
    expect(applyTweak(s, { sceneOrder: ["s1"] }).ok).toBe(false);
    expect(applyTweak(s, { sceneOrder: ["s1", "s1"] }).ok).toBe(false);
    expect(applyTweak(s, { sceneOrder: ["s1", "sx"] }).ok).toBe(false);
    expect(s.scenes.map((sc) => sc.id)).toEqual(["s1", "s2"]);
  });

  it("dời hiệu ứng âm thanh: nhận mốc trong video, từ chối mốc sau khi video kết thúc", () => {
    const s = built();
    const ok = applyTweak(s, { sfx: s.audio.sfx.map((x) => ({ ...x, atMs: 1200 })) });
    expect(ok.ok && ok.script.audio.sfx[0].atMs).toBe(1200);
    expect(applyTweak(s, { sfx: s.audio.sfx.map((x) => ({ ...x, atMs: 999_000 })) }).ok).toBe(false);
  });
});

describe("Studio: sửa trên timeline -> máy chủ dựng lại phụ đề từ lời nói", () => {
  it("xén bớt đoạn thì bỏ chữ trong phần bị xén; kéo dài lại thì có lại chữ", async () => {
    const { editScenes } = await import("./tracks");
    const s0 = materialize(plan(), ctx());
    if (!s0.ok) throw new Error(s0.issues.join("; "));
    const has = (s: EditScript, t: string) => s.captions.words.some((w) => w.text.toLowerCase().startsWith(t));
    // cảnh 2 = 3420–5600: xén bớt đầu 600ms -> mất chữ "bộ" (3500)
    const cut = editScenes(s0.script, { kind: "trim", scene: 1, clip: 0, edge: "in", deltaMs: 600 });
    if (!cut.ok) throw new Error(cut.error);
    const s1 = materialize(scriptToPlan({ ...s0.script, scenes: cut.scenes }), { ...ctx(), base: s0.script });
    if (!s1.ok) throw new Error(s1.issues.join("; "));
    expect(has(s1.script, "bộ")).toBe(false);
    expect(has(s1.script, "bền")).toBe(true);
    // kéo dài lại -> có lại chữ "bộ"
    const back = editScenes(s1.script, { kind: "trim", scene: 1, clip: 0, edge: "in", deltaMs: -600 });
    if (!back.ok) throw new Error(back.error);
    const s2 = materialize(scriptToPlan({ ...s1.script, scenes: back.scenes }), { ...ctx(), base: s1.script });
    expect(s2.ok && has(s2.script, "bộ")).toBe(true);
  });
  it("cắt đôi rồi xoá nửa sau: video ngắn lại, kịch bản vẫn hợp lệ", async () => {
    const { editScenes } = await import("./tracks");
    const s0 = materialize(plan(), ctx());
    if (!s0.ok) throw new Error(s0.issues.join("; "));
    const tl0 = buildTimeline(s0.script);
    const split = editScenes(s0.script, { kind: "split", atMs: tl0.scenes[1].startMs + 1000 });
    if (!split.ok) throw new Error(split.error);
    const s1 = materialize(scriptToPlan({ ...s0.script, scenes: split.scenes }), { ...ctx(), base: s0.script });
    if (!s1.ok) throw new Error(s1.issues.join("; "));
    expect(s1.script.scenes[1].clips).toHaveLength(2);
    const del = editScenes(s1.script, { kind: "delete", scene: 1, clip: 1 });
    if (!del.ok) throw new Error(del.error);
    const s2 = materialize(scriptToPlan({ ...s1.script, scenes: del.scenes }), { ...ctx(), base: s1.script });
    expect(s2.ok && buildTimeline(s2.script).totalMs < tl0.totalMs).toBe(true);
  });
});

describe("Studio: bầy agent", () => {
  it("tách bản dựng thành thao tác theo agent, QA thật ở cuối, phát lại xen kẽ", async () => {
    const { buildAgentOps, swarmOrder, qaReport } = await import("./agents");
    const s0 = materialize(plan({ callouts: [callout()] }), ctx());
    if (!s0.ok) throw new Error(s0.issues.join("; "));
    const ops = buildAgentOps(s0.script, { src1: "take.mp4" });
    const kinds = new Set(ops.map((o) => o.agent));
    for (const k of ["razor", "caps", "gfx", "mix", "qa"]) expect(kinds.has(k as never)).toBe(true);
    // đoạn đã cắt (im lặng + từ đệm) đều có thao tác "cắt"
    expect(ops.filter((o) => o.agent === "razor" && o.text.startsWith("cắt")).length).toBe(s0.script.removed.length);
    expect(ops[ops.length - 1].agent).toBe("qa");
    const sw = swarmOrder(ops);
    expect(sw).toHaveLength(ops.length);
    expect(sw[0].agent).toBe("razor");
    expect(sw[sw.length - 1].agent).toBe("qa");
    // QA bắt lỗi thật: nhạc to khi có lời
    const loud = { ...s0.script, audio: { ...s0.script.audio, music: s0.script.audio.music ? { ...s0.script.audio.music, duckVolume: 0.6 } : null } };
    expect(qaReport(loud).some((r) => !r.ok && /lấn giọng/.test(r.note))).toBe(true);
  });
});

describe("Lời nói tiếng Việt, video cho khách Mỹ", () => {
  it("bắt buộc có bản dịch; phụ đề chính = tiếng Anh, không hiện lời gốc; địa chỉ đổi Hoa Kỳ -> USA", () => {
    const en = ctx({ language: "en", brand: { ...ctx().brand, address: "100 Fawn St, Enterprise, AL 36330, Hoa Kỳ" } });
    const miss = materialize(plan(), en);
    expect(miss.ok).toBe(false);
    if (!miss.ok) expect(miss.issues[0]).toContain("subtitles2");
    const r = materialize(
      plan({
        keywords: ["3 weeks"],
        captionFixes: [],
        subtitles2: [
          { source: 0, startMs: 500, endMs: 2000, text: "Hi everyone" },
          { source: 0, startMs: 3500, endMs: 5500, text: "this set lasts 3 weeks" },
        ],
      }),
      en,
    );
    if (!r.ok) throw new Error(r.issues.join("; "));
    const text = r.script.captions.words.map((w) => w.text).join(" ");
    expect(text).toBe("Hi everyone this set lasts 3 weeks");
    expect(r.script.captions.translated).toBe(true);
    expect(r.script.captions.words.filter((w) => w.emphasis).map((w) => w.text)).toEqual(["3", "weeks"]);
    expect(buildSecondLines(r.script)).toHaveLength(0);
    expect(r.script.cta.address).toBe("100 Fawn St, Enterprise, AL 36330, USA");
    // sửa lại (chat / timeline) vẫn giữ được bản dịch
    const again = materialize(scriptToPlan(r.script), { ...en, base: r.script });
    expect(again.ok && again.script.captions.translated).toBe(true);
  });
  it("cùng ngôn ngữ thì giữ nguyên lời gốc", () => {
    const r = materialize(plan(), ctx());
    expect(r.ok && r.script.captions.translated).toBe(undefined);
  });
});

describe("AI Video — video ghép cảnh không lời (montage) + màu + chữ lớn", () => {
  const silent = ctx({
    sources: [
      { id: "src1", footageId: "f1", durationMs: 9000, words: [], name: "khong-gian.mp4" },
      { id: "src2", footageId: "f2", durationMs: 60_000, words: [], name: "promo.jpg", image: true },
    ],
    language: "en",
  });
  const mplan = plan({
    montage: true,
    hookText: "",
    keywords: [],
    captionFixes: [],
    voiceVolume: 0,
    scenes: [
      { role: "hook", label: "Merry Christmas", clips: [{ source: 1, startMs: 0, endMs: 3000 }] },
      { role: "body", label: "Không gian", clips: [{ source: 0, startMs: 1000, endMs: 4000 }] },
      { role: "outro", label: "Ưu đãi", clips: [{ source: 1, startMs: 0, endMs: 2500 }] },
    ],
    callouts: [
      callout({ source: 1, startMs: 100, endMs: 2900, kicker: "", main: "Merry Christmas", style: "big", position: "middle" }),
      callout({ source: 0, startMs: 1100, endMs: 3900, kicker: "", main: "Cozy salon", style: "outline" }),
      callout({ source: 1, startMs: 100, endMs: 2400, kicker: "", main: "10% OFF", style: "big", position: "middle" }),
    ],
    look: { preset: "warm", brightness: 1.05, contrast: 1, saturation: 1.1 },
  });
  it("dựng được khi không có lời nói: không phụ đề, tắt tiếng gốc, ảnh dùng 2 lần không chồng nhau", () => {
    const r = materialize(mplan, silent);
    if (!r.ok) throw new Error(r.issues.join("; "));
    const s = r.script;
    expect(s.meta.montage).toBe(true);
    expect(s.captions.enabled).toBe(false);
    expect(s.captions.words).toHaveLength(0);
    expect(s.audio.voiceVolume).toBe(0);
    const imgClips = s.scenes.flatMap((sc) => sc.clips).filter((c) => c.sourceId === "src2");
    expect(imgClips.map((c) => [c.inMs, c.outMs])).toEqual([
      [0, 3000],
      [3000, 5500],
    ]);
    // chữ kịch bản đi theo đúng lần dùng ảnh
    expect((s.callouts ?? []).map((c) => [c.main, c.sourceId, c.startMs])).toEqual([
      ["Cozy salon", "src1", 1100],
      ["Merry Christmas", "src2", 100],
      ["10% OFF", "src2", 3100],
    ]);
    const spans = buildCallouts(s);
    expect(spans.map((c) => c.main)).toEqual(["Merry Christmas", "Cozy salon", "10% OFF"]);
    expect(s.removed.some((x) => x.sourceId === "src2")).toBe(false);
    expect(s.look).toEqual({ preset: "warm", brightness: 1.05, contrast: 1, saturation: 1.1 });
  });
  it("footage có lời nhưng AI chọn montage: bỏ phụ đề + không đòi bản dịch", () => {
    const r = materialize(plan({ montage: true, voiceVolume: 0.3, scenes: [{ role: "hook", label: "a", clips: [{ source: 0, startMs: 0, endMs: 2500 }] }] }), ctx({ language: "en" }));
    if (!r.ok) throw new Error(r.issues.join("; "));
    expect(r.script.captions.enabled).toBe(false);
    expect(r.script.audio.voiceVolume).toBe(0.3);
  });
  it("sửa lại (scriptToPlan) giữ montage + màu; chỉnh tay đổi màu / về màu gốc", () => {
    const r = materialize(mplan, silent);
    if (!r.ok) throw new Error(r.issues.join("; "));
    const again = materialize(scriptToPlan(r.script), { ...silent, base: r.script });
    if (!again.ok) throw new Error(again.issues.join("; "));
    expect(again.script.meta.montage).toBe(true);
    expect(again.script.look?.preset).toBe("warm");
    expect(again.script.scenes.flatMap((sc) => sc.clips).filter((c) => c.sourceId === "src2").map((c) => c.inMs)).toEqual([0, 3000]);
    const t = applyTweak(r.script, { look: null });
    expect(t.ok && t.script.look).toBe(undefined);
    const t2 = applyTweak(r.script, { look: { preset: "bw", brightness: 1, contrast: 1.1, saturation: 0 } });
    expect(t2.ok && t2.script.look?.preset).toBe("bw");
  });
  it("màu gốc thì không ghi look; giá trị lố bị kẹp", () => {
    expect(lookOf({ preset: "none", brightness: 1, contrast: 1, saturation: 1 })).toBe(null);
    expect(lookOf({ preset: "vivid", brightness: 3, contrast: 0.1, saturation: 9 })).toEqual({ preset: "vivid", brightness: 1.3, contrast: 0.8, saturation: 1.6 });
    const r = materialize(plan(), ctx());
    expect(r.ok && r.script.look).toBe(undefined);
  });
  it("kế hoạch cũ (thiếu montage / look) vẫn đọc được", () => {
    const raw = { ...plan() } as Record<string, unknown>;
    delete raw.montage;
    delete raw.look;
    delete raw.voiceVolume;
    const p = aiPlanSchema.parse(raw);
    expect(p.montage).toBe(false);
    expect(p.look.preset).toBe("none");
  });
});

describe("AI Video — hiệu ứng + âm thanh bắt mắt", () => {
  it("tự gắn tiếng cho chuyển cảnh và chữ động lớn, không đè tiếng có sẵn", async () => {
    const { autoSfx } = await import("./polish");
    const r = materialize(
      plan({
        sfx: [],
        scenes: [
          { role: "hook", label: "Chào", clips: [{ source: 0, startMs: 420, endMs: 2100 }] },
          { role: "outro", label: "Lợi ích", transition: "whip", clips: [{ source: 0, startMs: 3420, endMs: 5600 }] },
        ],
        callouts: [callout({ startMs: 500, endMs: 1900, style: "big", main: "Bền 3 tuần" })],
      }),
      ctx(),
    );
    if (!r.ok) throw new Error(r.issues.join("; "));
    const s = autoSfx(r.script);
    expect(s.audio.sfx.map((x) => x.assetId)).toEqual(["builtin:boom", "builtin:swipe"]);
    // chạy lần nữa không nhân đôi
    expect(autoSfx(s).audio.sfx).toHaveLength(2);
  });
  it("đổi chuyển cảnh từ timeline", async () => {
    const { editScenes } = await import("./tracks");
    const r = editScenes(built(), { kind: "transition", scene: 1, transition: "glitch" });
    expect(r.ok && r.scenes[1].transition).toBe("glitch");
    const back = r.ok ? editScenes({ ...built(), scenes: r.scenes }, { kind: "transition", scene: 1, transition: "none" }) : null;
    expect(back?.ok && back.scenes[1].transition).toBe(undefined);
    expect(editScenes(built(), { kind: "transition", scene: 0, transition: "zoom" }).ok).toBe(false);
  });
});

describe("AI Video — cắt theo nhịp, sticker, hạt, làm đẹp", () => {
  const silent = ctx({
    sources: [
      { id: "src1", footageId: "f1", durationMs: 9000, words: [], name: "khong-gian.mp4" },
      { id: "src2", footageId: "f2", durationMs: 60_000, words: [], name: "promo.jpg", image: true },
    ],
    language: "en",
  });
  const mp = () =>
    plan({
      montage: true,
      hookText: "",
      keywords: [],
      captionFixes: [],
      voiceVolume: 0,
      sfx: [],
      scenes: [
        { role: "hook", label: "a", clips: [{ source: 1, startMs: 0, endMs: 2300 }] },
        { role: "body", label: "b", clips: [{ source: 0, startMs: 1000, endMs: 3700 }] },
        { role: "outro", label: "c", clips: [{ source: 1, startMs: 0, endMs: 2100 }] },
      ],
      callouts: [],
      stickers: [
        { source: 1, startMs: 100, endMs: 2000, emoji: "✨", photo: -1, icon: "", label: "", x: 0.5, y: 0.3, size: 0.12, anim: "pop" },
        { source: 0, startMs: 1200, endMs: 3000, emoji: "", photo: 1, icon: "", label: "", x: 0.95, y: 0.5, size: 0.9, anim: "fly_right" },
        { source: 0, startMs: 1200, endMs: 3000, emoji: "", photo: 0, icon: "", label: "", x: 0.5, y: 0.5, size: 0.4, anim: "fly_left" },
      ],
      particles: [{ source: 1, startMs: 50, endMs: 2000, kind: "snow" }],
      enhance: { sharpen: 0.4, denoise: 2, stabilize: true, voice: false, strong: false },
    });
  it("sticker / hạt / làm đẹp được kiểm tra và giữ qua lần sửa", () => {
    const r = materialize(mp(), silent);
    if (!r.ok) throw new Error(r.issues.join("; "));
    const s = r.script;
    // sticker ảnh phải là ẢNH thật; vị trí / cỡ bị kẹp vào khung
    expect((s.stickers ?? []).map((x) => [x.kind, x.value, x.x, x.size])).toEqual([
      ["emoji", "✨", 0.5, 0.12],
      ["photo", "src2", 0.82, 0.65],
    ]);
    expect(s.particles?.[0]?.kind).toBe("snow");
    expect(s.enhance).toEqual({ sharpen: 0.4, denoise: 1, stabilize: true, voice: false });
    const again = materialize(scriptToPlan(s), { ...silent, base: s });
    expect(again.ok && again.script.stickers).toEqual(s.stickers);
    expect(again.ok && again.script.enhance).toEqual(s.enhance);
  });
  it("cắt theo nhịp nhạc: mỗi lần đổi hình rơi đúng phách", async () => {
    const { snapToBeats } = await import("./tracks");
    const r = materialize(mp(), silent);
    if (!r.ok) throw new Error(r.issues.join("; "));
    const beats = Array.from({ length: 30 }, (_, i) => i * 500);
    const out = snapToBeats(r.script, beats, new Set(["src2"]));
    if (!out.ok) throw new Error(out.error);
    let at = 0;
    const cuts: number[] = [];
    for (const sc of out.scenes) for (const c of sc.clips) cuts.push((at += c.outMs - c.inMs));
    expect(cuts).toEqual([2500, 5000, 7000]);
  });
});

describe("AI Video — dựng dần theo từng bước của đội AI", () => {
  it("bản dựng lớn dần: đoạn video, phụ đề, nhạc chỉ có khi agent đã đặt vào", async () => {
    const { buildAgentOps, partialScript, swarmOrder } = await import("./agents");
    const s = built();
    const ops = swarmOrder(buildAgentOps(s));
    const first = partialScript(s, ops, 0);
    expect(first.scenes.flatMap((sc) => sc.clips).length).toBe(1);
    expect(first.audio.music).toBe(null);
    expect(first.captions.words.length).toBe(0);
    const mid = partialScript(s, ops, Math.floor(ops.length / 2));
    expect(mid.captions.words.length <= s.captions.words.length).toBe(true);
    expect(partialScript(s, ops, ops.length - 1)).toBe(s);
    // mỗi bước đều dựng được dòng thời gian (không vỡ)
    for (let i = 0; i < ops.length; i++) expect(buildTimeline(partialScript(s, ops, i)).totalFrames > 0).toBe(true);
  });
});

describe("AI Video — làm theo lệnh tắt tiếng gốc", () => {
  it("video người nói: AI đặt voiceVolume = 0 thì được áp dụng, nhạc không nhỏ lại khi có lời", () => {
    const base = built();
    const r = materialize({ ...scriptToPlan(base), voiceVolume: 0, music: { assetId: "m1", volume: 0.7 } }, { ...ctx(), base });
    if (!r.ok) throw new Error(r.issues.join("; "));
    expect(r.script.audio.voiceVolume).toBe(0);
    expect(r.script.audio.music?.duckVolume).toBe(0.7);
    // bật lại tiếng -> nhạc lại nhỏ khi có lời
    const back = materialize({ ...scriptToPlan(r.script), voiceVolume: 1 }, { ...ctx(), base: r.script });
    expect(back.ok && back.script.audio.music && back.script.audio.music.duckVolume < 0.7).toBe(true);
  });
  it("tắt tiếng gốc bằng tay cũng bỏ nhỏ nhạc", () => {
    const s = built();
    const t = applyTweak(s, { voiceVolume: 0 });
    expect(t.ok && t.script.audio.music?.duckVolume).toBe(s.audio.music?.volume);
  });
});

describe("AI Video — AI nhìn footage + icon minh hoạ", () => {
  it("icon vector hợp lệ được giữ, tên icon lạ bị bỏ", () => {
    const r = materialize(
      plan({
        stickers: [
          { source: 0, startMs: 3600, endMs: 5200, emoji: "", photo: -1, icon: "clock", label: "3 tuần", x: 0.2, y: 0.4, size: 0.12, anim: "pop" },
          { source: 0, startMs: 3700, endMs: 5200, emoji: "", photo: -1, icon: "rocketship", label: "x", x: 0.2, y: 0.4, size: 0.12, anim: "pop" },
        ],
      }),
      ctx(),
    );
    if (!r.ok) throw new Error(r.issues.join("; "));
    expect((r.script.stickers ?? []).map((s) => [s.kind, s.value, s.label])).toEqual([["icon", "clock", "3 tuần"]]);
    const back = scriptToPlan(r.script).stickers[0];
    expect([back.icon, back.label]).toEqual(["clock", "3 tuần"]);
  });
  it("bảng phân cảnh được viết gọn vào prompt cho đạo diễn", async () => {
    const { analysisPrompt, footageAnalysisSchema } = await import("./vision");
    const a = footageAnalysisSchema.parse({ kind: "product", summary: "Cận bộ nail gel-x", tags: ["gel-x", "cô dâu"], quality: { sharp: 4, light: 2, stable: 5 }, hasPeople: true, faceZone: "top", textOnImage: "", shots: [{ atMs: 0, endMs: 2000, desc: "cận móng", score: 5, issue: "" }, { atMs: 2000, endMs: 4000, desc: "lia nhanh", score: 2, issue: "rung" }], keep: true });
    const txt = analysisPrompt(a);
    expect(txt).toContain("Sản phẩm");
    expect(txt).toContain("0-2000ms cận móng ⭐5");
    expect(txt).toContain("(rung)");
    expect(txt).toContain("mặt người: top");
    expect(analysisPrompt(null)).toBe("");
  });
});

describe("AI Video — nghĩ ý tưởng trước khi dựng", () => {
  it("ý tưởng được đưa vào prompt lập kế hoạch; AI lỗi thì bỏ qua", async () => {
    const { runConcept, conceptText, buildUserPrompt } = await import("./director");
    const input = { mode: "initial" as const, template: { name: "T", stylePrompt: "", structure: {} }, brief: "", ctx: ctx(), library: { music: [], sfx: [] } };
    const ok = await runConcept(input, async () => ({ json: { audience: "chị em", emotion: "tò mò", hooks: ["a", "b", "c"], chosenHook: "a", story: ["1", "2"], visualIdeas: ["icon clock"], pacing: "nhanh", musicMood: "vui", avoid: [] }, tokensIn: 1, tokensOut: 1, model: "m" }));
    expect(ok?.concept.chosenHook).toBe("a");
    const txt = ok ? conceptText(ok.concept) : "";
    expect(txt).toContain("Mở đầu: a");
    expect(buildUserPrompt({ ...input, concept: txt })).toContain("Ý TƯỞNG ĐÃ CHỐT");
    expect(await runConcept(input, async () => { throw new Error("x"); })).toBe(null);
  });
});

describe("AI Video — làm sạch kênh cá nhân", () => {
  const long = W([
    ["Hôm", 0, 300], ["nay", 320, 600], ["ờ", 700, 900], ["mình", 1000, 1300], ["chia", 1320, 1600], ["sẻ", 1620, 1900],
    // ngừng 1,2 giây
    ["cách", 3100, 3400], ["chăm", 3420, 3700], ["móng", 3720, 4000], ["kiểu", 4100, 4300], ["như", 4320, 4500], ["là", 4520, 4700], ["tại", 4800, 5000], ["nhà", 5020, 5400],
  ]);
  it("máy tự cắt lặng + tiếng đệm, AI chỉ thêm khúc cần bỏ, giữ đủ nội dung", async () => {
    const { cleanKeeps, subtractRanges } = await import("./clean");
    const keeps = cleanKeeps(long, 6000, "tight", [{ inMs: 4080, outMs: 4760 }]);
    // không còn "ờ", khoảng ngừng 1,2 giây, cụm "kiểu như là"
    expect(keeps.every((r) => !(r.inMs < 800 && r.outMs > 800))).toBe(true);
    expect(keeps.some((r) => r.inMs < 2500 && r.outMs > 2500)).toBe(false);
    expect(keeps.some((r) => r.inMs < 4400 && r.outMs > 4400)).toBe(false);
    expect(subtractRanges([{ inMs: 0, outMs: 1000 }], [{ inMs: 300, outMs: 500 }])).toEqual([{ inMs: 0, outMs: 300 }, { inMs: 500, outMs: 1000 }]);
  });
  it("dựng lần đầu ở chế độ làm sạch: bỏ qua cảnh AI đề xuất, đánh dấu jump cut", () => {
    const c = ctx({ sources: [{ id: "src1", footageId: "f1", durationMs: 6000, words: long }], clean: "tight" });
    const r = materialize(plan({ scenes: [{ role: "hook", label: "x", clips: [{ source: 0, startMs: 0, endMs: 600 }] }], callouts: [], sfx: [], dropRanges: [{ source: 0, startMs: 4080, endMs: 4760, why: "cụm đệm" }] }), c);
    if (!r.ok) throw new Error(r.issues.join("; "));
    const text = r.script.captions.words.map((w) => w.text).join(" ");
    expect(text).toContain("chia sẻ cách chăm móng");
    expect(text).not.toContain("ờ");
    expect(text).not.toContain("kiểu như là");
    expect(text).toContain("tại nhà");
    expect(r.script.meta.clean).toBe("tight");
    expect(r.script.meta.jumpZoom).toBe(true);
  });
});

describe("AI Video — tính chi phí Claude", () => {
  it("khớp model có đuôi ngày, đúng bảng giá", async () => {
    const { claudeCost } = await import("./pricing");
    expect(claudeCost("claude-sonnet-5-5-20261015", 1_000_000, 0)).toBe(2);
    expect(claudeCost("claude-opus-5-5", 0, 1_000_000)).toBe(20);
    expect(claudeCost("claude-opus-5-20260101", 1_000_000, 0)).toBe(5);
    expect(claudeCost("claude-sonnet-5", 0, 1_000_000)).toBe(10);
  });
});
