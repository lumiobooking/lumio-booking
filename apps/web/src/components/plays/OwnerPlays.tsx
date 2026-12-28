'use client';

/**
 * rt712 — "CHƯƠNG TRÌNH KÉO KHÁCH" ON THE CLIENT'S LINK, laid out as the mockup
 * the CEO approved ("Hai loại chương trình"): cream page, white cards without a
 * frame, the poster beside its words, colour bars on the overview.
 * rt713 — the first block is "Cần khách ngay": three plays for the first 7 days.
 * Then one offer for new clients, one to bring them back, a gift card and what
 * the system runs. The owner changes what they like, and says yes once.
 * After the yes the same page tells them what is being set up and what runs.
 */
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { GiftPair, HeadCard, KEEP, PlayFacts, Poster, Tag, daysOf, playColor, rushColor, type OwnerPlay, type OwnerPlaysView } from './play-ui';

const C = { ink: '#1c1917', mute: '#57534e', line: '#d6d3d1', page: '#f9f7f3', go: '#1f6b45', goBg: '#eaf4ee', warn: '#8a3d12', warnBg: '#fdeadd' };
const box: CSSProperties = { background: '#fff', borderRadius: 14, padding: 16, minWidth: 0 };
const h2: CSSProperties = { margin: 0, fontSize: 24, lineHeight: 1.25, fontWeight: 700 };
const btn = (solid: string | null): CSSProperties => ({ font: 'inherit', fontSize: 16, fontWeight: 700, minHeight: 48, borderRadius: 12, padding: '0 18px', cursor: 'pointer', border: `1.5px solid ${solid ?? '#a8a29e'}`, background: solid ?? '#fff', color: solid ? '#fff' : C.ink });

export type PlaysAnswer = { choice: 'yes'; rush: boolean; first: string; keep: string; card: boolean; auto: boolean } | { choice: 'ask'; note: string };

export function OwnerPlays({ view: v, vi, phone, preview = false, withName, onAnswer }: {
  view: OwnerPlaysView; vi: boolean; phone: boolean;
  /** the team looking at it: nothing can be sent */
  preview?: boolean;
  withName?: (run: (name: string) => void) => void;
  onAnswer?: (a: PlaysAnswer, name: string) => Promise<void>;
}) {
  const T = (a: string, b: string) => (vi ? a : b);
  const lang = v.market === 'VN' ? 'vi' : 'en';
  const d = v.decision;
  const lead = (t: 1 | 2) => v.plays.find((p) => p.type === t && p.kind === 'main') ?? v.plays.find((p) => p.type === t && p.kind === 'extra');
  const rush = v.plays.filter((p) => p.kind === 'rush');
  const cardPlay = v.plays.find((p) => p.kind === 'card') ?? null;
  const start = useMemo(() => ({
    first: (d?.first && v.plays.some((p) => p.key === d.first) ? d.first : lead(1)?.key) ?? '',
    keep: (d?.keep && v.plays.some((p) => p.key === d.keep) ? d.keep : lead(2)?.key) ?? '',
    rush: d ? d.rush.length > 0 : v.plays.some((p) => p.kind === 'rush'), card: d ? d.card : !!cardPlay, auto: d ? d.auto : true,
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
  useEffect(() => { setPick(start); setEdit(false); setAsk(false); setNote(''); }, [start]);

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

  /** The overview: who each part is for, what it does, and when it has worked. */
  const overview = () => {
    const cols = [
      ...(rush.length ? [{ k: 'rush', bg: rushColor(v.group), t: T('Cần khách ngay', 'Clients now'), r: [T('7 ngày đầu tiên', 'The first 7 days'), T('Người cần dịch vụ hôm nay, bạn của khách quen, người làm việc quanh đây', 'People who want it today, friends of regulars, people working nearby'), T('Giờ vắng có khách ngồi', 'Quiet hours are filled')] }] : []),
      { k: 'first', bg: playColor({ type: 1, kind: 'main' }, v.group), t: T('Loại 1: kéo khách mới', 'Type 1: new clients'), r: [rush.length && pick.rush ? T('Từ tuần thứ hai', 'From week two') : T('Bắt đầu ngay', 'Right away'), T('Người chưa từng đến', 'People who have never come'), T('Khách mới đến thật', 'New clients walk in')] },
      { k: 'keep', bg: KEEP, t: T('Loại 2: giữ khách', 'Type 2: coming back'), r: [T('Từ ngày đầu tiên', 'From day one'), T('Người vừa đến lần đầu', 'People who just came once'), T('Khách đến lần hai', 'They come a second time')] },
    ];
    const names = [T('Khi nào', 'When'), T('Dành cho', 'For'), T('Thành công khi', 'It worked when')];
    return (
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${phone ? 2 : cols.length}, minmax(0, 1fr))`, gap: phone ? 10 : 14 }}>
        {cols.map((c) => (
          <div key={c.k} style={{ ...box, padding: 0, overflow: 'hidden', gridColumn: phone && c.k === 'rush' ? '1 / -1' : undefined }}>
            <div style={{ background: c.bg, color: '#fff', padding: phone ? '12px 14px' : '14px 18px', fontSize: phone && c.k !== 'rush' ? 16 : 20, lineHeight: 1.25, fontWeight: 700 }}>{c.t}</div>
            <div style={{ padding: phone ? '4px 14px 10px' : '4px 18px 12px' }}>
              {names.map((n, i) => <div key={n} style={{ padding: '10px 0', borderTop: i ? `1px solid ${C.line}` : 0 }}><span style={{ display: 'block', fontSize: 14, color: C.mute }}>{n}</span><b style={{ fontSize: 16, lineHeight: 1.4, fontWeight: 600 }}>{c.r[i]}</b></div>)}
            </div>
          </div>
        ))}
      </div>
    );
  };
  const yesNo = (label: string, on: boolean, set: (x: boolean) => void, yes: string) => (
    <div role="radiogroup" aria-label={label} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
      {[true, false].map((x) => <button key={String(x)} type="button" role="radio" aria-checked={on === x} onClick={() => set(x)} style={btn(on === x ? C.ink : null)}>{x ? yes : T('Để sau', 'Not yet')}</button>)}
    </div>
  );
  /** One kind: the chosen card in full, the others as small cards right under it. */
  const section = (t: 1 | 2, title: string, sub: string) => {
    const field = t === 1 ? 'first' : 'keep';
    const all = v.plays.filter((p) => p.type === t && (p.kind === 'main' || p.kind === 'extra'));
    const now = chosen(pick[field]) ?? all[0];
    if (!now) return null;
    const others = all.filter((p) => p.key !== now.key);
    return (
      <section style={{ display: 'grid', gap: 12 }}>
        <div><h3 style={h2}>{title}</h3><p style={{ margin: '4px 0 0', fontSize: 16, color: C.mute }}>{sub}</p></div>
        {big(now, now.kind === 'main' ? T('Lumio đề xuất', 'We suggest') : T('Anh/chị đang chọn', 'Your choice'))}
        {others.length > 0 && (
          <>
            <b style={{ fontSize: 16 }}>{T(`${others.length} chương trình khác để anh/chị lựa chọn`, `${others.length} other ${others.length === 1 ? 'program' : 'programs'} you can choose`)}</b>
            <div style={grid(others.length > 1 ? 2 : 1)}>
              {others.map((p) => (
                <HeadCard key={p.key} p={p} g={v.group} lang={lang} cost={cost} brief={phone} tag={p.kind === 'main' ? T('Lumio đề xuất', 'We suggest') : kindTag(p)}>
                  <button type="button" onClick={() => setPick({ ...pick, [field]: p.key })} style={{ ...btn(null), minHeight: 44, fontSize: 15 }}>{T('Chọn chương trình này', 'Choose this')}</button>
                </HeadCard>
              ))}
            </div>
          </>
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

  return (
    <div style={{ display: 'grid', gap: phone ? 26 : 34, color: C.ink, minWidth: 0, textWrap: 'pretty' } as CSSProperties}>
      <header>
        <h2 style={{ margin: 0, fontSize: phone ? 26 : 32, lineHeight: 1.2, fontWeight: 700 }}>{done ? T('Các chương trình đã chốt', 'Your programs are agreed') : T(`Chương trình kéo khách cho ${v.shopKind.vi} của anh/chị`, `How we bring clients to your ${v.shopKind.en}`)}</h2>
        {!done && <p style={{ margin: '6px 0 0', fontSize: 16, lineHeight: 1.55, color: C.mute }}>{rush.length ? T('Tuần đầu tập trung lấp giờ vắng. Sau đó kéo khách mới và giữ họ quay lại.', 'The first week fills the quiet hours. Then we bring new clients and keep them.') : v.advice}</p>}
        {!done && v.estimate && <p style={{ margin: '4px 0 0', fontSize: 15, lineHeight: 1.5, color: C.mute }}>{v.estimate.pct
          ? T(`Giá lấy từ menu của ${v.tradeWord}, phần chia cho thợ tính ví dụ ${v.estimate.pct}%. Lumio xác nhận lại với anh/chị trước khi bắt đầu.`, `Prices come from your menu; the technician share is an example, ${v.estimate.pct}%. We confirm both with you before anything starts.`)
          : T(`Các con số tính theo menu của ${v.tradeWord}. Lumio xác nhận lại với anh/chị trước khi bắt đầu.`, 'The numbers come from your menu. We confirm them with you before anything starts.')}</p>}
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
          {overview()}

          {rush.length > 0 && (
            <section style={{ display: 'grid', gap: 12 }}>
              <div><h3 style={h2}>{T('Cần khách ngay: 7 ngày đầu', 'Clients now: the first 7 days')}</h3><p style={{ margin: '4px 0 0', fontSize: 16, color: C.mute }}>{T(`Dành cho lúc ${v.tradeWord} đang vắng. ${rush.length === 3 ? 'Ba cách' : 'Các cách này'} chạy cùng lúc, cách nhanh nhất đứng trước.`, 'For when it is quiet now. They run together, the quickest first.')}</p></div>
              <div style={grid(rush.length)}>{rush.map((p) => <HeadCard key={p.key} p={p} g={v.group} lang={lang} cost={cost} tag={p.when ?? ''}><details><summary style={{ cursor: 'pointer', minHeight: 32, fontWeight: 700 }}>{facts[2]}</summary>{p.rules}</details></HeadCard>)}</div>
              <div style={{ ...box, background: C.warnBg, fontSize: 16, lineHeight: 1.5 }}><b>{T('Sau 3 ngày Lumio đếm lại: ', 'After 3 days we count: ')}</b>{T('bao nhiêu người hỏi, đặt và đến. Khâu nào yếu thì sửa khâu đó. Không tăng tiền quảng cáo khi anh/chị chưa đồng ý.', 'who asked, who booked, who came. We fix the weak step. Ad money never goes up without your yes.')}</div>
              {yesNo(T('Đợt 7 ngày', 'The 7 days'), pick.rush, (x) => setPick({ ...pick, rush: x }), T('Triển khai 7 ngày', 'Run the 7 days'))}
            </section>
          )}

          {section(1, T('Loại 1: kéo khách mới', 'Type 1: new clients'), T(`Chạy 14 ngày, dành cho người chưa từng đến ${v.tradeWord}.`, '14 days, for people who have never come.'))}
          {section(2, T('Loại 2: giữ khách', 'Type 2: coming back'), T('Dành cho mọi khách vừa đến lần đầu, kể cả khách của 7 ngày đầu.', 'For everyone who just came once, the first 7 days included.'))}
          {rush.length > 0 && <div style={{ ...box, fontSize: 16, lineHeight: 1.55 }}><h3 style={{ margin: '0 0 6px', fontSize: 20 }}>{T('Vì sao chọn hai chương trình này', 'Why these two')}</h3>{v.advice}</div>}

          {cardPlay && (
            <section style={{ display: 'grid', gap: 12 }}>
              <div><h3 style={h2}>{T('Gift card: bán một, được hai khách', 'Gift cards: one sale, two clients')}</h3><p style={{ margin: '4px 0 0', fontSize: 16, color: C.mute }}>{T('Có thể bán quanh năm, đẩy mạnh vào các dịp lễ.', 'All year, and most of all before holidays.')}</p></div>
              {cardPlay.pair && <GiftPair pair={cardPlay.pair} lang={lang} phone={phone} />}
              <div style={{ ...box, ...grid(3), gap: phone ? 10 : 22, padding: phone ? 14 : 18 }}>{[0, 1, 2].map((i) => <PlayFacts key={i} p={cardPlay} labels={facts} size={phone ? 15 : 16} only={[i]} />)}</div>
              {yesNo('Gift card', pick.card, (x) => setPick({ ...pick, card: x }), T('Triển khai', 'Yes'))}
            </section>
          )}

          <section style={{ ...box, padding: phone ? 14 : 18, display: 'grid', gap: 10 }}>
            <h3 style={{ margin: 0, fontSize: 20 }}>{T('Hệ thống tự chạy kèm, quanh năm', 'The system also runs, all year')}</h3>
            {!list && ([1, 2] as const).map((t) => (
              <div key={t} style={{ display: 'grid', gridTemplateColumns: '92px minmax(0, 1fr)', gap: 12, fontSize: 15, lineHeight: 1.5, borderTop: t === 2 ? `1px solid ${C.line}` : 0, paddingTop: t === 2 ? 10 : 0 }}>
                <b style={{ color: playColor({ type: t, kind: 'main' }, v.group) }}>{t === 1 ? T('Khách mới', 'New') : T('Giữ khách', 'Return')}</b><span>{v.auto.filter((a) => a.type === t).map((a) => a.short).join(', ').replace(/^./, (x) => x.toUpperCase())}.</span>
              </div>
            ))}
            {list && autoList}
            <button type="button" aria-expanded={list} onClick={() => setList(!list)} style={{ font: 'inherit', fontSize: 15, fontWeight: 700, minHeight: 44, padding: 0, border: 0, background: 'none', color: C.ink, textAlign: 'left', textDecoration: 'underline', cursor: 'pointer' }}>{list ? T('Thu gọn', 'Hide') : T(`Xem chi tiết ${v.auto.length} việc`, `See all ${v.auto.length}`)}</button>
            <label style={{ display: 'flex', gap: 12, alignItems: 'flex-start', fontSize: 16, lineHeight: 1.5, cursor: 'pointer', minHeight: 44 }}>
              <input type="checkbox" checked={pick.auto} onChange={(e) => setPick({ ...pick, auto: e.target.checked })} style={{ width: 22, height: 22, marginTop: 1, flex: 'none' }} />
              {T('Đồng ý để hệ thống tự động nhắc khách.', 'Let the system remind clients for me.')}
            </label>
          </section>

          <section style={{ ...box, border: `2px solid ${C.ink}`, display: 'grid', gap: 10 }}>
            <h3 style={h2}>{T('Lựa chọn của anh/chị', 'Your choices')}</h3>
            <div style={{ display: 'grid', gap: 6, fontSize: 16, lineHeight: 1.45 }}>
              {rush.length > 0 && <span><Tag bg={rushColor(v.group)}>{T('Cần khách ngay', 'Now')}</Tag> <b>{pick.rush ? T('triển khai 7 ngày đầu', 'run the 7 days') : T('để sau', 'not yet')}</b></span>}
              <span><Tag bg={playColor({ type: 1, kind: 'main' }, v.group)}>{T('Khách mới', 'New')}</Tag> {chosen(pick.first)?.title}</span>
              <span><Tag bg="#1c1917">{T('Giữ khách', 'Return')}</Tag> {chosen(pick.keep)?.title}</span>
              {cardPlay && <span>{T('Gift card: ', 'Gift cards: ')}<b>{pick.card ? T('triển khai', 'yes') : T('để sau', 'not yet')}</b></span>}
              <span>{T('Tự động nhắc khách: ', 'Automatic reminders: ')}<b>{pick.auto ? T('có', 'yes') : T('không', 'no')}</b></span>
            </div>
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
          </section>
        </>
      )}
    </div>
  );
}
