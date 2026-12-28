/**
 * rt722 — the four cards of the approved nail program ("Chương trình kéo khách
 * cho tiệm nail", 28/12/2026): near the shop, first visit, coming back, season.
 * The owner's link and the team's page draw the same cards; only what stands at
 * each end of a line differs (a tick, a state, a button).
 */
import { useState, type CSSProperties, type ReactNode } from 'react';
import type { Peek, PlayFace, Road } from './play-ui';

export const PARTS: { n: 1 | 2 | 3 | 4 | 5; bg: string; vi: [string, string]; en: [string, string] }[] = [
  { n: 1, bg: '#1e4d8c', vi: ['Khách gần tiệm', 'Có lý do ghé tiệm mình, và không đổi sang tiệm khác'], en: ['People near you', 'A reason to come in, and a reason to stay'] },
  { n: 2, bg: '#8f2a56', vi: ['Khách mới', 'Để khách yên tâm đến lần đầu'], en: ['New clients', 'So the first visit feels easy'] },
  { n: 3, bg: '#1f4d3a', vi: ['Tự động giữ chân khách', 'Hệ thống tự làm đúng lúc, nhân viên không phải nhớ'], en: ['Keeping clients, automatically', 'Each step on time, nothing for your staff to remember'] },
  { n: 4, bg: '#b4532a', vi: ['Sự kiện theo mùa', 'Thêm một món quà vào lúc tiệm vắng hoặc dịp lễ'], en: ['Seasonal events', 'A small gift in quiet weeks and on holidays'] },
  { n: 5, bg: '#5b3a75', vi: ['Tài khoản của khách', 'Khách mở trên điện thoại, xem ưu đãi và điểm của mình'], en: ['Your client’s own account', 'On their phone: their rewards and points'] },
];
/** rt727: card 1 says two things: why a neighbour comes in, and why they do not leave */
const COME = ['Kéo khách đến', 'To bring them in']; const STAY = ['Giữ khách ở lại', 'To keep them'];
const nearLead = (key: string) => (['fix', 'pre', 'wait'].includes(key) ? STAY : COME);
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
/**
 * rt725 — what a client sees in their account, drawn small. In the language the
 * SHOP'S CLIENTS read (`lang`), with this shop's own levels; the page itself is
 * /c/<salon>, tab "Ưu đãi".
 */
export function AccountPeek({ peek, lang, vi, phone, url, flat = false }: { peek: Peek; lang: 'vi' | 'en'; vi: boolean; phone: boolean; url?: string | null; flat?: boolean }) {
  const L = (a: string, b: string) => (lang === 'vi' ? a : b); const c = '#5b3a75'; const made = Math.max(1, peek.visit - 2);
  const row: CSSProperties = { display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12, padding: '6px 0', borderTop: '1px solid #eeeaf2' };
  return (
    <div style={{ display: 'grid', gridTemplateColumns: phone ? 'minmax(0, 1fr)' : '216px minmax(0, 1fr)', gap: phone ? 12 : 18, alignItems: 'center', padding: phone ? 14 : 18, borderBottom: phone ? `1px solid ${flat ? 'var(--line)' : '#ebe8e1'}` : 0 }}>
      <div lang={lang} aria-hidden style={{ width: 216, justifySelf: 'center', background: '#fff', color: '#2b2433', border: '1px solid #d9d2e0', borderRadius: 20, padding: 12, boxShadow: '0 6px 18px rgba(60,40,80,.10)' }}>
        <b style={{ display: 'block', fontSize: 14, fontWeight: 600 }}>{L('Chào Lan', 'Hi Lan')}</b>
        <div style={{ background: '#f4eff8', borderRadius: 12, padding: '10px 11px', margin: '8px 0 6px' }}>
          <span style={{ display: 'block', fontSize: 12, color: '#6b5c78' }}>{L(`Bạn đã đến ${made} lần`, `${made} visits so far`)}</span>
          <b style={{ display: 'block', fontSize: 14, fontWeight: 600, lineHeight: 1.35 }}>{L(`Lần ${peek.visit} giảm ${peek.percent}%`, `Visit ${peek.visit}: ${peek.percent}% off`)}</b>
          <span style={{ display: 'grid', gridTemplateColumns: `repeat(${peek.visit}, 1fr)`, gap: 4, marginTop: 8 }}>{Array.from({ length: peek.visit }, (_, i) => <i key={i} style={{ height: 6, borderRadius: 3, background: i < made ? c : '#ddd2e6' }} />)}</span>
        </div>
        <div style={{ ...row, borderTop: 0 }}><span>{L('Điểm', 'Points')}</span><b style={{ fontWeight: 600 }}>{peek.points}</b></div>
        <div style={row}><span>{L('Thẻ quà', 'Gift card')}</span><b style={{ fontWeight: 600 }}>{peek.card}</b></div>
        <div style={row}><span>{L('Rủ bạn', 'Invite a friend')}</span><b style={{ fontWeight: 600 }}>{peek.friend}</b></div>
        <span style={{ display: 'block', background: c, color: '#fff', borderRadius: 9, textAlign: 'center', fontSize: 12, fontWeight: 600, padding: '8px 4px', marginTop: 6 }}>{L('Đặt lại như lần trước', 'Book the same again')}</span>
      </div>
      <div style={{ fontSize: 14, lineHeight: 1.55, display: 'grid', gap: 8, minWidth: 0 }}>
        <span>{vi ? 'Khách đăng nhập bằng số điện thoại hoặc email, không cần mật khẩu, không cần tải ứng dụng.' : 'Clients sign in with their phone or email. No password, no app store.'}</span>
        <span style={{ color: flat ? 'var(--c94a3b8)' : '#6b645d' }}>{vi ? 'Hình minh họa, số trong hình là ví dụ.' : 'Illustration, with example numbers.'}</span>
        {url && <a href={url} target="_blank" rel="noreferrer" style={{ color: flat ? 'var(--ink-link)' : c, fontWeight: 600, minHeight: 32, display: 'inline-flex', alignItems: 'center' }}>{vi ? 'Mở trang của tiệm' : 'Open your salon’s page'}</a>}
      </div>
    </div>
  );
}

export function BoardCards({ plays, vi, phone, flat = false, start, end, more, dim, account }: {
  plays: PlayFace[]; vi: boolean; phone: boolean; flat?: boolean;
  /** the picture on top of the account card */ account?: ReactNode;
  start?: (p: PlayFace) => ReactNode; end?: (p: PlayFace) => ReactNode; more: (p: PlayFace) => ReactNode; dim?: (p: PlayFace) => boolean;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const line = flat ? 'var(--line)' : '#ebe8e1'; const soft = flat ? 'var(--c94a3b8)' : '#6b645d';
  const card = (part: (typeof PARTS)[number]) => {
        const rows = plays.filter((p) => p.board?.part === part.n); if (!rows.length) return null;
        const wide = part.n === 5 && !!account && !phone;
        const [title, sub] = vi ? part.vi : part.en;
        return (
          <section key={part.n} aria-label={title} style={{ background: flat ? 'var(--c111827)' : '#fff', border: `1px solid ${line}`, borderRadius: 14, overflow: 'hidden', minWidth: 0 }}>
            <div style={{ background: part.bg, color: '#fff', padding: phone ? '11px 14px' : '12px 18px', display: 'grid', gridTemplateColumns: '30px minmax(0, 1fr)', alignItems: 'center' }}>
              <span aria-hidden style={{ fontSize: 20, fontWeight: 500, lineHeight: 1, opacity: 0.85 }}>{part.n}</span>
              <div><h3 style={{ margin: 0, fontSize: phone ? 16 : 18, lineHeight: 1.35, fontWeight: 600 }}>{title}</h3><div style={{ fontSize: 14, lineHeight: 1.4, fontWeight: 400, opacity: 0.88 }}>{sub}</div></div>
            </div>
            <div style={wide ? { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', alignItems: 'center' } : undefined}>
            {part.n === 5 && account}
            <div style={wide ? { borderLeft: `1px solid ${line}` } : undefined}>
            {rows.map((p, i) => {
              const lead = part.n === 1 ? nearLead(p.key) : null; const says = lead && (!i || nearLead(rows[i - 1].key) !== lead) ? lead[vi ? 0 : 1] : null;
              const w = lineWords(p, vi); const isOpen = open === p.key; const left = start?.(p); const right = end?.(p);
              return (
                <div key={p.key} style={{ borderTop: i ? `1px solid ${line}` : 0, padding: phone ? '0 14px' : '0 18px' }}>
                  {says && <div style={{ fontSize: 13, fontWeight: 600, color: flat ? 'var(--ink-link)' : part.bg, paddingTop: 11 }}>{says}</div>}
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
            </div></div>
          </section>
        );
  };
  // on a wide page two columns, each its own height, so no card leaves a hole beside it; the account goes across
  const stack = (ns: number[]) => <div key={ns.join()} style={{ display: 'grid', gap: phone ? 12 : 16, alignContent: 'start', minWidth: 0 }}>{PARTS.filter((x) => ns.includes(x.n)).map(card)}</div>;
  if (phone) return stack([1, 2, 3, 4, 5]);
  return <div style={{ display: 'grid', gap: 16 }}><div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 16, alignItems: 'start' }}>{[[1, 3], [2, 4]].map(stack)}</div>{stack([5])}</div>;
}
