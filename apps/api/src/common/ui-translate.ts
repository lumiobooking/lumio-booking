/**
 * rt545 — TRANSLATE A PAGE'S OWN WORDS FOR A READER WHO PICKED ENGLISH.
 *
 * The client's plan link (report, plan, month calendar) is written in
 * Vietnamese — by the team and by the server's own sentences. A salon owner's
 * partner or manager who reads English pressed "EN" and only the menu moved.
 * The page now sends the Vietnamese strings it shows; this file turns them
 * into English, one short line each, cached so the same sentence is paid
 * for once.
 *
 * Pure helpers + a small in-process cache. The caller owns auth (the link
 * token) and the rate limit; nothing here knows which salon asked.
 */
import { createHash } from 'crypto';
import { chat as llmChat } from './llm';

export const MAX_STRINGS = 120;
export const MAX_CHARS = 600;
const VI = /[àáâãèéêìíòóôõùúýăđĩũơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i;

const cache = new Map<string, string>();
const CACHE_MAX = 20_000;

const key = (lang: string, s: string) => createHash('sha1').update(`${lang}\u0000${s}`).digest('hex');

/** Only strings worth translating: Vietnamese, not too long, no duplicates. */
export function cleanStrings(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const r of raw) {
    if (typeof r !== 'string') continue;
    const s = r.trim();
    if (!s || s.length > MAX_CHARS || !VI.test(s) || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
    if (out.length >= MAX_STRINGS) break;
  }
  return out;
}

/** Reads the model's answer: a JSON array of strings, same length as asked, else null. */
export function parseReply(text: string, n: number): string[] | null {
  const m = String(text ?? '').match(/\[[\s\S]*\]/);
  if (!m) return null;
  try {
    const arr = JSON.parse(m[0]);
    if (!Array.isArray(arr) || arr.length !== n || arr.some((x) => typeof x !== 'string')) return null;
    return arr as string[];
  } catch { return null; }
}

export type Ask = (system: string, user: string) => Promise<{ text: string; usage?: { model?: string; input?: number; output?: number } } | null>;

const defaultAsk: Ask = async (system, user) => {
  if (!process.env.ANTHROPIC_API_KEY && !process.env.OPENAI_API_KEY) return null;
  const out = await llmChat({ system, messages: [{ role: 'user', content: user }], max_tokens: 4000, timeoutMs: 45_000 }).catch(() => null);
  if (!out || !(out as { ok: boolean }).ok) return null;
  const reply = (out as unknown as { reply: { content?: { type: string; text?: string }[]; usage?: { model?: string; input?: number; output?: number } } }).reply;
  return { text: (reply.content ?? []).filter((b) => b.type === 'text').map((b) => b.text ?? '').join(''), usage: reply.usage };
};

/**
 * Translate `strings` to English. Returns a map original → English; a string
 * the model could not do is simply missing (the page keeps the Vietnamese).
 */
export async function translateStrings(strings: string[], ask: Ask = defaultAsk, onUsage?: (u: { model?: string; input?: number; output?: number }) => void): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const todo: string[] = [];
  for (const s of strings) {
    const hit = cache.get(key('en', s));
    if (hit !== undefined) out[s] = hit; else todo.push(s);
  }
  for (let i = 0; i < todo.length; i += 40) {
    const part = todo.slice(i, i + 40);
    const system = 'You translate the interface and report text of a marketing report for a small US/Canada/Australia salon or restaurant from Vietnamese into natural, plain American English. Keep numbers, money, dates, names, emoji and punctuation as they are. Keep it short like the original. Answer with a JSON array of strings only, same order and same length as the input.';
    const r = await ask(system, JSON.stringify(part)).catch(() => null);
    if (r?.usage) onUsage?.(r.usage);
    const got = r ? parseReply(r.text, part.length) : null;
    if (!got) continue;
    part.forEach((s, j) => {
      const en = got[j].trim();
      if (!en) return;
      out[s] = en;
      if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
      cache.set(key('en', s), en);
    });
  }
  return out;
}

/** Tests only. */
export function _clearTranslateCache(): void { cache.clear(); }
