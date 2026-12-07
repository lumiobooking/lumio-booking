import { randomUUID } from 'crypto';

/**
 * Ngọc's memory of ONE salon (rt340) — ported from the agency tool's "bộ não
 * theo khách". What the AI must remember every time it cuts a video for this
 * salon: names and services spelled right, the owner's standing rules, style
 * recipes learned from sample videos, a house style so this salon's videos do
 * not look like the shop next door's, and what it learned from approved videos.
 *
 * Kept in the salon's own settings row (settings.key = 'ai_video_brain',
 * fenced by tenantId) — never shared, never read across salons.
 */

export const BRAIN_KEY = 'ai_video_brain';
export type AvBrainSample = { id: string; title: string; recipe: string; createdAt: string };
export type AvBrain = { terms: string[]; notes: string[]; samples: AvBrainSample[]; signature: string; learned: string[] };
export const BRAIN_LIMITS = { terms: 80, termLen: 60, notes: 30, noteLen: 240, samples: 8, recipeLen: 1800, learned: 24, signatureLen: 400 } as const;

/** Starting house styles. A salon gets one picked from its own id, so neighbours rarely share one; the owner can rewrite it. */
export const SIGNATURES = [
  'Phụ đề hộp kem ở giữa, chữ thường; cụm từ khoá chữ hẹp viền đen và vàng nổi đặt ngang ngực; nhịp nhanh, cắt thẳng; hiệu ứng âm thanh tiết chế.',
  'Phụ đề chữ to viền đen ở dưới, VIẾT HOA; cụm từ khoá đỏ viền trắng và trắng đậm; chuyển cảnh giật phóng ở chỗ đổi ý; năng động, mạnh mẽ.',
  'Phụ đề karaoke ở dưới; cụm từ khoá vàng nổi đặt trên đầu; dùng thẻ giấy ghi chú cho ý chính; nhịp vừa, thân thiện.',
  'Phụ đề nền mờ ở dưới, chữ thường; cụm từ khoá trắng đậm ngang ngực, thưa (8-10 giây một cụm); ít hiệu ứng, chuyển cảnh mờ dần; sang trọng, chậm rãi.',
  'Phụ đề hộp kem ở trên; cụm từ khoá đỏ viền trắng và vàng nổi ngang ngực; chuyển cảnh loé sáng; có tiếng ting cho ưu đãi; trẻ trung, vui.',
  'Phụ đề chữ to viền đen ở giữa, chữ thường; cụm từ khoá chữ hẹp viền đen đặt dưới cằm; chuyển cảnh trượt; phóng gần xen kẽ mỗi cảnh; nhịp rất nhanh.',
  'Phụ đề hộp kem ở dưới; thẻ giấy ghi chú là điểm nhấn chính (2-3 thẻ), cụm từ khoá trắng đậm bổ trợ; nhịp vừa, kiểu chia sẻ kiến thức.',
  'Phụ đề karaoke ở giữa, VIẾT HOA; cụm từ khoá vàng nổi và đỏ viền trắng xen kẽ, dày (5 giây một cụm); giật phóng + tiếng bụp; kiểu bán hàng sôi nổi.',
] as const;

export const signatureFor = (tenantId: string) => SIGNATURES[Array.from(tenantId).reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7) % SIGNATURES.length];

const lines = (v: unknown, max: number, len: number): string[] =>
  Array.isArray(v) ? Array.from(new Set(v.filter((x): x is string => typeof x === 'string').map((x) => x.trim().replace(/\s+/g, ' ').slice(0, len)).filter(Boolean))).slice(0, max) : [];

export function readBrain(raw: unknown): AvBrain {
  const j = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const samples = (Array.isArray(j.samples) ? j.samples : [])
    .map((s): AvBrainSample | null => {
      const o = (s ?? {}) as Record<string, unknown>;
      return typeof o.id === 'string' && typeof o.recipe === 'string' && o.recipe.trim()
        ? { id: o.id, title: String(o.title ?? '').slice(0, 120), recipe: o.recipe.slice(0, BRAIN_LIMITS.recipeLen), createdAt: String(o.createdAt ?? '') }
        : null;
    })
    .filter((s): s is AvBrainSample => s !== null)
    .slice(0, BRAIN_LIMITS.samples);
  return {
    terms: lines(j.terms, BRAIN_LIMITS.terms, BRAIN_LIMITS.termLen),
    notes: lines(j.notes, BRAIN_LIMITS.notes, BRAIN_LIMITS.noteLen),
    samples,
    signature: typeof j.signature === 'string' ? j.signature.trim().slice(0, BRAIN_LIMITS.signatureLen) : '',
    learned: lines(j.learned, BRAIN_LIMITS.learned, BRAIN_LIMITS.noteLen),
  };
}

export type BrainPatch = { terms?: string[]; notes?: string[]; removeSampleId?: string; addSample?: AvBrainSample; signature?: string; learned?: string[]; addLearned?: string[] };

export function patchBrain(cur: AvBrain, patch: BrainPatch): AvBrain {
  return {
    terms: patch.terms ? lines(patch.terms, BRAIN_LIMITS.terms, BRAIN_LIMITS.termLen) : cur.terms,
    notes: patch.notes ? lines(patch.notes, BRAIN_LIMITS.notes, BRAIN_LIMITS.noteLen) : cur.notes,
    samples: [...(patch.addSample ? [patch.addSample] : []), ...cur.samples.filter((s) => s.id !== patch.removeSampleId)].slice(0, BRAIN_LIMITS.samples),
    signature: patch.signature !== undefined ? patch.signature.trim().slice(0, BRAIN_LIMITS.signatureLen) : cur.signature,
    // newest first; when full, the oldest falls off
    learned: lines([...(patch.addLearned ?? []), ...(patch.learned ?? cur.learned)], BRAIN_LIMITS.learned, BRAIN_LIMITS.noteLen),
  };
}

/** What goes into every request to the AI. Empty when there is nothing yet. */
export function brainPrompt(b: AvBrain): string {
  const parts: string[] = [];
  if (b.signature) parts.push(`PHONG CÁCH RIÊNG CỦA TIỆM NÀY (giữ nhất quán giữa các video của tiệm, để không giống tiệm khác — coi như yêu cầu nêu rõ kiểu):\n${b.signature}`);
  if (b.learned.length) parts.push(`ĐIỀU ĐÃ GHI NHẬN TỪ CÁC VIDEO TRƯỚC CỦA TIỆM (ưu tiên làm theo):\n${b.learned.map((t) => `- ${t}`).join('\n')}`);
  if (b.terms.length) parts.push(`TỪ ĐIỂN RIÊNG (cách viết đúng của tên riêng / tên dịch vụ):\n${b.terms.map((t) => `- ${t}`).join('\n')}`);
  if (b.notes.length) parts.push(`GHI NHỚ CỦA TIỆM (bắt buộc tuân theo):\n${b.notes.map((t) => `- ${t}`).join('\n')}`);
  if (b.samples.length) parts.push(`CÔNG THỨC TỪ VIDEO MẪU (bắt chước phong cách, không chép nội dung):\n${b.samples.map((s) => `• ${s.title || 'Video mẫu'}: ${s.recipe}`).join('\n')}`);
  return parts.join('\n\n');
}

/** A standing instruction in chat ("lần sau…", "luôn…", "đừng bao giờ…") is remembered at once. */
const STANDING = /(lần sau|từ nay|từ giờ|luôn luôn|\bluôn\b|đừng bao giờ|không bao giờ|mặc định|video nào cũng|các video sau|from now on|always|never|next time)/i;
export const standingNote = (message: string): string | null => (STANDING.test(message) ? message.trim().replace(/\s+/g, ' ').slice(0, BRAIN_LIMITS.noteLen) : null);

type FetchFn = typeof fetch;

export const LEARN_SYSTEM = `Bạn là biên tập viên dựng video ngắn 9:16. Bạn nhận các khung hình chụp cách đều từ MỘT video mẫu (theo thứ tự thời gian) và phải rút ra "công thức dựng" để một AI khác bắt chước phong cách đó.
AI kia chỉ có các công cụ sau: cắt lời; phụ đề (hộp kem gõ kiểu máy chữ / chữ to viền đen / karaoke / nền mờ; vị trí trên - giữa - dưới); cụm từ khoá 3 tầng (nhãn nhỏ + chữ to + dòng viết tay; kiểu chữ to: viền đen, trắng đậm, vàng nổi, đỏ viền trắng; vị trí ngang ngực / dưới cằm / trên đầu); phóng gần theo cảnh; chuyển cảnh (cắt thẳng, giật phóng, loé sáng, trượt, mờ dần); hiệu ứng âm thanh ngắn; nhạc nền; màn kêu gọi cuối.
Viết công thức bằng tiếng Việt, tối đa 1200 ký tự, dạng các ý ngắn cách nhau bằng dấu chấm phẩy, gồm: kiểu phụ đề và vị trí; có dùng cụm từ khoá lớn không, mật độ (mấy giây một cụm), kiểu chữ và màu chủ đạo, vị trí hay dùng; chữ hoa hay thường; nhịp đổi khung hình / phóng gần; có màn mở đầu và màn kết thế nào; cảm giác chung (trẻ trung, sang, nghiêm túc…). Chỉ mô tả điều THẤY được trong khung hình; không đoán nội dung lời nói; hiệu ứng nào nằm ngoài bộ công cụ thì ghi "ngoài khả năng: …" ở cuối. Chỉ trả về công thức, không mở đầu, không giải thích.`;

/** The AI looks at frames of a sample video → a style recipe. frames = base64 JPEG without the data: prefix. */
export async function learnFromFrames(model: string, title: string, note: string, frames: string[], fetchFn: FetchFn = fetch, env: Record<string, string | undefined> = process.env): Promise<{ sample: AvBrainSample; tokensIn: number; tokensOut: number; model: string }> {
  const apiKey = String(env.ANTHROPIC_API_KEY ?? '').trim();
  if (!apiKey) throw new Error('Máy chủ chưa có khoá AI — báo Lumio.');
  const content: Array<Record<string, unknown>> = frames.map((data) => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } }));
  content.push({ type: 'text', text: `Đây là ${frames.length} khung hình của video mẫu "${title || 'không tên'}".${note ? ` Ghi chú: ${note}` : ''}\nHãy viết công thức dựng.` });
  const res = await fetchFn('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    signal: AbortSignal.timeout(110_000),
    headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model, max_tokens: 1500, system: LEARN_SYSTEM, messages: [{ role: 'user', content }] }),
  }).catch((e) => {
    throw new Error(e instanceof Error && /abort|timeout/i.test(e.name + e.message) ? 'AI phân tích quá lâu — thử lại với video ngắn hơn.' : 'Không gọi được AI — thử lại sau.');
  });
  const j = (await res.json().catch(() => ({}))) as { content?: Array<{ type?: string; text?: string }>; usage?: { input_tokens?: number; output_tokens?: number }; model?: string; error?: { message?: string } };
  if (!res.ok) throw new Error(`AI không phân tích được video mẫu: ${j.error?.message || `HTTP ${res.status}`}`);
  const recipe = (j.content ?? []).filter((c) => c.type === 'text' && typeof c.text === 'string').map((c) => c.text as string).join('').trim().slice(0, BRAIN_LIMITS.recipeLen);
  if (recipe.length < 40) throw new Error('AI không rút ra được công thức từ video này — thử video khác hoặc ghi chú rõ hơn.');
  return { sample: { id: randomUUID(), title: title.trim().slice(0, 120), recipe, createdAt: new Date().toISOString() }, tokensIn: j.usage?.input_tokens ?? 0, tokensOut: j.usage?.output_tokens ?? 0, model: j.model || model };
}

const REFLECT_SYSTEM = `Bạn giúp ghi nhớ sở thích dựng video của MỘT tiệm. Bạn nhận: các yêu cầu sửa chủ tiệm đã gõ cho 1 video vừa được duyệt, tóm tắt bản cuối cùng, và những điều đã ghi nhớ trước đó.
Hãy rút ra tối đa 3 điều MỚI, bền vững, áp dụng được cho các video SAU của tiệm này (kiểu chữ, vị trí, màu, nhịp, độ dài, cách kêu gọi, điều tiệm không thích…). Bỏ qua yêu cầu chỉ đúng cho riêng video này (cắt giây X, sửa một chữ cụ thể) và điều đã có trong phần đã ghi nhớ.
Mỗi điều 1 dòng tiếng Việt, tối đa 160 ký tự, viết như một quy tắc. Không có gì đáng ghi thì trả đúng chữ KHONG. Không đánh số, không giải thích.`;

/** After a video is approved: what the edit requests teach for next time. Null on any failure — it never blocks anything. */
export async function reflect(model: string, brain: AvBrain, requests: string[], finalSummary: string, fetchFn: FetchFn = fetch, env: Record<string, string | undefined> = process.env): Promise<{ added: string[]; tokensIn: number; tokensOut: number; model: string } | null> {
  if (!requests.length) return null;
  const apiKey = String(env.ANTHROPIC_API_KEY ?? '').trim();
  if (!apiKey) return null;
  const user = `YÊU CẦU SỬA CỦA CHỦ TIỆM (theo thứ tự):\n${requests.slice(-20).map((r) => `- ${r.slice(0, 300)}`).join('\n')}\n\nBẢN CUỐI ĐƯỢC DUYỆT: ${finalSummary}\n\nĐÃ GHI NHỚ TRƯỚC ĐÓ:\n${[...brain.notes, ...brain.learned].map((t) => `- ${t}`).join('\n') || '(chưa có)'}`;
  try {
    const res = await fetchFn('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal: AbortSignal.timeout(40_000),
      headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model, max_tokens: 500, system: REFLECT_SYSTEM, messages: [{ role: 'user', content: user }] }),
    });
    const j = (await res.json().catch(() => ({}))) as { content?: Array<{ type?: string; text?: string }>; usage?: { input_tokens?: number; output_tokens?: number }; model?: string };
    if (!res.ok) return null;
    const text = (j.content ?? []).map((c) => (c.type === 'text' && typeof c.text === 'string' ? c.text : '')).join('');
    const added = text.split('\n').map((l) => l.replace(/^[-•*\d.\s]+/, '').trim()).filter((l) => l.length >= 8 && !/^KHONG$/i.test(l)).slice(0, 3);
    return { added, tokensIn: j.usage?.input_tokens ?? 0, tokensOut: j.usage?.output_tokens ?? 0, model: j.model || model };
  } catch {
    return null;
  }
}
