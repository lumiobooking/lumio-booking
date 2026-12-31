'use client';

/**
 * rt722, rt732 — the team's side of the program, in every trade. "Nội dung": the same four cards
 * the owner reads, with what to say, the shop's price and the levels. "Triển
 * khai": one line, one button — it switches the offer on in the shop's own
 * settings, or opens the screen where a person has to finish it.
 */
import Link from 'next/link';
import { useState, type CSSProperties, type ReactNode } from 'react';
import { BoardCards, RoadSteps, ShopStrip, spanWords } from './board-ui';
import type { PlayFace, PlayGroup, Road } from './play-ui';

export interface Levels { quiet: number; two: number; visit: number; tenth: number; back: number; card: number; days: number[]; away: number; refill: number; fix: number; pre: number; hood: number; sup: number; gain: number; trio: number; soon: number; duo: number; tries: number; redo: number; own: boolean }
/** What was read from the shop, for the person who checks it. */
export interface ReadInfo { pct: { value: number; from: 'shop' | 'staff' } | null; closed: number[]; silent: number[]; perDay: (number | null)[]; word: 'visit' | 'booking' }
const DAY = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7']; const WEEK = [1, 2, 3, 4, 5, 6, 0];
export interface BoardInfo { on: Record<string, 'on' | 'other' | 'off' | null>; events: Record<string, 'later' | 'make' | 'busy' | 'draft' | 'waiting' | 'running' | 'stopped'>; ahead: number; /** rt729: visits given each new-client offer in the last 30 days */ used?: Record<string, number> }
type Line = PlayFace & { say: string; loss: string | null };

const mute = 'var(--c94a3b8)';
const card: CSSProperties = { background: 'var(--c111827)', border: '1px solid var(--line)', borderRadius: 16, padding: 16, minWidth: 0 };
const field: CSSProperties = { font: 'inherit', fontSize: 15, minHeight: 44, borderRadius: 10, border: '1px solid var(--c334155)', background: 'var(--c0f172a)', color: 'var(--ce2e8f0)', padding: '8px 10px', width: '100%', boxSizing: 'border-box' };
const main: CSSProperties = { font: 'inherit', fontSize: 14, fontWeight: 600, minHeight: 40, minWidth: 72, padding: '0 14px', borderRadius: 10, border: 0, background: '#4f46e5', color: '#fff', cursor: 'pointer', whiteSpace: 'nowrap' };
const plain: CSSProperties = { ...main, background: 'transparent', color: 'var(--ce2e8f0)', border: '1px solid var(--c334155)' };
const link: CSSProperties = { fontSize: 14, fontWeight: 600, color: 'var(--ink-link)', minHeight: 44, display: 'inline-flex', alignItems: 'center', textDecoration: 'none' };

/** rt728: the postal codes around the shop. Who types one of them when booking is a neighbour. */
export function HoodZips({ hood, onSave }: { hood: { zips: string[]; tick: boolean; saved: boolean }; onSave: (zips: string) => Promise<unknown> }) {
  const [v, setV] = useState(hood.zips.join(', ')); const [busy, setBusy] = useState(false);
  if (hood.tick) return <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: mute }}>Khách khu vực: khách tự chọn ô “Tôi sống hoặc làm gần tiệm” khi đặt lịch, không cần mã.</p>;
  return (
    <div style={{ display: 'grid', gap: 6 }}>
      <span style={{ fontSize: 14, fontWeight: 600 }}>Mã vùng quanh tiệm (cho khách khu vực)</span>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <input style={{ ...field, flex: '1 1 220px', width: 'auto' }} value={v} aria-label="Mã vùng quanh tiệm" placeholder="77002, 77006, 77019" onChange={(e) => setV(e.target.value)} />
        <button type="button" disabled={busy || !v.trim()} style={{ ...plain, minHeight: 44, opacity: busy || !v.trim() ? 0.6 : 1 }} onClick={async () => { setBusy(true); try { await onSave(v); } finally { setBusy(false); } }}>{busy ? 'Đang lưu…' : 'Lưu mã'}</button>
      </div>
      <span style={{ fontSize: 14, lineHeight: 1.45, color: mute }}>{hood.saved ? 'Cách nhau bằng dấu phẩy.' : hood.zips.length ? 'Lấy từ hồ sơ tiệm. Vui lòng kiểm tra và thêm các mã liền kề.' : 'Hồ sơ tiệm chưa có mã. Vui lòng nhập mã của tiệm và các mã liền kề.'}</span>
    </div>
  );
}

/** Which level belongs to which line: only what this trade's board really has is asked for. */
const LEVEL_OF: Partial<Record<keyof Levels, string[]>> = { quiet: ['quiet'], two: ['two'], visit: ['visits'], tenth: ['visits'], back: ['back', 'invite'], card: ['gc'], away: ['back'], refill: ['refill'], fix: ['fix'], pre: ['pre'], hood: ['hood'], sup: ['gain'], gain: ['gain'], trio: ['trio'], soon: ['soon'], duo: ['duo'], tries: ['try1'], redo: ['redo'] };
/** How much each line gives. Lower it for a shop with a thin margin. */
export function LevelFields({ lv, vnd, read, keys, onChange }: { lv: Levels; vnd: boolean; read?: ReadInfo | null; keys: string[]; onChange: (l: Levels) => void }) {
  const one = (k: 'quiet' | 'two' | 'visit' | 'tenth' | 'back' | 'card' | 'away' | 'refill' | 'fix' | 'pre' | 'hood' | 'sup' | 'gain' | 'trio' | 'soon' | 'duo' | 'tries' | 'redo', label: string, money = false) => {
    if (!LEVEL_OF[k]?.some((x) => keys.includes(x))) return null;
    const show = money && !vnd ? lv[k] / 100 : lv[k];
    return <label key={k} style={{ display: 'grid', gap: 6, fontSize: 14, fontWeight: 600, minWidth: 0 }}>{label}<input style={field} inputMode="numeric" value={show || ''} onChange={(e) => { const n = Number(e.target.value.replace(/\D/g, '')) || 0; onChange({ ...lv, [k]: money && !vnd ? n * 100 : n }); }} /></label>;
  };
  const day = (d: number) => { const on = lv.days.includes(d); const shut = !!read?.closed.includes(d); const n = read?.perDay[d]; return (
    <button key={d} type="button" aria-pressed={on} disabled={shut} onClick={() => { const next = on ? lv.days.filter((x) => x !== d) : [...lv.days, d]; if (next.length && next.length < 7) onChange({ ...lv, days: next }); }} style={{ ...plain, minWidth: 58, padding: '4px 8px', border: `2px solid ${on ? 'var(--ink-link)' : 'var(--c334155)'}`, color: on ? 'var(--ink-link)' : 'var(--ce2e8f0)', opacity: shut ? 0.5 : 1, lineHeight: 1.25 }}>{DAY[d]}<span style={{ display: 'block', fontSize: 13, fontWeight: 500 }}>{shut ? 'nghỉ' : n === null || n === undefined ? '—' : String(n).replace('.', ',')}</span></button>); };
  return <div style={{ display: 'grid', gap: 14 }}>
    {keys.includes('quiet') && <div style={{ display: 'grid', gap: 6 }}><span style={{ fontSize: 14, fontWeight: 600 }}>Ngày giảm giá online</span><div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{WEEK.map(day)}</div>{read && <span style={{ fontSize: 14, lineHeight: 1.45, color: mute }}>Số dưới mỗi ngày là {read.word === 'visit' ? 'lượt khách' : 'lịch hẹn'} trung bình của tiệm.{read.silent.length ? ` ${read.silent.map((d) => DAY[d]).join(', ')} đang mở cửa nhưng không có khách nào, vui lòng kiểm tra giờ mở cửa.` : ''}</span>}</div>}
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(130px, 100%), 1fr))', gap: 14, alignItems: 'end' }}>{[one('quiet', 'Giảm ngày vắng (%)'), one('two', 'Đi hai người (%)'), one('visit', 'Lần 2 và lần 5 (%)'), one('tenth', 'Lần 10 (%)'), one('back', `Rủ bạn, mời về (${vnd ? 'đ' : '$'})`, true), one('card', 'Gift card tặng thêm (%)'), one('hood', `Quà thành viên khu vực (${vnd ? 'đ' : '$'})`, true), one('fix', 'Sửa nhỏ miễn phí (ngày)'), one('pre', `Đặt sẵn lần tới (${vnd ? 'đ' : '$'})`, true), one('refill', 'Nhắc làm lại (ngày)'), one('away', 'Mời về sau (ngày)')]}</div>
    {keys.includes('gain') && <><div style={{ display: 'grid', gap: 6 }}><span style={{ fontSize: 14, fontWeight: 600 }}>Khách mới</span><span style={{ fontSize: 14, lineHeight: 1.45, color: mute }}>Đây là mức cao nhất. Hệ thống tự giảm khi giá của tiệm không còn đủ lợi nhuận.</span></div>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(130px, 100%), 1fr))', gap: 14, alignItems: 'end' }}>{[one('sup', `Vật tư mỗi lần làm (${vnd ? 'đ' : '$'})`, true), one('gain', `Tặng lại mỗi lần (${vnd ? 'đ' : '$'})`, true), one('trio', `Ba người, mỗi người (${vnd ? 'đ' : '$'})`, true), one('soon', `Đến trong hai giờ (${vnd ? 'đ' : '$'})`, true), one('duo', `Hai dịch vụ một lần (${vnd ? 'đ' : '$'})`, true), one('tries', 'Thử miễn phí mỗi ngày (khách)'), one('redo', 'Sửa lại miễn phí (ngày)')]}</div></>}</div>;
}

export function TeamBoardRead({ plays, off, phone, road, controls, group, trades, word }: { group: PlayGroup; trades?: { key: string; name: { vi: string; en: string } }[]; word: string; plays: Line[]; off: string[]; phone: boolean; road?: Road | null; controls: (p: Line) => ReactNode }) {
  const gone = (p: PlayFace) => off.includes(p.key) || !!road?.hide[p.key];
  return (<>
    {road && <ShopStrip road={road} vi phone={phone} flat word={word} />}
    {road && <RoadSteps word={word} road={road} plays={plays.filter((p) => !gone(p))} vi phone={phone} flat link={(href) => <Link href={href} style={{ ...link, minHeight: 32 }}>Mở</Link>} />}
    <BoardCards plays={plays} group={group} trades={trades} vi phone={phone} flat dim={gone}
      end={(p) => (road?.hide[p.key] ? <span style={{ fontSize: 14, color: mute }}>Không hợp</span> : (p as Line).loss && !off.includes(p.key) ? <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--ink-bad)' }}>Đang lỗ</span> : off.includes(p.key) ? <span style={{ fontSize: 14, color: mute }}>Đang ẩn</span> : null)}
      more={(p) => <>
        {road?.hide[p.key] && <div style={{ color: 'var(--ink-warn)', fontWeight: 600 }}>{road.hide[p.key]}. Khách không thấy dòng này.</div>}
        {road?.why[p.key] && <div><b>Số liệu của {word}: </b>{road.why[p.key].vi}.</div>}
        {p.board?.who && <div><b>Dành cho: </b>{p.board.who.vi}.</div>}
        <div style={{ borderLeft: '3px solid var(--ink-link)', paddingLeft: 12, fontSize: 15 }}><b style={{ display: 'block', fontSize: 14, color: mute }}>Gợi ý tư vấn cho khách</b>“{(p as Line).say}”</div>
        <div><b>Chi phí: </b>{p.worst}</div><div><b>Điều kiện: </b>{p.rules}</div><div><b>Khách của {word} đọc: </b>{p.head}{p.board?.house && p.big ? `. ${p.big}` : ''}</div>
        {p.board?.house && <div style={{ color: mute }}>Khi bật, câu này hiện trên trang đặt lịch và hệ thống trả lời khách theo đó. Nhân viên tại chỗ thực hiện.</div>}
        {controls(p as Line)}
      </>} />
  </>);
}

const EVENT_WORD: Record<string, string> = { draft: 'Đang soạn bài', waiting: 'Chờ chủ đồng ý', running: 'Đang chạy', busy: 'Đang có khuyến mãi khác', stopped: 'Đã dừng' };

export function TeamBoardDo({ bulk, onAll, word, plays, info, road, picks, run, stale, due = [], by, at, busy, phone, onLine, onDone, onEvent }: {
  bulk?: { on: number; skipped: { title: string; why: string }[] }; onAll: () => void; word: string; plays: Line[]; info: BoardInfo; road?: Road | null; picks: string[]; run: Record<string, { from: string; to: string | null }>; stale: string[]; /** rt753: agreed at a new level, the old one still runs */ due?: string[]; by: string; at: string; busy: string; phone: boolean;
  onLine: (key: string, on: boolean) => void; onDone: (key: string, on: boolean) => void; onEvent: (key: string) => void;
}) {
  const [stop, setStop] = useState<string | null>(null); const [sure, setSure] = useState(false);
  const mine = plays.filter((p) => picks.includes(p.key)); const live = (k: string) => !!run[k] && !run[k].to;
  const hands = mine.filter((p) => p.board?.how === 'switch' || p.board?.how === 'open'); const left = hands.filter((p) => !live(p.key)).length;
  /** what one press can start: agreed as it reads now, and nothing to prepare first */
  const ripe = mine.filter((p) => p.board?.how === 'switch' && !stale.includes(p.key) && (!live(p.key) || due.includes(p.key)) && (info.on[p.key] !== 'other' || due.includes(p.key)) && !(road?.blocked[p.key] && road.blocked[p.key] !== 'take'));
  const row = (p: Line, i: number) => {
    const how = p.board!.how; const k = p.key; const s = info.on[k]; const wait = busy === `line:${k}` || busy === `run:${k}` || busy === `event:${k}`; const old = stale.includes(k);
    const ev = info.events[k];
    const need = road?.blocked[k] ? road.needs.find((n) => n.key === road.blocked[k]) ?? null : null; const why = road?.why[k];
    let word = ''; let good = false; let act: ReactNode = null; const open = p.board!.href ? <Link href={p.board!.href} style={link}>Mở</Link> : null;
    if (how === 'ready') { word = 'Có sẵn'; good = true; }
    else if (how === 'event') {
      word = ev === 'later' ? `Nhắc làm bài trước ${info.ahead} ngày` : ev === 'make' ? 'Đến lúc làm bài' : EVENT_WORD[ev] ?? ''; good = ev === 'running';
      act = ev === 'make' ? <button type="button" disabled={!!busy || old} style={{ ...main, opacity: busy || old ? 0.6 : 1 }} onClick={() => onEvent(k)}>{wait ? 'Đang tạo…' : 'Tạo'}</button> : ev === 'draft' || ev === 'waiting' || ev === 'running' || ev === 'busy' ? <Link href="/salon/content?tab=queue&promo=1" style={link}>Mở</Link> : null;
    } else if (how === 'switch' && due.includes(k)) {
      word = 'Mức mới chưa áp dụng'; act = <button type="button" disabled={!!busy || old} style={{ ...main, opacity: busy || old ? 0.6 : 1 }} onClick={() => onLine(k, true)}>{wait ? 'Đang áp dụng…' : 'Áp dụng'}</button>;
    } else if (how === 'switch') {
      good = s === 'on' && live(k); word = s === 'other' ? 'Tiệm đang chạy mức khác' : good ? 'Đang bật' : s === 'on' ? 'Đã bật sẵn' : live(k) ? 'Đã bị tắt trong Cài đặt' : 'Chưa bật';
      act = s === 'other' ? open : good
        ? (stop === k ? <button type="button" disabled={!!busy} style={plain} onClick={() => { setStop(null); onLine(k, false); }}>Tắt thật</button> : <button type="button" disabled={!!busy} style={plain} onClick={() => setStop(k)}>{wait ? 'Đang tắt…' : 'Tắt'}</button>)
        : <button type="button" disabled={!!busy || old} style={{ ...main, opacity: busy || old ? 0.6 : 1 }} onClick={() => onLine(k, true)}>{wait ? 'Đang bật…' : 'Bật'}</button>;
    } else {
      good = live(k); word = good ? 'Đã xong' : s === 'on' ? 'Đã bật sẵn, cần kiểm tra' : 'Cần mở để bật';
      act = <>{open}<button type="button" disabled={!!busy || old} style={{ ...plain, opacity: busy || old ? 0.6 : 1 }} onClick={() => onDone(k, !good)}>{wait ? 'Đang lưu…' : good ? 'Làm lại' : 'Đã xong'}</button></>;
    }
    if (need && need.key !== 'take' && !good && how !== 'event') { word = 'Cần chuẩn bị'; act = need.href ? <Link href={need.href} style={link}>Mở</Link> : null; }
    return (
      <div key={k} style={{ display: 'flex', flexWrap: phone ? 'wrap' : 'nowrap', gap: phone ? '4px 12px' : 16, alignItems: 'center', padding: '10px 0', borderTop: i ? '1px solid var(--line)' : 0, minHeight: 64 }}>
        <div style={{ flex: phone ? '1 1 100%' : 1, minWidth: 0 }}>
          <b style={{ display: 'block', fontSize: 15, fontWeight: 600, lineHeight: 1.4 }}>{p.title}</b>
          <span style={{ fontSize: 14, lineHeight: 1.4, color: mute }}>{p.board?.span ? `${spanWords(p.board.span, true)}. ${p.sub}` : p.sub}</span>
          {need && !good ? <span style={{ display: 'block', fontSize: 14, fontWeight: 600, lineHeight: 1.4, color: 'var(--ink-warn)' }}>{need.vi}.</span> : why ? <span style={{ display: 'block', fontSize: 14, lineHeight: 1.4 }}>{why.vi}.</span> : null}
          {(info.used?.[k] ?? 0) > 0 && <span style={{ display: 'block', fontSize: 14, fontWeight: 600, lineHeight: 1.4, color: 'var(--ink-good)' }}>{info.used![k]} lịch hẹn trong 30 ngày.</span>}
          {old && <span style={{ display: 'block', fontSize: 14, fontWeight: 600, color: 'var(--ink-warn)' }}>Giá hoặc nội dung đã đổi sau khi chủ chốt. Nhờ chủ xem và chốt lại.</span>}
        </div>
        <span style={{ fontSize: 14, fontWeight: 600, color: good ? 'var(--ink-good)' : s === 'other' || ev === 'make' || need || due.includes(k) ? 'var(--ink-warn)' : mute, marginRight: phone ? 'auto' : 0, textAlign: phone ? 'left' : 'right' }}>{word}</span>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'flex-end', minWidth: phone ? 0 : 76 }}>{act}</div>
      </div>
    );
  };
  // the shop's own order; what the plan does not name yet comes last, the season on its own
  const season = mine.filter((p) => p.board?.how === 'event'); const placed = new Set<string>();
  const take = (keys: string[]) => keys.map((k) => mine.find((p) => p.key === k)).filter((p): p is Line => !!p && p.board?.how !== 'event' && !placed.has(p.key)).map((p) => { placed.add(p.key); return p; });
  const weeks = (road?.steps ?? []).map((x): [string, string, Line[]] => [x.name.vi, x.key === 'first' ? `Hợp với ${word} nhất lúc này` : '', take(x.lines.map((l) => l.key))]);
  const groups: [string, string, Line[]][] = [...weeks, [weeks.some(([, , xs]) => xs.length) ? 'Có sẵn' : 'Các chương trình', '', take(mine.map((p) => p.key))], ['Sự kiện theo mùa', 'Hệ thống làm bài, chủ xem và đồng ý rồi mới chạy', season]];
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <section style={{ ...card, display: 'flex', gap: '12px 20px', alignItems: 'center', flexWrap: 'wrap' }}>
        <p style={{ margin: 0, fontSize: 16, lineHeight: 1.5, flex: '1 1 320px', minWidth: 0 }}><b>{by}</b> đã chốt ngày {new Date(at).toLocaleDateString('vi-VN')}. {ripe.length ? `${ripe.length} phần sẵn sàng để bật.` : left ? `Còn ${left} phần cần mở hoặc chuẩn bị.` : 'Đã bật đủ các phần.'}{sure && ripe.length ? <span style={{ display: 'block', color: 'var(--ink-warn)', fontWeight: 600 }}>Bật xong, khách đặt lịch thấy ngay các ưu đãi này.</span> : null}</p>
        {ripe.length > 0 && <div style={{ display: 'flex', gap: 10 }}>
          <button type="button" disabled={!!busy} style={{ ...main, padding: '0 20px', opacity: busy ? 0.6 : 1 }} onClick={() => { if (!sure) return setSure(true); setSure(false); onAll(); }}>{busy === 'all' ? 'Đang bật, vui lòng chờ…' : sure ? `Đồng ý bật ${ripe.length} phần` : 'Bật tất cả'}</button>
          {sure && <button type="button" style={plain} onClick={() => setSure(false)}>Hủy</button>}
        </div>}
      </section>
      {bulk && <div role="status" style={{ ...card, fontSize: 15, lineHeight: 1.5 }}><b>Đã bật {bulk.on} phần.</b>{bulk.skipped.length > 0 && <> {bulk.skipped.length} phần chưa bật được:<ul style={{ margin: '6px 0 0', paddingLeft: 20 }}>{bulk.skipped.map((x) => <li key={x.title}>{x.title}: {x.why}</li>)}</ul></>}</div>}
      {road && <ShopStrip road={road} vi phone={phone} flat word={word} />}
      {groups.filter(([, , xs]) => xs.length).map(([t, sub, xs]) => (
        <section key={t} style={card}>
          <div style={{ display: 'flex', gap: '2px 12px', alignItems: 'baseline', flexWrap: 'wrap', paddingBottom: 6 }}><h2 style={{ margin: 0, fontSize: 18, lineHeight: 1.35, fontWeight: 600 }}>{t}</h2><span style={{ fontSize: 14, color: mute }}>{sub}</span></div>
          {xs.map(row)}
        </section>
      ))}
    </div>
  );
}
