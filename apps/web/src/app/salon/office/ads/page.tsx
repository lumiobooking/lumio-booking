'use client';

/**
 * Văn phòng AI › Quảng cáo (rt363) — Khoa's ad plans through Meta's official
 * API. The rails (ads-plan.ts): the owner's approved budget is a hard cap, a
 * lifetime budget with an end date, everything built paused, started only by
 * the owner; while Meta has not granted Lumio ads_management (or Lumio's
 * switch is off) "Bật chạy" is a dry run that shows what would be sent.
 */

import { useCallback, useEffect, useState } from 'react';
import { SalonShell } from '../../../../components/SalonShell';
import { useAuth } from '../../../../lib/auth';
import { apiFetch } from '../../../../lib/api';
import { Card, PageTitle, PreviewNote, btn, useVi } from '../../../../components/office/OfficeKit';
import { AdsRunPanel, type AdRun } from '../../../../components/office/AdsRunPanel';

interface PlanInput {
  name: string; dailyCents: number; days: number; startDay: string; address: string; radiusMi: number;
  ageMin: number; ageMax: number; gender: string; destination: string; message: string; headline: string; imageUrl: string;
}
interface Plan { id: string; name: string; status: string; input: PlanInput; lastError: string | null; problems: string[]; calls: { step: string; body: Record<string, unknown> }[] | null }
interface View {
  canDecide: boolean; connected: boolean; hasPage: boolean; writesOn: boolean;
  approved: { dailyCents: number; until: string; title: string } | null;
  defaults: { address: string; destination: string; startDay: string; radiusMi: number; ageMin: number; ageMax: number; gender: string };
  plans: Plan[];
}

const STATUS: Record<string, [string, string]> = {
  draft: ['Nháp', 'var(--c94a3b8)'], approved: ['Đã duyệt — chờ bật', 'var(--ink-link)'], dry_run: ['Chạy thử (chưa gửi Meta)', 'var(--ink-warn)'],
  live: ['Đang chạy', 'var(--ink-good)'], paused: ['Đã dừng', 'var(--c94a3b8)'], stopped: ['Đã dừng', 'var(--c94a3b8)'], failed: ['Meta từ chối', 'var(--ink-bad)'],
};

export default function AdsPage() { return <SalonShell><Inner /></SalonShell>; }

function Inner() {
  const { token } = useAuth();
  const { L } = useVi();
  const [view, setView] = useState<View | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [form, setForm] = useState<PlanInput | null>(null);
  // rt404: the newest AI build of each plan (owner only; a manager gets none).
  const [runs, setRuns] = useState<Record<string, AdRun>>({});
  // rt405: the analyst's reasons and gaps for the plan it just filled in.
  const [idea, setIdea] = useState<{ why: string[]; missing: string[]; wordsBy: string } | null>(null);
  // rt406: the one-press flow, the pairing code of the run it starts, and the linked computers.
  const [quick, setQuick] = useState<{ input: PlanInput; why: string[]; missing: string[]; understood?: string[]; adjusted?: string[] } | null>(null);
  // rt408: the owner's own sentence ("gel manicure, $20 mỗi ngày trong 10 ngày, nữ quanh tiệm 5 dặm").
  const [command, setCommand] = useState('');
  const [fresh, setFresh] = useState<Record<string, string>>({});
  const [links, setLinks] = useState<{ id: string; label: string; lastSeenAt: string | null; online: boolean }[]>([]);
  const loadLinks = useCallback(() => { if (token) void apiFetch<typeof links>('/ai-office/ad-runs/links', { token, quiet: true } as never).then(setLinks).catch(() => undefined); }, [token]);
  const analyse = async () => {
    setBusy('quick'); setMsg(null);
    try { const r = await apiFetch<{ input: PlanInput; why: string[]; missing: string[]; understood?: string[]; adjusted?: string[] }>('/ai-office/ad-plans/suggest', { token, method: 'POST', body: { command: command.trim().slice(0, 400) } }); setQuick(r); }
    catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'Lỗi' }); }
    finally { setBusy(null); }
  };
  const agree = async () => {
    if (!quick) return;
    setBusy('agree'); setMsg(null);
    try {
      const p = await apiFetch<{ id: string }>('/ai-office/ad-plans/quick', { token, method: 'POST', body: { agree: true, input: quick.input } });
      const r = await apiFetch<AdRun>('/ai-office/ad-runs', { token, method: 'POST', body: { planId: p.id, kind: 'build' } });
      if (r.code) setFresh((f) => ({ ...f, [r.id]: r.code as string }));
      setRuns((m) => ({ ...m, [`${p.id}:build`]: r }));
      setQuick(null);
      await load(); loadLinks();
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'Lỗi' }); }
    finally { setBusy(null); }
  };
  const suggest = async () => {
    setBusy('suggest'); setMsg(null);
    try {
      const r = await apiFetch<{ input: PlanInput; why: string[]; missing: string[]; wordsBy: string }>('/ai-office/ad-plans/suggest', { token, method: 'POST' });
      setForm(r.input); setIdea({ why: r.why, missing: r.missing, wordsBy: r.wordsBy });
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'Lỗi' }); }
    finally { setBusy(null); }
  };

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const v = await apiFetch<View>('/ai-office/ad-plans', { token });
      setView(v); setErr(null);
      if (v.canDecide) void apiFetch<AdRun[]>('/ai-office/ad-runs', { token, quiet: true } as never).then((list) => setRuns((cur) => ({ ...Object.fromEntries(list.map((r) => [`${r.planId}:${r.kind ?? 'build'}`, r])), ...Object.fromEntries(Object.entries(cur).filter(([, r]) => !!r.code)) }))).catch(() => undefined);
      setForm((f) => f ?? {
        name: 'Quảng cáo đặt lịch', dailyCents: v.approved?.dailyCents ?? 1000, days: 7, startDay: v.defaults.startDay, address: v.defaults.address,
        radiusMi: v.defaults.radiusMi, ageMin: v.defaults.ageMin, ageMax: v.defaults.ageMax, gender: v.defaults.gender, destination: v.defaults.destination,
        message: '', headline: '', imageUrl: '',
      });
    } catch (e) { setErr(e instanceof Error ? e.message : 'Lỗi tải'); }
  }, [token]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { loadLinks(); }, [loadLinks]);
  // rt409: one automatic, read-only reading a day on a linked computer (the owner's own switch).
  const [daily, setDaily] = useState<boolean | null>(null);
  useEffect(() => { if (token && view?.canDecide) void apiFetch<{ on: boolean }>('/ai-office/ad-runs/daily-read', { token, quiet: true } as never).then((r) => setDaily(r.on)).catch(() => undefined); }, [token, view?.canDecide]);
  const flipDaily = async () => {
    try { const r = await apiFetch<{ on: boolean }>('/ai-office/ad-runs/daily-read', { token, method: 'POST', body: { on: !daily } }); setDaily(r.on); }
    catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'Lỗi' }); }
  };

  const act = async (key: string, fn: () => Promise<unknown>, ok?: string) => {
    setBusy(key); setMsg(null);
    try { const r = await fn(); if (ok) setMsg({ ok: true, text: ok }); await load(); return r; }
    catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'Lỗi' }); return null; }
    finally { setBusy(null); }
  };

  if (err) return <div style={{ padding: 16 }}><PreviewNote /><Card><p style={{ color: 'var(--ink-bad)', margin: 0 }}>{err}</p></Card></div>;
  if (!view || !form) return <div style={{ padding: 16, color: 'var(--c94a3b8)' }}>{L('Đang tải…', 'Loading…')}</div>;
  const set = (k: keyof PlanInput, v: string | number) => setForm({ ...form, [k]: v });

  return (
    <div style={{ padding: 16, maxWidth: 980, margin: '0 auto', display: 'grid', gap: 14 }}>
      <PreviewNote />
      <PageTitle title={L('Quảng cáo — Khoa', 'Ads — Khoa')} sub={L('Lên chiến dịch đặt lịch qua API chính thức của Meta. Không mật khẩu, không vượt ngân sách chủ đã duyệt, chỉ chạy khi chủ bấm.', 'Booking campaigns through Meta’s official API. No passwords, never above the budget you approved, runs only when you press start.')} />
      {msg && <div role="status" style={{ padding: '10px 12px', borderRadius: 10, background: msg.ok ? 'var(--c052e16)' : 'var(--c450a0a)', color: msg.ok ? 'var(--ink-good)' : 'var(--ink-bad)', fontSize: 14 }}>{msg.text}</div>}

      {view.canDecide && (
        <Card>
          <h2 style={h2}>{L('Lên quảng cáo', 'Run an ad')}</h2>
          {!quick && (
            <div style={{ display: 'grid', gap: 8 }}>
              <label htmlFor="ad-command" style={{ fontSize: 13, color: 'var(--ce2e8f0)', fontWeight: 600 }}>{L('Anh/chị muốn chạy quảng cáo thế nào? (không bắt buộc)', 'How do you want to run the ad? (optional)')}</label>
              <textarea id="ad-command" style={{ ...inp, minHeight: 64 }} maxLength={400} value={command} onChange={(e) => setCommand(e.target.value)}
                placeholder={L('Ví dụ: chạy quảng cáo gel manicure, $20 mỗi ngày trong 10 ngày, khách nữ quanh tiệm 5 dặm', 'e.g. gel manicure ad, $20 a day for 10 days, women within 5 miles')} />
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {[L('$15 mỗi ngày trong 7 ngày', '$15 a day for 7 days'), L('tổng $200 trong 2 tuần, quanh tiệm 5 dặm', '$200 total over 2 weeks, within 5 miles'), L('khách nữ 25-55 tuổi, bắt đầu từ mai', 'women 25-55, start tomorrow')].map((x) => (
                  <button key={x} type="button" onClick={() => setCommand(x)} style={{ fontSize: 12, padding: '5px 10px', borderRadius: 999, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--c94a3b8)', cursor: 'pointer' }}>{x}</button>
                ))}
              </div>
              <div><button type="button" style={btn('primary')} disabled={busy === 'quick'} onClick={() => void analyse()}>{busy === 'quick' ? L('AI đang phân tích tiệm…', 'Analysing the salon…') : L('🚀 Lên quảng cáo', '🚀 Run an ad')}</button></div>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--c94a3b8)' }}>{L('Để trống thì AI tự đề xuất. AI lấy thông tin có sẵn của tiệm trong Lumio (địa chỉ, dịch vụ, ảnh, link đặt lịch), viết kế hoạch và đưa anh/chị xem. Anh/chị đồng ý thì AI mới dựng thành bản nháp trong Trình quản lý quảng cáo trên máy của anh/chị.', 'Leave it empty and the AI proposes. It uses what Lumio already knows about the salon, writes a plan and shows it to you. Only if you agree does it build a draft in your own Ads Manager.')}</p>
            </div>
          )}
          {quick && (
            <div style={{ display: 'grid', gap: 10 }}>
              {(quick.understood?.length ?? 0) > 0 && (
                <div style={{ display: 'grid', gap: 4, padding: '10px 12px', borderRadius: 10, border: '1px solid var(--c334155)' }}>
                  <strong style={{ fontSize: 13, color: 'var(--ce2e8f0)' }}>{L('AI hiểu câu lệnh của anh/chị là', 'What the AI understood')}</strong>
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: 'var(--ce2e8f0)', display: 'grid', gap: 3 }}>{quick.understood!.map((w) => <li key={w}>{w}</li>)}</ul>
                </div>
              )}
              {(quick.adjusted?.length ?? 0) > 0 && <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: 'var(--ink-warn)', display: 'grid', gap: 3 }}>{quick.adjusted!.map((w) => <li key={w}>{w}</li>)}</ul>}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(240px, 100%), 1fr))', gap: 10 }}>
                <Field label={L('Mỗi ngày', 'Per day')}><input style={inp} inputMode="decimal" value={(quick.input.dailyCents / 100).toString()} onChange={(e) => setQuick({ ...quick, input: { ...quick.input, dailyCents: Math.round(Number(e.target.value.replace(',', '.')) * 100) || 0 } })} /></Field>
                <Field label={L('Số ngày', 'Days')}><input style={inp} type="number" min={1} max={30} value={quick.input.days} onChange={(e) => setQuick({ ...quick, input: { ...quick.input, days: Number(e.target.value) } })} /></Field>
              </div>
              <p style={{ margin: 0, fontSize: 16, color: 'var(--ce2e8f0)' }}>{L('Tổng tối đa: ', 'At most: ')}<b>{((quick.input.dailyCents * quick.input.days) / 100).toFixed(2)}</b> <span style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{L(`(từ ${quick.input.startDay}, ${quick.input.radiusMi} dặm quanh ${quick.input.address || 'tiệm'})`, `(from ${quick.input.startDay}, ${quick.input.radiusMi} mi around ${quick.input.address || 'the salon'})`)}</span></p>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                {/^https:\/\//.test(quick.input.imageUrl) && <img src={quick.input.imageUrl} alt={L('Ảnh quảng cáo', 'Ad image')} style={{ width: 120, height: 120, objectFit: 'cover', borderRadius: 10, border: '1px solid var(--line)' }} />}
                <div style={{ flex: '1 1 260px', minWidth: 0, display: 'grid', gap: 6 }}>
                  <Field label={L('Tiêu đề', 'Headline')}><input style={inp} maxLength={80} value={quick.input.headline} onChange={(e) => setQuick({ ...quick, input: { ...quick.input, headline: e.target.value } })} /></Field>
                  <Field label={L('Nội dung', 'Text')}><textarea style={{ ...inp, minHeight: 70 }} value={quick.input.message} onChange={(e) => setQuick({ ...quick, input: { ...quick.input, message: e.target.value } })} /></Field>
                </div>
              </div>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: 'var(--ce2e8f0)', display: 'grid', gap: 3 }}>{quick.why.map((w) => <li key={w}>{w}</li>)}</ul>
              {quick.missing.length > 0 && <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: 'var(--ink-warn)', display: 'grid', gap: 3 }}>{quick.missing.map((w) => <li key={w}>{L('Còn thiếu: ', 'Missing: ')}{w}</li>)}</ul>}
              {quick.missing.length > 0 && <p style={{ margin: 0, fontSize: 13, color: 'var(--c94a3b8)' }}>{L('Điền phần còn thiếu ở mục "Kế hoạch mới" bên dưới (bấm "Để AI phân tích" ở đó để lấy lại bản này).', 'Fill in what is missing under "New plan" below.')}</p>}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" style={btn('primary')} disabled={busy === 'agree' || quick.missing.length > 0} onClick={() => void agree()}>{busy === 'agree' ? L('Đang bắt đầu…', 'Starting…') : L(`Đồng ý chi tối đa ${((quick.input.dailyCents * quick.input.days) / 100).toFixed(2)} và để AI dựng`, `Agree to at most ${((quick.input.dailyCents * quick.input.days) / 100).toFixed(2)} and let the AI build`)}</button>
                <button type="button" style={btn()} onClick={() => setQuick(null)}>{L('Thôi', 'Cancel')}</button>
              </div>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--c94a3b8)' }}>{L('Bấm đồng ý là anh/chị duyệt ngân sách và kế hoạch này. Chưa có tiền nào bị trừ: AI chỉ dựng bản nháp, anh/chị tự bấm Đăng trong Trình quản lý quảng cáo.', 'Agreeing approves this budget and plan. No money is spent yet: the AI only builds a draft and you press Publish yourself.')}</p>
            </div>
          )}
          {links.length > 0 && (
            <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--line)', display: 'grid', gap: 6 }}>
              <div style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{L('Máy đã kết nối với tiệm (AI tự bắt đầu trên máy này, không cần mã):', 'Computers linked to this salon:')}</div>
              {links.map((l) => (
                <div key={l.id} style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', fontSize: 14, color: 'var(--ce2e8f0)' }}>
                  <span>{l.label || L('Máy tính', 'Computer')}</span>
                  <span style={{ color: l.online ? 'var(--ink-good)' : 'var(--c94a3b8)', fontSize: 13 }}>{l.online ? L('đang mở Trình quản lý quảng cáo', 'online') : l.lastSeenAt ? L(`lần cuối ${new Date(l.lastSeenAt).toLocaleString()}`, `last seen ${new Date(l.lastSeenAt).toLocaleString()}`) : ''}</span>
                  <button type="button" style={{ ...btn(), marginLeft: 'auto' }} onClick={() => void apiFetch(`/ai-office/ad-runs/links/${l.id}/revoke`, { token, method: 'POST' }).then(loadLinks).catch((e) => setMsg({ ok: false, text: e instanceof Error ? e.message : 'Lỗi' }))}>{L('Ngắt máy này', 'Unlink')}</button>
                </div>
              ))}
              {daily !== null && (
                <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', marginTop: 6, fontSize: 14, color: 'var(--ce2e8f0)', cursor: 'pointer' }}>
                  <input type="checkbox" checked={daily} onChange={() => void flipDaily()} style={{ marginTop: 3 }} />
                  <span>
                    <b>{L('Tự đọc kết quả mỗi ngày', 'Read results every day')}</b>
                    <span style={{ display: 'block', fontSize: 13, color: 'var(--c94a3b8)' }}>{L('Khi máy này đang bật Chrome, mỗi ngày AI tự mở Trình quản lý quảng cáo ở một tab nền, đọc số đã chi và kết quả của chiến dịch đang chạy rồi báo vào Lumio. AI chỉ đọc, không sửa và không bật tắt gì. Chi vượt mức đã duyệt thì Lumio cảnh báo.', 'While Chrome is open on this computer, once a day the AI opens Ads Manager in a background tab, reads spend and results of running campaigns and reports them here. Read-only.')}</span>
                  </span>
                </label>
              )}
            </div>
          )}
        </Card>
      )}

      <Card>
        <h2 style={h2}>{L('Tình trạng', 'Status')}</h2>
        <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14, color: 'var(--ce2e8f0)', lineHeight: 1.7 }}>
          <li>{L('Ngân sách chủ đã duyệt: ', 'Approved budget: ')}{view.approved ? <b>{(view.approved.dailyCents / 100).toFixed(2)}{L('/ngày đến ', '/day until ')}{view.approved.until}</b> : <span style={{ color: 'var(--ink-warn)' }}>{L('chưa có — đề xuất ở Phòng Marketing (Khoa · Ngân sách quảng cáo) rồi duyệt', 'none — propose in Marketing (Khoa · Ad budget), then approve')}</span>}</li>
          <li>{L('Tài khoản quảng cáo Meta: ', 'Meta ad account: ')}{view.connected ? <span style={{ color: 'var(--ink-good)' }}>{L('đã nối', 'connected')}</span> : <span style={{ color: 'var(--ink-warn)' }}>{L('chưa nối', 'not connected')}</span>}{' · '}Facebook Page: {view.hasPage ? '✓' : '✗'}</li>
          <li>{L('Gửi thật cho Meta: ', 'Real sends to Meta: ')}{view.writesOn ? <span style={{ color: 'var(--ink-good)' }}>{L('đang bật', 'on')}</span> : <span style={{ color: 'var(--ink-warn)' }}>{L('chưa bật — "Bật chạy" sẽ chạy thử và cho xem các lệnh', 'off — "Start" runs a dry run and shows the requests')}</span>}</li>
        </ul>
      </Card>

      <Card>
        <h2 style={h2}>{L('Kế hoạch mới', 'New plan')}</h2>
        <div style={{ display: 'grid', gap: 8, marginBottom: 10 }}>
          <div><button type="button" style={btn()} disabled={busy === 'suggest'} onClick={() => void suggest()}>{busy === 'suggest' ? L('AI đang phân tích tiệm…', 'Analysing the salon…') : L('🧠 Để AI phân tích tiệm và đề xuất kế hoạch', '🧠 Let the AI analyse the salon and draft a plan')}</button></div>
          {idea && (
            <div style={{ padding: 10, borderRadius: 10, border: '1px solid var(--line)', fontSize: 13, display: 'grid', gap: 6 }}>
              <strong style={{ color: 'var(--ce2e8f0)' }}>{L('Vì sao AI đề xuất như vậy', 'Why the AI suggests this')}</strong>
              <ul style={{ margin: 0, paddingLeft: 18, color: 'var(--ce2e8f0)', display: 'grid', gap: 3 }}>{idea.why.map((w) => <li key={w}>{w}</li>)}</ul>
              {idea.missing.length > 0 && <ul style={{ margin: 0, paddingLeft: 18, color: 'var(--ink-warn)', display: 'grid', gap: 3 }}>{idea.missing.map((w) => <li key={w}>{L('Còn thiếu: ', 'Missing: ')}{w}</li>)}</ul>}
              <span style={{ color: 'var(--c94a3b8)' }}>{L('Đây là bản đề xuất. Anh/chị đọc, sửa rồi bấm Lưu nháp; chưa có gì được lưu hay chạy.', 'This is a suggestion. Read it, edit it, then save the draft; nothing has been saved or run.')}</span>
            </div>
          )}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
          <Field label={L('Tên', 'Name')}><input style={inp} value={form.name} onChange={(e) => set('name', e.target.value)} /></Field>
          <Field label={L('Ngân sách/ngày', 'Daily budget')}><input style={inp} inputMode="decimal" value={(form.dailyCents / 100).toString()} onChange={(e) => set('dailyCents', Math.round(Number(e.target.value.replace(',', '.')) * 100) || 0)} /></Field>
          <Field label={L('Số ngày', 'Days')}><input style={inp} type="number" min={1} max={30} value={form.days} onChange={(e) => set('days', Number(e.target.value))} /></Field>
          <Field label={L('Bắt đầu', 'Start')}><input style={inp} type="date" value={form.startDay} onChange={(e) => set('startDay', e.target.value)} /></Field>
          <Field label={L('Địa chỉ tiệm', 'Salon address')}><input style={inp} value={form.address} onChange={(e) => set('address', e.target.value)} /></Field>
          <Field label={L('Bán kính (dặm)', 'Radius (mi)')}><input style={inp} type="number" min={1} max={25} value={form.radiusMi} onChange={(e) => set('radiusMi', Number(e.target.value))} /></Field>
          <Field label={L('Tuổi', 'Age')}>
            <div style={{ display: 'flex', gap: 6 }}>
              <input style={inp} type="number" min={18} max={65} value={form.ageMin} onChange={(e) => set('ageMin', Number(e.target.value))} />
              <input style={inp} type="number" min={18} max={65} value={form.ageMax} onChange={(e) => set('ageMax', Number(e.target.value))} />
            </div>
          </Field>
          <Field label={L('Giới tính', 'Gender')}>
            <select style={inp} value={form.gender} onChange={(e) => set('gender', e.target.value)}>
              <option value="women">{L('Nữ', 'Women')}</option><option value="all">{L('Tất cả', 'All')}</option><option value="men">{L('Nam', 'Men')}</option>
            </select>
          </Field>
          <Field label={L('Link đặt lịch', 'Booking link')}><input style={inp} value={form.destination} onChange={(e) => set('destination', e.target.value)} /></Field>
          <Field label={L('Ảnh quảng cáo (link https)', 'Ad image (https link)')}><input style={inp} value={form.imageUrl} onChange={(e) => set('imageUrl', e.target.value)} placeholder="https://media.lumiobooking.com/…" /></Field>
          <Field label={L('Tiêu đề', 'Headline')}><input style={inp} maxLength={80} value={form.headline} onChange={(e) => set('headline', e.target.value)} /></Field>
        </div>
        <Field label={L('Nội dung quảng cáo', 'Ad text')}><textarea style={{ ...inp, minHeight: 80 }} value={form.message} onChange={(e) => set('message', e.target.value)} /></Field>
        <p style={{ margin: '8px 0', fontSize: 13, color: 'var(--c94a3b8)' }}>
          {L(`Tổng tối đa: ${((form.dailyCents * form.days) / 100).toFixed(2)} — Meta không thể chi quá số này. Tối ưu theo lượt xem trang đặt lịch, chạy Facebook + Instagram, không chạy Audience Network.`,
            `Total at most ${((form.dailyCents * form.days) / 100).toFixed(2)} — Meta cannot spend more. Optimised for booking-page views, Facebook + Instagram, no Audience Network.`)}
        </p>
        <button type="button" style={btn('primary')} disabled={busy === 'new'} onClick={() => act('new', () => apiFetch('/ai-office/ad-plans', { token, method: 'POST', body: form }), L('Đã lưu nháp. Chủ tiệm duyệt rồi mới bật được.', 'Draft saved. The owner approves before it can start.'))}>
          {L('Lưu nháp', 'Save draft')}
        </button>
      </Card>

      <Card>
        <h2 style={h2}>{L('Các kế hoạch', 'Plans')}</h2>
        {!view.plans.length && <p style={{ margin: 0, fontSize: 14, color: 'var(--c94a3b8)' }}>{L('Chưa có kế hoạch.', 'No plans yet.')}</p>}
        <div style={{ display: 'grid', gap: 10 }}>
          {view.plans.map((p) => {
            const [label, color] = STATUS[p.status] ?? [p.status, 'var(--c94a3b8)'];
            return (
              <article key={p.id} style={{ padding: 10, borderRadius: 10, border: '1px solid var(--line)', display: 'grid', gap: 6 }}>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'baseline', fontSize: 14 }}>
                  <strong style={{ color: 'var(--ce2e8f0)' }}>{p.name}</strong>
                  <span style={{ color }}>{label}</span>
                  <span style={{ color: 'var(--c94a3b8)' }}>{(p.input.dailyCents / 100).toFixed(2)}/{L('ngày', 'day')} × {p.input.days} · {p.input.radiusMi} mi · {p.input.startDay}</span>
                </div>
                {p.problems.length > 0 && ['draft', 'approved', 'dry_run'].includes(p.status) && <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: 'var(--ink-warn)' }}>{p.problems.map((x) => <li key={x}>{x}</li>)}</ul>}
                {p.lastError && <p style={{ margin: 0, fontSize: 13, color: p.status === 'failed' ? 'var(--ink-bad)' : 'var(--ink-warn)' }}>{p.lastError}</p>}
                {view.canDecide && (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {p.status === 'draft' && <button type="button" style={btn('primary')} disabled={busy === p.id || p.problems.length > 0} onClick={() => act(p.id, () => apiFetch(`/ai-office/ad-plans/${p.id}/approve`, { token, method: 'POST' }), L('Đã duyệt.', 'Approved.'))}>{L('Duyệt', 'Approve')}</button>}
                    {(p.status === 'approved' || p.status === 'dry_run') && <button type="button" style={btn('primary')} disabled={busy === p.id} onClick={() => act(p.id, () => apiFetch(`/ai-office/ad-plans/${p.id}/launch`, { token, method: 'POST' }))}>{L('Bật chạy', 'Start')}</button>}
                    {['live', 'approved', 'dry_run', 'draft'].includes(p.status) && <button type="button" style={btn()} disabled={busy === p.id} onClick={() => act(p.id, () => apiFetch(`/ai-office/ad-plans/${p.id}/stop`, { token, method: 'POST' }), L('Đã dừng.', 'Stopped.'))}>{L('Dừng', 'Stop')}</button>}
                  </div>
                )}
                {view.canDecide && (p.status === 'approved' || p.status === 'dry_run') && <AdsRunPanel key={runs[`${p.id}:build`]?.id ?? 'none'} token={token} planId={p.id} kind="build" initial={runs[`${p.id}:build`] ?? null} initialCode={fresh[runs[`${p.id}:build`]?.id ?? ''] ?? null} />}
                {view.canDecide && p.status !== 'draft' && <AdsRunPanel key={runs[`${p.id}:stats`]?.id ?? 'none-s'} token={token} planId={p.id} kind="stats" initial={runs[`${p.id}:stats`] ?? null} />}
                {p.calls && (
                  <details>
                    <summary style={{ cursor: 'pointer', fontSize: 13, color: 'var(--ink-link)' }}>{L('Xem các lệnh sẽ gửi cho Meta (chạy thử)', 'See the requests that would go to Meta (dry run)')}</summary>
                    <pre style={{ margin: '6px 0 0', padding: 10, borderRadius: 8, background: 'var(--c0f172a)', color: 'var(--ce2e8f0)', fontSize: 12, overflowX: 'auto', maxHeight: 360 }}>{JSON.stringify(p.calls, null, 2)}</pre>
                  </details>
                )}
              </article>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label style={{ display: 'grid', gap: 4, fontSize: 13, color: 'var(--c94a3b8)', marginTop: 6 }}>{label}{children}</label>;
}
const h2 = { margin: '0 0 10px', fontSize: 16, color: 'var(--ce2e8f0)' } as const;
const inp = { width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--c334155)', background: 'var(--c0f172a)', color: 'var(--ce2e8f0)', fontSize: 14 } as const;
