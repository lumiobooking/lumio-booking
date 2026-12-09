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
  const x: AdsEconomics = { ...ECON_SALON, ...(p.economics ?? {}), returnPct };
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
  const verdict = pb.net.m12 >= 0 ? 'good' : pb.net.m24 >= 0 ? 'slow' : 'hard';
  const oneIn = pb.regularShare > 0 ? Math.max(2, Math.round(1 / pb.regularShare)) : 0;
  const fact = (big: string, small: string) => (
    <div style={{ padding: '12px 10px', background: '#f7f7f5', minWidth: 0 }}>
      <div style={{ fontSize: 24, fontWeight: 700, lineHeight: 1.15 }}>{big}</div>
      <div style={{ fontSize: 14, lineHeight: 1.45, marginTop: 4, color: '#30343a' }}>{small}</div>
    </div>
  );
  const paybackB = (<>
          <div style={{ marginTop: 24, padding: '16px 18px', border: `2px solid ${INK}` }}>
            <div style={{ fontSize: 20, fontWeight: 700 }}>{T('Khách mới có đáng tiền không?', 'Is a new customer worth it?')}</div>
            <label htmlFor="ads-ticket" style={{ display: 'block', fontSize: 16, marginTop: 10 }}>{T(restaurant ? 'Một bàn trả trung bình: ' : 'Một khách trả trung bình: ', 'Average bill: ')}<b>{money(ticket)}</b></label>
            <input id="ads-ticket" type="range" min={20} max={200} step={5} value={ticket} onChange={(ev) => setTicket(Number(ev.target.value))} style={{ width: '100%', height: 40, margin: '4px 0 0', accentColor: INK, cursor: 'pointer' }} />
            {p.ticketFrom === 'bookings' && <div style={{ fontSize: 13, color: SOFT }}>{T(`Số ${money(p.ticket)} lấy từ sổ hẹn của tiệm 4 tháng qua.`, `${money(p.ticket)} comes from the last 4 months of bookings.`)}</div>}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8, marginTop: 12 }}>
              {fact(money(pb.perCustomerCost), T('tiền quảng cáo cho 1 khách mới', 'of ads for one new customer'))}
              {oneIn > 0 && fact(T(`1 trong ${oneIn}`, `1 in ${oneIn}`), T('khách mới thành khách quen', 'new customers becomes a regular'))}
              {fact(money(pb.regularKeptYear), T(`1 khách quen để lại cho tiệm mỗi năm (~${Math.round(pb.regularVisitsYear)} lần, đã trừ tiền thợ và đồ)`, `a regular leaves the business a year (~${Math.round(pb.regularVisitsYear)} visits, after staff and supplies)`))}
            </div>

            <div style={{ fontSize: 18, lineHeight: 1.55, marginTop: 12, padding: '12px 14px', background: verdict === 'good' ? '#e3f1e6' : verdict === 'slow' ? '#fff6dd' : '#fdeee6' }}>
              {verdict === 'good' && <>{T('Mỗi ', 'Each ')}<b>$1</b>{T(' quảng cáo mang về khoảng ', ' of ads brings back about ')}<b>${pb.perDollar12.toFixed(2)}</b>{T(' cho tiệm trong năm đầu', ' within the first year')}{pb.breakEvenMonth ? T(`, huề vốn khoảng tháng thứ ${pb.breakEvenMonth}, sau đó là lời.`, `; even by about month ${pb.breakEvenMonth}, profit after that.`) : '.'}{pb.net.m24 > pb.net.m12 && T(` Sang năm thứ 2 khách quen vẫn ghé: tổng lời khoảng ${money(pb.net.m24)}.`, ` Regulars keep coming in year two: about ${money(pb.net.m24)} ahead in total.`)}</>}
              {verdict === 'slow' && T(`Năm đầu gần huề vốn. Khách quen ghé tiếp sang năm thứ 2 thì lời khoảng ${money(pb.net.m24)}${pb.breakEvenMonth ? ` (huề khoảng tháng thứ ${pb.breakEvenMonth})` : ''}. Giữ khách tốt hơn thì lời sớm hơn.`, `About even in year one; regulars returning in year two put it about ${money(pb.net.m24)} ahead. Better retention pays sooner.`)}
              {verdict === 'hard' && T('Với giá này và tỉ lệ khách quay lại này, quảng cáo khó có lời. Nên tăng giá trị lần làm đầu (thêm dịch vụ kèm) hoặc giữ khách tốt hơn trước khi tăng ngân sách — em sẽ cùng tính lại với số thật của tiệm.', 'At this price and return rate, ads struggle to pay. Raise the first visit\'s value or retention before spending more — we will redo this with the real numbers.')}
            </div>
            <div style={{ fontSize: 16, lineHeight: 1.55, marginTop: 10 }}>
              {T(`Tiền bỏ trước: ${money(pb.cost)} cho khoảng ${e.customers} khách mới. Tháng đầu chưa lời là bình thường, giống bỏ vốn nhập hàng: tiền về dần mỗi lần khách quay lại.`, `Paid up front: ${money(pb.cost)} for about ${e.customers} new customers. Month one not paying is normal — like buying stock: it comes back each time a customer returns.`)}
            </div>

            <div style={{ fontSize: 15, fontWeight: 700, marginTop: 16 }}>{T('Mỗi tiệm ra kết quả khác nhau — chọn trường hợp giống tiệm mình:', 'Every salon differs — pick the case closest to yours:')}</div>
            <div role="radiogroup" aria-label={T('Trường hợp', 'Case')} style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6, marginTop: 8 }}>
              {CASES.map((c) => {
                const on = scenario === c.key;
                return (
                  <button key={c.key} type="button" role="radio" aria-checked={on} onClick={() => setScenario(c.key)}
                    style={{ textAlign: 'left', minHeight: 64, padding: '8px 10px', border: `2px solid ${on ? INK : LINE}`, background: on ? INK : PAPER, color: on ? PAPER : INK, font: 'inherit', cursor: 'pointer' }}>
                    <div style={{ fontSize: 15, fontWeight: 700 }}>{vi ? c.vi : c.en}</div>
                    <div style={{ fontSize: 13, lineHeight: 1.4, marginTop: 2, opacity: on ? 0.85 : 0.75 }}>{vi ? c.whenVi : c.whenEn}</div>
                  </button>
                );
              })}
            </div>

            <div style={{ overflowX: 'auto', marginTop: 12 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 15, minWidth: 420 }}>
                <thead>
                  <tr style={{ borderBottom: `2px solid ${INK}` }}>
                    {[T('Trường hợp', 'Case'), T('Khách mới / tháng', 'New / month'), T('$/khách', '$/customer'), T('Huề vốn', 'Even by'), T('Sau 1 năm', 'After 1 year')].map((h) => (
                      <th key={h} scope="col" style={{ textAlign: 'left', padding: '6px 6px 6px 0', fontSize: 13, fontWeight: 600, color: SOFT }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {CASES.map((c) => {
                    const sc = estimateFor(c.key, budget, p.rates, p.economics?.returnPct);
                    const q = paybackOf(sc.e, ticket, { ...x, returnPct: sc.returnPct });
                    const on = scenario === c.key;
                    return (
                      <tr key={c.key} onClick={() => setScenario(c.key)} style={{ borderBottom: `1px solid ${LINE}`, background: on ? HI : 'transparent', cursor: 'pointer' }}>
                        <td style={{ padding: '8px 6px 8px 0', fontWeight: on ? 700 : 500 }}>{vi ? c.vi : c.en}</td>
                        <td style={{ padding: '8px 6px 8px 0' }}>~{sc.e.customers}</td>
                        <td style={{ padding: '8px 6px 8px 0' }}>{money(q.perCustomerCost)}</td>
                        <td style={{ padding: '8px 6px 8px 0' }}>{q.breakEvenMonth ? T(`tháng ${q.breakEvenMonth}`, `month ${q.breakEvenMonth}`) : T('chưa huề', 'not yet')}</td>
                        <td style={{ padding: '8px 6px 8px 0', fontWeight: 700, color: q.net.m12 >= 0 ? '#1f7a4d' : '#b4441b', whiteSpace: 'nowrap' }}>{signed(q.net.m12)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {(() => {
              const run = monthlyRun(scenario, budget, ticket, x, p.rates, 6, p.economics?.returnPct);
              const name = (CASES.find((c) => c.key === scenario) ?? CASES[1])[vi ? 'vi' : 'en'];
              const firstPlus = run.find((m) => m.net >= 0)?.month ?? null;
              const totalPlus = run.find((m) => m.total >= 0)?.month ?? null;
              return (
                <div style={{ marginTop: 18 }}>
                  <div style={{ fontSize: 15, fontWeight: 700 }}>{T(`Nếu chạy đều mỗi tháng · trường hợp ${name}`, `Running every month · ${name} case`)}</div>
                  <div style={{ overflowX: 'auto', marginTop: 8 }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 15, minWidth: 420 }}>
                      <thead>
                        <tr style={{ borderBottom: `2px solid ${INK}` }}>
                          {[T('Tháng', 'Month'), T('Khách mới', 'New'), T('Lượt khách cũ quay lại', 'Return visits'), T('Tháng đó', 'That month'), T('Cộng dồn', 'Running total')].map((h) => (
                            <th key={h} scope="col" style={{ textAlign: 'left', padding: '6px 6px 6px 0', fontSize: 13, fontWeight: 600, color: SOFT }}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {run.map((m) => (
                          <tr key={m.month} style={{ borderBottom: `1px solid ${LINE}` }}>
                            <td style={{ padding: '8px 6px 8px 0', fontWeight: 600 }}>{m.month}</td>
                            <td style={{ padding: '8px 6px 8px 0' }}>~{m.newCustomers}</td>
                            <td style={{ padding: '8px 6px 8px 0' }}>~{m.returnVisits}</td>
                            <td style={{ padding: '8px 6px 8px 0', fontWeight: 700, color: m.net >= 0 ? '#1f7a4d' : '#b4441b', whiteSpace: 'nowrap' }}>{signed(m.net)}</td>
                            <td style={{ padding: '8px 6px 8px 0', color: m.total >= 0 ? '#1f7a4d' : '#b4441b', whiteSpace: 'nowrap' }}>{signed(m.total)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div style={{ fontSize: 16, lineHeight: 1.55, marginTop: 8 }}>
                    {firstPlus === 1
                      ? T('Tháng đầu đã có lời, và mỗi tháng sau lời thêm vì khách cũ quay lại ngày càng đông.', 'Ahead from month one, and more each month as earlier customers keep coming back.')
                      : firstPlus
                        ? T(`Tháng 1 bỏ vốn, tháng 2 lỗ ít hơn, từ tháng ${firstPlus} mỗi tháng bắt đầu có lời${totalPlus ? `; cộng dồn hoà vốn vào tháng ${totalPlus}` : ''}. Lý do: mỗi tháng có thêm khách mới, còn khách các tháng trước vẫn quay lại.`, `Month 1 is the investment, month 2 loses less, from month ${firstPlus} each month is ahead${totalPlus ? `; the running total evens out in month ${totalPlus}` : ''}. Each month adds new customers while earlier ones keep coming back.`)
                        : T('Trường hợp này chạy tiếp vẫn lỗ mỗi tháng — nên sửa review, hình và cách đặt hẹn trước rồi mới chạy.', 'In this case every month still loses — fix reviews, photos and booking first, then run.')}
                  </div>
                  <div style={{ fontSize: 13, color: SOFT, marginTop: 4, lineHeight: 1.5 }}>{T(`Mỗi tháng chi ${money(run[0].spent)}. Tháng 1 máy còn học nên ít khách hơn; từ tháng 3 chiến dịch đã chỉnh tốt và review tăng nên thêm khoảng 10% khách.`, `${money(run[0].spent)} a month. Month 1 the platforms are learning; from month 3 the tuned campaign and new reviews add about 10%.`)}</div>
                </div>
              );
            })()}
            <div style={{ fontSize: 14, color: '#30343a', marginTop: 10, lineHeight: 1.55 }}>
              {T('Điều làm khác biệt: review và hình trên Google Maps, đặt hẹn online dễ, nhắc lịch để khách quay lại. Đây cũng là những việc em làm cùng tiệm.', 'What makes the difference: reviews and photos on Google Maps, easy online booking, reminders that bring customers back — the things we work on with you.')}
            </div>
            <div style={{ fontSize: 13, color: SOFT, marginTop: 8, lineHeight: 1.55 }}>
              {T('Khi khách tới đông: tiệm chỉ nhận được số khách vừa sức thợ — kín lịch thì em giảm ngân sách hoặc dời sang giờ vắng, không đốt tiền thêm. Tháng 11–12 nhiều tiệm cùng chạy nên giá mỗi lượt bấm có thể tăng 20–40%.', 'When it gets busy: the salon can only take what its technicians can do — once the book is full we lower the budget or shift it to quiet hours. In Nov–Dec many salons advertise, so clicks can cost 20–40% more.')}
            </div>

            <div style={{ marginTop: 12, borderTop: `1px solid ${LINE}` }}>
              <button type="button" onClick={() => setMore(more === 'math' ? null : 'math')} aria-expanded={more === 'math'}
                style={{ width: '100%', minHeight: 46, display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0', border: 0, background: 'transparent', color: INK, font: 'inherit', fontSize: 15, fontWeight: 600, cursor: 'pointer', textAlign: 'left' }}>
                <span>{T('Xem cách tính', 'How this is worked out')}</span><span aria-hidden="true" style={{ fontSize: 20, fontWeight: 400 }}>{more === 'math' ? '−' : '+'}</span>
              </button>
              {more === 'math' && (
                <div style={{ paddingBottom: 6 }}>
                  <div style={{ fontSize: 15, fontWeight: 700 }}>{T(`Một lượt ${money(ticket)}, tiệm giữ lại:`, `Of a ${money(ticket)} visit, the business keeps:`)}</div>
                  {row(T(restaurant ? `Lương nhân viên (${x.laborPct}%)` : `Trả thợ (${x.laborPct}%)`, `Staff (${x.laborPct}%)`), `−$${pb.labor.toFixed(2)}`)}
                  {row(T(restaurant ? `Nguyên liệu (${x.suppliesPct}%)` : `Sơn, gel, đồ dùng (${x.suppliesPct}%)`, `Supplies (${x.suppliesPct}%)`), `−$${pb.supplies.toFixed(2)}`)}
                  {row(T(restaurant ? `Phí thẻ, app giao (${x.cardPct}%)` : `Phí quẹt thẻ (${x.cardPct}%)`, `Card fees (${x.cardPct}%)`), `−$${pb.card.toFixed(2)}`)}
                  {row(T('Tiệm còn lại mỗi lượt', 'Left per visit'), `$${pb.keep.toFixed(2)}`, true)}
                  <div style={{ fontSize: 15, fontWeight: 700, marginTop: 14 }}>{T('Tiền về so với tiền bỏ ra (một đợt 30 ngày)', 'Back versus spent (one 30-day run)')}</div>
                  {row(T('Sau 1 tháng', 'After 1 month'), signed(pb.net.m1))}
                  {row(T('Sau 6 tháng', 'After 6 months'), signed(pb.net.m6))}
                  {row(T('Sau 1 năm', 'After 1 year'), signed(pb.net.m12))}
                  {row(T('Sau 2 năm', 'After 2 years'), signed(pb.net.m24))}
                  <div style={{ fontSize: 13, color: SOFT, marginTop: 8, lineHeight: 1.5 }}>{T('Chưa trừ tiền nhà, điện nước (tiệm vẫn trả dù có quảng cáo hay không). Chưa tính khách giới thiệu bạn bè, review mới và người thấy quảng cáo rồi tự ghé — phần này là lời thêm, em không hứa.', 'Rent and utilities left out (paid with or without ads). Not counted: referrals, new reviews, people who saw the ad and walked in — upside, not promised.')}</div>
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
