'use client';

/**
 * rt362 — the render station. A computer at Lumio that stays on keeps this
 * page open (in front, not minimised: a hidden tab stops drawing frames) and
 * it draws the designed version of every salon's autopilot posts — the 4:5
 * cover and the multi-clip reel — so no salon has to have its own page open.
 * The finished file goes to the API, which files it in that post's own salon
 * folder. Lumio staff only.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../../lib/auth';
import { apiBlob, apiFetch, apiUploadForm } from '../../../lib/api';
import { type DesignSpec } from '../../../lib/autopilot-design';
import { type DrawTemplate } from '../../../lib/design-template';
import { designParts, type PartsWant } from '../../../lib/design-parts';
import { designFontClass, useDesignFonts } from '../../../lib/design-fonts';
import { clipFormat } from '../../../components/office/studio-render';

interface Todo { id: string; tenantId?: string; salon: string; want?: PartsWant; spec: DesignSpec & { options?: { template?: DrawTemplate }[] }; assets: { id: string; mediaType: string; words?: { t: string; s: number; e: number }[] }[] }
const EVERY_MS = 2 * 60 * 1000;

export default function RenderStation() {
  useDesignFonts();
  const { token, ready } = useAuth();
  const router = useRouter();
  const [on, setOn] = useState(true);
  const [now, setNow] = useState<string>('Đang chờ…');
  const [log, setLog] = useState<{ at: string; text: string; ok: boolean }[]>([]);
  const [made, setMade] = useState(0);
  // rt365: browsers only let a page make sound after one click on it.
  const [sound, setSound] = useState(() => typeof navigator !== 'undefined' && !!(navigator as unknown as { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive);
  const busy = useRef(false);
  const fails = useRef(new Map<string, number>());

  useEffect(() => { if (ready && !token) router.replace('/login'); }, [ready, token, router]);
  const note = (text: string, ok = true) => setLog((l) => [{ at: new Date().toLocaleTimeString('vi-VN'), text, ok }, ...l].slice(0, 60));

  const round = useCallback(async () => {
    if (!token || busy.current) return;
    busy.current = true;
    try {
      if (document.visibilityState !== 'visible') { setNow('Cửa sổ đang ẩn — để trang này ở trên cùng thì mới dựng được.'); return; }
      const { items } = await apiFetch<{ items: Todo[] }>('/support/autopilot-render/todo', { token, quiet: true });
      const mp4 = clipFormat()?.ext === 'mp4';
      if (!items.length) { setNow('Không có bài nào chờ thiết kế.'); return; }
      for (const it of items) {
        if (it.spec.kind === 'reel' && !mp4) { note(`${it.salon}: trình duyệt này không quay được MP4 — dùng Chrome hoặc Edge mới.`, false); continue; }
        setNow(`Đang dựng ${it.spec.kind === 'reel' ? 'reel' : 'ảnh bìa'} cho ${it.salon}…`);
        try {
          const blobs = await Promise.all(it.assets.map(async (a) => ({ id: a.id, mediaType: a.mediaType, words: a.words ?? [], blob: await apiBlob(`/support/autopilot-render/assets/${a.id}/bytes`, token, 300_000) })));
          // rt590: a post with template options is drawn once per template; each goes up with its number.
          // rt596: the album's other pictures and the wide cover for Google come first, the cover(s) last.
          const outs = await designParts(it.spec, blobs, it.want,
            (url) => apiBlob(`/support/design-templates/image?url=${encodeURIComponent(url)}&tenant=${encodeURIComponent(it.tenantId ?? '')}`, token, 120_000));
          for (const out of outs) {
            const form = new FormData();
            form.append('file', out.blob, out.name);
            if (out.opt !== undefined) form.append('opt', String(out.opt));
            if (out.slide !== undefined) form.append('slide', String(out.slide));
            if (out.size) form.append('size', out.size);
            await apiUploadForm(`/support/autopilot-render/${it.id}`, form, token, undefined, undefined, 10 * 60_000);
          }
          setMade((n) => n + 1);
          note(`${it.salon}: xong ${it.spec.kind === 'reel' ? 'reel' : 'ảnh bìa'} "${it.spec.headline}".`);
        } catch (e) {
          const k = (fails.current.get(it.id) ?? 0) + 1;
          fails.current.set(it.id, k);
          note(`${it.salon}: lỗi (${e instanceof Error ? e.message : 'không rõ'})${k >= 2 ? ' — bỏ qua, bài giữ ảnh/clip gốc.' : ' — sẽ thử lại.'}`, false);
          if (k >= 2) {
            const f = new FormData(); f.append('skip', 'true');
            await apiUploadForm(`/support/autopilot-render/${it.id}`, f, token).catch(() => undefined);
          }
        }
      }
      setNow('Xong lượt này.');
    } catch (e) {
      setNow(`Không lấy được việc: ${e instanceof Error ? e.message : 'lỗi'}`);
    } finally {
      busy.current = false;
    }
  }, [token]);

  useEffect(() => {
    if (!on || !token) return;
    void round();
    const t = setInterval(() => void round(), EVERY_MS);
    return () => clearInterval(t);
  }, [on, token, round]);

  // Keep the screen (and so the drawing) awake while the station runs, where the browser allows.
  useEffect(() => {
    if (!on) return;
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as unknown as { wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> } };
    nav.wakeLock?.request('screen').then((l) => { lock = l; }).catch(() => undefined);
    return () => { void lock?.release().catch(() => undefined); };
  }, [on]);

  return (
    <main className={designFontClass} style={{ fontFamily: 'inherit', minHeight: '100vh', background: 'var(--c0b1120)', color: 'var(--ce2e8f0)', padding: '16px max(16px, env(safe-area-inset-right))' }}>
      <div style={{ maxWidth: 820, margin: '0 auto', display: 'grid', gap: 12 }}>
        <Link href="/agency" style={{ color: 'var(--ink-link)', fontSize: 14, textDecoration: 'none' }}>← Danh sách tiệm</Link>
        <h1 style={{ margin: 0, fontSize: 22 }}>Máy dựng ảnh, video</h1>
        <p style={{ margin: 0, fontSize: 14, color: 'var(--c94a3b8)', lineHeight: 1.5 }}>
          Để trang này mở trên máy tính luôn bật, cửa sổ ở trên cùng (không thu nhỏ). Cứ 2 phút trang tự lấy các bài Tự động đăng bài
          đang chờ thiết kế của mọi tiệm, dựng ảnh bìa và reel, rồi gửi lên. Tắt máy thì bài vẫn đăng bằng ảnh/clip gốc.
        </p>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', padding: 12, borderRadius: 12, border: '1px solid var(--line)', background: 'var(--c111827)' }}>
          <strong style={{ fontSize: 15, color: on ? 'var(--ink-good)' : 'var(--ink-warn)' }}>{on ? '● Đang chạy' : '○ Đang dừng'}</strong>
          <span style={{ fontSize: 14 }}>{now}</span>
          <span style={{ fontSize: 14, color: 'var(--c94a3b8)' }}>Đã dựng: {made}</span>
          {!sound && (
            <button type="button" onClick={() => { try { void new AudioContext().resume(); } catch { /* no audio */ } setSound(true); }}
              style={{ padding: '8px 14px', borderRadius: 10, border: '1px solid transparent', background: '#b45309', color: '#fff', fontSize: 14, cursor: 'pointer' }}>
              Bấm 1 lần để reel có nhạc
            </button>
          )}
          <button type="button" onClick={() => setOn((v) => !v)}
            style={{ marginLeft: 'auto', padding: '8px 14px', borderRadius: 10, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--ce2e8f0)', fontSize: 14, cursor: 'pointer' }}>
            {on ? 'Dừng' : 'Chạy lại'}
          </button>
        </div>
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 4 }}>
          {log.map((l, i) => (
            <li key={i} style={{ fontSize: 13, color: l.ok ? 'var(--ce2e8f0)' : 'var(--ink-bad)' }}>
              <span style={{ color: 'var(--c94a3b8)' }}>{l.at}</span> · {l.text}
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
