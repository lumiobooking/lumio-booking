'use client';
/**
 * rt597 — THE LIBRARY AS FOLDERS, AGAINST THE PLAN.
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
  received?: { windowDays: number; last: RecDay | null; days: RecDay[]; total: Omit<RecDay, 'day'> };
  /** rt648: drafts made without a picture from their own folder, for which a fitting file has since arrived */
  renew?: { day: string; topic: string; folderName: string }[];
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

  const [beforeNext, setBeforeNext] = useState(false);
  const [dropOn, setDropOn] = useState<string | null>(null);
  const [linked, setLinked] = useState(false);
  const target = useRef<{ name: string; before: boolean }>({ name: '', before: false });

  if (!view) return null;
  const cur = view.folders.find((f) => f.key === sel) ?? null;
  const s = view.summary;
  const left = (n: number | null) => (n === null ? '' : n >= 0 ? L(`còn ${n} ngày`, `${n} days left`) : L(`đã quá hạn ${-n} ngày`, `${-n} days overdue`));
  const tone = (st: Folder['state']) => (st === 'short' ? 'var(--ink-bad)' : st === 'tight' ? 'var(--ink-warn)' : st === 'ok' ? 'var(--ink-good)' : 'var(--c94a3b8)');
  // rt629: a folder holding only clips while the plan's day is a photo post said just "Thiếu 1" beside "4 clip" — it now says what is missing
  const chip = (f: Folder) => (f.state === 'short' ? ((f.photos ?? f.have) === 0 && (f.clips ?? 0) > 0 ? L(`Thiếu ${f.short} ảnh`, `${f.short} photos short`) : L(`Thiếu ${f.short}`, `${f.short} short`)) : f.state === 'tight' ? L('Vừa đủ', 'Just enough') : f.state === 'ok' ? L('Đủ', 'Enough') : L('Plan chưa cần', 'Not needed yet'));
  const needs = (key: string) => view.days.filter((d) => d.folder === key && (d.state === 'alt' || d.state === 'missing' || d.stills));
  const flagged = cur ? needs(cur.key) : [];
  const dmy = (k: string) => `${Number(k.slice(8, 10))}/${Number(k.slice(5, 7))}`;
  // the one line in red on a tile: the nearest thing the plan still wants from this folder
  const needLine = (key: string) => { const d = needs(key).sort((a, b) => a.due.localeCompare(b.due))[0]; return d ? L(`Cần ${d.video ? '1–3 clip' : '3–4 ảnh'} trước ${dmy(d.due)}`, `Needs ${d.video ? '1–3 clips' : '3–4 photos'} by ${dmy(d.due)}`) : ''; };
  const send = (files: FileList | null, name: string, before: boolean) => { const list = files ? Array.from(files) : []; if (list.length) onAdd(list, name, before); };
  const pick = (name: string, before: boolean) => { target.current = { name, before }; input.current?.click(); };
  const cap = { fontSize: 12, fontWeight: 700, color: 'var(--c94a3b8)', letterSpacing: '.03em' } as const;
  const h2 = { margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--ce2e8f0)' } as const;
  const ghost = { fontFamily: 'inherit', minHeight: 44, padding: '0 12px', borderRadius: 10, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--ce2e8f0)', fontSize: 13, fontWeight: 600, cursor: 'pointer' } as const;
  const stat = (n: number, label: string, color?: string) => (
    <div style={{ flex: '1 1 150px', minWidth: 0, border: `1px solid ${color ?? 'var(--c334155)'}`, borderRadius: 12, padding: '10px 14px' }}>
      <div style={{ fontSize: 22, fontWeight: 700, color: color ?? 'var(--ce2e8f0)' }}>{n}</div>
      <div style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{label}</div>
    </div>
  );
  const sl = shotList(view);
  const shopLink = typeof window !== 'undefined' ? `${window.location.origin}/salon/media` : '/salon/media';
  const copy = (text: string, done: (v: boolean) => void) => { void navigator.clipboard?.writeText(text).then(() => { done(true); setTimeout(() => done(false), 2500); }).catch(() => undefined); };
  // a tile: the folder, and the place to drop files into it
  const tile = (o: { id: string; name: string; put: string; chipText: string; chipColor: string; edge: string; days?: number[]; have?: string; need?: string; f?: Folder }) => {
    const isMain = o.f?.key === 'main';
    const before = isMain && beforeNext;
    return (
      <div key={o.id}
        onDragOver={(e: DragEvent) => { e.preventDefault(); setDropOn(o.id); }} onDragLeave={() => setDropOn((x) => (x === o.id ? null : x))}
        onDrop={(e: DragEvent) => { e.preventDefault(); setDropOn(null); send(e.dataTransfer.files, o.name, before); }}
        style={{ border: `2px ${dropOn === o.id ? 'dashed var(--ink-link)' : `solid ${o.edge}`}`, borderRadius: 14, padding: 12, display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <strong style={{ fontSize: 16, color: 'var(--ce2e8f0)', minWidth: 0 }}>{o.name}</strong>
          <span style={{ flex: 'none', fontSize: 12, fontWeight: 700, color: o.chipColor, border: `1px solid ${o.chipColor}`, borderRadius: 999, padding: '2px 9px' }}>{o.chipText}</span>
        </div>
        <span style={{ fontSize: 13, lineHeight: 1.4, color: 'var(--c94a3b8)' }}>{o.put}</span>
        {(o.days?.length ?? 0) > 0 && <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-link)' }}>{L(`Plan ngày ${o.days!.join(' · ')}`, `Plan days ${o.days!.join(' · ')}`)}</span>}
        {o.have && <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--ce2e8f0)' }}>{o.have}</span>}
        {(o.f?.fresh ?? 0) > 0 && <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-good)' }}>{L(`${o.f!.fresh} file mới gửi, được dùng trước`, `${o.f!.fresh} newly sent, used first`)}</span>}
        {o.need && <span style={{ fontSize: 13, lineHeight: 1.4, color: 'var(--ink-bad)' }}>{o.need}</span>}
        {isMain && (
          <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 12, lineHeight: 1.4, color: 'var(--c94a3b8)', cursor: 'pointer', minHeight: 32 }}>
            <input type="checkbox" checked={beforeNext} onChange={(e: ChangeEvent<HTMLInputElement>) => setBeforeNext(e.target.checked)} style={{ marginTop: 2 }} />
            <span>{L('Ảnh sắp bỏ vào là ảnh TRƯỚC khi làm (chỉ dùng ghép bài Trước/Sau)', 'The next photos were taken BEFORE the service (before/after posts only)')}</span>
          </label>
        )}
        <button type="button" disabled={busy} onClick={() => pick(o.name, before)}
          style={{ ...ghost, marginTop: 'auto', borderStyle: 'dashed', opacity: busy ? 0.6 : 1, cursor: busy ? 'default' : 'pointer' }}>
          {busy ? L('Đang tải lên…', 'Uploading…') : L('Thả file vào đây hoặc bấm chọn', 'Drop files here or choose')}
        </button>
        {o.f && (o.f.have > 0 || (o.f.heldCount ?? 0) > 0) && (
          <button type="button" onClick={() => setSel(sel === o.f!.key ? null : o.f!.key)} aria-expanded={sel === o.f.key}
            style={{ all: 'unset', cursor: 'pointer', fontSize: 13, fontWeight: 600, color: 'var(--ink-link)', minHeight: 32, display: 'flex', alignItems: 'center' }}>
            {sel === o.f.key ? L('Ẩn file trong ô này', 'Hide what is in it') : L(`Xem file trong ô này${(o.f.heldCount ?? 0) > 0 ? ` (${o.f.heldCount} chưa dùng được)` : ''}`, `See what is in it${(o.f.heldCount ?? 0) > 0 ? ` (${o.f.heldCount} not usable)` : ''}`)}
          </button>
        )}
      </div>
    );
  };

  return (
    <>
      <input ref={input} type="file" multiple accept="image/*,video/*" hidden onChange={(e: ChangeEvent<HTMLInputElement>) => { send(e.target.files, target.current.name, target.current.before); e.target.value = ''; }} />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
        {stat(s.total, L(`bài trong ${view.coverDays} ngày tới`, `posts in the next ${view.coverDays} days`))}
        {stat(s.covered, L('bài đã đủ ảnh, clip', 'posts have their pictures'), 'var(--ink-good)')}
        {stat(s.short, s.short > 0 && s.firstDue ? L(`bài còn thiếu · hạn gần nhất ${dm(s.firstDue)} (${left(s.daysLeft)})`, `posts short · nearest deadline ${dm(s.firstDue)} (${left(s.daysLeft)})`) : L('bài còn thiếu', 'posts short'), s.short > 0 ? 'var(--ink-bad)' : undefined)}
      </div>
      {(s.clipShort ?? 0) > 0 && <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink-warn)' }}>{L(`${s.clipShort} bài Reel chưa có clip: máy sẽ dựng reel từ ảnh. Tiệm gửi clip 10–30 giây thì bài hay hơn.`, `${s.clipShort} Reels have no clip yet and will be made from photos. A 10–30 second clip makes a better post.`)}</span>}

      {view.received && (
        <Card>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <h2 style={h2}>{L('Tiệm đã gửi gì', 'What the shop has sent')}</h2>
            {view.received.last ? (
              <>
                <span style={{ fontSize: 15, color: 'var(--ce2e8f0)' }}>
                  <strong>{L(`Lần gửi gần nhất: ${dmy(view.received.last.day)}`, `Last sent: ${dmy(view.received.last.day)}`)}</strong>
                  {' · '}{L(`${view.received.last.photos} ảnh, ${view.received.last.clips} clip`, `${view.received.last.photos} photos, ${view.received.last.clips} clips`)}
                </span>
                <span style={{ fontSize: 14, color: 'var(--ce2e8f0)' }}>
                  {L(`${view.received.windowDays} ngày qua: ${view.received.total.photos} ảnh, ${view.received.total.clips} clip.`, `Last ${view.received.windowDays} days: ${view.received.total.photos} photos, ${view.received.total.clips} clips.`)}{' '}
                  <span style={{ color: 'var(--ink-good)', fontWeight: 600 }}>{L(`Dùng được ${view.received.total.usable}`, `${view.received.total.usable} usable`)}</span>
                  {view.received.total.held > 0 && <span style={{ color: 'var(--ink-bad)', fontWeight: 600 }}>{L(` · bị giữ hoặc loại ${view.received.total.held}`, ` · ${view.received.total.held} held or rejected`)}</span>}
                  {view.received.total.reading > 0 && <span style={{ color: 'var(--c94a3b8)' }}>{L(` · máy đang xếp ${view.received.total.reading}`, ` · ${view.received.total.reading} being sorted`)}</span>}
                </span>
                {view.received.days.length > 1 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {view.received.days.map((d) => (
                      <span key={d.day} style={{ fontSize: 13, color: 'var(--ce2e8f0)', border: '1px solid var(--c334155)', borderRadius: 999, padding: '3px 10px' }}>{dmy(d.day)}: {L(`${d.photos} ảnh, ${d.clips} clip`, `${d.photos} photos, ${d.clips} clips`)}</span>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--ink-bad)' }}>{L(`Tiệm chưa gửi gì trong ${view.received.windowDays} ngày qua.`, `Nothing sent in the last ${view.received.windowDays} days.`)}</span>
            )}
            <span style={{ fontSize: 14, color: s.short > 0 ? 'var(--ink-bad)' : 'var(--ink-good)', fontWeight: 600 }}>
              {s.short > 0
                ? L(`Đợt này (${view.coverDays} ngày tới) còn thiếu ảnh, clip cho ${s.short} trên ${s.total} bài. Thiếu gì, hạn nào: xem mục "2. Nhắc tiệm gửi".`, `This round (next ${view.coverDays} days): ${s.short} of ${s.total} posts still lack pictures. See "2. Remind the shop" for what and by when.`)
                : L(`Đợt này (${view.coverDays} ngày tới) đã đủ ảnh, clip cho cả ${s.total} bài.`, `This round (next ${view.coverDays} days): all ${s.total} posts have their pictures.`)}
            </span>
          </div>
        </Card>
      )}

      {((view.renew?.length ?? 0) > 0 || renewNote) && (
        <Card>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {(view.renew?.length ?? 0) > 0 && <strong style={{ fontSize: 15, color: 'var(--ce2e8f0)' }}>{L('Tiệm vừa gửi file đúng loại cho bài nháp đang dùng ảnh thay thế', 'New files have arrived for drafts that used a stand-in')}</strong>}
            {(view.renew ?? []).map((r) => (
              <div key={r.day} style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                <span style={{ flex: '1 1 220px', minWidth: 0, fontSize: 14, color: 'var(--ce2e8f0)' }}>{L(`Bài ${dmy(r.day)}`, `Post of ${dmy(r.day)}`)}: {r.topic} <span style={{ color: 'var(--c94a3b8)' }}>· {r.folderName}</span></span>
                <button type="button" disabled={!!renewing} onClick={() => void renewDay(r.day)} style={{ ...ghost, opacity: renewing ? 0.6 : 1, cursor: renewing ? 'default' : 'pointer' }}>
                  {renewing === r.day ? L('Đang làm lại…', 'Remaking…') : L('Làm lại bài với file mới', 'Remake with the new files')}
                </button>
              </div>
            ))}
            {renewNote && <span role="status" style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{renewNote}</span>}
          </div>
        </Card>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'flex-start' }}>
        <section aria-label={L('Bỏ file vào đúng ô', 'Put files in the right box')} style={{ flex: '999 1 520px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '2px 10px' }}>
            <h2 style={h2}>{L('1. Bỏ file vào đúng ô', '1. Put files in the right box')}</h2>
            <span style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{L(`Kéo thả thẳng vào ô. Ô nào plan còn thiếu thì viền đỏ. Ngành: ${view.trade}.`, `Drop straight onto a box. A red edge means the plan is short. Trade: ${view.trade}.`)}</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 10 }}>
            {view.folders.map((f) => tile({
              id: f.key, name: f.name, put: f.put, chipText: chip(f), chipColor: tone(f.state), edge: f.state === 'short' ? 'var(--ink-bad)' : 'var(--c334155)',
              days: f.planDays, have: L(`${f.photos ?? f.have} ảnh · ${f.clips ?? 0} clip`, `${f.photos ?? f.have} photos · ${f.clips ?? 0} clips`), need: needLine(f.key), f,
            }))}
            {tile({ id: '__any', name: L('Chưa biết loại nào', 'Not sure which'), put: L('Thả vào đây, máy tự nhìn và xếp vào đúng ô.', 'Drop here; the machine looks and sorts.'), chipText: L('Máy tự xếp', 'Auto-sorted'), chipColor: 'var(--ink-link)', edge: 'var(--c334155)' })}
          </div>
          <span style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{L('Máy xếp sai ô? Mở ô đó, chọn "Xếp sai? Chuyển sang…" dưới ảnh. Lựa chọn của người luôn thắng máy.', 'Sorted wrongly? Open that box and use "Wrong place? Move to…" under the file. A person\'s choice always stands.')}</span>
        </section>

        <div style={{ flex: '1 1 300px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <Card>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <h2 style={h2}>{L('2. Nhắc tiệm gửi', '2. Ask the shop')}</h2>
              {sl.lines.length === 0
                ? <span style={{ fontSize: 14, color: 'var(--ink-good)' }}>{L('Chưa cần nhắc: mọi bài sắp tới đều có ảnh đúng loại.', 'Nothing to ask for: every coming post has the right picture.')}</span>
                : view.days.filter((d) => d.state === 'missing' || d.state === 'alt' || d.stills).map((d) => (
                  <div key={d.day} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', paddingTop: 8, borderTop: '1px solid var(--c334155)' }}>
                    <span style={{ flex: 'none', minWidth: 46, fontSize: 13, fontWeight: 700, color: 'var(--ink-bad)' }}>{dmy(d.due)}</span>
                    <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--ce2e8f0)' }}>{d.folderName}: {d.video ? L('1–3 clip', '1–3 clips') : L('3–4 ảnh', '3–4 photos')}</span>
                      <span style={{ fontSize: 12, lineHeight: 1.4, color: 'var(--c94a3b8)' }}>{L(`Bài ${dmy(d.day)}`, `Post of ${dmy(d.day)}`)}: {d.topic}</span>
                    </span>
                  </div>
                ))}
              {sl.lines.length > 0 && (
                <button type="button" onClick={() => copy(sl.text, setCopied)} style={{ ...btn('primary'), fontFamily: 'inherit', minHeight: 44, fontWeight: 700 }}>
                  {copied ? L('Đã sao chép', 'Copied') : L('Sao chép tin nhắn gửi tiệm', 'Copy the message for the shop')}
                </button>
              )}
              <button type="button" onClick={() => copy(shopLink, setLinked)} style={ghost}>
                {linked ? L('Đã sao chép link', 'Link copied') : L('Sao chép link trang "Gửi ảnh cho Lumio" của tiệm', 'Copy the link to the shop\'s sending page')}
              </button>
              <span style={{ fontSize: 12, lineHeight: 1.4, color: 'var(--c94a3b8)' }}>{L('Chủ tiệm đăng nhập tài khoản tiệm là mở được trang này, không cần Google Drive.', 'The owner opens it with the shop\'s own login; no Google Drive needed.')}</span>
            </div>
          </Card>
          <Card>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <h2 style={h2}>{L('3. File cần xử lý', '3. Files to deal with')}</h2>
              {([[L('Có mặt khách, chờ tiệm đồng ý', 'Waiting for face permission'), view.others.faces], [L('Bị loại (mờ, trùng, có tên tiệm khác)', 'Rejected (blurry, duplicate, another shop\'s name)'), view.others.rejected], [L('Mới thả vào, máy đang xếp', 'Just added, being sorted'), view.others.reading], [L('Đã lên bài', 'Already posted'), view.others.used]] as [string, number][]).map(([name, n]) => (
                <div key={name} style={{ display: 'flex', gap: 10, fontSize: 14, color: 'var(--ce2e8f0)', paddingTop: 6, borderTop: '1px solid var(--c334155)' }}>
                  <span style={{ flex: 1, minWidth: 0 }}>{name}</span><span style={{ fontWeight: 700 }}>{n}</span>
                </div>
              ))}
              <span style={{ fontSize: 12, lineHeight: 1.4, color: 'var(--c94a3b8)' }}>{L('File chờ đồng ý hoặc bị loại nằm trong ô của nó: bấm "Xem file trong ô này" để thấy lý do.', 'Waiting and rejected files sit in their box: open it to see why.')}</span>
              {view.rules && <span style={{ fontSize: 12, lineHeight: 1.4, color: 'var(--c94a3b8)' }}>{L(`Cũ và mới: file đã lên bài không được lấy lại trong ${view.rules.reuseAfterDays} ngày. File gửi trong ${view.rules.freshDays} ngày gần nhất được dùng trước. Hết file chưa dùng thì máy mới dùng lại file cũ, tối đa một bài mỗi ${view.rules.reuseGapDays} ngày, và ghi rõ "DÙNG LẠI" trong ghi chú của bài.`, `Old and new: a posted file is not picked again for ${view.rules.reuseAfterDays} days. Files sent in the last ${view.rules.freshDays} days go first. Only when nothing unused is left is an old file used again, at most one post every ${view.rules.reuseGapDays} days, marked in the post's note.`)}</span>}
              {/* rt649: these two sat in a bar fixed over the page's corner and covered this column */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <a href="/salon/office/studio" style={{ ...ghost, flex: '1 1 120px', display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}>{L('Thiết kế ảnh', 'Design a picture')}</a>
                <a href="/salon/office/video" style={{ ...ghost, flex: '1 1 120px', display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}>{L('Dựng video AI', 'Make an AI video')}</a>
              </div>
              <span style={{ fontSize: 12, lineHeight: 1.4, color: 'var(--c94a3b8)' }}>{L('Không cần tạo thư mục ở đâu cả. Tiệm gửi chung không phân loại thì máy tự xếp vào ô; file máy chưa xếp được nằm ở ô "Chưa biết loại nào" để nhân viên chọn lọc. Máy tự lưu một bản vào Google Drive của Lumio.', 'No folders to make anywhere: put the file in a box on this page. A copy is filed in Lumio\'s Google Drive by itself, by shop and by box.')}</span>
            </div>
          </Card>
        </div>
      </div>

      {cur && (
          <Card>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <strong style={{ fontSize: 16, color: 'var(--ce2e8f0)' }}>{L('Trong ô', 'In')}: {cur.name}</strong>
              <div style={{ fontSize: 14, lineHeight: 1.5, color: 'var(--c94a3b8)' }}>{cur.guide}</div>
              {flagged.map((d) => (
                <div key={d.day} style={{ fontSize: 13, lineHeight: 1.5, color: d.state === 'missing' ? 'var(--ink-bad)' : 'var(--ink-warn)' }}>
                  {d.video ? 'Reel · ' : ''}
                  {dm(d.day)} · {d.topic}: {d.note}.
                </div>
              ))}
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
                          <span style={{ fontSize: 12, fontWeight: 600, color: i.heldFor ? 'var(--ink-good)' : i.before ? 'var(--ink-warn)' : 'var(--c94a3b8)' }}>{i.heldFor ? L(`Dành cho bài ${dm(i.heldFor)}`, `For the ${dm(i.heldFor)} post`) : i.before ? L('Ảnh TRƯỚC khi làm · chỉ dùng cho bài Trước/Sau', 'BEFORE picture · before/after posts only') : i.fresh ? L('Mới gửi · được dùng trước', 'Newly sent · used first') : L('Sẵn sàng', 'Ready')}</span>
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
      )}
    </>
  );
}
