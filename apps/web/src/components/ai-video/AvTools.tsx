'use client';

/**
 * Video AI tools (rt342), ported from the agency tool and drawn in Lumio's
 * own style: the AI voice-over box, the ideas list, the hand-edit panel
 * (captions, word fixes, keyword callouts, end card, opening line, colour,
 * volume, transitions) and the numbers-after-posting form. Every change is a
 * new version on the server, checked against the edit-script schema, so a
 * slip can always be undone from "Các phiên bản".
 */

import { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../../lib/api';
import type { AvFootage } from '../../lib/ai-video/types';
import {
  CALLOUT_STYLES, CALLOUT_STYLES_VI, CAPTION_POSITIONS, CAPTION_PRESETS, LOOK_PRESETS, LOOK_PRESETS_VI, TRANSITIONS, TRANSITIONS_VI,
  type Callout, type EditScript,
} from '../../lib/ai-video/script';

type L = (vi: string, en: string) => string;
type Result = { ok: boolean; error?: string };

// ------------------------------------------------------------------ voice-over

export function VoiceBox({ id, token, L, disabled, onDone }: { id: string; token: string | null; L: L; disabled: boolean; onDone: (f: AvFootage | null, err?: string) => void }) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<{ ready: boolean; provider?: 'gemini' | 'openai' | null; maxChars: number; voices: { id: string; label: string }[] } | null>(null);
  const [text, setText] = useState('');
  const [voice, setVoice] = useState('Sulafat');
  const [style, setStyle] = useState('giọng MC tự nhiên, ấm áp, nhấn rõ ý chính, tốc độ vừa phải');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open || list || !token) return;
    apiFetch<{ ready: boolean; provider?: 'gemini' | 'openai' | null; maxChars: number; voices: { id: string; label: string }[] }>('/ai-video/voices', { token, quiet: true }).then(setList).catch(() => undefined);
  }, [open, list, token]);
  if (!open) return <button type="button" disabled={disabled} onClick={() => setOpen(true)} style={ghost}>🎙 {L('Không có clip? Tạo giọng đọc AI', 'No clip? Make an AI voice-over')}</button>;
  const max = list?.maxChars ?? 2500;
  const make = async () => {
    setBusy(true);
    try {
      const f = await apiFetch<AvFootage>(`/ai-video/projects/${id}/voice`, { method: 'POST', token, body: { text, voice, style } });
      setText('');
      onDone(f);
    } catch (e) {
      onDone(null, (e as Error)?.message);
    } finally { setBusy(false); }
  };
  return (
    <div style={{ ...card, display: 'grid', gap: 8 }}>
      <strong style={h}>{L('Giọng đọc AI', 'AI voice-over')}{list?.provider && <span style={{ ...sub, marginLeft: 8, fontWeight: 600 }}>· {list.provider === 'gemini' ? 'Gemini' : 'OpenAI'}</span>}</strong>
      <div style={sub}>{L('Gõ đúng lời cần đọc. Viết như đang nói; VIẾT HOA từ cần nhấn; dấu phẩy và “...” cho chỗ ngắt. Thêm ảnh hoặc clip không lời để làm hình.', 'Type exactly what should be said. CAPS for stress, commas and “...” for pauses. Add photos or silent clips for the picture.')}</div>
      {list && !list.ready && <div style={{ ...sub, color: 'var(--cfcd34d)' }}>{L('Máy chủ chưa bật giọng đọc AI — báo Lumio.', 'Voice-over is not switched on yet — ask Lumio.')}</div>}
      <label style={lab}>
        <span style={{ display: 'flex', justifyContent: 'space-between' }}>{L('Lời đọc', 'Script')}<span style={{ fontWeight: 400 }}>{text.length} / {max}</span></span>
        <textarea value={text} maxLength={max} onChange={(e) => setText(e.target.value)} rows={5} placeholder={L('Chị em ơi, bộ móng Noel mới về rồi nè! Bền tới BA TUẦN...', 'Our new holiday nails are here! They last THREE WEEKS...')} style={{ ...field, resize: 'vertical' }} />
      </label>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: 8 }}>
        <label style={lab}>{L('Giọng', 'Voice')}
          <select value={voice} onChange={(e) => setVoice(e.target.value)} style={field}>
            {(list?.voices ?? [{ id: 'Sulafat', label: 'Ấm áp' }]).map((v) => <option key={v.id} value={v.id}>{v.id} — {v.label}</option>)}
          </select>
        </label>
        <label style={lab}>{L('Cách đọc', 'Delivery')}
          <input value={style} maxLength={200} onChange={(e) => setStyle(e.target.value)} style={field} />
        </label>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" disabled={busy || disabled || text.trim().length < 20} onClick={make} style={primary}>{busy ? L('Đang tạo giọng đọc… (20–90 giây)', 'Making the voice… (20–90 s)') : L('Tạo giọng đọc', 'Make the voice-over')}</button>
        <button type="button" disabled={busy} onClick={() => setOpen(false)} style={ghost}>{L('Đóng', 'Close')}</button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ ideas

export type Idea = { title: string; template: string; templateName: string; hook: string; brief: string; why: string; shoot: string };

export function IdeasBox({ token, L, onUse }: { token: string | null; L: L; onUse: (i: Idea) => void }) {
  const [ideas, setIdeas] = useState<Idea[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const ask = async () => {
    setBusy(true); setErr(null);
    try { setIdeas((await apiFetch<{ ideas: Idea[] }>('/ai-video/ideas', { method: 'POST', token })).ideas); } catch (e) { setErr((e as Error)?.message || 'error'); } finally { setBusy(false); }
  };
  return (
    <div style={{ display: 'grid', gap: 10, marginBottom: 14 }}>
      <div><button type="button" disabled={busy} onClick={ask} style={ghost}>{busy ? L('Ngọc đang nghĩ ý tưởng…', 'Ngọc is thinking…') : `💡 ${L('Gợi ý ý tưởng video', 'Suggest video ideas')}`}</button></div>
      {err && <div style={{ ...sub, color: 'var(--cfca5a5)' }}>{err}</div>}
      {ideas && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: 10 }}>
          {ideas.map((i, n) => (
            <div key={n} style={{ ...card, display: 'grid', gap: 6, alignContent: 'start' }}>
              <strong style={h}>{i.title}</strong>
              <div style={sub}>{i.templateName}</div>
              <div style={{ fontSize: 14, color: 'var(--ce2e8f0)' }}>“{i.hook}”</div>
              <div style={sub}>{i.why}</div>
              {i.shoot && <div style={sub}>🎥 {i.shoot}</div>}
              <div><button type="button" onClick={() => onUse(i)} style={primary}>{L('Tạo video này', 'Make this video')}</button></div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ hand edits

const PRESET_VI: Record<string, string> = { bold_pop: 'Chữ to viền đen', karaoke: 'Karaoke', clean: 'Gọn, nền mờ', pill: 'Hộp kem gõ chữ', highlight: 'Tô nền từ khoá' };
const POS_VI: Record<string, string> = { bottom: 'Dưới', middle: 'Giữa (ngang ngực)', top: 'Trên' };
const SECTIONS = ['captions', 'words', 'callouts', 'cta', 'look', 'sound', 'scenes'] as const;
type Section = (typeof SECTIONS)[number];

export function EditPanel({ id, token, script, L, vi, busy, run }: { id: string; token: string | null; script: EditScript; L: L; vi: boolean; busy: boolean; run: (label: string, fn: () => Promise<void>) => void }) {
  const [open, setOpen] = useState<Section | null>(null);
  const tweak = (tw: Record<string, unknown>, note: string) => run('tweak', async () => {
    const r = await apiFetch<Result>(`/ai-video/projects/${id}/tweak`, { method: 'POST', token, body: { tweak: tw, note } });
    if (!r.ok) throw new Error(r.error || L('Chưa lưu được.', 'Could not save.'));
  });
  const scenes = (next: EditScript['scenes'], note: string) => run('tweak', async () => {
    const r = await apiFetch<Result>(`/ai-video/projects/${id}/scenes`, { method: 'POST', token, body: { scenes: next, note } });
    if (!r.ok) throw new Error(r.error || L('Chưa lưu được.', 'Could not save.'));
  });
  const title: Record<Section, string> = {
    captions: L('Phụ đề', 'Captions'), words: L('Sửa chữ phụ đề', 'Fix caption words'), callouts: L('Chữ nhấn', 'Keyword callouts'),
    cta: L('Màn kêu gọi & chữ mở đầu', 'End card & opening line'), look: L('Màu hình', 'Colour'), sound: L('Âm lượng', 'Volume'), scenes: L('Chuyển cảnh', 'Transitions'),
  };
  return (
    <div style={{ ...card, display: 'grid', gap: 6, minWidth: 0 }}>
      <strong style={h}>{L('Chỉnh tay', 'Edit by hand')}</strong>
      <div style={sub}>{L('Mỗi lần lưu là một phiên bản mới — quay về được.', 'Each save is a new version — you can go back.')}</div>
      {SECTIONS.map((s) => (
        <div key={s} style={{ borderTop: '1px solid var(--line)', paddingTop: 6 }}>
          <button type="button" onClick={() => setOpen(open === s ? null : s)} aria-expanded={open === s} style={{ ...linkBtn, width: '100%', textAlign: 'left', display: 'flex', justifyContent: 'space-between' }}>
            <span>{title[s]}</span><span aria-hidden>{open === s ? '▾' : '▸'}</span>
          </button>
          {open === s && (
            <div style={{ display: 'grid', gap: 8, paddingTop: 8 }}>
              {s === 'captions' && <CaptionsEdit script={script} L={L} busy={busy} save={tweak} />}
              {s === 'words' && <WordsEdit script={script} L={L} busy={busy} save={tweak} />}
              {s === 'callouts' && <CalloutsEdit script={script} L={L} vi={vi} busy={busy} save={tweak} />}
              {s === 'cta' && <CtaEdit script={script} L={L} busy={busy} save={tweak} />}
              {s === 'look' && <LookEdit script={script} L={L} vi={vi} busy={busy} save={tweak} />}
              {s === 'sound' && <SoundEdit script={script} L={L} busy={busy} save={tweak} />}
              {s === 'scenes' && <ScenesEdit script={script} L={L} vi={vi} busy={busy} save={scenes} />}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

type Save = (tw: Record<string, unknown>, note: string) => void;

function CaptionsEdit({ script, L, busy, save }: { script: EditScript; L: L; busy: boolean; save: Save }) {
  const st = script.captions.style;
  const [on, setOn] = useState(script.captions.enabled);
  const [preset, setPreset] = useState(st.preset);
  const [position, setPosition] = useState(st.position);
  const [upper, setUpper] = useState(st.uppercase);
  const [size, setSize] = useState(st.sizeScale);
  const [perLine, setPerLine] = useState(st.maxWordsPerLine);
  return <>
    <label style={check}><input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} /> {L('Hiện phụ đề', 'Show captions')}</label>
    <div style={grid2}>
      <label style={lab}>{L('Kiểu', 'Style')}<select value={preset} onChange={(e) => setPreset(e.target.value as typeof preset)} style={field}>{CAPTION_PRESETS.map((p) => <option key={p} value={p}>{PRESET_VI[p] ?? p}</option>)}</select></label>
      <label style={lab}>{L('Vị trí', 'Position')}<select value={position} onChange={(e) => setPosition(e.target.value as typeof position)} style={field}>{CAPTION_POSITIONS.map((p) => <option key={p} value={p}>{POS_VI[p] ?? p}</option>)}</select></label>
      <label style={lab}>{L('Cỡ chữ', 'Size')} ({Math.round(size * 100)}%)<input type="range" min={0.6} max={1.8} step={0.05} value={size} onChange={(e) => setSize(Number(e.target.value))} /></label>
      <label style={lab}>{L('Số từ mỗi dòng', 'Words per line')}<select value={perLine} onChange={(e) => setPerLine(Number(e.target.value))} style={field}>{[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
    </div>
    <label style={check}><input type="checkbox" checked={upper} onChange={(e) => setUpper(e.target.checked)} /> {L('VIẾT HOA', 'ALL CAPS')}</label>
    <div><button type="button" disabled={busy} onClick={() => save({ captionsEnabled: on, captionStyle: { preset, position, uppercase: upper, sizeScale: size, maxWordsPerLine: perLine } }, L('Chỉnh phụ đề', 'Captions'))} style={primary}>{L('Lưu phụ đề', 'Save captions')}</button></div>
  </>;
}

function WordsEdit({ script, L, busy, save }: { script: EditScript; L: L; busy: boolean; save: Save }) {
  const words = script.captions.words;
  const [edits, setEdits] = useState<Record<number, string>>({});
  const [from, setFrom] = useState(0);
  const PAGE = 60;
  const page = words.slice(from, from + PAGE);
  const changed = Object.keys(edits).length;
  if (!words.length) return <div style={sub}>{L('Video này không có phụ đề theo lời.', 'This video has no spoken captions.')}</div>;
  return <>
    <div style={sub}>{L('Sửa chữ nghe sai; xoá trắng ô để bỏ từ đó.', 'Fix mis-heard words; clear a box to drop the word.')}</div>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
      {page.map((w, j) => {
        const i = from + j;
        const v = edits[i] ?? w.text;
        return <input key={i} value={v} onChange={(e) => setEdits((x) => ({ ...x, [i]: e.target.value }))} size={Math.max(2, Math.min(14, v.length + 1))} style={{ ...field, width: 'auto', padding: '4px 6px', fontSize: 14, borderColor: edits[i] !== undefined ? '#5B3FD9' : undefined }} />;
      })}
    </div>
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      <button type="button" disabled={from === 0} onClick={() => setFrom(Math.max(0, from - PAGE))} style={ghost}>‹</button>
      <span style={sub}>{from + 1}–{Math.min(words.length, from + PAGE)} / {words.length}</span>
      <button type="button" disabled={from + PAGE >= words.length} onClick={() => setFrom(from + PAGE)} style={ghost}>›</button>
      <button type="button" disabled={busy || !changed} onClick={() => { save({ wordEdits: Object.entries(edits).map(([index, text]) => ({ index: Number(index), text: text.trim() })) }, L(`Sửa ${changed} chữ phụ đề`, `Fixed ${changed} words`)); setEdits({}); }} style={primary}>{L(`Lưu ${changed} chữ`, `Save ${changed}`)}</button>
    </div>
  </>;
}

function CalloutsEdit({ script, L, vi, busy, save }: { script: EditScript; L: L; vi: boolean; busy: boolean; save: Save }) {
  const [list, setList] = useState<Callout[]>(script.callouts ?? []);
  useEffect(() => setList(script.callouts ?? []), [script]);
  if (!list.length) return <div style={sub}>{L('Chưa có chữ nhấn. Nhắn Ngọc: “thêm cụm từ khoá lớn cho ý chính”.', 'No callouts yet. Ask Ngọc: “add big keyword callouts”.')}</div>;
  const set = (i: number, patch: Partial<Callout>) => setList((xs) => xs.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return <>
    {list.map((c, i) => (
      <div key={c.id} style={{ display: 'grid', gap: 6, padding: 8, border: '1px solid var(--line)', borderRadius: 10 }}>
        <div style={sub}>{L('Giây', 'At')} {(c.startMs / 1000).toFixed(1)} · {c.sourceId}</div>
        <div style={grid2}>
          <input value={c.kicker} maxLength={40} onChange={(e) => set(i, { kicker: e.target.value })} placeholder={L('Nhãn nhỏ', 'Small label')} style={field} />
          <input value={c.main} maxLength={40} onChange={(e) => set(i, { main: e.target.value })} placeholder={L('Chữ to', 'Big word')} style={field} />
          <input value={c.sub} maxLength={50} onChange={(e) => set(i, { sub: e.target.value })} placeholder={L('Dòng viết tay', 'Handwritten line')} style={field} />
          <select value={c.style} onChange={(e) => set(i, { style: e.target.value as Callout['style'] })} style={field}>{CALLOUT_STYLES.map((s) => <option key={s} value={s}>{vi ? CALLOUT_STYLES_VI[s] : s}</option>)}</select>
        </div>
        <div><button type="button" onClick={() => setList((xs) => xs.filter((_, j) => j !== i))} style={{ ...linkBtn, color: 'var(--cfca5a5)' }}>{L('Bỏ chữ nhấn này', 'Remove')}</button></div>
      </div>
    ))}
    <div><button type="button" disabled={busy || list.some((c) => !c.main.trim())} onClick={() => save({ callouts: list.map((c) => ({ ...c, main: c.main.trim() })) }, L('Sửa chữ nhấn', 'Callouts'))} style={primary}>{L('Lưu chữ nhấn', 'Save callouts')}</button></div>
  </>;
}

function CtaEdit({ script, L, busy, save }: { script: EditScript; L: L; busy: boolean; save: Save }) {
  const [on, setOn] = useState(script.cta.enabled);
  const [headline, setHeadline] = useState(script.cta.headline);
  const [subline, setSubline] = useState(script.cta.subline);
  const [phone, setPhone] = useState(script.cta.phone);
  const [secs, setSecs] = useState(Math.round(script.cta.durationMs / 1000));
  const [hook, setHook] = useState(script.overlays.hook?.text ?? '');
  return <>
    <label style={check}><input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} /> {L('Có màn kêu gọi cuối video', 'End card on')}</label>
    <div style={grid2}>
      <input value={headline} maxLength={120} onChange={(e) => setHeadline(e.target.value)} placeholder={L('Câu chính, vd: Đặt lịch ngay hôm nay', 'Headline')} style={field} />
      <input value={subline} maxLength={160} onChange={(e) => setSubline(e.target.value)} placeholder={L('Dòng phụ, vd: Giảm 10% khách mới', 'Second line')} style={field} />
      <input value={phone} maxLength={40} onChange={(e) => setPhone(e.target.value)} placeholder={L('Số điện thoại', 'Phone')} style={field} />
      <label style={lab}>{L('Dài', 'Length')} {secs}s<input type="range" min={2} max={8} step={1} value={secs} onChange={(e) => setSecs(Number(e.target.value))} /></label>
    </div>
    <label style={lab}>{L('Chữ mở đầu (vài giây đầu, để trống = không có)', 'Opening line (empty = none)')}<input value={hook} maxLength={120} onChange={(e) => setHook(e.target.value)} style={field} /></label>
    <div><button type="button" disabled={busy} onClick={() => save({ cta: { enabled: on, headline: headline.trim(), subline: subline.trim(), phone: phone.trim(), durationMs: secs * 1000 }, hook: hook.trim() ? { text: hook.trim(), durationMs: script.overlays.hook?.durationMs ?? 2500 } : null }, L('Sửa màn kêu gọi', 'End card'))} style={primary}>{L('Lưu', 'Save')}</button></div>
  </>;
}

function LookEdit({ script, L, vi, busy, save }: { script: EditScript; L: L; vi: boolean; busy: boolean; save: Save }) {
  const cur = script.look ?? { preset: 'none' as const, brightness: 1, contrast: 1, saturation: 1 };
  const [look, setLook] = useState(cur);
  const n = (k: 'brightness' | 'contrast' | 'saturation', lo: number, hi: number, label: string) => (
    <label style={lab}>{label} ({Math.round(look[k] * 100)}%)<input type="range" min={lo} max={hi} step={0.05} value={look[k]} onChange={(e) => setLook({ ...look, [k]: Number(e.target.value) })} /></label>
  );
  return <>
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      {LOOK_PRESETS.map((p) => <button key={p} type="button" onClick={() => setLook({ ...look, preset: p })} aria-pressed={look.preset === p} style={chip(look.preset === p)}>{vi ? LOOK_PRESETS_VI[p] : p}</button>)}
    </div>
    <div style={grid2}>{n('brightness', 0.6, 1.5, L('Độ sáng', 'Brightness'))}{n('contrast', 0.6, 1.5, L('Tương phản', 'Contrast'))}{n('saturation', 0, 2, L('Độ đậm màu', 'Saturation'))}</div>
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      <button type="button" disabled={busy} onClick={() => save({ look }, L('Chỉnh màu', 'Colour'))} style={primary}>{L('Lưu màu', 'Save colour')}</button>
      <button type="button" disabled={busy} onClick={() => save({ look: null }, L('Về màu gốc', 'Original colour'))} style={ghost}>{L('Về màu gốc', 'Original')}</button>
    </div>
  </>;
}

function SoundEdit({ script, L, busy, save }: { script: EditScript; L: L; busy: boolean; save: Save }) {
  const [voice, setVoice] = useState(script.audio.voiceVolume);
  const m = script.audio.music;
  const [music, setMusic] = useState(m?.volume ?? 0.6);
  const [duck, setDuck] = useState(m?.duckVolume ?? 0.18);
  return <>
    <label style={lab}>{L('Tiếng nói / tiếng gốc', 'Voice / original sound')} ({Math.round(voice * 100)}%)<input type="range" min={0} max={2} step={0.05} value={voice} onChange={(e) => setVoice(Number(e.target.value))} /></label>
    {m ? <>
      <label style={lab}>{L('Nhạc nền', 'Music')} ({Math.round(music * 100)}%)<input type="range" min={0} max={1} step={0.05} value={music} onChange={(e) => setMusic(Number(e.target.value))} /></label>
      <label style={lab}>{L('Nhạc khi đang có lời nói', 'Music under speech')} ({Math.round(duck * 100)}%)<input type="range" min={0} max={1} step={0.05} value={duck} onChange={(e) => setDuck(Number(e.target.value))} /></label>
    </> : <div style={sub}>{L('Video chưa có nhạc nền.', 'No music on this video.')}</div>}
    <div><button type="button" disabled={busy} onClick={() => save({ voiceVolume: voice, ...(m ? { music: { ...m, volume: music, duckVolume: duck } } : {}) }, L('Chỉnh âm lượng', 'Volume'))} style={primary}>{L('Lưu âm lượng', 'Save volume')}</button></div>
  </>;
}

function ScenesEdit({ script, L, vi, busy, save }: { script: EditScript; L: L; vi: boolean; busy: boolean; save: (s: EditScript['scenes'], note: string) => void }) {
  const [list, setList] = useState(script.scenes);
  useEffect(() => setList(script.scenes), [script]);
  const dirty = useMemo(() => JSON.stringify(list) !== JSON.stringify(script.scenes), [list, script.scenes]);
  return <>
    {list.map((sc, i) => (
      <div key={sc.id} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <span style={{ flex: '1 1 140px', minWidth: 0, fontSize: 14, color: 'var(--ce2e8f0)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{i + 1}. {sc.label || sc.role}</span>
        <select value={sc.transition ?? 'none'} disabled={i === 0} onChange={(e) => setList((xs) => xs.map((x, j) => (j === i ? { ...x, transition: e.target.value as (typeof TRANSITIONS)[number] } : x)))} style={{ ...field, width: 'auto' }}>
          {TRANSITIONS.map((t) => <option key={t} value={t}>{vi ? TRANSITIONS_VI[t] : t}</option>)}
        </select>
        <label style={{ ...check, fontSize: 13 }}><input type="checkbox" checked={(sc.zoom ?? 1) > 1} onChange={(e) => setList((xs) => xs.map((x, j) => (j === i ? { ...x, zoom: e.target.checked ? 1.12 : 1 } : x)))} /> {L('Phóng gần', 'Zoom in')}</label>
      </div>
    ))}
    <div><button type="button" disabled={busy || !dirty} onClick={() => save(list, L('Đổi chuyển cảnh', 'Transitions'))} style={primary}>{L('Lưu chuyển cảnh', 'Save transitions')}</button></div>
  </>;
}

// ------------------------------------------------------------------ numbers after posting

export function StatsBox({ id, token, L, stats, onSaved }: { id: string; token: string | null; L: L; stats: Record<string, unknown> | null; onSaved: (lessons: string[]) => void }) {
  const [platform, setPlatform] = useState(String(stats?.platform ?? 'tiktok'));
  const [url, setUrl] = useState(String(stats?.url ?? ''));
  const [views, setViews] = useState(String(stats?.views ?? ''));
  const [watch, setWatch] = useState(String(stats?.watchPct ?? ''));
  const [likes, setLikes] = useState(String(stats?.likes ?? ''));
  const [shares, setShares] = useState(String(stats?.shares ?? ''));
  const [comments, setComments] = useState(String(stats?.comments ?? ''));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await apiFetch<{ lessons: string[] }>(`/ai-video/projects/${id}/stats`, { method: 'PATCH', token, body: { platform, url, views, watchPct: watch, likes, shares, comments } });
      onSaved(r.lessons ?? []);
    } catch (e) { setErr((e as Error)?.message || 'error'); } finally { setBusy(false); }
  };
  const num = (v: string, set: (s: string) => void, ph: string) => <input value={v} inputMode="numeric" onChange={(e) => set(e.target.value.replace(/[^\d]/g, ''))} placeholder={ph} style={field} />;
  return (
    <div style={{ ...card, display: 'grid', gap: 8, minWidth: 0 }}>
      <strong style={h}>{L('Số liệu sau khi đăng', 'How it did after posting')}</strong>
      <div style={sub}>{L('Nhập sau vài ngày. Có từ 3 video có số liệu, Ngọc so sánh và ghi bài học vào bộ nhớ của tiệm.', 'Enter after a few days. With 3+ measured videos, Ngọc compares them and writes the lessons into its memory.')}</div>
      <div style={grid2}>
        <select value={platform} onChange={(e) => setPlatform(e.target.value)} style={field}>{['tiktok', 'instagram', 'facebook', 'youtube'].map((p) => <option key={p} value={p}>{p}</option>)}</select>
        <input value={url} maxLength={500} onChange={(e) => setUrl(e.target.value)} placeholder={L('Link bài đăng (https://…)', 'Post link (https://…)')} style={field} />
        {num(views, setViews, L('Lượt xem', 'Views'))}{num(watch, setWatch, L('% xem hết', '% watched'))}
        {num(likes, setLikes, L('Lượt thích', 'Likes'))}{num(shares, setShares, L('Chia sẻ', 'Shares'))}{num(comments, setComments, L('Bình luận', 'Comments'))}
      </div>
      {err && <div style={{ ...sub, color: 'var(--cfca5a5)' }}>{err}</div>}
      <div><button type="button" disabled={busy} onClick={save} style={primary}>{busy ? L('Đang lưu…', 'Saving…') : L('Lưu số liệu', 'Save numbers')}</button></div>
    </div>
  );
}

const card = { border: '1px solid var(--line)', borderRadius: 14, padding: 14, background: 'var(--c111827)' } as const;
const h = { color: 'var(--ce2e8f0)', fontSize: 15 } as const;
const sub = { fontSize: 13, color: 'var(--c94a3b8)' } as const;
const field = { padding: '9px 11px', borderRadius: 10, border: '1px solid var(--c334155)', background: 'var(--c0f172a)', color: 'var(--ce2e8f0)', fontSize: 15, minWidth: 0, width: '100%', boxSizing: 'border-box', fontFamily: 'inherit' } as const;
const lab = { display: 'grid', gap: 6, fontSize: 13, fontWeight: 600, color: 'var(--c94a3b8)' } as const;
const check = { display: 'flex', gap: 8, alignItems: 'center', fontSize: 14, color: 'var(--ce2e8f0)' } as const;
const grid2 = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: 8 } as const;
const linkBtn = { border: 0, background: 'transparent', padding: 0, color: 'var(--ce2e8f0)', fontSize: 14, fontWeight: 600, cursor: 'pointer' } as const;
const chip = (on: boolean) => ({ padding: '7px 11px', borderRadius: 999, border: `1px solid ${on ? '#5B3FD9' : 'var(--line)'}`, background: on ? 'rgba(91,63,217,.18)' : 'transparent', color: 'var(--ce2e8f0)', fontSize: 13, fontWeight: 600, cursor: 'pointer' } as const);
const primary = { minHeight: 40, padding: '0 16px', borderRadius: 12, border: 0, background: '#5B3FD9', color: '#fff', fontWeight: 700, fontSize: 14, cursor: 'pointer' } as const;
const ghost = { minHeight: 40, padding: '0 14px', borderRadius: 12, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--ce2e8f0)', fontWeight: 600, fontSize: 14, cursor: 'pointer' } as const;
