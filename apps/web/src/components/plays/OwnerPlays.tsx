'use client';

/**
 * rt712 — "CHƯƠNG TRÌNH KÉO KHÁCH" ON THE CLIENT'S LINK, laid out as the mockup
 * the CEO approved ("Hai loại chương trình"): cream page, white cards without a
 * frame, the poster beside its words, colour bars on the overview.
 * rt715 — one topic to a page, as in that file: 1 clients now · 2 new clients and
 * coming back · 3 gift card · 4 say yes. The first three are only read; every
 * choice is made on the last one. Nothing is said twice.
 * After the yes the same page tells them what is being set up and what runs.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { OwnerBoard } from './OwnerBoard';
import { GiftPair, HeadCard, PlayFacts, Poster, Tag, daysOf, playColor, rushColor, type EditBody, type EditPreview, type OwnerPlay, type OwnerPlaysView } from './play-ui';

const C = { ink: '#1c1917', mute: '#57534e', line: '#d6d3d1', page: '#f9f7f3', go: '#1f6b45', goBg: '#eaf4ee', warn: '#8a3d12', warnBg: '#fdeadd' };
const box: CSSProperties = { background: '#fff', borderRadius: 14, padding: 16, minWidth: 0 };
const btn = (solid: string | null): CSSProperties => ({ font: 'inherit', fontSize: 16, fontWeight: 700, minHeight: 48, borderRadius: 12, padding: '0 18px', cursor: 'pointer', border: `1.5px solid ${solid ?? '#a8a29e'}`, background: solid ?? '#fff', color: solid ? '#fff' : C.ink });

export type PlaysAnswer = { choice: 'yes'; picks: string[] } | { choice: 'yes'; rush: boolean; first: string; keep: string; card: boolean; auto: boolean } | { choice: 'ask'; note: string };

export interface OwnerPlaysProps {
  view: OwnerPlaysView; vi: boolean; phone: boolean;
  /** the team looking at it: nothing can be sent */
  preview?: boolean;
  withName?: (run: (name: string) => void) => void;
  onAnswer?: (a: PlaysAnswer, name: string) => Promise<void>;
  /** rt753: change one line. A preview comes back; anything else redraws the page. */
  onEdit?: (b: EditBody, name?: string) => Promise<EditPreview | null>;
}
/** The nail salon's page is the one board; every other trade keeps the four pages. */
export function OwnerPlays(p: OwnerPlaysProps) { return p.view.board ? <OwnerBoard {...p} /> : <OwnerPages {...p} />; }

function OwnerPages({ view: v, vi, phone, preview = false, withName, onAnswer }: OwnerPlaysProps) {
  const T = (a: string, b: string) => (vi ? a : b);
  const lang = v.market === 'VN' ? 'vi' : 'en';
  const d = v.decision;
  const lead = (t: 1 | 2) => v.plays.find((p) => p.type === t && p.kind === 'main') ?? v.plays.find((p) => p.type === t && p.kind === 'extra');
  const rush = v.plays.filter((p) => p.kind === 'rush');
  const cardPlay = v.plays.find((p) => p.kind === 'card') ?? null;
  const start = useMemo(() => ({
    first: (d?.first && v.plays.some((p) => p.key === d.first) ? d.first : lead(1)?.key) ?? '',
    keep: (d?.keep && v.plays.some((p) => p.key === d.keep) ? d.keep : lead(2)?.key) ?? '',
    // rt731: nothing extra is ticked for the owner
    rush: !!d && d.rush.length > 0, card: !!d?.card, auto: !!d?.auto,
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [v]);
  const [pick, setPick] = useState(start);
  const [edit, setEdit] = useState(false);
  const [list, setList] = useState(false);
  const [again, setAgain] = useState(false);
  const [ask, setAsk] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [at, setAt] = useState(0);
  const top = useRef<HTMLDivElement>(null);
  const go = (i: number) => { setAt(i); const y = top.current?.getBoundingClientRect().top ?? 0; if (y < 0) window.scrollTo({ top: window.scrollY + y - 16, behavior: 'smooth' }); };
  useEffect(() => { setPick(start); setAt(0); setEdit(false); setAsk(false); setNote(''); }, [start]);

  const done = !!d && !v.changed && !edit;
  const chosen = (k: string) => v.plays.find((p) => p.key === k) ?? null;
  const facts: [string, string, string] = [T('Vì sao nên làm', 'Why do it'), T(`Chi phí cho ${v.tradeWord}`, 'What it costs you'), T('Điều kiện áp dụng', 'Conditions')];

  function send(a: PlaysAnswer) {
    if (preview || !withName || !onAnswer) return;
    withName(async (name) => {
      setBusy(true); setErr('');
      try { await onAnswer(a, name); window.scrollTo({ top: 0, behavior: 'smooth' }); }
      catch (e) { setErr(e instanceof Error ? e.message : T('Chưa gửi được. Anh/chị vui lòng thử lại giúp em.', 'Could not send. Please try again.')); }
      finally { setBusy(false); }
    });
  }

  const cost = facts[1];
  const kindTag = (p: OwnerPlay) => (p.kind === 'card' ? 'Gift card' : p.kind === 'rush' ? T('Cần khách ngay', 'Clients now') : p.type === 1 ? T('Loại 1: kéo khách mới', 'Type 1: new clients') : T('Loại 2: giữ khách', 'Type 2: coming back'));
  /** The mockup's big card: poster on the left, the words for the owner on the right. */
  const big = (p: OwnerPlay, note?: string) => (
    <div style={{ ...box, padding: phone ? 12 : 16, display: 'grid', gridTemplateColumns: phone ? 'minmax(0, 42fr) minmax(0, 58fr)' : 'minmax(0, 300px) minmax(0, 1fr)', gap: phone ? 12 : 22 }}>
      <Poster p={p} g={v.group} photo={v.photo} lang={lang} narrow={phone} />
      <div style={{ minWidth: 0, display: 'grid', gap: phone ? 8 : 10, alignContent: 'start' }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}><Tag bg={playColor(p, v.group)}>{kindTag(p)}</Tag>{note && !phone && <span style={{ fontSize: 14, fontWeight: 700, color: C.go }}>{note}</span>}</div>
        <h4 style={{ margin: 0, fontSize: phone ? 18 : 22, lineHeight: 1.28 }}>{p.title}</h4>
        <PlayFacts p={p} labels={facts} size={phone ? 15 : 16} only={phone ? [0] : undefined} />
      </div>
      {phone && <div style={{ gridColumn: '1 / -1', padding: '0 2px 2px' }}><PlayFacts p={p} labels={facts} size={15} only={[1, 2]} /></div>}
    </div>
  );
  const grid = (n: number): CSSProperties => ({ display: 'grid', gridTemplateColumns: phone ? 'minmax(0, 1fr)' : `repeat(${n}, minmax(0, 1fr))`, gap: phone ? 12 : 14 });

  /** The chosen program in full, and the others by name: a tap swaps the card above. */
  const section = (t: 1 | 2) => {
    const field = t === 1 ? 'first' : 'keep';
    const all = v.plays.filter((p) => p.type === t && (p.kind === 'main' || p.kind === 'extra'));
    const now = chosen(pick[field]) ?? all[0];
    if (!now) return null;
    return (
      <section style={{ display: 'grid', gap: 10 }}>
        {big(now, now.kind === 'main' ? T('Lumio đề xuất', 'We suggest') : T('Anh/chị đang chọn', 'Your choice'))}
        {all.length > 1 && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: 15, color: C.mute }}>{T('Đổi sang:', 'Or choose:')}</span>
            {all.filter((p) => p.key !== now.key).map((p) => (
              <button key={p.key} type="button" onClick={() => setPick({ ...pick, [field]: p.key })} style={{ ...btn(null), minHeight: 44, padding: '6px 14px', fontSize: 15, fontWeight: 600, textAlign: 'left' }}>{p.title}</button>
            ))}
          </div>
        )}
      </section>
    );
  };

  const autoList = (
    <div style={{ display: 'grid', gridTemplateColumns: phone ? 'minmax(0, 1fr)' : 'repeat(2, minmax(0, 1fr))', gap: phone ? 18 : 28 }}>
      {([1, 2] as const).map((t) => (
        <div key={t} style={{ minWidth: 0 }}>
          <b style={{ fontSize: 16, color: playColor({ type: t, kind: 'main' }, v.group) }}>{t === 1 ? T('Khách mới', 'New clients') : T('Giữ khách', 'Coming back')}</b>
          {v.auto.filter((a) => a.type === t).map((a) => (
            <div key={a.when} style={{ padding: '10px 0', borderTop: `1px solid ${C.line}`, marginTop: 8, fontSize: 15, lineHeight: 1.45 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}><b>{a.when}</b>{a.on && <span style={{ color: C.go, fontWeight: 700, fontSize: 14, whiteSpace: 'nowrap' }}>{T('Đang bật', 'On')}</span>}</div>
              <span style={{ color: C.mute }}>{a.does}</span>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
  const agreed = (x: NonNullable<OwnerPlaysView['decision']>) => [...x.rush, x.first, x.keep, x.card ? 'card' : null].map((k) => (k ? chosen(k) : null)).filter((p): p is OwnerPlay => !!p);

  const status = (p: OwnerPlay | null) => (!p ? '' : p.state === 'running' ? (p.day && p.day > daysOf(p) ? T('Đang chạy', 'Running') : T(`Đang chạy, ngày ${p.day}/${daysOf(p)}`, `Running, day ${p.day} of ${daysOf(p)}`)) : p.state === 'ended' ? T('Đã dừng', 'Stopped') : T('Lumio đang chuẩn bị', 'Being set up'));

  // ------------------------------------------------------------ the pages
  const giftSteps: [string, string][] = cardPlay?.pair ? [
    [T('Khách mua', 'They buy'), T('Tại quầy, hoặc online khi đã kết nối thanh toán.', 'At the desk, or online once payments are connected.')],
    [T('Gửi cho bạn', 'They send it'), T('Qua tin nhắn, kèm lời chúc riêng.', 'By message, with their own words.')],
    [T(`Bạn đến ${v.tradeWord}`, 'The friend comes'), T('Đưa mã, quầy trừ vào hóa đơn.', 'Shows the code; it comes off the bill.')],
    [T('Người mua quay lại', 'The buyer returns'), T(`Dùng ${cardPlay.pair[1]} cho lần sau.`, `Uses ${cardPlay.pair[1]} next time.`)],
  ] : [];
  const okLine = (on: boolean, set: ((x: boolean) => void) | null, bg: string, tag: string, title: string, page: number | null) => (
    <div key={tag} style={{ display: 'grid', gridTemplateColumns: '28px minmax(0, 1fr) auto', gap: 12, alignItems: 'center', padding: '12px 0', borderTop: `1px solid ${C.line}` }}>
      {set ? <input type="checkbox" aria-label={tag} checked={on} onChange={(e) => set(e.target.checked)} style={{ width: 24, height: 24, margin: 0 }} /> : <span aria-hidden style={{ color: C.go, fontSize: 20, fontWeight: 700, textAlign: 'center' }}>✓</span>}
      <div style={{ minWidth: 0, fontSize: 16, lineHeight: 1.4, opacity: on ? 1 : 0.55 }}><Tag bg={bg}>{tag}</Tag><div style={{ marginTop: 4, fontWeight: 600 }}>{title}</div></div>
      {page !== null ? <button type="button" onClick={() => go(page)} style={{ font: 'inherit', fontSize: 15, fontWeight: 700, minHeight: 44, border: 0, background: 'none', color: C.ink, textDecoration: 'underline', cursor: 'pointer' }}>{T('Xem lại', 'See')}</button> : <span />}
    </div>
  );
  const pages: { key: string; tab: string; title: string; sub: string; body: () => ReactNode }[] = [
    ...(rush.length ? [{ key: 'rush', tab: T('Cần khách ngay', 'Clients now'), title: T('Cần khách ngay trong 7\u00a0ngày\u00a0đầu', 'Clients now: the first 7 days'), sub: T(`Dành cho lúc ${v.tradeWord} đang vắng. ${rush.length === 3 ? 'Ba cách chạy' : 'Chạy'} cùng lúc, cách nhanh nhất đứng trước.`, 'For when it is quiet. They run together, the quickest first.'), body: () => (
      <>
        <div style={grid(rush.length)}>{rush.map((p) => <HeadCard key={p.key} p={p} g={v.group} lang={lang} cost={cost} tag={p.when ?? ''}><details><summary style={{ cursor: 'pointer', minHeight: 32, fontWeight: 700 }}>{facts[2]}</summary>{p.rules}</details></HeadCard>)}</div>
        <div style={{ ...box, background: C.warnBg, padding: '16px 18px', fontSize: 16, lineHeight: 1.5 }}><b>{T('Sau 3 ngày Lumio đếm lại: ', 'After 3 days we count: ')}</b>{T('bao nhiêu người hỏi, đặt và đến. Khâu nào yếu thì sửa khâu đó.', 'who asked, who booked, who came. We fix the weak step.')}</div>
      </>
    ) }] : []),
    { key: 'two', tab: T('Khách mới, giữ khách', 'New and returning'), title: T('Kéo khách mới và giữ khách', 'New clients, and keeping them'), sub: rush.length ? T('Loại 1 chạy từ tuần thứ hai, trong 14 ngày. Loại 2 chạy ngay từ ngày đầu.', 'Type 1 starts in week two, for 14 days. Type 2 runs from day one.') : T('Loại 1 chạy trong 14 ngày. Loại 2 dành cho mọi khách vừa đến lần đầu.', 'Type 1 runs for 14 days. Type 2 is for everyone who just came once.'), body: () => <>{section(1)}{section(2)}</> },
    ...(cardPlay ? [{ key: 'card', tab: 'Gift card', title: T('Gift card: bán một, được hai khách', 'Gift cards: one sale, two clients'), sub: T('Người được tặng là khách mới. Người mua có lý do quay lại.', 'The friend is a new client. The buyer has a reason to return.'), body: () => (
      <>
        {cardPlay.pair && <GiftPair pair={cardPlay.pair} lang={lang} phone={phone} />}
        {giftSteps.length > 0 && <div style={{ ...box, padding: 18, display: 'grid', gridTemplateColumns: phone ? 'repeat(2, minmax(0, 1fr))' : 'repeat(4, minmax(0, 1fr))', gap: phone ? 16 : 20 }}>{giftSteps.map(([a, b], i) => <div key={a} style={{ fontSize: 15, lineHeight: 1.45 }}><b style={{ display: 'block', fontSize: 16, color: playColor(cardPlay, v.group) }}>{i + 1}. {a}</b>{b}</div>)}</div>}
        <div style={{ ...box, padding: 18, ...grid(2), gap: phone ? 12 : 26 }}>{[1, 2].map((i) => <PlayFacts key={i} p={cardPlay} labels={facts} only={[i]} />)}</div>
      </>
    ) }] : []),
    { key: 'yes', tab: T('Chốt', 'Say yes'), title: T('Anh/chị chốt chương trình', 'Say yes to the programs'), sub: T('Chọn thêm phần anh/chị muốn chạy, rồi bấm chốt.', 'Tick anything else you want to run, then confirm.'), body: () => (
      <>
        <div style={{ ...box, padding: '6px 18px', overflow: 'hidden' }}>
          <div style={{ marginTop: -8 }}>
            {rush.length > 0 && okLine(pick.rush, (x) => setPick({ ...pick, rush: x }), rushColor(v.group), T('Cần khách ngay', 'Clients now'), T(`${rush.length} cách, chạy 7 ngày đầu`, `${rush.length} ways, the first 7 days`), pages.findIndex((x) => x.key === 'rush'))}
            {okLine(true, null, playColor({ type: 1, kind: 'main' }, v.group), T('Loại 1: kéo khách mới', 'Type 1: new clients'), chosen(pick.first)?.title ?? '', pages.findIndex((x) => x.key === 'two'))}
            {okLine(true, null, '#1c1917', T('Loại 2: giữ khách', 'Type 2: coming back'), chosen(pick.keep)?.title ?? '', pages.findIndex((x) => x.key === 'two'))}
            {cardPlay && okLine(pick.card, (x) => setPick({ ...pick, card: x }), playColor(cardPlay, v.group), 'Gift card', cardPlay.title, pages.findIndex((x) => x.key === 'card'))}
            {okLine(pick.auto, (x) => setPick({ ...pick, auto: x }), C.mute, T('Hệ thống tự chạy kèm', 'The system also runs'), T('Tự động nhắc và chăm sóc khách quanh năm', 'Reminders and care, all year'), null)}
          </div>
        </div>
        <div style={{ ...box, padding: 18, display: 'grid', gap: 10 }}>
          <h4 style={{ margin: 0, fontSize: 18 }}>{T('Hệ thống tự làm những gì', 'What the system does')}</h4>
          {!list && ([1, 2] as const).map((t) => (
            <div key={t} style={{ display: 'grid', gridTemplateColumns: '92px minmax(0, 1fr)', gap: 12, fontSize: 15, lineHeight: 1.5, borderTop: t === 2 ? `1px solid ${C.line}` : 0, paddingTop: t === 2 ? 10 : 0 }}>
              <b style={{ color: playColor({ type: t, kind: 'main' }, v.group) }}>{t === 1 ? T('Khách mới', 'New') : T('Giữ khách', 'Return')}</b><span>{v.auto.filter((a) => a.type === t).map((a) => a.short).join(', ').replace(/^./, (x) => x.toUpperCase())}.</span>
            </div>
          ))}
          {list && autoList}
          <button type="button" aria-expanded={list} onClick={() => setList(!list)} style={{ font: 'inherit', fontSize: 15, fontWeight: 700, minHeight: 44, padding: 0, border: 0, background: 'none', color: C.ink, textAlign: 'left', textDecoration: 'underline', cursor: 'pointer' }}>{list ? T('Thu gọn', 'Hide') : T(`Xem chi tiết ${v.auto.length} việc`, `See all ${v.auto.length}`)}</button>
        </div>
        <div style={{ display: 'grid', gap: 10 }}>
            {err && <div role="alert" style={{ color: '#b91c1c', fontSize: 16 }}>{err}</div>}
            {!ask ? (
              <>
                <button type="button" disabled={busy || preview} onClick={() => send({ choice: 'yes', ...pick })} style={{ ...btn(C.go), minHeight: 56, fontSize: 18, opacity: busy || preview ? 0.6 : 1 }}>{busy ? T('Đang gửi…', 'Sending…') : T('Chốt triển khai', 'Yes, go ahead')}</button>
                <button type="button" disabled={busy || preview} onClick={() => setAsk(true)} style={{ ...btn(null), opacity: preview ? 0.6 : 1 }}>{T('Tôi muốn điều chỉnh', 'I want to change something')}</button>
                <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: C.mute }}>{preview ? T('Đây là bản xem trước. Khách sẽ bấm trên link của họ.', 'Preview only. The client presses this on their own link.') : T('Các chương trình chỉ bắt đầu sau khi anh/chị chốt, và vẫn có thể thay đổi về sau. Kết quả ở mỗi nơi có thể khác nhau, Lumio báo số liệu thực tế hằng tháng.', 'These programs do not start before you say yes, and you can change them later. Results differ; we report the real numbers every month.')}</p>
              </>
            ) : (
              <>
                <label style={{ display: 'grid', gap: 6, fontSize: 16, fontWeight: 700 }}>{T('Anh/chị muốn điều chỉnh điều gì?', 'What should we change?')}
                  <textarea value={note} rows={3} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder={T('Ví dụ: giảm giá trị quà tặng xuống $10', 'e.g. make the gift $10')} style={{ font: 'inherit', fontSize: 16, fontWeight: 400, padding: 12, borderRadius: 12, border: '1.5px solid #a8a29e', width: '100%', boxSizing: 'border-box', color: C.ink, background: '#fff', resize: 'vertical' }} />
                </label>
                <button type="button" disabled={busy || note.trim().length < 2} onClick={() => send({ choice: 'ask', note: note.trim() })} style={{ ...btn(C.ink), opacity: busy || note.trim().length < 2 ? 0.5 : 1 }}>{busy ? T('Đang gửi…', 'Sending…') : T('Gửi cho Lumio', 'Send to Lumio')}</button>
                <button type="button" onClick={() => setAsk(false)} style={btn(null)}>{T('Quay lại', 'Back')}</button>
              </>
            )}
        </div>
      </>
    ) },
  ];
  const page = pages[Math.min(at, pages.length - 1)]; const idx = pages.indexOf(page);

  return (
    <div ref={top} style={{ display: 'grid', gap: phone ? 18 : 22, color: C.ink, minWidth: 0, maxWidth: 960, width: '100%', margin: '0 auto', textWrap: 'pretty' } as CSSProperties}>
      <header>
        <h2 style={{ margin: 0, fontSize: phone ? 22 : 26, lineHeight: 1.25, fontWeight: 700 }}>{done ? T('Các chương trình đã chốt', 'Your programs are agreed') : T(`Chương trình kéo khách cho ${v.shopKind.vi} của anh/chị`, `How we bring clients to your ${v.shopKind.en}`)}</h2>
      </header>

      {v.ask && !preview && <div role="status" style={{ ...box, background: C.warnBg, fontSize: 16, lineHeight: 1.5 }}>{T('Lumio đã nhận được góp ý của anh/chị: ', 'We got your note: ')}“{v.ask.note}”</div>}
      {v.changed && <div role="status" style={{ ...box, background: C.warnBg, fontSize: 16, lineHeight: 1.5, fontWeight: 600 }}>{T('Lumio vừa cập nhật chương trình. Anh/chị vui lòng xem lại và chốt giúp em.', 'We changed a program. Please look again and confirm.')}</div>}

      {done && d ? (
        <>
          <section style={{ ...box, background: C.goBg, display: 'grid', gap: 2 }}>
            <p style={{ margin: '0 0 6px', fontSize: 16 }}>{T(`${d.by} đã chốt ngày ${new Date(d.at).toLocaleDateString('vi-VN')}`, `Agreed by ${d.by}, ${new Date(d.at).toLocaleDateString('en-US')}`)}</p>
            {agreed(d).map((p) => (
              <div key={p.key} style={{ display: 'flex', justifyContent: 'space-between', gap: 14, flexWrap: 'wrap', padding: '10px 0', borderTop: '1px solid #cfe3d6', fontSize: 16 }}>
                <b>{p.title}</b><span style={{ color: p.state === 'running' ? C.go : C.mute, fontWeight: 700 }}>{status(p)}</span>
              </div>
            ))}
            {d.auto && <div style={{ display: 'flex', justifyContent: 'space-between', gap: 14, flexWrap: 'wrap', padding: '10px 0', borderTop: '1px solid #cfe3d6', fontSize: 16 }}><b>{T('Chăm sóc khách tự động', 'Automatic care')}</b><span style={{ color: C.mute, fontWeight: 700 }}>{T(`Đang bật ${v.auto.filter((a) => a.on).length} phần`, `${v.auto.filter((a) => a.on).length} on`)}</span></div>}
          </section>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button type="button" aria-expanded={again} onClick={() => setAgain(!again)} style={btn(null)}>{again ? T('Thu gọn', 'Hide') : T('Xem lại nội dung', 'See the details')}</button>
            {!preview && <button type="button" onClick={() => setEdit(true)} style={btn(null)}>{T('Đổi lựa chọn', 'Change my choice')}</button>}
          </div>
          {again && agreed(d).map((p) => <div key={p.key}>{big(p)}</div>)}
        </>
      ) : (
        <>
          <nav aria-label={T('Các trang', 'Pages')} style={{ display: 'grid', gridTemplateColumns: `repeat(${pages.length}, minmax(0, 1fr))`, gap: phone ? 6 : 10 }}>
            {pages.map((x, i) => (
              <button key={x.key} type="button" aria-current={i === idx ? 'step' : undefined} onClick={() => go(i)} style={{ font: 'inherit', cursor: 'pointer', minHeight: phone ? 64 : 52, padding: phone ? '6px 4px' : '6px 14px', borderRadius: 12, border: 0, background: i === idx ? C.ink : '#fff', color: i === idx ? '#fff' : C.ink, display: 'flex', flexDirection: phone ? 'column' : 'row', alignItems: 'center', justifyContent: phone ? 'center' : 'flex-start', gap: phone ? 2 : 10, textAlign: phone ? 'center' : 'left', minWidth: 0 }}>
                <b style={{ fontSize: phone ? 15 : 18 }}>{i + 1}</b><span style={{ fontSize: phone ? 12 : 15, lineHeight: 1.2, fontWeight: 600 }}>{x.tab}</span>
              </button>
            ))}
          </nav>
          <section key={page.key} style={{ display: 'grid', gap: 14 }}>
            <div>
              <h3 style={{ margin: 0, fontSize: phone ? 24 : 32, lineHeight: 1.2, fontWeight: 700 }}>{page.title}</h3>
              <p style={{ margin: '6px 0 0', fontSize: 16, lineHeight: 1.5, color: C.mute }}>{page.sub}</p>
            </div>
            {page.body()}
          </section>
          {idx < pages.length - 1 && (
            <div style={{ display: 'grid', gridTemplateColumns: idx ? 'auto minmax(0, 1fr)' : 'minmax(0, 1fr)', gap: 10 }}>
              {idx > 0 && <button type="button" onClick={() => go(idx - 1)} style={btn(null)}>{T('Quay lại', 'Back')}</button>}
              <button type="button" onClick={() => go(idx + 1)} style={{ ...btn(C.ink), minHeight: 52 }}>{T('Tiếp theo: ', 'Next: ')}{pages[idx + 1].tab}</button>
            </div>
          )}
          {v.estimate?.usual ? <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: C.mute }}>{T(`Các con số đang tính theo giá ví dụ ${v.estimate.usual}. Lumio sẽ nhập giá thật rồi mời anh/chị xem lại trước khi bắt đầu.`, `The numbers use an example price, ${v.estimate.usual}. We will put in your real prices and ask you to look again before anything starts.`)}</p> : v.estimate && <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: C.mute }}>{v.estimate.pct
            ? T(`Giá lấy từ menu của ${v.tradeWord}, phần chia cho thợ tính ví dụ ${v.estimate.pct}%. Lumio xác nhận lại với anh/chị trước khi bắt đầu.`, `Prices come from your menu; the technician share is an example, ${v.estimate.pct}%. We confirm both with you before anything starts.`)
            : T(`Các con số tính theo menu của ${v.tradeWord}. Lumio xác nhận lại với anh/chị trước khi bắt đầu.`, 'The numbers come from your menu. We confirm them with you before anything starts.')}</p>}
        </>
      )}
    </div>
  );
}
