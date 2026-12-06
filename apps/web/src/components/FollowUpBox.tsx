'use client';

/**
 * NHẮN LẠI KHÁCH IM LẶNG — each salon's own switch.
 *
 * A booking chat that goes quiet ("What name and phone number…?" and then
 * nothing) gets one short, polite follow-up that picks up where the customer
 * stopped. OFF until the salon turns it on here: messages to a salon's
 * customers are the salon's decision. The server applies the rest — only
 * inside Meta's 24-hour window, never after a booking, never over a staff
 * member, never to someone who said "stop", only inside the hours set here.
 */
import { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import { ui } from '../lib/ui';
import { ind } from '../lib/ui-industry';

export interface FollowUp {
  enabled: boolean; firstAfterMin: number; secondAfterMin: number; maxPerWindow: number; hourFrom: number; hourTo: number;
  /** The salon's own reminder wording; '' = the built-in lines. Absent on an older server. */
  messageVi?: string; messageEn?: string;
  /** The second reminder's own wording. Absent on an older server. */
  messageVi2?: string; messageEn2?: string;
}

/** Same cap as the server (messenger/followup NUDGE_MAX_CHARS). */
export const NUDGE_MAX = 300;
/** The built-in general reminder, shown as the placeholder so the owner sees what is sent today. */
export const DEFAULT_NUDGE = {
  vi: 'Dạ em vẫn đây ạ — anh/chị cần em báo giá dịch vụ nào hay xem giờ trống hôm nào thì nhắn em nhé.',
  en: 'I am still here — say the word if you want a price or the open times for a day.',
};

/**
 * The two reminder lines the owner may write — one per language the bot
 * answers in. Shared by the settings box and the Inbox "Fix" on a reminder.
 */
export function NudgeWordingFields({ vi, valueVi, valueEn, onChange, disabled, second, hint = true }: {
  vi: boolean; valueVi: string; valueEn: string; disabled?: boolean;
  onChange: (next: { messageVi: string; messageEn: string }) => void;
  /** The second reminder's fields (no built-in placeholder: empty = no second reminder). */
  second?: boolean;
  hint?: boolean;
}) {
  const L = (v: string, e: string) => ind(vi ? v : e);
  const field = (lang: 'vi' | 'en') => {
    const value = lang === 'vi' ? valueVi : valueEn;
    const id = `nudge${second ? '2' : ''}-${lang}`;
    return (
      <div style={{ display: 'grid', gap: 5 }}>
        <label htmlFor={id} style={{ ...ui.label, margin: 0, display: 'flex', justifyContent: 'space-between', gap: 8 }}>
          <span>{lang === 'vi' ? L('Khách nhắn tiếng Việt', 'Vietnamese-speaking customers') : L('Khách nhắn tiếng Anh', 'English-speaking customers')}</span>
          <span style={{ fontWeight: 500, color: value.length > NUDGE_MAX - 20 ? 'var(--ink-bad)' : 'var(--c94a3b8)' }}>{value.length}/{NUDGE_MAX}</span>
        </label>
        <textarea id={id} rows={2} maxLength={NUDGE_MAX} value={value} disabled={disabled}
          placeholder={second ? (lang === 'vi' ? L('Để trống = không nhắn lần 2', 'Empty = no second reminder') : 'Empty = no second reminder') : DEFAULT_NUDGE[lang]}
          onChange={(e) => onChange(lang === 'vi' ? { messageVi: e.target.value, messageEn: valueEn } : { messageVi: valueVi, messageEn: e.target.value })}
          style={{ ...ui.input, minHeight: 60, lineHeight: 1.5, resize: 'vertical', fontFamily: 'inherit' }} />
      </div>
    );
  };
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      {field('vi')}
      {field('en')}
      {hint && (
        <span style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.5 }}>
          {L('Đã viết câu của tiệm thì bot CHỈ gửi câu của tiệm, đúng nguyên văn — không bao giờ gửi câu mặc định (chữ mờ). Ô của tiếng nào để trống thì khách nói tiếng đó không được nhắc. Không viết gì cả = dùng câu mặc định.',
            'Once you write your own line, the bot sends ONLY your words, exactly — never the default (greyed) line. A language left empty means customers in that language get no reminder. Nothing written at all = the default lines.')}
        </span>
      )}
    </div>
  );
}

const FIRST = [15, 30, 45, 60, 90, 120, 180];
const SECOND = [0, 120, 240, 360];
const hh = (h: number) => `${String(h % 24).padStart(2, '0')}:00`;

export function FollowUpBox({ token, vi }: { token: string | null; vi: boolean }) {
  const [s, setS] = useState<FollowUp | null>(null);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [words, setWords] = useState<{ messageVi: string; messageEn: string } | null>(null);
  const [words2, setWords2] = useState<{ messageVi: string; messageEn: string }>({ messageVi: '', messageEn: '' });
  const L = (v: string, e: string) => ind(vi ? v : e);

  useEffect(() => {
    if (!token) return;
    apiFetch<FollowUp>('/settings/chat-followup', { token })
      .then((r) => { setS(r); setWords({ messageVi: r.messageVi ?? '', messageEn: r.messageEn ?? '' }); setWords2({ messageVi: r.messageVi2 ?? '', messageEn: r.messageEn2 ?? '' }); })
      .catch(() => setState('error'));
  }, [token]);
  const wordsDirty = !!s && !!words && (words.messageVi.trim() !== (s.messageVi ?? '') || words.messageEn.trim() !== (s.messageEn ?? '')
    || words2.messageVi.trim() !== (s.messageVi2 ?? '') || words2.messageEn.trim() !== (s.messageEn2 ?? ''));

  async function save(patch: Partial<FollowUp>) {
    if (!token || !s) return;
    const optimistic = { ...s, ...patch };
    setS(optimistic);
    setState('saving');
    try {
      const r = await apiFetch<FollowUp>('/settings/chat-followup', { method: 'PATCH', token, body: patch });
      setS(r); setState('saved'); window.setTimeout(() => setState('idle'), 1800);
      if ('messageVi' in patch || 'messageEn' in patch) { setWords({ messageVi: r.messageVi ?? '', messageEn: r.messageEn ?? '' }); setWords2({ messageVi: r.messageVi2 ?? '', messageEn: r.messageEn2 ?? '' }); }
    } catch { setState('error'); }
  }

  const minLabel = (m: number) => m < 60 ? L(`${m} phút`, `${m} min`) : L(`${String(m / 60).replace('.', ',')} giờ`, `${m / 60} h`);
  const on = !!s?.enabled;

  return (
    <div style={{ ...ui.card, borderColor: on ? 'rgba(34,197,94,0.45)' : 'var(--c334155)', marginTop: 16, marginBottom: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--cf1f5f9)' }}>
          🔁 {L('Tự động nhắn lại khách im lặng', 'Follow up quiet customers')}
        </div>
        <button type="button" role="switch" aria-checked={on} disabled={!s}
          onClick={() => s && save({ enabled: !on })}
          style={{
            display: 'flex', alignItems: 'center', gap: 8, padding: '6px 12px 6px 6px', borderRadius: 999, cursor: s ? 'pointer' : 'default',
            border: `1px solid ${on ? 'rgba(34,197,94,0.6)' : 'var(--c475569)'}`, background: on ? 'rgba(34,197,94,0.14)' : 'transparent',
            color: on ? 'var(--ink-good)' : 'var(--c94a3b8)', fontSize: 13, fontWeight: 700,
          }}>
          <span style={{ width: 34, height: 20, borderRadius: 999, background: on ? 'rgba(34,197,94,0.85)' : 'var(--c334155)', position: 'relative', transition: 'background .15s' }}>
            <span style={{ position: 'absolute', top: 2, left: on ? 16 : 2, width: 16, height: 16, borderRadius: 999, background: 'var(--cf8fafc)', transition: 'left .15s' }} />
          </span>
          {on ? L('Đang bật', 'On') : L('Đang tắt', 'Off')}
        </button>
      </div>
      <p style={{ fontSize: 12.5, color: 'var(--c94a3b8)', margin: '8px 0 0', lineHeight: 1.55 }}>
        {L('Khách đang đặt lịch dở dang rồi im lặng (chưa gửi tên, số điện thoại, hoặc chưa trả lời xác nhận), bot sẽ nhắn lại một tin ngắn, đúng chỗ khách đang dừng. Chỉ trên Messenger và Instagram.',
          'When a customer goes quiet mid-booking (no name or phone yet, or no answer to the confirmation), the bot sends one short follow-up that picks up where they stopped. Messenger and Instagram only.')}
      </p>

      {on && s && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(170px, 100%), 1fr))', gap: 12, marginTop: 14 }}>
          <label style={{ display: 'grid', gap: 5 }}>
            <span style={{ ...ui.label, margin: 0 }}>{L('Nhắn lại sau khi khách im lặng', 'Follow up after quiet for')}</span>
            <select value={s.firstAfterMin} onChange={(e) => save({ firstAfterMin: Number(e.target.value) })} style={ui.input}>
              {FIRST.map((m) => <option key={m} value={m}>{minLabel(m)}</option>)}
            </select>
          </label>
          <label style={{ display: 'grid', gap: 5 }}>
            <span style={{ ...ui.label, margin: 0 }}>{L('Lần nhắn thứ 2', 'Second follow-up')}</span>
            <select value={s.secondAfterMin} onChange={(e) => save({ secondAfterMin: Number(e.target.value) })} style={ui.input}>
              {SECOND.map((m) => <option key={m} value={m}>{m === 0 ? L('Không nhắn lần 2', 'None') : L(`${m / 60} giờ sau lần 1`, `${m / 60} h after the first`)}</option>)}
            </select>
          </label>
          <label style={{ display: 'grid', gap: 5 }}>
            <span style={{ ...ui.label, margin: 0 }}>{L('Chỉ nhắn từ', 'Only from')}</span>
            <select value={s.hourFrom} onChange={(e) => save({ hourFrom: Number(e.target.value) })} style={ui.input}>
              {Array.from({ length: 24 }, (_, h) => h).filter((h) => h < s.hourTo).map((h) => <option key={h} value={h}>{hh(h)}</option>)}
            </select>
          </label>
          <label style={{ display: 'grid', gap: 5 }}>
            <span style={{ ...ui.label, margin: 0 }}>{L('Đến', 'Until')}</span>
            <select value={s.hourTo} onChange={(e) => save({ hourTo: Number(e.target.value) })} style={ui.input}>
              {Array.from({ length: 24 }, (_, i) => i + 1).filter((h) => h > s.hourFrom).map((h) => <option key={h} value={h}>{hh(h)}</option>)}
            </select>
          </label>
        </div>
      )}

      {on && words && (
        <div style={{ marginTop: 12, padding: '10px 12px', borderRadius: 10, background: 'rgba(99,102,241,0.10)', border: '1px solid rgba(99,102,241,0.30)', display: 'grid', gap: 10 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--cc7d2fe)' }}>{L('Câu nhắc lần 1 của tiệm', 'Your first reminder')}</div>
          <NudgeWordingFields vi={vi} valueVi={words.messageVi} valueEn={words.messageEn} onChange={setWords} disabled={state === 'saving'} hint={false} />
          {(s?.secondAfterMin ?? 0) > 0 && (<>
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--cc7d2fe)', marginTop: 4 }}>{L('Câu nhắc lần 2 của tiệm', 'Your second reminder')}</div>
            <NudgeWordingFields second vi={vi} valueVi={words2.messageVi} valueEn={words2.messageEn} onChange={setWords2} disabled={state === 'saving'} hint={false} />
          </>)}
          <span style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.5 }}>
            {L('Đã viết câu của tiệm thì bot CHỈ gửi câu của tiệm, đúng nguyên văn — không bao giờ gửi câu mặc định (chữ mờ). Ô nào để trống thì lần nhắc đó, với khách nói tiếng đó, không gửi. Không viết gì cả = dùng câu mặc định.',
              'Once you write your own lines, the bot sends ONLY your words, exactly — never the default (greyed) line. An empty box means that reminder is not sent to customers in that language. Nothing written at all = the default lines.')}
          </span>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="button" disabled={!wordsDirty || state === 'saving'} onClick={() => words && save({ messageVi: words.messageVi.trim(), messageEn: words.messageEn.trim(), messageVi2: words2.messageVi.trim(), messageEn2: words2.messageEn.trim() })}
              style={{ ...ui.primaryBtn, minHeight: 40, padding: '0 16px', opacity: wordsDirty && state !== 'saving' ? 1 : 0.5 }}>
              {L('Lưu câu nhắc', 'Save wording')}
            </button>
          </div>
        </div>
      )}

      <ul style={{ margin: '12px 0 0', paddingLeft: 18, fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.6 }}>
        <li>{L('Không nhắn khi khách đã đặt lịch, khi nhân viên đang trả lời, hoặc khi khách nói đừng nhắn nữa.', 'Never after a booking, never while a staff member is handling the chat, never to someone who asked not to be messaged.')}</li>
        <li>{L('Không nhắn khi khách đã cảm ơn / từ chối / chào tạm biệt (VD "không cần đâu, cảm ơn em"), hoặc bot đã chào khách.', 'Never after the customer said no thanks or goodbye (e.g. "thanks, have a great day"), or after the bot signed off.')}</li>
        <li>{L('Chỉ trong 24 giờ kể từ tin cuối của khách — quy định của Meta để tránh bị khoá trang.', 'Only within 24 hours of the customer’s last message — Meta’s rule, which keeps the Page safe.')}</li>
      </ul>

      <div style={{ marginTop: 8, fontSize: 12, textAlign: 'right', color: state === 'error' ? 'var(--ink-bad)' : state === 'saved' ? 'var(--ink-good)' : 'var(--c94a3b8)' }}>
        {state === 'saving' ? L('Đang lưu…', 'Saving…') : state === 'saved' ? L('Đã lưu', 'Saved') : state === 'error' ? L('Không lưu được', 'Could not save') : ''}
      </div>
    </div>
  );
}
