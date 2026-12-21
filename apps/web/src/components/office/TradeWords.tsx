'use client';

/**
 * rt535 — the report's own fixed labels in the business's trade. The server
 * already rewrites everything it sends (growth/trade-shape); the headings and
 * tiles written in this app said "tiệm", "đặt lịch", "thợ" for a bonsai garden.
 * This scope applies the SAME pairs the server sent (view.tradeWords) to the
 * text inside it, and keeps doing so as React updates it. Inputs and anything
 * marked data-raw are left alone. Empty pairs (a salon) = nothing happens.
 */
import { useEffect, useRef, type ReactNode } from 'react';

const TRIGGER = /tiệm|Tiệm|lịch|Lịch|thợ|Thợ|Book|đặt|Đặt|dịch vụ|Dịch vụ|near me|Order/;

export function TradeWords({ pairs, keep, children }: { pairs?: [string, string, string][] | null; /** rt556: names never re-worded (the business's own name) */ keep?: string[] | null; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root || !pairs?.length) return;
    let res: [RegExp, string][] = [];
    try { res = pairs.map(([p, f, r]) => [new RegExp(p, f), r]); } catch { return; }
    const fix = (n: Node) => {
      const t = n.nodeValue ?? '';
      if (!TRIGGER.test(t)) return;
      const el = n.parentElement;
      if (!el || el.closest('textarea, input, [data-raw], [contenteditable="true"], script, style')) return;
      let out = t;
      const names = (keep ?? []).filter((k) => k && k.length > 2).sort((a, b) => b.length - a.length);
      names.forEach((k, i) => { out = out.split(k).join(`\u0000${i}\u0000`); });
      for (const [re, r] of res) out = out.replace(re, r);
      names.forEach((k, i) => { out = out.split(`\u0000${i}\u0000`).join(k); });
      if (out !== t) n.nodeValue = out;
    };
    const sweep = (start: Node) => {
      if (start.nodeType === Node.TEXT_NODE) { fix(start); return; }
      const w = document.createTreeWalker(start, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) fix(n);
    };
    sweep(root);
    const mo = new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === 'characterData') fix(m.target);
        else m.addedNodes.forEach((n) => sweep(n));
      }
    });
    mo.observe(root, { subtree: true, childList: true, characterData: true });
    return () => mo.disconnect();
  }, [pairs, keep]);
  return <div ref={ref}>{children}</div>;
}
