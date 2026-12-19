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
import { ThreeMonths, type ThreeMonthsView } from '../ThreeMonths';
import { D, docBox, docLabel, serif } from './doc-style';

const C = D;
const box: CSSProperties = docBox;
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
          return <div key={months[i]} title={`${mShort(months[i])}: ${v}`} style={{ flex: 1, minWidth: 0, height: `${Math.max(3, (v / max) * 48)}px`, borderRadius: 3, background: last ? C.ink : C.grey, opacity: last && live ? 0.85 : 1 }} />;
        })}
      </div>
      <div style={{ display: 'flex', gap: 4 }}>
        {months.map((m) => <span key={m} style={{ flex: 1, minWidth: 0, textAlign: 'center', fontSize: 11, color: C.faint }}>{mShort(m)}</span>)}
      </div>
    </div>
  );
}

export function Overview({ trend, headline, live, compareLabel, phone, note, walkin = false }: {
  trend: TrendMonth[]; headline: string; live: boolean; compareLabel: string | null; phone: boolean; note?: ReactNode;
  /** rt528: not booking on Lumio — no "Lịch hẹn mới" tile */
  walkin?: boolean;
}) {
  const cur = trend[trend.length - 1];
  const tiles = TILES.filter((t) => cur && cur[t.key] !== null && !(walkin && t.key === 'booked')).slice(0, 4);
  const months = trend.map((x) => x.month);
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      {headline && (
        <div style={{ ...box, padding: phone ? '16px 18px' : '20px 24px', borderLeft: `4px solid ${C.blue}`, display: 'grid', gap: 6 }}>
          <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.1em', textTransform: 'uppercase', color: C.blue }}>Điểm chính của tháng</div>
          <div style={{ fontSize: phone ? 16 : 18, fontWeight: 600, lineHeight: 1.55, color: C.ink, maxWidth: 820 }}>{headline}</div>
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: phone ? '1fr 1fr' : `repeat(${Math.max(1, tiles.length)}, minmax(0,1fr))`, gap: 10 }}>
        {tiles.map((t) => {
          const vals = trend.map((m) => Number(m[t.key] ?? 0));
          return (
            <div key={t.key} style={{ ...box, padding: '14px 16px', display: 'grid', gap: 8, alignContent: 'start' }}>
              <div>
                <div style={{ fontSize: 13, color: C.mute }}>{t.label}</div>
                <div style={{ fontSize: phone ? 28 : 36, fontWeight: 600, fontFamily: serif, lineHeight: 1.1, fontVariantNumeric: 'tabular-nums' }}>{vals[vals.length - 1].toLocaleString('en-US')}</div>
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
                  <div style={{ fontSize: 26, fontWeight: 600, fontFamily: serif, lineHeight: 1.1, fontVariantNumeric: 'tabular-nums' }}>{g.n.toLocaleString('en-US')}</div>
                  <div style={{ fontSize: 12, color: C.faint, maxWidth: 110 }}>{g.unit}</div>
                </div>
              </div>
              {g.lines.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {g.lines.map((l) => (
                    <span key={l.label} style={{ fontSize: 13, background: C.soft, borderRadius: 2, padding: '3px 10px', color: C.mute }}>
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
                        {s.img && <img src={s.img} alt="" loading="lazy" style={{ width: 44, height: 44, objectFit: 'cover', borderRadius: 3, flex: 'none', background: C.soft }} />}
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
          <b style={{ fontFamily: serif, fontSize: 18, fontWeight: 600 }}>Lumio sẽ làm tiếp</b>
          {steps.length > 0 && <span style={{ fontSize: 13, color: C.faint }}>Đã xong {doneN}/{steps.length} bước triển khai</span>}
        </div>
        {steps.length > 0 && (
          <div style={{ display: 'flex', gap: 3 }}>
            {[...steps].sort((a, b) => a.no - b.no).map((s) => <span key={s.no} title={`${s.no}. ${s.name}`} style={{ flex: 1, height: 6, borderRadius: 3, background: s.status === 'done' ? C.go : s.status === 'client' ? '#fdb022' : s.status === 'doing' ? C.blue : C.line }} />)}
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
      <div style={{ ...box, padding: 16, display: 'grid', gap: 10, background: owe.length ? C.warnBg : C.panel, borderColor: owe.length ? '#fedf89' : C.line }}>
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

/* ── rt477 / rt478: Kế hoạch marketing tháng ─────────────────── */

export type PlanItem = { kind: 'video' | 'photo' | 'carousel' | 'google' | 'web' | 'sms'; channel: string; title: string; show: string[]; value: string; measure: string };
export type PlanWeek = { no: number; from: string; to: string; focus: string; why: string; items: PlanItem[]; out?: { posts: number; articles: number } };
export type CalDay = {
  date: string; wd: number; weekNo: number; key: string; topic: string; goal: string;
  kind: 'video' | 'photo' | 'carousel'; channel: string; title: string; show: string[]; value: string; measure: string;
  source?: 'lumio' | 'existing' | 'optional'; fallback?: string | null;
  status: 'done' | 'missed' | 'today' | 'planned'; posts: { platform: string; href: string | null; img: string | null; text: string }[];
  /** rt497: who makes it and where it stands. The client's link carries only work, client, clientTone, movedTo. */
  work?: { work: 'todo' | 'doing' | 'review' | 'scheduled' | 'done'; client: string; clientTone: 'go' | 'blue' | 'warn' | 'bad' | 'faint'; movedTo: string | null;
    owner?: string | null; due?: string; late?: boolean; workLabel?: string };
};
export type CalendarView = {
  perWeek: number;
  /** rt501: the month plan's posts (15 when the month has 29+ days) */
  perMonth?: number;
  channels: { key: string; name: string; duty: string; state: 'on' | 'missing' | 'optional' }[];
  matrix: { topic: string; ours: string }[]; matrixTrade: string;
  week: { wd: number; day: string; key: string; topic: string; goal: string; on: boolean; angle?: string | null }[];
  /** rt503: the month's season, design line, offer and holidays */
  theme?: { season: string; design: string; offer: string; holidays: { date: string; name: string; short: string; big: boolean }[] };
  days: CalDay[];
  /** rt499: true when the days come from the team's plan; false = the agency's suggested rotation */
  fromPlan?: boolean;
  /** rt505: one Vietnamese paragraph — market, post language, season, holidays, where the offer went. */
  note?: string;
  /** rt506: this month and the next two, side by side */
  three?: ThreeMonthsView | null;
};
export type ContentPlanView = { trade: string; phase: string; phaseName: string; phaseWhy: string; lean: string | null; weeks: PlanWeek[]; calendar?: CalendarView };

const KIND: Record<PlanItem['kind'], [string, string, string]> = {
  video: ['Video', '#6941c6', '#f4f3ff'],
  photo: ['Ảnh', '#1d5fa8', '#e8f1fb'],
  carousel: ['Bộ ảnh', '#1d5fa8', '#e8f1fb'],
  google: ['Google Maps', '#067647', '#ecfdf3'],
  web: ['Bài website', '#b54708', '#fffaeb'],
  sms: ['Tin nhắn', '#475467', '#f5f7fa'],
};
const STATUS: Record<CalDay['status'], [string, string, string]> = {
  done: ['Đã đăng', C.go, C.goBg],
  missed: ['Chưa đăng', C.bad, '#fef3f2'],
  today: ['Hôm nay', C.blue, C.blueBg],
  planned: ['Sắp đăng', C.faint, C.soft],
};
/** rt482: where the material for a post comes from — the team works online and cannot shoot. */
const SOURCE: Record<string, [string, string]> = { lumio: ['Lumio tự làm', C.go], existing: ['Dùng ảnh có sẵn của tiệm', C.blue], optional: ['Hay hơn nếu thợ gửi 1 ảnh · không bắt buộc', C.warn] };
const WD_SHORT = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
const th: CSSProperties = { fontSize: 13, fontWeight: 600, color: C.mute, padding: '9px 12px', borderBottom: `1px solid ${C.ink}`, textAlign: 'left' };
const td: CSSProperties = { padding: '10px 12px', borderBottom: `1px solid ${C.line}`, fontSize: 14, verticalAlign: 'top' };

const TONE: Record<NonNullable<CalDay['work']>['clientTone'], string> = { go: C.go, blue: C.blue, warn: C.warn, bad: C.bad, faint: C.faint };
/** rt497: the day's status as the client reads it — from the work when the server sent it. */
export function dayPill(d: CalDay): [string, string, string] { return d.work ? [d.work.client, TONE[d.work.clientTone], ''] : STATUS[d.status]; }

function Pill({ t }: { t: [string, string, string] }) {
  return <span style={{ fontSize: 12, fontWeight: 600, color: t[1], border: `1px solid ${C.line}`, borderRadius: 2, padding: '1px 7px', whiteSpace: 'nowrap' }}>{t[0]}</span>;
}

/** What to show, why it matters, how it is measured — the body of one post. */
export function Brief({ show, value, measure, source, fallback }: { show: string[]; value: string; measure: string; source?: string; fallback?: string | null }) {
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      {source && SOURCE[source] && <div style={{ fontSize: 13 }}><b style={{ color: C.ink }}>Tư liệu:</b> <span style={{ color: SOURCE[source][1], fontWeight: 600 }}>{SOURCE[source][0]}</span></div>}
      <div style={{ display: 'grid', gap: 4 }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: C.faint, textTransform: 'uppercase', letterSpacing: '.06em' }}>Cần thể hiện</span>
        {show.map((x, j) => (
          <div key={j} style={{ display: 'grid', gridTemplateColumns: '14px minmax(0,1fr)', gap: 6, fontSize: 14 }}><span style={{ color: C.faint }}>•</span><span style={{ minWidth: 0 }}>{cap(x)}</span></div>
        ))}
      </div>
      <div style={{ fontSize: 14, borderLeft: `2px solid ${C.go}`, paddingLeft: 12 }}><b>Giá trị cho người xem:</b> {value}</div>
      <div style={{ fontSize: 13, color: C.mute }}><b style={{ color: C.ink }}>Đo bằng:</b> {measure}</div>
      {fallback && <div style={{ fontSize: 13, color: C.warn, borderLeft: `2px solid ${C.warn}`, paddingLeft: 12 }}>{fallback}</div>}
    </div>
  );
}

function Row({ head, open, onToggle, children }: { head: ReactNode; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <div style={{ borderTop: `1px solid ${C.line}` }}>
      <button type="button" onClick={onToggle} aria-expanded={open}
        style={{ width: '100%', border: 0, background: open ? '#faf8f3' : 'none', padding: '10px 14px', cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left', color: C.ink }}>
        {head}
      </button>
      {open && <div style={{ padding: '4px 14px 14px', background: '#faf8f3' }}>{children}</div>}
    </div>
  );
}

function MonthCalendar({ plan, cal, today, phone }: { plan: ContentPlanView; cal: CalendarView; today: string; phone: boolean }) {
  const curWeek = plan.weeks.find((w) => today >= w.from && today <= w.to)?.no ?? 1;
  const firstOpen = cal.days.find((d) => d.date >= today)?.date ?? null;
  const [weeksOpen, setWeeksOpen] = useState<Set<number>>(() => new Set([curWeek]));
  const [open, setOpen] = useState<string | null>(firstOpen);
  const toggleWeek = (n: number) => setWeeksOpen((c) => { const x = new Set(c); if (x.has(n)) x.delete(n); else x.add(n); return x; });
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      {cal.fromPlan === false && (
        <div style={{ fontSize: 14, color: C.warn, borderLeft: `2px solid ${C.warn}`, paddingLeft: 12 }}>Lịch dưới đây là <b>gợi ý theo lộ trình</b>. Đội Lumio đang chốt plan tháng; ngày nào chốt xong sẽ hiện đúng bài và trạng thái thật.</div>
      )}
      <div style={{ fontSize: 14, color: C.mute }}>Lộ trình nội dung lặp lại mỗi tháng: <b style={{ color: C.ink }}>{cal.perMonth ?? 15} bài, hai ngày một bài</b> (ngày 1, 3, 5 … 29). Mỗi bài có một chủ đề và một mục tiêu marketing riêng, viết theo đúng ngành của tiệm. Bấm vào từng bài để xem cần thể hiện gì.</div>
      {plan.weeks.map((w) => {
        const days = cal.days.filter((d) => d.weekNo === w.no);
        const extra = w.items.filter((i) => i.kind === 'google' || i.kind === 'web' || i.kind === 'sms');
        const done = days.filter((d) => d.status === 'done' || d.work?.work === 'done').length;
        const isOpen = weeksOpen.has(w.no);
        return (
          <div key={w.no} style={{ ...box, overflow: 'hidden' }}>
            <button type="button" onClick={() => toggleWeek(w.no)} aria-expanded={isOpen}
              style={{ width: '100%', display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', padding: '12px 14px', border: 0, background: w.no === curWeek ? C.soft : 'none', cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left', color: C.ink }}>
              <span style={{ minWidth: 0 }}>
                <span style={{ display: 'block', fontFamily: serif, fontSize: 18, fontWeight: 600 }}>Tuần {w.no} · {dm(w.from)}–{dm(w.to)}{w.no === curWeek ? ' · tuần này' : ''}</span>
                <span style={{ display: 'block', fontSize: 13, color: C.mute }}>Trọng tâm: {w.focus}</span>
              </span>
              <span style={{ flex: 'none', fontSize: 13, color: C.mute, textAlign: 'right' }}>
                {days.length} bài{extra.length ? ` + ${extra.length} việc` : ''}{w.from <= today ? <><br /><b style={{ color: done === days.length ? C.go : C.ink }}>{done}/{days.length} đã đăng</b></> : null}
              </span>
            </button>
            {isOpen && (
              <div>
                <div style={{ padding: '0 14px 10px', fontSize: 14, color: C.mute, background: w.no === curWeek ? C.soft : 'none' }}>{w.why}</div>
                {days.map((d) => (
                  <Row key={d.date} open={open === d.date} onToggle={() => setOpen(open === d.date ? null : d.date)}
                    head={
                      <span style={{ display: 'grid', gridTemplateColumns: phone ? '52px minmax(0,1fr)' : '64px 220px minmax(0,1fr) auto', gap: phone ? 8 : 12, alignItems: 'start' }}>
                        <span style={{ fontSize: 13, fontVariantNumeric: 'tabular-nums' }}><b>{WD_SHORT[d.wd]}</b><span style={{ display: 'block', color: C.faint }}>{dm(d.date)}</span></span>
                        {!phone && <span style={{ fontSize: 13, minWidth: 0 }}><span style={{ display: 'block', fontWeight: 600 }}>{d.topic}</span><span style={{ color: C.faint }}>Mục tiêu: {d.goal}</span></span>}
                        <span style={{ minWidth: 0, display: 'grid', gap: 4 }}>
                          <span style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}><Pill t={KIND[d.kind]} /><span style={{ fontSize: 12, color: C.faint }}>{d.channel}</span>{phone && <Pill t={dayPill(d)} />}</span>
                          <span style={{ fontSize: 14, fontWeight: 600 }}>{d.title}</span>
                          {phone && <span style={{ fontSize: 12, color: C.faint }}>{d.topic} · {d.goal}</span>}
                        </span>
                        {!phone && <Pill t={dayPill(d)} />}
                      </span>
                    }>
                    <div style={{ display: 'grid', gap: 10, gridTemplateColumns: phone || !d.posts.length ? '1fr' : 'minmax(0,3fr) minmax(0,2fr)' }}>
                      <Brief show={d.show} value={d.value} measure={d.measure} source={d.source} fallback={d.fallback} />
                      {d.posts.length > 0 && (
                        <div style={{ display: 'grid', gap: 6, alignContent: 'start' }}>
                          <span style={{ fontSize: 12, fontWeight: 700, color: C.faint, textTransform: 'uppercase', letterSpacing: '.06em' }}>Bài đã đăng</span>
                          {d.posts.map((p, i) => (
                            <a key={i} href={p.href ?? undefined} target="_blank" rel="noreferrer" style={{ display: 'flex', gap: 8, alignItems: 'center', textDecoration: 'none', color: C.ink, ...box, padding: 8 }}>
                              {p.img && <img src={p.img} alt="" loading="lazy" style={{ width: 40, height: 40, objectFit: 'cover', borderRadius: 3, flex: 'none' }} />}
                              <span style={{ minWidth: 0, fontSize: 13 }}><b style={{ textTransform: 'capitalize' }}>{p.platform}</b><span style={{ display: 'block', color: C.mute, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.text || 'Xem bài'}</span></span>
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  </Row>
                ))}
                {extra.map((it, i) => {
                  const id = `w${w.no}-x${i}`;
                  return (
                    <Row key={id} open={open === id} onToggle={() => setOpen(open === id ? null : id)}
                      head={
                        <span style={{ display: 'grid', gridTemplateColumns: phone ? '52px minmax(0,1fr)' : '64px 220px minmax(0,1fr) auto', gap: phone ? 8 : 12, alignItems: 'start' }}>
                          <span style={{ fontSize: 13, color: C.faint }}>Trong tuần</span>
                          {!phone && <span style={{ fontSize: 13, color: C.faint }}>Việc thêm của tuần</span>}
                          <span style={{ minWidth: 0, display: 'grid', gap: 4 }}>
                            <span style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}><Pill t={KIND[it.kind]} /><span style={{ fontSize: 12, color: C.faint }}>{it.channel}</span></span>
                            <span style={{ fontSize: 14, fontWeight: 600 }}>{it.title}</span>
                          </span>
                          {!phone && <span />}
                        </span>
                      }>
                      <Brief show={it.show} value={it.value} measure={it.measure} />
                    </Row>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

const TABS = [['thang', 'Lịch cả tháng'], ['tuan', 'Lộ trình 15 chủ đề · 3 tháng'], ['nganh', 'Chủ đề theo ngành'], ['kenh', 'Nhiệm vụ từng kênh']] as const;

export function ContentPlan({ plan, today, phone }: { plan: ContentPlanView; today: string; phone: boolean }) {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('thang');
  const cal = plan.calendar;
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div style={{ borderTop: `2px solid ${C.ink}`, paddingTop: 12, display: 'grid', gap: 6, maxWidth: 820 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}>
          <span style={docLabel}>Giai đoạn</span>
          <b style={{ fontFamily: serif, fontSize: 18, fontWeight: 600 }}>{plan.phaseName}</b>
          <span style={{ fontSize: 13, color: C.faint }}>· viết cho {plan.trade}</span>
        </div>
        <span style={{ fontSize: 14, color: C.mute }}>{plan.phaseWhy}</span>
        {plan.lean && <span style={{ fontSize: 14, color: C.warn, borderLeft: `2px solid ${C.warn}`, paddingLeft: 12 }}><b>Tháng này dồn vào:</b> {plan.lean}</span>}
      </div>

      {cal && (
        <div role="tablist" aria-label="Kế hoạch" style={{ display: 'flex', gap: 28, borderBottom: `1px solid ${C.line}`, overflowX: 'auto', overflowY: 'hidden', scrollbarWidth: 'none' }}>
          {TABS.map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
              style={{ flex: 'none', border: 0, borderBottom: `2px solid ${tab === k ? C.ink : 'transparent'}`, marginBottom: -1, padding: '8px 0', fontSize: 14, fontWeight: tab === k ? 700 : 500, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap',
                background: 'none', color: tab === k ? C.ink : C.mute }}>
              {label}
            </button>
          ))}
        </div>
      )}

      {cal && tab === 'thang' && <MonthCalendar plan={plan} cal={cal} today={today} phone={phone} />}
      {cal && cal.note && (tab === 'thang' || tab === 'tuan') && (
        <div style={{ ...box, fontSize: 14, lineHeight: 1.65, color: C.mute }}><b style={{ color: C.ink }}>Ghi chú lộ trình:</b> {cal.note}</div>
      )}

      {cal && tab === 'tuan' && (
        <div style={{ display: 'grid', gap: 8 }}>
          {cal.theme && (
            <div style={{ ...box, display: 'grid', gap: 4, fontSize: 14 }}>
              <div><b>Tháng này:</b> {cal.theme.season} · mẫu chính “{cal.theme.design}” · ưu đãi “{cal.theme.offer}”</div>
              {cal.theme.holidays.length > 0 && (
                <div style={{ color: C.faint }}>Ngày lễ: {cal.theme.holidays.map((h) => `${h.name} (${Number(h.date.slice(8))}/${Number(h.date.slice(5, 7))})`).join(' · ')}. Bài ưu đãi được dời lên ngay trước ngày lễ lớn.</div>
              )}
            </div>
          )}
          {cal.three ? (
            <div style={{ ...box, padding: '6px 4px' }}><ThreeMonths view={cal.three} tone="doc" phone={phone} current={cal.days[0]?.date.slice(0, 7)} /></div>
          ) : (
          <div style={{ ...box, overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: phone ? 0 : 640 }}>
              <thead><tr><th style={th}>Ngày</th><th style={th}>Chủ đề</th><th style={th}>Tháng này</th><th style={th}>Mục tiêu marketing</th><th style={{ ...th, textAlign: 'right' }}>Đăng</th></tr></thead>
              <tbody>{cal.week.map((w) => (
                <tr key={w.wd} style={{ opacity: w.on ? 1 : 0.55 }}>
                  <td style={{ ...td, fontWeight: 600, whiteSpace: 'nowrap' }}>{w.day}</td>
                  <td style={td}>{w.topic}</td>
                  <td style={{ ...td, fontWeight: 600 }}>{w.angle || '—'}</td>
                  <td style={td}>{w.goal}</td>
                  <td style={{ ...td, textAlign: 'right' }}>{w.on ? <b style={{ color: C.go }}>✓</b> : <span style={{ color: C.faint }}>—</span>}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          )}
          {!cal.three && <div style={{ fontSize: 13, color: C.faint }}>15 chủ đề giữ nguyên mỗi tháng, nhưng góc viết đổi theo tháng, theo mùa và ngày lễ của khu vực tiệm. Hệ thống tự điền vào Plan tháng mỗi ngày (chỉ điền ngày còn trống); bài nào tiệm có ý riêng thì đội Lumio đổi theo.</div>}
        </div>
      )}

      {cal && tab === 'nganh' && (
        <div style={{ ...box, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr><th style={th}>Chủ đề</th><th style={th}>Với {cal.matrixTrade}</th></tr></thead>
            <tbody>{cal.matrix.map((m) => (
              <tr key={m.topic}><td style={{ ...td, fontWeight: 600, whiteSpace: 'nowrap' }}>{m.topic}</td><td style={td}>{m.ours}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}

      {cal && tab === 'kenh' && (
        <div style={{ display: 'grid', gap: 8 }}>
          <div style={{ ...box, overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: phone ? 0 : 560 }}>
              <thead><tr><th style={th}>Kênh</th><th style={th}>Nội dung ưu tiên</th><th style={{ ...th, textAlign: 'right' }}>Tiệm</th></tr></thead>
              <tbody>{cal.channels.map((c) => (
                <tr key={c.key}>
                  <td style={{ ...td, fontWeight: 600, whiteSpace: 'nowrap' }}>{c.name}</td>
                  <td style={td}>{c.duty}</td>
                  <td style={{ ...td, textAlign: 'right', whiteSpace: 'nowrap' }}>
                    {c.state === 'on' ? <span style={{ color: C.go, fontWeight: 600 }}>Đang chạy</span> : c.state === 'missing' ? <span style={{ color: C.bad, fontWeight: 600 }}>Chưa có · nên mở</span> : <span style={{ color: C.faint }}>Tuỳ chọn</span>}
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <div style={{ fontSize: 13, color: C.faint }}>Một ý tưởng có thể dùng lại trên nhiều kênh, nhưng cách trình bày, kích thước và lời mời đặt lịch phải hợp với từng kênh.</div>
        </div>
      )}
    </div>
  );
}


/* ── rt483: one large chart for the report tab ────────────────── */

export function BigBars({ trend: raw, live, phone, walkin = false }: { trend: TrendMonth[]; live: boolean; phone: boolean; walkin?: boolean }) {
  // rt528: a business not booking on Lumio is drawn by calls + directions from Google instead.
  const trend = walkin ? raw.map((t) => ({ ...t, booked: (t.calls ?? 0) + (t.directions ?? 0) })) : raw;
  if (trend.length < 2 || (walkin && raw.every((t) => t.calls === null && t.directions === null))) return null;
  const max = Math.max(1, ...trend.map((t) => t.booked));
  const H = phone ? 150 : 200;
  return (
    <div style={{ ...box, padding: phone ? '16px 14px' : '20px 22px', display: 'grid', gap: 12 }}>
      <div style={{ display: 'grid', gap: 2 }}>
        <b style={{ fontFamily: serif, fontSize: 18, fontWeight: 600 }}>{walkin ? 'Khách gọi và chỉ đường theo tháng' : 'Lịch hẹn mới theo tháng'}</b>
        <span style={{ fontSize: 13, color: C.mute }}>{walkin ? 'Bấm gọi và chỉ đường trên Google Maps.' : 'Đặt online, gọi, nhắn và tại quầy.'}{live ? ' Cột cuối là tháng này, tính đến hôm nay.' : ''}</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: phone ? 8 : 18, height: H + 26, borderBottom: `1px solid ${C.line}` }}>
        {trend.map((t, i) => {
          const last = i === trend.length - 1;
          return (
            <div key={t.month} style={{ flex: 1, minWidth: 0, display: 'grid', gap: 4, justifyItems: 'center', alignContent: 'end' }}>
              <span style={{ fontSize: 14, fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: last ? C.blue : C.ink }}>{t.booked}</span>
              <span style={{ width: '100%', maxWidth: 72, height: Math.max(4, (t.booked / max) * H), borderRadius: 0, background: last ? C.ink : C.grey, opacity: last && live ? 0.85 : 1 }} />
            </div>
          );
        })}
      </div>
      <div style={{ display: 'flex', gap: phone ? 8 : 18 }}>
        {trend.map((t) => <span key={t.month} style={{ flex: 1, minWidth: 0, textAlign: 'center', fontSize: 13, color: C.faint }}>T{Number(t.month.slice(5))}/{t.month.slice(2, 4)}</span>)}
      </div>
    </div>
  );
}
