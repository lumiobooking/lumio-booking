/** The first {...} object in a model's answer. */
export function firstJson(text: string): Record<string, unknown> | null {
  const a = text.indexOf('{');
  if (a < 0) return null;
  let depth = 0, inStr = false, esc = false;
  for (let i = a; i < text.length; i++) {
    const c = text[i];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) { try { const o = JSON.parse(text.slice(a, i + 1)); return o && typeof o === 'object' ? (o as Record<string, unknown>) : null; } catch { return null; } }
  }
  return null;
}
