'use client';

/**
 * rt712 — the team's page for ONE shop's programs: read and understand it, put
 * in the shop's own prices, see what the client will see, then — once the owner
 * said yes on the link — tick the setup off and start the 14 days.
 * Lumio team only (the server refuses everyone else). Every "Mở" goes to the
 * screen where the switch really is; nothing is switched on from here.
 */
import Link from 'next/link';
import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { useAuth } from '../../lib/auth';
import { apiFetch } from '../../lib/api';
import { useIsMobile } from '../../lib/responsive';
import { PlanLinkButton } from '../PlanLinkButton';
import { OwnerPlays } from './OwnerPlays';
import { TeamEdits, type EditAnswer, type TeamEdit } from './TeamEdits';
import { HoodZips, LevelFields, TeamBoardDo, TeamBoardRead, type BoardInfo, type Levels, type ReadInfo } from './TeamBoard';
import { bodyTrade, HeadCard, PlayFacts, Poster, Tag, daysOf, playColor, type OwnerPlaysView, type PlayFace, type PlayGroup, type Road } from './play-ui';

interface Priced { name: string; cents: number; min: number }
interface Nums { main: Priced | null; side: Priced | null; pct: number; gift: number; cardPay: number; cardKeep: number; ads: number; lv: Levels; more?: Record<string, Priced | null> }
interface Play extends PlayFace { say: string; tasks: { key: string; text: string; href: string | null }[]; loss: string | null }
type Texts = Record<string, Partial<Record<'title' | 'head' | 'sub' | 'rules', string>>>;
interface TradeInfo { key: string; options: { key: string; vi: string }[]; sure: boolean; menuSays: string | null; /** rt732: the other trades confirmed, and what the menu shows */ extra?: string[]; seen?: { key: string; n: number }[] }
export interface TeamPlaysData {
  tradeInfo: TradeInfo;
  /** rt722, nail: the one program in four parts, and what is really on */
  board?: BoardInfo | null;
  /** rt723: this shop's own plan, and what was read to make it */
  road?: Road | null; read?: ReadInfo | null;
  /** a shop still on the set it agreed to before */
  older?: boolean;
  /** rt732: the price each other trade needs; false = a trade with no levels to set */
  more?: { key: string; vi: string; label: string }[]; levels?: boolean;
  salon: string; trade: string; group: PlayGroup | null; currency: string; help: { main: string; side: string | null; pct: boolean; gift: boolean };
  /** rt728: the postal codes of the neighbours' programme */ hood?: { zips: string[]; tick: boolean; saved: boolean } | null;
  sent: boolean; sentAt: string | null; ready: boolean; nums: Nums; off: string[]; text: Texts; plays: Play[]; locked: { title: string; needs: string }[];
  auto: { key: string; type: 1 | 2; when: string; does: string; href: string; on: boolean | null }[]; menu: Priced[]; blockers: string[];
  decision: { picks?: string[]; rush: string[]; first: string | null; keep: string | null; card: boolean; auto: boolean; by: string; at: string; note: string } | null; ask: { note: string; by: string; at: string } | null;
  changed: string[]; done: Record<string, Record<string, { at: string; by: string }>>; run: Record<string, { from: string; to: string | null; day: number | null }>;
  /** what the client's link shows now; `auto` = this page in the old table's place, with menu prices nobody checked yet */
  link?: 'sent' | 'auto' | 'hold' | 'none'; linkWhy?: string | null; /** rt733: no price of its own yet, the sums use a usual one */ usual?: boolean; /** rt734: what one press switched on, and what still waits */ bulk?: { on: number; skipped: { title: string; why: string }[] };
  /** rt753: what the owner asked to change, the running lines whose new level is not applied yet, and why one could not be */
  edits?: TeamEdit[]; due?: string[]; late?: string | null;
  stage: 'draft' | 'sent' | 'ask' | 'setup' | 'running'; preview: OwnerPlaysView | null;
}
type Tab = 'read' | 'client' | 'do';

const card: CSSProperties = { background: 'var(--c111827)', border: '1px solid var(--line)', borderRadius: 16, padding: 16, minWidth: 0 };
const mute: CSSProperties = { color: 'var(--c94a3b8)' };
const h2: CSSProperties = { margin: 0, fontSize: 20, lineHeight: 1.3, fontWeight: 700 };
const field: CSSProperties = { font: 'inherit', fontSize: 15, minHeight: 44, borderRadius: 10, border: '1px solid var(--c334155)', background: 'var(--c0f172a)', color: 'var(--ce2e8f0)', padding: '8px 10px', width: '100%', boxSizing: 'border-box' };
const lab: CSSProperties = { display: 'grid', gap: 6, fontSize: 14, fontWeight: 600, minWidth: 0 };
const solid: CSSProperties = { font: 'inherit', fontSize: 15, fontWeight: 700, minHeight: 44, padding: '0 18px', borderRadius: 10, border: 0, background: '#4f46e5', color: '#fff', cursor: 'pointer' };
const plain: CSSProperties = { ...solid, background: 'transparent', color: 'var(--ce2e8f0)', border: '1px solid var(--c334155)' };
const link: CSSProperties = { font: 'inherit', fontSize: 15, fontWeight: 700, color: 'var(--ink-link)', background: 'none', border: 0, padding: 0, minHeight: 44, cursor: 'pointer', textAlign: 'left', display: 'inline-flex', alignItems: 'center', textDecoration: 'none' };

const STEPS = ['Kiểm tra giá', 'Hiện cho chủ xem', 'Chủ chốt', 'Triển khai'];
const STEP_OF: Record<TeamPlaysData['stage'], number> = { draft: 0, sent: 2, ask: 2, setup: 3, running: 3 };
/** The mockup's last page, folded under the setup. */
const FIX: [string, string][] = [
  ['Ít khách hỏi', 'Đổi video và câu mở đầu, giữ nguyên chương trình'], ['Nhiều khách hỏi, ít khách đặt', 'Trả lời nhanh hơn, báo giá ngay từ câu đầu'],
  ['Khách đặt lịch nhưng không đến', 'Nhắc khách trước một ngày và trước ba giờ'], ['Khách đến nhưng không quay lại', 'Tạm dừng thu hút khách mới, cải thiện tay nghề và phục vụ trước'], ['Từ 3 trong 10 khách dùng thử rồi ra về', 'Tạm dừng, xem lại tay nghề và cách tư vấn'],
];

function Fold({ title, children, open: first = false }: { title: string; children: ReactNode; open?: boolean }) {
  const [open, setOpen] = useState(first);
  return <div style={{ display: 'grid', gap: 12 }}><button type="button" aria-expanded={open} onClick={() => setOpen(!open)} style={link}>{open ? '▾' : '▸'}&nbsp;{title}</button>{open && children}</div>;
}

/** Money as typed: whole đồng in Vietnam, dollars and cents elsewhere. */
function Money({ label, value, vnd, onChange }: { label: string; value: number; vnd: boolean; onChange: (minor: number) => void }) {
  const show = (n: number) => (vnd ? String(n) : String(n / 100));
  const [t, setT] = useState(show(value));
  useEffect(() => { setT((was) => (Math.round((Number(was) || 0) * (vnd ? 1 : 100)) === value ? was : show(value))); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [value, vnd]);
  return (
    <label style={lab}>{label}{vnd ? ' (đ)' : ' ($)'}
      <input style={field} inputMode="decimal" value={t} onChange={(e) => { const s = e.target.value.replace(/[^\d.]/g, ''); setT(s); onChange(Math.round((Number(s) || 0) * (vnd ? 1 : 100))); }} />
    </label>
  );
}

function PriceOf({ label, value, menu, vnd, onChange }: { label: string; value: Priced | null; menu: Priced[]; vnd: boolean; onChange: (p: Priced | null) => void }) {
  const at = value ? menu.findIndex((m) => m.name === value.name && m.cents === value.cents) : -1;
  const [hand, setHand] = useState(menu.length === 0);
  const money = (n: number) => (vnd ? `${n.toLocaleString('vi-VN')}đ` : `$${(n / 100).toLocaleString('en-US')}`);
  if (hand || (value && at < 0 && menu.length > 0)) {
    return (
      <div style={{ display: 'grid', gap: 4 }}>
        <Money label={label} value={value?.cents ?? 0} vnd={vnd} onChange={(cents) => onChange(cents > 0 ? { name: value?.name || label, cents, min: value?.min || 60 } : null)} />
        {menu.length > 0 && <button type="button" style={{ ...link, fontSize: 14 }} onClick={() => { setHand(false); onChange(null); }}>Chọn từ menu</button>}
      </div>
    );
  }
  return (
    <label style={lab}>{label}
      <select style={field} value={at} onChange={(e) => { const i = Number(e.target.value); if (i === -2) { setHand(true); return; } onChange(menu[i] ?? null); }}>
        <option value={-1}>Chọn trong menu</option>
        {menu.map((m, i) => <option key={`${m.name}-${i}`} value={i}>{m.name} · {money(m.cents)}</option>)}
        <option value={-2}>Nhập giá khác</option>
      </select>
    </label>
  );
}

const BEAUTY = ['NAIL', 'HAIR', 'LASH', 'SPA', 'WASH', 'MASSAGE'];
/**
 * What this place does. The team settles it before anything reaches the client. rt732: a beauty shop may do several
 * things at once; the one it lives on comes first, the others add their own offers. Only what it really does.
 */
function TradeBox({ t, salon, busy, onTrade }: { t: TradeInfo; salon: string; busy: string; onTrade: (k: string, extra: string[]) => Promise<boolean> }) {
  const many = t.options.length > 1 && t.options.every((o) => BEAUTY.includes(o.key)); const seen = t.seen ?? []; const extra = t.extra ?? [];
  const first = () => (t.sure ? [t.key, ...extra] : many && seen.length ? seen.map((x) => x.key) : [t.menuSays ?? t.key]);
  const [on, setOn] = useState<string[]>(first); const [main, setMain] = useState(() => first()[0]);
  const [open, setOpen] = useState(!t.sure);
  useEffect(() => { const x = first(); setOn(x); setMain(x[0]); setOpen(!t.sure); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [t]);
  const name = (x: string) => t.options.find((o) => o.key === x)?.vi ?? x; const lines = (x: string) => seen.find((y) => y.key === x)?.n ?? 0; const said = (xs: string[]) => xs.map(name).join(', ');
  const lead = on.includes(main) ? main : on[0]; const missed = seen.filter((x) => x.key !== t.key && !extra.includes(x.key));
  const flip = (k: string) => { if (!many) { setOn([k]); setMain(k); return; } setOn(on.includes(k) ? on.filter((x) => x !== k) : [...on, k]); };
  if (!open) {
    return <div style={{ display: 'flex', gap: '4px 14px', alignItems: 'center', flexWrap: 'wrap', fontSize: 16 }}><span>{extra.length ? 'Các ngành của tiệm: ' : 'Ngành: '}<b>{said([t.key, ...extra])}</b>. <span style={mute}>Link gửi khách chỉ có chương trình của {extra.length ? 'các ngành' : 'ngành'} này.{missed.length ? ` Menu còn có ${missed.map((x) => `${name(x.key)} (${x.n} dịch vụ)`).join(', ')}.` : ''}</span></span>{t.options.length > 1 && <button type="button" style={link} onClick={() => setOpen(true)}>{missed.length ? 'Thêm ngành' : 'Đổi'}</button>}</div>;
  }
  const chip = (k: string, sel: boolean, press: () => void, role: 'checkbox' | 'radio', more = '') => <button key={k} type="button" role={role} aria-checked={sel} onClick={press} style={{ ...plain, border: `2px solid ${sel ? 'var(--ink-link)' : 'var(--c334155)'}`, color: sel ? 'var(--ink-link)' : 'var(--ce2e8f0)' }}>{sel && role === 'checkbox' ? '✓ ' : ''}{name(k)}{more && <span style={{ fontWeight: 500, fontSize: 14, marginLeft: 6, ...mute }}>{more}</span>}</button>;
  return (
    <section style={{ ...card, borderColor: t.sure ? 'var(--line)' : 'var(--ink-warn)', display: 'grid', gap: 14 }}>
      <div><h2 style={h2}>{many ? `${salon} làm những dịch vụ nào?` : `${salon} thuộc ngành nào?`}</h2><p style={{ margin: '4px 0 0', fontSize: 15, lineHeight: 1.5, ...mute }}>{many ? `Chọn tất cả ngành tiệm đang làm.${seen.length ? ' Hệ thống đã đọc menu và chọn sẵn, vui lòng kiểm tra lại.' : ''}` : 'Vui lòng xác nhận để khách nhận đúng chương trình.'}</p></div>
      <div role={many ? 'group' : 'radiogroup'} aria-label="Ngành của tiệm" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{t.options.map((o) => chip(o.key, on.includes(o.key), () => flip(o.key), many ? 'checkbox' : 'radio', lines(o.key) ? `${lines(o.key)} dịch vụ` : ''))}</div>
      {on.length > 1 && <div style={{ display: 'grid', gap: 8 }}><span style={{ fontSize: 15, lineHeight: 1.5 }}><b>Ngành chính</b> <span style={mute}>là dịch vụ đông khách nhất, dùng để tính giá và lịch nhắc khách.</span></span><div role="radiogroup" aria-label="Ngành chính" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{on.map((k) => chip(k, lead === k, () => setMain(k), 'radio'))}</div></div>}
      {!!lead && lead !== t.key && <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5, color: 'var(--ink-warn)' }}>Ngành chính đổi từ {name(t.key)} sang {name(lead)}, áp dụng cho toàn bộ phần mềm của tiệm. Chương trình đang soạn sẽ được làm lại từ đầu.</p>}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <button type="button" disabled={!!busy || !lead} style={{ ...solid, opacity: lead ? 1 : 0.5 }} onClick={() => void onTrade(lead, on.filter((x) => x !== lead))}>{lead ? `Xác nhận: ${said([lead, ...on.filter((x) => x !== lead)])}` : 'Chọn ít nhất một ngành'}</button>
        {t.sure && <button type="button" style={plain} onClick={() => { const x = first(); setOn(x); setMain(x[0]); setOpen(false); }}>Hủy</button>}
        <Link href="/salon/settings" style={{ ...link, fontSize: 14 }}>Ngành khác: đổi trong Cài đặt</Link>
      </div>
    </section>
  );
}

export function TeamPlays() {
  const { token } = useAuth();
  const [d, setD] = useState<TeamPlaysData | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const call = useCallback(async (path: string, method: 'GET' | 'POST' | 'PATCH', body?: unknown, key = path) => {
    if (!token) return false;
    setBusy(key); setErr('');
    try { setD(await apiFetch<TeamPlaysData>(`/content/programs${path}`, { token, method, ...(body ? { body } : {}) })); return true; }
    catch (e) { setErr(e instanceof Error ? e.message : 'Không tải được'); return false; }
    finally { setBusy(''); }
  }, [token]);
  useEffect(() => { void call('', 'GET'); }, [call]);
  if (!d) return <div style={{ padding: 20, ...mute }}>{err || 'Đang mở…'}</div>;
  return <TeamPlaysView d={d} err={err} busy={busy} shareLink={<PlanLinkButton token={token} vi salonName={d.salon} label="Lấy link gửi chủ" />}
    onSave={(b) => call('', 'PATCH', b, 'save')} onZips={(zips) => call('/neighbors', 'POST', { zips }, 'save')} onSend={(on, b) => call('/send', 'POST', { on, ...b }, 'send')} onTrade={(trade, extra) => call('/trade', 'POST', { trade, extra }, 'trade')} onTick={(play, task, done) => call('/tick', 'POST', { play, task, done }, `${play}:${task}`)} onRun={(play, on) => call('/run', 'POST', { play, on }, `run:${play}`)}
    onEdit={(a) => call('/edit', 'POST', a, `edit:${a.key}`)}
    onAll={() => call('/lines', 'POST', {}, 'all')} onLine={(key, on) => call('/line', 'POST', { key, on }, `line:${key}`)} onEvent={async (key) => { const ok = await call('/event', 'POST', { key }, `event:${key}`); if (ok) window.location.assign('/salon/content?tab=queue&promo=1'); return ok; }} onBoard={() => call('/board', 'POST', {}, 'board')} />;
}

export function TeamPlaysView({ d, err, busy, shareLink, onSave, onZips, onSend, onTrade, onTick, onRun, onLine, onAll, onEvent, onBoard, onEdit, startTab }: {
  d: TeamPlaysData; err: string; busy: string; shareLink?: ReactNode; startTab?: Tab;
  onZips?: (zips: string) => Promise<boolean>; onSave: (b: { nums: Nums; off: string[]; text: Texts }) => Promise<boolean>; onSend: (on: boolean, b?: { nums: Nums; off: string[]; text: Texts }) => Promise<boolean>; onTrade: (k: string, extra: string[]) => Promise<boolean>;
  onTick: (play: string, task: string, done: boolean) => Promise<boolean>; onRun: (play: string, on: boolean) => Promise<boolean>;
  onLine?: (key: string, on: boolean) => Promise<boolean>; onAll?: () => Promise<boolean>; onEvent?: (key: string) => Promise<boolean>; onBoard?: () => Promise<boolean>; onEdit?: (a: EditAnswer) => Promise<boolean>;
}) {
  const phone = useIsMobile(820);
  const agreed = !!d.decision && d.stage !== 'draft';
  const [tab, setTab] = useState<Tab>(startTab ?? (d.stage === 'setup' || d.stage === 'running' ? 'do' : 'read'));
  const [nums, setNums] = useState(d.nums); const [off, setOff] = useState(d.off); const [text, setText] = useState(d.text);
  const [dirty, setDirty] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  useEffect(() => { setNums(d.nums); setOff(d.off); setText(d.text); setDirty(false); }, [d]);
  if (!d.group) {
    return (
      <div style={{ display: 'grid', gap: 12, maxWidth: 760 }}>
        <h1 style={{ margin: 0, fontSize: 26 }}>Chương trình cho khách</h1>
        <TradeBox t={d.tradeInfo} salon={d.salon} busy={busy} onTrade={onTrade} />
        <div style={card}><p style={{ margin: 0, fontSize: 16, lineHeight: 1.5 }}>Ngành của {d.salon} chưa có bộ chương trình riêng. Dùng bảng cũ trong “Lấy link gửi chủ”.</p></div>
        <div>{shareLink}</div>
      </div>
    );
  }
  // The trade is not settled: nothing of any trade is shown, so nobody advises a hair salon with nail offers.
  if (!d.tradeInfo.sure) {
    return (
      <div style={{ display: 'grid', gap: 16, maxWidth: 1040, color: 'var(--ce2e8f0)' }}>
        <h1 style={{ margin: 0, fontSize: 26, lineHeight: 1.2 }}>Chương trình cho khách</h1>
        {err && <div role="alert" style={{ color: 'var(--ink-bad)', fontSize: 16, fontWeight: 600 }}>{err}</div>}
        <TradeBox t={d.tradeInfo} salon={d.salon} busy={busy} onTrade={onTrade} />
      </div>
    );
  }
  const g = d.group; const vnd = d.currency === 'VND'; const lang = vnd ? 'vi' : 'en';
  const num = (p: Partial<Nums>) => { setNums({ ...nums, ...p }); setDirty(true); };
  const seen = d.sent || d.link === 'auto'; const shown = d.plays.filter((p) => !off.includes(p.key) && !d.road?.hide[p.key] && !p.board?.thin).length;
  const at = seen ? Math.max(1, STEP_OF[d.stage]) : STEP_OF[d.stage];
  const save = () => onSave({ nums, off, text });
  const facts: [string, string, string] = ['Vì sao nên làm', 'Chi phí cho tiệm', 'Điều kiện áp dụng'];

  const sayBox = (p: Play) => (
          <div style={{ borderLeft: '3px solid var(--ink-link)', paddingLeft: 12, fontSize: 16, lineHeight: 1.5 }}><b style={{ display: 'block', fontSize: 14, ...mute }}>Gợi ý tư vấn cho khách</b>“{p.say}”</div>
  ); const word = d.preview?.tradeWord ?? (g === 'FOOD' || g === 'CAFE' ? 'quán' : g === 'DENTAL' ? 'phòng khám' : 'tiệm'); const noPrice = g === 'DENTAL' || g === 'SERVICE' || g === 'REALTY'; const has = d.plays.map((p) => p.key); const levels = ['quiet', 'two', 'visits', 'back', 'invite', 'gc', 'refill', 'fix', 'pre', 'hood', 'gain', 'soon'].some((k) => has.includes(k));
  /** Loss, show or hide, edit the words: the same under every card. */
  const controls = (p: Play) => {
    const hidden = off.includes(p.key); const e = text[p.key] ?? {};
    return (
      <>
          {p.loss && <div role="alert" style={{ color: 'var(--ink-bad)', fontSize: 15, fontWeight: 700 }}>{p.loss}</div>}
          <div style={{ display: 'flex', gap: '0 20px', flexWrap: 'wrap', alignItems: 'center' }}>
            <label style={{ display: 'inline-flex', gap: 10, alignItems: 'center', minHeight: 44, fontSize: 15, fontWeight: 600, cursor: 'pointer' }}>
              <input type="checkbox" checked={!hidden} onChange={(x) => { setOff(x.target.checked ? off.filter((k) => k !== p.key) : [...off, p.key]); setDirty(true); }} style={{ width: 20, height: 20 }} />Hiện trên link của khách
            </label>
            <button type="button" style={link} onClick={() => setEditing(editing === p.key ? null : p.key)}>{editing === p.key ? 'Đóng' : 'Sửa nội dung'}</button>
          </div>
          {editing === p.key && (
            <div style={{ display: 'grid', gap: 10 }}>
              {([['title', 'Tên chương trình', 80], ['head', vnd ? 'Tiêu đề trên thẻ' : 'Tiêu đề trên thẻ (tiếng Anh)', 70], ['sub', vnd ? 'Mô tả trên thẻ' : 'Mô tả trên thẻ (tiếng Anh)', 180], ['rules', 'Điều kiện áp dụng', 320]] as const).map(([k, l, max]) => (
                <label key={k} style={lab}>{l}
                  <textarea rows={k === 'rules' ? 3 : k === 'sub' ? 2 : 1} maxLength={max} style={{ ...field, resize: 'vertical' }} value={e[k] ?? p[k]} onChange={(x) => { setText({ ...text, [p.key]: { ...e, [k]: x.target.value } }); setDirty(true); }} />
                </label>
              ))}
              {text[p.key] && <button type="button" style={link} onClick={() => { const { [p.key]: _gone, ...rest } = text; setText(rest); setDirty(true); }}>Khôi phục nội dung gốc</button>}
            </div>
          )}
      </>
    );
  };
  const playCard = (p: Play) => (
    <div key={p.key} style={{ ...card, display: 'grid', gridTemplateColumns: phone ? 'minmax(0, 1fr)' : 'minmax(0, 300px) minmax(0, 1fr)', gap: phone ? 14 : 20 }}>
      <div style={{ opacity: off.includes(p.key) ? 0.45 : 1, alignSelf: editing === p.key ? 'start' : 'stretch' }}><Poster p={p} g={g} photo={d.preview?.photo} lang={lang} /></div>
      <div style={{ minWidth: 0, display: 'grid', gap: 12, alignContent: 'start' }}>
        <h3 style={{ margin: 0, fontSize: 20, lineHeight: 1.3 }}>{p.title}</h3>
        {sayBox(p)}
        <PlayFacts p={p} labels={facts} />
        {controls(p)}
      </div>
    </div>
  );
  const smallCard = (p: Play, tag: string) => <HeadCard key={p.key} p={p} g={g} lang={lang} flat tag={tag} cost="Chi phí">{sayBox(p)}<span><b>Điều kiện áp dụng: </b>{p.rules}</span>{controls(p)}</HeadCard>;
  const cards = (n: number): CSSProperties => ({ display: 'grid', gridTemplateColumns: phone ? 'minmax(0, 1fr)' : `repeat(${n}, minmax(0, 1fr))`, gap: 14 });
  const rush = d.plays.filter((p) => p.kind === 'rush');
  const kind = (t: 1 | 2, title: string, sub: string) => {
    const all = d.plays.filter((p) => p.type === t && (p.kind === 'main' || p.kind === 'extra'));
    const extra = all.filter((p) => p.kind === 'extra');
    return (
      <section style={{ display: 'grid', gap: 12 }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'baseline', flexWrap: 'wrap' }}><Tag bg={playColor({ type: t, kind: 'main' }, g)}>Loại {t}</Tag><h2 style={h2}>{title}</h2><span style={{ fontSize: 15, ...mute }}>{sub}</span></div>
        {all.filter((p) => p.kind === 'main').map(playCard)}
        {extra.length > 0 && <Fold title={`${extra.length} chương trình thay thế, nên chọn mỗi tháng một chương trình`}><div style={cards(2)}>{extra.map((p) => smallCard(p, `Loại ${t}: ${title.toLowerCase()}`))}</div></Fold>}
      </section>
    );
  };
  const autoRow = (a: TeamPlaysData['auto'][number]) => (
    <div key={a.key} style={{ display: 'grid', gridTemplateColumns: phone ? 'minmax(0, 1fr) auto' : '180px minmax(0, 1fr) 110px 60px', gap: phone ? '2px 12px' : 16, alignItems: 'center', padding: '8px 0', borderTop: '1px solid var(--line)', fontSize: 15, lineHeight: 1.45 }}>
      <b>{a.when}</b>
      {phone ? <Link href={a.href} style={link}>Mở</Link> : null}
      <span style={phone ? { gridColumn: '1 / -1', ...mute } : mute}>{a.does}</span>
      <span style={{ fontWeight: 700, color: a.on ? 'var(--ink-good)' : a.on === false ? 'var(--ink-warn)' : 'var(--c94a3b8)' }}>{a.on ? 'Đang bật' : a.on === false ? 'Đang tắt' : 'Xem trong mục'}</span>
      {phone ? null : <Link href={a.href} style={link}>Mở</Link>}
    </div>
  );

  const chosen = agreed ? d.decision!.picks ?? [...d.decision!.rush, d.decision!.first, d.decision!.keep, d.decision!.card ? 'card' : null].filter((k): k is string => !!k) : [];
  const offAuto = d.auto.filter((a) => a.on === false && (a.key !== 'giftshop' || !!d.decision?.card));
  const boardDo = !!d.board && agreed && !!d.decision!.picks;
  const setup = boardDo ? (
    <TeamBoardDo word={word} plays={d.plays} road={d.road} info={d.board!} picks={d.decision!.picks!} run={d.run} stale={d.changed} due={d.due ?? []} by={d.decision!.by} at={d.decision!.at} busy={busy} phone={phone}
      bulk={d.bulk} onAll={() => void onAll?.()} onLine={(k, on) => void onLine?.(k, on)} onDone={(k, on) => void onRun(k, on)} onEvent={(k) => void onEvent?.(k)} />
  ) : !agreed || d.board ? (
    <div style={{ ...card, display: 'grid', gap: 8 }}>
      <h2 style={h2}>{d.ask ? 'Khách muốn điều chỉnh trước khi chốt' : seen ? 'Đang chờ chủ chốt' : 'Chủ chưa thấy chương trình'}</h2>
      <p style={{ margin: 0, fontSize: 16, lineHeight: 1.5, ...mute }}>{seen ? 'Khi chủ chọn và chốt trên link, danh sách cần bật sẽ hiện ở đây. Bấm một lần là bật hết.' : 'Bấm nút “Hiện cho chủ” ở trên, rồi gửi link để chủ chọn và chốt.'}</p>
    </div>
  ) : (
    <div style={{ display: 'grid', gap: 14 }}>
      <p style={{ margin: 0, fontSize: 16 }}><b>{d.decision!.by}</b> đã chốt ngày {new Date(d.decision!.at).toLocaleDateString('vi-VN')}. Hoàn tất từng việc rồi bấm bắt đầu.{d.decision!.rush.length > 0 ? ' Chạy đợt 7 ngày trước, sang tuần thứ hai mới bắt đầu Loại 1.' : ''}</p>
      {chosen.map((k) => {
        const p = d.plays.find((x) => x.key === k); if (!p) return null;
        const r = d.run[k]; const on = !!r && !r.to; const left = p.tasks.filter((t) => !d.done[k]?.[t.key]).length; const stale = d.changed.includes(k);
        return (
          <div key={k} style={{ ...card, display: 'grid', gap: 6 }}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}><Tag bg={playColor(p, g)}>{p.kind === 'card' ? 'Gift card' : p.kind === 'rush' ? 'Cần khách ngay' : `Loại ${p.type}`}</Tag><h2 style={{ ...h2, marginRight: 'auto' }}>{p.title}</h2>
              <span style={{ fontSize: 15, fontWeight: 700, color: on ? 'var(--ink-good)' : 'var(--c94a3b8)' }}>{on ? (r.day && r.day > daysOf(p) ? `Đang chạy, đã ${r.day} ngày` : `Đang chạy, ngày ${r.day}/${daysOf(p)}`) : r?.to ? 'Đã dừng' : left ? `Còn ${left} việc` : 'Sẵn sàng chạy'}</span>
            </div>
            {stale && <div style={{ color: 'var(--ink-warn)', fontSize: 15, fontWeight: 600 }}>Nội dung hoặc giá đã thay đổi sau khi khách chốt. Vui lòng nhờ khách mở link và chốt lại.</div>}
            {p.tasks.map((t) => {
              const ok = d.done[k]?.[t.key];
              return (
                <div key={t.key} style={{ display: 'flex', gap: 12, alignItems: 'center', borderTop: '1px solid var(--line)', padding: '4px 0' }}>
                  <label style={{ display: 'flex', gap: 12, alignItems: 'center', flex: 1, minWidth: 0, minHeight: 48, cursor: 'pointer', fontSize: 16, lineHeight: 1.45 }}>
                    <input type="checkbox" checked={!!ok} disabled={stale || busy === `${k}:${t.key}`} onChange={(e) => void onTick(k, t.key, e.target.checked)} style={{ width: 22, height: 22, flex: 'none' }} />
                    <span style={{ minWidth: 0, color: ok ? 'var(--c94a3b8)' : undefined }}>{t.text}{ok && <span style={{ display: 'block', fontSize: 13 }}>{ok.by} · {new Date(ok.at).toLocaleDateString('vi-VN')}</span>}</span>
                  </label>
                  {t.href && <Link href={t.href} style={link}>Mở</Link>}
                </div>
              );
            })}
            <div style={{ paddingTop: 8 }}>{on
              ? <button type="button" disabled={!!busy} style={plain} onClick={() => void onRun(k, false)}>Dừng chương trình</button>
              : <button type="button" disabled={!!busy || left > 0 || stale} style={{ ...solid, opacity: left > 0 || stale ? 0.5 : 1 }} onClick={() => void onRun(k, true)}>Bắt đầu {daysOf(p)} ngày</button>}</div>
          </div>
        );
      })}
      <div style={{ ...card, display: 'grid', gap: 4 }}>
        <h2 style={h2}>{d.decision!.auto ? (offAuto.length ? `Khách đồng ý chăm sóc tự động, còn ${offAuto.length} phần đang tắt` : 'Các phần tự động đã được bật') : 'Khách chưa đồng ý để hệ thống tự động nhắc'}</h2>
        {d.decision!.auto && <p style={{ margin: '0 0 6px', fontSize: 15, lineHeight: 1.5, ...mute }}>Chỉnh nội dung đúng ngành, đúng ngôn ngữ trước khi bật. Phần nhắc quay lại chỉ chọn email, chưa dùng SMS.</p>}
        {d.decision!.auto && offAuto.map(autoRow)}
      </div>
      <Fold title="Cách xử lý khi chương trình chưa hiệu quả"><div style={card}>{FIX.map(([a, b], i) => <div key={a} style={{ display: 'grid', gridTemplateColumns: phone ? '1fr' : '240px 1fr', gap: phone ? 2 : 16, padding: '10px 0', borderTop: i ? '1px solid var(--line)' : 0, fontSize: 16, lineHeight: 1.45 }}><b>{a}</b><span>{b}</span></div>)}</div></Fold>
    </div>
  );

  return (
    <div style={{ display: 'grid', gap: 18, maxWidth: 1040, minWidth: 0, color: 'var(--ce2e8f0)' }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <h1 style={{ margin: 0, fontSize: 26, lineHeight: 1.2, marginRight: 'auto' }}>Chương trình cho khách</h1>
      </div>
      <TradeBox t={d.tradeInfo} salon={d.salon} busy={busy} onTrade={onTrade} />
      <section aria-label="Chủ đang thấy gì" style={{ ...card, borderColor: seen ? 'var(--ink-good)' : 'var(--ink-warn)', display: 'flex', gap: '12px 20px', alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 320px', minWidth: 0 }}>
          <h2 style={h2}>{seen ? `Chủ ${word} đang thấy chương trình` : `Chủ ${word} chưa thấy chương trình`}</h2>
          <p style={{ margin: '4px 0 0', fontSize: 15, lineHeight: 1.5, ...mute }}>{seen
            ? `${shown} dòng đang hiện trên link.${d.usual ? ' Tiệm chưa có giá nên các con số tính theo giá ví dụ. Vui lòng nhập giá thật ở phần bên dưới.' : d.link === 'auto' ? ' Giá lấy từ menu, vui lòng kiểm tra rồi bấm “Xác nhận giá”.' : ''}`
            : `Bấm một lần là ${shown} dòng bên dưới hiện trên link, không cần chọn từng dòng.`}</p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          {!seen && <button type="button" disabled={!!busy} style={{ ...solid, opacity: busy ? 0.6 : 1 }} onClick={() => void onSend(true, { nums, off, text })}>{busy === 'send' ? 'Đang hiện…' : `Hiện cho chủ ${word}`}</button>}
          {d.link === 'auto' && !d.usual && <button type="button" disabled={!!busy} style={plain} onClick={() => void onSend(true, { nums, off, text })}>Xác nhận giá</button>}
          {seen && shareLink}
          {seen && <button type="button" disabled={!!busy} style={plain} onClick={() => void onSend(false)}>Ẩn khỏi link</button>}
        </div>
      </section>
      <TeamEdits edits={d.edits ?? []} fieldsOf={(k) => d.preview?.plays.find((p) => p.key === k)?.fields ?? []} vnd={vnd} phone={phone} busy={busy} late={d.late} onAnswer={async (a) => (await onEdit?.(a)) ?? false} />
      <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gridTemplateColumns: `repeat(${phone ? 2 : 4}, minmax(0, 1fr))`, gap: 8 }}>
        {STEPS.map((s, i) => {
          const past = i < at || d.stage === 'running'; const now = i === at && d.stage !== 'running';
          return <li key={s} aria-current={now ? 'step' : undefined} style={{ borderTop: `4px solid ${past ? 'var(--ink-good)' : now ? 'var(--ink-link)' : 'var(--c334155)'}`, paddingTop: 8, fontSize: 15, lineHeight: 1.35, fontWeight: now ? 700 : 500, color: past || now ? undefined : 'var(--c94a3b8)' }}>{i + 1}. {s}</li>;
        })}
      </ol>
      {d.older && (
        <div role="status" style={{ ...card, borderColor: 'var(--ink-warn)', fontSize: 16, lineHeight: 1.5, display: 'grid', gap: 10, justifyItems: 'start' }}>
          <div><b>Tiệm này đã chốt bộ chương trình trước.</b> Chuyển sang chương trình mới thì khách cần xem và chốt lại.</div>
          <button type="button" disabled={!!busy} style={plain} onClick={() => void onBoard?.()}>{busy === 'board' ? 'Đang chuyển…' : 'Chuyển sang chương trình mới'}</button>
        </div>
      )}
      {d.ask && <div role="status" style={{ ...card, borderColor: 'var(--ink-warn)', fontSize: 16, lineHeight: 1.5 }}><b>{d.ask.by} muốn điều chỉnh:</b> “{d.ask.note}”<br /><span style={mute}>Sau khi chỉnh sửa, bấm Lưu để khách thấy bản mới trên link.</span></div>}
      {err && <div role="alert" style={{ color: 'var(--ink-bad)', fontSize: 16, fontWeight: 600 }}>{err}</div>}
      <div role="tablist" style={{ display: 'flex', gap: phone ? 14 : 28, borderBottom: '1px solid var(--line)', overflowX: 'auto' }}>
        {([['read', phone ? 'Nội dung' : 'Nội dung chương trình'], ['client', 'Chủ sẽ thấy'], ['do', 'Triển khai']] as const).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} style={{ font: 'inherit', fontSize: phone ? 15 : 16, fontWeight: tab === k ? 700 : 500, minHeight: 48, padding: 0, background: 'none', border: 0, borderBottom: `3px solid ${tab === k ? 'var(--ink-link)' : 'transparent'}`, color: tab === k ? 'inherit' : 'var(--c94a3b8)', cursor: 'pointer', whiteSpace: 'nowrap' }}>{l}</button>
        ))}
      </div>

      {tab === 'read' && (
        <>
          {(!noPrice || g === 'DENTAL' || !d.board) && <section style={{ ...card, display: 'grid', gap: 14 }}>
              <div><h2 style={h2}>Giá của {word}</h2><p style={{ margin: '4px 0 0', fontSize: 15, lineHeight: 1.5, ...mute }}>Hệ thống lấy giá từ menu. Vui lòng kiểm tra và bấm Lưu, các con số bên dưới được tính theo giá này.</p></div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(160px, 100%), 1fr))', gap: 14, alignItems: 'start' }}>
                <PriceOf label={d.help.main} value={nums.main} menu={d.menu} vnd={vnd} onChange={(main) => num({ main })} />
                {g === 'DENTAL' && d.board && !nums.main?.cents && <span style={{ fontSize: 14, lineHeight: 1.45, ...mute }}>Có giá khám lần đầu thì chương trình có thêm một dòng về giá này.</span>}
                {(d.more ?? []).map((x) => <PriceOf key={x.key} label={x.label} value={nums.more?.[x.key] ?? null} menu={d.menu} vnd={vnd} onChange={(p) => num({ more: { ...nums.more, [x.key]: p } })} />)}
                {d.help.side && !d.board && <PriceOf label={d.help.side} value={nums.side} menu={d.menu} vnd={vnd} onChange={(side) => num({ side })} />}
                {d.help.pct && <label style={lab}>Phần chia cho {bodyTrade(d.trade) ? 'kỹ thuật viên' : 'thợ'} (%)<input style={field} inputMode="numeric" value={nums.pct} onChange={(e) => num({ pct: Math.min(90, Number(e.target.value.replace(/\D/g, '')) || 0) })} />{d.read?.pct && d.read.pct.value === nums.pct && <span style={{ fontSize: 13, fontWeight: 500, ...mute }}>{d.read.pct.from === 'shop' ? 'Lấy từ cài đặt của tiệm' : 'Lấy từ phần chia của thợ trong tiệm'}</span>}</label>}
                {d.help.gift && !d.board && <Money label="Ưu đãi lần hẹn thứ hai" value={nums.gift} vnd={vnd} onChange={(gift) => num({ gift })} />}
                {!d.board && <Money label="Quảng cáo mỗi ngày" value={nums.ads} vnd={vnd} onChange={(ads) => num({ ads })} />}
                {g !== 'DENTAL' && !d.board && <Money label="Giá trị gift card" value={nums.cardPay} vnd={vnd} onChange={(cardPay) => num({ cardPay })} />}
                {g !== 'DENTAL' && !d.board && <Money label="Người mua được giữ" value={nums.cardKeep} vnd={vnd} onChange={(cardKeep) => num({ cardKeep })} />}
              </div>
              {d.board && levels && <Fold title="Mức ưu đãi"><LevelFields keys={has} lv={nums.lv} vnd={vnd} read={d.read} onChange={(lv) => num({ lv })} />{d.hood && <div style={{ marginTop: 14 }}><HoodZips key={d.hood.zips.join()} hood={d.hood} onSave={async (z) => { if (dirty && !(await save())) return; await onZips?.(z); }} /></div>}</Fold>}
              {!dirty && d.blockers.length > 0 && <div role="alert" style={{ color: 'var(--ink-bad)', fontSize: 15, fontWeight: 600 }}>{d.blockers[0]}</div>}
          </section>}
          {d.board ? <TeamBoardRead group={g} trades={d.preview?.trades} word={word} plays={d.plays} off={off} phone={phone} road={d.road} controls={(p) => controls(p as Play)} /> : <>
          {rush.length > 0 && (
            <section style={{ display: 'grid', gap: 12 }}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'baseline', flexWrap: 'wrap' }}><Tag bg={playColor(rush[0], g)}>7 ngày đầu</Tag><h2 style={h2}>Cần khách ngay</h2><span style={{ fontSize: 15, ...mute }}>Tiệm đang vắng, chạy cả ba cùng lúc</span></div>
              <div style={cards(3)}>{rush.map((p) => smallCard(p, p.when ?? ''))}</div>
            </section>
          )}
          {kind(1, 'Kéo khách mới', 'Khách chưa từng đến')}
          {kind(2, 'Giữ khách', 'Khách vừa đến lần đầu')}
          {d.plays.filter((p) => p.kind === 'card').map((p) => <section key="card" style={{ display: 'grid', gap: 12 }}><h2 style={h2}>Gift card</h2>{playCard(p)}</section>)}
          </>}
          <Fold title={`Chăm sóc khách tự động: đang bật ${d.auto.filter((a) => a.on).length}, đang tắt ${d.auto.filter((a) => a.on === false).length}`}><section style={{ ...card, display: 'grid', gap: 4 }}>
            {([1, 2] as const).map((t) => <div key={t} style={{ marginBottom: 8 }}><b style={{ display: 'block', fontSize: 15, padding: '6px 0' }}>{t === 1 ? 'Thu hút khách mới' : 'Giữ chân khách'}</b>{d.auto.filter((a) => a.type === t).map(autoRow)}</div>)}
          </section></Fold>
          {d.locked.length > 0 && <Fold title={`${d.locked.length} chương trình chưa sẵn sàng`}><div style={card}>{d.locked.map((x, i) => <div key={x.title} style={{ padding: '10px 0', borderTop: i ? '1px solid var(--line)' : 0, fontSize: 15, lineHeight: 1.5 }}><b>{x.title}</b><br /><span style={mute}>{x.needs}. Khách không thấy chương trình này.</span></div>)}</div></Fold>}
        </>
      )}
      {tab === 'client' && (d.preview
        ? <div style={{ background: '#f9f7f3', borderRadius: 18, padding: phone ? 12 : 28, minWidth: 0 }}><OwnerPlays view={d.preview} vi phone={phone} preview /></div>
        : <div style={{ ...card, fontSize: 16 }}>Chưa có nội dung để xem.</div>)}
      {tab === 'do' && setup}

      {dirty && (
        <div style={{ position: 'sticky', bottom: 12, zIndex: 5, ...card, padding: '10px 14px', display: 'flex', gap: 12, alignItems: 'center', boxShadow: '0 8px 24px rgba(0,0,0,.25)' }}>
          <span style={{ fontSize: 15, marginRight: 'auto' }}>Chưa lưu</span>
          <button type="button" style={plain} onClick={() => { setNums(d.nums); setOff(d.off); setText(d.text); setDirty(false); }}>Hủy</button>
          <button type="button" disabled={busy === 'save'} style={solid} onClick={() => void save()}>{busy === 'save' ? 'Đang lưu…' : 'Lưu'}</button>
        </div>
      )}
    </div>
  );
}
