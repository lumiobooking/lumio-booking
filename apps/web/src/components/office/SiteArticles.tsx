'use client';

/**
 * rt413 — "BÀI VIẾT WEBSITE" (built to the approved board).
 *
 * One strip of settings (which days, what hour, language, review or not), the
 * week as seven columns, the published list as a plain table; one article
 * opens as it will read on the site, with what was checked and what the owner
 * can do. Every change is the owner's; the server refuses anything else.
 */

import { type CSSProperties, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '../../lib/auth';
import { apiFetch } from '../../lib/api';
import { useIsMobile } from '../../lib/responsive';
import { useVi } from './OfficeKit';

interface Brief { id: string; status: string; topic: string; title: string | null; scheduledAt: string; image: string | null; images: number; publishedAt: string | null; wpUrl: string | null; error: string | null; late: boolean; long?: boolean; keyword?: string | null; category?: string | null; words?: number | null; plannedTitle?: string | null; writing?: boolean }
interface PlanItem { id: string; keyword: string; title: string; category: string; status: 'todo' | 'used' }
interface View {
  canChange: boolean; settings: { on: boolean; days: boolean[]; hour: string; lang: 'en' | 'vi'; auto: boolean };
  site: { state: 'no_key' | 'waiting' | 'quiet' | 'ok'; siteUrl: string | null; version: string | null; seenAt: string | null };
  timezone: string; today: string; monday: string; days: { day: string; on: boolean; items: Brief[] }[]; published: Brief[]; media: { photos: number; videos: number };
  plan: { items: PlanItem[]; madeAt: string | null; todo: number }; stock: boolean;
  brief?: Brief; needsBrief?: boolean; briefReady?: boolean;
  industry?: { count: number; clusters: { name: string; count: number }[] };
}
interface Brief { about: string; offers: string[]; audience: string; area: string; reach: 'local' | 'wide'; contactUrl: string | null }
interface Full extends Brief { canChange: boolean; metaDescription: string; intro: string; qa: { q: string; a: string }[]; imageList: { url: string; alt: string }[]; checks: { ok: boolean; label: string }[]; salon: string; pinged?: string | null; html?: string; outline?: string[]; seoTitle?: string }

const INK = '#1b2540', SOFT = '#5b6783', MUTE = '#6b7791', LINE = '#dde3ee', HAIR = '#e6eaf2', PRI = '#5548e0';
const WD = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const WDN = ['thứ Hai', 'thứ Ba', 'thứ Tư', 'thứ Năm', 'thứ Sáu', 'thứ Bảy', 'Chủ nhật'];
const WDT = ['Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ nhật'];
const addDays = (k: string, n: number) => { const d = new Date(`${k}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dm = (k: string) => `${Number(k.slice(8, 10))}/${Number(k.slice(5, 7))}`;

const panel: CSSProperties = { background: '#fff', border: `1px solid ${LINE}`, borderRadius: 8, minWidth: 0 };
const lab: CSSProperties = { fontSize: 11, fontWeight: 600, color: MUTE, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 };
const pri: CSSProperties = { minHeight: 36, padding: '0 14px', borderRadius: 7, border: '1px solid #4a3fd0', background: PRI, color: '#fff', fontSize: 13, fontWeight: 600, cursor: 'pointer' };
const sec: CSSProperties = { minHeight: 36, padding: '0 12px', borderRadius: 7, border: '1px solid #cfd6e4', background: '#fff', color: INK, fontSize: 13, fontWeight: 500, cursor: 'pointer' };
const lnk: CSSProperties = { background: 'none', border: 0, padding: 0, color: '#4a3fd0', fontSize: 13, fontWeight: 500, textDecoration: 'underline', textUnderlineOffset: 2, cursor: 'pointer', minHeight: 32, textAlign: 'left' };
const dot = (c: string): CSSProperties => ({ width: 8, height: 8, borderRadius: '50%', background: c, flex: 'none', display: 'inline-block' });

function Seg<T extends string>({ value, options, onPick, disabled }: { value: T; options: [T, string][]; onPick: (v: T) => void; disabled?: boolean }) {
  return (
    <div style={{ display: 'inline-flex', border: '1px solid #cfd6e4', borderRadius: 6, overflow: 'hidden' }}>
      {options.map(([v, t], i) => (
        <button key={v} type="button" disabled={disabled} aria-pressed={value === v} onClick={() => onPick(v)}
          style={{ minHeight: 32, padding: '0 11px', border: 0, borderRight: i < options.length - 1 ? '1px solid #cfd6e4' : 0, background: value === v ? '#eceafd' : '#fff', color: value === v ? '#3a2fc0' : SOFT, fontSize: 13, fontWeight: value === v ? 600 : 500, cursor: disabled ? 'default' : 'pointer' }}>{t}</button>
      ))}
    </div>
  );
}

function statusOf(b: Brief, L: (v: string, e: string) => string): [string, string] {
  if (b.status === 'published') return [L('Đã đăng', 'Published'), '#1f9d55'];
  if (b.status === 'approved') return [L('Đã duyệt, chờ giờ đăng', 'Approved'), '#2563eb'];
  if (b.status === 'failed') return [L('Website báo lỗi', 'Failed'), '#b42318'];
  if (b.status === 'planned' && b.writing) return [L('Máy đang viết', 'Writing'), '#5548e0'];
  if (b.status === 'draft') return [b.late ? L('Quá giờ, chưa duyệt', 'Late, not approved') : L('Chờ anh/chị duyệt', 'Waiting for you'), '#d9822b'];
  return [L('Đã lên lịch', 'Planned'), '#9aa5bd'];
}

export function SiteArticles() {
  const { token } = useAuth();
  const { L } = useVi();
  const phone = useIsMobile();
  const [v, setV] = useState<View | null>(null);
  const [week, setWeek] = useState<string | null>(null);
  const [open, setOpen] = useState<Full | null>(null);
  const [edit, setEdit] = useState<{ title: string; intro: string; qa: { q: string; a: string }[] } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [reset, setReset] = useState<'vi' | 'en' | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [kw, setKw] = useState<{ keyword: string; title: string; category: string } | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [ind, setInd] = useState<string | null>(null);
  const [bf, setBf] = useState<{ about: string; offers: string; audience: string; area: string; reach: 'local' | 'wide'; contactUrl: string } | null>(null);

  const load = useCallback(async (w?: string | null) => {
    if (!token) return;
    try { setV(await apiFetch<View>(`/ai-office/site-articles${w ? `?week=${w}` : ''}`, { token, quiet: true } as never)); }
    catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'Lỗi' }); }
  }, [token]);
  useEffect(() => { void load(week); }, [load, week]);
  // A long article takes a minute or three: the screen asks again instead of waiting on one request.
  const openId = open?.id, openWriting = !!open?.writing;
  useEffect(() => {
    if (!token || !openId || !openWriting) return;
    const t = setInterval(() => { apiFetch<Full>(`/ai-office/site-articles/${openId}`, { token, quiet: true } as never).then((r) => setOpen((cur) => (cur && cur.id === r.id ? r : cur))).catch(() => undefined); }, 5000);
    return () => clearInterval(t);
  }, [token, openId, openWriting]);

  const act = async <T,>(key: string, fn: () => Promise<T>, done?: string): Promise<T | null> => {
    setBusy(key); setMsg(null);
    try { const r = await fn(); if (done) setMsg({ ok: true, text: done }); return r; }
    catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : L('Có lỗi, thử lại.', 'Something went wrong.') }); return null; }
    finally { setBusy(null); }
  };
  const post = <T,>(path: string, body?: unknown) => apiFetch<T>(`/ai-office/site-articles${path}`, { token, method: 'POST', body: body ?? {} });
  const setSettings = (patch: Record<string, unknown>) => act('set', async () => { setV(await post<View>('/settings', patch)); if (week) await load(week); });
  const openArticle = (id: string) => act(id, async () => { setEdit(null); setOpen(await apiFetch<Full>(`/ai-office/site-articles/${id}`, { token, quiet: true } as never)); });

  if (!v) return <div style={{ ...panel, padding: 20, color: INK }}>{msg?.text ?? L('Đang tải…', 'Loading…')}</div>;
  const s = v.settings, can = v.canChange, items = v.plan?.items ?? [];
  const picked = WDN.filter((_, i) => s.days[i]);
  const siteLine = v.site.state === 'ok' ? L(`${(v.site.siteUrl ?? '').replace(/^https:\/\//, '')} đã nối`, 'connected')
    : v.site.state === 'quiet' ? L('Website lâu chưa hỏi Lumio. Kiểm tra plugin Lumio còn bật trên WordPress.', 'The site has been quiet.')
    : v.site.state === 'waiting' ? L('Đã có khoá, đang chờ website hỏi Lumio lần đầu.', 'Waiting for the site.') : L('Chưa nối website WordPress.', 'No WordPress site connected.');
  const wrap: CSSProperties = { background: '#eef2f8', color: INK, borderRadius: 10, padding: phone ? '16px max(12px, env(safe-area-inset-right, 0px)) 20px max(12px, env(safe-area-inset-left, 0px))' : 24, display: 'grid', gap: 14, minWidth: 0, fontSize: 14 };

  // ------------------------------------------------------------------ one article
  if (open) {
    const [st, col] = statusOf(open, L);
    const editable = open.canChange && ['draft', 'approved', 'failed'].includes(open.status);
    const when = new Date(open.scheduledAt);
    const refresh = (r: Full | null) => { if (r) { setOpen(r); setEdit(null); void load(week); } };
    return (
      <div style={wrap}>
        <div><button type="button" style={lnk} onClick={() => { setOpen(null); setEdit(null); void load(week); }}>‹ {L('Về lịch đăng', 'Back to the schedule')}</button></div>
        {msg && <div role="status" style={{ ...panel, padding: '10px 14px', borderColor: msg.ok ? '#a7f3d0' : '#fecaca', background: msg.ok ? '#f0fdf4' : '#fef2f2', color: msg.ok ? '#065f46' : '#991b1b' }}>{msg.text}</div>}
        <div style={{ display: 'grid', gridTemplateColumns: phone ? 'minmax(0,1fr)' : 'minmax(0,1fr) 340px', gap: 14, alignItems: 'start' }}>
          <div style={{ ...panel, overflow: 'hidden' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderBottom: `1px solid ${HAIR}`, background: '#f8fafd' }}>
              <span style={{ flex: 1, minWidth: 0, minHeight: 26, border: `1px solid ${LINE}`, borderRadius: 13, background: '#fff', fontSize: 12, color: SOFT, display: 'flex', alignItems: 'center', padding: '0 12px', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>{open.wpUrl ?? `${(v.site.siteUrl ?? L('website của tiệm', 'your site')).replace(/^https:\/\//, '')}/…`}</span>
              <span style={{ fontSize: 12, color: MUTE, whiteSpace: 'nowrap' }}>{open.status === 'published' ? L('Đã đăng', 'Published') : L('Bản xem trước', 'Preview')}</span>
            </div>
            {open.status === 'planned' ? (
              <div style={{ padding: 22, color: SOFT, lineHeight: 1.6 }}>
                {open.long && <div style={{ fontSize: 16, fontWeight: 600, color: INK, marginBottom: 6 }}>{open.plannedTitle ?? open.topic}</div>}
                {open.writing ? L('Máy đang viết bài dài này (thường 1–3 phút). Trang tự cập nhật khi viết xong, anh/chị không cần chờ ở đây.', 'Writing this long article (usually 1–3 minutes). This page updates by itself.')
                  : open.error ?? L(`Máy sẽ viết bài về "${open.topic}" trước giờ đăng 2 ngày.`, `Will be written about "${open.topic}" two days before.`)}
                {open.long && !open.writing && open.canChange && <div style={{ marginTop: 12 }}><button type="button" style={sec} disabled={!!busy} onClick={() => void act('re', () => post<Full>(`/${open.id}/rewrite`)).then((r) => { if (r) setOpen(r); })}>{open.error ? L('Viết lại', 'Try again') : L('Viết ngay bây giờ', 'Write it now')}</button></div>}
              </div>
            ) : edit ? (
              <div style={{ padding: 18, display: 'grid', gap: 10 }}>
                <label style={lab}>{L('Tiêu đề', 'Title')}<input value={edit.title} maxLength={90} onChange={(e) => setEdit({ ...edit, title: e.target.value })} style={{ display: 'block', width: '100%', boxSizing: 'border-box', minHeight: 40, marginTop: 4, padding: '8px 10px', border: '1px solid #cfd6e4', borderRadius: 6, fontSize: 15, fontFamily: 'inherit', color: INK, textTransform: 'none', letterSpacing: 0, fontWeight: 400 }} /></label>
                <label style={lab}>{L('Đoạn mở đầu', 'Opening')}<textarea value={edit.intro} maxLength={600} onChange={(e) => setEdit({ ...edit, intro: e.target.value })} style={{ display: 'block', width: '100%', boxSizing: 'border-box', minHeight: 90, marginTop: 4, padding: '8px 10px', border: '1px solid #cfd6e4', borderRadius: 6, fontSize: 15, fontFamily: 'inherit', color: INK, textTransform: 'none', letterSpacing: 0, fontWeight: 400 }} /></label>
                {edit.qa.map((x, i) => (
                  <div key={i} style={{ display: 'grid', gap: 4, borderTop: `1px solid ${HAIR}`, paddingTop: 10 }}>
                    <input aria-label={L('Câu hỏi', 'Question')} value={x.q} maxLength={140} onChange={(e) => setEdit({ ...edit, qa: edit.qa.map((y, j) => (j === i ? { ...y, q: e.target.value } : y)) })} style={{ minHeight: 38, padding: '6px 10px', border: '1px solid #cfd6e4', borderRadius: 6, fontSize: 14, fontWeight: 600, fontFamily: 'inherit', color: INK }} />
                    <textarea aria-label={L('Câu trả lời', 'Answer')} value={x.a} maxLength={420} onChange={(e) => setEdit({ ...edit, qa: edit.qa.map((y, j) => (j === i ? { ...y, a: e.target.value } : y)) })} style={{ minHeight: 64, padding: '6px 10px', border: '1px solid #cfd6e4', borderRadius: 6, fontSize: 14, fontFamily: 'inherit', color: INK }} />
                  </div>
                ))}
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" style={pri} disabled={busy === 'edit'} onClick={() => void act('edit', () => post<Full>(`/${open.id}/edit`, edit), L('Đã lưu. Bài quay về "chờ duyệt".', 'Saved.')).then(refresh)}>{L('Lưu', 'Save')}</button>
                  <button type="button" style={sec} onClick={() => setEdit(null)}>{L('Thôi', 'Cancel')}</button>
                </div>
              </div>
            ) : open.long && open.html ? (
              <article className="lm-long" style={{ padding: phone ? '18px 16px' : '22px 28px', fontFamily: "Georgia, 'Times New Roman', serif", color: '#222', minWidth: 0 }}>
                <style dangerouslySetInnerHTML={{ __html: `.lm-long h2{font-size:21px;line-height:1.3;margin:24px 0 8px}.lm-long h3{font-size:17px;margin:18px 0 4px}.lm-long p,.lm-long li{font-size:15px;line-height:1.7;margin:0 0 10px}.lm-long ul{padding-left:20px;margin:0 0 10px}.lm-long table{border-collapse:collapse;width:100%;margin:10px 0 14px;font-size:14px;font-family:inherit}.lm-long th,.lm-long td{border:1px solid #d9dee8;padding:7px 10px;text-align:left;vertical-align:top}.lm-long th{background:#f5f7fb}.lm-long figure{margin:14px 0}.lm-long img{width:100%;max-height:340px;object-fit:cover;border-radius:4px;display:block}.lm-long figcaption{font-size:12px;color:#6b7791;margin-top:5px}.lm-long a{color:#4a3fd0;overflow-wrap:anywhere}.lm-long .lm-scroll{overflow-x:auto}` }} />
                <h2 style={{ fontSize: 26, lineHeight: 1.25, margin: '0 0 6px', fontWeight: 700 }}>{open.title}</h2>
                <div style={{ fontSize: 12, color: MUTE, marginBottom: 12 }}>{open.salon}{open.category ? ` · ${open.category}` : ''}{open.words ? ` · ${open.words.toLocaleString('en-US')} ${L('từ', 'words')}` : ''}</div>
                {open.imageList[0] && <figure style={{ margin: '0 0 14px' }}><img src={open.imageList[0].url} alt={open.imageList[0].alt} /><figcaption>{L('Ảnh đại diện. Chú thích: ', 'Featured image. Alt: ')}{open.imageList[0].alt}</figcaption></figure>}
                {/* the server's own escaped rendering of the article (seo-article.ts renderLong) — the same HTML the website receives */}
                <div className="lm-scroll" dangerouslySetInnerHTML={{ __html: open.html }} />
              </article>
            ) : (
              <article style={{ padding: phone ? '18px 16px' : '22px 28px', fontFamily: "Georgia, 'Times New Roman', serif", color: '#222' }}>
                <h2 style={{ fontSize: 24, lineHeight: 1.25, margin: '0 0 6px', fontWeight: 700 }}>{open.title}</h2>
                <div style={{ fontFamily: 'inherit', fontSize: 12, color: MUTE, marginBottom: 12 }}>{open.salon}</div>
                {open.imageList[0] && <figure style={{ margin: '0 0 14px' }}><img src={open.imageList[0].url} alt={open.imageList[0].alt} style={{ width: '100%', maxHeight: 300, objectFit: 'cover', borderRadius: 4, display: 'block' }} /><figcaption style={{ fontSize: 12, color: MUTE, marginTop: 5 }}>{L('Chú thích ảnh: ', 'Alt text: ')}{open.imageList[0].alt}</figcaption></figure>}
                <p style={{ fontSize: 15, lineHeight: 1.65, margin: '0 0 8px' }}>{open.intro}</p>
                {open.qa.map((x) => (<div key={x.q}><h3 style={{ fontSize: 18, margin: '16px 0 4px' }}>{x.q}</h3><p style={{ fontSize: 15, lineHeight: 1.65, margin: '0 0 8px' }}>{x.a}</p></div>))}
              </article>
            )}
          </div>
          <div style={{ display: 'grid', gap: 14, minWidth: 0 }}>
            <div style={{ ...panel, padding: '14px 16px' }}>
              <div style={lab}>{open.status === 'published' ? L('Đã đăng lúc', 'Published') : L('Đăng lúc', 'Publishes')}</div>
              <div style={{ fontSize: 15, fontWeight: 600 }}>{(open.publishedAt ? new Date(open.publishedAt) : when).toLocaleString('vi-VN', { weekday: 'long', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: v.timezone })}</div>
              <div style={{ fontSize: 13, color: MUTE, display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}><span style={dot(col)} />{st}</div>
              {open.error && <div style={{ fontSize: 13, color: '#991b1b', marginTop: 8, lineHeight: 1.45 }}>{open.error}</div>}
              {open.status === 'published' && open.wpUrl && <div style={{ marginTop: 10 }}><a href={open.wpUrl} target="_blank" rel="noreferrer" style={{ ...lnk, display: 'inline-flex', alignItems: 'center' }}>{L('Mở trên website', 'Open on the site')}</a></div>}
              {editable && !edit && (
                <>
                  <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                    {open.status !== 'approved' && <button type="button" style={pri} disabled={!!busy} onClick={() => void act('ok', () => post<Full>(`/${open.id}/approve`), L('Đã duyệt. Bài sẽ đăng đúng giờ.', 'Approved.')).then(refresh)}>{L('Duyệt bài này', 'Approve')}</button>}
                    <button type="button" style={sec} disabled={!!busy} onClick={() => void act('now', () => post<Full>(`/${open.id}/approve`, { now: true })).then((r) => { if (r) { setMsg({ ok: r.pinged === 'sent', text: r.pinged === 'sent' ? L('Đã báo website lấy bài. Một lát nữa bài sẽ hiện trên website.', 'The site was told to collect it.') : r.pinged === 'no_site' ? L('Đã duyệt, nhưng chưa có website nào nối với tiệm này nên bài chưa lên được. Dán khoá của tiệm này vào plugin Lumio trên WordPress (Lumio Booking › Settings) rồi bấm Save.', 'Approved, but no website is connected to this business yet.') : L('Đã duyệt. Website sẽ tự lấy bài trong vòng một giờ (Lumio chưa gọi được website ngay).', 'Approved. The site will collect it within the hour.') }); refresh(r); } })}>{L('Đăng ngay', 'Publish now')}</button>
                  </div>
                  <div style={{ display: 'flex', gap: 14, marginTop: 10, flexWrap: 'wrap' }}>
                    <button type="button" style={lnk} onClick={() => setEdit({ title: open.title ?? '', intro: open.intro, qa: open.qa })}>{L('Sửa chữ', 'Edit')}</button>
                    <button type="button" style={lnk} disabled={!!busy} onClick={() => void act('re', () => post<Full>(`/${open.id}/rewrite`), open.long ? undefined : L('Đã viết lại.', 'Rewritten.')).then(refresh)}>{busy === 're' ? L('Đang viết…', 'Writing…') : L('Viết lại', 'Rewrite')}</button>
                    <button type="button" style={{ ...lnk, color: '#b42318' }} disabled={!!busy} onClick={() => void act('drop', () => post<View>(`/${open.id}/drop`)).then((r) => { if (r) { setOpen(null); setV(r); void load(week); } })}>{L('Bỏ bài', 'Drop')}</button>
                  </div>
                </>
              )}
            </div>
            {open.long && open.status !== 'planned' && (
              <div style={{ ...panel, padding: '12px 16px', fontSize: 13, lineHeight: 1.5, display: 'grid', gap: 8 }}>
                <div><div style={lab}>{L('Từ khoá chính', 'Keyword')}</div>{open.keyword}</div>
                <div><div style={lab}>{L('Tiêu đề trên Google', 'SEO title')}</div>{open.seoTitle}</div>
                <div><div style={lab}>{L('Mô tả trên Google', 'Meta description')}</div>{open.metaDescription}</div>
                {!!open.outline?.length && <div><div style={lab}>{L('Dàn bài', 'Outline')}</div><ol style={{ margin: 0, paddingLeft: 18 }}>{open.outline.map((h) => <li key={h}>{h}</li>)}</ol></div>}
              </div>
            )}
            {open.checks.length > 0 && (
              <div style={{ ...panel, padding: '12px 16px' }}>
                <div style={lab}>{L('Máy đã kiểm tra', 'Checked')}</div>
                {open.checks.map((c, i) => (
                  <div key={c.label} style={{ display: 'flex', gap: 9, padding: '7px 0', borderBottom: i < open.checks.length - 1 ? `1px solid #eef1f6` : 0, fontSize: 13, lineHeight: 1.4 }}>
                    <span aria-hidden="true" style={{ color: c.ok ? '#1f9d55' : '#d9822b', fontWeight: 700, flex: 'none' }}>{c.ok ? '✓' : '!'}</span><span>{c.label}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ------------------------------------------------------------------ the schedule
  return (
    <div style={wrap}>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ marginRight: 'auto', minWidth: 0 }}>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, letterSpacing: -0.2, color: INK }}>{L('Bài viết website', 'Website articles')}</h1>
          <div style={{ fontSize: 13, color: SOFT, display: 'flex', alignItems: 'center', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
            <span style={dot(v.site.state === 'ok' ? '#1f9d55' : '#d9822b')} />{siteLine}<span>· {L(`kho ảnh của tiệm: ${v.media.photos} ảnh, ${v.media.videos} video`, `${v.media.photos} photos, ${v.media.videos} videos`)}</span>
          </div>
        </div>
        <Link href="/salon/office/report" style={{ ...sec, display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>{L('Báo cáo & Lộ trình', 'Report & roadmap')}</Link>
        {can && <button type="button" style={sec} disabled={busy === 'set'} onClick={() => void setSettings({ on: !s.on })}>{s.on ? L('Tạm dừng', 'Pause') : L('Bật đăng bài theo lịch', 'Switch on')}</button>}
        {can && <button type="button" style={pri} disabled={busy === 'write'} onClick={() => void act('write', () => post<Full>('/write')).then((r) => { if (r) { setOpen(r); void load(week); } })}>{busy === 'write' ? L('Đang viết…', 'Writing…') : L('Viết bài mới', 'Write an article')}</button>}
      </div>

      {msg && <div role="status" style={{ ...panel, padding: '10px 14px', borderColor: msg.ok ? '#a7f3d0' : '#fecaca', background: msg.ok ? '#f0fdf4' : '#fef2f2', color: msg.ok ? '#065f46' : '#991b1b' }}>{msg.text}</div>}

      {v.site.state !== 'ok' && (
        <div style={{ ...panel, padding: '14px 16px', borderColor: '#f5d9a8', background: '#fffaf0' }}>
          <div style={{ fontWeight: 600, marginBottom: 6 }}>{L('Nối website WordPress của tiệm (làm một lần)', 'Connect the salon’s WordPress site (once)')}</div>
          <ol style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7, color: '#3d4863' }}>
            <li>{L('Tạo khoá ở ', 'Create a key in ')}<Link href="/salon/integrations" style={{ color: '#4a3fd0' }}>{L('Cài đặt › Website & API', 'Settings › Website & API keys')}</Link>{L(', nhập địa chỉ website.', ', with the site address.')}</li>
            <li>{L('Trong WordPress: Plugins › Add New › Upload, cài file ', 'In WordPress: Plugins › Add New › Upload, install ')}<a href="/downloads/lumio-wp-plugin-1.8.2-test.zip" style={{ color: '#4a3fd0' }}>lumio-wp-plugin-1.8.2-test.zip</a>.</li>
            <li>{L('Mở Lumio Booking › Settings trong WordPress, dán khoá vào ô "Lumio API key", bấm Save.', 'Open Lumio Booking › Settings in WordPress, paste the key, Save.')}</li>
          </ol>
          <div style={{ fontSize: 13, color: MUTE, marginTop: 6 }}>{L('Chưa nối thì vẫn viết và duyệt bài được; bài chỉ lên website sau khi nối.', 'You can write and approve before connecting; articles publish once connected.')}</div>
        </div>
      )}

      <div style={{ ...panel, display: 'flex', flexWrap: 'wrap', opacity: s.on ? 1 : 0.75 }}>
        <div style={{ padding: '12px 16px', borderRight: phone ? 0 : `1px solid ${HAIR}` }}>
          <div style={lab}>{L('Đăng vào các ngày', 'Publish on')}</div>
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 4 }}>
            {WD.map((n, i) => (
              <button key={n} type="button" disabled={!can} aria-pressed={s.days[i]} aria-label={WDT[i]} onClick={() => void setSettings({ days: s.days.map((d, j) => (j === i ? !d : d)) })}
                style={{ width: 36, minHeight: 32, border: `1px solid ${s.days[i] ? INK : '#cfd6e4'}`, background: s.days[i] ? INK : '#fff', color: s.days[i] ? '#fff' : SOFT, borderRadius: 5, fontSize: 12, fontWeight: 600, padding: 0, cursor: can ? 'pointer' : 'default' }}>{n}</button>
            ))}
            {can && <button type="button" style={{ ...lnk, marginLeft: 6 }} onClick={() => void setSettings({ days: Array(7).fill(true) })}>{L('Mỗi ngày', 'Every day')}</button>}
          </div>
        </div>
        <div style={{ padding: '12px 16px', borderRight: phone ? 0 : `1px solid ${HAIR}` }}><div style={lab}>{L('Giờ đăng', 'Time')}</div><Seg value={s.hour} disabled={!can} options={[['07:30', '7:30'], ['09:00', '9:00'], ['12:00', '12:00'], ['18:00', '18:00']]} onPick={(h) => void setSettings({ hour: h })} /></div>
        <div style={{ padding: '12px 16px', borderRight: phone ? 0 : `1px solid ${HAIR}` }}><div style={lab}>{L('Ngôn ngữ', 'Language')}</div><Seg value={s.lang} disabled={!can} options={[['en', 'English'], ['vi', 'Tiếng Việt']]} onPick={(x) => void setSettings({ lang: x })} /></div>
        <div style={{ padding: '12px 16px', borderRight: phone ? 0 : `1px solid ${HAIR}` }}><div style={lab}>{L('Trước khi đăng', 'Before publishing')}</div><Seg value={s.auto ? 'auto' : 'review'} disabled={!can} options={[['review', L('Tôi duyệt', 'I approve')], ['auto', L('Tự đăng', 'Publish for me')]]} onPick={(x) => void setSettings({ auto: x === 'auto' })} /></div>
        <div style={{ padding: '12px 16px', flex: 1, minWidth: 220, fontSize: 13, color: '#3d4863', lineHeight: 1.5 }}>
          {!s.on ? L('Đang tạm dừng: máy không viết và không đăng bài nào theo lịch.', 'Paused: nothing is written or published on a schedule.')
            : <><b style={{ fontWeight: 600, color: INK }}>{L(`${picked.length} bài mỗi tuần`, `${picked.length} a week`)}</b>{picked.length === 7 ? L(', mỗi ngày', ', every day') : picked.length ? `, ${L('vào', 'on')} ${picked.join(', ')}` : L(', chưa chọn ngày nào', ', no day chosen')}, {L(`lúc ${s.hour.replace(/^0/, '')} giờ của tiệm.`, `at ${s.hour}.`)}<br />{s.auto ? L('Máy tự đăng đúng giờ, anh/chị xem sau.', 'Published on time; you look later.') : L('Bài chưa được anh/chị duyệt thì không đăng.', 'Nothing publishes without your approval.')}</>}
        </div>
      </div>

      {(v.needsBrief || v.briefReady) && (() => {
        const b = v.brief ?? { about: '', offers: [], audience: '', area: '', reach: 'local' as const, contactUrl: null };
        const f = bf ?? { about: b.about, offers: b.offers.join('\n'), audience: b.audience, area: b.area, reach: b.reach, contactUrl: b.contactUrl ?? '' };
        const field: CSSProperties = { display: 'block', width: '100%', boxSizing: 'border-box', minHeight: 38, marginTop: 4, padding: '8px 10px', border: '1px solid #cfd6e4', borderRadius: 6, fontSize: 14, fontFamily: 'inherit', color: INK, textTransform: 'none', letterSpacing: 0, fontWeight: 400, lineHeight: 1.45 };
        const editing = !!bf || !v.briefReady;
        return (
          <div style={{ ...panel, overflow: 'hidden', borderColor: v.briefReady ? LINE : '#f5d9a8' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px', borderBottom: `1px solid ${HAIR}`, flexWrap: 'wrap', background: v.briefReady ? undefined : '#fffaf0' }}>
              <div style={{ marginRight: 'auto', minWidth: 0 }}>
                <b style={{ fontSize: 14, fontWeight: 600 }}>{L('Mô tả doanh nghiệp', 'About the business')}</b>
                <div style={{ fontSize: 13, color: SOFT, lineHeight: 1.5 }}>{v.briefReady && !bf ? b.about : L('Doanh nghiệp này chưa có bảng dịch vụ trong Lumio. Anh/chị mô tả một lần; máy lập từ khoá và viết bài dựa đúng trên mô tả này.', 'This business has no service list in Lumio. Describe it once; keywords and articles are built from this.')}</div>
              </div>
              {can && v.briefReady && !bf && <button type="button" style={sec} onClick={() => setBf(f)}>{L('Sửa mô tả', 'Edit')}</button>}
            </div>
            {editing && can && (
              <div style={{ padding: '12px 16px', display: 'grid', gridTemplateColumns: phone ? 'minmax(0,1fr)' : 'minmax(0,1fr) minmax(0,1fr)', gap: 12 }}>
                <label style={{ ...lab, marginBottom: 0 }}>{L('Doanh nghiệp làm gì (2–3 câu)', 'What the business does')}<textarea value={f.about} maxLength={600} rows={4} placeholder={L('vd. Chúng tôi làm marketing trọn gói cho tiệm nail và nhà hàng của người Việt tại Mỹ, Canada, Úc.', 'e.g. We run marketing for Vietnamese-owned nail salons in the US.')} onChange={(e) => setBf({ ...f, about: e.target.value })} style={{ ...field, minHeight: 96 }} /></label>
                <label style={{ ...lab, marginBottom: 0 }}>{L('Dịch vụ / sản phẩm (mỗi dòng một tên)', 'Services / products (one per line)')}<textarea value={f.offers} rows={4} placeholder={L('Quản lý fanpage\nGoogle Maps\nWebsite và đặt lịch', 'Social media\nGoogle Maps\nWebsite')} onChange={(e) => setBf({ ...f, offers: e.target.value })} style={{ ...field, minHeight: 96 }} /></label>
                <label style={{ ...lab, marginBottom: 0 }}>{L('Khách hàng là ai', 'Who the customers are')}<input value={f.audience} maxLength={200} placeholder={L('vd. chủ tiệm nail người Việt ở nước ngoài', 'e.g. Vietnamese salon owners abroad')} onChange={(e) => setBf({ ...f, audience: e.target.value })} style={field} /></label>
                <label style={{ ...lab, marginBottom: 0 }}>{L('Link liên hệ cuối mỗi bài', 'Contact link at the end of each article')}<input value={f.contactUrl} maxLength={200} placeholder="https://tenmien.com/lien-he" onChange={(e) => setBf({ ...f, contactUrl: e.target.value })} style={field} /></label>
                <div><div style={lab}>{L('Khách ở đâu', 'Where customers are')}</div><Seg value={f.reach} options={[['local', L('Quanh địa chỉ của tiệm', 'Around the address')], ['wide', L('Nhiều nơi / online', 'Many places / online')]]} onPick={(x) => setBf({ ...f, reach: x })} /></div>
                <label style={{ ...lab, marginBottom: 0 }}>{L('Khu vực phục vụ', 'Area served')}<input value={f.area} maxLength={120} placeholder={L('vd. Mỹ, Canada, Úc', 'e.g. US, Canada, Australia')} onChange={(e) => setBf({ ...f, area: e.target.value })} style={field} /></label>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', gridColumn: phone ? undefined : '1 / -1' }}>
                  <button type="button" style={pri} disabled={busy === 'brief' || f.about.trim().length < 30 || !f.offers.trim()} onClick={() => void act('brief', () => post<View>('/brief', { ...f, offers: f.offers.split('\n') }), L('Đã lưu mô tả. Giờ anh/chị bấm "AI lập lịch 30 từ khoá".', 'Saved.')).then((r) => { if (r) { setV(r); setBf(null); } })}>{L('Lưu mô tả', 'Save')}</button>
                  {bf && v.briefReady && <button type="button" style={sec} onClick={() => setBf(null)}>{L('Thôi', 'Cancel')}</button>}
                  <span style={{ fontSize: 12, color: MUTE }}>{L('Không ghi giá, ưu đãi hay lời tự khen: bài viết sẽ dùng lại đúng những chữ này.', 'No prices, offers or boasts: the articles reuse these words.')}</span>
                </div>
              </div>
            )}
            {!editing && (
              <div style={{ padding: '10px 16px', fontSize: 13, color: '#3d4863', lineHeight: 1.6 }}>
                <div><b style={{ fontWeight: 600, color: INK }}>{L('Dịch vụ / sản phẩm: ', 'Offers: ')}</b>{b.offers.join(' · ')}</div>
                {(b.audience || b.area) && <div><b style={{ fontWeight: 600, color: INK }}>{L('Khách hàng: ', 'Customers: ')}</b>{[b.audience, b.area, b.reach === 'wide' ? L('nhiều nơi / online', 'many places / online') : L('quanh địa chỉ của tiệm', 'around the address')].filter(Boolean).join(' · ')}</div>}
                <div><b style={{ fontWeight: 600, color: INK }}>{L('Link liên hệ: ', 'Contact link: ')}</b>{b.contactUrl ?? L('chưa có (bài sẽ không có link liên hệ)', 'none')}</div>
              </div>
            )}
          </div>
        );
      })()}

      <div style={{ ...panel, overflow: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px', flexWrap: 'wrap' }}>
          <div style={{ marginRight: 'auto', minWidth: 0 }}>
            <b style={{ fontSize: 14, fontWeight: 600 }}>{L('Từ khoá ngành', 'Industry keywords')}</b>
            <span style={{ fontSize: 13, color: MUTE, marginLeft: 8 }}>{v.industry?.count ? L(`${v.industry.count} từ khoá, ${v.industry.clusters.length} cụm chủ đề`, `${v.industry.count} keywords`) : L('chưa có', 'none yet')}</span>
            <div style={{ fontSize: 13, color: SOFT, lineHeight: 1.5 }}>{L('Danh sách từ khoá thật khách tìm trên Google (300–500 từ, chia 8–10 cụm) do đội nghiên cứu. Có danh sách này thì AI chọn 30 từ khoá chính từ đây, mỗi bài phủ 30–80 cụm từ phụ, và hết lịch thì máy tự lập 30 từ khoá tiếp theo.', 'The researched list of real searches. The plan and each article draw from it.')}</div>
          </div>
          {can && ind === null && <button type="button" style={sec} onClick={() => setInd('')}>{v.industry?.count ? L('Dán danh sách mới', 'Replace the list') : L('Dán danh sách', 'Paste the list')}</button>}
        </div>
        {!!v.industry?.count && ind === null && <div style={{ padding: '0 16px 12px', fontSize: 13, color: '#3d4863', lineHeight: 1.6 }}>{v.industry.clusters.map((c) => `${c.name} (${c.count})`).join(' · ')}</div>}
        {ind !== null && (
          <div style={{ padding: '0 16px 14px', display: 'grid', gap: 8 }}>
            <textarea value={ind} onChange={(e) => setInd(e.target.value)} rows={8} placeholder={L('Mỗi dòng một từ khoá, dạng:  cụm chủ đề, từ khoá\nvd.\nGel, gel manicure gilbert\nGel, gel nails how long\nPedicure, pedicure near me', 'cluster, keyword — one per line')} style={{ display: 'block', width: '100%', boxSizing: 'border-box', minHeight: 150, padding: '8px 10px', border: '1px solid #cfd6e4', borderRadius: 6, fontSize: 14, fontFamily: 'inherit', color: INK, lineHeight: 1.45 }} />
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <button type="button" style={pri} disabled={busy === 'ind'} onClick={() => void act('ind', () => post<View>('/industry', { text: ind }), L('Đã lưu danh sách từ khoá ngành.', 'Saved.')).then((r) => { if (r) { setV(r); setInd(null); } })}>{L('Lưu danh sách', 'Save')}</button>
              <button type="button" style={sec} onClick={() => setInd(null)}>{L('Thôi', 'Cancel')}</button>
              <span style={{ fontSize: 12, color: MUTE }}>{L('Dán thẳng từ file CSV hoặc Google Sheet (2 cột: cụm, từ khoá). Danh sách mới thay danh sách cũ; tối đa 800 từ khoá.', 'Paste from a CSV or sheet: cluster, keyword. Replaces the old list; up to 800.')}</span>
            </div>
          </div>
        )}
      </div>

      <div style={{ ...panel, overflow: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px', borderBottom: `1px solid ${HAIR}`, flexWrap: 'wrap' }}>
          <div style={{ marginRight: 'auto', minWidth: 0 }}>
            <b style={{ fontSize: 14, fontWeight: 600 }}>{L('Lịch từ khoá', 'Keyword plan')}</b>
            <span style={{ fontSize: 13, color: MUTE, marginLeft: 8 }}>{items.length ? L(`${items.length} từ khoá, còn ${v.plan.todo} chưa viết`, `${items.length} keywords, ${v.plan.todo} to write`) : L('chưa có', 'none yet')}</span>
          </div>
          {can && items.length > 0 && <button type="button" style={sec} onClick={() => setReset(reset ? null : v.settings.lang)}>{L('Xoá hết, làm lại', 'Start over')}</button>}
          {can && <button type="button" style={sec} onClick={() => setKw({ keyword: '', title: '', category: '' })}>{L('Thêm từ khoá', 'Add a keyword')}</button>}
          {can && <button type="button" style={items.length ? sec : pri} disabled={busy === 'plan' || (!!v.needsBrief && !v.briefReady)} title={v.needsBrief && !v.briefReady ? L('Điền mô tả doanh nghiệp trước', 'Describe the business first') : undefined} onClick={() => void act('plan', () => post<View>('/plan/generate'), L('Đã lập lịch từ khoá. Anh/chị xem và bỏ những từ khoá không hợp.', 'Plan ready.')).then((r) => { if (r) setV(r); })}>{busy === 'plan' ? L('AI đang lập lịch (khoảng 1 phút)…', 'Planning…') : items.length ? L('AI lập lại lịch', 'Plan again') : L('AI lập lịch 30 từ khoá', 'Plan 30 keywords')}</button>}
        </div>
        {reset && (
          <div style={{ padding: '12px 16px', borderBottom: `1px solid ${HAIR}`, background: '#fffaf0', display: 'grid', gap: 10, fontSize: 13, color: '#3d4863' }}>
            <div>{L('Mọi bài chưa lên website (đang viết, chờ duyệt, đã duyệt chờ giờ đăng) sẽ bị bỏ, lịch từ khoá bị xoá và AI lập lịch mới. Bài đã đăng trên website giữ nguyên; muốn gỡ thì gỡ trong WordPress.', 'Every article not yet on the website is dropped, the keyword plan is cleared and the AI makes a new one. Articles already on the website stay.')}</div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <span>{L('Viết bằng', 'Write in')}</span>
              {(['vi', 'en'] as const).map((l) => <button key={l} type="button" onClick={() => setReset(l)} style={{ ...sec, ...(reset === l ? { borderColor: INK, fontWeight: 600 } : {}) }}>{l === 'vi' ? 'Tiếng Việt' : 'English'}</button>)}
              <span style={{ flex: 1 }} />
              <button type="button" style={sec} onClick={() => setReset(null)}>{L('Huỷ', 'Cancel')}</button>
              <button type="button" style={pri} disabled={busy === 'reset'} onClick={() => void act('reset', () => post<View>('/plan/reset', { lang: reset }), L('Đã xoá và lập lịch từ khoá mới. Anh/chị xem lại rồi bấm duyệt như thường.', 'Cleared and planned again.')).then((r) => { if (r) { setV(r); setReset(null); } })}>{busy === 'reset' ? L('AI đang lập lịch mới…', 'Planning…') : L('Xoá hết và lập lịch mới', 'Clear and plan again')}</button>
            </div>
          </div>
        )}
        <div style={{ padding: '8px 16px', fontSize: 13, color: '#3d4863', lineHeight: 1.5, borderBottom: items.length || kw ? `1px solid ${HAIR}` : 0 }}>
          {L('Mỗi ngày đăng, máy lấy từ khoá kế tiếp trong danh sách và viết một bài dài (khoảng 2.000 từ, có mục lục H2/H3, bảng, hỏi đáp). ', 'Each publishing day takes the next keyword and writes one long article. ')}
          {v.needsBrief ? L('Hết từ khoá thì máy dừng viết cho tới khi có từ khoá mới. ', 'When the list runs out, writing stops until more keywords are added. ') : L('Hết từ khoá thì máy viết bài ngắn về từng dịch vụ. ', 'Then short articles about each service. ')}
          {v.stock ? L('Bài nào tiệm chưa có ảnh phù hợp thì dùng ảnh minh hoạ từ kho ảnh miễn phí Pexels, có ghi nguồn.', 'Missing pictures come from Pexels, credited.') : L('Bài nào tiệm chưa có ảnh phù hợp thì đăng không có ảnh minh hoạ (kho ảnh miễn phí chưa được bật trên máy chủ).', 'Without a salon picture the article has none (stock library not switched on).')}
        </div>
        {kw && (
          <div style={{ padding: '12px 16px', display: 'grid', gridTemplateColumns: phone ? 'minmax(0,1fr)' : 'minmax(0,1fr) minmax(0,1.6fr) 160px auto', gap: 8, alignItems: 'end', borderBottom: `1px solid ${HAIR}`, background: '#fbfcfe' }}>
            {([['keyword', L('Từ khoá', 'Keyword'), 80, L('vd. gel manicure Gilbert', 'e.g. gel manicure Gilbert')], ['title', L('Tiêu đề bài', 'Title'), 110, ''], ['category', L('Chuyên mục', 'Category'), 40, '']] as const).map(([k, label, max, ph]) => (
              <label key={k} style={{ ...lab, marginBottom: 0 }}>{label}<input value={kw[k]} maxLength={max} placeholder={ph} onChange={(e) => setKw({ ...kw, [k]: e.target.value })} style={{ display: 'block', width: '100%', boxSizing: 'border-box', minHeight: 38, marginTop: 4, padding: '6px 10px', border: '1px solid #cfd6e4', borderRadius: 6, fontSize: 14, fontFamily: 'inherit', color: INK, textTransform: 'none', letterSpacing: 0, fontWeight: 400 }} /></label>
            ))}
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" style={pri} disabled={busy === 'kw' || !kw.keyword.trim() || !kw.title.trim()} onClick={() => void act('kw', () => post<View>('/plan', { items: [...items, kw] })).then((r) => { if (r) { setV(r); setKw(null); } })}>{L('Thêm', 'Add')}</button>
              <button type="button" style={sec} onClick={() => setKw(null)}>{L('Thôi', 'Cancel')}</button>
            </div>
          </div>
        )}
        {items.length > 0 && (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 640 }}>
              <thead><tr>{['#', L('Từ khoá', 'Keyword'), L('Tiêu đề bài', 'Title'), L('Chuyên mục', 'Category'), L('Trạng thái', 'Status'), ''].map((h, i) => <th key={i} style={{ fontSize: 11, fontWeight: 600, color: MUTE, textTransform: 'uppercase', letterSpacing: 0.5, textAlign: 'left', padding: '8px 16px', borderBottom: `1px solid ${HAIR}`, background: '#f8fafd' }}>{h}</th>)}</tr></thead>
              <tbody>
                {(showAll ? items : items.slice(0, 8)).map((it, i) => (
                  <tr key={it.id}>
                    <td style={{ padding: '8px 16px', borderBottom: '1px solid #eef1f6', fontSize: 13, color: MUTE, fontVariantNumeric: 'tabular-nums' }}>{i + 1}</td>
                    <td style={{ padding: '8px 16px', borderBottom: '1px solid #eef1f6', fontSize: 13, fontWeight: 500 }}>{it.keyword}</td>
                    <td style={{ padding: '8px 16px', borderBottom: '1px solid #eef1f6', fontSize: 13 }}>{it.title}</td>
                    <td style={{ padding: '8px 16px', borderBottom: '1px solid #eef1f6', fontSize: 13 }}>{it.category}</td>
                    <td style={{ padding: '8px 16px', borderBottom: '1px solid #eef1f6', fontSize: 13, whiteSpace: 'nowrap' }}><span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={dot(it.status === 'used' ? '#1f9d55' : '#9aa5bd')} />{it.status === 'used' ? L('Đã viết bài', 'Written') : L('Chưa viết', 'To write')}</span></td>
                    <td style={{ padding: '8px 16px', borderBottom: '1px solid #eef1f6', fontSize: 13, whiteSpace: 'nowrap' }}>{can && it.status === 'todo' && <button type="button" style={{ ...lnk, color: '#b42318' }} disabled={!!busy} onClick={() => void act('kw', () => post<View>('/plan', { items: items.filter((x) => x.id !== it.id) })).then((r) => { if (r) setV(r); })}>{L('Bỏ', 'Remove')}</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {items.length > 8 && <div style={{ padding: '8px 16px' }}><button type="button" style={lnk} onClick={() => setShowAll(!showAll)}>{showAll ? L('Thu gọn', 'Show fewer') : L(`Xem cả ${items.length} từ khoá`, `Show all ${items.length}`)}</button></div>}
          </div>
        )}
      </div>

      <div style={panel}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px', borderBottom: `1px solid ${HAIR}` }}>
          <b style={{ fontSize: 14, fontWeight: 600, marginRight: 'auto' }}>{L(`Tuần ${dm(v.monday)} – ${dm(addDays(v.monday, 6))}`, `Week of ${v.monday}`)}</b>
          <button type="button" aria-label={L('Tuần trước', 'Previous week')} style={{ ...sec, width: 36, padding: 0 }} onClick={() => setWeek(addDays(v.monday, -7))}>‹</button>
          <button type="button" aria-label={L('Tuần sau', 'Next week')} style={{ ...sec, width: 36, padding: 0 }} onClick={() => setWeek(addDays(v.monday, 7))}>›</button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: phone ? 'minmax(0,1fr)' : 'repeat(7, minmax(0,1fr))' }}>
          {v.days.map((d, i) => (
            <div key={d.day} style={{ borderRight: !phone && i < 6 ? `1px solid ${HAIR}` : 0, borderBottom: phone && i < 6 ? `1px solid ${HAIR}` : 0, minHeight: phone ? 0 : 200, display: 'flex', flexDirection: 'column' }}>
              <div style={{ padding: '8px 10px', borderBottom: `1px solid ${HAIR}`, fontSize: 12, color: MUTE, display: 'flex', justifyContent: 'space-between', background: d.day === v.today ? '#f3f1fe' : undefined }}><b style={{ color: INK, fontWeight: 600 }}>{WDT[i]}</b><span>{dm(d.day)}</span></div>
              {d.items.length === 0 ? (
                <div style={{ flex: 1, minHeight: phone ? 28 : 0, background: d.on ? '#fff' : 'repeating-linear-gradient(135deg,#f7f9fc,#f7f9fc 6px,#f1f4f9 6px,#f1f4f9 12px)' }} />
              ) : d.items.map((b) => {
                const [st, col] = statusOf(b, L);
                return (
                  <div key={b.id} style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {b.status === 'planned' ? (
                      <div style={{ fontSize: 12, color: MUTE, lineHeight: 1.45, border: '1px dashed #c3ccdc', borderRadius: 5, padding: 9, background: '#fbfcfe' }}>{b.writing ? <>{L('Đang viết bài dài về ', 'Writing about ')}<b style={{ color: INK }}>{b.topic}</b>…</> : b.error ?? <>{L(b.long ? 'Từ khoá: ' : 'Máy sẽ viết về ', b.long ? 'Keyword: ' : 'Will write about ')}<b style={{ color: INK }}>{b.topic}</b>{L(b.long ? '. Bài dài, viết xong trước 2 ngày để anh/chị duyệt.' : ', xong trước 2 ngày để anh/chị duyệt.', ', two days ahead.')}</>}</div>
                    ) : (
                      <>
                        {b.image ? <img src={b.image} alt="" style={{ width: '100%', height: 66, objectFit: 'cover', borderRadius: 5, display: 'block' }} /> : <div style={{ height: 66, borderRadius: 5, background: '#dfe5ef', display: 'grid', placeItems: 'center', fontSize: 11, color: MUTE }}>{L('Chưa có ảnh', 'No photo')}</div>}
                        <div style={{ fontSize: 13, fontWeight: 600, lineHeight: 1.35, color: INK }}>{b.title}</div>
                      </>
                    )}
                    <div style={{ fontSize: 12, color: MUTE, display: 'flex', alignItems: 'center', gap: 5 }}><span style={dot(col)} />{st}{b.words ? ` · ${b.words.toLocaleString('en-US')} ${L('từ', 'words')}` : ''}</div>
                    <button type="button" style={lnk} onClick={() => void openArticle(b.id)}>{b.status === 'planned' ? L('Xem', 'Open') : L('Xem bài', 'Open')}</button>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <div style={{ ...panel, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 720 }}>
          <thead><tr>{[L('Ngày đăng', 'Published'), L('Bài đã đăng', 'Article'), L('Từ khoá / dịch vụ', 'Keyword'), L('Chuyên mục', 'Category'), L('Số từ', 'Words'), ''].map((h, i) => <th key={i} style={{ fontSize: 11, fontWeight: 600, color: MUTE, textTransform: 'uppercase', letterSpacing: 0.5, textAlign: 'left', padding: '9px 16px', borderBottom: `1px solid ${HAIR}`, background: '#f8fafd' }}>{h}</th>)}</tr></thead>
          <tbody>
            {v.published.map((b) => (
              <tr key={b.id}>
                <td style={{ padding: '10px 16px', borderBottom: '1px solid #eef1f6', fontSize: 13, whiteSpace: 'nowrap' }}>{b.publishedAt ? new Date(b.publishedAt).toLocaleString('vi-VN', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: v.timezone }) : ''}</td>
                <td style={{ padding: '10px 16px', borderBottom: '1px solid #eef1f6', fontSize: 13, fontWeight: 500 }}><button type="button" style={{ ...lnk, color: INK, textDecoration: 'none', fontWeight: 500 }} onClick={() => void openArticle(b.id)}>{b.title}</button></td>
                <td style={{ padding: '10px 16px', borderBottom: '1px solid #eef1f6', fontSize: 13 }}>{b.topic}</td>
                <td style={{ padding: '10px 16px', borderBottom: '1px solid #eef1f6', fontSize: 13 }}>{b.category ?? ''}</td>
                <td style={{ padding: '10px 16px', borderBottom: '1px solid #eef1f6', fontSize: 13, fontVariantNumeric: 'tabular-nums' }}>{b.words ? b.words.toLocaleString('en-US') : ''}</td>
                <td style={{ padding: '10px 16px', borderBottom: '1px solid #eef1f6', fontSize: 13, whiteSpace: 'nowrap' }}>{b.wpUrl && <a href={b.wpUrl} target="_blank" rel="noreferrer" style={{ color: '#4a3fd0' }}>{L('Mở trên website', 'Open on the site')}</a>}</td>
              </tr>
            ))}
            {!v.published.length && <tr><td colSpan={6} style={{ padding: '16px', fontSize: 13, color: MUTE }}>{L('Chưa có bài nào đăng lên website.', 'Nothing published yet.')}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
