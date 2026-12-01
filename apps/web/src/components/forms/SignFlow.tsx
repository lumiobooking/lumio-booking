'use client';

/**
 * The client's forms behind one signing link, one after another: the salon's
 * name, a VI / EN switch, each form with its signature, then "all signed".
 *
 * Used full-page at /sign/<token> (a texted link, the check-in iPad) and in a
 * popup over the salon's own screen ("Ký trên máy này") — so the desk never
 * leaves the ticket it was on, and sees it turn ✓ the moment the client signs.
 * No login: the token is the credential.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { PAPER } from './FormRenderer';
import { SignForm } from './SignForm';
import type { Answers, FormLang, TemplatePair } from '../../lib/client-forms';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8005/api';
const INK = '#1f2937';
const SUB = '#6b7280';

export interface SignCtx {
  salon: { name: string; logoUrl: string | null };
  lang: FormLang;
  prefill: { name?: string; phone?: string; email?: string; birthDate?: string };
  /** rt258: what this client answered last time, per form kind (returning clients). */
  previous?: Record<string, { answers: Record<string, unknown>; at: string }>;
  forms: (TemplatePair & { done: boolean })[];
  allDone: boolean;
}

export function SignFlow({ token, embedded, onFinished, onSaved, finishedExtra, langHint }: {
  token: string;
  /** In a popup: no page chrome; tells the opener as soon as everything is signed. */
  embedded?: boolean;
  onFinished?: () => void;
  /** Each form as it is saved — the opener turns its pill ✓ behind the popup. */
  onSaved?: (kind: string) => void;
  /** Extra content on the "all signed" card (the iPad's "hand it back" button). */
  finishedExtra?: React.ReactNode;
  langHint?: FormLang;
}) {
  const [ctx, setCtx] = useState<SignCtx | null>(null);
  const [missing, setMissing] = useState(false);
  const [lang, setLang] = useState<FormLang>(langHint ?? 'en');
  const [done, setDone] = useState<string[]>([]);
  // The form just saved, shown above the next one. Without it the next form
  // opened at the same scroll spot — and every form ends with the same
  // acknowledgements, name and signature box — so it looked like the form had
  // wiped itself without saving.
  const [saved, setSaved] = useState<string | null>(null);
  const top = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!token) return;
    let alive = true;
    fetch(`${API_URL}/public/client-forms/${encodeURIComponent(token)}`, { cache: 'no-store' })
      .then(async (r) => {
        if (!r.ok) throw new Error();
        const c = (await r.json()) as SignCtx;
        if (!alive) return;
        setCtx(c); setLang(langHint ?? c.lang); setDone(c.forms.filter((f) => f.done).map((f) => f.kind));
      })
      .catch(() => alive && setMissing(true));
    return () => { alive = false; };
  }, [token, langHint]);

  const vi = lang === 'vi';
  const todo = useMemo(() => (ctx?.forms ?? []).filter((f) => !done.includes(f.kind)), [ctx, done]);
  const current = todo[0] ?? null;
  const finished = !!ctx && todo.length === 0;

  // Tell the opener once — its handler may re-render us with a new callback.
  const told = useRef(false);
  useEffect(() => {
    if (finished && !told.current) { told.current = true; onFinished?.(); }
  }, [finished, onFinished]);

  const initial = useMemo<Answers>(() => {
    if (!current || !ctx) return {};
    const a: Answers = {};
    // rt258: last visit's answers first (the client only checks and signs), then the
    // record's own name / phone on top. Agreements ('ack') are ticked again every time.
    const prev = ctx.previous?.[current.kind]?.answers ?? {};
    for (const f of current[lang].fields) {
      if (f.type === 'ack' || f.type === 'section' || f.type === 'note') continue;
      const p = (prev as Record<string, unknown>)[f.id];
      if (p !== undefined && p !== null && p !== '') a[f.id] = p as Answers[string];
    }
    for (const f of current[lang].fields) {
      const v = f.prefill ? ctx.prefill[f.prefill] : undefined;
      if (v) a[f.id] = v;
    }
    return a;
  }, [current, ctx, lang]);

  if (missing) {
    return (
      <div style={{ textAlign: 'center', padding: embedded ? '24px 8px' : '80px 8px 0', color: SUB }}>
        <div style={{ fontSize: 40 }}>📋</div>
        <p style={{ fontSize: 16, lineHeight: 1.5 }}>Đường link không còn hiệu lực.<br />This link isn’t valid any more.</p>
      </div>
    );
  }
  if (!ctx) return <div style={{ height: 200, display: 'grid', placeItems: 'center', color: SUB, fontSize: 14 }}>…</div>;

  const head = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {ctx.salon.logoUrl ? <img src={ctx.salon.logoUrl} alt="" style={{ width: 44, height: 44, borderRadius: 12, objectFit: 'cover' }} /> : null}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 18, fontWeight: 800, color: INK }}>{ctx.salon.name}</div>
        {!finished && <div style={{ fontSize: 13, color: SUB }}>{vi ? `Phiếu ${ctx.forms.length - todo.length + 1} / ${ctx.forms.length}` : `Form ${ctx.forms.length - todo.length + 1} of ${ctx.forms.length}`}</div>}
      </div>
      {/* The salon's own forms are written in one language: nothing to switch. */}
      {ctx.forms.some((f) => !f.single) && <div style={{ display: 'flex', border: `1px solid ${PAPER.line}`, borderRadius: 999, overflow: 'hidden' }}>
        {(['vi', 'en'] as FormLang[]).map((l) => (
          <button key={l} type="button" onClick={() => setLang(l)}
            style={{ minHeight: 36, padding: '0 12px', border: 'none', background: lang === l ? PAPER.accent : PAPER.card, color: lang === l ? PAPER.onAccent : INK, fontWeight: 800, fontSize: 13, cursor: 'pointer' }}>
            {l === 'vi' ? 'VI' : 'EN'}
          </button>
        ))}
      </div>}
    </div>
  );

  if (finished) {
    return (
      <div ref={top}>
        {head}
        <div style={{ textAlign: 'center', background: PAPER.card, border: `1px solid ${PAPER.line}`, borderRadius: 18, padding: '32px 20px', color: INK }}>
          <div style={{ fontSize: 48 }}>✅</div>
          <div style={{ fontSize: 20, fontWeight: 800, marginTop: 8 }}>{vi ? 'Cảm ơn bạn! Đã ký xong.' : 'Thank you — all signed.'}</div>
          <p style={{ fontSize: 15, color: SUB, lineHeight: 1.5 }}>{vi ? 'Phiếu đã được lưu. Kỹ thuật viên đã nhận được thông tin của bạn.' : 'Saved. Your therapist has your answers.'}</p>
          {finishedExtra}
        </div>
      </div>
    );
  }

  const tpl = current![lang];
  return (
    <div ref={top} style={{ scrollMarginTop: 12 }}>
      {head}
      {saved && (
        <div role="status" style={{ display: 'flex', gap: 10, alignItems: 'flex-start', background: '#dcfce7', border: '1px solid #86efac', color: '#14532d', borderRadius: 12, padding: '10px 12px', marginBottom: 14, fontSize: 14.5, lineHeight: 1.45 }}>
          <span style={{ fontSize: 18, lineHeight: 1.2 }}>✓</span>
          <span>
            <b>{vi ? `Đã lưu “${saved}”.` : `“${saved}” is saved.`}</b>{' '}
            {vi ? `Còn ${todo.length} phiếu — vui lòng điền tiếp phiếu bên dưới.` : `${todo.length} more to go — please fill in the form below.`}
          </span>
        </div>
      )}
      <h1 style={{ fontSize: 22, fontWeight: 800, margin: '0 0 6px', color: INK }}>{tpl.title}</h1>
      {ctx.previous?.[current!.kind] && (
        <div role="status" style={{ background: '#eef2ff', border: '1px solid #c7d2fe', color: '#312e81', borderRadius: 12, padding: '10px 12px', margin: '0 0 12px', fontSize: 14.5, lineHeight: 1.45 }}>
          {vi
            ? `Đã điền sẵn theo lần trước (${new Date(ctx.previous[current!.kind].at).toLocaleDateString('vi-VN')}). Bạn chỉ cần xem lại, sửa nếu có thay đổi và ký.`
            : `Filled in from your last visit (${new Date(ctx.previous[current!.kind].at).toLocaleDateString('en-US')}). Just check, change anything that's different, and sign.`}
        </div>
      )}
      {tpl.intro && <p style={{ fontSize: 15, color: SUB, lineHeight: 1.5, margin: '0 0 14px' }}>{tpl.intro}</p>}
      <SignForm key={`${current!.kind}:${lang}`} tpl={tpl} initial={initial} palette={PAPER} vi={vi}
        defaultName={ctx.prefill.name ?? ''} nameLabel={vi ? 'Họ tên người ký' : 'Your name'}
        submitLabel={todo.length > 1 ? (vi ? 'Ký & tiếp tục' : 'Sign & continue') : (vi ? 'Ký & lưu' : 'Sign & save')}
        onSubmit={async (answers, signatureData, signedName) => {
          let r: Response;
          try {
            r = await fetch(`${API_URL}/public/client-forms/${encodeURIComponent(token)}`, {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ kind: current!.kind, answers, signatureData, signedName, lang }),
            });
          } catch {
            throw new Error(vi ? 'Mất kết nối — chưa lưu. Vui lòng bấm lại.' : 'No connection — not saved yet. Please tap again.');
          }
          if (!r.ok) {
            const j = await r.json().catch(() => null) as { message?: unknown } | null;
            const m = j && typeof j.message === 'string' ? j.message : Array.isArray(j?.message) ? (j!.message as string[]).join(', ') : '';
            throw new Error(`${vi ? 'Chưa lưu được' : 'Not saved'}${m ? `: ${m}` : ''} (${r.status})`);
          }
          const kind = current!.kind;
          setSaved(tpl.title);
          setDone((d) => [...d, kind]);
          onSaved?.(kind);
          // Back to the top of the next form (or the thank-you card): in the
          // popup the scrolling box is the popup, not the window.
          window.setTimeout(() => {
            if (embedded) { try { top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch { /* old browser */ } }
            else window.scrollTo({ top: 0, behavior: 'smooth' });
          }, 30);
        }} />
    </div>
  );
}
