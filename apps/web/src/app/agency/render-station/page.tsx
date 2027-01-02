'use client';

/**
 * rt362 — the render station. A computer at Lumio that stays on keeps this
 * page open (in front, not minimised: a hidden tab stops drawing frames) and
 * it draws the designed version of every salon's autopilot posts — the 4:5
 * cover and the multi-clip reel — so no salon has to have its own page open.
 * The finished file goes to the API, which files it in that post's own salon
 * folder. Lumio staff only.
 */

import { trackBlob } from '../../../lib/library-track';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../../lib/auth';
import { apiBlob, apiFetch, apiUploadForm } from '../../../lib/api';
import { type DesignSpec } from '../../../lib/autopilot-design';
import { type DrawTemplate } from '../../../lib/design-template';
import { withLooks, type Look } from '../../../lib/subject-look';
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
      if (!items.length) {
        // rt745: free, and able to film → the waiting reels of the older look are taken a couple at a time (drawn in the next round)
        const more = mp4 ? await apiFetch<{ queued: number }>('/support/autopilot-render/refresh-reels', { method: 'POST', token, quiet: true }).catch(() => ({ queued: 0 })) : { queued: 0 };
        setNow(more.queued ? `Không còn bài chờ. Đang lấy ${more.queued} video cũ để dựng lại theo mẫu mới…` : 'Không có bài nào chờ thiết kế.'); return;
      }
      for (const it of items) {
        if (it.spec.kind === 'reel' && !mp4) { note(`${it.salon}: trình duyệt này không quay được MP4 — dùng Chrome hoặc Edge mới.`, false); continue; }
        setNow(`Đang dựng ${it.spec.kind === 'reel' ? 'reel' : 'ảnh bìa'} cho ${it.salon}…`);
        try {
          const blobs = await withLooks(await Promise.all(it.assets.map(async (a) => ({ id: a.id, mediaType: a.mediaType, words: a.words ?? [], focus: (a as { focus?: [number, number] | null }).focus ?? null, blob: await apiBlob(`/support/autopilot-render/assets/${a.id}/bytes`, token, 300_000) }))), it.assets, (id, frames) => apiFetch<Look>(`/support/autopilot-render/assets/${id}/look`, { token, method: 'POST', body: { frames }, quiet: true }));
          // rt590: a post with template options is drawn once per template; each goes up with its number.
          // rt596: the album's other pictures and the wide cover for Google come first, the cover(s) last.
          const outs = await designParts(it.spec, blobs, it.want,
            (url) => apiBlob(`/support/design-templates/image?url=${encodeURIComponent(url)}&tenant=${encodeURIComponent(it.tenantId ?? '')}`, token, 120_000), (it as { logo?: string | null }).logo ?? null,
            await trackBlob((it as { track?: { id: string } | null }).track, token), (it as { track?: { id: string } | null }).track?.id ?? null);
          for (const out of outs) {
            const form = new FormData();
            form.append('file', out.blob, out.name);
            if (out.opt !== undefined) form.append('opt', String(out.opt));
            if (out.slide !== undefined) form.append('slide', String(out.slide));
            if (out.size) form.append('size', out.size);
            if (out.cut) form.append('cut', out.cut);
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
        <ServerDraw token={token} />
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

interface ServerStatus { canDraw: boolean; why: string | null; lastRunAt: string | null; drawn: number; lastDrawnAt: string | null; lastError: string | null; everyMinutes: number; waitMinutes: number }
interface LearnedLooks { lastMonth: string | null; looks: { key: string; name: string; groups: string[]; month: string; score: number }[] }
const GROUP_VI: Record<string, string> = { NAIL: 'nail', BEAUTY: 'mi, tóc', CALM: 'spa', FOOD: 'quán ăn', CAFE: 'cà phê', CLEAN: 'nha khoa, dịch vụ' };
const clock = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : null);

/**
 * rt613: what the server does by itself — whether it can draw posts with no
 * browser open, how many it has drawn, and the looks the monthly refresh added
 * (each can be taken out again).
 */
function ServerDraw({ token }: { token: string | null }) {
  const [st, setSt] = useState<ServerStatus | null>(null);
  const [looks, setLooks] = useState<LearnedLooks | null>(null);
  const [ask, setAsk] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!token) return;
    setSt(await apiFetch<ServerStatus>('/support/autopilot-render/server', { token, quiet: true }).catch(() => null));
    setLooks(await apiFetch<LearnedLooks>('/support/design-recipes/learned', { token, quiet: true }).catch(() => null));
  }, [token]);
  useEffect(() => { void load(); const t = setInterval(() => void load(), 60_000); return () => clearInterval(t); }, [load]);
  if (!st) return null;
  const card = { padding: 12, borderRadius: 12, border: '1px solid var(--line)', background: 'var(--c111827)', display: 'grid', gap: 6 } as const;
  return (
    <>
      <div style={card}>
        <strong style={{ fontSize: 15, color: st.canDraw ? 'var(--ink-good)' : 'var(--ink-warn)' }}>{st.canDraw ? '● Máy chủ tự dựng: đang bật' : '○ Máy chủ tự dựng: chưa chạy được'}</strong>
        <span style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--c94a3b8)' }}>
          {st.canDraw
            ? `Bài ảnh chờ quá ${st.waitMinutes} phút mà chưa có trình duyệt nào dựng thì máy chủ tự dựng, ${st.everyMinutes} phút xem một lần. Video vẫn cần trang này.`
            : `Lý do: ${st.why ?? 'chưa rõ'}. Bài vẫn được dựng bằng trang này như trước.`}
        </span>
        {st.canDraw && (
          <span style={{ fontSize: 13, color: 'var(--ce2e8f0)' }}>
            Đã tự dựng {st.drawn} bài từ lúc máy chủ khởi động
            {clock(st.lastDrawnAt) ? ` · bài gần nhất lúc ${clock(st.lastDrawnAt)}` : ''}
            {clock(st.lastRunAt) ? ` · xem lần cuối lúc ${clock(st.lastRunAt)}` : ' · chưa tới lượt xem đầu tiên'}
          </span>
        )}
        {st.lastError && <span style={{ fontSize: 13, color: 'var(--ink-bad)' }}>Lỗi gần nhất: {st.lastError}</span>}
      </div>
      {looks && (
        <div style={card}>
          <strong style={{ fontSize: 15 }}>Mẫu máy tự thêm hằng tháng</strong>
          <span style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--c94a3b8)' }}>
            Mỗi tháng máy đề xuất vài mẫu mới, tự dựng thử và chỉ giữ mẫu được chấm cao. Mẫu được giữ sẽ xuất hiện làm một trong ba phương án của bài.
            {looks.lastMonth ? ` Lần chạy gần nhất: tháng ${looks.lastMonth}.` : ' Chưa chạy lần nào.'}
          </span>
          {looks.looks.length === 0 && <span style={{ fontSize: 13, color: 'var(--ce2e8f0)' }}>Chưa có mẫu nào được giữ.</span>}
          {looks.looks.map((l) => (
            <div key={l.key} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 13 }}>
              <span style={{ color: 'var(--ce2e8f0)', fontWeight: 600 }}>{l.name}</span>
              <span style={{ color: 'var(--c94a3b8)' }}>cho {l.groups.map((g) => GROUP_VI[g] ?? g).join(', ')} · thêm tháng {l.month} · điểm {l.score}</span>
              <button type="button"
                onClick={async () => {
                  if (ask !== l.key) { setAsk(l.key); return; }
                  setAsk(null);
                  await apiFetch(`/support/design-recipes/learned/${encodeURIComponent(l.key)}/remove`, { token, method: 'POST' }).catch(() => undefined);
                  void load();
                }}
                style={{ marginLeft: 'auto', padding: '4px 10px', borderRadius: 8, border: '1px solid var(--c334155)', background: 'transparent', color: ask === l.key ? 'var(--ink-bad)' : 'var(--ce2e8f0)', fontSize: 13, cursor: 'pointer' }}>
                {ask === l.key ? 'Bấm lần nữa để gỡ' : 'Gỡ mẫu này'}
              </button>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
