'use client';

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { instantToWall } from '../lib/datetime';
import { WD_VI, WD_EN, MONTH_VI, MONTH_EN, mondayIndex, addDays } from './plan-grid';
import {
  AIR, TAG_COLORS, pillarOf, formatOf, emptyEntry, entryHasContent, entryReady, monthWeeks, monthTitle, sheetProgress, tagsOr, tagViews,
  type PlanEntry, type PlanPatch, type Air, type SheetDay, type PlanTag, type PlanTags, type TagView, offRoute, routeTopicOf, topicBookings } from './plan-sheet';
import { ind } from '../lib/ui-industry';
import { PlanDayWork, type DayWorkApi } from './PlanDayWork';
import { RouteNote, type RouteNoteView } from './RouteNote';

/**
 * THE PLAN SHEET — a month of posts, one card per day, one editor at a time.
 *
 * WHAT WAS WRONG WITH VERSION ONE
 *
 * It copied the agency's Google Sheet literally: six input rows under each
 * of seven days, five weeks deep — two hundred and ten form fields on one
 * screen, every one bordered and captioned, empty or not. A spreadsheet
 * gets away with this because an empty cell is silent; a bordered input with
 * a placeholder is not. The eye had no way to tell a planned day from a
 * blank one, the caption boxes made each week six hundred pixels tall, and
 * the shop — who reads this to see what its month looks like — was shown a
 * form.
 *
 * WHAT THIS IS INSTEAD
 *
 * Reading and writing are separated. The grid READS: a card per day showing
 * only what has been decided — the pillar as a coloured edge, the topic, the
 * networks, the format, and what happened to it (drafted / scheduled /
 * posted). An empty day is a quiet dashed cell with a plus. Writing happens
 * in a panel that slides in from the right for ONE day, wide enough to write
 * a caption in, with arrows to the day before and after so a week can be
 * planned without touching the grid. The shop sees the same grid with no
 * inputs at all and opens a card to read it.
 *
 * Dates are the salon's calendar days; times on status chips are salon time.
 */

export interface SheetPost { id: string; /** rt702: the channels the post really goes to */ channels?: string[]; status: string; /** rt631 */ bookings?: number | null; scheduledAt: string; stage?: string | null; approvedAt?: string | null; held?: unknown }

export { stepOf, type DayStep } from '../lib/plan-step';
import { stepOf, type DayStep } from '../lib/plan-step';
import { PlanDayBar, PlanDayLean } from './PlanDayLean';
import { ChannelChips } from './PostStudio';

/** What /content/ideas/for-day answers. */
export interface DayIdeas {
  day: string;
  ideas: { id: string; rank: number; formatName: string | null; title: string; hook: string | null; shotList: string | null; caption: string | null; hashtags: string | null; reason: string | null; trend: { title: string; thumbUrl: string | null; url: string | null } | null }[];
  basis: { trade: string | null; city: string | null; thin: boolean };
  left: number | null;
  skipped?: string;
}

const STATUS: Record<string, { bg: string; ink: string; icon: string; vi: string; en: string }> = {
  posted: { bg: 'rgba(34,197,94,.14)', ink: 'var(--ink-good)', icon: '✅', vi: 'Đã đăng', en: 'Posted' },
  failed: { bg: 'rgba(239,68,68,.14)', ink: 'var(--ink-bad)', icon: '⚠️', vi: 'Lỗi đăng', en: 'Failed' },
  publishing: { bg: 'rgba(56,189,248,.14)', ink: 'var(--ink-sky)', icon: '⏫', vi: 'Đang đăng', en: 'Publishing' },
  scheduled: { bg: 'rgba(99,102,241,.14)', ink: 'var(--ink-link)', icon: '🗓️', vi: 'Đã lên lịch', en: 'Scheduled' },
  draft: { bg: 'rgba(148,163,184,.14)', ink: 'var(--c94a3b8)', icon: '📝', vi: 'Bài nháp', en: 'Draft post' },
};
const FORMAT_ICON: Record<string, string> = { poster: '🖼', album: '🎞', video: '▶', story: '📱' };
/** A salon's own format has no icon of its own; a dot keeps the chip's rhythm. */
const iconOf = (id: string) => FORMAT_ICON[id] ?? '◆';

/**
 * rt510: a cell's title reads like a title, not a shout. Leading emoji and
 * symbols go (the cell already has its colour); a title typed in capitals is
 * shown in sentence case. The words saved on the plan are not changed.
 */
export function cellTitle(t: string): string {
  let s = t.replace(/^[^\p{L}\p{N}]+/u, '').trim();
  const letters = s.replace(/[^\p{L}]/gu, '');
  const upper = letters.replace(/[^\p{Lu}]/gu, '').length;
  if (letters.length >= 6 && upper / letters.length > 0.8) s = s.charAt(0) + s.slice(1).toLowerCase();
  return s || t;
}

export function PlanSheet({
  month, months, onMonth, today, tz, entries, posts, vi, canEdit, isMobile, onSave, onClear, onSchedule, onOpenPost, onStage, connected, postsKnown, focusDay, tags, onSaveTags, onMoveDay, onIdeas, work, route,
}: {
  /** The calendar month the sheet shows, "YYYY-MM" — the shop's month, next to the month brief. */
  month: string;
  /** Months a person may switch to (this one and the next); with `onMonth`, drawn as chips. */
  months?: string[];
  onMonth?: (month: string) => void;
  today: string;
  tz: string;
  entries: Record<string, PlanEntry>;
  posts: SheetPost[];
  vi: boolean;
  canEdit: boolean;
  isMobile: boolean;
  onSave: (day: string, patch: PlanPatch) => Promise<void>;
  onClear: (day: string) => Promise<void>;
  onSchedule: (entry: PlanEntry) => void;
  onOpenPost: (id: string) => void;
  /** rt529: move a post to the next step ("ready" = Hoàn tất); answers what still blocks it */
  onStage?: (id: string, stage: 'writing' | 'design' | 'ready') => Promise<{ blockers: string[] }>;
  connected: Record<Air, boolean>;
  /**
   * False on the shop's screen, which gets no post list: a slot with a post
   * id then reads "scheduled" rather than "post deleted", and the panel
   * shows no post card. Default true — the team's screen knows its posts.
   */
  postsKnown?: boolean;
  /** A day the page wants opened in the panel — an idea just landed on it. Changes open it; null does nothing. */
  focusDay?: string | null;
  /** This salon's pillar and format chips; missing → the built-in set. */
  tags?: PlanTags | null;
  /** With canEdit, the team may reword, recolour, hide and add chips. Resolves with what the server kept. */
  onSaveTags?: (tags: PlanTags) => Promise<void>;
  /** With canEdit: move a day's slot to another day (an occupied day trades places). Drag on desktop, "Dời sang" in the panel everywhere. */
  onMoveDay?: (from: string, to: string) => Promise<void>;
  /**
   * With canEdit: three ideas for a day, made when the person asks (never on
   * a timer). `again` spends a fresh model call. Resolves with the ideas and
   * what they were based on, so the panel can say "chưa khai báo khu vực".
   */
  onIdeas?: (day: string, again: boolean) => Promise<DayIdeas>;
  /** rt504: with canEdit, the day panel's "Làm bài" block — draft, caption, pictures, send. */
  work?: DayWorkApi & { onChanged: () => void };
  /** rt505: the month's route in Vietnamese — market, post language, season, holidays, the fifteen subjects. */
  route?: RouteNoteView | null;
}) {
  const T = (a: string, b: string) => ind(vi ? a : b);
  const tagSet = useMemo(() => tagsOr(tags), [tags]);
  const pillars = useMemo(() => tagViews(tagSet.pillars), [tagSet]);
  const formats = useMemo(() => tagViews(tagSet.formats), [tagSet]);
  /** Which list is open in the chip editor. */
  const [editing, setEditing] = useState<'pillars' | 'formats' | null>(null);
  const canEditTags = canEdit && Boolean(onSaveTags);
  const weeks = useMemo(() => monthWeeks(month, today), [month, today]);
  const postById = useMemo(() => new Map(posts.map((p) => [p.id, p])), [posts]);
  const progress = sheetProgress(weeks, entries);
  const posted = Object.values(entries).filter((e) => e.postId && postById.get(e.postId)?.status === 'posted').length;
  // rt624: posts that sit in the month without being one of the route's topics
  const strays = weeks.flat().filter((d) => d.key.startsWith(month) && offRoute(entries[d.key])).length;
  const knowsPosts = postsKnown !== false;

  /** The day open in the panel. */
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => { if (focusDay) setOpen(focusDay); }, [focusDay]);
  const dayOf = (key: string): SheetDay | null => { for (const w of weeks) for (const d of w) if (d.key === key) return d; return null; };
  const label = (key: string) => {
    const [, m, d] = key.split('-').map(Number);
    return { wd: (vi ? WD_VI : WD_EN)[mondayIndex(key)], d, m: (vi ? MONTH_VI : MONTH_EN)[m - 1] };
  };
  const postOf = (e: PlanEntry | undefined) => (e?.postId ? postById.get(e.postId) ?? null : null);

  // ---- moving a slot ----------------------------------------------------------
  // A slot whose post is already scheduled (or out) stays put: the post has
  // its own date, and a plan that says the 14th while the post goes out on
  // the 12th is worse than a plan that will not move. A draft post may move.
  const canMove = canEdit && Boolean(onMoveDay);
  const pinned = (e: PlanEntry | undefined) => { const p = postOf(e); return Boolean(p && p.status !== 'draft') || Boolean(e?.postId && !knowsPosts); };
  const [dragFrom, setDragFrom] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const [moveErr, setMoveErr] = useState('');
  const moveDay = async (from: string, to: string) => {
    if (!onMoveDay || from === to || pinned(entries[from]) || pinned(entries[to])) return;
    setMoving(true); setMoveErr('');
    try { await onMoveDay(from, to); if (open === from) setOpen(to); }
    catch { setMoveErr(T('Chưa dời được — thử lại.', 'Could not move — try again.')); }
    finally { setMoving(false); }
  };
  const moveTargets = useMemo(() => weeks.flat().filter((d) => d.inWindow).map((d) => d.key), [weeks]);

  // How wide one day is. The shop reads the plan in a 1000px column and
  // the team in a full-width tab; the same seven cells are 130px in one and
  // 180px in the other. Under ~128px a card goes COMPACT: the pillar chip
  // and the caption preview go (the coloured edge and the panel still carry
  // them), the format is its icon, and the day number never wraps — "16"
  // broke into two lines in the shop's column before this.
  const gridRef = useRef<HTMLDivElement>(null);
  const [cellW, setCellW] = useState(160);
  useEffect(() => {
    const el = gridRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 0;
      if (w) setCellW((w - 6 * 6) / 7);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [isMobile]);
  const compact = !isMobile && cellW < 128;
  const gap = compact ? 6 : 8;

  // ---- the card -------------------------------------------------------------

  const card = (d: SheetDay) => {
    const e = entries[d.key];
    const has = entryHasContent(e);
    const p = pillarOf(e?.pillar ?? '', pillars);
    const post = postOf(e);
    const L = label(d.key);
    const selected = open === d.key;
    const clickable = canEdit ? (d.inWindow || has) : has;
    const st = post ? stepOf(post) : null;
    const hm = post ? instantToWall(post.scheduledAt, tz).slice(11, 16) : '';
    const draggable = canMove && !isMobile && has && !pinned(e) && !moving;
    const dropOk = Boolean(dragFrom && dragFrom !== d.key && !pinned(e));
    const over = dragOver === d.key && dropOk;

    return (
      <div
        key={d.key}
        draggable={draggable}
        onDragStart={draggable ? (ev) => { ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', d.key); setDragFrom(d.key); } : undefined}
        onDragEnd={() => { setDragFrom(null); setDragOver(null); }}
        onDragOver={dragFrom ? (ev) => { if (!dropOk) return; ev.preventDefault(); ev.dataTransfer.dropEffect = 'move'; if (dragOver !== d.key) setDragOver(d.key); } : undefined}
        onDragLeave={dragFrom ? () => setDragOver((k) => (k === d.key ? null : k)) : undefined}
        onDrop={dragFrom ? (ev) => { ev.preventDefault(); const from = dragFrom; setDragFrom(null); setDragOver(null); if (from && dropOk) void moveDay(from, d.key); } : undefined}
        title={draggable ? T('Kéo sang ngày khác để dời', 'Drag to another day to move it') : undefined}
        role={clickable ? 'button' : undefined}
        tabIndex={clickable ? 0 : -1}
        onClick={() => clickable && setOpen(d.key)}
        onKeyDown={(ev) => { if (clickable && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); setOpen(d.key); } }}
        style={{
          position: 'relative', minHeight: isMobile ? 0 : compact ? 108 : 132, borderRadius: compact ? 10 : 12, padding: compact ? '7px 7px 7px 10px' : '9px 10px 9px 12px',
          background: has ? 'var(--c0f172a)' : 'transparent',
          border: `1px ${has || over ? 'solid' : 'dashed'} ${over || selected ? '#6366f1' : d.today && !has ? 'rgba(99,102,241,.6)' : 'var(--c334155)'}`,
          boxShadow: over ? '0 0 0 3px rgba(99,102,241,.45)' : selected ? '0 0 0 2px rgba(99,102,241,.35)' : 'none',
          ...(over ? { background: 'rgba(99,102,241,.12)' } : {}),
          opacity: dragFrom === d.key ? .35 : d.past && !has ? .4 : d.past ? .75 : 1,
          cursor: draggable ? 'grab' : clickable ? 'pointer' : 'default',
          display: 'flex', flexDirection: 'column', gap: compact ? 4 : 6, minWidth: 0, outline: 'none',
          transition: 'border-color .12s, box-shadow .12s',
        }}
      >
        {/* the pillar, as a coloured edge — the one signal the sheet's colours carried */}
        {p && <span style={{ position: 'absolute', left: 0, top: 10, bottom: 10, width: 4, borderRadius: 4, background: p.bg }} />}

        <div style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0, whiteSpace: 'nowrap' }}>
          {isMobile && <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: .5, textTransform: 'uppercase', color: d.today ? 'var(--ink-link)' : 'var(--c64748b)', flexShrink: 0 }}>{L.wd}</span>}
          {/* today: the number in a filled ring, which needs no word and cannot wrap */}
          <span style={{
            flexShrink: 0, fontSize: compact ? 14 : 16, fontWeight: 700, fontVariantNumeric: 'tabular-nums', lineHeight: 1,
            color: d.today ? '#ffffff' : has ? 'var(--cf1f5f9)' : 'var(--c94a3b8)',
            ...(d.today ? { background: '#6366f1', borderRadius: 999, minWidth: compact ? 24 : 26, height: compact ? 24 : 26, display: 'inline-grid', placeItems: 'center', padding: '0 5px', marginLeft: -3 } : {}),
          }} title={d.today ? T('Hôm nay', 'Today') : undefined}>{L.d}</span>
          {d.today && !compact && <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--ink-link)', textTransform: 'uppercase', letterSpacing: .4, flexShrink: 0 }}>{T('hôm nay', 'today')}</span>}
          {/* rt510: the pillar is the coloured edge and a dot — the words live in the legend and the panel */}
          {p && <span title={vi ? p.vi : p.en} style={{ marginLeft: 'auto', width: 8, height: 8, borderRadius: 4, background: p.bg, flexShrink: 0 }} />}
        </div>

        {has ? (
          <>
            {/* rt624: the fixed topic of the route above the title; a post nobody planned says it is off the route */}
            {routeTopicOf(e)
              ? <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: .3, textTransform: 'uppercase', color: 'var(--c94a3b8)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={routeTopicOf(e)}>{routeTopicOf(e)}</div>
              : offRoute(e)
                ? <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: .3, textTransform: 'uppercase', color: 'var(--ink-warn)', whiteSpace: 'nowrap' }} title={T('Bài này do "Tự động đăng bài" tự lên lịch, không thuộc 15 chủ đề của lộ trình', 'Scheduled by the autopilot itself, not one of the route\'s topics')}>{T('Ngoài lộ trình', 'Off the route')}</div>
                : null}
            <div style={{ fontSize: compact ? 12 : 14, fontWeight: offRoute(e) ? 500 : 600, color: offRoute(e) ? 'var(--c94a3b8)' : 'var(--cf1f5f9)', lineHeight: 1.35, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: offRoute(e) ? 2 : 3, WebkitBoxOrient: 'vertical', overflowWrap: 'anywhere' }}>
              {e.topic ? cellTitle(e.topic) : <span style={{ color: 'var(--c94a3b8)', fontWeight: 500 }}>{T('(chưa có chủ đề)', '(no topic yet)')}</span>}
            </div>
            {/* rt702: which channels this day is for — the post's own once there is a post (solid), else the plan's intent (dashed) */}
            {(() => { const real = post?.channels?.length ? post.channels : null; const list = (real ?? e.air ?? []) as Parameters<typeof ChannelChips>[0]['channels']; return list.length ? <div style={{ marginTop: 'auto', display: 'flex' }}><ChannelChips channels={list} planned={!real} /></div> : null; })()}
            <div style={{ marginTop: (post?.channels?.length || e.air?.length) ? 2 : 'auto', display: 'flex', alignItems: 'center', gap: compact ? 4 : 5, flexWrap: 'wrap', minWidth: 0 }}>
              {e.format && <span title={formatOf(e.format, formats)?.[vi ? 'vi' : 'en']} style={{ fontSize: 11, color: 'var(--c94a3b8)', fontWeight: 600, whiteSpace: 'nowrap' }}>{iconOf(e.format)}{compact ? '' : ` ${formatOf(e.format, formats)?.[vi ? 'vi' : 'en'] ?? ''}`}</span>}
              {st ? (
                <span style={{ marginLeft: 'auto', fontSize: compact ? 10 : 11, fontWeight: 700, padding: compact ? '1px 6px' : '2px 7px', borderRadius: 999, background: st.bg, color: st.ink, whiteSpace: 'nowrap' }}>{st.icon} {st.key === 'scheduled' || st.key === 'posted' ? hm : (vi ? st.vi : st.en)}</span>
              ) : e.postId && postsKnown === false ? (
                <span style={{ marginLeft: 'auto', fontSize: compact ? 10 : 11, fontWeight: 700, padding: compact ? '1px 6px' : '2px 7px', borderRadius: 999, background: STATUS.scheduled.bg, color: STATUS.scheduled.ink, whiteSpace: 'nowrap' }}>🗓️ {compact ? T('lên lịch', 'set') : T('đã lên lịch', 'scheduled')}</span>
              ) : e.postId ? (
                <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--c64748b)' }}>{T('bài đã xoá', 'post deleted')}</span>
              ) : entryReady(e) ? (
                <span style={{ marginLeft: 'auto', fontSize: compact ? 10 : 11, fontWeight: 600, color: 'var(--ink-warn)', whiteSpace: 'nowrap' }}>💡 {compact ? T('chờ xác nhận', 'to confirm') : T('Ý tưởng · chờ xác nhận', 'Idea · to confirm')}</span>
              ) : (
                <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--c64748b)', whiteSpace: 'nowrap' }}>💡 {T('Ý tưởng', 'Idea')}</span>
              )}
            </div>
            {/* the salon's own answer for this day's idea, from its plan link */}
            {e.client && (
              <div
                title={e.client.state === 'change' ? e.client.note : undefined}
                style={{
                  fontSize: 11, fontWeight: 700, lineHeight: 1.3, borderRadius: 6, padding: '2px 6px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                  ...(e.client.state === 'approved'
                    ? { color: 'var(--ink-good)', background: 'rgba(34,197,94,.12)' }
                    : { color: 'var(--ink-warn)', background: 'rgba(249,115,22,.14)' }),
                }}
              >
                {e.client.state === 'approved'
                  ? `✓ ${T('Khách duyệt', 'Client approved')} · ${e.client.by}`
                  : `✎ ${T('Khách góp ý', 'Client asked')}: ${e.client.note}`}
              </div>
            )}
          </>
        ) : (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: isMobile ? 20 : compact ? 40 : 56 }}>
            {/* an empty future day: a plus for the team, nothing at all for the shop — a blank square reads as "free", a word reads as a gap */}
            {canEdit && d.inWindow && !d.past && (
              <span style={{ width: 26, height: 26, borderRadius: 13, border: '1px dashed var(--c334155)', display: 'grid', placeItems: 'center', color: 'var(--c64748b)', fontSize: 16, lineHeight: 1 }}>+</span>
            )}
          </div>
        )}
      </div>
    );
  };

  // ---- header + bands ----------------------------------------------------------

  const pct = progress.days ? Math.round((progress.filled / progress.days) * 100) : 0;
  const WD = vi ? WD_VI : WD_EN;

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', marginBottom: 10 }}>
        <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--cf1f5f9)', letterSpacing: -.2 }}>🗓️ {T('Plan', 'Plan')} {monthTitle(month, vi)}</div>
        {months && onMonth && months.length > 1 && (
          <div style={{ display: 'flex', gap: 4 }}>
            {months.map((m) => (
              <button key={m} type="button" onClick={() => onMonth(m)} style={{ padding: '4px 10px', borderRadius: 999, fontSize: 12, fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer', border: `1px solid ${m === month ? '#6366f1' : 'var(--c334155)'}`, background: m === month ? 'rgba(99,102,241,.16)' : 'transparent', color: m === month ? 'var(--ink-link)' : 'var(--c94a3b8)' }}>
                {/* the year only when it differs from the month on screen: in
                    December the chips read "Tháng 11 · Tháng 12 · Tháng 1 2027",
                    so next January is never mistaken for last January */}
                {m.slice(0, 4) === month.slice(0, 4) ? monthTitle(m, vi).split(' · ')[0] : monthTitle(m, vi).replace(' · ', ' ')}
              </button>
            ))}
          </div>
        )}
        {/* one bar says how far the month is planned; three numbers say what happened to it */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <div style={{ width: isMobile ? 90 : 140, height: 6, borderRadius: 3, background: 'var(--c1e293b)', overflow: 'hidden' }}>
            <div style={{ width: `${pct}%`, height: '100%', background: '#6366f1', borderRadius: 3 }} />
          </div>
          <span style={{ fontSize: 12, color: 'var(--c94a3b8)', whiteSpace: 'nowrap' }}>
            <b style={{ color: 'var(--cf1f5f9)' }}>{progress.filled}/{progress.days}</b> {T('ngày có bài', 'days planned')} · <b style={{ color: 'var(--ink-link)' }}>{progress.scheduled}</b> {T('đã lên lịch', 'scheduled')}{knowsPosts ? <> · <b style={{ color: 'var(--ink-good)' }}>{posted}</b> {T('đã đăng', 'posted')}</> : null}{strays > 0 ? <> · <b style={{ color: 'var(--ink-warn)' }}>{strays}</b> <span style={{ color: 'var(--ink-warn)' }}>{T('ngoài lộ trình', 'off the route')}</span></> : null}
          </span>
        </div>
        {!isMobile && (
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            {pillars.filter((p) => !p.hidden || Object.values(entries).some((e) => e.pillar === p.id)).map((p) => (
              <span key={p.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, color: 'var(--c94a3b8)' }}>
                <span style={{ width: 8, height: 8, borderRadius: 2, background: p.bg, display: 'inline-block' }} />{vi ? p.vi : p.en}
              </span>
            ))}
          </div>
        )}
      </div>
      {canEdit && (
        <div style={{ fontSize: 12, color: 'var(--c64748b)', marginBottom: 10 }}>
          {T('Bấm vào ngày để soạn · kéo thả để dời ngày · tự lưu · xong thì "Lên lịch đăng"', 'Tap a day to write · drag to move it · saves itself · then "Schedule"')}
          {moving && <span style={{ marginLeft: 8, color: 'var(--ink-link)' }}>{T('Đang dời…', 'Moving…')}</span>}
          {moveErr && <span style={{ marginLeft: 8, color: 'var(--ink-bad)' }}>{moveErr}</span>}
        </div>
      )}
      {!canEdit && (
        <div style={{ fontSize: 12, color: 'var(--c64748b)', marginBottom: 10 }}>
          {T('Bấm vào ngày để đọc nội dung dự kiến · ngày có 🗓️ là bài đã lên lịch, tiệm sẽ được hỏi duyệt trước khi đăng', 'Tap a day to read what is planned · 🗓️ means the post is scheduled; you will be asked to approve it before it goes out')}
        </div>
      )}

      {isMobile ? (
        /* a phone reads the month as a list: the days that carry something,
           plus (for the team) the empty days still ahead, so there is
           somewhere to tap */
        <div style={{ display: 'grid', gap: 6 }}>
          {weeks.flat().filter((d) => d.inWindow && (entryHasContent(entries[d.key]) || d.today || (canEdit && !d.past))).map(card)}
        </div>
      ) : (
        /* a real month calendar: one weekday header, then the rows */
        <div ref={gridRef} style={{ borderRadius: 14, border: '1px solid var(--c334155)', background: 'var(--c111827)', padding: compact ? 8 : 10 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap, marginBottom: 6 }}>
            {WD.map((w, i) => (
              <div key={w} style={{ textAlign: 'center', fontSize: 11, fontWeight: 700, letterSpacing: .6, textTransform: 'uppercase', color: i >= 5 ? 'var(--ink-warn)' : 'var(--c64748b)' }}>{w}</div>
            ))}
          </div>
          <div style={{ display: 'grid', gap }}>
            {weeks.map((row, wi) => (
              <div key={wi} style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap }}>
                {row.map((d) => (d.inWindow ? card(d) : <div key={d.key} aria-hidden style={{ minHeight: 0 }} />))}
              </div>
            ))}
          </div>
        </div>
      )}

      {route && <RouteNote route={route} isMobile={isMobile} month={month} entries={entries} />}

      {/* rt634: which of the route's topics brought bookings this month — the team's eyes only */}
      {canEdit && (() => {
        const rows = topicBookings(entries, posts); if (!rows.length) return null;
        const total = rows.reduce((n, r) => n + r.bookings, 0);
        return (
          <div style={{ marginTop: 12, borderRadius: 12, border: '1px solid var(--c334155)', padding: '12px 14px', display: 'grid', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
              <b style={{ fontSize: 14, color: 'var(--cf1f5f9)' }}>{T('Đặt lịch theo chủ đề', 'Bookings by topic')}</b>
              <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{T(`${total} lượt qua link dưới bài đăng. Con số tối thiểu: khách xem bài rồi gọi điện hay nhắn tin không tính vào đây.`, `${total} through the link under the posts. A minimum: calls and messages are not counted.`)}</span>
            </div>
            <div style={{ display: 'grid', gap: 4 }}>
              {rows.map((r) => (
                <div key={r.topic} style={{ display: 'flex', gap: 10, alignItems: 'baseline', fontSize: 13 }}>
                  <span style={{ flex: 1, minWidth: 0, color: 'var(--ccbd5e1)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={r.topic}>{r.topic}</span>
                  <span style={{ color: 'var(--c94a3b8)', whiteSpace: 'nowrap' }}>{T(`${r.posts} bài`, `${r.posts} posts`)}</span>
                  <b style={{ minWidth: 64, textAlign: 'right', whiteSpace: 'nowrap', color: r.bookings > 0 ? 'var(--ink-good)' : 'var(--c94a3b8)' }}>{T(`${r.bookings} lượt`, `${r.bookings}`)}</b>
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      {open && dayOf(open) && (
        <DayPanel
          key={open}
          day={dayOf(open)!}
          entry={entries[open] ?? emptyEntry(open)}
          post={postOf(entries[open])}
          tz={tz}
          vi={vi}
          canEdit={canEdit}
          isMobile={isMobile}
          connected={connected}
          pillars={pillars}
          formats={formats}
          onEditTags={canEditTags ? setEditing : undefined}
          moveTargets={canMove && !pinned(entries[open]) && entryHasContent(entries[open]) ? moveTargets.filter((k) => k !== open && !pinned(entries[k])) : undefined}
          filledDays={entries}
          onMoveTo={(to) => moveDay(open, to)}
          onIdeas={canEdit ? onIdeas : undefined}
          work={canEdit ? work : undefined}
          note={route ? (() => { const r = route.rows.find((x) => x.day === open); return r ? `${r.subject} · ${r.goal} · bài đăng bằng ${route.langVi}` : `Bài đăng bằng ${route.langVi} cho khách ở ${route.regionVi}`; })() : null}
          onSave={onSave}
          onClear={async (d) => { await onClear(d); setOpen(null); }}
          onSchedule={onSchedule}
          onOpenPost={onOpenPost}
          onStage={onStage}
          onClose={() => setOpen(null)}
          onMove={(n) => { const k = addDays(open, n); if (dayOf(k)?.inWindow || entryHasContent(entries[k])) setOpen(k); }}
        />
      )}
      {editing && onSaveTags && (
        <TagEditor
          kind={editing}
          list={tagSet[editing]}
          vi={vi}
          isMobile={isMobile}
          onClose={() => setEditing(null)}
          onSave={async (list) => { await onSaveTags({ ...tagSet, [editing]: list }); setEditing(null); }}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// The panel: one day, every field, wide enough to write in
// ---------------------------------------------------------------------------

const field: CSSProperties = {
  width: '100%', boxSizing: 'border-box', minHeight: 38, padding: '9px 11px', borderRadius: 9, fontSize: 14, fontFamily: 'inherit',
  border: '1px solid var(--c334155)', background: 'var(--c0f172a)', color: 'var(--cf1f5f9)', outline: 'none', lineHeight: 1.5,
};
/** rt687: a row of the lean drawer — a rarely-used thing, opened only when pressed */
const foldRow: CSSProperties = { width: '100%', minHeight: 44, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '0 4px', border: 0, borderTop: '1px solid var(--line)', background: 'transparent', color: 'var(--cf1f5f9)', fontSize: 14, fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer', textAlign: 'left', listStyle: 'none' };
function Fold({ on, title, children }: { on: boolean; title: string; children: ReactNode }) {
  if (!on) return <>{children}</>;
  return (
    <details>
      <summary style={foldRow}>{title}<span aria-hidden="true">›</span></summary>
      <div style={{ display: 'grid', gap: 14, padding: '8px 0 12px' }}>{children}</div>
    </details>
  );
}
const labelStyle: CSSProperties = { fontSize: 11, fontWeight: 700, letterSpacing: .5, textTransform: 'uppercase', color: 'var(--c94a3b8)', marginBottom: 6 };
const editLink: CSSProperties = { marginLeft: 'auto', background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontFamily: 'inherit', fontSize: 11, fontWeight: 600, textTransform: 'none', letterSpacing: 0, color: 'var(--ink-link)' };

function DayPanel({
  day, entry, post, tz, vi, canEdit, isMobile, connected, pillars, formats, onEditTags, moveTargets, filledDays, onMoveTo, onIdeas, work, note, onSave, onClear, onSchedule, onOpenPost, onStage, onClose, onMove,
}: {
  day: SheetDay; entry: PlanEntry; post: SheetPost | null; tz: string; vi: boolean; canEdit: boolean; isMobile: boolean;
  connected: Record<Air, boolean>;
  pillars: TagView[];
  formats: TagView[];
  /** Present when this person may edit the chip lists. */
  onEditTags?: (kind: 'pillars' | 'formats') => void;
  /** Days this slot may move to; absent when it may not move. */
  moveTargets?: string[];
  filledDays: Record<string, PlanEntry>;
  onMoveTo: (to: string) => Promise<void>;
  onIdeas?: (day: string, again: boolean) => Promise<DayIdeas>;
  work?: DayWorkApi & { onChanged: () => void };
  /** rt505: one Vietnamese line — the day's subject, its goal, the post language. */
  note?: string | null;
  onSave: (day: string, patch: PlanPatch) => Promise<void>;
  onClear: (day: string) => Promise<void>;
  onSchedule: (entry: PlanEntry) => void;
  onOpenPost: (id: string) => void;
  /** rt529: move a post to the next step ("ready" = Hoàn tất); answers what still blocks it */
  onStage?: (id: string, stage: 'writing' | 'design' | 'ready') => Promise<{ blockers: string[] }>;
  onClose: () => void;
  onMove: (n: number) => void;
}) {
  const T = (a: string, b: string) => ind(vi ? a : b);
  const [local, setLocal] = useState<PlanEntry>(entry);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  // Ideas for this day, fetched only when asked. Stuck for the day: a
  // second press reads the cached rows, "gợi ý lại" is the only fresh call.
  // rt718: does this day's post have a picture (assumed so until the post is read)
  const [hasPicture, setHasPicture] = useState(true);
  useEffect(() => { setHasPicture(true); }, [day.key, post?.id]);
  const [ideas, setIdeas] = useState<DayIdeas | null>(null);
  const [ideasBusy, setIdeasBusy] = useState(false);
  const [ideasErr, setIdeasErr] = useState('');
  const askIdeas = async (again: boolean) => {
    if (!onIdeas || ideasBusy) return;
    setIdeasBusy(true); setIdeasErr('');
    try { setIdeas(await onIdeas(day.key, again)); }
    catch (e) { setIdeasErr(e instanceof Error ? e.message : T('Chưa lấy được gợi ý', 'Could not get ideas')); }
    finally { setIdeasBusy(false); }
  };
  const applyIdea = (i: DayIdeas['ideas'][number]) => {
    const cur = localRef.current;
    if ((cur.topic.trim() || cur.detail.trim()) && !window.confirm(T('Thay chủ đề và nội dung đang có bằng ý này?', 'Replace the current topic and detail with this idea?'))) return;
    const detail = [i.caption?.trim(), i.hashtags?.trim()].filter(Boolean).join('\n\n');
    const fmt = /video|reel|clip/i.test(i.formatName ?? '') ? 'video' : /story/i.test(i.formatName ?? '') ? 'story' : /album|carousel|ảnh/i.test(i.formatName ?? '') ? 'album' : cur.format;
    change({ topic: i.title.slice(0, 200), detail, format: fmt || cur.format });
  };
  // What is typed lives here; the server copy arrives as `entry`. A reply
  // for THIS day must not land on a field being typed in.
  const typingRef = useRef(false);
  useEffect(() => { if (!typingRef.current) setLocal(entry); }, [entry]);
  const localRef = useRef(local); localRef.current = local;
  const entryRef = useRef(entry); entryRef.current = entry;

  const commit = async (patch: PlanPatch) => {
    if (!canEdit) return;
    const base = entryRef.current;
    const changed = (Object.keys(patch) as (keyof PlanPatch)[]).some((k) => JSON.stringify(patch[k]) !== JSON.stringify(base[k]));
    if (!changed) return;
    setState('saving');
    try { await onSave(day.key, patch); setState('saved'); setTimeout(() => setState((s) => (s === 'saved' ? 'idle' : s)), 1500); }
    catch { setState('error'); }
  };
  const set = (patch: PlanPatch) => setLocal((c) => ({ ...c, ...patch }));
  const change = (patch: PlanPatch) => { set(patch); void commit(patch); };
  /** Text fields save when left; leaving the panel or the day saves them too. */
  const flush = () => {
    const l = localRef.current;
    void commit({ topic: l.topic, detail: l.detail, mediaUrl: l.mediaUrl });
  };

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') { flush(); onClose(); }
      const tag = (ev.target as HTMLElement | null)?.tagName;
      if ((ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') && tag !== 'INPUT' && tag !== 'TEXTAREA') { flush(); onMove(ev.key === 'ArrowLeft' ? -1 : 1); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day.key]);

  const L = (() => { const [, m, d] = day.key.split('-').map(Number); return { wd: (vi ? WD_VI : WD_EN)[mondayIndex(day.key)], d, m: (vi ? MONTH_VI : MONTH_EN)[m - 1] }; })();
  const st = post ? stepOf(post) : null;
  // rt687: the Lumio team gets the lean day — one status, the post, one main button, the rest folded
  const lean = canEdit && Boolean(work?.openMachine);
  const ready = entryReady(local);
  const missing = [!local.topic && !local.detail ? T('chủ đề hoặc nội dung', 'a topic or detail') : '', !local.air.length ? T('ít nhất một kênh', 'at least one network') : ''].filter(Boolean);

  const chip = (on: boolean, bg: string, ink: string, label: string, onClick?: () => void, extra: CSSProperties = {}) => (
    <button
      key={label}
      type="button"
      disabled={!canEdit || !onClick}
      onClick={onClick}
      style={{
        padding: '6px 11px', borderRadius: 999, fontSize: 12, fontWeight: 600, fontFamily: 'inherit', cursor: canEdit && onClick ? 'pointer' : 'default', lineHeight: 1.3,
        border: `1px solid ${on ? bg : 'var(--c334155)'}`, background: on ? bg : 'transparent', color: on ? ink : 'var(--c94a3b8)', ...extra,
      }}
    >{label}</button>
  );

  const panel: CSSProperties = isMobile
    ? { position: 'fixed', left: 0, right: 0, bottom: 0, top: 'max(48px, 8vh)', zIndex: 75, borderRadius: '16px 16px 0 0' }
    : { position: 'fixed', top: 0, right: 0, bottom: 0, width: 'min(460px, 92vw)', zIndex: 75, borderLeft: '1px solid var(--c334155)' };

  return (
    <>
      <div onClick={() => { flush(); onClose(); }} style={{ position: 'fixed', inset: 0, zIndex: 74, background: 'rgba(2,6,23,.55)', backdropFilter: 'blur(2px)' }} />
      <div style={{ ...panel, background: 'var(--c111827)', boxShadow: '-12px 0 40px rgba(0,0,0,.35)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {entry.client && (
          <div style={{
            padding: '9px 14px', fontSize: 12, lineHeight: 1.5, borderBottom: '1px solid var(--line)',
            ...(entry.client.state === 'approved' ? { background: 'rgba(34,197,94,.12)', color: 'var(--ink-good)' } : { background: 'rgba(249,115,22,.14)', color: 'var(--ink-warn)' }),
          }}>
            {entry.client.state === 'approved'
              ? <><b>✓ {T('Khách đã duyệt ý tưởng này', 'The client approved this idea')}</b> · {entry.client.by}. {canEdit && T('Sửa chủ đề / nội dung / kênh sẽ đưa ngày này về "chờ khách duyệt".', 'Changing the topic, caption or networks sends it back for approval.')}</>
              : <><b>✎ {T('Khách góp ý', 'The client asked for a change')}</b> ({entry.client.by}): {entry.client.note} {canEdit && T('— sửa xong, ngày này tự gửi lại cho khách duyệt.', '— once you edit it, the day goes back to the client.')}</>}
          </div>
        )}
        {/* header: the day, the arrows, the save state, the way out */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 14px', borderBottom: '1px solid var(--line)', background: 'var(--c0f172a)' }}>
          <button type="button" onClick={() => { flush(); onMove(-1); }} title={T('Ngày trước (←)', 'Previous day (←)')} style={{ width: 32, height: 32, borderRadius: 8, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--c94a3b8)', cursor: 'pointer', fontFamily: 'inherit', fontSize: 14 }}>‹</button>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: day.today ? 'var(--ink-link)' : 'var(--cf1f5f9)' }}>
              {L.wd} {L.d} {L.m}{day.today ? ` · ${T('hôm nay', 'today')}` : day.past ? ` · ${T('đã qua', 'past')}` : ''}
            </div>
            <div style={{ fontSize: 11, color: state === 'error' ? 'var(--ink-bad)' : state === 'saved' ? 'var(--ink-good)' : 'var(--c64748b)' }}>
              {!canEdit ? T('Kế hoạch của tiệm — chỉ xem', 'Your plan — read only') : state === 'saving' ? T('Đang lưu…', 'Saving…') : state === 'saved' ? T('✓ Đã lưu', '✓ Saved') : state === 'error' ? T('Chưa lưu được — thử lại', 'Not saved — try again') : T('Tự lưu khi rời ô', 'Saves as you leave a field')}
            </div>
          </div>
          <button type="button" onClick={() => { flush(); onMove(1); }} title={T('Ngày sau (→)', 'Next day (→)')} style={{ width: 32, height: 32, borderRadius: 8, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--c94a3b8)', cursor: 'pointer', fontFamily: 'inherit', fontSize: 14 }}>›</button>
          <button type="button" onClick={() => { flush(); onClose(); }} title="Esc" style={{ width: 32, height: 32, borderRadius: 8, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--c64748b)', cursor: 'pointer', fontFamily: 'inherit', fontSize: 14 }}>✕</button>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: 14, display: 'grid', gap: 14, alignContent: 'start' }}>
          {note && (
            <div style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.5, padding: '8px 10px', borderRadius: 9, background: 'var(--c0f172a)' }}>
              <b style={{ color: 'var(--cf1f5f9)' }}>Ghi chú:</b> {note}
            </div>
          )}
          {/* rt687: the lean day — where it stands, the post, ONE main button; the rest is folded below */}
          {lean && work ? (
            <>
              <PlanDayLean day={day.key} past={day.past} tz={tz} vi={vi} topic={local.topic} post={post} st={st} api={work} onPicture={setHasPicture}
                onTopic={(v) => { typingRef.current = true; set({ topic: v }); }} onTopicDone={() => { typingRef.current = false; void commit({ topic: localRef.current.topic }); }} />
              {post && <button type="button" onClick={() => onOpenPost(post.id)} style={foldRow}>{T('Sửa bài bằng tay: đổi chữ, thay ảnh/video của mình', 'Edit the post by hand')}<span aria-hidden="true">›</span></button>}
            </>
          ) : (
            <>
          {/* status first: the one thing a reader wants to know */}
            {/* rt529: where the post is in its one line of steps, and the one thing that moves it on */}
            {st && post ? <DaySteps post={post} st={st} tz={tz} vi={vi} onOpenPost={onOpenPost} onStage={onStage} /> : null}

            {/* rt681: a day the plan does not have can be asked of the machine too — "Làm bài trong ngày" */}
            {work && ((entryHasContent(entry) && Boolean(entry.topic.trim() || entry.detail.trim())) || (canEdit && Boolean(work.request))) && (
              <PlanDayWork day={day.key} tz={tz} api={work} onChanged={work.onChanged} hasIdea={entryHasContent(entry) && Boolean(entry.topic.trim() || entry.detail.trim())} />
            )}
            </>
          )}

          {onIdeas && (!lean || !post) && (
            <Fold on={lean} title={T('Gợi ý 3 ý tưởng khác', 'Suggest 3 other ideas')}>
            <div style={{ borderRadius: 10, border: '1px dashed var(--c334155)', padding: '10px 12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{T('Bí ý tưởng cho ngày này?', 'Stuck for this day?')}</span>
                <button type="button" disabled={ideasBusy} onClick={() => void askIdeas(false)} style={{ minHeight: 32, padding: '0 12px', borderRadius: 8, border: '1px solid #f59e0b', background: 'rgba(245,158,11,.12)', color: 'var(--cfde68a)', fontSize: 12, fontWeight: 700, cursor: ideasBusy ? 'wait' : 'pointer', fontFamily: 'inherit' }}>
                  {ideasBusy ? T('💡 Đang nghĩ… (10–20 giây)', '💡 Thinking… (10–20 s)') : ideas ? T('💡 Xem lại gợi ý', '💡 Show ideas') : T('💡 Gợi ý 3 ý tưởng', '💡 Suggest 3 ideas')}
                </button>
                {ideas && !ideasBusy && (
                  <button type="button" onClick={() => void askIdeas(true)} title={T('Tốn một lần gọi AI — tối đa 5 lần/ngày cho tiệm này', 'Spends one AI call — at most 5 a day for this shop')} style={{ minHeight: 32, padding: '0 10px', borderRadius: 8, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--c94a3b8)', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>
                    ↻ {T('Gợi ý lại', 'Again')}{ideas.left !== null ? ` (${ideas.left})` : ''}
                  </button>
                )}
              </div>
              {ideasErr && <div style={{ marginTop: 6, fontSize: 12, color: 'var(--ink-bad)' }}>{ideasErr}</div>}
              {ideas && (
                <div style={{ marginTop: 8, display: 'grid', gap: 8 }}>
                  {(!ideas.basis.trade || !ideas.basis.city) && (
                    <div style={{ fontSize: 12, color: 'var(--ink-warn)' }}>
                      ⚠ {T(`Tiệm chưa khai báo ${[!ideas.basis.trade ? 'ngành nghề' : '', !ideas.basis.city ? 'khu vực' : ''].filter(Boolean).join(' và ')} — gợi ý sẽ chung chung. Bổ sung ở Hồ sơ tiệm rồi bấm "Gợi ý lại".`, `This shop has not declared its ${[!ideas.basis.trade ? 'trade' : '', !ideas.basis.city ? 'area' : ''].filter(Boolean).join(' and ')} — ideas will be generic. Fill the business profile, then "Again".`)}
                    </div>
                  )}
                  {ideas.ideas.length === 0 && <div style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{T('Chưa có gợi ý — thử "Gợi ý lại".', 'No ideas yet — try "Again".')}{ideas.skipped ? ` (${ideas.skipped})` : ''}</div>}
                  {ideas.ideas.map((i) => (
                    <div key={i.id} style={{ borderRadius: 9, background: 'var(--c0f172a)', border: '1px solid var(--c334155)', padding: '9px 11px', display: 'grid', gap: 4 }}>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--cf1f5f9)' }}>{i.rank}. {i.title}{i.formatName ? <span style={{ marginLeft: 6, fontSize: 11, fontWeight: 600, color: 'var(--c94a3b8)' }}>{i.formatName}</span> : null}</div>
                          {i.hook && <div style={{ fontSize: 12, color: 'var(--ccbd5e1)', marginTop: 2 }}>{i.hook}</div>}
                          {i.shotList && <div style={{ fontSize: 12, color: 'var(--c94a3b8)', marginTop: 2 }}>🎬 {i.shotList}</div>}
                          {i.reason && <div style={{ fontSize: 11, color: 'var(--c64748b)', marginTop: 2 }}>{T('Vì', 'Why')}: {i.reason}</div>}
                        </div>
                        <button type="button" onClick={() => applyIdea(i)} style={{ flex: '0 0 auto', minHeight: 30, padding: '0 10px', borderRadius: 8, border: '1px solid #6366f1', background: '#6366f1', color: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>{T('Dùng ý này', 'Use it')}</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            </Fold>
          )}

          <Fold on={lean} title={T('Sửa ý tưởng, ghi chú cho máy', 'Edit the idea and the notes for the machine')}>
          <div>
            <div style={{ ...labelStyle, display: 'flex', alignItems: 'center' }}>
              <span>{T('Pillar · bài này để làm gì', 'Pillar · what this post is for')}</span>
              {onEditTags && <button type="button" onClick={() => onEditTags('pillars')} style={editLink}>✎ {T('Sửa / thêm', 'Edit / add')}</button>}
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {pillars.filter((p) => !p.hidden || local.pillar === p.id).map((p) => chip(local.pillar === p.id, p.bg, p.ink, vi ? p.vi : p.en, canEdit ? () => change({ pillar: local.pillar === p.id ? '' : p.id }) : undefined))}
            </div>
          </div>

          <div>
            <div style={labelStyle}>{T('Chủ đề', 'Topic')}</div>
            {canEdit ? (
              <input value={local.topic} placeholder={T('Một dòng: bài này nói về gì', 'One line: what the post is about')} onFocus={() => { typingRef.current = true; }} onChange={(e) => set({ topic: e.target.value })} onBlur={() => { typingRef.current = false; void commit({ topic: localRef.current.topic }); }} style={{ ...field, fontWeight: 600, fontSize: 14 }} />
            ) : <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--cf1f5f9)', lineHeight: 1.4 }}>{local.topic || '—'}</div>}
          </div>

          <div>
            <div style={{ ...labelStyle, display: 'flex' }}>
              <span>{T('Nội dung · caption', 'Detail · caption')}</span>
              {canEdit && <span style={{ marginLeft: 'auto', fontWeight: 600, textTransform: 'none', letterSpacing: 0 }}>{local.detail.length}</span>}
            </div>
            {canEdit ? (
              <textarea value={local.detail} rows={isMobile ? 7 : 10} placeholder={T('Caption sẵn sàng để đăng — câu mở, nội dung, kêu gọi hành động', 'A caption ready to post — hook, body, call to action')} onFocus={() => { typingRef.current = true; }} onChange={(e) => set({ detail: e.target.value })} onBlur={() => { typingRef.current = false; void commit({ detail: localRef.current.detail }); }} style={{ ...field, resize: 'vertical', fontSize: 14 }} />
            ) : <div style={{ fontSize: 14, color: 'var(--ccbd5e1)', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{local.detail || '—'}</div>}
          </div>

          <div>
            <div style={labelStyle}>{T('Link ảnh / clip', 'Picture / clip link')}</div>
            <div style={{ display: 'flex', gap: 6 }}>
              {canEdit ? (
                <input value={local.mediaUrl} placeholder={T('Dán link Drive, ảnh hoặc clip', 'Paste a Drive, picture or clip link')} onFocus={() => { typingRef.current = true; }} onChange={(e) => set({ mediaUrl: e.target.value })} onBlur={() => { typingRef.current = false; void commit({ mediaUrl: localRef.current.mediaUrl }); }} style={{ ...field, fontSize: 12, minWidth: 0 }} />
              ) : <div style={{ fontSize: 13, color: 'var(--c94a3b8)', wordBreak: 'break-all', flex: 1 }}>{local.mediaUrl || '—'}</div>}
              {/^https?:\/\//i.test(local.mediaUrl) && (
                <a href={local.mediaUrl} target="_blank" rel="noreferrer" style={{ flex: '0 0 auto', width: 38, height: 38, borderRadius: 9, border: '1px solid var(--c334155)', display: 'grid', placeItems: 'center', color: 'var(--ink-link)', textDecoration: 'none' }}>↗</a>
              )}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 14 }}>
            <div>
              <div style={labelStyle}>{T('Kênh đăng', 'Networks')}</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {AIR.map((a) => {
                  const on = local.air.includes(a.id);
                  const off = !connected[a.id];
                  return chip(on, a.bg, '#fff', a.short, canEdit ? () => change({ air: on ? local.air.filter((x) => x !== a.id) : [...local.air, a.id] }) : undefined, { opacity: off && !on ? .5 : 1, textDecoration: off && on ? 'line-through' : 'none' });
                })}
              </div>
              {AIR.some((a) => local.air.includes(a.id) && !connected[a.id]) && (
                <div style={{ fontSize: 11, color: 'var(--ink-warn)', marginTop: 5 }}>{T('Kênh gạch ngang: tiệm chưa kết nối — lúc lên lịch sẽ bỏ qua.', 'Struck-through: not connected — skipped when scheduling.')}</div>
              )}
            </div>
            <div>
              <div style={{ ...labelStyle, display: 'flex', alignItems: 'center' }}>
                <span>{T('Định dạng', 'Format')}</span>
                {onEditTags && <button type="button" onClick={() => onEditTags('formats')} style={editLink}>✎ {T('Sửa / thêm', 'Edit / add')}</button>}
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {formats.filter((f) => !f.hidden || local.format === f.id).map((f) => chip(local.format === f.id, f.bg, f.ink, `${iconOf(f.id)} ${vi ? f.vi : f.en}`, canEdit ? () => change({ format: local.format === f.id ? '' : f.id }) : undefined))}
              </div>
            </div>
          </div>
          </Fold>
          {lean && ((moveTargets && moveTargets.length > 0) || entryHasContent(entry)) && (
            <Fold on title={T('Dời sang ngày khác, xoá bài', 'Move to another day, delete')}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {moveTargets && moveTargets.length > 0 && (
                <select
                  value=""
                  onChange={(ev) => { const to = ev.target.value; if (to) { flush(); void onMoveTo(to); } }}
                  title={T('Dời nội dung sang ngày khác (ngày đã có bài thì đổi chỗ)', 'Move to another day (a planned day trades places)')}
                  style={{ minHeight: 32, maxWidth: 170, padding: '0 8px', borderRadius: 8, border: '1px solid var(--c334155)', background: 'var(--c0f172a)', color: 'var(--cf1f5f9)', fontSize: 12, fontFamily: 'inherit', cursor: 'pointer' }}
                >
                  <option value="">↔ {T('Dời sang ngày…', 'Move to…')}</option>
                  {moveTargets.map((k) => {
                    const [, m, d] = k.split('-').map(Number);
                    const taken = entryHasContent(filledDays[k]);
                    return <option key={k} value={k}>{(vi ? WD_VI : WD_EN)[mondayIndex(k)]} {d}/{m}{taken ? T(' · đổi chỗ', ' · swap') : ''}</option>;
                  })}
                </select>
              )}
              {/* rt547: an AI-written day can be deleted even with its unsent draft (the draft is cancelled, the route leaves the day empty). */}
              {entryHasContent(entry) && (!post || ['draft', 'failed', 'expired'].includes(post.status)) && (
                <button type="button" onClick={() => { if (window.confirm(post ? T('Xoá ngày này và huỷ bài nháp của nó? Lộ trình sẽ không tự điền lại ngày này.', 'Delete this day and cancel its draft? The route will not fill it again.') : T('Xoá nội dung ngày này? Lộ trình sẽ không tự điền lại ngày này.', 'Clear this day? The route will not fill it again.'))) void onClear(day.key); }} style={{ fontSize: 12, color: 'var(--ink-bad)', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', padding: 0 }}>{T('Xoá ngày', 'Clear')}</button>
              )}
              </div>
            </Fold>
          )}
        </div>

        {/* the footer: where the two things a person does next live —
            keep it (saved already, but a button that says so is what
            people look for) and turn it into a post */}
        {/* rt718: the lean day keeps its schedule and its button in sight, whatever is open above */}
        {lean && work && (
          <PlanDayBar day={day.key} past={day.past} tz={tz} vi={vi} post={post} st={st} hasPicture={hasPicture} can={ready}
            onAct={async (act) => {
              // what was just typed is saved first: the window that opens reads the day from the server
              const l = localRef.current; await commit({ topic: l.topic, detail: l.detail, mediaUrl: l.mediaUrl });
              if (act === 'post') { if (post) onOpenPost(post.id); } else if (act === 'hand') onSchedule(l); else work.openMachine?.(day.key);
            }} />
        )}
        {canEdit && !lean && (
          <div style={{ padding: '10px 14px', borderTop: '1px solid var(--line)', background: 'var(--c0f172a)', display: 'grid', gap: 8 }}>
            {!post && !ready && (
              <div style={{ fontSize: 12, color: 'var(--ink-warn)' }}>{T(`Để lên lịch cần thêm: ${missing.join(' · ')}`, `To schedule, add: ${missing.join(' · ')}`)}</div>
            )}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {moveTargets && moveTargets.length > 0 && (
                <select
                  value=""
                  onChange={(ev) => { const to = ev.target.value; if (to) { flush(); void onMoveTo(to); } }}
                  title={T('Dời nội dung sang ngày khác (ngày đã có bài thì đổi chỗ)', 'Move to another day (a planned day trades places)')}
                  style={{ minHeight: 32, maxWidth: 170, padding: '0 8px', borderRadius: 8, border: '1px solid var(--c334155)', background: 'var(--c0f172a)', color: 'var(--cf1f5f9)', fontSize: 12, fontFamily: 'inherit', cursor: 'pointer' }}
                >
                  <option value="">↔ {T('Dời sang ngày…', 'Move to…')}</option>
                  {moveTargets.map((k) => {
                    const [, m, d] = k.split('-').map(Number);
                    const taken = entryHasContent(filledDays[k]);
                    return <option key={k} value={k}>{(vi ? WD_VI : WD_EN)[mondayIndex(k)]} {d}/{m}{taken ? T(' · đổi chỗ', ' · swap') : ''}</option>;
                  })}
                </select>
              )}
              {/* rt547: an AI-written day can be deleted even with its unsent draft (the draft is cancelled, the route leaves the day empty). */}
              {entryHasContent(entry) && (!post || ['draft', 'failed', 'expired'].includes(post.status)) && (
                <button type="button" onClick={() => { if (window.confirm(post ? T('Xoá ngày này và huỷ bài nháp của nó? Lộ trình sẽ không tự điền lại ngày này.', 'Delete this day and cancel its draft? The route will not fill it again.') : T('Xoá nội dung ngày này? Lộ trình sẽ không tự điền lại ngày này.', 'Clear this day? The route will not fill it again.'))) void onClear(day.key); }} style={{ fontSize: 12, color: 'var(--ink-bad)', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', padding: 0 }}>{T('Xoá ngày', 'Clear')}</button>
              )}
              <button
                type="button"
                onClick={() => { flush(); onClose(); }}
                style={{ marginLeft: 'auto', minHeight: 38, padding: '0 14px', borderRadius: 9, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--cf1f5f9)', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}
              >💾 {T('Lưu & đóng', 'Save & close')}</button>
              {post ? (
                <button type="button" onClick={() => onOpenPost(post.id)} style={{ minHeight: 38, padding: '0 14px', borderRadius: 9, border: '1px solid #6366f1', background: '#6366f1', color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
                  {T('Mở bài', 'Open the post')} ›
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!ready}
                  onClick={() => { flush(); onSchedule(localRef.current); }}
                  title={ready ? T('Mở khung soạn với nội dung và ngày này', 'Open the composer with this content and day') : T('Cần chủ đề hoặc nội dung, và một kênh', 'Needs a topic or detail, and a network')}
                  style={work
                    // rt624: with the machine's "Xác nhận ý tưởng" above, writing the post by hand is the second choice, and looks it
                    ? { minHeight: 38, padding: '0 14px', borderRadius: 9, fontSize: 13, fontWeight: 600, fontFamily: 'inherit', cursor: ready ? 'pointer' : 'default', border: '1px solid var(--c334155)', background: 'transparent', color: ready ? 'var(--cf1f5f9)' : 'var(--c64748b)' }
                    : { minHeight: 38, padding: '0 14px', borderRadius: 9, fontSize: 13, fontWeight: 700, fontFamily: 'inherit', cursor: ready ? 'pointer' : 'default', border: `1px solid ${ready ? '#6366f1' : 'var(--c334155)'}`, background: ready ? '#6366f1' : 'transparent', color: ready ? '#fff' : 'var(--c64748b)' }}
                >
                  {local.postId ? T('↻ Làm lại bài', '↻ Make the post again') : work ? T('✍ Tự soạn tay', '✍ Write it by hand') : T('✍ Làm bài này', '✍ Make this post')} →
                </button>
              )}
            </div>
            {entry.updatedBy && <div style={{ fontSize: 11, color: 'var(--c64748b)' }}>{T('Sửa lần cuối', 'Last edited')}: {entry.updatedBy}</div>}
          </div>
        )}
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// The chip editor: this salon's pillars or formats
// ---------------------------------------------------------------------------

/**
 * Reword, recolour, hide or add a chip. There is no delete: a chip in use on
 * last month's plan would lose its label. "Ẩn" takes it off the choices for
 * new days and keeps it drawn where it was used (the server enforces the
 * same rule — a row left out comes back hidden).
 */
function TagEditor({ kind, list, vi, isMobile, onClose, onSave }: {
  kind: 'pillars' | 'formats';
  list: PlanTag[];
  vi: boolean;
  isMobile: boolean;
  onClose: () => void;
  onSave: (list: PlanTag[]) => Promise<void>;
}) {
  const T = (a: string, b: string) => ind(vi ? a : b);
  const [rows, setRows] = useState<(PlanTag & { key: string })[]>(() => list.map((t, i) => ({ ...t, key: t.id || `n${i}` })));
  const [palette, setPalette] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const edit = (key: string, patch: Partial<PlanTag>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const add = () => {
    const used = new Set(rows.map((r) => r.color));
    const color = TAG_COLORS.findIndex((_, i) => !used.has(i));
    const key = `n${Date.now()}`;
    setRows((rs) => [...rs, { id: '', vi: '', en: '', color: color < 0 ? rs.length % TAG_COLORS.length : color, key }]);
  };
  const save = async () => {
    const out = rows
      .map(({ key: _k, ...t }) => ({ ...t, vi: t.vi.trim(), en: t.en.trim() }))
      .filter((t) => t.vi || t.en || t.id);
    if (out.some((t) => !t.vi && !t.en)) { setErr(T('Chip nào cũng cần một tên.', 'Every chip needs a name.')); return; }
    setBusy(true); setErr('');
    try { await onSave(out); } catch { setErr(T('Chưa lưu được — thử lại.', 'Not saved — try again.')); } finally { setBusy(false); }
  };
  const title = kind === 'pillars' ? T('Pillar của tiệm', "This shop's pillars") : T('Định dạng của tiệm', "This shop's formats");
  const box: CSSProperties = isMobile
    ? { position: 'fixed', left: 0, right: 0, bottom: 0, top: 'max(48px, 8vh)', borderRadius: '16px 16px 0 0' }
    : { position: 'fixed', top: '8vh', left: '50%', transform: 'translateX(-50%)', width: 'min(520px, 94vw)', maxHeight: '84vh', borderRadius: 14 };
  const small: CSSProperties = { ...field, minHeight: 34, padding: '6px 9px', fontSize: 13 };

  return (
    <>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 80, background: 'rgba(2,6,23,.55)' }} />
      <div style={{ ...box, zIndex: 81, background: 'var(--c111827)', border: '1px solid var(--c334155)', boxShadow: '0 20px 50px rgba(0,0,0,.4)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 14px', borderBottom: '1px solid var(--line)', background: 'var(--c0f172a)' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--cf1f5f9)' }}>{title}</div>
            <div style={{ fontSize: 11, color: 'var(--c64748b)' }}>{T('Chỉ áp dụng cho tiệm này · đổi tên thì các ngày cũ đổi theo', 'This shop only · renaming updates past days too')}</div>
          </div>
          <button type="button" onClick={onClose} title="Esc" style={{ width: 32, height: 32, borderRadius: 8, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--c64748b)', cursor: 'pointer', fontFamily: 'inherit', fontSize: 14 }}>✕</button>
        </div>
        <div style={{ flex: 1, overflowY: 'auto', padding: 14, display: 'grid', gap: 8, alignContent: 'start' }}>
          {rows.map((r) => {
            const c = TAG_COLORS[r.color] ?? TAG_COLORS[12];
            return (
              <div key={r.key} style={{ display: 'grid', gap: 6, opacity: r.hidden ? .55 : 1 }}>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <button type="button" onClick={() => setPalette(palette === r.key ? null : r.key)} title={T('Đổi màu', 'Colour')} style={{ flex: '0 0 auto', width: 34, height: 34, borderRadius: 8, border: '1px solid var(--c334155)', background: c.bg, color: c.ink, cursor: 'pointer', fontWeight: 700, fontFamily: 'inherit' }}>{kind === 'formats' ? iconOf(r.id) : 'A'}</button>
                  <input value={r.vi} maxLength={30} placeholder={T('Tên tiếng Việt', 'Vietnamese name')} onChange={(e) => edit(r.key, { vi: e.target.value })} style={{ ...small, flex: 1, minWidth: 0 }} />
                  <input value={r.en} maxLength={30} placeholder={T('Tên tiếng Anh', 'English name')} onChange={(e) => edit(r.key, { en: e.target.value })} style={{ ...small, flex: 1, minWidth: 0 }} />
                  <button type="button" onClick={() => edit(r.key, { hidden: !r.hidden })} title={r.hidden ? T('Hiện lại', 'Show again') : T('Ẩn khỏi lựa chọn (ngày cũ vẫn giữ)', 'Hide from choices (past days keep it)')} style={{ flex: '0 0 auto', minWidth: 52, height: 34, borderRadius: 8, border: '1px solid var(--c334155)', background: 'transparent', color: r.hidden ? 'var(--ink-link)' : 'var(--c94a3b8)', cursor: 'pointer', fontFamily: 'inherit', fontSize: 12, fontWeight: 600 }}>{r.hidden ? T('Hiện', 'Show') : T('Ẩn', 'Hide')}</button>
                </div>
                {palette === r.key && (
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', paddingLeft: 40 }}>
                    {TAG_COLORS.map((pc, i) => (
                      <button key={i} type="button" onClick={() => { edit(r.key, { color: i }); setPalette(null); }} style={{ width: 24, height: 24, borderRadius: 6, background: pc.bg, cursor: 'pointer', border: i === r.color ? '2px solid var(--cf1f5f9)' : '1px solid var(--c334155)' }} />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          <button type="button" onClick={add} disabled={rows.length >= 24} style={{ justifySelf: 'start', marginTop: 4, minHeight: 34, padding: '0 12px', borderRadius: 8, border: '1px dashed var(--c334155)', background: 'transparent', color: 'var(--ink-link)', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, fontWeight: 600 }}>+ {T('Thêm', 'Add')}</button>
        </div>
        <div style={{ padding: '10px 14px', borderTop: '1px solid var(--line)', background: 'var(--c0f172a)', display: 'flex', alignItems: 'center', gap: 8 }}>
          {err && <span style={{ fontSize: 12, color: 'var(--ink-bad)' }}>{err}</span>}
          <button type="button" onClick={onClose} style={{ marginLeft: 'auto', minHeight: 36, padding: '0 14px', borderRadius: 9, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--cf1f5f9)', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>{T('Huỷ', 'Cancel')}</button>
          <button type="button" disabled={busy} onClick={() => void save()} style={{ minHeight: 36, padding: '0 14px', borderRadius: 9, border: '1px solid #6366f1', background: '#6366f1', color: '#fff', fontSize: 13, fontWeight: 700, cursor: busy ? 'default' : 'pointer', fontFamily: 'inherit' }}>{busy ? T('Đang lưu…', 'Saving…') : T('Lưu', 'Save')}</button>
        </div>
      </div>
    </>
  );
}

/**
 * rt529 — the post's line of steps in the day panel. Each step says done / now /
 * next; a time only shows once the post is finished. The single button moves it
 * on: "Hoàn tất & gửi khách duyệt" checks caption, pictures and channels on the
 * server and either gives the post its time or says what is still missing.
 */
function DaySteps({ post, st, tz, vi, onOpenPost, onStage }: {
  post: SheetPost; st: DayStep; tz: string; vi: boolean;
  onOpenPost: (id: string) => void;
  onStage?: (id: string, stage: 'writing' | 'design' | 'ready') => Promise<{ blockers: string[] }>;
}) {
  const T = (a: string, b: string) => (vi ? a : b);
  const [busy, setBusy] = useState(false);
  const [blockers, setBlockers] = useState<string[]>([]);
  const [err, setErr] = useState('');
  const hm = instantToWall(post.scheduledAt, tz).slice(11, 16);
  const dm = instantToWall(post.scheduledAt, tz).slice(5, 10).split('-').reverse().join('/');
  const working = st.key === 'writing' || st.key === 'design' || st.key === 'held' || st.key === 'blocked';
  const rows: [string, number][] = [[T('Ý tưởng', 'Idea'), 1], [T('Viết và thiết kế', 'Write and design'), 2], [T('Hoàn tất', 'Finished'), 3], [T('Khách duyệt bài', 'Client approves'), 4], [T('Lên lịch', 'Scheduled'), 5], [T('Đã đăng', 'Posted'), 6]];
  const move = async (stage: 'writing' | 'design' | 'ready') => {
    if (!onStage) return;
    setBusy(true); setErr(''); setBlockers([]);
    try { const r = await onStage(post.id, stage); setBlockers(r.blockers ?? []); }
    catch (e) { setErr(e instanceof Error ? e.message : T('Chưa lưu được.', 'Could not save.')); }
    finally { setBusy(false); }
  };
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', borderRadius: 10, background: st.bg, color: st.ink }}>
        <span style={{ fontSize: 18 }}>{st.icon}</span>
        <span style={{ minWidth: 0 }}>
          <b style={{ fontSize: 14 }}>{vi ? st.vi : st.en}{st.timed ? ` · ${hm}` : ''}</b>
          <div style={{ fontSize: 12, opacity: .9 }}>{st.timed ? T(`Đăng ${dm} lúc ${hm}`, `Goes out ${dm} at ${hm}`) : T(`Dự kiến ${dm} · chưa có giờ đăng`, `Planned for ${dm} · no time yet`)}</div>
        </span>
      </div>
      <div style={{ border: '1px solid var(--c334155)', borderRadius: 10, overflow: 'hidden' }}>
        {rows.map(([label, no], i) => {
          const done = st.key === 'posted' ? true : no < st.no || (no === 1);
          const now = !done && no === st.no;
          return (
            <div key={no} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 12px', borderTop: i ? '1px solid var(--c334155)' : 0, background: now ? 'rgba(99,102,241,.10)' : 'transparent', fontSize: 13 }}>
              <span style={{ width: 20, height: 20, borderRadius: 10, display: 'grid', placeItems: 'center', fontSize: 11, fontWeight: 700, background: done ? 'var(--ink-good)' : 'transparent', color: done ? '#fff' : now ? 'var(--ink-link)' : 'var(--c64748b)', border: done ? 0 : `2px solid ${now ? 'var(--ink-link)' : 'var(--c334155)'}` }}>{done ? '✓' : no}</span>
              <span style={{ color: done || now ? 'var(--cf1f5f9)' : 'var(--c94a3b8)', fontWeight: now ? 700 : 500 }}>{label}</span>
            </div>
          );
        })}
      </div>
      {working && (
        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink-warn)', background: 'rgba(245,158,11,.10)', borderRadius: 9, padding: '8px 10px' }}>
          🔒 {T('Chưa đặt giờ đăng: bài chưa hoàn tất. Làm xong caption và ảnh hoặc video rồi bấm "Hoàn tất & gửi khách duyệt".', 'No time yet: the post is not finished. Finish the caption and pictures, then press "Finish & send for approval".')}
        </div>
      )}
      {blockers.length > 0 && (
        <div style={{ fontSize: 13, color: 'var(--ink-bad)' }}>
          {T('Còn thiếu:', 'Still missing:')} {blockers.join(' · ')}
        </div>
      )}
      {err && <div style={{ fontSize: 13, color: 'var(--ink-bad)' }}>{err}</div>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {working && onStage && (
          <>
            {st.key !== 'design' && <button type="button" disabled={busy} onClick={() => void move(st.key === 'writing' ? 'design' : 'writing')} style={stepBtn(false)}>{st.key === 'writing' ? T('Viết xong → thiết kế', 'Writing done → design') : T('Về bước viết', 'Back to writing')}</button>}
            <button type="button" disabled={busy} onClick={() => void move('ready')} style={stepBtn(true)}>{busy ? T('Đang kiểm tra…', 'Checking…') : T('Hoàn tất & gửi khách duyệt', 'Finish & send for approval')}</button>
          </>
        )}
        <button type="button" onClick={() => onOpenPost(post.id)} style={stepBtn(false)}>{T('Mở bài', 'Open the post')} ›</button>
      </div>
    </div>
  );
}

const stepBtn = (main: boolean): CSSProperties => ({
  minHeight: 36, padding: '0 14px', borderRadius: 9, fontSize: 13, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer',
  border: `1px solid ${main ? '#6366f1' : 'var(--c334155)'}`, background: main ? '#6366f1' : 'transparent', color: main ? '#fff' : 'var(--cf1f5f9)',
});
