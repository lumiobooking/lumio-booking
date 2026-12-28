'use client';

/**
 * rt722 — THE NAIL SALON'S PROGRAM ON THE OWNER'S LINK: one page, four cards,
 * laid out as the picture the CEO approved. Everything is ticked; the owner
 * unticks what they do not want yet and says yes once. A tap on a line shows
 * what it costs the salon and when it applies.
 */
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import type { OwnerPlaysProps, PlaysAnswer } from './OwnerPlays';
import { BoardCards, RoadSteps, ShopStrip, lineWords } from './board-ui';
import type { OwnerPlay, PlayFace } from './play-ui';

const C = { ink: '#1c1917', mute: '#57534e', go: '#1f6b45', warnBg: '#fdeadd' };
const box: CSSProperties = { background: '#fff', borderRadius: 14, padding: 16, minWidth: 0, fontSize: 16, lineHeight: 1.5 };
const btn = (solid: string | null): CSSProperties => ({ font: 'inherit', fontSize: 16, fontWeight: 700, minHeight: 48, borderRadius: 12, padding: '0 18px', cursor: 'pointer', border: `1.5px solid ${solid ?? '#a8a29e'}`, background: solid ?? '#fff', color: solid ? '#fff' : C.ink });

export function OwnerBoard({ view: v, vi, phone, preview = false, withName, onAnswer }: OwnerPlaysProps) {
  const T = (a: string, b: string) => (vi ? a : b);
  const d = v.decision; const settled = !!d?.picks && !v.changed;
  const fixed = (p: PlayFace) => p.board?.how === 'ready';
  const start = useMemo(() => v.plays.filter((p) => !d?.picks || d.picks.includes(p.key)).map((p) => p.key), [v]); // eslint-disable-line react-hooks/exhaustive-deps
  const [pick, setPick] = useState(start);
  const [edit, setEdit] = useState(false); const [ask, setAsk] = useState(false); const [note, setNote] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  useEffect(() => { setPick(start); setEdit(false); setAsk(false); setNote(''); }, [start]);
  const done = settled && !edit;
  const shown = done ? v.plays.filter((p) => d!.picks!.includes(p.key)) : v.plays;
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
  const state = (p: PlayFace) => {
    const s = (p as OwnerPlay).state;
    const word = fixed(p) ? T('Có sẵn', 'Ready') : p.board?.span ? '' : s === 'running' ? T('Đang chạy', 'Running') : s === 'ended' ? T('Đã dừng', 'Stopped') : T('Đang chuẩn bị', 'Being set up');
    return word ? <span style={{ fontSize: 14, fontWeight: 700, whiteSpace: 'nowrap', color: s === 'running' || fixed(p) ? C.go : C.mute }}>{word}</span> : null;
  };
  const tick = (p: PlayFace) => (fixed(p)
    ? <span role="img" aria-label={T('Có sẵn', 'Ready')} style={{ width: 24, flex: 'none', color: C.go, fontSize: 20, fontWeight: 700, textAlign: 'center' }}>✓</span>
    : <label style={{ flex: 'none', display: 'grid', placeItems: 'center', minHeight: 48, cursor: 'pointer' }}><input type="checkbox" aria-label={lineWords(p, vi).title} checked={pick.includes(p.key)} onChange={(e) => setPick(e.target.checked ? [...pick, p.key] : pick.filter((k) => k !== p.key))} style={{ width: 24, height: 24, margin: 0, accentColor: C.go }} /></label>);
  const more = (p: PlayFace) => { const w = lineWords(p, vi); const why = v.road?.why[p.key]; return <>{why && <div><b style={{ display: 'block' }}>{T('Số liệu của tiệm', 'Your numbers')}</b>{vi ? why.vi : why.en}.</div>}<div><b style={{ display: 'block' }}>{T('Chi phí cho tiệm', 'What it costs you')}</b>{w.worst}</div><div><b style={{ display: 'block' }}>{T('Điều kiện áp dụng', 'Conditions')}</b>{w.rules}</div></>; };
  const count = v.plays.filter((p) => pick.includes(p.key) || fixed(p)).length; const some = v.plays.some((p) => !fixed(p) && !p.board?.span && pick.includes(p.key));

  return (
    <div style={{ display: 'grid', gap: phone ? 14 : 18, color: C.ink, minWidth: 0, maxWidth: 1060, width: '100%', margin: '0 auto', textWrap: 'pretty' } as CSSProperties}>
      <header>
        <h2 style={{ margin: 0, fontSize: phone ? 26 : 32, lineHeight: 1.2, fontWeight: 700 }}>{done ? T('Chương trình đã chốt', 'Your program is agreed') : T('Chương trình kéo khách cho tiệm nail', 'Bringing clients to your nail salon')}</h2>
        <p style={{ margin: '6px 0 0', fontSize: 16, lineHeight: 1.5, color: C.mute }}>{done && d ? T(`${d.by} đã chốt ngày ${new Date(d.at).toLocaleDateString('vi-VN')}. Lumio bật từng phần và báo số liệu thực tế hằng tháng.`, `Agreed by ${d.by}, ${new Date(d.at).toLocaleDateString('en-US')}. We switch it on part by part and report the real numbers every month.`) : T('Khách gần tiệm thấy mình, đến lần đầu, rồi quay lại. Bấm vào từng dòng để xem chi phí.', 'People nearby find you, come once, then come back. Tap a line to see what it costs.')}</p>
      </header>
      {v.ask && !preview && <div role="status" style={{ ...box, background: C.warnBg }}>{T('Lumio đã nhận được góp ý của anh/chị: ', 'We got your note: ')}“{v.ask.note}”</div>}
      {v.changed && <div role="status" style={{ ...box, background: C.warnBg, fontWeight: 600 }}>{T('Lumio vừa cập nhật chương trình. Anh/chị vui lòng xem lại và chốt giúp em.', 'We changed the program. Please look again and confirm.')}</div>}

      {v.road && <ShopStrip road={v.road} vi={vi} phone={phone} />}
      <BoardCards plays={shown} vi={vi} phone={phone} start={done ? undefined : tick} end={done ? state : undefined} more={more} dim={(p) => !done && !fixed(p) && !pick.includes(p.key)} />

      {!done && v.road && <RoadSteps road={v.road} plays={picked} vi={vi} phone={phone} />}
      <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5, color: C.mute }}><b style={{ color: C.ink }}>{T('Luật chung: ', 'House rules: ')}</b>{T('mỗi lần chỉ áp dụng một mức giảm, hệ thống lấy mức cao nhất. Mỗi lần chỉ tặng một món quà.', 'one discount per visit, the highest one. One gift per visit.')}</p>

      {done ? (!preview && <div><button type="button" onClick={() => setEdit(true)} style={btn(null)}>{T('Đổi lựa chọn', 'Change my choice')}</button></div>) : (
        <div style={{ display: 'grid', gap: 10 }}>
          {err && <div role="alert" style={{ color: '#b91c1c', fontSize: 16 }}>{err}</div>}
          {!ask ? (
            <>
              <button type="button" disabled={busy || preview || !some} onClick={() => send({ choice: 'yes', picks: v.plays.filter((p) => fixed(p) || pick.includes(p.key)).map((p) => p.key) })} style={{ ...btn(C.go), minHeight: 56, fontSize: 18, opacity: busy || preview || !some ? 0.6 : 1 }}>{busy ? T('Đang gửi…', 'Sending…') : count === v.plays.length ? T('Chốt triển khai', 'Yes, go ahead') : T(`Chốt triển khai ${count} phần đã chọn`, `Yes, go ahead with these ${count}`)}</button>
              <button type="button" disabled={busy || preview} onClick={() => setAsk(true)} style={{ ...btn(null), opacity: preview ? 0.6 : 1 }}>{T('Tôi muốn điều chỉnh', 'I want to change something')}</button>
              <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: C.mute }}>{preview ? T('Đây là bản xem trước. Khách sẽ bấm trên link của họ.', 'Preview only. The client presses this on their own link.') : T('Chương trình chỉ bắt đầu sau khi anh/chị chốt, và vẫn có thể thay đổi về sau. Kết quả ở mỗi nơi có thể khác nhau, Lumio báo số liệu thực tế hằng tháng.', 'Nothing starts before you say yes, and you can change it later. Results differ; we report the real numbers every month.')}</p>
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
          {v.estimate && <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: C.mute }}>{T(`Giá lấy từ menu của tiệm, phần chia cho thợ ${v.estimate.real ? 'theo cài đặt của tiệm' : 'tính ví dụ'} ${v.estimate.pct ?? 60}%. Lumio xác nhận lại với anh/chị trước khi bắt đầu.`, `Prices come from your menu; the technician share is ${v.estimate.real ? 'from your settings' : 'an example'}, ${v.estimate.pct ?? 60}%. We confirm both with you before anything starts.`)}</p>}
        </div>
      )}
    </div>
  );
}
