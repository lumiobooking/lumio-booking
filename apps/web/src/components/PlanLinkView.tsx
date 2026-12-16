'use client';

/**
 * THE PLAN LINK: /plan/{token}, no login (12/11/2026).
 *
 * The team used to export the month to a Google Sheet for a salon to read and
 * approve. This is that sheet, live: the month the team sees, in the four
 * words a client needs (waiting, approved, being revised, posted). A laptop
 * gets the month grid with the post opening beside it; a phone gets the posts
 * that need a yes first, each with its two buttons, then the rest by day.
 *
 * ONE calendar, two questions (13/11/2026). A day is first an IDEA from the
 * month plan — a topic and a caption draft, no picture yet (purple, dashed) —
 * and later a finished POST (amber, with its picture). The salon answers for
 * each: "yes to this idea" before the team produces it, "yes, post it" once
 * it is made. The plan sheet and the post schedule stop being two documents
 * to the person reading them.
 *
 * Read and decide only. The client can approve, or say what to change — the
 * same two routes the old review link had (api public-review.controller).
 * Nothing here edits, moves or deletes a post, and the token resolves to one
 * salon or to nothing.
 */

import { type EvalData, EvalView, type PriceRow } from './office/EvalView';
import { SeoReport } from './office/SeoReport';
import { GrowthBook } from './office/GrowthBook';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useIsMobile } from '../lib/responsive';
import { ind } from '../lib/ui-industry';
import { byDayOf, countsOf, dayKeyAsDate, dayKeyIn, monthCells, openingMonthWithIdeas, shiftYm, type PlanStatus } from '../lib/plan-link';
import { NAME_KEY, PostReviewDetail, PostThumb, type PlanIdea, type ReviewApi, type ReviewFeed, type ReviewPost } from './PostReview';
import { TrendSamples } from './TrendSamples';
import { AdsProposal, type AdsProposalView } from './AdsProposal';

const TONE: Record<PlanStatus, { bar: string; ink: string; wash: string; vi: string; en: string }> = {
  wait: { bar: '#f0cf98', ink: '#92400e', wash: '#fbf3e4', vi: 'Chờ duyệt', en: 'Waiting for you' },
  approved: { bar: '#b9dcc6', ink: '#1f7a4d', wash: '#e8f4ec', vi: 'Sẽ đăng', en: 'Will post' },
  held: { bar: '#f3c4a8', ink: '#b4441b', wash: '#fdeee6', vi: 'Đang sửa theo góp ý', en: 'Being revised' },
  posted: { bar: '#e7e5e0', ink: '#6b6e74', wash: '#f4f3ef', vi: 'Đã đăng', en: 'Posted' },
};
/** An idea's three states, in the same four-word vocabulary. */
const IDEA_TONE: Record<PlanIdea['status'], { bar: string; ink: string; wash: string; vi: string; en: string }> = {
  wait: { bar: '#cdbfe6', ink: '#5b3fa0', wash: '#f0ebfa', vi: 'Ý tưởng chờ duyệt', en: 'Idea to approve' },
  making: { bar: '#bcd3f0', ink: '#1f5aa6', wash: '#eaf1fb', vi: 'Đang làm bài', en: 'Being made' },
  held: { bar: '#f3c4a8', ink: '#b4441b', wash: '#fdeee6', vi: 'Đang sửa theo góp ý', en: 'Being revised' },
};
const NET: Record<string, { name: string }> = {
  facebook: { name: 'Facebook' }, instagram: { name: 'Instagram' }, google: { name: 'Google' }, tiktok: { name: 'TikTok' },
};

function Nets({ channels }: { channels: string[] }) {
  return (
    <span style={{ display: 'inline-flex', gap: 3, flexWrap: 'wrap' }}>
      {channels.map((c) => (
        <span key={c} style={{ fontSize: 11, fontWeight: 700, color: SOFT, background: PAPER, border: `1px solid ${LINE}`, borderRadius: 6, padding: '1px 6px', lineHeight: '16px' }}>{NET[c]?.name ?? c}</span>
      ))}
    </span>
  );
}

/** The first line of the caption, as the card's title. */
const titleOf = (p: ReviewPost) => (p.message.split('\n').find((l) => l.trim()) ?? '').trim();

export function PlanLinkView({ api, vi, langToggle }: { api: ReviewApi; vi: boolean; /** rt378: the VI / EN switch, drawn in the salon's header */ langToggle?: React.ReactNode }) {
  const T = (v: string, e: string) => ind(vi ? v : e);
  const phone = useIsMobile(820);
  const [feed, setFeed] = useState<ReviewFeed | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [openDay, setOpenDay] = useState<string | null>(null);
  const [fixing, setFixing] = useState(false);
  const [fixText, setFixText] = useState('');
  const [hot, setHot] = useState(0);
  const [armedIdeas, setArmedIdeas] = useState(false);
  const [ym, setYm] = useState<string | null>(null);
  const [tab, setTab] = useState<TabKey>('todo');
  // rt421: the team's assessment and plan, once someone published it; and the results report.
  const [evalData, setEvalData] = useState<{ eval: EvalData; prices: PriceRow[]; priceNote: string; updatedAt: string | null } | null>(null);
  const touched = useRef(false);
  const pick = (k: TabKey) => { touched.current = true; setTab(k); };
  useEffect(() => {
    if (!api.evalView) return;
    api.evalView().then((x) => { const e = (x?.eval ?? null) as typeof evalData; setEvalData(e); if (e && !touched.current) setTab((cur) => (cur === 'todo' ? 'eval' : cur)); }).catch(() => undefined);
  }, [api]);
  /** rt395: show only one pillar's ideas (its English name), or all. */
  const [topicF, setTopicF] = useState<string | null>(null);
  /** Phone: which waiting item is in front (one at a time). */
  const [at, setAt] = useState(0);
  const [hotThumbs, setHotThumbs] = useState<{ url: string; views: string }[]>([]);
  const [ads, setAds] = useState<AdsProposalView | null>(null);
  const onHot = useCallback((n: number, thumbs?: { url: string; views: string }[]) => {
    setHot(n);
    // only when it really changed, so a repeat answer never re-renders the page
    setHotThumbs((was) => { const next = thumbs ?? []; return JSON.stringify(was) === JSON.stringify(next) ? was : next; });
  }, []);
  const onAds = useCallback((p: AdsProposalView | null) => setAds(p), []);
  /** Asking who is approving: once per device, then remembered. */
  const [ask, setAsk] = useState<null | { run: (name: string) => void }>(null);
  const [nameDraft, setNameDraft] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [armed, setArmed] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { setFeed(await api.feed()); setErr(null); } catch (e) { setErr(e instanceof Error ? e.message : 'error'); }
  }, [api]);
  useEffect(() => { void load(); }, [load]);

  const tz = feed?.timezone;
  const locale = vi ? 'vi-VN' : 'en-US';
  const fmtDay = (iso: string) => new Date(iso).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'numeric', ...(tz ? { timeZone: tz } : {}) });
  const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', ...(tz ? { timeZone: tz } : {}) });

  const posts = useMemo(() => feed?.posts ?? [], [feed]);
  const counts = useMemo(() => countsOf(posts), [posts]);
  const byDay = useMemo(() => byDayOf(posts, tz), [posts, tz]);
  const ideas = useMemo(() => feed?.ideas ?? [], [feed]);
  const ideaByDay = useMemo(() => new Map(ideas.map((i) => [i.day, i])), [ideas]);
  const ideasWaiting = useMemo(() => ideas.filter((i) => i.status === 'wait'), [ideas]);
  const ideasOther = useMemo(() => ideas.filter((i) => i.status !== 'wait'), [ideas]);
  /** rt395: the month's pillars, most used first, each with its colour and how many ideas wait under it. */
  const pillars = useMemo(() => {
    const m = new Map<string, { key: string; vi: string; en: string; n: number; wait: number }>();
    for (const i of ideas) {
      if (!i.pillar) continue;
      const key = i.pillar.en || i.pillar.vi;
      const row = m.get(key) ?? { key, vi: i.pillar.vi, en: i.pillar.en, n: 0, wait: 0 };
      row.n++; if (i.status === 'wait') row.wait++;
      m.set(key, row);
    }
    return [...m.values()].sort((a, b) => b.n - a.n || a.key.localeCompare(b.key)).map((r, k) => ({ ...r, ...PILLAR_TONES[k % PILLAR_TONES.length] }));
  }, [ideas]);
  const toneOf = useCallback((i: PlanIdea) => (i.pillar ? pillars.find((x) => x.key === (i.pillar!.en || i.pillar!.vi)) ?? NO_PILLAR : NO_PILLAR), [pillars]);
  const openIdea = openDay ? ideaByDay.get(openDay) ?? null : null;
  const fmtIdeaDay = (day: string) => dayKeyAsDate(day).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'numeric', timeZone: 'UTC' });
  const month = ym ?? (feed ? openingMonthWithIdeas(posts, ideasWaiting.map((i) => i.day), tz) : null);
  const today = dayKeyIn(new Date(), tz);
  const waiting = useMemo(() => posts.filter((p) => p.clientStatus === 'wait').sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt)), [posts]);
  const open = posts.find((p) => p.id === openId) ?? null;

  // Stable objects, so the samples and the proposal load once and not on every
  // render (a new object each render re-ran their loaders in a loop).
  const samplesApi = useMemo(() => (api.samples && api.pickSample && api.unpickSample ? { samples: api.samples, pickSample: api.pickSample, unpickSample: api.unpickSample } : null), [api]);
  const adsApi = useMemo(() => (api.adsView && api.adsDecide ? { adsView: api.adsView, adsDecide: api.adsDecide, adsVoiceUrl: api.adsVoiceUrl } : null), [api]);
  const withName = (run: (name: string) => void) => {
    let n = '';
    try { n = window.localStorage.getItem(NAME_KEY) || ''; } catch { /* asked below */ }
    if (n.trim()) run(n.trim()); else { setNameDraft(''); setAsk({ run }); }
  };
  const approve = (ids: string[], key: string) => withName(async (name) => {
    setBusy(key); setNote(null);
    let failed = 0;
    for (const id of ids) { try { await api.approve(id, name); } catch { failed++; } }
    setBusy(null); setArmed(false);
    setNote(failed
      ? T(`${failed} bài chưa duyệt được, thử lại giúp em.`, `${failed} could not be approved — please try again.`)
      : T(ids.length > 1 ? `Đã duyệt ${ids.length} bài. Cảm ơn ${name}!` : `Đã duyệt. Cảm ơn ${name}!`, ids.length > 1 ? `${ids.length} posts approved. Thank you, ${name}!` : `Approved. Thank you, ${name}!`));
    void load();
  });

  const approveIdeas = (days: string[], key: string) => withName(async (name) => {
    if (!api.approveIdea) return;
    setBusy(key); setNote(null);
    let failed = 0;
    for (const d of days) { try { await api.approveIdea(d, name); } catch { failed++; } }
    setBusy(null); setArmedIdeas(false); setOpenDay(null);
    setNote(failed
      ? T(`${failed} ý tưởng chưa duyệt được, thử lại giúp em.`, `${failed} could not be approved — please try again.`)
      : T(days.length > 1 ? `Đã duyệt ${days.length} ý tưởng. Đội Lumio sẽ bắt đầu làm bài.` : 'Đã duyệt ý tưởng. Đội Lumio sẽ bắt đầu làm bài.', days.length > 1 ? `${days.length} ideas approved. The team will start on them.` : 'Idea approved. The team will start on it.'));
    void load();
  });
  const sendFix = (day: string) => withName(async (name) => {
    const text = fixText.trim();
    if (!api.changeIdea || !text) return;
    setBusy(`fix-${day}`); setNote(null);
    try {
      await api.changeIdea(day, text, name);
      setNote(T('Đã gửi góp ý. Đội Lumio sẽ sửa và gửi lại.', 'Sent. The team will revise it and send it back.'));
      setOpenDay(null); setFixing(false); setFixText('');
    } catch (e) { setNote(e instanceof Error ? e.message : 'error'); }
    setBusy(null);
    void load();
  });
  const openIdeaDay = (day: string, fix = false) => { setOpenId(null); setOpenDay(day); setFixing(fix); setFixText(''); };

  if (err) {
    return (
      <div style={{ padding: '48px 20px', textAlign: 'center', color: SOFT }}>
        <div style={{ fontSize: 15, lineHeight: 1.6, maxWidth: 420, margin: '0 auto' }}>{err}</div>
      </div>
    );
  }
  if (!feed || !month) return <div style={{ padding: 40, textAlign: 'center', color: SOFT }}>{T('Đang tải…', 'Loading…')}</div>;

  const [yy, mm] = month.split('-').map(Number);
  const monthLabel = new Date(Date.UTC(yy, mm - 1, 15)).toLocaleDateString(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const need = counts.wait + ideasWaiting.length;
  const upcoming = posts.filter((p) => p.clientStatus !== 'posted' && p.clientStatus !== 'wait').sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
  const posted = posts.filter((p) => p.clientStatus === 'posted').sort((a, b) => b.scheduledAt.localeCompare(a.scheduledAt));
  const doneThisMonth = posts.filter((p) => p.clientStatus !== 'wait' && dayKeyIn(p.scheduledAt, tz).startsWith(month)).length;
  const allThisMonth = doneThisMonth + posts.filter((p) => p.clientStatus === 'wait' && dayKeyIn(p.scheduledAt, tz).startsWith(month)).length + ideasWaiting.filter((i) => i.day.startsWith(month)).length;
  const initials = feed.salonName.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || 'L';
  /** The phone's one-at-a-time queue: finished posts first, then ideas. */
  const queue: ({ kind: 'post'; p: ReviewPost } | { kind: 'idea'; i: PlanIdea })[] = [
    ...waiting.map((p) => ({ kind: 'post' as const, p })),
    ...ideasWaiting.map((i) => ({ kind: 'idea' as const, i })),
  ];
  const front = queue.length ? queue[Math.min(at, queue.length - 1)] : null;
  const postText = (p: ReviewPost) => p.message.trim() || T('(bài ảnh / video)', '(photo / video post)');

  const approveAllBtn = waiting.length > 1 && (
    <button type="button" disabled={busy !== null}
      onClick={() => { if (!armed) { setArmed(true); return; } approve(waiting.map((p) => p.id), 'all'); }}
      style={{ ...BTN, ...LINE_BTN, opacity: busy ? 0.6 : 1 }}>
      {busy === 'all' ? T('Đang duyệt…', 'Approving…')
        : armed ? T(`Bấm lần nữa để duyệt cả ${waiting.length} bài`, `Tap again to approve all ${waiting.length}`)
          : T(`Duyệt cả ${waiting.length} bài`, `Approve all ${waiting.length}`)}
    </button>
  );
  const approveIdeasBtn = ideasWaiting.length > 1 && (
    <button type="button" disabled={busy !== null}
      onClick={() => { if (!armedIdeas) { setArmedIdeas(true); return; } approveIdeas(ideasWaiting.map((i) => i.day), 'ideas'); }}
      style={{ ...BTN, ...LINE_BTN, opacity: busy ? 0.6 : 1 }}>
      {busy === 'ideas' ? T('Đang duyệt…', 'Approving…')
        : armedIdeas ? T(`Bấm lần nữa để duyệt cả ${ideasWaiting.length} ý tưởng`, `Tap again to approve all ${ideasWaiting.length} ideas`)
          : T(`Duyệt cả ${ideasWaiting.length} ý tưởng`, `Approve all ${ideasWaiting.length} ideas`)}
    </button>
  );

  const pill = (bg: string, ink: string, text: string) => <span style={{ fontSize: 12, fontWeight: 700, padding: '4px 10px', borderRadius: 999, background: bg, color: ink, whiteSpace: 'nowrap' }}>{text}</span>;
  /** rt395: the pillar, as a solid chip in its own colour. */
  const pillarChip = (i: PlanIdea) => i.pillar && (
    <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.04em', textTransform: 'uppercase', padding: '4px 10px', borderRadius: 999, background: toneOf(i).c, color: '#fff', minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{vi ? i.pillar.vi : i.pillar.en}</span>
  );
  /** rt395: which topics the month holds; tap one to see only its ideas. */
  const topicBar = pillars.filter((x) => x.wait > 0).length > 1 && (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
      <span style={{ ...LABEL, marginRight: 2 }}>{T('CHỦ ĐỀ THÁNG NÀY', 'TOPICS THIS MONTH')}</span>
      {[{ key: null as string | null, label: T('Tất cả', 'All'), n: ideasWaiting.length, c: SUN }, ...pillars.filter((x) => x.wait > 0).map((x) => ({ key: x.key as string | null, label: vi ? x.vi : x.en, n: x.wait, c: x.c }))].map((x) => {
        const on = topicF === x.key;
        return (
          <button key={x.key ?? 'all'} type="button" aria-pressed={on} onClick={() => setTopicF(x.key)}
            style={{ font: 'inherit', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 36, padding: '0 12px', borderRadius: 999, fontSize: 13, fontWeight: 600, border: `1px solid ${on ? INK : LINE_STRONG}`, background: on ? INK : PAPER, color: on ? '#fff' : INK }}>
            <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: '50%', background: x.c, flex: 'none' }} />{x.label} · {x.n}
          </button>
        );
      })}
    </div>
  );
  /** A big picture of the post — a video shows its first frame (metadata only, no autoplay). */
  const media = (p: ReviewPost, h: number | string) => {
    const first = p.media[0];
    return (
      <span style={{ position: 'relative', display: 'block', width: '100%', height: h, background: '#ebe8e2', overflow: 'hidden' }}>
        {first?.kind === 'video'
          ? <video src={`${first.url}#t=0.5`} preload="metadata" muted playsInline style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
          : first
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={first.url} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
            : <span style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: SOFT, fontSize: 14 }}>{T('Bài chữ', 'Text post')}</span>}
        {first && <span style={{ position: 'absolute', left: 8, bottom: 8, fontSize: 12, fontWeight: 700, padding: '3px 8px', borderRadius: 6, background: 'rgba(28,31,36,.72)', color: '#fff' }}>
          {first.kind === 'video' ? `▶ ${T('Video', 'Video')}` : p.media.length > 1 ? T(`Ảnh · ${p.media.length} tấm`, `${p.media.length} photos`) : T('Ảnh', 'Photo')}
        </span>}
      </span>
    );
  };

  // ---------------------------------------------------------------- header
  const shownTabs = TABS.filter((k) => (k === 'ads' ? !!ads : k === 'eval' ? !!evalData : k === 'report' ? !!api.report : k === 'growth' ? !!api.growth : true));
  const header = (
    <div style={{ background: PAPER, borderBottom: `1px solid ${LINE}` }}>
      <div style={{ background: INK, color: '#fff' }}>
      <div style={{ maxWidth: WIDE, margin: '0 auto', padding: phone ? '12px 16px' : '16px 24px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: phone ? 12 : 16 }}>
          <span aria-hidden="true" style={{ width: phone ? 40 : 48, height: phone ? 40 : 48, flex: 'none', borderRadius: '50%', background: BRAND, color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: phone ? 14 : 18 }}>{initials}</span>
          <div style={{ minWidth: 0, marginRight: 'auto' }}>
            <h1 style={{ margin: 0, fontSize: phone ? 18 : 22, fontWeight: 700, lineHeight: 1.2, overflowWrap: 'anywhere' }}>{feed.salonName}</h1>
            <div style={{ fontSize: phone ? 13 : 14, color: '#fff', opacity: 0.78, marginTop: 2 }}>{T(`Kế hoạch nội dung ${monthLabel}`, `Content plan · ${monthLabel}`)}{phone ? '' : T(' · do Lumio Agency thực hiện', ' · by Lumio Agency')}</div>
          </div>
          {!phone && ads && (ads.staffName || ads.staffPhone) && (
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: 13, color: '#fff', opacity: 0.78 }}>{T('Chuyên viên phụ trách', 'Your specialist')}</div>
              <div style={{ fontSize: 15, fontWeight: 600 }}>{[ads.staffName, ads.staffPhone].filter(Boolean).join(' · ')}</div>
            </div>
          )}
          {langToggle && <span style={{ background: PAPER, color: INK, borderRadius: 10, padding: 2, display: 'inline-flex' }}>{langToggle}</span>}
        </div>
      </div>
      </div>
      {/* the month's mix of topics, as one strip */}
      <div aria-hidden="true" style={{ display: 'flex', height: phone ? 5 : 6 }}>
        {(pillars.length ? pillars : [{ key: 'x', n: 1, c: ACCENT }]).map((x) => <span key={x.key} style={{ flex: x.n, background: x.c }} />)}
      </div>
      <div style={{ maxWidth: WIDE, margin: '0 auto', padding: phone ? '0 16px' : '0 24px' }}>

        {!phone && (
          need > 0 ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 28, marginTop: 20, padding: '20px 24px', borderRadius: 16, background: SUN, color: INK }}>
              <div style={{ marginRight: 'auto', minWidth: 0 }}>
                <div style={{ fontSize: 22, fontWeight: 700 }}>{T(`Có ${need} việc chờ anh/chị xem`, `${need} things waiting for you`)}</div>
                <div style={{ fontSize: 14, color: INK, opacity: 0.8, marginTop: 4 }}>
                  {[counts.wait ? T(`${counts.wait} bài đã làm xong chờ duyệt đăng`, `${counts.wait} finished post(s) to approve`) : '', ideasWaiting.length ? T(`${ideasWaiting.length} ý tưởng cho các ngày tới`, `${ideasWaiting.length} idea(s) for the days ahead`) : ''].filter(Boolean).join(' · ')}.{' '}
                  {T('Bài nào chưa duyệt sẽ không được đăng.', 'Nothing goes out until you approve it.')}
                </div>
              </div>
              {allThisMonth > 0 && (
                <div style={{ width: 200, flex: 'none' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: INK }}><span>{T('Tháng này', 'This month')}</span><b style={{ color: INK }}>{doneThisMonth}/{allThisMonth} {T('đã xong', 'done')}</b></div>
                  <div style={{ height: 8, borderRadius: 99, background: 'rgba(27,19,64,.16)', marginTop: 6, overflow: 'hidden' }}><div style={{ width: `${Math.round((doneThisMonth / allThisMonth) * 100)}%`, height: '100%', background: INK }} /></div>
                </div>
              )}
              <button type="button" onClick={() => { setTab('todo'); window.scrollTo({ top: 0, behavior: 'smooth' }); }} style={{ ...BTN, ...NAVY_BTN, minHeight: 50 }}>{T('Bắt đầu duyệt →', 'Start reviewing →')}</button>
            </div>
          ) : (
            <div style={{ marginTop: 20, padding: '16px 22px', borderRadius: 14, background: '#e8f4ec', border: '1px solid #b9dcc6', fontSize: 16, fontWeight: 600 }}>
              {T('Không còn gì chờ duyệt. Cảm ơn anh/chị!', 'Nothing is waiting for you. Thank you!')}
            </div>
          )
        )}

        {!phone && (
          <div role="tablist" style={{ display: 'flex', gap: 28, marginTop: 14 }}>
            {shownTabs.map((k) => {
              const n = k === 'todo' ? need : k === 'hot' ? hot : 0;
              return (
                <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => pick(k)}
                  style={{ minHeight: 48, padding: '0 2px', border: 0, borderBottom: `3px solid ${tab === k ? ACCENT : 'transparent'}`, background: 'transparent', color: tab === k ? INK : SOFT, font: 'inherit', fontSize: 15, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8 }}>
                  {tabLabel(k)}
                  {n > 0 && <span style={{ fontSize: 12, fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: '#ffe3dc', color: INK }}>{n}</span>}
                  {k === 'ads' && ads && !ads.decision && <span style={{ fontSize: 12, fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: '#fff1b8', color: INK }}>{T('Mới', 'New')}</span>}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
  function tabLabel(k: typeof TABS[number]) {
    if (k === 'eval') return T(phone ? 'Đánh giá' : 'Đánh giá & kế hoạch', phone ? 'Review' : 'Assessment & plan');
    if (k === 'report') return T('Báo cáo', 'Report');
    if (k === 'growth') return T(phone ? 'Tăng trưởng' : 'Sổ tăng trưởng', phone ? 'Growth' : 'Growth book');
    return k === 'todo' ? T(phone ? 'Duyệt' : 'Cần duyệt', phone ? 'Review' : 'To approve')
      : k === 'cal' ? T(phone ? 'Lịch' : 'Lịch tháng', phone ? 'Calendar' : 'Calendar')
        : k === 'hot' ? T(phone ? 'Mẫu hot' : 'Mẫu đang hot', 'Trending')
          : T('Quảng cáo', 'Ads');
  }

  // ---------------------------------------------------------------- the to-approve tab, laptop
  const postCard = (p: ReviewPost) => {
    const t = TONE[p.clientStatus];
    return (
      <div key={p.id} style={{ ...CARD, display: 'flex', gap: 20, padding: 16 }}>
        <button type="button" onClick={() => setOpenId(p.id)} aria-label={T('Xem bài đầy đủ', 'Open the post')} style={{ flex: 'none', width: 176, height: 220, padding: 0, border: 0, borderRadius: 10, overflow: 'hidden', cursor: 'pointer', background: 'none' }}>{media(p, 220)}</button>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {pill(t.wash, t.ink, vi ? t.vi : t.en)}
            <Nets channels={p.channels} />
          </div>
          <div style={{ fontSize: 18, fontWeight: 700, marginTop: 12 }}>{fmtDay(p.scheduledAt)} · {fmtTime(p.scheduledAt)}</div>
          <div style={{ fontSize: 15, lineHeight: 1.6, color: '#30343a', marginTop: 6, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{postText(p)}</div>
          <div style={{ display: 'flex', gap: 10, marginTop: 'auto', paddingTop: 14, flexWrap: 'wrap' }}>
            {p.clientStatus === 'wait' && <button type="button" disabled={busy !== null} onClick={() => approve([p.id], p.id)} style={{ ...BTN, ...DARK_BTN, opacity: busy ? 0.6 : 1 }}>{busy === p.id ? '…' : `✓ ${T('Duyệt đăng', 'Approve')}`}</button>}
            {p.clientStatus === 'wait' && <button type="button" onClick={() => setOpenId(p.id)} style={{ ...BTN, ...LINE_BTN }}>{T('Cần sửa', 'Needs a change')}</button>}
            <button type="button" onClick={() => setOpenId(p.id)} style={{ ...BTN, border: 0, background: 'transparent', color: SOFT, textDecoration: 'underline' }}>{T('Xem bài đầy đủ', 'Open the post')}</button>
          </div>
        </div>
      </div>
    );
  };
  const ideaTile = (i: PlanIdea) => {
    const t = IDEA_TONE[i.status];
    const pt = toneOf(i);
    const date = dayKeyAsDate(i.day).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'numeric', timeZone: 'UTC' });
    return (
      <div key={`idea-${i.day}`} style={{ ...CARD, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
        {/* rt395: the pillar leads the card, in its own colour */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '10px 14px', background: pt.tint }}>
          {pillarChip(i) || pill(t.wash, t.ink, vi ? t.vi : t.en)}
          <span style={{ fontSize: 13, fontWeight: 700, color: INK, whiteSpace: 'nowrap' }}>{date}</span>
        </div>
        <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', fontSize: 13, color: SOFT }}>
            {i.pillar && pill(t.wash, t.ink, vi ? t.vi : t.en)}
            {i.format && <span style={{ fontWeight: 600 }}>{vi ? i.format.vi : i.format.en}</span>}
            <Nets channels={i.air} />
          </div>
          <button type="button" onClick={() => openIdeaDay(i.day)} style={{ font: 'inherit', color: INK, background: 'none', border: 0, padding: 0, textAlign: 'left', cursor: 'pointer' }}>
            <div style={{ fontSize: 16, fontWeight: 700, lineHeight: 1.4, overflowWrap: 'anywhere' }}>{i.topic || i.detail}</div>
            {i.topic && i.detail && <div style={{ fontSize: 14, lineHeight: 1.55, color: SOFT, marginTop: 4, display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{i.detail}</div>}
          </button>
          {i.status === 'wait' && (
            <div style={{ display: 'flex', gap: 8, marginTop: 'auto', paddingTop: 4, flexWrap: 'wrap' }}>
              <button type="button" disabled={busy !== null} onClick={() => approveIdeas([i.day], i.day)} style={{ ...BTN, ...DARK_BTN, minHeight: 42, fontSize: 14, flex: 1, opacity: busy ? 0.6 : 1 }}>{busy === i.day ? '…' : `✓ ${T('Duyệt', 'Approve')}`}</button>
              <button type="button" onClick={() => openIdeaDay(i.day, true)} style={{ ...BTN, ...LINE_BTN, minHeight: 42, fontSize: 14 }}>{T('Đổi ý tưởng', 'Change it')}</button>
            </div>
          )}
        </div>
      </div>
    );
  };
  const compactRow = (p: ReviewPost) => {
    const t = TONE[p.clientStatus];
    return (
      <button key={p.id} type="button" onClick={() => setOpenId(p.id)} style={{ ...CARD, font: 'inherit', color: INK, width: '100%', textAlign: 'left', cursor: 'pointer', display: 'flex', gap: 12, alignItems: 'center', padding: 10, borderColor: t.bar }}>
        <PostThumb media={p.media} w={56} h={70} vi={vi} />
        <span style={{ minWidth: 0, flex: 1 }}>
          <span style={{ display: 'block', fontSize: 13, fontWeight: 700, color: t.ink }}>{vi ? t.vi : t.en} · {fmtTime(p.scheduledAt)}</span>
          <span style={{ display: 'block', fontSize: 15, lineHeight: 1.45, marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{titleOf(p) || T('(bài ảnh / video)', '(photo / video post)')}</span>
        </span>
        <span aria-hidden="true" style={{ color: '#9a9a94', fontSize: 20 }}>›</span>
      </button>
    );
  };

  const miniMonth = (
    <div style={{ ...CARD, padding: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <b style={{ fontSize: 15, textTransform: 'capitalize' }}>{monthLabel}</b>
        <button type="button" onClick={() => setTab('cal')} style={{ border: 0, background: 'none', color: SOFT, fontSize: 13, textDecoration: 'underline', cursor: 'pointer', minHeight: 32, font: 'inherit' }}>{T('Xem lịch', 'Open calendar')}</button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4, marginTop: 10, textAlign: 'center', fontSize: 12 }}>
        {monthCells(month).map((k, i) => {
          const first = k ? (byDay.get(k) ?? [])[0] : undefined;
          const idea = k ? ideaByDay.get(k) : undefined;
          const dot = first ? DOT[first.clientStatus] : idea ? toneOf(idea).c : 'transparent';
          return (
            <div key={k ?? `x${i}`} style={{ height: 34, borderRadius: 6, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, background: k === today ? INK : 'transparent', color: k === today ? '#fff' : '#30343a', fontWeight: k === today ? 700 : 500 }}>
              {k ? Number(k.slice(8)) : ''}<span style={{ width: 5, height: 5, borderRadius: '50%', background: dot }} />
            </div>
          );
        })}
      </div>
      <div style={{ display: 'flex', gap: 12, marginTop: 10, fontSize: 12, color: SOFT, flexWrap: 'wrap' }}>
        <span><Dot c={DOT.wait} /> {T('chờ duyệt', 'to approve')}</span><span><Dot c={DOT.approved} /> {T('sẽ đăng', 'will post')}</span><span><Dot c={DOT.posted} /> {T('đã đăng', 'posted')}</span>
        {pillars.length === 0 && <span><Dot c={NO_PILLAR.c} /> {T('ý tưởng', 'idea')}</span>}
      </div>
      {pillars.length > 0 && (
        <div style={{ display: 'flex', gap: '4px 12px', marginTop: 8, paddingTop: 8, borderTop: `1px solid ${LINE}`, fontSize: 12, color: SOFT, flexWrap: 'wrap' }}>
          {pillars.map((x) => <span key={x.key}><Dot c={x.c} /> {vi ? x.vi : x.en}</span>)}
        </div>
      )}
    </div>
  );

  const todoLaptop = (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 340px', gap: 28, alignItems: 'start' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
        {need === 0 && <div style={EMPTY}>{T('Không còn gì chờ duyệt. Bài sắp đăng nằm bên dưới và trong Lịch tháng.', 'Nothing waiting. Coming-up posts are below and in the calendar.')}</div>}
        {waiting.length > 0 && <div style={SECTION}>{T('BÀI ĐÃ LÀM XONG · CHỜ DUYỆT ĐĂNG', 'FINISHED POSTS · WAITING FOR YOUR YES')}</div>}
        {waiting.map(postCard)}
        {approveAllBtn && <div style={{ display: 'flex', justifyContent: 'flex-end' }}>{approveAllBtn}</div>}
        {ideasWaiting.length > 0 && <div style={{ ...SECTION, marginTop: 12 }}>{T('Ý TƯỞNG CHO CÁC NGÀY TỚI · DUYỆT TRƯỚC KHI LÀM BÀI', 'IDEAS FOR THE DAYS AHEAD · APPROVE BEFORE WE MAKE THEM')}</div>}
        {ideasWaiting.length > 0 && topicBar}
        {ideasWaiting.length > 0 && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 14 }}>{ideasWaiting.filter((i) => !topicF || (i.pillar && (i.pillar.en || i.pillar.vi) === topicF)).map(ideaTile)}</div>}
        {approveIdeasBtn && <div style={{ display: 'flex', justifyContent: 'flex-end' }}>{approveIdeasBtn}</div>}
        {(upcoming.length > 0 || ideasOther.length > 0) && <div style={{ ...SECTION, marginTop: 12 }}>{T('ĐANG LÀM · SẮP ĐĂNG', 'IN PROGRESS · COMING UP')}</div>}
        {upcoming.length > 0 && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 10 }}>{upcoming.map(compactRow)}</div>}
        {ideasOther.length > 0 && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 14 }}>{ideasOther.map(ideaTile)}</div>}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, position: 'sticky', top: 16 }}>
        {miniMonth}
        {hot > 0 && (
          <div style={{ ...CARD, padding: 16, background: INK, color: '#fff', borderColor: INK }}>
            <b style={{ fontSize: 16 }}>{T('Mẫu đang hot', 'Trending now')}</b>
            <div style={{ fontSize: 13, color: '#fff', opacity: 0.78, marginTop: 4, lineHeight: 1.5 }}>{T('Chọn mẫu ưng ý, đội Lumio làm theo cho tiệm.', 'Pick one you like — the team makes it for your salon.')}</div>
            {hotThumbs.some((h) => h.url) && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginTop: 10 }}>
                {hotThumbs.map((h, i) => (
                  <span key={i} style={{ position: 'relative', display: 'block', height: 96, borderRadius: 8, overflow: 'hidden', background: '#ebe8e2' }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {h.url && <img src={h.url} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />}
                    {h.views && <span style={{ position: 'absolute', left: 4, bottom: 4, fontSize: 11, fontWeight: 700, padding: '1px 5px', borderRadius: 4, background: 'rgba(28,31,36,.72)', color: '#fff' }}>▶ {h.views}</span>}
                  </span>
                ))}
              </div>
            )}
            <button type="button" onClick={() => setTab('hot')} style={{ ...BTN, width: '100%', marginTop: 12, minHeight: 40, background: PAPER, color: INK, border: 0 }}>{T(`Xem ${hot} mẫu`, `See all ${hot}`)}</button>
          </div>
        )}
        {ads && (
          <div style={{ ...CARD, padding: 16, background: SUN, color: INK, borderColor: SUN }}>
            <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.06em', opacity: 0.75 }}>{T('KẾ HOẠCH QUẢNG CÁO', 'AD PLAN')}{ads.decision ? '' : T(' · MỚI', ' · NEW')}</div>
            <div style={{ fontSize: 18, fontWeight: 700, marginTop: 6, lineHeight: 1.35 }}>{ads.title}</div>
            <div style={{ fontSize: 14, opacity: 0.8, marginTop: 6, lineHeight: 1.5 }}>
              {ads.decision?.choice === 'approve'
                ? (ads.decision.plan === 'foundation' ? T('Đã đồng ý làm phần nền trước.', 'Groundwork agreed.') : T(`Đã đồng ý chạy $${ads.decision.budget}/ngày.`, `Agreed at $${ads.decision.budget}/day.`))
                : ads.readiness && !ads.readiness.ready
                  ? T('Tiệm mình đang ở đâu, và việc cần làm trước khi chạy quảng cáo.', 'Where the salon stands, and what to fix before ads.')
                  : T(`Đã tối ưu xong · chạy đều $${ads.trial?.daily ?? 20} mỗi ngày.`, `All set up · $${ads.trial?.daily ?? 20} a day, every day.`)}
            </div>
            <button type="button" onClick={() => setTab('ads')} style={{ ...BTN, ...NAVY_BTN, marginTop: 12, minHeight: 40 }}>{T('Xem kế hoạch →', 'See the plan →')}</button>
          </div>
        )}
      </div>
    </div>
  );

  // ---------------------------------------------------------------- the to-approve tab, phone: one at a time
  const todoPhone = (
    <div>
      {!front ? (
        <>
          <div style={{ ...EMPTY, background: '#e8f4ec', borderColor: '#b9dcc6', color: INK }}>{T('Không còn gì chờ duyệt. Cảm ơn anh/chị!', 'Nothing is waiting for you. Thank you!')}</div>
          {upcoming.length > 0 && <div style={SECTION}>{T('SẮP ĐĂNG', 'COMING UP')}</div>}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>{upcoming.map(compactRow)}</div>
        </>
      ) : (
        <>
          {/* rt395: what waits, and the month's topics, before the first card */}
          <div style={{ background: SUN, color: INK, borderRadius: 14, padding: '12px 14px', marginBottom: 12 }}>
            <div style={{ fontSize: 18, fontWeight: 700 }}>{T(`Có ${need} việc chờ anh/chị xem`, `${need} things waiting for you`)}</div>
            {allThisMonth > 0 && (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginTop: 6 }}><span>{T('Tháng này', 'This month')}</span><b>{doneThisMonth}/{allThisMonth} {T('đã xong', 'done')}</b></div>
                <div style={{ height: 8, borderRadius: 99, background: 'rgba(27,19,64,.16)', marginTop: 5, overflow: 'hidden' }}><div style={{ width: `${Math.round((doneThisMonth / allThisMonth) * 100)}%`, height: '100%', background: INK }} /></div>
              </>
            )}
          </div>
          {pillars.length > 1 && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 16 }}>
              {pillars.map((x) => (
                <span key={x.key} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 30, padding: '0 10px', borderRadius: 999, fontSize: 13, fontWeight: 600, background: PAPER, border: `1px solid ${LINE_STRONG}`, color: INK }}>
                  <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: '50%', background: x.c, flex: 'none' }} />{vi ? x.vi : x.en} · {x.n}
                </span>
              ))}
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <div style={{ fontSize: 18, fontWeight: 700 }}>{T('Anh/chị duyệt giúp em', 'Your review')}</div>
            <div style={{ fontSize: 14, color: SOFT }}><b style={{ color: INK }}>{Math.min(at, queue.length - 1) + 1}</b> / {queue.length}</div>
          </div>
          <div style={{ display: 'flex', gap: 4, marginTop: 10 }}>
            {queue.map((_, k) => <span key={k} style={{ flex: 1, height: 4, borderRadius: 9, background: k <= Math.min(at, queue.length - 1) ? ACCENT : LINE_STRONG }} />)}
          </div>
          <div style={{ ...CARD, marginTop: 14, overflow: 'hidden', borderRadius: 16 }}>
            {front.kind === 'post' ? (
              <>
                <button type="button" onClick={() => setOpenId(front.p.id)} aria-label={T('Xem bài đầy đủ', 'Open the post')} style={{ display: 'block', width: '100%', padding: 0, border: 0, cursor: 'pointer', background: 'none' }}>{media(front.p, 'min(80vw, 330px)')}</button>
                <div style={{ padding: '14px 16px 16px' }}>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>{pill(TONE.wait.wash, TONE.wait.ink, T('Bài xong · chờ duyệt đăng', 'Finished · waiting for your yes'))}<Nets channels={front.p.channels} /></div>
                  <div style={{ fontSize: 18, fontWeight: 700, marginTop: 10 }}>{fmtDay(front.p.scheduledAt)} · {fmtTime(front.p.scheduledAt)}</div>
                  <div style={{ fontSize: 16, lineHeight: 1.6, color: '#30343a', marginTop: 6, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', display: '-webkit-box', WebkitLineClamp: 6, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{postText(front.p)}</div>
                </div>
              </>
            ) : (
              <>
                {/* rt395: the pillar is the first thing read, on its own colour */}
                <div style={{ padding: '14px 16px', background: toneOf(front.i).c, color: '#fff' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12, fontWeight: 700, letterSpacing: '.06em' }}><span>{front.i.pillar ? T('CHỦ ĐỀ', 'TOPIC') : T('Ý TƯỞNG', 'IDEA')}</span><span>{T('CHƯA CÓ ẢNH', 'NO PICTURE YET')}</span></div>
                  <div style={{ fontSize: 20, fontWeight: 700, marginTop: 2, overflowWrap: 'anywhere' }}>{front.i.pillar ? (vi ? front.i.pillar.vi : front.i.pillar.en) : T('Ý tưởng cho ngày này', 'An idea for this day')}</div>
                </div>
                <div style={{ padding: '14px 16px 16px' }}>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>{pill(IDEA_TONE.wait.wash, IDEA_TONE.wait.ink, T('Ý tưởng · chưa làm bài', 'Idea · not made yet'))}{front.i.format && <span style={{ fontSize: 13, fontWeight: 600, color: SOFT }}>{vi ? front.i.format.vi : front.i.format.en}</span>}<Nets channels={front.i.air} /></div>
                  <div style={{ fontSize: 18, fontWeight: 700, marginTop: 10 }}>{fmtIdeaDay(front.i.day)}</div>
                  {front.i.topic && <div style={{ fontSize: 16, fontWeight: 600, marginTop: 6, overflowWrap: 'anywhere' }}>{front.i.topic}</div>}
                  {front.i.detail && <div style={{ fontSize: 15, lineHeight: 1.6, color: '#30343a', marginTop: 6, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{front.i.detail}</div>}
                </div>
              </>
            )}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 14 }}>
            <button type="button" onClick={() => (front.kind === 'post' ? setOpenId(front.p.id) : openIdeaDay(front.i.day, true))} style={{ ...BTN, ...LINE_BTN, minHeight: 52, fontSize: 16 }}>{T('Cần sửa', 'Needs a change')}</button>
            <button type="button" disabled={busy !== null}
              onClick={() => (front.kind === 'post' ? approve([front.p.id], front.p.id) : approveIdeas([front.i.day], front.i.day))}
              style={{ ...BTN, ...DARK_BTN, minHeight: 52, fontSize: 16, opacity: busy ? 0.6 : 1 }}>
              {busy ? '…' : `✓ ${front.kind === 'post' ? T('Duyệt đăng', 'Approve') : T('Duyệt ý tưởng', 'Approve idea')}`}
            </button>
          </div>
          {queue.length > 1 && (
            <button type="button" onClick={() => setAt((Math.min(at, queue.length - 1) + 1) % queue.length)} style={{ display: 'block', margin: '10px auto 0', border: 0, background: 'none', color: SOFT, fontSize: 14, textDecoration: 'underline', minHeight: 40, cursor: 'pointer', font: 'inherit' }}>{T('Để sau, xem bài tiếp', 'Later — show the next one')}</button>
          )}
        </>
      )}
    </div>
  );

  // ---------------------------------------------------------------- calendar
  const calCell = (p: ReviewPost) => {
    const t = TONE[p.clientStatus];
    return (
      <button key={p.id} type="button" onClick={() => { setOpenDay(null); setOpenId(p.id); }}
        style={{ font: 'inherit', color: INK, textAlign: 'left', cursor: 'pointer', width: '100%', minWidth: 0, display: 'flex', gap: 6, alignItems: 'center', marginTop: 6, padding: 4, borderRadius: 8, border: `1px solid ${t.bar}`, background: PAPER, boxShadow: openId === p.id ? `0 0 0 2px ${t.ink}` : undefined }}>
        <PostThumb media={p.media} w={34} h={42} radius={6} vi={vi} />
        <span style={{ minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 12, fontWeight: 700, color: t.ink }}>{vi ? t.vi : t.en}</span>
          <span style={{ display: 'block', fontSize: 12, color: SOFT, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{fmtTime(p.scheduledAt)} · {titleOf(p) || T('bài ảnh / video', 'photo / video')}</span>
        </span>
      </button>
    );
  };
  const ideaCell = (i: PlanIdea) => {
    const t = IDEA_TONE[i.status];
    const pt = toneOf(i);
    return (
      <button key={`idea-${i.day}`} type="button" onClick={() => openIdeaDay(i.day)}
        style={{ font: 'inherit', color: INK, textAlign: 'left', cursor: 'pointer', width: '100%', minWidth: 0, display: 'block', marginTop: 6, padding: '5px 7px', borderRadius: 8, border: `1px ${i.status === 'wait' ? 'dashed' : 'solid'} ${pt.c}`, background: pt.tint, boxShadow: openDay === i.day ? `0 0 0 2px ${pt.c}` : undefined }}>
        <span style={{ display: 'block', fontSize: 12, fontWeight: 700, color: i.pillar ? pt.c : t.ink, textTransform: i.pillar ? 'uppercase' : undefined, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{i.pillar ? (vi ? i.pillar.vi : i.pillar.en) : (vi ? t.vi : t.en)}</span>
        <span style={{ fontSize: 12, lineHeight: 1.3, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>{i.topic || i.detail}</span>
      </button>
    );
  };
  const calLaptop = (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14, flexWrap: 'wrap' }}>
        <button type="button" onClick={() => setYm(shiftYm(month, -1))} aria-label={T('Tháng trước', 'Previous month')} style={NAV}>‹</button>
        <b style={{ fontSize: 20, textTransform: 'capitalize' }}>{monthLabel}</b>
        <button type="button" onClick={() => setYm(shiftYm(month, 1))} aria-label={T('Tháng sau', 'Next month')} style={NAV}>›</button>
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 14, fontSize: 13, color: SOFT, flexWrap: 'wrap' }}>
          <span><Dot c={DOT.wait} /> {T('chờ duyệt', 'to approve')}</span><span><Dot c={DOT.approved} /> {T('sẽ đăng', 'will post')}</span><span><Dot c={DOT.posted} /> {T('đã đăng', 'posted')}</span>
          {pillars.map((x) => <span key={x.key}><Dot c={x.c} /> {vi ? x.vi : x.en}</span>)}
        </span>
      </div>
      <div style={{ ...CARD, overflow: 'hidden' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', background: '#f7f8fc', borderBottom: `1px solid ${LINE}` }}>
          {(vi ? ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'] : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']).map((d) => (
            <div key={d} style={{ padding: 10, fontSize: 13, fontWeight: 600, color: SOFT }}>{d}</div>
          ))}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))' }}>
          {monthCells(month).map((k, i) => (
            <div key={k ?? `x${i}`} style={{ minHeight: 118, minWidth: 0, padding: 8, borderRight: (i + 1) % 7 ? `1px solid ${LINE}` : 0, borderBottom: `1px solid ${LINE}`, background: k ? PAPER : '#f7f8fc' }}>
              {k && <span style={{ display: 'inline-grid', placeItems: 'center', minWidth: 24, height: 24, borderRadius: 99, fontSize: 13, fontWeight: k === today ? 700 : 500, color: k === today ? '#fff' : SOFT, background: k === today ? INK : 'transparent' }}>{Number(k.slice(8))}</span>}
              {k && (byDay.get(k) ?? []).map(calCell)}
              {k && ideaByDay.has(k) && ideaCell(ideaByDay.get(k)!)}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
  const agenda = [
    ...[...waiting, ...upcoming].map((p) => ({ day: dayKeyIn(p.scheduledAt, tz), sort: p.scheduledAt, el: compactRow(p) })),
    ...ideas.map((i) => ({ day: i.day, sort: i.day, el: <div key={`idea-${i.day}`}>{ideaTile(i)}</div> })),
  ].sort((a, b) => a.sort.localeCompare(b.sort));
  const calPhone = (
    <div>
      {agenda.length === 0 && <div style={EMPTY}>{T('Chưa có gì cho các ngày tới.', 'Nothing planned yet.')}</div>}
      {agenda.map((x, i) => (
        <div key={i}>
          {(i === 0 || agenda[i - 1].day !== x.day) && <div style={SECTION}>{fmtIdeaDay(x.day).toUpperCase()}</div>}
          <div style={{ marginBottom: 8 }}>{x.el}</div>
        </div>
      ))}
      {posted.length > 0 && <div style={{ ...SECTION, marginTop: 22 }}>{T(`ĐÃ ĐĂNG (${posted.length})`, `POSTED (${posted.length})`)}</div>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>{posted.map(compactRow)}</div>
    </div>
  );

  return (
    <div style={{ minHeight: '100vh', background: BG, color: INK, paddingBottom: phone ? 76 : 0 }}>
      {header}
      <div style={{ maxWidth: WIDE, margin: '0 auto', padding: phone ? '16px 16px 24px' : '26px 24px 60px' }}>
        {note && <div role="status" style={{ marginBottom: 14, padding: '10px 14px', borderRadius: 10, fontSize: 15, background: '#e8f4ec', border: '1px solid #b9dcc6' }}>{note}</div>}
        {tab === 'eval' && evalData && <EvalView data={evalData.eval} prices={evalData.prices} priceNote={evalData.priceNote} updatedAt={evalData.updatedAt} vi={vi} phone={phone} onReport={api.report ? () => { pick('report'); window.scrollTo({ top: 0 }); } : undefined} />}
        {tab === 'report' && api.report && <SeoReport load={api.report} bare />}
        {tab === 'growth' && api.growth && <GrowthBook load={api.growth} bare />}
        {tab === 'todo' && (phone ? todoPhone : todoLaptop)}
        {tab === 'cal' && (phone ? calPhone : calLaptop)}
        {/* Mounted always (hidden off its tab), so the counts for the tabs and the teaser are known. */}
        {samplesApi && (
          <div hidden={tab !== 'hot'}>
            <TrendSamples api={samplesApi!} vi={vi} withName={withName} onLoaded={onHot} />
          </div>
        )}
        {adsApi && (
          <div hidden={tab !== 'ads'}>
            <AdsProposal api={adsApi} vi={vi} withName={withName} onLoaded={onAds} startOpen wide={!phone} />
          </div>
        )}
        <div style={{ marginTop: 40, paddingTop: 16, borderTop: `1px solid ${LINE}`, display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', fontSize: 13, color: '#7a7d83' }}>
          <span>{T(`Link riêng của ${feed.salonName} · không cần đăng nhập`, `${feed.salonName}'s own link · no login needed`)}</span>
          <span>{phone && ads?.staffName ? `${ads.staffName}${ads.staffPhone ? ` · ${ads.staffPhone}` : ''} · ` : ''}Lumio Agency</span>
        </div>
      </div>

      {phone && (
        <nav aria-label={T('Các mục', 'Sections')} style={{ position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 150, display: 'flex', background: PAPER, borderTop: `1px solid ${LINE}`, paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
          {shownTabs.map((k) => {
            const n = k === 'todo' ? need : k === 'hot' ? hot : 0;
            const on = tab === k;
            return (
              <button key={k} type="button" aria-current={on ? 'page' : undefined} onClick={() => { pick(k); window.scrollTo({ top: 0 }); }}
                style={{ flex: 1, minHeight: 60, border: 0, background: 'transparent', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 3, font: 'inherit', fontSize: 12, fontWeight: 600, color: on ? ACCENT : SOFT, cursor: 'pointer' }}>
                <span style={{ minWidth: 22, height: 22, padding: '0 6px', borderRadius: 99, display: 'grid', placeItems: 'center', fontSize: 13, fontWeight: 700, background: on ? ACCENT : '#eceef6', color: on ? '#fff' : INK }}>
                  {k === 'todo' ? need : k === 'hot' ? (hot || '★') : k === 'cal' ? '▦' : k === 'eval' ? '✓' : k === 'report' ? '≡' : k === 'growth' ? '↗' : '$'}
                </span>
                {tabLabel(k)}
              </button>
            );
          })}
        </nav>
      )}

      {open && (
        <>
          {!phone && <div onClick={() => setOpenId(null)} style={{ position: 'fixed', inset: 0, zIndex: 199, background: 'rgba(28,31,36,.4)' }} />}
          <PostReviewDetail
            key={open.id}
            p={open}
            feedMeta={{ pageName: feed.pageName, igUsername: feed.igUsername, salonName: feed.salonName }}
            api={api}
            vi={vi}
            fmtDay={fmtDay}
            fmtTime={fmtTime}
            variant={phone ? 'sheet' : 'drawer'}
            onClose={() => setOpenId(null)}
            onChanged={load}
          />
        </>
      )}

      {openIdea && (
        <>
          <div onClick={() => setOpenDay(null)} style={{ position: 'fixed', inset: 0, zIndex: 199, background: 'rgba(28,31,36,.4)' }} />
          <div role="dialog" aria-modal="true" aria-label={T('Ý tưởng của ngày', "The day's idea")} style={phone
            ? { position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 200, maxHeight: '88vh', overflowY: 'auto', background: PAPER, color: INK, borderTop: `1px solid ${LINE}`, borderRadius: '18px 18px 0 0', padding: 16, display: 'flex', flexDirection: 'column', gap: 11 }
            : { position: 'fixed', top: 0, right: 0, bottom: 0, zIndex: 200, width: 'min(440px, 100vw)', overflowY: 'auto', background: PAPER, color: INK, borderLeft: `1px solid ${LINE}`, padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <b style={{ fontSize: 18 }}>{fmtIdeaDay(openIdea.day)}</b>
              <span style={{ marginLeft: 'auto' }}>{pill(IDEA_TONE[openIdea.status].wash, IDEA_TONE[openIdea.status].ink, vi ? IDEA_TONE[openIdea.status].vi : IDEA_TONE[openIdea.status].en)}</span>
              <button type="button" onClick={() => setOpenDay(null)} aria-label={T('Đóng', 'Close')} style={{ ...NAV, border: 'none', background: 'transparent' }}>✕</button>
            </div>
            <div style={{ fontSize: 14, color: SOFT, lineHeight: 1.55 }}>
              {openIdea.status === 'wait' && T('Mới là ý tưởng, chưa có ảnh / video. Anh/chị duyệt xong đội Lumio mới làm bài, và bài làm xong vẫn gửi anh/chị xem lần nữa trước khi đăng.', 'This is an idea — no picture or video yet. Once you approve it the team makes the post, and you see the finished post again before it goes out.')}
              {openIdea.status === 'making' && T(`Ý tưởng đã được duyệt${openIdea.by ? ` (${openIdea.by})` : ''}. Đội Lumio đang làm bài; bài xong sẽ hiện ở đây để anh/chị duyệt đăng.`, `Approved${openIdea.by ? ` (${openIdea.by})` : ''}. The team is making the post; it will show here for your final yes.`)}
              {openIdea.status === 'held' && T('Đội Lumio đang sửa theo góp ý của anh/chị và sẽ gửi lại.', 'The team is revising this from your note and will send it back.')}
            </div>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', fontSize: 13, color: SOFT }}>
              {pillarChip(openIdea)}
              {openIdea.format && <span>{vi ? openIdea.format.vi : openIdea.format.en}</span>}
              {openIdea.air.length > 0 && <><span>· {T('Đăng lên', 'Goes to')}:</span><Nets channels={openIdea.air} /></>}
            </div>
            {openIdea.topic && (
              <div>
                <div style={LABEL}>{T('CHỦ ĐỀ', 'TOPIC')}</div>
                <div style={{ fontSize: 18, fontWeight: 700, marginTop: 2, overflowWrap: 'anywhere' }}>{openIdea.topic}</div>
              </div>
            )}
            {openIdea.detail && (
              <div>
                <div style={LABEL}>{T('NỘI DUNG DỰ KIẾN', 'DRAFT CAPTION')}</div>
                <div style={{ fontSize: 15, lineHeight: 1.6, marginTop: 3, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{openIdea.detail}</div>
              </div>
            )}
            {openIdea.note && (
              <div style={{ fontSize: 14, lineHeight: 1.5, padding: '10px 12px', borderRadius: 10, border: `1px solid ${TONE.held.bar}`, background: TONE.held.wash }}>
                <b>{T('Góp ý đã gửi', 'Your note')}{openIdea.by ? ` (${openIdea.by})` : ''}:</b> {openIdea.note}
              </div>
            )}
            <span style={{ flexGrow: 1 }} />
            {fixing ? (
              <>
                <label htmlFor="idea-fix" style={LABEL}>{T('ANH/CHỊ MUỐN ĐỔI GÌ?', 'WHAT SHOULD CHANGE?')}</label>
                <textarea id="idea-fix" autoFocus value={fixText} onChange={(e) => setFixText(e.target.value)} maxLength={1000} rows={4}
                  placeholder={T('VD: đổi sang ưu đãi 15%, hoặc dời sang thứ Bảy', 'e.g. make it 15% off, or move it to Saturday')}
                  style={{ font: 'inherit', fontSize: 16, borderRadius: 10, border: `1px solid ${LINE_STRONG}`, background: PAPER, color: INK, padding: 10, resize: 'vertical' }} />
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" onClick={() => setFixing(false)} style={{ ...BTN, ...LINE_BTN, flex: 1 }}>{T('Thôi', 'Back')}</button>
                  <button type="button" disabled={!fixText.trim() || busy !== null} onClick={() => sendFix(openIdea.day)} style={{ ...BTN, ...DARK_BTN, flex: 2, opacity: fixText.trim() && !busy ? 1 : 0.5 }}>
                    {busy === `fix-${openIdea.day}` ? T('Đang gửi…', 'Sending…') : T('Gửi góp ý', 'Send the note')}
                  </button>
                </div>
              </>
            ) : openIdea.status !== 'making' ? (
              <>
                {openIdea.status === 'wait' && (
                  <button type="button" disabled={busy !== null} onClick={() => approveIdeas([openIdea.day], openIdea.day)} style={{ ...BTN, ...DARK_BTN, minHeight: 50, fontSize: 16, opacity: busy ? 0.6 : 1 }}>
                    {busy === openIdea.day ? T('Đang duyệt…', 'Approving…') : `✓ ${T('Duyệt ý tưởng này', 'Approve this idea')}`}
                  </button>
                )}
                <button type="button" onClick={() => setFixing(true)} style={{ ...BTN, ...LINE_BTN, minHeight: 48 }}>
                  {openIdea.status === 'held' ? T('Góp ý thêm', 'Add another note') : T('Cần sửa — ghi điều muốn đổi', 'Needs a change — say what')}
                </button>
              </>
            ) : null}
          </div>
        </>
      )}

      {ask && (
        <div role="dialog" aria-modal="true" style={{ position: 'fixed', inset: 0, zIndex: 300, background: 'rgba(28,31,36,.5)', display: 'grid', placeItems: 'center', padding: 16 }}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const n = nameDraft.trim();
              if (!n) return;
              try { window.localStorage.setItem(NAME_KEY, n); } catch { /* this session only */ }
              const run = ask.run; setAsk(null); run(n);
            }}
            style={{ width: '100%', maxWidth: 380, background: PAPER, color: INK, border: `1px solid ${LINE}`, borderRadius: 16, padding: 20, display: 'flex', flexDirection: 'column', gap: 10 }}
          >
            <label htmlFor="plan-approver" style={{ fontSize: 18, fontWeight: 700 }}>{T('Tên của anh/chị', 'Your name')}</label>
            <span style={{ fontSize: 14, color: SOFT, lineHeight: 1.5 }}>{T('Chỉ hỏi một lần trên máy này, để đội Lumio biết ai đã duyệt hoặc góp ý.', 'Asked once on this device, so the team knows who answered.')}</span>
            <input id="plan-approver" autoFocus value={nameDraft} onChange={(e) => setNameDraft(e.target.value)} maxLength={60} placeholder={T('VD: Chị Hằng', 'e.g. Hannah')}
              style={{ font: 'inherit', fontSize: 16, minHeight: 46, borderRadius: 10, border: `1px solid ${LINE_STRONG}`, background: PAPER, color: INK, padding: '0 12px' }} />
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" onClick={() => { setAsk(null); setArmed(false); }} style={{ ...BTN, ...LINE_BTN, flex: 1 }}>{T('Thôi', 'Cancel')}</button>
              <button type="submit" disabled={!nameDraft.trim()} style={{ ...BTN, ...DARK_BTN, flex: 1, opacity: nameDraft.trim() ? 1 : 0.5 }}>{T('Xác nhận', 'Continue')}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function Dot({ c }: { c: string }) {
  return <span aria-hidden="true" style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: c, marginRight: 2 }} />;
}

const TABS = ['eval', 'growth', 'todo', 'cal', 'hot', 'ads', 'report'] as const;
type TabKey = (typeof TABS)[number];
/**
 * rt395: a livelier page. Deep navy ink, a coral for the one action that
 * matters (approve), a sunny band for "things waiting", and one colour per
 * content pillar so the month's mix of topics reads at a glance.
 */
const BG = '#f3f5fb';
const PAPER = '#ffffff';
const INK = '#1b1340';
const SOFT = '#5a5680';
const LINE = '#e1e4f0';
const LINE_STRONG = '#cdd1e3';
const BRAND = '#d23a17';
/** The approve button: white reads on it at 4.5:1. */
const ACCENT = '#d23a17';
const SUN = '#ffd84d';
/** One colour per pillar, in the order the pillars first appear. `c` carries white text. */
const PILLAR_TONES = [
  { c: '#d23a17', tint: '#fff0ec' },
  { c: '#c2187a', tint: '#fdebf5' },
  { c: '#0a7f64', tint: '#e5f6f1' },
  { c: '#2f5fe0', tint: '#eaf0ff' },
  { c: '#a86400', tint: '#fff4dc' },
  { c: '#6d3fd1', tint: '#f1ebfd' },
] as const;
const NO_PILLAR = { c: '#5a5680', tint: '#eef0f7' } as const;
const WIDE = 1200;
const DOT: Record<PlanStatus, string> = { wait: '#d97706', approved: '#1f7a4d', held: '#c2410c', posted: '#9a9a94' };
const CARD: React.CSSProperties = { background: PAPER, border: `1px solid ${LINE}`, borderRadius: 14, boxSizing: 'border-box', boxShadow: '0 2px 10px rgba(27,19,64,.06)' };
const BTN: React.CSSProperties = { fontFamily: 'inherit', cursor: 'pointer', borderRadius: 10, fontSize: 15, fontWeight: 700, minHeight: 44, padding: '0 18px', boxSizing: 'border-box' };
const DARK_BTN: React.CSSProperties = { background: ACCENT, color: '#fff', border: 0 };
const NAVY_BTN: React.CSSProperties = { background: INK, color: '#fff', border: 0 };
const LINE_BTN: React.CSSProperties = { background: PAPER, color: INK, border: `1px solid ${LINE_STRONG}` };
const NAV: React.CSSProperties = { font: 'inherit', cursor: 'pointer', minWidth: 40, minHeight: 40, borderRadius: 10, border: `1px solid ${LINE_STRONG}`, background: PAPER, color: INK, fontSize: 16 };
const EMPTY: React.CSSProperties = { padding: '28px 16px', textAlign: 'center', color: SOFT, background: PAPER, border: `1px solid ${LINE}`, borderRadius: 14, marginBottom: 10, fontSize: 15 };
const LABEL: React.CSSProperties = { fontSize: 12, fontWeight: 700, letterSpacing: 0.5, color: SOFT };
const SECTION: React.CSSProperties = { fontSize: 13, fontWeight: 700, letterSpacing: '.06em', color: SOFT, margin: '14px 2px 8px' };
