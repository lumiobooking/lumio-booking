'use client';

import { needsApproval } from '../lib/approval';
import { DesignHint, type HintBody } from './DesignHint';
import { VideoPick, type VideoPickView } from './VideoPick';
import { DesignFix } from './DesignFix';
import { FacebookGrid, hasFacebookGrid } from './FacebookView';
import type { FixResult } from '../lib/design-fix';
import { staleBuild } from '../lib/build-check';
import { useEffect, useState, type ReactNode } from 'react';
import { instantToWall } from '../lib/datetime';
import { useIsMobile } from '../lib/responsive';
import { ind } from '../lib/ui-industry';
import { designFontClass, useDesignFonts } from '../lib/design-fonts';

/**
 * ONE POST, IN FULL, WITHOUT LEAVING THE CALENDAR.
 *
 * Tapping a post on the schedule used to open the composer — the editing
 * form, scrolled to wherever it last was, with the picture somewhere below
 * the fold and the state of the post (did it go out? where? what failed?)
 * nowhere at all. To check a post you had to be willing to edit it.
 *
 * This is the reading view: the picture large on one side, everything known
 * about the post on the other, sized to the viewport so nothing needs
 * scrolling to be seen. Editing is one of the buttons, not the door.
 */

export interface DetailPost {
  id: string;
  channels: string[];
  message: string;
  /** rt679: the text each channel carries, written from `message` by the server */
  texts?: Record<string, string> | null;
  media: { url: string; kind: string }[];
  scheduledAt: string;
  status: string;
  stage?: string | null;
  lastError?: string | null;
  fix?: string | null;
  /** The saved error is about something that has been fixed since (Page reconnected, permission granted). */
  errorIsStale?: boolean;
  /** Due, not sent, no error: why. */
  waiting?: { vi: string; en: string } | null;
  results?: {
    channel: string; id: string | null; url: string | null; error: string | null;
    /** 'profile' when the link opens the account, not the post — a private
     *  TikTok post has no public page. Absent on older rows: read as 'post'. */
    urlKind?: 'post' | 'profile';
    /** How it went out, when that needs saying (e.g. Google: video added to the profile). */
    note?: string;
  }[];
  postedAt?: string | null;
  writerName?: string | null;
  designerName?: string | null;
  teamNote?: string | null;
  createdByName?: string | null;
  held?: { at: string; by: string | null; note: string | null } | null;
  /** The first comments under the post and what became of each (content/auto-comments). */
  commentLog?: { channel: string; text: string; dueAt: string; status: 'pending' | 'posted' | 'failed'; error?: string | null; fix?: string | null }[];
  mediaPurged?: boolean;
  google?: { button: string; url: string | null } | null;
  /** rt604: the cover as Google shows it (drawn wide), when there is one */
  wide?: string | null;
  /** the designer machine is drawing this post again right now */
  designing?: boolean;
  /** the machine drew this post, so it can be asked to draw it again */
  canRedesign?: boolean;
  /** rt711: a post of a promotion the shop's owner has not agreed to yet */
  promoWait?: boolean;
  /** rt606: the design options drawn for this post; `on` marks the one it carries */
  designOptions?: { opt: number; name: string; url: string; on: boolean; ai?: boolean }[];
  /** rt609: why the machine's second look picked the design it marked */
  designWhy?: string;
  /** rt631: bookings made through this post's own link (null: the post went out before links were marked) */
  bookings?: number | null;
  /** rt619: for a video, how it was cut — and, when the new edit did not run, why and what to do */
  /** TikTok's choices for this post (absent: nobody chose who may see it) */
  tiktok?: unknown;
  /** rt709: channels left out because the shop has not connected them */
  skipped?: { channel: string; reason: string }[];
  reelCut?: { name: string; ok: boolean };
  /** rt707: the music the video carries */
  reelMusic?: string;
}

const CH_NAME: Record<string, string> = { facebook: 'Facebook', instagram: 'Instagram', google: 'Google Business', tiktok: 'TikTok' };
const CH_COLOR: Record<string, string> = { facebook: '#1877f2', instagram: '#e1306c', google: '#34a853', tiktok: '#69c9d0' };

const STATUS: Record<string, { vi: string; en: string; ink: string }> = {
  draft: { vi: 'Nháp', en: 'Draft', ink: 'var(--c94a3b8)' },
  scheduled: { vi: 'Đã lên lịch', en: 'Scheduled', ink: 'var(--ink-link)' },
  publishing: { vi: 'Đang đăng', en: 'Publishing', ink: 'var(--ink-sky)' },
  posted: { vi: 'Đã đăng', en: 'Posted', ink: 'var(--ink-good)' },
  failed: { vi: 'Lỗi', en: 'Failed', ink: 'var(--ink-bad)' },
  expired: { vi: 'Quá hạn', en: 'Expired', ink: 'var(--ink-warn)' },
  cancelled: { vi: 'Đã huỷ', en: 'Cancelled', ink: 'var(--c64748b)' },
};
const STAGE: Record<string, { vi: string; en: string }> = {
  writing: { vi: 'Đang viết', en: 'Writing' }, design: { vi: 'Đang thiết kế', en: 'Design' }, ready: { vi: 'Sẵn sàng', en: 'Ready' },
};

const fmtWall = (w: string, vi: boolean) => {
  // "YYYY-MM-DDTHH:mm" → "T3 16/09 · 10:00"
  const [d, t] = w.split('T');
  const [y, m, day] = d.split('-').map(Number);
  const wd = new Date(Date.UTC(y, m - 1, day)).getUTCDay();
  const WD = vi ? ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'] : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return `${WD[wd]} ${String(day).padStart(2, '0')}/${String(m).padStart(2, '0')} · ${t}`;
};

export function PostDetailModal({
  post, vi, salonTz, onClose, onEdit, onPublish, onPublishWithout, onCancel, onRedesign, onVideos, onVideo, onRewrite, onDesign, onHint, onFix, onChoose, onApprove, turn, onSkip, onFacebookView, busy,
}: {
  post: DetailPost;
  vi: boolean;
  salonTz: string;
  onClose: () => void;
  onEdit: () => void;
  onPublish?: (() => void) | null;
  /** rt710: "Duyệt" — lock this draft on the calendar at the time it has. Resolves to null when done, or to the reason it could not be */
  onApprove?: (() => Promise<string | null>) | null;
  /** rt710: approving one after another: this is the n-th of so many; `onSkip` leaves it for later and shows the next */
  turn?: { n: number; of: number } | null;
  onSkip?: (() => void) | null;
  /** Post again with the failing channel dropped from this post (see failedChannel). */
  onPublishWithout?: ((channel: string) => void) | null;
  onCancel?: (() => void) | null;
  /** rt604: "Thiết kế lại" for this post — resolves to null when sent, or to the reason it could not be */
  onRedesign?: (() => Promise<string | null>) | null;
  /** rt762: the video templates this post can be given, and giving it one — resolves to null when drawn, or to the reason it could not be */
  onVideos?: (() => Promise<VideoPickView>) | null;
  onVideo?: ((key: string) => Promise<string | null>) | null;
  /** rt698: "Sửa chỗ sai" — correct one detail of this post's design by a sentence; the design is kept (never a redesign) */
  onFix?: ((prompt: string) => Promise<FixResult & { draw?: string | null }>) | null;
  /** rt688: teach the shop's style memory a hint (words, sample pictures or a clip) before designing again; answers the recipe written down */
  onHint?: ((body: HintBody) => Promise<{ recipe: string }>) | null;
  /** rt686: "Máy thiết kế bài này" for a draft that has words only — resolves to null when the machine has taken it, or to the reason it could not */
  onDesign?: (() => Promise<string | null>) | null;
  /** rt685: "Viết lại content" for this draft — the words written again, pictures and design kept. Resolves to null when done, or to the reason it could not be. */
  onRewrite?: ((ask: string) => Promise<string | null>) | null;
  /** rt606: use another of the drawn design options for this post */
  onChoose?: ((opt: number) => Promise<string | null>) | null;
  /** rt717: the pictures as Facebook will be sent them (its grid, and opened large) */
  onFacebookView?: (() => Promise<{ pictures: string[]; whole: boolean }>) | null;
  busy?: boolean;
}) {
  const isReel = Boolean(post.reelCut);
  // rt604: every picture of the post can be looked at, one at a time, and the wide one Google gets
  const [sel, setSel] = useState(0);
  const [redo, setRedo] = useState<{ busy: boolean; ok?: boolean; text?: string }>({ busy: false });
  // rt686: "Máy thiết kế bài này" — a draft with no picture
  const [mk, setMk] = useState<{ busy: boolean; note: string }>({ busy: false, note: '' });
  // rt685: the "Viết lại content" row — closed until asked for
  const [rw, setRw] = useState<{ open: boolean; ask: string; busy: boolean; note: string; bad: boolean }>({ open: false, ask: '', busy: false, note: '', bad: false });
  // rt710: the approval's own answer
  const [ok, setOk] = useState<{ busy: boolean; note: string }>({ busy: false, note: '' });
  // rt717: the post as Facebook shows it — asked for, never fetched by itself; gone when the post's pictures change
  const [fb, setFb] = useState<{ busy: boolean; pictures?: string[]; whole?: boolean; note?: string }>({ busy: false });
  const mediaKey = (post.media ?? []).map((m) => m.url).join('|');
  useEffect(() => { setFb({ busy: false }); }, [mediaKey]);
  // rt679: which channel's text is being read
  const [seeCh, setSeeCh] = useState<string | null>(null);
  // rt605: this window draws the new design itself, so it needs the designer's typefaces
  useDesignFonts();
  // rt703: this window draws with the code THIS page loaded — after a deploy a page left open still draws the old way
  const [stale, setStale] = useState(false);
  useEffect(() => {
    let on = true; const base = process.env.NEXT_PUBLIC_API_URL;
    if (base && typeof fetch === 'function') void fetch(`${base}/health`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((h: { commit?: string } | null) => { if (on && staleBuild(process.env.NEXT_PUBLIC_BUILD_ID, h?.commit)) setStale(true); }).catch(() => undefined);
    return () => { on = false; };
  }, []);
  const T = (a: string, b: string) => ind(vi ? a : b);
  const mobile = useIsMobile(760);
  // rt710: is it finished work (then "Đang viết" is not said of it), and what keeps it from being approved right now
  const finished = needsApproval(post);
  const cannot = post.designing ? T('Máy đang dựng hình/video. Dựng xong sẽ duyệt được.', 'The design is still being drawn.')
    : !post.media?.length ? T('Bài chưa có ảnh hoặc video nên chưa duyệt được.', 'No picture or video yet.')
      : !post.message?.trim() ? T('Bài chưa có nội dung nên chưa duyệt được.', 'No caption yet.')
        : new Date(post.scheduledAt).getTime() <= Date.now() ? T('Giờ đăng của bài đã qua, bài chưa đăng. Bấm Sửa bài, chọn giờ mới rồi duyệt.', 'Its time has passed and it did not go out. Press Edit, choose a new time, then approve.') : '';
  // "instagram: User access is restricted · facebook: …" — the error names the
  // channel that failed. When only ONE channel is failing and the post has
  // others, the honest fast fix is to send it without that channel.
  const failedChannel = (() => {
    if (post.status !== 'failed' || post.channels.length < 2) return null;
    const names = [...(post.lastError ?? '').matchAll(/(^|·)\s*(facebook|instagram|google|tiktok):/gi)].map((m) => m[2].toLowerCase());
    const set = Array.from(new Set(names)).filter((c) => post.channels.includes(c));
    return set.length === 1 ? set[0] : null;
  })();
  const CH_NAME: Record<string, string> = { facebook: 'Facebook', instagram: 'Instagram', google: 'Google', tiktok: 'TikTok' };
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);

  const viewerTz = typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : '';
  const salonWall = instantToWall(post.scheduledAt, salonTz);
  const viewerWall = instantToWall(post.scheduledAt, viewerTz);
  const sameZone = !salonTz || salonTz === viewerTz;
  const st = STATUS[post.status] ?? STATUS.draft;
  const frames: { url: string; kind: string; tag: string }[] = [
    ...(post.media ?? []).map((m, i) => ({ ...m, tag: String(i + 1) })),
    ...(post.wide ? [{ url: post.wide, kind: 'image', tag: 'Google' }] : []),
  ];
  const cover = frames[Math.min(sel, Math.max(0, frames.length - 1))] ?? null;
  const live = post.status === 'posted' || post.status === 'publishing';

  const Row = ({ k, v }: { k: string; v: ReactNode }) => (
    <div style={{ display: 'grid', gridTemplateColumns: '112px 1fr', gap: 8, fontSize: 12, lineHeight: 1.5 }}>
      <span style={{ color: 'var(--ink-faint)', fontSize: 11, letterSpacing: .4, textTransform: 'uppercase', fontWeight: 600, paddingTop: 2 }}>{k}</span>
      <span style={{ color: 'var(--ccbd5e1)', minWidth: 0, wordBreak: 'break-word' }}>{v}</span>
    </div>
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      className={designFontClass}
      style={{ fontFamily: 'inherit', position: 'fixed', inset: 0, zIndex: 80, background: 'rgba(2,6,23,.72)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: mobile ? 8 : 24 }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(1040px, 100%)', maxHeight: '94vh', borderRadius: 16, overflow: 'hidden',
          background: 'var(--c0f172a)', border: '1px solid var(--c334155)', boxShadow: '0 30px 80px -20px rgba(0,0,0,.6)',
          display: 'grid', gridTemplateColumns: mobile ? '1fr' : 'minmax(0, 5fr) minmax(0, 6fr)', gridTemplateRows: mobile ? 'auto 1fr' : '1fr',
        }}
      >
        {/* The picture, as big as the box allows. It is what the customer will
            see; it is the first thing the person checking should see too. */}
        <div style={{ background: 'var(--c0f172a)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 10, minHeight: mobile ? 200 : 360, minWidth: 0 }}>
          {post.mediaPurged ? (
            <div style={{ color: 'var(--c64748b)', fontSize: 12, textAlign: 'center', padding: 20 }}>{T('File đã được dọn sau khi đăng — bài trên trang vẫn còn.', 'Files were cleaned up after publishing — the post on the page is still there.')}</div>
          ) : fb.pictures ? (
            <FacebookGrid pictures={fb.pictures} vi={vi} maxHeight={mobile ? '40vh' : 'calc(94vh - 110px)'} />
          ) : cover ? (
            // The WHOLE picture, never cut: its height is held to the window, less the strip of pictures under it.
            cover.kind === 'video'
              ? <video key={cover.url} src={cover.url} controls style={{ maxWidth: '100%', maxHeight: mobile ? '34vh' : `calc(94vh - ${frames.length > 1 ? 110 : 30}px)`, objectFit: 'contain', borderRadius: 8 }} />
              // eslint-disable-next-line @next/next/no-img-element
              : <img key={cover.url} src={cover.url} alt="" style={{ maxWidth: '100%', maxHeight: mobile ? '34vh' : `calc(94vh - ${frames.length > 1 ? 110 : 30}px)`, objectFit: 'contain', borderRadius: 8 }} />
          ) : (
            <div style={{ padding: 24, color: 'var(--c94a3b8)', fontSize: 13, textAlign: 'center', display: 'grid', gap: 12, justifyItems: 'center' }}>
              <span>{T('Bài chỉ có chữ, chưa có hình.', 'Text-only post, no media yet.')}</span>
              {onDesign && post.status === 'draft' && (
                <>
                  <button type="button" disabled={busy || mk.busy}
                    onClick={async () => { setMk({ busy: true, note: '' }); const why = await onDesign(); setMk({ busy: false, note: why ?? '' }); }}
                    style={{ minHeight: 48, padding: '0 22px', borderRadius: 10, border: '1px solid #6366f1', background: '#6366f1', color: '#fff', fontWeight: 700, fontSize: 14, cursor: mk.busy ? 'default' : 'pointer', opacity: mk.busy ? 0.6 : 1, fontFamily: 'inherit' }}>
                    {mk.busy ? T('Máy đang thiết kế… (khoảng 1 phút)', 'Designing…') : T('Máy thiết kế bài này', 'Machine designs this post')}
                  </button>
                  <span style={{ fontSize: 12, lineHeight: 1.5, maxWidth: 360 }}>{T('Máy tìm lại ảnh/clip trong kho của tiệm. Kho vẫn chưa có file hợp chủ đề thì máy dựng bộ ảnh chữ theo phong cách của tiệm. Muốn dùng ảnh riêng: bấm "Sửa bài".', 'The machine searches the library again; with nothing that fits it draws a set of designed word pictures. To use your own photos press Edit.')}</span>
                  {mk.note && <span role="alert" style={{ fontSize: 12, lineHeight: 1.5, color: 'var(--ink-bad)', maxWidth: 360 }}>{mk.note}</span>}
                </>
              )}
            </div>
          )}
          {onFacebookView && hasFacebookGrid(post) && (
            <div style={{ display: 'grid', gap: 6, justifyItems: 'center' }}>
              <button type="button" disabled={fb.busy}
                onClick={async () => { if (fb.pictures) { setFb({ busy: false }); return; } setFb({ busy: true }); try { setFb({ busy: false, ...(await onFacebookView()) }); } catch (e) { setFb({ busy: false, note: e instanceof Error ? e.message : T('Chưa xem được, thử lại.', 'Could not load, try again.') }); } }}
                style={{ minHeight: 40, padding: '0 16px', borderRadius: 10, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--cf1f5f9)', fontWeight: 600, fontSize: 13, cursor: fb.busy ? 'default' : 'pointer', fontFamily: 'inherit' }}>
                {fb.busy ? T('Đang mở…', 'Opening…') : fb.pictures ? T('Quay lại từng hình', 'Back to single pictures') : T('Xem trên Facebook', 'See it on Facebook')}
              </button>
              {fb.pictures && <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{T('Bấm vào một hình để xem khi khách mở lớn.', 'Tap a picture to see it opened large.')}</span>}
              {fb.pictures && fb.whole === false && <span style={{ fontSize: 12, lineHeight: 1.5, color: 'var(--ink-warn)', textAlign: 'center', maxWidth: 340 }}>{T('Facebook sẽ cắt bớt mép hình khi xem trên trang; bấm vào hình thì khách vẫn thấy đủ. Nếu hình có chữ sát mép, hãy dùng 1, 2, 4 hoặc 5 hình.', 'Facebook will trim these pictures on the page. To show them whole, use 1 picture, or 2, 4 or 5 square ones.')}</span>}
              {fb.note && <span role="alert" style={{ fontSize: 12, color: 'var(--ink-bad)' }}>{fb.note}</span>}
            </div>
          )}
          {!post.mediaPurged && post.wide && !fb.pictures && (
            <div style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.5, textAlign: 'center' }}>{T('Cùng một thiết kế, hai khổ: khổ dọc cho Facebook và Instagram, khổ ngang cho Google (Google cắt ảnh dọc).', 'One design in two sizes: tall for Facebook and Instagram, wide for Google.')}</div>
          )}
          {!post.mediaPurged && frames.length > 1 && !fb.pictures && (
            <div role="tablist" aria-label={T('Các ảnh của bài', 'Pictures of this post')} style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'center' }}>
              {frames.map((m, i) => {
                const on = frames[Math.min(sel, frames.length - 1)] === m;
                return (
                  <button key={`${m.url}-${i}`} type="button" role="tab" aria-selected={on} onClick={() => setSel(i)}
                    title={m.tag === 'Google' ? T('Bản ngang gửi lên Google', 'The wide version sent to Google') : T(`Ảnh ${m.tag}`, `Picture ${m.tag}`)}
                    style={{ all: 'unset', cursor: 'pointer', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                    <span style={{ width: m.tag === 'Google' ? 64 : 48, height: 48, borderRadius: 7, overflow: 'hidden', border: `2px solid ${on ? 'var(--ink-link)' : 'var(--c334155)'}`, background: 'var(--c1e293b)', display: 'grid', placeItems: 'center' }}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {m.kind === 'video' ? <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>video</span> : <img src={m.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                    </span>
                    <span style={{ fontSize: 11, fontWeight: 600, color: on ? 'var(--ink-link)' : 'var(--c94a3b8)' }}>{m.tag === 'Google' ? T('Google · khổ ngang', 'Google · wide') : post.wide && (post.media?.length ?? 0) === 1 ? T('Facebook, Instagram · khổ dọc', 'Facebook, Instagram · tall') : m.tag}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Everything known, in the order a person checks it: when, where,
            what state, then the words, then who touched it. */}
        <div style={{ padding: mobile ? '12px 14px 14px' : '16px 18px 18px', display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0, minHeight: 0, overflow: 'hidden' }}>
          {/* rt700: everything above the actions scrolls inside the window (a long post used to push the buttons out of sight) */}
          <div style={{ flex: '1 1 auto', minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10, paddingRight: 4 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: .5, textTransform: 'uppercase', color: st.ink, padding: '3px 9px', borderRadius: 20, border: `1px solid ${'var(--c334155)'}` }}>{vi ? st.vi : st.en}</span>
            {turn && <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink-warn)' }}>{T(`Bài ${turn.n} trên ${turn.of} cần duyệt`, `${turn.n} of ${turn.of} to approve`)}</span>}
            {post.stage && !live && !finished && <span style={{ fontSize: 11, color: 'var(--c94a3b8)' }}>{vi ? STAGE[post.stage]?.vi : STAGE[post.stage]?.en}</span>}
            {post.held && <span style={{ fontSize: 11, color: 'var(--ink-bad)', fontWeight: 600 }}>🔴 {T('Tiệm đang chờ trả lời', 'Client is waiting')}</span>}
            <button type="button" onClick={onClose} aria-label="close" style={{ marginLeft: 'auto', width: 30, height: 30, borderRadius: 8, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--c94a3b8)', cursor: 'pointer', fontSize: 16, fontFamily: 'inherit' }}>×</button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--cf1f5f9)', lineHeight: 1.2, fontVariantNumeric: 'tabular-nums' }}>{fmtWall(salonWall, vi)}</div>
            <div style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>
              {T('giờ tiệm', 'salon time')}{salonTz ? ` · ${salonTz}` : ''}
              {!sameZone && <> · <span style={{ color: 'var(--ccbd5e1)' }}>{fmtWall(viewerWall, vi)}</span> {T('giờ máy anh', 'your time')}</>}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {post.channels.map((c) => {
              const off = post.skipped?.find((x) => x.channel === c);
              return (
                <span key={c} title={off?.reason} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 600, color: off ? 'var(--c94a3b8)' : 'var(--ccbd5e1)', padding: '3px 9px', borderRadius: 20, background: 'var(--c1e293b)', textDecoration: off ? 'line-through' : 'none' }}>
                  <i style={{ width: 8, height: 8, borderRadius: '50%', background: off ? '#94a3b8' : CH_COLOR[c] ?? '#94a3b8', display: 'inline-block' }} />{CH_NAME[c] ?? c}
                </span>
              );
            })}
            {(post.skipped?.length ?? 0) > 0 && (
              <span style={{ fontSize: 12, color: 'var(--ink-warn)', alignSelf: 'center' }}>
                {T(`Bỏ qua ${post.skipped!.map((x) => `${CH_NAME[x.channel] ?? x.channel} (${x.reason})`).join(', ')}. Các kênh khác vẫn đăng.`,
                  `Leaves out ${post.skipped!.map((x) => CH_NAME[x.channel] ?? x.channel).join(', ')} (not connected). The other channels still post.`)}
              </span>
            )}
            {post.channels.includes('google') && post.google && (
              <span style={{ fontSize: 12, color: 'var(--c94a3b8)', alignSelf: 'center' }}>
                {T('nút', 'button')}: {post.google.button === 'none' ? T('không', 'none') : post.google.button}
              </span>
            )}
          </div>

          {/* rt679: one stored post, a text per channel — the team reads exactly what each channel gets */}
          {post.texts && post.channels.length > 0 && (
            <div role="tablist" aria-label={T('Nội dung theo kênh', 'Text by channel')} style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {post.channels.filter((c) => post.texts?.[c]).map((c) => {
                const on = (seeCh ?? post.channels.find((x) => post.texts?.[x]) ?? '') === c;
                return (
                  <button key={c} type="button" role="tab" aria-selected={on} onClick={() => setSeeCh(c)}
                    style={{ fontFamily: 'inherit', minHeight: 36, padding: '0 12px', borderRadius: 10, border: `1px solid ${on ? 'var(--ink-link)' : 'var(--c334155)'}`, background: 'transparent', color: on ? 'var(--ink-link)' : 'var(--c94a3b8)', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
                    {T('Bản', 'Text for')} {CH_NAME[c] ?? c}
                  </button>
                );
              })}
            </div>
          )}
          {/* The caption: the only thing allowed to scroll, inside its own box,
              so a long one cannot push the buttons off the screen. */}
          <div style={{ flex: '1 1 auto', minHeight: 60, maxHeight: mobile ? 140 : 300, overflowY: 'auto', padding: '10px 12px', borderRadius: 10, background: 'var(--c1e293b)', border: '1px solid var(--c334155)', fontSize: 14, lineHeight: 1.6, color: 'var(--ce2e8f0)', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
            {(post.texts && (post.texts[seeCh ?? ''] ?? post.texts[post.channels.find((x) => post.texts?.[x]) ?? ''])) || post.message}
          </div>

          <div style={{ display: 'grid', gap: 5 }}>
            {/* WHERE IT WENT — one line per channel that was asked for, even
                the ones with no link.
                A list of links only looked complete: a post that reached
                TikTok but came back without a URL simply vanished from this
                panel, so the screen said "Posted" and then showed nothing,
                and the only way to find out was to open TikTok and look.
                Now every channel says what happened to it, and a link that
                opens a profile rather than the post says so instead of
                promising "view the post" and landing somewhere else. */}
            {post.status === 'posted' && post.channels.length > 0 && (
              <Row k={T('Đã lên', 'Live at')} v={
                <span style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  {post.channels.map((c) => {
                    const r = (post.results ?? []).find((x) => x.channel === c);
                    const name = CH_NAME[c] ?? c;
                    if (r?.url) {
                      return (
                        <span key={c} style={{ display: 'flex', flexDirection: 'column' }}>
                          <a href={r.url} target="_blank" rel="noreferrer" style={{ color: 'var(--ink-link)' }}>
                            {name} — {r.urlKind === 'profile'
                              ? T('bài riêng tư, mở trang tài khoản', 'private post — open the profile')
                              : T('xem bài', 'view the post')} ↗
                          </a>
                          {r.note && <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>ⓘ {r.note}</span>}
                        </span>
                      );
                    }
                    if (r && !r.error) {
                      return <span key={c} style={{ color: 'var(--ink-good)' }}>{name} — {T('đã đăng (không có link)', 'posted (no link)')}</span>;
                    }
                    if (r?.error) {
                      return <span key={c} style={{ color: 'var(--ink-bad)' }}>{name} — {r.error}</span>;
                    }
                    return <span key={c} style={{ color: 'var(--c64748b)' }}>{name} — {(post.results ?? []).length ? T('bỏ qua, kênh chưa kết nối lúc đăng', 'left out, not connected when it was posted') : T('chưa có kết quả', 'no result recorded')}</span>;
                  })}
                </span>
              } />
            )}
            {post.status === 'posted' && (post.commentLog?.length ?? 0) > 0 && (
              <Row k={T('Bình luận', 'Comments')} v={
                <span style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  {post.commentLog!.map((j, i) => (
                    <span key={i} style={{ display: 'flex', gap: 6, alignItems: 'baseline', fontSize: 12 }}>
                      <span style={{ flexShrink: 0, color: j.status === 'posted' ? 'var(--ink-good)' : j.status === 'failed' ? 'var(--ink-bad)' : 'var(--ink-warn)' }}>
                        {j.status === 'posted' ? '✓' : j.status === 'failed' ? '✕' : '◷'} {j.channel === 'facebook' ? 'f' : '◎'}
                      </span>
                      <span style={{ color: 'var(--ccbd5e1)' }}>{j.text}</span>
                      {j.status === 'pending' && <span style={{ color: 'var(--c64748b)', flexShrink: 0 }}>{new Date(j.dueAt).toLocaleTimeString(vi ? 'vi-VN' : 'en-US', { hour: '2-digit', minute: '2-digit' })}</span>}
                      {j.status === 'failed' && (j.fix || j.error) && <span style={{ color: 'var(--ink-bad)' }}>— {j.fix ?? j.error}</span>}
                    </span>
                  ))}
                </span>
              } />
            )}
            {post.status === 'failed' && post.errorIsStale && (
              <Row k={T('Lỗi cũ', 'Old error')} v={
                <span>
                  <span style={{ color: 'var(--ink-good)', fontWeight: 600 }}>✓ {T('Đã xử lý rồi — kết nối Facebook đang hoạt động. Bấm "Post now" để đăng lại.', 'Fixed since — the Facebook connection works now. Press “Post now” to post it.')}</span>
                  {post.lastError && <span style={{ display: 'block', marginTop: 4, fontSize: 12, opacity: 0.6 }}>{T('Lần thử trước', 'Earlier try')}: {post.lastError}</span>}
                </span>
              } />
            )}
            {post.status === 'failed' && !post.errorIsStale && (post.fix || post.lastError) && (
              <Row k={T('Lỗi', 'Error')} v={
                <span style={{ color: 'var(--ink-bad)' }}>
                  {post.fix ?? post.lastError}
                  {/* rt268: Meta's own words under the explanation — the one string that says exactly what failed. */}
                  {post.fix && post.lastError && <span style={{ display: 'block', marginTop: 4, fontSize: 12, opacity: 0.65, color: 'var(--ink-2, inherit)', wordBreak: 'break-word' }}>{T('Nguyên văn từ nền tảng', 'Platform message')}: {post.lastError}</span>}
                </span>
              } />
            )}
            {post.status === 'scheduled' && post.waiting && (
              <Row k={T('Đang chờ', 'Waiting')} v={<span style={{ color: 'var(--ink-warn)' }}>⏳ {vi ? post.waiting.vi : post.waiting.en}</span>} />
            )}
            {post.status === 'scheduled' && post.lastError && (
              <Row k={T('Lần thử trước', 'Last try')} v={<span style={{ color: 'var(--ink-bad)' }}>{post.fix ?? post.lastError}</span>} />
            )}
            {(post.writerName || post.designerName) && (
              <Row k={T('Người làm', 'Team')} v={[post.writerName && `✍️ ${post.writerName}`, post.designerName && `🎨 ${post.designerName}`].filter(Boolean).join(' · ')} />
            )}
            {post.teamNote && <Row k={T('Ghi chú', 'Note')} v={post.teamNote} />}
            {post.held?.note && <Row k={T('Tiệm nhắn', 'Client')} v={<span style={{ color: 'var(--ink-warn)' }}>{post.held.note}</span>} />}
          </div>

          {onChoose && !live && (post.designOptions?.length ?? 0) > 1 && (
            <div style={{ display: 'grid', gap: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--c94a3b8)' }}>{T('CHỌN MẪU THIẾT KẾ', 'CHOOSE A DESIGN')}</span>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {post.designOptions!.map((o) => (
                  <button key={o.opt} type="button" disabled={busy || redo.busy || o.on} aria-pressed={o.on}
                    onClick={async () => { setRedo({ busy: true }); const why = await onChoose(o.opt); setRedo(why ? { busy: false, ok: false, text: why } : { busy: false }); setSel(0); }}
                    style={{ all: 'unset', cursor: o.on ? 'default' : 'pointer', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 3, width: 84 }}>
                    <span style={{ aspectRatio: '4 / 5', borderRadius: 8, overflow: 'hidden', border: `2px solid ${o.on ? 'var(--ink-link)' : 'var(--c334155)'}`, background: 'var(--c1e293b)' }}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={o.url} alt={o.name} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                    </span>
                    <span style={{ fontSize: 12, fontWeight: 600, color: o.on ? 'var(--ink-link)' : 'var(--c94a3b8)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{o.on ? T('Đang dùng', 'In use') : o.name}</span>
                    {o.ai && <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--ink-good)' }}>{T('Máy chọn', 'Machine pick')}</span>}
                  </button>
                ))}
              </div>
              {post.designWhy && post.designOptions!.some((o) => o.ai) && (
                <span style={{ fontSize: 12, lineHeight: 1.5, color: 'var(--c94a3b8)' }}>{T('Máy chọn vì: ', 'Machine picked it because: ')}{post.designWhy}{' '}{T('Anh/chị vẫn đổi được sang mẫu khác.', 'You can still pick another.')}</span>
              )}
            </div>
          )}
          {typeof post.bookings === 'number' && (
            <div style={{ fontSize: 13, lineHeight: 1.5, color: post.bookings > 0 ? 'var(--ink-good)' : 'var(--c94a3b8)' }}>
              <strong style={{ fontWeight: 700 }}>{T('Đặt lịch từ bài này: ', 'Bookings from this post: ')}</strong>{T(`${post.bookings} lượt (qua link đặt lịch trong bình luận của bài)`, `${post.bookings} (through the booking link in its comments)`)}
            </div>
          )}
          {post.reelCut && !post.designing && !redo.busy && (
            <div style={{ fontSize: 13, lineHeight: 1.5, color: post.reelCut.ok ? 'var(--c94a3b8)' : 'var(--ink-warn)' }}>
              <strong style={{ fontWeight: 700 }}>{T('Kiểu dựng video: ', 'Video edit: ')}</strong>{post.reelCut.name}{post.reelMusic ? <> · <strong style={{ fontWeight: 700 }}>{T('Nhạc: ', 'Music: ')}</strong>{post.reelMusic === 'made' ? T('máy tự tạo', 'made by the system') : post.reelMusic}</> : null}
            </div>
          )}
          {(post.designing || redo.busy || redo.text) && (
            <div role="status" style={{ fontSize: 13, lineHeight: 1.5, fontWeight: 600, color: redo.busy ? 'var(--ink-warn)' : redo.ok ? 'var(--ink-good)' : redo.text ? 'var(--ink-bad)' : 'var(--ink-warn)' }}>
              {redo.busy ? T('Đang thiết kế lại… khoảng nửa phút, đừng đóng cửa sổ này.', 'Designing again… about half a minute, keep this window open.')
                : redo.ok ? T('Đã thiết kế lại xong. Bấm từng ảnh bên trái để xem.', 'Designed again. Tap each picture on the left to look.')
                  : redo.text ? redo.text
                    : T('Bài này đang chờ thiết kế lại. Bấm "Thiết kế lại" để dựng ngay tại đây.', 'This post is waiting to be designed again. Press "Design again" to draw it here now.')}
            </div>
          )}
          {stale && post.canRedesign && (
            <div role="alert" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: '8px 10px', borderRadius: 10, border: '1px solid #f59e0b', background: 'rgba(245,158,11,.12)', fontSize: 13, lineHeight: 1.5, color: 'var(--ink-warn)' }}>
              <span style={{ flex: '1 1 240px', minWidth: 0 }}>{T('Hệ thống vừa cập nhật. Tải lại trang rồi hãy thiết kế lại, nếu không trang này vẫn dựng theo mẫu cũ. Nếu dòng này vẫn còn sau khi tải lại, đợi vài phút cho bản mới lên xong.', 'The system was just updated. Reload before designing again, or this page still draws the old way.')}</span>
              <button type="button" onClick={() => window.location.reload()} style={{ minHeight: 36, padding: '0 12px', borderRadius: 8, border: '1px solid #f59e0b', background: 'transparent', color: 'var(--ink-warn)', fontWeight: 700, fontSize: 13, fontFamily: 'inherit', cursor: 'pointer' }}>{T('Tải lại trang', 'Reload')}</button>
            </div>
          )}
          {/* rt698: two separate things. First: correct a wrong detail and keep the design. */}
          {onFix && post.canRedesign && !post.designing && (
            <DesignFix compact fix={async (prompt) => { const r = await onFix(prompt); if (r.ok) setSel(0); return r; }} disabled={busy || redo.busy} video={Boolean(post.reelCut)} />
          )}
          {/* rt762: a video can also be given a template by name */}
          {onVideos && onVideo && post.canRedesign && !post.designing && isReel && (
            <VideoPick load={onVideos} disabled={busy || redo.busy} choose={async (key) => { const why = await onVideo(key); if (!why) setSel(0); return why; }} />
          )}
          {/* rt688: second — design the WHOLE post again, optionally by a hint (words, sample pictures or a clip) learned for this shop */}
          {onHint && onRedesign && post.canRedesign && !post.designing && (
            <div style={{ display: 'grid' }}>
              <DesignHint learn={onHint} disabled={busy} redesign={async () => { const why = await onRedesign(); if (!why) setSel(0); return why; }} />
            </div>
          )}
          {onRewrite && rw.open && post.status === 'draft' && (
            <div style={{ display: 'grid', gap: 6, marginBottom: 10, padding: '10px 12px', borderRadius: 10, border: '1px solid var(--c334155)', background: 'var(--c1e293b)' }}>
              <label style={{ display: 'grid', gap: 4, fontSize: 12, color: 'var(--c94a3b8)' }}>
                {T('Muốn content khác đi thế nào? Ghi một câu (không bắt buộc). Máy viết lại chữ, giữ nguyên ảnh/video và thiết kế.', 'How should it differ? One sentence (optional). The machine rewrites the words and keeps the pictures and design.')}
                <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <input type="text" value={rw.ask} maxLength={400} disabled={rw.busy} onChange={(e) => setRw({ ...rw, ask: e.target.value })}
                    placeholder={T('Ví dụ: ngắn hơn, mở bằng một câu hỏi, nhấn vào tư vấn miễn phí', 'e.g. shorter, open with a question')}
                    style={{ flex: '1 1 220px', minWidth: 0, minHeight: 44, borderRadius: 9, border: '1px solid var(--c334155)', background: 'var(--c0f172a)', color: 'var(--cf1f5f9)', padding: '0 10px', fontSize: 14, fontFamily: 'inherit' }} />
                  <button type="button" disabled={rw.busy}
                    onClick={async () => { setRw({ ...rw, busy: true, note: '' }); const why = await onRewrite(rw.ask.trim()); setRw(why ? { ...rw, busy: false, note: why, bad: true } : { open: true, ask: '', busy: false, bad: false, note: T('Đã viết lại. Xem content mới ở trên; chưa ưng thì bấm lần nữa.', 'Rewritten. See the new caption above.') }); }}
                    style={{ minHeight: 44, padding: '0 16px', borderRadius: 9, border: '1px solid #6366f1', background: '#6366f1', color: '#fff', fontWeight: 700, fontSize: 13, cursor: rw.busy ? 'default' : 'pointer', opacity: rw.busy ? 0.6 : 1, fontFamily: 'inherit' }}>
                    {rw.busy ? T('Máy đang viết… (10–20 giây)', 'Writing…') : T('Máy viết lại', 'Rewrite')}
                  </button>
                </span>
              </label>
              {rw.note && <div role="status" style={{ fontSize: 12, lineHeight: 1.5, color: rw.bad ? 'var(--ink-bad)' : 'var(--ink-good)' }}>{rw.note}</div>}
            </div>
          )}
          </div>
          {/* rt710: the one thing a finished draft needs, first and largest; what else can be done stays below it */}
          {post.promoWait && (
            <div style={{ flex: '0 0 auto', paddingTop: 10, borderTop: '1px solid var(--c334155)', fontSize: 14, lineHeight: 1.5, color: 'var(--ink-warn)' }}>
              {T('Bài của khuyến mãi: chủ tiệm đồng ý là tự lên lịch. Sửa xong, bấm “Làm tiếp” ở dòng khuyến mãi trên lịch.', 'Part of a promotion: it is scheduled when the owner agrees.')}
            </div>
          )}
          {onApprove && !post.promoWait && post.status === 'draft' && (
            <div style={{ flex: '0 0 auto', display: 'grid', gap: 6, paddingTop: 10, borderTop: '1px solid var(--c334155)' }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" disabled={busy || ok.busy || redo.busy || Boolean(cannot)}
                  onClick={async () => { setOk({ busy: true, note: '' }); const why = await onApprove(); setOk({ busy: false, note: why ?? '' }); }}
                  style={{ flex: '1 1 260px', minHeight: 48, padding: '0 18px', borderRadius: 10, border: '1px solid transparent', background: cannot ? 'var(--c334155)' : '#15803d', color: cannot ? 'var(--c94a3b8)' : '#fff', fontWeight: 700, fontSize: 15, cursor: cannot || ok.busy ? 'default' : 'pointer', opacity: ok.busy ? 0.7 : 1, fontFamily: 'inherit' }}>
                  {ok.busy ? T('Đang duyệt…', 'Approving…') : T(`Duyệt, đăng ${fmtWall(salonWall, vi)}`, `Approve for ${fmtWall(salonWall, vi)}`)}
                </button>
                {onSkip && (
                  <button type="button" disabled={ok.busy} onClick={onSkip} style={{ minHeight: 48, padding: '0 16px', borderRadius: 10, border: '1px solid var(--c475569)', background: 'transparent', color: 'var(--ce2e8f0)', fontWeight: 600, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }}>
                    {T('Để sau, xem bài kế', 'Later, show the next')}
                  </button>
                )}
              </div>
              {(ok.note || cannot) && <div role={ok.note ? 'alert' : undefined} style={{ fontSize: 13, lineHeight: 1.5, color: ok.note ? 'var(--ink-bad)' : 'var(--ink-warn)' }}>{ok.note || cannot}</div>}
              {!cannot && post.channels.includes('tiktok') && !post.tiktok && !post.skipped?.some((x) => x.channel === 'tiktok') && (
                <div style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--ink-warn)' }}>{T('TikTok chưa chọn ai được xem, nên duyệt bây giờ thì bài bỏ qua TikTok. Muốn đăng cả TikTok: bấm Sửa bài để chọn.', 'Nobody chose who may see this on TikTok, so approving now leaves TikTok out. To include it, press Edit and choose.')}</div>
              )}
            </div>
          )}
          {/* rt700: the actions are always in reach — what is above them scrolls, they do not */}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', flex: '0 0 auto', paddingTop: 10, borderTop: '1px solid var(--c334155)' }}>
            {!live && (
              <button type="button" onClick={onEdit} disabled={busy} style={{ minHeight: 38, padding: '0 16px', borderRadius: 9, border: onApprove ? '1px solid var(--c475569)' : '1px solid transparent', background: onApprove ? 'transparent' : '#6366f1', color: onApprove ? 'var(--ce2e8f0)' : '#fff', fontWeight: 600, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }}>
                ✏️ {T('Sửa bài', 'Edit')}
              </button>
            )}
            {onRedesign && (post.canRedesign || post.designing) && !redo.ok && (
              <button type="button" disabled={busy || redo.busy}
                onClick={async () => { setRedo({ busy: true }); const why = await onRedesign(); setRedo(why ? { busy: false, ok: false, text: why } : { busy: false, ok: true, text: 'ok' }); setSel(0); }}
                style={{ minHeight: 38, padding: '0 14px', borderRadius: 9, border: '1px solid var(--c475569)', background: 'transparent', color: 'var(--ce2e8f0)', fontWeight: 600, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }}>
                {redo.busy ? T('Đang thiết kế…', 'Designing…') : T('Thiết kế lại toàn bộ', 'Design all again')}
              </button>
            )}
            {onRewrite && post.status === 'draft' && (
              <button type="button" disabled={busy || rw.busy} aria-expanded={rw.open} onClick={() => setRw({ ...rw, open: !rw.open, note: '' })}
                style={{ minHeight: 38, padding: '0 14px', borderRadius: 9, border: '1px solid var(--c475569)', background: rw.open ? 'var(--c1e293b)' : 'transparent', color: 'var(--ce2e8f0)', fontWeight: 600, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }}>
                {T('Viết lại content', 'Rewrite the caption')}
              </button>
            )}
            {onPublishWithout && failedChannel && !live && (
              <button
                type="button"
                onClick={() => onPublishWithout(failedChannel)}
                disabled={busy}
                title={T(`Bỏ ${CH_NAME[failedChannel]} khỏi bài này và đăng lên các kênh còn lại ngay`, `Drop ${CH_NAME[failedChannel]} from this post and publish to the rest now`)}
                style={{ minHeight: 38, padding: '0 14px', borderRadius: 9, border: '1px solid #f59e0b', background: 'rgba(245,158,11,.14)', color: 'var(--ink-warn)', fontWeight: 600, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }}
              >
                🚀 {T(`Đăng lại, bỏ ${CH_NAME[failedChannel]}`, `Post again without ${CH_NAME[failedChannel]}`)}
              </button>
            )}
            {onPublish && !live && post.status !== 'cancelled' && (
              <button type="button" onClick={onPublish} disabled={busy} style={{ minHeight: 38, padding: '0 14px', borderRadius: 9, border: onApprove ? '1px solid var(--c475569)' : '1px solid #22c55e', background: onApprove ? 'transparent' : 'rgba(34,197,94,.14)', color: onApprove ? 'var(--ce2e8f0)' : 'var(--ink-good)', fontWeight: 600, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }}>
                🚀 {T('Đăng ngay', 'Post now')}
              </button>
            )}
            {onCancel && !live && post.status !== 'cancelled' && (
              <button type="button" onClick={onCancel} disabled={busy} style={{ minHeight: 38, padding: '0 14px', borderRadius: 9, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--ink-bad)', fontWeight: 600, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }}>
                {T('Huỷ bài', 'Cancel post')}
              </button>
            )}
            <button type="button" onClick={onClose} style={{ marginLeft: 'auto', minHeight: 38, padding: '0 14px', borderRadius: 9, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--c94a3b8)', fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }}>
              {T('Đóng', 'Close')} <span style={{ fontSize: 10, opacity: .7 }}>Esc</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
