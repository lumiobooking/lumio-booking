'use client';
/**
 * rt597 — THE LIBRARY AS FOLDERS, AGAINST THE PLAN.
 *
 * rt671 — laid out again around what the team asks of this page, in the order they ask it:
 *   · three answers on top: what the shop sent, how this round of the plan stands, the nearest deadline;
 *   · the stock as ONE TABLE, a row per box (holds / plan days / status / add) — a row is also where files are dropped,
 *     and its contents open right under it;
 *   · the jobs of the day on the right, each with its count and one button, then what to ask the shop for.
 * (The notes below describe the layout this replaced; the data and the rules are unchanged.)
 *
 * rt647 — laid out as the three things a person does here, top to bottom, with nothing to scroll past first:
 *   1. PUT A FILE IN THE RIGHT BOX. The trade's folders are tiles; each tile IS the place to drop files (no folder to
 *      open first), says what goes in, which days of the plan it feeds, what it holds, and — in red — what the plan
 *      still needs from it and by when. A last tile takes files the person cannot place: the machine sorts those.
 *   2. ASK THE SHOP. What is missing, by date, ready to copy; and the link to the shop's own sending page.
 *   3. FILES TO DEAL WITH. Faces waiting for consent, rejected files.
 * A folder's contents open below only when asked for. The API does the counting (content/plan-folders).
 */
import { ChangeEvent, DragEvent, useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from '../../lib/api';
import { Card, btn } from './OfficeKit';

interface Item { id: string; thumb: string | null; isVideo: boolean; subject: string; quality: number | null; heldFor: string | null; /** rt643: a picture taken BEFORE the service */ before?: boolean; /** rt648: sent within the last two weeks */ fresh?: boolean }
/** rt630: a file the shop sent that cannot be used yet, and why */
interface Held { id: string; thumb: string | null; isVideo: boolean; subject: string; reason: string; face: boolean }
interface Folder { held?: Held[]; heldCount?: number; key: string; name: string; put: string; guide: string; have: number; need: number; short: number; state: 'ok' | 'tight' | 'short' | 'idle'; due: string | null; daysLeft: number | null; days: string[]; items: Item[]; photos?: number; clips?: number; clipDays?: string[]; /** rt647: days of the month's route that take their picture from this folder */ planDays?: number[]; /** rt648: unused files sent within the last two weeks */ fresh?: number }
interface Day { day: string; topic: string; folder: string; folderName: string; state: 'done' | 'ok' | 'alt' | 'missing'; due: string; note: string; video?: boolean; stills?: boolean }
interface RecDay { day: string; photos: number; clips: number; usable: number; held: number; reading: number }
interface View {
  trade: string; /** rt649: the language of the shop's market — what a message TO the shop is written in */ lang?: 'vi' | 'en' | 'fr'; today: string; coverDays: number; dueDaysBefore: number;
  summary: { total: number; covered: number; short: number; clipShort?: number; firstDue: string | null; daysLeft: number | null };
  folders: Folder[]; days: Day[]; others: { reading: number; faces: number; used: number; rejected: number };
  /** rt670: what the shop sent lately, by its own day */
  received?: { windowDays: number; last: RecDay | null; days: RecDay[]; total: Omit<RecDay, 'day'>; /** rt677: sent by the shop's staff through the counter QR */ viaQr?: number };
  /** rt671: usable files that sit in no box of this trade — a person places them */
  unsorted?: { count: number; items: Item[] };
  /** rt648: drafts made without a picture from their own folder, for which a fitting file has since arrived */
  renew?: { day: string; topic: string; folderName: string }[];
  /** rt764: free pictures for the days the shop sent nothing for: on here, a library key on the server, and the days using them */
  free?: { on: boolean; ready: boolean; days: string[] };
  /** rt739: days the machine made by itself after files arrived, last seven days */
  autoFilled?: string[];
  rules?: { freshDays: number; reuseAfterDays: number; reuseGapDays: number };
}

const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
/** rt649: what to shoot for each folder, in the shop's own language (the folders' on-screen names are the team's). */
const FOLDER_ASK: Record<'en' | 'fr', Record<string, string>> = {
  en: { main: 'finished work, close up', process: 'the work being done', space: 'the shop: corners, seating, the sign outside', team: 'the team or the owner', product: 'the products you use and sell', promo: 'pictures for the current offer', customer: 'happy customers or their kind words (with their OK)' },
  fr: { main: 'le résultat fini, en gros plan', process: 'le travail en cours', space: 'le commerce : coins, sièges, enseigne', team: 'l\'équipe ou la propriétaire', product: 'les produits utilisés et vendus', promo: 'des images pour l\'offre en cours', customer: 'des clients satisfaits ou leurs bons mots (avec leur accord)' },
};

export function BinFolders({ token, L, onAdd, reloadKey, busy }: {
  token: string | null; L: (vi: string, en: string) => string;
  /** files dropped onto a folder: the page uploads them, tagged with the folder's name */
  onAdd: (files: File[], folder: string, before?: boolean) => void; reloadKey: number; busy: boolean;
}) {
  const [view, setView] = useState<View | null>(null);
  const [sel, setSel] = useState<string | null>(null);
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
  // rt649: the message is FOR THE SHOP, so it is written in the language of the shop's market — not in the language the
  // team member happens to read the screen in (a Vietnamese message was being copied for English-market shops).
  const shotList = (v: View): { lines: string[]; text: string } => {
    const lang = v.lang ?? 'vi';
    const M = (vi: string, en: string, fr: string) => (lang === 'vi' ? vi : lang === 'fr' ? fr : en);
    const need = v.days.filter((d) => d.state === 'missing' || d.state === 'alt' || d.stills);
    const dmy = (k: string) => (lang === 'en' ? `${Number(k.slice(5, 7))}/${Number(k.slice(8, 10))}` : `${Number(k.slice(8, 10))}/${Number(k.slice(5, 7))}`);
    const lines = need.map((d) => {
      const f = v.folders.find((x) => x.key === d.folder);
      const what = d.video ? M('1–3 clip, mỗi clip 8–15 giây', '1–3 clips of 8–15 seconds each', '1 à 3 clips de 8 à 15 secondes') : M('3–4 ảnh', '3–4 photos', '3 ou 4 photos');
      // the folder's own words are the team's (Vietnamese); a shop in another market gets the plain ask and the date only
      return lang === 'vi' ? `Trước ${dmy(d.due)} · ${what} · ${d.folderName}: ${f?.put ?? ''} (cho bài ${dmy(d.day)}: ${d.topic})`
        : `${M('', 'By', 'Avant le')} ${dmy(d.due)} · ${what} · ${FOLDER_ASK[lang][d.folder] ?? ''} (${M('', 'for the post of', 'pour la publication du')} ${dmy(d.day)})`;
    });
    const tips = [M('Quay nơi đủ sáng, lau ống kính trước khi quay.', 'Shoot in good light and wipe the lens first.', 'Filmez dans un endroit bien éclairé et essuyez l\'objectif avant.'), M('Giữ máy đứng yên ít nhất 5 giây mỗi cảnh, quay dọc.', 'Hold the phone still for at least 5 seconds a shot, upright.', 'Tenez le téléphone immobile au moins 5 secondes par plan, à la verticale.'), M('Không để lọt tên, logo tiệm khác; khách có mặt thì hỏi ý khách trước.', 'Keep other businesses\' names and logos out of frame; ask a customer before showing their face.', 'Aucun nom ni logo d\'un autre commerce à l\'image; demandez l\'accord du client avant de montrer son visage.')];
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const text = [M('Tiệm ơi, tuần này Lumio cần mấy thứ sau để làm bài cho tiệm:', 'Hi! This week Lumio needs the following to make your posts:', 'Bonjour! Cette semaine, Lumio a besoin de ceci pour préparer vos publications :'), ...lines.map((l, i) => `${i + 1}. ${l}`), '', M('Lưu ý khi quay:', 'When shooting:', 'Pour le tournage :'), ...tips.map((t) => `- ${t}`), '',
      M(`Cách gửi: mở link kế hoạch Lumio đã gửi tiệm, bấm thẻ "Gửi ảnh, video", bấm đúng ô rồi chọn file. Hoặc đăng nhập tài khoản tiệm tại ${origin}/salon/media.`, `How to send: open the plan link Lumio sent you, tap "Send photos", tap the matching box and choose the files. Or sign in with your shop account at ${origin}/salon/media.`, `Pour envoyer : ouvrez le lien du plan envoyé par Lumio, touchez « Send photos », touchez la case correspondante et choisissez les fichiers. Ou connectez-vous avec le compte du commerce sur ${origin}/salon/media.`)].join('\n');
    return { lines, text };
  };
  // rt630: the shop (or the team for it) confirms the customer agreed — the file then goes back through the library's checks
  const allowFace = async (id: string) => {
    if (!token) return;
    try { await apiFetch(`/autopilot/assets/${id}`, { token, method: 'PATCH', body: { faceOk: true } }); } catch { /* the list below says what is still held */ }
    await load();
  };
  // rt765: turned away by the machine, good to the person looking at it
  const keep = async (id: string) => {
    if (!token) return;
    try { await apiFetch(`/autopilot/assets/${id}`, { token, method: 'PATCH', body: { keep: true } }); } catch { /* the list below says what is still held */ }
    await load();
  };
  // rt643: a person puts a file where it belongs — another folder, or "taken before the service". Their choice stands.
  const move = async (id: string, to: string) => {
    if (!token || !to) return;
    try { await apiFetch(`/autopilot/assets/${id}`, { token, method: 'PATCH', body: to === '__before' ? { before: true } : to === '__after' ? { before: false } : { folder: to } }); } catch { /* the list is read again below */ }
    await load();
  };
  // rt648: make a draft again so it takes the files the shop has just sent (team only; the API refuses anything already sent for approval)
  const [renewing, setRenewing] = useState<string | null>(null);
  const [renewNote, setRenewNote] = useState<string | null>(null);
  const renewDay = async (day: string) => {
    if (!token || renewing) return;
    setRenewing(day); setRenewNote(null);
    try { await apiFetch(`/content/plan-sheet/draft/${day}/renew`, { token, method: 'POST' }); setRenewNote(L('Đã làm lại bài nháp với file mới. Máy đang dựng hình.', 'The draft was made again with the new files. The design is being drawn.')); }
    catch (e) { setRenewNote(e instanceof Error ? e.message : L('Chưa làm lại được.', 'Could not remake it.')); }
    setRenewing(null);
    await load();
  };
  useEffect(() => { void load(); }, [load, reloadKey]);
  // rt764: free pictures on or off for this shop (Lumio's team; the API refuses anybody else)
  const [freeBusy, setFreeBusy] = useState(false); const [freeErr, setFreeErr] = useState('');
  const setFree = async (enabled: boolean) => {
    if (!token || freeBusy) return; setFreeBusy(true); setFreeErr('');
    try { await apiFetch('/content/plan-sheet/draft/free-media', { token, method: 'POST', body: { enabled } }); await load(); }
    catch (e) { setFreeErr(e instanceof Error ? e.message : L('Chưa lưu được.', 'Could not save.')); }
    setFreeBusy(false);
  };
  // rt675: the counter QR of this shop — the sheet the owner prints so the staff send photos without being asked
  const [drop, setDrop] = useState<{ url: string; enabled: boolean } | null>(null);
  const [sheetCopied, setSheetCopied] = useState(false);
  useEffect(() => {
    if (!token) return;
    let off = false;
    apiFetch<{ url: string; enabled: boolean }>('/photo-drop', { token, quiet: true }).then((d) => { if (!off) setDrop(d); }).catch(() => undefined);
    return () => { off = true; };
  }, [token]);

  const [beforeNext, setBeforeNext] = useState(false);
  const [dropOn, setDropOn] = useState<string | null>(null);
  const [linked, setLinked] = useState(false);
  const target = useRef<{ name: string; before: boolean }>({ name: '', before: false });

  if (!view) return null;
  const ANY = '__any';
  const s = view.summary;
  const rec = view.received;
  const loose = view.unsorted ?? { count: 0, items: [] };
  const cur = view.folders.find((f) => f.key === sel) ?? null;
  const left = (n: number | null) => (n === null ? '' : n >= 0 ? L(`còn ${n} ngày`, `${n} days left`) : L(`đã quá hạn ${-n} ngày`, `${-n} days overdue`));
  const tone = (st: Folder['state']) => (st === 'short' ? 'var(--ink-bad)' : st === 'tight' ? 'var(--ink-warn)' : st === 'ok' ? 'var(--ink-good)' : 'var(--c94a3b8)');
  // rt629: a folder holding only clips while the plan's day is a photo post said just "Thiếu 1" beside "4 clip" — it now says what is missing
  const chip = (f: Folder) => (f.state === 'short' ? ((f.photos ?? f.have) === 0 && (f.clips ?? 0) > 0 ? L(`Thiếu ${f.short} ảnh`, `${f.short} photos short`) : L(`Thiếu ${f.short}`, `${f.short} short`)) : f.state === 'tight' ? L('Vừa đủ', 'Just enough') : f.state === 'ok' ? L('Đủ', 'Enough') : L('Plan chưa cần', 'Not needed yet'));
  const asks = view.days.filter((d) => d.state === 'missing' || d.state === 'alt' || d.stills).sort((a, b) => a.due.localeCompare(b.due));
  const needs = (key: string) => asks.filter((d) => d.folder === key);
  const dmy = (k: string) => `${Number(k.slice(8, 10))}/${Number(k.slice(5, 7))}`;
  const amount = (d: Day) => (d.video ? L('1–3 clip', '1–3 clips') : L('3–4 ảnh', '3–4 photos'));
  // the one line in red on a row: the nearest thing the plan still wants from this folder
  const needLine = (key: string) => { const d = needs(key)[0]; return d ? L(`cần ${amount(d)} trước ${dmy(d.due)}`, `needs ${amount(d)} by ${dmy(d.due)}`) : ''; };
  const send = (files: FileList | null, name: string, before: boolean) => { const list = files ? Array.from(files) : []; if (list.length) onAdd(list, name, before); };
  const pick = (name: string, before: boolean) => { target.current = { name, before }; input.current?.click(); };
  // rt671: a job on the right opens the row it is about, and brings it into view
  const open = (key: string) => { setSel(key); setTimeout(() => document.getElementById(`kho-${key}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60); };
  const cap = { fontSize: 12, fontWeight: 700, color: 'var(--c94a3b8)', letterSpacing: '.04em', textTransform: 'uppercase' } as const;
  const h2 = { margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--ce2e8f0)' } as const;
  const sub = { fontSize: 13, lineHeight: 1.45, color: 'var(--c94a3b8)' } as const;
  const ghost = { fontFamily: 'inherit', minHeight: 40, padding: '0 12px', borderRadius: 10, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--ce2e8f0)', fontSize: 13, fontWeight: 600, cursor: 'pointer' } as const;
  const box = (edge?: string) => ({ flex: '1 1 240px', minWidth: 0, border: `1px solid ${edge ?? 'var(--c334155)'}`, borderRadius: 14, padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 6 } as const);
  const big = { fontSize: 20, fontWeight: 700, color: 'var(--ce2e8f0)' } as const;
  const sl = shotList(view);
  const shopLink = typeof window !== 'undefined' ? `${window.location.origin}/salon/media` : '/salon/media';
  const copy = (text: string, done: (v: boolean) => void) => { void navigator.clipboard?.writeText(text).then(() => { done(true); setTimeout(() => done(false), 2500); }).catch(() => undefined); };
  const faceBox = view.folders.find((f) => (f.held ?? []).some((h) => h.face));
  const heldBox = [...view.folders].sort((a, b) => (b.heldCount ?? 0) - (a.heldCount ?? 0))[0];
  const COLS = 'minmax(150px, 1.3fr) minmax(110px, .9fr) minmax(100px, .9fr) minmax(170px, 1.6fr) 104px';

  // rt671 — THE JOBS OF THE DAY, top to bottom. A line is there only while there is something to do.
  const jobs: { key: string; n: string; what: string; why: string; go?: string; act?: () => void; warn?: boolean }[] = [];
  if (loose.count > 0) jobs.push({ key: 'loose', n: String(loose.count), what: L('File chưa biết loại nào', 'Files in no box'), why: L('Tiệm gửi chung, máy chưa xếp được. Xếp vào đúng loại.', 'Sent in one go and not placed by the machine. Put each in its box.'), go: L('Xếp', 'Sort'), act: () => open(ANY), warn: true });
  if (view.others.faces > 0) jobs.push({ key: 'faces', n: String(view.others.faces), what: L('File chờ khách đồng ý', 'Waiting for the customer\'s OK'), why: L('Thấy mặt khách. Hỏi tiệm, khách đồng ý thì cho dùng.', 'A customer\'s face shows. Ask the shop; allow it once the customer agrees.'), go: faceBox ? L('Xem', 'See') : undefined, act: faceBox ? () => open(faceBox.key) : undefined, warn: true });
  for (const r of view.renew ?? []) jobs.push({ key: `renew-${r.day}`, n: dmy(r.day), what: L('Bài nháp có file mới đúng loại', 'A draft has new fitting files'), why: `${r.topic} · ${r.folderName}`, go: renewing === r.day ? L('Đang làm…', 'Working…') : L('Làm lại', 'Remake'), act: () => void renewDay(r.day) });
  if (view.others.rejected > 0) jobs.push({ key: 'rejected', n: String(view.others.rejected), what: L('File bị loại', 'Rejected files'), why: L('Mờ, trùng, có tên tiệm khác. Xem lý do; file nào vẫn đẹp thì bấm "Vẫn dùng file này".', 'Blurry, duplicate, another shop\'s name. See why; press "Use it anyway" on the good ones.'), go: heldBox && (heldBox.heldCount ?? 0) > 0 ? L('Xem', 'See') : undefined, act: heldBox && (heldBox.heldCount ?? 0) > 0 ? () => open(heldBox.key) : undefined });
  if (view.others.reading > 0) jobs.push({ key: 'reading', n: String(view.others.reading), what: L('File máy đang xếp', 'Files being sorted'), why: L('Không cần làm gì, vài phút nữa sẽ vào đúng loại.', 'Nothing to do; they are placed in a few minutes.') });

  const thumbs = (items: Item[], from: string | null, name: string) => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: 8 }}>
      {items.map((i) => (
        <div key={i.id} style={{ border: '1px solid var(--c334155)', borderRadius: 10, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
          {i.thumb
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={i.thumb} alt={i.subject || name} loading="lazy" style={{ width: '100%', aspectRatio: '4 / 5', objectFit: 'cover', display: 'block' }} />
            : <span style={{ aspectRatio: '4 / 5', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, color: 'var(--c94a3b8)' }}>video</span>}
          <span style={{ padding: '6px 8px 8px', display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ce2e8f0)', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{i.subject || (i.isVideo ? 'Video' : L('Ảnh', 'Photo'))}</span>
            <span style={{ fontSize: 12, fontWeight: 600, color: i.heldFor ? 'var(--ink-good)' : i.before ? 'var(--ink-warn)' : 'var(--c94a3b8)' }}>{i.heldFor ? L(`Dành cho bài ${dm(i.heldFor)}`, `For the ${dm(i.heldFor)} post`) : i.before ? L('Ảnh TRƯỚC khi làm · chỉ dùng cho bài Trước/Sau', 'BEFORE picture · before/after posts only') : i.fresh ? L('Mới gửi · được dùng trước', 'Newly sent · used first') : L('Sẵn sàng', 'Ready')}</span>
            {!i.heldFor && (
              <select value="" disabled={busy} aria-label={L('Chuyển sang loại khác', 'Move to another box')} onChange={(e: ChangeEvent<HTMLSelectElement>) => void move(i.id, e.target.value)}
                style={{ fontFamily: 'inherit', fontSize: 12, minHeight: 32, marginTop: 2, borderRadius: 8, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--c94a3b8)' }}>
                <option value="">{from ? L('Xếp sai? Chuyển sang…', 'Wrong place? Move to…') : L('Xếp vào loại…', 'Put in…')}</option>
                {view.folders.filter((f) => f.key !== from).map((f) => <option key={f.key} value={f.key}>{f.name}</option>)}
                {!i.isVideo && from && <option value={i.before ? '__after' : '__before'}>{i.before ? L('Bỏ dấu "ảnh trước khi làm"', 'Not a "before" picture') : L('Đánh dấu: ảnh TRƯỚC khi làm', 'Mark: taken BEFORE the service')}</option>}
              </select>
            )}
          </span>
        </div>
      ))}
    </div>
  );

  // what a row holds, shown right under it when its name is pressed
  const inside = (f: Folder) => (
    <div style={{ padding: '12px 16px 16px', display: 'flex', flexDirection: 'column', gap: 12, borderBottom: '1px solid var(--c334155)' }}>
      <div style={{ fontSize: 14, lineHeight: 1.5, color: 'var(--c94a3b8)' }}>{f.guide}</div>
      {needs(f.key).map((d) => (
        <div key={d.day} style={{ fontSize: 13, lineHeight: 1.5, color: d.state === 'missing' ? 'var(--ink-bad)' : 'var(--ink-warn)' }}>{d.video ? 'Reel · ' : ''}{dm(d.day)} · {d.topic}: {d.note}.</div>
      ))}
      {f.items.length > 0 && (
        <>
          <span style={sub}>{L(`Đang xem ${f.items.length} trên ${f.have} ảnh, video sẵn sàng`, `Showing ${f.items.length} of ${f.have} ready`)}</span>
          {thumbs(f.items, f.key, f.name)}
        </>
      )}
      {/* rt630: what was sent into this folder and cannot be used yet — each with its reason, and the one thing that frees it */}
      {(f.heldCount ?? 0) > 0 && (
        <div style={{ display: 'grid', gap: 8 }}>
          <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink-warn)' }}>{L(`Chưa dùng được: ${f.heldCount} ảnh, video`, `${f.heldCount} not usable yet`)}</span>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: 8 }}>
            {(f.held ?? []).map((i) => (
              <div key={i.id} style={{ border: '1px dashed var(--c334155)', borderRadius: 10, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                {i.thumb
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={i.thumb} alt={i.subject || f.name} loading="lazy" style={{ width: '100%', aspectRatio: '4 / 5', objectFit: 'cover', display: 'block', opacity: .7 }} />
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
                  {!i.face && !/^Trùng|^Video/.test(i.reason) && (
                    <button type="button" disabled={busy} onClick={() => void keep(i.id)}
                      style={{ fontFamily: 'inherit', minHeight: 36, padding: '0 10px', borderRadius: 8, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--ce2e8f0)', fontSize: 12, fontWeight: 600, cursor: busy ? 'default' : 'pointer' }}>
                      {L('Vẫn dùng file này', 'Use it anyway')}
                    </button>
                  )}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
      {f.items.length === 0 && (f.heldCount ?? 0) === 0 && <span style={sub}>{L('Chưa có file nào trong loại này.', 'Nothing in this box yet.')}</span>}
    </div>
  );

  // rt671 — ONE ROW PER BOX: what it is, what it holds, which plan days it feeds, whether the plan is short, and the
  // way in. The row is also the place to drop files.
  const row = (o: { id: string; name: string; put: string; have: string; fresh?: string; days?: number[]; pill: string; pillColor: string; need?: string; short?: boolean; canOpen: boolean; before?: boolean }) => (
    <div key={o.id} id={`kho-${o.id}`} role="row"
      onDragOver={(e: DragEvent) => { e.preventDefault(); setDropOn(o.id); }} onDragLeave={() => setDropOn((x) => (x === o.id ? null : x))}
      onDrop={(e: DragEvent) => { e.preventDefault(); setDropOn(null); send(e.dataTransfer.files, o.id === ANY ? '' : o.name, !!o.before); }}
      style={{ display: 'grid', gridTemplateColumns: COLS, gap: '0 12px', alignItems: 'center', padding: '10px 16px', borderBottom: '1px solid var(--c334155)', borderLeft: `3px solid ${o.short ? 'var(--ink-bad)' : 'transparent'}`, outline: dropOn === o.id ? '2px dashed var(--ink-link)' : 'none', outlineOffset: -2 }}>
      <div role="cell" style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
        {o.canOpen
          ? <button type="button" onClick={() => setSel(sel === o.id ? null : o.id)} aria-expanded={sel === o.id} style={{ all: 'unset', cursor: 'pointer', fontSize: 15, fontWeight: 700, color: 'var(--ink-link)' }}>{o.name} {sel === o.id ? '▴' : '▾'}</button>
          : <strong style={{ fontSize: 15, color: 'var(--ce2e8f0)' }}>{o.name}</strong>}
        <span style={{ fontSize: 12, lineHeight: 1.4, color: 'var(--c94a3b8)' }}>{o.put}</span>
      </div>
      <div role="cell" style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--ce2e8f0)' }}>{o.have}</span>
        {o.fresh && <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-good)' }}>{o.fresh}</span>}
      </div>
      <div role="cell" style={{ minWidth: 0, fontSize: 13, color: 'var(--c94a3b8)' }}>{(o.days?.length ?? 0) > 0 ? o.days!.join(' · ') : ''}</div>
      <div role="cell" style={{ minWidth: 0, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 8px' }}>
        <span style={{ flex: 'none', fontSize: 12, fontWeight: 700, color: o.pillColor, border: `1px solid ${o.pillColor}`, borderRadius: 999, padding: '2px 9px' }}>{o.pill}</span>
        {o.need && <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink-bad)' }}>{o.need}</span>}
      </div>
      <div role="cell">
        <button type="button" disabled={busy} onClick={() => pick(o.id === ANY ? '' : o.name, !!o.before)} style={{ ...ghost, width: '100%', padding: 0, opacity: busy ? 0.6 : 1, cursor: busy ? 'default' : 'pointer' }}>
          {busy ? L('Đang tải…', 'Uploading…') : L('+ Thêm file', '+ Add files')}
        </button>
      </div>
    </div>
  );

  return (
    <>
      <input ref={input} type="file" multiple accept="image/*,video/*" data-heic="self" hidden onChange={(e: ChangeEvent<HTMLInputElement>) => { send(e.target.files, target.current.name, target.current.before); e.target.value = ''; }} />

      {/* rt671 — THREE ANSWERS FIRST: what the shop sent, how this round stands, and the nearest deadline. */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, minWidth: 0 }}>
        <div style={box()}>
          <span style={cap}>{L('Tiệm đã gửi', 'The shop sent')}</span>
          {rec?.last
            ? <span style={big}>{dmy(rec.last.day)} · {L(`${rec.last.photos} ảnh, ${rec.last.clips} clip`, `${rec.last.photos} photos, ${rec.last.clips} clips`)}</span>
            : <span style={{ ...big, color: 'var(--ink-bad)' }}>{L(`Chưa gửi gì trong ${rec?.windowDays ?? 14} ngày`, `Nothing in ${rec?.windowDays ?? 14} days`)}</span>}
          {rec?.last && (
            <span style={{ fontSize: 13, lineHeight: 1.45, color: 'var(--ce2e8f0)' }}>
              {L(`${rec.windowDays} ngày qua: ${rec.total.photos} ảnh, ${rec.total.clips} clip.`, `Last ${rec.windowDays} days: ${rec.total.photos} photos, ${rec.total.clips} clips.`)}{' '}
              <span style={{ color: 'var(--ink-good)', fontWeight: 600 }}>{L(`Dùng được ${rec.total.usable}`, `${rec.total.usable} usable`)}</span>
              {rec.total.held > 0 && <span style={{ color: 'var(--ink-bad)', fontWeight: 600 }}>{L(` · bị giữ ${rec.total.held}`, ` · ${rec.total.held} held`)}</span>}
              {rec.total.reading > 0 && <span style={{ color: 'var(--c94a3b8)' }}>{L(` · đang xếp ${rec.total.reading}`, ` · ${rec.total.reading} being sorted`)}</span>}
            </span>
          )}
          {(rec?.viaQr ?? 0) > 0 && <span style={{ fontSize: 12, lineHeight: 1.45, color: 'var(--ink-link)', fontWeight: 600 }}>{L(`Trong đó ${rec!.viaQr} ảnh thợ gửi qua mã QR ở quầy.`, `${rec!.viaQr} of them sent by staff through the counter QR.`)}</span>}
          {(rec?.days.length ?? 0) > 1 && <span style={{ fontSize: 12, lineHeight: 1.45, color: 'var(--c94a3b8)' }}>{rec!.days.map((d) => `${dmy(d.day)}: ${d.photos + d.clips}`).join(' · ')} {L('file', 'files')}</span>}
        </div>
        <div style={{ ...box(), flex: '1.4 1 280px' }}>
          <span style={cap}>{L(`Đợt này · ${view.coverDays} ngày tới`, `This round · next ${view.coverDays} days`)}</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '2px 14px' }}>
            <span style={big}>{L(`${s.total} bài`, `${s.total} posts`)}</span>
            <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--ink-good)' }}>{L(`${s.covered} đã đủ ảnh, clip`, `${s.covered} have their pictures`)}</span>
            {s.short > 0 && <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--ink-bad)' }}>{L(`${s.short} còn thiếu`, `${s.short} short`)}</span>}
          </div>
          <div role="img" aria-label={L(`${s.covered} trên ${s.total} bài đã đủ`, `${s.covered} of ${s.total} posts covered`)} style={{ height: 10, borderRadius: 999, background: s.short > 0 ? 'var(--ink-bad)' : 'var(--c334155)', overflow: 'hidden' }}>
            <div style={{ width: `${s.total > 0 ? Math.round((s.covered / s.total) * 100) : 0}%`, height: '100%', background: 'var(--ink-good)' }} />
          </div>
          {(s.clipShort ?? 0) > 0 && <span style={{ fontSize: 12, lineHeight: 1.45, color: 'var(--ink-warn)' }}>{L(`${s.clipShort} bài Reel chưa có clip, máy sẽ dựng từ ảnh. Có clip 10–30 giây thì bài hay hơn.`, `${s.clipShort} Reels have no clip and will be made from photos. A 10–30 second clip makes a better post.`)}</span>}
        </div>
        <div style={box(s.short > 0 ? 'var(--ink-bad)' : undefined)}>
          <span style={{ ...cap, color: s.short > 0 ? 'var(--ink-bad)' : 'var(--c94a3b8)' }}>{L('Hạn gần nhất', 'Nearest deadline')}</span>
          {s.short > 0 && s.firstDue
            ? <span style={{ ...big, color: 'var(--ink-bad)' }}>{dmy(s.firstDue)} · {left(s.daysLeft)}</span>
            : <span style={{ ...big, color: 'var(--ink-good)' }}>{L('Không thiếu gì', 'Nothing missing')}</span>}
          <span style={{ fontSize: 13, lineHeight: 1.45, color: 'var(--ce2e8f0)' }}>{asks[0] ? L(`${asks[0].folderName}: ${amount(asks[0])} cho bài ${dmy(asks[0].day)}`, `${asks[0].folderName}: ${amount(asks[0])} for the ${dmy(asks[0].day)} post`) : L('Mọi bài sắp tới đều có ảnh đúng loại.', 'Every coming post has the right picture.')}</span>
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'flex-start', minWidth: 0 }}>
        <section aria-label={L('Kho theo loại', 'Stock by box')} style={{ flex: '999 1 560px', minWidth: 0, border: '1px solid var(--c334155)', borderRadius: 14, overflow: 'hidden' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '2px 10px', padding: '14px 16px 10px' }}>
            <h2 style={h2}>{L('Kho theo loại', 'Stock by box')}</h2>
            <span style={sub}>{L(`Kéo file thả vào dòng nào thì file vào loại đó. Bấm tên loại để xem file bên trong. Ngành: ${view.trade}.`, `Drop files on a row to put them in that box. Press a name to see what is in it. Trade: ${view.trade}.`)}</span>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <div role="table" style={{ minWidth: 700 }}>
              <div role="row" style={{ display: 'grid', gridTemplateColumns: COLS, gap: '0 12px', padding: '8px 16px', borderTop: '1px solid var(--c334155)', borderBottom: '1px solid var(--c334155)', borderLeft: '3px solid transparent' }}>
                {[L('Loại', 'Box'), L('Đang có', 'Holds'), L('Plan dùng ngày', 'Plan days'), L('Tình trạng', 'Status'), ''].map((t, i) => <span key={i} role="columnheader" style={cap}>{t}</span>)}
              </div>
              {view.folders.map((f) => (
                <div key={f.key} role="rowgroup">
                  {row({
                    id: f.key, name: f.name, put: f.put, have: L(`${f.photos ?? f.have} ảnh · ${f.clips ?? 0} clip`, `${f.photos ?? f.have} photos · ${f.clips ?? 0} clips`),
                    fresh: (f.fresh ?? 0) > 0 ? L(`${f.fresh} file mới gửi`, `${f.fresh} newly sent`) : (f.heldCount ?? 0) > 0 ? L(`${f.heldCount} chưa dùng được`, `${f.heldCount} not usable`) : undefined,
                    days: f.planDays, pill: chip(f), pillColor: tone(f.state), need: needLine(f.key), short: f.state === 'short', canOpen: true, before: f.key === 'main' && beforeNext,
                  })}
                  {cur?.key === f.key && inside(f)}
                </div>
              ))}
              <div role="rowgroup">
                {row({
                  id: ANY, name: L('Chưa biết loại nào', 'Not sure which'), put: L('Thả vào đây, máy tự nhìn và xếp', 'Drop here; the machine looks and sorts'),
                  have: L(`${loose.count} file chờ xếp`, `${loose.count} to place`), pill: loose.count > 0 ? L('Cần xếp', 'To place') : L('Máy tự xếp', 'Auto-sorted'), pillColor: loose.count > 0 ? 'var(--ink-warn)' : 'var(--ink-link)', canOpen: loose.count > 0,
                })}
                {sel === ANY && loose.count > 0 && (
                  <div style={{ padding: '12px 16px 16px', display: 'flex', flexDirection: 'column', gap: 10, borderBottom: '1px solid var(--c334155)' }}>
                    <span style={sub}>{L(`Đang xem ${loose.items.length} trên ${loose.count} file. Chọn loại dưới mỗi file.`, `Showing ${loose.items.length} of ${loose.count}. Choose a box under each file.`)}</span>
                    {thumbs(loose.items, null, L('Chưa biết loại nào', 'Not sure which'))}
                  </div>
                )}
              </div>
            </div>
          </div>
          <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: '10px 16px 14px', fontSize: 13, lineHeight: 1.45, color: 'var(--c94a3b8)', cursor: 'pointer' }}>
            <input type="checkbox" checked={beforeNext} onChange={(e: ChangeEvent<HTMLInputElement>) => setBeforeNext(e.target.checked)} style={{ marginTop: 2 }} />
            <span>{L('Ảnh sắp thêm vào Thành phẩm là ảnh TRƯỚC khi làm (chỉ dùng ghép bài Trước/Sau)', 'The next photos added to the first box were taken BEFORE the service (before/after posts only)')}</span>
          </label>
        </section>

        <div style={{ flex: '1 1 320px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <Card>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <h2 style={h2}>{L('Việc cần làm hôm nay', 'To do today')}</h2>
              {jobs.length === 0
                ? <span style={{ fontSize: 14, color: 'var(--ink-good)', paddingTop: 4 }}>{L('Kho không còn việc gì chờ nhân viên.', 'Nothing is waiting for the team here.')}</span>
                : <span style={sub}>{L('Làm từ trên xuống. Hết việc thì dòng tự biến mất.', 'Work from the top. A line goes away when it is done.')}</span>}
              {jobs.map((j) => (
                <div key={j.key} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '10px 0', borderTop: '1px solid var(--c334155)' }}>
                  <span style={{ flex: 'none', minWidth: 40, textAlign: 'center', fontSize: 15, fontWeight: 700, color: j.warn ? 'var(--ink-warn)' : 'var(--ce2e8f0)', border: `1px solid ${j.warn ? 'var(--ink-warn)' : 'var(--c334155)'}`, borderRadius: 10, padding: '6px 6px' }}>{j.n}</span>
                  <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--ce2e8f0)' }}>{j.what}</span>
                    <span style={{ fontSize: 12, lineHeight: 1.4, color: 'var(--c94a3b8)' }}>{j.why}</span>
                  </span>
                  {j.go && j.act && <button type="button" disabled={!!renewing} onClick={j.act} style={{ ...ghost, flex: 'none', opacity: renewing ? 0.6 : 1 }}>{j.go}</button>}
                </div>
              ))}
              {renewNote && <span role="status" style={sub}>{renewNote}</span>}
              {/* rt739: what happens by itself — so nobody goes post by post after a shop has sent its files */}
              <span style={{ ...sub, paddingTop: 10, borderTop: '1px solid var(--c334155)' }}>{L('File vào kho là máy tự chọn và thiết kế cho các ngày còn trống trong 14 ngày tới, thường sau 20–40 phút. Nhân viên chỉ cần xem và duyệt.', 'When files arrive, the empty days of the next 14 are designed by themselves, usually within 20–40 minutes. You only check and approve.')}</span>
              {!!view.autoFilled?.length && <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink-good)' }}>{L(`Máy vừa tự làm bài cho ngày ${view.autoFilled.map(dmy).join(', ')}`, `Just made by itself, posts for: ${view.autoFilled.map(dmy).join(', ')}`)}</span>}
            </div>
          </Card>
          {view.free && (
            <Card>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <h2 style={h2}>{L('Khi tiệm không gửi ảnh', 'When the shop sends nothing')}</h2>
                <label style={{ display: 'flex', gap: 10, alignItems: 'center', minHeight: 44, fontSize: 14, fontWeight: 600, color: 'var(--ce2e8f0)', cursor: freeBusy ? 'default' : 'pointer' }}>
                  <input type="checkbox" checked={view.free.on} disabled={freeBusy} onChange={(e: ChangeEvent<HTMLInputElement>) => void setFree(e.target.checked)} style={{ width: 18, height: 18, flex: 'none' }} />
                  {L('Lấy ảnh, video thật từ nguồn miễn phí', 'Use real photos and clips from free libraries')}
                </label>
                {view.free.on && !view.free.ready && <span style={{ fontSize: 13, lineHeight: 1.45, fontWeight: 600, color: 'var(--ink-bad)' }}>{L('Chưa chạy được: máy chủ chưa có khoá Pexels hoặc Pixabay. Báo quản lý Lumio.', 'Not running yet: the server has no Pexels or Pixabay key. Tell the Lumio manager.')}</span>}
                {view.free.days.length > 0 && <span style={{ fontSize: 13, lineHeight: 1.45, fontWeight: 600, color: 'var(--ce2e8f0)' }}>{L(`Đang dùng cho bài ngày ${view.free.days.map(dmy).join(', ')}`, `Used for the posts of ${view.free.days.map(dmy).join(', ')}`)}</span>}
                <span style={sub}>{L('Ảnh theo đúng chủ đề trong Plan. Tiệm gửi ảnh đúng loại trước khi duyệt thì bài tự đổi sang ảnh của tiệm.', 'Pictures follow the plan\'s subject. When the shop sends a fitting photo before approval, the post changes to it by itself.')}</span>
                {freeErr && <span role="alert" style={{ fontSize: 13, color: 'var(--ink-bad)' }}>{freeErr}</span>}
              </div>
            </Card>
          )}
          <Card>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <h2 style={h2}>{L('Nhắc tiệm gửi', 'Ask the shop')}</h2>
              {asks.length === 0
                ? <span style={{ fontSize: 14, color: 'var(--ink-good)' }}>{L('Chưa cần nhắc: mọi bài sắp tới đều có ảnh đúng loại.', 'Nothing to ask for: every coming post has the right picture.')}</span>
                : asks.map((d) => (
                  <div key={d.day} style={{ display: 'flex', gap: 10, alignItems: 'baseline', fontSize: 14 }}>
                    <span style={{ flex: 'none', minWidth: 46, fontWeight: 700, color: 'var(--ink-bad)' }}>{dmy(d.due)}</span>
                    <span style={{ flex: 1, minWidth: 0, color: 'var(--ce2e8f0)' }} title={d.topic}>{d.folderName}: {amount(d)} <span style={{ color: 'var(--c94a3b8)' }}>({L(`bài ${dmy(d.day)}`, `post of ${dmy(d.day)}`)})</span></span>
                  </div>
                ))}
              {sl.lines.length > 0 && (
                <button type="button" onClick={() => copy(sl.text, setCopied)} style={{ ...btn('primary'), fontFamily: 'inherit', minHeight: 44, fontWeight: 700 }}>
                  {copied ? L('Đã sao chép', 'Copied') : L('Sao chép tin nhắn gửi tiệm', 'Copy the message for the shop')}
                </button>
              )}
              <button type="button" onClick={() => copy(shopLink, setLinked)} style={ghost}>
                {linked ? L('Đã sao chép link', 'Link copied') : L('Sao chép link trang gửi ảnh của tiệm', 'Copy the link to the shop\'s sending page')}
              </button>
              {drop?.url && drop.enabled && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingTop: 10, borderTop: '1px solid var(--c334155)' }}>
                  <strong style={{ fontSize: 14, color: 'var(--ce2e8f0)' }}>{L('Tờ mã QR dán quầy', 'The QR sheet for the counter')}</strong>
                  <span style={sub}>{L('Gửi link này cho chủ tiệm. Chủ tiệm mở ra, bấm In, dán ở quầy. Thợ làm xong thì quét mã và gửi ảnh, không cần đăng nhập.', 'Send this link to the owner. They open it, press Print and put it at the desk. Staff scan it and send a photo; no login.')}</span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    <button type="button" onClick={() => copy(`${drop.url}/in`, setSheetCopied)} style={{ ...ghost, flex: '1 1 150px' }}>{sheetCopied ? L('Đã sao chép link', 'Link copied') : L('Sao chép link tờ in', 'Copy the sheet\'s link')}</button>
                    <a href={`${drop.url}/in`} target="_blank" rel="noreferrer" style={{ ...ghost, flex: '1 1 110px', display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}>{L('Mở tờ in', 'Open the sheet')}</a>
                  </div>
                </div>
              )}
            </div>
          </Card>
          <details style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--c94a3b8)' }}>
            <summary style={{ cursor: 'pointer', fontWeight: 600, minHeight: 32 }}>{L('Máy dùng file cũ và mới thế nào', 'How old and new files are used')}</summary>
            {view.rules && <p style={{ margin: '6px 0' }}>{L(`File đã lên bài (${view.others.used} file) không được lấy lại trong ${view.rules.reuseAfterDays} ngày. File gửi trong ${view.rules.freshDays} ngày gần nhất được dùng trước. Hết file chưa dùng thì máy mới dùng lại file cũ, tối đa một bài mỗi ${view.rules.reuseGapDays} ngày, và ghi rõ "DÙNG LẠI" trong ghi chú của bài.`, `A posted file (${view.others.used} so far) is not picked again for ${view.rules.reuseAfterDays} days. Files sent in the last ${view.rules.freshDays} days go first. Only when nothing unused is left is an old file used again, at most one post every ${view.rules.reuseGapDays} days, marked in the post's note.`)}</p>}
            <p style={{ margin: '6px 0' }}>{L('Không cần tạo thư mục ở đâu cả. Máy tự lưu một bản vào Google Drive của Lumio. Lựa chọn của người luôn thắng máy.', 'No folders to make anywhere. A copy is filed in Lumio\'s Google Drive by itself. A person\'s choice always stands.')}</p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <a href="/salon/office/studio" style={{ ...ghost, flex: '1 1 120px', display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}>{L('Thiết kế ảnh', 'Design a picture')}</a>
              <a href="/salon/office/video" style={{ ...ghost, flex: '1 1 120px', display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}>{L('Dựng video AI', 'Make an AI video')}</a>
            </div>
          </details>
        </div>
      </div>
    </>
  );
}
