"use client";

import { useEffect, useState } from "react";

import type { ScriptTweak } from "@/lib/ai-video/materialize";
import type { EditScript } from "@/lib/ai-video/script";
import { buildCallouts, fmtClock, type Timeline } from "@/lib/ai-video/timeline";

// =====================================================================
// CHỮ TRÊN VIDEO — sửa tay MỌI chữ hiện trên hình ở 1 chỗ (AI có thể viết chưa đúng):
// chữ mở đầu, từng cụm chữ nổi bật (theo thứ tự thời gian), chữ cạnh icon / sticker, màn kêu gọi cuối.
// Sửa xong bấm "Lưu" = 1 phiên bản mới (hoàn tác được). Phụ đề theo lời nói sửa ở tab "Sửa phụ đề".
// =====================================================================

type Callouts = NonNullable<EditScript["callouts"]>;
type Stickers = NonNullable<EditScript["stickers"]>;

export function TextsPanel({ script, tl, editable, onApply, onSeekMs, onWords, onDirty }: { script: EditScript; tl: Timeline; editable: boolean; onApply: (t: ScriptTweak, note: string) => void; onSeekMs: (ms: number) => void; onWords: () => void; onDirty?: (dirty: boolean) => void }) {
  const [hook, setHook] = useState(script.overlays.hook?.text ?? "");
  const [cos, setCos] = useState<Callouts>(script.callouts ?? []);
  const [sts, setSts] = useState<Stickers>(script.stickers ?? []);
  const [cta, setCta] = useState({ headline: script.cta.headline, subline: script.cta.subline, phone: script.cta.phone, address: script.cta.address });
  // thời điểm hiện trên video XUẤT RA của từng cụm chữ (để bấm nhảy tới)
  const at = new Map(buildCallouts(script, tl).map((c) => [c.id, c.startMs] as const));
  const ordered = [...cos].sort((a, b) => (at.get(a.id) ?? 0) - (at.get(b.id) ?? 0));
  const labeled = sts.map((s, i) => ({ s, i })).filter(({ s }) => s.kind === "icon" || s.label);

  const dirty =
    hook !== (script.overlays.hook?.text ?? "") ||
    JSON.stringify(cos) !== JSON.stringify(script.callouts ?? []) ||
    JSON.stringify(sts) !== JSON.stringify(script.stickers ?? []) ||
    cta.headline !== script.cta.headline ||
    cta.subline !== script.cta.subline ||
    cta.phone !== script.cta.phone ||
    cta.address !== script.cta.address;
  const bad = cos.some((c) => !c.main.trim());
  // báo trình dựng: đang có chữ sửa dở chưa lưu
  useEffect(() => {
    onDirty?.(dirty);
  }, [dirty, onDirty]);
  useEffect(() => () => onDirty?.(false), [onDirty]);

  const save = () => {
    const t: ScriptTweak = {};
    if (script.overlays.hook && hook !== script.overlays.hook.text) t.hook = hook.trim() ? { ...script.overlays.hook, text: hook.trim() } : null;
    if (JSON.stringify(cos) !== JSON.stringify(script.callouts ?? [])) t.callouts = cos.map((c) => ({ ...c, kicker: c.kicker.trim(), main: c.main.trim(), sub: c.sub.trim() }));
    if (JSON.stringify(sts) !== JSON.stringify(script.stickers ?? [])) t.stickers = sts.map((s) => (s.label !== undefined ? { ...s, label: s.label.trim() } : s));
    if (cta.headline !== script.cta.headline || cta.subline !== script.cta.subline || cta.phone !== script.cta.phone || cta.address !== script.cta.address) t.cta = { headline: cta.headline.trim(), subline: cta.subline.trim(), phone: cta.phone.trim(), address: cta.address.trim() };
    onApply(t, "Sửa tay chữ trên video");
  };

  const inp = "h-9 w-full min-w-0 rounded-lg border border-[#2d3344] bg-[#171b24] px-2.5 text-[13.5px] text-[#e7eaf0] outline-none focus:border-[#4f8cff] disabled:opacity-60";
  const lab = "text-[10.5px] font-bold uppercase tracking-[0.06em] text-[#7f889b]";
  const card = "grid gap-1.5 rounded-xl border border-[#232836] bg-[#12151c] p-2.5";
  const patchCo = (id: string, p: Partial<Callouts[number]>) => setCos((l) => l.map((c) => (c.id === id ? { ...c, ...p } : c)));

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="grid min-h-0 flex-1 content-start gap-2.5 overflow-y-auto p-3">
        <p className="text-[12px] leading-[17px] text-[#8a93a6]">
          Sửa trực tiếp mọi chữ hiện trên video rồi bấm <b className="text-[#e7eaf0]">Lưu</b> ở dưới. Phụ đề theo lời nói sửa ở{" "}
          <button type="button" onClick={onWords} className="font-semibold text-[#8db4ff] underline">
            Sửa phụ đề
          </button>
          .
        </p>

        {script.overlays.hook ? (
          <div className={card}>
            <span className={lab}>Chữ mở đầu (3 giây đầu)</span>
            <input value={hook} maxLength={120} disabled={!editable} onChange={(e) => setHook(e.target.value)} className={inp} placeholder="Để trống = bỏ chữ mở đầu" />
          </div>
        ) : null}

        {ordered.length ? (
          <div className={card}>
            <span className={lab}>Chữ nổi bật · {ordered.length} cụm</span>
            {ordered.map((c, i) => (
              <div key={c.id} className="grid gap-1 rounded-lg border border-[#232836] bg-[#0e1117] p-2">
                <div className="flex items-center gap-2 text-[11.5px] text-[#9aa3b5]">
                  <b className="text-[#e879f9]">#{i + 1}</b>
                  <button type="button" onClick={() => onSeekMs(at.get(c.id) ?? 0)} className="font-mono text-[#8db4ff] hover:underline" title="Nhảy tới chỗ chữ này hiện">
                    ▶ {fmtClock(at.get(c.id) ?? 0)}
                  </button>
                  <button type="button" disabled={!editable} onClick={() => setCos((l) => l.filter((x) => x.id !== c.id))} className="ml-auto text-[11.5px] font-semibold text-[#ff8a8a] disabled:opacity-40">
                    Xoá
                  </button>
                </div>
                <input value={c.main} maxLength={40} disabled={!editable} onChange={(e) => patchCo(c.id, { main: e.target.value })} className={`${inp} font-semibold ${!c.main.trim() ? "!border-[#ef4444]" : ""}`} placeholder="Chữ chính (bắt buộc)" />
                <div className="grid grid-cols-2 gap-1">
                  <input value={c.kicker} maxLength={40} disabled={!editable} onChange={(e) => patchCo(c.id, { kicker: e.target.value })} className={`${inp} !h-8 !text-[12.5px]`} placeholder="Nhãn nhỏ phía trên" />
                  <input value={c.sub} maxLength={50} disabled={!editable} onChange={(e) => patchCo(c.id, { sub: e.target.value })} className={`${inp} !h-8 !text-[12.5px]`} placeholder="Dòng phụ" />
                </div>
              </div>
            ))}
          </div>
        ) : null}

        {labeled.length ? (
          <div className={card}>
            <span className={lab}>Chữ cạnh icon / sticker</span>
            {labeled.map(({ s, i }) => (
              <div key={i} className="flex items-center gap-2">
                <span className="w-16 shrink-0 truncate text-[12px] text-[#9aa3b5]">{s.kind === "emoji" ? s.value : s.kind === "icon" ? `icon ${s.value}` : "ảnh"}</span>
                <input value={s.label ?? ""} maxLength={40} disabled={!editable} onChange={(e) => setSts((l) => l.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} className={`${inp} !h-8`} placeholder="vd 3 tuần · 4.9/5" />
              </div>
            ))}
          </div>
        ) : null}

        {script.cta.enabled ? (
          <div className={card}>
            <span className={lab}>Màn kêu gọi cuối video</span>
            <input value={cta.headline} maxLength={120} disabled={!editable} onChange={(e) => setCta({ ...cta, headline: e.target.value })} className={`${inp} font-semibold`} placeholder="Câu kêu gọi chính — vd Book now · 10% off" />
            <input value={cta.subline} maxLength={160} disabled={!editable} onChange={(e) => setCta({ ...cta, subline: e.target.value })} className={inp} placeholder="Dòng phụ" />
            <div className="grid grid-cols-2 gap-1">
              <input value={cta.phone} maxLength={40} disabled={!editable} onChange={(e) => setCta({ ...cta, phone: e.target.value })} className={inp} placeholder="Số điện thoại" />
              <input value={cta.address} maxLength={200} disabled={!editable} onChange={(e) => setCta({ ...cta, address: e.target.value })} className={inp} placeholder="Địa chỉ" />
            </div>
          </div>
        ) : null}

        {!script.overlays.hook && !ordered.length && !labeled.length && !script.cta.enabled ? <p className="text-[12.5px] text-[#8a93a6]">Video này không có chữ nào trên hình ngoài phụ đề.</p> : null}
      </div>

      {/* thanh lưu dính đáy */}
      <div className="flex items-center gap-2 border-t border-[#232836] bg-[#12151c] p-2.5">
        <span className="min-w-0 flex-1 truncate text-[11.5px] text-[#8a93a6]">{bad ? "Chữ chính không được để trống." : dirty ? "Có thay đổi chưa lưu." : "Chưa sửa gì."}</span>
        {dirty ? (
          <button
            type="button"
            onClick={() => {
              setHook(script.overlays.hook?.text ?? "");
              setCos(script.callouts ?? []);
              setSts(script.stickers ?? []);
              setCta({ headline: script.cta.headline, subline: script.cta.subline, phone: script.cta.phone, address: script.cta.address });
            }}
            className="rounded-lg border border-[#2d3344] px-3 py-1.5 text-[12.5px] font-semibold text-[#cfd5e1]"
          >
            Huỷ
          </button>
        ) : null}
        <button type="button" disabled={!editable || !dirty || bad} onClick={save} className="rounded-lg bg-[#4f8cff] px-4 py-1.5 text-[13px] font-semibold text-white disabled:opacity-40">
          Lưu
        </button>
      </div>
    </div>
  );
}
