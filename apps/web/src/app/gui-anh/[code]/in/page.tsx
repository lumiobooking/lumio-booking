'use client';

/**
 * rt675 — /gui-anh/<code>/in: THE SHEET FOR THE COUNTER, ready to print.
 *
 * The counter QR existed, but getting it onto a counter took a team member opening a bare QR picture and a shop owner
 * working out what to do with it. This is one page the team sends as a link: the owner opens it, presses Print, and
 * sticks the sheet at the desk. It carries the shop's name, the code, and three steps in the language of the shop's
 * market. It shows nothing but what the QR itself already gives (the code is the link), and a switched-off or replaced
 * code opens nothing.
 */
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { qrImg } from '../../../../components/feedback/FeedbackFlow';
import { DROP_WORDS, dropLang } from '../../words';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8005/api';

export default function PhotoDropSheet() {
  const { code } = useParams<{ code: string }>();
  const [info, setInfo] = useState<{ salon: string; lang: string } | null>(null);
  const [gone, setGone] = useState('');
  useEffect(() => {
    if (!code) return;
    fetch(`${API_URL}/public/photo-drop/${encodeURIComponent(code)}/info`)
      .then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j?.message || ''); setInfo({ salon: String(j.salon ?? ''), lang: String(j.lang ?? 'vi') }); })
      .catch((e) => setGone(e instanceof Error && e.message ? e.message : 'Mã không còn dùng được.'));
  }, [code]);
  useEffect(() => { if (info) document.title = DROP_WORDS[dropLang(info.lang)].sheetTitle; }, [info]);

  if (gone) return <main style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', padding: 24, fontSize: 16, color: '#475467', background: '#fff' }}>{gone}</main>;
  if (!info) return <main style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', fontSize: 15, color: '#667085', background: '#fff' }}>…</main>;
  const W = DROP_WORDS[dropLang(info.lang)];
  const link = typeof window !== 'undefined' ? `${window.location.origin}/gui-anh/${code}` : '';
  const step = (n: number, text: string) => (
    <div style={{ display: 'flex', gap: 14, alignItems: 'center', textAlign: 'left' }}>
      <span style={{ flex: 'none', width: 44, height: 44, borderRadius: 999, background: '#101828', color: '#fff', display: 'grid', placeItems: 'center', fontSize: 22, fontWeight: 700 }}>{n}</span>
      <span style={{ fontSize: 22, fontWeight: 600, lineHeight: 1.3, color: '#101828' }}>{text}</span>
    </div>
  );
  return (
    <main style={{ minHeight: '100dvh', background: '#fff', color: '#101828', fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', padding: '24px max(16px, env(safe-area-inset-right, 0px)) 24px max(16px, env(safe-area-inset-left, 0px))' }}>
      <style>{'@page { margin: 12mm; } @media print { .no-print { display: none !important; } html, body { background: #fff !important; } }'}</style>
      <div className="no-print" style={{ maxWidth: 640, margin: '0 auto 20px', display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', padding: 14, border: '1px solid #eaecf0', borderRadius: 12, background: '#f5f7fa' }}>
        <span style={{ flex: '1 1 240px', minWidth: 0, fontSize: 15, lineHeight: 1.45, color: '#475467' }}>{W.printHint}</span>
        <button type="button" onClick={() => window.print()} style={{ border: 0, borderRadius: 12, minHeight: 48, padding: '0 22px', fontSize: 16, fontWeight: 700, fontFamily: 'inherit', background: '#2d4fa8', color: '#fff', cursor: 'pointer' }}>{W.print}</button>
      </div>
      <section style={{ maxWidth: 640, margin: '0 auto', border: '3px solid #101828', borderRadius: 24, padding: '32px 28px', display: 'grid', gap: 22, textAlign: 'center', justifyItems: 'center' }}>
        <div style={{ fontSize: 16, fontWeight: 700, letterSpacing: '.1em', textTransform: 'uppercase', color: '#2d4fa8', overflowWrap: 'anywhere' }}>{info.salon}</div>
        <h1 style={{ margin: 0, fontSize: 40, fontWeight: 700, lineHeight: 1.15 }}>{W.sheetTitle}</h1>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={qrImg(link, 1000)} alt={W.sheetTitle} width={300} height={300} style={{ width: 'min(300px, 70vw)', height: 'auto', aspectRatio: '1 / 1' }} />
        <div style={{ display: 'grid', gap: 14, justifySelf: 'stretch', maxWidth: 460, margin: '0 auto' }}>
          {step(1, W.step1)}
          {step(2, W.step2)}
          {step(3, W.step3)}
        </div>
        <div style={{ fontSize: 16, lineHeight: 1.45, color: '#475467', borderTop: '1px solid #eaecf0', paddingTop: 16, justifySelf: 'stretch' }}>{W.face}<br />{W.why}</div>
      </section>
    </main>
  );
}
