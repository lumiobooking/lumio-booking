'use client';
/**
 * rt476 — the client's report, rebuilt around what an owner asks.
 *
 * "tổng quan về giao diện và bố cục nhìn rất sơ sài. khó hiểu bố cục không rõ
 * ràng không chi tiết" — the first screen said "1 việc trong tháng" for a salon
 * the system posted for, answered calls and reviews for every day; it showed
 * "0 khách mới" next to "83 lịch hẹn"; and the team's own task list sat in the
 * middle of it. Now the report reads in four parts:
 *   1. Tổng quan   — one sentence, then four numbers with six months of bars
 *   2. Lumio đã làm — every piece of work, counted from what the system did,
 *                    grouped by what it is for, with real examples to open
 *   3. Kết quả     — the six questions and where clients are lost (unchanged)
 *   4. Tháng tới   — the next steps and what the salon owes
 * Everything else is detail, folded away until asked for.
 */
import { type CSSProperties, type ReactNode, useState } from 'react';

const C = {
  ink: '#1c2333', mute: '#566075', faint: '#848c9d', line: '#e1e5eb', soft: '#f3f5f8', panel: '#fff',
  go: '#17723f', goBg: '#e9f5ee', warn: '#975f0b', warnBg: '#fdf5e6', bad: '#b42318', blue: '#3d5bd9', blueBg: '#edf0fc',
};
const box: CSSProperties = { background: C.panel, border: `1px solid ${C.line}`, borderRadius: 14 };
const linkBtn: CSSProperties = { border: 0, background: 'none', padding: 0, color: C.blue, fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left' };
const dm = (d: string | null | undefined) => (d ? `${Number(d.slice(8, 10))}/${Number(d.slice(5, 7))}` : '');
const mShort = (m: string) => `T${Number(m.slice(5))}`;

export type TrendMonth = { month: string; booked: number; calls: number | null; directions: number | null; reviews: number; posts: number };
export type WorkSample = { text: string; sub?: string; href?: string | null; img?: string | null; at?: string | null };
export type WorkGroup = { key: string; title: string; why: string; n: number; unit: string; lines: { label: string; n: number | string }[]; samples: WorkSample[] };
export type NextStep = { no: number; name: string; work: string; when: string; status: string };

/* ── 1. Tổng quan ─────────────────────────────────────────────── */

type Tile = { key: keyof TrendMonth; label: string; sub: string };
const TILES: Tile[] = [
  { key: 'booked', label: 'Lịch hẹn mới', sub: 'đặt online, gọi, nhắn và tại quầy' },
  { key: 'calls', label: 'Khách bấm gọi', sub: 'từ Google Maps' },
  { key: 'directions', label: 'Khách tìm đường', sub: 'đến tiệm, từ Google Maps' },
  { key: 'reviews', label: 'Đánh giá Google mới', sub: 'trong tháng' },
  { key: 'posts', label: 'Bài đăng', sub: 'trên trang của tiệm' },
];

function Bars({ vals, months, live }: { vals: number[]; months: string[]; live: boolean }) {
  const max = Math.max(1, ...vals);
  return (
    <div style={{ display: 'grid', gap: 4 }}>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 48 }}>
        {vals.map((v, i) => {
          const last = i === vals.length - 1;
          return <div key={months[i]} title={`${mShort(months[i])}: ${v}`} style={{ flex: 1, minWidth: 0, height: `${Math.max(3, (v / max) * 48)}px`, borderRadius: 3, background: last ? C.ink : '#c9ced8', opacity: last && live ? 0.85 : 1 }} />;
        })}
      </div>
      <div style={{ display: 'flex', gap: 4 }}>
        {months.map((m) => <span key={m} style={{ flex: 1, minWidth: 0, textAlign: 'center', fontSize: 11, color: C.faint }}>{mShort(m)}</span>)}
      </div>
    </div>
  );
}

export function Overview({ trend, headline, live, compareLabel, phone, note }: {
  trend: TrendMonth[]; headline: string; live: boolean; compareLabel: string | null; phone: boolean; note?: ReactNode;
}) {
  const cur = trend[trend.length - 1];
  const tiles = TILES.filter((t) => cur && cur[t.key] !== null).slice(0, 4);
  const months = trend.map((x) => x.month);
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      {headline && (
        <div style={{ ...box, padding: phone ? '14px 16px' : '18px 22px', background: C.ink, color: '#fff', borderColor: C.ink }}>
          <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase', opacity: 0.7 }}>Tóm tắt</div>
          <div style={{ fontSize: phone ? 18 : 20, fontWeight: 600, lineHeight: 1.45, marginTop: 4 }}>{headline}</div>
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: phone ? '1fr 1fr' : `repeat(${Math.max(1, tiles.length)}, minmax(0,1fr))`, gap: 10 }}>
        {tiles.map((t) => {
          const vals = trend.map((m) => Number(m[t.key] ?? 0));
          return (
            <div key={t.key} style={{ ...box, padding: '14px 16px', display: 'grid', gap: 8, alignContent: 'start' }}>
              <div>
                <div style={{ fontSize: 13, color: C.mute }}>{t.label}</div>
                <div style={{ fontSize: phone ? 26 : 32, fontWeight: 700, lineHeight: 1.1, fontVariantNumeric: 'tabular-nums' }}>{vals[vals.length - 1].toLocaleString('en-US')}</div>
                <div style={{ fontSize: 12, color: C.faint }}>{t.sub}</div>
              </div>
              {vals.length > 1 && <Bars vals={vals} months={months} live={live} />}
            </div>
          );
        })}
      </div>
      <div style={{ fontSize: 13, color: C.faint }}>
        Cột đậm là {live ? 'tháng này, đến hôm nay' : 'tháng đang xem'}{compareLabel ? `; phần Tóm tắt so với cùng kỳ ${compareLabel}` : ''}. Số lấy thẳng từ phần mềm Lumio và Google Business Profile của tiệm.
      </div>
      {note}
    </div>
  );
}

/* ── 2. Lumio đã làm ──────────────────────────────────────────── */

export function WorkDone({ groups, phone, period }: { groups: WorkGroup[]; phone: boolean; period: string }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!groups.length) {
    return <div style={{ ...box, padding: 18, fontSize: 15, color: C.mute }}>Tháng này chưa có việc nào được ghi nhận. Khi Lumio đăng bài, trả lời đánh giá, nghe máy hay chuyên viên làm việc cho tiệm, việc đó hiện ở đây.</div>;
  }
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {/* No grand total: adding reminders to posts would be counting for the sake of a number. Each group says what it is. */}
      <div style={{ fontSize: 14, color: C.mute }}>{period}. {groups.length} mảng việc Lumio đang làm cho tiệm.</div>
      <div style={{ display: 'grid', gridTemplateColumns: phone ? '1fr' : 'repeat(2, minmax(0,1fr))', gap: 12 }}>
        {groups.map((g) => {
          const isOpen = open === g.key;
          const shown = isOpen ? g.samples : g.samples.slice(0, g.key === 'team' ? 3 : 2);
          return (
            <div key={g.key} style={{ ...box, padding: 16, display: 'grid', gap: 10, alignContent: 'start' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'flex-start' }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 16, fontWeight: 700 }}>{g.title}</div>
                  <div style={{ fontSize: 13, color: C.mute, marginTop: 2 }}>{g.why}</div>
                </div>
                <div style={{ textAlign: 'right', flex: 'none' }}>
                  <div style={{ fontSize: 26, fontWeight: 700, lineHeight: 1.1, fontVariantNumeric: 'tabular-nums' }}>{g.n.toLocaleString('en-US')}</div>
                  <div style={{ fontSize: 12, color: C.faint, maxWidth: 110 }}>{g.unit}</div>
                </div>
              </div>
              {g.lines.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {g.lines.map((l) => (
                    <span key={l.label} style={{ fontSize: 13, background: C.soft, borderRadius: 999, padding: '3px 10px', color: C.mute }}>
                      {l.label} <b style={{ color: C.ink }}>{typeof l.n === 'number' ? l.n.toLocaleString('en-US') : l.n}</b>
                    </span>
                  ))}
                </div>
              )}
              {shown.length > 0 && (
                <div style={{ display: 'grid', borderTop: `1px solid ${C.line}` }}>
                  {shown.map((s, i) => {
                    const body = (
                      <>
                        {s.img && <img src={s.img} alt="" loading="lazy" style={{ width: 44, height: 44, objectFit: 'cover', borderRadius: 8, flex: 'none', background: C.soft }} />}
                        <span style={{ minWidth: 0, flex: 1 }}>
                          <span style={{ display: 'block', fontSize: 14, color: C.ink, overflowWrap: 'anywhere' }}>{s.text}</span>
                          <span style={{ display: 'block', fontSize: 12, color: C.faint }}>{[dm(s.at), s.sub].filter(Boolean).join(' · ')}</span>
                        </span>
                        {s.href && <span style={{ fontSize: 13, color: C.blue, fontWeight: 600, flex: 'none' }}>Xem ›</span>}
                      </>
                    );
                    const row: CSSProperties = { display: 'flex', gap: 10, alignItems: 'center', padding: '9px 0', borderTop: i ? `1px solid ${C.line}` : 0, textDecoration: 'none' };
                    return s.href
                      ? <a key={i} href={s.href} target="_blank" rel="noreferrer" style={row}>{body}</a>
                      : <div key={i} style={row}>{body}</div>;
                  })}
                </div>
              )}
              {g.samples.length > shown.length && <button type="button" style={linkBtn} onClick={() => setOpen(g.key)}>Xem thêm {g.samples.length - shown.length} ›</button>}
              {isOpen && <button type="button" style={linkBtn} onClick={() => setOpen(null)}>Thu gọn</button>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ── 4. Tháng tới ─────────────────────────────────────────────── */

export function NextMonth({ steps, owe, phone, onOwe }: { steps: NextStep[]; owe: { t: string; d?: string }[]; phone: boolean; onOwe?: () => void }) {
  const next = steps.filter((s) => s.status !== 'done').sort((a, b) => a.no - b.no).slice(0, 4);
  const doneN = steps.filter((s) => s.status === 'done').length;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: phone ? '1fr' : 'minmax(0,3fr) minmax(0,2fr)', gap: 12, alignItems: 'start' }}>
      <div style={{ ...box, padding: 16, display: 'grid', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
          <b style={{ fontSize: 16 }}>Lumio sẽ làm tiếp</b>
          {steps.length > 0 && <span style={{ fontSize: 13, color: C.faint }}>Đã xong {doneN}/{steps.length} bước triển khai</span>}
        </div>
        {steps.length > 0 && (
          <div style={{ display: 'flex', gap: 3 }}>
            {[...steps].sort((a, b) => a.no - b.no).map((s) => <span key={s.no} title={`${s.no}. ${s.name}`} style={{ flex: 1, height: 6, borderRadius: 3, background: s.status === 'done' ? C.go : s.status === 'client' ? '#e8c27a' : s.status === 'doing' ? C.blue : C.line }} />)}
          </div>
        )}
        {next.length ? next.map((s, i) => (
          <div key={s.no} style={{ display: 'grid', gridTemplateColumns: '28px minmax(0,1fr)', gap: 10, padding: '8px 0', borderTop: i ? `1px solid ${C.line}` : 0 }}>
            <span style={{ width: 24, height: 24, borderRadius: 99, background: s.status === 'doing' ? C.blue : C.ink, color: '#fff', fontSize: 12, fontWeight: 700, display: 'grid', placeItems: 'center' }}>{s.no}</span>
            <span style={{ fontSize: 14, minWidth: 0 }}>
              <b style={{ fontWeight: 600 }}>{s.name}</b> · {s.work}
              <span style={{ display: 'block', fontSize: 12, color: s.status === 'client' ? C.warn : s.status === 'doing' ? C.blue : C.faint }}>
                {s.status === 'client' ? 'Đang chờ tiệm' : s.status === 'doing' ? `Đang làm · ${s.when}` : s.when}
              </span>
            </span>
          </div>
        )) : <span style={{ fontSize: 14, color: C.faint }}>Các bước triển khai đã xong. Lumio giữ nhịp theo dõi hằng tuần.</span>}
      </div>
      <div style={{ ...box, padding: 16, display: 'grid', gap: 10, background: owe.length ? C.warnBg : C.panel, borderColor: owe.length ? '#f0dcb4' : C.line }}>
        <b style={{ fontSize: 16, color: owe.length ? C.warn : C.ink }}>{owe.length ? `Tiệm cần làm ${owe.length} việc` : 'Tiệm không phải làm gì thêm'}</b>
        <span style={{ fontSize: 13, color: C.mute }}>{owe.length ? 'Lumio cần những việc này từ tiệm để làm tiếp. Làm sớm thì kết quả đến sớm.' : 'Mọi thứ Lumio cần từ tiệm đã có.'}</span>
        {owe.slice(0, 5).map((o, i) => (
          <div key={i} style={{ display: 'grid', gridTemplateColumns: '18px minmax(0,1fr)', gap: 8, fontSize: 14 }}>
            <span style={{ color: C.warn, fontWeight: 700 }}>□</span>
            <span style={{ minWidth: 0 }}>{o.t}{o.d && <span style={{ display: 'block', fontSize: 12, color: C.mute }}>{o.d}</span>}</span>
          </div>
        ))}
        {owe.length > 5 && onOwe && <button type="button" style={linkBtn} onClick={onOwe}>Xem đủ {owe.length} việc ›</button>}
      </div>
    </div>
  );
}

/* ── 5. Chi tiết: folded until asked for ──────────────────────── */

export function Fold({ id, title, sub, open, onToggle, children }: { id: string; title: string; sub: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <div id={id} style={{ ...box, scrollMarginTop: 72 }}>
      <button type="button" onClick={onToggle} aria-expanded={open}
        style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '14px 18px', border: 0, background: 'none', cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left', color: C.ink }}>
        <span style={{ minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 16, fontWeight: 700 }}>{title}</span>
          <span style={{ display: 'block', fontSize: 13, color: C.mute }}>{sub}</span>
        </span>
        <span style={{ flex: 'none', fontSize: 13, fontWeight: 600, color: C.blue }}>{open ? 'Thu gọn ▴' : 'Mở ▾'}</span>
      </button>
      {open && <div style={{ padding: '0 18px 18px', display: 'grid', gap: 18, borderTop: `1px solid ${C.line}` }}>{children}</div>}
    </div>
  );
}

/* ── rt477: Kế hoạch nội dung tháng này ───────────────────────── */

export type PlanItem = { kind: 'video' | 'photo' | 'carousel' | 'google' | 'web' | 'sms'; channel: string; title: string; show: string[]; value: string; measure: string };
export type PlanWeek = { no: number; from: string; to: string; focus: string; why: string; items: PlanItem[]; out?: { posts: number; articles: number } };
export type ContentPlanView = { trade: string; phase: string; phaseName: string; phaseWhy: string; lean: string | null; weeks: PlanWeek[] };

const KIND: Record<PlanItem['kind'], [string, string, string]> = {
  video: ['Video', '#7c2d92', '#f5e9f8'],
  photo: ['Ảnh', '#1d5fa8', '#e8f1fb'],
  carousel: ['Bộ ảnh', '#1d5fa8', '#e8f1fb'],
  google: ['Google Maps', '#17723f', '#e9f5ee'],
  web: ['Bài website', '#975f0b', '#fdf5e6'],
  sms: ['Tin nhắn', '#566075', '#f3f5f8'],
};

export function ContentPlan({ plan, today, phone }: { plan: ContentPlanView; today: string; phone: boolean }) {
  const cur = plan.weeks.find((w) => today >= w.from && today <= w.to)?.no ?? (today < (plan.weeks[0]?.from ?? '') ? 1 : plan.weeks.length);
  const [sel, setSel] = useState<number>(cur);
  const w = plan.weeks.find((x) => x.no === sel) ?? plan.weeks[0];
  if (!w) return null;
  const planned = w.items.filter((i) => i.kind !== 'sms' && i.kind !== 'web').length;
  const plannedWeb = w.items.filter((i) => i.kind === 'web').length;
  const past = w.from <= today;
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div style={{ ...box, padding: '14px 16px', display: 'grid', gap: 6 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase', color: C.faint }}>Giai đoạn</span>
          <b style={{ fontSize: 16 }}>{plan.phaseName}</b>
          <span style={{ fontSize: 13, color: C.faint }}>· viết cho {plan.trade}</span>
        </div>
        <span style={{ fontSize: 14, color: C.mute }}>{plan.phaseWhy}</span>
        {plan.lean && <span style={{ fontSize: 14, color: C.warn, background: C.warnBg, borderRadius: 10, padding: '8px 12px' }}><b>Tháng này dồn vào:</b> {plan.lean}</span>}
      </div>

      <div role="tablist" aria-label="Tuần" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0,1fr))', gap: 6 }}>
        {plan.weeks.map((x) => {
          const on = x.no === sel;
          return (
            <button key={x.no} type="button" role="tab" aria-selected={on} onClick={() => setSel(x.no)}
              style={{ border: `1px solid ${on ? C.ink : C.line}`, background: on ? C.ink : C.panel, color: on ? '#fff' : C.ink, borderRadius: 10, padding: phone ? '8px 4px' : '10px 12px', cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left', minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 14, fontWeight: 700 }}>Tuần {x.no}{x.no === cur ? (phone ? ' •' : ' · tuần này') : ''}</span>
              <span style={{ display: 'block', fontSize: 12, opacity: 0.75 }}>{dm(x.from)}–{dm(x.to)}</span>
              {!phone && <span style={{ display: 'block', fontSize: 12, opacity: 0.85, marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.focus}</span>}
            </button>
          );
        })}
      </div>

      <div style={{ display: 'grid', gap: 4 }}>
        <b style={{ fontSize: 18 }}>Tuần {w.no}: {w.focus}</b>
        <span style={{ fontSize: 14, color: C.mute }}>{w.why}</span>
        {w.out && past && (
          <span style={{ fontSize: 13, color: C.faint }}>
            Đã đăng trong tuần: <b style={{ color: C.ink }}>{w.out.posts}</b> bài mạng xã hội (kế hoạch {planned}){plannedWeb ? <> · <b style={{ color: C.ink }}>{w.out.articles}</b> bài website (kế hoạch {plannedWeb})</> : null}
          </span>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: phone ? '1fr' : 'repeat(auto-fit, minmax(280px, 1fr))', gap: 10 }}>
        {w.items.map((it, i) => {
          const k = KIND[it.kind];
          return (
            <div key={i} style={{ ...box, padding: 16, display: 'grid', gap: 10, alignContent: 'start' }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: k[1], background: k[2], borderRadius: 999, padding: '2px 9px' }}>{k[0]}</span>
                <span style={{ fontSize: 12, color: C.faint }}>{it.channel}</span>
              </div>
              <b style={{ fontSize: 16, lineHeight: 1.35 }}>{it.title}</b>
              <div style={{ display: 'grid', gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: C.faint, textTransform: 'uppercase', letterSpacing: '.06em' }}>Cần thể hiện</span>
                {it.show.map((x, j) => (
                  <div key={j} style={{ display: 'grid', gridTemplateColumns: '14px minmax(0,1fr)', gap: 6, fontSize: 14 }}>
                    <span style={{ color: C.faint }}>•</span><span style={{ minWidth: 0 }}>{x.charAt(0).toUpperCase() + x.slice(1)}</span>
                  </div>
                ))}
              </div>
              <div style={{ fontSize: 14, background: C.goBg, color: '#145c33', borderRadius: 10, padding: '8px 10px' }}><b>Giá trị cho khách xem:</b> {it.value}</div>
              <div style={{ fontSize: 13, color: C.mute }}><b style={{ color: C.ink }}>Đo bằng:</b> {it.measure}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
