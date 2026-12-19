'use client';

/**
 * rt496 — Kho ảnh, video của tiệm, in the Marketing & AI menu. The same bin as
 * Tự động đăng bài, without the plan and the settings. Its route stays under
 * /salon/office so the AI office switch gates it the same way.
 *
 * rt530: "Kho & dựng" — the two screens that make posts out of this stock
 * (designing pictures, the AI video) are one tap away from here.
 */
import { AutopilotScreen } from '../../../../components/office/AutopilotScreen';

const link = { fontSize: 13, fontWeight: 600, padding: '6px 12px', borderRadius: 9, border: '1px solid var(--line)', textDecoration: 'none', color: 'inherit' } as const;

export default function LibraryPage() {
  return (
    <>
      <div style={{ position: 'fixed', right: 'max(16px, env(safe-area-inset-right, 0px))', bottom: 'calc(16px + env(safe-area-inset-bottom, 0px))', zIndex: 20, display: 'flex', gap: 6, background: 'var(--c111827)', padding: 6, borderRadius: 12, border: '1px solid var(--line)', boxShadow: '0 4px 14px rgba(0,0,0,.12)' }}>
        <a href="/salon/office/studio" style={link}>🖼 Thiết kế ảnh</a>
        <a href="/salon/office/video" style={link}>🎬 Dựng video AI</a>
      </div>
      <AutopilotScreen binOnly />
    </>
  );
}
