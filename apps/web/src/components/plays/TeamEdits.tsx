'use client';

/**
 * rt753 — "Chủ muốn đổi": what the owner asked for on the link, beside what stands now, and Lumio's answer. Agreeing to
 * exactly their numbers applies them; anything else, or a wish written in words, goes back to the owner for their yes.
 */
import { useState, type CSSProperties } from 'react';
import { LineFields, changedFrom, fieldsOk } from './LineEditor';
import type { LineField, LineSet, LineWords, Two } from './play-ui';

export interface TeamEdit { key: string; kind: 'change' | 'stop' | 'start'; state: 'new' | 'offer' | 'done' | 'kept'; by: string; at: string; want: string; reply: string; repliedBy: string | null; running: boolean; now: LineWords; ask: LineWords | null; loss: string | null; shared: Two[]; offer: LineWords | null; set: LineSet }
export type EditAnswer = { key: string; action: 'agree' | 'offer' | 'keep'; set?: LineSet; words?: Partial<Record<'title' | 'sub' | 'head' | 'big' | 'rules', string>>; reply?: string };

const mute = 'var(--c94a3b8)';
const card: CSSProperties = { background: 'var(--c111827)', border: '1px solid var(--line)', borderRadius: 16, padding: 16, minWidth: 0 };
const field: CSSProperties = { font: 'inherit', fontSize: 15, minHeight: 44, borderRadius: 10, border: '1px solid var(--c334155)', background: 'var(--c0f172a)', color: 'var(--ce2e8f0)', padding: '8px 10px', width: '100%', boxSizing: 'border-box' };
const main = (off = false): CSSProperties => ({ font: 'inherit', fontSize: 14, fontWeight: 600, minHeight: 44, padding: '0 16px', borderRadius: 10, border: 0, background: '#4f46e5', color: '#fff', cursor: off ? 'default' : 'pointer', opacity: off ? 0.55 : 1 });
const plain: CSSProperties = { ...main(), background: 'transparent', color: 'var(--ce2e8f0)', border: '1px solid var(--c334155)' };
const chip = (on: boolean): CSSProperties => ({ ...plain, minWidth: 48, padding: '0 10px', borderColor: on ? 'var(--ink-link)' : 'var(--c334155)', color: on ? 'var(--ink-link)' : 'var(--ce2e8f0)' });
const DONE: Record<string, string> = { done: 'Đã thống nhất', kept: 'Giữ như cũ', offer: 'Chờ chủ trả lời' };

function Words({ t, w }: { t: string; w: LineWords }) {
  return <div style={{ minWidth: 0, display: 'grid', gap: 2, alignContent: 'start', fontSize: 14, lineHeight: 1.5 }}><span style={{ color: mute }}>{t}</span><b style={{ fontSize: 15, fontWeight: 600 }}>{w.title.vi}</b><span>{w.sub.vi}</span><span style={{ color: mute }}>{w.worst.vi}</span></div>;
}

function Row({ e, fields, vnd, phone, busy, first, onAnswer }: { e: TeamEdit; fields: LineField[]; vnd: boolean; phone: boolean; busy: boolean; first: boolean; onAnswer: (a: EditAnswer) => Promise<boolean> }) {
  const [mode, setMode] = useState<'offer' | 'keep' | null>(null); const [set, setSet] = useState<LineSet>(e.set); const [w, setW] = useState<NonNullable<EditAnswer['words']>>({}); const [reply, setReply] = useState('');
  const words = !!e.want || !fields.length; const [text, setText] = useState(words);
  const go = async (a: Omit<EditAnswer, 'key'>) => { if (await onAnswer({ ...a, key: e.key })) setMode(null); };
  const wish = e.kind === 'change' && (words || !e.ask); const typed = Object.fromEntries(Object.entries(w).filter(([, v]) => (v ?? '').trim())) as typeof w; const can = fieldsOk(fields, set) && (changedFrom(fields, set) || Object.keys(typed).length > 0);
  const head = e.kind === 'stop' ? `Muốn tạm dừng: ${e.now.title.vi}` : e.kind === 'start' ? `Muốn chạy lại: ${e.now.title.vi}` : e.now.title.vi;
  const fit = e.kind === 'change' ? (e.running ? 'Đồng ý và áp dụng' : 'Đồng ý') : e.kind === 'stop' ? 'Đồng ý, tạm dừng' : 'Đồng ý, chạy lại';
  const area = (k: 'title' | 'sub' | 'head' | 'big' | 'rules', l: string, max: number, was: string) => <label key={k} style={{ display: 'grid', gap: 6, fontSize: 14, fontWeight: 600 }}>{l}<textarea rows={k === 'rules' ? 2 : 1} maxLength={max} value={w[k] ?? ''} placeholder={was} onChange={(x) => setW({ ...w, [k]: x.target.value })} style={{ ...field, fontWeight: 400, resize: 'vertical', lineHeight: 1.5 }} /></label>;
  return (
    <div style={{ borderTop: first ? 0 : '1px solid var(--line)', padding: '14px 0', display: 'grid', gap: 12 }}>
      <div style={{ display: 'flex', gap: '4px 12px', alignItems: 'baseline', flexWrap: 'wrap' }}><b style={{ fontSize: 16, fontWeight: 600, lineHeight: 1.4 }}>{head}</b><span style={{ fontSize: 14, color: mute }}>{e.by}, {new Date(e.at).toLocaleDateString('vi-VN')}{e.running ? '. Đang chạy' : ''}</span></div>
      {e.kind === 'change' && (e.ask || e.offer) && <div style={{ display: 'grid', gridTemplateColumns: phone || !(e.ask || e.offer) ? 'minmax(0, 1fr)' : 'repeat(2, minmax(0, 1fr))', gap: 14 }}><Words t="Đang là" w={e.now} /><Words t={e.offer ? 'Lumio đề nghị' : 'Chủ muốn'} w={(e.offer ?? e.ask)!} /></div>}
      {e.want && <div style={{ borderLeft: '3px solid var(--ink-link)', paddingLeft: 12, fontSize: 15, lineHeight: 1.5 }}>“{e.want}”</div>}
      {e.shared.length > 0 && <span style={{ fontSize: 14, color: mute }}>Dùng chung mức, đổi theo: {e.shared.map((x) => x.vi).join(' · ')}.</span>}
      {e.loss && e.state === 'new' && <span role="alert" style={{ fontSize: 14, fontWeight: 600, color: 'var(--ink-bad)' }}>{e.loss}</span>}
      {e.state === 'offer' ? <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--ink-warn)' }}>Đã gửi đề nghị, chờ chủ trả lời trên link.{e.reply ? ` “${e.reply}”` : ''}</span> : !mode && (
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {!wish && <button type="button" disabled={busy || !!e.loss} style={main(busy || !!e.loss)} onClick={() => void go({ action: 'agree' })}>{busy ? 'Đang lưu…' : fit}</button>}
          {e.kind === 'change' && <button type="button" disabled={busy} style={wish ? main(busy) : plain} onClick={() => setMode('offer')}>{wish ? 'Soạn nội dung gửi chủ' : 'Đề nghị mức khác'}</button>}
          <button type="button" disabled={busy} style={plain} onClick={() => setMode('keep')}>Giữ như cũ</button>
        </div>
      )}
      {mode === 'offer' && (
        <div style={{ display: 'grid', gap: 12 }}>
          {fields.length > 0 && <LineFields fields={fields} set={set} vnd={vnd} vi onSet={setSet} style={field} chip={chip} />}
          {text ? <>{area('title', 'Tên chương trình', 80, e.now.title.vi)}{area('sub', 'Mô tả ngắn', 180, e.now.sub.vi)}{area('head', vnd ? 'Câu khách đọc' : 'Câu khách đọc (tiếng Anh)', 70, e.now.head)}{e.now.big && area('big', vnd ? 'Câu thứ hai khách đọc' : 'Câu thứ hai khách đọc (tiếng Anh)', 160, e.now.big)}{area('rules', 'Điều kiện áp dụng', 320, e.now.rules.vi)}<span style={{ fontSize: 14, color: mute }}>Ô để trống giữ nội dung hiện tại.</span></> : <button type="button" style={{ ...plain, justifySelf: 'start' }} onClick={() => setText(true)}>Sửa cả nội dung</button>}
        </div>
      )}
      {mode && (
        <div style={{ display: 'grid', gap: 12 }}>
          <label style={{ display: 'grid', gap: 6, fontSize: 14, fontWeight: 600 }}>{mode === 'keep' ? 'Lý do gửi chủ' : 'Lời nhắn cho chủ (không bắt buộc)'}<textarea rows={2} maxLength={300} value={reply} onChange={(x) => setReply(x.target.value)} style={{ ...field, fontWeight: 400, resize: 'vertical', lineHeight: 1.5 }} /></label>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {mode === 'offer' ? <button type="button" disabled={busy || !can} style={main(busy || !can)} onClick={() => void go({ action: 'offer', set, words: typed, reply })}>{busy ? 'Đang gửi…' : 'Gửi chủ xem và đồng ý'}</button> : <button type="button" disabled={busy || reply.trim().length < 2} style={main(busy || reply.trim().length < 2)} onClick={() => void go({ action: 'keep', reply })}>{busy ? 'Đang gửi…' : 'Gửi trả lời'}</button>}
            <button type="button" style={plain} onClick={() => setMode(null)}>Hủy</button>
          </div>
        </div>
      )}
    </div>
  );
}

export function TeamEdits({ edits, fieldsOf, vnd, phone, busy, late, onAnswer }: { edits: TeamEdit[]; fieldsOf: (key: string) => LineField[]; vnd: boolean; phone: boolean; busy: string; late?: string | null; onAnswer: (a: EditAnswer) => Promise<boolean> }) {
  const [old, setOld] = useState(false); const open = edits.filter((e) => e.state === 'new' || e.state === 'offer'); const past = edits.filter((e) => e.state === 'done' || e.state === 'kept'); const n = open.filter((e) => e.state === 'new').length;
  if (!edits.length) return null;
  return (
    <section aria-label="Chủ muốn đổi" style={{ ...card, borderColor: n ? 'var(--ink-warn)' : 'var(--line)' }}>
      <h2 style={{ margin: 0, fontSize: 18, lineHeight: 1.35, fontWeight: 600 }}>{n ? `Chủ muốn đổi ${n} chương trình` : open.length ? 'Đang chờ chủ trả lời' : 'Thay đổi đã thống nhất'}</h2>
      {late && <p role="alert" style={{ margin: '6px 0 0', fontSize: 14, fontWeight: 600, color: 'var(--ink-warn)' }}>Đã thống nhất nhưng chưa áp dụng được: {late}</p>}
      {open.map((e, i) => <Row key={`${e.key}${e.at}${e.state}`} e={e} first={!i} fields={fieldsOf(e.key)} vnd={vnd} phone={phone} busy={busy === `edit:${e.key}`} onAnswer={onAnswer} />)}
      {past.length > 0 && <><button type="button" aria-expanded={old || !open.length} onClick={() => setOld(!old)} style={{ font: 'inherit', fontSize: 14, fontWeight: 600, color: 'var(--ink-link)', background: 'none', border: 0, padding: 0, minHeight: 44, cursor: 'pointer' }}>{old ? 'Thu gọn' : `Xem ${past.length} thay đổi gần đây`}</button>
        {old && past.map((e) => <div key={e.key} style={{ display: 'flex', gap: '2px 12px', flexWrap: 'wrap', fontSize: 14, lineHeight: 1.5, padding: '6px 0' }}><b style={{ fontWeight: 600 }}>{e.now.title.vi}</b><span style={{ color: e.state === 'done' ? 'var(--ink-good)' : mute }}>{DONE[e.state]}</span>{e.reply && <span style={{ color: mute }}>“{e.reply}”</span>}</div>)}</>}
    </section>
  );
}
