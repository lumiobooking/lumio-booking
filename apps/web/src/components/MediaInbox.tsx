'use client';
/**
 * rt659 — the body of "Gửi ảnh, video cho Lumio", used by two doors: the owner's signed-in page (/salon/media) and
 * the "Gửi ảnh, video" tab of the plan link the owner already opens. Each door brings its own way to read the view
 * and to send one file; everything a person sees and taps is the same.
 */
import { ChangeEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Card, PageTitle, btn } from './office/OfficeKit';

interface Ask { folder: string; folderName: string; put: string; video: boolean; due: string; day: string; topic: string }
interface Folder { key: string; name: string; put: string; guide: string; state: 'ok' | 'tight' | 'short' | 'idle'; short: number; photos: number; clips: number }
export interface MediaInboxView { open: boolean; asks: Ask[]; folders: Folder[]; faces: number }
type View = MediaInboxView;
/** When each kind is wanted, in a shop owner's words. The kinds themselves (name, what goes in) come per trade from the server. */
const WHEN: { vi: string; en: string; keys: string[] }[] = [
  { vi: 'GỬI MỖI TUẦN', en: 'EVERY WEEK', keys: ['main', 'process'] },
  { vi: 'CHỤP MỘT LẦN LÀ ĐỦ', en: 'ONCE IS ENOUGH', keys: ['space', 'team', 'product'] },
  { vi: 'KHI CÓ ƯU ĐÃI, KHI CÓ KHÁCH KHEN', en: 'WHEN THERE IS AN OFFER OR A HAPPY CUSTOMER', keys: ['promo', 'customer'] },
];
const lower = (t: string) => (t ? t.charAt(0).toLowerCase() + t.slice(1) : t);
/** One go. The library itself holds 300 waiting files a shop. */
const BATCH_MAX = 60;
export interface MediaInboxProps {
  L: (vi: string, en: string) => string;
  /** Null while the door is not ready (no session yet). */
  read: (() => Promise<MediaInboxView>) | null;
  /** One file into the library; a line to show when it was not taken, null when it went in. */
  send: (f: File, o: { folder?: string; before: boolean; faceOk: boolean; onProgress?: (f: number) => void }) => Promise<string | null>;
}

export function MediaInbox({ L, read, send }: MediaInboxProps) {
  const [view, setView] = useState<View | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [up, setUp] = useState<{ done: number; total: number; clips: Record<string, number> } | null>(null);
  const [again, setAgain] = useState<{ files: File[]; folder: string; before: boolean } | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; notes: string[] } | null>(null);
  const [before, setBefore] = useState(false);
  const [faceOk, setFaceOk] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const target = useRef<{ name: string; before: boolean }>({ name: '', before: false });

  const load = useCallback(async () => {
    if (!read) return;
    try { setView(await read()); setErr(null); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Lỗi'); }
  }, [read]);
  useEffect(() => { void load(); }, [load]);

  const busy = !!up && up.done < up.total;
  const isClip = (f: File) => f.type.startsWith('video/') || /\.(mp4|mov|m4v|webm)$/i.test(f.name);
  /**
   * rt661: a shop sends dozens of files at once. Photos (shrunk on the phone, light) go three at a time; clips two
   * at a time, straight to Drive (a clip that has to pass through our own server still waits its turn — bin-send).
   * Photos first, so most of the batch is in within the first minute. What failed is kept for one "send again".
   */
  const sendAll = async (files: File[], folder: string, isBefore: boolean) => {
    const list = files.slice(0, BATCH_MAX);
    if (!read || !list.length || busy) return;
    const notes: string[] = []; const failed: File[] = []; let sent = 0;
    setMsg(null); setAgain(null); setUp({ done: 0, total: list.length, clips: {} });
    const one = async (f: File, lane: string) => {
      let note: string | null = null; let lost = false;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          note = await send(f, { folder: folder || undefined, before: isBefore, faceOk, onProgress: isClip(f) ? (p) => setUp((u) => (u ? { ...u, clips: { ...u.clips, [lane]: p } } : u)) : undefined });
          if (!note) sent += 1; lost = false; break;
        } catch (e) {
          lost = true;
          const net = e instanceof Error && /kết nối|chậm|network|timeout/i.test(e.message);
          if (net && attempt === 0) continue;
          note = `${f.name}: ${e instanceof Error ? e.message : L('lỗi tải lên', 'upload failed')}`;
        }
      }
      if (note) notes.push(note);
      if (lost) failed.push(f);
      setUp((u) => { if (!u) return u; const clips = { ...u.clips }; delete clips[lane]; return { ...u, done: u.done + 1, clips }; });
    };
    const pool = async (items: File[], width: number, name: string) => {
      const queue = [...items];
      await Promise.all(Array.from({ length: Math.min(width, queue.length) }, async (_, i) => { for (let f = queue.shift(); f; f = queue.shift()) await one(f, `${name}${i}`); }));
    };
    let lock: { release?: () => Promise<void> } | null = null;
    try { lock = await (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request('screen') ?? null; } catch { /* the screen may sleep; the upload goes on while the page is open */ }
    try {
      await pool(list.filter((f) => !isClip(f)), 3, 'p');
      await pool(list.filter(isClip), 2, 'c');
    } finally { try { await lock?.release?.(); } catch { /* already released */ } }
    if (files.length > list.length) notes.push(L(`Mỗi lần gửi tối đa ${BATCH_MAX} file; còn ${files.length - list.length} file chưa gửi, chọn gửi tiếp giúp em.`, `Up to ${BATCH_MAX} files at a time; ${files.length - list.length} were not sent — please send them next.`));
    setMsg({ ok: sent > 0, notes, text: sent > 0 ? L(`Lumio đã nhận ${sent} ảnh, video. Cảm ơn tiệm.`, `Lumio received ${sent} files. Thank you.`) : L('Chưa gửi được file nào.', 'Nothing was sent.') });
    setAgain(failed.length ? { files: failed, folder, before: isBefore } : null);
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
      <PageTitle title={L('Gửi ảnh, video cho Lumio', 'Send photos and clips to Lumio')} sub={L('Có hai cách gửi, cách nào Lumio cũng nhận: gửi hết một lần, hoặc bỏ đúng từng ô.', 'Two ways to send, both fine: everything at once, or each file in its box.')} />
      <input ref={input} type="file" multiple accept="image/*,video/*" hidden
        onChange={(e: ChangeEvent<HTMLInputElement>) => { const fs = Array.from(e.target.files ?? []); e.target.value = ''; void sendAll(fs, target.current.name, target.current.before); }} />

      {!view.open ? (
        <Card><p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: 'var(--ce2e8f0)' }}>{L('Tiệm chưa có kế hoạch đăng bài với Lumio nên chưa cần gửi ảnh, video ở đây. Khi Lumio lên kế hoạch cho tiệm, trang này sẽ ghi rõ cần gửi gì.', 'Lumio has no posting plan for this shop yet, so nothing needs sending here. Once there is a plan, this page will say what to send.')}</p></Card>
      ) : (
        <>
          {/* rt667: what to send, said the way a shop owner talks — no camera technique, only "what" and "when" */}
          <Card>
            <div style={{ display: 'grid', gap: 10 }}>
              <strong style={{ fontSize: 16, color: 'var(--ce2e8f0)' }}>{L('Tiệm cần gửi gì', 'What to send')}</strong>
              <span style={{ fontSize: 14, lineHeight: 1.45, color: 'var(--ce2e8f0)' }}>{L('Lấy điện thoại chụp, quay như bình thường là được. Không cần dàn dựng, không cần biết kỹ thuật.', 'Just use your phone as usual. No setup and no camera skills needed.')}</span>
              {WHEN.map((g) => {
                const rows = view.folders.filter((f) => g.keys.includes(f.key));
                if (!rows.length) return null;
                return (
                  <div key={g.vi} style={{ display: 'grid', gap: 4, paddingTop: 8, borderTop: '1px solid var(--c334155)' }}>
                    <span style={cap}>{L(g.vi, g.en)}</span>
                    {rows.map((f) => <span key={f.key} style={{ fontSize: 14, lineHeight: 1.45, color: 'var(--ce2e8f0)' }}><strong>{f.name}:</strong> {lower(f.put)}</span>)}
                  </div>
                );
              })}
              <div style={{ display: 'grid', gap: 4, paddingTop: 8, borderTop: '1px solid var(--c334155)' }}>
                <span style={cap}>{L('HAI ĐIỀU CẦN NHỚ', 'TWO THINGS TO REMEMBER')}</span>
                <span style={{ fontSize: 14, lineHeight: 1.45, color: 'var(--ce2e8f0)' }}>{L('Thấy rõ mặt khách thì hỏi khách một câu trước khi gửi.', 'If a customer\'s face shows clearly, ask them before sending.')}</span>
                <span style={{ fontSize: 14, lineHeight: 1.45, color: 'var(--ce2e8f0)' }}>{L('Chỉ gửi ảnh, video của chính tiệm mình. Đừng gửi ảnh lấy trên mạng hay ảnh có tên tiệm khác.', 'Send only your own shop\'s photos and clips. Nothing from the internet or showing another shop\'s name.')}</span>
              </div>
            </div>
          </Card>
          {up && (
            <div role="status" style={{ padding: '10px 12px', borderRadius: 10, border: '1px solid var(--c334155)', display: 'grid', gap: 6 }}>
              <strong style={{ fontSize: 14, color: 'var(--ce2e8f0)' }}>{L(`Đã gửi ${up.done} trên ${up.total} file. Giữ nguyên trang này.`, `${up.done} of ${up.total} files sent. Keep this page open.`)}</strong>
              <div aria-hidden style={{ height: 6, borderRadius: 999, background: 'var(--c334155)', overflow: 'hidden' }}><div style={{ height: '100%', width: `${Math.round((up.done / up.total) * 100)}%`, background: 'var(--ink-good)' }} /></div>
              {Object.values(up.clips).map((p, i) => <span key={i} style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{L(`Đang gửi một clip: ${Math.round(p * 100)}%`, `Sending a clip: ${Math.round(p * 100)}%`)}</span>)}
            </div>
          )}
          {msg && (
            <div role="status" style={{ padding: '10px 12px', borderRadius: 10, background: msg.ok ? 'var(--c052e16)' : 'var(--c450a0a)', color: msg.ok ? 'var(--ink-good)' : 'var(--ink-bad)', fontSize: 14, display: 'grid', gap: 4 }}>
              <strong>{msg.text}</strong>
              {msg.notes.map((n) => <span key={n} style={{ fontSize: 13 }}>{n}</span>)}
              {again && !busy && (
                <button type="button" onClick={() => { const a = again; void sendAll(a.files, a.folder, a.before); }} style={{ ...btn('primary'), fontFamily: 'inherit', minHeight: 44, fontWeight: 700, justifySelf: 'start' }}>
                  {L(`Gửi lại ${again.files.length} file chưa được`, `Send the ${again.files.length} failed files again`)}
                </button>
              )}
            </div>
          )}

          <span style={cap}>{L('CÁCH 1 · GỬI HẾT MỘT LẦN', 'WAY 1 · SEND EVERYTHING AT ONCE')}</span>
          <Card>
            <div style={{ display: 'grid', gap: 10 }}>
              <button type="button" disabled={busy} onClick={() => pick('', false)} style={{ ...btn('primary'), fontFamily: 'inherit', minHeight: 52, fontSize: 16, fontWeight: 700, opacity: busy ? 0.6 : 1 }}>
                {busy ? L('Đang gửi…', 'Sending…') : L('Gửi tất cả ảnh, video', 'Send all your photos and clips')}
              </button>
              <span style={{ fontSize: 14, lineHeight: 1.45, color: 'var(--ce2e8f0)' }}>{L('Nhanh nhất: chọn hết ảnh, video trong máy rồi gửi, tối đa 60 file mỗi lần. Lumio tự xếp vào đúng loại.', 'Fastest: pick everything on your phone and send, up to 60 files at a time. Lumio files each one in the right kind.')}</span>
              <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 14, lineHeight: 1.45, color: 'var(--ce2e8f0)', cursor: 'pointer', minHeight: 44 }}>
                <input type="checkbox" checked={faceOk} onChange={(e: ChangeEvent<HTMLInputElement>) => setFaceOk(e.target.checked)} style={{ marginTop: 3 }} />
                <span>{L('Khách trong ảnh, video sắp gửi đã đồng ý cho đăng. Không tick thì Lumio giữ lại, chưa đăng ảnh thấy mặt khách.', 'Customers in the files I am about to send agreed to be shown. Unticked, Lumio holds back anything showing a face.')}</span>
              </label>
              <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 14, lineHeight: 1.45, color: 'var(--ce2e8f0)', cursor: 'pointer', minHeight: 44 }}>
                <input type="checkbox" checked={before} onChange={(e: ChangeEvent<HTMLInputElement>) => setBefore(e.target.checked)} style={{ marginTop: 3 }} />
                <span>{L(`Ảnh sắp gửi vào ô ${view.folders.find((f) => f.key === 'main')?.name ?? ''} là ảnh TRƯỚC khi làm. Lumio chỉ dùng để ghép bài Trước/Sau, không đăng riêng.`, `The photos I send to ${view.folders.find((f) => f.key === 'main')?.name ?? ''} next were taken BEFORE the service. Lumio uses them only in before/after posts.`)}</span>
              </label>
              {view.faces > 0 && <span style={{ fontSize: 13, color: 'var(--ink-warn)' }}>{L(`${view.faces} ảnh, video có mặt khách đang chờ tiệm đồng ý. Báo cho Lumio nếu khách đã đồng ý.`, `${view.faces} files showing a customer are waiting for consent. Tell Lumio once the customers agree.`)}</span>}
            </div>
          </Card>

          {view.asks.length > 0 && (
            <section style={{ display: 'grid', gap: 10 }}>
              <span style={cap}>{L('TUẦN NÀY LUMIO CẦN', 'LUMIO NEEDS THIS WEEK')}</span>
              {view.asks.map((a) => (
                <Card key={a.day}>
                  <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                    <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <strong style={{ fontSize: 16, color: 'var(--ce2e8f0)' }}>{a.put || a.folderName}</strong>
                      <span style={{ fontSize: 13, lineHeight: 1.4, color: 'var(--c94a3b8)' }}>{a.video ? L('Vài clip ngắn là được.', 'A few short clips will do.') : L('Vài tấm ảnh là được.', 'A few photos will do.')} {L(`Cho bài ngày ${dmy(a.day)}.`, `For the post of ${dmy(a.day)}.`)}</span>
                      <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink-bad)' }}>{L(`Gửi trước ${dmy(a.due)}`, `Send by ${dmy(a.due)}`)}</span>
                    </div>
                    <button type="button" disabled={busy} onClick={() => pick(a.folderName, false)} style={{ ...btn('primary'), fontFamily: 'inherit', flex: 'none', minHeight: 44, fontWeight: 700, opacity: busy ? 0.6 : 1 }}>{L('Gửi ngay', 'Send')}</button>
                  </div>
                </Card>
              ))}
            </section>
          )}

          <section style={{ display: 'grid', gap: 10 }}>
            <span style={cap}>{L('CÁCH 2 · BỎ ĐÚNG Ô — LUMIO CHỌN ẢNH ĐÚNG CHỦ ĐỀ HƠN', 'WAY 2 · PUT EACH IN ITS BOX — LUMIO PICKS MORE ACCURATELY')}</span>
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
        </>
      )}
    </div>
  );
}
