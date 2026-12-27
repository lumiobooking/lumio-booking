'use client';

/**
 * rt655 — LUMIO'S MUSIC LIBRARY: where the team adds music for the videos.
 *
 * Until now every video's music was made by the machine. Here the team adds real tracks from free sources: choose
 * the file, say what it is called, its mood, where it came from and its licence — and the machine uses it under
 * the videos whose mood it fits, turning through the tracks so one shop's videos do not all carry one song. No
 * track fitting → the machine-made music, as before.
 *
 * The one thing a person must get right is where the track may be used: music from Meta's Sound Collection is for
 * Facebook and Instagram only, so choosing that source marks the track "Meta only" and the machine never puts it
 * on a post that also goes elsewhere. Lumio team only (the API refuses a shop's login).
 */
import { ChangeEvent, FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../../lib/auth';
import { apiFetch, apiUploadForm } from '../../../lib/api';

interface Track { id: string; name: string; mood: string; url: string; source: string; license: string; metaOnly: boolean; on: boolean; addedBy: string; addedAt: string; builtin?: boolean; occasion?: string; trade?: string }
const MOODS: [string, string][] = [['any', 'Mọi kiểu video'], ['soft', 'Nhẹ nhàng (nail, mi)'], ['calm', 'Thư giãn (spa, massage)'], ['warm', 'Ấm áp (quán ăn, cà phê)'], ['upbeat', 'Sôi động'], ['elegant', 'Sang trọng']];
const SOURCES: [string, string, string][] = [
  ['meta', 'Meta Sound Collection', 'Chỉ dùng cho video đăng Facebook và Instagram. Máy tự khoá bài này cho hai kênh đó.'],
  ['pixabay', 'Pixabay Music', 'Dùng được cho bài của tiệm, không bắt buộc ghi nguồn. Một số bài vẫn bị YouTube báo bản quyền tự động.'],
  ['mixkit', 'Mixkit', 'Dùng được cho bài của tiệm và quảng cáo online. Không dùng cho TV, radio, CD, DVD, trò chơi.'],
  ['youtube_cc', 'YouTube Audio Library (loại Creative Commons)', 'Chỉ bài ghi Creative Commons mới dùng ngoài YouTube, và phải ghi tên tác giả: chép dòng ghi nguồn vào ô giấy phép.'],
  ['own', 'Nhạc Lumio tự làm hoặc đã mua', 'Ghi rõ ai làm hoặc mua ở đâu, số hoá đơn nếu có.'],
  ['other', 'Nguồn khác', 'Đọc kỹ giấy phép trên trang nguồn. Bài ghi "NC" (phi thương mại) không dùng cho tiệm.'],
];
const GROUPS: [string, [string, string][]][] = [
  ['Riêng từng ngành', [['NAIL', 'Nail'], ['LASH', 'Mi'], ['HAIR', 'Tóc'], ['SPA', 'Spa'], ['MASSAGE', 'Massage'], ['DENTAL', 'Nha khoa'], ['RESTAURANT', 'Nhà hàng'], ['FAST_FOOD', 'Đồ ăn nhanh'], ['CAFE', 'Café'], ['REAL_ESTATE', 'Bất động sản'], ['SERVICE', 'Dịch vụ khác']]],
  ['Dùng chung theo nhóm ngành', [['soft', 'Nail, nha khoa, dịch vụ khác'], ['calm', 'Spa, massage'], ['warm', 'Nhà hàng, café'], ['upbeat', 'Tóc, đồ ăn nhanh'], ['elegant', 'Mi, bất động sản']]],
  ['Dịp lễ', [['christmas', 'Giáng sinh'], ['newyear', 'Năm mới'], ['tet', 'Tết'], ['valentine', 'Valentine'], ['mothers', 'Ngày của mẹ'], ['halloween', 'Halloween'], ['thanksgiving', 'Lễ Tạ ơn'], ['blackfriday', 'Black Friday']]],
];
const groupOf = (t: Track) => t.occasion ?? t.trade ?? t.mood;
const label = (list: [string, string, ...string[]][], k: string) => list.find((x) => x[0] === k)?.[1] ?? k;

export default function MusicLibraryPage() {
  const { token, ready } = useAuth();
  const router = useRouter();
  const [tracks, setTracks] = useState<Track[] | null>(null);
  const own = (tracks ?? []).filter((t) => !t.builtin); const builtin = (tracks ?? []).filter((t) => t.builtin);
  const [max, setMax] = useState(200);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<string | null>(null);
  const [name, setName] = useState(''); const [mood, setMood] = useState('any'); const [source, setSource] = useState('pixabay');
  const [license, setLicense] = useState(''); const [metaOnly, setMetaOnly] = useState(false); const [picked, setPicked] = useState<File | null>(null);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => { if (ready && !token) router.replace('/login'); }, [ready, token, router]);
  const load = useCallback(async () => {
    if (!token) return;
    try { const v = await apiFetch<{ max: number; tracks: Track[] }>('/support/music', { token, quiet: true }); setTracks(v.tracks); setMax(v.max); setErr(null); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Không mở được thư viện nhạc.'); }
  }, [token]);
  useEffect(() => { void load(); }, [load]);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!token || busy) return;
    if (!picked) { setMsg({ ok: false, text: 'Chưa chọn file nhạc.' }); return; }
    setBusy(true); setMsg(null);
    try {
      const f = new FormData();
      f.append('file', picked, picked.name); f.append('name', name); f.append('mood', mood); f.append('source', source); f.append('license', license); f.append('metaOnly', String(metaOnly || source === 'meta'));
      await apiUploadForm('/support/music', f, token, undefined, undefined, 3 * 60_000);
      setMsg({ ok: true, text: `Đã thêm "${name}". Máy sẽ dùng cho các video hợp kiểu từ lượt dựng tới.` });
      setName(''); setLicense(''); setPicked(null); setMetaOnly(false); if (file.current) file.current.value = '';
      await load();
    } catch (x) { setMsg({ ok: false, text: x instanceof Error ? x.message : 'Chưa thêm được.' }); }
    setBusy(false);
  };
  const toggle = async (t: Track) => { if (!token) return; await apiFetch(`/support/music/${t.id}`, { token, method: 'PATCH', body: { on: !t.on } }).catch(() => undefined); await load(); };
  const remove = async (t: Track) => {
    if (!token) return;
    if (ask !== t.id) { setAsk(t.id); return; }
    setAsk(null);
    await apiFetch(`/support/music/${t.id}`, { token, method: 'DELETE' }).catch(() => undefined);
    await load();
  };

  const card = { padding: 16, borderRadius: 12, border: '1px solid var(--line)', background: 'var(--c111827)', display: 'grid', gap: 10 } as const;
  const field = { fontFamily: 'inherit', fontSize: 14, minHeight: 44, padding: '0 12px', borderRadius: 10, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--ce2e8f0)', width: '100%', boxSizing: 'border-box' } as const;
  const lab = { display: 'grid', gap: 4, fontSize: 13, fontWeight: 600, color: 'var(--ce2e8f0)' } as const;
  const hint = { fontSize: 13, lineHeight: 1.5, color: 'var(--c94a3b8)', fontWeight: 400 } as const;
  const ghost = { fontFamily: 'inherit', minHeight: 44, padding: '0 14px', borderRadius: 10, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--ce2e8f0)', fontSize: 13, fontWeight: 600, cursor: 'pointer' } as const;
  const srcNote = SOURCES.find((s) => s[0] === source)?.[2] ?? '';

  return (
    <main style={{ padding: 'max(16px, env(safe-area-inset-top, 0px)) max(16px, env(safe-area-inset-right, 0px)) 32px max(16px, env(safe-area-inset-left, 0px))', maxWidth: 980, margin: '0 auto', display: 'grid', gap: 14, color: 'var(--ce2e8f0)' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: 12 }}>
        <h1 style={{ margin: 0, fontSize: 22 }}>Thư viện nhạc cho video</h1>
        <Link href="/agency" style={{ fontSize: 14, color: 'var(--ink-link)' }}>← Về bảng điều hành</Link>
      </div>
      <p style={{ ...hint, margin: 0 }}>
        Nhạc thêm ở đây dùng chung cho video của mọi tiệm. Máy chọn bài theo kiểu video và theo kênh đăng, và đổi bài qua từng video. Video nào không có bài hợp thì vẫn dùng nhạc máy tự tạo như trước.
      </p>
      {err && <div role="alert" style={{ ...card, color: 'var(--ink-bad)' }}>{err}</div>}

      <form onSubmit={add} style={card}>
        <strong style={{ fontSize: 16 }}>Thêm một bài nhạc</strong>
        <label style={lab}>File nhạc (MP3, M4A, AAC, WAV hoặc OGG, tối đa 25 MB)
          <input ref={file} type="file" accept="audio/*,.mp3,.m4a,.aac,.wav,.ogg" onChange={(e: ChangeEvent<HTMLInputElement>) => { const f = e.target.files?.[0] ?? null; setPicked(f); if (f && !name) setName(f.name.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ').slice(0, 80)); }} style={{ ...field, padding: '10px 12px' }} />
        </label>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 10 }}>
          <label style={lab}>Tên bài
            <input value={name} onChange={(e: ChangeEvent<HTMLInputElement>) => setName(e.target.value)} maxLength={80} style={field} />
          </label>
          <label style={lab}>Hợp với kiểu video
            <select value={mood} onChange={(e: ChangeEvent<HTMLSelectElement>) => setMood(e.target.value)} style={field}>{MOODS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </label>
          <label style={lab}>Lấy từ nguồn nào
            <select value={source} onChange={(e: ChangeEvent<HTMLSelectElement>) => setSource(e.target.value)} style={field}>{SOURCES.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </label>
        </div>
        <span style={{ ...hint, color: source === 'meta' ? 'var(--ink-warn)' : 'var(--c94a3b8)' }}>{srcNote}</span>
        <label style={lab}>Giấy phép (bắt buộc): dán link trang của bài nhạc, hoặc ghi tên giấy phép và dòng ghi nguồn
          <input value={license} onChange={(e: ChangeEvent<HTMLInputElement>) => setLicense(e.target.value)} maxLength={300} placeholder="https://… hoặc: CC BY 4.0 — Tên tác giả" style={field} />
        </label>
        {source !== 'meta' && (
          <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 14, lineHeight: 1.45, cursor: 'pointer', minHeight: 44 }}>
            <input type="checkbox" checked={metaOnly} onChange={(e: ChangeEvent<HTMLInputElement>) => setMetaOnly(e.target.checked)} style={{ marginTop: 3 }} />
            <span>Giấy phép của bài này chỉ cho dùng trên Facebook và Instagram</span>
          </label>
        )}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <button type="submit" disabled={busy} style={{ fontFamily: 'inherit', minHeight: 46, padding: '0 20px', borderRadius: 10, border: '1px solid transparent', background: '#4f46e5', color: '#fff', fontSize: 15, fontWeight: 700, cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1 }}>{busy ? 'Đang tải lên…' : 'Thêm vào thư viện'}</button>
          {msg && <span role="status" style={{ fontSize: 14, color: msg.ok ? 'var(--ink-good)' : 'var(--ink-bad)' }}>{msg.text}</span>}
        </div>
        <span style={hint}>Người thêm bài chịu trách nhiệm đã đọc giấy phép trên trang nguồn. Không thêm nhạc đang thịnh hành trên mạng, nhạc của ca sĩ, hay nhạc tải từ video của người khác.</span>
      </form>

      {builtin.length > 0 && (
        <section style={card}>
          <strong style={{ fontSize: 16 }}>Nhạc có sẵn của Lumio: {builtin.filter((t) => t.on).length} trên {builtin.length} bài đang bật</strong>
          <span style={hint}>Dùng được cho mọi kênh, không cần ghi nguồn. Mở từng nhóm để nghe thử; bài nào không hợp thì tạm tắt.</span>
          {GROUPS.map(([head, items]) => (
            <div key={head}>
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--c94a3b8)', padding: '10px 0 4px' }}>{head}</div>
              {items.map(([k, v]) => {
            const list = builtin.filter((t) => groupOf(t) === k);
            return list.length === 0 ? null : (
              <details key={k} style={{ borderTop: '1px solid var(--c334155)' }}>
                <summary style={{ minHeight: 44, display: 'flex', alignItems: 'center', cursor: 'pointer', fontSize: 14, fontWeight: 600 }}>{v} · {list.length} bài ▾</summary>
                {list.map((t) => (
                  <div key={t.id} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', padding: '6px 0', opacity: t.on ? 1 : 0.6 }}>
                    <span style={{ fontSize: 14, flex: '1 1 160px' }}>{t.name}{t.on ? '' : ' (đang tắt)'}</span>
                    <audio controls preload="none" src={t.url} style={{ height: 40, maxWidth: '100%', flex: '1 1 260px' }} />
                    <button type="button" onClick={() => void toggle(t)} style={ghost}>{t.on ? 'Tạm tắt' : 'Bật lại'}</button>
                  </div>
                ))}
              </details>
            );
              })}
            </div>
          ))}
        </section>
      )}

      <section style={card}>
        <strong style={{ fontSize: 16 }}>Nhạc đội Lumio đã thêm: {own.length} trên {max} bài</strong>
        {tracks && own.length === 0 && <span style={hint}>Chưa thêm bài nào. Video đang xoay vòng nhạc có sẵn của Lumio và nhạc máy tự tạo.</span>}
        {own.map((t) => (
          <div key={t.id} style={{ display: 'grid', gap: 6, paddingTop: 10, borderTop: '1px solid var(--c334155)', opacity: t.on ? 1 : 0.6 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 12px', alignItems: 'baseline' }}>
              <strong style={{ fontSize: 15 }}>{t.name}</strong>
              <span style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{label(MOODS, t.mood)} · {label(SOURCES, t.source)}</span>
              {t.metaOnly && <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-warn)', border: '1px solid var(--ink-warn)', borderRadius: 999, padding: '2px 9px' }}>Chỉ Facebook, Instagram</span>}
              {!t.on && <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--c94a3b8)', border: '1px solid var(--c94a3b8)', borderRadius: 999, padding: '2px 9px' }}>Đang tắt</span>}
            </div>
            <span style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--c94a3b8)', overflowWrap: 'anywhere' }}>Giấy phép: {t.license} · thêm bởi {t.addedBy || 'đội Lumio'}{t.addedAt ? ` ngày ${new Date(t.addedAt).toLocaleDateString('vi-VN')}` : ''}</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              <audio controls preload="none" src={t.url} style={{ height: 40, maxWidth: '100%', flex: '1 1 260px' }} />
              <button type="button" onClick={() => void toggle(t)} style={ghost}>{t.on ? 'Tạm tắt' : 'Bật lại'}</button>
              <button type="button" onClick={() => void remove(t)} style={{ ...ghost, color: 'var(--ink-bad)', borderColor: ask === t.id ? 'var(--ink-bad)' : 'var(--c334155)' }}>{ask === t.id ? 'Bấm lần nữa để xoá hẳn' : 'Xoá'}</button>
            </div>
          </div>
        ))}
      </section>

      <section style={card}>
        <strong style={{ fontSize: 16 }}>Lấy nhạc miễn phí ở đâu</strong>
        {SOURCES.slice(0, 4).map(([k, v, n]) => (
          <div key={k} style={{ fontSize: 14, lineHeight: 1.5 }}><b>{v}:</b> <span style={{ color: 'var(--c94a3b8)' }}>{n}</span></div>
        ))}
        <span style={hint}>Bài chỉ đăng Facebook và Instagram: Meta Sound Collection là an toàn nhất. Bài đăng nhiều nơi: Pixabay hoặc Mixkit. Giấy phép có thể đổi, nên đọc lại trên trang nguồn mỗi lần tải bài mới.</span>
      </section>
    </main>
  );
}
