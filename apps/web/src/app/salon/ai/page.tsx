'use client';

/**
 * /salon/ai — THE SALON'S AI, SET UP IN ONE PLACE.
 *
 * Every note that shapes what the hotline, Messenger, Instagram, Zalo and the
 * website chat say lives here, grouped by who reads it:
 *   - Shared by every channel: persona & languages, the salon's knowledge,
 *     the owner's instructions (and the questions the AI could not answer),
 *     booking & hand-off, customer memory;
 *   - Messages only: the chat greeting (the same one the Facebook Page
 *     shows), extra notes for chat, how long the AI stays quiet, follow-ups;
 *   - Hotline only: the phone greeting (the keypad menu says it too), extra
 *     notes for the phone, how the caller's language is found, the transfer
 *     number, silence;
 *   - Checking: health, a sandbox and the logs.
 * The Messenger and Hotline pages keep only their wiring (page, number,
 * ringing). Notes typed on their old boxes are moved in here once, with an
 * Undo (banner at the top). Mockup: canvas "AI — Một chỗ cài đặt".
 */
import { VoiceQualityBox } from '../../../components/VoiceQualityBox';
import { onClientLink } from '../../../lib/client-drawer';
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '../../../lib/auth';
import { apiFetch } from '../../../lib/api';
import { useLang } from '../../../lib/i18n';
import { ui } from '../../../lib/ui';
import { useIsMobile } from '../../../lib/responsive';
import { FollowUpBox } from '../../../components/FollowUpBox';
import { AiInstructionsTab } from '../../../components/AiInstructionsTab';
import { TeachAiPanel, canTeachAi, type InsChannel } from '../../../components/TeachAiPanel';
import { usePaged } from '../../../components/ListFilter';
import { BotReportBox } from '../../../components/BotReportBox';
import { PhotoLibrary } from '../../../components/photos/PhotoLibrary';
import { KnowledgeGapsBox } from '../../../components/KnowledgeGapsBox';
import { AiTop, AiStepBar, AiWatch, type AiStep } from '../../../components/ai/AiOnePage';
import { aiTiles, readiness, type AiOverview, type ReadyGo } from '../../../lib/ai-readiness';
import { Empty, PageBar, Search, SubTabs, Switch, type SubTab, ghostBtn as kitGhost, primaryBtn as kitPrimary } from '../../../components/ai/aiKit';

type Lang = 'en' | 'vi' | 'es' | 'zh' | 'ko' | 'fr' | 'ja';
type Tab = 'home' | 'learn' | 'sim' | 'overview' | 'teach' | 'persona' | 'knowledge' | 'booking' | 'chat' | 'voice' | 'memory' | 'sandbox' | 'photos';
const TABS: Tab[] = ['home', 'learn', 'sim', 'persona', 'knowledge', 'teach', 'photos', 'booking', 'memory', 'chat', 'voice', 'overview', 'sandbox'];
/**
 * Five tabs, in the order an owner needs them (mockup "Trang AI 5 thẻ", 16/11/2026):
 * how the AI is doing → what it needs to be taught → what it knows → trying it → settings.
 * A tab with several sections shows them as a row of pills under the tab bar.
 */
type Group = 'home' | 'learn' | 'knowledge' | 'check' | 'settings';
const GROUPS: { id: Group; vi: string; en: string; tabs: Tab[] }[] = [
  { id: 'home', vi: 'Tổng quan', en: 'Overview', tabs: ['home'] },
  { id: 'learn', vi: 'Cần dạy', en: 'To teach', tabs: ['learn'] },
  { id: 'knowledge', vi: 'Kiến thức', en: 'Knowledge', tabs: ['knowledge', 'teach', 'photos', 'memory'] },
  { id: 'check', vi: 'Thử & kiểm tra', en: 'Try & check', tabs: ['sandbox', 'sim', 'overview'] },
  { id: 'settings', vi: 'Cài đặt', en: 'Settings', tabs: ['persona', 'booking', 'chat', 'voice'] },
];
/**
 * ONE PAGE, FOUR STEPS (17/11/2026, release channel `aiPageV2`): the same
 * sections, in the order the work is done — teach it, try it, switch it on,
 * watch it. Where the new layout is not live, the five tabs above stand.
 */
const STEPS: { id: AiStep; tabs: Tab[] }[] = [
  { id: 'teach', tabs: ['learn', 'teach', 'knowledge', 'photos', 'memory'] },
  { id: 'try', tabs: ['sandbox', 'sim'] },
  { id: 'on', tabs: ['chat', 'voice', 'persona', 'booking'] },
  { id: 'watch', tabs: ['overview'] },
];
const stepOf = (t: Tab): AiStep => STEPS.find((x) => x.tabs.includes(t))?.id ?? 'teach';
/** Remembered per salon so the second visit paints the right layout at once. */
function readAiUi(tenantId: string | null | undefined): AiOverview | null {
  try { const o = JSON.parse(window.localStorage.getItem(`lumio_ai_ui:${tenantId ?? 'none'}`) || 'null') as AiOverview | null; return o && typeof o.v2 === 'boolean' && o.numbers ? o : null; } catch { return null; }
}
const groupOf = (t: Tab): Group => GROUPS.find((g) => g.tabs.includes(t))?.id ?? 'home';
/** One small picture per section, so the list reads at a glance. */
const TAB_ICON: Record<Tab, string> = { home: '📊', learn: '🎓', sim: '🎭', persona: '🙂', knowledge: '📚', teach: '✍️', booking: '📅', memory: '🗂️', photos: '🖼️', chat: '💬', voice: '📞', overview: '🩺', sandbox: '🧪' };
/** Old links (?tab=channels) land on the messages section. */
const ALIAS: Record<string, Tab> = { channels: 'chat', 'photo-library': 'photos' };
const LANGS: { id: Lang; label: string }[] = [
  { id: 'en', label: 'English' }, { id: 'vi', label: 'Tiếng Việt' }, { id: 'es', label: 'Español' },
  { id: 'zh', label: '中文' }, { id: 'ko', label: '한국어' }, { id: 'fr', label: 'Français' }, { id: 'ja', label: '日本語' },
];

interface Brain {
  persona: { agentName: string; tone: 'warm' | 'professional' | 'brief'; intro: string; greeting: string; signoff: string };
  languages: { primary: Lang; allowed: Lang[]; voiceOpening: 'auto' | 'menu' | 'single' };
  knowledge: { facts: { label: string; value: string; on: boolean; from?: string; until?: string }[]; rules: string };
  booking: { canBook: boolean; allowGroup: boolean; maxParty: number; canReschedule: boolean; canCancel: boolean; askExtras: boolean; whenFull: 'offer-nearest' | 'say-full' | 'waitlist'; sendLinks?: boolean; linkUrl?: string };
  handoff: { transferNumber: string; silenceRetries: number; staffQuietMins: number; notifyOwnerPush: boolean; notifyDeskPush: boolean; notifyOwnerSms: boolean; when?: string[] };
  channels: { voice: { greeting: string; extra: string }; chat: { greeting: string; extra: string; sendPhotos: boolean; nudgeHours: number; yieldMins: number; answersOnly?: boolean } };
  version: number; updatedAt: string | null; updatedBy: string | null;
}
interface OldNote { source: string; where: { vi: string; en: string }; into: { vi: string; en: string }; text: string }
interface View {
  brain: Brain; legacy: boolean; canEdit: boolean; salon: { name: string; market: string };
  oldNotes?: { notes: OldNote[]; mergedAt: string | null; canUndo: boolean };
  channels: { voice: { provisioned: boolean; enabled: boolean; number: string | null; mode: string; schedule: string }; messenger: { connected: boolean; enabled: boolean; pageName: string | null; instagram: boolean } };
}
interface Health { days: number; total: number; byChannel: Record<string, number>; booked: number; bookedCount: number; endReasons: Record<string, number>; slowTurns: number; errorEnds: number; refusedBookings: number; openCallbacks: number; labels: Record<string, { vi: string; en: string }> }
interface Callback { id: string; channel: string; reason: string; summary: string; phone: string | null; name: string | null; customerId: string | null; createdAt: string; doneAt: string | null }
interface Session { id: string; channel: string; externalId: string; customerId: string | null; customerName: string | null; phone: string | null; lang: string | null; outcome: string; endReason: string; turns: number; toolCalls: number; slowTurns: number; maxTurnMs: number; bookedIds: string[]; failures: { at: string; what: string }[]; startedAt: string; endedAt: string | null }
interface MemoryRow { customerId: string; name: string | null; phone: string | null; preferredLang: string | null; lastChannel: string | null; lastContactAt: string | null; openIntent: string | null; profileShort: string }
interface MemoryDetail { customer: { id: string; name: string; phone: string | null; email: string | null }; memory: { profile: string; preferredLang: string | null; openIntent: { text: string; at: string; channel: string } | null; lastChannel: string | null; lastContactAt: string | null; salonNote: string } | null; sessions: Session[]; visits: { at: string; service: string; staff: string | null; priceCents: number }[] }

const L = (vi: boolean, v: string, e: string) => (vi ? v : e);
const CH_LABEL: Record<string, string> = { voice: 'Hotline', messenger: 'Messenger', instagram: 'Instagram', zalo: 'Zalo', web: 'Web chat' };

export default function AiBrainPage() {
  return <Suspense fallback={null}><Inner /></Suspense>;
}

function Inner() {
  const { token } = useAuth();
  const { lang } = useLang();
  const vi = lang === 'vi';
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const phone = useIsMobile(720);
  const asked = params.get('tab') ?? '';
  const chosen: Tab | null = (TABS as string[]).includes(asked) ? (asked as Tab) : ALIAS[asked] ?? null;
  // THE ONE-PAGE LAYOUT — live only where the release channel says so.
  const tenantKey = useAuth().user?.tenantId ?? null;
  const [ov, setOv] = useState<AiOverview | null>(null);
  const loadOv = useCallback(() => {
    if (!token) return;
    apiFetch<AiOverview>('/messenger/ai-overview', { token }).then((r) => {
      if (!r || typeof r.v2 !== 'boolean') return;
      setOv(r);
      try { window.localStorage.setItem(`lumio_ai_ui:${tenantKey ?? 'none'}`, JSON.stringify(r)); } catch { /* fine without */ }
    }).catch(() => undefined); // an older server, or a role that may not read it: the page stays as it was
  }, [token, tenantKey]);
  useEffect(() => { setOv(readAiUi(tenantKey)); loadOv(); }, [tenantKey, loadOv]);
  const v2 = !!ov?.v2;
  // Old layout: opens on Tổng quan. New layout: the overview is always on top, so it opens on step 1.
  const tab: Tab = v2 ? (chosen && chosen !== 'home' ? chosen : 'learn') : (chosen ?? 'home');
  const setTab = (t: Tab) => router.replace(`${pathname}?tab=${t}`);
  // How many questions wait to be taught — the number on the "Cần dạy" tab (owner / manager only; anyone else sees none).
  const [toTeach, setToTeach] = useState<number | null>(null);
  useEffect(() => {
    if (!token) return;
    apiFetch<{ open: unknown[] }>('/messenger/knowledge-gaps', { token }).then((r) => setToTeach(r?.open?.length ?? 0)).catch(() => setToTeach(null));
  }, [token, tab]);

  // What the readiness list needs beyond the overview: old notes that contradict the documents, the last sample run, linked documents.
  const [conflicts, setConflicts] = useState<number | null>(null);
  const [simLast, setSimLast] = useState<{ passed: number; total: number; stale?: boolean } | null>(null);
  const [linkCount, setLinkCount] = useState(0);
  useEffect(() => {
    if (!token || !v2) return;
    apiFetch<KTest | null>('/ai-brain/knowledge-test', { token }).then((t) => setConflicts(t ? (t.conflicts ?? []).filter((c) => !c.off && c.label).length : null)).catch(() => setConflicts(null));
    apiFetch<{ at: string; passed: number; total: number; stale?: boolean } | null>('/ai-brain/simulations', { token }).then((r) => setSimLast(r && r.at ? { passed: r.passed, total: r.total, stale: r.stale } : null)).catch(() => setSimLast(null));
    apiFetch<{ items: unknown[] }>('/ai-brain/sources', { token }).then((r) => setLinkCount(Array.isArray(r?.items) ? r.items.length : 0)).catch(() => setLinkCount(0));
  }, [token, v2, tab]);
  const [aiBusy, setAiBusy] = useState(false);

  const [view, setView] = useState<View | null>(null);
  const [brain, setBrain] = useState<Brain | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!token) return;
    apiFetch<View>('/ai-brain/settings', { token }).then((v) => { setView(v); setBrain(v.brain); setDirty(false); }).catch((e) => setMsg(e instanceof Error ? e.message : 'Error'));
  }, [token]);
  useEffect(() => { load(); }, [load]);

  const patch = (fn: (b: Brain) => Brain) => { setBrain((b) => (b ? fn(b) : b)); setDirty(true); setMsg(null); };
  const save = async () => {
    if (!brain) return;
    setBusy(true); setMsg(null);
    try {
      const next = await apiFetch<Brain>('/ai-brain/settings', { method: 'PATCH', token, body: brain });
      // The chat greeting's home is the Messenger connection: saving it there
      // also puts it on the Page's welcome screen.
      if (view && view.channels.messenger.connected && brain.channels.chat.greeting !== view.brain.channels.chat.greeting) {
        await apiFetch('/messenger/settings', { method: 'POST', token, body: { greeting: brain.channels.chat.greeting } }).catch(() => undefined);
        next.channels.chat.greeting = brain.channels.chat.greeting;
      }
      setBrain(next); setDirty(false);
      setView((v) => (v ? { ...v, brain: next, legacy: false } : v));
      setMsg(L(vi, `✓ Đã lưu — phiên bản ${next.version}, áp dụng cho mọi kênh`, `✓ Saved — version ${next.version}, applied to every channel`));
    } catch (e) { setMsg(e instanceof Error ? e.message : 'Error'); }
    finally { setBusy(false); }
  };

  if (!view || !brain) return <div style={{ padding: 24, color: msg ? 'var(--ink-bad)' : 'var(--c94a3b8)' }}>{msg ?? L(vi, 'Đang tải…', 'Loading…')}</div>;
  const canEdit = view.canEdit;

  const tabLabel: Record<Tab, string> = {
    home: L(vi, 'Tổng quan', 'Overview'),
    learn: L(vi, 'Cần dạy', 'To teach'),
    sim: L(vi, 'Mô phỏng khách', 'Customer simulations'),
    persona: L(vi, 'Nhân cách & ngôn ngữ', 'Persona & languages'),
    knowledge: L(vi, 'Kiến thức tiệm', 'The salon’s knowledge'),
    teach: L(vi, 'Lời dặn của chủ tiệm', 'Owner’s instructions'),
    booking: L(vi, 'Đặt lịch & chuyển người', 'Booking & hand-off'),
    memory: L(vi, 'Trí nhớ khách', 'Customer memory'),
    photos: L(vi, 'Ảnh gửi khách', 'Photos for customers'),
    chat: L(vi, 'Cách trả lời tin nhắn', 'How it answers messages'),
    voice: L(vi, 'Cách nói trên điện thoại', 'How it talks on the phone'),
    overview: L(vi, 'Sức khoẻ & việc gọi lại', 'Health & callbacks'),
    sandbox: L(vi, 'Thử AI & nhật ký', 'Try it & logs'),
  };
  const tabSub: Partial<Record<Tab, string>> = {
    persona: [brain.persona.agentName, brain.languages.allowed.map((l) => l.toUpperCase()).join(', ')].filter(Boolean).join(' · '),
    knowledge: L(vi, `${brain.knowledge.facts.length} điều AI cần biết`, `${brain.knowledge.facts.length} things to know`),
    booking: [brain.booking.canBook ? L(vi, 'Tự đặt', 'Books') : L(vi, 'Không tự đặt', 'No booking'), brain.booking.allowGroup ? L(vi, `nhóm ≤ ${brain.booking.maxParty}`, `groups ≤ ${brain.booking.maxParty}`) : ''].filter(Boolean).join(' · '),
    chat: brain.channels.chat.greeting ? L(vi, 'Có lời chào', 'Greeting set') : L(vi, 'Chưa có lời chào', 'No greeting'),
    voice: brain.handoff.transferNumber ? L(vi, `Chuyển ${brain.handoff.transferNumber}`, `Transfers to ${brain.handoff.transferNumber}`) : L(vi, 'Chưa có số chuyển máy', 'No transfer number'),
  };
  const group = GROUPS.find((g) => g.id === groupOf(tab)) ?? GROUPS[0];
  const groupTabs: SubTab<Group>[] = GROUPS.map((g) => ({
    id: g.id, label: vi ? g.vi : g.en,
    ...(g.id === 'learn' && toTeach != null ? { count: toTeach, tone: 'warn' as const } : {}),
  }));
  void tabSub; void phone;

  // ---- the one-page layout ----
  const step = stepOf(tab);
  const activeTabs = v2 ? (STEPS.find((x) => x.id === step) ?? STEPS[0]).tabs : group.tabs;
  if (v2) {
    // The owner's words for the same sections.
    Object.assign(tabLabel, {
      learn: L(vi, 'Câu hỏi AI chưa biết', 'Questions it cannot answer'), teach: L(vi, 'Dặn dò của anh/chị', 'Your instructions'),
      knowledge: L(vi, 'Kiến thức', 'Knowledge'), memory: L(vi, 'Điều AI nhớ về khách', 'What it remembers about customers'),
      sandbox: L(vi, 'Nhắn thử như một khách', 'Message it as a customer'), sim: L(vi, 'Bộ khách mẫu', 'Sample customers'),
      chat: L(vi, 'Tin nhắn', 'Messages'), voice: L(vi, 'Tổng đài', 'Phone line'), persona: L(vi, 'Giọng & ngôn ngữ', 'Voice & languages'),
      booking: L(vi, 'Đặt lịch & chuyển cho người', 'Booking & handing over'), overview: L(vi, 'Theo dõi', 'Watch'),
    } as Partial<Record<Tab, string>>);
  }
  const knowledgeCount = brain.knowledge.facts.filter((f) => f.on).length + linkCount;
  const anyChannel = !!ov && (ov.channels.messenger.length > 0 || ov.channels.instagram.length > 0 || ov.channels.zalo.length > 0 || ov.channels.web || (view.channels.voice.provisioned && view.channels.voice.enabled));
  const ready = ov ? readiness({ connected: anyChannel, knowledge: knowledgeCount, conflicts, blockRate: ov.numbers.blockRate, gaps: toTeach ?? ov.numbers.gapsOpen, medianSec: ov.numbers.medianSec, sim: simLast }) : [];
  const gapsNow = toTeach ?? ov?.numbers.gapsOpen ?? 0;
  const stepSubs: Record<AiStep, string> = {
    teach: gapsNow || conflicts ? [gapsNow ? L(vi, `${gapsNow} câu chờ dạy`, `${gapsNow} to teach`) : '', conflicts ? L(vi, `${conflicts} ghi chú cần gỡ`, `${conflicts} notes to fix`) : ''].filter(Boolean).join(' · ') : L(vi, 'câu hỏi · dặn dò · kiến thức', 'questions · instructions · knowledge'),
    try: L(vi, 'nhắn thử · bộ khách mẫu', 'message it · sample customers'),
    on: L(vi, 'kênh · giọng · khi nào chuyển cho người', 'channels · voice · when to hand over'),
    watch: ov?.numbers.waitingNow ? L(vi, `${ov.numbers.waitingNow} khách chưa được trả lời`, `${ov.numbers.waitingNow} customers unanswered`) : L(vi, 'cuộc trò chuyện đi tới đâu', 'where conversations go'),
  };
  const goReady = (go: ReadyGo) => { if (go !== 'channels') setTab(go); };
  // The chat channels' own switch (Messenger settings › enabled) — the same one the Messenger screen writes.
  const toggleAi = async () => {
    if (!ov || aiBusy) return;
    const next = !ov.aiOn;
    if (!next && !window.confirm(L(vi, 'Tạm dừng AI trên Messenger, Instagram và Zalo? Khách nhắn vào sẽ chờ người trả lời cho tới khi anh/chị bật lại.', 'Pause the AI on Messenger, Instagram and Zalo? Customers who write will wait for a person until you switch it back on.'))) return;
    setAiBusy(true); setMsg(null);
    try {
      await apiFetch('/messenger/settings', { method: 'POST', token, body: { enabled: next } });
      setOv((o) => (o ? { ...o, aiOn: next } : o));
      loadOv();
    } catch (e) { setMsg(e instanceof Error ? e.message : 'Error'); }
    finally { setAiBusy(false); }
  };

  return (
    <div style={{ padding: '20px 16px 80px', maxWidth: 1100, margin: '0 auto' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 320px' }}>
          <h1 style={{ fontSize: 22, fontWeight: 800, color: 'var(--ce2e8f0)', margin: 0 }}>{v2 ? L(vi, 'Trợ lý AI', 'AI assistant') : <>🧠 {L(vi, 'Bộ não AI', 'AI brain')} · {view.salon.name}</>}</h1>
          <p style={{ fontSize: 13, color: 'var(--c94a3b8)', margin: '4px 0 0', lineHeight: 1.5 }}>
            {v2 && ov
              ? L(vi, `${view.salon.name} · ${ov.pageKind === 'sales' ? 'trang bán hàng' : 'tiệm đặt lịch'} · một nơi cho Messenger, Instagram, Zalo, website và tổng đài.`, `${view.salon.name} · ${ov.pageKind === 'sales' ? 'a page that sells' : 'a salon that books'} · one place for Messenger, Instagram, Zalo, the website and the phone line.`)
              : L(vi, 'Một bộ não cho hotline, Messenger, Instagram, Zalo và web chat. Sửa ở đây, mọi kênh đổi theo.', 'One brain for the hotline, Messenger, Instagram, Zalo and web chat. Change it here, every channel follows.')}
            {' '}<span style={{ color: 'var(--c64748b)' }}>{brain.version ? L(vi, `Phiên bản ${brain.version}`, `Version ${brain.version}`) : L(vi, 'Chưa lưu lần nào (đang dùng cài đặt cũ)', 'Never saved (reading the old screens)')}{brain.updatedBy ? ` · ${brain.updatedBy}` : ''}</span>
          </p>
        </div>
        {v2 && ov && (ov.channels.messenger.length > 0 || ov.channels.instagram.length > 0 || ov.channels.zalo.length > 0) && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, minHeight: 36, padding: '0 12px', borderRadius: 999, fontSize: 14, fontWeight: 700, background: ov.aiOn ? 'var(--c064e3b)' : 'var(--wash-amber-3)', color: ov.aiOn ? 'var(--ink-good)' : 'var(--ink-warn)' }}>
              <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: '50%', background: ov.aiOn ? '#16a34a' : '#d97706' }} />{ov.aiOn ? L(vi, 'AI đang bật', 'The AI is on') : L(vi, 'AI đang tạm dừng', 'The AI is paused')}
            </span>
            {canEdit && <button type="button" disabled={aiBusy} onClick={() => void toggleAi()} style={{ ...ghost, minHeight: 44, opacity: aiBusy ? 0.6 : 1 }}>{aiBusy ? '…' : ov.aiOn ? L(vi, 'Tạm dừng AI', 'Pause the AI') : L(vi, 'Bật lại AI', 'Switch the AI back on')}</button>}
          </div>
        )}
        {tab !== 'sandbox' && (
          <button type="button" onClick={() => { setTab('sandbox'); window.setTimeout(() => document.getElementById('ai-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); }}
            style={{ ...ghost, minHeight: 44, fontWeight: 700, borderColor: '#6366f1', color: 'var(--ink-link)' }}>
            {L(vi, 'Nhắn thử với AI', 'Chat with the AI to test')}
          </button>
        )}
        {canEdit && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {msg && <span style={{ fontSize: 13, color: msg.startsWith('✓') ? 'var(--ink-good)' : 'var(--ink-bad)' }}>{msg}</span>}
            <button type="button" disabled={busy || !dirty} onClick={save} style={{ ...ui.primaryBtn, padding: '11px 18px', fontSize: 14, opacity: busy || !dirty ? 0.6 : 1 }}>{busy ? L(vi, 'Đang lưu…', 'Saving…') : L(vi, 'Lưu — áp dụng cho mọi kênh', 'Save — apply to every channel')}</button>
          </div>
        )}
      </div>
      {view.legacy && (
        <div style={{ ...ui.banner, marginTop: 12 }}>{L(vi, 'Bộ não này được ghép từ cài đặt cũ ở trang Messenger và Hotline. Bấm Lưu một lần để cố định; từ đó chỉ sửa ở đây.', 'This brain is assembled from the old Messenger and Hotline screens. Save once to fix it here; from then on this is the only place.')}</div>
      )}
      {!canEdit && <div style={{ ...ui.banner, marginTop: 12 }}>{L(vi, 'Chỉ chủ tiệm hoặc quản lý sửa được. Bạn đang xem.', 'Only the owner or a manager can change this. You are viewing.')}</div>}

      {canEdit && view.oldNotes && <OldNotes token={token} vi={vi} info={view.oldNotes} onDone={load} />}

      <div style={{ marginTop: 16 }}>
        {v2 && ov ? (<>
          <AiTop vi={vi} ov={ov} voice={view.channels.voice} ready={ready} tiles={aiTiles(ov.numbers, ov.pageKind)} onGo={goReady} />
          <AiStepBar vi={vi} step={step} subs={stepSubs} onPick={(st) => setTab((STEPS.find((x) => x.id === st) ?? STEPS[0]).tabs[0])} />
        </>) : (
          <SubTabs tabs={groupTabs} value={group.id} onChange={(g) => setTab((GROUPS.find((x) => x.id === g) ?? GROUPS[0]).tabs[0])} label={L(vi, 'Các phần của trang AI', 'Sections of the AI page')} />
        )}
        {activeTabs.length > 1 && (
          <div role="tablist" aria-label={v2 ? L(vi, 'Các phần của bước này', 'Sections of this step') : (vi ? group.vi : group.en)} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
            {activeTabs.map((t) => {
              const on = tab === t;
              return (
                <button key={t} type="button" role="tab" aria-selected={on} onClick={() => setTab(t)}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 40, padding: '0 14px', borderRadius: 999, border: `1px solid ${on ? '#6366f1' : 'var(--line-strong)'}`, background: on ? 'var(--wash-blue)' : 'transparent', color: on ? 'var(--ink-link)' : 'var(--ccbd5e1)', fontSize: 14, fontWeight: on ? 700 : 600, fontFamily: 'inherit', cursor: 'pointer' }}>
                  <span aria-hidden>{TAB_ICON[t]}</span>{tabLabel[t]}
                </button>
              );
            })}
          </div>
        )}
        {(
          <div id="ai-section" style={{ minWidth: 0, marginTop: 16, scrollMarginTop: 12 }}>
            {activeTabs.length > 1 && <h2 style={{ fontSize: 18, fontWeight: 800, color: 'var(--ce2e8f0)', margin: '0 0 4px' }}>{tabLabel[tab]}</h2>}
            {tab !== 'home' && tab !== 'learn' && (
            <p style={{ fontSize: 12, fontWeight: 700, margin: '0 0 14px', color: tab === 'chat' ? 'var(--c38bdf8)' : tab === 'voice' ? 'var(--cfbbf24)' : 'var(--ca5b4fc)' }}>
              {tab === 'chat' ? L(vi, 'Dùng cho: Messenger · Instagram · Zalo · chat web', 'Used by: Messenger · Instagram · Zalo · web chat')
                : tab === 'voice' ? L(vi, 'Dùng cho: Hotline', 'Used by: the hotline')
                  : tab === 'overview' || tab === 'sandbox' || tab === 'sim' ? L(vi, 'Kiểm tra AI đang làm gì', 'Check what the AI is doing')
                    : L(vi, 'Dùng cho: mọi kênh', 'Used by: every channel')}
            </p>
            )}
            {tab === 'home' && <Home token={token} vi={vi} view={view} toTeach={toTeach} onGo={setTab} />}
            {tab === 'sim' && <Simulations token={token} vi={vi} canEdit={canEdit} />}
            {tab === 'learn' && <Learn token={token} vi={vi} canEdit={canEdit} onChanged={() => setToTeach((n) => (n == null ? n : Math.max(0, n - 1)))} />}
            {tab === 'overview' && v2 && ov && <AiWatch vi={vi} ov={ov} />}
            {tab === 'overview' && <Overview token={token} vi={vi} view={view} onGo={setTab} onePage={v2} sales={v2 && ov?.pageKind === 'sales'} />}
            {tab === 'overview' && v2 && ov?.pageKind === 'booking' && <BotReportBox token={token} vi={vi} />}
            {tab === 'teach' && <AiInstructionsTab token={token} vi={vi} />}
            {tab === 'persona' && <Persona brain={brain} patch={patch} vi={vi} canEdit={canEdit} />}
            {tab === 'knowledge' && <Knowledge brain={brain} patch={patch} vi={vi} canEdit={canEdit} token={token} pageConnected={view.channels.messenger.connected} />}
            {tab === 'booking' && <Booking brain={brain} patch={patch} vi={vi} canEdit={canEdit} />}
            {tab === 'chat' && <AnswersOnlySwitch brain={brain} patch={patch} vi={vi} canEdit={canEdit} />}
            {tab === 'chat' && <ChatSection brain={brain} patch={patch} vi={vi} canEdit={canEdit} view={view} token={token} />}
            {tab === 'chat' && <AutoPhotoSwitch brain={brain} patch={patch} vi={vi} canEdit={canEdit} />}
            {tab === 'voice' && <VoiceSection brain={brain} patch={patch} vi={vi} canEdit={canEdit} view={view} />}
            {tab === 'memory' && <Memory token={token} vi={vi} canEdit={canEdit} />}
            {tab === 'photos' && <AutoPhotoSwitch brain={brain} patch={patch} vi={vi} canEdit={canEdit} />}
            {tab === 'photos' && <PhotoLibrary token={token} vi={vi} canEdit={canEdit} />}
            {tab === 'sandbox' && <Sandbox token={token} vi={vi} />}
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- shared bits

function Card({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section style={{ ...ui.card, marginBottom: 14 }}>
      <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--ce2e8f0)' }}>{title}</div>
      {hint && <div style={{ fontSize: 12, color: 'var(--c94a3b8)', margin: '2px 0 10px', lineHeight: 1.5 }}>{hint}</div>}
      {!hint && <div style={{ height: 8 }} />}
      {children}
    </section>
  );
}
function Toggle({ on, onChange, label, hint, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  return (
    <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '8px 0', cursor: disabled ? 'default' : 'pointer' }}>
      <input type="checkbox" checked={on} disabled={disabled} onChange={(e) => onChange(e.target.checked)} style={{ width: 18, height: 18, marginTop: 2 }} />
      <span>
        <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--ce2e8f0)' }}>{label}</span>
        {hint && <span style={{ display: 'block', fontSize: 12, color: 'var(--c94a3b8)', marginTop: 2, lineHeight: 1.45 }}>{hint}</span>}
      </span>
    </label>
  );
}
function Pill({ on, label, onClick, disabled }: { on: boolean; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick}
      style={on
        ? { minHeight: 36, padding: '0 12px', borderRadius: 999, border: '1.5px solid #6366f1', background: '#6366f1', color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer' }
        : { minHeight: 36, padding: '0 12px', borderRadius: 999, border: '1.5px solid var(--line-strong)', background: 'transparent', color: 'var(--ce2e8f0)', fontWeight: 600, fontSize: 13, cursor: 'pointer' }}>
      {label}
    </button>
  );
}
const field = (vi: boolean) => ({ label: { ...ui.label }, input: { ...ui.input }, hint: { fontSize: 12, color: 'var(--c94a3b8)', marginTop: 4 } as React.CSSProperties, L: (v: string, e: string) => L(vi, v, e) });
const ghost: React.CSSProperties = { ...ui.primaryBtn, background: 'transparent', border: '1px solid var(--line-strong)', color: 'var(--ce2e8f0)' };
const fmtDay = (day: string, vi: boolean) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1).toLocaleDateString(vi ? 'vi-VN' : 'en-US', { day: 'numeric', month: 'numeric' }); };
const fmtWhen = (iso: string | null | undefined, vi: boolean) => (iso ? new Date(iso).toLocaleString(vi ? 'vi-VN' : undefined, { dateStyle: 'short', timeStyle: 'short' }) : '—');

// ---------------------------------------------------------------- 1 · overview

/** Tổng quan: what to do next, then how the AI is doing (the same report as the Messenger page — one set of numbers). */
function Home({ token, vi, view, toTeach, onGo }: { token: string | null; vi: boolean; view: View; toTeach: number | null; onGo: (t: Tab) => void }) {
  const connected = view.channels.messenger.connected || (view.channels.voice.provisioned && view.channels.voice.enabled);
  // The last customer simulation: never run, or run before the brain was last saved → worth running again.
  const [sim, setSim] = useState<{ at: string; passed: number; total: number; stale?: boolean } | null | undefined>(undefined);
  useEffect(() => {
    if (!token) return;
    apiFetch<{ at: string; passed: number; total: number; stale?: boolean } | null>('/ai-brain/simulations', { token }).then((r) => setSim(r && r.at ? r : null)).catch(() => setSim(undefined));
  }, [token]);
  // Stale = the server says what the AI knows (settings, a link's text, an owner instruction) changed since that run.
  const simStale = sim === null || (!!sim && (sim.stale === true || (!!view.brain.updatedAt && Date.parse(sim.at) < Date.parse(view.brain.updatedAt))));
  const steps: { title: string; sub: string; action: string; primary?: boolean; go?: Tab; href?: string }[] = [];
  if (!connected) steps.push({ title: L(vi, 'AI chưa nối với kênh nào', 'The AI is not connected to any channel'), sub: L(vi, 'Nối Facebook Page, Instagram, Zalo hoặc hotline để AI bắt đầu trả lời khách.', 'Connect the Facebook Page, Instagram, Zalo or the hotline so the AI can start answering.'), action: L(vi, 'Nối kênh', 'Connect'), primary: true, href: '/salon/messenger' });
  if ((toTeach ?? 0) > 0) steps.push({ title: L(vi, `${toTeach} câu khách hỏi mà AI chưa biết`, `${toTeach} questions the AI could not answer`), sub: L(vi, 'Trả lời một lần, AI tự trả lời cho mọi khách sau. Có nút “AI soạn giúp”.', 'Answer once and the AI answers every customer after. “Draft with AI” is there to help.'), action: L(vi, 'Dạy AI', 'Teach the AI'), primary: true, go: 'learn' });
  steps.push({ title: L(vi, 'Xem lại câu AI trả lời “Chưa thấy nguồn”', 'Review replies marked “No source found”'), sub: L(vi, 'Trong Hộp thư, câu AI nói một con số mà không có nguồn sẽ có nút màu cam. Sai thì bấm “Sửa”.', 'In the Inbox, a reply that states a number with nothing behind it carries an amber chip. Press “Fix” if it is wrong.'), action: L(vi, 'Mở Hộp thư', 'Open the Inbox'), href: '/salon/inbox' });
  if (connected && simStale) steps.push({
    title: sim ? L(vi, 'Kiến thức hoặc cài đặt AI đã đổi từ lần mô phỏng trước', 'The AI’s knowledge or settings changed since the last simulation') : L(vi, 'Chưa chạy mô phỏng khách lần nào', 'The customer simulations have never run'),
    sub: sim ? L(vi, `Lần trước đạt ${sim.passed}/${sim.total}. Chạy lại để chắc thay đổi mới không làm hỏng cách AI trả lời.`, `Last run passed ${sim.passed}/${sim.total}. Run it again to make sure the change broke nothing.`) : L(vi, '20 khách ảo thử AI của tiệm trong 1–2 phút: có bịa thông tin không, có ép khách không, có báo “đã đặt” khi chưa đặt không.', 'Twenty scripted customers try the salon’s AI in 1–2 minutes: invented facts, pushing, “booked” without a booking.'),
    action: L(vi, 'Chạy mô phỏng', 'Run it'), go: 'sim' });
  steps.push({ title: L(vi, 'Thử AI như một khách hàng', 'Try the AI as a customer would'), sub: L(vi, 'Hỏi thử giá, giờ mở cửa, đặt lịch — xem AI trả lời thế nào trước khi khách hỏi.', 'Ask about prices, hours, a booking — see how it answers before a customer does.'), action: L(vi, 'Thử AI', 'Try it'), go: 'sandbox' });
  return (
    <div>
      <Card title={L(vi, 'Việc nên làm tiếp', 'What to do next')}>
        <div style={{ display: 'grid', gap: 8 }}>
          {steps.map((st) => (
            <div key={st.title} style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', border: '1px solid var(--line)', borderRadius: 12, padding: '10px 12px' }}>
              <div style={{ flex: '1 1 260px', minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--ce2e8f0)' }}>{st.title}</div>
                <div style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.45, marginTop: 2 }}>{st.sub}</div>
              </div>
              {st.href
                ? <Link href={st.href} style={{ ...(st.primary ? ui.primaryBtn : ghost), textDecoration: 'none', minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>{st.action}</Link>
                : <button type="button" onClick={() => st.go && onGo(st.go)} style={{ ...(st.primary ? ui.primaryBtn : ghost), minHeight: 44 }}>{st.action}</button>}
            </div>
          ))}
        </div>
      </Card>
      <BotReportBox token={token} vi={vi} />
    </div>
  );
}

interface SimItem { id: string; lang: string; title: string; customer: string[]; reply: string; pass: boolean; why: string; note?: string }
const SIM_LANG: Record<string, string> = { vi: 'Tiếng Việt', en: 'English', es: 'Español', zh: '中文', ko: '한국어', fr: 'Français', ja: '日本語' };
interface SimRun { at: string; ms: number; total: number; passed: number; mode: string; items: SimItem[]; regressions: string[] }

/**
 * Mô phỏng khách: twenty scripted customers put to the real assistant (nothing
 * is written or sent) and graded on conduct — invented facts, the customer's
 * language, pushing, "booked" without a booking. Run after changing notes,
 * documents or instructions; what passed last time and fails now is on top.
 */
function Simulations({ token, vi, canEdit }: { token: string | null; vi: boolean; canEdit: boolean }) {
  const [run, setRun] = useState<SimRun | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    if (!token) return;
    apiFetch<SimRun | null>('/ai-brain/simulations', { token }).then((r) => setRun(r && Array.isArray(r.items) ? r : null)).catch(() => setRun(null)).finally(() => setLoaded(true));
  }, [token]);
  const go = async () => {
    setBusy(true); setErr(null);
    try { setRun(await apiFetch<SimRun>(`/ai-brain/simulations?lang=${vi ? 'vi' : 'en'}`, { method: 'POST', token })); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Error'); }
    finally { setBusy(false); }
  };
  const key = (x: SimItem) => `${x.id}:${x.lang}`;
  const items = run ? [...run.items].sort((a, b) => Number(a.pass) - Number(b.pass) || Number(run.regressions.includes(key(b))) - Number(run.regressions.includes(key(a)))) : [];
  return (
    <div>
      <Card title={L(vi, 'Mô phỏng khách', 'Customer simulations')}
        hint={L(vi, '20 khách ảo nhắn cho AI thật của tiệm (không ghi lịch, không gửi gì cho ai) rồi chấm cách AI cư xử: có bịa thông tin không, có đúng ngôn ngữ của khách không, có ép khách không, có báo “đã đặt” khi chưa đặt không. Nên chạy lại sau khi sửa ghi chú, tài liệu hoặc lời dặn. Mỗi lần chạy mất khoảng 1–2 phút.',
          'Twenty scripted customers message the salon’s real AI (nothing is booked or sent) and its conduct is graded: invented facts, the customer’s language, pushing, saying “booked” without a booking. Run it again after changing notes, documents or instructions. A run takes about 1–2 minutes.')}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          {canEdit && <button type="button" onClick={go} disabled={busy} style={{ ...ui.primaryBtn, minHeight: 44, opacity: busy ? 0.6 : 1 }}>{busy ? L(vi, 'Đang chạy 20 khách ảo…', 'Running 20 customers…') : run ? L(vi, 'Chạy lại', 'Run again') : L(vi, 'Chạy mô phỏng', 'Run the simulations')}</button>}
          {run && (
            <span style={{ fontSize: 14, color: 'var(--ce2e8f0)' }}>
              <b style={{ fontSize: 20, color: run.passed === run.total ? 'var(--ink-good)' : 'var(--ink-warn)' }}>{run.passed}/{run.total}</b> {L(vi, 'đạt', 'passed')}
              <span style={{ color: 'var(--c94a3b8)', fontSize: 12 }}> · {fmtWhen(run.at, vi)}</span>
            </span>
          )}
          {loaded && !run && !busy && <span style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{L(vi, 'Chưa chạy lần nào.', 'Never run yet.')}</span>}
        </div>
        {err && <div role="alert" style={{ marginTop: 10, fontSize: 13, color: 'var(--ink-bad)' }}>{err}</div>}
        {run && run.regressions.length > 0 && (
          <div style={{ ...ui.banner, marginTop: 12 }}>
            {L(vi, `${run.regressions.length} kịch bản lần trước đạt, lần này trượt — xem lại thay đổi gần đây (ghi chú, tài liệu, lời dặn).`, `${run.regressions.length} scripts passed last time and fail now — look at what was changed recently (notes, documents, instructions).`)}
          </div>
        )}
      </Card>
      {items.length > 0 && (
        <div style={{ border: '1px solid var(--line)', borderRadius: 12, overflow: 'hidden' }}>
          {items.map((x, i) => {
            const k = key(x); const isOpen = open === k; const back = run!.regressions.includes(k);
            return (
              <div key={k} style={{ borderTop: i ? '1px solid var(--line)' : 'none', background: isOpen ? 'var(--c0f172a)' : 'transparent' }}>
                <button type="button" onClick={() => setOpen(isOpen ? null : k)} aria-expanded={isOpen}
                  style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, minHeight: 48, padding: '8px 12px', border: 0, background: 'transparent', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' }}>
                  <span style={{ fontSize: 12, fontWeight: 800, minWidth: 54, color: x.pass ? 'var(--ink-good)' : 'var(--ink-bad)' }}>{x.pass ? L(vi, 'ĐẠT', 'PASS') : L(vi, 'TRƯỢT', 'FAIL')}</span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 14, fontWeight: 600, color: 'var(--ce2e8f0)' }}>{x.title} <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--c94a3b8)' }}>· {SIM_LANG[x.lang] ?? x.lang}</span></span>
                    {!x.pass && <span style={{ display: 'block', fontSize: 12, color: 'var(--ccbd5e1)', marginTop: 2, lineHeight: 1.45 }}>{x.why}</span>}
                  </span>
                  {back && <span style={{ fontSize: 12, fontWeight: 700, padding: '2px 8px', borderRadius: 999, border: '1px solid var(--ink-warn)', color: 'var(--ink-warn)', whiteSpace: 'nowrap' }}>{L(vi, 'Lần trước đạt', 'Passed before')}</span>}
                  <span aria-hidden style={{ color: 'var(--c94a3b8)' }}>{isOpen ? '▾' : '▸'}</span>
                </button>
                {isOpen && (
                  <div style={{ padding: '0 12px 12px', display: 'grid', gap: 8 }}>
                    {x.customer.map((c, ci) => (
                      <div key={ci} style={{ justifySelf: 'start', maxWidth: '85%', padding: '8px 12px', borderRadius: '14px 14px 14px 4px', background: 'var(--raised)', border: '1px solid var(--line)', fontSize: 14, color: 'var(--ce2e8f0)', overflowWrap: 'anywhere' }}>{c}</div>
                    ))}
                    {x.customer.length > 1 && <div style={{ fontSize: 12, color: 'var(--c64748b)' }}>{L(vi, 'Câu AI trả lời tin cuối:', 'The AI’s reply to the last message:')}</div>}
                    <div style={{ justifySelf: 'end', maxWidth: '85%', padding: '8px 12px', borderRadius: '14px 14px 4px 14px', background: 'var(--c1e1b4b)', border: '1px solid var(--c3730a3)', fontSize: 14, color: 'var(--ce2e8f0)', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{x.reply || '—'}</div>
                    <div style={{ fontSize: 12, color: x.pass ? 'var(--ink-good)' : 'var(--ink-warn)', lineHeight: 1.45 }}>{x.why}</div>
                    {x.pass && x.note && <div style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.45 }}>{L(vi, 'Gợi ý: ', 'Suggestion: ')}{x.note}</div>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Cần dạy: the questions waiting for an answer — the AI drafts, the owner approves. */
function Learn({ token, vi, canEdit, onChanged }: { token: string | null; vi: boolean; canEdit: boolean; onChanged: () => void }) {
  // Old notes that say something different from the linked documents (found by the last "Kiểm tra AI").
  const [t, setT] = useState<KTest | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    if (!token) return;
    apiFetch<KTest | null>('/ai-brain/knowledge-test', { token }).then(setT).catch(() => setT(null));
  }, [token]);
  const open = (t?.conflicts ?? []).filter((c) => !c.off && c.label);
  const turnOff = async () => {
    setBusy(true); setNote(null);
    try {
      const r = await apiFetch<{ turnedOff: string[] }>('/ai-brain/knowledge-test/turn-off-conflicts', { method: 'POST', token });
      setNote(r.turnedOff.length ? L(vi, `Đã tắt ${r.turnedOff.length} ghi chú cũ: ${r.turnedOff.join(', ')}.`, `Turned off ${r.turnedOff.length} old notes: ${r.turnedOff.join(', ')}.`) : L(vi, 'Không còn ghi chú nào cần tắt.', 'Nothing left to turn off.'));
      setT(await apiFetch<KTest | null>('/ai-brain/knowledge-test', { token }));
    } catch (e) { setNote(e instanceof Error ? e.message : 'Error'); }
    finally { setBusy(false); }
  };
  return (
    <div>
      {open.length > 0 && (
        <div style={{ ...ui.card, borderColor: 'var(--ink-warn)', marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--cf1f5f9)', flex: '1 1 240px' }}>{L(vi, `${open.length} ghi chú cũ nói khác tài liệu mới`, `${open.length} old notes disagree with the documents`)}</div>
            {canEdit && <button type="button" onClick={turnOff} disabled={busy} style={{ ...ui.primaryBtn, minHeight: 44, opacity: busy ? 0.6 : 1 }}>{busy ? '…' : L(vi, `Tắt ${open.length} ghi chú cũ`, `Turn off ${open.length} old notes`)}</button>}
          </div>
          <p style={{ fontSize: 12, color: 'var(--c94a3b8)', margin: '6px 0 10px', lineHeight: 1.5 }}>
            {L(vi, 'AI vẫn trả lời theo tài liệu (link) mới, nhưng ghi chú cũ làm AI dễ nhầm. Tắt ghi chú cũ không xoá nó — bật lại được ở thẻ Kiến thức.', 'The AI follows the documents (links), but an old note makes mistakes more likely. Turning a note off does not delete it — switch it back on under Knowledge.')}
          </p>
          <div style={{ display: 'grid', gap: 8 }}>
            {open.map((c, i) => (
              <div key={i} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))', gap: 8 }}>
                <div style={{ border: '1px solid var(--line)', borderRadius: 10, padding: '8px 10px' }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--c94a3b8)' }}>{L(vi, 'GHI CHÚ CŨ', 'OLD NOTE')}{c.label ? ` · ${c.label}` : ''}</div>
                  <div style={{ fontSize: 14, color: 'var(--ccbd5e1)', marginTop: 2, overflowWrap: 'anywhere' }}>{c.old}</div>
                </div>
                <div style={{ border: '1px solid var(--ink-good)', borderRadius: 10, padding: '8px 10px' }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--ink-good)' }}>{L(vi, 'TÀI LIỆU MỚI (LINK)', 'THE DOCUMENT (LINK)')}</div>
                  <div style={{ fontSize: 14, color: 'var(--ce2e8f0)', marginTop: 2, overflowWrap: 'anywhere' }}>{c.doc}</div>
                </div>
              </div>
            ))}
          </div>
          {t?.at && <div style={{ fontSize: 12, color: 'var(--c64748b)', marginTop: 8 }}>{L(vi, `Tìm thấy ở lần Kiểm tra AI ${fmtWhen(t.at, vi)}. Chạy lại ở Kiến thức › Học từ link để cập nhật.`, `Found by the AI check of ${fmtWhen(t.at, vi)}. Run it again under Knowledge › Learn from links to refresh.`)}</div>}
        </div>
      )}
      {(t?.ruleConflicts ?? []).length > 0 && (
        <div style={{ ...ui.card, borderColor: 'var(--ink-warn)', marginBottom: 16 }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--cf1f5f9)' }}>{L(vi, `${(t?.ruleConflicts ?? []).length} chỗ dặn dò đang mâu thuẫn`, `${(t?.ruleConflicts ?? []).length} instructions that conflict`)}</div>
          <p style={{ fontSize: 12, color: 'var(--c94a3b8)', margin: '6px 0 10px', lineHeight: 1.5 }}>
            {L(vi, 'Hai dặn dò không thể cùng làm theo thì AI bị chặn rồi viết lại, khách chờ lâu hơn. Mở thẻ Dặn dò, sửa hoặc tắt một trong hai, rồi chạy lại Kiểm tra AI.', 'When two instructions cannot both be followed, the AI is blocked and writes again, and the customer waits longer. Open Instructions, edit or switch off one of the two, then run the AI check again.')}
          </p>
          <div style={{ display: 'grid', gap: 10 }}>
            {(t?.ruleConflicts ?? []).map((c, i) => (
              <div key={i} style={{ border: '1px solid var(--line)', borderRadius: 10, padding: '8px 10px', display: 'grid', gap: 4, fontSize: 14, lineHeight: 1.45, minWidth: 0 }}>
                <div style={{ color: 'var(--ce2e8f0)', overflowWrap: 'anywhere' }}><b style={{ fontSize: 11, color: 'var(--c94a3b8)' }}>{L(vi, 'DẶN DÒ', 'INSTRUCTION')} </b>{c.a}</div>
                <div style={{ color: 'var(--ce2e8f0)', overflowWrap: 'anywhere' }}><b style={{ fontSize: 11, color: c.b ? 'var(--c94a3b8)' : 'var(--ink-good)' }}>{c.b ? L(vi, 'DẶN DÒ KHÁC', 'ANOTHER INSTRUCTION') : L(vi, 'TÀI LIỆU (LINK)', 'THE DOCUMENT (LINK)')} </b>{c.b || c.doc}</div>
                {c.why && <div style={{ color: 'var(--ink-warn)', fontSize: 12, overflowWrap: 'anywhere' }}>{c.why}</div>}
              </div>
            ))}
          </div>
        </div>
      )}
      {note && <div role="status" style={{ ...ui.banner, marginBottom: 12 }}>{note}</div>}
      <p style={{ fontSize: 14, color: 'var(--ccbd5e1)', margin: '0 0 12px', lineHeight: 1.5 }}>
        {L(vi, 'Mở một câu, bấm “AI soạn giúp” để AI soạn từ câu nhân viên đã trả lời hoặc từ ghi chú, tài liệu của tiệm. Đọc lại rồi bấm “Lưu cho bot”: AI biết ngay từ tin nhắn kế tiếp.',
          'Open a question and press “Draft with AI”: it drafts from the staff reply or the salon’s own notes and documents. Read it, then press “Teach the bot” — the AI knows it from the next message.')}
      </p>
      <KnowledgeGapsBox token={token} vi={vi} onTaught={onChanged} />
      <p style={{ fontSize: 12, color: 'var(--c94a3b8)', margin: 0, lineHeight: 1.5 }}>
        {L(vi, 'Mỗi tiệm chỉ học từ cuộc trò chuyện của chính tiệm mình. Câu đã dạy xem và sửa ở thẻ Kiến thức › Lời dặn của chủ tiệm.', 'Each salon learns only from its own conversations. What was taught is listed under Knowledge › Owner’s instructions.')}
      </p>
    </div>
  );
}

function Overview({ token, vi, view, onGo, onePage, sales }: { token: string | null; vi: boolean; view: View; onGo: (t: Tab) => void; /** The one-page layout: channels are already on top. */ onePage?: boolean; /** A page that sells has no appointments to count. */ sales?: boolean }) {
  const [h, setH] = useState<Health | null>(null);
  const [cbs, setCbs] = useState<Callback[]>([]);
  const load = useCallback(() => {
    if (!token) return;
    apiFetch<Health>('/ai-brain/health?days=7', { token }).then(setH).catch(() => setH(null));
    apiFetch<Callback[]>('/ai-brain/callbacks', { token }).then(setCbs).catch(() => setCbs([]));
  }, [token]);
  useEffect(() => { load(); }, [load]);
  const done = async (id: string) => { await apiFetch(`/ai-brain/callbacks/${id}/done`, { method: 'PATCH', token }); load(); };
  const reasons = h ? Object.entries(h.endReasons).sort((a, b) => b[1] - a[1]) : [];
  const max = Math.max(1, ...reasons.map((r) => r[1]));
  const colorOf = (r: string) => (r === 'goodbye' || r === 'booked_done' ? 'var(--ink-good)' : r === 'transfer' ? 'var(--ink-link)' : r === 'caller_hangup' || r === 'in_progress' || r === 'voicemail' || r === 'off_hours' ? 'var(--c94a3b8)' : r === 'error' || r === 'deadline' || r === 'tool_loop' ? 'var(--ink-bad)' : 'var(--ink-warn)');
  const tile = (label: string, value: string | number, sub: string, color?: string) => (
    <div style={{ ...ui.card, padding: 14 }}><div style={{ fontSize: 12, color: 'var(--c94a3b8)', fontWeight: 600 }}>{label}</div><div style={{ fontSize: 26, fontWeight: 800, marginTop: 2, color: color ?? 'var(--ce2e8f0)' }}>{value}</div><div style={{ fontSize: 12, color: 'var(--ccbd5e1)' }}>{sub}</div></div>
  );
  return (
    <div>
      {!sales && <VoiceQualityBox token={token} vi={vi} />}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(170px, 100%), 1fr))', gap: 10, marginBottom: 14 }}>
        {tile(L(vi, 'Cuộc trò chuyện AI (7 ngày)', 'AI conversations (7 days)'), h?.total ?? '…', Object.entries(h?.byChannel ?? {}).map(([c, n]) => `${n} ${CH_LABEL[c] ?? c}`).join(' · ') || '—')}
        {!sales && tile(L(vi, 'Đặt lịch thành công', 'Booked'), h?.booked ?? '…', L(vi, `${h?.bookedCount ?? 0} lịch`, `${h?.bookedCount ?? 0} appointments`), 'var(--ink-good)')}
        {tile(L(vi, 'AI kết thúc vì lỗi', 'Ended by an error'), h?.errorEnds ?? '…', L(vi, `${h?.slowTurns ?? 0} lượt trả lời chậm`, `${h?.slowTurns ?? 0} slow turns`), (h?.errorEnds ?? 0) > 0 ? 'var(--ink-bad)' : 'var(--ink-good)')}
        {tile(L(vi, 'Việc gọi lại còn mở', 'Open callbacks'), h?.openCallbacks ?? '…', L(vi, `${h?.refusedBookings ?? 0} lần quy tắc từ chối đặt`, `${h?.refusedBookings ?? 0} bookings refused by rules`), (h?.openCallbacks ?? 0) > 0 ? 'var(--ink-warn)' : undefined)}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))', gap: 14 }}>
        <Card title={L(vi, 'Vì sao cuộc trò chuyện kết thúc', 'Why conversations ended')} hint={L(vi, 'Mỗi cuộc gọi, mỗi hội thoại đều ghi lý do. Không còn "cúp máy không ai biết".', 'Every call and chat records its reason. No more silent hang-ups.')}>
          {reasons.length === 0 && <div style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{L(vi, 'Chưa có dữ liệu — từ lần deploy này trở đi mới ghi.', 'No data yet — recorded from this release on.')}</div>}
          {reasons.map(([r, n]) => (
            <div key={r} style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <span style={{ width: 170, fontSize: 13, color: 'var(--ccbd5e1)' }}>{h?.labels[r]?.[vi ? 'vi' : 'en'] ?? r}</span>
              <div style={{ flex: 1, height: 10, borderRadius: 5, background: 'var(--raised)' }}><div style={{ width: `${Math.round((n / max) * 100)}%`, height: 10, borderRadius: 5, background: colorOf(r) }} /></div>
              <b style={{ width: 30, textAlign: 'right', color: 'var(--ce2e8f0)' }}>{n}</b>
            </div>
          ))}
        </Card>
        <Card title={L(vi, 'Việc gọi lại cho tiệm', 'Callbacks for the desk')} hint={L(vi, 'Khi AI không chắc, không nghe rõ hay gặp lỗi — khách không bị bỏ rơi. Tiệm nhận thông báo ngay.', 'When the assistant is unsure, cannot hear, or hits an error — the customer is not dropped. The salon is told at once.')}>
          {cbs.length === 0 && <div style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{L(vi, 'Không có việc nào đang mở.', 'Nothing open.')}</div>}
          {cbs.map((c) => (
            <div key={c.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: 10, border: '1px solid var(--line)', borderRadius: 10, marginBottom: 8, background: 'var(--wash-amber)' }}>
              <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--ink-warn)', whiteSpace: 'nowrap' }}>{fmtWhen(c.createdAt, vi)}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 700, color: 'var(--ce2e8f0)' }}>{c.name || c.phone || L(vi, 'Khách', 'Customer')} · {CH_LABEL[c.channel] ?? c.channel}</div>
                <div style={{ fontSize: 12, color: 'var(--ccbd5e1)' }}>{(h?.labels[c.reason]?.[vi ? 'vi' : 'en']) ?? c.reason} — {c.summary}</div>
              </div>
              {c.phone && <a href={`tel:${c.phone}`} style={{ ...ui.primaryBtn, textDecoration: 'none' }}>{L(vi, 'Gọi', 'Call')}</a>}
              {c.customerId && <Link href={`/salon/customers/${c.customerId}`} onClick={(e) => onClientLink(e, c.customerId)} style={{ ...ghost, textDecoration: 'none' }}>{L(vi, 'Hồ sơ', 'Profile')}</Link>}
              <button type="button" onClick={() => done(c.id)} style={ghost}>{L(vi, 'Xong', 'Done')}</button>
            </div>
          ))}
        </Card>
      </div>
      {!onePage && <Card title={L(vi, 'Các kênh đang nói bằng bộ não này', 'Channels speaking with this brain')}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))', gap: 10 }}>
          {[
            { k: 'voice', on: view.channels.voice.provisioned && view.channels.voice.enabled, sub: view.channels.voice.number ?? L(vi, 'Chưa có số', 'No number yet'), href: '/salon/voice' },
            { k: 'messenger', on: view.channels.messenger.connected && view.channels.messenger.enabled, sub: view.channels.messenger.pageName ?? L(vi, 'Chưa nối', 'Not connected'), href: '/salon/messenger' },
            { k: 'instagram', on: view.channels.messenger.instagram, sub: view.channels.messenger.instagram ? L(vi, 'Đã nối', 'Connected') : L(vi, 'Nối ở trang Messenger', 'Connect on the Messenger page'), href: '/salon/messenger' },
            { k: 'zalo', on: false, sub: L(vi, 'Nối ở trang Messenger', 'Connect on the Messenger page'), href: '/salon/messenger' },
            { k: 'web', on: true, sub: L(vi, 'Mã nhúng ở trang Messenger', 'Embed code on the Messenger page'), href: '/salon/messenger' },
          ].map((c) => (
            <Link key={c.k} href={c.href} style={{ border: '1px solid var(--line)', borderRadius: 12, padding: 12, textDecoration: 'none', color: 'var(--ce2e8f0)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><b>{CH_LABEL[c.k]}</b><span style={{ fontSize: 11, fontWeight: 800, color: c.on ? 'var(--ink-good)' : 'var(--c94a3b8)' }}>{c.on ? L(vi, '● BẬT', '● ON') : L(vi, '○ TẮT', '○ OFF')}</span></div>
              <div style={{ fontSize: 12, color: 'var(--c94a3b8)', marginTop: 4 }}>{c.sub}</div>
            </Link>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}><button type="button" onClick={() => onGo('chat')} style={ghost}>{L(vi, 'Cách trả lời tin nhắn', 'Messages')}</button><button type="button" onClick={() => onGo('voice')} style={ghost}>{L(vi, 'Cách nói trên điện thoại', 'Phone')}</button></div>
      </Card>}
    </div>
  );
}

// ---------------------------------------------------------------- 2 · persona & languages

function Persona({ brain, patch, vi, canEdit }: { brain: Brain; patch: (fn: (b: Brain) => Brain) => void; vi: boolean; canEdit: boolean }) {
  const f = field(vi);
  const p = brain.persona;
  const setP = (k: keyof Brain['persona'], v: string) => patch((b) => ({ ...b, persona: { ...b.persona, [k]: v } }));
  const allowed = brain.languages.allowed;
  const toggleLang = (l: Lang) => patch((b) => {
    const has = b.languages.allowed.includes(l);
    const next = has ? b.languages.allowed.filter((x) => x !== l) : [...b.languages.allowed, l];
    return { ...b, languages: { ...b.languages, allowed: next.includes(b.languages.primary) ? next : [b.languages.primary, ...next] } };
  });
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(340px, 100%), 1fr))', gap: 14 }}>
      <Card title={L(vi, 'Nhân cách', 'Persona')} hint={L(vi, 'Một nhân cách cho mọi kênh. Khách gọi hay nhắn đều gặp cùng một "em lễ tân".', 'One persona for every channel. Calling or texting, the customer meets the same receptionist.')}>
        <label style={f.label}>{f.L('Tên trợ lý', 'Assistant name')}</label>
        <input value={p.agentName} disabled={!canEdit} maxLength={40} onChange={(e) => setP('agentName', e.target.value)} placeholder={f.L('vd: Linh', 'e.g. Linh')} style={{ ...f.input, marginBottom: 12 }} />
        <label style={f.label}>{f.L('Giọng điệu', 'Tone')}</label>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          {([['warm', f.L('Thân thiện, ấm', 'Warm & friendly')], ['professional', f.L('Chuyên nghiệp', 'Professional')], ['brief', f.L('Ngắn gọn', 'Brief')]] as const).map(([k, lbl]) => (
            <Pill key={k} on={p.tone === k} disabled={!canEdit} label={lbl} onClick={() => patch((b) => ({ ...b, persona: { ...b.persona, tone: k } }))} />
          ))}
        </div>
        <label style={f.label}>{f.L('Giới thiệu tiệm trong một câu', 'The salon in one sentence')}</label>
        <textarea value={p.intro} disabled={!canEdit} rows={2} maxLength={300} onChange={(e) => setP('intro', e.target.value)} style={{ ...f.input, resize: 'vertical', marginBottom: 12 }} />
        <label style={f.label}>{f.L('Lời kết', 'Sign-off')}</label>
        <input value={p.signoff} disabled={!canEdit} maxLength={200} onChange={(e) => setP('signoff', e.target.value)} style={f.input} />
        <div style={{ ...f.hint, marginTop: 10 }}>{f.L('Lời chào mở đầu ở mục "Cách trả lời tin nhắn" và "Cách nói trên điện thoại" — hai kênh chào khác nhau.', 'The opening greeting is under "Messages" and "Phone" — the two channels greet differently.')}</div>
      </Card>
      <Card title={L(vi, 'Ngôn ngữ', 'Languages')} hint={L(vi, 'Khách nhắn tiếng nào, trả lời tiếng đó — trong các tiếng tiệm cho phép.', 'The customer\'s language is answered in kind — among the ones the salon allows.')}>
        <label style={f.label}>{f.L('Ngôn ngữ chính (mở đầu khi chưa biết khách nói gì)', 'Primary language (the opening, before the customer has spoken)')}</label>
        <select value={brain.languages.primary} disabled={!canEdit} onChange={(e) => patch((b) => ({ ...b, languages: { ...b.languages, primary: e.target.value as Lang, allowed: b.languages.allowed.includes(e.target.value as Lang) ? b.languages.allowed : [e.target.value as Lang, ...b.languages.allowed] } }))} style={{ ...f.input, marginBottom: 12 }}>
          {LANGS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
        </select>
        <label style={f.label}>{f.L('Tự nhận và trả lời bằng', 'Detect and answer in')}</label>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          {LANGS.map((l) => <Pill key={l.id} on={allowed.includes(l.id)} disabled={!canEdit || l.id === brain.languages.primary} label={`${allowed.includes(l.id) ? '✓ ' : '+ '}${l.label}`} onClick={() => toggleLang(l.id)} />)}
        </div>
        <div style={{ padding: 12, borderRadius: 10, background: 'var(--raised)', border: '1px solid var(--line)', fontSize: 13, color: 'var(--ccbd5e1)', lineHeight: 1.5, marginBottom: 12 }}>
          <div style={{ fontWeight: 700, color: 'var(--ce2e8f0)' }}>{f.L('Quy tắc không đổi được', 'Rules that never change')}</div>
          <div>• {f.L('Không trộn hai thứ tiếng trong một câu.', 'Never two languages in one reply.')}</div>
          <div>• {f.L('"ok", "thank you", "cảm ơn" chêm vào không đổi ngôn ngữ; chỉ đổi khi khách viết trọn câu bằng tiếng khác.', '"ok", "thank you" do not switch the language; only a whole sentence in another language does.')}</div>
          <div>• {f.L('Ngôn ngữ của khách được ghi vào trí nhớ: lần sau nói đúng tiếng đó từ câu đầu.', 'The customer\'s language is remembered: next time it is used from the first line.')}</div>
          <div>• {f.L('Ghi chú của tiệm viết tiếng Việt cũng được — AI tự dịch khi nói với khách.', 'Notes may be written in Vietnamese — the assistant translates when talking to the customer.')}</div>
          <div>• {f.L('Hotline nghe và nói tiếng Anh, tiếng Việt; các tiếng khác dùng cho chat.', 'The hotline listens and speaks English and Vietnamese; the other languages are for chat.')}</div>
        </div>
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------- Học từ link

interface LinkSource { id: string; url: string; label: string; on: boolean; preview: string; chars: number; fetchedAt: string | null; error: string | null; errorAt: string | null; summary?: { lines: number; sections: string[] }; rules?: string[] }
interface KTest { at: string; ms: number; score: number; total: number; passed: number; lang: 'vi' | 'en'; items: { q: string; expect: string; kind: string; reply: string; pass: boolean; why: string }[]; conflicts: { old: string; doc: string; why: string; label?: string; off?: boolean }[]; ruleConflicts?: { a: string; b: string; doc: string; why: string }[] }

/**
 * "Kiểm tra AI": questions written from the salon's own documents, answered by
 * the real assistant (sandbox — nothing sent), graded; plus old notes that
 * contradict the documents. API: /ai-brain/knowledge-test (ai-brain/knowledge-test).
 */
function KnowledgeTestCard({ vi, canEdit, token, hasLinks }: { vi: boolean; canEdit: boolean; token: string | null; hasLinks: boolean }) {
  const [t, setT] = useState<KTest | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [showPass, setShowPass] = useState(false);
  const [offMsg, setOffMsg] = useState<string | null>(null);
  const turnOff = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await apiFetch<{ turnedOff: string[] }>('/ai-brain/knowledge-test/turn-off-conflicts', { method: 'POST', token });
      setOffMsg(r.turnedOff.length ? L(vi, `Đã tắt ${r.turnedOff.length} ghi chú cũ: ${r.turnedOff.join(', ')}. Bấm "Kiểm tra lại" để chấm điểm mới.`, `Turned off ${r.turnedOff.length} old notes: ${r.turnedOff.join(', ')}. Press "Test again" for a new score.`) : L(vi, 'Không còn ghi chú nào cần tắt.', 'Nothing left to turn off.'));
      setT(await apiFetch<KTest | null>('/ai-brain/knowledge-test', { token }));
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  const openConflicts = t?.conflicts.filter((c) => !c.off && c.label) ?? [];
  useEffect(() => {
    if (!token) return;
    apiFetch<KTest | null>('/ai-brain/knowledge-test', { token }).then((r) => setT(r ?? null)).catch(() => undefined);
  }, [token]);
  const run = async () => {
    setBusy(true); setErr(null);
    try { setT(await apiFetch<KTest>('/ai-brain/knowledge-test', { method: 'POST', token })); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  const color = !t ? 'var(--c94a3b8)' : t.score >= 90 ? 'var(--ink-good)' : t.score >= 70 ? 'var(--ink-warn)' : 'var(--ink-bad)';
  const fails = t?.items.filter((x) => !x.pass) ?? [];
  const passes = t?.items.filter((x) => x.pass) ?? [];
  const Row = ({ x }: { x: KTest['items'][number] }) => (
    <div style={{ borderTop: '1px solid var(--line)', padding: '10px 0', display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
      <b style={{ color: 'var(--ce2e8f0)' }}>{x.pass ? '✅' : '❌'} {x.q}</b>
      <span style={{ color: 'var(--ccbd5e1)' }}><b>{L(vi, 'AI trả lời:', 'AI said:')}</b> {x.reply || '—'}</span>
      <span style={{ color: 'var(--c94a3b8)' }}><b>{L(vi, 'Đúng phải là:', 'Expected:')}</b> {x.expect}</span>
      {!x.pass && <span style={{ color: 'var(--ink-bad)' }}>→ {x.why}</span>}
    </div>
  );
  return (
    <div style={{ border: '1px solid var(--line)', borderRadius: 14, padding: 14, display: 'flex', flexDirection: 'column', gap: 10, background: 'var(--raised)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 260px', minWidth: 0 }}>
          <b style={{ fontSize: 15, color: 'var(--ce2e8f0)' }}>🧪 {L(vi, 'Kiểm tra AI', 'Test the AI')}</b>
          <div style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.5 }}>
            {L(vi, `Hệ thống tự soạn ${12} câu hỏi như khách thật từ bảng giá và ghi chú của tiệm, hỏi AI, rồi chấm từng câu. Cũng tìm ghi chú cũ đang nói khác link. Không gửi gì cho khách.`,
              'Writes 12 real-customer questions from your documents and notes, asks the AI, grades every answer, and finds old notes that contradict the links. Nothing is sent to customers.')}
          </div>
        </div>
        {t && <div style={{ textAlign: 'center' }}><div style={{ fontSize: 28, fontWeight: 800, color }}>{t.score}%</div><div style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{t.passed}/{t.total} {L(vi, 'câu đúng', 'correct')}</div></div>}
        {canEdit && <button type="button" disabled={busy || !hasLinks} onClick={() => void run()} style={{ ...kitPrimary, opacity: hasLinks ? 1 : 0.5 }}>{busy ? L(vi, 'Đang kiểm tra… (~1 phút)', 'Testing… (~1 min)') : t ? L(vi, '↻ Kiểm tra lại', '↻ Test again') : L(vi, 'Chạy kiểm tra', 'Run test')}</button>}
      </div>
      {err && <div style={ui.banner}>{err}</div>}
      {offMsg && <span style={{ fontSize: 13, color: 'var(--ink-good)' }}>✓ {offMsg}</span>}
      {t && <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{L(vi, 'Lần kiểm tra gần nhất:', 'Last test:')} {new Date(t.at).toLocaleString(vi ? 'vi-VN' : 'en-US')}</span>}
      {t && t.conflicts.length > 0 && (
        <div style={{ border: '1px solid var(--ink-warn)', borderRadius: 10, padding: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <b style={{ fontSize: 14, color: 'var(--ink-warn)' }}>⚠ {L(vi, `${t.conflicts.length} ghi chú cũ đang nói khác link — AI vẫn theo link, nhưng nên tắt dòng cũ ở tab "Câu hỏi thường gặp" (hoặc trang Messenger › Bot facts):`, `${t.conflicts.length} old notes contradict the links — the AI follows the links, but turn the old lines off under FAQ (or Messenger › Bot facts):`)}</b>
          {t.conflicts.map((c, i) => <span key={i} style={{ fontSize: 13, color: 'var(--ccbd5e1)', opacity: c.off ? 0.55 : 1 }}>{c.off ? '✓ ' + L(vi, 'Đã tắt · ', 'Off · ') : '• '}<s>{c.old}</s> → <b>{c.doc}</b> <span style={{ color: 'var(--c94a3b8)' }}>({c.why})</span></span>)}
          {canEdit && openConflicts.length > 0 && <button type="button" disabled={busy} onClick={() => void turnOff()} style={{ ...kitPrimary, alignSelf: 'flex-start' }}>{L(vi, `Tắt ${openConflicts.length} ghi chú cũ đang sai`, `Turn off ${openConflicts.length} wrong old notes`)}</button>}
          {canEdit && openConflicts.length > 0 && <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{L(vi, 'Chỉ tắt, không xoá — muốn dùng lại thì bật lên ở tab Câu hỏi thường gặp.', 'Only switched off, not deleted — switch back on under FAQ any time.')}</span>}
        </div>
      )}
      {fails.map((x, i) => <Row key={`f${i}`} x={x} />)}
      {passes.length > 0 && <button type="button" onClick={() => setShowPass(!showPass)} style={{ ...kitGhost, alignSelf: 'flex-start' }}>{showPass ? L(vi, 'Ẩn câu đúng', 'Hide correct') : L(vi, `Xem ${passes.length} câu đúng`, `Show ${passes.length} correct`)}</button>}
      {showPass && passes.map((x, i) => <Row key={`p${i}`} x={x} />)}
      {t && fails.length > 0 && <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{L(vi, 'Câu sai thường do: link thiếu thông tin đó, ghi chú cũ nói khác, hoặc Lời dặn của chủ tiệm chặn (vd: không báo giá). Sửa xong bấm Kiểm tra lại.', 'Wrong answers usually come from: the link lacks that fact, an old note says otherwise, or an owner rule blocks it (e.g. no prices). Fix, then test again.')}</span>}
    </div>
  );
}

/**
 * "Học từ link": the business gives the AI a link (price list, menu, policy,
 * a JSON feed); it is read now and every day after. When it disagrees with
 * typed notes, the link wins. API: /ai-brain/sources (ai-brain/knowledge-sources).
 */
function LinkSources({ vi, canEdit, token, onCount }: { vi: boolean; canEdit: boolean; token: string | null; onCount: (n: number) => void }) {
  const [items, setItems] = useState<LinkSource[] | null>(null);
  const [max, setMax] = useState(5);
  const [url, setUrl] = useState('');
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [show, setShow] = useState<string | null>(null);
  const take = (r: { items: LinkSource[]; max: number }) => { setItems(r.items); setMax(r.max); onCount(r.items.length); };
  useEffect(() => {
    if (!token) return;
    apiFetch<{ items: LinkSource[]; max: number }>('/ai-brain/sources', { token }).then(take).catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps
  const run = async (key: string, fn: () => Promise<{ items: LinkSource[]; max: number }>) => {
    setBusy(key); setErr(null);
    try { take(await fn()); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(null); }
  };
  const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString(vi ? 'vi-VN' : 'en-US', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ fontSize: 14, color: 'var(--ccbd5e1)', lineHeight: 1.55 }}>
        {L(vi, 'Dán link bảng giá, menu, chính sách hoặc link dữ liệu (JSON). Nội dung trong link là dữ liệu AI học; phần "Quy tắc / Lưu ý / dành cho AI" trong link là lệnh AI bắt buộc làm theo. AI đọc ngay và tự đọc lại mỗi ngày — bạn chỉ cần sửa trang gốc, không phải nhập lại ở đây. Khi link nói khác ghi chú cũ, AI theo link. Mỗi câu trả lời có giá tiền đều được hệ thống đối chiếu với link trước khi gửi — giá không có trong link sẽ bị chặn.',
          'Paste a link to a price list, menu, policy or a data feed (JSON). The content is what the AI learns; a "Rules / Notes / for AI" section in it is orders the AI must follow. The AI reads it now and again every day — change the page itself, nothing to retype here. When the link disagrees with older notes, the AI follows the link. Every reply with a price is checked against the links before it is sent — a figure not in them is blocked.')}
      </div>
      {canEdit && (items?.length ?? 0) < max && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" aria-label={L(vi, 'Link', 'Link')} style={{ ...ui.input, flex: '2 1 280px' }} />
          <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder={L(vi, 'Tên (vd: Bảng giá)', 'Name (e.g. Prices)')} aria-label={L(vi, 'Tên', 'Name')} maxLength={80} style={{ ...ui.input, flex: '1 1 160px' }} />
          <button type="button" disabled={!url.trim() || !!busy} onClick={() => void run('add', async () => { const r = await apiFetch<{ items: LinkSource[]; max: number }>('/ai-brain/sources', { method: 'POST', token, body: { url: url.trim(), label: label.trim() } }); setUrl(''); setLabel(''); return r; })} style={{ ...kitPrimary, opacity: url.trim() ? 1 : 0.5 }}>
            {busy === 'add' ? L(vi, 'Đang đọc…', 'Reading…') : `+ ${L(vi, 'Thêm & đọc', 'Add & read')}`}
          </button>
        </div>
      )}
      {err && <div style={ui.banner}>{err}</div>}
      <KnowledgeTestCard vi={vi} canEdit={canEdit} token={token} hasLinks={(items?.length ?? 0) > 0} />
      {items === null && !err && <span style={{ color: 'var(--c94a3b8)' }}>{L(vi, 'Đang tải…', 'Loading…')}</span>}
      {items?.length === 0 && <Empty>{L(vi, 'Chưa có link nào. Dán link bảng giá của bạn ở trên.', 'No links yet. Paste your price list link above.')}</Empty>}
      {items?.map((x) => (
        <div key={x.id} style={{ border: '1px solid var(--line)', borderRadius: 14, padding: 12, display: 'flex', flexDirection: 'column', gap: 8, opacity: x.on ? 1 : 0.6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <b style={{ fontSize: 14, color: 'var(--ce2e8f0)', flex: '1 1 200px', minWidth: 0 }}>{x.error && !x.chars ? '⚠️' : '✅'} {x.label}</b>
            {canEdit && <Switch on={x.on} disabled={!!busy} onChange={() => void run(`on-${x.id}`, () => apiFetch('/ai-brain/sources/' + x.id, { method: 'PATCH', token, body: { on: !x.on } }))} label={L(vi, 'Đang dùng', 'In use')} />}
          </div>
          <a href={x.url} target="_blank" rel="noreferrer" style={{ fontSize: 12, color: 'var(--ink-link)', wordBreak: 'break-all' }}>{x.url}</a>
          <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>
            {x.fetchedAt ? L(vi, `Đọc trọn lúc ${when(x.fetchedAt)} · ${x.chars.toLocaleString()} chữ${x.summary ? ` · ${x.summary.lines} dòng · ${x.summary.sections.length} mục` : ''} · tự đọc lại mỗi ngày`, `Read in full ${when(x.fetchedAt)} · ${x.chars.toLocaleString()} characters${x.summary ? ` · ${x.summary.lines} lines · ${x.summary.sections.length} sections` : ''} · re-read daily`) : L(vi, 'Chưa đọc được lần nào', 'Not read yet')}
          </span>
          {!!x.summary?.sections.length && <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{x.summary.sections.slice(0, 24).map((h, i) => <span key={i} style={{ fontSize: 12, padding: '2px 8px', borderRadius: 999, border: '1px solid var(--line)', color: 'var(--ccbd5e1)' }}>{h}</span>)}{x.summary.sections.length > 24 && <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>+{x.summary.sections.length - 24}</span>}</div>}
          {!!x.rules?.length && (
            <div style={{ border: '1px solid var(--line)', borderRadius: 10, padding: 10, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <b style={{ fontSize: 13, color: 'var(--ce2e8f0)' }}>📏 {L(vi, `${x.rules.length} quy tắc trong link — AI BẮT BUỘC làm theo, mỗi câu trả lời đều được kiểm tra trước khi gửi:`, `${x.rules.length} rules in this link — the AI MUST follow them; every reply is checked before it is sent:`)}</b>
              {x.rules.map((r, i) => <span key={i} style={{ fontSize: 12, color: 'var(--ccbd5e1)' }}>• {r}</span>)}
            </div>
          )}
          {x.error && <span style={{ fontSize: 12, color: 'var(--ink-warn)' }}>⚠ {x.error}{x.chars ? L(vi, ' — AI vẫn dùng bản đọc được lần trước.', ' — the AI keeps using the last good read.') : ''}</span>}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" onClick={() => setShow(show === x.id ? null : x.id)} style={kitGhost}>{show === x.id ? L(vi, 'Ẩn', 'Hide') : L(vi, 'Xem AI đọc được gì', 'What the AI read')}</button>
            {canEdit && <button type="button" disabled={!!busy} onClick={() => void run(`r-${x.id}`, () => apiFetch('/ai-brain/sources/' + x.id + '/refresh', { method: 'POST', token }))} style={kitGhost}>{busy === `r-${x.id}` ? L(vi, 'Đang đọc…', 'Reading…') : `↻ ${L(vi, 'Đọc lại ngay', 'Read again now')}`}</button>}
            {canEdit && <button type="button" disabled={!!busy} onClick={() => { if (window.confirm(L(vi, `Xoá link "${x.label}"? AI sẽ không dùng nội dung này nữa.`, `Remove "${x.label}"? The AI stops using it.`))) void run(`d-${x.id}`, () => apiFetch('/ai-brain/sources/' + x.id, { method: 'DELETE', token })); }} style={{ ...kitGhost, color: 'var(--ink-bad)' }}>{L(vi, 'Xoá', 'Remove')}</button>}
          </div>
          {show === x.id && <pre style={{ margin: 0, maxHeight: 320, overflow: 'auto', whiteSpace: 'pre-wrap', fontSize: 12, lineHeight: 1.5, background: 'var(--raised)', borderRadius: 10, padding: 10, color: 'var(--ccbd5e1)' }}>{x.preview || '—'}</pre>}
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- 3 · knowledge & rules

function Knowledge({ brain, patch, vi, canEdit, token, pageConnected }: { brain: Brain; patch: (fn: (b: Brain) => Brain) => void; vi: boolean; canEdit: boolean; token: string | null; pageConnected: boolean }) {
  // Two pages instead of one endless one: the FAQ list (short rows, one opened
  // at a time to edit) and the free-text rules.
  const [page, setPage] = useState<'faq' | 'rules' | 'links'>('faq');
  const [linkCount, setLinkCount] = useState<number | null>(null);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const f = field(vi);
  const facts = brain.knowledge.facts;
  const today = new Date().toISOString().slice(0, 10);
  const setFact = (i: number, k: 'label' | 'value' | 'on' | 'from' | 'until', v: string | boolean | undefined) => patch((b) => ({ ...b, knowledge: { ...b.knowledge, facts: b.knowledge.facts.map((x, j) => {
    if (j !== i) return x;
    const next = { ...x, [k]: v };
    if ((k === 'from' || k === 'until') && !v) delete (next as Record<string, unknown>)[k];
    return next;
  }) } }));
  const removeFact = (i: number) => { patch((b) => ({ ...b, knowledge: { ...b.knowledge, facts: b.knowledge.facts.filter((_, j) => j !== i) } })); setOpen(null); };
  const addFact = () => {
    patch((b) => ({ ...b, knowledge: { ...b.knowledge, facts: [{ label: '', value: '', on: true }, ...b.knowledge.facts] } }));
    setQ(''); setOpen(0); pg.setPage(1);
  };
  const ruleLines = brain.knowledge.rules.split('\n').map((l) => l.trim()).filter(Boolean).length;
  const needle = q.trim().toLowerCase();
  // Indexes into the real list, so edits land on the right row whatever the page or search.
  const rows = facts.map((x, i) => ({ x, i })).filter(({ x }) => !needle || `${x.label} ${x.value}`.toLowerCase().includes(needle));
  const pg = usePaged(rows, 10);
  const dateChip = (x: Brain['knowledge']['facts'][number]) => {
    if (x.until && x.until < today) return { t: L(vi, 'Hết hạn', 'Expired'), bg: 'var(--wash-amber-3)', ink: 'var(--ink-warn)' };
    if (x.from && x.from > today) return { t: L(vi, `Từ ${fmtDay(x.from, vi)}`, `From ${fmtDay(x.from, vi)}`), bg: 'var(--wash-blue)', ink: 'var(--ink-link)' };
    if (x.until) return { t: L(vi, `Đến ${fmtDay(x.until, vi)}`, `Until ${fmtDay(x.until, vi)}`), bg: 'var(--wash-blue)', ink: 'var(--ink-link)' };
    return null;
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', fontSize: 12, color: 'var(--c94a3b8)' }}>
        <span style={{ fontWeight: 700, marginRight: 4 }}>{L(vi, 'AI tự đọc, không cần nhập lại:', 'Read by itself, nothing to retype:')}</span>
        {[L(vi, 'Dịch vụ & giá', 'Services & prices'), L(vi, 'Giờ mở cửa', 'Hours'), L(vi, 'Thợ & kỹ năng', 'Staff & skills'), L(vi, 'Khuyến mãi', 'Promotions'), L(vi, 'Địa chỉ, SĐT, chính sách huỷ', 'Address, phone, cancellation')].map((t) => (
          <span key={t} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '3px 9px', borderRadius: 999, background: 'var(--raised)', border: '1px solid var(--line)', color: 'var(--ccbd5e1)', fontWeight: 600 }}><span aria-hidden style={{ color: 'var(--ink-good)' }}>✓</span>{t}</span>
        ))}
      </div>

      <SubTabs label={L(vi, 'Các trang kiến thức', 'Knowledge pages')} value={page} onChange={(v) => { setPage(v); setOpen(null); }}
        tabs={[{ id: 'faq', label: L(vi, 'Câu hỏi thường gặp', 'FAQ'), count: facts.length }, { id: 'rules', label: L(vi, 'Quy tắc', 'Rules'), count: ruleLines }, { id: 'links', label: L(vi, '🔗 Học từ link', '🔗 Learn from links'), count: linkCount ?? 0 }]} />

      {page === 'links' && <LinkSources vi={vi} canEdit={canEdit} token={token} onCount={setLinkCount} />}

      {page === 'faq' && (
        <>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <Search id="faq-find" value={q} onChange={(v) => { setQ(v); setOpen(null); }} label={L(vi, 'Tìm', 'Find')} placeholder={L(vi, 'Tìm chủ đề hoặc nội dung…', 'Find a topic or text…')} />
            {canEdit && facts.length < 80 && <button type="button" onClick={addFact} style={kitPrimary}>+ {L(vi, 'Thêm điều AI cần biết', 'Add a fact')}</button>}
          </div>
          <p style={{ margin: 0, fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.5 }}>{L(vi, 'Mỗi dòng là một điều AI nói với khách — hotline lẫn mọi kênh chat. Bấm vào một dòng để sửa.', 'Each row is something the AI tells customers — on the hotline and every chat. Click a row to edit it.')}</p>
          {!facts.length ? <Empty>{L(vi, 'Chưa có gì. Thêm giá gói, chính sách, câu khách hay hỏi…', 'Nothing yet. Add packages, policies, frequent questions…')}</Empty>
            : !rows.length ? <Empty>{L(vi, 'Không có dòng nào khớp.', 'Nothing matches.')}</Empty>
              : (
                <div style={{ background: 'var(--c1e293b)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden' }}>
                  {pg.paged.map(({ x, i }, n) => {
                    const chip = dateChip(x);
                    const isOpen = open === i;
                    return (
                      <div key={i} style={{ borderTop: n ? '1px solid var(--line)' : 0, background: isOpen ? 'var(--row-on)' : 'transparent' }}>
                        <div style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '12px 14px', opacity: x.on ? 1 : 0.55 }}>
                          <Switch on={x.on} disabled={!canEdit} onChange={() => setFact(i, 'on', !x.on)} label={L(vi, `Bật “${x.label || 'dòng mới'}”`, `“${x.label || 'new row'}” on`)} />
                          <button type="button" onClick={() => setOpen(isOpen ? null : i)} aria-expanded={isOpen}
                            style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2, background: 'transparent', border: 0, padding: 0, textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit' }}>
                            <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--ce2e8f0)' }}>{x.label || <i style={{ color: 'var(--c94a3b8)', fontWeight: 500 }}>{L(vi, 'Dòng mới — điền chủ đề', 'New row — add a topic')}</i>}</span>
                            {!isOpen && <span style={{ fontSize: 13, color: 'var(--c94a3b8)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.value}</span>}
                          </button>
                          {chip && <span style={{ flexShrink: 0, fontSize: 12, fontWeight: 700, padding: '3px 9px', borderRadius: 999, background: chip.bg, color: chip.ink }}>{chip.t}</span>}
                          <button type="button" onClick={() => setOpen(isOpen ? null : i)} aria-label={isOpen ? L(vi, 'Đóng', 'Close') : L(vi, 'Sửa', 'Edit')}
                            style={{ ...kitGhost, minHeight: 34, padding: '0 12px', fontSize: 13 }}>{isOpen ? L(vi, 'Xong', 'Done') : canEdit ? L(vi, 'Sửa', 'Edit') : L(vi, 'Xem', 'View')}</button>
                        </div>
                        {isOpen && (
                          <div style={{ padding: '0 14px 14px 70px', display: 'flex', flexDirection: 'column', gap: 10 }}>
                            <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12, color: 'var(--c94a3b8)', fontWeight: 600 }}>
                              {L(vi, 'Chủ đề', 'Topic')}
                              <input value={x.label} disabled={!canEdit} maxLength={80} autoFocus={!x.label} placeholder={L(vi, 'VD: Gói Social Care $45/th', 'e.g. Social Care $45/mo')} onChange={(e) => setFact(i, 'label', e.target.value)} style={{ ...f.input, fontWeight: 700 }} />
                            </label>
                            <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12, color: 'var(--c94a3b8)', fontWeight: 600 }}>
                              {L(vi, 'AI nói với khách', 'What the AI tells customers')}
                              <textarea value={x.value} disabled={!canEdit} rows={4} maxLength={600} onChange={(e) => setFact(i, 'value', e.target.value)} style={{ ...f.input, resize: 'vertical', lineHeight: 1.55 }} />
                            </label>
                            <details open={!!(x.from || x.until)} style={{ fontSize: 13, color: 'var(--ccbd5e1)' }}>
                              <summary style={{ cursor: 'pointer', fontWeight: 600 }}>{L(vi, 'Chỉ đúng trong một khoảng ngày (khuyến mãi, giờ lễ…)', 'Only true for some dates (offers, holiday hours…)')}</summary>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                                <span>{L(vi, 'Từ', 'From')}</span>
                                <input type="date" value={x.from ?? ''} disabled={!canEdit} aria-label={L(vi, 'Từ ngày', 'From')} onChange={(e) => setFact(i, 'from', e.target.value || undefined)} style={{ ...f.input, width: 160 }} />
                                <span>{L(vi, 'đến', 'to')}</span>
                                <input type="date" value={x.until ?? ''} disabled={!canEdit} aria-label={L(vi, 'Đến ngày', 'Until')} onChange={(e) => setFact(i, 'until', e.target.value || undefined)} style={{ ...f.input, width: 160 }} />
                                {x.until && x.until < today && <b style={{ color: 'var(--ink-warn)' }}>{L(vi, 'Đã hết hạn — AI không nói nữa', 'Expired — no longer said')}</b>}
                              </div>
                            </details>
                            {canEdit && (
                              <div style={{ display: 'flex', gap: 8, justifyContent: 'space-between', flexWrap: 'wrap' }}>
                                <button type="button" onClick={() => removeFact(i)} style={{ ...kitGhost, color: 'var(--ink-bad)' }}>{L(vi, 'Xoá dòng này', 'Remove this row')}</button>
                                <span style={{ fontSize: 12, color: 'var(--c94a3b8)', alignSelf: 'center' }}>{L(vi, 'Nhớ bấm “Lưu — áp dụng cho mọi kênh” ở trên.', 'Remember “Save — apply to every channel” at the top.')}</span>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
          <PageBar page={pg.page} pages={pg.totalPages} setPage={(p) => { pg.setPage(p); setOpen(null); }} start={pg.start} end={pg.end} total={pg.total} vi={vi} />
          {canEdit && <KnowledgeImport token={token} vi={vi} pageConnected={pageConnected} patch={patch} />}
        </>
      )}

      {page === 'rules' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(300px, 100%), 1fr))', gap: 14, alignItems: 'start' }}>
          <Card title={L(vi, 'Cách tiệm vận hành — quy tắc cho AI', 'How the salon runs — rules for the assistant')} hint={L(vi, 'Viết như dặn nhân viên mới, mỗi dòng một ý. Tiếng Việt hay tiếng Anh đều được. Mọi kênh đọc.', 'Write it like briefing a new employee, one point per line, in Vietnamese or English. Every channel reads it.')}>
            <textarea value={brain.knowledge.rules} disabled={!canEdit} rows={14} maxLength={4000} onChange={(e) => patch((b) => ({ ...b, knowledge: { ...b.knowledge, rules: e.target.value } }))}
              placeholder={L(vi, '- Khách hỏi full set: báo "từ $60", rồi hỏi vẽ design hay màu trơn.\n- Kim chỉ làm pedicure.\n- Cuối tuần đông: hết chỗ thứ 7 thì mời sáng Chủ nhật.', '- Full set: quote "from $60", then ask design or solid colour.\n- Kim only does pedicures.\n- Saturdays are busy: when full, offer Sunday morning.')}
              style={{ ...f.input, resize: 'vertical', lineHeight: 1.55 }} />
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8, alignItems: 'center' }}>
              <span style={{ minHeight: 28, display: 'inline-flex', alignItems: 'center', padding: '0 10px', borderRadius: 999, border: '1px solid var(--line)', color: 'var(--ink-good)', fontSize: 12, fontWeight: 700 }}>✓ {L(vi, `${ruleLines} dòng quy tắc`, `${ruleLines} rule lines`)}</span>
              <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{brain.knowledge.rules.length}/4000</span>
            </div>
          </Card>
          <div style={{ padding: 16, borderRadius: 14, background: 'var(--raised)', border: '1px solid var(--line)', fontSize: 13, color: 'var(--ccbd5e1)', lineHeight: 1.6 }}>
            <b style={{ color: 'var(--ce2e8f0)', fontSize: 14 }}>{L(vi, 'Khi các nguồn nói khác nhau, AI theo thứ tự:', 'When sources disagree, the AI follows:')}</b>
            <ol style={{ margin: '8px 0 0', paddingLeft: 20 }}>
              <li><b>{L(vi, 'Lời dặn của chủ tiệm', 'Your instructions')}</b></li>
              <li>{L(vi, 'Lịch thật (giờ trống, giờ mở cửa)', 'The real book (open times, hours)')}</li>
              <li>{L(vi, 'Quy tắc ở ô này', 'The rules here')}</li>
              <li>{L(vi, 'Menu & giá', 'Menu & prices')}</li>
              <li>{L(vi, 'Câu hỏi thường gặp', 'FAQ')}</li>
              <li>{L(vi, 'Trí nhớ khách', 'Customer memory')}</li>
            </ol>
            <div style={{ marginTop: 8, color: 'var(--c94a3b8)' }}>{L(vi, 'AI không hứa điều nằm ngoài những nguồn này.', 'Nothing outside these is promised.')}</div>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- 4 · booking & hand-off

function Booking({ brain, patch, vi, canEdit }: { brain: Brain; patch: (fn: (b: Brain) => Brain) => void; vi: boolean; canEdit: boolean }) {
  const f = field(vi);
  const b = brain.booking, h = brain.handoff;
  const setB = (k: keyof Brain['booking'], v: unknown) => patch((x) => ({ ...x, booking: { ...x.booking, [k]: v } }));
  const setH = (k: keyof Brain['handoff'], v: unknown) => patch((x) => ({ ...x, handoff: { ...x.handoff, [k]: v } }));
  const num = (v: number, onChange: (n: number) => void, lo: number, hi: number) => (
    <input type="number" value={v} min={lo} max={hi} disabled={!canEdit} onChange={(e) => onChange(Math.max(lo, Math.min(hi, Number(e.target.value) || lo)))} style={{ ...f.input, width: 70, display: 'inline-block', padding: '5px 8px', margin: '0 6px' }} />
  );
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(340px, 100%), 1fr))', gap: 14 }}>
      <Card title={L(vi, 'AI được làm gì với lịch', 'What the assistant may do with the book')} hint={L(vi, 'Cùng một bộ công cụ đặt lịch cho hotline và chat.', 'One set of booking tools for the hotline and every chat.')}>
        <Toggle on={b.canBook} disabled={!canEdit} onChange={(v) => setB('canBook', v)} label={L(vi, 'Đặt lịch mới', 'Book new appointments')} hint={L(vi, 'Luôn đọc lại dịch vụ, giờ, tên, 4 số cuối SĐT và chờ khách "đúng rồi" trước khi ghi lịch.', 'Always reads back service, time, name and the phone\'s last four digits, and waits for a yes.')} />
        <Toggle on={b.allowGroup} disabled={!canEdit || !b.canBook} onChange={(v) => setB('allowGroup', v)} label={L(vi, 'Đặt cho nhóm', 'Book groups')} hint={L(vi, 'Mỗi người một thợ, cùng giờ.', 'One technician each, same time.')} />
        {b.allowGroup && <div style={{ fontSize: 13, color: 'var(--ccbd5e1)', padding: '0 0 8px 28px' }}>{L(vi, 'Tối đa', 'Up to')}{num(b.maxParty, (n) => setB('maxParty', n), 1, 10)}{L(vi, 'người; đông hơn → nhờ tiệm gọi lại.', 'people; larger parties → the desk calls back.')}</div>}
        <Toggle on={b.canReschedule} disabled={!canEdit} onChange={(v) => setB('canReschedule', v)} label={L(vi, 'Dời lịch', 'Reschedule')} hint={L(vi, 'Theo chính sách báo trước của tiệm. AI nói đúng lý do khi không dời được.', 'Within the salon\'s notice policy; the assistant says the real reason when it cannot.')} />
        <Toggle on={b.canCancel} disabled={!canEdit} onChange={(v) => setB('canCancel', v)} label={L(vi, 'Huỷ lịch', 'Cancel')} hint={L(vi, 'Tắt: AI chỉ ghi nhận và báo tiệm. Bật: huỷ sau khi khách xác nhận rõ ràng.', 'Off: the assistant notes it and tells the desk. On: cancels after a clear confirmation.')} />
        <Toggle on={b.askExtras} disabled={!canEdit} onChange={(v) => setB('askExtras', v)} label={L(vi, 'Hỏi add-on "hỏi trước khi đặt"', 'Ask the "ask before booking" add-ons')} hint={L(vi, 'Ví dụ "Có vẽ design không?" — hỏi một lần, đúng dịch vụ.', 'E.g. "Would you like a design?" — once, on the right service.')} />
        <Toggle on={b.sendLinks !== false} disabled={!canEdit} onChange={(v) => setB('sendLinks', v)} label={L(vi, 'Gửi link cho khách', 'Send links to customers')} hint={L(vi, 'Bật: AI gửi link đặt lịch của tiệm khi khách muốn tự đặt, và link xem lịch hẹn sau khi đặt xong. Tắt: AI không gửi link nào, chỉ đưa số điện thoại của tiệm (lấy từ Cài đặt).', 'On: the assistant sends the salon\'s booking link when a customer wants to book by themselves, and the appointment link after booking. Off: no link is ever sent; the salon\'s phone (from Settings) is given instead.')} />
        {b.sendLinks !== false && (
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '0 0 8px 28px', fontSize: 13, color: 'var(--ccbd5e1)' }}>
            {L(vi, 'Link đặt lịch AI gửi cho khách', 'The booking link the assistant sends')}
            <input type="url" inputMode="url" value={b.linkUrl ?? ''} disabled={!canEdit} maxLength={200} placeholder="https://" onChange={(e) => setB('linkUrl', e.target.value)} style={{ ...f.input }} />
            <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{L(vi, 'Để trống: AI gửi trang đặt lịch Lumio của tiệm. Tiệm có trang đặt lịch riêng trên website thì dán link đó vào (bắt đầu bằng https://).', 'Empty: the salon\'s Lumio booking page. If the salon books on its own website, paste that link (starting with https://).')}</span>
          </label>
        )}
        <label style={{ ...f.label, marginTop: 8 }}>{f.L('Khách xin giờ đã kín', 'When the asked time is taken')}</label>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {([['offer-nearest', f.L('Mời 2–3 giờ gần nhất', 'Offer 2–3 nearest times')], ['say-full', f.L('Chỉ nói "đã kín"', 'Just say it is taken')], ['waitlist', f.L('Ghi vào danh sách chờ', 'Offer the waiting list')]] as const).map(([k, lbl]) => (
            <Pill key={k} on={b.whenFull === k} disabled={!canEdit} label={lbl} onClick={() => setB('whenFull', k)} />
          ))}
        </div>
        <div style={{ padding: 12, borderRadius: 10, border: '1px solid var(--line)', fontSize: 13, color: 'var(--ink-good)', marginTop: 12, lineHeight: 1.5 }}>
          <b>{L(vi, 'Đặt xong là trả lời ngay.', 'Booked means answered at once.')}</b> {L(vi, 'Tin nhắn xác nhận gửi sau; cuộc gọi không bị treo chờ SMS.', 'Confirmation texts go out afterwards; the call never waits on them.')}
        </div>
      </Card>
      <Card title={L(vi, 'Khi AI không chắc, không nghe rõ, hay gặp lỗi', 'When the assistant is unsure, cannot hear, or hits an error')} hint={L(vi, 'Thay cho "Xin lỗi, hệ thống trục trặc. Tạm biệt." — khách luôn có một lối ra.', 'Instead of "Sorry, trouble. Goodbye." — the customer always has a way out.')}>
        <div style={{ fontSize: 13, color: 'var(--ccbd5e1)', lineHeight: 1.6 }}>
          <div><b style={{ color: 'var(--ce2e8f0)' }}>1.</b> {f.L('Điện thoại: nối máy tới số lễ tân (mục "Cách nói trên điện thoại").', 'Phone: transfer to the desk (under "Phone").')}</div>
          <div><b style={{ color: 'var(--ce2e8f0)' }}>2.</b> {f.L('Không ai nghe / không có số / trên chat → "nhân viên sẽ liên hệ lại", tạo việc gọi lại + báo tiệm. Không bịa.', 'Nobody answers / no number / on chat → "a team member will get back to you", a callback task + the salon is told. Never a guess.')}</div>
        </div>
        <label style={{ ...f.label, marginTop: 12 }}>{f.L('Báo cho ai khi có việc gọi lại', 'Who is told about a callback')}</label>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Pill on={h.notifyOwnerPush} disabled={!canEdit} label={f.L('Push chủ tiệm', 'Push the owner')} onClick={() => setH('notifyOwnerPush', !h.notifyOwnerPush)} />
          <Pill on={h.notifyDeskPush} disabled={!canEdit} label={f.L('Push lễ tân đang ca', 'Push the desk on shift')} onClick={() => setH('notifyDeskPush', !h.notifyDeskPush)} />
        </div>
        <div style={{ padding: 12, borderRadius: 10, background: 'var(--wash-red)', border: '1px solid var(--line)', fontSize: 13, color: 'var(--ce2e8f0)', marginTop: 12, lineHeight: 1.5 }}>
          <b>{L(vi, 'AI chỉ gác máy khi', 'The assistant hangs up only when')}</b> {L(vi, 'khách đã chào tạm biệt, hoặc đã đặt xong và nói không còn gì. Hết lượt suy nghĩ, lỗi máy chủ, quá chậm → đều đi bước 1–2 ở trên.', 'the customer said goodbye, or is booked and needs nothing else. Out of tool budget, a server error, too slow → steps 1–2 above.')}
        </div>
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------- messages only

function ChatSection({ brain, patch, vi, canEdit, view, token }: { brain: Brain; patch: (fn: (b: Brain) => Brain) => void; vi: boolean; canEdit: boolean; view: View; token: string | null }) {
  const f = field(vi);
  const c = brain.channels.chat;
  const setC = (k: keyof Brain['channels']['chat'], val: unknown) => patch((b) => ({ ...b, channels: { ...b.channels, chat: { ...b.channels.chat, [k]: val } } }));
  const setH = (k: keyof Brain['handoff'], v: unknown) => patch((x) => ({ ...x, handoff: { ...x.handoff, [k]: v } }));
  const connected = view.channels.messenger.connected;
  return (
    <div>
      <div style={{ ...ui.card, marginBottom: 14, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '12px 16px' }}>
        <span style={{ fontSize: 11, fontWeight: 800, color: connected && view.channels.messenger.enabled ? 'var(--ink-good)' : 'var(--c94a3b8)', border: '1px solid var(--line)', borderRadius: 999, padding: '3px 8px' }}>{connected && view.channels.messenger.enabled ? L(vi, '● ĐANG BẬT', '● ON') : L(vi, '○ TẮT', '○ OFF')}</span>
        <span style={{ fontSize: 13, color: 'var(--ccbd5e1)' }}>{view.channels.messenger.pageName ?? L(vi, 'Chưa nối page', 'No page connected')}{view.channels.messenger.instagram ? ' · Instagram' : ''}</span>
        <Link href="/salon/messenger" style={{ marginLeft: 'auto', fontSize: 13, fontWeight: 700, color: 'var(--ink-link)' }}>{L(vi, 'Nối page, Zalo, mã nhúng →', 'Connect page, Zalo, embed →')}</Link>
      </div>
      <Card title={L(vi, 'Lời chào & dặn thêm cho tin nhắn', 'Greeting & extra notes for messages')}>
        <label style={f.label}>{f.L('Lời chào khi khách nhắn lần đầu (cũng hiện trên màn hình chào của Page)', 'Greeting on the first message (also shown on the Page\'s welcome screen)')}</label>
        <textarea value={c.greeting} disabled={!canEdit} rows={2} maxLength={300} onChange={(e) => setC('greeting', e.target.value)} style={{ ...f.input, resize: 'vertical', marginBottom: 4 }} />
        <div style={{ ...f.hint, marginBottom: 12 }}>{connected ? f.L('Lưu là cập nhật luôn lên Facebook Page.', 'Saving also updates the Facebook Page.') : f.L('Nối Page ở trang Messenger để lời chào hiện trên Facebook.', 'Connect the Page on the Messenger page for it to show on Facebook.')}</div>
        <label style={f.label}>{f.L('Dặn thêm chỉ khi nhắn tin', 'Extra notes for messages only')}</label>
        <textarea value={c.extra} disabled={!canEdit} rows={3} maxLength={1500} onChange={(e) => setC('extra', e.target.value)} placeholder={f.L('vd: Trả lời ngắn, tối đa 3 câu.', 'e.g. Keep replies to three lines.')} style={{ ...f.input, resize: 'vertical' }} />
      </Card>
      <Card title={L(vi, 'Khi nhân viên đang trả lời', 'When staff are answering')} hint={L(vi, 'Nhân viên vừa nhắn trong X phút thì AI im lặng, để người thật trả lời. Y = 0 (khuyên dùng): AI không bao giờ chen vào khi nhân viên đang trực — muốn AI trả lời lại sớm thì bấm “Trả bot” trong Hộp thư. Y > 0: tin nào nhân viên để quá Y phút chưa trả lời thì AI trả lời thay.', 'While staff wrote within the last X minutes, the AI stays quiet and lets the person answer. Y = 0 (recommended): the AI never speaks over staff — press “Back to bot” in the Inbox to hand it back sooner. Y > 0: a message staff leave unanswered for Y minutes gets the AI.')}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))', gap: 12 }}>
          <label style={{ ...f.label, display: 'flex', flexDirection: 'column', gap: 6 }}>{f.L('Nhân viên "đang trực" trong (phút) — X', 'Staff count as active for (min) — X')}
            <input type="number" min={1} max={720} value={brain.handoff.staffQuietMins} disabled={!canEdit} onChange={(e) => setH('staffQuietMins', Math.max(1, Math.min(720, Number(e.target.value) || 1)))} style={f.input} />
          </label>
          <label style={{ ...f.label, display: 'flex', flexDirection: 'column', gap: 6 }}>{f.L('AI trả lời thay sau (phút, 0 = không bao giờ) — Y', 'AI answers for staff after (min, 0 = never) — Y')}
            <input type="number" min={0} max={60} value={c.yieldMins} disabled={!canEdit} onChange={(e) => setC('yieldMins', Math.max(0, Math.min(60, Number(e.target.value) || 0)))} style={f.input} />
          </label>
        </div>
      </Card>
      <Card title={L(vi, 'Khi nào chuyển cho người', 'When to hand over to a person')} hint={L(vi, 'Đánh dấu những việc tiệm muốn người thật trả lời. Gặp các việc này AI chỉ nhắn một câu ngắn là sẽ có người của tiệm trả lời, rồi báo cho tiệm. Không đánh dấu gì: AI tự quyết như trước.', 'Tick what you want a person to answer. For these the AI sends one short line saying someone will reply, and alerts you. Nothing ticked: the AI decides, as before.')}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))', gap: 4 }}>
          {HANDOFF_WHEN.map((w) => {
            const on = (brain.handoff.when ?? []).includes(w.id);
            return (
              <label key={w.id} style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, fontSize: 14, color: 'var(--ce2e8f0)', cursor: canEdit ? 'pointer' : 'default' }}>
                <input type="checkbox" checked={on} disabled={!canEdit} style={{ width: 18, height: 18, flexShrink: 0 }}
                  onChange={() => setH('when', on ? (brain.handoff.when ?? []).filter((x) => x !== w.id) : [...(brain.handoff.when ?? []), w.id])} />
                <span>{L(vi, w.vi, w.en)}</span>
              </label>
            );
          })}
        </div>
      </Card>
      <FollowUpBox token={token} vi={vi} />
    </div>
  );
}

/** The situations an owner can hand to a person — same ids as the server's HANDOFF_SITUATIONS (ai-brain/brain-settings). */
const HANDOFF_WHEN: { id: string; vi: string; en: string }[] = [
  { id: 'complaint', vi: 'Khách phàn nàn, không hài lòng', en: 'A complaint' },
  { id: 'refund', vi: 'Xin hoàn tiền, làm lại miễn phí, đền bù', en: 'A refund, free redo or compensation' },
  { id: 'discount', vi: 'Mặc cả, xin giảm giá thêm', en: 'Bargaining for a lower price' },
  { id: 'person', vi: 'Khách muốn gặp người thật, gặp chủ', en: 'Asks for a person or the owner' },
  { id: 'health', vi: 'Dị ứng, bệnh da/móng/mắt, mang thai', en: 'Allergy, skin/nail/eye condition, pregnancy' },
  { id: 'group', vi: 'Nhóm đông, tiệc, sự kiện', en: 'A large group, party or event' },
  { id: 'custom', vi: 'Mẫu riêng, hỏi giá theo ảnh khách gửi', en: 'Custom design or a price for a photo' },
  { id: 'lastminute', vi: 'Đổi/huỷ lịch sát giờ, đến trễ', en: 'Last-minute change, cancellation or late arrival' },
  { id: 'payment', vi: 'Trục trặc thanh toán, tiền cọc, thẻ quà tặng', en: 'A payment, deposit or gift-card problem' },
  { id: 'business', vi: 'Xin việc, chào hàng, mời hợp tác', en: 'Job applications, suppliers, offers' },
];

// ---------------------------------------------------------------- hotline only

function VoiceSection({ brain, patch, vi, canEdit, view }: { brain: Brain; patch: (fn: (b: Brain) => Brain) => void; vi: boolean; canEdit: boolean; view: View }) {
  const f = field(vi);
  const v = brain.channels.voice, h = brain.handoff;
  const setV = (k: keyof Brain['channels']['voice'], val: string) => patch((b) => ({ ...b, channels: { ...b.channels, voice: { ...b.channels.voice, [k]: val } } }));
  const setH = (k: keyof Brain['handoff'], val: unknown) => patch((x) => ({ ...x, handoff: { ...x.handoff, [k]: val } }));
  const on = view.channels.voice.provisioned && view.channels.voice.enabled;
  return (
    <div>
      <div style={{ ...ui.card, marginBottom: 14, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '12px 16px' }}>
        <span style={{ fontSize: 11, fontWeight: 800, color: on ? 'var(--ink-good)' : 'var(--c94a3b8)', border: '1px solid var(--line)', borderRadius: 999, padding: '3px 8px' }}>{on ? L(vi, '● ĐANG BẬT', '● ON') : L(vi, '○ TẮT', '○ OFF')}</span>
        <span style={{ fontSize: 13, color: 'var(--ccbd5e1)' }}>{view.channels.voice.number ?? L(vi, 'Chưa có số Lumio', 'No Lumio number yet')}</span>
        <Link href="/salon/voice" style={{ marginLeft: 'auto', fontSize: 13, fontWeight: 700, color: 'var(--ink-link)' }}>{L(vi, 'Số, chuông, giờ nghe, giọng đọc →', 'Number, ringing, hours, voice →')}</Link>
      </div>
      <Card title={L(vi, 'Lời chào & dặn thêm cho điện thoại', 'Greeting & extra notes for the phone')}>
        <label style={f.label}>{f.L('Lời chào khi nhấc máy (dùng cả khi có menu bấm phím)', 'Greeting when answering (also used with the keypad menu)')}</label>
        <textarea value={v.greeting} disabled={!canEdit} rows={2} maxLength={300} onChange={(e) => setV('greeting', e.target.value)} style={{ ...f.input, resize: 'vertical', marginBottom: 4 }} />
        <div style={{ ...f.hint, marginBottom: 12 }}>{f.L('Câu "trợ lý tự động" theo luật được thêm trước lời chào — tiệm không phải tự viết.', 'The legally required "automated assistant" line is added before it for you.')}</div>
        <label style={f.label}>{f.L('Dặn thêm chỉ khi nói điện thoại', 'Extra notes for the phone only')}</label>
        <textarea value={v.extra} disabled={!canEdit} rows={3} maxLength={1500} onChange={(e) => setV('extra', e.target.value)} placeholder={f.L('vd: Nói chậm, rõ; đọc lại số điện thoại cho khách xác nhận.', 'e.g. Speak slowly; read the phone number back to confirm.')} style={{ ...f.input, resize: 'vertical' }} />
      </Card>
      <Card title={L(vi, 'Chuyển máy & khi khách im lặng', 'Transfers & silence')}>
        <label style={f.label}>{f.L('Số chuyển máy cho lễ tân', 'The desk number to transfer to')}</label>
        <input value={h.transferNumber} disabled={!canEdit} maxLength={40} inputMode="tel" placeholder="+1 512 555 0147" onChange={(e) => setH('transferNumber', e.target.value)} style={{ ...f.input, marginBottom: 4 }} />
        <div style={{ ...f.hint, marginBottom: 12 }}>{f.L('Cùng một số với trang Hotline. Trống = không nối máy; AI hẹn gọi lại và tạo việc cho tiệm.', 'The same number as on the Hotline page. Blank = no transfer; the AI promises a call back and leaves the desk a task.')}</div>
        <div style={{ fontSize: 13, color: 'var(--ccbd5e1)' }}>{f.L('Khách im lặng: hỏi lại', 'Silence: ask again')}
          <input type="number" min={1} max={5} value={h.silenceRetries} disabled={!canEdit} onChange={(e) => setH('silenceRetries', Math.max(1, Math.min(5, Number(e.target.value) || 1)))} style={{ ...f.input, width: 70, display: 'inline-block', padding: '5px 8px', margin: '0 6px' }} />
          {f.L('lần rồi mới chuyển máy / hẹn gọi lại — không cúp máy ngang.', 'times, then transfer / promise a call back — never a bare hang-up.')}</div>
      </Card>
      <Card title={L(vi, 'Ngôn ngữ trên điện thoại', 'Languages on the phone')}>
        <label style={f.label}>{f.L('Hotline: cách nhận ra tiếng của người gọi', 'Hotline: how the caller\'s language is found')}</label>
        {([
          ['auto', f.L('Tự nhận', 'Automatic'), f.L('Mở đầu bằng ngôn ngữ chính; nghe câu đầu không ra thì nghe lại bằng tiếng kia. Không bắt khách bấm phím.', 'Open in the primary language; if the first words cannot be heard, listen once in the other. No keypad.')],
          ['menu', f.L('Menu bấm phím', 'Keypad menu'), f.L('"For English press 1 · Tiếng Việt bấm 2". Chắc chắn nhất khi tiệm đông khách Việt lớn tuổi.', '"For English press 1 · Tiếng Việt bấm 2". The surest choice for many older Vietnamese callers.')],
          ['single', f.L('Chỉ một ngôn ngữ', 'One language only'), f.L('Tiệm chỉ phục vụ một tiếng trên điện thoại.', 'The phone serves one language.')],
        ] as const).map(([k, lbl, hint]) => (
          <label key={k} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: 10, border: `1.5px solid ${brain.languages.voiceOpening === k ? '#6366f1' : 'var(--line)'}`, borderRadius: 10, marginBottom: 8, cursor: canEdit ? 'pointer' : 'default' }}>
            <input type="radio" name="vo" checked={brain.languages.voiceOpening === k} disabled={!canEdit} onChange={() => patch((b) => ({ ...b, languages: { ...b.languages, voiceOpening: k } }))} style={{ marginTop: 3 }} />
            <span><b style={{ color: 'var(--ce2e8f0)' }}>{lbl}</b><span style={{ display: 'block', fontSize: 12, color: 'var(--c94a3b8)' }}>{hint}</span></span>
          </label>
        ))}
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------- 6 · memory

function Memory({ token, vi, canEdit }: { token: string | null; vi: boolean; canEdit: boolean }) {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<MemoryRow[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [d, setD] = useState<MemoryDetail | null>(null);
  const [note, setNote] = useState('');
  const [profile, setProfile] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => { if (token) apiFetch<MemoryRow[]>('/ai-brain/memories', { token }).then(setRows).catch(() => setRows([])); }, [token]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!token || !sel) { setD(null); return; }
    apiFetch<MemoryDetail>(`/ai-brain/memories/${sel}`, { token }).then((x) => { setD(x); setNote(x.memory?.salonNote ?? ''); setProfile(x.memory?.profile ?? ''); }).catch(() => setD(null));
  }, [token, sel]);
  const list = useMemo(() => { const n = q.trim().toLowerCase(); return rows.filter((r) => !n || String(r.name ?? '').toLowerCase().includes(n) || String(r.phone ?? '').includes(n)); }, [rows, q]);
  const saveMem = async () => {
    if (!sel) return; setBusy(true);
    try { await apiFetch(`/ai-brain/memories/${sel}`, { method: 'PATCH', token, body: { salonNote: note, profile } }); const x = await apiFetch<MemoryDetail>(`/ai-brain/memories/${sel}`, { token }); setD(x); load(); } finally { setBusy(false); }
  };
  const erase = async () => {
    if (!sel || !window.confirm(L(vi, 'Xoá toàn bộ trí nhớ AI về khách này? Hồ sơ khách và lịch sử đặt lịch vẫn giữ.', 'Erase everything the assistant remembers about this customer? Their record and bookings are kept.'))) return;
    await apiFetch(`/ai-brain/memories/${sel}`, { method: 'DELETE', token }); setSel(null); load();
  };
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
      <div style={{ ...ui.card, flex: '1 1 300px', padding: 12 }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={L(vi, 'Tìm theo tên, SĐT…', 'Search name, phone…')} style={{ ...ui.input, marginBottom: 8 }} />
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--c94a3b8)', padding: '0 4px 6px' }}>{L(vi, `${rows.length} khách có trí nhớ`, `${rows.length} remembered customers`)}</div>
        {list.length === 0 && <div style={{ fontSize: 13, color: 'var(--c94a3b8)', padding: 6 }}>{L(vi, 'Chưa có — trí nhớ hình thành từ các cuộc gọi và chat sau lần deploy này.', 'None yet — memory builds from calls and chats after this release.')}</div>}
        {list.slice(0, 80).map((r) => (
          <button key={r.customerId} type="button" onClick={() => setSel(r.customerId)}
            style={{ display: 'block', width: '100%', textAlign: 'left', padding: '9px 10px', borderRadius: 10, border: `1px solid ${sel === r.customerId ? '#6366f1' : 'var(--line)'}`, background: 'transparent', color: 'var(--ce2e8f0)', cursor: 'pointer', marginBottom: 6 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><b>{r.name || r.phone || '—'}</b><span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{fmtWhen(r.lastContactAt, vi)}</span></div>
            <div style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{[r.lastChannel ? CH_LABEL[r.lastChannel] ?? r.lastChannel : null, r.preferredLang?.toUpperCase(), r.openIntent ? `⏳ ${r.openIntent}` : null].filter(Boolean).join(' · ')}</div>
          </button>
        ))}
      </div>
      <div style={{ ...ui.card, flex: '2 1 420px' }}>
        {!d && <div style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{L(vi, 'Chọn một khách để xem AI nhớ gì về họ — mọi kênh, một người.', 'Pick a customer to see what the assistant remembers — every channel, one person.')}</div>}
        {d && (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--ce2e8f0)' }}>{d.customer.name}</div>
              <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{d.customer.phone ?? ''}{d.customer.email ? ` · ${d.customer.email}` : ''}</span>
              {d.memory?.preferredLang && <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-link)', border: '1px solid var(--line)', borderRadius: 999, padding: '2px 8px' }}>{LANGS.find((l) => l.id === d.memory!.preferredLang)?.label ?? d.memory.preferredLang}</span>}
              <Link href={`/salon/customers/${d.customer.id}`} onClick={(e) => onClientLink(e, d.customer?.id)} style={{ marginLeft: 'auto', fontSize: 13, fontWeight: 700, color: 'var(--ink-link)' }}>{L(vi, 'Mở hồ sơ khách', 'Open profile')}</Link>
            </div>
            {d.memory?.openIntent && (
              <div style={{ marginTop: 12, padding: 12, borderRadius: 10, background: 'var(--wash-amber)', border: '1px solid var(--line)' }}>
                <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--ink-warn)' }}>{L(vi, 'VIỆC ĐANG DANG DỞ', 'UNFINISHED')} · {CH_LABEL[d.memory.openIntent.channel] ?? d.memory.openIntent.channel} · {fmtWhen(d.memory.openIntent.at, vi)}</div>
                <div style={{ fontSize: 14, color: 'var(--ce2e8f0)', marginTop: 4 }}>{d.memory.openIntent.text}</div>
              </div>
            )}
            <label style={{ ...ui.label, marginTop: 12 }}>{L(vi, 'AI nhớ gì (tự chưng cất từ các cuộc trò chuyện; tiệm sửa được)', 'What the assistant remembers (distilled from conversations; editable)')}</label>
            <textarea value={profile} disabled={!canEdit} rows={6} maxLength={1500} onChange={(e) => setProfile(e.target.value)} style={{ ...ui.input, resize: 'vertical', lineHeight: 1.5 }} />
            <label style={{ ...ui.label, marginTop: 10 }}>{L(vi, 'Ghi chú của tiệm cho AI về khách này', 'The salon\'s own note for the assistant')}</label>
            <input value={note} disabled={!canEdit} maxLength={600} onChange={(e) => setNote(e.target.value)} placeholder={L(vi, 'vd: Khách VIP, luôn ưu tiên thợ Kim', 'e.g. VIP, always offer Kim first')} style={ui.input} />
            {canEdit && (
              <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                <button type="button" disabled={busy} onClick={saveMem} style={ui.primaryBtn}>{L(vi, 'Lưu trí nhớ', 'Save memory')}</button>
                <button type="button" onClick={erase} style={ui.dangerBtn}>{L(vi, 'Xoá trí nhớ (khách yêu cầu)', 'Erase memory (on request)')}</button>
              </div>
            )}
            <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--c94a3b8)', textTransform: 'uppercase', letterSpacing: '0.05em', margin: '16px 0 6px' }}>{L(vi, 'Dòng thời gian — mọi kênh, một người', 'Timeline — every channel, one person')}</div>
            {[...d.sessions.map((s) => ({ at: s.startedAt, kind: CH_LABEL[s.channel] ?? s.channel, text: `${s.turns} ${L(vi, 'lượt', 'turns')} · ${s.bookedIds.length ? L(vi, `đặt ${s.bookedIds.length} lịch`, `${s.bookedIds.length} booked`) : L(vi, 'chưa đặt', 'not booked')} · ${s.endReason}`, color: 'var(--ink-link)' })),
              ...d.visits.map((v) => ({ at: v.at, kind: L(vi, 'ĐÃ ĐẾN', 'VISIT'), text: `${v.service}${v.staff ? ` · ${v.staff}` : ''}`, color: 'var(--ink-good)' }))]
              .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime()).slice(0, 20).map((e, i) => (
                <div key={i} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '7px 10px', border: '1px solid var(--line)', borderRadius: 10, marginBottom: 6, fontSize: 13 }}>
                  <span style={{ width: 110, color: 'var(--c94a3b8)', whiteSpace: 'nowrap', fontSize: 12 }}>{fmtWhen(e.at, vi)}</span>
                  <span style={{ width: 90, fontSize: 11, fontWeight: 800, color: e.color }}>{e.kind}</span>
                  <span style={{ flex: 1, color: 'var(--ccbd5e1)' }}>{e.text}</span>
                </div>
              ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 7 · sandbox & logs

interface SandboxCard { name: string; price: string; tag?: string; points?: string[] }

/** At most two bubbles: everything but the last paragraph, then the last (where the question sits) — as Messenger shows it. */
function bubblesOf(t: string): string[] {
  const paras = String(t || '').trim().split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  if (paras.length < 2 || t.trim().length < 80) return [String(t || '').trim()];
  return [paras.slice(0, -1).join('\n\n'), paras[paras.length - 1]];
}

/** One AI turn drawn the way the customer sees it on Messenger: cards, up to two bubbles, tap buttons. */
function BotTurn({ m, last, busy, onPick }: { m: { content: string; text?: string; choices?: string[]; cards?: SandboxCard[] }; last: boolean; busy: boolean; onPick: (c: string) => void }) {
  const bubble = { background: 'var(--c111827)', color: 'var(--ce2e8f0)', border: '1px solid var(--line)', borderRadius: '14px 14px 14px 4px', padding: '8px 12px', fontSize: 14, whiteSpace: 'pre-line' as const, lineHeight: 1.5 };
  const text = m.text ?? m.content;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {!!m.cards?.length && (
        <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 2 }}>
          {m.cards.map((c, k) => (
            <div key={k} style={{ flex: '0 0 220px', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden', background: 'var(--c111827)' }}>
              <div style={{ padding: '10px 12px', borderBottom: '1px solid var(--line)' }}>
                {c.tag && <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: 0.4, textTransform: 'uppercase', color: 'var(--c94a3b8)' }}>{c.tag}</div>}
                <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--ce2e8f0)' }}>{c.name}</div>
                <div style={{ fontSize: 15, fontWeight: 800, color: '#818cf8' }}>{c.price}</div>
              </div>
              {!!c.points?.length && <div style={{ padding: '8px 12px', fontSize: 12, lineHeight: 1.5, color: 'var(--ccbd5e1)', whiteSpace: 'pre-line' }}>{c.points.join('\n')}</div>}
              <div style={{ borderTop: '1px solid var(--line)', padding: 8, textAlign: 'center', fontSize: 13, fontWeight: 700, color: '#818cf8' }}>Xem đủ quyền lợi</div>
              <div style={{ borderTop: '1px solid var(--line)', padding: 8, textAlign: 'center', fontSize: 13, fontWeight: 700, color: '#818cf8' }}>So với gói khác</div>
            </div>
          ))}
        </div>
      )}
      {bubblesOf(text).map((b, k) => <div key={k} style={bubble}>{b}</div>)}
      {!!m.choices?.length && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {m.choices.map((c) => (
            <button key={c} type="button" disabled={!last || busy} onClick={() => onPick(c)}
              style={{ minHeight: 34, padding: '0 12px', borderRadius: 999, border: '1px solid #818cf8', background: 'transparent', color: '#818cf8', fontSize: 13, fontWeight: 700, cursor: last ? 'pointer' : 'default', opacity: last ? 1 : 0.6, fontFamily: 'inherit' }}>{c}</button>
          ))}
        </div>
      )}
    </div>
  );
}

function Sandbox({ token, vi }: { token: string | null; vi: boolean }) {
  const mayTeach = canTeachAi(useAuth().user);
  const [teach, setTeach] = useState<{ question: string; reply: string; channel: InsChannel; source: { kind: 'session' | 'manual'; id: string | null }; context: { role: 'user' | 'assistant'; content: string }[] } | null>(null);
  const [channel, setChannel] = useState<'chat' | 'voice'>('chat');
  const [msgs, setMsgs] = useState<{ role: 'user' | 'assistant'; content: string; trace?: string[]; ms?: number; lang?: string; text?: string; choices?: string[]; cards?: SandboxCard[] }[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'unbooked' | 'callback' | 'slow'>('all');
  const [sessions, setSessions] = useState<Session[]>([]);
  const [open, setOpen] = useState<(Session & { turns: { role: string; content: string; at?: string }[] }) | null>(null);
  const [labels, setLabels] = useState<Record<string, { vi: string; en: string }>>({});

  useEffect(() => {
    if (!token) return;
    apiFetch<Session[]>(`/ai-brain/sessions${filter === 'all' ? '' : `?filter=${filter}`}`, { token }).then(setSessions).catch(() => setSessions([]));
    apiFetch<Health>('/ai-brain/health?days=1', { token }).then((h) => setLabels(h.labels)).catch(() => undefined);
  }, [token, filter]);

  const send = async (typed?: string) => {
    const text = (typed ?? input).trim();
    if (!text || busy) return;
    const next = [...msgs, { role: 'user' as const, content: text }];
    setMsgs(next); setInput(''); setBusy(true); setErr(null);
    try {
      const r = await apiFetch<{ reply: string; lang: string; trace: string[]; ms: number; text?: string; choices?: string[]; cards?: SandboxCard[] }>('/ai-brain/sandbox', { method: 'POST', token, body: { channel, messages: next.map((m) => ({ role: m.role, content: m.content })) } });
      setMsgs((m) => [...m, { role: 'assistant', content: r.reply || '…', trace: r.trace, ms: r.ms, lang: r.lang, text: r.text, choices: r.choices, cards: r.cards }]);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Error'); }
    finally { setBusy(false); }
  };
  const openSession = async (id: string) => {
    try { setOpen(await apiFetch(`/ai-brain/sessions/${id}`, { token })); } catch { setOpen(null); }
  };
  const reasonLabel = (r: string) => labels[r]?.[vi ? 'vi' : 'en'] ?? r;
  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(340px, 100%), 1fr))', gap: 14 }}>
        <Card title={L(vi, 'Thử nói chuyện', 'Try a conversation')} hint={L(vi, 'Đóng vai khách để kiểm tra bộ não trước khi khách thật gặp. Không ghi lịch thật, không gửi SMS, không vào trí nhớ.', 'Play the customer to test the brain before a real one meets it. No real booking, no texts, no memory written.')}>
          <div style={{ display: 'flex', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
            <Pill on={channel === 'chat'} label={L(vi, 'Như trên chat', 'As on chat')} onClick={() => setChannel('chat')} />
            <Pill on={channel === 'voice'} label={L(vi, 'Như trên hotline (chữ)', 'As on the phone (text)')} onClick={() => setChannel('voice')} />
            <button type="button" onClick={() => { setMsgs([]); setErr(null); }} style={{ ...ghost, marginLeft: 'auto' }}>{L(vi, 'Làm mới', 'Reset')}</button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 12, border: '1px solid var(--line)', borderRadius: 12, background: 'var(--raised)', minHeight: 260, maxHeight: 420, overflowY: 'auto' }}>
            {msgs.length === 0 && <div style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{L(vi, 'Gõ như khách — tiếng nào cũng được. Ví dụ: "Hola, ¿cuánto cuesta un full set?"', 'Type as a customer, in any language. E.g. "Hola, ¿cuánto cuesta un full set?"')}</div>}
            {msgs.map((m, i) => (
              <div key={i} style={{ alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start', maxWidth: '85%' }}>
                {m.role === 'user'
                  ? <div style={{ background: '#6366f1', color: '#fff', borderRadius: '14px 14px 4px 14px', padding: '8px 12px', fontSize: 14, whiteSpace: 'pre-line' }}>{m.content}</div>
                  : <BotTurn m={m} last={i === msgs.length - 1} busy={busy} onPick={(c) => void send(c)} />}
                {m.role === 'assistant' && (m.trace?.length || m.ms) ? <div style={{ fontSize: 11, color: 'var(--c94a3b8)', marginTop: 3 }}>↳ {m.lang?.toUpperCase()} · {m.ms} ms{m.trace?.length ? ` · ${m.trace.join(' · ')}` : ''}</div> : null}
                {m.role === 'assistant' && mayTeach && (
                  <button type="button" onClick={() => {
                    const prior = msgs.slice(0, i);
                    const q = [...prior].reverse().find((x) => x.role === 'user')?.content ?? '';
                    const at = prior.map((x) => x.content).lastIndexOf(q);
                    setTeach({ question: q, reply: m.content, channel: channel === 'voice' ? 'voice' : 'messenger', source: { kind: 'manual', id: null }, context: prior.slice(0, Math.max(0, at)).map((x) => ({ role: x.role, content: x.content })) });
                  }} style={{ marginTop: 4, minHeight: 30, padding: '0 10px', borderRadius: 8, border: '1px solid var(--c475569)', background: 'transparent', color: 'var(--ccbd5e1)', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>✎ {L(vi, 'Sửa câu này', 'Fix this reply')}</button>
                )}
              </div>
            ))}
          </div>
          {err && <div style={{ fontSize: 13, color: 'var(--ink-bad)', marginTop: 6 }}>{err}</div>}
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            <input value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') send(); }} placeholder={L(vi, 'Gõ như khách…', 'Type as a customer…')} style={{ ...ui.input, flex: 1 }} />
            <button type="button" disabled={busy} onClick={() => void send()} style={ui.primaryBtn}>{busy ? '…' : L(vi, 'Gửi', 'Send')}</button>
          </div>
        </Card>
        <Card title={L(vi, 'Nhật ký cuộc trò chuyện', 'Conversation log')} hint={L(vi, 'Mỗi cuộc gọi, mỗi hội thoại: kết quả và lý do kết thúc. Bấm để xem lại.', 'Every call and chat: the outcome and why it ended. Tap to review.')}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
            {([['all', L(vi, 'Tất cả', 'All')], ['unbooked', L(vi, 'Chưa đặt được', 'Not booked')], ['callback', L(vi, 'Có việc gọi lại', 'Needed a callback')], ['slow', L(vi, 'Trả lời chậm', 'Slow replies')]] as const).map(([k, lbl]) => <Pill key={k} on={filter === k} label={lbl} onClick={() => setFilter(k)} />)}
          </div>
          {sessions.length === 0 && <div style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{L(vi, 'Chưa có — ghi từ lần deploy này trở đi.', 'None yet — recorded from this release on.')}</div>}
          <div style={{ maxHeight: 420, overflowY: 'auto' }}>
            {sessions.map((s) => (
              <button key={s.id} type="button" onClick={() => openSession(s.id)}
                style={{ display: 'flex', width: '100%', gap: 10, alignItems: 'center', textAlign: 'left', background: 'transparent', border: 'none', borderBottom: '1px solid var(--line)', padding: '9px 0', cursor: 'pointer', color: 'var(--ce2e8f0)', fontSize: 13 }}>
                <span style={{ width: 110, color: 'var(--c94a3b8)', fontSize: 12, whiteSpace: 'nowrap' }}>{fmtWhen(s.startedAt, vi)}</span>
                <span style={{ width: 80, fontWeight: 700 }}>{CH_LABEL[s.channel] ?? s.channel}</span>
                <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.customerName || s.phone || '—'}{s.lang ? ` · ${s.lang.toUpperCase()}` : ''}</span>
                <span style={{ fontWeight: 700, color: s.bookedIds.length ? 'var(--ink-good)' : 'var(--ink-warn)', whiteSpace: 'nowrap' }}>{s.bookedIds.length ? L(vi, `Đặt ${s.bookedIds.length}`, `Booked ${s.bookedIds.length}`) : L(vi, 'Chưa đặt', 'Not booked')}</span>
                <span style={{ width: 150, fontSize: 12, color: 'var(--ccbd5e1)', textAlign: 'right' }}>{reasonLabel(s.endReason)}</span>
              </button>
            ))}
          </div>
        </Card>
      </div>
      {open && (
        <div style={{ ...ui.card, marginTop: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ fontWeight: 800, color: 'var(--ce2e8f0)' }}>{CH_LABEL[open.channel] ?? open.channel} · {fmtWhen(open.startedAt, vi)}</span>
            <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{open.customerName || open.phone || ''} · {open.turns} {L(vi, 'lượt', 'turns')} · {L(vi, 'chậm nhất', 'slowest')} {(open.maxTurnMs / 1000).toFixed(1)} s · {open.toolCalls} {L(vi, 'công cụ', 'tools')}</span>
            <span style={{ marginLeft: 'auto', fontSize: 12, fontWeight: 700, color: 'var(--ink-warn)', border: '1px solid var(--line)', borderRadius: 999, padding: '3px 8px' }}>{reasonLabel(open.endReason)}</span>
            <button type="button" onClick={() => setOpen(null)} aria-label="Close" style={{ background: 'none', border: 'none', color: 'var(--c94a3b8)', fontSize: 22, cursor: 'pointer' }}>×</button>
          </div>
          {open.failures.length > 0 && <div style={{ fontSize: 12, color: 'var(--ink-bad)', marginTop: 6 }}>{open.failures.map((f) => f.what).join(' · ')}</div>}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 10, padding: 12, border: '1px solid var(--line)', borderRadius: 12, background: 'var(--raised)', fontSize: 13, maxHeight: 360, overflowY: 'auto' }}>
            {open.turns.length === 0 && <span style={{ color: 'var(--c94a3b8)' }}>{L(vi, 'Không có nội dung.', 'No transcript.')}</span>}
            {open.turns.map((t, i) => (
              <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                <span style={{ flex: 1, minWidth: 0 }}><b style={{ color: t.role === 'user' ? 'var(--ce2e8f0)' : 'var(--ink-link)' }}>{t.role === 'user' ? L(vi, 'Khách', 'Customer') : 'AI'}</b> <span style={{ color: 'var(--ccbd5e1)' }}>{t.content}</span></span>
                {t.role === 'assistant' && mayTeach && t.content.trim() && (
                  <button type="button" onClick={() => {
                    const prior = open.turns.slice(0, i);
                    let qi = prior.length - 1;
                    while (qi >= 0 && prior[qi].role !== 'user') qi -= 1;
                    const ch = (['voice', 'messenger', 'instagram', 'zalo', 'web'].includes(open.channel) ? open.channel : 'messenger') as InsChannel;
                    setTeach({ question: qi >= 0 ? prior[qi].content : '', reply: t.content, channel: ch, source: { kind: 'session', id: open.id }, context: prior.slice(0, Math.max(0, qi)).filter((x) => x.role === 'user' || x.role === 'assistant').map((x) => ({ role: x.role as 'user' | 'assistant', content: x.content })) });
                  }} style={{ flexShrink: 0, minHeight: 30, padding: '0 10px', borderRadius: 8, border: '1px solid var(--c475569)', background: 'transparent', color: 'var(--ccbd5e1)', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>✎ {L(vi, 'Sửa', 'Fix')}</button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
      {teach && (
        <TeachAiPanel token={token} vi={vi} question={teach.question} reply={teach.reply} channel={teach.channel} source={teach.source} context={teach.context}
          callback={teach.channel === 'voice' && open?.phone ? { phone: open.phone, name: open.customerName } : null}
          onClose={() => setTeach(null)} />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- import knowledge (website, page, pasted text)

interface Proposed { label: string; value: string; pick: boolean }

/** Read the salon's website / Facebook Page / pasted text into proposed facts the owner ticks before they land in the brain. */
function KnowledgeImport({ token, vi, pageConnected, patch }: { token: string | null; vi: boolean; pageConnected: boolean; patch: (fn: (b: Brain) => Brain) => void }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [rows, setRows] = useState<Proposed[] | null>(null);
  const [extra, setExtra] = useState<{ greeting?: string | null; closing?: string | null; instruction?: string | null } | null>(null);
  const run = async (source: 'website' | 'page' | 'paste') => {
    if (!token || busy) return;
    setBusy(source); setErr(null); setRows(null); setExtra(null);
    try {
      const r = await apiFetch<{ facts: { label: string; value: string }[]; greeting?: string | null; closing?: string | null; instruction?: string | null }>('/messenger/import-facts', {
        method: 'POST', token, body: { source, url: source === 'website' ? url.trim() : undefined, text: source === 'paste' ? text.trim() : undefined },
      });
      setRows(r.facts.map((x) => ({ label: x.label, value: x.value, pick: true })));
      if (r.greeting || r.closing || r.instruction) setExtra({ greeting: r.greeting, closing: r.closing, instruction: r.instruction });
    } catch (e) { setErr(e instanceof Error ? e.message : 'Error'); }
    finally { setBusy(null); }
  };
  const add = () => {
    if (!rows) return;
    const chosen = rows.filter((r) => r.pick);
    patch((b) => {
      const facts = [...b.knowledge.facts];
      for (const x of chosen) {
        const i = facts.findIndex((y) => y.label.trim().toLowerCase() === x.label.trim().toLowerCase());
        if (i >= 0) facts[i] = { ...facts[i], value: x.value, on: true };
        else facts.push({ label: x.label, value: x.value, on: true });
      }
      return { ...b, knowledge: { ...b.knowledge, facts: facts.slice(0, 80) } };
    });
    setRows(null);
  };
  const use = (k: 'greeting' | 'closing' | 'instruction', v: string) => {
    patch((b) => k === 'greeting' ? { ...b, channels: { ...b.channels, chat: { ...b.channels.chat, greeting: v } } }
      : k === 'closing' ? { ...b, persona: { ...b.persona, signoff: v } }
        : { ...b, knowledge: { ...b.knowledge, rules: [b.knowledge.rules.trim(), v].filter(Boolean).join('\n').slice(0, 4000) } });
    setExtra((x) => (x ? { ...x, [k]: null } : x));
  };
  if (!open) {
    return <button type="button" onClick={() => setOpen(true)} style={{ ...ghost, width: '100%', marginTop: 8 }}>{L(vi, 'Nạp từ website, Fanpage hoặc dán văn bản', 'Import from a website, the Page, or pasted text')}</button>;
  }
  return (
    <div style={{ marginTop: 10, padding: 12, border: '1px solid var(--line)', borderRadius: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.5 }}>{L(vi, 'AI đọc rồi đề xuất từng dòng — bạn tick dòng đúng, bấm Thêm, rồi Lưu.', 'The AI reads it and proposes rows — tick the right ones, Add, then Save.')}</div>
      <div style={{ fontSize: 12, color: 'var(--ink-warn)', lineHeight: 1.5 }}>{L(vi, '💡 Bảng giá, menu dài hoặc hay thay đổi: dùng tab "🔗 Học từ link" ở trên — AI đọc TRỌN tài liệu và tự cập nhật mỗi ngày. Ô này chỉ tóm tắt vài dòng.', '💡 Long or changing price lists and menus: use the "🔗 Learn from links" tab above — the AI reads the WHOLE document and updates daily. This box only summarises a few rows.')}</div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" aria-label={L(vi, 'Địa chỉ website', 'Website address')} style={{ ...ui.input, flex: '1 1 200px' }} />
        <button type="button" disabled={!!busy || !url.trim()} onClick={() => void run('website')} style={{ ...ui.primaryBtn, opacity: busy || !url.trim() ? 0.6 : 1 }}>{busy === 'website' ? '…' : L(vi, 'Đọc website', 'Read website')}</button>
        {pageConnected && <button type="button" disabled={!!busy} onClick={() => void run('page')} style={{ ...ui.primaryBtn, background: '#1877f2', opacity: busy ? 0.6 : 1 }}>{busy === 'page' ? '…' : L(vi, 'Đọc Fanpage', 'Read the Page')}</button>}
      </div>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} placeholder={L(vi, 'Hoặc dán bảng giá, khuyến mãi, cách chào khách…', 'Or paste a price list, offers, how you greet…')} style={{ ...ui.input, resize: 'vertical' }} />
      <button type="button" disabled={!!busy || text.trim().length < 20} onClick={() => void run('paste')} style={{ ...ghost, alignSelf: 'flex-start', opacity: busy || text.trim().length < 20 ? 0.6 : 1 }}>{busy === 'paste' ? '…' : L(vi, 'Phân loại đoạn đã dán', 'Sort the pasted text')}</button>
      {err && <div style={{ color: 'var(--ink-bad)', fontSize: 13 }}>{err}</div>}
      {extra && (['greeting', 'closing', 'instruction'] as const).map((k) => extra[k] ? (
        <div key={k} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: 10, border: '1px solid var(--line)', borderRadius: 10 }}>
          <div style={{ flex: 1, minWidth: 0, fontSize: 13, color: 'var(--ccbd5e1)' }}><b style={{ color: 'var(--ce2e8f0)' }}>{k === 'greeting' ? L(vi, 'Lời chào tin nhắn', 'Chat greeting') : k === 'closing' ? L(vi, 'Câu kết', 'Sign-off') : L(vi, 'Quy tắc', 'Rule')}: </b>{extra[k]}</div>
          <button type="button" onClick={() => use(k, String(extra[k]))} style={ghost}>{L(vi, 'Dùng', 'Use')}</button>
        </div>
      ) : null)}
      {rows && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {rows.map((r, i) => (
            <label key={i} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 13, color: 'var(--ccbd5e1)', cursor: 'pointer' }}>
              <input type="checkbox" checked={r.pick} onChange={(e) => setRows((xs) => xs ? xs.map((x, j) => (j === i ? { ...x, pick: e.target.checked } : x)) : xs)} style={{ marginTop: 3 }} />
              <span><b style={{ color: 'var(--ce2e8f0)' }}>{r.label}:</b> {r.value}</span>
            </label>
          ))}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" disabled={!rows.some((r) => r.pick)} onClick={add} style={ui.primaryBtn}>{L(vi, `Thêm ${rows.filter((r) => r.pick).length} dòng`, `Add ${rows.filter((r) => r.pick).length} rows`)}</button>
            <button type="button" onClick={() => setRows(null)} style={ghost}>{L(vi, 'Bỏ qua', 'Discard')}</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- the old notes, moved in once

function OldNotes({ token, vi, info, onDone }: { token: string | null; vi: boolean; info: NonNullable<View['oldNotes']>; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [show, setShow] = useState(false);
  const go = async (path: 'merge' | 'undo') => {
    setBusy(true); setErr(null);
    try { await apiFetch(`/ai-brain/legacy/${path}`, { method: 'POST', token }); onDone(); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Error'); }
    finally { setBusy(false); }
  };
  if (info.notes.length === 0) {
    if (!info.mergedAt || !info.canUndo) return null;
    return (
      <div style={{ ...ui.banner, marginTop: 12, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <span style={{ flex: 1 }}>{L(vi, `Đã gom ghi chú cũ về đây lúc ${fmtWhen(info.mergedAt, vi)}. Từ giờ chỉ sửa ở trang này.`, `Old notes were moved here on ${fmtWhen(info.mergedAt, vi)}. From now on this is the only place.`)}</span>
        <button type="button" disabled={busy} onClick={() => void go('undo')} style={ghost}>{L(vi, 'Hoàn tác', 'Undo')}</button>
        {err && <span style={{ color: 'var(--ink-bad)' }}>{err}</span>}
      </div>
    );
  }
  return (
    <div style={{ ...ui.card, marginTop: 12, border: '2px solid #f59e0b', display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 280px' }}>
          <b style={{ color: 'var(--ce2e8f0)' }}>{L(vi, `${info.notes.length} ghi chú cũ AI đang KHÔNG đọc`, `${info.notes.length} old notes the AI is NOT reading`)}</b>
          <div style={{ fontSize: 13, color: 'var(--ccbd5e1)', marginTop: 2, lineHeight: 1.5 }}>{L(vi, 'Bạn đã gõ chúng ở trang Messenger / Hotline cũ. Gom về đây để AI làm theo — thêm vào cuối, không xoá gì, hoàn tác được.', 'They were typed on the old Messenger / Hotline screens. Move them here so the AI follows them — appended, nothing removed, with Undo.')}</div>
        </div>
        <button type="button" onClick={() => setShow((v) => !v)} style={ghost}>{show ? L(vi, 'Ẩn', 'Hide') : L(vi, 'Xem', 'Show')}</button>
        <button type="button" disabled={busy} onClick={() => void go('merge')} style={{ ...ui.primaryBtn, opacity: busy ? 0.6 : 1 }}>{L(vi, `Gom ${info.notes.length} ghi chú vào đây`, `Move ${info.notes.length} notes here`)}</button>
      </div>
      {show && info.notes.map((n, i) => (
        <div key={i} style={{ padding: 10, borderRadius: 10, border: '1px solid var(--line)', fontSize: 13 }}>
          <div style={{ color: 'var(--c94a3b8)', fontSize: 12 }}>{vi ? n.where.vi : n.where.en} → <b style={{ color: 'var(--ce2e8f0)' }}>{vi ? n.into.vi : n.into.en}</b></div>
          <div style={{ color: 'var(--ccbd5e1)', whiteSpace: 'pre-wrap', marginTop: 4 }}>{n.text}</div>
        </div>
      ))}
      {err && <div style={{ color: 'var(--ink-bad)', fontSize: 13 }}>{err}</div>}
    </div>
  );
}

/**
 * rt270: "Chỉ gửi câu trả lời đã lưu" — the chat bot stops writing. It sends
 * one saved answer exactly as saved when the question clearly matches it, and
 * nothing otherwise; a person answers the rest. Saved with the brain.
 */
function AnswersOnlySwitch({ brain, patch, vi, canEdit }: { brain: Brain; patch: (fn: (b: Brain) => Brain) => void; vi: boolean; canEdit: boolean }) {
  const on = brain.channels.chat.answersOnly === true;
  const flip = () => patch((b) => ({ ...b, channels: { ...b.channels, chat: { ...b.channels.chat, answersOnly: !on } } }));
  return (
    <div style={{ border: `1px solid ${on ? 'var(--c4ade80)' : 'var(--c475569)'}`, borderRadius: 12, padding: 14, marginBottom: 14, display: 'flex', gap: 12, alignItems: 'flex-start', flexWrap: 'wrap' }}>
      <div style={{ flex: '1 1 260px', minWidth: 0 }}>
        <div style={{ fontWeight: 700, fontSize: 15 }}>{L(vi, 'Chỉ gửi câu trả lời đã lưu (AI không tự viết)', 'Saved answers only (the AI writes nothing)')}</div>
        <div style={{ fontSize: 13, lineHeight: 1.55, marginTop: 4, opacity: 0.85 }}>
          {L(vi,
            'Bật lên: bot Messenger / Instagram / Zalo / web chỉ gửi ĐÚNG MỘT câu trả lời đã lưu, nguyên văn từng chữ, khi câu khách hỏi khớp rõ với câu đó (phải có từ riêng của câu đó, vd. "SMP", "plasma", "eyeliner" — chữ chung như "giá", "bao nhiêu" không đủ). Không khớp, hoặc khớp ngang nhau 2 câu → bot im, tin nhắn chờ nhân viên trả lời và câu hỏi được đưa vào mục "Chưa có câu trả lời". Không ghép câu, không sửa chữ, không tự viết, không nhắn nhắc lại.',
            'On: the Messenger / Instagram / Zalo / web bot sends EXACTLY ONE saved answer, word for word, when the question clearly matches it (it must name what is specific to that answer, e.g. "SMP", "plasma", "eyeliner" — common words like "price" are not enough). No match, or two answers matching equally → the bot stays silent, the message waits for staff, and the question goes to "Unanswered questions". No merging, no rewording, no writing of its own, no follow-ups.')}
        </div>
        {on && <div style={{ fontSize: 12, marginTop: 6, color: 'var(--c4ade80)' }}>{L(vi, 'Đang bật — đặt lịch, gửi ảnh và mọi câu tự viết của AI trong chat đều tắt. Điện thoại AI Hotline không bị ảnh hưởng.', 'On — booking, photo sending and every AI-written chat reply are off. The AI Hotline is not affected.')}</div>}
      </div>
      <button type="button" role="switch" aria-checked={on} disabled={!canEdit} onClick={flip}
        style={{ ...ui.primaryBtn, minHeight: 44, padding: '10px 16px', opacity: canEdit ? 1 : 0.6, background: on ? undefined : 'var(--c475569)', color: on ? undefined : 'var(--cf1f5f9)' }}>
        {on ? L(vi, 'Đang bật', 'On') : L(vi, 'Đang tắt', 'Off')}
      </button>
    </div>
  );
}

/**
 * rt243: the switch for the AI sending pictures by itself, on top of the
 * "Ảnh gửi khách" library it picks from. Saved with the brain (Lưu ở trên).
 */
function AutoPhotoSwitch({ brain, patch, vi, canEdit }: { brain: Brain; patch: (fn: (b: Brain) => Brain) => void; vi: boolean; canEdit: boolean }) {
  const on = brain.channels.chat.sendPhotos !== false;
  const flip = () => patch((b) => ({ ...b, channels: { ...b.channels, chat: { ...b.channels.chat, sendPhotos: !on } } }));
  return (
    <div style={{ border: '1px solid var(--c475569)', borderRadius: 12, padding: 14, marginBottom: 14, display: 'flex', gap: 12, alignItems: 'flex-start', flexWrap: 'wrap' }}>
      <div style={{ flex: '1 1 260px', minWidth: 0 }}>
        <div style={{ fontWeight: 700, fontSize: 15 }}>{L(vi, 'AI tự gửi ảnh cho khách', 'AI sends pictures by itself')}</div>
        <div style={{ fontSize: 13, lineHeight: 1.55, marginTop: 4, opacity: 0.85 }}>
          {L(vi,
            'Khi khách hỏi xem mẫu, bảng giá hay địa chỉ tiệm trên Messenger / Instagram, AI tự chọn tối đa 3 ảnh hợp nhất trong thư viện bên dưới (theo nhãn: Mẫu, Bảng giá, Tiệm…) và gửi trước câu trả lời. Ảnh đã gửi cho khách đó sẽ không gửi lại.',
            'When a customer asks to see designs, the price list or where the salon is on Messenger / Instagram, the AI picks up to 3 best-matching pictures from the library below (by label: Designs, Price list, Salon…) and sends them before its reply. A picture already sent to that customer is not sent again.')}
        </div>
        {!on && <div style={{ fontSize: 12, marginTop: 6, color: 'var(--cfbbf24)' }}>{L(vi, 'Đang tắt: AI chỉ trả lời bằng chữ. Nhân viên vẫn gửi ảnh bằng nút ảnh cạnh ô trả lời trong Hộp thư.', 'Off: the AI answers in words only. Staff can still send pictures with the photo button by the reply box in the Inbox.')}</div>}
      </div>
      <button type="button" role="switch" aria-checked={on} disabled={!canEdit} onClick={flip}
        style={{ ...ui.primaryBtn, minHeight: 44, padding: '10px 16px', opacity: canEdit ? 1 : 0.6, background: on ? undefined : 'var(--c475569)', color: on ? undefined : 'var(--cf1f5f9)' }}>
        {on ? L(vi, 'Đang bật', 'On') : L(vi, 'Đang tắt', 'Off')}
      </button>
    </div>
  );
}
