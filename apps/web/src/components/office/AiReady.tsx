'use client';

/**
 * rt412 — "ĐƯỢC AI GIỚI THIỆU": the owner's screen.
 *
 * What an AI assistant reads about a local shop is the shop's own page, its
 * Google profile, Yelp, Bing. This screen shows what is there and what is
 * missing, lets the owner read the questions and answers Lumio built from the
 * salon's own facts, put them on the public booking page, and tell Lumio where
 * the salon's other profiles are. Nothing goes public until the owner says so.
 */

import { type CSSProperties, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '../../lib/auth';
import { apiFetch } from '../../lib/api';
import { useIsMobile } from '../../lib/responsive';
import { useVi } from './OfficeKit';

interface Faq { id: string; q: string; a: string; status: 'draft' | 'live'; by: 'facts' | 'ai' | 'owner' }
export interface AiReadyView {
  canChange: boolean; on: boolean; autoPost: boolean; faqs: Faq[]; profiles: Record<string, string>; lastPostAt: string | null;
  ready: { score: number; items: { key: string; ok: boolean; label: string; fix: string }[] };
  pageUrl: string | null; limits: { faqs: number; q: number; a: number }; refused?: string[]; added?: number;
}

const INK = '#14213d', CREAM = '#f4f1ea', CORAL = '#ff5a3c', SUN = '#ffd23f', LINE = '#e7e2d6', SOFT = '#475569';
const PROFILES: [string, string, string][] = [
  ['google', 'Google Maps', 'https://maps.app.goo.gl/…'], ['yelp', 'Yelp', 'https://www.yelp.com/biz/…'], ['bing', 'Bing Places', 'https://www.bing.com/maps?…'],
  ['apple', 'Apple Maps', 'https://maps.apple.com/…'], ['facebook', 'Facebook', 'https://www.facebook.com/…'], ['instagram', 'Instagram', 'https://www.instagram.com/…'],
];

function Toggle({ on, onFlip, label, disabled }: { on: boolean; onFlip: () => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={onFlip}
      style={{ flex: 'none', width: 58, height: 34, borderRadius: 99, border: 0, background: on ? '#16a34a' : '#cbd5e1', position: 'relative', padding: 0, cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.5 : 1 }}>
      <span style={{ position: 'absolute', top: 4, left: on ? 28 : 4, width: 26, height: 26, borderRadius: '50%', background: '#fff', transition: 'left .15s' }} />
    </button>
  );
}

export function AiReady() {
  const { token } = useAuth();
  const { L } = useVi();
  const phone = useIsMobile();
  const [v, setV] = useState<AiReadyView | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [edit, setEdit] = useState<Faq | null>(null);
  const [links, setLinks] = useState<Record<string, string>>({});

  const take = (r: AiReadyView) => { setV(r); setLinks(r.profiles ?? {}); };
  const load = useCallback(() => { if (token) void apiFetch<AiReadyView>('/ai-office/ai-answers', { token, quiet: true } as never).then(take).catch((e) => setMsg({ ok: false, text: e instanceof Error ? e.message : 'Lỗi' })); }, [token]);
  useEffect(() => { load(); }, [load]);

  const save = async (key: string, body: Record<string, unknown>, done?: string) => {
    setBusy(key); setMsg(null);
    try {
      const r = await apiFetch<AiReadyView>('/ai-office/ai-answers', { token, method: 'POST', body });
      take(r);
      setMsg(r.refused?.length ? { ok: false, text: r.refused.join(' ') } : done ? { ok: true, text: done } : null);
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'Lỗi' }); }
    finally { setBusy(null); }
  };
  const suggest = async () => {
    setBusy('suggest'); setMsg(null);
    try {
      const r = await apiFetch<AiReadyView>('/ai-office/ai-answers/suggest', { token, method: 'POST' });
      take(r);
      setMsg({ ok: true, text: r.added ? L(`AI đề xuất thêm ${r.added} câu, đang ở dạng nháp. Anh/chị đọc rồi bật từng câu.`, `${r.added} new drafts.`) : L('AI không tìm được câu nào mới trả lời được từ thông tin của tiệm.', 'Nothing new to add from the salon’s facts.') });
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'Lỗi' }); }
    finally { setBusy(null); }
  };

  if (!v) return <div style={{ background: CREAM, borderRadius: 20, padding: 24, color: INK }}>{msg?.text ?? L('Đang tải…', 'Loading…')}</div>;
  const live = v.faqs.filter((f) => f.status === 'live').length;
  const can = v.canChange;
  const box: CSSProperties = { background: '#fff', borderRadius: 18, border: `1px solid ${LINE}`, padding: 18, display: 'grid', gap: 12, minWidth: 0 };
  const h2: CSSProperties = { fontSize: 18, fontWeight: 800, margin: 0, color: INK };
  const sub: CSSProperties = { fontSize: 14, lineHeight: 1.5, color: SOFT, margin: 0 };
  const btn = (kind: 'go' | 'plain' = 'plain'): CSSProperties => ({ minHeight: 44, padding: '0 16px', borderRadius: 12, border: kind === 'go' ? 0 : '1.5px solid #cbd5e1', background: kind === 'go' ? CORAL : '#fff', color: kind === 'go' ? '#fff' : INK, fontSize: 15, fontWeight: 700, cursor: 'pointer' });
  const inp: CSSProperties = { width: '100%', boxSizing: 'border-box', minHeight: 44, padding: '10px 12px', borderRadius: 10, border: '1.5px solid #cbd5e1', fontSize: 15, fontFamily: 'inherit', color: INK, background: '#fff' };
  const todo = v.ready.items.filter((i) => !i.ok);

  return (
    <div style={{ background: CREAM, color: INK, borderRadius: 20, padding: phone ? '18px max(14px, env(safe-area-inset-right, 0px)) 24px max(14px, env(safe-area-inset-left, 0px))' : 28, display: 'grid', gap: 18, maxWidth: 1080, minWidth: 0 }}>
      <div>
        <Link href="/salon/office/auto" style={{ fontSize: 14, fontWeight: 700, color: '#9a3412', minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>← {L('Marketing tự động', 'Marketing on autopilot')}</Link>
        <h1 style={{ margin: '2px 0 0', fontSize: phone ? 28 : 34, fontWeight: 800, letterSpacing: -0.6, lineHeight: 1.1, color: INK }}>{L('Được AI giới thiệu', 'Recommended by AI')}</h1>
        <p style={{ ...sub, marginTop: 6, fontSize: 15 }}>{L('Khi khách hỏi ChatGPT hay Google "tiệm nào tốt gần đây", AI đọc trang của tiệm, hồ sơ Google, Yelp và Bing. Trang này giúp tiệm có đủ thông tin đúng ở những nơi đó. Không ai bảo đảm được AI sẽ nhắc tên tiệm.', 'When people ask an AI for a good place nearby, it reads the salon’s page, its Google profile, Yelp and Bing. This screen puts the right facts there. Nobody can guarantee a mention.')}</p>
      </div>

      {msg && <div role="status" style={{ fontSize: 14, fontWeight: 600, padding: '10px 12px', borderRadius: 12, background: msg.ok ? '#ecfdf5' : '#fef2f2', color: msg.ok ? '#065f46' : '#991b1b', lineHeight: 1.45 }}>{msg.text}</div>}

      <div style={{ display: 'grid', gridTemplateColumns: phone ? 'minmax(0,1fr)' : 'minmax(0,1fr) minmax(0,1.2fr)', gap: 18, alignItems: 'start' }}>
        <div style={{ background: INK, color: '#fff', borderRadius: 18, padding: 18, display: 'grid', gap: 10 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: SUN }}>{L('MỨC SẴN SÀNG', 'READINESS')}</div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}><b style={{ fontSize: 44, fontWeight: 800, letterSpacing: -1, lineHeight: 1 }}>{v.ready.score}%</b><span style={{ fontSize: 14, color: '#cbd5e1' }}>{L(`${v.ready.items.length - todo.length}/${v.ready.items.length} mục đã có`, `${v.ready.items.length - todo.length}/${v.ready.items.length} in place`)}</span></div>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', paddingTop: 6, borderTop: '1px solid #334155' }}>
            <div style={{ marginRight: 'auto', minWidth: 0 }}><div style={{ fontSize: 15, fontWeight: 700 }}>{L('Hiện hỏi đáp trên trang tiệm', 'Show Q&A on the salon page')}</div><div style={{ fontSize: 13, color: '#cbd5e1' }}>{L(`${live} câu đang bật`, `${live} live`)}</div></div>
            <Toggle on={v.on} label={L('Hiện hỏi đáp trên trang tiệm', 'Show Q&A')} disabled={!can || busy === 'on'} onFlip={() => void save('on', { on: !v.on })} />
          </div>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <div style={{ marginRight: 'auto', minWidth: 0 }}><div style={{ fontSize: 15, fontWeight: 700 }}>{L('Mỗi tuần đăng một câu hỏi đáp lên Facebook', 'Post one Q&A a week to Facebook')}</div><div style={{ fontSize: 13, color: '#cbd5e1' }}>{L('Vào chung lịch Tự động đăng bài, theo cách duyệt anh/chị đã chọn', 'Goes into the auto-posting calendar')}</div></div>
            <Toggle on={v.autoPost} label={L('Đăng hỏi đáp mỗi tuần', 'Weekly Q&A post')} disabled={!can || !v.on || busy === 'auto'} onFlip={() => void save('auto', { autoPost: !v.autoPost })} />
          </div>
          {v.on && v.pageUrl && <a href={`${v.pageUrl}#salon-faq`} target="_blank" rel="noreferrer" style={{ fontSize: 14, fontWeight: 700, color: SUN, minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>{L('Xem trên trang tiệm →', 'See it on the salon page →')}</a>}
        </div>

        <div style={{ background: SUN, borderRadius: 18, padding: '16px 18px' }}>
          <div style={{ fontSize: 18, fontWeight: 800 }}>{todo.length ? L(`Còn thiếu ${todo.length} mục`, `${todo.length} missing`) : L('Đã đủ các mục', 'Everything is in place')}</div>
          {todo.map((i, n) => (
            <div key={i.key} style={{ padding: '10px 0', borderBottom: n < todo.length - 1 ? '1px solid #f0e6c8' : 0 }}>
              <div style={{ fontSize: 15, fontWeight: 700 }}>{i.label}</div>
              <div style={{ fontSize: 14, color: INK }}>{i.fix}</div>
            </div>
          ))}
        </div>
      </div>

      <div style={box}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <h2 style={{ ...h2, marginRight: 'auto' }}>{L('Hỏi đáp của tiệm', 'The salon’s questions & answers')}</h2>
          {can && <button type="button" style={btn()} disabled={busy === 'suggest'} onClick={() => void suggest()}>{busy === 'suggest' ? L('AI đang soạn…', 'Writing…') : L('Nhờ AI gợi ý thêm', 'Ask AI for more')}</button>}
          {can && <button type="button" style={btn('go')} disabled={busy === 'all'} onClick={() => void save('all', { on: true, allLive: true }, L('Đã bật mọi câu và hiện trên trang tiệm.', 'All answers are live.'))}>{L('Bật tất cả', 'Put all live')}</button>}
        </div>
        <p style={sub}>{L('Máy soạn từ thông tin thật của tiệm trong Lumio: địa chỉ, giờ mở cửa, dịch vụ, giá. Giá đổi thì câu trả lời tự đổi theo. Câu trả lời viết bằng tiếng Anh vì khách và AI tìm bằng tiếng Anh. Lumio không lưu câu có ưu đãi, lời hứa, hay giá không có trên bảng giá.', 'Built from the salon’s real facts in Lumio. When a price changes, the answer follows. No offers, promises or prices that are not on the menu.')}</p>
        {v.faqs.map((f) => (
          <div key={f.id} style={{ borderTop: `1px solid ${LINE}`, paddingTop: 12, display: 'grid', gap: 6 }}>
            {edit?.id === f.id ? (
              <>
                <input style={inp} maxLength={v.limits.q} value={edit.q} onChange={(e) => setEdit({ ...edit, q: e.target.value })} aria-label={L('Câu hỏi', 'Question')} />
                <textarea style={{ ...inp, minHeight: 90 }} maxLength={v.limits.a} value={edit.a} onChange={(e) => setEdit({ ...edit, a: e.target.value })} aria-label={L('Câu trả lời', 'Answer')} />
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" style={btn('go')} disabled={busy === 'edit'} onClick={() => void save('edit', { faqs: v.faqs.map((x) => (x.id === edit.id ? edit : x)) }).then(() => setEdit(null))}>{L('Lưu', 'Save')}</button>
                  <button type="button" style={btn()} onClick={() => setEdit(null)}>{L('Thôi', 'Cancel')}</button>
                </div>
              </>
            ) : (
              <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                <div style={{ marginRight: 'auto', minWidth: 0 }}>
                  <div style={{ fontSize: 15, fontWeight: 700 }}>{f.q}</div>
                  <div style={{ fontSize: 15, lineHeight: 1.5, color: '#334155' }}>{f.a}</div>
                  <div style={{ display: 'flex', gap: 14, alignItems: 'center', fontSize: 13, color: SOFT }}>
                    <span>{f.by === 'ai' ? L('AI gợi ý', 'AI draft') : f.by === 'owner' ? L('Tiệm viết', 'Yours') : L('Từ thông tin tiệm', 'From the salon’s facts')}</span>
                    {can && <button type="button" onClick={() => setEdit(f)} style={{ background: 'none', border: 0, padding: 0, minHeight: 44, color: '#9a3412', fontWeight: 700, cursor: 'pointer', fontSize: 13 }}>{L('Sửa', 'Edit')}</button>}
                    {can && f.by !== 'facts' && <button type="button" onClick={() => void save('del', { faqs: v.faqs.filter((x) => x.id !== f.id) })} style={{ background: 'none', border: 0, padding: 0, minHeight: 44, color: SOFT, fontWeight: 700, cursor: 'pointer', fontSize: 13 }}>{L('Bỏ', 'Remove')}</button>}
                  </div>
                </div>
                <Toggle on={f.status === 'live'} label={f.q} disabled={!can || busy === f.id} onFlip={() => void save(f.id, { faqs: v.faqs.map((x) => (x.id === f.id ? { ...x, status: x.status === 'live' ? 'draft' : 'live' } : x)) })} />
              </div>
            )}
          </div>
        ))}
        {!v.faqs.length && <p style={sub}>{L('Chưa soạn được câu nào: tiệm chưa có địa chỉ, giờ mở cửa hay dịch vụ trong Lumio.', 'Nothing yet: the salon has no address, hours or services in Lumio.')}</p>}
      </div>

      <div style={box}>
        <h2 style={h2}>{L('Hồ sơ của tiệm ở nơi khác', 'The salon’s profiles elsewhere')}</h2>
        <p style={sub}>{L('Dán link trang của chính tiệm trên từng nơi. Lumio ghi các link này vào trang tiệm để máy tìm kiếm và AI hiểu đó là cùng một tiệm. Tên, địa chỉ và số điện thoại ở mọi nơi nên giống hệt nhau.', 'Paste the salon’s own page on each site. Lumio lists them on the salon page so search engines and AI know they are the same business.')}</p>
        <div style={{ display: 'grid', gridTemplateColumns: phone ? 'minmax(0,1fr)' : 'repeat(2, minmax(0,1fr))', gap: 12 }}>
          {PROFILES.map(([k, name, ph]) => (
            <label key={k} style={{ display: 'grid', gap: 4, fontSize: 13, fontWeight: 700, minWidth: 0 }}>{name}
              <input style={inp} inputMode="url" placeholder={ph} disabled={!can} value={links[k] ?? ''} onChange={(e) => setLinks({ ...links, [k]: e.target.value })} />
            </label>
          ))}
        </div>
        {can && <div><button type="button" style={btn('go')} disabled={busy === 'links'} onClick={() => void save('links', { profiles: Object.fromEntries(PROFILES.map(([k]) => [k, links[k] ?? ''])) }, L('Đã lưu các link.', 'Links saved.'))}>{L('Lưu link', 'Save links')}</button></div>}
      </div>
    </div>
  );
}
