'use client';

/**
 * rt270b — the "saved answers only" switch, one tap away in the Inbox header.
 * Owners flip it during the day (busy afternoon: saved answers only; a quiet
 * evening: the AI answers freely). Saves at once — no "Lưu" step. Owner /
 * manager / Lumio only; the API refuses anyone else and scopes it to the salon.
 */
import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../lib/auth';

export function AnswersOnlyQuick({ vi }: { vi: boolean }) {
  const { token } = useAuth();
  const [on, setOn] = useState<boolean | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const v = await apiFetch<{ brain: { channels: { chat: { answersOnly?: boolean } } }; canEdit: boolean }>('/ai-brain/settings', { token, quiet: true });
      setOn(v.brain.channels.chat.answersOnly === true);
      setCanEdit(v.canEdit);
    } catch { setOn(null); }
  }, [token]);
  useEffect(() => { void load(); }, [load]);

  if (on === null) return null;
  const flip = async () => {
    if (!token || !canEdit || busy) return;
    setBusy(true); setErr(null);
    try {
      const b = await apiFetch<{ channels: { chat: { answersOnly?: boolean } } }>('/ai-brain/answers-only', { token, method: 'PATCH', body: { on: !on } });
      setOn(b.channels.chat.answersOnly === true);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const title = on
    ? (vi ? 'Bot chỉ gửi đúng 1 câu trả lời đã lưu, nguyên văn; không khớp thì im. Bấm để cho AI tự trả lời lại.' : 'The bot sends one saved answer word for word, or nothing. Tap to let the AI answer again.')
    : (vi ? 'AI đang tự trả lời. Bấm để chỉ gửi câu trả lời đã lưu (AI không tự viết).' : 'The AI writes its own replies. Tap for saved answers only.');
  return (
    <button type="button" role="switch" aria-checked={on} disabled={!canEdit || busy} onClick={flip} title={err ?? title}
      style={{ height: 36, padding: '0 14px', borderRadius: 10, border: `1px solid ${on ? 'var(--ink-good)' : 'var(--line-strong)'}`, background: 'transparent', color: 'var(--ce2e8f0)', fontSize: 13.5, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap', cursor: canEdit ? 'pointer' : 'default', opacity: busy ? 0.6 : 1 }}>
      <span style={{ width: 8, height: 8, borderRadius: '50%', background: on ? 'var(--ink-good)' : 'var(--c94a3b8)' }} />
      {vi ? (on ? 'Chỉ câu đã lưu: bật' : 'Chỉ câu đã lưu: tắt') : (on ? 'Saved answers only: on' : 'Saved answers only: off')}
    </button>
  );
}
