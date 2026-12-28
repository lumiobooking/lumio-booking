'use client';

/**
 * rt687 — THE PLAN'S DAY, LEAN. What a Lumio staff sees first when they press a day on the plan: where the day stands,
 * the post (if there is one), and ONE main button for the next thing to do. Everything rarely used is folded away
 * below it by the drawer (PlanSheet's DayPanel).
 *
 * rt718: the button lives in PlanDayBar at the foot of the drawer, always in sight. Standing up here it was gone the
 * moment a person scrolled down to write the topic and caption.
 *
 * It decides nothing: the buttons open the "Làm bài trong ngày" window or the post, which do the work.
 */
import { useEffect, useState, type CSSProperties } from 'react';
import { instantToWall } from '../lib/datetime';
import type { DayStep } from '../lib/plan-step';
import { leanBar, leanStage, type LeanAct } from '../lib/plan-lean';
import type { DayWorkApi, DayWorkView } from './PlanDayWork';

const CH: Record<string, string> = { facebook: 'Facebook', instagram: 'Instagram', google: 'Google', tiktok: 'TikTok' };
const pill = (bg: string, ink: string): CSSProperties => ({ padding: '5px 12px', borderRadius: 999, background: bg, color: ink, fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap' });
const main = (filled: boolean, off = false): CSSProperties => ({
  minHeight: 48, flex: '1 1 150px', padding: '0 12px', borderRadius: 12, border: `1px solid ${filled ? '#6366f1' : 'var(--c334155)'}`, background: filled ? '#6366f1' : 'transparent', color: filled ? '#fff' : 'var(--cf1f5f9)',
  fontSize: 15, fontWeight: 700, fontFamily: 'inherit', cursor: off ? 'default' : 'pointer', opacity: off ? 0.5 : 1,
});
const STAGE_EN: Record<string, string> = {
  'Chưa có bài': 'No post yet', 'Đã đăng': 'Posted', 'Đang đăng': 'Posting', 'Lỗi đăng': 'Failed', 'Đã lên lịch': 'Scheduled', 'Đã lên lịch · chờ tiệm xem': 'Scheduled · shop to see it',
  'Tiệm muốn sửa': 'Shop wants a change', 'Chờ anh/chị duyệt': 'Waiting for you', 'Bài chưa có hình': 'No picture yet',
};

export function PlanDayLean({ day, past, tz, vi, topic, post, st, api, onTopic, onTopicDone, onPicture }: {
  day: string; past: boolean; tz: string; vi: boolean;
  /** the day's idea as the drawer holds it */
  topic: string;
  post: { id: string; status: string; scheduledAt: string } | null;
  st: DayStep | null;
  api: DayWorkApi;
  onTopic: (v: string) => void;
  onTopicDone: () => void;
  /** whether the day's post has a picture yet — told once it is known, for the bar at the foot */
  onPicture: (has: boolean) => void;
}) {
  const T = (a: string, b: string) => (vi ? a : b);
  const [view, setView] = useState<DayWorkView | null>(null);
  useEffect(() => {
    let live = true;
    setView(null);
    if (post) api.load(day).then((v) => { if (live) { setView(v); onPicture(Boolean(v.post?.media[0])); } }).catch(() => undefined);
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day, post?.id, post?.status]);

  const p = view?.post ?? null;
  const lead = p?.media[0] ?? null;
  const stage = leanStage(st, Boolean(post), !post || !view ? true : Boolean(lead));
  const tone = { idle: pill('var(--c1e293b)', 'var(--c94a3b8)'), wait: pill('rgba(245,158,11,.16)', 'var(--ink-warn)'), good: pill('rgba(34,197,94,.14)', 'var(--ink-good)'), bad: pill('rgba(239,68,68,.14)', 'var(--ink-bad)') }[stage.tone];
  const when = post ? instantToWall(post.scheduledAt, tz).slice(11, 16) : '';
  const timed = stage.at >= 3 && when ? ` ${when}` : '';
  const steps = [T('Ý tưởng', 'Idea'), T('Máy làm bài', 'Made'), T('Duyệt', 'Approve'), stage.at === 3 ? T('Chờ giờ đăng', 'Waiting') : T('Đăng', 'Posted')];
  return (
    <div style={{ display: 'grid', gap: 12, padding: 14, borderRadius: 14, border: '1px solid var(--c334155)', background: 'var(--c0f172a)' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--c94a3b8)' }}>{T('Bài của ngày này', "This day's post")}</span>
        <span style={tone}>{T(stage.label, STAGE_EN[stage.label] ?? stage.label)}{timed}</span>
      </div>

      {!post ? (
        !past && (
          <label style={{ display: 'grid', gap: 6, fontSize: 12, fontWeight: 600, color: 'var(--c94a3b8)' }}>
            {T('Ý tưởng của ngày (sửa được)', "The day's idea (editable)")}
            <input type="text" value={topic} maxLength={200} placeholder={T('Một dòng: bài này nói về gì', 'One line: what the post is about')} onChange={(e) => onTopic(e.target.value)} onBlur={onTopicDone}
              style={{ minHeight: 44, borderRadius: 10, border: '1px solid var(--c334155)', background: 'var(--c111827)', color: 'var(--cf1f5f9)', padding: '0 12px', fontSize: 15, fontFamily: 'inherit' }} />
          </label>
        )
      ) : (
        <div style={{ display: 'flex', gap: 12 }}>
          <div style={{ flex: 'none', width: 84, height: 105, borderRadius: 10, overflow: 'hidden', background: 'var(--c1e293b)', display: 'grid', placeItems: 'center', fontSize: 12, color: 'var(--c94a3b8)', textAlign: 'center', padding: lead ? 0 : 6, boxSizing: 'border-box' }}>
            {lead ? (lead.kind === 'video' && !lead.poster ? '▶ clip' : <img src={lead.poster || lead.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />) : view ? T('Chưa có hình', 'No picture yet') : '…'}
          </div>
          <div style={{ minWidth: 0, display: 'grid', gap: 4, alignContent: 'start' }}>
            <div style={{ fontSize: 15, fontWeight: 700, lineHeight: 1.35, color: 'var(--cf1f5f9)', overflowWrap: 'anywhere' }}>{topic || T('Bài của ngày này', "This day's post")}</div>
            {p && <div style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--ccbd5e1)', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', overflowWrap: 'anywhere' }}>{p.message.split(/\n[─—-]{5,}/)[0]}</div>}
            {p && <div style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{p.channels.map((c) => CH[c] ?? c).join(' · ')}{when ? ` · ${stage.at >= 3 ? '' : T('dự kiến ', 'planned ')}${when}` : ''}</div>}
          </div>
        </div>
      )}

      {post && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 6 }}>
          {steps.map((s, i) => {
            const doneStep = i < stage.at || stage.at === 4;
            const now = i === stage.at && stage.at < 4;
            return (
              <div key={s} aria-current={now ? 'step' : undefined} style={{ padding: '8px 4px', borderRadius: 8, textAlign: 'center', fontSize: 12, fontWeight: 700, lineHeight: 1.3,
                background: now ? '#6366f1' : doneStep ? 'rgba(34,197,94,.14)' : 'var(--c1e293b)', color: now ? '#fff' : doneStep ? 'var(--ink-good)' : 'var(--c94a3b8)' }}>{s}</div>
            );
          })}
        </div>
      )}

    </div>
  );
}

/** rt718: the foot of the day — when the post goes out and the button that schedules it. Always in sight, however far down the person is writing. */
export function PlanDayBar({ day, past, tz, vi, post, st, hasPicture, can, onAct }: {
  day: string; past: boolean; tz: string; vi: boolean;
  post: { id: string; status: string; scheduledAt: string } | null;
  st: DayStep | null; hasPicture: boolean;
  /** the idea has words and a network: enough to be written by hand */
  can: boolean;
  onAct: (act: LeanAct) => void | Promise<void>;
}) {
  const say = (x: { vi: string; en: string }) => (vi ? x.vi : x.en);
  const wall = post ? instantToWall(post.scheduledAt, tz) : '';
  const on = wall.slice(0, 10) || day;
  const bar = leanBar({ stage: leanStage(st, Boolean(post), hasPicture), hasPost: Boolean(post), past, date: `${on.slice(8, 10)}/${on.slice(5, 7)}`, time: wall.slice(11, 16), can });
  return (
    <div style={{ padding: '10px 14px', paddingBottom: 'max(10px, env(safe-area-inset-bottom, 0px))', borderTop: '1px solid var(--line)', background: 'var(--c0f172a)', display: 'grid', gap: 8 }}>
      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--cf1f5f9)' }}>{say(bar.line)}</div>
      {(bar.main || bar.second) && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {bar.main && <button type="button" onClick={() => void onAct(bar.main!.act)} style={main(bar.main.filled)}>{say(bar.main.text)}</button>}
          {bar.second && <button type="button" disabled={bar.second.off} onClick={() => void onAct(bar.second!.act)} style={main(false, bar.second.off)}>{say(bar.second.text)}</button>}
        </div>
      )}
      {bar.second?.off && <div style={{ fontSize: 12, color: 'var(--ink-warn)' }}>{vi ? 'Muốn tự soạn: ghi chủ đề hoặc nội dung, và chọn ít nhất một kênh.' : 'To write it yourself: add a topic or caption, and pick a network.'}</div>}
    </div>
  );
}
