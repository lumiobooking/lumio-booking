'use client';
/**
 * rt447 — "Khách mới nhìn thấy gì": the salon on Google Maps and in AI answers,
 * as in the agency's audit report. Three blocks:
 *   1. Each keyword searched at the shop's door: the top 3 a customer sees and
 *      where the salon stands, compared with the measurement before.
 *   2. The first keyword searched at 25 points around the shop (5×5, 0.7 mi
 *      apart), drawn over the real map, with the rivals that lead.
 *   3. ChatGPT, Gemini and Claude asked for the best places in town.
 * Read-only in the client link; the salon page can measure again (once a day).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { D, serif } from './doc-style';
import { useAuth } from '../../lib/auth';
import { apiFetch } from '../../lib/api';
import { useIsMobile } from '../../lib/responsive';

interface Place { name: string; rating: number | null; votes: number | null }
interface Kw { keyword: string; position: number | null; top: Place[]; leader: string | null }
interface Pt { lat: number; lng: number; position: number | null; leader: string | null }
interface Ai { engine: string; model: string | null; names: string[]; mentioned: boolean; error?: string }
interface Scan {
  at: string; name: string; city: string | null; center: { lat: number; lng: number }; keywords: Kw[];
  grid: { keyword: string; size: number; stepMi: number; unit?: 'km' | 'mi'; points: Pt[]; top3: number; competitors: { name: string; top3: number; lat?: number | null; lng?: number | null }[] } | null;
  ai: { prompt: string; answers: Ai[] } | null;
  grids?: NonNullable<Scan['grid']>[];
}
interface View { latest: Scan | null; previous: Scan | null; keywords: string[]; configured: boolean; mapsKey?: string | null; center?: { lat: number; lng: number; name: string } | null }

const C = D;
const box = { background: C.panel, border: `1px solid ${C.line}`, borderRadius: 3 } as const;
const when = (iso: string) => new Date(iso).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const dotColor = (p: number | null) => (p === null ? '#9aa0a8' : p <= 3 ? '#2e7d32' : p <= 7 ? '#f5a623' : p <= 12 ? '#ef6c00' : '#c62828');
const posText = (p: number | null) => (p === null ? 'Ngoài top 20' : `#${p}`);

export type VisState = { v: View | null; err: string; busy: boolean; canScan: boolean; scan: () => Promise<void>; saveKeywords: (k: string[]) => Promise<boolean> };

/** rt450: one reader for the three report sections that use the measurement. */
export function useVisibility(load?: () => Promise<unknown>, enabled = true): VisState {
  const { token } = useAuth();
  const [v, setV] = useState<View | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const fetchIt = useCallback(async () => {
    try {
      const x = load ? await load() : await apiFetch<View>('/growth/visibility', { token, quiet: true } as never);
      setV(x as View); setErr('');
    } catch (e) { setErr(e instanceof Error ? e.message : 'Chưa tải được.'); }
  }, [load, token]);
  useEffect(() => { if (enabled && (load || token)) void fetchIt(); }, [fetchIt, load, token, enabled]);
  const scan = async () => {
    setBusy(true); setErr('');
    try { setV(await apiFetch<View>('/growth/visibility/scan', { method: 'POST', token } as never)); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Chưa đo được.'); }
    finally { setBusy(false); }
  };
  const saveKeywords = async (keywords: string[]) => {
    setErr('');
    try { setV(await apiFetch<View>('/growth/visibility/keywords', { method: 'PATCH', token, body: { keywords } } as never)); return true; }
    catch (e) { setErr(e instanceof Error ? e.message : 'Chưa lưu được từ khoá.'); return false; }
  };
  return { v, err, busy, canScan: !load, scan, saveKeywords };
}

/** When it was measured, and the owner's button. */
export function VisBar({ vis }: { vis: VisState }) {
  const { v, err, busy, canScan, scan } = vis;
  if (!v) return err ? <div style={{ fontSize: 13, color: C.bad }}>{err}</div> : null;
  const s = v.latest;
  const btn = canScan && (
    <button type="button" onClick={scan} disabled={busy || !v.configured}
      style={{ border: `1px solid ${C.line}`, background: C.panel, borderRadius: 2, padding: '7px 14px', fontSize: 13, fontWeight: 600, color: C.ink, cursor: busy ? 'wait' : 'pointer' }}>
      {busy ? 'Đang đo… (1–2 phút)' : s ? 'Đo lại' : 'Đo ngay'}
    </button>
  );
  return (
    <div style={{ display: 'grid', gap: 6 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', fontSize: 13, color: C.faint }}>
        <span>{s ? `Đo lúc ${when(s.at)}${v.previous ? ` · so với lần đo ${when(v.previous.at)}` : ''} · nguồn: Google Maps và các trợ lý AI, qua DataForSEO` : `Chưa đo lần nào. Lumio sẽ tìm ${v.keywords.map((k) => `“${k}”`).join(', ')} trên Google Maps tại tiệm và ở 25 điểm quanh tiệm, rồi hỏi ChatGPT, Gemini, Claude. Tự đo mỗi tháng; cần tiệm đã nối Google Business Profile.`}</span>
        {btn}
      </div>
      {canScan && <KeywordEditor vis={vis} />}
      {err && <div style={{ fontSize: 13, color: C.bad }}>{err}</div>}
    </div>
  );
}

/** rt454: the keywords measured (up to 4) — the salon or Lumio's staff picks them. */
function KeywordEditor({ vis }: { vis: VisState }) {
  const cur = vis.v?.keywords ?? [];
  const [list, setList] = useState<string[]>(cur);
  const [draft, setDraft] = useState('');
  const [saved, setSaved] = useState(false);
  useEffect(() => { setList(vis.v?.keywords ?? []); }, [vis.v?.keywords]);
  const changed = JSON.stringify(list) !== JSON.stringify(cur);
  const add = () => {
    const k = draft.toLowerCase().replace(/\s+/g, ' ').trim();
    if (k && !list.includes(k) && list.length < 4) setList([...list, k]);
    setDraft(''); setSaved(false);
  };
  return (
    <div style={{ ...box, padding: '12px 14px', display: 'grid', gap: 8 }}>
      <div style={{ fontSize: 14, fontWeight: 600 }}>Từ khoá đo (tối đa 4)</div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        {list.map((k) => (
          <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, border: `1px solid ${C.line}`, background: C.soft, borderRadius: 2, padding: '5px 6px 5px 12px', fontSize: 14 }}>
            {k}
            <button type="button" aria-label={`Bỏ ${k}`} onClick={() => { setList(list.filter((x) => x !== k)); setSaved(false); }}
              style={{ border: 0, background: 'transparent', cursor: 'pointer', fontSize: 15, lineHeight: 1, color: C.mute, padding: '0 4px' }}>×</button>
          </span>
        ))}
        {list.length < 4 && (
          <input value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} onBlur={add}
            placeholder="Thêm từ khoá, ví dụ: nail salon fremantle" maxLength={80}
            style={{ minWidth: 220, flex: '1 1 220px', border: `1px solid ${C.line}`, borderRadius: 2, padding: '7px 12px', fontSize: 14 }} />
        )}
      </div>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        {changed && (
          <button type="button" disabled={!list.length} onClick={async () => { if (await vis.saveKeywords(list)) setSaved(true); }}
            style={{ border: 0, background: C.ink, color: '#fff', borderRadius: 2, padding: '7px 14px', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>Lưu từ khoá</button>
        )}
        {saved && !changed && <span style={{ fontSize: 13, color: C.go }}>Đã lưu. Bấm “Đo lại” để đo các từ khoá mới.</span>}
        {!changed && !saved && <span style={{ fontSize: 13, color: C.faint }}>Khách thường gõ “... near me” (Mỹ, Canada, Úc) hoặc “... gần đây” (Việt Nam), hoặc kèm tên khu (ví dụ “cafe quận 10”). Để trống thì Lumio tự chọn theo ngành.</span>}
      </div>
    </div>
  );
}

/** rt556: a scan in Vietnam is read in km (older scans and the US: miles) */
const dist = (mi: number, unit?: 'km' | 'mi') => (unit === 'km' ? `${(Math.round(mi * 1.609344 * 10) / 10).toLocaleString('vi-VN')} km` : `${Math.round(mi * 100) / 100} mi`);
const notYet = (t: string) => <div style={{ ...box, padding: 16, fontSize: 14, color: C.faint }}>{t}</div>;

/** "Khách mới nhìn thấy gì trên Google": top 3 at the door, the salon's place, every keyword. */
export function SeeOnGoogle({ vis }: { vis: VisState }) {
  const phone = useIsMobile();
  const s = vis.v?.latest;
  if (!s) return notYet('Chưa có lần đo. Số sẽ hiện sau lần đo đầu tiên.');
  const main = s.keywords[0];
  if (!main) return notYet('Chưa có từ khoá để đo.');
  const before = new Map((vis.v?.previous?.keywords ?? []).map((k) => [k.keyword, k.position]));
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <div style={{ display: 'grid', gridTemplateColumns: phone ? '1fr' : '1fr 1fr', gap: 14 }}>
        <div style={{ ...box, overflow: 'hidden' }}>
          <div style={{ padding: '12px 14px', borderBottom: `1px solid ${C.line}`, fontSize: 14, color: C.mute }}>🔍 {main.keyword}</div>
          {main.top.map((p, i) => {
            const ours = main.position === i + 1;
            return (
              <div key={i} style={{ padding: '11px 14px', borderBottom: i < main.top.length - 1 ? `1px solid ${C.line}` : 0, background: ours ? '#f1f7f2' : C.panel }}>
                <div style={{ fontWeight: ours ? 700 : 500, color: ours ? C.ink : C.blue }}>{i + 1}. {p.name}{ours ? ' (tiệm của bạn)' : ''}</div>
                {p.rating !== null && <div style={{ fontSize: 13, color: C.faint }}>{p.rating.toLocaleString('vi-VN')} ★ ({p.votes ?? 0})</div>}
              </div>
            );
          })}
          {!main.top.length && <div style={{ padding: 14, fontSize: 14, color: C.faint }}>Google không trả kết quả lần đo này.</div>}
        </div>
        <div style={{ ...box, background: C.soft, padding: 18, display: 'grid', alignContent: 'start', gap: 6 }}>
          <div style={{ fontSize: 13, color: C.faint }}>Vị trí của bạn khi khách tìm “{main.keyword}” ngay tại tiệm</div>
          <div style={{ fontSize: 40, fontWeight: 600, fontFamily: serif, lineHeight: 1.1, color: main.position !== null && main.position <= 3 ? C.go : C.ink }}>{posText(main.position)}</div>
          <div style={{ fontSize: 15, color: C.mute, lineHeight: 1.6 }}>
            {main.position !== null && main.position <= 3
              ? 'Tiệm nằm trong 3 kết quả đầu khi khách đứng ngay tại tiệm. Khách ở xa hơn thấy tiệm thế nào: xem bản đồ bên dưới.'
              : main.position !== null
                ? `Khách phải kéo xuống mới thấy tiệm. Đứng đầu là ${main.leader ?? '—'}.`
                : `Tiệm chưa có trong 20 kết quả đầu. Đứng đầu là ${main.leader ?? '—'}.`}
          </div>
        </div>
      </div>
      <div style={{ ...box, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, minWidth: 520 }}>
          <thead><tr style={{ textAlign: 'left', color: C.mute }}>
            <th style={th}>Khách gõ</th><th style={{ ...th, textAlign: 'center' }}>Vị trí của bạn</th><th style={{ ...th, textAlign: 'center' }}>Lần trước</th><th style={th}>Tiệm đứng đầu</th>
          </tr></thead>
          <tbody>{s.keywords.map((k) => {
            const b = before.get(k.keyword);
            return (
              <tr key={k.keyword} style={{ borderTop: `1px solid ${C.line}` }}>
                <td style={td}>{k.keyword}</td>
                <td style={{ ...td, textAlign: 'center', fontWeight: 700, color: k.position !== null && k.position <= 3 ? C.go : C.ink }}>{k.position ?? '—'}</td>
                <td style={{ ...td, textAlign: 'center', color: C.faint }}>{b === undefined ? '' : b ?? '—'}</td>
                <td style={td}>{k.leader ?? '—'}</td>
              </tr>
            );
          })}</tbody>
        </table>
      </div>
      <div style={{ fontSize: 13, color: C.faint }}>“—” là tiệm chưa có trong 20 kết quả đầu. Thứ hạng thay đổi theo chỗ người tìm; đây là kết quả tìm ngay tại tiệm, trên điện thoại.</div>
    </div>
  );
}

/** "Thứ hạng theo từng khu vực". */
export function VisGrid({ vis }: { vis: VisState }) {
  const phone = useIsMobile();
  const s = vis.v?.latest;
  if (!s?.grid) {
    // rt452: no measurement yet — the real map still opens on the shop, zoomable.
    const c = s?.center ? { ...s.center, name: s.name } : vis.v?.center ?? null;
    if (!c) return notYet('Chưa có lần đo theo khu vực. Cần tiệm nối Google Business Profile để biết vị trí tiệm.');
    const size = phone ? 320 : 440;
    const bare: Scan = { at: '', name: c.name, city: null, center: { lat: c.lat, lng: c.lng }, keywords: [], grid: null, ai: null };
    return (
      <div style={{ display: 'grid', gap: 8 }}>
        {vis.v?.mapsKey ? <LiveMap s={bare} mapsKey={vis.v.mapsKey} size={size} zoom={13} /> : <EmbedMap lat={c.lat} lng={c.lng} size={size} zoom={13} />}
        <div style={{ fontSize: 13, color: C.faint }}>Chưa đo thứ hạng quanh tiệm. {vis.canScan ? 'Bấm “Đo ngay” ở đầu Phần 1: sau khoảng 1 phút, 25 điểm có số thứ hạng sẽ hiện trên bản đồ này.' : 'Lumio sẽ đo và các điểm có số thứ hạng sẽ hiện trên bản đồ này.'}</div>
      </div>
    );
  }
  return <KeywordGrids s={s} phone={phone} mapsKey={vis.v?.mapsKey ?? null} canEdit={vis.canScan} />;
}

/** rt454: one grid per keyword; the owner switches between them. */
function KeywordGrids({ s, phone, mapsKey, canEdit }: { s: Scan; phone: boolean; mapsKey: string | null; canEdit: boolean }) {
  const grids = s.grids?.length ? s.grids : s.grid ? [s.grid] : [];
  const [i, setI] = useState(0);
  const g = grids[Math.min(i, grids.length - 1)];
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      {grids.length > 1 && (
        <div role="tablist" aria-label="Từ khoá" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {grids.map((x, k) => {
            const on = x === g;
            return (
              <button key={x.keyword} type="button" role="tab" aria-selected={on} onClick={() => setI(k)}
                style={{ border: `1px solid ${on ? C.ink : C.line}`, background: on ? C.ink : C.panel, color: on ? '#fff' : C.ink, borderRadius: 2, padding: '7px 14px', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
                {x.keyword} <span style={{ opacity: 0.7, fontWeight: 500 }}>· {x.top3}/{x.points.length}</span>
              </button>
            );
          })}
        </div>
      )}
      {grids.length === 1 && canEdit && <div style={{ fontSize: 13, color: C.faint }}>Lần đo này chỉ có lưới cho 1 từ khoá. Bấm “Đo lại” để đo lưới cho mọi từ khoá.</div>}
      {g && <AreaGrid key={g.keyword} s={s} g={g} phone={phone} mapsKey={mapsKey} canEdit={canEdit} />}
    </div>
  );
}

/** The salon's rating against the three a customer sees first. */
export function RivalsRating({ vis, ours }: { vis: VisState; ours: { rating: number | null; count: number | null } | null }) {
  const s = vis.v?.latest;
  const main = s?.keywords[0];
  if (!s || !main) return null;
  const rows = main.top.map((p, i) => ({ name: p.name, rating: p.rating, votes: p.votes, us: main.position === i + 1 }));
  if (!rows.some((r) => r.us)) rows.push({ name: s.name, rating: ours?.rating ?? null, votes: ours?.count ?? null, us: true });
  return (
    <div style={{ ...box, overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, minWidth: 460 }}>
        <thead><tr style={{ textAlign: 'left', color: C.mute }}><th style={th}>Tiệm (khách thấy khi tìm “{main.keyword}”)</th><th style={{ ...th, textAlign: 'center' }}>Điểm sao</th><th style={{ ...th, textAlign: 'center' }}>Số đánh giá</th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.name} style={{ borderTop: `1px solid ${C.line}`, background: r.us ? '#f1f7f2' : undefined }}>
            <td style={{ ...td, fontWeight: r.us ? 700 : 400 }}>{r.name}{r.us ? ' (tiệm của bạn)' : ''}</td>
            <td style={{ ...td, textAlign: 'center' }}>{r.rating === null ? '—' : `${r.rating.toLocaleString('vi-VN')} ★`}</td>
            <td style={{ ...td, textAlign: 'center' }}>{r.votes ?? '—'}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

/** "AI có giới thiệu tiệm không". */
export function AiMentions({ vis }: { vis: VisState }) {
  const phone = useIsMobile();
  const s = vis.v?.latest;
  if (!s?.ai) return notYet('Chưa hỏi các trợ lý AI lần nào.');
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <div style={{ fontSize: 14, color: C.mute }}>Câu hỏi: “{s.ai.prompt}”</div>
      <div style={{ display: 'grid', gridTemplateColumns: phone ? '1fr' : 'repeat(3, 1fr)', gap: 12 }}>
        {s.ai.answers.map((a) => (
          <div key={a.engine} style={{ ...box, padding: 14, display: 'grid', gap: 8, alignContent: 'start' }}>
            <div style={{ fontWeight: 700 }}>{a.engine}</div>
            {a.error ? <div style={{ fontSize: 13, color: C.faint }}>Lần này chưa hỏi được ({a.error}).</div> : (
              <ol style={{ margin: 0, paddingLeft: 20, fontSize: 14, lineHeight: 1.6 }}>
                {a.names.map((n, i) => <li key={i}>{n}</li>)}
              </ol>
            )}
            {!a.error && <div style={{ fontSize: 13, fontWeight: 600, color: a.mentioned ? C.go : C.bad }}>{a.mentioned ? `Có nhắc ${s.name}` : `Không nhắc ${s.name}`}</div>}
          </div>
        ))}
      </div>
      <div style={{ fontSize: 13, color: C.faint, lineHeight: 1.6 }}>Ngày càng nhiều khách hỏi AI thay vì tự tìm. AI dựa vào đánh giá, website và các trang giới thiệu, nên tiệm có thông tin càng rõ ràng thì AI càng hay nhắc tên.</div>
    </div>
  );
}

const th = { padding: '10px 14px', fontWeight: 600, borderBottom: `1px solid ${C.ink}` } as const;
const td = { padding: '11px 14px', verticalAlign: 'top' } as const;

/** rt448: the Maps JavaScript API, loaded once per page. */
type GMaps = any; // eslint-disable-line @typescript-eslint/no-explicit-any
let mapsLoading: Promise<GMaps> | null = null;
function loadMaps(key: string): Promise<GMaps> {
  const w = window as unknown as { google?: { maps?: GMaps } };
  if (w.google?.maps?.Map) return Promise.resolve(w.google.maps);
  if (!mapsLoading) {
    mapsLoading = new Promise((ok, fail) => {
      const el = document.createElement('script');
      el.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&language=vi`;
      el.async = true;
      el.onload = () => (w.google?.maps ? ok(w.google.maps) : fail(new Error('maps')));
      el.onerror = () => { mapsLoading = null; fail(new Error('maps')); };
      document.head.appendChild(el);
    });
  }
  return mapsLoading;
}

/**
 * rt448: with a Maps key, the real Google map — zoom, drag, full screen — with
 * the 25 numbered points, the shop's pin and the leading rivals (A, B, C…).
 * Without one (or if it fails to load), the still map below.
 */
function LiveMap({ s, g: grid, mapsKey, size, zoom, onFail }: { s: Scan; g?: Scan['grid']; mapsKey: string; size: number; zoom: number; onFail?: () => void }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let gone = false;
    // A key Google refuses (website not allowed, API off) does not reject the
    // script: Google calls this instead. Then fall back to the embedded map.
    (window as unknown as { gm_authFailure?: () => void }).gm_authFailure = () => { if (!gone) { setFailed(true); onFail?.(); } };
    loadMaps(mapsKey).then((gm) => {
      if (gone || !ref.current) return;
      const g = grid ?? { points: [], competitors: [] };
      const map = new gm.Map(ref.current, { center: s.center, zoom, mapTypeControl: false, streetViewControl: false, fullscreenControl: true, clickableIcons: false, gestureHandling: 'cooperative' });
      g.points.forEach((p) => new gm.Marker({
        map, position: { lat: p.lat, lng: p.lng }, title: p.leader ? `Vị trí ${p.position ?? 'ngoài 20'} · đứng đầu: ${p.leader}` : undefined,
        icon: { path: gm.SymbolPath.CIRCLE, scale: 14, fillColor: dotColor(p.position), fillOpacity: 1, strokeColor: '#fff', strokeWeight: 2 },
        label: { text: p.position === null ? '–' : String(p.position), color: '#fff', fontSize: '13px', fontWeight: '700' },
      }));
      g.competitors.forEach((c, i) => {
        if (c.lat == null || c.lng == null) return;
        new gm.Marker({
          map, position: { lat: c.lat, lng: c.lng }, title: c.name, zIndex: 5,
          icon: { path: 'M -9 -9 L 9 -9 L 9 9 L -9 9 Z', fillColor: '#262c36', fillOpacity: 1, strokeColor: '#fff', strokeWeight: 1.5, scale: 1 },
          label: { text: String.fromCharCode(65 + i), color: '#fff', fontSize: '12px', fontWeight: '700' },
        });
      });
      const pin = new gm.Marker({ map, position: s.center, zIndex: 10, title: s.name });
      const main = s.keywords[0];
      const info = new gm.InfoWindow({ content: `<div style="font:14px system-ui;max-width:240px"><b>${esc(s.name)}</b>${main ? `<br><span style="color:#475467">${main.position ? `Vị trí #${main.position} ngay tại tiệm` : 'Ngoài top 20 ngay tại tiệm'}</span>` : ''}</div>` });
      info.open({ map, anchor: pin });
      pin.addListener('click', () => info.open({ map, anchor: pin }));
    }).catch(() => { if (!gone) { setFailed(true); onFail?.(); } });
    return () => { gone = true; };
  }, [s, grid, mapsKey, zoom, onFail]);
  if (failed) return <EmbedMap lat={s.center.lat} lng={s.center.lng} size={size} zoom={zoom} />;
  return <div ref={ref} style={{ width: size, height: size, maxWidth: '100%', borderRadius: 3, overflow: 'hidden', border: `1px solid ${C.line}` }} />;
}

/** Google's own embedded map (no key): zoom and drag work, without the numbered points. */
function EmbedMap({ lat, lng, size, zoom }: { lat: number; lng: number; size: number; zoom: number }) {
  return (
    <iframe title="Bản đồ quanh tiệm" src={`https://maps.google.com/maps?q=${lat},${lng}&z=${zoom}&output=embed`} width={size} height={size} loading="lazy"
      referrerPolicy="no-referrer-when-downgrade" style={{ border: `1px solid ${C.line}`, borderRadius: 3, display: 'block', maxWidth: '100%' }} />
  );
}
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

/** The 25 points over the map, each placed by its own lat/lng. */
function AreaGrid({ s, g, phone, mapsKey, canEdit }: { s: Scan; g: NonNullable<Scan['grid']>; phone: boolean; mapsKey: string | null; canEdit: boolean }) {
  // rt454: a key Google refuses → the still map with the points drawn over it, and a note for Lumio's staff.
  const [keyFailed, setKeyFailed] = useState(false);
  const onFail = useCallback(() => setKeyFailed(true), []);
  const size = phone ? 320 : 440;
  const { lat, lng } = s.center;
  const lats = g.points.map((p) => p.lat);
  const lngs = g.points.map((p) => p.lng);
  // Web-Mercator: choose the zoom where the grid fills ~78% of the box.
  const mPerDegLat = 111_320;
  const spanM = Math.max((Math.max(...lats) - Math.min(...lats)) * mPerDegLat, (Math.max(...lngs) - Math.min(...lngs)) * mPerDegLat * Math.cos((lat * Math.PI) / 180));
  const zoom = Math.max(10, Math.min(16, Math.floor(Math.log2((156_543.03 * Math.cos((lat * Math.PI) / 180) * size * 0.78) / Math.max(spanM, 1)))));
  const mpp = (156_543.03 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom;
  const px = (p: { lat: number; lng: number }) => ({
    x: size / 2 + ((p.lng - lng) * mPerDegLat * Math.cos((lat * Math.PI) / 180)) / mpp,
    y: size / 2 - (mercY(p.lat) - mercY(lat)) * (6_378_137 / mpp),
  });
  const src = `https://maps.google.com/maps?q=${lat},${lng}&z=${zoom}&output=embed`;
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <div style={{ fontSize: 14, color: C.mute }}>Từ khoá “{g.keyword}”. Số trong mỗi chấm là vị trí của tiệm tại điểm đó.</div>
      <div style={{ display: 'grid', gridTemplateColumns: phone ? '1fr' : `${size}px 1fr`, gap: 16, alignItems: 'start' }}>
        <div style={{ display: 'grid', gap: 6 }}>
          {mapsKey && !keyFailed ? <LiveMap s={s} g={g} mapsKey={mapsKey} size={size} zoom={zoom} onFail={onFail} /> : (
          <div style={{ position: 'relative', width: size, height: size, maxWidth: '100%', borderRadius: 3, overflow: 'hidden', border: `1px solid ${C.line}` }}>
            <iframe title="Bản đồ quanh tiệm" src={src} width={size} height={size} style={{ border: 0, display: 'block', pointerEvents: 'none' }} loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
            {g.points.map((p, i) => {
              const { x, y } = px(p);
              return (
                <div key={i} title={p.leader ? `Đứng đầu: ${p.leader}` : undefined}
                  style={{ position: 'absolute', left: x - 15, top: y - 15, width: 30, height: 30, borderRadius: 2, background: dotColor(p.position), border: '2px solid #fff', boxShadow: '0 1px 3px rgba(0,0,0,.35)', color: '#fff', fontSize: 13, fontWeight: 700, display: 'grid', placeItems: 'center' }}>
                  {p.position ?? '–'}
                </div>
              );
            })}
          </div>
          )}
          <div style={{ fontSize: 13, color: C.faint }}>Lưới {g.size}×{g.size}, mỗi điểm cách nhau {dist(g.stepMi, g.unit)}, phủ khoảng {dist((g.stepMi * (g.size - 1)) / 2, g.unit)} mỗi hướng.{mapsKey && !keyFailed ? ' Phóng to / thu nhỏ để xem từng khu.' : ''}</div>
          {keyFailed && canEdit && <div style={{ fontSize: 13, color: C.bad }}>Google chưa cho khoá bản đồ chạy trên lumiobooking.com nên bản đồ chưa phóng to được. Thêm https://lumiobooking.com/* vào “Website restrictions” của khoá Maps trong Google Cloud.</div>}
        </div>
        <div style={{ ...box, background: C.soft, padding: 16, display: 'grid', gap: 12 }}>
          <div style={{ fontWeight: 700 }}>{s.name}</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px 12px', fontSize: 13, color: C.mute }}>
            {([[3, 'Top 3'], [7, '4–7'], [12, '8–12'], [20, '13–20'], [null, 'Ngoài top 20']] as const).map(([p, l]) => (
              <span key={l} style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ width: 11, height: 11, borderRadius: 2, background: dotColor(p) }} />{l}</span>
            ))}
          </div>
          <div>
            <div style={{ fontSize: 13, color: C.faint }}>Số điểm tiệm vào top 3</div>
            <div style={{ fontSize: 32, fontWeight: 700 }}>{g.top3} / {g.points.length}</div>
          </div>
          {g.competitors.length > 0 && (
            <div style={{ display: 'grid', gap: 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: C.mute, paddingBottom: 6, borderBottom: `1px solid ${C.ink}` }}><span>Tiệm</span><span>Top 3</span></div>
              {g.competitors.map((c, i) => (
                <div key={c.name} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 14, padding: '8px 0', borderBottom: `1px solid ${C.line}` }}>
                  <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>{mapsKey && c.lat != null && <span style={{ flex: 'none', width: 18, height: 18, borderRadius: 3, background: '#262c36', color: '#fff', fontSize: 11, fontWeight: 700, display: 'grid', placeItems: 'center' }}>{String.fromCharCode(65 + i)}</span>}{c.name}</span><span style={{ color: C.mute, whiteSpace: 'nowrap' }}>{c.top3} / {g.points.length}</span></div>
              ))}
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 14, padding: '8px 0', fontWeight: 700 }}><span>{s.name}</span><span style={{ whiteSpace: 'nowrap' }}>{g.top3} / {g.points.length}</span></div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
const mercY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
