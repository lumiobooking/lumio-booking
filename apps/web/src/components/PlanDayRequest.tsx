'use client';

/**
 * rt681 — "LÀM BÀI TRONG NGÀY": the form a Lumio staff fills to have the machine make a post for one day, today
 * included, whether or not the plan has that day.
 *
 * Four short answers, each with a default, so pressing the button with nothing changed still works:
 *   1 · what the post is about (a day outside the plan only) and one sentence of the main point;
 *   2 · the pictures — the machine picks from the library, the staff pick from the library, or new files from the device;
 *   3 · the words — the machine writes them, or the staff's own stand;
 *   4 · the hour.
 * The machine then drafts it; nothing is scheduled until a person approves it in the panel that follows.
 */
import { useState, type CSSProperties } from 'react';
import type { DayWorkMedia, DayWorkView } from './PlanDayWork';

/** The fifteen fixed subjects of the plan — the same keys the server reads (growth/content-calendar MONTH_SLOTS). */
export const REQUEST_SLOTS: { key: string; vi: string }[] = [
  { key: 'new', vi: 'Sản phẩm, dịch vụ, mẫu mới' }, { key: 'offer', vi: 'Ưu đãi, khuyến mãi' }, { key: 'result', vi: 'Kết quả thực tế' },
  { key: 'problem', vi: 'Vấn đề và giải pháp (trước và sau)' }, { key: 'review', vi: 'Khách hàng nói gì' }, { key: 'hero', vi: 'Dịch vụ nổi bật' },
  { key: 'team', vi: 'Đội ngũ' }, { key: 'space', vi: 'Không gian và trải nghiệm' }, { key: 'process', vi: 'Quy trình làm dịch vụ' },
  { key: 'tips', vi: 'Kiến thức hữu ích' }, { key: 'home', vi: 'Mẹo chăm sóc tại nhà' }, { key: 'faq', vi: 'Câu hỏi thường gặp' },
  { key: 'brand', vi: 'Giới thiệu thương hiệu' }, { key: 'engage', vi: 'Chủ đề tương tác' }, { key: 'book', vi: 'Mời đặt lịch, mời quay lại' },
  { key: '', vi: 'Khác (thông báo, việc riêng của tiệm)' },
];

export interface DayRequestBody { slot?: string; brief?: string; assetIds?: string[]; media?: DayWorkMedia[]; message?: string; time?: string }

/** Today in the shop's own time zone, "YYYY-MM-DD". Pure. */
export function todayIn(tz: string, now = new Date()): string {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now); }
  catch { return now.toISOString().slice(0, 10); }
}

/** A sensible hour to offer: two hours from now on the half hour for today (never past 21:00), else left to the plan's own hour. Pure. */
export function defaultHour(day: string, tz: string, now = new Date()): string {
  if (day !== todayIn(tz, now)) return '';
  let h = 12;
  try { h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hour12: false }).format(now)) % 24; } catch { /* keep noon */ }
  const at = Math.min(21, h + 2);
  return `${String(at).padStart(2, '0')}:${at === 21 ? '00' : '30'}`;
}

const label: CSSProperties = { fontSize: 11, fontWeight: 700, color: 'var(--c94a3b8)', textTransform: 'uppercase', letterSpacing: '.04em' };
const field: CSSProperties = { width: '100%', boxSizing: 'border-box', minHeight: 44, borderRadius: 9, border: '1px solid var(--c334155)', background: 'var(--c0f172a)', color: 'var(--cf1f5f9)', padding: '0 10px', fontSize: 14, fontFamily: 'inherit' };
const pick = (on: boolean): CSSProperties => ({
  minHeight: 44, padding: '0 12px', borderRadius: 9, fontSize: 13, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer', textAlign: 'left',
  border: `1px solid ${on ? '#6366f1' : 'var(--c334155)'}`, background: on ? 'rgba(99,102,241,.18)' : 'transparent', color: 'var(--cf1f5f9)',
});

export function PlanDayRequest({ day, tz, hasIdea, bin, busy, onAsk, upload, keep }: {
  day: string; tz: string;
  /** the plan already has this day's subject — then it is not asked again */
  hasIdea: boolean;
  bin: DayWorkView['bin'];
  busy: boolean;
  onAsk: (body: DayRequestBody) => void;
  upload?: (file: File) => Promise<DayWorkMedia>;
  /** file the new uploads in the shop's library too, so nobody sends them twice */
  keep?: (media: DayWorkMedia[]) => Promise<void>;
}) {
  const [slot, setSlot] = useState('new');
  const [more, setMore] = useState(false);
  const [brief, setBrief] = useState('');
  const [from, setFrom] = useState<'auto' | 'bin' | 'new'>('auto');
  const [ids, setIds] = useState<string[]>([]);
  const [files, setFiles] = useState<DayWorkMedia[]>([]);
  const [upMsg, setUpMsg] = useState('');
  const [own, setOwn] = useState(false);
  const [message, setMessage] = useState('');
  const [time, setTime] = useState(() => defaultHour(day, tz));

  const uploading = upMsg.startsWith('Đang');
  const send = async (list: File[]) => {
    if (!upload || !list.length) return;
    const room = list.slice(0, Math.max(0, 10 - files.length));
    let added: DayWorkMedia[] = [];
    const failed: string[] = [];
    for (let i = 0; i < room.length; i += 1) {
      setUpMsg(`Đang tải ${i + 1}/${room.length}…`);
      try { added = [...added, await upload(room[i])]; }
      catch (e) { failed.push(`${room[i].name}${e instanceof Error && e.message ? ` (${e.message})` : ''}`); }
    }
    if (added.length) { setFiles((f) => [...f, ...added]); if (keep) void keep(added).catch(() => undefined); }
    setUpMsg(failed.length ? `Không tải được: ${failed.join(', ')}` : '');
  };
  const toggle = (id: string) => setIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : cur.length < 10 ? [...cur, id] : cur));

  const needSubject = !hasIdea && !slot && !brief.trim();
  const needFiles = (from === 'bin' && !ids.length) || (from === 'new' && !files.length);
  const needWords = own && !message.trim();
  const blocked = busy || uploading || needSubject || needFiles || needWords;
  const why = needSubject ? 'Chọn "Khác" thì ghi một câu ý chính.' : needFiles ? (from === 'bin' ? 'Chưa chọn file nào trong kho.' : 'Chưa tải file nào lên.') : needWords ? 'Chưa viết content.' : '';

  const ask = () => onAsk({
    ...(hasIdea ? {} : { slot }),
    ...(brief.trim() ? { brief: brief.trim() } : {}),
    ...(from === 'bin' ? { assetIds: ids } : from === 'new' ? { media: files } : {}),
    ...(own ? { message: message.trim() } : {}),
    ...(time ? { time } : {}),
  });

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div style={{ display: 'grid', gap: 6 }}>
        <span style={label}>1 · Bài này nói về gì</span>
        {!hasIdea && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {REQUEST_SLOTS.filter((x, i) => more || i < 5 || x.key === '' || x.key === slot).map((x) => (
              <button key={x.key || 'other'} type="button" aria-pressed={slot === x.key} onClick={() => setSlot(x.key)}
                style={{ ...pick(slot === x.key), borderRadius: 999, textAlign: 'center' }}>{x.vi}</button>
            ))}
            {!more && <button type="button" onClick={() => setMore(true)} style={{ ...pick(false), borderRadius: 999, borderStyle: 'dashed', color: 'var(--c94a3b8)' }}>Chủ đề khác…</button>}
          </div>
        )}
        <input type="text" aria-label="Ý chính muốn nói" value={brief} maxLength={400} onChange={(e) => setBrief(e.target.value)} style={field}
          placeholder={hasIdea ? 'Ý chính muốn nhấn (không bắt buộc)' : 'Ý chính, ví dụ: bộ sơn mới về, chiều nay còn 4 chỗ'} />
        <span style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.5 }}>Ghi tiếng Việt cũng được. Máy viết bài bằng ngôn ngữ của thị trường tiệm.</span>
      </div>

      <div style={{ display: 'grid', gap: 6 }}>
        <span style={label}>2 · Ảnh, clip dùng cho bài</span>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 6 }}>
          <button type="button" aria-pressed={from === 'auto'} onClick={() => setFrom('auto')} style={pick(from === 'auto')}>Để máy tự chọn trong kho</button>
          <button type="button" aria-pressed={from === 'bin'} onClick={() => setFrom('bin')} style={pick(from === 'bin')}>Tôi tự chọn trong kho ({bin.length})</button>
          {upload && <button type="button" aria-pressed={from === 'new'} onClick={() => setFrom('new')} style={pick(from === 'new')}>Tải file mới từ máy</button>}
        </div>
        {from === 'auto' && <span style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.5 }}>Máy lấy file đúng chủ đề, ưu tiên file tiệm mới gửi và file chưa dùng. File đã đăng nghỉ 60 ngày. Kho hết file hợp thì máy dựng bộ ảnh chữ và ghi rõ trong ghi chú.</span>}
        {from === 'bin' && (bin.length ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(64px, 1fr))', gap: 6, maxHeight: 220, overflowY: 'auto', padding: 2 }}>
            {bin.map((b) => {
              const on = ids.includes(b.id);
              return (
                <button key={b.id} type="button" aria-pressed={on} title={b.subject || b.category} onClick={() => toggle(b.id)}
                  style={{ position: 'relative', aspectRatio: '1', borderRadius: 8, overflow: 'hidden', padding: 0, cursor: 'pointer', border: `2px solid ${on ? '#6366f1' : 'transparent'}`, background: 'var(--c0f172a)' }}>
                  {b.kind === 'video' && !b.poster ? <span style={{ fontSize: 18 }}>▶</span> : <img src={b.poster || b.url} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                  {on && <span style={{ position: 'absolute', top: 3, right: 3, fontSize: 11, background: '#6366f1', color: '#fff', borderRadius: 999, padding: '0 5px' }}>{ids.indexOf(b.id) + 1}</span>}
                  {b.kind === 'video' && <span style={{ position: 'absolute', left: 4, bottom: 3, fontSize: 10, color: '#fff', background: 'rgba(0,0,0,.55)', padding: '0 4px', borderRadius: 4 }}>▶</span>}
                </button>
              );
            })}
          </div>
        ) : <span style={{ fontSize: 12, color: 'var(--ink-warn)' }}>Kho chưa có file sẵn sàng. Chọn “Tải file mới từ máy”.</span>)}
        {from === 'new' && (
          <div style={{ display: 'grid', gap: 6 }}>
            <label style={{ ...pick(false), display: 'inline-flex', alignItems: 'center', justifyContent: 'center', borderStyle: 'dashed', opacity: uploading ? 0.5 : 1 }}>
              ＋ Chọn ảnh, clip trong máy
              <input type="file" accept="image/*,video/*" multiple hidden disabled={uploading}
                onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ''; void send(fs); }} />
            </label>
            {files.length > 0 && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {files.map((m) => (
                  <div key={m.url} style={{ position: 'relative', width: 64, height: 64, borderRadius: 8, overflow: 'hidden', border: '1px solid var(--c334155)', background: 'var(--c0f172a)' }}>
                    {m.kind === 'video' && !m.poster ? <div style={{ display: 'grid', placeItems: 'center', height: '100%', fontSize: 18 }}>▶</div> : <img src={m.poster || m.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                    <button type="button" aria-label="Bỏ file này" onClick={() => setFiles(files.filter((x) => x.url !== m.url))} style={{ position: 'absolute', top: 2, right: 2, width: 20, height: 20, borderRadius: 999, border: 0, background: 'rgba(0,0,0,.6)', color: '#fff', fontSize: 11, cursor: 'pointer' }}>✕</button>
                  </div>
                ))}
              </div>
            )}
            {upMsg && <span style={{ fontSize: 12, color: uploading ? 'var(--c94a3b8)' : 'var(--ink-bad)' }}>{upMsg}</span>}
            <span style={{ fontSize: 12, color: 'var(--ink-warn)', lineHeight: 1.5 }}>File mới được đưa thẳng vào bài và lưu vào kho. Máy chưa thiết kế trên file vừa tải; kho kiểm xong thì bấm “Máy làm lại bài” để máy thiết kế.</span>
          </div>
        )}
      </div>

      <div style={{ display: 'grid', gap: 6 }}>
        <span style={label}>3 · Content</span>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 6 }}>
          <button type="button" aria-pressed={!own} onClick={() => setOwn(false)} style={pick(!own)}>Máy viết theo ý chính</button>
          <button type="button" aria-pressed={own} onClick={() => setOwn(true)} style={pick(own)}>Tôi tự viết</button>
        </div>
        {own && (
          <textarea aria-label="Content tự viết" value={message} rows={5} onChange={(e) => setMessage(e.target.value)} placeholder="Viết bằng ngôn ngữ của thị trường tiệm. Máy giữ nguyên chữ, chỉ thêm phần liên hệ và chia lại cho từng kênh."
            style={{ ...field, padding: 10, lineHeight: 1.55, resize: 'vertical' }} />
        )}
      </div>

      <label style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 12, color: 'var(--c94a3b8)' }}>
        <span style={label}>4 · Giờ đăng</span>
        <input type="time" value={time} onChange={(e) => setTime(e.target.value)} style={{ ...field, width: 120 }} />
        <span>giờ của tiệm · máy tự lấy các kênh tiệm đã kết nối</span>
      </label>

      <button type="button" disabled={blocked} onClick={ask}
        style={{ minHeight: 48, borderRadius: 10, border: '1px solid #6366f1', background: '#6366f1', color: '#fff', fontSize: 14, fontWeight: 700, fontFamily: 'inherit', cursor: blocked ? 'default' : 'pointer', opacity: blocked ? 0.5 : 1 }}>
        {busy ? 'Máy đang viết và chọn ảnh… (10–20 giây)' : 'Máy tự làm bài này'}
      </button>
      {why && <span style={{ fontSize: 12, color: 'var(--ink-warn)' }}>{why}</span>}
      <span style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.5 }}>Máy không tự đăng. Làm xong, bài hiện ngay ở đây để anh/chị xem, sửa rồi mới duyệt lên lịch.</span>
    </div>
  );
}
