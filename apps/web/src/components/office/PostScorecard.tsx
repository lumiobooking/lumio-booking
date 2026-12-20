'use client';

/**
 * rt533 — the month's posts against the plan, in the report's own style. The
 * client sees at a glance that what was promised went out (or which day
 * slipped); the team sees the same line above its work list.
 */
import { CHANNEL_VI, postScore, type ScoreDay } from '../../lib/post-scorecard';
import { D, docBox, serif } from './doc-style';

export function PostScorecard({ days, today, phone }: { days: ScoreDay[]; today: string; phone: boolean }) {
  if (!days.length) return null;
  const s = postScore(days, today);
  const tone = s.verdict === 'behind' ? D.bad : s.verdict === 'early' ? D.mute : D.go;
  const line = s.verdict === 'early'
    ? `Tháng này có ${s.planned} bài theo kế hoạch. Bài đầu tiên chưa tới ngày đăng.`
    : s.verdict === 'behind'
      ? `Đến hôm nay đã tới ngày đăng ${s.dueByToday} bài, đã đăng ${s.posted}. ${s.late} bài trễ, team đang đăng bù.`
      : s.verdict === 'ahead'
        ? `Đến hôm nay đã tới ngày đăng ${s.dueByToday} bài, đã đăng ${s.posted}: đi trước kế hoạch.`
        : `Đến hôm nay đã tới ngày đăng ${s.dueByToday} bài, đã đăng đủ ${s.posted}.`;
  const cells: [string, string | number, string?][] = [
    ['Theo kế hoạch', s.planned],
    ['Đã đăng', s.posted, s.posted ? D.go : undefined],
    ['Đã lên lịch', s.scheduled],
    ['Trễ', s.late, s.late ? D.bad : undefined],
  ];
  return (
    <div style={{ ...docBox, padding: phone ? 12 : 16, display: 'grid', gap: 10, marginBottom: 12 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <span style={{ fontFamily: serif, fontSize: 18, fontWeight: 600 }}>Bài đăng so với cam kết tháng</span>
        {s.onTime !== null && <span style={{ fontSize: 14, fontWeight: 700, color: tone }}>{s.onTime}% đúng hẹn</span>}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${phone ? 2 : 4}, minmax(0, 1fr))`, gap: 8 }}>
        {cells.map(([label, n, color]) => (
          <div key={label} style={{ borderTop: `2px solid ${color ?? D.line}`, paddingTop: 6 }}>
            <div style={{ fontFamily: serif, fontSize: 24, fontWeight: 600, color: color ?? D.ink, fontVariantNumeric: 'tabular-nums' }}>{n}</div>
            <div style={{ fontSize: 13, color: D.mute }}>{label}</div>
          </div>
        ))}
      </div>
      <div style={{ height: 8, background: D.soft, borderRadius: 4, overflow: 'hidden', display: 'flex' }} aria-hidden>
        <span style={{ width: `${(s.posted / Math.max(1, s.planned)) * 100}%`, background: D.go }} />
        <span style={{ width: `${(s.late / Math.max(1, s.planned)) * 100}%`, background: D.bad }} />
        <span style={{ width: `${(s.scheduled / Math.max(1, s.planned)) * 100}%`, background: D.grey }} />
      </div>
      <div style={{ fontSize: 14, color: tone }}>{line}</div>
      {s.channels.length > 0 && (
        <div style={{ fontSize: 13, color: D.mute }}>
          Đã lên: {s.channels.map((c) => `${CHANNEL_VI[c.platform] ?? c.platform} ${c.count}`).join(' · ')}
        </div>
      )}
    </div>
  );
}
