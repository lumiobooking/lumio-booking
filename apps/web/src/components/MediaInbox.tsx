'use client';
/**
 * rt659 — the body of "Gửi ảnh, video cho Lumio", used by two doors: the owner's signed-in page (/salon/media) and
 * the "Gửi ảnh, video" tab of the plan link the owner already opens. Each door brings its own way to read the view
 * and to send one file; everything a person sees and taps is the same.
 */
import { ChangeEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Card, PageTitle, btn } from './office/OfficeKit';
import { qrImg } from './feedback/FeedbackFlow';

interface Ask { folder: string; folderName: string; put: string; video: boolean; due: string; day: string; topic: string }
interface Folder { key: string; name: string; put: string; ask?: string; guide: string; state: 'ok' | 'tight' | 'short' | 'idle'; short: number; photos: number; clips: number }
export interface MediaInboxView { open: boolean; asks: Ask[]; folders: Folder[]; faces: number; /** rt676: the counter QR link of this shop, for its staff */ drop?: { url: string; enabled: boolean } | null }
type View = MediaInboxView;
/** When each kind is wanted, in a shop owner's words. The kinds themselves (name, what goes in) come per trade from the server. */
const WHEN: { vi: string; en: string; keys: string[] }[] = [
  { vi: 'GỬI MỖI TUẦN', en: 'EVERY WEEK', keys: ['main', 'process'] },
  { vi: 'CHỤP MỘT LẦN LÀ ĐỦ', en: 'ONCE IS ENOUGH', keys: ['space', 'team', 'product'] },
  { vi: 'KHI CÓ ƯU ĐÃI', en: 'WHEN THERE IS AN OFFER', keys: ['promo'] },
  { vi: 'KHI CÓ KHÁCH KHEN', en: 'WHEN A CUSTOMER PRAISES YOU', keys: ['customer'] },
];
/** rt669: a week's worth of each kind when the plan asks for nothing in particular (a post takes 3–4 photos or 1–2 clips). */
const BASE: Record<string, { photos: number; clips: number }> = {
  main: { photos: 5, clips: 2 }, process: { photos: 2, clips: 3 }, space: { photos: 5, clips: 0 }, team: { photos: 3, clips: 0 },
  product: { photos: 5, clips: 0 }, promo: { photos: 2, clips: 0 }, customer: { photos: 3, clips: 0 },
};
/** One go. The library itself holds 300 waiting files a shop. */
const BATCH_MAX = 60;
export interface MediaInboxProps {
  L: (vi: string, en: string) => string;
  /** Null while the door is not ready (no session yet). */
  read: (() => Promise<MediaInboxView>) | null;
  /** One file into the library; a line to show when it was not taken, null when it went in. */
  send: (f: File, o: { folder?: string; before: boolean; faceOk: boolean; onProgress?: (f: number) => void }) => Promise<string | null>;
}

/**
 * rt676 — LET THE STAFF SEND. The owner is the busiest person in the shop; the people holding the finished work are the
 * staff. This card gives the owner three ways to hand them the door, none needing a login: download the QR, print the
 * ready sheet for the counter, or send the link itself (a group chat is where most shops already talk).
 */
function StaffDrop({ url, L }: { url: string; L: (vi: string, en: string) => string }) {
  const [note, setNote] = useState<string | null>(null);
  const say = (t: string) => { setNote(t); setTimeout(() => setNote(null), 3000); };
  const copy = () => { void navigator.clipboard?.writeText(url).then(() => say(L('Đã sao chép link. Dán vào nhóm chat của tiệm.', 'Link copied. Paste it in your staff chat.'))).catch(() => say(url)); };
  const share = () => {
    const nav = navigator as Navigator & { share?: (d: { title?: string; text?: string; url?: string }) => Promise<void> };
    if (typeof nav.share === 'function') { void nav.share({ text: L('Làm xong thì bấm link này để gửi ảnh, không cần đăng nhập:', 'When you finish a job, tap this link to send the photo. No login:'), url }).catch(() => undefined); return; }
    copy();
  };
  const download = async () => {
    try {
      const blob = await (await fetch(qrImg(url, 1000))).blob();
      const href = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = href; a.download = 'lumio-qr.png'; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(href), 4000);
      say(L('Đã tải mã QR về máy.', 'QR code downloaded.'));
    } catch { window.open(qrImg(url, 1000), '_blank', 'noopener'); }
  };
  const ghost = { fontFamily: 'inherit', minHeight: 44, padding: '0 14px', borderRadius: 10, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--ce2e8f0)', fontSize: 14, fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none', flex: '1 1 150px' } as const;
  return (
    <Card>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={qrImg(url, 400)} alt={L('Mã QR gửi ảnh cho thợ', 'QR code for staff to send photos')} width={148} height={148} style={{ flex: 'none', borderRadius: 8, background: '#fff', padding: 6, border: '1px solid var(--c334155)' }} />
        <div style={{ flex: '1 1 260px', minWidth: 0, display: 'grid', gap: 10 }}>
          <strong style={{ fontSize: 16, color: 'var(--ce2e8f0)' }}>{L('Bận quá? Để thợ gửi ảnh thay', 'Too busy? Let your staff send the photos')}</strong>
          <span style={{ fontSize: 14, lineHeight: 1.45, color: 'var(--ce2e8f0)' }}>{L('Thợ làm xong, chụp ảnh, quét mã này hoặc bấm link là gửi được. Không cần đăng nhập, không cần phân loại. Ảnh vào thẳng kho của tiệm.', 'When a job is done, staff take a photo and scan this code or tap the link. No login and no sorting. The photo goes straight to your shop\'s library.')}</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <a href={`${url}/in`} target="_blank" rel="noreferrer" style={{ ...ghost, ...btn('primary'), minHeight: 44, fontWeight: 700 }}>{L('In tờ dán ở quầy', 'Print the sheet')}</a>
            <button type="button" onClick={() => void download()} style={ghost}>{L('Tải mã QR', 'Download the QR')}</button>
            <button type="button" onClick={share} style={ghost}>{L('Gửi link cho thợ', 'Send the link to staff')}</button>
          </div>
          <span style={{ fontSize: 13, lineHeight: 1.45, color: 'var(--c94a3b8)', overflowWrap: 'anywhere' }}>{note ?? L('Mã này chỉ nhận ảnh, mỗi lần tối đa 10 ảnh. Clip thì gửi bằng các ô ở trên.', 'This code takes photos only, up to 10 at a time. Send clips with the boxes above.')}</span>
        </div>
      </div>
    </Card>
  );
}

export function MediaInbox({ L, read, send }: MediaInboxProps) {
  const [view, setView] = useState<View | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [up, setUp] = useState<{ done: number; total: number; clips: Record<string, number> } | null>(null);
  const [again, setAgain] = useState<{ files: File[]; folder: string; before: boolean } | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; notes: string[] } | null>(null);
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
  // rt668: the page IS the guide — one numbered card per kind, said in a shop owner's words, each with its own button.
  const due = new Map(view.asks.map((a) => [a.folder, a.due] as [string, string]));
  const when = (key: string) => WHEN.find((g) => g.keys.includes(key));
  // rt669: how many to send and when to send next — a suggestion per kind, from what the plan still lacks
  const inDays = (n: number) => { const d = new Date(Date.now() + n * 86400000); return `${d.getDate()}/${d.getMonth() + 1}`; };
  const amount = (key: string, short: number) => {
    const base = BASE[key] ?? { photos: 3, clips: 0 };
    const photos = Math.max(base.photos, base.clips > base.photos ? 0 : short * 3);
    const clips = base.clips ? Math.max(base.clips, base.clips > base.photos ? short * 2 : short) : 0;
    return clips ? L(`khoảng ${photos} ảnh và ${clips} clip`, `about ${photos} photos and ${clips} clips`) : L(`khoảng ${photos} ảnh`, `about ${photos} photos`);
  };
  const nextTime = (f: Folder, d: string | undefined): { text: string; urgent: boolean } => {
    if (d) return { text: L(`trước ${dmy(d)} (Lumio đang cần cho bài sắp đăng)`, `by ${dmy(d)} (needed for an upcoming post)`), urgent: true };
    if (f.key === 'main' || f.key === 'process') return { text: L(`trước ${inDays(7)}, rồi mỗi tuần một lần`, `by ${inDays(7)}, then once a week`), urgent: false };
    if (f.key === 'promo') return { text: L('khi tiệm có ưu đãi mới', 'when you have a new offer'), urgent: false };
    if (f.key === 'customer') return { text: L('mỗi khi có khách khen', 'whenever a customer praises you'), urgent: false };
    return f.photos + f.clips > 0
      ? { text: L('đã đủ, gửi thêm khi tiệm có gì mới', 'enough for now; send more when something changes'), urgent: false }
      : { text: L(`trước ${inDays(7)} (Lumio chưa có ảnh loại này)`, `by ${inDays(7)} (Lumio has none of this kind yet)`), urgent: false };
  };
  const cards: { n: number; key: string; name: string; text: string; tag: string; hot: boolean; qty: string | null; next: { text: string; urgent: boolean } | null; have: string | null; send: () => void }[] = view.folders.map((f, i) => {
    const d = due.get(f.key);
    return {
      n: i + 1, key: f.key, name: f.name, text: f.ask || f.put, hot: f.key === 'main' || f.key === 'process',
      tag: L(when(f.key)?.vi ?? '', when(f.key)?.en ?? ''),
      qty: amount(f.key, f.short), next: nextTime(f, d),
      have: L(`Lumio đang có ${f.photos} ảnh, ${f.clips} clip`, `Lumio has ${f.photos} photos, ${f.clips} clips`),
      send: () => pick(f.name, false),
    };
  });
  const main = view.folders.find((f) => f.key === 'main');
  if (main) cards.push({ n: cards.length + 1, key: 'before', name: L('Ảnh trước khi làm', 'Before photos'), text: L('Ảnh của khách lúc chưa làm, rồi chụp lại khi xong. Lumio ghép thành bài Trước/Sau.', 'The customer before the service, then again when done. Lumio makes a before/after post.'), tag: L('ĐỂ LÀM BÀI TRƯỚC/SAU', 'FOR BEFORE/AFTER POSTS'), hot: false, qty: L('1 ảnh trước và 1 ảnh sau cho mỗi khách, 2–3 khách', '1 before and 1 after per customer, 2–3 customers'), next: { text: L('gửi ảnh trước và ảnh sau trong cùng một ngày', 'send the before and the after on the same day'), urgent: false }, have: null, send: () => pick(main.name, true) });
  cards.push({ n: cards.length + 1, key: 'any', name: L('Không biết loại nào', 'Not sure which'), text: L('Cứ gửi chung một lần, Lumio tự xếp vào đúng loại.', 'Send everything together; Lumio files each one.'), tag: L('GỬI CHUNG', 'SEND TOGETHER'), hot: false, qty: L('tối đa 60 file mỗi lần', 'up to 60 files each time'), next: null, have: null, send: () => pick('', false) });
  const cardStyle = (hot: boolean) => ({ boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 6, padding: 14, borderRadius: 14, border: hot ? '2px solid var(--ink-link)' : '1px solid var(--c334155)', background: hot ? 'var(--wash-blue)' : 'var(--c111827)' }) as const;

  return (
    <div style={{ padding: 16, maxWidth: 860, margin: '0 auto', display: 'grid', gap: 16 }}>
      <PageTitle title={L('Tiệm cần gửi gì cho Lumio', 'What to send to Lumio')} sub={L('Lấy điện thoại chụp, quay như bình thường là được. Không cần dàn dựng, không cần biết kỹ thuật.', 'Just use your phone as usual. No setup and no camera skills needed.')} />
      <input ref={input} type="file" multiple accept="image/*,video/*" data-heic="self" hidden
        onChange={(e: ChangeEvent<HTMLInputElement>) => { const fs = Array.from(e.target.files ?? []); e.target.value = ''; void sendAll(fs, target.current.name, target.current.before); }} />

      {!view.open ? (
        <Card><p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: 'var(--ce2e8f0)' }}>{L('Tiệm chưa có kế hoạch đăng bài với Lumio nên chưa cần gửi ảnh, video ở đây. Khi Lumio lên kế hoạch cho tiệm, trang này sẽ hiện những thứ cần gửi.', 'Lumio has no posting plan for your shop yet, so nothing needs sending here. Once a plan is made, this page shows what to send.')}</p></Card>
      ) : (
        <>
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

          <span style={cap}>{L('BẤM VÀO Ô ĐỂ GỬI ĐÚNG LOẠI, HOẶC GỬI HẾT MỘT LẦN BẰNG NÚT Ở CUỐI', 'TAP A BOX TO SEND THAT KIND, OR SEND EVERYTHING WITH THE BUTTON AT THE END')}</span>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 12 }}>
            {cards.map((c) => (
              <div key={c.key} style={cardStyle(c.hot)}>
                <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.04em', color: 'var(--c94a3b8)' }}>{c.tag}</span>
                <strong style={{ fontSize: 16, color: 'var(--ce2e8f0)' }}>{c.n}. {c.name}</strong>
                <span style={{ fontSize: 14, lineHeight: 1.45, color: 'var(--ce2e8f0)' }}>{c.text}</span>
                <div style={{ display: 'grid', gap: 2, paddingTop: 6, borderTop: '1px solid var(--c334155)' }}>
                  {c.qty && <span style={{ fontSize: 13, lineHeight: 1.45, color: 'var(--ce2e8f0)' }}><strong>{L('Nên gửi:', 'Send:')}</strong> {c.qty}</span>}
                  {c.next && <span style={{ fontSize: 13, lineHeight: 1.45, color: c.next.urgent ? 'var(--ink-bad)' : 'var(--ce2e8f0)', fontWeight: c.next.urgent ? 700 : 400 }}><strong>{L('Lần gửi kế tiếp:', 'Next:')}</strong> {c.next.text}</span>}
                  {c.have && <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{c.have}</span>}
                </div>
                <button type="button" disabled={busy} onClick={c.send} style={{ ...btn(c.key === 'any' ? 'primary' : 'ghost'), fontFamily: 'inherit', marginTop: 'auto', minHeight: 44, fontWeight: 700, opacity: busy ? 0.6 : 1 }}>
                  {c.key === 'any' ? L('Gửi tất cả ảnh, video', 'Send everything') : L('Gửi loại này', 'Send this kind')}
                </button>
              </div>
            ))}
          </div>

          {view.drop?.url && view.drop.enabled && <StaffDrop url={view.drop.url} L={L} />}

          <Card>
            <div style={{ display: 'grid', gap: 10 }}>
              <strong style={{ fontSize: 16, color: 'var(--ce2e8f0)' }}>{L('Hai điều cần nhớ', 'Two things to remember')}</strong>
              <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 14, lineHeight: 1.45, color: 'var(--ce2e8f0)', cursor: 'pointer', minHeight: 44 }}>
                <input type="checkbox" checked={faceOk} onChange={(e: ChangeEvent<HTMLInputElement>) => setFaceOk(e.target.checked)} style={{ marginTop: 3 }} />
                <span>{L('1. Thấy rõ mặt khách thì hỏi khách một câu trước khi gửi. Khách đồng ý rồi thì tick ô này. Không tick thì Lumio giữ lại ảnh thấy mặt khách, chưa đăng.', '1. If a customer\'s face shows clearly, ask them first. Tick this once they agree. Unticked, Lumio holds back anything showing a face.')}</span>
              </label>
              <span style={{ fontSize: 14, lineHeight: 1.45, color: 'var(--ce2e8f0)' }}>{L('2. Chỉ gửi ảnh, video của chính tiệm mình. Đừng gửi ảnh lấy trên mạng hay ảnh có tên tiệm khác.', '2. Send only your own shop\'s photos and clips. Nothing from the internet or showing another shop\'s name.')}</span>
              <span style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{L('Mỗi lần chọn tối đa 60 file. Gửi bao nhiêu lần cũng được.', 'Up to 60 files each time. Send as often as you like.')}</span>
              {view.faces > 0 && <span style={{ fontSize: 13, color: 'var(--ink-warn)' }}>{L(`${view.faces} ảnh, video có mặt khách đang chờ tiệm đồng ý. Báo cho Lumio nếu khách đã đồng ý.`, `${view.faces} files showing a customer are waiting for consent. Tell Lumio once the customers agree.`)}</span>}
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
