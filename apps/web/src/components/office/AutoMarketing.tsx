'use client';

/**
 * rt411 — MARKETING TỰ ĐỘNG: one page a salon owner can read.
 *
 * "Bản thân tôi cũng chưa hiểu xài như thế nào." The office grew to eleven
 * rooms named after AI staff; an owner thinks in three wishes: posts every
 * week, new customers, old customers coming back. This page is those three
 * switches, one list of what only the owner can do, and what happened this
 * week. It adds no rule of its own: every switch calls the endpoint that
 * already holds the rule (auto posting, the ad plan + its approval, win-back,
 * Google review replies), so nothing here can spend or send more than those
 * screens allow. The eleven rooms stay where they are, under "Nâng cao".
 */

import { type CSSProperties, type ReactNode, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '../../lib/auth';
import { apiFetch } from '../../lib/api';
import { useIsMobile } from '../../lib/responsive';
import { useVi } from './OfficeKit';
import { daysLeft } from '../../lib/auto-marketing';

interface PlanInput { dailyCents: number; days: number; startDay: string; headline: string; message: string; imageUrl: string; [k: string]: unknown }
interface Post { id: string; scheduledAt: string; status: string; approved: boolean }
interface Auto {
  canChange: boolean; settings: { mode: 'off' | 'review' | 'auto'; perWeek: number; driveFolder?: string };
  channels: { facebook: boolean; instagram: boolean }; counts: { ready: number; total: number }; need: number;
  weeks: { monday: string; posts: Post[] }[];
}
interface AdPlan { id: string; name: string; status: string; input: PlanInput }
interface Ads { canDecide: boolean; plans: AdPlan[] }
interface Idea { input: PlanInput; missing: string[]; adjusted?: string[] }
interface Reviews { enabled: boolean; connected: boolean; hasLocation: boolean }
interface AiReadyLite { on: boolean; faqs: { status: string }[]; ready: { score: number; items: { ok: boolean }[] } }
interface Campaigns { winBack: { enabled: boolean; daysSince?: number } }

const INK = '#14213d', CREAM = '#f4f1ea', CORAL = '#ff5a3c', SUN = '#ffd23f', LINE = '#e7e2d6', SOFT = '#475569';
const money = (cents: number) => `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;
function Toggle({ on, onFlip, label, disabled }: { on: boolean; onFlip: () => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={onFlip}
      style={{ flex: 'none', width: 58, height: 34, borderRadius: 99, border: 0, background: on ? '#16a34a' : '#cbd5e1', position: 'relative', padding: 0, cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.5 : 1 }}>
      <span style={{ position: 'absolute', top: 4, left: on ? 28 : 4, width: 26, height: 26, borderRadius: '50%', background: '#fff', transition: 'left .15s' }} />
    </button>
  );
}

export function AutoMarketing() {
  const { token, user } = useAuth();
  const { L } = useVi();
  const phone = useIsMobile();
  const [auto, setAuto] = useState<Auto | null>(null);
  const [ads, setAds] = useState<Ads | null>(null);
  const [rev, setRev] = useState<Reviews | null>(null);
  const [camp, setCamp] = useState<Campaigns | null>(null);
  const [air, setAir] = useState<AiReadyLite | null>(null);
  const [links, setLinks] = useState<{ id: string }[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // the two questions of "Kéo khách mới", then the ad the owner reads before agreeing
  const [asking, setAsking] = useState(false);
  const [daily, setDaily] = useState(20);
  const [days, setDays] = useState(14);
  const [idea, setIdea] = useState<Idea | null>(null);
  const [started, setStarted] = useState<{ code?: string; ready: boolean } | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    const q = { token, quiet: true } as never;
    await Promise.all([
      apiFetch<Auto>('/autopilot', q).then(setAuto).catch(() => setAuto(null)),
      apiFetch<Ads>('/ai-office/ad-plans', q).then(setAds).catch(() => setAds(null)),
      apiFetch<Reviews>('/google-reviews', q).then(setRev).catch(() => setRev(null)),
      apiFetch<Campaigns>('/campaigns/settings', q).then(setCamp).catch(() => setCamp(null)),
      apiFetch<AiReadyLite>('/ai-office/ai-answers', q).then(setAir).catch(() => setAir(null)),
      apiFetch<{ id: string }[]>('/ai-office/ad-runs/links', q).then(setLinks).catch(() => setLinks([])),
    ]);
  }, [token]);
  useEffect(() => { void load(); }, [load]);

  const run = async (key: string, fn: () => Promise<unknown>, done?: string) => {
    setBusy(key); setMsg(null);
    try { await fn(); await load(); if (done) setMsg({ ok: true, text: done }); }
    catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : L('Có lỗi, thử lại.', 'Something went wrong.') }); }
    finally { setBusy(null); }
  };

  const today = new Date().toISOString().slice(0, 10);
  const mode = auto?.settings.mode ?? 'off';
  const postsOn = mode !== 'off';
  const hasChannel = !!auto && (auto.channels.facebook || auto.channels.instagram);
  const now = Date.now();
  const allPosts = (auto?.weeks ?? []).flatMap((w) => w.posts);
  const waiting = allPosts.filter((p) => p.status === 'scheduled' && !p.approved && new Date(p.scheduledAt).getTime() > now);
  const next = allPosts.filter((p) => p.status === 'scheduled' && p.approved && new Date(p.scheduledAt).getTime() > now).sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))[0];
  const postedWeek = allPosts.filter((p) => (p.status === 'published' || p.status === 'posted') && now - new Date(p.scheduledAt).getTime() < 7 * 86_400_000).length;
  const livePlan = (ads?.plans ?? []).find((p) => daysLeft(p, today) > 0) ?? null;
  const owner = !!ads?.canDecide;
  const keepOn = !!camp?.winBack.enabled || !!rev?.enabled;

  const setMode = (m: 'off' | 'review' | 'auto') => run('posts', () => apiFetch('/autopilot/settings', { token, method: 'PATCH', body: { mode: m } }));
  const seeAd = () => run('idea', async () => {
    const r = await apiFetch<Idea>('/ai-office/ad-plans/suggest', { token, method: 'POST', body: { command: `$${daily} mỗi ngày trong ${days} ngày` } });
    setIdea(r);
  });
  const agree = () => run('agree', async () => {
    if (!idea) return;
    const p = await apiFetch<{ id: string }>('/ai-office/ad-plans/quick', { token, method: 'POST', body: { agree: true, input: idea.input } });
    const r = await apiFetch<{ code?: string; helperReady?: boolean }>('/ai-office/ad-runs', { token, method: 'POST', body: { planId: p.id, kind: 'build' } });
    setStarted({ code: r.code, ready: !!r.helperReady }); setIdea(null); setAsking(false);
  });

  // What only the owner can do, in the order it unblocks the rest.
  const todo: { text: string; href: string; go: string }[] = [];
  if (auto && !hasChannel) todo.push({ text: L('Nối trang Facebook của tiệm', 'Connect the salon’s Facebook Page'), href: '/salon/channels', go: L('Nối', 'Connect') });
  if (auto && postsOn && auto.counts.total === 0) todo.push({ text: L('Đưa ảnh, video của tiệm vào Kho (bỏ vào đúng ô trên trang Kho)', 'Give the machine the salon’s photos'), href: '/salon/office/autopilot', go: L('Thêm ảnh', 'Add') });
  if (waiting.length) todo.push({ text: L(`Xem ${waiting.length} bài máy đã làm, chờ anh/chị đồng ý`, `Review ${waiting.length} posts waiting for you`), href: '/salon/office/autopilot', go: L('Xem', 'Review') });
  if (auto && postsOn && auto.need > 0 && auto.counts.total > 0) todo.push({ text: L(`Thêm ảnh mới: còn thiếu ${auto.need} ảnh cho 2 tuần tới`, `Add photos: ${auto.need} more needed for the next 2 weeks`), href: '/salon/office/autopilot', go: L('Thêm', 'Add') });
  if (started && !started.ready) todo.push({ text: L('Mở Chrome trên máy tính, cài Lumio Ads Helper và nhập mã để AI dựng quảng cáo', 'Open Chrome on a computer, install Lumio Ads Helper and enter the code'), href: '/salon/office/ads', go: L('Hướng dẫn', 'How') });
  if (livePlan && owner) todo.push({ text: L('Xem bản nháp quảng cáo AI đã dựng, rồi tự bấm Đăng trong Trình quản lý quảng cáo', 'Review the ad draft and press Publish yourself in Ads Manager'), href: '/salon/office/ads', go: L('Xem', 'Open') });
  if (rev && !rev.connected) todo.push({ text: L('Nối Google của tiệm để máy trả lời đánh giá', 'Connect Google so reviews get answered'), href: '/salon/reviews-replies', go: L('Nối', 'Connect') });

  const card = (on: boolean): CSSProperties => ({ background: '#fff', borderRadius: 18, border: `1px solid ${on ? INK : LINE}`, boxShadow: on ? `0 6px 0 ${INK}` : 'none', padding: 18, display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 });
  const ttl: CSSProperties = { fontSize: 20, fontWeight: 800, letterSpacing: -0.3, lineHeight: 1.2, color: INK };
  const sub: CSSProperties = { fontSize: 15, lineHeight: 1.5, color: SOFT, margin: 0 };
  const st = (live: boolean): CSSProperties => ({ fontSize: 14, fontWeight: 600, padding: '10px 12px', borderRadius: 12, background: live ? '#ecfdf5' : '#f1f5f9', color: live ? '#065f46' : '#334155', lineHeight: 1.45 });
  const chip = (on: boolean): CSSProperties => ({ minHeight: 46, padding: '0 14px', borderRadius: 12, border: `1.5px solid ${on ? INK : '#cbd5e1'}`, background: on ? INK : '#fff', color: on ? '#fff' : INK, fontSize: 15, fontWeight: 700, flex: 1, whiteSpace: 'nowrap', cursor: 'pointer' });
  const small = (on: boolean): CSSProperties => ({ ...chip(on), minHeight: 36, fontSize: 13, flex: 'none', borderRadius: 99 });
  const go: CSSProperties = { minHeight: 54, borderRadius: 14, border: 0, background: CORAL, color: '#fff', fontSize: 18, fontWeight: 800, width: '100%', cursor: 'pointer' };
  const icon = (bg: string): CSSProperties => ({ flex: 'none', width: 46, height: 46, borderRadius: 14, display: 'grid', placeItems: 'center', fontSize: 22, background: bg });
  const head = (emoji: string, bg: string, title: string, toggle: ReactNode) => (
    <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}><span aria-hidden="true" style={icon(bg)}>{emoji}</span><div style={{ ...ttl, marginRight: 'auto', minWidth: 0 }}>{title}</div>{toggle}</div>
  );
  const q: CSSProperties = { fontSize: 14, fontWeight: 700, color: INK };
  const total = money(daily * days * 100);

  return (
    <div style={{ background: CREAM, color: INK, borderRadius: 20, padding: phone ? '18px max(14px, env(safe-area-inset-right, 0px)) 24px max(14px, env(safe-area-inset-left, 0px))' : 28, display: 'grid', gap: 18, maxWidth: 1180, minWidth: 0 }}>
      <div>
        <div style={{ fontSize: 13, fontWeight: 700, color: '#c2410c' }}>{user?.tenantName || ''}</div>
        <h1 style={{ margin: '2px 0 0', fontSize: phone ? 28 : 34, fontWeight: 800, letterSpacing: -0.6, lineHeight: 1.1, color: INK }}>{L('Marketing tự động', 'Marketing on autopilot')}</h1>
        <p style={{ ...sub, marginTop: 6 }}>{L('Bật việc anh/chị muốn. Máy làm phần còn lại.', 'Switch on what you want. The machine does the rest.')}</p>
      </div>

      {msg && <div role="status" style={{ ...st(msg.ok), background: msg.ok ? '#ecfdf5' : '#fef2f2', color: msg.ok ? '#065f46' : '#991b1b' }}>{msg.text}</div>}

      <div style={{ display: 'grid', gridTemplateColumns: phone ? 'minmax(0,1fr)' : 'minmax(0,1.2fr) minmax(0,1fr)', gap: 18 }}>
        <div style={{ background: INK, borderRadius: 18, padding: 18, color: '#fff' }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: SUN, marginBottom: 10 }}>{L('7 NGÀY QUA', 'LAST 7 DAYS')}</div>
          <div style={{ display: 'flex', gap: 14 }}>
            {[[String(postedWeek), L('bài đã đăng', 'posts published')], [String(waiting.length), L('bài chờ anh/chị xem', 'posts waiting for you')], [livePlan ? String(daysLeft(livePlan, today)) : '0', L('ngày quảng cáo còn lại', 'ad days left')]].map(([n, t]) => (
              <div key={t} style={{ flex: 1, minWidth: 0 }}><b style={{ display: 'block', fontSize: 30, fontWeight: 800, letterSpacing: -0.6, lineHeight: 1.1 }}>{n}</b><span style={{ fontSize: 13, color: '#cbd5e1' }}>{t}</span></div>
            ))}
          </div>
        </div>
        <div style={{ background: SUN, borderRadius: 18, padding: '16px 18px' }}>
          <div style={{ fontSize: 18, fontWeight: 800 }}>{todo.length ? L(`Cần anh/chị làm (${todo.length} việc)`, `For you to do (${todo.length})`) : L('Không có gì cần anh/chị làm', 'Nothing for you to do')}</div>
          {!todo.length && <p style={{ ...sub, color: INK, marginTop: 4 }}>{L('Máy đang tự lo. Có việc cần anh/chị, nó sẽ hiện ở đây.', 'The machine is taking care of it. Anything that needs you appears here.')}</p>}
          {todo.map((t, i) => (
            <div key={t.text} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '12px 0', borderBottom: i < todo.length - 1 ? '1px solid #f0e6c8' : 0 }}>
              <span style={{ flex: 'none', width: 28, height: 28, borderRadius: '50%', background: INK, color: SUN, display: 'grid', placeItems: 'center', fontSize: 13, fontWeight: 800 }}>{i + 1}</span>
              <span style={{ marginRight: 'auto', fontSize: 15, fontWeight: 600, minWidth: 0 }}>{t.text}</span>
              <Link href={t.href} style={{ fontSize: 14, fontWeight: 800, color: '#9a3412', whiteSpace: 'nowrap', minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>{t.go} →</Link>
            </div>
          ))}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: phone ? 'minmax(0,1fr)' : 'repeat(2, minmax(0,1fr))', gap: 18, alignItems: 'start' }}>
        {/* 1 — posts every week */}
        <div style={card(postsOn)}>
          {head('🖼️', '#e0f2fe', L('Đăng bài mỗi tuần', 'Posts every week'), <Toggle on={postsOn} label={L('Đăng bài mỗi tuần', 'Posts every week')} disabled={!auto?.canChange || busy === 'posts'} onFlip={() => void setMode(postsOn ? 'off' : 'review')} />)}
          <p style={sub}>{L('Máy tự làm bài và video từ ảnh của tiệm, rồi đăng lên các kênh tiệm đã nối.', 'The machine makes posts and clips from the salon’s photos and publishes them to the connected channels.')}</p>
          {postsOn ? (
            <>
              <div style={st(true)}>{L(`Đang bật · ${auto?.settings.perWeek ?? 3} bài mỗi tuần`, `On · ${auto?.settings.perWeek ?? 3} posts a week`)}{next ? L(` · bài kế tiếp: ${`${new Date(next.scheduledAt).toLocaleDateString('vi-VN', { weekday: 'long' })} ${new Date(next.scheduledAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`}`, ` · next: ${new Date(next.scheduledAt).toLocaleString()}`) : ''}</div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 14 }}>
                <span style={{ marginRight: 'auto', color: SOFT }}>{L('Trước khi đăng:', 'Before publishing:')}</span>
                <button type="button" style={small(mode === 'review')} disabled={!auto?.canChange} onClick={() => void setMode('review')}>{L('Tôi xem trước', 'I review first')}</button>
                <button type="button" style={small(mode === 'auto')} disabled={!auto?.canChange} onClick={() => void setMode('auto')}>{L('Máy tự đăng', 'Publish for me')}</button>
              </div>
            </>
          ) : <div style={st(false)}>{L('Đang tắt. Bật lên, máy lấy ảnh của tiệm để làm bài.', 'Off. Switch on and the machine starts from the salon’s photos.')}</div>}
        </div>

        {/* 2 — new customers */}
        <div style={card(!!livePlan || asking)}>
          {head('📣', '#ffe4dc', L('Kéo khách mới', 'New customers'), <Toggle on={!!livePlan || asking} label={L('Kéo khách mới', 'New customers')} disabled={!owner || !!livePlan} onFlip={() => { setAsking(!asking); setIdea(null); }} />)}
          <p style={sub}>{L('Chạy quảng cáo quanh tiệm với số tiền anh/chị chọn. Không vượt số đã đồng ý.', 'Run ads around the salon with the amount you choose. Never more than you agreed.')}</p>
          {livePlan ? (
            <>
              <div style={st(true)}>{L(`Đã đồng ý · ${money(livePlan.input.dailyCents)} mỗi ngày · còn ${daysLeft(livePlan, today)} ngày · tối đa ${money(livePlan.input.dailyCents * livePlan.input.days)}`, `Agreed · ${money(livePlan.input.dailyCents)} a day · ${daysLeft(livePlan, today)} days left · at most ${money(livePlan.input.dailyCents * livePlan.input.days)}`)}</div>
              {started && <div style={st(false)}>{started.ready ? L('AI đang dựng bản nháp trên máy của anh/chị.', 'The AI is building the draft on your computer.') : L(`Mã kết nối: ${started.code ?? ''}. Nhập vào Lumio Ads Helper trên Chrome.`, `Pairing code: ${started.code ?? ''}. Enter it in Lumio Ads Helper.`)}</div>}
              <Link href="/salon/office/ads" style={{ fontSize: 14, fontWeight: 800, color: '#9a3412', minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>{L('Xem AI làm và kết quả →', 'Watch the AI and see results →')}</Link>
              <p style={{ ...sub, fontSize: 13 }}>{L('Muốn dừng: tắt chiến dịch trong Trình quản lý quảng cáo của anh/chị.', 'To stop: turn the campaign off in your Ads Manager.')}</p>
            </>
          ) : asking && !idea ? (
            <>
              <div style={q}>{L('1. Mỗi ngày anh/chị muốn chi bao nhiêu?', '1. How much a day?')}</div>
              <div style={{ display: 'flex', gap: 8 }}>{[10, 20, 30].map((d) => <button key={d} type="button" style={chip(daily === d)} onClick={() => setDaily(d)}>${d}</button>)}</div>
              <div style={q}>{L('2. Chạy trong bao lâu?', '2. For how long?')}</div>
              <div style={{ display: 'flex', gap: 8 }}>{[7, 14, 30].map((d) => <button key={d} type="button" style={chip(days === d)} onClick={() => setDays(d)}>{L(`${d} ngày`, `${d} days`)}</button>)}</div>
              <div style={{ background: '#fff7d6', borderRadius: 12, padding: 12, fontSize: 15, lineHeight: 1.5 }}>{L('Tổng tối đa ', 'At most ')}<b>{total}</b>{L('. Quảng cáo hiện cho khách quanh tiệm, bấm vào là tới trang đặt lịch.', '. Shown to people around the salon; a tap opens your booking page.')}</div>
              <button type="button" style={go} disabled={busy === 'idea'} onClick={() => void seeAd()}>{busy === 'idea' ? L('Máy đang soạn quảng cáo…', 'Writing the ad…') : L('Xem quảng cáo máy soạn', 'See the ad')}</button>
            </>
          ) : asking && idea ? (
            <>
              {/^https:\/\//.test(idea.input.imageUrl) && <img src={idea.input.imageUrl} alt={L('Ảnh quảng cáo', 'Ad image')} style={{ width: '100%', aspectRatio: '1 / 1', objectFit: 'cover', borderRadius: 12 }} />}
              <div style={{ fontSize: 16, fontWeight: 800 }}>{idea.input.headline}</div>
              <p style={{ ...sub, color: INK }}>{idea.input.message}</p>
              <div style={{ background: '#fff7d6', borderRadius: 12, padding: 12, fontSize: 15, lineHeight: 1.5 }}>{money(idea.input.dailyCents)}{L(' mỗi ngày × ', ' a day × ')}{idea.input.days}{L(' ngày = tối đa ', ' days = at most ')}<b>{money(idea.input.dailyCents * idea.input.days)}</b></div>
              {(idea.adjusted ?? []).map((w) => <div key={w} style={{ fontSize: 13, color: '#9a3412' }}>{w}</div>)}
              {idea.missing.length > 0 && <div style={{ ...st(false), background: '#fef2f2', color: '#991b1b' }}>{L('Còn thiếu: ', 'Missing: ')}{idea.missing.join(' ')} <Link href="/salon/office/ads" style={{ fontWeight: 800, color: '#991b1b' }}>{L('Điền ở đây →', 'Fill in →')}</Link></div>}
              <button type="button" style={{ ...go, opacity: idea.missing.length ? 0.5 : 1 }} disabled={busy === 'agree' || idea.missing.length > 0} onClick={() => void agree()}>{busy === 'agree' ? L('Đang bắt đầu…', 'Starting…') : L('Đồng ý, bắt đầu', 'Agree and start')}</button>
              <div style={{ display: 'flex', gap: 16, fontSize: 14 }}>
                <button type="button" onClick={() => setIdea(null)} style={{ background: 'none', border: 0, padding: 0, minHeight: 44, color: SOFT, fontWeight: 700, cursor: 'pointer' }}>{L('← Đổi số tiền', '← Change amount')}</button>
                <Link href="/salon/office/ads" style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center', color: SOFT, fontWeight: 700 }}>{L('Sửa lời quảng cáo', 'Edit the words')}</Link>
              </div>
            </>
          ) : <div style={st(false)}>{owner ? L('Đang tắt. Bật lên, máy hỏi 2 câu rồi lo phần còn lại.', 'Off. Switch on: two questions, then the machine does the rest.') : L('Chỉ chủ tiệm bật được quảng cáo.', 'Only the owner can switch ads on.')}</div>}
        </div>

        {/* 3 — old customers */}
        <div style={card(keepOn)}>
          {head('💬', '#dcfce7', L('Giữ khách cũ', 'Keep customers'), null)}
          <p style={sub}>{L('Máy trả lời đánh giá và nhắn khách lâu chưa quay lại.', 'Answers reviews and messages customers who have not come back.')}</p>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <div style={{ marginRight: 'auto', minWidth: 0 }}><div style={{ fontSize: 15, fontWeight: 700 }}>{L('Nhắn khách lâu chưa quay lại', 'Win back lapsed customers')}</div><div style={{ fontSize: 13, color: SOFT }}>{L(`Sau ${camp?.winBack.daysSince ?? 45} ngày không ghé`, `After ${camp?.winBack.daysSince ?? 45} days away`)}</div></div>
            <Toggle on={!!camp?.winBack.enabled} label={L('Nhắn khách lâu chưa quay lại', 'Win back')} disabled={!camp || busy === 'win'} onFlip={() => void run('win', () => apiFetch('/campaigns/settings', { token, method: 'PATCH', body: { winBack: { enabled: !camp?.winBack.enabled } } }))} />
          </div>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <div style={{ marginRight: 'auto', minWidth: 0 }}><div style={{ fontSize: 15, fontWeight: 700 }}>{L('Trả lời đánh giá Google', 'Answer Google reviews')}</div><div style={{ fontSize: 13, color: SOFT }}>{rev?.connected ? L('Đánh giá xấu luôn chờ anh/chị duyệt', 'Low ratings always wait for you') : L('Cần nối Google của tiệm trước', 'Connect Google first')}</div></div>
            <Toggle on={!!rev?.enabled} label={L('Trả lời đánh giá Google', 'Answer Google reviews')} disabled={!rev?.connected || busy === 'rev'} onFlip={() => void run('rev', () => apiFetch('/google-reviews/settings', { token, method: 'POST', body: { enabled: !rev?.enabled } }))} />
          </div>
          <Link href="/salon/notifications" style={{ fontSize: 14, fontWeight: 800, color: '#9a3412', minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>{L('Nhắc lịch và xin đánh giá: xem ở Thông báo →', 'Reminders and review requests: see Notifications →')}</Link>
        </div>
        {/* 4 — recommended by AI (rt412) */}
        <div style={card(!!air?.on)}>
          {head('✨', '#ede9fe', L('Được AI giới thiệu', 'Recommended by AI'), null)}
          <p style={sub}>{L('Đưa thông tin đúng của tiệm tới nơi ChatGPT và Google AI đọc: hỏi đáp trên trang tiệm, hồ sơ Google, Yelp, Bing.', 'Puts the salon’s facts where ChatGPT and Google’s AI read them.')}</p>
          {air ? <div style={st(!!air.on)}>{air.on ? L(`Đang bật · ${air.faqs.filter((f) => f.status === 'live').length} câu hỏi đáp trên trang tiệm · sẵn sàng ${air.ready.score}%`, `On · ${air.faqs.filter((f) => f.status === 'live').length} answers live · ${air.ready.score}% ready`) : L(`Đang tắt · máy đã soạn sẵn ${air.faqs.length} câu hỏi đáp từ thông tin của tiệm`, `Off · ${air.faqs.length} answers drafted from the salon’s facts`)}</div> : <div style={st(false)}>{L('Chỉ chủ tiệm mở được mục này.', 'Only the owner can open this.')}</div>}
          <Link href="/salon/office/ai-ready" style={{ fontSize: 14, fontWeight: 800, color: '#9a3412', minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>{air?.on ? L('Xem và chỉnh →', 'Open →') : L('Đọc câu trả lời máy soạn rồi bật →', 'Read the drafts and switch on →')}</Link>
        </div>
      </div>

      <Link href="/salon/office" style={{ fontSize: 14, color: SOFT, minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>{L('Nâng cao: xem từng phần chi tiết (dành cho đội Lumio) →', 'Advanced: every room in detail →')}</Link>
    </div>
  );
}
