import { parseEditScript, type EditScript } from "@/lib/ai-video/script";
import { buildCallouts, buildTimeline } from "@/lib/ai-video/timeline";

// =====================================================================
// "LÀM BẮT MẮT" sau khi AI dựng lần đầu: tự gắn hiệu ứng âm thanh đúng chỗ mà AI hay quên
// — mỗi chuyển cảnh có tiếng hợp kiểu, mỗi chữ động lớn có tiếng "bùm", con số / giá có tiếng "ching".
// Không đè lên tiếng AI đã đặt (cách nhau < 0,4s thì bỏ). Chỉ chạy khi AI dựng lần đầu, không chạy khi nhân viên sửa tay.
// =====================================================================

const BY_TRANSITION: Record<string, string | null> = { punch: "boom", zoom: "whoosh", whip: "swipe", glitch: "glitch", shake: "boom", light: "sparkle", slide: "whoosh", flash: "shutter", fade: null, none: null, spin: "whoosh", blur: "sparkle", burn: "shutter", bounce: "pop", rgb: "glitch" };
const MAX_SFX = 40;

export function autoSfx(script: EditScript): EditScript {
  const tl = buildTimeline(script);
  const end = tl.totalMs - 100;
  const want: Array<{ assetId: string; atMs: number; volume: number }> = [];
  tl.scenes.forEach((sc, i) => {
    if (i === 0) return;
    const name = BY_TRANSITION[script.scenes[i]?.transition ?? "none"];
    // tiếng lướt bắt đầu sớm một chút để "vút" đúng lúc đổi hình
    if (name) want.push({ assetId: `builtin:${name}`, atMs: Math.max(0, Math.round(sc.startMs - (name === "whoosh" || name === "swipe" ? 160 : 0))), volume: 0.6 });
  });
  for (const c of buildCallouts(script, tl)) {
    if (c.style === "big") want.push({ assetId: "builtin:boom", atMs: Math.round(c.startMs), volume: 0.7 });
    // số chương: tiếng "vút" khi số trượt vào
    else if (c.style === "chapter") want.push({ assetId: "builtin:whoosh", atMs: Math.max(0, Math.round(c.startMs - 120)), volume: 0.55 });
    else if (/[\d%$]/.test(c.main) && (c.style === "gold" || c.style === "accent")) want.push({ assetId: "builtin:cash", atMs: Math.round(c.startMs), volume: 0.55 });
  }
  const sfx = [...script.audio.sfx];
  for (const w of want.sort((a, b) => a.atMs - b.atMs)) {
    if (sfx.length >= MAX_SFX || w.atMs > end) continue;
    if (sfx.some((x) => Math.abs(x.atMs - w.atMs) < 400)) continue;
    sfx.push(w);
  }
  if (sfx.length === script.audio.sfx.length) return script;
  sfx.sort((a, b) => a.atMs - b.atMs);
  const parsed = parseEditScript({ ...script, audio: { ...script.audio, sfx } });
  return parsed.ok ? parsed.script : script;
}
