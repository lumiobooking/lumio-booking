'use client';

/**
 * rt687 — THE PLAN'S DAY, LEAN. What a Lumio staff sees first when they press a day on the plan: where the day stands,
 * the post (if there is one), and ONE main button for the next thing to do. Everything rarely used is folded away
 * below it by the drawer (PlanSheet's DayPanel).
 *
 *   no post yet            → the day's idea (editable) and "Máy tự làm bài ngày này"
 *   made, waiting for staff → the post in small, and "Xem trước và duyệt lịch đăng"
 *   approved / scheduled    → when it goes out, and "Xem bài, đổi giờ hoặc sửa"
 *   posted / failed         → "Xem bài đã đăng" / "Xem lỗi và đăng lại"
 *
 * It decides nothing: the buttons open the "Làm bài trong ngày" window or the post, which do the work.
 */
import { useEffect, useState, type CSSProperties } from 'react';
import { instantToWall } from '../lib/datetime';
import type { DayStep } from '../lib/plan-step';
import { leanStage } from '../lib/plan-lean';
import type { DayWorkApi, DayWorkView } from './PlanDayWork';

const CH: Record<string, string> = { facebook: 'Facebook', instagram: 'Instagram', google: 'Google', tiktok: 'TikTok' };
const pill = (bg: string, ink: string): CSSProperties => ({ padding: '5px 12px', borderRadius: 999, background: bg, color: ink, fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap' });
const main = (filled: boolean): CSSProperties => ({
  minHeight: 52, borderRadius: 12, border: '1px solid #6366f1', background: filled ? '#6366f1' : 'transparent', color: filled ? '#fff' : 'var(--cf1f5f9)',
  fontSize: 16, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer',
});

export function PlanDayLean({ day, past, tz, topic, post, st, api, onTopic, onTopicDone, onOpenPost }: {
  day: string; past: boolean; tz: string;
  /** the day's idea as the drawer holds it */
  topic: string;
  post: { id: string; status: string; scheduledAt: string } | null;
  st: DayStep | null;
  api: DayWorkApi;
  onTopic: (v: string) => void;
  onTopicDone: () => void;
  onOpenPost: (id: string) => void;
}) {
  const [view, setView] = useState<DayWorkView | null>(null);
  useEffect(() => {
    let live = true;
    setView(null);
    if (post) api.load(day).then((v) => { if (live) setView(v); }).catch(() => undefined);
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day, post?.id, post?.status]);

  const p = view?.post ?? null;
  const lead = p?.media[0] ?? null;
  const stage = leanStage(st, Boolean(post), !post || !view ? true : Boolean(lead));
  const tone = { idle: pill('var(--c1e293b)', 'var(--c94a3b8)'), wait: pill('rgba(245,158,11,.16)', 'var(--ink-warn)'), good: pill('rgba(34,197,94,.14)', 'var(--ink-good)'), bad: pill('rgba(239,68,68,.14)', 'var(--ink-bad)') }[stage.tone];
  const when = post ? instantToWall(post.scheduledAt, tz).slice(11, 16) : '';
  const timed = stage.at >= 3 && when ? ` ${when}` : '';
  const steps = ['Ý tưởng', 'Máy làm bài', 'Duyệt', stage.at === 3 ? 'Chờ giờ đăng' : 'Đăng'];
  const openMachine = () => api.openMachine?.(day);

  let button: { text: string; filled: boolean; go: () => void } | null = null;
  let hint = '';
  if (!post) {
    if (!past) { button = { text: 'Máy tự làm bài ngày này', filled: true, go: openMachine }; hint = 'Máy viết content, lấy ảnh/clip trong kho và thiết kế. Làm xong, bài hiện ở đây để duyệt.'; }
    else hint = 'Ngày này đã qua và không có bài.';
  } else if (stage.at === 4) { button = { text: 'Xem bài đã đăng', filled: false, go: () => onOpenPost(post.id) }; hint = 'Bài đã đăng lên các kênh.'; }
  else if (stage.tone === 'bad' && stage.at === 3) { button = { text: 'Xem lỗi và đăng lại', filled: true, go: () => onOpenPost(post.id) }; hint = 'Bài chưa lên được. Mở bài để xem lý do.'; }
  else if (stage.at === 3) { button = { text: 'Xem bài, đổi giờ hoặc sửa', filled: false, go: openMachine }; hint = 'Không cần làm gì thêm. Tới giờ hệ thống tự đăng.'; }
  else if (stage.at === 1) { button = { text: 'Mở bài để máy thiết kế', filled: true, go: openMachine }; hint = 'Kho chưa có ảnh/clip hợp chủ đề. Mở ra để máy thiết kế hoặc tự chọn ảnh.'; }
  else { button = { text: 'Xem trước và duyệt lịch đăng', filled: true, go: openMachine }; hint = 'Mở một màn: xem từng kênh, viết lại content, thiết kế lại, chọn giờ, bấm duyệt.'; }

  return (
    <div style={{ display: 'grid', gap: 12, padding: 14, borderRadius: 14, border: `1px solid ${button?.filled ? '#6366f1' : 'var(--c334155)'}`, background: 'var(--c0f172a)' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--c94a3b8)' }}>Bài của ngày này</span>
        <span style={tone}>{stage.label}{timed}</span>
      </div>

      {!post ? (
        !past && (
          <label style={{ display: 'grid', gap: 6, fontSize: 12, fontWeight: 600, color: 'var(--c94a3b8)' }}>
            Ý tưởng của ngày (sửa được)
            <input type="text" value={topic} maxLength={200} placeholder="Một dòng: bài này nói về gì" onChange={(e) => onTopic(e.target.value)} onBlur={onTopicDone}
              style={{ minHeight: 44, borderRadius: 10, border: '1px solid var(--c334155)', background: 'var(--c111827)', color: 'var(--cf1f5f9)', padding: '0 12px', fontSize: 15, fontFamily: 'inherit' }} />
          </label>
        )
      ) : (
        <div style={{ display: 'flex', gap: 12 }}>
          <div style={{ flex: 'none', width: 84, height: 105, borderRadius: 10, overflow: 'hidden', background: 'var(--c1e293b)', display: 'grid', placeItems: 'center', fontSize: 12, color: 'var(--c94a3b8)', textAlign: 'center', padding: lead ? 0 : 6, boxSizing: 'border-box' }}>
            {lead ? (lead.kind === 'video' && !lead.poster ? '▶ clip' : <img src={lead.poster || lead.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />) : view ? 'Chưa có hình' : '…'}
          </div>
          <div style={{ minWidth: 0, display: 'grid', gap: 4, alignContent: 'start' }}>
            <div style={{ fontSize: 15, fontWeight: 700, lineHeight: 1.35, color: 'var(--cf1f5f9)', overflowWrap: 'anywhere' }}>{topic || 'Bài của ngày này'}</div>
            {p && <div style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--ccbd5e1)', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', overflowWrap: 'anywhere' }}>{p.message.split(/\n[─—-]{5,}/)[0]}</div>}
            {p && <div style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{p.channels.map((c) => CH[c] ?? c).join(' · ')}{when ? ` · ${stage.at >= 3 ? '' : 'dự kiến '}${when}` : ''}</div>}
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

      {button && <button type="button" onClick={button.go} style={main(button.filled)}>{button.text}</button>}
      {hint && <div style={{ fontSize: 12, lineHeight: 1.5, color: 'var(--c94a3b8)' }}>{hint}</div>}
    </div>
  );
}
