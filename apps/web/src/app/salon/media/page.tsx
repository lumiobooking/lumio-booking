'use client';
/**
 * rt647 — "GỬI ẢNH, VIDEO CHO LUMIO": the shop owner's own page.
 *
 * The library page is the team's and sits behind the AI office switch, so an owner had nowhere to send a picture but
 * a Google Drive folder. This is the one page an owner needs, made for a phone: on top what Lumio is waiting for this
 * week (each with its date and a button), then the trade's folders as large tiles with one line on what goes in, a
 * tile for "not sure" (the machine sorts those), and one big button. Nothing of the team's working pages is shown:
 * no plan, no reasons, no settings. Files go into the same library through /media-inbox (owner only, tenant from the
 * token), by the same sending code as the team's page (lib/bin-send).
 */
import { ChangeEvent, useCallback, useEffect, useRef, useState } from 'react';
import { SalonShell } from '../../../components/SalonShell';
import { useAuth } from '../../../lib/auth';
import { apiFetch } from '../../../lib/api';
import { sendToBin } from '../../../lib/bin-send';
import { Card, PageTitle, btn, useVi } from '../../../components/office/OfficeKit';

interface Ask { folder: string; folderName: string; put: string; video: boolean; due: string; day: string; topic: string }
interface Folder { key: string; name: string; put: string; guide: string; state: 'ok' | 'tight' | 'short' | 'idle'; short: number; photos: number; clips: number }
interface View { open: boolean; asks: Ask[]; folders: Folder[]; faces: number }

export default function SendMediaPage() {
  return <SalonShell><Inner /></SalonShell>;
}

function Inner() {
  const { token } = useAuth();
  const { L } = useVi();
  const [view, setView] = useState<View | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [up, setUp] = useState<{ done: number; total: number } | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; notes: string[] } | null>(null);
  const [before, setBefore] = useState(false);
  const [faceOk, setFaceOk] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const target = useRef<{ name: string; before: boolean }>({ name: '', before: false });

  const load = useCallback(async () => {
    if (!token) return;
    try { setView(await apiFetch<View>('/media-inbox', { token, quiet: true })); setErr(null); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Lỗi'); }
  }, [token]);
  useEffect(() => { void load(); }, [load]);

  const busy = !!up && up.done < up.total;
  const sendAll = async (files: File[], folder: string, isBefore: boolean) => {
    const list = files.slice(0, 20);
    if (!token || !list.length || busy) return;
    const notes: string[] = []; let sent = 0;
    setMsg(null); setUp({ done: 0, total: list.length });
    // one at a time: the media host takes a single upload connection per shop
    for (const f of list) {
      let note: string | null = null;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try { note = await sendToBin(f, { token, L, path: '/media-inbox/assets', folder: folder || undefined, before: isBefore, faceOk }); if (!note) sent += 1; break; }
        catch (e) {
          const lost = e instanceof Error && /kết nối|chậm|network|timeout/i.test(e.message);
          if (lost && attempt === 0) continue;
          note = `${f.name}: ${e instanceof Error ? e.message : L('lỗi tải lên', 'upload failed')}`;
        }
      }
      if (note) notes.push(note);
      setUp((u) => (u ? { ...u, done: u.done + 1 } : u));
    }
    if (files.length > list.length) notes.push(L(`Mỗi lần gửi tối đa 20 file; còn ${files.length - list.length} file chưa gửi.`, `Up to 20 files at a time; ${files.length - list.length} were not sent.`));
    setMsg({ ok: sent > 0, notes, text: sent > 0 ? L(`Lumio đã nhận ${sent} ảnh, video. Cảm ơn tiệm.`, `Lumio received ${sent} files. Thank you.`) : L('Chưa gửi được file nào.', 'Nothing was sent.') });
    setUp(null);
    await load();
  };
  const pick = (name: string, isBefore: boolean) => { target.current = { name, before: isBefore }; input.current?.click(); };

  if (err) return <div style={{ padding: 16 }}><Card><p style={{ color: 'var(--ink-bad)', margin: 0 }}>{err}</p></Card></div>;
  if (!view) return <div style={{ padding: 16, color: 'var(--c94a3b8)' }}>{L('Đang tải…', 'Loading…')}</div>;

  const dmy = (k: string) => `${Number(k.slice(8, 10))}/${Number(k.slice(5, 7))}`;
  const cap = { fontSize: 13, fontWeight: 700, color: 'var(--c94a3b8)', letterSpacing: '.04em' } as const;
  const tone = (st: Folder['state']) => (st === 'short' ? 'var(--ink-bad)' : st === 'idle' ? 'var(--c94a3b8)' : 'var(--ink-good)');
  const chip = (f: Folder) => (f.state === 'short' ? L(`Cần ${f.short}`, `Needs ${f.short}`) : f.state === 'idle' ? L('Chưa cần', 'Not yet') : L('Đủ', 'Enough'));
  const tileStyle = { all: 'unset', cursor: busy ? 'default' : 'pointer', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 4, minHeight: 104, padding: 12, borderRadius: 14, border: '1px solid var(--c334155)', opacity: busy ? 0.6 : 1 } as const;

  return (
    <div style={{ padding: 16, maxWidth: 720, margin: '0 auto', display: 'grid', gap: 14 }}>
      <PageTitle title={L('Gửi ảnh, video cho Lumio', 'Send photos and clips to Lumio')} sub={L('Chụp xong bấm vào đúng ô bên dưới. Lumio lo phần thiết kế và đăng bài.', 'After shooting, tap the matching box below. Lumio designs and posts.')} />
      <input ref={input} type="file" multiple accept="image/*,video/*" hidden
        onChange={(e: ChangeEvent<HTMLInputElement>) => { const fs = Array.from(e.target.files ?? []); e.target.value = ''; void sendAll(fs, target.current.name, target.current.before); }} />

      {!view.open ? (
        <Card><p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: 'var(--ce2e8f0)' }}>{L('Tiệm chưa có kế hoạch đăng bài với Lumio nên chưa cần gửi ảnh, video ở đây. Khi Lumio lên kế hoạch cho tiệm, trang này sẽ ghi rõ cần gửi gì.', 'Lumio has no posting plan for this shop yet, so nothing needs sending here. Once there is a plan, this page will say what to send.')}</p></Card>
      ) : (
        <>
          {up && <div role="status" style={{ padding: '10px 12px', borderRadius: 10, border: '1px solid var(--c334155)', fontSize: 14, fontWeight: 600, color: 'var(--ce2e8f0)' }}>{L(`Đang gửi ${Math.min(up.done + 1, up.total)} trên ${up.total}… Giữ nguyên trang này.`, `Sending ${Math.min(up.done + 1, up.total)} of ${up.total}… Keep this page open.`)}</div>}
          {msg && (
            <div role="status" style={{ padding: '10px 12px', borderRadius: 10, background: msg.ok ? 'var(--c052e16)' : 'var(--c450a0a)', color: msg.ok ? 'var(--ink-good)' : 'var(--ink-bad)', fontSize: 14, display: 'grid', gap: 4 }}>
              <strong>{msg.text}</strong>
              {msg.notes.map((n) => <span key={n} style={{ fontSize: 13 }}>{n}</span>)}
            </div>
          )}

          {view.asks.length > 0 && (
            <section style={{ display: 'grid', gap: 10 }}>
              <span style={cap}>{L('TUẦN NÀY LUMIO CẦN', 'LUMIO NEEDS THIS WEEK')}</span>
              {view.asks.map((a) => (
                <Card key={a.day}>
                  <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                    <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <strong style={{ fontSize: 16, color: 'var(--ce2e8f0)' }}>{a.put || a.folderName}</strong>
                      <span style={{ fontSize: 13, lineHeight: 1.4, color: 'var(--c94a3b8)' }}>{a.video ? L('1–3 clip, mỗi clip 8–15 giây, quay dọc.', '1–3 clips of 8–15 seconds, upright.') : L('3–4 ảnh, đủ sáng, rõ nét.', '3–4 photos, well lit and sharp.')} {L(`Cho bài ngày ${dmy(a.day)}.`, `For the post of ${dmy(a.day)}.`)}</span>
                      <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink-bad)' }}>{L(`Gửi trước ${dmy(a.due)}`, `Send by ${dmy(a.due)}`)}</span>
                    </div>
                    <button type="button" disabled={busy} onClick={() => pick(a.folderName, false)} style={{ ...btn('primary'), fontFamily: 'inherit', flex: 'none', minHeight: 44, fontWeight: 700, opacity: busy ? 0.6 : 1 }}>{L('Gửi ngay', 'Send')}</button>
                  </div>
                </Card>
              ))}
            </section>
          )}

          <section style={{ display: 'grid', gap: 10 }}>
            <span style={cap}>{view.asks.length > 0 ? L('HOẶC CHỌN LOẠI RỒI GỬI', 'OR CHOOSE A KIND AND SEND') : L('CHỌN LOẠI RỒI GỬI', 'CHOOSE A KIND AND SEND')}</span>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 10 }}>
              {view.folders.map((f) => (
                <button key={f.key} type="button" disabled={busy} onClick={() => pick(f.name, f.key === 'main' && before)} style={tileStyle}>
                  <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                    <strong style={{ fontSize: 15, color: 'var(--ce2e8f0)', minWidth: 0 }}>{f.name}</strong>
                    <span style={{ flex: 'none', fontSize: 12, fontWeight: 700, color: tone(f.state), border: `1px solid ${tone(f.state)}`, borderRadius: 999, padding: '2px 8px' }}>{chip(f)}</span>
                  </span>
                  <span style={{ fontSize: 13, lineHeight: 1.4, color: 'var(--c94a3b8)' }}>{f.put}</span>
                  <span style={{ marginTop: 'auto', fontSize: 12, color: 'var(--c94a3b8)' }}>{L(`Đang có ${f.photos} ảnh · ${f.clips} clip`, `${f.photos} photos · ${f.clips} clips so far`)}</span>
                </button>
              ))}
              <button type="button" disabled={busy} onClick={() => pick('', false)} style={tileStyle}>
                <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  <strong style={{ fontSize: 15, color: 'var(--ce2e8f0)' }}>{L('Không chắc?', 'Not sure?')}</strong>
                  <span style={{ flex: 'none', fontSize: 12, fontWeight: 700, color: 'var(--ink-link)', border: '1px solid var(--ink-link)', borderRadius: 999, padding: '2px 8px' }}>{L('Gửi chung', 'Any')}</span>
                </span>
                <span style={{ fontSize: 13, lineHeight: 1.4, color: 'var(--c94a3b8)' }}>{L('Cứ gửi, Lumio tự xếp giúp.', 'Just send; Lumio sorts it.')}</span>
              </button>
            </div>
          </section>

          <Card>
            <div style={{ display: 'grid', gap: 10 }}>
              <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 14, lineHeight: 1.45, color: 'var(--ce2e8f0)', cursor: 'pointer', minHeight: 44 }}>
                <input type="checkbox" checked={faceOk} onChange={(e: ChangeEvent<HTMLInputElement>) => setFaceOk(e.target.checked)} style={{ marginTop: 3 }} />
                <span>{L('Khách trong ảnh, video sắp gửi đã đồng ý cho đăng. Không tick thì Lumio giữ lại, chưa đăng ảnh thấy mặt khách.', 'Customers in the files I am about to send agreed to be shown. Unticked, Lumio holds back anything showing a face.')}</span>
              </label>
              <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 14, lineHeight: 1.45, color: 'var(--ce2e8f0)', cursor: 'pointer', minHeight: 44 }}>
                <input type="checkbox" checked={before} onChange={(e: ChangeEvent<HTMLInputElement>) => setBefore(e.target.checked)} style={{ marginTop: 3 }} />
                <span>{L(`Ảnh sắp gửi vào ô ${view.folders.find((f) => f.key === 'main')?.name ?? ''} là ảnh TRƯỚC khi làm. Lumio chỉ dùng để ghép bài Trước/Sau, không đăng riêng.`, `The photos I send to ${view.folders.find((f) => f.key === 'main')?.name ?? ''} next were taken BEFORE the service. Lumio uses them only in before/after posts.`)}</span>
              </label>
              <button type="button" disabled={busy} onClick={() => pick('', false)} style={{ ...btn('primary'), fontFamily: 'inherit', minHeight: 52, fontSize: 16, fontWeight: 700, opacity: busy ? 0.6 : 1 }}>
                {busy ? L('Đang gửi…', 'Sending…') : L('Chụp hoặc chọn ảnh, video', 'Take or choose photos and clips')}
              </button>
              {view.faces > 0 && <span style={{ fontSize: 13, color: 'var(--ink-warn)' }}>{L(`${view.faces} ảnh, video có mặt khách đang chờ tiệm đồng ý. Báo cho Lumio nếu khách đã đồng ý.`, `${view.faces} files showing a customer are waiting for consent. Tell Lumio once the customers agree.`)}</span>}
              <span style={{ fontSize: 13, lineHeight: 1.45, color: 'var(--c94a3b8)' }}>{L('Mẹo: quay nơi đủ sáng, lau ống kính, giữ máy yên 5 giây mỗi cảnh. Không để lọt tên hay logo tiệm khác.', 'Tips: shoot in good light, wipe the lens, hold still 5 seconds a shot. Keep other shops\' names and logos out of frame.')}</span>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
