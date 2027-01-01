'use client';

/** rt760 — one shop, four steps, one open at a time: show the programs, call and explain, the owner says yes, switch on. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from '../../lib/api';
import { Four, StepCard } from './Steps';
import { RESULT, T, btn, card, dayText, field, h2, quiet, shift, solid, warnBox, when, type ShopEvent, type ShopFile } from './rollout-ui';

const Choice = ({ label, list, value, onPick }: { label: string; list: [string, string, boolean?][]; value: string; onPick: (v: string) => void }) => (
  <div role="group" aria-label={label} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>{list.map(([k, name, off]) => <button key={k} type="button" disabled={off} aria-pressed={value === k} onClick={() => onPick(value === k ? '' : k)} style={{ ...btn(value === k), flex: '1 1 120px', opacity: off ? 0.5 : 1 }}>{name}</button>)}</div>
);

function saying(e: ShopEvent): string {
  const parts = (x: string[] | null) => (x ?? []).map((i) => (i === 'media' ? 'hình và video' : 'chương trình kéo khách')).join(', ');
  switch (e.kind) {
    case 'contact': return [RESULT[e.result ?? ''] ?? 'Liên hệ', e.media === 'send' ? 'khách sẽ gửi hình' : e.media === 'help' ? 'khách cần hỗ trợ chụp' : '', e.programs === 'run' ? 'khách muốn chạy chương trình' : e.programs === 'edit' ? 'khách muốn chỉnh chương trình' : '', e.dueOn ? `hẹn ${dayText(e.dueOn)}` : ''].filter(Boolean).join(', ');
    case 'opened': return 'Link xác nhận đã được mở'; case 'code': return `Gửi mã tới ${e.to ?? 'chủ tiệm'}`; case 'confirm': return `Chủ tiệm xác nhận: ${parts(e.items)} (mã gửi tới ${e.to ?? ''})`;
    case 'change': return 'Chủ tiệm muốn sửa lại'; case 'denied': return 'Chủ tiệm bấm "Chưa ai liên hệ với tôi"'; case 'remind': return 'Nhắc khách xác nhận'; case 'assigned': return e.to ? `Giao cho ${e.to}` : 'Bỏ giao'; case 'settled': return 'Đã xử lý báo cáo không khớp'; case 'step': return e.result === 'done' ? 'Đã bật chương trình và hướng dẫn tiệm' : e.result === 'stuck' ? 'Đang vướng' : 'Bỏ đánh dấu đã bật'; case 'owner': return `Đổi nơi nhận mã: ${e.to ?? ''}`; default: return e.kind;
  }
}
const source = (e: ShopEvent): [string, string] => (['confirm', 'change', 'denied'].includes(e.kind) ? ['Chủ tiệm bấm trên link', T.good] : e.kind === 'contact' || e.kind === 'remind' || (e.kind === 'step' && e.result !== 'undo') ? [`${e.by ?? 'Nhân viên'} tự ghi`, T.warn] : e.by ? [e.by, T.mute] : ['Hệ thống', T.mute]);

export function ShopSheet({ id, token, boss, lead = boss, people, onClose, onChanged, onEnter }: { id: string; token: string; boss: boolean; lead?: boolean; people: { id: string; name: string }[]; onClose: () => void; onChanged: () => void; onEnter: (tenantId: string, href: string) => void }) {
  const [s, setS] = useState<ShopFile | null>(null); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [again, setAgain] = useState(false); const [done, setDone] = useState('');
  const [result, setResult] = useState(''); const [media, setMedia] = useState(''); const [programs, setPrograms] = useState(''); const [note, setNote] = useState(''); const [due, setDue] = useState('');
  const [msg, setMsg] = useState<{ text: string; mailed?: boolean } | null>(null); const [copied, setCopied] = useState(''); const [own, setOwn] = useState<{ phone: string; email: string } | null>(null); const box = useRef<HTMLDivElement>(null);
  const load = useCallback(async () => { try { setS(await apiFetch<ShopFile>(`/support/rollout/shops/${id}`, { token, quiet: true })); } catch (e) { setErr(e instanceof Error ? e.message : 'Chưa tải được.'); } }, [id, token]);
  useEffect(() => { void load(); box.current?.focus(); const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc); }, [load, onClose]);
  const post = async <R,>(path: string, body: unknown = {}): Promise<R | null> => { setBusy(true); setErr(''); try { const r = await apiFetch<R>(`/support/rollout/shops/${id}/${path}`, { method: 'POST', token, body, quiet: true }); await load(); onChanged(); return r; } catch (e) { setErr(e instanceof Error ? e.message : 'Chưa lưu được.'); return null; } finally { setBusy(false); } };
  const save = async () => { const r = await post<{ message: string | null; mailed: boolean }>('call', { result, media: media || null, programs: programs === 'think' ? null : programs || null, note: note || (programs === 'think' ? 'Khách chưa quyết' : ''), dueOn: due || null }); if (!r) return; setAgain(false); setResult(''); setMedia(''); setPrograms(''); setNote(''); setDue(''); setMsg(r.message ? { text: r.message, mailed: r.mailed } : null); };
  const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); setCopied(text); window.setTimeout(() => setCopied(''), 2500); } catch { setErr('Trình duyệt không cho sao chép. Chọn đoạn tin rồi sao chép.'); } };
  const act = async (a: string) => { if (await post('step', { act: a, note: done })) setDone(''); };
  const needDay = result === 'later' || (result === 'talk' && media === 'send');
  // one step is open at a time; "call again" opens the second one whatever the stage
  const now = !s ? 0 : again ? 2 : s.stage === 'finish' ? 5 : s.stage === 'doing' ? 4 : s.stage === 'wait' ? 3 : s.sent ? 2 : 1;
  const at = (n: number): 'done' | 'now' | 'later' => (n === now ? 'now' : s?.marks[n - 1] ? 'done' : 'later');
  const invite = s?.plan ? `Chào anh/chị, em là ${s.me} bên Lumio. Anh/chị mở link này, bấm mục "Kéo khách" để xem các chương trình cho ${s.name}. Em sẽ gọi để giải thích từng phần: ${s.plan}${s.pin ? ` (mật khẩu ${s.pin})` : ''}` : '';
  const Msg = ({ text }: { text: string }) => <div style={{ border: `1px solid ${T.line}`, borderRadius: 12, padding: '10px 12px', display: 'grid', gap: 8 }}><span style={{ userSelect: 'all', overflowWrap: 'anywhere', fontSize: 14 }}>{text}</span><button type="button" onClick={() => void copy(text)} style={{ ...btn(), justifySelf: 'start' }}>{copied === text ? 'Đã sao chép' : 'Sao chép tin'}</button></div>;
  return (
    <div onClick={(e) => { if (e.target === e.currentTarget) onClose(); }} style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(8,12,24,.55)', display: 'flex', justifyContent: 'center', alignItems: 'flex-start', overflowY: 'auto', padding: 'max(12px, env(safe-area-inset-top, 0px)) 12px 24px' }}>
      <div ref={box} role="dialog" aria-modal="true" aria-label={s?.name ?? 'Tiệm'} tabIndex={-1} style={{ width: 'min(720px, 100%)', background: T.bg, color: T.body, borderRadius: 16, border: `1px solid ${T.line}`, padding: 16, boxSizing: 'border-box', display: 'grid', gap: 14, outline: 'none', fontSize: 15, lineHeight: 1.5 }}>
        <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
          <div style={{ flex: 1, minWidth: 0 }}><h1 style={{ margin: 0, fontSize: 22, lineHeight: 1.3, fontWeight: 600, color: T.ink }}>{s?.name ?? 'Đang mở…'}</h1>{s && <span style={{ color: T.mute, fontSize: 14 }}>Phụ trách: {s.who ?? 'chưa giao'}</span>}{s && <span style={{ display: 'block', paddingTop: 4 }}><Four marks={[1, 2, 3, 4].map((n) => at(n) === 'done')} /></span>}</div>
          <button type="button" onClick={onClose} style={btn()}>Đóng</button>
        </div>
        {err && <div role="alert" style={warnBox}>{err}</div>}
        {s && <>
          {s.denied && <div style={warnBox}><b style={{ fontWeight: 600, color: T.warn }}>Báo cáo không khớp với khách</b><span>Chủ tiệm báo chưa có ai liên hệ. Cuộc gọi đó không được tính cho nhân viên.</span>{boss && <button type="button" disabled={busy} onClick={() => void post('settle')} style={{ ...btn(), justifySelf: 'start' }}>Đã xử lý xong</button>}</div>}
          {s.change && <div style={warnBox}><b style={{ fontWeight: 600, color: T.warn }}>Chủ tiệm muốn sửa lại</b><span style={{ whiteSpace: 'pre-line' }}>{s.said}</span></div>}

          <StepCard n={1} state={at(1)} ends="Xong khi chương trình đã hiện cho chủ tiệm. Hệ thống tự ghi, không cần đánh dấu." title="Hiện chương trình trên link của khách" sub={s.sent ? 'Khách mở link là thấy chương trình' : undefined}>{now === 1 && <>
            <span>Khách mở link lúc này chưa thấy chương trình nào. Mở trang Kéo khách của tiệm, xem lại giá và mức ưu đãi, rồi bấm <b style={{ fontWeight: 600, color: T.ink }}>Hiện cho chủ tiệm</b>.</span>
            <button type="button" onClick={() => onEnter(s.id, '/salon/marketing/programs')} style={{ ...solid, justifySelf: 'start' }}>Mở trang Kéo khách</button>
          </>}</StepCard>

          <StepCard n={2} state={at(2)} ends="Xong khi đã giải thích cho chủ tiệm và khách đồng ý chạy. Không nghe máy, chưa quyết hoặc muốn chỉnh thì vẫn phải gọi lại." title="Gọi và giải thích cho chủ tiệm" sub={now !== 2 && s.last ? `${s.last.by ?? ''}, ${when(s.last.at, s.today).toLowerCase()}${s.said ? `: ${s.said}` : ''}` : undefined}>{now === 2 ? <>
            {invite ? <div style={{ display: 'grid', gap: 6 }}><b style={{ fontWeight: 600, color: T.ink }}>Gửi link trước khi gọi</b><Msg text={invite} />{!s.pin && <span style={{ fontSize: 14, color: T.mute }}>Tiệm này đặt mật khẩu link riêng, nhớ gửi kèm cho khách.</span>}</div> : <span style={{ color: T.warn }}>Tiệm chưa có link còn hạn. Mở trang Kéo khách của tiệm để lấy link gửi khách.</span>}
            <div><b style={{ fontWeight: 600, color: T.ink }}>Nói với khách</b><ol style={{ margin: '6px 0 0', paddingLeft: 20, display: 'grid', gap: 6 }}>
              <li>Lumio đã soạn sẵn các chương trình kéo khách cho tiệm. Anh/chị mở link, bấm mục &quot;Kéo khách&quot;, em giải thích từng phần.</li>
              <li>Bấm vào từng dòng để xem khách được gì, tiệm tốn bao nhiêu và điều kiện áp dụng. Chỗ nào chưa hợp thì mình chỉnh.</li>
              <li>Anh/chị chọn phần muốn chạy, rồi bấm nút &quot;Chốt triển khai&quot; ở cuối trang.</li>
              <li>Lumio bật các phần đã chọn và hướng dẫn tiệm nói với khách. Kết quả mỗi nơi có thể khác nhau, Lumio báo số liệu thực tế hằng tháng.</li>
            </ol></div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>{s.phone && <a href={`tel:${s.phone.replace(/[^\d+]/g, '')}`} style={{ ...solid, display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>Gọi {s.phone}</a>}{invite && <a href={s.plan!} target="_blank" rel="noreferrer" style={{ ...btn(), minHeight: 48, display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>Xem link như khách</a>}</div>
            <div style={{ borderTop: `1px solid ${T.line}`, paddingTop: 12, display: 'grid', gap: 12 }}><b style={{ fontWeight: 600, color: T.ink }}>Gọi xong, ghi lại</b>
              <Choice label="Kết quả" value={result} onPick={setResult} list={[['talk', 'Đã giải thích'], ['noanswer', 'Không nghe máy'], ['later', 'Hẹn gọi lại']]} />
              {result === 'talk' && <><Choice label="Khách trả lời" value={programs} onPick={setPrograms} list={[['run', 'Đồng ý chạy', !s.sent], ['edit', 'Muốn chỉnh lại', !s.sent], ['think', 'Chưa quyết']]} />{programs === 'run' && (s.picks ? <span style={{ fontSize: 14, color: T.good }}>Khách đã chọn {s.picks} phần trên link.</span> : <span style={{ fontSize: 14, color: T.warn }}>Trên link khách chưa chọn phần nào. Hướng dẫn khách chọn và bấm Chốt triển khai ngay trong cuộc gọi.</span>)}
                <label style={{ display: 'flex', gap: 10, alignItems: 'center', minHeight: 44 }}><input type="checkbox" checked={media === 'send'} onChange={(e) => setMedia(e.target.checked ? 'send' : '')} style={{ width: 20, height: 20 }} />Khách hẹn gửi thêm hình, video</label></>}
              {needDay && <label style={{ display: 'grid', gap: 6, fontWeight: 600, color: T.ink }}>{result === 'later' ? 'Ngày gọi lại' : 'Khách hẹn gửi hình trước ngày'}<input type="date" value={due} min={s.today} max={shift(s.today, 60)} onChange={(e) => setDue(e.target.value)} style={field} /></label>}
              {result && <label style={{ display: 'grid', gap: 6, fontWeight: 600, color: T.ink }}>Khách nói gì<textarea rows={2} maxLength={600} value={note} onChange={(e) => setNote(e.target.value)} style={{ ...field, fontWeight: 400, lineHeight: 1.5, resize: 'vertical' }} /></label>}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}><button type="button" disabled={busy || !result || (result === 'talk' && !programs)} onClick={() => void save()} style={{ ...solid, opacity: busy || !result || (result === 'talk' && !programs) ? 0.5 : 1 }}>{busy ? 'Đang lưu…' : 'Lưu cuộc gọi'}</button>{again && <button type="button" onClick={() => setAgain(false)} style={{ ...btn(), minHeight: 48 }}>Thôi</button>}</div>
            </div></> : s.stage !== 'none' && s.stage !== 'finish' ? <button type="button" onClick={() => setAgain(true)} style={{ ...quiet, justifySelf: 'start' }}>Ghi thêm cuộc gọi</button> : null}</StepCard>

          <StepCard n={3} state={at(3)} ends="Xong khi khách tự nhập mã. Nhân viên không đánh dấu thay được." title="Chủ tiệm tự xác nhận" sub={s.marks[2] ? 'Chủ tiệm đã nhập mã gửi tới họ' : undefined}>{now === 3 && <>
            <span>{s.opened ? 'Khách đã mở link xác nhận, chưa nhập mã.' : 'Gửi tin này cho khách. Khách đọc lại, bấm đồng ý rồi nhập mã gửi về máy của họ.'}{!s.picks && ' Khách chưa chọn phần nào trên link, nhắc khách chọn trước.'}</span>
            {msg ? <><Msg text={msg.text} />{msg.mailed && <span style={{ fontSize: 14, color: T.mute }}>Hệ thống cũng đã gửi email cho chủ tiệm.</span>}</> : <button type="button" disabled={busy} onClick={() => void post<{ message: string }>('remind').then((r) => { if (r) setMsg({ text: r.message }); })} style={{ ...solid, justifySelf: 'start' }}>Lấy tin nhắc khách xác nhận</button>}
          </>}</StepCard>

          <StepCard n={4} state={at(4)} ends="Xong khi hệ thống thấy đã bật đủ và bạn ghi đã hướng dẫn ai ở tiệm." title="Bật chương trình và hướng dẫn tiệm áp dụng" sub={s.tick ? <>{s.tick.by}, {when(s.tick.at, s.today).toLowerCase()}{s.tick.note ? `: ${s.tick.note}` : ''}</> : undefined}>{now === 4 ? <>
            {s.stuck && <span style={{ color: T.warn, overflowWrap: 'anywhere' }}>Đang vướng, {s.stuck.by} ghi {when(s.stuck.at, s.today).toLowerCase()}: {s.stuck.note}</span>}
            <span style={{ color: s.seen.ok ? T.good : T.warn }}>Hệ thống thấy: {s.seen.text}.</span>
            <span>Bật đủ các phần khách chọn, rồi gọi hướng dẫn tiệm nói với khách thế nào và áp dụng lúc tính tiền.</span>
            <textarea aria-label="Ghi chú" rows={2} maxLength={600} placeholder="Đã hướng dẫn ai ở tiệm? Hoặc đang vướng gì?" value={done} onChange={(e) => setDone(e.target.value)} style={{ ...field, lineHeight: 1.5, resize: 'vertical' }} />
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}><button type="button" disabled={busy || !s.seen.ok} onClick={() => void act('done')} style={{ ...solid, opacity: busy || !s.seen.ok ? 0.5 : 1 }}>Đã bật và hướng dẫn xong</button><button type="button" disabled={busy} onClick={() => void act('stuck')} style={{ ...btn(), minHeight: 48 }}>Đang vướng</button><button type="button" onClick={() => onEnter(s.id, '/salon/marketing/programs')} style={{ ...btn(), minHeight: 48 }}>Mở trang Kéo khách</button></div>
          </> : s.tick?.mine ? <button type="button" disabled={busy} onClick={() => void act('undo')} style={{ ...quiet, justifySelf: 'start' }}>Bỏ đánh dấu</button> : null}</StepCard>

          <details style={{ ...card, padding: '6px 20px' }}><summary style={{ cursor: 'pointer', minHeight: 44, display: 'flex', alignItems: 'center', fontWeight: 600, color: T.ink }}>Thông tin thêm: nơi nhận mã, lịch sử</summary><div style={{ display: 'grid', gap: 14, paddingBlock: '8px 12px' }}>
          <section style={{ display: 'grid', gap: 8 }}>
            <h2 style={h2}>Nơi nhận mã xác nhận</h2>
            <span>{[s.owner.phone, s.owner.email].filter(Boolean).join(' · ') || 'Chưa có số điện thoại hoặc email của chủ tiệm'}</span>
            {s.owner.ask ? <span style={{ fontSize: 14, color: T.warn }}>{s.owner.ask.by} đề nghị đổi thành {[s.owner.ask.phone, s.owner.ask.email].filter(Boolean).join(' · ')}. {boss ? '' : 'Đang chờ quản lý duyệt.'}</span> : null}
            {boss && s.owner.ask && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><button type="button" disabled={busy} onClick={() => void post('owner/decide', { ok: true })} style={btn(true)}>Đúng, đổi</button><button type="button" disabled={busy} onClick={() => void post('owner/decide', { ok: false })} style={btn()}>Không đổi</button></div>}
            {own ? <div style={{ display: 'grid', gap: 8 }}><label style={{ display: 'grid', gap: 4, fontSize: 14 }}>Số điện thoại di động của chủ tiệm<input inputMode="tel" value={own.phone} onChange={(e) => setOwn({ ...own, phone: e.target.value })} style={field} /></label><label style={{ display: 'grid', gap: 4, fontSize: 14 }}>Email của chủ tiệm<input inputMode="email" value={own.email} onChange={(e) => setOwn({ ...own, email: e.target.value })} style={field} /></label><div style={{ display: 'flex', gap: 8 }}><button type="button" disabled={busy} onClick={() => void post('owner', own).then((r) => { if (r) setOwn(null); })} style={btn(true)}>{boss ? 'Lưu' : 'Gửi quản lý duyệt'}</button><button type="button" onClick={() => setOwn(null)} style={btn()}>Thôi</button></div></div>
              : <button type="button" onClick={() => setOwn({ phone: s.owner.phone ?? '', email: s.owner.email ?? '' })} style={{ ...quiet, justifySelf: 'start' }}>{boss ? 'Đổi số hoặc email' : 'Đề nghị đổi số hoặc email'}</button>}
          </section>

          {lead && <section style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'end' }}><label style={{ display: 'grid', gap: 6, flex: '1 1 220px', fontSize: 14 }}>Giao tiệm này cho<select value={s.assigneeId ?? ''} disabled={busy} onChange={(e) => void post('assign', { userId: e.target.value || null })} style={field}><option value="">Chưa giao</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label><button type="button" disabled={busy} onClick={() => void post('off', { off: !s.off })} style={btn()}>{s.off ? 'Đưa lại vào danh sách' : 'Bỏ khỏi danh sách triển khai'}</button></section>}

          <section style={{ display: 'grid', gap: 4 }}>
            <h2 style={h2}>Lịch sử</h2>{!s.events.length && <span style={{ color: T.mute }}>Chưa có gì được ghi.</span>}
            {s.events.map((e) => { const [src, color] = source(e); return <div key={e.id} style={{ display: 'grid', gridTemplateColumns: 'minmax(96px, auto) minmax(0, 1fr)', gap: '2px 12px', padding: '8px 0', borderTop: `1px solid ${T.line}` }}><span style={{ fontSize: 13, color: T.mute }}>{when(e.at, s.today).replace(', ', '\n').split('\n').map((x) => <span key={x} style={{ display: 'block' }}>{x}</span>)}</span><span style={{ minWidth: 0 }}><span style={{ color: T.ink, textDecoration: e.void ? 'line-through' : 'none' }}>{saying(e)}</span>{e.note && <span style={{ display: 'block', whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{e.note}</span>}<span style={{ display: 'block', fontSize: 13, color }}>{src}{e.void ? ', khách báo không đúng' : ''}</span></span></div>; })}
          </section>
          </div></details>
        </>}
      </div>
    </div>
  );
}
