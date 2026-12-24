'use client';

/**
 * rt590 — Kho mẫu thiết kế của dự án.
 *
 * The team picks, for this salon, templates from Lumio's library (made by
 * Lumio's designers) and adds the salon's own (a picture from Canva or
 * Photoshop). On each template they mark the boxes the machine fills: the
 * photo, the headline, a short line, the shop and its booking link. Plan
 * posts are then drawn into these templates — up to three versions to pick
 * from — and everything else on the template stays as the designer made it.
 */

import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react';
import { apiFetch, apiUploadForm } from '../lib/api';

type SlotKind = 'photo' | 'headline' | 'sub' | 'brand';
interface Slot { kind: SlotKind; x: number; y: number; w: number; h: number; color?: string; font?: 'sans' | 'serif'; align?: 'left' | 'center' | 'right'; weight?: number; upper?: boolean; radius?: number }
interface Tpl { id: string; name: string; use: string; trade: string; image: string; slots: Slot[]; source: 'lumio' | 'salon' }
interface View { trade: string; library: Tpl[]; own: Tpl[]; picked: string[]; uses: Record<string, string>; missing: string[]; canEditLibrary: boolean }

/** ink on the coloured slot chips (always a saturated colour, in both themes) */
const CHIP_INK = '#ffffff';
const KIND: Record<SlotKind, { label: string; color: string; sample: string }> = {
  photo: { label: 'Ảnh', color: '#2563eb', sample: '' },
  headline: { label: 'Tiêu đề', color: '#ea580c', sample: 'Weekday Special' },
  sub: { label: 'Chữ phụ', color: '#ea580c', sample: 'Mon – Wed only' },
  brand: { label: 'Tên tiệm + link', color: '#16a34a', sample: 'Tên tiệm · link đặt lịch' },
};

const btn = (primary: boolean, disabled = false): CSSProperties => ({
  minHeight: 40, padding: '0 14px', borderRadius: 9, fontSize: 14, fontWeight: 600, fontFamily: 'inherit', cursor: disabled ? 'default' : 'pointer',
  border: `1px solid ${primary ? '#4f46e5' : 'var(--c334155)'}`, background: primary ? '#4f46e5' : 'transparent', color: primary ? '#fff' : 'var(--ce2e8f0)', opacity: disabled ? 0.5 : 1,
});
const label: CSSProperties = { fontSize: 12, fontWeight: 700, color: 'var(--c94a3b8)', textTransform: 'uppercase', letterSpacing: '.04em' };
const input: CSSProperties = { minHeight: 40, borderRadius: 9, border: '1px solid var(--c334155)', background: 'var(--c0f172a)', color: 'var(--cf1f5f9)', padding: '0 10px', fontSize: 14, fontFamily: 'inherit' };

/** A template with its boxes drawn over it (and sample words), for the shelves and the editor. */
function Preview({ t, slots, children }: { t: { image: string }; slots: Slot[]; children?: React.ReactNode }) {
  return (
    <div style={{ position: 'relative', width: '100%', aspectRatio: '4 / 5', borderRadius: 8, overflow: 'hidden', background: 'var(--c1e293b)' }}>
      <img src={t.image} alt="" draggable={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', userSelect: 'none' }} />
      {slots.map((s, i) => (
        <div key={i} style={{ position: 'absolute', left: `${s.x * 100}%`, top: `${s.y * 100}%`, width: `${s.w * 100}%`, height: `${s.h * 100}%`, border: `2px dashed ${KIND[s.kind].color}`, borderRadius: 3, boxSizing: 'border-box', pointerEvents: 'none' }}>
          <span style={{ position: 'absolute', top: 0, left: 0, background: KIND[s.kind].color, color: CHIP_INK, fontSize: 11, fontWeight: 700, padding: '1px 5px' }}>{KIND[s.kind].label}</span>
        </div>
      ))}
      {children}
    </div>
  );
}

function Editor({ start, uses, canLibrary, trade, onSave, onCancel }: {
  start: Tpl; uses: Record<string, string>; canLibrary: boolean; trade: string;
  onSave: (t: Tpl, library: boolean) => Promise<void>; onCancel: () => void;
}) {
  const [t, setT] = useState<Tpl>(start);
  const [kind, setKind] = useState<SlotKind>('photo');
  const [drag, setDrag] = useState<{ x: number; y: number; cx: number; cy: number } | null>(null);
  const [toLib, setToLib] = useState(start.source === 'lumio');
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const pos = (e: RPointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    return { x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) };
  };
  const down = (e: RPointerEvent) => { const p = pos(e); (e.target as HTMLElement).setPointerCapture?.(e.pointerId); setDrag({ x: p.x, y: p.y, cx: p.x, cy: p.y }); };
  const move = (e: RPointerEvent) => { if (drag) { const p = pos(e); setDrag({ ...drag, cx: p.x, cy: p.y }); } };
  const up = () => {
    if (!drag) return;
    const x = Math.min(drag.x, drag.cx), y = Math.min(drag.y, drag.cy), w = Math.abs(drag.cx - drag.x), h = Math.abs(drag.cy - drag.y);
    setDrag(null);
    if (w < 0.04 || h < 0.03) return;
    const s: Slot = { kind, x, y, w, h, ...(kind === 'photo' ? {} : { color: '#111111', font: kind === 'headline' ? 'serif' : 'sans', align: 'center' }) };
    setT({ ...t, slots: [...t.slots, s] });
  };
  const patch = (i: number, p: Partial<Slot>) => setT({ ...t, slots: t.slots.map((s, j) => (j === i ? { ...s, ...p } : s)) });
  const ok = t.slots.some((s) => s.kind === 'photo' || s.kind === 'headline');

  return (
    <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', alignItems: 'flex-start' }}>
      <div style={{ flex: '0 1 420px', minWidth: 0, display: 'grid', gap: 8 }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {(Object.keys(KIND) as SlotKind[]).map((k) => (
            <button key={k} type="button" onClick={() => setKind(k)} style={{ ...btn(false), borderColor: KIND[k].color, background: kind === k ? KIND[k].color : 'transparent', color: kind === k ? '#fff' : 'var(--ce2e8f0)' }}>+ {KIND[k].label}</button>
          ))}
        </div>
        <div style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>Chọn loại vùng rồi kéo một khung lên mẫu.</div>
        <div ref={box} onPointerDown={down} onPointerMove={move} onPointerUp={up} style={{ touchAction: 'none', cursor: 'crosshair' }}>
          <Preview t={t} slots={t.slots}>
            {drag && (
              <div style={{ position: 'absolute', left: `${Math.min(drag.x, drag.cx) * 100}%`, top: `${Math.min(drag.y, drag.cy) * 100}%`, width: `${Math.abs(drag.cx - drag.x) * 100}%`, height: `${Math.abs(drag.cy - drag.y) * 100}%`, border: `2px solid ${KIND[kind].color}`, background: 'rgba(255,255,255,.15)' }} />
            )}
          </Preview>
        </div>
      </div>

      <div style={{ flex: '1 1 320px', minWidth: 0, display: 'grid', gap: 14 }}>
        <label style={{ display: 'grid', gap: 4 }}>
          <span style={label}>Tên mẫu</span>
          <input value={t.name} maxLength={60} onChange={(e) => setT({ ...t, name: e.target.value })} style={input} />
        </label>
        <label style={{ display: 'grid', gap: 4 }}>
          <span style={label}>Dùng cho chủ đề</span>
          <select value={t.use} onChange={(e) => setT({ ...t, use: e.target.value })} style={input}>
            {Object.entries(uses).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>

        <div style={{ display: 'grid', gap: 6 }}>
          <span style={label}>Các vùng ({t.slots.length})</span>
          {t.slots.length === 0 && <div style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>Chưa có vùng nào. Cần ít nhất một vùng Ảnh hoặc Tiêu đề.</div>}
          {t.slots.map((s, i) => (
            <div key={i} style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', padding: 8, borderRadius: 9, border: '1px solid var(--c334155)' }}>
              <span style={{ width: 12, height: 12, borderRadius: 3, background: KIND[s.kind].color }} />
              <b style={{ fontSize: 13, color: 'var(--cf1f5f9)', minWidth: 90 }}>{KIND[s.kind].label}</b>
              {s.kind === 'photo' ? (
                <label style={{ fontSize: 12, color: 'var(--c94a3b8)', display: 'flex', gap: 4, alignItems: 'center' }}>
                  Bo góc
                  <select value={String(s.radius ?? 0)} onChange={(e) => patch(i, { radius: Number(e.target.value) })} style={{ ...input, minHeight: 32 }}>
                    <option value="0">Vuông</option><option value="0.05">Nhẹ</option><option value="0.5">Tròn</option>
                  </select>
                </label>
              ) : (
                <>
                  <input type="color" aria-label="Màu chữ" value={s.color ?? '#111111'} onChange={(e) => patch(i, { color: e.target.value })} style={{ width: 36, height: 32, border: 0, background: 'none', padding: 0 }} />
                  <select aria-label="Font" value={s.font ?? 'sans'} onChange={(e) => patch(i, { font: e.target.value as 'sans' | 'serif' })} style={{ ...input, minHeight: 32 }}>
                    <option value="serif">Có chân</option><option value="sans">Không chân</option>
                  </select>
                  <select aria-label="Canh lề" value={s.align ?? 'center'} onChange={(e) => patch(i, { align: e.target.value as 'left' | 'center' | 'right' })} style={{ ...input, minHeight: 32 }}>
                    <option value="left">Trái</option><option value="center">Giữa</option><option value="right">Phải</option>
                  </select>
                  <label style={{ fontSize: 12, color: 'var(--c94a3b8)', display: 'flex', gap: 4, alignItems: 'center' }}>
                    <input type="checkbox" checked={!!s.upper} onChange={(e) => patch(i, { upper: e.target.checked })} /> IN HOA
                  </label>
                </>
              )}
              <button type="button" onClick={() => setT({ ...t, slots: t.slots.filter((_, j) => j !== i) })} style={{ ...btn(false), minHeight: 32, marginLeft: 'auto' }}>Xoá</button>
            </div>
          ))}
        </div>

        {canLibrary && (
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14, color: 'var(--ce2e8f0)' }}>
            <input type="checkbox" checked={toLib} onChange={(e) => setToLib(e.target.checked)} />
            Lưu vào kho chung Lumio (ngành {trade || 'chung'}) thay vì kho riêng của tiệm
          </label>
        )}
        <div style={{ fontSize: 13, color: 'var(--c94a3b8)', lineHeight: 1.5 }}>Máy chỉ thay đúng các vùng đã đánh dấu. Font, màu, khung và hoạ tiết của mẫu giữ nguyên.</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" disabled={!ok || busy} onClick={async () => { setBusy(true); try { await onSave({ ...t, trade: toLib ? (t.trade || trade) : t.trade }, toLib); } finally { setBusy(false); } }} style={btn(true, !ok || busy)}>
            {busy ? 'Đang lưu…' : 'Lưu mẫu'}
          </button>
          <button type="button" onClick={onCancel} style={btn(false)}>Huỷ</button>
        </div>
      </div>
    </div>
  );
}

export function DesignTemplates({ token }: { token: string | null }) {
  const [v, setV] = useState<View | null>(null);
  const [err, setErr] = useState('');
  const [tab, setTab] = useState('all');
  const [editing, setEditing] = useState<Tpl | null>(null);
  const [upMsg, setUpMsg] = useState('');
  const file = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try { setV(await apiFetch<View>('/content/design-templates', { token })); setErr(''); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Chưa tải được kho mẫu'); }
  }, [token]);
  useEffect(() => { void load(); }, [load]);

  const act = async (fn: () => Promise<View>) => { try { setV(await fn()); setErr(''); } catch (e) { setErr(e instanceof Error ? e.message : 'Chưa làm được'); } };
  const upload = async (f: File | undefined) => {
    if (!f) return;
    setUpMsg('Đang tải mẫu lên…');
    try {
      const fd = new FormData(); fd.append('file', f, f.name);
      const up = await apiUploadForm<{ url: string }>('/uploads/post-image', fd, token);
      setEditing({ id: '', name: f.name.replace(/\.[^.]+$/, '').slice(0, 60), use: 'any', trade: '', image: up.url, slots: [], source: 'salon' });
      setUpMsg('');
    } catch (e) { setUpMsg(e instanceof Error ? e.message : 'Chưa tải được mẫu'); }
    finally { if (file.current) file.current.value = ''; }
  };

  if (!v) return <div style={{ fontSize: 14, color: err ? 'var(--ink-bad)' : 'var(--c94a3b8)' }}>{err || 'Đang tải kho mẫu…'}</div>;

  if (editing) {
    return (
      <Editor start={editing} uses={v.uses} canLibrary={v.canEditLibrary} trade={v.trade}
        onCancel={() => setEditing(null)}
        onSave={async (t, library) => { await act(() => apiFetch<View>('/content/design-templates', { method: 'POST', token, body: { template: t, library } })); setEditing(null); }} />
    );
  }

  const picked = new Set(v.picked);
  const shelf = [...v.own.map((t) => ({ ...t, mine: true })), ...v.library.map((t) => ({ ...t, mine: false }))].filter((t) => tab === 'all' || t.use === tab);
  const chosenCount = v.own.length + v.library.filter((t) => picked.has(t.id)).length;

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div style={{ display: 'grid', gap: 4, minWidth: 0, maxWidth: 640 }}>
          <div style={{ fontSize: 15, color: 'var(--c94a3b8)', lineHeight: 1.5 }}>
            Chọn mẫu cho tiệm này. Bài theo Plan được máy dựng vào đúng những mẫu đã chọn (tối đa 3 phương án mỗi bài để nhân viên chọn), đổi vòng để feed không lặp.
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => void upload(e.target.files?.[0])} />
          <button type="button" onClick={() => file.current?.click()} style={btn(true)}>Tải mẫu lên (PNG 4:5)</button>
        </div>
      </div>
      {upMsg && <div style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{upMsg}</div>}
      {err && <div style={{ fontSize: 13, color: 'var(--ink-bad)' }}>{err}</div>}

      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 14, color: 'var(--ce2e8f0)' }}>
        <span><b>{chosenCount}</b> mẫu đang dùng cho tiệm</span>
        <span><b>{v.own.length}</b> mẫu riêng của tiệm</span>
        {v.missing.length > 0 && <span style={{ color: 'var(--ink-warn, #b45309)' }}>Chủ đề chưa có mẫu: {v.missing.map((m) => v.uses[m]).join(', ')}</span>}
      </div>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {[['all', 'Tất cả'], ...Object.entries(v.uses)].map(([k, l]) => (
          <button key={k} type="button" onClick={() => setTab(k)} style={{ ...btn(tab === k), minHeight: 36, borderRadius: 999 }}>{l}</button>
        ))}
      </div>

      {shelf.length === 0 ? (
        <div style={{ fontSize: 14, color: 'var(--c94a3b8)', lineHeight: 1.6 }}>
          Chưa có mẫu ở mục này. {v.canEditLibrary ? 'Tải mẫu của designer lên và tick "Lưu vào kho chung Lumio" để các tiệm cùng ngành chọn được.' : 'Tải mẫu của tiệm lên, hoặc nhờ team Lumio thêm mẫu vào kho chung.'}
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: 14 }}>
          {shelf.map((t) => {
            const on = t.mine || picked.has(t.id);
            return (
              <div key={`${t.mine ? 'o' : 'l'}-${t.id}`} style={{ display: 'grid', gap: 8, padding: 8, borderRadius: 12, border: `2px solid ${on ? '#4f46e5' : 'var(--c334155)'}` }}>
                <Preview t={t} slots={t.slots} />
                <div style={{ display: 'grid', gap: 2 }}>
                  <b style={{ fontSize: 14, color: 'var(--cf1f5f9)' }}>{t.name}</b>
                  <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{v.uses[t.use] ?? t.use} · {t.mine ? 'Mẫu của tiệm' : `Lumio${t.trade ? ` · ${t.trade}` : ''}`}</span>
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {!t.mine && (
                    <button type="button" onClick={() => void act(() => apiFetch<View>('/content/design-templates/pick', { method: 'POST', token, body: { id: t.id, on: !on } }))} style={{ ...btn(!on), flex: 1 }}>
                      {on ? 'Bỏ chọn' : 'Chọn cho tiệm'}
                    </button>
                  )}
                  {(t.mine || v.canEditLibrary) && (
                    <>
                      <button type="button" onClick={() => setEditing({ ...t, source: t.mine ? 'salon' : 'lumio' })} style={btn(false)}>Sửa</button>
                      <button type="button" onClick={() => void act(() => apiFetch<View>(`/content/design-templates/${t.id}${t.mine ? '' : '?library=1'}`, { method: 'DELETE', token }))} style={btn(false)}>Xoá</button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
