'use client';

/**
 * rt506 — "Lộ trình 3 tháng": the fifteen fixed subjects down the side, this
 * month and the next two across. One table, shown under the team's Plan,
 * on the owner's plan and in the client's document — so everybody reads the
 * same route the agency's sheet describes.
 */
export interface ThreeMonthsView {
  months: { month: string; label: string; holidays: string[]; season: string }[];
  rows: { slot: string; day: number; subject: string; goal: string; kind?: string; cells: { title: string; moved: string | null }[] }[];
}

const TONES = {
  app: { ink: 'var(--cf1f5f9)', body: 'var(--ccbd5e1)', mute: 'var(--c94a3b8)', line: 'var(--line)', head: 'var(--c334155)', hl: 'rgba(99,102,241,.10)', warn: 'var(--ink-warn)' },
  doc: { ink: '#1c1917', body: '#292524', mute: '#78716c', line: '#e7e5e4', head: '#1c1917', hl: '#f5f1e8', warn: '#b45309' },
};

export function ThreeMonths({ view, tone = 'app', phone = false, current }: { view: ThreeMonthsView; tone?: 'app' | 'doc'; phone?: boolean; current?: string }) {
  const c = TONES[tone];
  const th = { fontSize: 12, fontWeight: 700, color: c.mute, textAlign: 'left' as const, padding: '8px 10px', borderBottom: `1px solid ${c.head}`, verticalAlign: 'bottom' as const };
  const td = { fontSize: 13, color: c.body, padding: '8px 10px', borderBottom: `1px solid ${c.line}`, verticalAlign: 'top' as const };
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: phone ? 640 : 0 }}>
          <thead>
            <tr>
              <th style={{ ...th, width: 44 }}>Ngày</th>
              <th style={th}>Chủ đề cố định</th>
              {view.months.map((m) => (
                <th key={m.month} style={{ ...th, color: m.month === current ? c.ink : c.mute, background: m.month === current ? c.hl : 'transparent' }}>
                  {m.label}
                  <span style={{ display: 'block', fontWeight: 500, fontSize: 12 }}>{[m.season, ...m.holidays].filter(Boolean).join(' · ')}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {view.rows.map((r) => (
              <tr key={r.slot}>
                <td style={{ ...td, fontWeight: 700, color: c.ink }}>{r.day}</td>
                <td style={td}>{r.subject}<span style={{ display: 'block', fontSize: 12, color: c.mute }}>{r.goal}{r.kind ? ` · ${r.kind}` : ''}</span></td>
                {r.cells.map((x, i) => (
                  <td key={view.months[i].month} style={{ ...td, color: c.ink, fontWeight: 600, background: view.months[i].month === current ? c.hl : 'transparent' }}>
                    {x.title}
                    {x.moved && <span style={{ display: 'block', fontSize: 12, fontWeight: 500, color: c.warn }}>dời sang {x.moved}</span>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ fontSize: 13, color: c.mute }}>
        15 nhóm chủ đề không đổi, nhưng mỗi tháng nội dung khác nhau theo mùa, ngày lễ và dịch vụ của tiệm. Mỗi tháng 7 Reel, 4 bộ ảnh, 4 ảnh: Reel để người chưa biết tiệm thấy tiệm, bộ ảnh để khách lưu lại. Reel dựng từ clip điện thoại tiệm quay bình thường; chưa có clip thì dựng từ ảnh trong kho. Hệ thống tự điền 3 tháng này vào Plan mỗi ngày; ngày đội Lumio đã sửa thì giữ nguyên.
      </div>
    </div>
  );
}
