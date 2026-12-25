'use client';

/**
 * rt482 — /gui-anh/<code>, opened by the QR on the salon's counter.
 *
 * The team that runs the salon's marketing works online and cannot take
 * photos; the owner cannot be asked for anything that takes skill. So this
 * page asks for one thing, in big letters: pick the photo you just took.
 * The photo goes to the salon's own bin; Lumio sorts and uses it.
 */
import { useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { shrink } from '../../../components/feedback/FeedbackFlow';
import { DROP_WORDS, dropLang, type DropLang } from '../words';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8005/api';
const C = { page: '#f5f7fa', ink: '#101828', mute: '#475467', faint: '#667085', line: '#eaecf0', go: '#067647', goBg: '#ecfdf3', bad: '#b42318', blue: '#2d4fa8' };

export default function PhotoDropPage() {
  const { code } = useParams<{ code: string }>();
  const [salon, setSalon] = useState<string | null>(null);
  // rt675: the page speaks the language of the shop's market
  const [lang, setLang] = useState<DropLang>('vi');
  const [gone, setGone] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(0);
  const [err, setErr] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  // rt677: the browser tab's title in the page's own language (the layout's is Vietnamese)
  useEffect(() => { if (salon !== null) document.title = DROP_WORDS[lang].title; }, [lang, salon]);
  useEffect(() => {
    if (!code) return;
    fetch(`${API_URL}/public/photo-drop/${encodeURIComponent(code)}/info`)
      .then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j?.message || ''); setLang(dropLang(j.lang)); setSalon(String(j.salon ?? '')); })
      .catch((e) => setGone(e instanceof Error && e.message ? e.message : 'Mã không còn dùng được. Hỏi quầy mã mới nhé.'));
  }, [code]);

  async function send(list: File[]) {
    if (!list.length) return;
    setBusy(true); setErr('');
    let ok = 0;
    for (const f of list.slice(0, 10)) {
      try {
        const dataUrl = await shrink(f);
        const r = await fetch(`${API_URL}/public/photo-drop/${encodeURIComponent(code)}/photo`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dataUrl }) });
        if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(lang === 'vi' ? (j?.message || DROP_WORDS.vi.failed) : DROP_WORDS[lang].failed); }
        ok += 1; setSent((n) => n + 1);
      } catch (e) { setErr(e instanceof Error ? e.message : DROP_WORDS[lang].failed); break; }
    }
    setBusy(false);
    if (fileRef.current) fileRef.current.value = '';
    return ok;
  }

  const wrap: React.CSSProperties = { minHeight: '100dvh', background: C.page, color: C.ink, display: 'grid', placeItems: 'center', padding: '24px max(16px, env(safe-area-inset-right, 0px)) 24px max(16px, env(safe-area-inset-left, 0px))' };
  if (gone) return <main style={wrap}><div style={{ maxWidth: 380, textAlign: 'center', fontSize: 16, color: C.mute }}>{gone}</div></main>;
  if (salon === null) return <main style={wrap}><div style={{ fontSize: 15, color: C.faint }}>Đang mở…</div></main>;

  const W = DROP_WORDS[lang];
  return (
    <main style={wrap}>
      <div style={{ width: '100%', maxWidth: 400, display: 'grid', gap: 18, textAlign: 'center' }}>
        <div style={{ display: 'grid', gap: 4 }}>
          <div style={{ fontSize: 13, fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase', color: C.blue }}>{salon}</div>
          <h1 style={{ fontSize: 26, fontWeight: 700, margin: 0, lineHeight: 1.25 }}>{W.title}</h1>
          <p style={{ margin: 0, fontSize: 16, color: C.mute }}>{W.lead}</p>
        </div>

        <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => { const list = Array.from(e.target.files ?? []); void send(list); }} />
        <button type="button" disabled={busy} onClick={() => fileRef.current?.click()}
          style={{ border: 0, borderRadius: 16, padding: '22px 16px', fontSize: 20, fontWeight: 700, fontFamily: 'inherit', background: C.blue, color: '#fff', cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1 }}>
          {busy ? W.sending : sent ? W.more : W.choose}
        </button>

        {sent > 0 && <div style={{ background: C.goBg, color: C.go, borderRadius: 12, padding: '12px 14px', fontSize: 16, fontWeight: 600 }}>{W.sent(sent)}</div>}
        {err && <div style={{ color: C.bad, fontSize: 15 }}>{err}</div>}

        <div style={{ display: 'grid', gap: 6, textAlign: 'left', fontSize: 14, color: C.mute, borderTop: `1px solid ${C.line}`, paddingTop: 14 }}>
          <b style={{ color: C.ink }}>{W.tipsTitle}</b>
          {W.tips.map((t) => <span key={t}>• {t}</span>)}
        </div>
      </div>
    </main>
  );
}
