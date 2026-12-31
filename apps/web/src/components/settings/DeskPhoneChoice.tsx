'use client';

import { PHONE_MODES, type PhoneMode } from '../../lib/desk-contact';

/** rt752: off / remind / required, one row of three; each salon sets its own. */
export function DeskPhoneChoice({ value, vi, label, onChange }: { value: PhoneMode; vi: boolean; label: string; onChange: (m: PhoneMode) => void }) {
  const on = PHONE_MODES.find((m) => m.key === value) ?? PHONE_MODES[1];
  return (
    <div style={{ padding: '7px 0' }}>
      <div style={{ fontSize: 14, color: 'var(--ce2e8f0)', marginBottom: 8 }}>{label}</div>
      <div role="radiogroup" aria-label={label} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {PHONE_MODES.map((m) => {
          const sel = m.key === value;
          return (
            <button key={m.key} type="button" role="radio" aria-checked={sel} onClick={() => onChange(m.key)}
              style={{ minHeight: 44, padding: '0 16px', borderRadius: 10, border: `1px solid ${sel ? '#6366f1' : 'var(--c334155)'}`, background: sel ? '#6366f1' : 'var(--c0f172a)', color: sel ? '#ffffff' : 'var(--ce2e8f0)', fontFamily: 'inherit', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
              {vi ? m.vi : m.en}
            </button>
          );
        })}
      </div>
      <div style={{ fontSize: 12, color: 'var(--c94a3b8)', marginTop: 6, lineHeight: 1.5 }}>{vi ? on.viHint : on.enHint}</div>
    </div>
  );
}
