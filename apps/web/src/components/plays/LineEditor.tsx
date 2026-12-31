'use client';

/**
 * rt753 — THE OWNER MANAGES ONE LINE, right where they read it: change its numbers, see what it then costs, write a
 * wish in their own words, send it. Lumio answers on the same line. Nothing here switches anything on or off: both
 * sides agree first, then a Lumio team member applies it.
 */
import { useState, type CSSProperties } from 'react';
import type { EditBody, EditPreview, FieldKey, LineField, LineSet, LineWords, OwnerPlay, Two } from './play-ui';

const C = { ink: '#1c1917', mute: '#6b645d', go: '#1f6b45', goBg: '#eaf4ee', warnBg: '#fdeadd', line: '#cfcac2' };
const input: CSSProperties = { font: 'inherit', fontSize: 16, minHeight: 44, borderRadius: 10, border: `1px solid ${C.line}`, padding: '8px 12px', background: '#fff', color: C.ink, boxSizing: 'border-box', width: '100%', minWidth: 0 };
export const lineBtn = (solid = false, off = false): CSSProperties => ({ font: 'inherit', fontSize: 15, fontWeight: 600, minHeight: 44, borderRadius: 10, padding: '0 16px', cursor: off ? 'default' : 'pointer', border: `1px solid ${solid ? C.go : C.line}`, background: solid ? C.go : '#fff', color: solid ? '#fff' : C.ink, opacity: off ? 0.55 : 1 });
const box = (bg: string): CSSProperties => ({ background: bg, borderRadius: 10, padding: '10px 12px', display: 'grid', gap: 6 });

const LABEL: Record<FieldKey, Two> = {
  quiet: { vi: 'Mức giảm (%)', en: 'Discount (%)' }, days: { vi: 'Áp dụng vào', en: 'On these days' }, two: { vi: 'Mỗi người giảm (%)', en: 'Off for each (%)' }, visit: { vi: 'Lần 2 và lần 5 giảm (%)', en: 'Visits 2 and 5 (%)' }, tenth: { vi: 'Lần 10 giảm (%)', en: 'Visit 10 (%)' },
  back: { vi: 'Số tiền tặng', en: 'Amount' }, away: { vi: 'Sau bao nhiêu ngày vắng', en: 'After how many days away' }, card: { vi: 'Tặng thêm trên thẻ (%)', en: 'Added to the card (%)' }, hood: { vi: 'Quà đăng ký', en: 'Welcome amount' }, pre: { vi: 'Thưởng đặt sẵn', en: 'Reward' },
  fix: { vi: 'Miễn phí trong (ngày)', en: 'Free within (days)' }, refill: { vi: 'Nhắc sau (ngày)', en: 'Remind after (days)' }, gain: { vi: 'Mỗi lần trừ', en: 'Off each visit' }, trio: { vi: 'Mỗi người bớt', en: 'Off for each' }, soon: { vi: 'Số tiền bớt', en: 'Amount off' }, duo: { vi: 'Số tiền bớt', en: 'Amount off' },
  tries: { vi: 'Khách thử mỗi ngày', en: 'Free tries a day' }, redo: { vi: 'Sửa miễn phí trong (ngày)', en: 'Put right within (days)' },
};
const WEEK = [1, 2, 3, 4, 5, 6, 0]; const DAY_VI = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7']; const DAY_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const dots = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const shown = (n: number, vnd: boolean) => (vnd ? `${dots(n)}đ` : `$${n % 100 ? (n / 100).toFixed(2) : n / 100}`);

/** One number, or the days of the week. Shared with the team's answer. */
export function LineFields({ fields, set, vnd, vi, onSet, style = input, chip }: { fields: LineField[]; set: LineSet; vnd: boolean; vi: boolean; onSet: (s: LineSet) => void; style?: CSSProperties; chip?: (on: boolean) => CSSProperties }) {
  const k = vi ? 'vi' : 'en';
  const pill = chip ?? ((on: boolean): CSSProperties => ({ ...lineBtn(false), minWidth: 48, padding: '0 10px', borderColor: on ? C.go : C.line, background: on ? C.goBg : '#fff', color: on ? C.go : C.ink }));
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(170px, 100%), 1fr))', gap: 12, alignItems: 'end' }}>
      {fields.map((f) => {
        const now = set[f.key] ?? f.value;
        if (f.unit === 'week') {
          const on = now as number[];
          return <div key={f.key} role="group" aria-label={LABEL[f.key][k]} style={{ gridColumn: '1 / -1', display: 'grid', gap: 6 }}><span style={{ fontSize: 14, fontWeight: 600 }}>{LABEL[f.key][k]}</span><div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{WEEK.map((d) => <button key={d} type="button" aria-pressed={on.includes(d)} onClick={() => { const next = on.includes(d) ? on.filter((x) => x !== d) : [...on, d]; if (next.length && next.length < 7) onSet({ ...set, [f.key]: next }); }} style={pill(on.includes(d))}>{(vi ? DAY_VI : DAY_EN)[d]}</button>)}</div></div>;
        }
        const money = f.unit === 'money'; const n = Number(now) || 0; const text = !n ? '' : money ? (vnd ? dots(n) : String(Math.round(n / 100))) : String(n); const range = money ? `${shown(f.min, vnd)} – ${shown(f.max, vnd)}` : `${f.min} – ${f.max}`; const out = n < f.min || n > f.max;
        return (
          <label key={f.key} style={{ display: 'grid', gap: 6, fontSize: 14, fontWeight: 600, minWidth: 0 }}>{LABEL[f.key][k]}{money ? ` (${vnd ? 'đ' : '$'})` : ''}
            <input style={{ ...style, ...(out ? { borderColor: '#b91c1c' } : {}) }} inputMode="numeric" value={text} aria-invalid={out} onChange={(e) => { const x = Number(e.target.value.replace(/\D/g, '')) || 0; onSet({ ...set, [f.key]: money && !vnd ? x * 100 : x }); }} />
            {out && <span style={{ fontSize: 13, fontWeight: 400, color: '#b91c1c' }}>{vi ? 'Trong khoảng' : 'Between'} {range}</span>}
          </label>
        );
      })}
    </div>
  );
}
export const fieldsOk = (fields: LineField[], set: LineSet): boolean => fields.every((f) => f.unit === 'week' || set[f.key] === undefined || (Number(set[f.key]) >= f.min && Number(set[f.key]) <= f.max));
export const changedFrom = (fields: LineField[], set: LineSet): boolean => fields.some((f) => set[f.key] !== undefined && JSON.stringify(set[f.key]) !== JSON.stringify(f.value));

/** How a line would read, and what it costs the shop then. */
export function WordsBox({ w, vi, cost }: { w: LineWords; vi: boolean; cost: string }) {
  const k = vi ? 'vi' : 'en';
  return <div style={{ display: 'grid', gap: 2 }}><b style={{ fontWeight: 600, fontSize: 15 }}>{w.title[k]}</b><span>{w.sub[k]}</span><span><b style={{ fontWeight: 600 }}>{cost}: </b>{w.worst[k]}</span></div>;
}

export function LineEditor({ p, vi, vnd, word, preview, onEdit, withName }: {
  p: OwnerPlay; vi: boolean; vnd: boolean; word: string; preview: boolean;
  onEdit?: (b: EditBody, name?: string) => Promise<EditPreview | null>; withName?: (run: (name: string) => void) => void;
}) {
  const T = (a: string, b: string) => (vi ? a : b); const fields = p.fields ?? []; const e = p.edit ?? null; const cost = T(`Chi phí cho ${word}`, 'What it costs you');
  const [open, setOpen] = useState(false); const [set, setSet] = useState<LineSet>({}); const [want, setWant] = useState(''); const [look, setLook] = useState<{ for: string; v: EditPreview } | null>(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [sure, setSure] = useState(false);
  if (p.board?.how === 'ready') return null;
  const live = !preview && !!onEdit && !!withName; const mark = JSON.stringify(set); const diff = changedFrom(fields, set); const ok = fieldsOk(fields, set); const seen = look?.for === mark ? look.v : null;
  const fail = (x: unknown) => setErr(x instanceof Error ? x.message : T('Chưa gửi được. Anh/chị vui lòng thử lại giúp em.', 'Could not send. Please try again.'));
  const check = async () => { if (!onEdit) return; setBusy(true); setErr(''); try { const v = await onEdit({ action: 'preview', key: p.key, set }); if (v) setLook({ for: mark, v }); } catch (x) { fail(x); } finally { setBusy(false); } };
  const send = (b: Omit<EditBody, 'key'>) => { if (!live) return; withName!((name) => { void (async () => { setBusy(true); setErr(''); try { await onEdit!({ ...b, key: p.key }, name); setOpen(false); setSet({}); setWant(''); setLook(null); setSure(false); } catch (x) { fail(x); } finally { setBusy(false); } })(); }); };
  const day = (x: string) => new Date(x).toLocaleDateString(vi ? 'vi-VN' : 'en-US');
  const off = busy || !live;

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      {e?.state === 'new' && <div role="status" style={box(C.warnBg)}>
        <b style={{ fontWeight: 600 }}>{e.kind === 'stop' ? T('Đã gửi yêu cầu tạm dừng', 'You asked to pause this') : e.kind === 'start' ? T('Đã gửi yêu cầu chạy lại', 'You asked to run this again') : T('Yêu cầu thay đổi đã gửi, đang chờ Lumio thống nhất', 'Your change was sent. Waiting for Lumio')}</b>
        {e.ask && <WordsBox w={e.ask} vi={vi} cost={cost} />}{e.want && <span>“{e.want}”</span>}
        <span style={{ color: C.mute }}>{T(`${e.by} gửi ngày ${day(e.at)}. Chương trình vẫn giữ mức cũ cho đến khi hai bên thống nhất.`, `Sent by ${e.by}, ${day(e.at)}. It stays as it is until we both agree.`)}</span>
        <div><button type="button" disabled={off} style={lineBtn(false, off)} onClick={() => send({ action: 'cancel' })}>{T('Rút lại yêu cầu', 'Withdraw')}</button></div>
      </div>}
      {e?.state === 'offer' && <OfferBox p={p} vi={vi} word={word} off={off} onYes={() => send({ action: 'accept', seen: e.seen ?? null })} onOther={() => setOpen(true)} />}
      {e?.state === 'done' && <div role="status" style={box(C.goBg)}><b style={{ fontWeight: 600 }}>{e.kind === 'stop' ? T('Đã tạm dừng theo yêu cầu', 'Paused as you asked') : e.kind === 'start' ? T('Đã chạy lại theo yêu cầu', 'Running again as you asked') : p.due ? T('Hai bên đã thống nhất. Lumio đang chuyển sang mức mới.', 'Agreed. We are switching it to the new level.') : T('Hai bên đã thống nhất nội dung này', 'We agreed on this')}</b>{e.reply && <span>Lumio: “{e.reply}”</span>}</div>}
      {e?.state === 'kept' && <div role="status" style={box('#f4f2ee')}><b style={{ fontWeight: 600 }}>{T('Lumio đề nghị giữ như hiện tại', 'We suggest keeping this as it is')}</b><span>Lumio: “{e.reply}”</span></div>}

      {!open ? (e?.state !== 'new' && e?.state !== 'offer' && (
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button type="button" style={lineBtn()} onClick={() => setOpen(true)}>{T('Chỉnh nội dung', 'Change this')}</button>
          {p.state === 'running' && !p.board?.span && (sure
            ? <><button type="button" disabled={off} style={lineBtn(false, off)} onClick={() => send({ action: 'send', kind: 'stop' })}>{T('Gửi yêu cầu tạm dừng', 'Ask to pause')}</button><button type="button" style={lineBtn()} onClick={() => setSure(false)}>{T('Hủy', 'Cancel')}</button></>
            : <button type="button" style={lineBtn()} onClick={() => setSure(true)}>{T('Tạm dừng', 'Pause')}</button>)}
          {p.state === 'ended' && !p.board?.span && <button type="button" disabled={off} style={lineBtn(false, off)} onClick={() => send({ action: 'send', kind: 'start' })}>{T('Chạy lại', 'Run it again')}</button>}
        </div>
      )) : (
        <div style={{ border: `1px solid ${C.line}`, borderRadius: 12, padding: 14, display: 'grid', gap: 12 }}>
          {fields.length > 0 && <LineFields fields={fields} set={set} vnd={vnd} vi={vi} onSet={(x) => { setSet(x); setErr(''); }} />}
          <label style={{ display: 'grid', gap: 6, fontSize: 14, fontWeight: 600 }}>{fields.length ? T('Mong muốn khác (không bắt buộc)', 'Anything else (optional)') : T('Anh/chị muốn đổi thành thế nào?', 'How would you like it?')}
            <textarea rows={2} maxLength={300} value={want} onChange={(x) => setWant(x.target.value)} placeholder={p.board?.span ? T('Ví dụ: tặng dưỡng tay thay vì vẽ móng, chạy sớm hơn 3 ngày', 'e.g. a hand treatment instead, starting 3 days earlier') : T('Ví dụ: đổi quà tặng, chỉ áp dụng buổi sáng', 'e.g. another gift, mornings only')} style={{ ...input, fontWeight: 400, resize: 'vertical', lineHeight: 1.5 }} />
          </label>
          {seen && !seen.same && <div role="status" style={box(seen.loss ? C.warnBg : C.goBg)}>
            <span style={{ color: C.mute }}>{T('Sau khi đổi', 'After the change')}</span><WordsBox w={seen.words} vi={vi} cost={cost} />
            {seen.most && <span style={{ fontWeight: 600 }}>{T(`Với giá hiện tại, mức phù hợp cao nhất là ${seen.most}. Yêu cầu sẽ gửi theo mức này.`, `At your prices the most that makes sense is ${seen.most}. That is what will be sent.`)}</span>}
            {seen.loss && <span style={{ fontWeight: 600 }}>{T(`Ở mức này ${word} không còn lợi nhuận. Anh/chị vui lòng giảm mức ưu đãi.`, 'At this level you would lose money. Please lower it.')}</span>}
            {seen.shared.length > 0 && <span>{T('Các phần dùng chung mức này cũng đổi theo: ', 'These use the same number and move with it: ')}{seen.shared.map((x) => (vi ? x.vi : x.en)).join(' · ')}.</span>}
          </div>}
          {err && <div role="alert" style={{ color: '#b91c1c', fontSize: 15 }}>{err}</div>}
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {diff && !seen ? <button type="button" disabled={busy || !ok || !onEdit} style={lineBtn(true, busy || !ok || !onEdit)} onClick={() => void check()}>{busy ? T('Đang tính…', 'Checking…') : T('Xem chi phí sau khi đổi', 'See what it costs')}</button>
              : (() => { const no = off || seen?.loss === true || (!diff && want.trim().length < 2); return <button type="button" disabled={no} style={lineBtn(true, no)} onClick={() => send({ action: 'send', kind: 'change', set: diff ? set : {}, want: want.trim() })}>{busy ? T('Đang gửi…', 'Sending…') : T('Gửi Lumio thống nhất', 'Send to Lumio')}</button>; })()}
            <button type="button" style={lineBtn()} onClick={() => { setOpen(false); setSet({}); setWant(''); setLook(null); setErr(''); }}>{T('Đóng', 'Close')}</button>
          </div>
        </div>
      )}
      {!open && err && <div role="alert" style={{ color: '#b91c1c', fontSize: 15 }}>{err}</div>}
    </div>
  );
}

/** Lumio offered something else: the owner's word is the last one. */
export function OfferBox({ p, vi, word, off, onYes, onOther }: { p: OwnerPlay; vi: boolean; word: string; off: boolean; onYes: () => void; onOther?: () => void }) {
  const T = (a: string, b: string) => (vi ? a : b); const e = p.edit; if (!e?.offer) return null;
  return (
    <div role="status" style={box(C.warnBg)}>
      <b style={{ fontWeight: 600 }}>{T('Lumio đề nghị', 'Lumio suggests')}</b><WordsBox w={e.offer} vi={vi} cost={T(`Chi phí cho ${word}`, 'What it costs you')} />
      <span><b style={{ fontWeight: 600 }}>{T('Khách sẽ đọc: ', 'Clients read: ')}</b>“{e.offer.head}{p.board?.house && e.offer.big ? `. ${e.offer.big}` : ''}”</span>
      <span><b style={{ fontWeight: 600 }}>{T('Điều kiện áp dụng: ', 'Conditions: ')}</b>{e.offer.rules[vi ? 'vi' : 'en']}</span>{e.reply && <span>Lumio: “{e.reply}”</span>}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}><button type="button" disabled={off} style={lineBtn(true, off)} onClick={onYes}>{T('Tôi đồng ý', 'I agree')}</button>{onOther && <button type="button" style={lineBtn()} onClick={onOther}>{T('Đề nghị mức khác', 'Suggest something else')}</button>}</div>
    </div>
  );
}
