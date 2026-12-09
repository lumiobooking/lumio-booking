/**
 * rt368 — the finishing touches of the winter 2026/27 trend pack: film grain
 * (editorial trades), rhinestone glints that catch the light around the
 * subject (nails, lashes), and a hand-drawn stroke under a headline. Drawn
 * per frame; cheap enough for a 30 fps recording.
 */

let grainTile: HTMLCanvasElement | null = null;

/** Fine film grain over the whole frame; `seed` moves it each frame so it lives like film. */
export function grain(ctx: CanvasRenderingContext2D, W: number, H: number, seed = 0, amount = 0.07) {
  if (!grainTile) {
    grainTile = document.createElement('canvas'); grainTile.width = 256; grainTile.height = 256;
    const g = grainTile.getContext('2d')!; const img = g.createImageData(256, 256);
    for (let i = 0; i < img.data.length; i += 4) { const v = 128 + (Math.random() - 0.5) * 255; img.data[i] = v; img.data[i + 1] = v; img.data[i + 2] = v; img.data[i + 3] = 255; }
    g.putImageData(img, 0, 0);
  }
  ctx.save();
  ctx.globalAlpha = amount; ctx.globalCompositeOperation = 'overlay';
  const pat = ctx.createPattern(grainTile, 'repeat');
  if (pat) {
    const ox = Math.floor((seed * 97) % 256); const oy = Math.floor((seed * 61) % 256);
    ctx.translate(-ox, -oy); ctx.fillStyle = pat; ctx.fillRect(0, 0, W + 256, H + 256);
  }
  ctx.restore();
}

/** A deterministic pseudo-random sequence, so the glints sit in the same places through a shot. */
function rng(seed: number) { let x = Math.sin(seed) * 10000; return () => { x = Math.sin(x) * 10000; return x - Math.floor(x); }; }

/**
 * Four-point star glints that twinkle near the subject (`focus`, 0–1), each
 * flaring and fading on its own beat — the "bedazzled" look, kept sparse.
 */
export function sparkles(ctx: CanvasRenderingContext2D, W: number, H: number, t: number, focus: [number, number] = [0.5, 0.5], count = 7) {
  const r = rng(42);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < count; i += 1) {
    const x = (focus[0] + (r() - 0.5) * 0.55) * W; const y = (focus[1] + (r() - 0.5) * 0.4) * H;
    const period = 1.1 + r() * 0.9; const phase = r() * period; const big = r();
    const p = ((t + phase) % period) / period;
    const a = Math.max(0, Math.sin(p * Math.PI)) ** 3;
    if (a < 0.02) continue; // (every draw of the sequence is taken above, so glints keep their places)
    const size = (30 + big * 40) * (W / 1080) * (0.6 + a * 0.6);
    ctx.globalAlpha = a;
    const g = ctx.createRadialGradient(x, y, 0, x, y, size * 0.55);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, size * 0.55, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.95)';
    ctx.beginPath();
    ctx.moveTo(x, y - size); ctx.quadraticCurveTo(x, y, x + size * 0.16, y); ctx.quadraticCurveTo(x, y, x, y + size);
    ctx.quadraticCurveTo(x, y, x - size * 0.16, y); ctx.quadraticCurveTo(x, y, x, y - size); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x - size * 0.7, y); ctx.quadraticCurveTo(x, y, x, y + size * 0.12); ctx.quadraticCurveTo(x, y, x + size * 0.7, y);
    ctx.quadraticCurveTo(x, y, x, y - size * 0.12); ctx.quadraticCurveTo(x, y, x - size * 0.7, y); ctx.fill();
  }
  ctx.restore();
}

/** A hand-drawn marker stroke from (x0, y) to (x1, y), drawn up to `progress` (0–1). */
export function scribble(ctx: CanvasRenderingContext2D, x0: number, x1: number, y: number, color: string, width: number, progress = 1) {
  const r = rng(7);
  const n = 14; const pts: [number, number][] = [];
  for (let i = 0; i <= n; i += 1) pts.push([x0 + ((x1 - x0) * i) / n, y + (r() - 0.5) * width * 0.9 + Math.sin(i * 0.9) * width * 0.25]);
  const upto = Math.max(1, Math.round(n * Math.min(1, Math.max(0, progress))));
  ctx.save();
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.globalAlpha *= 0.92;
  ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i <= upto; i += 1) { const [px, py] = pts[i - 1]; const [x, y2] = pts[i]; ctx.quadraticCurveTo(px, py, (px + x) / 2, (py + y2) / 2); }
  ctx.stroke();
  ctx.restore();
}
