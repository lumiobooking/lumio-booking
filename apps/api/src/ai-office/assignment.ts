import { AgentKey, isAgentKey } from './agents';

/**
 * "Giao việc cho Thư" (rt335): the owner writes a job in plain words; Thư
 * reads it and turns it into ONE concrete draft for the right desk —
 *
 *   post     → Mây: a ready-to-edit caption for the salon's page
 *   message  → Vy: a short message for a group of the salon's own clients
 *   note     → Thư: a job that is not a draft (a reminder, a question), noted
 *
 * Nothing here sends or posts anything. A draft goes to the approval tray
 * (or, at Thư's looser levels, onto the team's board as a draft); a message
 * is sent by the Lumio team through the salon's campaign tools after the
 * owner approves. Pure prompt + parser, tested in assignment.spec.ts.
 */

export type AssignKind = 'post' | 'message' | 'note';
export const SEGMENTS = ['new', 'regular', 'at_risk', 'lost', 'all'] as const;
export type Segment = (typeof SEGMENTS)[number];

export interface AssignDraft {
  kind: AssignKind;
  agent: AgentKey;
  title: string;
  draft: string;
  segment: Segment | null;
  reply: string;
}

export function assignPrompt(input: { salon: string; industry: 'salon' | 'restaurant'; text: string; hint: AgentKey }): { system: string; user: string } {
  const trade = input.industry === 'restaurant' ? 'nhà hàng' : 'tiệm nail';
  const system = [
    `Bạn là Thư, trợ lý của chủ ${trade} "${input.salon}". Chủ vừa giao một việc bằng lời.`,
    'Biến việc đó thành ĐÚNG MỘT bản nháp, chọn một loại:',
    '- "post": một bài đăng Facebook/Instagram cho tiệm (giọng thân thiện, ngắn gọn, 2–5 câu, có lời mời đặt lịch, không bịa giá hay khuyến mãi mà chủ không nói).',
    '- "message": một tin nhắn ngắn gửi cho một nhóm khách của tiệm (tối đa 300 ký tự, xưng "tiệm", gọi khách là "anh/chị", không bịa ưu đãi chủ không nói). Chọn nhóm: new (khách mới), regular (khách quen), at_risk (lâu chưa quay lại 45–90 ngày), lost (trên 90 ngày), all.',
    '- "note": việc không phải bài đăng hay tin nhắn — chỉ ghi nhận.',
    'Không hứa đã gửi hay đã đăng gì: mọi bản nháp chờ chủ duyệt.',
    'Trả về DUY NHẤT một JSON, không giải thích: {"kind":"post|message|note","title":"tối đa 80 ký tự","draft":"nội dung bản nháp (rỗng nếu note)","segment":"new|regular|at_risk|lost|all|null","reply":"một câu Thư trả lời chủ, ví dụ: Em đã soạn bài, anh/chị duyệt giúp em nhé."}',
  ].join('\n');
  const user = `Việc chủ giao (cho ${input.hint}): ${input.text}`;
  return { system, user };
}

/** The model's answer → a draft we trust, or null. Never throws. */
export function parseAssign(raw: string, hint: AgentKey): AssignDraft | null {
  const m = String(raw ?? '').match(/\{[\s\S]*\}/);
  if (!m) return null;
  let o: Record<string, unknown>;
  try { o = JSON.parse(m[0]); } catch { return null; }
  const kind = (['post', 'message', 'note'] as const).find((k) => k === o.kind);
  if (!kind) return null;
  const title = String(o.title ?? '').trim().slice(0, 140);
  const draft = String(o.draft ?? '').trim().slice(0, kind === 'message' ? 320 : 2000);
  if (!title) return null;
  if ((kind === 'post' || kind === 'message') && draft.length < 10) return null;
  const seg = SEGMENTS.find((s) => s === o.segment) ?? null;
  const agent: AgentKey = kind === 'post' ? 'may' : kind === 'message' ? 'vy' : (isAgentKey(hint) ? hint : 'thu');
  return {
    kind, agent, title, draft: kind === 'note' ? '' : draft,
    segment: kind === 'message' ? (seg ?? 'all') : null,
    reply: String(o.reply ?? '').trim().slice(0, 200),
  };
}

/**
 * rt353: a spoken job that opens with a name ("Mây ơi, đăng bài khuyến mãi
 * tuần này") goes to that assistant; the name and the call words are taken
 * off. Nothing recognised → no agent, the text as it was.
 */
export function agentFromSpeech(text: string, agents: { key: AgentKey; name: string }[]): { agent: AgentKey | null; text: string } {
  const raw = String(text ?? '').normalize('NFC').trim();
  // Accents kept: "Năm nay…" is not a job for Nam, "Mấy giờ…" not one for Mây.
  const fold = (v: string) => v.normalize('NFC').toLowerCase();
  const head = fold(raw).replace(/^(nhờ|giao cho|cho|em|bé|chị|anh)\s+/, '');
  const offset = fold(raw).length - head.length;
  for (const a of agents) {
    const n = fold(a.name);
    if (head === n || head.startsWith(`${n} `) || head.startsWith(`${n},`) || head.startsWith(`${n}.`)) {
      const rest = raw.slice(offset + a.name.length).replace(/^[\s,.:;!-]*(ơi|oi|à|a|nhé|nhe)?[\s,.:;!-]*/i, '').trim();
      return { agent: a.key, text: rest ? rest.charAt(0).toUpperCase() + rest.slice(1) : raw };
    }
  }
  return { agent: null, text: raw };
}
