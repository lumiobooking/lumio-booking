/**
 * rt712 — the cards of the approved mockup ("Hai loại chương trình", 27/12/2026),
 * shared by the owner's link and the team's page so both show the same thing.
 * A poster is what the SHOP'S CLIENTS will read; the words beside it are for the owner.
 */
import type { CSSProperties, ReactNode } from 'react';

/** Therapists, not "thợ": spa, massage and head-wash shops (rt737). */
export const bodyTrade = (t?: string | null): boolean => t === 'SPA' || t === 'MASSAGE' || t === 'WASH';
export type PlayGroup = 'NAIL' | 'HAIR' | 'LASH' | 'SPA' | 'FOOD' | 'CAFE' | 'DENTAL' | 'SERVICE' | 'REALTY';
/** rt722: a line of the nail board. */
export interface BoardLine { /** nothing would be left for the shop: not shown to the owner */ thin?: string; part: 1 | 2 | 3 | 4 | 5; how: 'ready' | 'switch' | 'open' | 'event'; href: string | null; en: { title: string; sub: string; worst: string; rules: string }; span: { from: string; to: string } | null; /** rt732: a line of another trade the shop also does; who it is for; honoured by the staff */ trade?: string; who?: { vi: string; en: string }; house?: boolean }
export interface Peek { visit: number; percent: number; points: string; card: string; friend: string }
export type Two = { vi: string; en: string };
/** rt723: this shop's own plan, read from its own rows (api content/program-facts). */
export interface Road {
  facts: { label: Two; value: Two }[]; needs: ({ key: string; href: string } & Two)[];
  steps: { key: 'first' | 'second' | 'third' | 'later'; name: Two; note?: Two; lines: { key: string; why: Two | null; need: string | null }[] }[];
  hide: Record<string, string>; why: Record<string, Two>; blocked: Record<string, string>; thin: boolean;
}
export interface PlayFace {
  board?: BoardLine;
  key: string; type: 1 | 2; kind: 'rush' | 'main' | 'card' | 'extra' | 'item'; when?: string; pair?: [string, string];
  title: string; head: string; sub: string; big: string; cta: string; why: string; worst: string; rules: string;
}
/** rt753: a line the owner may change, and where that stands (api content/program-edit). */
export type FieldKey = 'quiet' | 'days' | 'two' | 'visit' | 'tenth' | 'back' | 'away' | 'card' | 'hood' | 'pre' | 'fix' | 'refill' | 'gain' | 'trio' | 'soon' | 'duo' | 'tries' | 'redo';
export interface LineField { key: FieldKey; unit: 'percent' | 'money' | 'days' | 'week' | 'people'; min: number; max: number; value: number | number[] }
export type LineSet = Partial<Record<FieldKey, number | number[]>>;
export interface LineWords { title: Two; sub: Two; worst: Two; rules: Two; head: string; big: string }
export interface LineEdit { kind: 'change' | 'stop' | 'start'; state: 'new' | 'offer' | 'done' | 'kept'; by: string; at: string; want: string; reply: string; ask: LineWords | null; offer: LineWords | null; /** which offer this is: a newer one is never agreed to by mistake */ seen?: string | null }
export interface EditPreview { words: LineWords; loss: boolean; most: string | null; shared: Two[]; same: boolean }
export type EditBody = { action: 'preview' | 'send' | 'cancel' | 'accept'; key: string; kind?: LineEdit['kind']; set?: LineSet; want?: string; seen?: string | null };
export interface OwnerPlay extends PlayFace { state: 'pick' | 'setup' | 'running' | 'ended'; day: number | null; edit?: LineEdit | null; fields?: LineField[]; /** agreed at a new level, not switched over yet */ due?: boolean; did?: Two | null }
export interface OwnerPlaysView {
  group: PlayGroup; tradeWord: string; shopKind: { vi: string; en: string }; /** rt732: the trades of a beauty shop, the main one first */ trades?: { key: string; name: { vi: string; en: string } }[]; advice: string; market: 'VN' | 'EN'; plays: OwnerPlay[]; auto: { type: 1 | 2; short: string; when: string; does: string; on: boolean }[];
  /** nail: one program in four parts */ board?: boolean;
  decision: { picks?: string[]; rush: string[]; first: string | null; keep: string | null; card: boolean; auto: boolean; by: string; at: string; note: string } | null;
  ask: { note: string; by: string; at: string } | null;
  changed: boolean; photo: string | null; estimate?: { pct: number | null; real?: boolean; /** rt733: no price on the menu yet: the sums use this usual one */ usual?: string } | null; road?: Road | null;
  /** rt725: the client's own account — the numbers in its picture, and its real address */
  peek?: Peek | null; accountUrl?: string | null;
}

const TRADE: Record<PlayGroup, string> = { NAIL: '#8f2a56', HAIR: '#0f5f5b', LASH: '#5b3a75', SPA: '#6b4423', FOOD: '#9a3412', CAFE: '#3f6212', DENTAL: '#1e4d8c', SERVICE: '#3f6212', REALTY: '#0f5f5b' };
export const KEEP = '#1c1917';
export const CARD_GREEN = '#1f4d3a';
/** The large figure on a poster. The poster's own dark ground is the same by day and by night, so this ink is fixed too. */
const BIG_INK = '#fbe59a';
/** "Cần khách ngay": the mockup's orange; a restaurant's own colour is already that, so there it is purple. */
export const rushColor = (g: PlayGroup) => (g === 'FOOD' ? '#5b3a75' : '#b4532a');
const GIVER = '#b4532a';
/** Type 1 in the trade's own colour, type 2 in black, the gift card in green — as in the mockup. */
export const playColor = (p: { type: 1 | 2; kind: string }, g: PlayGroup) => (p.kind === 'card' ? CARD_GREEN : p.kind === 'rush' ? rushColor(g) : p.type === 1 ? TRADE[g] : KEEP);

/** The picture-and-words card clients will see. `narrow` = beside its words on a phone. */
export function Poster({ p, g, photo, lang, narrow = false }: { p: PlayFace; g: PlayGroup; photo?: string | null; lang: 'en' | 'vi'; narrow?: boolean }) {
  const c = playColor(p, g);
  const shot = p.kind === 'main' && p.type === 1 ? photo : null;
  return (
    <div lang={lang} style={{ background: c, color: '#fff', borderRadius: 12, overflow: 'hidden', display: 'flex', flexDirection: 'column', minHeight: narrow ? 250 : 330, height: '100%' }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {shot && <img src={shot} alt="" onError={(e) => { e.currentTarget.style.display = 'none'; }} style={{ width: '100%', height: narrow ? 92 : 140, objectFit: 'cover', display: 'block' }} />}
      <div style={{ padding: narrow ? 12 : '16px 18px 18px', display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
        <div style={{ fontSize: narrow ? 18 : 26, lineHeight: 1.16, fontWeight: 700, overflowWrap: 'anywhere' }}>{p.head}</div>
        <div style={{ fontSize: narrow ? 13 : 15, lineHeight: 1.38 }}>{p.sub}</div>
        {p.big && <div style={{ fontSize: narrow ? (p.big.length > 6 ? 22 : 28) : p.big.length > 6 ? 40 : 56, lineHeight: 1.1, fontWeight: 700, margin: 'auto 0', color: BIG_INK }}>{p.big}</div>}
        <div style={{ marginTop: 'auto', background: '#fff', color: c, borderRadius: 9, padding: narrow ? '8px 6px' : 10, textAlign: 'center', fontWeight: 700, fontSize: narrow ? 13 : 15 }}>{p.cta}</div>
      </div>
    </div>
  );
}

/** The mockup's small card: what clients read on colour, what the owner needs to know under it. */
export function HeadCard({ p, g, lang, tag, cost, flat = false, brief = false, children }: { p: PlayFace; g: PlayGroup; lang: 'en' | 'vi'; tag: string; cost: string; /** inside a themed page: takes that page's own ground */ flat?: boolean; /** name only: the rest is read once it is chosen */ brief?: boolean; children?: ReactNode }) {
  const c = playColor(p, g);
  return (
    <div style={{ background: flat ? 'var(--c111827)' : '#fff', borderRadius: 14, overflow: 'hidden', display: 'flex', flexDirection: 'column', minWidth: 0, ...(flat ? { border: '1px solid var(--line)' } : {}) }}>
      <div lang={lang} style={{ background: c, color: '#fff', padding: '14px 18px', minHeight: brief ? 0 : 124, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}>
        <div style={{ fontSize: 20, lineHeight: 1.2, fontWeight: 700 }}>{p.head}</div>
        <div style={{ fontSize: 14, lineHeight: 1.35 }}>{p.sub}</div>
      </div>
      <div style={{ padding: '14px 18px 16px', display: 'flex', flexDirection: 'column', gap: 6, flex: 1, fontSize: 15, lineHeight: 1.45 }}>
        <span style={{ fontSize: 14, color: flat ? 'var(--c94a3b8)' : '#57534e' }}>{tag}</span>
        <b style={{ fontSize: 18, lineHeight: 1.3 }}>{p.title}</b>
        {!brief && <><span>{p.why}</span><span><b>{cost}: </b>{p.worst}</span></>}
        {children && <div style={{ marginTop: 'auto', paddingTop: 8, display: 'grid', gap: 8 }}>{children}</div>}
      </div>
    </div>
  );
}

/** One gift card sold, two people: the mockup's green and orange tiles. */
export function GiftPair({ pair, lang, phone }: { pair: [string, string]; lang: 'en' | 'vi'; phone: boolean }) {
  const say = lang === 'vi' ? [['Tặng bạn', 'Chúc bạn một ngày thật vui.'], ['Dành cho bạn', 'Cảm ơn bạn đã tặng. Dùng cho lần ghé tới.']] : [['For your friend', 'Enjoy a day just for you.'], ['For you', 'Thank you for giving. Use it on your next visit.']];
  return (
    <div lang={lang} style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: phone ? 10 : 14 }}>
      {say.map(([a, b], i) => (
        <div key={a} style={{ background: i ? GIVER : CARD_GREEN, color: '#fff', borderRadius: 14, padding: phone ? 14 : '16px 20px', minHeight: phone ? 140 : 150, display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
          <span style={{ fontSize: 15 }}>{a}</span>
          <b style={{ fontSize: Math.max(pair[0].length, pair[1].length) > 5 ? (phone ? 24 : 40) : phone ? 40 : 48, lineHeight: 1.1, margin: 'auto 0' }}>{pair[i]}</b>
          <span style={{ fontSize: phone ? 13 : 15, lineHeight: 1.35 }}>{b}</span>
        </div>
      ))}
    </div>
  );
}

/** Why · the worst it can cost · the rules. */
export function PlayFacts({ p, labels, size = 16, only }: { p: PlayFace; labels: [string, string, string]; size?: 15 | 16; only?: number[] }) {
  const rows = ([[labels[0], p.why], [labels[1], p.worst], [labels[2], p.rules]] as [string, ReactNode][]).filter((_, i) => !only || only.includes(i));
  return (
    <div style={{ display: 'grid', gap: 10, fontSize: size, lineHeight: 1.5 }}>
      {rows.map(([k, v]) => <div key={k}><b style={{ display: 'block' }}>{k}</b>{v}</div>)}
    </div>
  );
}

export function Tag({ children, bg }: { children: ReactNode; bg: string }) {
  return <span style={{ display: 'inline-block', background: bg, color: '#fff', border: '1px solid rgba(255,255,255,.3)', borderRadius: 7, padding: '3px 10px', fontSize: 13, fontWeight: 700 }}>{children}</span>;
}
/** Days before one run is counted: the same numbers as `daysOf` in the API. */
export const daysOf = (p: { kind: string }) => (p.kind === 'rush' ? 7 : 14);
