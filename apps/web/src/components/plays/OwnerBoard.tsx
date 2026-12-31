'use client';

/**
 * rt722, rt732 — THE SHOP'S PROGRAM ON THE OWNER'S LINK, in the words of its own trade or trades: one page, four cards,
 * laid out as the picture the CEO approved. Nothing is ticked for them (rt731,
 * CEO: "không mặc định … chỉ mở khi họ xác nhận"): the owner ticks what they
 * want and says yes once; the team then switches each one on by hand. A tap on
 * a line shows what it costs the salon and when it applies.
 */
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import type { OwnerPlaysProps, PlaysAnswer } from './OwnerPlays';
import { AccountPeek, BoardCards, RoadSteps, ShopStrip, lineWords } from './board-ui';
import { LineEditor, OfferBox } from './LineEditor';
import { bodyTrade, type OwnerPlay, type PlayFace } from './play-ui';
import { startPicks } from '../../lib/program-board-picks';

const C = { ink: '#1c1917', mute: '#6b645d', go: '#1f6b45', warnBg: '#fdeadd' };
const box: CSSProperties = { background: '#fff', borderRadius: 14, padding: 16, minWidth: 0, fontSize: 15, lineHeight: 1.5 };
const btn = (solid: string | null): CSSProperties => ({ font: 'inherit', fontSize: 15, fontWeight: 600, minHeight: 46, borderRadius: 10, padding: '0 22px', cursor: 'pointer', border: `1px solid ${solid ?? '#cfcac2'}`, background: solid ?? '#fff', color: solid ? '#fff' : C.ink });

/** A light tick of our own: the browser's grows heavy when it is made big enough to press. */
const tickBox = (on: boolean): CSSProperties => ({ appearance: 'none', WebkitAppearance: 'none', width: 18, height: 18, margin: 0, borderRadius: 5, border: `1.5px solid ${on ? C.go : '#b8b1a8'}`, cursor: 'pointer', background: on ? `${C.go} url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='white' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M3.8 8.4l2.8 2.8 5.6-6'/%3E%3C/svg%3E") center/contain no-repeat` : '#fff' });

type Stand = 'run' | 'prep' | 'talk' | 'rest' | 'free';
/** What runs, what is being set up, what is being talked over: the whole program at a glance, and the way to each part. */
function StandBar({ rows, vi, phone, only, onOnly }: { rows: Stand[]; vi: boolean; phone: boolean; only: Stand | null; onOnly: (s: Stand | null) => void }) {
  const all: [Stand, string, string, string][] = [['run', 'Đang chạy', 'Running', C.go], ['prep', 'Đang chuẩn bị', 'Being set up', C.ink], ['talk', 'Chờ thống nhất', 'To agree on', '#8a3a18'], ['rest', 'Đã dừng', 'Stopped', C.mute], ['free', 'Chưa chọn', 'Not chosen', C.mute]];
  const cells = all.map(([k, a, b, c]) => ({ k, name: vi ? a : b, c, n: rows.filter((x) => x === k).length })).filter((x) => x.n > 0 || x.k === 'run');
  return (
    <div role="group" aria-label={vi ? 'Tình trạng chương trình' : 'Where things stand'} style={{ display: 'grid', gridTemplateColumns: phone ? 'repeat(2, minmax(0, 1fr))' : `repeat(${cells.length}, minmax(0, 1fr))`, gap: phone ? 8 : 12 }}>
      {cells.map((x) => <button key={x.k} type="button" aria-pressed={only === x.k} disabled={!x.n} onClick={() => onOnly(only === x.k ? null : x.k)} style={{ font: 'inherit', textAlign: 'left', cursor: x.n ? 'pointer' : 'default', background: '#fff', color: C.ink, border: `1px solid ${only === x.k ? C.ink : '#ebe8e1'}`, borderRadius: 14, padding: '10px 14px', minHeight: 64, display: 'grid', gap: 0, alignContent: 'center' }}><span style={{ fontSize: 14, color: C.mute }}>{x.name}</span><b style={{ fontSize: 22, fontWeight: 600, lineHeight: 1.25, color: x.c }}>{x.n}</b></button>)}
    </div>
  );
}

export function OwnerBoard({ view: v, vi, phone, preview = false, withName, onAnswer, onEdit }: OwnerPlaysProps) {
  const T = (a: string, b: string) => (vi ? a : b);
  const d = v.decision; const settled = !!d?.picks && !v.changed;
  const fixed = (p: PlayFace) => p.board?.how === 'ready'; const office = v.group === 'SERVICE' || v.group === 'REALTY'; const many = (v.trades?.length ?? 0) > 1; const gifts = v.plays.some((p) => ['off', 'art', 'pts', 'hstart'].includes(p.key));
  const start = useMemo(() => startPicks(v.plays, d?.picks), [v]); // eslint-disable-line react-hooks/exhaustive-deps
  const [pick, setPick] = useState(start);
  const [edit, setEdit] = useState(false); const [ask, setAsk] = useState(false); const [note, setNote] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  useEffect(() => { setPick(start); setEdit(false); setAsk(false); setNote(''); }, [start]);
  const done = settled && !edit;
  // rt753: how each line stands, and one press to see only those
  const [only, setOnly] = useState<Stand | null>(null); useEffect(() => { setOnly(null); }, [done]);
  const stand = (p: OwnerPlay): Stand => (p.edit?.state === 'new' || p.edit?.state === 'offer' ? 'talk' : p.state === 'pick' ? 'free' : p.state === 'running' || fixed(p) ? 'run' : p.state === 'ended' ? 'rest' : 'prep');
  const mine = done ? v.plays.filter((p) => d!.picks!.includes(p.key) || stand(p) === 'talk') : v.plays;
  const shown = done && only ? v.plays.filter((p) => stand(p) === only) : mine; const offers = v.plays.filter((p) => p.edit?.state === 'offer');
  const picked = v.plays.filter((p) => pick.includes(p.key) || fixed(p));

  function send(a: PlaysAnswer) {
    if (preview || !withName || !onAnswer) return;
    withName(async (name) => {
      setBusy(true); setErr('');
      try { await onAnswer(a, name); window.scrollTo({ top: 0, behavior: 'smooth' }); }
      catch (e) { setErr(e instanceof Error ? e.message : T('Chưa gửi được. Anh/chị vui lòng thử lại giúp em.', 'Could not send. Please try again.')); }
      finally { setBusy(false); }
    });
  }
  const talkWord = (p: OwnerPlay) => { const s = p.edit?.state; return s === 'new' || s === 'offer' ? <span style={{ fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap', color: '#8a3a18' }}>{s === 'new' ? T('Chờ Lumio', 'With Lumio') : T('Chờ anh/chị', 'Your answer')}</span> : null; };
  const state = (p: PlayFace) => {
    const s = (p as OwnerPlay).state;
    const talk = talkWord(p as OwnerPlay); if (talk) return talk;
    const word = fixed(p) ? T('Có sẵn', 'Ready') : (p as OwnerPlay).state === 'pick' ? T('Chưa chọn', 'Not chosen') : p.board?.span ? '' : s === 'running' ? T('Đang chạy', 'Running') : s === 'ended' ? T('Đã dừng', 'Stopped') : T('Đang chuẩn bị', 'Being set up');
    return word ? <span style={{ fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap', color: s === 'running' || fixed(p) ? C.go : C.mute }}>{word}</span> : null;
  };
  const tick = (p: PlayFace) => (fixed(p)
    ? <span role="img" aria-label={T('Có sẵn', 'Ready')} style={{ width: 18, flex: 'none', color: C.go, fontSize: 15, textAlign: 'center' }}>✓</span>
    : <label style={{ flex: 'none', display: 'grid', placeItems: 'center', minWidth: 44, minHeight: 48, margin: '0 -13px', cursor: 'pointer' }}><input type="checkbox" aria-label={lineWords(p, vi).title} checked={pick.includes(p.key)} onChange={(e) => setPick(e.target.checked ? [...pick, p.key] : pick.filter((k) => k !== p.key))} style={tickBox(pick.includes(p.key))} /></label>);
  const more = (p: PlayFace) => { const w = lineWords(p, vi); const why = v.road?.why[p.key]; const who = p.board?.who; return <>{who && <div><b style={{ display: 'block', fontWeight: 600 }}>{T('Dành cho', 'Who it is for')}</b>{vi ? who.vi : who.en}.</div>}{p.board?.house && p.big && <div><b style={{ display: 'block', fontWeight: 600 }}>{T('Khách sẽ đọc', 'What clients read')}</b>“{p.head}. {p.big}”</div>}{why && <div><b style={{ display: 'block', fontWeight: 600 }}>{T(`Số liệu của ${v.tradeWord}`, 'Your numbers')}</b>{vi ? why.vi : why.en}.</div>}<div><b style={{ display: 'block', fontWeight: 600 }}>{T(`Chi phí cho ${v.tradeWord}`, 'What it costs you')}</b>{w.worst}</div><div><b style={{ display: 'block', fontWeight: 600 }}>{T('Điều kiện áp dụng', 'Conditions')}</b>{w.rules}</div>{(p as OwnerPlay).did && <div style={{ fontWeight: 600, color: C.go }}>{(p as OwnerPlay).did![vi ? 'vi' : 'en']}.</div>}<LineEditor p={p as OwnerPlay} vi={vi} vnd={v.market === 'VN'} word={v.tradeWord} preview={preview} onEdit={onEdit} withName={withName} /></>; };
  const count = v.plays.filter((p) => pick.includes(p.key) && !fixed(p)).length; const some = v.plays.some((p) => !fixed(p) && !p.board?.span && pick.includes(p.key));

  return (
    <div style={{ display: 'grid', gap: phone ? 12 : 16, color: C.ink, minWidth: 0, maxWidth: 1060, width: '100%', margin: '0 auto', textWrap: 'pretty' } as CSSProperties}>
      <header>
        <h2 style={{ margin: 0, fontSize: phone ? 22 : 26, lineHeight: 1.3, fontWeight: 600 }}>{done ? T('Chương trình đã chốt', 'Your program is agreed') : T(`Chương trình kéo khách cho ${v.shopKind.vi}`, `Bringing clients to your ${v.shopKind.en}`)}</h2>
        <p style={{ margin: '4px 0 0', fontSize: 15, lineHeight: 1.5, color: C.mute }}>{done && d ? T(`${d.by} đã chốt ngày ${new Date(d.at).toLocaleDateString('vi-VN')}. Lumio bật từng phần và báo số liệu thực tế hằng tháng.`, `Agreed by ${d.by}, ${new Date(d.at).toLocaleDateString('en-US')}. We switch it on part by part and report the real numbers every month.`) : T(`${office ? 'Người ở gần biết đến mình, liên hệ lần đầu, rồi giữ liên lạc.' : 'Khách ở gần thấy mình, đến lần đầu, rồi quay lại.'}${many ? ` Gồm ${v.trades!.map((t) => t.name.vi.toLowerCase()).join(', ')}.` : ''} Bấm vào từng dòng để xem chi phí, rồi chọn phần anh/chị muốn chạy.`, `${office ? 'People nearby hear of you, get in touch, and stay in touch.' : 'People nearby find you, come once, then come back.'}${many ? ` For ${v.trades!.map((t) => t.name.en.toLowerCase()).join(', ')}.` : ''} Tap a line to see what it costs, then tick what you want to run.`)}</p>
        {v.estimate?.usual && <p style={{ margin: '6px 0 0', fontSize: 14, lineHeight: 1.5, color: C.mute }}>{T(`Các con số đang tính theo giá ví dụ ${v.estimate.usual}. Lumio sẽ nhập giá thật của ${v.tradeWord} rồi mời anh/chị xem lại trước khi bắt đầu.`, `The numbers use an example price, ${v.estimate.usual}. We will put in your real prices and ask you to look again before anything starts.`)}</p>}
      </header>
      {v.ask && !preview && <div role="status" style={{ ...box, background: C.warnBg }}>{T('Lumio đã nhận được góp ý của anh/chị: ', 'We got your note: ')}“{v.ask.note}”</div>}
      {v.changed && <div role="status" style={{ ...box, background: C.warnBg, fontWeight: 600 }}>{T('Lumio vừa cập nhật chương trình. Anh/chị vui lòng xem lại và chốt giúp em.', 'We changed the program. Please look again and confirm.')}</div>}

      {offers.length > 0 && !preview && <section aria-label={T('Cần anh/chị trả lời', 'Waiting for your answer')} style={{ ...box, display: 'grid', gap: 12, border: '1px solid #f3dfd0' }}>
        <h3 style={{ margin: 0, fontSize: phone ? 16 : 18, lineHeight: 1.35, fontWeight: 600 }}>{T(`Cần anh/chị trả lời (${offers.length})`, `Waiting for your answer (${offers.length})`)}</h3>
        {err && <div role="alert" style={{ color: '#b91c1c' }}>{err}</div>}
        {offers.map((p) => <div key={p.key} style={{ display: 'grid', gap: 6, fontSize: 14, lineHeight: 1.55 }}><span style={{ color: C.mute }}>{T('Hiện tại: ', 'Now: ')}{lineWords(p, vi).title}. {lineWords(p, vi).sub}</span><OfferBox p={p} vi={vi} word={v.tradeWord} off={busy || !onEdit || !withName} onYes={() => withName?.((name) => { void (async () => { setBusy(true); setErr(''); try { await onEdit!({ action: 'accept', key: p.key, seen: p.edit?.seen ?? null }, name); } catch (e) { setErr(e instanceof Error ? e.message : T('Chưa gửi được. Anh/chị vui lòng thử lại giúp em.', 'Could not send. Please try again.')); } finally { setBusy(false); } })(); })} /></div>)}
      </section>}
      {done && <StandBar rows={v.plays.map(stand)} vi={vi} phone={phone} only={only} onOnly={setOnly} />}
      {v.road && !(done && only) && <ShopStrip road={v.road} vi={vi} phone={phone} word={v.tradeWord} />}
      <BoardCards plays={shown} group={v.group} trades={v.trades} vi={vi} phone={phone} account={v.peek && !(done && only) ? <AccountPeek peek={v.peek} lang={v.market === 'VN' ? 'vi' : 'en'} vi={vi} phone={phone} url={v.accountUrl} /> : undefined} start={done ? undefined : tick} end={done ? state : (p) => talkWord(p as OwnerPlay)} more={more} />

      {!done && v.road && <RoadSteps road={v.road} plays={some ? picked : v.plays} vi={vi} phone={phone} word={v.tradeWord} />}
      {gifts && <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: C.mute }}><b style={{ color: C.ink, fontWeight: 600 }}>{T('Luật chung: ', 'House rules: ')}</b>{T('mỗi lần đến, khách dùng một ưu đãi: một mức giảm hoặc một món quà.', 'one offer per visit: a discount or a gift.')}</p>}

      {done ? (!preview && <div><button type="button" onClick={() => setEdit(true)} style={btn(null)}>{T('Đổi lựa chọn', 'Change my choice')}</button></div>) : (
        <div style={{ display: 'grid', gap: 10 }}>
          {err && <div role="alert" style={{ color: '#b91c1c', fontSize: 16 }}>{err}</div>}
          {!ask ? (
            <>
              <div style={{ display: 'flex', flexDirection: phone ? 'column' : 'row', gap: 10 }}>
              <button type="button" disabled={busy || preview || !some} onClick={() => send({ choice: 'yes', picks: v.plays.filter((p) => fixed(p) || pick.includes(p.key)).map((p) => p.key) })} style={{ ...btn(C.go), minHeight: 50, fontSize: 16, minWidth: phone ? 0 : 260, opacity: busy || preview || !some ? 0.6 : 1 }}>{busy ? T('Đang gửi…', 'Sending…') : !some ? T('Chọn phần muốn chạy', 'Tick what you want to run') : T(`Chốt triển khai ${count} phần đã chọn`, `Yes, go ahead with these ${count}`)}</button>
              <button type="button" disabled={busy || preview} onClick={() => setAsk(true)} style={{ ...btn(null), opacity: preview ? 0.6 : 1 }}>{T('Góp ý chung', 'A general note')}</button>
              </div>
              <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: C.mute }}>{preview ? T('Đây là bản xem trước. Khách sẽ bấm trên link của họ.', 'Preview only. The client presses this on their own link.') : T('Muốn đổi mức ưu đãi hoặc quà tặng, bấm vào từng dòng rồi chọn “Chỉnh nội dung”. Chương trình chỉ bắt đầu sau khi hai bên thống nhất. Kết quả ở mỗi nơi có thể khác nhau, Lumio báo số liệu thực tế hằng tháng.', 'To change an amount or a gift, open the line and press “Change this”. Nothing starts before we both agree. Results differ; we report the real numbers every month.')}</p>
            </>
          ) : (
            <>
              <label style={{ display: 'grid', gap: 6, fontSize: 16, fontWeight: 700 }}>{T('Anh/chị muốn điều chỉnh điều gì?', 'What should we change?')}
                <textarea value={note} rows={3} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder={T('Ví dụ: lần thứ mười giảm 20% thôi', 'e.g. make visit 10 only 20% off')} style={{ font: 'inherit', fontSize: 16, fontWeight: 400, padding: 12, borderRadius: 12, border: '1.5px solid #a8a29e', width: '100%', boxSizing: 'border-box', color: C.ink, background: '#fff', resize: 'vertical' }} />
              </label>
              <button type="button" disabled={busy || note.trim().length < 2} onClick={() => send({ choice: 'ask', note: note.trim() })} style={{ ...btn(C.ink), opacity: busy || note.trim().length < 2 ? 0.5 : 1 }}>{busy ? T('Đang gửi…', 'Sending…') : T('Gửi cho Lumio', 'Send to Lumio')}</button>
              <button type="button" onClick={() => setAsk(false)} style={btn(null)}>{T('Quay lại', 'Back')}</button>
            </>
          )}
          {v.estimate && !v.estimate.usual && v.estimate.pct !== null && <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: C.mute }}>{T(`Giá lấy từ menu của tiệm, phần chia cho ${bodyTrade(v.trades?.[0]?.key) ? 'kỹ thuật viên' : 'thợ'} ${v.estimate.real ? 'theo cài đặt của tiệm' : 'tính ví dụ'} ${v.estimate.pct ?? 60}%. Lumio xác nhận lại với anh/chị trước khi bắt đầu.`, `Prices come from your menu; the staff share is ${v.estimate.real ? 'from your settings' : 'an example'}, ${v.estimate.pct ?? 60}%. We confirm both with you before anything starts.`)}</p>}
        </div>
      )}
    </div>
  );
}
