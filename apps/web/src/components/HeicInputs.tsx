'use client';

/**
 * rt730 — every file box in the app takes iPhone photos. One listener for the
 * whole app instead of a change in each of its forty upload buttons: when a
 * HEIC this browser cannot open is picked, it becomes a JPEG first and the
 * screen gets that, as if it had been picked. Nothing happens for other files.
 */
import { useEffect, useState } from 'react';
import { isHeic, openableOr, needsHeic, widerAccept } from '../lib/heic';

const APPLE = () => /apple/i.test(navigator.vendor || '');
const fileBox = (t: EventTarget | null): HTMLInputElement | null => (t instanceof HTMLInputElement && t.type === 'file' ? t : null);

export function HeicInputs() {
  const [at, setAt] = useState<{ n: number; of: number } | null>(null); const [vi, setVi] = useState(true);
  useEffect(() => {
    if (APPLE()) return; // Safari opens HEIC by itself
    const passed = new WeakSet<HTMLInputElement>();
    const onClick = (e: Event) => { const box = fileBox(e.target); if (box) { const a = widerAccept(box.accept); if (a !== box.accept) box.accept = a; } };
    const onChange = (e: Event) => {
      const box = fileBox(e.target); if (!box || box.dataset.heic === 'self') return; // the library's own boxes open each photo as its turn comes, with their own progress
      if (passed.has(box)) { passed.delete(box); return; } // our own second event, with the JPEGs in it
      const files = Array.from(box.files ?? []); const mine = files.filter((f) => isHeic(f) || /^image\/jpe?g$/i.test(f.type) || /\.jpe?g$/i.test(f.name));
      if (!mine.some(isHeic)) return; // renamed ones are caught where the photo is opened
      e.stopImmediatePropagation();
      void (async () => {
        try { setVi((window.localStorage.getItem('lumio_lang') ?? document.documentElement.lang ?? '').startsWith('vi')); } catch { /* keep */ }
        const todo = files.filter(isHeic).length; let n = 0; const out = new DataTransfer();
        for (const f of files) {
          if (isHeic(f) && (await needsHeic(f))) { n += 1; setAt({ n, of: todo }); out.items.add(await openableOr(f)); } else out.items.add(f);
        }
        setAt(null);
        if (!box.isConnected) return;
        box.files = out.files; passed.add(box); box.dispatchEvent(new Event('change', { bubbles: true })); passed.delete(box);
      })();
    };
    // on an Android phone "image/*" already shows them, and a longer list would swap the photo picker for the file browser
    if (!/android/i.test(navigator.userAgent)) document.addEventListener('click', onClick, true); window.addEventListener('change', onChange, true);
    return () => { document.removeEventListener('click', onClick, true); window.removeEventListener('change', onChange, true); };
  }, []);
  if (!at) return null;
  // over the whole page: a second pick meanwhile would land in the wrong box
  return (
    <div role="status" style={{ position: 'fixed', inset: 0, zIndex: 10000, display: 'flex', alignItems: 'flex-end', justifyContent: 'center', padding: 24, background: 'rgba(15,23,42,.25)', cursor: 'progress' }}>
      <span style={{ background: '#0f172a', color: '#fff', borderRadius: 12, padding: '12px 18px', fontSize: 15, lineHeight: 1.4, boxShadow: '0 10px 30px rgba(15,23,42,.35)' }}>{vi ? `Đang mở ảnh iPhone ${at.n}/${at.of}` : `Opening iPhone photo ${at.n} of ${at.of}`}</span>
    </div>
  );
}
