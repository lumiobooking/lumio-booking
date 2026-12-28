/**
 * rt722 — the four cards of the approved nail program ("Chương trình kéo khách
 * cho tiệm nail", 28/12/2026): near the shop, first visit, coming back, season.
 * The owner's link and the team's page draw the same cards; only what stands at
 * each end of a line differs (a tick, a state, a button).
 */
import { useState, type ReactNode } from 'react';
import type { PlayFace, Road } from './play-ui';

export const PARTS: { n: 1 | 2 | 3 | 4; bg: string; vi: [string, string]; en: [string, string] }[] = [
  { n: 1, bg: '#1e4d8c', vi: ['Khách gần tiệm', 'Để khách chọn mình thay vì tiệm bên cạnh'], en: ['People near you', 'So they choose you, not the salon next door'] },
  { n: 2, bg: '#8f2a56', vi: ['Khách mới', 'Để khách yên tâm đến lần đầu'], en: ['New clients', 'So the first visit feels easy'] },
  { n: 3, bg: '#1f4d3a', vi: ['Khách thân thiết', 'Để khách không muốn đổi tiệm'], en: ['Regulars', 'So they have no reason to switch'] },
  { n: 4, bg: '#b4532a', vi: ['Sự kiện theo mùa', 'Thêm một món quà vào lúc tiệm vắng hoặc dịp lễ'], en: ['Seasonal events', 'A small gift in quiet weeks and on holidays'] },
];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const day = (d: string, vi: boolean) => { const m = Number(d.slice(5, 7)); const n = Number(d.slice(8, 10)); return vi ? `${n}/${m}` : `${MON[m - 1]} ${n}`; };
export const spanWords = (s: { from: string; to: string }, vi: boolean) => (vi ? `${day(s.from, true)} – ${day(s.to, true)}` : s.from.slice(0, 7) === s.to.slice(0, 7) ? `${day(s.from, false)} – ${Number(s.to.slice(8, 10))}` : `${day(s.from, false)} – ${day(s.to, false)}`);
export const lineWords = (p: PlayFace, vi: boolean) => (vi || !p.board ? { title: p.title, sub: p.sub, worst: p.worst, rules: p.rules } : p.board.en);

/** What the shop's own rows say, in one strip. */
export function ShopStrip({ road, vi, phone, flat = false }: { road: Road; vi: boolean; phone: boolean; flat?: boolean }) {
  const k = vi ? 'vi' : 'en'; const soft = flat ? 'var(--c94a3b8)' : '#57534e';
  return (
    <section aria-label={vi ? 'Số liệu của tiệm' : 'Your numbers'} style={{ background: flat ? 'var(--c111827)' : '#fff', border: `1px solid ${flat ? 'var(--line)' : '#ebe8e1'}`, borderRadius: 14, padding: phone ? 14 : '14px 18px', display: 'grid', gap: 10 }}>
      <b style={{ fontSize: 15, fontWeight: 600 }}>{vi ? 'Số liệu của tiệm' : 'Your numbers'}</b>
      {road.facts.length > 0 && <div style={{ display: 'grid', gridTemplateColumns: phone ? 'repeat(2, minmax(0, 1fr))' : `repeat(${Math.min(5, road.facts.length)}, minmax(0, 1fr))`, gap: phone ? 12 : 18 }}>{road.facts.map((f) => <div key={f.label.vi} style={{ minWidth: 0 }}><span style={{ display: 'block', fontSize: 13, color: soft }}>{f.label[k]}</span><b style={{ fontSize: 15, fontWeight: 600, lineHeight: 1.4 }}>{f.value[k]}</b></div>)}</div>}
      {road.thin && <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: soft }}>{vi ? 'Tiệm chưa có đủ lịch hẹn trên Lumio để tính ngày vắng và khách quay lại. Lộ trình này dựa trên menu và các kênh đã kết nối, sẽ tự chỉnh khi có thêm số liệu.' : 'There are not enough bookings on Lumio yet to read your quiet days and returning clients. This plan stands on your menu and connected channels, and adjusts as numbers come in.'}</p>}
    </section>
  );
}

/** The plan of this shop: what to get ready, then week by week, each with the number that put it there. */
export function RoadSteps({ road, plays, vi, phone, flat = false, link }: { road: Road; plays: PlayFace[]; vi: boolean; phone: boolean; flat?: boolean; link?: (href: string) => ReactNode }) {
  const k = vi ? 'vi' : 'en'; const strong = flat ? 'var(--ink-warn)' : '#8a3a18'; const soft = flat ? 'var(--c94a3b8)' : '#57534e';
  const steps = road.steps.filter((s) => s.key !== 'later'); const later = road.steps.find((s) => s.key === 'later');
  const title = (key: string) => { const p = plays.find((x) => x.key === key); return p ? `${lineWords(p, vi).title}${p.board?.span ? ` (${spanWords(p.board.span, vi)})` : ''}` : ''; };
  const known = (xs: Road['steps'][number]['lines']) => xs.filter((l) => plays.some((p) => p.key === l.key));
  const cols = steps.filter((s) => s.note || known(s.lines).length);
  return (
    <section style={{ background: flat ? 'var(--c111827)' : '#fdf3ec', border: `1px solid ${flat ? 'var(--line)' : '#f3dfd0'}`, borderRadius: 14, padding: phone ? 14 : '16px 18px', display: 'grid', gap: 14 }}>
      <h3 style={{ margin: 0, fontSize: 18, lineHeight: 1.35, fontWeight: 600 }}>{vi ? 'Lộ trình của tiệm' : 'Your plan'}</h3>
      {road.needs.length > 0 && <div style={{ fontSize: 14, lineHeight: 1.6 }}><b style={{ display: 'block', color: strong, fontWeight: 600 }}>{vi ? 'Cần chuẩn bị' : 'To get ready'}</b>{road.needs.map((n) => <div key={n.key} style={{ display: 'flex', gap: 12, alignItems: 'baseline', flexWrap: 'wrap' }}><span>{n[k]}.</span>{link && n.href ? link(n.href) : null}</div>)}</div>}
      <div style={{ display: 'grid', gridTemplateColumns: phone ? 'minmax(0, 1fr)' : `repeat(${Math.max(1, cols.length)}, minmax(0, 1fr))`, gap: phone ? 14 : 22 }}>
        {cols.map((s) => <div key={s.key} style={{ fontSize: 14, lineHeight: 1.5, display: 'grid', gap: 8, alignContent: 'start' }}><b style={{ color: strong, fontWeight: 600 }}>{s.name[k]}</b>{s.note && <b style={{ fontWeight: 600 }}>{s.note[k]}</b>}{known(s.lines).map((l) => <div key={l.key}><b style={{ display: 'block', fontWeight: 600 }}>{title(l.key)}</b>{l.why && <span style={{ color: soft }}>{l.why[k]}.</span>}</div>)}</div>)}
      </div>
      {later && known(later.lines).length > 0 && <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}><b style={{ color: strong, fontWeight: 600 }}>{later.name[k]}: </b>{vi ? 'bật dần các phần còn lại, từng nhóm một.' : 'the rest, one group at a time.'}</p>}
    </section>
  );
}

/** `flat` = inside a themed page. `start` and `end` stand at each side of a line; `more` opens under it. */
export function BoardCards({ plays, vi, phone, flat = false, start, end, more, dim }: {
  plays: PlayFace[]; vi: boolean; phone: boolean; flat?: boolean;
  start?: (p: PlayFace) => ReactNode; end?: (p: PlayFace) => ReactNode; more: (p: PlayFace) => ReactNode; dim?: (p: PlayFace) => boolean;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const line = flat ? 'var(--line)' : '#ebe8e1'; const soft = flat ? 'var(--c94a3b8)' : '#6b645d';
  return (
    <div style={{ display: 'grid', gridTemplateColumns: phone ? 'minmax(0, 1fr)' : 'repeat(2, minmax(0, 1fr))', gap: phone ? 12 : 16, alignItems: 'start' }}>
      {PARTS.map((part) => {
        const rows = plays.filter((p) => p.board?.part === part.n); if (!rows.length) return null;
        const [title, sub] = vi ? part.vi : part.en;
        return (
          <section key={part.n} aria-label={title} style={{ background: flat ? 'var(--c111827)' : '#fff', border: `1px solid ${line}`, borderRadius: 14, overflow: 'hidden', minWidth: 0 }}>
            <div style={{ background: part.bg, color: '#fff', padding: phone ? '11px 14px' : '12px 18px', display: 'grid', gridTemplateColumns: '30px minmax(0, 1fr)', alignItems: 'center' }}>
              <span aria-hidden style={{ fontSize: 20, fontWeight: 500, lineHeight: 1, opacity: 0.85 }}>{part.n}</span>
              <div><h3 style={{ margin: 0, fontSize: phone ? 16 : 18, lineHeight: 1.35, fontWeight: 600 }}>{title}</h3><div style={{ fontSize: 14, lineHeight: 1.4, fontWeight: 400, opacity: 0.88 }}>{sub}</div></div>
            </div>
            {rows.map((p, i) => {
              const w = lineWords(p, vi); const isOpen = open === p.key; const left = start?.(p); const right = end?.(p);
              return (
                <div key={p.key} style={{ borderTop: i ? `1px solid ${line}` : 0, padding: phone ? '0 14px' : '0 18px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 64 }}>
                    {left}
                    <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : p.key)} style={{ font: 'inherit', color: 'inherit', background: 'none', border: 0, padding: '10px 0', cursor: 'pointer', textAlign: 'left', flex: 1, minWidth: 0, display: 'flex', gap: 12, alignItems: 'center', opacity: dim?.(p) ? 0.55 : 1 }}>
                      <span style={{ minWidth: 0, flex: 1 }}>
                        {p.board?.span && <span style={{ display: 'inline-block', background: '#fde8db', color: '#8a3a18', borderRadius: 7, padding: '1px 9px', fontSize: 13, fontWeight: 500, marginBottom: 3 }}>{spanWords(p.board.span, vi)}</span>}
                        <b style={{ display: 'block', fontSize: phone ? 15 : 16, lineHeight: 1.4, fontWeight: 600 }}>{w.title}</b>
                        <span style={{ display: 'block', fontSize: 14, lineHeight: 1.45, color: soft }}>{w.sub}</span>
                      </span>
                      <span aria-hidden style={{ color: flat ? 'var(--c94a3b8)' : '#a8a29e', fontSize: 16, lineHeight: 1, transform: isOpen ? 'rotate(90deg)' : 'none' }}>›</span>
                    </button>
                    {right}
                  </div>
                  {isOpen && <div style={{ padding: '0 0 16px', fontSize: 14, lineHeight: 1.55, display: 'grid', gap: 10 }}>{more(p)}</div>}
                </div>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}
