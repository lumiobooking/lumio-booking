'use client';

/**
 * rt504 — "Làm bài" inside the plan's day panel: the one place a post is made.
 *
 * The plan writes the subject (rt501/rt503), the server drafts the post a
 * week ahead (caption from the day's brief, a picture from the salon's bin),
 * and here a person finishes it: the words, the pictures, the hand-off to
 * the designer, the salon's approval and the slot. The work board and the
 * team page only read what is done here.
 */
import { useEffect, useState, type CSSProperties } from 'react';
import { instantToWall } from '../lib/datetime';
import { PlanDayRequest, todayIn, type DayRequestBody } from './PlanDayRequest';

export interface DayWorkMedia { url: string; kind: 'image' | 'video'; poster?: string }
export interface DayWorkView {
  day: string;
  step: 'none' | 'writing' | 'design' | 'review' | 'scheduled' | 'posted' | 'failed';
  label: string;
  post: null | {
    id: string; message: string; media: DayWorkMedia[]; channels: string[]; stage: string | null; status: string;
    scheduledAt: string; writerName: string | null; designerName: string | null; teamNote: string | null; lastError: string | null;
    /** rt590: the machine's design ('todo' = drawing) and, with templates, the versions to pick from */
    canRedesign?: boolean; designState?: string | null; options?: { name: string; url: string | null }[]; chosen?: number; wide?: string | null;
  };
  bin: { id: string; url: string; poster: string | null; kind: 'image' | 'video'; category: string; subject: string; quality: number | null }[];
  /** rt682: the shop's TikTok, when connected — its account, the privacy levels TikTok allows it, and whether this post fits */
  tiktok?: null | {
    account: string; fits: boolean; why: string; video: string | null;
    privacyOptions: { key: string; vi: string }[]; commentDisabled: boolean; duetDisabled: boolean; stitchDisabled: boolean; checklist: string[];
    saved: null | { privacy: string; allowComment: boolean; allowDuet: boolean; allowStitch: boolean; yourBrand: boolean; aigc: boolean; confirmed: boolean };
  };
}
/** rt682: what the staff chose for TikTok on this post; null = taken off TikTok. */
export type DayWorkTikTok = { privacy: string; allowComment: boolean; allowDuet: boolean; allowStitch: boolean; disclose: boolean; yourBrand: boolean; aigc: boolean; confirmed: boolean } | null;
export interface DayWorkApi {
  load: (day: string) => Promise<DayWorkView>;
  draft: (day: string) => Promise<{ view: DayWorkView }>;
  finish: (day: string, body: { message: string; media: DayWorkMedia[]; action: 'save' | 'design' | 'send'; time: string; tiktok?: DayWorkTikTok }) => Promise<{ view: DayWorkView }>;
  /** rt542: put a photo or clip from this device straight onto the post — no trip to the library page. */
  upload?: (file: File) => Promise<DayWorkMedia>;
  /** rt590: pick one of the machine's template versions */
  choose?: (day: string, opt: number) => Promise<{ view: DayWorkView }>;
  /** rt602: have the machine draw the picture or reel again from the same photos, by today's rules */
  redesign?: (day: string) => Promise<{ view: DayWorkView }>;
  /** rt681: "Máy tự làm bài này" — ask the machine for this day's post (any day from today on), or to make the draft again */
  request?: (day: string, body: DayRequestBody) => Promise<{ view: DayWorkView }>;
  /** rt681: file new uploads in the shop's library too */
  keep?: (media: DayWorkMedia[]) => Promise<void>;
  /** rt698: "Sửa chỗ sai" — correct one detail of the post's design by a sentence; the design is kept */
  fix?: (postId: string, prompt: string) => Promise<import('../lib/design-fix').FixResult & { draw?: string | null }>;
  /** rt762: the video templates this post can be given, and giving it one */
  videos?: (postId: string) => Promise<import('./VideoPick').VideoPickView>;
  video?: (postId: string, key: string) => Promise<string | null>;
  /** rt688: teach the shop's style memory a hint before designing again */
  learnHint?: (body: import('./DesignHint').HintBody) => Promise<{ recipe: string }>;
  /** rt686: "Máy thiết kế bài này" — a draft with words only is made again with a design */
  design?: (postId: string) => Promise<{ view: DayWorkView }>;
  /** rt686: draw a queued design at once in this browser (no waiting on the designer machine) */
  drawNow?: (postId: string) => Promise<void>;
  /** rt685: "Viết lại content" — the draft's words written again, its pictures and design kept */
  rewrite?: (postId: string, ask: string) => Promise<{ view: DayWorkView }>;
  /** rt684: open the full "Làm bài trong ngày" window for this day */
  openMachine?: (day: string) => void;
}

const STEPS: { key: string; vi: string }[] = [
  { key: 'writing', vi: 'Nội dung' }, { key: 'design', vi: 'Ảnh / video' }, { key: 'review', vi: 'Khách duyệt' }, { key: 'scheduled', vi: 'Lên lịch' },
];
const ORDER: Record<DayWorkView['step'], number> = { none: -1, writing: 0, design: 1, review: 2, scheduled: 3, posted: 4, failed: 3 };

const btn = (primary: boolean, disabled = false): CSSProperties => ({
  minHeight: 36, padding: '0 13px', borderRadius: 9, fontSize: 13, fontWeight: 700, fontFamily: 'inherit', cursor: disabled ? 'default' : 'pointer',
  border: `1px solid ${primary ? '#6366f1' : 'var(--c334155)'}`, background: primary ? '#6366f1' : 'transparent', color: primary ? '#fff' : 'var(--cf1f5f9)', opacity: disabled ? 0.5 : 1,
});

export function PlanDayWork({ day, tz, api, onChanged, hasIdea = true }: { day: string; tz: string; api: DayWorkApi; onChanged: () => void; /** rt681: the plan has a subject for this day */ hasIdea?: boolean }) {
  const [view, setView] = useState<DayWorkView | null>(null);
  const [busy, setBusy] = useState<string>('');
  const [err, setErr] = useState('');
  const [message, setMessage] = useState('');
  const [media, setMedia] = useState<DayWorkMedia[]>([]);
  const [time, setTime] = useState('10:00');
  const [picking, setPicking] = useState(false);
  const [upMsg, setUpMsg] = useState('');
  const [redo, setRedo] = useState('');
  // rt682: TikTok is chosen here, by the person approving — never defaulted (TikTok's Content Sharing Guidelines)
  const [tt, setTt] = useState({ on: false, privacy: '', allowComment: false, allowDuet: false, allowStitch: false, yourBrand: false, aigc: false, confirmed: false });
  const uploadFiles = async (files: File[]) => {
    if (!api.upload || !files.length) return;
    const room = Math.max(0, 10 - media.length);
    const list = files.slice(0, room);
    let added: DayWorkMedia[] = [];
    const failed: string[] = [];
    for (let i = 0; i < list.length; i += 1) {
      setUpMsg(`Đang tải ${i + 1}/${list.length}…`);
      try { added = [...added, await api.upload(list[i])]; }
      catch (e) { failed.push(`${list[i].name}${e instanceof Error && e.message ? ` (${e.message})` : ''}`); }
    }
    if (added.length) setMedia((m) => [...m, ...added]);
    setUpMsg(failed.length ? `Không tải được: ${failed.join(', ')}` : '');
  };

  const take = (v: DayWorkView) => {
    setView(v);
    if (v.post) {
      setMessage(v.post.message);
      setMedia(v.post.media);
      setTime(instantToWall(v.post.scheduledAt, tz).slice(11, 16) || '10:00');
      const sv = v.tiktok?.saved ?? null;
      setTt(sv ? { on: true, ...sv } : { on: false, privacy: '', allowComment: false, allowDuet: false, allowStitch: false, yourBrand: false, aigc: false, confirmed: false });
    }
  };
  useEffect(() => {
    let live = true;
    api.load(day).then((v) => { if (live) take(v); }).catch((e) => { if (live) setErr(e instanceof Error ? e.message : 'Chưa tải được bài của ngày này'); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day]);

  const run = async (what: string, fn: () => Promise<{ view: DayWorkView }>) => {
    setBusy(what); setErr('');
    try { take((await fn()).view); onChanged(); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Chưa làm được'); }
    finally { setBusy(''); }
  };
  const ttFits = Boolean(view?.tiktok?.fits);
  const ttBody = (): { tiktok?: DayWorkTikTok } => (!ttFits ? {} : tt.on
    ? { tiktok: { privacy: tt.privacy, allowComment: tt.allowComment, allowDuet: tt.allowDuet, allowStitch: tt.allowStitch, disclose: tt.yourBrand, yourBrand: tt.yourBrand, aigc: tt.aigc, confirmed: tt.confirmed } }
    : view?.tiktok?.saved ? { tiktok: null } : {});
  const ttMissing = ttFits && tt.on ? (!tt.privacy ? 'TikTok: chưa chọn ai xem được video.' : !tt.confirmed ? 'TikTok: chưa xác nhận đã xem video.' : '') : '';
  const finish = (action: 'save' | 'design' | 'send') => run(action, () => api.finish(day, { message, media, action, time, ...(action === 'save' && ttMissing ? {} : ttBody()) }));

  if (!view) return err ? <div style={{ fontSize: 12, color: 'var(--ink-bad)' }}>{err}</div> : <div style={{ fontSize: 12, color: 'var(--c64748b)' }}>Đang tải bài của ngày này…</div>;

  const p = view.post;
  const at = ORDER[view.step];
  const done = view.step === 'posted';
  const toggle = (b: DayWorkView['bin'][number]) => {
    const has = media.some((m) => m.url === b.url);
    if (has) setMedia(media.filter((m) => m.url !== b.url));
    else if (media.length < 10) setMedia([...media, { url: b.url, kind: b.kind, ...(b.kind === 'video' && b.poster ? { poster: b.poster } : {}) }]);
  };

  return (
    <div style={{ borderRadius: 12, border: '1px solid #6366f1', background: 'rgba(99,102,241,.07)', padding: 12, display: 'grid', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <b style={{ fontSize: 14, color: 'var(--cf1f5f9)' }}>Làm bài của ngày này</b>
        {p && api.openMachine && <button type="button" onClick={() => api.openMachine!(day)} style={{ ...btn(false), minHeight: 32 }}>Mở màn xem trước và duyệt</button>}
        <span style={{ marginLeft: 'auto', fontSize: 12, fontWeight: 700, color: view.step === 'failed' ? 'var(--ink-bad)' : 'var(--ink-link)' }}>{view.label}</span>
      </div>

      {/* the four steps, so a person sees what comes next */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 4 }}>
        {STEPS.map((s, i) => (
          <div key={s.key} style={{ fontSize: 11, textAlign: 'center', padding: '5px 2px', borderRadius: 7, fontWeight: 600,
            background: i < at || done ? 'rgba(34,197,94,.15)' : i === at ? '#6366f1' : 'transparent',
            color: i < at || done ? 'var(--ink-good)' : i === at ? '#fff' : 'var(--c64748b)', border: '1px solid var(--c334155)' }}>
            {i < at || done ? '✓ ' : `${i + 1}. `}{s.vi}
          </div>
        ))}
      </div>

      {!p ? (
        day < todayIn(tz) ? (
          <div style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.5 }}>Ngày này đã qua và không có bài. Chọn hôm nay hoặc một ngày sắp tới để máy làm bài.</div>
        ) : api.openMachine ? (
          <div style={{ display: 'grid', gap: 8 }}>
            <div style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.5 }}>Ngày này chưa có bài. Máy viết content, lấy ảnh/clip trong kho (hoặc file anh/chị chọn) và thiết kế; anh/chị xem rồi duyệt lịch đăng.</div>
            <button type="button" onClick={() => api.openMachine!(day)} style={{ ...btn(true), minHeight: 48, fontSize: 14 }}>Máy tự làm bài ngày này</button>
          </div>
        ) : api.request ? (
          <>
            {err && <div style={{ fontSize: 12, color: 'var(--ink-bad)', lineHeight: 1.5 }}>{err}</div>}
            <PlanDayRequest day={day} tz={tz} hasIdea={hasIdea} bin={view.bin} busy={busy === 'request'} upload={api.upload} keep={api.keep}
              onAsk={(body) => void run('request', () => api.request!(day, body))} />
          </>
        ) : (
        <div style={{ display: 'grid', gap: 8 }}>
          <div style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.5 }}>
            Ngày này mới là ý tưởng. Bấm xác nhận để máy làm bài.
          </div>
          <button type="button" disabled={Boolean(busy)} onClick={() => void run('draft', () => api.draft(day))} style={{ ...btn(true, Boolean(busy)), minHeight: 44, fontSize: 14 }}>
            {busy === 'draft' ? 'Máy đang viết và chọn ảnh… (10–20 giây)' : '✅ Xác nhận ý tưởng · máy thiết kế bài'}
          </button>
        </div>
        )
      ) : (
        <div style={{ display: 'grid', gap: 10 }}>
          {p.teamNote && <div style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.5 }}>{p.teamNote}</div>}
          {p.lastError && <div style={{ fontSize: 12, color: 'var(--ink-bad)' }}>Lỗi lần đăng trước: {p.lastError}</div>}
          {p.designState === 'todo' && (
            <div style={{ fontSize: 12, color: 'var(--ink-link)', lineHeight: 1.5 }}>Máy đang dựng ảnh/video theo mẫu của tiệm. Dựng xong, bài tự cập nhật ở đây.</div>
          )}
          {p.canRedesign && api.redesign && (
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <button type="button" disabled={Boolean(busy)} onClick={() => void run('redesign', () => api.redesign!(day))} style={btn(false, Boolean(busy))}>
                {busy === 'redesign' ? 'Đang gửi máy dựng…' : 'Thiết kế lại'}
              </button>
              <span style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.5, flex: '1 1 220px' }}>Máy dựng lại ảnh/video từ đúng các ảnh đang dùng, theo mẫu mới nhất. Ảnh cũ giữ nguyên cho tới khi bản mới xong (khoảng vài phút, cần máy dựng đang mở).</span>
            </div>
          )}
          {p.wide && (
            <div style={{ display: 'grid', gap: 6 }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--c94a3b8)', textTransform: 'uppercase', letterSpacing: '.04em' }}>Bản ngang gửi lên Google</span>
              <a href={p.wide} target="_blank" rel="noreferrer" style={{ display: 'block', maxWidth: 240, aspectRatio: '4 / 3', borderRadius: 8, overflow: 'hidden', background: 'var(--c0f172a)' }}>
                <img src={p.wide} alt="Bản ngang gửi lên Google" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
              </a>
            </div>
          )}
          {(p.options ?? []).length > 1 && (
            <div style={{ display: 'grid', gap: 6 }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--c94a3b8)', textTransform: 'uppercase', letterSpacing: '.04em' }}>Chọn 1 phương án thiết kế</span>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))', gap: 8 }}>
                {(p.options ?? []).map((o, i) => {
                  const on = (p.chosen ?? 0) === i;
                  return (
                    <div key={i} style={{ display: 'grid', gap: 4, padding: 4, borderRadius: 10, border: `2px solid ${on ? '#6366f1' : 'var(--c334155)'}` }}>
                      <div style={{ aspectRatio: '4 / 5', borderRadius: 7, overflow: 'hidden', background: 'var(--c0f172a)', display: 'grid', placeItems: 'center' }}>
                        {o.url ? <img src={o.url} alt={o.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <span style={{ fontSize: 11, color: 'var(--c64748b)' }}>Đang dựng…</span>}
                      </div>
                      <span style={{ fontSize: 11, color: 'var(--c94a3b8)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{o.name}</span>
                      <button type="button" disabled={done || on || !o.url || !api.choose || Boolean(busy)}
                        onClick={() => api.choose && void run(`opt${i}`, () => api.choose!(day, i))}
                        style={btn(!on, done || !o.url || Boolean(busy))}>{on ? 'Đang dùng' : busy === `opt${i}` ? 'Đang đổi…' : 'Chọn'}</button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* rt681: not happy with it — one sentence, and the machine makes the draft again (drafts only; a post the shop has seen is edited by hand) */}
          {api.request && p.status === 'draft' && (
            <div style={{ display: 'grid', gap: 6, padding: '8px 10px', borderRadius: 9, border: '1px dashed var(--c334155)' }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--c94a3b8)', textTransform: 'uppercase', letterSpacing: '.04em' }}>Chưa ưng? Yêu cầu máy làm lại</span>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <input type="text" aria-label="Muốn bài khác đi thế nào" value={redo} maxLength={400} onChange={(e) => setRedo(e.target.value)} placeholder="Ghi một câu, ví dụ: nhấn mạnh chiều nay còn 4 chỗ"
                  style={{ flex: '1 1 200px', minWidth: 0, minHeight: 44, borderRadius: 9, border: '1px solid var(--c334155)', background: 'var(--c0f172a)', color: 'var(--cf1f5f9)', padding: '0 10px', fontSize: 14, fontFamily: 'inherit' }} />
                <button type="button" disabled={Boolean(busy)} onClick={() => void run('request', async () => { const r = await api.request!(day, redo.trim() ? { brief: redo.trim() } : {}); setRedo(''); return r; })} style={{ ...btn(false, Boolean(busy)), minHeight: 44 }}>
                  {busy === 'request' ? 'Máy đang làm lại…' : 'Máy làm lại bài'}
                </button>
              </div>
              <span style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.5 }}>Máy bỏ bản nháp này, viết lại content và chọn lại ảnh trong kho (gồm file tiệm mới gửi). Chỉ muốn đổi kiểu thiết kế thì bấm “Thiết kế lại” ở trên.</span>
            </div>
          )}

          <label style={{ display: 'grid', gap: 4 }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--c94a3b8)', textTransform: 'uppercase', letterSpacing: '.04em' }}>1 · Caption đăng</span>
            <textarea value={message} disabled={done} rows={8} onChange={(e) => setMessage(e.target.value)}
              style={{ width: '100%', boxSizing: 'border-box', borderRadius: 9, border: '1px solid var(--c334155)', background: 'var(--c0f172a)', color: 'var(--cf1f5f9)', padding: 10, fontSize: 14, lineHeight: 1.55, fontFamily: 'inherit', resize: 'vertical' }} />
          </label>

          <div style={{ display: 'grid', gap: 6 }}>
            <div style={{ display: 'flex', alignItems: 'center' }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--c94a3b8)', textTransform: 'uppercase', letterSpacing: '.04em' }}>2 · Ảnh / video ({media.length})</span>
              {!done && <button type="button" onClick={() => setPicking(!picking)} style={{ marginLeft: 'auto', fontSize: 12, fontWeight: 600, color: 'var(--ink-link)', background: 'none', border: 0, cursor: 'pointer', fontFamily: 'inherit' }}>{picking ? 'Xong' : 'Chọn từ kho'}</button>}
            </div>
            {media.length > 0 ? (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {media.map((m) => (
                  <div key={m.url} style={{ position: 'relative', width: 72, height: 72, borderRadius: 8, overflow: 'hidden', border: '1px solid var(--c334155)', background: 'var(--c0f172a)' }}>
                    {m.kind === 'video' && !m.poster ? <div style={{ display: 'grid', placeItems: 'center', height: '100%', fontSize: 20 }}>▶</div> : <img src={m.poster || m.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                    {m.kind === 'video' && <span style={{ position: 'absolute', left: 4, bottom: 3, fontSize: 10, color: '#fff', background: 'rgba(0,0,0,.55)', padding: '0 4px', borderRadius: 4 }}>▶ clip</span>}
                    {!done && <button type="button" aria-label="Bỏ" onClick={() => setMedia(media.filter((x) => x.url !== m.url))} style={{ position: 'absolute', top: 2, right: 2, width: 20, height: 20, borderRadius: 999, border: 0, background: 'rgba(0,0,0,.6)', color: '#fff', fontSize: 11, cursor: 'pointer' }}>✕</button>}
                  </div>
                ))}
              </div>
            ) : <div style={{ fontSize: 12, color: 'var(--ink-warn)' }}>Chưa có ảnh/clip — tải lên, chọn từ kho, hoặc bấm “Chuyển thiết kế”.</div>}
            {!done && api.upload && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <label style={{ ...btn(false, Boolean(upMsg && upMsg.startsWith('Đang'))), display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  ＋ Tải ảnh/clip từ máy
                  <input type="file" accept="image/*,video/*" multiple hidden disabled={Boolean(upMsg && upMsg.startsWith('Đang'))}
                    onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ''; void uploadFiles(fs); }} />
                </label>
                {!picking && view.bin.length > 0 && <button type="button" onClick={() => setPicking(true)} style={btn(false)}>Chọn từ kho ({view.bin.length})</button>}
                {upMsg && <span style={{ fontSize: 12, color: upMsg.startsWith('Đang') ? 'var(--c94a3b8)' : 'var(--ink-bad)' }}>{upMsg}</span>}
              </div>
            )}
            {picking && (
              view.bin.length ? (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(64px, 1fr))', gap: 6, maxHeight: 220, overflowY: 'auto', padding: 2 }}>
                  {view.bin.map((b) => {
                    const on = media.some((m) => m.url === b.url);
                    return (
                      <button key={b.id} type="button" title={b.subject || b.category} onClick={() => toggle(b)}
                        style={{ position: 'relative', aspectRatio: '1', borderRadius: 8, overflow: 'hidden', padding: 0, cursor: 'pointer', border: `2px solid ${on ? '#6366f1' : 'transparent'}`, background: 'var(--c0f172a)' }}>
                        {b.kind === 'video' && !b.poster ? <span style={{ fontSize: 18 }}>▶</span> : <img src={b.poster || b.url} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                        {on && <span style={{ position: 'absolute', top: 3, right: 3, fontSize: 11, background: '#6366f1', color: '#fff', borderRadius: 999, padding: '0 5px' }}>✓</span>}
                        {b.kind === 'video' && <span style={{ position: 'absolute', left: 4, bottom: 3, fontSize: 10, color: '#fff', background: 'rgba(0,0,0,.55)', padding: '0 4px', borderRadius: 4 }}>▶</span>}
                      </button>
                    );
                  })}
                </div>
              ) : <div style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>Kho chưa có ảnh/clip sẵn sàng. Bấm “＋ Tải ảnh/clip từ máy” ở trên để đưa thẳng vào bài.</div>
            )}
          </div>

          {!done && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--c94a3b8)' }}>
              Giờ đăng
              <input type="time" value={time} onChange={(e) => setTime(e.target.value)} style={{ minHeight: 32, borderRadius: 8, border: '1px solid var(--c334155)', background: 'var(--c0f172a)', color: 'var(--cf1f5f9)', padding: '0 8px', fontFamily: 'inherit' }} />
            </label>
          )}

          {/* rt682: TikTok — shown when the shop has connected it. The person approving chooses who can see the video. */}
          {!done && view.tiktok && (
            <div style={{ display: 'grid', gap: 8, padding: '10px 12px', borderRadius: 9, border: '1px solid var(--c334155)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <b style={{ fontSize: 13, color: 'var(--cf1f5f9)' }}>TikTok · {view.tiktok.account}</b>
                {view.tiktok.fits && (
                  <label style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 44, fontSize: 13, fontWeight: 700, color: 'var(--cf1f5f9)', cursor: 'pointer' }}>
                    <input type="checkbox" checked={tt.on} onChange={(e) => setTt({ ...tt, on: e.target.checked })} style={{ width: 18, height: 18 }} /> Đăng cả lên TikTok
                  </label>
                )}
              </div>
              {!view.tiktok.fits && <span style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.5 }}>{view.tiktok.why}</span>}
              {view.tiktok.fits && tt.on && (
                <div style={{ display: 'grid', gap: 8 }}>
                  <label style={{ display: 'grid', gap: 4, fontSize: 12, color: 'var(--c94a3b8)' }}>
                    Ai xem được video này (TikTok yêu cầu người đăng tự chọn)
                    <select value={tt.privacy} onChange={(e) => setTt({ ...tt, privacy: e.target.value })}
                      style={{ minHeight: 44, borderRadius: 9, border: '1px solid var(--c334155)', background: 'var(--c0f172a)', color: 'var(--cf1f5f9)', padding: '0 10px', fontSize: 14, fontFamily: 'inherit' }}>
                      <option value="">Chọn…</option>
                      {view.tiktok.privacyOptions.map((o) => <option key={o.key} value={o.key}>{o.vi}</option>)}
                    </select>
                  </label>
                  {!view.tiktok.privacyOptions.length && <span style={{ fontSize: 12, color: 'var(--ink-warn)', lineHeight: 1.5 }}>Chưa đọc được các lựa chọn của tài khoản này từ TikTok. Mở lại ô này sau ít phút, hoặc kết nối lại TikTok.</span>}
                  <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 13, color: 'var(--cf1f5f9)' }}>
                    {([['allowComment', 'Cho bình luận', view.tiktok.commentDisabled], ['allowDuet', 'Cho Duet', view.tiktok.duetDisabled], ['allowStitch', 'Cho Stitch', view.tiktok.stitchDisabled]] as const).map(([k, vi, off]) => (
                      <label key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 32, opacity: off ? 0.5 : 1 }} title={off ? 'Tài khoản đã tắt mục này trong TikTok' : undefined}>
                        <input type="checkbox" disabled={off} checked={!off && tt[k]} onChange={(e) => setTt({ ...tt, [k]: e.target.checked })} /> {vi}
                      </label>
                    ))}
                  </div>
                  <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 13, color: 'var(--cf1f5f9)', lineHeight: 1.5 }}>
                    <input type="checkbox" checked={tt.yourBrand} onChange={(e) => setTt({ ...tt, yourBrand: e.target.checked })} style={{ marginTop: 3 }} />
                    <span>Video quảng bá dịch vụ, ưu đãi của chính tiệm <span style={{ color: 'var(--c94a3b8)' }}>(TikTok gắn nhãn “Promotional content”; bài có giá, ưu đãi mà không tick sẽ bị chặn)</span></span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 13, color: 'var(--cf1f5f9)', lineHeight: 1.5 }}>
                    <input type="checkbox" checked={tt.aigc} onChange={(e) => setTt({ ...tt, aigc: e.target.checked })} style={{ marginTop: 3 }} />
                    <span>Video có hình hoặc giọng do AI tạo ra</span>
                  </label>
                  <details style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.5 }}>
                    <summary style={{ cursor: 'pointer', minHeight: 32, display: 'flex', alignItems: 'center' }}>{view.tiktok.checklist.length} điều phải đúng với video (bấm để xem)</summary>
                    <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{view.tiktok.checklist.map((c) => <li key={c}>{c}</li>)}</ul>
                  </details>
                  <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 13, fontWeight: 700, color: 'var(--cf1f5f9)', lineHeight: 1.5 }}>
                    <input type="checkbox" checked={tt.confirmed} onChange={(e) => setTt({ ...tt, confirmed: e.target.checked })} style={{ marginTop: 3 }} />
                    <span>Tôi đã xem video và xác nhận các điều trên đều đúng</span>
                  </label>
                  <span style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.5 }}>Khi duyệt, anh/chị đồng ý với Music Usage Confirmation của TikTok. Bài lên TikTok theo đúng giờ đăng ở trên.</span>
                </div>
              )}
            </div>
          )}

          {err && <div style={{ fontSize: 12, color: 'var(--ink-bad)', lineHeight: 1.5 }}>{err}</div>}
          {!done && ttMissing && <div style={{ fontSize: 12, color: 'var(--ink-warn)' }}>{ttMissing}</div>}
          {!done && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button type="button" disabled={Boolean(busy)} onClick={() => void finish('save')} style={btn(false, Boolean(busy))}>{busy === 'save' ? 'Đang lưu…' : 'Lưu'}</button>
              <button type="button" disabled={Boolean(busy)} onClick={() => void finish('design')} title="Bài chuyển sang bước Ảnh / video cho bạn thiết kế" style={btn(false, Boolean(busy))}>{busy === 'design' ? 'Đang chuyển…' : 'Chuyển thiết kế'}</button>
              <button type="button" disabled={Boolean(busy) || !media.length || !message.trim() || Boolean(ttMissing)} onClick={() => void finish('send')} title={!media.length ? 'Cần ít nhất một ảnh hoặc clip' : 'Lên lịch và gửi tiệm duyệt'} style={{ ...btn(true, Boolean(busy) || !media.length || !message.trim()), marginLeft: 'auto' }}>
                {busy === 'send' ? 'Đang gửi…' : view.step === 'review' || view.step === 'scheduled' ? 'Lưu & gửi khách xem lại' : 'Gửi khách duyệt & lên lịch'}
              </button>
            </div>
          )}
          {view.step === 'review' && <div style={{ fontSize: 12, color: 'var(--ink-warn)' }}>Bài đã lên lịch và đã báo tiệm xem, duyệt trên link khách.</div>}
          {done && <div style={{ fontSize: 12, color: 'var(--ink-good)' }}>Bài đã đăng.</div>}
        </div>
      )}
    </div>
  );
}
