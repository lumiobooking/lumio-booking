'use client';

/**
 * rt392 — BÀI ĐĂNG, THE OWNER'S SCREEN (approved mockup 09/12/2026).
 *
 * The owner had two tabs ("Kế hoạch", "Duyệt bài đăng") that repeated each
 * other and carried the team's own tools: a work board, an Instagram grid,
 * "errors / missing conditions", "writing", keywords, five filters and the
 * AI staff's status line. An owner between two customers wants three answers:
 * is there anything I must do, what goes out next, what went out. So:
 *
 *  1. one header line (month, counts, the channels it posts to) and
 *     "📷 Gửi ảnh/clip";
 *  2. "Cần chị" — only when there is something: the next post waiting for a
 *     yes (Duyệt / Cần sửa) and the shoot Lumio asked for; otherwise one green
 *     line "Không có gì cần chị làm";
 *  3. this week as seven days with a dot where something goes out;
 *  4. Sắp đăng / Đã đăng, one row per post with ONE status in plain words:
 *     Lumio đang làm · Chờ chị duyệt · Lumio đang sửa · Sẽ đăng 9:30 · Đã đăng.
 * Tapping a post opens the same preview and approve bar as before
 * (PostReviewDetail). The team keeps the full planner (ClientPlan).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch } from '../lib/api';
import { fresh, useLive } from '../lib/live';
import { useIsMobile } from '../lib/responsive';
import { ind } from '../lib/ui-industry';
import { PostReviewDetail, PostThumb, type ReviewApi, type ReviewFeed, type ReviewPost, type PlanIdea } from './PostReview';
import { SendAnything } from './SalonWorkspace';
import type { ShopPlanSheet, ShopWeekData } from './ShopWeek';
import { TrendSamples } from './TrendSamples';

type SuggFeed = { open: { id: string; title: string; status: string; fromShop?: boolean }[] };
type MyWeek = { week: ShopWeekData | null; planSheet?: ShopPlanSheet | null };

const CH: Record<string, { t: string; bg: string; fg: string; vi: string }> = {
  facebook: { t: 'f', bg: '#1877f2', fg: '#fff', vi: 'Facebook' },
  instagram: { t: '◎', bg: 'linear-gradient(135deg,#f58529,#dd2a7b 55%,#8134af)', fg: '#fff', vi: 'Instagram' },
  google: { t: 'G', bg: '#fff', fg: '#1a73e8', vi: 'Google' },
  tiktok: { t: '♪', bg: '#111', fg: '#fff', vi: 'TikTok' },
};
function Dots({ list }: { list: string[] }) {
  return (
    <span style={{ display: 'inline-flex', gap: 3, verticalAlign: 'middle' }}>
      {list.filter((c) => CH[c]).map((c) => (
        <span key={c} aria-label={c} style={{ width: 18, height: 18, borderRadius: 999, background: CH[c].bg, color: CH[c].fg, fontSize: 10, fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', border: c === 'google' ? '1px solid var(--c334155)' : 'none', boxSizing: 'border-box' }}>{CH[c].t}</span>
      ))}
    </span>
  );
}

type Tone = 'make' | 'wait' | 'fix' | 'sched' | 'done';
const PILL: Record<Tone, React.CSSProperties> = {
  make: { background: 'var(--c334155)', color: 'var(--ccbd5e1)' },
  wait: { background: '#fef3c7', color: '#92400e' },
  fix: { background: '#ffedd5', color: '#9a3412' },
  sched: { background: '#e0e7ff', color: '#3730a3' },
  done: { background: '#dcfce7', color: '#166534' },
};

interface Row { key: string; day: string; at: number; post: ReviewPost | null; idea: PlanIdea | null; tone: Tone; title: string }

export function OwnerPosts({ token, vi, api, canPickSamples = true }: { token: string | null; vi: boolean; api: ReviewApi; /** staff accounts look at the trending samples; the owner picks */ canPickSamples?: boolean }) {
  const T = (v: string, e: string) => ind(vi ? v : e);
  const isMobile = useIsMobile();
  const [feed, setFeed] = useState<ReviewFeed | null>(null);
  const [week, setWeek] = useState<ShopWeekData | null>(null);
  const [plan, setPlan] = useState<ShopPlanSheet | null>(null);
  const [sugg, setSugg] = useState<SuggFeed | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState<'up' | 'done'>('up');
  const [day, setDay] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [ideaOpen, setIdeaOpen] = useState<string | null>(null);
  const [sendOpen, setSendOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [moreDone, setMoreDone] = useState(false);
  const sendRef = useRef<(() => void) | null>(null);
  // rt393: "Mẫu đang hot" stays on the owner's screen, folded under the posts
  const [hotOpen, setHotOpen] = useState(false);
  const [hotCount, setHotCount] = useState<number | null>(null);
  const samplesApi = useMemo(() => (api.samples && api.pickSample && api.unpickSample ? { samples: api.samples, pickSample: api.pickSample, unpickSample: api.unpickSample } : null), [api]);
  const noName = useCallback((run: (name: string) => void) => run(''), []);
  const onHot = useCallback((n: number) => setHotCount(n), []);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const [f, w, s] = await Promise.all([
        api.feed(),
        apiFetch<MyWeek>(fresh(`/content/my-week?lang=${vi ? 'vi' : 'en'}`), { token }).catch(() => null),
        apiFetch<SuggFeed>(fresh('/content/suggestions'), { token }).catch(() => null),
      ]);
      setFeed(f); setWeek(w?.week ?? null); setPlan(w?.planSheet ?? null); setSugg(s); setErr(null);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Lỗi'); }
  }, [api, token, vi]);
  useEffect(() => { void load(); }, [load]);
  // A push or an activity row opens one post: /salon/approve-posts?post=<id> (the same link the team planner reads)
  const deep = useRef(false);
  useEffect(() => {
    if (!feed || deep.current) return;
    deep.current = true;
    let id: string | null = null;
    try { id = new URLSearchParams(window.location.search).get('post'); } catch { id = null; }
    if (!id) return;
    if (feed.posts.some((p) => p.id === id)) setOpenId(id);
    try { const u = new URL(window.location.href); u.searchParams.delete('post'); window.history.replaceState(null, '', u.toString()); } catch { /* harmless */ }
  }, [feed]);
  useLive(load, 120_000, Boolean(token));

  const tz = feed?.timezone || undefined;
  const locale = vi ? 'vi-VN' : 'en-US';
  const keyOf = useCallback((d: Date) => d.toLocaleDateString('en-CA', tz ? { timeZone: tz } : {}), [tz]);
  const fmtTime = useCallback((iso: string) => new Date(iso).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', ...(tz ? { timeZone: tz } : {}) }), [locale, tz]);
  const fmtDay = useCallback((iso: string) => new Date(iso).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'numeric', ...(tz ? { timeZone: tz } : {}) }), [locale, tz]);
  const dayLabel = (k: string) => new Date(`${k}T12:00:00Z`).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'numeric', timeZone: 'UTC' });
  const firstLine = (p: ReviewPost) => p.message.split('\n').find((l) => l.trim())?.trim() ?? T('Bài đăng', 'Post');

  const today = keyOf(new Date());
  const rows = useMemo<Row[]>(() => {
    if (!feed) return [];
    // rt393i: the plan's topic names a post when the team linked them (the same rule as the team planner)
    const entries = plan?.entries ?? {};
    const linkedTopic = (p: ReviewPost) => Object.values(entries).find((e) => e && e.postId === p.id && e.topic)?.topic;
    const out: Row[] = feed.posts.map((p) => {
      const at = new Date(p.postedAt ?? p.scheduledAt).getTime();
      const tone: Tone = p.clientStatus === 'posted' ? 'done' : p.clientStatus === 'wait' ? 'wait' : p.clientStatus === 'held' ? 'fix' : 'sched';
      return { key: p.id, day: keyOf(new Date(at)), at, post: p, idea: null, tone, title: linkedTopic(p) || firstLine(p) };
    });
    const taken = new Set(out.map((r) => r.day));
    // rt393i: the logged-in feed carries no ideas — the month plan's days still
    // waiting for their post come from the plan sheet, as on the team planner.
    for (const e of Object.values(entries)) {
      if (!e || !e.topic || e.day < today || taken.has(e.day) || (e.postId && feed.posts.some((p) => p.id === e.postId))) continue;
      taken.add(e.day);
      out.push({ key: `plan-${e.day}`, day: e.day, at: new Date(`${e.day}T12:00:00Z`).getTime(), post: null,
        idea: { day: e.day, topic: e.topic, detail: e.detail, air: e.air as string[], pillar: null, format: null, status: e.client?.state === 'change' ? 'held' : 'making', by: e.client?.by ?? null, note: e.client?.note ?? null },
        tone: e.client?.state === 'change' ? 'fix' : 'make', title: e.topic });
    }
    for (const i of feed.ideas ?? []) {
      if (taken.has(i.day) || i.day < today) continue;
      out.push({ key: `idea-${i.day}`, day: i.day, at: new Date(`${i.day}T12:00:00Z`).getTime(), post: null, idea: i, tone: i.status === 'held' ? 'fix' : 'make', title: i.topic });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feed, plan, keyOf, today]);

  const up = rows.filter((r) => r.tone !== 'done').sort((a, b) => a.at - b.at);
  const done = rows.filter((r) => r.tone === 'done').sort((a, b) => b.at - a.at);
  const waiting = up.filter((r) => r.tone === 'wait' && r.post);
  const shoot = week?.ask?.what || (sugg?.open ?? []).find((s) => !s.fromShop && s.status === 'sent')?.title || null;
  const channels = Array.from(new Set((feed?.posts ?? []).flatMap((p) => p.channels)));
  const month = today.slice(0, 7);
  const inMonth = rows.filter((r) => r.day.startsWith(month));

  // this week, Monday first, in the salon's calendar
  const weekDays = useMemo(() => {
    const base = new Date(`${today}T12:00:00Z`);
    const dow = (base.getUTCDay() + 6) % 7;
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(base.getTime() + (i - dow) * 86_400_000);
      const k = d.toISOString().slice(0, 10);
      return { k, n: d.toLocaleDateString(locale, { weekday: 'short', timeZone: 'UTC' }), d: d.getUTCDate(), has: rows.some((r) => r.day === k) };
    });
  }, [today, rows, locale]);

  const list = (tab === 'up' ? up : moreDone ? done : done.slice(0, 20)).filter((r) => !day || r.day === day);
  const openPost = feed?.posts.find((p) => p.id === openId) ?? null;

  const approve = async (p: ReviewPost) => {
    setBusy(true);
    try { await api.approve(p.id); await load(); } catch (e) { setErr(e instanceof Error ? e.message : 'Lỗi'); }
    setBusy(false);
  };
  const openSend = () => { setSendOpen(true); setTimeout(() => sendRef.current?.(), 150); };

  const statusWord = (r: Row) => r.tone === 'make' ? T('Lumio đang làm', 'Lumio is making it')
    : r.tone === 'wait' ? T('Chờ chị duyệt', 'Waiting for you')
      : r.tone === 'fix' ? T('Lumio đang sửa', 'Being revised')
        : r.tone === 'sched' ? (r.post && new Date(r.post.scheduledAt).getTime() < Date.now() - 15 * 60_000 ? T('Đang đăng', 'Going out') : `${T('Sẽ đăng', 'Goes out')} ${r.post ? fmtTime(r.post.scheduledAt) : ''}`)
          : T('Đã đăng', 'Posted');
  const meta = (r: Row) => {
    if (r.post?.stats && r.tone === 'done') {
      const s = r.post.stats; const bits: string[] = [];
      if (s.views) bits.push(`${s.views.toLocaleString(locale)} ${T('lượt xem', 'views')}`);
      if (s.likes) bits.push(`${s.likes} ${T('thích', 'likes')}`);
      if (bits.length) return bits.join(' · ');
    }
    const ch = (r.post?.channels ?? r.idea?.air ?? []).map((c) => CH[c]?.vi ?? c).join(', ');
    const fmt = r.idea?.format ? (vi ? r.idea.format.vi : r.idea.format.en) : r.post?.media.some((m) => m.kind === 'video') ? 'Video' : '';
    return [fmt, ch].filter(Boolean).join(' · ');
  };

  const card: React.CSSProperties = { background: 'var(--c1e293b)', border: '1px solid var(--c334155)', borderRadius: 16, padding: 14 };
  const primary: React.CSSProperties = { minHeight: 44, padding: '0 16px', border: 0, borderRadius: 12, background: '#4f46e5', color: '#fff', font: 'inherit', fontSize: 15, fontWeight: 700, cursor: 'pointer' };
  const outline: React.CSSProperties = { minHeight: 44, padding: '0 16px', border: '1.5px solid var(--c475569)', borderRadius: 12, background: 'transparent', color: 'var(--ce2e8f0)', font: 'inherit', fontSize: 15, fontWeight: 700, cursor: 'pointer' };
  const tabBtn = (on: boolean): React.CSSProperties => ({ flex: 1, minHeight: 40, border: 0, borderRadius: 10, font: 'inherit', fontSize: 15, fontWeight: 700, cursor: 'pointer', background: on ? 'var(--c0f172a)' : 'transparent', color: on ? 'var(--ce2e8f0)' : 'var(--c94a3b8)' });

  if (!feed) return <div style={{ padding: 40, textAlign: 'center', color: 'var(--c94a3b8)' }}>{err ?? T('Đang tải…', 'Loading…')}</div>;

  const w0 = waiting[0]?.post ?? null;
  return (
    <div style={{ maxWidth: 860, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16, paddingBottom: isMobile ? 90 : 24, color: 'var(--ce2e8f0)' }}>
      {/* 1 · header */}
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ marginRight: 'auto', minWidth: 0 }}>
          <h1 style={{ fontSize: isMobile ? 24 : 28, fontWeight: 800, margin: 0 }}>{T('Bài đăng', 'Posts')}</h1>
          <div style={{ fontSize: 14, color: 'var(--c94a3b8)', marginTop: 4, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span>{T(`Tháng ${Number(month.slice(5))}`, new Date(`${month}-15T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' }))} · {inMonth.length} {T('bài', 'posts')} · {inMonth.filter((r) => r.tone === 'done').length} {T('đã đăng', 'posted')}</span>
            {channels.length > 0 && <><span>· {T('đăng lên', 'on')}</span><Dots list={channels} /></>}
          </div>
        </div>
        <button type="button" onClick={openSend} style={{ ...primary, background: 'rgba(99,102,241,0.14)', color: 'var(--ca5b4fc)' }}>📷 {T('Gửi ảnh/clip', 'Send photos/clips')}</button>
      </div>
      {err && <div role="alert" style={{ ...card, borderColor: '#ef4444', fontSize: 14 }}>{err}</div>}
      {sendOpen && <SendAnything token={token} vi={vi} onDone={() => { setSendOpen(false); void load(); }} onError={setErr} openRef={sendRef} />}

      {/* 2 · what she has to do */}
      {w0 || shoot ? (
        <div style={{ display: 'grid', gridTemplateColumns: isMobile || !(w0 && shoot) ? '1fr' : 'minmax(0, 1.5fr) minmax(0, 1fr)', gap: 10 }}>
          {w0 && (
            <div style={{ ...card, borderColor: '#f59e0b', borderWidth: 1.5 }}>
              <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: 0.6, color: 'var(--ink-warn)', marginBottom: 10 }}>{T('CẦN CHỊ DUYỆT', 'WAITING FOR YOU')} · {waiting.length}</div>
              <div role="button" tabIndex={0} onClick={() => setOpenId(w0.id)} onKeyDown={(e) => { if (e.key === 'Enter') setOpenId(w0.id); }} style={{ display: 'flex', gap: 12, cursor: 'pointer' }}>
                <span style={{ flex: 'none', width: 84, height: 105, borderRadius: 12, overflow: 'hidden' }}><PostThumb media={w0.media} vi={vi} radius={12} /></span>
                <span style={{ minWidth: 0 }}>
                  <b style={{ fontSize: 16, lineHeight: 1.35, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical' } as React.CSSProperties}>{firstLine(w0)}</b>
                  <span style={{ display: 'block', fontSize: 13, color: 'var(--c94a3b8)', marginTop: 4 }}>{fmtDay(w0.scheduledAt)} · {fmtTime(w0.scheduledAt)}</span>
                  <span style={{ display: 'block', marginTop: 6 }}><Dots list={w0.channels} /></span>
                </span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.4fr', gap: 8, marginTop: 12 }}>
                <button type="button" style={outline} onClick={() => setOpenId(w0.id)}>{T('Cần sửa', 'Change')}</button>
                <button type="button" style={primary} disabled={busy} onClick={() => void approve(w0)}>✓ {T('Duyệt', 'Approve')}</button>
              </div>
              {waiting.length > 1 && <div style={{ fontSize: 13, color: 'var(--c94a3b8)', marginTop: 8 }}>+{waiting.length - 1} {T('bài nữa đang chờ — duyệt xong bài này sẽ tới bài tiếp.', 'more waiting — the next one shows after this.')}</div>}
              <div style={{ fontSize: 12, color: 'var(--c64748b)', marginTop: 6 }}>{T('Không duyệt thì bài vẫn đăng đúng giờ.', 'Unapproved posts still go out on time.')}</div>
            </div>
          )}
          {shoot && (
            <div style={{ ...card, display: 'flex', gap: 12, alignItems: 'center' }}>
              <span style={{ flex: 'none', width: 44, height: 44, borderRadius: 12, background: '#fef3c7', display: 'grid', placeItems: 'center', fontSize: 22 }}>📷</span>
              <span style={{ minWidth: 0, flex: 1 }}>
                <b style={{ display: 'block', fontSize: 15 }}>{T('Lumio cần ảnh, clip mới', 'Lumio needs new photos / clips')}</b>
                <span style={{ display: 'block', fontSize: 13, color: 'var(--c94a3b8)', lineHeight: 1.4, marginTop: 2 }}>{shoot}</span>
              </span>
              <button type="button" onClick={openSend} style={{ ...primary, flex: 'none', background: '#c2410c', minHeight: 40, padding: '0 14px' }}>{T('Gửi', 'Send')}</button>
            </div>
          )}
        </div>
      ) : (
        <div style={{ ...card, display: 'flex', gap: 12, alignItems: 'center' }}>
          <span style={{ flex: 'none', width: 40, height: 40, borderRadius: 999, background: '#dcfce7', color: '#166534', display: 'grid', placeItems: 'center', fontSize: 18, fontWeight: 800 }}>✓</span>
          <span><b style={{ display: 'block', fontSize: 16 }}>{T('Không có gì cần chị làm', 'Nothing for you to do')}</b><span style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{T('Lumio lo hết. Bài tự đăng đúng lịch.', 'Lumio has it. Posts go out on schedule.')}</span></span>
        </div>
      )}

      {/* 3 · this week */}
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <b style={{ fontSize: 18 }}>{T('Tuần này', 'This week')}</b>
          {day && <button type="button" onClick={() => setDay(null)} style={{ border: 0, background: 'none', color: 'var(--ca5b4fc)', font: 'inherit', fontSize: 13, fontWeight: 600, cursor: 'pointer', minHeight: 32 }}>{T('Bỏ lọc ngày', 'All days')}</button>}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 4, marginTop: 8 }}>
          {weekDays.map((w) => {
            const on = day === w.k; const isToday = w.k === today;
            return (
              <button key={w.k} type="button" onClick={() => setDay(on ? null : w.k)} aria-pressed={on}
                style={{ padding: '7px 0', borderRadius: 12, border: isToday && !on ? '1.5px solid #4f46e5' : '1px solid var(--c334155)', background: on ? '#4f46e5' : 'var(--c1e293b)', color: on ? '#fff' : 'var(--ce2e8f0)', font: 'inherit', cursor: 'pointer' }}>
                <span style={{ display: 'block', fontSize: 11, opacity: 0.75 }}>{w.n}</span>
                <span style={{ display: 'block', fontSize: 16, fontWeight: 700 }}>{w.d}</span>
                <span style={{ display: 'block', width: 6, height: 6, borderRadius: 9, margin: '3px auto 0', background: w.has ? (on ? '#fff' : '#4f46e5') : 'transparent' }} />
              </button>
            );
          })}
        </div>
      </div>

      {/* 4 · the posts */}
      <div>
        <div style={{ display: 'flex', gap: 4, padding: 4, borderRadius: 12, background: 'var(--c334155)', maxWidth: 440 }}>
          <button type="button" style={tabBtn(tab === 'up')} onClick={() => setTab('up')}>{T('Sắp đăng', 'Coming up')} · {up.length}</button>
          <button type="button" style={tabBtn(tab === 'done')} onClick={() => setTab('done')}>{T('Đã đăng', 'Posted')} · {done.length}</button>
        </div>
        {list.length === 0 && <div style={{ ...card, marginTop: 12, fontSize: 14, color: 'var(--c94a3b8)' }}>{day ? T('Ngày này chưa có bài.', 'Nothing on this day.') : tab === 'up' ? T('Chưa có bài sắp đăng.', 'Nothing coming up yet.') : T('Chưa có bài đã đăng.', 'Nothing posted yet.')}</div>}
        {list.map((r, i) => {
          const showDay = i === 0 || list[i - 1].day !== r.day;
          const open = () => (r.post ? setOpenId(r.post.id) : setIdeaOpen(ideaOpen === r.key ? null : r.key));
          return (
            <div key={r.key}>
              {showDay && <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: 0.6, color: 'var(--c94a3b8)', margin: '16px 0 6px', textTransform: 'uppercase' }}>{r.day === today ? T('Hôm nay', 'Today') : dayLabel(r.day)}</div>}
              <div role="button" tabIndex={0} onClick={open} onKeyDown={(e) => { if (e.key === 'Enter') open(); }}
                style={{ ...card, padding: 10, display: 'flex', gap: 12, alignItems: 'center', cursor: 'pointer', marginTop: showDay ? 0 : 8, borderColor: r.tone === 'wait' ? '#f59e0b' : 'var(--c334155)' }}>
                <span style={{ flex: 'none', width: 58, height: 72, borderRadius: 10, overflow: 'hidden', background: 'var(--c0f172a)', display: 'grid', placeItems: 'center', fontSize: 22 }}>
                  {r.post && r.post.media.length ? <PostThumb media={r.post.media} vi={vi} radius={10} /> : '✍️'}
                </span>
                <span style={{ minWidth: 0, flex: 1 }}>
                  <span style={{ display: 'inline-block', padding: '3px 9px', borderRadius: 99, fontSize: 12, fontWeight: 700, ...PILL[r.tone] }}>{statusWord(r)}</span>
                  <span style={{ fontSize: 15, fontWeight: 600, lineHeight: 1.35, marginTop: 4, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' } as React.CSSProperties}>{r.title}</span>
                  <span style={{ display: 'block', fontSize: 12, color: 'var(--c94a3b8)', marginTop: 2 }}>{meta(r)}</span>
                </span>
                <span aria-hidden="true" style={{ color: 'var(--c64748b)', fontSize: 22 }}>›</span>
              </div>
              {ideaOpen === r.key && r.idea && (
                <div style={{ ...card, marginTop: 6, fontSize: 14, lineHeight: 1.55 }}>
                  {r.idea.detail && <div>{r.idea.detail}</div>}
                  <div style={{ color: 'var(--c94a3b8)', marginTop: 6 }}>{r.tone === 'fix' ? T('Chị đã góp ý — Lumio đang sửa theo góp ý.', 'You asked for a change — Lumio is on it.') : T('Lumio đang làm hình và chữ. Xong sẽ báo chị duyệt.', 'Lumio is making it. You will be asked to approve.')}</div>
                </div>
              )}
            </div>
          );
        })}
        {tab === 'done' && !moreDone && done.length > 20 && !day && (
          <button type="button" onClick={() => setMoreDone(true)} style={{ ...outline, width: '100%', marginTop: 12 }}>{T(`Xem thêm ${done.length - 20} bài`, `Show ${done.length - 20} more`)}</button>
        )}
      </div>

      {/* 5 · trending samples, folded */}
      {samplesApi && (
        <div>
          <button type="button" onClick={() => setHotOpen(!hotOpen)} aria-expanded={hotOpen}
            style={{ ...outline, width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span>🔥 {T('Mẫu đang hot về dịch vụ của tiệm', 'Trending samples for your services')}{hotCount ? ` · ${hotCount}` : ''}</span>
            <span aria-hidden="true">{hotOpen ? '−' : '+'}</span>
          </button>
          <div style={{ display: hotOpen ? 'block' : 'none', marginTop: 12 }}>
            <TrendSamples api={samplesApi} vi={vi} withName={noName} canPick={canPickSamples} onLoaded={onHot} />
          </div>
        </div>
      )}

      {openPost && (
        <PostReviewDetail
          key={openPost.id}
          p={openPost}
          feedMeta={{ pageName: feed.pageName, igUsername: feed.igUsername, salonName: feed.salonName }}
          api={api}
          vi={vi}
          fmtDay={fmtDay}
          fmtTime={fmtTime}
          variant={isMobile ? 'sheet' : 'drawer'}
          onClose={() => setOpenId(null)}
          onChanged={() => void load()}
        />
      )}
    </div>
  );
}
