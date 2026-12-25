'use client';

/**
 * Văn phòng AI › Tự động đăng bài (rt357).
 *
 * The salon does one thing here: pour photos and clips in, and say which may
 * show a customer's face. Lumio reads and scores each one, plans two weeks of
 * posts, and checks its own work. The owner approves a week with one tap
 * ("Duyệt hết"), or hands it over ("Tự làm hết"). Nothing goes out unapproved.
 */

import { binMatch } from '../../lib/bin-search';
import { ChangeEvent, DragEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SalonShell } from '../SalonShell';
import { useAuth } from '../../lib/auth';
import { apiBlob, apiFetch, apiUploadForm, liveRead } from '../../lib/api';
import { type DesignSpec } from '../../lib/autopilot-design';
import { type DrawTemplate } from '../../lib/design-template';
import { designParts, type PartsWant } from '../../lib/design-parts';
import { designFontClass, useDesignFonts } from '../../lib/design-fonts';
import { clipFormat } from './studio-render';
import { Card, PageTitle, PreviewNote, btn, useVi } from './OfficeKit';
import { BookButtonsCard } from './BookButtonsCard';
import { BinFolders } from './BinFolders';
import { sendToBin } from '../../lib/bin-send';
import { VIDEO_MAX_SEC } from '../../lib/autopilot-media';

type Mode = 'off' | 'review' | 'auto';
interface AssetView {
  id: string; url: string; posterUrl: string | null; mediaType: 'photo' | 'video'; durationSec: number | null;
  category: string; subject: string; quality: number | null; flags: string[]; faceOk: boolean;
  status: 'new' | 'ready' | 'rejected' | 'used'; reason: string | null; createdAt: string; source?: string;
}
interface PostView {
  id: string; message: string; media: { url: string; kind: 'image' | 'video' }[]; scheduledAt: string; status: string;
  approved: boolean; approvedBy: string | null; note: string | null; channels: string[]; poster?: string | null; flagged?: boolean;
}
interface View {
  canChange: boolean;
  team?: boolean;
  /** rt624: this shop's posts come from its month plan; nothing is scheduled from this screen */
  byPlan?: boolean;
  /** rt620: Vietnamese is offered only to a shop in Vietnam */
  viAllowed?: boolean;
  settings: { mode: Mode; language: 'auto' | 'vi' | 'en' | 'fr'; perWeek: number; channels: string[]; times: string[]; useExisting?: boolean; driveFolder?: string; music?: boolean; voice?: boolean };
  channels: { facebook: boolean; instagram: boolean };
  categories: { key: string; label: string }[];
  counts: { total: number; ready: number; used: number; waiting: number; faces: number; rejected: number };
  need: number;
  assets: AssetView[];
  weeks: { monday: string; sunday: string; posts: PostView[] }[];
  timezone: string;
  drive?: { email: string | null; keyState?: 'missing' | 'invalid' | 'ok'; keyProblem?: 'not_json' | 'not_a_key_file' | 'bad_private_key' | null; keyLength?: number; folder: string | null; last: { at: string; added: number; error: string | null } | null };
}

/**
 * rt496: the same screen twice. The full one (Văn phòng AI › Tự động đăng bài),
 * and `binOnly` — just the salon's stock of photos and clips, under Marketing
 * (asked "đưa nó xuống mục marketing để nhìn trực quan và dễ kiếm hơn"): where
 * they come from, pour more in, and what is in it. No plan, no settings.
 */
export function AutopilotScreen({ binOnly = false }: { binOnly?: boolean }) {
  useDesignFonts();
  return <SalonShell><div className={designFontClass} style={{ fontFamily: 'inherit' }}><Inner binOnly={binOnly} /></div></SalonShell>;
}

const SOURCE: Record<string, string> = { library: 'Thư viện', footage: 'Video AI', shop_sent: 'Tiệm gửi', drive: 'Drive' };

function DriveField({ initial, disabled, onSave, L }: { initial: string; disabled: boolean; onSave: (v: string) => void; L: (vi: string, en: string) => string }) {
  const [v, setV] = useState(initial ? `https://drive.google.com/drive/folders/${initial}` : '');
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      <input value={v} onChange={(e) => setV(e.target.value)} placeholder="https://drive.google.com/drive/folders/…" disabled={disabled}
        style={{ flex: '1 1 260px', minWidth: 0, padding: '8px 10px', borderRadius: 8, border: '1px solid var(--c334155)', background: 'var(--c0f172a)', color: 'var(--ce2e8f0)', fontSize: 14 }} />
      <button type="button" style={btn('primary')} disabled={disabled} onClick={() => onSave(v)}>{L('Lưu', 'Save')}</button>
      {initial && <button type="button" style={btn()} disabled={disabled} onClick={() => { setV(''); onSave(''); }}>{L('Bỏ nối', 'Unlink')}</button>}
    </div>
  );
}

const isFaceWait = (a: AssetView) => (a.reason ?? '').startsWith('Có mặt khách');
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

function Inner({ binOnly = false }: { binOnly?: boolean }) {
  const { token } = useAuth();
  const { vi, L } = useVi();
  const [view, setView] = useState<View | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [faceOk, setFaceOk] = useState(false);
  // rt599: the list shows two rows, and more only when asked — it used to run the whole length of the bin
  const [more, setMore] = useState(16);
  const [upload, setUpload] = useState<{ done: number; total: number; skipped: string[] } | null>(null);
  const [tab, setTab] = useState<'all' | 'ready' | 'faces' | 'rejected' | 'new'>('all');
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    if (!token) return;
    liveRead();
    try { setView(await apiFetch<View>('/autopilot', { token })); setErr(null); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Lỗi tải'); }
  }, [token]);
  useEffect(() => { void load(); }, [load]);
  // Items are read in the background: refresh while some are still being read.
  useEffect(() => {
    if (!view?.counts.waiting) return;
    const t = setTimeout(() => void load(), 6000);
    return () => clearTimeout(t);
  }, [view, load]);

  // rt361: Ngọc draws the designed version of planned posts while this page is
  // open (the API has no drawing tools). One at a time; a failure is skipped
  // after a second try, and the post keeps its original photo or clip.
  const [design, setDesign] = useState<{ n: number; of: number } | null>(null);
  const [open, setOpen] = useState<PostView | null>(null);
  const designing = useRef(false);
  const failed = useRef(new Map<string, number>());
  const runDesign = useCallback(async () => {
    if (!token || designing.current || typeof document === 'undefined' || document.visibilityState !== 'visible') return;
    designing.current = true;
    try {
      const todo = await apiFetch<{ items: { id: string; want?: PartsWant; spec: DesignSpec & { options?: { template?: DrawTemplate }[] }; assets: { id: string; mediaType: string; words?: { t: string; s: number; e: number }[] }[] }[] }>('/autopilot/design/todo', { token, quiet: true });
      const mp4 = clipFormat()?.ext === 'mp4';
      const items = todo.items.filter((x) => x.spec.kind === 'photo' || mp4);
      let n = 0;
      for (const it of items) {
        setDesign({ n: n + 1, of: items.length });
        try {
          const blobs = await Promise.all(it.assets.map(async (a) => ({ id: a.id, mediaType: a.mediaType, words: a.words ?? [], blob: await apiBlob(`/autopilot/assets/${a.id}/bytes`, token, 300_000) })));
          const outs = await designParts(it.spec, blobs, it.want,
            (url) => apiBlob(`/content/design-templates/image?url=${encodeURIComponent(url)}`, token, 120_000), (it as { logo?: string | null }).logo ?? null,
            (it as { track?: { id: string } | null }).track?.id ? await apiBlob(`/music/${encodeURIComponent((it as { track?: { id: string } | null }).track?.id ?? '')}/bytes`, token, 120_000).catch(() => null) : null);
          for (const out of outs) {
            const f = new FormData(); f.append('file', out.blob, out.name);
            const up = await apiUploadForm<{ url: string }>(out.kind === 'image' ? '/uploads/post-image' : '/uploads/post-video', f, token, undefined, undefined, 10 * 60_000);
            await apiFetch(`/autopilot/design/${it.id}`, { token, method: 'POST', body: { url: up.url, ...(out.opt !== undefined ? { opt: out.opt } : {}), ...(out.slide !== undefined ? { slide: out.slide } : {}), ...(out.cut ? { cut: out.cut } : {}), ...(out.size ? { size: out.size } : {}) } });
          }
        } catch {
          const k = (failed.current.get(it.id) ?? 0) + 1;
          failed.current.set(it.id, k);
          if (k >= 2) await apiFetch(`/autopilot/design/${it.id}`, { token, method: 'POST', body: { skip: true }, quiet: true }).catch(() => undefined);
        }
        n += 1;
      }
      if (n) await load();
    } catch { /* nothing to draw, or offline: the posts keep their originals */ }
    finally { designing.current = false; setDesign(null); }
  }, [token, load]);
  useEffect(() => {
    if (!view || view.settings.mode === 'off') return;
    const t = setTimeout(() => void runDesign(), 1500);
    return () => clearTimeout(t);
  }, [view, runDesign]);

  const act = async (key: string, fn: () => Promise<unknown>, ok?: string) => {
    setBusy(key); setMsg(null);
    try { await fn(); if (ok) setMsg({ ok: true, text: ok }); await load(); }
    catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'Lỗi' }); }
    finally { setBusy(null); }
  };

  /**
   * rt374: "Đăng ngay" shows the whole way out — the publisher picks the post
   * up within a minute, so the page watches it until it is out (or failed) and
   * says which, instead of going quiet.
   */
  const postNow = async (id: string) => {
    setBusy(`now-${id}`); setMsg({ ok: true, text: L('Đang gửi bài lên Facebook / Instagram — thường mất dưới 1 phút…', 'Sending to Facebook / Instagram — usually under a minute…') });
    try {
      await apiFetch(`/autopilot/posts/${id}/now`, { token, method: 'POST' });
      for (let i = 0; i < 24; i += 1) {
        await new Promise((r) => setTimeout(r, 5000));
        liveRead();
        const v = await apiFetch<View>('/autopilot', { token });
        setView(v);
        const p = v.weeks.flatMap((w) => w.posts).find((x) => x.id === id);
        if (!p) break;
        if (p.status === 'posted') { setMsg({ ok: true, text: L('✓ Đã đăng lên Facebook · Instagram. Mở Trang của tiệm để xem bài.', '✓ Posted to Facebook · Instagram.') }); return; }
        if (p.status !== 'scheduled') { setMsg({ ok: false, text: L(`Đăng không được: ${p.note ?? p.status}`, `Could not post: ${p.note ?? p.status}`) }); return; }
      }
      setMsg({ ok: true, text: L('Bài đang trong hàng đăng — tải lại trang sau ít phút để xem kết quả.', 'In the posting queue — check back in a few minutes.') });
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'Lỗi' }); }
    finally { setBusy(null); }
  };

  const saveSettings = (patch: Partial<View['settings']>) => act('settings', async () => {
    const r = await apiFetch<{ approved: number }>('/autopilot/settings', { token, method: 'PATCH', body: { ...view!.settings, ...patch } });
    if (patch.mode === 'auto' && r?.approved) setMsg({ ok: true, text: L(`Đã chuyển sang Tự làm hết — ${r.approved} bài đang chờ cũng được duyệt.`, `Switched to full auto — ${r.approved} waiting posts approved too.`) });
  }, patch.mode && patch.mode !== 'auto' ? L('Đã lưu.', 'Saved.') : undefined);

  // ---------------------------------------------------------------- upload
  // Files already in the bin from this tab: picking the whole batch again after a
  // dropped connection uploads only what is missing.
  const doneKeys = useRef(new Set<string>());
  const keyOf = (f: File) => `${f.name}|${f.size}|${f.lastModified}`;

  /** One file: measured, uploaded, put in the bin (lib/bin-send, shared with the shop's own page). */
  const sendOne = async (f: File, folder?: string, before?: boolean): Promise<string | null> => {
    const note = await sendToBin(f, { token, L, folder, before, faceOk });
    if (!note) doneKeys.current.add(keyOf(f));
    return note;
  };

  const addFiles = async (files: File[], folder?: string, before?: boolean) => {
    if (!token || !files.length) return;
    const fresh = files.filter((f) => !doneKeys.current.has(keyOf(f)));
    const already = files.length - fresh.length;
    const list = fresh.slice(0, 40);
    const skipped: string[] = [];
    let sent = 0;
    setUpload({ done: 0, total: list.length, skipped }); setMsg(null);
    const queue = [...list];
    // One at a time: the media host takes a single upload connection per salon —
    // parallel uploads were seen to hang and fail in production (08/12).
    const worker = async () => {
      for (let f = queue.shift(); f; f = queue.shift()) {
        let note: string | null = null;
        for (let attempt = 0; attempt < 2; attempt += 1) {
          try { note = await sendOne(f, folder, before); if (!note) sent += 1; break; }
          catch (e) {
            const lost = e instanceof Error && /kết nối|chậm|network|timeout/i.test(e.message);
            if (lost && attempt === 0) continue; // one more try after a dropped connection
            note = `${f.name}: ${e instanceof Error ? e.message : L('lỗi tải lên', 'upload failed')}`;
          }
        }
        if (note) skipped.push(note);
        setUpload((u) => (u ? { ...u, done: u.done + 1, skipped: [...skipped] } : u));
      }
    };
    await worker();
    const extra = already ? L(` (${already} file đã có trong kho, bỏ qua)`, ` (${already} already in the bin, skipped)`) : '';
    setMsg(sent
      ? { ok: true, text: L(`Đã nhận ${sent} ảnh/video${extra}. Lumio đang xem và chấm điểm từng cái.`, `Got ${sent} items${extra}. Lumio is reading and scoring each one.`) }
      : { ok: already > 0, text: already ? L(`Các file này đã có trong kho${extra}.`, `These are already in the bin.`) : L('Chưa tải lên được file nào.', 'Nothing was uploaded.') });
    if (skipped.length && skipped.length < list.length) skipped.push(L('Chọn lại cả lô để thử lại — file đã lên sẽ được bỏ qua.', 'Pick the whole batch again to retry — files already in are skipped.'));
    setUpload((u) => (u ? { ...u, done: u.total, skipped: [...skipped] } : u));
    await load();
  };
  const onPick = (e: ChangeEvent<HTMLInputElement>) => { const fs = Array.from(e.target.files ?? []); e.target.value = ''; void addFiles(fs); };
  const onDrop = (e: DragEvent) => { e.preventDefault(); setDrag(false); void addFiles(Array.from(e.dataTransfer.files ?? [])); };

  const catLabel = (k: string) => view?.categories.find((c) => c.key === k)?.label ?? k;
  // rt634: the search box narrows whichever tab is open
  const [q, setQ] = useState('');
  const shown = useMemo(() => (view?.assets ?? []).filter((a) => tab === 'all' ? true
    : tab === 'faces' ? isFaceWait(a) : tab === 'rejected' ? a.status === 'rejected' && !isFaceWait(a) : a.status === tab)
    .filter((a) => binMatch(q, a, view?.categories.find((c) => c.key === a.category)?.label ?? '')), [view, tab, q]);
  const when = (iso: string) => new Date(iso).toLocaleString(vi ? 'vi-VN' : 'en-US', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: view?.timezone });

  if (err) return <div style={{ padding: 16 }}><PreviewNote /><Card><p style={{ color: 'var(--ink-bad)', margin: 0 }}>{err}</p></Card></div>;
  if (!view) return <div style={{ padding: 16, color: 'var(--c94a3b8)' }}>{L('Đang tải…', 'Loading…')}</div>;
  const s = view.settings;
  const noChannel = !view.channels.facebook;

  return (
    <div style={{ padding: 16, maxWidth: 1100, margin: '0 auto', display: 'grid', gap: 14 }}>
      <PreviewNote />
      {binOnly ? (
        <PageTitle
          title={L('Kho ảnh, video của tiệm', 'Photo & video stock')}
          sub={L(`Mọi ảnh, video Lumio dùng để đăng bài cho tiệm: ${view.counts.total} trong kho, ${view.counts.ready} sẵn sàng, ${view.counts.used} đã lên bài.`, `Everything Lumio posts from: ${view.counts.total} in stock, ${view.counts.ready} ready, ${view.counts.used} posted.`)}
        />
      ) : <PageTitle
        title={L('Tự động đăng bài', 'Auto posting')}
        sub={L('Tiệm chỉ cần đổ ảnh, video vào. Lumio phân loại, chấm điểm, lên lịch 2 tuần và tự kiểm tra trước khi đăng.', 'Pour in photos and clips. Lumio sorts, scores, plans two weeks and checks its own work before anything posts.')}
      />}
      {msg && <div role="status" style={{ padding: '10px 12px', borderRadius: 10, background: msg.ok ? 'var(--c052e16)' : 'var(--c450a0a)', color: msg.ok ? 'var(--ink-good)' : 'var(--ink-bad)', fontSize: 14 }}>{msg.text}</div>}

      {/* rt597: the library as the trade's folders, checked against the plan ahead */}
      {binOnly && <BinFolders token={token} L={L} onAdd={(files, folder, before) => void addFiles(files, folder || undefined, before)} reloadKey={view.counts.total + view.counts.ready} busy={!!upload && upload.done < upload.total} />}

      {/* rt665: most owners do not sort anything — they put everything in one Google Drive folder once. The team links
          that folder here, on the page they already work on; the machine fetches and files each one. */}
      {binOnly && view.drive?.email && (
        <Card>
          <h2 style={h2}>{L('Tiệm đã tải sẵn lên Google Drive?', 'The shop already keeps everything on Google Drive?')}</h2>
          <div style={{ display: 'grid', gap: 6, fontSize: 14, color: 'var(--ce2e8f0)' }}>
            <span style={{ fontSize: 13, color: 'var(--c94a3b8)', lineHeight: 1.5 }}>{L('Không cần tải lại hay phân loại. Nhờ tiệm chia sẻ thư mục đó (quyền Người xem) cho email dưới đây, rồi dán link thư mục vào ô. Máy tự lấy file mới mỗi 30 phút và tự xếp vào đúng ô; nhân viên chỉ sửa chỗ xếp sai.', 'No re-uploading and no sorting. Ask the shop to share that folder (Viewer) with the email below, then paste the folder link. New files are fetched every 30 minutes and filed in the right box; the team only fixes what was filed wrong.')}</span>
            <code style={{ fontSize: 13, padding: '6px 8px', borderRadius: 8, background: 'var(--c0f172a)', userSelect: 'all', overflowWrap: 'anywhere' }}>{view.drive.email}</code>
            <DriveField initial={view.drive.folder ?? ''} disabled={!view.canChange || busy === 'settings'} onSave={(v) => saveSettings({ driveFolder: v })} L={L} />
            {view.drive.folder && <span style={{ fontSize: 13, color: 'var(--ink-good)' }}>{L('Đã nối thư mục. Máy xem thư mục mỗi 30 phút.', 'Folder linked. Checked every 30 minutes.')}</span>}
            {view.drive.last && <span style={{ fontSize: 13, color: view.drive.last.error ? 'var(--ink-bad)' : 'var(--c94a3b8)' }}>{view.drive.last.error ?? L(`Lần lấy gần nhất: ${view.drive.last.added} file mới.`, `Last check: ${view.drive.last.added} new.`)}</span>}
          </div>
        </Card>
      )}

      {/* ---------------------------------------------------------- how much it does alone */}
      {!binOnly && <Card>
        <h2 style={h2}>{L('Cách làm', 'How it runs')}</h2>
        {noChannel && <p style={{ margin: '0 0 10px', color: 'var(--ink-warn)', fontSize: 14 }}>{L('Tiệm chưa nối Facebook Page — nối trong Cài đặt › Kênh để Lumio đăng được.', 'No Facebook Page connected yet — connect it in Settings › Channels so Lumio can post.')}</p>}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
          {([
            ['off', L('Tắt', 'Off'), L('Không lên lịch gì. Ảnh vẫn được giữ trong kho.', 'Nothing is planned. The bin keeps your items.')],
            ['review', L('Duyệt mỗi tuần', 'Approve weekly'), L('Lumio lên lịch 2 tuần. Chủ xem trên điện thoại, bấm "Duyệt hết" hoặc bỏ vài bài. Chưa duyệt thì không đăng.', 'Lumio plans two weeks. You tap "Approve all" or drop a few. Nothing posts until approved.')],
            ['auto', L('Tự làm hết', 'Full auto'), L('Không cần duyệt — bài tự đăng đúng lịch. Vẫn bỏ được bài bất kỳ lúc nào trước giờ đăng.', 'No approval — posts go out on schedule. You can still drop any post before it goes.')],
          ] as [Mode, string, string][]).map(([m, title, desc]) => {
            const on = s.mode === m;
            return (
              <button key={m} type="button" disabled={!view.canChange || busy === 'settings'} onClick={() => !on && saveSettings({ mode: m })}
                style={{ textAlign: 'left', padding: 12, borderRadius: 12, cursor: view.canChange ? 'pointer' : 'default', background: on ? 'var(--c172554)' : 'transparent', border: on ? '2px solid var(--ink-link)' : '1px solid var(--c334155)', color: 'var(--ce2e8f0)' }}>
                <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>{on ? '● ' : '○ '}{title}</div>
                <div style={{ fontSize: 13, color: 'var(--c94a3b8)', lineHeight: 1.45 }}>{desc}</div>
              </button>
            );
          })}
        </div>
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center', marginTop: 12, fontSize: 14, color: 'var(--ce2e8f0)' }}>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            {L('Số bài mỗi tuần', 'Posts a week')}
            <select value={s.perWeek} disabled={!view.canChange || busy === 'settings'} onChange={(e) => saveSettings({ perWeek: Number(e.target.value) })} style={sel}>
              {[3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            {L('Ngôn ngữ chú thích', 'Caption language')}
            <select value={s.language} disabled={!view.canChange || busy === 'settings'} onChange={(e) => saveSettings({ language: e.target.value as View['settings']['language'] })} style={sel}>
              <option value="auto">{L('Tự chọn theo tiệm', 'Automatic')}</option>
              {view.viAllowed !== false && <option value="vi">Tiếng Việt</option>}
              <option value="en">English</option>
              <option value="fr">Français</option>
            </select>
          </label>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input type="checkbox" checked={s.music !== false} disabled={!view.canChange || busy === 'settings'} onChange={(e) => saveSettings({ music: e.target.checked })} />
            {L('Nhạc nền cho reel', 'Background music on reels')}
          </label>
          {/* rt636: clips are muted in every reel; the team turns their own sound on for a project built on someone speaking */}
          {view.team && (
            <label style={{ display: 'flex', gap: 8, alignItems: 'center' }} title={L('Mặc định tắt: video chỉ lấy hình, tiếng là nhạc nền. Bật cho dự án xây kênh cá nhân, khi lời người nói là nội dung chính.', 'Off by default: reels use the picture only, with music. Turn on for a personal-channel project.')}>
              <input type="checkbox" checked={s.voice === true} disabled={busy === 'settings'} onChange={(e) => saveSettings({ voice: e.target.checked })} />
              {L('Giữ tiếng gốc của clip (dự án kênh cá nhân)', 'Keep the clips\' own sound (personal channel)')}
            </label>
          )}
          <span style={{ color: 'var(--c94a3b8)' }}>
            {L('Đăng lên: ', 'Posts to: ')}
            Facebook {view.channels.facebook ? '✓' : '✗'} · Instagram {view.channels.instagram ? '✓' : L('(chưa nối)', '(not linked)')}
          </span>
          {!view.canChange && <span style={{ color: 'var(--c94a3b8)' }}>{L('Chỉ chủ tiệm đổi được mục này.', 'Only the owner can change this.')}</span>}
        </div>
      </Card>}

      {/* ---------------------------------------------------------- rt364: where pictures come from */}
      {!binOnly && <BookButtonsCard token={token} />}

      <Card>
        <h2 style={h2}>{L('Nguồn ảnh, video', 'Where pictures come from')}</h2>
        <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 14, color: 'var(--ce2e8f0)' }}>
          <input type="checkbox" checked={s.useExisting !== false} disabled={!view.canChange || busy === 'settings'} onChange={(e) => saveSettings({ useExisting: e.target.checked })} style={{ marginTop: 3 }} />
          <span>{L('Tự lấy tài nguyên tiệm đã có trong Lumio', 'Use what the salon already has in Lumio')}
            <span style={{ display: 'block', fontSize: 13, color: 'var(--c94a3b8)' }}>{L('Thư viện ảnh (ảnh cho phép AI dùng), clip đã tải ở Video AI, ảnh/clip tiệm gửi cho Lumio. File vẫn ở chỗ cũ, Lumio không xoá.', 'Photo library (AI-allowed), AI video uploads, what the shop sent to Lumio. Files stay where they are.')}</span></span>
        </label>
        <div style={{ marginTop: 12, fontSize: 14, color: 'var(--ce2e8f0)', display: 'grid', gap: 6 }}>
          <strong>{L('Thư mục Google Drive của tiệm', 'Salon Google Drive folder')}</strong>
          {view.drive?.email ? (
            <>
              <span style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{L('1. Tạo thư mục trên Google Drive, thợ tải ảnh/clip vào đó (app Google Drive trên điện thoại). 2. Chia sẻ thư mục, quyền Người xem, cho email:', '1. Make a Drive folder; staff upload photos/clips to it. 2. Share it (Viewer) with:')}</span>
              <code style={{ fontSize: 13, padding: '6px 8px', borderRadius: 8, background: 'var(--c0f172a)', userSelect: 'all', overflowWrap: 'anywhere' }}>{view.drive.email}</code>
              <span style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{L('3. Dán link thư mục vào đây:', '3. Paste the folder link here:')}</span>
              <DriveField initial={view.drive.folder ?? ''} disabled={!view.canChange || busy === 'settings'} onSave={(v) => saveSettings({ driveFolder: v })} L={L} />
              {view.drive.folder && <span style={{ fontSize: 13, color: 'var(--ink-good)' }}>{L('Đã nối thư mục. Lumio xem thư mục mỗi 30 phút.', 'Folder linked. Lumio checks it every 30 minutes.')}</span>}
              {/* rt594: sorting is optional — a plainly named folder is believed, nothing more is asked */}
              <span style={{ fontSize: 13, color: 'var(--c94a3b8)', lineHeight: 1.5 }}>{L(
                'Không cần sắp xếp hay tạo thư mục: máy tự nhìn từng ảnh, clip và phân loại. Drive của tiệm đã có sẵn thư mục con (Thành phẩm, Quá trình, tên theo ngày như "24-12 Noel", "Không đăng") thì máy đọc theo tên đó.',
                'No sorting needed: drop photos/clips in and Lumio reads each one. For a surer pick, use simply named sub-folders — Results, Process, Space, Team, Products, Promo, Food. A folder named for a day (e.g. "24-12 Noel") is used for that day in the plan. A folder named "Không đăng" (do not post) is skipped.')}</span>
              {view.drive.last && <span style={{ fontSize: 13, color: view.drive.last.error ? 'var(--ink-bad)' : 'var(--c94a3b8)' }}>{view.drive.last.error ?? L(`Lần lấy gần nhất: ${view.drive.last.added} file mới.`, `Last check: ${view.drive.last.added} new.`)}</span>}
            </>
          ) : (
            <span style={{ fontSize: 13, color: 'var(--ink-warn)' }}>{view.drive?.keyState === 'invalid'
              ? (view.drive?.keyProblem === 'not_a_key_file'
                ? L(`Khoá Google Drive (GOOGLE_SA_JSON, ${view.drive?.keyLength ?? 0} ký tự) là JSON nhưng không phải file khoá tài khoản dịch vụ — cần file tải ở Service account › Keys › Create new key › JSON.`, 'GOOGLE_SA_JSON is JSON but not a service-account key file.')
                : view.drive?.keyProblem === 'bad_private_key'
                  ? L(`Khoá Google Drive (${view.drive?.keyLength ?? 0} ký tự) thiếu phần private_key — có thể bị dán thiếu. Dán lại toàn bộ file.`, 'The key file is missing its private key — paste the whole file again.')
                  : L(`Khoá Google Drive (GOOGLE_SA_JSON, ${view.drive?.keyLength ?? 0} ký tự) không đọc được dạng JSON — có thể bị dán thiếu hoặc thừa. File đúng dài khoảng 2.300–2.400 ký tự, mở đầu bằng { và kết thúc bằng }. Cách chắc nhất: thêm Secret File tên google-sa.json trên Render.`, 'GOOGLE_SA_JSON is not readable JSON — paste the whole file again, or add it as a Render Secret File named google-sa.json.'))
              : L('Lumio chưa bật tài khoản đọc Google Drive — đội Lumio đang cài đặt.', 'Lumio’s Drive reader is not set up yet.')}</span>
          )}
        </div>
        <button type="button" style={{ ...btn(), marginTop: 12 }} disabled={busy === 'import'} onClick={() => act('import', async () => {
          const r = await apiFetch<{ existing: number; drive: number; driveError: string | null }>('/autopilot/import', { token, method: 'POST' });
          setMsg(r.driveError ? { ok: false, text: r.driveError } : { ok: true, text: L(`Đã lấy ${r.existing + r.drive} ảnh/video mới (${r.existing} từ Lumio, ${r.drive} từ Drive). AI đang xem từng cái.`, `${r.existing + r.drive} new items (${r.existing} from Lumio, ${r.drive} from Drive).`) });
        })}>{busy === 'import' ? L('Đang lấy…', 'Fetching…') : L('Lấy ngay', 'Fetch now')}</button>
      </Card>

      {/* ---------------------------------------------------------- the bin: pour in */}
      <Card>
        <h2 style={h2}>{L('Đổ ảnh, video vào kho', 'Pour photos and clips in')}</h2>
        <div
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={onDrop}
          onClick={() => input.current?.click()} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') input.current?.click(); }}
          style={{ border: `2px dashed ${drag ? 'var(--ink-link)' : 'var(--c334155)'}`, borderRadius: 14, padding: '22px 14px', textAlign: 'center', cursor: 'pointer', color: 'var(--ce2e8f0)' }}>
          <div style={{ fontSize: 15, fontWeight: 600 }}>{L('Bấm để chọn, hoặc kéo thả nhiều ảnh/video vào đây', 'Tap to choose, or drop many photos/clips here')}</div>
          <div style={{ fontSize: 13, color: 'var(--c94a3b8)', marginTop: 4 }}>{L(`Tối đa 40 file mỗi lần · video tối đa ${VIDEO_MAX_SEC} giây · ảnh dọc tự cắt về khung 4:5 cho Instagram`, `Up to 40 files at a time · clips up to ${VIDEO_MAX_SEC}s · tall photos are cropped to 4:5 for Instagram`)}</div>
        </div>
        <input ref={input} type="file" multiple accept="image/*,video/*" onChange={onPick} style={{ display: 'none' }} />
        <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginTop: 10, fontSize: 14, color: 'var(--ce2e8f0)' }}>
          <input type="checkbox" checked={faceOk} onChange={(e) => setFaceOk(e.target.checked)} style={{ marginTop: 3 }} />
          <span>{L('Khách trong các ảnh/video lần này đã đồng ý cho đăng mặt', 'The customers in this batch agreed to have their faces posted')}
            <span style={{ display: 'block', fontSize: 13, color: 'var(--c94a3b8)' }}>{L('Không đánh dấu thì ảnh có mặt khách sẽ chờ tiệm cho phép từng cái.', 'Unticked, any item showing a face waits for your yes, one by one.')}</span></span>
        </label>
        {upload && upload.done < upload.total && (
          <p style={{ margin: '10px 0 0', fontSize: 14, color: 'var(--ink-link)' }}>{L(`Đang tải lên ${upload.done}/${upload.total}…`, `Uploading ${upload.done}/${upload.total}…`)}</p>
        )}
        {upload && upload.skipped.length > 0 && (
          <ul style={{ margin: '10px 0 0', paddingLeft: 18, fontSize: 13, color: 'var(--ink-warn)' }}>{upload.skipped.map((t) => <li key={t}>{t}</li>)}</ul>
        )}
      </Card>

      {/* ---------------------------------------------------------- the plan */}
      {!binOnly && <Card>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 6 }}>
          <h2 style={{ ...h2, margin: 0 }}>{L('Lịch 2 tuần', 'Two-week plan')}</h2>
          {/* rt624: one planner — a shop on the route gets its posts from the month plan */}
          {view.byPlan && <span style={{ fontSize: 13, color: 'var(--ink-warn)', lineHeight: 1.5, flex: '1 1 320px' }}>{L('Tiệm này đăng theo Plan tháng (15 chủ đề). Máy không tự lên bài riêng ở đây nữa: bài được làm từ từng chủ đề của Plan, nhân viên duyệt rồi mới đăng. Các bài đã lên lịch trước đó vẫn giữ.', 'This shop posts by its month plan. Nothing new is scheduled here: posts are made from the plan\'s topics and approved by the team. Posts already scheduled stay.')}</span>}
          {s.mode !== 'off' && !view.byPlan && (
            <button type="button" style={btn()} disabled={busy === 'plan'} onClick={() => act('plan', async () => {
              const r = await apiFetch<{ planned: number; short: number }>('/autopilot/plan', { token, method: 'POST' });
              setMsg({ ok: true, text: r.planned ? L(`Đã lên thêm ${r.planned} bài.`, `${r.planned} more posts planned.`) : r.short ? L('Kho chưa đủ ảnh/video để lên thêm bài.', 'Not enough in the bin to plan more.') : L('Lịch 2 tuần đã đủ.', 'The two weeks are full.') });
            })}>{busy === 'plan' ? L('Đang lên lịch…', 'Planning…') : L('Lên lịch ngay', 'Plan now')}</button>
          )}
        </div>
        {s.mode === 'off' && <p style={muted}>{L('Đang tắt. Chọn "Duyệt mỗi tuần" để Lumio bắt đầu lên lịch.', 'Off. Choose "Approve weekly" to start.')}</p>}
        {design && <p role="status" style={{ margin: '0 0 8px', fontSize: 14, color: 'var(--ink-link)' }}>{L(`Ngọc đang thiết kế bài ${design.n}/${design.of}… (giữ trang mở)`, `Ngọc is designing post ${design.n}/${design.of}… (keep this page open)`)}</p>}
        {s.mode !== 'off' && view.need > 0 && (
          <p style={{ margin: '0 0 8px', fontSize: 14, color: 'var(--ink-warn)' }}>{L(`Cần thêm khoảng ${view.need} ảnh/video để đủ lịch 2 tuần.`, `About ${view.need} more items needed to fill two weeks.`)}</p>
        )}
        <div style={{ display: 'grid', gap: 14 }}>
          {view.weeks.map((w) => {
            const waiting = w.posts.filter((p) => p.status === 'scheduled' && !p.approved && !p.flagged && new Date(p.scheduledAt) > new Date()).length;
            return (
              <section key={w.monday}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center', borderBottom: '1px solid var(--line)', paddingBottom: 6, marginBottom: 8 }}>
                  <strong style={{ color: 'var(--ce2e8f0)', fontSize: 15 }}>
                    {L('Tuần', 'Week')} {dm(w.monday)} – {dm(w.sunday)}
                    <span style={{ fontWeight: 400, color: 'var(--c94a3b8)', fontSize: 13 }}> · {w.posts.length} {L('bài', 'posts')}{waiting ? ` · ${waiting} ${L('chờ duyệt', 'to approve')}` : ''}</span>
                  </strong>
                  {waiting > 0 && view.canChange && (
                    <button type="button" style={btn('primary')} disabled={busy === `wk-${w.monday}`} onClick={() => act(`wk-${w.monday}`, () => apiFetch(`/autopilot/weeks/${w.monday}/approve`, { token, method: 'POST' }), L('Đã duyệt cả tuần.', 'Week approved.'))}>
                      {L('Duyệt hết tuần này', 'Approve the week')}
                    </button>
                  )}
                </div>
                {!w.posts.length && <p style={muted}>{L('Chưa có bài.', 'No posts yet.')}</p>}
                <div style={{ display: 'grid', gap: 8 }}>
                  {w.posts.map((p) => {
                    const first = p.media[0];
                    const posted = p.status === 'posted';
                    const state = posted ? L('Đã đăng', 'Posted') : p.status !== 'scheduled' ? p.status
                      : p.flagged ? L('Lumio giữ lại', 'Held by Lumio') : p.approved ? (p.approvedBy?.startsWith('Tự làm hết') ? L('Tự duyệt', 'Auto-approved') : L('Đã duyệt', 'Approved')) : L('Chờ duyệt', 'To approve');
                    return (
                      <article key={p.id} style={{ display: 'grid', gridTemplateColumns: '72px minmax(0,1fr)', gap: 10, alignItems: 'start', padding: 8, borderRadius: 10, border: '1px solid var(--line)' }}>
                        <button type="button" onClick={() => setOpen(p)} aria-label={L('Xem bài', 'View post')} title={L('Bấm để xem bài', 'Tap to view')}
                          style={{ position: 'relative', width: 72, height: 90, borderRadius: 8, overflow: 'hidden', background: 'var(--c1e293b)', padding: 0, border: 0, cursor: 'pointer' }}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          {p.poster ? <img src={p.poster} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                            : first && (first.kind === 'video'
                            ? <video src={first.url} muted playsInline preload="metadata" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                            // eslint-disable-next-line @next/next/no-img-element
                            : <img src={first.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />)}
                          {p.media.length > 1 && <span style={badge}>{p.media.length}</span>}
                          {first?.kind === 'video' && <span style={badge}>▶</span>}
                        </button>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', fontSize: 13 }}>
                            <strong style={{ color: 'var(--ce2e8f0)' }}>{when(p.scheduledAt)}</strong>
                            <span style={{ color: posted || p.approved ? 'var(--ink-good)' : 'var(--ink-warn)' }}>{state}</span>
                            <span style={{ color: 'var(--c94a3b8)' }}>{p.channels.map((c) => (c === 'instagram' ? 'IG' : 'FB')).join(' · ')}</span>
                          </div>
                          {(p.flagged || p.status === 'failed') && p.note && <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--ink-bad)' }}>{p.note}</p>}
                          <p onClick={() => setOpen(p)} style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--ce2e8f0)', whiteSpace: 'pre-line', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden', cursor: 'pointer' }}>{p.message.split('\n\n')[0]}</p>
                          <button type="button" style={{ ...btn(), marginTop: 6, marginRight: 6, padding: '4px 10px', minHeight: 30, fontSize: 13 }} onClick={() => setOpen(p)}>
                            {L('Xem bài', 'View')}
                          </button>
                          {p.status === 'scheduled' && !posted && !p.flagged && view.canChange && (
                            <button type="button" style={{ ...btn('primary'), marginTop: 6, marginRight: 6, padding: '4px 10px', minHeight: 30, fontSize: 13 }} disabled={busy === `now-${p.id}`}
                              onClick={() => void postNow(p.id)}>
                              {busy === `now-${p.id}` ? L('Đang đăng…', 'Posting…') : L('Đăng ngay', 'Post now')}
                            </button>
                          )}
                          {p.status === 'scheduled' && !posted && (
                            <button type="button" style={{ ...btn(), marginTop: 6, padding: '4px 10px', minHeight: 30, fontSize: 13 }} disabled={busy === `drop-${p.id}`}
                              onClick={() => act(`drop-${p.id}`, () => apiFetch(`/autopilot/posts/${p.id}/drop`, { token, method: 'POST' }), L('Đã bỏ bài — ảnh quay lại kho.', 'Dropped — items back in the bin.'))}>
                              {L('Bỏ bài', 'Drop')}
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </Card>}

      {!binOnly && open && <PostPreview post={open} when={when(open.scheduledAt)} onClose={() => setOpen(null)} L={L} />}

      {/* ---------------------------------------------------------- the bin: what is in it */}
      <Card>
        <h2 style={h2}>{L('Kho của tiệm', 'Your bin')} <span style={{ fontWeight: 400, fontSize: 13, color: 'var(--c94a3b8)' }}>· {view.counts.total} {L('ảnh/video', 'items')} · {view.counts.used} {L('đã lên bài', 'used')}</span></h2>
        <div role="tablist" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
          {([
            ['all', L('Tất cả', 'All'), view.assets.length],
            ['ready', L('Sẵn sàng', 'Ready'), view.counts.ready],
            ['faces', L('Chờ cho đăng mặt', 'Faces to allow'), view.counts.faces],
            ['rejected', L('Bị loại', 'Dropped'), view.counts.rejected],
            ['new', L('Đang xem', 'Reading'), view.counts.waiting],
          ] as [typeof tab, string, number][]).map(([k, label, n]) => (
            <button key={k} role="tab" aria-selected={tab === k} type="button" onClick={() => { setTab(k); setMore(16); }}
              style={{ ...btn(), padding: '4px 10px', minHeight: 30, fontSize: 13, background: tab === k ? 'var(--c1e293b)' : 'transparent' }}>{label} ({n})</button>
          ))}
        </div>
        <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setMore(16); }} aria-label={L('Tìm trong kho', 'Search the bin')}
          placeholder={L('Tìm trong kho: pedicure, mặt tiền, video…', 'Search: pedicure, storefront, video…')}
          style={{ width: '100%', boxSizing: 'border-box', fontFamily: 'inherit', fontSize: 14, minHeight: 38, padding: '0 12px', marginBottom: 10, borderRadius: 8, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--ce2e8f0)' }} />
        {!shown.length && <p style={muted}>{q.trim() ? L(`Không thấy file nào khớp "${q.trim()}".`, `Nothing matches "${q.trim()}".`) : L('Chưa có gì ở đây.', 'Nothing here.')}</p>}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(118px, 1fr))', gap: 8 }}>
          {shown.slice(0, more).map((a) => (
            <figure key={a.id} style={{ margin: 0, border: '1px solid var(--line)', borderRadius: 10, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
              <div style={{ position: 'relative', aspectRatio: '1 / 1', background: 'var(--c1e293b)' }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {/* rt373: only pictures a browser can open here — not a Drive address that needs Lumio's key */}
                {stillOf(a) && <img src={stillOf(a) as string} alt={a.subject} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                {!stillOf(a) && <span style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', fontSize: 13, color: 'var(--c94a3b8)', padding: 8, textAlign: 'center' }}>{a.mediaType === 'video' ? L('Video trên Drive', 'Video on Drive') : L('Ảnh trên Drive', 'Photo on Drive')}</span>}
                {a.mediaType === 'video' && <span style={badge}>▶ {a.durationSec ? `${Math.round(a.durationSec)}s` : ''}</span>}
                {a.quality !== null && <span style={{ ...badge, left: 6, right: 'auto' }}>{a.quality}/10</span>}
              </div>
              <figcaption style={{ padding: '6px 8px 8px', fontSize: 12, color: 'var(--ce2e8f0)', display: 'grid', gap: 3, flex: 1 }}>
                <span style={{ color: 'var(--c94a3b8)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{a.status === 'new' ? L('Đang xem…', 'Reading…') : catLabel(a.category)}{a.source && a.source !== 'bin' ? ` · ${SOURCE[a.source] ?? a.source}` : ''}</span>
                {a.subject && <span title={a.subject} style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{a.subject}</span>}
                {a.status === 'ready' && <span style={{ color: 'var(--ink-good)' }}>{L('Sẵn sàng', 'Ready')}{a.faceOk ? L(' · được đăng mặt', ' · faces OK') : ''}</span>}
                {a.reason && <span style={{ color: isFaceWait(a) ? 'var(--ink-warn)' : 'var(--ink-bad)' }}>{a.reason}</span>}
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 'auto' }}>
                  {(isFaceWait(a) || (a.faceOk && a.flags.includes('face'))) && (
                    <button type="button" style={{ ...btn(isFaceWait(a) ? 'primary' : 'ghost'), padding: '3px 8px', minHeight: 28, fontSize: 12 }} disabled={busy === `f-${a.id}`}
                      onClick={() => act(`f-${a.id}`, () => apiFetch(`/autopilot/assets/${a.id}`, { token, method: 'PATCH', body: { faceOk: !a.faceOk } }))}>
                      {a.faceOk ? L('Không cho đăng mặt', 'Hide faces') : L('Cho đăng mặt', 'Allow faces')}
                    </button>
                  )}
                  <button type="button" aria-label={L('Xoá khỏi kho', 'Remove')} style={{ ...btn(), padding: '3px 8px', minHeight: 28, fontSize: 12 }} disabled={busy === `x-${a.id}`}
                    onClick={() => act(`x-${a.id}`, () => apiFetch(`/autopilot/assets/${a.id}`, { token, method: 'DELETE' }))}>
                    {L('Xoá', 'Remove')}
                  </button>
                </div>
              </figcaption>
            </figure>
          ))}
        </div>
        {shown.length > more && (
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginTop: 10 }}>
            <button type="button" onClick={() => setMore((n) => n + 32)} style={{ ...btn(), minHeight: 44, padding: '0 16px', fontSize: 14 }}>
              {L(`Xem thêm (còn ${shown.length - more})`, `Show more (${shown.length - more} left)`)}
            </button>
            <span style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{L(`Đang hiện ${more} trên ${shown.length}`, `Showing ${more} of ${shown.length}`)}</span>
          </div>
        )}
        {more > 16 && shown.length > 16 && shown.length <= more && (
          <button type="button" onClick={() => setMore(16)} style={{ ...btn(), minHeight: 44, padding: '0 16px', fontSize: 14, marginTop: 10 }}>{L('Thu gọn', 'Show less')}</button>
        )}
      </Card>
    </div>
  );
}

const h2 = { margin: '0 0 10px', fontSize: 16, color: 'var(--ce2e8f0)' } as const;
const muted = { margin: 0, fontSize: 14, color: 'var(--c94a3b8)' } as const;
const sel = { padding: '6px 10px', borderRadius: 8, border: '1px solid var(--c334155)', background: 'var(--c0f172a)', color: 'var(--ce2e8f0)', fontSize: 14 } as const;
const badge = { position: 'absolute', right: 6, bottom: 6, padding: '2px 6px', borderRadius: 6, background: 'rgba(0,0,0,.65)', color: '#fff', fontSize: 11, fontWeight: 700 } as const;

/**
 * rt370: one post as it will go out — the designed picture or reel (swipe
 * through a carousel, play a reel with its sound) and the whole caption with
 * its footer. Opened from the two-week plan.
 */
function PostPreview({ post, when, onClose, L }: { post: PostView; when: string; onClose: () => void; L: (vi: string, en: string) => string }) {
  const [i, setI] = useState(0);
  const items = post.media;
  const m = items[Math.min(i, items.length - 1)];
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') setI((x) => Math.min(items.length - 1, x + 1));
      if (e.key === 'ArrowLeft') setI((x) => Math.max(0, x - 1));
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [items.length, onClose]);
  const tall = m?.kind === 'video';
  return (
    <div role="dialog" aria-modal="true" aria-label={L('Xem bài', 'Post preview')} onClick={onClose}
      style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(2,6,23,.78)', display: 'grid', placeItems: 'center', padding: 'max(12px, env(safe-area-inset-top)) 12px' }}>
      <div onClick={(e) => e.stopPropagation()}
        style={{ width: 'min(960px, 100%)', maxHeight: '100%', overflow: 'auto', background: 'var(--c0f172a)', border: '1px solid var(--line)', borderRadius: 14, padding: 14, display: 'grid', gap: 14, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', alignItems: 'start' }}>
        <div style={{ display: 'grid', gap: 8, justifyItems: 'center' }}>
          <div style={{ position: 'relative', width: '100%', maxWidth: tall ? 340 : 440, aspectRatio: tall ? '9 / 16' : '4 / 5', borderRadius: 12, overflow: 'hidden', background: '#000' }}>
            {m && (m.kind === 'video'
              ? <video key={m.url} src={m.url} controls autoPlay playsInline style={{ width: '100%', height: '100%', objectFit: 'contain', background: '#000' }} />
              // eslint-disable-next-line @next/next/no-img-element
              : <img key={m.url} src={m.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />)}
            {items.length > 1 && <span style={{ ...badge, top: 8, bottom: 'auto' }}>{i + 1}/{items.length}</span>}
          </div>
          {items.length > 1 && (
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" style={btn()} disabled={i === 0} onClick={() => setI(i - 1)}>‹ {L('Trước', 'Prev')}</button>
              <button type="button" style={btn()} disabled={i >= items.length - 1} onClick={() => setI(i + 1)}>{L('Sau', 'Next')} ›</button>
            </div>
          )}
        </div>
        <div style={{ minWidth: 0, display: 'grid', gap: 8, alignContent: 'start' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
            <strong style={{ color: 'var(--ce2e8f0)' }}>{when} · {post.channels.map((c) => (c === 'instagram' ? 'Instagram' : 'Facebook')).join(' · ')}</strong>
            <button type="button" style={btn()} onClick={onClose}>{L('Đóng', 'Close')}</button>
          </div>
          {post.flagged && post.note && <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-bad)' }}>{post.note}</p>}
          <p style={{ margin: 0, fontSize: 14, lineHeight: 1.55, color: 'var(--ce2e8f0)', whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{post.message}</p>
        </div>
      </div>
    </div>
  );
}

/** The picture to show for a bin item: a photo on Lumio's host, or a clip's still. Never a Drive address. */
function stillOf(a: { mediaType: string; url: string; posterUrl: string | null }): string | null {
  const own = (u: string | null) => (u && !/^https:\/\/(drive\.google\.com|www\.googleapis\.com)\//.test(u) ? u : null);
  return a.mediaType === 'photo' ? own(a.url) : own(a.posterUrl);
}
