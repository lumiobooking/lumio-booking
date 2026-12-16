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
import { useAuth } from '../../lib/auth';
import { apiFetch } from '../../lib/api';
import { useIsMobile } from '../../lib/responsive';

interface Place { name: string; rating: number | null; votes: number | null }
interface Kw { keyword: string; position: number | null; top: Place[]; leader: string | null }
interface Pt { lat: number; lng: number; position: number | null; leader: string | null }
interface Ai { engine: string; model: string | null; names: string[]; mentioned: boolean; error?: string }
interface Scan {
  at: string; name: string; city: string | null; center: { lat: number; lng: number }; keywords: Kw[];
  grid: { keyword: string; size: number; stepMi: number; points: Pt[]; top3: number; competitors: { name: string; top3: number; lat?: number | null; lng?: number | null }[] } | null;
  ai: { prompt: string; answers: Ai[] } | null;
}
interface View { latest: Scan | null; previous: Scan | null; keywords: string[]; configured: boolean; mapsKey?: string | null; center?: { lat: number; lng: number; name: string } | null }

const C = { ink: '#1c2333', mute: '#566075', faint: '#848c9d', line: '#e1e5eb', soft: '#f3f5f8', panel: '#fff', go: '#17723f', bad: '#b42318', blue: '#1a55d6' };
const box = { background: C.panel, border: `1px solid ${C.line}`, borderRadius: 12 } as const;
const when = (iso: string) => new Date(iso).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const dotColor = (p: number | null) => (p === null ? '#9aa0a8' : p <= 3 ? '#2e7d32' : p <= 7 ? '#f5a623' : p <= 12 ? '#ef6c00' : '#c62828');
const posText = (p: number | null) => (p === null ? 'Ngoài top 20' : `#${p}`);

export type VisState = { v: View | null; err: string; busy: boolean; canScan: boolean; scan: () => Promise<void> };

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
  return { v, err, busy, canScan: !load, scan };
}

/** When it was measured, and the owner's button. */
export function VisBar({ vis }: { vis: VisState }) {
  const { v, err, busy, canScan, scan } = vis;
  if (!v) return err ? <div style={{ fontSize: 13, color: C.bad }}>{err}</div> : null;
  const s = v.latest;
  const btn = canScan && (
    <button type="button" onClick={scan} disabled={busy || !v.configured}
      style={{ border: `1px solid ${C.line}`, background: C.panel, borderRadius: 999, padding: '7px 14px', fontSize: 13, fontWeight: 600, color: C.ink, cursor: busy ? 'wait' : 'pointer' }}>
      {busy ? 'Đang đo… (khoảng 1 phút)' : s ? 'Đo lại' : 'Đo ngay'}
    </button>
  );
  return (
    <div style={{ display: 'grid', gap: 6 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', fontSize: 13, color: C.faint }}>
        <span>{s ? `Đo lúc ${when(s.at)}${v.previous ? ` · so với lần đo ${when(v.previous.at)}` : ''} · nguồn: Google Maps và các trợ lý AI, qua DataForSEO` : `Chưa đo lần nào. Lumio sẽ tìm ${v.keywords.map((k) => `“${k}”`).join(', ')} trên Google Maps tại tiệm và ở 25 điểm quanh tiệm, rồi hỏi ChatGPT, Gemini, Claude. Tự đo mỗi tháng; cần tiệm đã nối Google Business Profile.`}</span>
        {btn}
      </div>
      {err && <div style={{ fontSize: 13, color: C.bad }}>{err}</div>}
    </div>
  );
}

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
          <div style={{ fontSize: 40, fontWeight: 700, lineHeight: 1.1, color: main.position !== null && main.position <= 3 ? C.go : C.ink }}>{posText(main.position)}</div>
          <div style={{ fontSize: 15, color: C.mute, lineHeight: 1.6 }}>
            {main.position !== null && main.position <= 3
              ? 'Tiệm nằm trong 3 kết quả đầu: khách thấy tiệm ngay, không phải bấm xem thêm.'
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
  return <AreaGrid s={s} phone={phone} mapsKey={vis.v?.mapsKey ?? null} />;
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
function LiveMap({ s, mapsKey, size, zoom }: { s: Scan; mapsKey: string; size: number; zoom: number }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let gone = false;
    // A key Google refuses (website not allowed, API off) does not reject the
    // script: Google calls this instead. Then fall back to the embedded map.
    (window as unknown as { gm_authFailure?: () => void }).gm_authFailure = () => { if (!gone) setFailed(true); };
    loadMaps(mapsKey).then((gm) => {
      if (gone || !ref.current) return;
      const g = s.grid ?? { points: [], competitors: [] };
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
      const info = new gm.InfoWindow({ content: `<div style="font:14px system-ui;max-width:240px"><b>${esc(s.name)}</b>${main ? `<br><span style="color:#566075">${main.position ? `Vị trí #${main.position} ngay tại tiệm` : 'Ngoài top 20 ngay tại tiệm'}</span>` : ''}</div>` });
      info.open({ map, anchor: pin });
      pin.addListener('click', () => info.open({ map, anchor: pin }));
    }).catch(() => { if (!gone) setFailed(true); });
    return () => { gone = true; };
  }, [s, mapsKey, zoom]);
  if (failed) return <EmbedMap lat={s.center.lat} lng={s.center.lng} size={size} zoom={zoom} />;
  return <div ref={ref} style={{ width: size, height: size, maxWidth: '100%', borderRadius: 12, overflow: 'hidden', border: `1px solid ${C.line}` }} />;
}

/** Google's own embedded map (no key): zoom and drag work, without the numbered points. */
function EmbedMap({ lat, lng, size, zoom }: { lat: number; lng: number; size: number; zoom: number }) {
  return (
    <iframe title="Bản đồ quanh tiệm" src={`https://maps.google.com/maps?q=${lat},${lng}&z=${zoom}&output=embed`} width={size} height={size} loading="lazy"
      referrerPolicy="no-referrer-when-downgrade" style={{ border: `1px solid ${C.line}`, borderRadius: 12, display: 'block', maxWidth: '100%' }} />
  );
}
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

/** The 25 points over the map, each placed by its own lat/lng. */
function AreaGrid({ s, phone, mapsKey }: { s: Scan; phone: boolean; mapsKey: string | null }) {
  const g = s.grid!;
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
          {mapsKey ? <LiveMap s={s} mapsKey={mapsKey} size={size} zoom={zoom} /> : (
          <div style={{ position: 'relative', width: size, height: size, maxWidth: '100%', borderRadius: 12, overflow: 'hidden', border: `1px solid ${C.line}` }}>
            <iframe title="Bản đồ quanh tiệm" src={src} width={size} height={size} style={{ border: 0, display: 'block', pointerEvents: 'none' }} loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
            {g.points.map((p, i) => {
              const { x, y } = px(p);
              return (
                <div key={i} title={p.leader ? `Đứng đầu: ${p.leader}` : undefined}
                  style={{ position: 'absolute', left: x - 15, top: y - 15, width: 30, height: 30, borderRadius: 999, background: dotColor(p.position), border: '2px solid #fff', boxShadow: '0 1px 3px rgba(0,0,0,.35)', color: '#fff', fontSize: 13, fontWeight: 700, display: 'grid', placeItems: 'center' }}>
                  {p.position ?? '–'}
                </div>
              );
            })}
          </div>
          )}
          <div style={{ fontSize: 13, color: C.faint }}>Lưới {g.size}×{g.size}, mỗi điểm cách nhau {g.stepMi} mi, phủ khoảng {(g.stepMi * (g.size - 1)) / 2} mi mỗi hướng.{mapsKey ? ' Phóng to / thu nhỏ để xem từng khu.' : ''}</div>
        </div>
        <div style={{ ...box, background: C.soft, padding: 16, display: 'grid', gap: 12 }}>
          <div style={{ fontWeight: 700 }}>{s.name}</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px 12px', fontSize: 13, color: C.mute }}>
            {([[3, 'Top 3'], [7, '4–7'], [12, '8–12'], [20, '13–20'], [null, 'Ngoài top 20']] as const).map(([p, l]) => (
              <span key={l} style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ width: 11, height: 11, borderRadius: 999, background: dotColor(p) }} />{l}</span>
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
