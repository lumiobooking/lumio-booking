'use client';

/**
 * The ads proposal on the client's plan link (approved mockup "Bản 5"):
 * a budget the owner slides (Google and Facebook split evenly), the customers
 * and the payback it works out to, a weekly-report sample, and a yes or a
 * "call me back" that reaches the Lumio team. Estimates are ranges, never a
 * promise; the page says so.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { estimateFor, monthlyRun, paybackOf, type AdsEconomics, type AdsRates, type AdsScenario } from '../lib/ads-estimate';
import { loadVoices, pickVoice } from '../lib/speak';

export interface AdsDecision { choice: 'approve' | 'callback'; budget: number; by: string; at: string }
export interface AdsProposalView {
  title: string; greetName: string; salonName: string; staffName: string; staffPhone: string;
  budget: number; min: number; max: number;
  ticket: number; ticketFrom: 'team' | 'bookings' | 'default';
  keepPct: number; payer: 'lumio' | 'salon'; rates: AdsRates;
  market: { vi: string; en: string };
  /** rt379: what a visit really leaves the business (older servers send none) */
  kind?: 'salon' | 'restaurant';
  economics?: AdsEconomics;
  decision: AdsDecision | null;
}
const CASES: { key: AdsScenario; vi: string; en: string; whenVi: string; whenEn: string }[] = [
  { key: 'bad', vi: 'Chưa tốt', en: 'Weak', whenVi: 'review dưới 4.3 sao, ít hình, chỉ gọi mới đặt được', whenEn: 'under 4.3 stars, few photos, phone-only booking' },
  { key: 'avg', vi: 'Thường gặp', en: 'Usual', whenVi: 'khoảng 4.5 sao, có đặt hẹn online', whenEn: 'about 4.5 stars, online booking' },
  { key: 'good', vi: 'Tốt', en: 'Good', whenVi: '4.7 sao trở lên, hình đẹp, nhắc lịch', whenEn: '4.7+ stars, good photos, reminders' },
  { key: 'great', vi: 'Rất tốt', en: 'Great', whenVi: 'tiệm đông, nhiều review, mẫu theo trend', whenEn: 'busy, many reviews, trending sets' },
];
const ECON_SALON: AdsEconomics = { laborPct: 50, suppliesPct: 8, cardPct: 3, offer: 5, returnPct: 45, everyWeeks: 4, feeMonthly: 0 };
export interface AdsApi {
  adsView(): Promise<{ proposal: AdsProposalView | null }>;
  adsDecide(choice: 'approve' | 'callback', budget: number, name: string): Promise<{ decision: AdsDecision }>;
  /** rt381: the letter read by the server's AI voice — nothing to install on the owner's device */
  adsVoiceUrl?(budget: number, lang: 'vi' | 'en'): string;
}

const INK = '#1c1f24'; const SOFT = '#3d4148'; const LINE = '#e6e6e3'; const HI = '#fff1b8'; const PAPER = '#ffffff';
const FONT = "inherit";

export function AdsProposal({ api, vi, withName, onLoaded, startOpen, wide = false }: { api: AdsApi; vi: boolean; withName: (run: (name: string) => void) => void; /** rt378b: two columns on a laptop */ wide?: boolean; /** rt378: the plan link shows the Ads tab, the specialist and the teaser from this */ onLoaded?: (p: AdsProposalView | null) => void; startOpen?: boolean }) {
  const T = (v: string, e: string) => (vi ? v : e);
  const [p, setP] = useState<AdsProposalView | null>(null);
  const [budget, setBudget] = useState(30);
  const [ticket, setTicket] = useState(55);
  const [scenario, setScenario] = useState<AdsScenario>('avg');
  /** rt385: many family salons — the owner does the nails; then a visit's technician share stays in the family */
  const [ownerWorks, setOwnerWorks] = useState(false);
  const [open, setOpen] = useState(true);
  const [more, setMore] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [talking, setTalking] = useState(false);
  const [voiceMsg, setVoiceMsg] = useState<string | null>(null);
  const [voiceLoading, setVoiceLoading] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  useEffect(() => () => { try { audioRef.current?.pause(); } catch { /* fine */ } }, []);

  const load = useCallback(async () => {
    try {
      const r = await api.adsView();
      setP(r.proposal);
      onLoaded?.(r.proposal);
      if (r.proposal) {
        setBudget(r.proposal.decision?.choice === 'approve' ? r.proposal.decision.budget : r.proposal.budget);
        setTicket(r.proposal.ticket);
        setOpen(startOpen ?? !r.proposal.decision);
      }
    } catch { setP(null); onLoaded?.(null); }
  }, [api, onLoaded, startOpen]);
  useEffect(() => { void load(); }, [load]);

  // rt383: the case the owner is looking at (usual by default) drives every number on the page
  const picked = useMemo(() => (p ? estimateFor(scenario, budget, p.rates, p.economics?.returnPct) : null), [p, budget, scenario]);
  const e = picked?.e ?? null;
  const returnPct = picked?.returnPct ?? 45;
  if (!p || !e) return null;

  const greet = p.greetName || T('anh/chị', 'there');
  // How the letter calls the owner, everywhere — "chị Hạnh" → chị, nothing set → anh/chị.
  const first = (p.greetName || '').trim().split(/\s+/)[0]?.toLowerCase() ?? '';
  const you = ['anh', 'chị', 'cô', 'chú', 'bác', 'em'].includes(first) ? first : 'anh/chị';
  const You = you[0].toUpperCase() + you.slice(1);
  const restaurant = p.kind === 'restaurant';
  const x: AdsEconomics = { ...ECON_SALON, ...(p.economics ?? {}), returnPct, ...(ownerWorks ? { laborPct: 0 } : {}) };
  const pb = paybackOf(e, ticket, x);
  const signed = (n: number) => `${n < 0 ? '−' : '+'}${money(Math.abs(n))}`;
  const market = vi ? p.market.vi : p.market.en;
  const level = {
    thin: { t: T('Ít quá', 'Too little'), d: T('Google và Facebook không đủ kết quả để tự học, mỗi khách mới đắt hơn khoảng 20%.', 'too few results for Google and Facebook to learn — each customer costs about 20% more.'), bg: '#fde2e1' },
    floor: { t: T('Mức tối thiểu', 'The minimum'), d: T('thấy được hướng, nhưng số còn ít để chắc.', 'shows a direction, not enough to be sure.'), bg: '#f7f7f5' },
    suggested: { t: T('Em đề nghị', 'Suggested'), d: T('mức mỗi khách mới rẻ nhất: đủ kết quả để tự học mà chưa lặp lại cùng một nhóm người.', 'the cheapest cost per new customer: enough results to learn, not yet repeating the same people.'), bg: HI },
    big: { t: T('Nhiều hơn mức hiệu quả', 'Past the sweet spot'), d: T('trong bán kính 5 dặm, quá $40/ngày thì cùng một nhóm người thấy quảng cáo nhiều lần — mỗi đô thêm ra ít khách hơn. Chỉ nên dùng cho tiệm lớn, khu đông hoặc mở rộng bán kính.', 'beyond ~$40/day in a 5-mile radius the same people see the ad again — each extra dollar finds fewer new customers.'), bg: '#fdeee6' },
  }[e.level];
  const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;
  const d = p.decision;

  const decide = (choice: 'approve' | 'callback') => withName(async (name) => {
    setBusy(true); setMsg(null);
    try {
      const r = await api.adsDecide(choice, budget, name);
      setP({ ...p, decision: r.decision });
      setMsg({ ok: true, text: choice === 'approve'
        ? T(`Đã duyệt ${money(budget)}/ngày. Cảm ơn ${name}! Đội Lumio gọi xác nhận trước khi chạy.`, `Approved at ${money(budget)}/day. Thank you, ${name}! The team will call to confirm before it starts.`)
        : T(`Đã nhắn đội Lumio gọi lại cho ${name}.`, `The team will call ${name} back.`) });
    } catch (err) { setMsg({ ok: false, text: err instanceof Error ? err.message : 'Lỗi' }); }
    setBusy(false);
  });

  // rt381: the server reads the letter with the AI voice (Vietnamese on any device).
  // The browser's own voice is only the fallback, and only when it has the right language.
  const speak = async () => {
    const audio = audioRef.current;
    if (talking) {
      try { audio?.pause(); window.speechSynthesis?.cancel(); } catch { /* fine */ }
      setTalking(false); return;
    }
    setVoiceMsg(null);
    if (api.adsVoiceUrl) {
      try {
        const el = audio ?? new Audio();
        audioRef.current = el;
        el.src = api.adsVoiceUrl(budget, vi ? 'vi' : 'en');
        el.onended = () => setTalking(false);
        setTalking(true); setVoiceLoading(true);
        el.onplaying = () => setVoiceLoading(false);
        await el.play();
        return;
      } catch { setVoiceLoading(false); setTalking(false); /* fall back to the device's voice below */ }
    }
    try {
      const s = window.speechSynthesis;
      const voice = s ? pickVoice(await loadVoices(), vi ? 'vi-VN' : 'en-US') : null;
      if (!s || !voice) { setVoiceMsg(T('Chưa đọc được lúc này, anh/chị thử lại sau ít phút giúp em.', 'Could not read it right now — please try again in a few minutes.')); return; }
      const t = vi
        ? `${greet} ơi. Em tập trung một việc: đưa khách mới tới tiệm. Quảng cáo 30 ngày, mỗi ngày ${budget} đô, chia đều cho Google và Facebook. Dự tính khoảng ${e.low} đến ${e.high} khách mới. Thứ Hai nào em cũng nhắn số khách mới. Muốn đổi mức hay tạm ngưng, nhắn em, em chỉnh trong ngày.`
        : `Hi ${greet}. One goal: bring new customers to the salon. Ads for 30 days at ${budget} dollars a day, split evenly between Google and Facebook. Estimated ${e.low} to ${e.high} new customers. Every Monday you get the numbers. To change or pause, message us and we adjust the same day.`;
      const u = new SpeechSynthesisUtterance(t);
      u.voice = voice; u.lang = voice.lang; u.rate = 0.9;
      u.onend = () => setTalking(false); u.onerror = () => setTalking(false);
      s.cancel(); s.speak(u); setTalking(true);
    } catch { setTalking(false); }
  };

  const row = (label: string, value: string, strong = false) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: strong ? '13px 8px' : '13px 0', margin: strong ? '0 -8px' : 0, borderBottom: `1px solid ${LINE}`, fontSize: strong ? 20 : 18, background: strong ? HI : 'transparent' }}>
      <span>{strong ? <b>{label}</b> : label}</span><b style={{ flex: 'none' }}>{value}</b>
    </div>
  );
  const details = [
    { key: 'chua-ra', title: T('Chưa ra khách thì sao', 'What if no customers come'), lines: [
      T('2 tuần đầu Google và Facebook còn dò khách — ít là bình thường.', 'The first 2 weeks Google and Facebook are still learning — few is normal.'),
      T('Ít người bấm → em đổi hình, đổi video.', 'Few clicks → new photos and videos.'),
      T(`Bấm nhiều mà ít đặt → em cùng ${you} xem lại giá, ưu đãi.`, 'Many clicks, few bookings → we review prices and offers together.'),
      T('Sửa rồi vẫn không ra → em nói thẳng và đề nghị ngưng.', 'Still nothing after fixes → we say so and suggest pausing.')] },
    { key: 'dem', title: T('Khách mới được đếm thế nào', 'How new customers are counted'), lines: [
      T('Người lần đầu có tên trong sổ hẹn của tiệm, đặt qua nút trong quảng cáo, gọi số riêng của quảng cáo, hoặc nói "thấy quảng cáo".', 'A first-time name in the salon\'s book who booked through the ad, called the ad\'s number, or said they saw the ad.')] },
    { key: 'so', title: T('Số liệu em dựa vào', 'The numbers behind this'), lines: [
      T(`Google: khoảng $${p.rates.cpcGoogle.toFixed(2)} mỗi lượt bấm, ${Math.round(p.rates.bookGoogle * 100)}% người bấm đặt hẹn.`, `Google: about $${p.rates.cpcGoogle.toFixed(2)} a click, ${Math.round(p.rates.bookGoogle * 100)}% of clicks book.`),
      T(`Facebook: khoảng $${p.rates.cpcMeta.toFixed(2)} mỗi lượt bấm, ${Math.round(p.rates.bookMeta * 100)}% người bấm đặt hẹn.`, `Facebook: about $${p.rates.cpcMeta.toFixed(2)} a click, ${Math.round(p.rates.bookMeta * 100)}% of clicks book.`),
      T(`Khoảng ${Math.round(p.rates.show * 100)}% người đặt hẹn tới tiệm.`, `About ${Math.round(p.rates.show * 100)}% of bookings show up.`),
      T(`Chi phí mỗi lượt: ${restaurant ? 'lương nhân viên' : 'trả thợ'} ${x.laborPct}%, ${restaurant ? 'nguyên liệu' : 'sơn, gel, đồ dùng'} ${x.suppliesPct}%, phí thẻ ${x.cardPct}% — mức thường gặp ở các tiệm${restaurant ? ' ăn' : ' nail'} người Việt; đội Lumio chỉnh theo số thật của tiệm.`, `Per-visit costs: staff ${x.laborPct}%, supplies ${x.suppliesPct}%, card fees ${x.cardPct}% — typical figures; the team adjusts them to the business's own.`),
      T('Khách quay lại: 45% khách lần đầu quay lại lần 2, 70% trong số đó lần 3, 79% lần 4 (Boulevard, 11 triệu lượt hẹn). Khách nail quen ghé khoảng 4 tuần một lần.', 'Returns: 45% of first-time clients come a 2nd time, 70% of those a 3rd, 79% a 4th (Boulevard, 11M appointments). A nail regular comes about every 4 weeks.'),
      T('Ngân sách: dưới $15/ngày Google, Facebook không đủ kết quả để tự học; trên $40/ngày trong bán kính 5 dặm thì lặp lại cùng một nhóm người, mỗi đô thêm ra ít khách hơn.', 'Budget: under $15/day the platforms cannot learn; over $40/day in a 5-mile radius they repeat the same people.'),
      T('Nguồn: graphed.com (Google Ads cho tiệm nail), WordStream/LocaliQ 2026, Boulevard, Zenoti. Sau tháng đầu em thay bằng số thật của chính tiệm.', 'Sources: graphed.com (Google Ads for nail salons), WordStream/LocaliQ 2026, Boulevard, Zenoti. After month one we use the business\'s own numbers.')] },
  ];

  const status = d?.choice === 'approve'
    ? T(`Đã duyệt ${money(d.budget)}/ngày · ${d.by}`, `Approved ${money(d.budget)}/day · ${d.by}`)
    : d?.choice === 'callback' ? T(`Chờ Lumio gọi lại · ${d.by}`, `Waiting for a call back · ${d.by}`)
      : T(`Chờ ${you} duyệt`, 'Waiting for you');

  const introB = (<>
          <div style={{ fontSize: 20, fontWeight: 600, marginTop: 8 }}>{T(`${greet[0].toUpperCase()}${greet.slice(1)} ơi,`, `Hi ${greet},`)}</div>
          <p style={{ fontSize: 20, lineHeight: 1.5, margin: '8px 0 0' }}>{T('Tháng này em tập trung một việc: ', 'This month we focus on one thing: ')}<b>{T('đưa khách mới tới tiệm.', 'bringing new customers to the salon.')}</b></p>
          <p style={{ fontSize: 18, lineHeight: 1.55, margin: '10px 0 0' }}>{T(`Dưới đây là kế hoạch, ${you} xem 1 phút rồi duyệt giúp em.`, 'Here is the plan — one minute to read, then approve.')}</p>

          <div style={{ fontSize: 20, fontWeight: 700, marginTop: 26 }}>{T('Khách quanh tiệm đang chọn tiệm như vầy', 'How nearby customers choose a salon')}</div>
          <div style={{ marginTop: 10, borderTop: `2px solid ${INK}` }}>
            {[
              [T('Tìm trên Google Maps', 'They search Google Maps'), T(', xem hình và review mới trước khi tới.', ', check photos and recent reviews first.')],
              [T('Tính tiền kỹ hơn', 'They count every dollar'), T(': đi thưa hơn, chọn tiệm thấy đáng tiền.', ': fewer visits, a salon that feels worth it.')],
              [T('Đặt hẹn cả ban đêm', 'They book at night'), T('. Không gọi được, không đặt được là qua tiệm khác.', '. If they can\'t call or book, they go elsewhere.')],
            ].map(([b, rest], i) => (
              <div key={i} style={{ display: 'flex', gap: 14, padding: '14px 0', borderBottom: `1px solid ${LINE}` }}><b style={{ flex: 'none', width: 26, fontSize: 18 }}>{i + 1}</b><span style={{ fontSize: 18, lineHeight: 1.5 }}><b>{b}</b>{rest}</span></div>
            ))}
          </div>
          <p style={{ fontSize: 16, lineHeight: 1.55, margin: '12px 0 0' }}>{T('Nên em làm đúng ba chỗ đó: tiệm hiện trên Google Maps với hình đẹp, giá rõ ràng, bấm là đặt hẹn được liền.', 'So we work on exactly those three: on Google Maps with good photos, clear prices, and one-tap booking.')}</p>
  </>);
  const planB = (<>
          <div style={{ marginTop: 28, paddingTop: 18, borderTop: `1px solid ${INK}` }}>
            <h2 style={{ margin: 0, fontSize: 30, lineHeight: 1.25, fontWeight: 700 }}>
              <span style={{ display: 'block', fontSize: 18, fontWeight: 600, color: SOFT }}>{T('Quảng cáo 30 ngày', 'Ads for 30 days')}</span>
              {money(budget)} {T('mỗi ngày', 'a day')} <span style={{ fontSize: 18, fontWeight: 600, color: SOFT, whiteSpace: 'nowrap' }}>· {T('tổng', 'total')} {money(budget * 30)}</span>
            </h2>
            <label htmlFor="ads-budget" style={{ display: 'block', fontSize: 16, fontWeight: 600, marginTop: 18 }}>{T(`${You} kéo để chọn số tiền mỗi ngày`, 'Slide to choose the daily budget')}</label>
            <input id="ads-budget" type="range" min={p.min} max={p.max} step={5} value={budget} onChange={(ev) => setBudget(Number(ev.target.value))} style={{ width: '100%', height: 44, margin: '6px 0 0', accentColor: INK, cursor: 'pointer' }} />
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, color: SOFT, marginTop: -4 }}><span>{money(p.min)}</span><span>{money(p.max)}</span></div>
            <div style={{ marginTop: 10, padding: '10px 12px', fontSize: 16, lineHeight: 1.45, background: level.bg }}><b>{level.t}</b> — {level.d}</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10, marginTop: 14 }}>
              {[['Google', T('Người đang tìm tiệm gần đây', 'People searching for a salon nearby')], ['Facebook · Insta', T('Người ở gần, xem video móng của tiệm', 'People nearby, watching the salon\'s videos')]].map(([n, w]) => (
                <div key={n} style={{ border: `2px solid ${INK}`, padding: '14px 12px' }}>
                  <div style={{ fontSize: 15, fontWeight: 700 }}>{n}</div>
                  <div style={{ fontSize: 26, fontWeight: 700, marginTop: 2 }}>{money(e.half)}<span style={{ fontSize: 14, fontWeight: 500 }}>/{T('ngày', 'day')}</span></div>
                  <div style={{ fontSize: 15, lineHeight: 1.45, marginTop: 6 }}>{w}</div>
                </div>
              ))}
            </div>
            {p.payer === 'salon' && <div style={{ fontSize: 15, color: SOFT, marginTop: 10 }}>{T(`Tài khoản quảng cáo đứng tên tiệm, ${you} xem được từng đồng.`, 'The ad account is in the salon\'s name — every dollar visible.')}</div>}
          </div>
  </>);
  const resultsB = (<>
          <div style={{ marginTop: 26 }}>
            <div style={{ fontSize: 20, fontWeight: 700 }}>{T('30 ngày, tiền này ra gì', '30 days: what this buys')}</div>
            <div style={{ marginTop: 10, borderTop: `2px solid ${INK}` }}>
              {row(T('Tiền quảng cáo', 'Ad spend'), money(e.spend))}
              {row(T('Người bấm xem tiệm, gọi, mở trang đặt hẹn', 'People who tap to view, call or open booking'), `~${e.clicks.toLocaleString('en-US')}`)}
              {row(T('Cứ khoảng bao nhiêu người bấm thì có 1 khách tới', 'Taps for each customer who comes'), T(`${e.perCustomer} người`, `${e.perCustomer}`))}
              {row(T('Khách mới tới tiệm', 'New customers'), T(`${e.low}–${e.high} khách`, `${e.low}–${e.high}`), true)}
            </div>
          </div>

          <div style={{ fontSize: 13, color: SOFT, marginTop: 8, lineHeight: 1.5 }}>{T(`Số dự tính theo giá quảng cáo ở ${market} cuối 2026 và tỉ lệ đặt hẹn của ngành. Số thật của tiệm em báo mỗi thứ Hai.`, `Estimates from late-2026 ad prices in ${market} and industry booking rates. The salon's real numbers come every Monday.`)}</div>
  </>);
  // rt386: ONE model on the page — running every month — told as three steps. Everything else waits under "Xem chi tiết".
  const run = monthlyRun(scenario, budget, ticket, x, p.rates, 12, p.economics?.returnPct);
  const m1 = run[0], m3 = run[2], m12 = run[11];
  const evenMonth = run.find((m) => m.total >= 0)?.month ?? null;
  const caseName = (c: AdsScenario) => { const k = CASES.find((v) => v.key === c) ?? CASES[1]; return vi ? k.vi : k.en; };
  const step = (when: string, title: string, big: string, small: React.ReactNode, net: number) => (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(96px, 30%) minmax(0, 1fr)', gap: 12, padding: '12px 14px', background: net >= 0 ? '#e8f4ec' : '#f7f7f5', borderLeft: `4px solid ${net >= 0 ? '#1f7a4d' : '#9a9a94'}` }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: SOFT, letterSpacing: '.03em' }}>{when}</div>
        <div style={{ fontSize: 15, fontWeight: 600, marginTop: 2, lineHeight: 1.35 }}>{title}</div>
      </div>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 22, fontWeight: 700, lineHeight: 1.2 }}>{big}</div>
        <div style={{ fontSize: 14, lineHeight: 1.5, marginTop: 4, color: '#30343a' }}>{small}</div>
      </div>
    </div>
  );
  const th: React.CSSProperties = { textAlign: 'left', padding: '6px 8px 6px 0', fontSize: 13, fontWeight: 600, color: SOFT };
  const td: React.CSSProperties = { padding: '8px 8px 8px 0', whiteSpace: 'nowrap' };
  const paybackB = (<>
          <div style={{ marginTop: 24, padding: '16px 18px', border: `2px solid ${INK}` }}>
            <div style={{ fontSize: 20, fontWeight: 700 }}>{T('Chạy đều mỗi tháng thì tiệm được gì', 'What running every month brings')}</div>

            <div style={{ fontSize: 15, fontWeight: 600, marginTop: 12 }}>{T('Tiệm mình giống trường hợp nào?', 'Which is closest to your salon?')}</div>
            <div role="radiogroup" aria-label={T('Trường hợp', 'Case')} style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6, marginTop: 6 }}>
              {CASES.map((c) => {
                const on = scenario === c.key;
                return (
                  <button key={c.key} type="button" role="radio" aria-checked={on} onClick={() => setScenario(c.key)}
                    style={{ textAlign: 'left', minHeight: 60, padding: '8px 10px', border: `2px solid ${on ? INK : LINE}`, background: on ? INK : PAPER, color: on ? PAPER : INK, font: 'inherit', cursor: 'pointer' }}>
                    <div style={{ fontSize: 15, fontWeight: 700 }}>{vi ? c.vi : c.en}</div>
                    <div style={{ fontSize: 13, lineHeight: 1.4, marginTop: 2, opacity: on ? 0.85 : 0.75 }}>{vi ? c.whenVi : c.whenEn}</div>
                  </button>
                );
              })}
            </div>
            <label htmlFor="ads-ticket" style={{ display: 'block', fontSize: 15, marginTop: 12 }}>{T(restaurant ? 'Một bàn trả trung bình: ' : 'Một khách trả trung bình: ', 'Average bill: ')}<b>{money(ticket)}</b></label>
            <input id="ads-ticket" type="range" min={20} max={200} step={5} value={ticket} onChange={(ev) => setTicket(Number(ev.target.value))} style={{ width: '100%', height: 36, margin: '2px 0 0', accentColor: INK, cursor: 'pointer' }} />
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 15, cursor: 'pointer', minHeight: 36 }}>
              <input type="checkbox" checked={ownerWorks} onChange={(ev) => setOwnerWorks(ev.target.checked)} style={{ width: 18, height: 18, accentColor: INK }} />
              {T('Chủ tiệm / người nhà tự làm', 'The owner / family does the work')}
            </label>

            <div style={{ display: 'grid', gap: 8, marginTop: 14 }}>
              {step(T('THÁNG 1', 'MONTH 1'), T('Bỏ vốn', 'The investment'), T(`~${m1.newCustomers} khách mới`, `~${m1.newCustomers} new customers`),
                <>{T(`Chi ${money(m1.spent)} quảng cáo. Tháng này chưa lời: `, `${money(m1.spent)} of ads. Not paying yet: `)}<b>{signed(m1.net)}</b></>, m1.net)}
              {step(T('THÁNG 3', 'MONTH 3'), T('Khách cũ bắt đầu quay lại', 'Earlier customers come back'), T(`~${m3.visits} lượt khách`, `~${m3.visits} visits`),
                <>{T('Tháng này: ', 'This month: ')}<b>{signed(m3.net)}</b>{m3.net < 0 && m3.net > -150 ? T(' (gần huề)', ' (about even)') : ''}</>, m3.net)}
              {step(T('THÁNG 12', 'MONTH 12'), T('Có khách đều', 'Steady'), T(`~${m12.visits} lượt/tháng`, `~${m12.visits} visits/month`),
                <>{T('Khách trả ', 'Customers pay ')}<b>{money(m12.revenue)}</b>{!ownerWorks && <>{T(', thợ có thêm ', ', technicians earn ')}<b>{money(m12.laborPaid)}</b></>}{T(', chủ giữ thêm ', ', the owner keeps ')}<b>{signed(m12.net)}</b>{T('/tháng', '/month')}</>, m12.net)}
            </div>

            <div style={{ fontSize: 18, lineHeight: 1.55, marginTop: 12 }}>
              {m12.net >= 0 && evenMonth
                ? T(`Hoà vốn vào tháng ${evenMonth}. Sau 1 năm, chủ tiệm giữ thêm khoảng ${money(m12.total)} — đã trừ tiền quảng cáo${ownerWorks ? '' : ', tiền thợ'}, đồ dùng, phí thẻ.`, `Even by month ${evenMonth}. After a year the owner is about ${money(m12.total)} ahead — after ads${ownerWorks ? '' : ', technicians'}, supplies and card fees.`)
                : m12.net >= 0
                  ? T(`Từ tháng ${run.find((m) => m.net >= 0)?.month ?? 12} tháng nào cũng lời; cộng dồn sang năm thứ 2 mới hoà vốn.`, `Ahead every month from month ${run.find((m) => m.net >= 0)?.month ?? 12}; the total evens out in year two.`)
                  : T('Trường hợp này chạy quảng cáo vẫn lỗ. Nên sửa review, hình ảnh và cách đặt hẹn trước, rồi mới chạy.', 'In this case ads still lose. Fix reviews, photos and booking first, then run.')}
            </div>

            <div style={{ marginTop: 12, borderTop: `1px solid ${LINE}` }}>
              <button type="button" onClick={() => setMore(more === 'math' ? null : 'math')} aria-expanded={more === 'math'}
                style={{ width: '100%', minHeight: 46, display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0', border: 0, background: 'transparent', color: INK, font: 'inherit', fontSize: 15, fontWeight: 600, cursor: 'pointer', textAlign: 'left' }}>
                <span>{T('Xem chi tiết từng tháng và cách tính', 'Month-by-month detail and the math')}</span><span aria-hidden="true" style={{ fontSize: 20, fontWeight: 400 }}>{more === 'math' ? '−' : '+'}</span>
              </button>
              {more === 'math' && (
                <div style={{ paddingBottom: 6 }}>
                  <div style={{ fontSize: 15, fontWeight: 700 }}>{T(`Từng tháng · ${caseName(scenario)}`, `Month by month · ${caseName(scenario)}`)}</div>
                  <div style={{ overflowX: 'auto', marginTop: 6 }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 15, minWidth: 480 }}>
                      <thead><tr style={{ borderBottom: `2px solid ${INK}` }}>
                        {[T('Tháng', 'Month'), T('Lượt khách', 'Visits'), T('Khách trả', 'Paid'), ...(ownerWorks ? [] : [T('Thợ có thêm', 'Technicians')]), T('Chủ giữ', 'Owner'), T('Cộng dồn', 'Total')].map((h) => <th key={h} scope="col" style={th}>{h}</th>)}
                      </tr></thead>
                      <tbody>
                        {run.filter((m) => [1, 2, 3, 6, 9, 12].includes(m.month)).map((m) => (
                          <tr key={m.month} style={{ borderBottom: `1px solid ${LINE}` }}>
                            <td style={{ ...td, fontWeight: 600 }}>{m.month}</td>
                            <td style={td}>~{m.visits}</td>
                            <td style={td}>{money(m.revenue)}</td>
                            {!ownerWorks && <td style={td}>{money(m.laborPaid)}</td>}
                            <td style={{ ...td, fontWeight: 700, color: m.net >= 0 ? '#1f7a4d' : '#b4441b' }}>{signed(m.net)}</td>
                            <td style={{ ...td, color: m.total >= 0 ? '#1f7a4d' : '#b4441b' }}>{signed(m.total)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div style={{ fontSize: 15, fontWeight: 700, marginTop: 16 }}>{T('So sánh 4 trường hợp (tháng 12)', 'The four cases (month 12)')}</div>
                  <div style={{ overflowX: 'auto', marginTop: 6 }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 15, minWidth: 420 }}>
                      <thead><tr style={{ borderBottom: `2px solid ${INK}` }}>
                        {[T('Trường hợp', 'Case'), T('Lượt khách/tháng', 'Visits/month'), T('Chủ giữ/tháng', 'Owner/month'), T('Cộng dồn 1 năm', '1-year total')].map((h) => <th key={h} scope="col" style={th}>{h}</th>)}
                      </tr></thead>
                      <tbody>
                        {CASES.map((c) => {
                          const y = monthlyRun(c.key, budget, ticket, x, p.rates, 12, p.economics?.returnPct)[11];
                          return (
                            <tr key={c.key} onClick={() => setScenario(c.key)} style={{ borderBottom: `1px solid ${LINE}`, background: scenario === c.key ? HI : 'transparent', cursor: 'pointer' }}>
                              <td style={{ ...td, fontWeight: scenario === c.key ? 700 : 500 }}>{vi ? c.vi : c.en}</td>
                              <td style={td}>~{y.visits}</td>
                              <td style={{ ...td, fontWeight: 700, color: y.net >= 0 ? '#1f7a4d' : '#b4441b' }}>{signed(y.net)}</td>
                              <td style={{ ...td, color: y.total >= 0 ? '#1f7a4d' : '#b4441b' }}>{signed(y.total)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <div style={{ fontSize: 15, fontWeight: 700, marginTop: 16 }}>{T(`Một lượt ${money(ticket)}, tiệm giữ lại:`, `Of a ${money(ticket)} visit, the business keeps:`)}</div>
                  {!ownerWorks && row(T(restaurant ? `Lương nhân viên (${x.laborPct}%)` : `Trả thợ (${x.laborPct}%)`, `Staff (${x.laborPct}%)`), `−$${pb.labor.toFixed(2)}`)}
                  {row(T(restaurant ? `Nguyên liệu (${x.suppliesPct}%)` : `Sơn, gel, đồ dùng (${x.suppliesPct}%)`, `Supplies (${x.suppliesPct}%)`), `−$${pb.supplies.toFixed(2)}`)}
                  {row(T(restaurant ? `Phí thẻ, app giao (${x.cardPct}%)` : `Phí quẹt thẻ (${x.cardPct}%)`, `Card fees (${x.cardPct}%)`), `−$${pb.card.toFixed(2)}`)}
                  {row(T('Tiệm còn lại mỗi lượt', 'Left per visit'), `$${pb.keep.toFixed(2)}`, true)}
                  <div style={{ fontSize: 13, color: SOFT, marginTop: 8, lineHeight: 1.55 }}>
                    {T(`Tháng 1 Google, Facebook còn học nên ít khách hơn; từ tháng 3 thêm khoảng 10%. Khách mới lần đầu giảm $${x.offer}. 45% khách mới quay lại lần 2 (trường hợp thường gặp), khách quen ghé khoảng 4 tuần một lần. Chưa trừ tiền nhà, điện nước; chưa tính khách giới thiệu và người thấy quảng cáo rồi tự ghé. Kín lịch thì em giảm ngân sách, tháng 11–12 giá mỗi lượt bấm có thể tăng 20–40%.`,
                      `Month 1 the platforms are learning; from month 3 about 10% more. $${x.offer} off a first visit. 45% of new customers come a 2nd time (usual case); regulars come about every 4 weeks. Rent and utilities not deducted; referrals and unreported walk-ins not counted. When the book is full we lower the budget; Nov–Dec clicks can cost 20–40% more.`)}
                  </div>
                </div>
              )}
            </div>
          </div>
  </>);
  const weeklyB = (<>
          <div style={{ marginTop: 26 }}>
            <div style={{ fontSize: 15, color: SOFT, marginBottom: 8 }}>{T(`Thứ Hai nào ${you} cũng nhận tin nhắn như vầy:`, 'Every Monday you get a message like this:')}</div>
            <div style={{ background: '#eef1f6', borderRadius: '18px 18px 18px 4px', padding: '14px 16px', fontSize: 18, lineHeight: 1.55, maxWidth: 330 }}>
              {T(`Chào ${greet}, tuần rồi:`, `Hi ${greet}, last week:`)}<br />· {T('Tốn', 'Spent')} <b>{money(budget * 7)}</b><br />· <b>{Math.round(e.clicks / 4.3)} {T('người', 'people')}</b> {T('bấm xem tiệm', 'tapped')}<br />· <b>{Math.max(1, Math.round(e.customers / 4.3))} {T('khách mới', 'new customers')}</b> {T('tới tiệm', 'came')}<br />— {p.staffName || 'Lumio'}
            </div>
            <div style={{ fontSize: 13, color: SOFT, marginTop: 6 }}>{T('Ví dụ. Số thật của tiệm gửi mỗi tuần.', 'Example. Real numbers every week.')}</div>
          </div>

          <div style={{ marginTop: 22, padding: '16px 18px', background: '#f7f7f5', fontSize: 18, lineHeight: 1.55 }}><b>{T(`${You} chỉ cần:`, 'All you do:')}</b> {T('khách mới tới thì hỏi ', 'ask each new customer ')}<b>{T('"Biết tiệm qua đâu?"', '"How did you find us?"')}</b></div>
          <div style={{ marginTop: 12, padding: '16px 18px', border: `2px solid ${INK}`, fontSize: 18, lineHeight: 1.55 }}><b>{T('Muốn đổi mức hay tạm ngưng:', 'To change or pause:')}</b> {T('nhắn em, em chỉnh trong ngày.', 'message us, we adjust the same day.')}</div>
  </>);
  const decideB = (<>
          {msg && <div role="status" style={{ marginTop: 18, padding: '12px 14px', fontSize: 16, background: msg.ok ? '#e3f1e6' : '#fde2e1' }}>{msg.text}</div>}
          <div style={{ marginTop: 22, display: 'grid', gap: 12 }}>
            <button type="button" disabled={busy} onClick={() => decide('approve')} style={{ minHeight: 58, border: 0, background: INK, color: PAPER, font: 'inherit', fontSize: 18, fontWeight: 700, cursor: 'pointer' }}>
              {d?.choice === 'approve' && d.budget === budget ? T(`Đã duyệt · ${money(budget)}/ngày`, `Approved · ${money(budget)}/day`) : d?.choice === 'approve' ? T(`Đổi sang ${money(budget)}/ngày`, `Change to ${money(budget)}/day`) : T(`${You} duyệt kế hoạch · ${money(budget)}/ngày`, `Approve the plan · ${money(budget)}/day`)}
            </button>
            <button type="button" disabled={busy} onClick={() => decide('callback')} style={{ minHeight: 50, border: 0, background: 'transparent', color: INK, font: 'inherit', fontSize: 18, fontWeight: 600, textDecoration: 'underline', cursor: 'pointer' }}>{T(`Gọi lại cho ${you}`, 'Call me back')}</button>
          </div>

          {(p.staffName || p.staffPhone) && (
            <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, marginTop: 18, flexWrap: 'wrap' }}>
              <div><div style={{ fontSize: 20, fontStyle: 'italic', fontWeight: 600 }}>{p.staffName}</div><div style={{ fontSize: 14, color: SOFT, marginTop: 4 }}>Lumio Agency</div></div>
              {p.staffPhone && <div style={{ fontSize: 16, fontWeight: 600, userSelect: 'all' }}>{p.staffPhone}</div>}
            </div>
          )}
  </>);
  const footB = (<>
          <p style={{ fontSize: 14, lineHeight: 1.6, color: SOFT, margin: '20px 0 0' }}>{T(`Mỗi tiệm ra khách mỗi khác. Em báo số thật mỗi tuần để ${you} và em cùng chỉnh cho ra khách nhiều hơn.`, 'Every salon is different. Real numbers every week, so we can tune it together.')}</p>

          <div style={{ marginTop: 18, borderTop: `1px solid ${INK}` }}>
            {details.map((x) => (
              <div key={x.key} style={{ borderBottom: `1px solid ${LINE}` }}>
                <button type="button" onClick={() => setMore(more === x.key ? null : x.key)} aria-expanded={more === x.key}
                  style={{ width: '100%', minHeight: 52, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '12px 0', border: 0, background: 'transparent', color: INK, font: 'inherit', fontSize: 16, fontWeight: 600, textAlign: 'left', cursor: 'pointer' }}>
                  <span>{x.title}</span><span aria-hidden="true" style={{ fontSize: 20, fontWeight: 400 }}>{more === x.key ? '−' : '+'}</span>
                </button>
                {more === x.key && <div style={{ padding: '0 0 14px' }}>{x.lines.map((l) => <div key={l} style={{ fontSize: 15, lineHeight: 1.55, padding: '4px 0' }}>{l}</div>)}</div>}
              </div>
            ))}
          </div>
  </>);

  return (
    <section aria-labelledby="ads-proposal" style={{ maxWidth: wide ? 1200 : 640, margin: '0 auto 18px', background: PAPER, color: INK, border: `1px solid ${LINE}`, borderRadius: wide ? 14 : 4, fontFamily: FONT, textWrap: 'pretty' } as React.CSSProperties}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
        style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '14px 18px', border: 0, borderBottom: open ? `1px solid ${INK}` : 0, background: 'transparent', color: INK, font: 'inherit', textAlign: 'left', cursor: 'pointer', minHeight: 56 }}>
        <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0, marginRight: 'auto' }}>
          <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.04em', color: SOFT }}>LUMIO AGENCY · {T('QUẢNG CÁO', 'ADS')}</span>
          <span id="ads-proposal" style={{ fontSize: 18, fontWeight: 700, marginTop: 2 }}>{p.title}</span>
        </span>
        <span style={{ fontSize: 13, fontWeight: 700, padding: '5px 10px', borderRadius: 999, background: d?.choice === 'approve' ? '#e3f1e6' : HI, color: INK, whiteSpace: 'nowrap' }}>{status}</span>
        <span aria-hidden="true" style={{ fontSize: 20 }}>{open ? '−' : '+'}</span>
      </button>

      {open && (
        <div style={{ padding: wide ? '6px 28px 34px' : '6px 20px 26px' }}>
          <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: 10 }}>
            <button type="button" onClick={() => void speak()} style={{ display: 'flex', alignItems: 'center', gap: 6, minHeight: 40, padding: '0 12px', border: `1px solid ${INK}`, background: PAPER, color: INK, font: 'inherit', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5z" /><path d="M15.5 8.5a5 5 0 0 1 0 7" /></svg>
              {voiceLoading ? T('Đang tải…', 'Loading…') : talking ? T('Dừng', 'Stop') : T('Nghe đọc', 'Listen')}
            </button>
          </div>
          {voiceMsg && <div role="status" style={{ marginTop: 10, marginLeft: 'auto', maxWidth: 420, padding: '8px 12px', fontSize: 14, lineHeight: 1.5, background: '#f7f7f5', color: SOFT, textAlign: 'right' }}>{voiceMsg}</div>}
          {wide ? (
            // rt378b: a laptop reads the reasons on the left and slides the budget on the right, side by side
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 460px)', gap: 48, alignItems: 'start', padding: '4px 12px 0' }}>
              <div style={{ minWidth: 0 }}>{introB}{paybackB}{weeklyB}{footB}</div>
              <div style={{ minWidth: 0, position: 'sticky', top: 16 }}>{planB}{resultsB}{decideB}</div>
            </div>
          ) : (
            <>{introB}{planB}{resultsB}{paybackB}{weeklyB}{decideB}{footB}</>
          )}
        </div>
      )}
    </section>
  );
}
