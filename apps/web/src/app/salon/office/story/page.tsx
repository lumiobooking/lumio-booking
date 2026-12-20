'use client';

/**
 * Văn phòng AI › Chia sẻ story (rt336, built to the mockup's "Chia sẻ story").
 *
 * A 9:16 picture of the salon's AI office to post on Facebook / Instagram /
 * TikTok stories — "10 AI staff working for my salon". It shows the office
 * and the team, never money, counts or a client's name. The owner records it
 * with the phone's own screen recorder (the browser cannot film its own page)
 * and shares the booking link with it.
 */

import { useEffect, useState } from 'react';
import { SalonShell } from '../../../../components/SalonShell';
import { useAuth } from '../../../../lib/auth';
import { apiFetch } from '../../../../lib/api';
import { OfficeScene } from '../../../../components/office/OfficeScene';
import { useTeam, useVi } from '../../../../components/office/OfficeKit';

export default function OfficeStoryPage() {
  return <SalonShell><Inner /></SalonShell>;
}

function Inner() {
  const { token, user } = useAuth();
  const { vi, L } = useVi();
  const { team } = useTeam();
  const [slug, setSlug] = useState<string | null>(null);
  const [logo, setLogo] = useState(true);
  const [caption, setCaption] = useState('');
  const [full, setFull] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const salon = user?.tenantName || '';

  useEffect(() => {
    if (!token) return;
    apiFetch<{ slug?: string } | null>('/me/tenant', { token, quiet: true }).then((t) => setSlug(t?.slug ?? null)).catch(() => undefined);
  }, [token]);
  useEffect(() => { if (team && !caption) setCaption(L(`${team.agents.length} nhân viên AI đang làm cho tiệm mình`, `${team.agents.length} AI staff working for us`)); }, [team, caption, L]);

  const link = slug ? `${typeof window !== 'undefined' ? window.location.origin : 'https://lumiobooking.com'}/${slug}` : '';
  const share = async () => {
    const text = `${caption}${link ? ` — ${L('đặt lịch', 'book')}: ${link}` : ''}`;
    try {
      if (navigator.share) { await navigator.share({ title: salon, text, url: link || undefined }); return; }
    } catch { return; }
    try { await navigator.clipboard.writeText(text); setNote(L('Đã chép lời và link đặt lịch.', 'Caption and booking link copied.')); }
    catch { setNote(text); }
  };

  if (!team) return <div style={{ color: 'var(--c94a3b8)' }}>{L('Đang mở…', 'Opening…')}</div>;
  const live = { agents: team.agents, waiting: 0, lowStock: 0, appointmentsToday: 0, salonName: salon, timeText: new Date().toLocaleTimeString(vi ? 'vi-VN' : 'en-US', { hour: '2-digit', minute: '2-digit' }) };

  const frame = (w: number) => (
    <div style={{ width: w, height: Math.round(w * 16 / 9), position: 'relative', overflow: 'hidden', borderRadius: full ? 0 : 28, background: 'linear-gradient(180deg, #EEF0F4, #E3E7EE)', boxShadow: full ? 'none' : '0 12px 40px rgba(16,24,40,.25)' }}>
      <style dangerouslySetInnerHTML={{ __html: '@keyframes storyPan{0%,100%{transform:translateX(0)}50%{transform:translateX(-38%)}}@media (prefers-reduced-motion:reduce){.story-pan{animation:none!important}}' }} />
      <div className="story-pan" style={{ position: 'absolute', left: -w * 0.35, top: w * 0.2, width: w * 2.5, animation: 'storyPan 15s ease-in-out infinite' }}>
        <OfficeScene industry={team.industry} live={live} steps={false} vi={vi} hideNumbers />
      </div>
      {logo && (
        <div style={{ position: 'absolute', left: 14, top: 14, right: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ width: 32, height: 32, borderRadius: 10, background: '#5B3FD9', color: '#fff', fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 13 }}>{initials(salon)}</span>
          <strong style={{ color: '#1F2430', fontSize: 15, textShadow: '0 1px 0 rgba(255,255,255,.8)' }}>{salon}</strong>
        </div>
      )}
      <div style={{ position: 'absolute', left: 14, right: 14, bottom: 46, padding: '12px 14px', borderRadius: 14, background: 'rgba(255,255,255,.94)', color: '#1F2430', fontWeight: 700, fontSize: 18, textAlign: 'center', lineHeight: 1.35, boxShadow: '0 6px 20px rgba(16,24,40,.12)' }}>
        {caption}
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 16, textAlign: 'center', fontSize: 12, color: '#6B7280' }}>{L('Làm bằng Lumio', 'Made with Lumio')}{link ? ` · ${link.replace(/^https?:\/\//, '')}` : ''}</div>
    </div>
  );

  return (
    <div style={{ maxWidth: 820, margin: '0 auto' }}>
      <h1 style={{ margin: '0 0 4px', fontSize: 22, color: 'var(--ce2e8f0)' }}>{L('Chia sẻ story', 'Share a story')}</h1>
      <p style={{ margin: '0 0 16px', color: 'var(--c94a3b8)', fontSize: 14 }}>{L('Khoe văn phòng AI của tiệm, không lộ số liệu hay tên khách.', 'Show off your AI office — no numbers, no client names.')}</p>
      <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div style={{ margin: '0 auto' }}>{frame(300)}</div>
        <div style={{ flex: '1 1 280px', minWidth: 0, display: 'grid', gap: 12 }}>
          <div style={{ border: '1px solid var(--line)', borderRadius: 16, padding: 14, background: 'var(--c111827)', display: 'grid', gap: 12 }}>
            <Row label={L('Che doanh thu, số tiền, số đếm', 'Hide revenue, money and counts')} on disabled />
            <Row label={L('Che tên, số điện thoại khách', 'Hide client names and phones')} on disabled />
            <Row label={L('Gắn logo tiệm', 'Show the salon name')} on={logo} onChange={setLogo} />
            <label style={{ display: 'grid', gap: 6, fontSize: 14, color: 'var(--ce2e8f0)' }}>
              {L('Dòng chữ trên story', 'Caption')}
              <input value={caption} maxLength={80} onChange={(e) => setCaption(e.target.value)} style={{ padding: '10px 12px', borderRadius: 10, border: '1px solid var(--c334155)', background: 'var(--c0f172a)', color: 'var(--ce2e8f0)', fontSize: 15 }} />
            </label>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button type="button" onClick={() => setFull(true)} style={{ flex: 1, minHeight: 48, borderRadius: 12, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--ce2e8f0)', fontWeight: 700, fontSize: 15, cursor: 'pointer' }}>{L('Quay 15 giây', 'Record 15 s')}</button>
            <button type="button" onClick={share} style={{ flex: 1, minHeight: 48, borderRadius: 12, border: 0, background: '#5B3FD9', color: '#fff', fontWeight: 700, fontSize: 15, cursor: 'pointer' }}>{L('Chia sẻ lên story', 'Share to story')}</button>
          </div>
          {note && <div role="status" style={{ fontSize: 13, color: 'var(--c86efac)', overflowWrap: 'anywhere' }}>{note}</div>}
          <div style={{ fontSize: 13, color: 'var(--c94a3b8)', lineHeight: 1.6 }}>
            {L('Cách quay: bấm "Quay 15 giây", rồi bật Ghi màn hình của điện thoại (iPhone: vuốt mở Trung tâm điều khiển → nút ghi; Android: thanh thông báo → Ghi màn hình). Quay khoảng 15 giây rồi đăng lên story kèm link đặt lịch.',
              'To record: tap "Record 15 s", then start your phone\'s screen recorder (iPhone: Control Centre → record; Android: quick settings → Screen record). Record about 15 seconds, then post it with your booking link.')}
          </div>
        </div>
      </div>

      {full && (
        <div role="dialog" aria-modal="true" onClick={() => setFull(false)} style={{ position: 'fixed', inset: 0, zIndex: 1000, background: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          {frame(Math.min(typeof window !== 'undefined' ? window.innerWidth : 390, (typeof window !== 'undefined' ? window.innerHeight : 844) * 9 / 16))}
          <div style={{ position: 'fixed', top: 'calc(env(safe-area-inset-top, 0px) + 8px)', left: 0, right: 0, textAlign: 'center', fontSize: 12, color: 'rgba(255,255,255,.6)' }}>{L('Chạm để thoát', 'Tap to close')}</div>
        </div>
      )}
    </div>
  );
}

function Row({ label, on, onChange, disabled }: { label: string; on: boolean; onChange?: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 15, color: 'var(--ce2e8f0)', cursor: disabled ? 'default' : 'pointer' }}>
      <span style={{ flex: 1 }}>{label}</span>
      <input type="checkbox" checked={on} disabled={disabled} onChange={(e) => onChange?.(e.target.checked)} style={{ width: 20, height: 20, accentColor: '#10A37F' }} />
    </label>
  );
}

function initials(name: string): string {
  const w = String(name || 'AI').trim().split(/\s+/).filter(Boolean);
  return ((w[0]?.[0] ?? 'A') + (w[1]?.[0] ?? '')).toUpperCase();
}
