'use client';

/**
 * "Dạy AI câu này" — the owner corrects a reply the AI got wrong, and the
 * correction becomes an instruction every assistant of THIS salon must obey
 * (api ai-brain/instructions.ts). Opened from a bot reply in the Inbox, an AI
 * line in a hotline call, a conversation in the AI log, or the "Lời dặn" tab.
 * Mockup: artifact "AI — Chủ tiệm dạy AI".
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch } from '../lib/api';
import { ui } from '../lib/ui';
import { useIsMobile } from '../lib/responsive';

export type InsKind = 'answer' | 'always' | 'never';
export type InsMode = 'meaning' | 'verbatim';
export type InsChannel = 'voice' | 'messenger' | 'instagram' | 'zalo' | 'web';
export const INS_CHANNELS: { id: InsChannel; vi: string; en: string }[] = [
  { id: 'messenger', vi: 'Messenger', en: 'Messenger' },
  { id: 'instagram', vi: 'Instagram', en: 'Instagram' },
  { id: 'zalo', vi: 'Zalo', en: 'Zalo' },
  { id: 'web', vi: 'Chat web', en: 'Web chat' },
  { id: 'voice', vi: 'Hotline', en: 'Hotline' },
];

export interface InstructionRow {
  id: string; kind: InsKind; text: string; triggers: string[]; mode: InsMode; channels: InsChannel[]; on: boolean;
  reason: string | null; sourceKind: string | null; sourceId: string | null; sourceQuestion: string | null; sourceReply: string | null;
  usedCount: number; blockedCount: number; lastUsedAt: string | null; lastBlockedAt?: string | null; lastBlockedDraft?: string | null; blocksOften?: boolean; createdBy: string | null; updatedBy: string | null; createdAt: string; updatedAt: string | null;
  /** Checked by looking for these words (no judging model) — null when the judge reads it. */
  words?: { avoid: string[]; only: boolean; lang: string } | null;
  /** How the AI understood the note, in the owner's language ("AI sẽ …"); null until it has been read. */
  meaningNote?: string | null;
}

const KINDS: { id: InsKind; vi: string; en: string; viEx: string; enEx: string }[] = [
  { id: 'always', vi: 'Dặn chung', en: 'General rule', viEx: 'AI làm theo với mọi khách. VD: luôn xưng “em”, gọi khách là “chị”.', enEx: 'For every customer. e.g. always greet by name.' },
  { id: 'answer', vi: 'Trả lời một câu hỏi', en: 'Answer a question', viEx: 'Khách hỏi câu này thì AI trả lời đúng ý bạn. VD: hỏi giá, hỏi giờ mở cửa.', enEx: 'When they ask this, the AI answers your way. e.g. prices, hours.' },
  { id: 'never', vi: 'Cấm AI làm', en: 'Never do', viEx: 'Việc AI không được làm. VD: không hứa giảm giá.', enEx: 'What the AI must not do. e.g. never promise a discount.' },
];

const REASONS: { id: string; vi: string; en: string }[] = [
  { id: 'wrong_info', vi: 'Sai thông tin', en: 'Wrong information' },
  { id: 'promised', vi: 'Hứa điều tiệm không có', en: 'Promised something we don’t offer' },
  { id: 'tone', vi: 'Giọng điệu chưa đúng', en: 'Wrong tone' },
  { id: 'handoff', vi: 'Lẽ ra phải chuyển nhân viên', en: 'Should have handed to staff' },
];

const L = (vi: boolean, v: string, e: string) => (vi ? v : e);

/** The server answers in English; a Vietnamese screen says it in Vietnamese. */
const SAID: [RegExp, string][] = [
  [/at least one question/i, 'Hãy ghi câu khách hỏi.'],
  [/what the AI must say or do/i, 'Hãy ghi điều AI phải nói hoặc làm.'],
  [/under \d+ characters/i, 'Lời dặn dài quá. Hãy viết ngắn lại.'],
  [/at least one channel/i, 'Hãy chọn ít nhất một kênh.'],
  [/only the owner or a manager/i, 'Chỉ chủ tiệm hoặc quản lý được dặn AI.'],
];
export function said(e: unknown, vi: boolean, fallback: string): string {
  const m = e instanceof Error ? e.message : '';
  if (!vi) return m || fallback;
  return SAID.find(([re]) => re.test(m))?.[1] ?? fallback;
}

interface Props {
  token: string | null;
  vi: boolean;
  onClose: () => void;
  onSaved?: (row: InstructionRow) => void;
  /** The customer's words the AI answered (prefills the example questions). */
  question?: string;
  /** What the AI said. */
  reply?: string;
  /** The channel the reply was on; decides the try-out's channel. */
  channel?: InsChannel;
  source?: { kind: 'thread' | 'call' | 'session' | 'manual'; id: string | null };
  /** The conversation before the question, for a truer try-out. */
  context?: { role: 'user' | 'assistant'; content: string }[];
  /** Editing an existing instruction from the "Lời dặn" tab. */
  editing?: InstructionRow | null;
  /** Inbox: send the customer a correction (a normal staff message). */
  onSendCorrection?: (text: string) => Promise<void>;
  customerName?: string | null;
  /** Hotline: offer a "call this customer back" task. */
  callback?: { phone: string | null; name: string | null } | null;
}

export function TeachAiPanel(p: Props) {
  const { vi } = p;
  const mobile = useIsMobile();
  const ed = p.editing ?? null;
  const [reason, setReason] = useState<string | null>(ed?.reason ?? null);
  const [kind, setKind] = useState<InsKind>(ed?.kind ?? ((p.question ?? '').trim() || p.reply ? 'answer' : 'always'));
  const [text, setText] = useState(ed?.text ?? '');
  const [mode, setMode] = useState<InsMode>(ed?.mode ?? 'meaning');
  const firstQ = (p.question ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
  const [answerTrig, setAnswerTrig] = useState<string[]>(ed ? (ed.kind === 'answer' ? ed.triggers : []) : firstQ ? [firstQ] : []);
  const [ruleTrig, setRuleTrig] = useState<string[]>(ed && ed.kind !== 'answer' ? ed.triggers : []);
  const [newTrig, setNewTrig] = useState('');
  const [chans, setChans] = useState<Set<InsChannel>>(new Set(ed && ed.channels.length ? ed.channels : INS_CHANNELS.map((c) => c.id)));
  const [tryQ, setTryQ] = useState(firstQ || (ed?.triggers[0] ?? ''));
  const [trial, setTrial] = useState<{ busy: boolean; reply?: string; followed?: boolean; corrected?: boolean; error?: string } | null>(null);
  const [fix, setFix] = useState<{ on: boolean; text: string }>({ on: false, text: '' });
  const [cb, setCb] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  // "This is how the AI reads your note" — asked as the owner types, shown before saving.
  type Meaning = { busy: boolean; for: string; explain?: string; rule?: string; key?: string; fixes?: string[]; suggestKind?: InsKind | null; failed?: boolean };
  const [meaning, setMeaning] = useState<Meaning | null>(ed?.meaningNote ? { busy: false, for: '', explain: ed.meaningNote } : null);
  const reqId = useRef(0);

  const listed = kind === 'answer' ? answerTrig : ruleTrig;
  const setTriggers = kind === 'answer' ? setAnswerTrig : setRuleTrig;
  // What is typed in the question box counts as it stands: nobody should have to find "+ Thêm" first.
  const typed = newTrig.replace(/\s+/g, ' ').trim().slice(0, 200);
  const triggers = useMemo(
    () => (typed.length >= 2 && listed.length < 12 && !listed.some((x) => x.toLowerCase() === typed.toLowerCase()) ? [...listed, typed] : listed),
    [listed, typed],
  );
  const [more, setMore] = useState(!!ed && (ed.mode === 'verbatim' || ed.channels.length > 0 || (ed.kind !== 'answer' && ed.triggers.length > 0)));
  const allCh = chans.size === INS_CHANNELS.length;
  const body = useMemo(() => ({
    kind, text: text.trim(), triggers, mode: kind === 'answer' ? mode : 'meaning',
    channels: allCh ? [] : [...chans], reason,
  }), [kind, text, triggers, mode, allCh, chans, reason]);
  // What the note is, as words: a new one is read again; the same one keeps its reading.
  const sig = JSON.stringify([kind, kind === 'answer' ? mode : 'meaning', text.trim(), triggers]);
  const readable = text.trim().length >= 3 && !(kind === 'answer' && mode === 'verbatim');
  const untouched = !!ed && text.trim() === ed.text && kind === ed.kind && (kind !== 'answer' || mode === ed.mode);
  useEffect(() => {
    if (!p.token || !readable) { setMeaning(null); return; }
    if (untouched && ed?.meaningNote) { setMeaning({ busy: false, for: sig, explain: ed.meaningNote }); return; }
    const id = ++reqId.current;
    setMeaning((m) => ({ ...(m ?? {}), busy: true, for: sig }));
    const t = window.setTimeout(async () => {
      try {
        const r = await apiFetch<{ ok: boolean; rule: string; explain: string; key: string; fixes: string[]; suggestKind: InsKind | null }>('/ai-brain/instructions/interpret', {
          method: 'POST', token: p.token, quiet: true,
          body: { kind, text: text.trim(), triggers, mode: kind === 'answer' ? mode : 'meaning', sourceQuestion: p.question ?? null, sourceReply: p.reply ?? null, lang: vi ? 'vi' : 'en' },
        });
        if (id !== reqId.current) return;
        setMeaning(r.ok ? { busy: false, for: sig, explain: r.explain, rule: r.rule, key: r.key, fixes: r.fixes, suggestKind: r.suggestKind } : { busy: false, for: sig, failed: true });
      } catch {
        if (id === reqId.current) setMeaning({ busy: false, for: sig, failed: true });
      }
    }, 900);
    return () => window.clearTimeout(t);
  }, [sig, readable, p.token]); // eslint-disable-line react-hooks/exhaustive-deps
  // Sent with a save or a try only when it was read for exactly these words.
  const shownMeaning = meaning && !meaning.busy && meaning.for === sig && meaning.rule && meaning.key
    ? { meaning: meaning.rule, meaningNote: meaning.explain ?? null, meaningKey: meaning.key } : {};
  const canSave = text.trim().length >= 3 && (kind !== 'answer' || triggers.length > 0) && chans.size > 0 && !busy && !done
    && (!fix.on || fix.text.trim().length > 0);

  const { onClose } = p;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const addTrig = () => {
    if (typed.length >= 2 && !listed.some((x) => x.toLowerCase() === typed.toLowerCase()) && listed.length < 12) setTriggers([...listed, typed]);
    setNewTrig('');
  };
  // The message tried: the customer's own words when there are some, else the first question written here.
  const tryText = (firstQ || (kind === 'answer' ? triggers[0] ?? '' : tryQ)).trim();
  const missing = [
    kind === 'answer' && !triggers.length ? L(vi, 'câu khách hỏi', 'the customer’s question') : '',
    text.trim().length < 3 ? (kind === 'answer' ? L(vi, 'câu AI phải trả lời', 'the answer') : L(vi, 'lời dặn', 'the instruction')) : '',
    !chans.size ? L(vi, 'ít nhất một kênh', 'at least one channel') : '',
  ].filter(Boolean);
  const toggleCh = (c: InsChannel) => { const n = new Set(chans); if (n.has(c)) n.delete(c); else n.add(c); setChans(n); };

  async function runTry() {
    if (!p.token || !tryText || text.trim().length < 3) return;
    setTrial({ busy: true });
    try {
      const r = await apiFetch<{ reply: string; followed: boolean; corrected: boolean }>('/ai-brain/instructions/try', {
        method: 'POST', token: p.token, quiet: true,
        body: { ...body, ...(kind === 'answer' && !triggers.length ? {} : shownMeaning), triggers: kind === 'answer' && !triggers.length ? [tryText.slice(0, 200)] : triggers, question: tryText, channel: p.channel ?? 'messenger', context: p.context ?? [], editingId: ed?.id ?? null },
      });
      setTrial({ busy: false, reply: r.reply, followed: r.followed, corrected: r.corrected });
      if (p.onSendCorrection && !fix.text.trim() && r.reply) setFix((f) => ({ ...f, text: r.reply }));
    } catch (e) {
      setTrial({ busy: false, error: said(e, vi, L(vi, 'Chưa thử được. Bấm thử lại sau ít phút.', 'Could not try it. Try again in a moment.')) });
    }
  }

  async function save() {
    if (!p.token || !canSave) return;
    setBusy(true); setErr(null);
    try {
      const row = ed
        ? await apiFetch<InstructionRow>(`/ai-brain/instructions/${ed.id}`, { method: 'PATCH', token: p.token, quiet: true, body: { ...body, ...shownMeaning, lang: vi ? 'vi' : 'en' } })
        : await apiFetch<InstructionRow>('/ai-brain/instructions', {
          method: 'POST', token: p.token, quiet: true,
          body: { ...body, ...shownMeaning, lang: vi ? 'vi' : 'en', sourceKind: p.source?.kind ?? 'manual', sourceId: p.source?.id ?? null, sourceQuestion: p.question ?? null, sourceReply: p.reply ?? null },
        });
      const after: string[] = [];
      if (fix.on && p.onSendCorrection) {
        try { await p.onSendCorrection(fix.text.trim()); } catch (e) { after.push(L(vi, `Chưa gửi được tin đính chính: ${e instanceof Error ? e.message : ''}`, `The correction was not sent: ${e instanceof Error ? e.message : ''}`)); }
      }
      if (cb && p.callback) {
        await apiFetch('/ai-brain/callbacks', { method: 'POST', token: p.token, body: { channel: 'voice', phone: p.callback.phone, name: p.callback.name, summary: L(vi, `Gọi lại báo đúng thông tin: ${text.trim()}`, `Call back with the right information: ${text.trim()}`) } })
          .catch(() => after.push(L(vi, 'Chưa tạo được việc gọi lại.', 'The callback task was not created.')));
      }
      setDone(true);
      p.onSaved?.(row);
      if (after.length) setErr(after.join(' '));
      else setTimeout(() => p.onClose(), 1100);
    } catch (e) {
      setErr(said(e, vi, L(vi, 'Chưa lưu được. Bấm lưu lại sau ít phút.', 'Could not save. Try again in a moment.')));
    } finally { setBusy(false); }
  }

  const sectionLabel = { fontSize: 12, fontWeight: 700, color: 'var(--c94a3b8)', letterSpacing: '.02em' } as const;
  const chip = (on: boolean) => ({
    minHeight: 34, padding: '0 11px', borderRadius: 999, cursor: 'pointer', fontFamily: 'inherit', fontSize: 12,
    border: on ? '1px solid #4f46e5' : '1px solid var(--c475569)', background: on ? '#4f46e5' : 'transparent',
    color: on ? '#fff' : 'var(--ccbd5e1)', fontWeight: on ? 700 : 600,
  }) as const;
  const seg = (on: boolean, first: boolean) => ({
    minHeight: 42, border: 0, borderLeft: first ? 0 : '1px solid var(--c475569)', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13,
    background: on ? '#4f46e5' : 'transparent', color: on ? '#fff' : 'var(--ccbd5e1)', fontWeight: on ? 700 : 600,
  }) as const;

  return (
    <div role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) p.onClose(); }}
      style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(2,6,23,.55)', display: 'flex', justifyContent: mobile ? 'stretch' : 'flex-end', alignItems: mobile ? 'flex-end' : 'stretch' }}>
      <aside role="dialog" aria-modal="true" aria-label={L(vi, 'Dạy AI câu này', 'Teach the AI')}
        style={{
          width: mobile ? '100%' : 460, maxWidth: '100%', maxHeight: mobile ? '92vh' : '100vh', boxSizing: 'border-box',
          background: 'var(--c1e293b)', borderLeft: mobile ? 0 : '1px solid #6366f1', borderTop: mobile ? '1px solid var(--c475569)' : 0,
          borderRadius: mobile ? '18px 18px 0 0' : 0, display: 'flex', flexDirection: 'column', color: 'var(--ce2e8f0)',
        }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 16px', borderBottom: '1px solid var(--c334155)' }}>
          <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
            <span style={{ fontSize: 16, fontWeight: 800 }}>{ed ? L(vi, 'Sửa lời dặn', 'Edit instruction') : L(vi, 'Dạy AI câu này', 'Teach the AI')}</span>
            <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{L(vi, 'Chỉ áp dụng cho tiệm của bạn · AI phải làm theo', 'Your salon only · the AI must follow it')}</span>
          </span>
          <button type="button" aria-label={L(vi, 'Đóng', 'Close')} onClick={p.onClose}
            style={{ width: 40, height: 40, borderRadius: 8, border: '1px solid var(--c475569)', background: 'transparent', color: 'var(--ccbd5e1)', cursor: 'pointer', fontSize: 18, lineHeight: 1 }}>×</button>
        </div>

        <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 14, overflowY: 'auto', flex: 1 }}>
          {(p.question || p.reply) && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {p.question && <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}><span style={sectionLabel}>{L(vi, 'KHÁCH HỎI', 'CUSTOMER ASKED')}</span><span style={{ fontSize: 14, lineHeight: 1.5 }}>“{p.question}”</span></div>}
              {p.reply && <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}><span style={sectionLabel}>{L(vi, 'AI ĐÃ TRẢ LỜI', 'THE AI SAID')}</span><span style={{ fontSize: 14, lineHeight: 1.5, color: 'var(--ink-bad)', textDecoration: 'line-through' }}>“{p.reply}”</span></div>}
            </div>
          )}

          {!ed && p.reply && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--ccbd5e1)' }}>{L(vi, 'Sai ở đâu?', 'What was wrong?')} <span style={{ fontWeight: 500, color: 'var(--c94a3b8)' }}>{L(vi, '(không bắt buộc)', '(optional)')}</span></span>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {REASONS.map((r) => (
                  <button key={r.id} type="button" aria-pressed={reason === r.id} onClick={() => setReason(reason === r.id ? null : r.id)} style={chip(reason === r.id)}>{L(vi, r.vi, r.en)}</button>
                ))}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--ccbd5e1)' }}>{L(vi, 'Bạn muốn dặn AI kiểu nào?', 'What kind of instruction?')}</span>
            <div role="radiogroup" aria-label={L(vi, 'Kiểu lời dặn', 'Kind')} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {KINDS.map((k) => (
                <label key={k.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '9px 12px', borderRadius: 10, cursor: 'pointer', border: kind === k.id ? '2px solid #6366f1' : '1px solid var(--c475569)', background: kind === k.id ? 'rgba(99,102,241,.12)' : 'transparent' }}>
                  <input type="radio" name="teach-kind" checked={kind === k.id} onChange={() => setKind(k.id)} style={{ marginTop: 2, width: 17, height: 17, accentColor: '#6366f1', flexShrink: 0 }} />
                  <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}><span style={{ fontSize: 14, fontWeight: 700 }}>{L(vi, k.vi, k.en)}</span><span style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.45 }}>{L(vi, k.viEx, k.enEx)}</span></span>
                </label>
              ))}
            </div>
          </div>

          {kind === 'answer' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--ccbd5e1)' }}>{L(vi, '1. Khách hỏi gì?', '1. What does the customer ask?')}</span>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {listed.map((t) => (
                  <span key={t} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, background: 'var(--c334155)', borderRadius: 999, padding: '4px 4px 4px 10px', maxWidth: '100%' }}>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t}</span>
                    <button type="button" aria-label={L(vi, `Bỏ “${t}”`, `Remove “${t}”`)} onClick={() => setTriggers(listed.filter((x) => x !== t))}
                      style={{ width: 24, height: 24, borderRadius: 999, border: 0, background: 'transparent', color: 'var(--ccbd5e1)', cursor: 'pointer', fontSize: 14 }}>×</button>
                  </span>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <label htmlFor="teach-trig" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>{L(vi, 'Thêm câu khách hay hỏi', 'Add a question')}</label>
                <input id="teach-trig" value={newTrig} maxLength={200} onChange={(e) => setNewTrig(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addTrig(); } }}
                  placeholder={listed.length ? L(vi, 'Cách hỏi khác (không bắt buộc)', 'Another way they ask (optional)') : L(vi, 'VD: Tiệm có giảm giá cho khách mới không?', 'e.g. Do you have a first-visit discount?')} style={{ ...ui.input, flex: 1, minWidth: 0 }} />
                <button type="button" onClick={addTrig} disabled={typed.length < 2}
                  style={{ minHeight: 40, padding: '0 12px', borderRadius: 8, border: '1px solid #818cf8', background: 'transparent', color: 'var(--ink-link)', fontWeight: 700, fontSize: 13, cursor: 'pointer', opacity: typed.length < 2 ? 0.5 : 1 }}>+ {L(vi, 'Cách hỏi khác', 'Another')}</button>
              </div>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <label htmlFor="teach-text" style={{ fontSize: 13, fontWeight: 700, color: 'var(--ccbd5e1)' }}>
              {kind === 'answer' ? L(vi, '2. AI phải trả lời sao?', '2. What must the AI answer?')
                : kind === 'always' ? L(vi, 'AI luôn phải làm gì?', 'What must the AI always do?')
                  : L(vi, 'AI không được làm gì?', 'What must the AI never do?')}
            </label>
            <textarea id="teach-text" rows={4} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)}
              placeholder={kind === 'answer' ? L(vi, 'VD: Hiện tiệm không có giảm giá cho khách lần đầu', 'e.g. We don’t have a first-visit discount right now')
                : kind === 'always' ? L(vi, 'VD: Luôn hỏi tên và số điện thoại trước khi đặt lịch', 'e.g. Always ask for a name and phone number before booking')
                  : L(vi, 'VD: Hứa giảm giá khi tiệm không có khuyến mãi', 'e.g. Promise a discount when there is no promotion')}
              style={{ ...ui.input, minHeight: 96, lineHeight: 1.55, resize: 'vertical', fontFamily: 'inherit', borderColor: '#6366f1' }} />
            <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{L(vi, 'Viết ngắn như nhắn tin cho nhân viên là được.', 'Write it the way you would text a staff member.')}</span>
            {readable && meaning && (meaning.busy || meaning.explain) && (
              <div aria-live="polite" style={{ borderRadius: 12, border: '1px solid #818cf8', background: 'var(--wash-blue)', padding: '11px 13px', display: 'flex', flexDirection: 'column', gap: 7 }}>
                <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink-link)' }}>{L(vi, 'AI hiểu ý bạn như sau', 'The AI reads it as')}</span>
                {meaning.busy && !meaning.explain && <span style={{ fontSize: 14, color: 'var(--c94a3b8)' }}>{L(vi, 'AI đang đọc…', 'Reading…')}</span>}
                {meaning.explain && <span style={{ fontSize: 14, lineHeight: 1.55, color: 'var(--ce2e8f0)', opacity: meaning.busy ? 0.55 : 1 }}>{meaning.explain}</span>}
                {!!meaning.fixes?.length && !meaning.busy && (
                  <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {meaning.fixes.map((x) => <span key={x} style={{ fontSize: 12, fontWeight: 600, color: 'var(--ccbd5e1)', background: 'var(--raised)', border: '1px solid var(--line)', borderRadius: 999, padding: '3px 9px' }}>{L(vi, 'Đã hiểu: ', 'Read as: ')}{x}</span>)}
                  </span>
                )}
                {meaning.suggestKind && meaning.suggestKind !== kind && !meaning.busy && (
                  <span style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 13, color: 'var(--ccbd5e1)' }}>
                    {meaning.suggestKind === 'answer'
                      ? L(vi, 'Lời dặn này giống một câu trả lời cho câu hỏi cụ thể.', 'This reads like the answer to one question.')
                      : L(vi, 'Lời dặn này là quy tắc chung — nên áp dụng cho mọi câu hỏi tương tự.', 'This is a general rule — it should apply to every similar question.')}
                    <button type="button" onClick={() => setKind(meaning.suggestKind as InsKind)}
                      style={{ minHeight: 32, padding: '0 10px', borderRadius: 8, border: '1px solid #4f46e5', background: 'transparent', color: 'var(--ink-link)', fontWeight: 700, fontSize: 12, cursor: 'pointer', fontFamily: 'inherit' }}>
                      {L(vi, `Đổi sang “${meaning.suggestKind === 'never' ? 'Cấm AI làm' : meaning.suggestKind === 'always' ? 'Dặn chung' : 'Trả lời một câu hỏi'}”`, `Switch to “${meaning.suggestKind === 'never' ? 'Never do' : meaning.suggestKind === 'always' ? 'General rule' : 'Answer a question'}”`)}
                    </button>
                  </span>
                )}
                {meaning.explain && !meaning.busy && <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{L(vi, 'Chưa đúng ý? Viết thêm một chút — AI đọc lại ngay.', 'Not quite? Add a few words — the AI reads it again.')}</span>}
              </div>
            )}
          </div>

          <details open={more} onToggle={(e) => setMore((e.currentTarget as HTMLDetailsElement).open)} style={{ borderRadius: 10, border: '1px solid var(--c334155)', padding: '10px 12px' }}>
            <summary style={{ fontSize: 13, fontWeight: 700, color: 'var(--ccbd5e1)', cursor: 'pointer' }}>{L(vi, 'Tuỳ chọn thêm (không bắt buộc)', 'More options (optional)')}</summary>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, paddingTop: 12 }}>
              <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{L(vi, 'Không chọn gì thì lời dặn dùng cho mọi kênh, mọi khách.', 'Leave these alone and it applies to every channel and customer.')}</span>
          {kind === 'answer' && (
            <fieldset style={{ border: 0, margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <legend style={{ fontSize: 13, fontWeight: 700, color: 'var(--ccbd5e1)', marginBottom: 8 }}>{L(vi, 'AI nói câu trả lời thế nào', 'How the AI says it')}</legend>
              {([['meaning', L(vi, 'Đúng ý này, AI tự nói cho tự nhiên', 'This meaning, in the AI’s own words'), L(vi, 'Giữ nguyên nội dung, không thêm bớt thông tin.', 'Keeps every fact; adds nothing.')],
                ['verbatim', L(vi, 'Nói đúng nguyên văn câu tôi viết', 'Say exactly what I wrote'), L(vi, 'Gửi đúng câu của bạn. Khách nói tiếng khác thì dịch sát nghĩa.', 'Your words, as written. Translated faithfully for other languages.')]] as const).map(([id, t, d]) => (
                <label key={id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '10px 12px', borderRadius: 10, cursor: 'pointer', border: mode === id ? '2px solid #6366f1' : '1px solid var(--c475569)', background: mode === id ? 'rgba(99,102,241,.12)' : 'transparent' }}>
                  <input type="radio" name="teach-mode" checked={mode === id} onChange={() => setMode(id)} style={{ marginTop: 2, width: 17, height: 17, accentColor: '#6366f1', flexShrink: 0 }} />
                  <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}><span style={{ fontSize: 14, fontWeight: 700 }}>{t}</span><span style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.45 }}>{d}</span></span>
                </label>
              ))}
            </fieldset>
          )}
              {kind !== 'answer' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--ccbd5e1)' }}>{L(vi, 'Chỉ dùng khi khách nói về (để trống là lúc nào cũng dùng)', 'Only when the customer talks about (empty = always)')}</span>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {listed.map((t) => (
                <span key={t} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, background: 'var(--c334155)', borderRadius: 999, padding: '4px 4px 4px 10px', maxWidth: '100%' }}>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t}</span>
                  <button type="button" aria-label={L(vi, `Bỏ “${t}”`, `Remove “${t}”`)} onClick={() => setTriggers(listed.filter((x) => x !== t))}
                    style={{ width: 24, height: 24, borderRadius: 999, border: 0, background: 'transparent', color: 'var(--ccbd5e1)', cursor: 'pointer', fontSize: 14 }}>×</button>
                </span>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <label htmlFor="teach-trig" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>{L(vi, 'Thêm câu khách hay hỏi', 'Add a question')}</label>
              <input id="teach-trig" value={newTrig} maxLength={200} onChange={(e) => setNewTrig(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addTrig(); } }}
                placeholder={L(vi, 'VD: giá, giảm giá, khuyến mãi', 'e.g. price, discount, promo')} style={{ ...ui.input, flex: 1, minWidth: 0 }} />
              <button type="button" onClick={addTrig} disabled={typed.length < 2}
                style={{ minHeight: 40, padding: '0 12px', borderRadius: 8, border: '1px solid #818cf8', background: 'transparent', color: 'var(--ink-link)', fontWeight: 700, fontSize: 13, cursor: 'pointer', opacity: typed.length < 2 ? 0.5 : 1 }}>+ {L(vi, 'Thêm', 'Add')}</button>
            </div>
                </div>
              )}
          <fieldset style={{ border: 0, margin: 0, padding: 0 }}>
            <legend style={{ fontSize: 13, fontWeight: 700, color: 'var(--ccbd5e1)', marginBottom: 8 }}>{L(vi, 'Dùng cho kênh nào', 'Which channels')}</legend>
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 14 }}>
              {INS_CHANNELS.map((c) => (
                <label key={c.id} style={{ display: 'flex', gap: 6, alignItems: 'center', minHeight: 32, cursor: 'pointer' }}>
                  <input type="checkbox" checked={chans.has(c.id)} onChange={() => toggleCh(c.id)} style={{ width: 17, height: 17, accentColor: '#6366f1' }} />{L(vi, c.vi, c.en)}
                </label>
              ))}
            </div>
            {!chans.size && <span style={{ fontSize: 12, color: 'var(--ink-bad)' }}>{L(vi, 'Chọn ít nhất một kênh.', 'Pick at least one channel.')}</span>}
          </fieldset>
            </div>
          </details>

          {(trial || (kind !== 'answer' && !firstQ)) && (
          <div style={{ borderRadius: 10, background: 'var(--c0f172a)', border: '1px solid var(--c334155)', padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--ccbd5e1)' }}>{L(vi, 'Xem AI trả lời thử', 'See how the AI would answer')}</span>
            {!firstQ && kind !== 'answer' && (
              <>
                <label htmlFor="teach-try" style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{L(vi, 'Ghi một câu khách hay hỏi, rồi bấm “Xem AI trả lời thử”', 'Write something a customer asks, then press “See the AI’s answer”')}</label>
                <input id="teach-try" value={tryQ} maxLength={500} onChange={(e) => setTryQ(e.target.value)} style={ui.input} />
              </>
            )}
            {trial?.busy && <span style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{L(vi, 'AI đang trả lời thử…', 'The AI is answering…')}</span>}
            {trial?.error && <span role="alert" style={{ fontSize: 13, color: 'var(--ink-bad)' }}>{trial.error}</span>}
            {trial?.reply && (
              <>
                <span style={{ fontSize: 12, fontWeight: 700, color: trial.followed ? 'var(--ink-good)' : 'var(--ink-bad)' }}>
                  {trial.followed ? (trial.corrected ? L(vi, '✓ Đúng lời dặn (AI đã tự sửa lại)', '✓ Follows it (the AI corrected itself)') : L(vi, '✓ Đúng lời dặn', '✓ Follows the instruction')) : L(vi, 'AI chưa làm đúng — hãy viết lời dặn rõ hơn', 'Not followed yet — make the instruction clearer')}
                </span>
                <span style={{ fontSize: 14, lineHeight: 1.55 }}>“{trial.reply}”</span>
              </>
            )}
            {!trial && <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{L(vi, 'Chỉ để xem thử. Không gửi gì cho khách.', 'A preview only. Nothing is sent.')}</span>}
          </div>
          )}

          {p.onSendCorrection && !ed && (
            <div style={{ borderRadius: 10, border: '1px solid var(--c334155)', padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
                <input type="checkbox" checked={fix.on} onChange={(e) => setFix({ ...fix, on: e.target.checked })} style={{ marginTop: 2, width: 17, height: 17, accentColor: '#6366f1', flexShrink: 0 }} />
                {L(vi, `Nhắn đính chính cho ${p.customerName || 'khách'}`, `Send ${p.customerName || 'the customer'} a correction`)}
              </label>
              {fix.on && (
                <>
                  <label htmlFor="teach-fix" style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{L(vi, 'Tin nhắn gửi khách (bằng tiếng của khách):', 'Message to the customer (in their language):')}</label>
                  <textarea id="teach-fix" rows={3} maxLength={1000} value={fix.text} onChange={(e) => setFix({ ...fix, text: e.target.value })}
                    placeholder={L(vi, 'Bấm “Xem AI trả lời thử” để có sẵn câu trả lời đúng, hoặc tự viết.', 'Press “See the AI’s answer” to fill in the right answer, or write it.')}
                    style={{ ...ui.input, lineHeight: 1.5, resize: 'vertical', fontFamily: 'inherit' }} />
                  <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{L(vi, 'Chỉ gửi khi bạn bấm Lưu.', 'Sent only when you press Save.')}</span>
                </>
              )}
            </div>
          )}

          {p.callback && !ed && (
            <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 14, fontWeight: 600, cursor: 'pointer', borderRadius: 10, border: '1px solid var(--c334155)', padding: '10px 12px' }}>
              <input type="checkbox" checked={cb} onChange={(e) => setCb(e.target.checked)} style={{ marginTop: 2, width: 17, height: 17, accentColor: '#6366f1', flexShrink: 0 }} />
              <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span>{L(vi, `Tạo việc gọi lại cho ${p.callback.name || p.callback.phone || 'khách'}`, `Create a callback task for ${p.callback.name || p.callback.phone || 'the caller'}`)}</span>
                <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--c94a3b8)' }}>{L(vi, 'Quầy nhận việc kèm thông tin đúng để báo khách.', 'The desk gets the task with the right information.')}</span>
              </span>
            </label>
          )}

          {err && <div role="alert" style={{ fontSize: 13, color: 'var(--ink-bad)', lineHeight: 1.5 }}>{err}</div>}
          {done && <div role="status" style={{ fontSize: 14, fontWeight: 700, color: 'var(--ink-good)' }}>{L(vi, '✓ Đã lưu — AI áp dụng ngay từ tin nhắn / cuộc gọi tiếp theo.', '✓ Saved — the AI uses it from the next message or call.')}</div>}
        </div>

        <div style={{ borderTop: '1px solid var(--c334155)', padding: '12px 16px', display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {!!missing.length && !done && <span style={{ flex: '1 1 100%', fontSize: 12, color: 'var(--c94a3b8)' }}>{L(vi, 'Còn thiếu: ', 'Still needed: ')}{missing.join(', ')}</span>}
          <button type="button" onClick={() => void runTry()} disabled={!!trial?.busy || text.trim().length < 3 || !tryText}
            style={{ flex: '1 1 120px', minHeight: 44, borderRadius: 8, border: '1px solid var(--c475569)', background: 'transparent', color: 'var(--ce2e8f0)', fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit', opacity: trial?.busy || text.trim().length < 3 || !tryText ? 0.55 : 1 }}>
            {L(vi, 'Xem AI trả lời thử', 'See the AI’s answer')}
          </button>
          <button type="button" onClick={() => void save()} disabled={!canSave}
            style={{ ...ui.primaryBtn, flex: '2 1 200px', minHeight: 44, fontSize: 14, fontWeight: 700, background: '#4f46e5', opacity: canSave ? 1 : 0.55 }}>
            {busy ? L(vi, 'Đang lưu…', 'Saving…') : ed ? L(vi, 'Lưu thay đổi', 'Save changes') : L(vi, 'Lưu lời dặn', 'Save')}
          </button>
        </div>
      </aside>
    </div>
  );
}

/** Who may teach the AI: the owner, a manager, Lumio support. Others just don't see the button. */
export function canTeachAi(user: { role?: string | null; staffRole?: string | null } | null | undefined): boolean {
  if (!user) return false;
  if (user.role === 'SALON_ADMIN' || user.role === 'SUPER_ADMIN') return true;
  return user.role === 'STAFF' && user.staffRole === 'MANAGER';
}
