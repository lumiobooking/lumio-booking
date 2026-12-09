'use client';

/**
 * rt344 — "Mẫu đang hot" on the client's plan link. The salon looks through
 * trending videos for what it sells, taps "Làm mẫu này cho tiệm", and the Lumio
 * team gets the pick to make and post on the salon's pages.
 */
import { useCallback, useEffect, useState } from 'react';
import { ind } from '../lib/ui-industry';

export type SamplePickStatus = 'picked' | 'doing' | 'done' | 'dismissed';
export interface TrendSample {
  id: string; source: string; title: string; url: string; thumbUrl: string | null;
  durationSec: number | null; countLabel: string | null; perDayLabel: string | null; ageLabel: string | null;
  matchesService: string | null;
  pick: null | { status: SamplePickStatus; note: string; by: string };
}
export interface SampleApi {
  samples(): Promise<{ items: TrendSample[] }>;
  pickSample(id: string, name: string, note: string): Promise<unknown>;
  unpickSample(id: string): Promise<unknown>;
}

const SOURCE: Record<string, string> = { youtube: 'YouTube', instagram: 'Instagram', tiktok: 'TikTok' };
const STATE: Record<SamplePickStatus, { vi: string; en: string; ink: string }> = {
  picked: { vi: 'Đã chọn — chờ đội Lumio', en: 'Picked — waiting for the team', ink: '#8b5cf6' },
  doing: { vi: 'Đội Lumio đang làm', en: 'The team is making it', ink: 'var(--ink-warn)' },
  done: { vi: 'Đã làm xong', en: 'Done', ink: 'var(--ink-good)' },
  dismissed: { vi: 'Đội Lumio bỏ qua', en: 'Skipped by the team', ink: '#94a3b8' },
};

export function TrendSamples({ api, vi, withName, canPick = true, onLoaded }: { api: SampleApi; vi: boolean; withName: (run: (name: string) => void) => void; /** Staff accounts look; the owner picks. */ canPick?: boolean; /** rt372: how many samples there are, for a shortcut at the top of the page */ onLoaded?: (n: number, thumbs?: { url: string; views: string }[]) => void }) {
  const T = (v: string, e: string) => ind(vi ? v : e);
  const [items, setItems] = useState<TrendSample[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [all, setAll] = useState(false);

  const load = useCallback(async () => {
    try { const it = (await api.samples()).items ?? []; setItems(it); onLoaded?.(it.length, it.slice(0, 3).map((x) => ({ url: x.thumbUrl ?? '', views: x.countLabel ?? '' }))); } catch { setItems([]); onLoaded?.(0); }
  }, [api, onLoaded]);
  useEffect(() => { void load(); }, [load]);

  if (!items || items.length === 0) return null;
  const picked = items.filter((i) => i.pick && i.pick.status !== 'dismissed').length;
  const shown = all ? items : items.slice(0, 6);

  const pick = (id: string) => withName(async (name) => {
    setBusy(id); setMsg(null);
    try {
      await api.pickSample(id, name, note.trim());
      setMsg(T(`Đã gửi mẫu cho đội Lumio. Cảm ơn ${name || 'anh/chị'}!`, `Sent to the team. Thank you${name ? `, ${name}` : ''}!`));
      setOpen(null); setNote('');
    } catch (e) { setMsg(e instanceof Error ? e.message : 'error'); }
    setBusy(null); void load();
  });
  const unpick = async (id: string) => {
    setBusy(id); setMsg(null);
    try { await api.unpickSample(id); setMsg(T('Đã bỏ chọn mẫu.', 'Unpicked.')); } catch (e) { setMsg(e instanceof Error ? e.message : 'error'); }
    setBusy(null); void load();
  };

  return (
    <section aria-labelledby="trend-samples" style={{ marginTop: 22 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap', margin: '0 2px 4px' }}>
        <h2 id="trend-samples" style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>🔥 {T('Mẫu đang hot', 'Trending now')}</h2>
        {picked > 0 && <span style={{ fontSize: 12, fontWeight: 700, color: '#8b5cf6' }}>{T(`Đã chọn ${picked}`, `${picked} picked`)}</span>}
      </div>
      <p style={{ margin: '0 2px 10px', fontSize: 13, color: 'var(--c94a3b8)', lineHeight: 1.5 }}>
        {T('Video đang được xem nhiều về dịch vụ của tiệm. Anh/chị chọn mẫu ưng ý, đội Lumio sẽ làm theo phong cách đó và đăng lên trang của tiệm (bài làm xong vẫn gửi anh/chị duyệt trước khi đăng).',
          'Videos getting lots of views for what your salon offers. Pick the ones you like — the Lumio team makes one in that style for your pages, and you still approve it before it goes out.')}
      </p>
      {msg && <div role="status" style={{ marginBottom: 10, padding: '9px 12px', borderRadius: 10, fontSize: 14, background: 'var(--c151f38)', border: '1px solid var(--c334155)' }}>{msg}</div>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 180px), 1fr))', gap: 10 }}>
        {shown.map((s) => {
          const st = s.pick && STATE[s.pick.status];
          const isOpen = open === s.id;
          return (
            <article key={s.id} style={{ minWidth: 0, display: 'flex', flexDirection: 'column', background: 'var(--c151f38)', border: `1px solid ${s.pick && s.pick.status !== 'dismissed' ? '#7c3aed' : 'var(--c334155)'}`, borderRadius: 12, overflow: 'hidden' }}>
              <a href={s.url} target="_blank" rel="noopener noreferrer" style={{ position: 'relative', display: 'block', aspectRatio: '4 / 5', background: 'var(--c0f172a)' }} aria-label={T('Xem video gốc', 'Watch the original')}>
                {s.thumbUrl && <img src={s.thumbUrl} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />}
                <span style={{ position: 'absolute', left: 8, top: 8, fontSize: 11, fontWeight: 700, color: '#fff', background: 'rgba(2,6,23,.7)', borderRadius: 999, padding: '2px 8px' }}>{SOURCE[s.source] ?? s.source}</span>
                {s.countLabel && <span style={{ position: 'absolute', right: 8, bottom: 8, fontSize: 12, fontWeight: 800, color: '#fff', background: 'rgba(2,6,23,.7)', borderRadius: 8, padding: '2px 7px' }}>▶ {s.countLabel}</span>}
              </a>
              <div style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 6, flexGrow: 1 }}>
                <div style={{ fontSize: 13, fontWeight: 700, lineHeight: 1.4, overflowWrap: 'anywhere', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{s.title}</div>
                <div style={{ fontSize: 12, color: 'var(--c94a3b8)', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {s.perDayLabel && <span>{s.perDayLabel}</span>}
                  {s.ageLabel && <span>· {s.ageLabel}</span>}
                  {s.matchesService && <span style={{ color: 'var(--ink-good)', fontWeight: 700 }}>✓ {T('Tiệm có', 'You offer')}: {s.matchesService}</span>}
                </div>
                {st && <div style={{ fontSize: 12, fontWeight: 700, color: st.ink }}>● {vi ? st.vi : st.en}{s.pick?.by ? ` (${s.pick.by})` : ''}</div>}
                {s.pick?.note && <div style={{ fontSize: 12, color: 'var(--ccbd5e1)', overflowWrap: 'anywhere' }}>“{s.pick.note}”</div>}
                <span style={{ flexGrow: 1 }} />
                {!canPick ? null : isOpen ? (
                  <>
                    <label htmlFor={`note-${s.id}`} style={{ fontSize: 11, fontWeight: 700, letterSpacing: 0.5, color: 'var(--c94a3b8)' }}>{T('DẶN THÊM (KHÔNG BẮT BUỘC)', 'NOTE (OPTIONAL)')}</label>
                    <textarea id={`note-${s.id}`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={3}
                      placeholder={T('VD: làm màu đỏ nhung, quay ở tiệm mình', 'e.g. in red velvet, filmed at our salon')}
                      style={{ font: 'inherit', fontSize: 16, borderRadius: 10, border: '1px solid var(--c334155)', background: 'var(--c0f172a)', color: 'var(--ce2e8f0)', padding: 8, resize: 'vertical' }} />
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button type="button" onClick={() => setOpen(null)} style={{ ...BTN, flex: 1, background: 'transparent', color: 'var(--c94a3b8)', border: '1px solid var(--c334155)' }}>{T('Thôi', 'Back')}</button>
                      <button type="button" disabled={busy !== null} onClick={() => pick(s.id)} style={{ ...BTN, flex: 2, background: '#7c3aed', color: '#fff', border: 'none', opacity: busy ? 0.6 : 1 }}>
                        {busy === s.id ? T('Đang gửi…', 'Sending…') : T('Gửi cho đội Lumio', 'Send to the team')}
                      </button>
                    </div>
                  </>
                ) : !s.pick || s.pick.status === 'dismissed' || s.pick.status === 'done' ? (
                  <button type="button" onClick={() => { setOpen(s.id); setNote(''); }} style={{ ...BTN, background: '#7c3aed', color: '#fff', border: 'none' }}>
                    ✓ {s.pick?.status === 'done' ? T('Làm thêm mẫu này', 'Make another like this') : T('Làm mẫu này cho tiệm', 'Make this for my salon')}
                  </button>
                ) : s.pick.status === 'picked' ? (
                  <button type="button" disabled={busy !== null} onClick={() => void unpick(s.id)} style={{ ...BTN, background: 'transparent', color: 'var(--c94a3b8)', border: '1px solid var(--c334155)' }}>
                    {busy === s.id ? T('Đang bỏ…', 'Removing…') : T('Bỏ chọn', 'Unpick')}
                  </button>
                ) : null}
              </div>
            </article>
          );
        })}
      </div>
      {items.length > 6 && (
        <button type="button" onClick={() => setAll((v) => !v)} style={{ ...BTN, marginTop: 10, width: '100%', background: 'transparent', color: 'var(--ce2e8f0)', border: '1px solid var(--c334155)' }}>
          {all ? T('Thu gọn', 'Show fewer') : T(`Xem thêm ${items.length - 6} mẫu`, `Show ${items.length - 6} more`)}
        </button>
      )}
    </section>
  );
}

const BTN: React.CSSProperties = { fontFamily: 'inherit', cursor: 'pointer', borderRadius: 10, fontSize: 14, fontWeight: 800, minHeight: 44, padding: '0 12px', boxSizing: 'border-box' };
