'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DiscountField } from '../../../components/DiscountField';
import { badgeText, discountBody, kindOf, onSale, salePrice, type DiscountKind } from '../../../lib/discount';
import { SalonShell } from '../../../components/SalonShell';
import { useAuth } from '../../../lib/auth';
import { apiFetch } from '../../../lib/api';
import { ui, formatPrice, toMinorUnits, fromMinorUnits, priceInputStep } from '../../../lib/ui';
import { useLang, tr } from '../../../lib/i18n';
import { MenuImport, TemplateLinks, downloadMenuTemplate } from '../../../components/MenuTableImport';
import { compressImageToFit } from '../../../lib/image';
import { useBulkSelect, BulkBar, BulkAllBox, BulkRowBox, runBulkDelete } from '../../../components/BulkDelete';
import { MenuOptionsEditor, type OptionGroupDraft } from '../../../components/MenuOptionsEditor';
import { MenuStockLinks } from '../../../components/MenuStockLinks';
import { linkLabel, type SupplyLite } from '../../../lib/stock-links';
import { currencySymbolFor } from '../../../lib/money';
import { useIsMobile } from '../../../lib/responsive';
import { foldText } from '../../../lib/menu-nav';
import { MenuCategoryManager, type MenuCategories } from '../../../components/MenuCategoryManager';

interface Item { id: string; name: string; category: string | null; priceCents: number; discountPercent?: number; discountCents?: number; currency: string; description: string | null; imageUrl: string | null; isActive: boolean; sortOrder: number; options?: unknown[]; stockLinks?: unknown[] }


function MenuThumb({ url, onSet, onClear }: { url: string | null; onSet: (dataUrl: string) => void; onClear: () => void }) {
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const has = !!url && (url.startsWith('http') || url.startsWith('data:') || url.startsWith('/'));
  async function pick(f?: File | null) {
    if (!f) return;
    setBusy(true);
    try { const d = await compressImageToFit(f, { maxSide: 800, square: true, quality: 0.82, maxChars: 130_000 }); onSet(d); }
    catch { /* ignore */ } finally { setBusy(false); }
  }
  return (
    <div style={{ position: 'relative', flexShrink: 0 }}>
      <button type="button" onClick={() => inputRef.current?.click()} title="Upload dish photo"
        style={{ width: 48, height: 48, borderRadius: 10, border: '1px solid var(--c334155)', color: 'var(--c64748b)', cursor: 'pointer', display: 'grid', placeItems: 'center', overflow: 'hidden', padding: 0, fontSize: 18,
          background: has ? `var(--c0f172a) center/cover no-repeat url(${url})` : 'var(--c0f172a)' }}>
        {!has && (busy ? '…' : '📷')}
      </button>
      {has && <button type="button" onClick={onClear} title="Remove photo" style={{ position: 'absolute', top: -6, right: -6, width: 18, height: 18, borderRadius: '50%', border: 'none', background: '#ef4444', color: '#fff', fontSize: 11, cursor: 'pointer', lineHeight: 1 }}>×</button>}
      <input ref={inputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => pick(e.target.files?.[0])} />
    </div>
  );
}

/** Dishes with no category. */
const OTHER = '—';
/** A real category name, or '' for "Tất cả" and for "Khác" (no category). */
const realCat = (c: string) => (c && c !== '__all' && c !== OTHER ? c : '');
/** What the owner reads for the no-category group. */
const catLabel = (c: string, vi: boolean) => (c === OTHER ? (vi ? 'Khác' : 'Other') : c);

export default function MenuPage() {
  return <SalonShell><Inner /></SalonShell>;
}

function Inner() {
  const { token } = useAuth();
  const { lang } = useLang();
  const t = (k: string) => tr(k, lang);
  const [items, setItems] = useState<Item[]>([]);
  // Prices are in the restaurant's own currency (Settings), never a label
  // copied from the first dish: a đồng restaurant typing 85000 means 85.000 đ.
  const [pageCurrency, setPageCurrency] = useState('USD');
  // "Nhập thực đơn từ Excel": template, upload, check, import (MenuTableImport).
  const [showImport, setShowImport] = useState(false);
  const [optionsFor, setOptionsFor] = useState<Item | null>(null);
  const [saleFor, setSaleFor] = useState<Item | null>(null);
  // rt305: "Trừ kho" — the dish's supplies, and the salon's Kho vật tư to pick from.
  const [stockFor, setStockFor] = useState<Item | null>(null);
  const [supplies, setSupplies] = useState<SupplyLite[]>([]);
  useEffect(() => { if (token) apiFetch<SupplyLite[]>('/supplies', { token }).then((r) => setSupplies(Array.isArray(r) ? r.filter((x) => x.isActive !== false) : [])).catch(() => setSupplies([])); }, [token]);
  const vi = lang === 'vi';
  const sym = currencySymbolFor(pageCurrency);
  const [err, setErr] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', category: '', price: '', description: '' });
  const [busy, setBusy] = useState(false);
  // Opens on "Tất cả": nothing is pre-chosen for the owner (it used to jump to the FIRST category).
  const [activeCat, setActiveCat] = useState<string>('__all');
  // The category list (Danh mục): order, and categories with no dish yet.
  const [catData, setCatData] = useState<MenuCategories>({ categories: [], uncategorized: 0 });
  const [showCats, setShowCats] = useState(false);
  // Many categories: a side list on a wide screen, one dropdown on a phone, and a search over every dish.
  const narrow = useIsMobile(900);
  const [q, setQ] = useState('');

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const [list, settings, catList] = await Promise.all([
        apiFetch<Item[]>('/menu-items', { token }),
        apiFetch<{ booking?: { currency?: string } }>('/settings', { token }).catch(() => null),
        apiFetch<MenuCategories>('/menu-items/categories', { token }).catch(() => null),
      ]);
      setItems(list);
      if (catList) setCatData(catList);
      setPageCurrency(settings?.booking?.currency || list[0]?.currency || 'USD');
    }
    catch (e) { setErr(e instanceof Error ? e.message : (vi ? 'Không tải được thực đơn' : 'Failed to load')); }
  }, [token]);
  useEffect(() => { load(); }, [load]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) return;
    setBusy(true); setErr(null);
    try {
      await apiFetch('/menu-items', {
        method: 'POST', token,
        body: {
          name: form.name.trim(),
          // Only the category written in the box (picking one on the left fills
          // the box, visibly). An empty box = no category = "Khác". It used to
          // fall back silently to the category selected on the left — and the
          // page opened on the FIRST category — so dishes the owner left blank
          // kept landing in a category they never chose.
          category: form.category.trim() || undefined,
          priceCents: toMinorUnits(form.price, pageCurrency),
          description: form.description.trim() || undefined,
        },
      });
      // Next dish: the box keeps the category picked on the left (visible, can be cleared).
      setForm({ name: '', category: realCat(activeCat), price: '', description: '' });
      await load();
    } catch (e2) { setErr(e2 instanceof Error ? e2.message : (vi ? 'Không lưu được' : 'Failed')); }
    finally { setBusy(false); }
  }
  async function patch(id: string, data: Record<string, unknown>) {
    try { await apiFetch(`/menu-items/${id}`, { method: 'PATCH', token, body: data }); await load(); }
    catch (e) { setErr(e instanceof Error ? e.message : (vi ? 'Không lưu được' : 'Failed')); }
  }
  async function remove(id: string) {
    try { await apiFetch(`/menu-items/${id}`, { method: 'DELETE', token }); await load(); }
    catch (e) { setErr(e instanceof Error ? e.message : (vi ? 'Không lưu được' : 'Failed')); }
  }
  async function clearAll() {
    const n = items.length;
    const ok = window.confirm(lang === 'vi'
      ? `Xoá TẤT CẢ ${n} món trong menu của tiệm này? Không thể hoàn tác — dùng để dọn menu bị import nhầm rồi import lại file đúng.`
      : `Delete ALL ${n} menu items for this restaurant? This cannot be undone — use it to clear a wrong import, then import the correct file.`);
    if (!ok) return;
    setBusy(true); setErr(null);
    try { await apiFetch('/menu-items', { method: 'DELETE', token }); await load(); }
    catch (e) { setErr(e instanceof Error ? e.message : (vi ? 'Không lưu được' : 'Failed')); }
    finally { setBusy(false); }
  }

  const grouped = useMemo(() => {
    // The owner's categories in order (empty ones too), then dishes with none ("Khác").
    const key = (c: string | null | undefined) => String(c ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
    const m = new Map<string, Item[]>();
    for (const c of catData.categories) m.set(c.name, []);
    for (const it of items) {
      const hit = it.category ? [...m.keys()].find((k) => key(k) === key(it.category)) : undefined;
      const k = hit ?? (it.category?.trim() || OTHER);
      const a = m.get(k) ?? []; a.push(it); m.set(k, a);
    }
    const other = m.get(OTHER);
    if (other) { m.delete(OTHER); if (other.length) m.set(OTHER, other); }
    return Array.from(m.entries());
  }, [items, catData]);
  const cats = useMemo(() => grouped.map(([c]) => c), [grouped]);
  useEffect(() => { if (activeCat !== '__all' && !cats.includes(activeCat)) setActiveCat('__all'); }, [cats, activeCat]);
  const query = foldText(q);
  // Searching looks through the whole menu, whatever category is picked.
  const shownGroups = query
    ? grouped.map(([c, list]) => [c, list.filter((it) => foldText(`${it.name} ${it.description ?? ''}`).includes(query))] as [string, Item[]]).filter(([, list]) => list.length)
    : activeCat === '__all' ? grouped : grouped.filter(([c]) => c === activeCat);
  const showHeads = !!query || activeCat === '__all';
  const shownIds = shownGroups.flatMap(([, list]) => list.map((it) => it.id));
  const bulk = useBulkSelect(shownIds);
  const catRow = (on: boolean): React.CSSProperties => ({
    display: 'flex', alignItems: 'center', gap: 8, width: '100%', textAlign: 'left', padding: '8px 10px', borderRadius: 8, border: 'none',
    background: on ? 'rgba(99,102,241,.16)' : 'transparent', color: on ? 'var(--ink-link)' : 'var(--ccbd5e1)', fontSize: 13.5, fontWeight: on ? 700 : 500, cursor: 'pointer',
  });
  const countPill = (n: number, on: boolean) => (
    <span style={{ marginLeft: 'auto', flexShrink: 0, fontSize: 11.5, fontWeight: 700, padding: '1px 7px', borderRadius: 999, background: on ? '#6366f1' : 'var(--c1e293b)', color: on ? '#fff' : 'var(--c94a3b8)' }}>{n}</span>
  );
  // Picking a category on the left also writes it in the new-dish box, where the owner can see and clear it.
  const pickCat = (c: string) => { setActiveCat(c); setQ(''); setForm((f) => ({ ...f, category: realCat(c) })); };

  return (
    <section style={{ maxWidth: 1120 }}>
      <h1 style={{ fontSize: 22, margin: '0 0 4px' }}>{t('mn.title')}</h1>
      <p style={{ color: 'var(--c94a3b8)', fontSize: 14, marginTop: 0 }}>{t('mn.subtitle')}</p>
      {err && <div style={ui.banner}>{err}</div>}

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
        <button type="button" onClick={() => setShowImport((x) => !x)} aria-expanded={showImport}
          style={ui.primaryBtn}>
          ⇪ {lang === 'vi' ? 'Nhập thực đơn từ Excel' : 'Import menu from Excel'}
        </button>
        <TemplateLinks vi={vi} label={vi ? 'Tải file mẫu thực đơn' : 'Menu template'}
          onXlsx={() => downloadMenuTemplate(vi, pageCurrency, 'xlsx')} onCsv={() => downloadMenuTemplate(vi, pageCurrency, 'csv')} />
      </div>
      {showImport && token && (
        <MenuImport token={token} vi={lang === 'vi'} currency={pageCurrency} existing={items} onDone={() => { void load(); }} onClose={() => setShowImport(false)} />
      )}

      {items.length > 0 && (
        <div style={{ marginTop: -6, marginBottom: 12 }}>
          <button onClick={clearAll} disabled={busy} style={{ padding: '7px 12px', borderRadius: 8, border: '1px solid #ef4444', background: 'transparent', color: 'var(--cf87171)', fontSize: 13, cursor: 'pointer' }}>
            {lang === 'vi' ? `Xoá tất cả ${items.length} món` : `Delete all ${items.length} items`}
          </button>
          <span style={{ fontSize: 11.5, color: 'var(--c64748b)', marginLeft: 10 }}>{lang === 'vi' ? 'dùng khi import nhầm file' : 'use if you imported the wrong file'}</span>
        </div>
      )}

      <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 10 }}>
        <button type="button" onClick={() => setShowCats((x) => !x)} aria-expanded={showCats}
          style={{ ...ui.primaryBtn, background: 'transparent', border: '1px solid #6366f1', color: 'var(--ink-link)' }}>
          🗂 {vi ? `Danh mục (${catData.categories.length})` : `Categories (${catData.categories.length})`} · {vi ? 'tạo / sắp xếp' : 'add / order'}
        </button>
      </div>
      {showCats && (
        <MenuCategoryManager vi={vi} token={token} data={catData} onClose={() => setShowCats(false)}
          onChanged={(d) => { setCatData(d); void load(); }} />
      )}

      <form onSubmit={add} style={{ ...ui.card, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <label style={{ flex: '2 1 160px' }}><span style={ui.label}>{t('mn.name')}</span>
          <input style={ui.input} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Phở tái" /></label>
        <label style={{ flex: '1 1 120px' }}><span style={ui.label}>{t('mn.category')}</span>
          <input style={ui.input} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="Phở" list="mn-cats" />
          <datalist id="mn-cats">{Array.from(new Set([...catData.categories.map((c) => c.name), ...items.map((i) => i.category).filter(Boolean) as string[]])).map((c) => <option key={c} value={c} />)}</datalist></label>
        <label style={{ flex: '0 1 90px' }}><span style={ui.label}>{t('mn.price')} ({sym})</span>
          <input style={ui.input} type="number" min={0} step={priceInputStep(pageCurrency)} value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} placeholder={pageCurrency === 'VND' ? '85000' : '14'} /></label>
        <label style={{ flex: '3 1 200px' }}><span style={ui.label}>{t('mn.desc')}</span>
          <input style={ui.input} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder={vi ? 'Phở bò tái, nước dùng hầm xương' : 'Rare beef pho'} /></label>
        <button type="submit" disabled={busy} style={ui.primaryBtn}>{t('mn.add')}</button>
      </form>

      {items.length === 0 && <p style={{ color: 'var(--c64748b)', fontSize: 14, marginTop: 16 }}>{t('mn.empty')}</p>}

      {(items.length > 0 || catData.categories.length > 0) && (
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', margin: '18px 0 12px' }}>
          {narrow && grouped.length > 0 && (
            <select value={activeCat} onChange={(e) => pickCat(e.target.value)} aria-label={vi ? 'Danh mục' : 'Category'}
              style={{ ...ui.input, flex: '1 1 200px', fontWeight: 600 }}>
              <option value="__all">{vi ? 'Tất cả danh mục' : 'All categories'} ({items.length})</option>
              {grouped.map(([cat, list]) => <option key={cat} value={cat}>{catLabel(cat, vi)} ({list.length})</option>)}
            </select>
          )}
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={vi ? `🔍 Tìm trong ${items.length} món…` : `🔍 Search ${items.length} dishes…`}
            style={{ ...ui.input, flex: '1 1 220px', maxWidth: narrow ? undefined : 360 }} />
          {query && <span style={{ fontSize: 12.5, color: 'var(--c94a3b8)' }}>{shownGroups.reduce((n, [, l]) => n + l.length, 0)} {vi ? 'món khớp' : 'match'}</span>}
        </div>
      )}

      <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>
      {!narrow && grouped.length > 0 && (
        <nav aria-label={vi ? 'Danh mục' : 'Categories'} style={{ width: 230, flexShrink: 0, position: 'sticky', top: 12, maxHeight: 'calc(100vh - 120px)', overflowY: 'auto', border: '1px solid var(--c334155)', borderRadius: 12, padding: 6, background: 'var(--c0f172a)' }}>
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: 0.5, textTransform: 'uppercase', color: 'var(--c64748b)', padding: '6px 10px 4px' }}>{vi ? `Danh mục · ${grouped.length}` : `Categories · ${grouped.length}`}</div>
          <button type="button" onClick={() => pickCat('__all')} style={catRow(!query && activeCat === '__all')}>
            <span>{vi ? 'Tất cả' : 'All'}</span>{countPill(items.length, !query && activeCat === '__all')}
          </button>
          {grouped.map(([cat, list]) => {
            const on = !query && activeCat === cat;
            return (
              <button key={cat} type="button" onClick={() => pickCat(cat)} title={cat} style={catRow(on)}>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{catLabel(cat, vi)}</span>{countPill(list.length, on)}
              </button>
            );
          })}
        </nav>
      )}
      <div style={{ flex: 1, minWidth: 0 }}>
      {shownIds.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, color: 'var(--c94a3b8)', cursor: 'pointer' }}>
            <BulkAllBox on={bulk.allOn} onChange={bulk.toggleAll} />
            {tr('bulk.selectAll', lang)}
          </label>
        </div>
      )}
      <BulkBar count={bulk.count} ids={bulk.sel} onClear={bulk.clear} onDelete={(ids) => runBulkDelete(ids, (id) => apiFetch(`/menu-items/${id}`, { method: 'DELETE', token }), load)} />

      {shownGroups.map(([cat, list]) => (
        <div key={cat} style={{ marginTop: 4 }}>
          {showHeads && <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--c818cf8)', textTransform: 'uppercase', letterSpacing: 0.4, margin: '14px 0 6px' }}>{catLabel(cat, vi)} <span style={{ color: 'var(--ink-faint)' }}>· {list.length}</span></div>}
          {list.length === 0 && <div style={{ fontSize: 13, color: 'var(--c94a3b8)', padding: '10px 0' }}>{vi ? `“${cat}” chưa có món. Thêm món ở ô bên trên — món mới tự vào danh mục đang chọn.` : `“${cat}” has no dishes yet. Add one above — it goes into the selected category.`}</div>}
          {!showHeads && <div style={{ fontSize: 17, fontWeight: 700, margin: '4px 0 8px' }}>{cat} <span style={{ fontSize: 13, color: 'var(--c94a3b8)', fontWeight: 500 }}>· {list.length} {vi ? 'món' : 'dishes'}</span></div>}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {list.map((it) => (
              <div key={it.id} style={{ ...ui.card, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', padding: 10, opacity: it.isActive ? 1 : 0.5, borderColor: bulk.has(it.id) ? '#4338ca' : undefined, background: bulk.has(it.id) ? 'var(--c1e1b4b)' : undefined }}>
                <BulkRowBox on={bulk.has(it.id)} onChange={() => bulk.toggle(it.id)} />
                <MenuThumb url={it.imageUrl} onSet={(d) => patch(it.id, { imageUrl: d })} onClear={() => patch(it.id, { imageUrl: '' })} />
                <input style={{ ...ui.input, flex: '2 1 150px', minWidth: 120 }} value={it.name}
                  onChange={(e) => setItems((xs) => xs.map((x) => (x.id === it.id ? { ...x, name: e.target.value } : x)))}
                  onBlur={(e) => patch(it.id, { name: e.target.value })} />
                {/* rt258: a picker that saves on the spot. The typed box moved the dish to
                    another group on every keystroke, the box was rebuilt and its blur (the
                    save) never ran, so after F5 the dish was back where it was. */}
                <select style={{ ...ui.input, width: 170 }} value={it.category ?? ''} title={it.category ?? ''} aria-label={t('mn.category')}
                  onChange={(e) => {
                    let next = e.target.value;
                    if (next === '__new') {
                      const typed = window.prompt(vi ? 'Tên danh mục mới' : 'New category name', '');
                      if (!typed || !typed.trim()) return;
                      next = typed.trim();
                    }
                    setItems((xs) => xs.map((x) => (x.id === it.id ? { ...x, category: next || null } : x)));
                    void patch(it.id, { category: next });
                  }}>
                  <option value="">{vi ? '— Khác (chưa có danh mục)' : '— Other (no category)'}</option>
                  {Array.from(new Set([...catData.categories.map((c) => c.name), ...(it.category ? [it.category] : [])])).map((c) => <option key={c} value={c}>{c}</option>)}
                  <option value="__new">{vi ? '+ Danh mục mới…' : '+ New category…'}</option>
                </select>
                <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                  <span style={{ color: 'var(--c94a3b8)' }}>{sym}</span>
                  <input style={{ ...ui.input, width: pageCurrency === 'VND' ? 100 : 78 }} type="number" min={0} step={priceInputStep(pageCurrency)} value={fromMinorUnits(it.priceCents, pageCurrency)}
                    onChange={(e) => setItems((xs) => xs.map((x) => (x.id === it.id ? { ...x, priceCents: toMinorUnits(e.target.value, pageCurrency) } : x)))}
                    onBlur={(e) => patch(it.id, { priceCents: toMinorUnits(e.target.value, pageCurrency) })} />
                </div>
                <button type="button" onClick={() => setSaleFor(it)} title={vi ? 'Giá gạch: giảm % hoặc giảm số tiền' : 'Sale: percent or amount off'}
                  style={{ padding: '5px 10px', borderRadius: 6, border: onSale(it) ? '1px solid #ef4444' : '1px solid var(--c334155)', background: 'transparent', color: onSale(it) ? 'var(--ink-bad)' : 'var(--ccbd5e1)', fontSize: 13, cursor: 'pointer', fontWeight: onSale(it) ? 700 : 400 }}>
                  {onSale(it) ? `${badgeText(it, (c) => `${fromMinorUnits(c, pageCurrency)}${sym}`)} · ${fromMinorUnits(salePrice(it), pageCurrency)}${sym}` : (vi ? 'Giảm giá' : 'Sale')}
                </button>
                <button type="button" onClick={() => setOptionsFor(it)} style={{ padding: '5px 10px', borderRadius: 6, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--ccbd5e1)', fontSize: 13, cursor: 'pointer' }}>
                  {vi ? 'Tuỳ chọn' : 'Options'}{(it.options?.length ?? 0) ? ` (${it.options!.length})` : ''}
                </button>
                {(() => { const lk = linkLabel(it.stockLinks, supplies, vi); return (
                  <button type="button" onClick={() => setStockFor(it)} title={vi ? 'Bán món này thì tự trừ vật tư trong kho' : 'Selling this dish takes supplies out of stock'}
                    style={{ padding: '5px 10px', borderRadius: 6, border: lk.on ? '1px solid #16a34a' : '1px dashed var(--c334155)', background: 'transparent', color: lk.on ? 'var(--ink-good)' : 'var(--c94a3b8)', fontSize: 13, cursor: 'pointer', fontWeight: lk.on ? 700 : 400, maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    📦 {lk.text}
                  </button>
                ); })()}
                <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 13, color: 'var(--ccbd5e1)' }}>
                  <input type="checkbox" checked={it.isActive} onChange={(e) => patch(it.id, { isActive: e.target.checked })} />{t('mn.active')}
                </label>
                <button onClick={() => remove(it.id)} style={{ marginLeft: 'auto', background: 'none', border: '1px solid #ef4444', color: 'var(--ink-bad)', borderRadius: 6, padding: '5px 10px', cursor: 'pointer', fontSize: 13 }}>{t('mn.delete')}</button>
              </div>
            ))}
          </div>
        </div>
      ))}
      {query && shownGroups.length === 0 && <p style={{ color: 'var(--c64748b)', fontSize: 14 }}>{vi ? 'Không có món nào khớp.' : 'No dish matches.'}</p>}
      </div>
      </div>
      {saleFor && <SaleDialog item={saleFor} vi={vi} currency={pageCurrency} sym={sym} onClose={() => setSaleFor(null)}
        onSave={async (body) => { await patch(saleFor.id, body); setSaleFor(null); }} />}
      {stockFor && (
        <MenuStockLinks vi={vi} dishName={stockFor.name} initial={stockFor.stockLinks} supplies={supplies}
          onClose={() => setStockFor(null)}
          onSave={async (stockLinks) => { await apiFetch(`/menu-items/${stockFor.id}`, { method: 'PATCH', token, body: { stockLinks } }); await load(); setStockFor(null); }} />
      )}
      {optionsFor && (
        <MenuOptionsEditor vi={vi} currency={pageCurrency} dishName={optionsFor.name} initial={(optionsFor.options ?? []) as OptionGroupDraft[]}
          onClose={() => setOptionsFor(null)}
          onSave={async (options) => { await patch(optionsFor.id, { options }); setOptionsFor(null); }} />
      )}
    </section>
  );
}

/** Giá gạch for one dish: no sale / percent off / amount off, previewed as the guest will see it. */
function SaleDialog({ item, vi, currency, sym, onClose, onSave }: { item: Item; vi: boolean; currency: string; sym: string; onClose: () => void; onSave: (b: Record<string, unknown>) => Promise<void> }) {
  const [kind, setKind] = useState<DiscountKind>(kindOf(item));
  const [value, setValue] = useState(kindOf(item) === 'amount' ? fromMinorUnits(item.discountCents ?? 0, currency) : kindOf(item) === 'percent' ? String(item.discountPercent ?? 0) : '');
  const [busy, setBusy] = useState(false);
  return (
    <div role="dialog" aria-modal="true" aria-label={vi ? 'Giảm giá món' : 'Dish sale'} onClick={onClose}
      style={{ position: 'fixed', inset: 0, zIndex: 80, background: 'rgba(2,6,23,.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ ...ui.card, width: 'min(460px, 100%)', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <b style={{ fontSize: 16 }}>{item.name}</b>
        <span style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{vi ? 'Giá gốc' : 'Price'}: {fromMinorUnits(item.priceCents, currency)}{sym}</span>
        <DiscountField kind={kind} value={value} priceCents={item.priceCents} toCents={(v) => toMinorUnits(v, currency)} money={(c) => `${fromMinorUnits(c, currency)}${sym}`}
          vi={vi} inputStyle={ui.input} labelStyle={ui.label} onChange={(k, v) => { setKind(k); setValue(v); }} />
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" onClick={onClose} style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--ccbd5e1)', cursor: 'pointer' }}>{vi ? 'Đóng' : 'Close'}</button>
          <button type="button" disabled={busy} onClick={async () => { setBusy(true); try { await onSave(discountBody(kind, value, (v) => toMinorUnits(v, currency))); } finally { setBusy(false); } }}
            style={{ padding: '8px 16px', borderRadius: 8, border: 0, background: '#4f46e5', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>{vi ? 'Lưu' : 'Save'}</button>
        </div>
      </div>
    </div>
  );
}
