'use client';

/**
 * rt545 — the client's link in English.
 *
 * Most of the plan link (the report, the plan, the month) is Vietnamese —
 * written by the team and by the server. When the reader picks EN, this
 * wrapper collects the Vietnamese lines it is showing, asks the server for
 * English once (cached on the server and in this tab), and shows them in
 * place. Picking VI puts every original line back. Lines React redraws are
 * caught by a MutationObserver and swapped again from the cache.
 */
import { useEffect, useRef, type ReactNode } from 'react';

const VI = /[àáâãèéêìíòóôõùúýăđĩũơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i;
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'CODE', 'PRE']);
const STORE = 'lumio_en_cache_v1';
const mem = new Map<string, string>();
let loaded = false;
function loadStore() {
  if (loaded) return; loaded = true;
  try { const o = JSON.parse(window.sessionStorage.getItem(STORE) || '{}') as Record<string, string>; for (const [k, v] of Object.entries(o)) mem.set(k, v); } catch { /* fine */ }
}
function saveStore() {
  try { const o: Record<string, string> = {}; let n = 0; for (const [k, v] of mem) { o[k] = v; if (++n > 3000) break; } window.sessionStorage.setItem(STORE, JSON.stringify(o)); } catch { /* fine */ }
}

export function AutoTranslate({ on, translate, children }: { on: boolean; translate: (texts: string[]) => Promise<{ map: Record<string, string> }>; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const originals = useRef(new Map<Text, string>());
  const pending = useRef(new Set<string>());
  const failed = useRef(new Set<string>());

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const orig = originals.current;
    if (!on) {
      for (const [node, text] of orig) if (node.isConnected && node.nodeValue !== text) node.nodeValue = text;
      orig.clear();
      return;
    }
    loadStore();
    let applying = false;
    let timer: number | null = null;
    let alive = true;

    const nodes = (): Text[] => {
      const out: Text[] = [];
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
        acceptNode: (n) => {
          const p = n.parentElement;
          if (!p || SKIP.has(p.tagName) || p.closest('[data-no-translate]') || p.isContentEditable) return NodeFilter.FILTER_REJECT;
          return VI.test(n.nodeValue || '') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
        },
      });
      for (let n = w.nextNode(); n; n = w.nextNode()) out.push(n as Text);
      return out;
    };
    const apply = () => {
      applying = true;
      const missing = new Set<string>();
      for (const n of nodes()) {
        const raw = n.nodeValue || '';
        const core = raw.trim();
        const en = mem.get(core);
        if (en) {
          if (!orig.has(n)) orig.set(n, raw);
          const lead = raw.slice(0, raw.indexOf(core));
          const tail = raw.slice(raw.indexOf(core) + core.length);
          n.nodeValue = `${lead}${en}${tail}`;
        } else if (core.length <= 600 && !pending.current.has(core) && !failed.current.has(core)) missing.add(core);
      }
      applying = false;
      return [...missing];
    };
    const fetchMissing = async (list: string[]) => {
      for (let i = 0; i < list.length && alive; i += 120) {
        const part = list.slice(i, i + 120);
        part.forEach((s) => pending.current.add(s));
        try {
          const { map } = await translate(part);
          for (const s of part) { if (map[s]) mem.set(s, map[s]); else failed.current.add(s); }
          saveStore();
        } catch { part.forEach((s) => failed.current.add(s)); }
        finally { part.forEach((s) => pending.current.delete(s)); }
        if (alive) apply();
      }
    };
    const run = () => { const miss = apply(); if (miss.length) void fetchMissing(miss); };
    run();
    const obs = new MutationObserver(() => {
      if (applying) return;
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(run, 250);
    });
    obs.observe(root, { subtree: true, childList: true, characterData: true });
    return () => { alive = false; obs.disconnect(); if (timer) window.clearTimeout(timer); };
  }, [on, translate]);

  return <div ref={ref} lang={on ? 'en' : undefined}>{children}</div>;
}
