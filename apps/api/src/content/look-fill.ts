/**
 * rt721 — how much of its page a look fills: the share covered by its photos and by a headline set large, 0–100.
 * Works on a look's layers as data (4:5 page), so it also judges the looks the monthly refresh adds. Pure.
 */
export const FULL_ENOUGH = 45;
/** A look built of two photos side by side runs from edge to edge, so less of it need be photo. */
export const fullEnough = (least: number): number => (least >= 2 ? 35 : FULL_ENOUGH);
const PAGE = { w: 1080, h: 1350 }; const N = 60;
export function lookFill(layers: readonly unknown[]): number {
  const seen = new Uint8Array(N * N);
  const hole = (layers as Record<string, number | string | undefined>[]).find((l) => l.k === 'window'); // rt741: a photo behind a card shows only through the hole cut in it
  const through = (x: number, y: number) => !hole || ((x - Number(hole.x)) / Number(hole.w) - 0.5) ** 2 + ((y - Number(hole.y)) / Number(hole.h) - 0.5) ** 2 < 0.25;
  for (const l of layers as Record<string, number | string | undefined>[]) {
    if (!((l.k === 'photo' && !l.blur) || (l.k === 'text' && l.role === 'headline' && Number(l.max) >= 130))) continue;
    const [x, y, w, h] = [Number(l.x), Number(l.y), Number(l.w), Number(l.h)];
    for (let r = Math.max(0, Math.floor((y / PAGE.h) * N)); r < Math.min(N, ((y + h) / PAGE.h) * N); r += 1) for (let c = Math.max(0, Math.floor((x / PAGE.w) * N)); c < Math.min(N, ((x + w) / PAGE.w) * N); c += 1) if (l.k === 'text' || through(((c + 0.5) / N) * PAGE.w, ((r + 0.5) / N) * PAGE.h)) seen[r * N + c] = 1;
  }
  return Math.round((seen.reduce((s, v) => s + v, 0) / (N * N)) * 100);
}

/** More of the subject than this behind a card and the picture no longer shows what the post is about. */
export const HIDDEN_MOST = 50;
/** How much of the middle of a look's largest photo stands behind something opaque laid on it (a card, a stub, another photo), 0–100. Pure. */
export function subjectHidden(layers: readonly unknown[]): number {
  const ls = layers as Record<string, number | string | undefined>[]; let at = -1; let area = 0;
  ls.forEach((l, i) => { if (l.k === 'photo' && !l.blur && Number(l.w) * Number(l.h) > area) { area = Number(l.w) * Number(l.h); at = i; } });
  if (at < 0) return 0;
  const p = ls[at]; const G = 40; let hidden = 0;
  const over = (l: Record<string, number | string | undefined>, x: number, y: number): boolean => {
    if (l.k === 'dot' || l.k === 'burst') return Math.hypot(x - Number(l.x), y - Number(l.y)) < Number(l.r);
    if (l.k === 'torn') return l.side === 'top' ? y < Number(l.y) : y > Number(l.y);
    const solid = l.k === 'photo' || (['rect', 'stub', 'blob', 'tag', 'checker', 'plaid'].includes(String(l.k)) && !l.stroke && Number(l.a ?? 1) > 0.5);
    return solid && x > Number(l.x) && x < Number(l.x) + Number(l.w) && y > Number(l.y) && y < Number(l.y) + Number(l.h);
  };
  for (let r = 0; r < G; r += 1) for (let c = 0; c < G; c += 1) {
    const x = Number(p.x) + Number(p.w) * (0.22 + (0.56 * (c + 0.5)) / G); const y = Number(p.y) + Number(p.h) * (0.22 + (0.56 * (r + 0.5)) / G);
    if (ls.some((l, i) => i > at && over(l, x, y))) hidden += 1;
  }
  return Math.round((hidden / (G * G)) * 100);
}

/** rt766: how many different photos a look shows when none is to be seen twice: its windows, a blurred ground aside. Pure. */
export const windowsOf = (layers: readonly unknown[]): number => (layers as { k?: unknown; blur?: unknown }[]).filter((l) => l.k === 'photo' && !l.blur).length;
/** rt766: a thin or bookish headline — the manner the CEO turned down. Pure. */
export const thinType = (layers: readonly unknown[]): boolean => ['soft', 'softItalic', 'fine', 'fineItalic'].includes(String((layers as { k?: unknown; role?: unknown; face?: unknown }[]).find((l) => l.k === 'text' && l.role === 'headline')?.face));
