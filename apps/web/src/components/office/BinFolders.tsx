'use client';
/**
 * rt597 — THE LIBRARY AS FOLDERS, AGAINST THE PLAN.
 *
 * The library used to be one long grid; nobody could tell from it whether the
 * coming posts had their pictures. This shows it the way the plan uses it: the
 * trade's own folders down the left, each saying what goes in and whether it
 * holds enough for the next three weeks of the plan; the open folder on the
 * right, with what to shoot, which days are short and by when, a place to drop
 * files straight into that folder, and what is in it. The API does the
 * counting (content/plan-folders); this only draws it.
 */
import { ChangeEvent, DragEvent, useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from '../../lib/api';
import { Card } from './OfficeKit';

interface Item { id: string; thumb: string | null; isVideo: boolean; subject: string; quality: number | null; heldFor: string | null; /** rt643: a picture taken BEFORE the service */ before?: boolean }
/** rt630: a file the shop sent that cannot be used yet, and why */
interface Held { id: string; thumb: string | null; isVideo: boolean; subject: string; reason: string; face: boolean }
interface Folder { held?: Held[]; heldCount?: number; key: string; name: string; put: string; guide: string; have: number; need: number; short: number; state: 'ok' | 'tight' | 'short' | 'idle'; due: string | null; daysLeft: number | null; days: string[]; items: Item[]; photos?: number; clips?: number; clipDays?: string[] }
interface Day { day: string; topic: string; folder: string; folderName: string; state: 'done' | 'ok' | 'alt' | 'missing'; due: string; note: string; video?: boolean; stills?: boolean }
interface View {
  trade: string; today: string; coverDays: number; dueDaysBefore: number;
  summary: { total: number; covered: number; short: number; clipShort?: number; firstDue: string | null; daysLeft: number | null };
  folders: Folder[]; days: Day[]; others: { reading: number; faces: number; used: number; rejected: number };
}

const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

export function BinFolders({ token, L, onAdd, reloadKey, busy }: {
  token: string | null; L: (vi: string, en: string) => string;
  /** files dropped onto a folder: the page uploads them, tagged with the folder's name */
  onAdd: (files: File[], folder: string) => void; reloadKey: number; busy: boolean;
}) {
  const [view, setView] = useState<View | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    if (!token) return;
    try { setView(await apiFetch<View>('/content/plan-sheet/draft/folders', { token, quiet: true })); }
    catch { setView(null); }
  }, [token]);
  // rt633 — WHAT THE SHOP SHOULD SHOOT THIS WEEK. The plan's coming days that have nothing fitting in the library
  // (or a Reel day with no clip) become a short list the team can send the owner as it is: what to shoot, for which
  // day, by when, and three things that keep a clip from being turned away (most rejected clips are blurry, too
  // short, or show another shop's name).
  const [copied, setCopied] = useState(false);
  const shotList = (v: View): { lines: string[]; text: string } => {
    const need = v.days.filter((d) => d.state === 'missing' || d.state === 'alt' || d.stills);
    const dmy = (k: string) => `${Number(k.slice(8, 10))}/${Number(k.slice(5, 7))}`;
    const lines = need.map((d) => {
      const f = v.folders.find((x) => x.key === d.folder);
      const what = d.video ? L('1–3 clip, mỗi clip 8–15 giây', '1–3 clips of 8–15 seconds') : L('3–4 ảnh', '3–4 photos');
      return `${L('Trước', 'By')} ${dmy(d.due)} · ${what} · ${d.folderName}: ${f?.put ?? ''} (${L('cho bài', 'for the post of')} ${dmy(d.day)}: ${d.topic})`;
    });
    const tips = [L('Quay nơi đủ sáng, lau ống kính trước khi quay.', 'Shoot in good light; wipe the lens first.'), L('Giữ máy đứng yên ít nhất 5 giây mỗi cảnh, quay dọc.', 'Hold still for at least 5 seconds a shot, upright.'), L('Không để lọt tên, logo tiệm khác; khách có mặt thì hỏi ý khách trước.', 'No other shop\'s name or logo in frame; ask a customer before showing their face.')];
    const text = [L('Tiệm ơi, tuần này Lumio cần mấy thứ sau để làm bài cho tiệm:', 'This week Lumio needs the following for your posts:'), ...lines.map((l, i) => `${i + 1}. ${l}`), '', L('Lưu ý khi quay:', 'When shooting:'), ...tips.map((t) => `- ${t}`), '', L('Gửi vào đúng thư mục trên Google Drive của tiệm giúp Lumio nhé.', 'Please drop them into the matching folder on your Google Drive.')].join('\n');
    return { lines, text };
  };
  // rt630: the shop (or the team for it) confirms the customer agreed — the file then goes back through the library's checks
  const allowFace = async (id: string) => {
    if (!token) return;
    try { await apiFetch(`/autopilot/assets/${id}`, { token, method: 'PATCH', body: { faceOk: true } }); } catch { /* the list below says what is still held */ }
    await load();
  };
  // rt643: a person puts a file where it belongs — another folder, or "taken before the service". Their choice stands.
  const move = async (id: string, to: string) => {
    if (!token || !to) return;
    try { await apiFetch(`/autopilot/assets/${id}`, { token, method: 'PATCH', body: to === '__before' ? { before: true } : to === '__after' ? { before: false } : { folder: to } }); } catch { /* the list is read again below */ }
    await load();
  };
  const [how, setHow] = useState(false);
  useEffect(() => { void load(); }, [load, reloadKey]);

  if (!view) return null;
  const cur = view.folders.find((f) => f.key === sel) ?? view.folders.find((f) => f.state === 'short') ?? view.folders[0];
  if (!cur) return null;
  const s = view.summary;
  const left = (n: number | null) => (n === null ? '' : n >= 0 ? L(`còn ${n} ngày`, `${n} days left`) : L(`đã quá hạn ${-n} ngày`, `${-n} days overdue`));
  const tone = (st: Folder['state']) => (st === 'short' ? 'var(--ink-bad)' : st === 'tight' ? 'var(--ink-warn)' : st === 'ok' ? 'var(--ink-good)' : 'var(--c94a3b8)');
  // rt629: a folder holding only clips while the plan's day is a photo post said just "Thiếu 1" beside "4 clip" — it now says what is missing
  const chip = (f: Folder) => (f.state === 'short' ? ((f.photos ?? f.have) === 0 && (f.clips ?? 0) > 0 ? L(`Thiếu ${f.short} ảnh`, `${f.short} photos short`) : L(`Thiếu ${f.short}`, `${f.short} short`)) : f.state === 'tight' ? L('Vừa đủ', 'Just enough') : f.state === 'ok' ? L('Đủ', 'Enough') : L('Plan chưa cần', 'Not needed yet'));
  const flagged = view.days.filter((d) => d.folder === cur.key && (d.state === 'alt' || d.state === 'missing' || d.stills));
  const take = (files: FileList | null) => { const list = files ? Array.from(files) : []; if (list.length) onAdd(list, cur.name); };
  const cap = { fontSize: 12, fontWeight: 700, color: 'var(--c94a3b8)', letterSpacing: '.03em' } as const;
  const box = { flex: '1 1 240px', minWidth: 0, borderRadius: 10, padding: '10px 12px', border: '1px solid var(--c334155)' } as const;

  return (
    <>
      <Card>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <strong style={{ fontSize: 16, color: 'var(--ce2e8f0)' }}>
            {s.total === 0
              ? L(`Plan ${view.coverDays} ngày tới chưa có ngày nào.`, `Nothing is planned for the next ${view.coverDays} days.`)
              : L(`Plan ${view.coverDays} ngày tới: kho đủ ảnh cho ${s.covered} trên ${s.total} bài`, `Next ${view.coverDays} days: pictures for ${s.covered} of ${s.total} posts`)}
          </strong>
          {s.total > 0 && (s.short > 0 ? (
            <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--ink-bad)' }}>
              {L(`Thiếu ảnh đúng loại cho ${s.short} bài`, `${s.short} posts lack the right picture`)}{s.firstDue ? L(` · hạn bổ sung gần nhất ${dm(s.firstDue)} (${left(s.daysLeft)})`, ` · nearest deadline ${dm(s.firstDue)} (${left(s.daysLeft)})`) : ''}
            </span>
          ) : <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--ink-good)' }}>{L('Mọi bài sắp tới đều có ảnh đúng loại.', 'Every coming post has the right picture.')}</span>)}
          {(s.clipShort ?? 0) > 0 && <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--ink-warn)' }}>{L(`${s.clipShort} bài Reel chưa có clip: máy sẽ dựng reel từ ảnh. Tiệm gửi clip 10–30 giây thì bài hay hơn.`, `${s.clipShort} Reels have no clip yet and will be made from photos. A 10–30 second clip makes a better post.`)}</span>}
          <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{L(`Thư mục theo ngành: ${view.trade}. Hạn bổ sung là trước ngày đăng ${view.dueDaysBefore} ngày, để kịp dựng và duyệt.`, `Folders for: ${view.trade}. A picture is due ${view.dueDaysBefore} days before its post, to leave time to design and approve.`)}</span>
          {/* rt643: how to send files so the plan finds them — the same four rules for the shop and for the team */}
          <div style={{ marginTop: 6 }}>
            <button type="button" onClick={() => setHow((x) => !x)} aria-expanded={how}
              style={{ fontFamily: 'inherit', minHeight: 36, padding: '0 12px', borderRadius: 8, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--ce2e8f0)', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
              {how ? L('Ẩn cách gửi ảnh, video', 'Hide how to send files') : L('Cách gửi ảnh, video cho đúng', 'How to send files')}
            </button>
            {how && (
              <ol style={{ margin: '8px 0 0', paddingLeft: 20, display: 'grid', gap: 6, fontSize: 13, color: 'var(--c94a3b8)', lineHeight: 1.5 }}>
                <li>{L(`Trên Google Drive của tiệm, tạo sẵn ${view.folders.length} thư mục con đúng tên: ${view.folders.map((f) => f.name).join(', ')}. Quay, chụp gì thì bỏ vào thư mục đó.`, `On the shop's Google Drive keep ${view.folders.length} sub-folders with exactly these names: ${view.folders.map((f) => f.name).join(', ')}.`)}</li>
                <li>{L('Quay riêng cho một bài thì ghi ngày đăng vào tên thư mục hoặc tên file, ví dụ "05-01 gel acrylic". Bài ngày đó sẽ lấy đúng file này trước.', 'Shot for one post? Put its date in the folder or file name, e.g. "05-01 gel acrylic". That day\'s post takes it first.')}</li>
                <li>{L('Ảnh chụp TRƯỚC khi làm bỏ vào thư mục "Trước khi làm". Máy chỉ dùng cho bài Trước/Sau, không bao giờ đăng riêng.', 'Pictures taken BEFORE the service go in a "Trước khi làm" folder. They are used only in before/after posts.')}</li>
                <li>{L('Chưa muốn đăng thì bỏ vào thư mục "Không đăng". Có mặt khách thì máy giữ lại cho tới khi tiệm bấm "Khách đã đồng ý".', 'Not for posting yet? Use a "Không đăng" folder. A file showing a customer\'s face waits until the shop confirms they agreed.')}</li>
                <li>{L('Máy xếp sai thư mục thì nhân viên bấm "Xếp sai? Chuyển sang…" dưới ảnh. Lựa chọn của người luôn thắng máy.', 'If a file is in the wrong folder, use "Wrong place? Move to…" under it. A person\'s choice always stands.')}</li>
              </ol>
            )}
          </div>
          {/* rt633: what to ask the shop for this week — ready to copy and send */}
          {(() => {
            const sl = shotList(view); if (!sl.lines.length) return null;
            return (
              <div style={{ marginTop: 6, padding: 12, borderRadius: 10, border: '1px solid var(--c334155)', display: 'grid', gap: 6 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <b style={{ fontSize: 14, color: 'var(--ce2e8f0)' }}>{L(`Cần tiệm quay, chụp: ${sl.lines.length} việc`, `To shoot: ${sl.lines.length}`)}</b>
                  <button type="button" onClick={() => { void navigator.clipboard?.writeText(sl.text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2500); }).catch(() => undefined); }}
                    style={{ marginLeft: 'auto', fontFamily: 'inherit', minHeight: 36, padding: '0 12px', borderRadius: 8, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--ce2e8f0)', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
                    {copied ? L('Đã sao chép', 'Copied') : L('Sao chép để gửi tiệm', 'Copy to send the shop')}
                  </button>
                </div>
                <ol style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 4 }}>
                  {sl.lines.map((l) => <li key={l} style={{ fontSize: 13, color: 'var(--c94a3b8)', lineHeight: 1.5 }}>{l}</li>)}
                </ol>
              </div>
            );
          })()}
        </div>
      </Card>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'flex-start' }}>
        <nav aria-label={L('Thư mục', 'Folders')} style={{ flex: '1 1 280px', maxWidth: 400, minWidth: 0 }}>
          <Card>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={cap}>{L('THƯ MỤC ĐỂ ĐĂNG BÀI', 'FOLDERS FOR POSTS')}</span>
              {view.folders.map((f) => {
                const on = f.key === cur.key;
                return (
                  <button key={f.key} type="button" onClick={() => setSel(f.key)} aria-pressed={on}
                    style={{ all: 'unset', cursor: 'pointer', boxSizing: 'border-box', width: '100%', display: 'flex', gap: 10, alignItems: 'center', minHeight: 44, padding: '8px 10px', borderRadius: 10, border: `2px solid ${on ? 'var(--ink-link)' : 'transparent'}` }}>
                    <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--ce2e8f0)' }}>{f.name}</span>
                      <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{f.put}</span>
                    </span>
                    <span style={{ flex: 'none', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
                      <span style={{ fontSize: 12, fontWeight: 700, color: tone(f.state), border: `1px solid ${tone(f.state)}`, borderRadius: 7, padding: '2px 8px' }}>{chip(f)}</span>
                      <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{L(`${f.photos ?? f.have} ảnh · ${f.clips ?? 0} clip · cần ${f.need}`, `${f.photos ?? f.have} photos · ${f.clips ?? 0} clips · ${f.need} needed`)}</span>
                      {(f.clipDays?.length ?? 0) > 0 && <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-warn)' }}>{L(`Thiếu ${f.clipDays!.length} clip`, `${f.clipDays!.length} clips short`)}</span>}
                    </span>
                  </button>
                );
              })}
              <span style={{ ...cap, marginTop: 8 }}>{L('KHÔNG DÙNG ĐỂ ĐĂNG', 'NOT FOR POSTS')}</span>
              {([[L('Mới thả vào, máy đang xếp', 'Just added, being sorted'), view.others.reading], [L('Chờ tiệm cho đăng mặt khách', 'Waiting for face permission'), view.others.faces], [L('Đã lên bài', 'Already posted'), view.others.used], [L('Bị loại (mờ, trùng, tối)', 'Rejected (blurry, duplicate, dark)'), view.others.rejected]] as [string, number][]).map(([name, n]) => (
                <div key={name} style={{ display: 'flex', gap: 10, padding: '4px 10px', fontSize: 14, color: 'var(--ce2e8f0)' }}>
                  <span style={{ flex: 1 }}>{name}</span><span style={{ color: 'var(--c94a3b8)' }}>{n}</span>
                </div>
              ))}
            </div>
          </Card>
        </nav>

        <div style={{ flex: '999 1 420px', minWidth: 0 }}>
          <Card>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <strong style={{ fontSize: 16, color: 'var(--ce2e8f0)' }}>{L('Thư mục', 'Folder')}: {cur.name}</strong>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                <div style={box}>
                  <div style={cap}>{L('BỎ GÌ VÀO THƯ MỤC NÀY', 'WHAT GOES IN')}</div>
                  <div style={{ fontSize: 14, lineHeight: 1.5, color: 'var(--ce2e8f0)', marginTop: 4 }}>{cur.guide}</div>
                </div>
                <div style={{ ...box, borderColor: tone(cur.state) }}>
                  <div style={{ ...cap, color: tone(cur.state) }}>{L(`SO VỚI PLAN ${view.coverDays} NGÀY TỚI`, `AGAINST THE NEXT ${view.coverDays} DAYS`)}</div>
                  <div style={{ fontSize: 14, lineHeight: 1.5, color: 'var(--ce2e8f0)', marginTop: 4 }}>
                    {cur.state === 'short'
                      ? L(`Thiếu ảnh cho ${cur.short} bài (ngày ${cur.days.map(dm).join(', ')}). Hạn bổ sung: ${cur.due ? dm(cur.due) : ''}, ${left(cur.daysLeft)}.${(cur.photos ?? cur.have) === 0 && (cur.clips ?? 0) > 0 ? ` Thư mục đang có ${cur.clips} clip, nhưng bài này là bài ảnh nên cần ảnh.` : ''}`, `Short for ${cur.short} posts (${cur.days.map(dm).join(', ')}). Due ${cur.due ? dm(cur.due) : ''}, ${left(cur.daysLeft)}.`)
                      : cur.state === 'idle' ? L(`Plan chưa có bài nào cần thư mục này. Đang có ${cur.have} ảnh.`, `No coming post needs this folder. ${cur.have} in it.`)
                        : cur.state === 'tight' ? L(`Plan cần ${cur.need}, kho có đúng ${cur.have}. Nên bổ sung thêm để có lựa chọn.`, `The plan needs ${cur.need}; exactly ${cur.have} here. Add more for choice.`)
                          : L(`Plan cần ${cur.need}, kho có ${cur.have}. Đủ.`, `The plan needs ${cur.need}; ${cur.have} here. Enough.`)}
                  </div>
                </div>
              </div>
              {flagged.map((d) => (
                <div key={d.day} style={{ fontSize: 13, lineHeight: 1.5, color: d.state === 'missing' ? 'var(--ink-bad)' : 'var(--ink-warn)' }}>
                  {d.video ? 'Reel · ' : ''}
                  {dm(d.day)} · {d.topic}: {d.note}.
                </div>
              ))}
              <div
                onDragOver={(e: DragEvent) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
                onDrop={(e: DragEvent) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files); }}
                style={{ border: `2px dashed ${over ? 'var(--ink-link)' : 'var(--c334155)'}`, borderRadius: 12, padding: 14, display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'center', textAlign: 'center' }}>
                <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--ce2e8f0)' }}>{L(`Kéo thả ảnh, video vào đây để thêm vào thư mục ${cur.name}`, `Drop photos and clips here to add them to ${cur.name}`)}</span>
                <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{L(`Hoặc thả vào thư mục con tên "${cur.name}" trên Google Drive của tiệm. File để trong thư mục nào thì thuộc thư mục đó; file để ngoài thì máy tự nhìn và xếp.`, `Or drop them in a "${cur.name}" sub-folder on the shop's Google Drive. A file in the wrong place is still looked at and re-sorted.`)}</span>
                <input ref={input} type="file" multiple accept="image/*,video/*" hidden onChange={(e: ChangeEvent<HTMLInputElement>) => { take(e.target.files); e.target.value = ''; }} />
                <button type="button" disabled={busy} onClick={() => input.current?.click()}
                  style={{ fontFamily: 'inherit', minHeight: 44, padding: '0 16px', borderRadius: 10, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--ce2e8f0)', fontSize: 14, fontWeight: 600, cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1 }}>
                  {busy ? L('Đang tải lên…', 'Uploading…') : L('Chọn file từ máy', 'Choose files')}
                </button>
              </div>
              {cur.items.length > 0 && (
                <>
                  <span style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{L(`Đang xem ${cur.items.length} trên ${cur.have} ảnh, video sẵn sàng`, `Showing ${cur.items.length} of ${cur.have} ready`)}</span>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: 8 }}>
                    {cur.items.map((i) => (
                      <div key={i.id} style={{ border: '1px solid var(--c334155)', borderRadius: 10, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                        {i.thumb
                          // eslint-disable-next-line @next/next/no-img-element
                          ? <img src={i.thumb} alt={i.subject || cur.name} loading="lazy" style={{ width: '100%', aspectRatio: '4 / 5', objectFit: 'cover', display: 'block' }} />
                          : <span style={{ aspectRatio: '4 / 5', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, color: 'var(--c94a3b8)' }}>video</span>}
                        <span style={{ padding: '6px 8px 8px', display: 'flex', flexDirection: 'column', gap: 2 }}>
                          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ce2e8f0)', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{i.subject || (i.isVideo ? 'Video' : L('Ảnh', 'Photo'))}</span>
                          <span style={{ fontSize: 12, fontWeight: 600, color: i.heldFor ? 'var(--ink-good)' : i.before ? 'var(--ink-warn)' : 'var(--c94a3b8)' }}>{i.heldFor ? L(`Dành cho bài ${dm(i.heldFor)}`, `For the ${dm(i.heldFor)} post`) : i.before ? L('Ảnh TRƯỚC khi làm · chỉ dùng cho bài Trước/Sau', 'BEFORE picture · before/after posts only') : L('Sẵn sàng', 'Ready')}</span>
                          {!i.heldFor && (
                            <select value="" disabled={busy} aria-label={L('Chuyển thư mục', 'Move to folder')} onChange={(e: ChangeEvent<HTMLSelectElement>) => void move(i.id, e.target.value)}
                              style={{ fontFamily: 'inherit', fontSize: 12, minHeight: 32, marginTop: 2, borderRadius: 8, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--c94a3b8)' }}>
                              <option value="">{L('Xếp sai? Chuyển sang…', 'Wrong place? Move to…')}</option>
                              {view.folders.filter((f) => f.key !== cur.key).map((f) => <option key={f.key} value={f.key}>{f.name}</option>)}
                              {!i.isVideo && <option value={i.before ? '__after' : '__before'}>{i.before ? L('Bỏ dấu "ảnh trước khi làm"', 'Not a "before" picture') : L('Đánh dấu: ảnh TRƯỚC khi làm', 'Mark: taken BEFORE the service')}</option>}
                            </select>
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              )}
              {/* rt630: what was sent into this folder and cannot be used yet — each with its reason, and the one thing that frees it */}
              {(cur.heldCount ?? 0) > 0 && (
                <div style={{ display: 'grid', gap: 8 }}>
                  <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink-warn)' }}>{L(`Chưa dùng được: ${cur.heldCount} ảnh, video`, `${cur.heldCount} not usable yet`)}</span>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: 8 }}>
                    {(cur.held ?? []).map((i) => (
                      <div key={i.id} style={{ border: '1px dashed var(--c334155)', borderRadius: 10, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                        {i.thumb
                          // eslint-disable-next-line @next/next/no-img-element
                          ? <img src={i.thumb} alt={i.subject || cur.name} loading="lazy" style={{ width: '100%', aspectRatio: '4 / 5', objectFit: 'cover', display: 'block', opacity: .7 }} />
                          : <span style={{ aspectRatio: '4 / 5', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, color: 'var(--c94a3b8)' }}>video</span>}
                        <span style={{ padding: '6px 8px 8px', display: 'flex', flexDirection: 'column', gap: 4 }}>
                          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ce2e8f0)', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{i.subject || (i.isVideo ? 'Video' : L('Ảnh', 'Photo'))}</span>
                          <span style={{ fontSize: 12, color: 'var(--ink-warn)', lineHeight: 1.4 }}>{i.reason}</span>
                          {i.face && (
                            <button type="button" disabled={busy} onClick={() => { if (window.confirm(L('Khách trong ảnh/clip này đã đồng ý cho đăng? Bấm OK để cho phép dùng.', 'Has the customer in this picture agreed to be shown? OK to allow it.'))) void allowFace(i.id); }}
                              style={{ fontFamily: 'inherit', minHeight: 36, padding: '0 10px', borderRadius: 8, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--ce2e8f0)', fontSize: 12, fontWeight: 600, cursor: busy ? 'default' : 'pointer' }}>
                              {L('Khách đã đồng ý · cho dùng', 'Customer agreed · allow')}
                            </button>
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
