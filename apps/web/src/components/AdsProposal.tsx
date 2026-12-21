'use client';

/**
 * rt389 — THE ADS PROPOSAL ON THE CLIENT'S PLAN LINK: "ĐÃ TỐI ƯU · CHẠY ĐỀU MỖI NGÀY".
 * The left column lists what is already in place — the salon's own numbers
 * plus what the team ticked as done (tracking, keywords, area, offer…). The
 * right column advises running every day for the long term: a trial reads as
 * "stop after", and ads that stop and start relearn from zero.
 * (rt388 was the 14-day trial; replaced at the owner's request 09/12/2026.)
 *
 * Owners would not put money into a year-long payback built on industry
 * averages. So the page starts from the salon's own numbers — Google rating
 * and reviews, whether customers can book online, how many first-timers came
 * back — and says plainly whether the salon is ready for ads.
 *  · Ready → a small, capped trial: N days at $X a day, at most $X·N; the team
 *    stops on its own when a new customer costs more than $S; real numbers
 *    every Monday; on day N the owner decides.
 *  · Not ready → do not spend on ads yet; 2–4 weeks of groundwork first.
 * Nothing here promises a number of customers: the estimate is a range and
 * says so. The long-term month tables stay in lib/ads-estimate for the team.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { D, serif } from './office/doc-style';
import { adsMoney, adsMoneySpoken, estimateFor, type AdsCurrency, type AdsEconomics, type AdsRates } from '../lib/ads-estimate';
import { loadVoices, pickVoice } from '../lib/speak';

export interface AdsDecision { choice: 'approve' | 'callback'; budget: number; by: string; at: string; plan?: 'ongoing' | 'trial' | 'foundation' }
export interface ReadinessItem { key: string; status: 'ok' | 'fix' | 'unknown'; vi: string; noteVi: string; en: string; noteEn: string }
export interface AdsProposalView {
  title: string; greetName: string; salonName: string; staffName: string; staffPhone: string;
  budget: number; min: number; max: number;
  ticket: number; ticketFrom: 'team' | 'bookings' | 'default';
  keepPct: number; payer: 'lumio' | 'salon'; rates: AdsRates;
  market: { vi: string; en: string };
  kind?: 'salon' | 'restaurant';
  /** rt548: the unit of every money field ('VND' = 1.000đ); older servers send none (dollars) */
  currency?: AdsCurrency; cafe?: boolean;
  economics?: AdsEconomics;
  /** rt388: the salon's own readiness and the team's trial terms (older servers send none) */
  readiness?: { ready: boolean; items: ReadinessItem[]; from: 'auto' | 'team' };
  trial?: { days: number; daily: number; stop: number };
  /** rt389: what the team ticked as done for the ads */
  prep?: { key: string; vi: string; noteVi: string; en: string; noteEn: string }[];
  decision: AdsDecision | null;
}
export interface AdsApi {
  adsView(): Promise<{ proposal: AdsProposalView | null }>;
  adsDecide(choice: 'approve' | 'callback', plan: 'ongoing' | 'foundation', name: string): Promise<{ decision: AdsDecision }>;
  /** the letter read by the server's AI voice — nothing to install on the owner's device */
  adsVoiceUrl?(budget: number, lang: 'vi' | 'en'): string;
}

// rt492: the document's colours.
const INK = D.ink; const SOFT = D.mute; const LINE = D.line; const PAPER = '#ffffff';
const GOOD = D.go; const WARN = D.warn;

export function AdsProposal({ api, vi, withName, onLoaded, startOpen, wide = false }: {
  api: AdsApi; vi: boolean; withName: (run: (name: string) => void) => void;
  /** the plan link shows the Ads tab, the specialist and the teaser from this */
  onLoaded?: (p: AdsProposalView | null) => void; startOpen?: boolean;
  /** two columns on a laptop */ wide?: boolean;
}) {
  const T = (v: string, e: string) => (vi ? v : e);
  const [p, setP] = useState<AdsProposalView | null>(null);
  const [open, setOpen] = useState(true);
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
      if (r.proposal) setOpen(startOpen ?? !r.proposal.decision);
    } catch { setP(null); onLoaded?.(null); }
  }, [api, onLoaded, startOpen]);
  useEffect(() => { void load(); }, [load]);

  const trial = p?.trial ?? { days: 14, daily: 20, stop: 40 };
  // the first month's new customers as an honest range: the usual salon at the low end (still learning), a well-set-up one at the high end
  const est = useMemo(() => {
    if (!p) return null;
    const lo = estimateFor('avg', trial.daily, p.rates).e.customers;
    const hi = estimateFor('good', trial.daily, p.rates).e.customers;
    return { low: Math.max(1, Math.round(lo * 0.8)), high: Math.max(2, Math.round(hi)) };
  }, [p, trial.daily]);
  if (!p || !est) return null;

  const ready = p.readiness?.ready ?? true;
  const items = p.readiness?.items ?? [];
  const toFix = items.filter((i) => i.status === 'fix').length;
  const first = (p.greetName || '').trim().split(/\s+/)[0]?.toLowerCase() ?? '';
  const you = ['anh', 'chị', 'cô', 'chú', 'bác', 'em'].includes(first) ? first : 'anh/chị';
  const greet = p.greetName ? `${p.greetName.charAt(0).toUpperCase()}${p.greetName.slice(1)}` : T('Anh/chị', 'Hi');
  const cur = p.currency;
  const money = (n: number) => adsMoney(n, cur);
  // rt548: a quán (café, restaurant) has walk-ins and messages, not a booking book
  const food = p.kind === 'restaurant';
  const shop = food ? T('quán', 'place') : T('tiệm', 'salon');
  const perMonth = trial.daily * 30;
  const d = p.decision;

  const decide = (choice: 'approve' | 'callback') => withName(async (name) => {
    setBusy(true); setMsg(null);
    try {
      const r = await api.adsDecide(choice, ready ? 'ongoing' : 'foundation', name);
      setP({ ...p, decision: r.decision });
      setMsg({ ok: true, text: choice === 'callback'
        ? T(`Đã nhắn đội Lumio gọi lại cho ${name}.`, `The team will call ${name} back.`)
        : ready
          ? T(`Đã đồng ý chạy đều ${money(trial.daily)} mỗi ngày. Cảm ơn ${name}! Đội Lumio gọi xác nhận trước khi bật quảng cáo.`, `Agreed: ${money(trial.daily)} a day, every day. Thank you, ${name}! The team will call to confirm before the ads start.`)
          : T(`Đã đồng ý làm phần nền trước. Cảm ơn ${name}! Đội Lumio sẽ liên hệ để bắt đầu.`, `Groundwork agreed. Thank you, ${name}! The team will be in touch to start.`) });
    } catch (err) { setMsg({ ok: false, text: err instanceof Error ? err.message : 'Lỗi' }); }
    setBusy(false);
  });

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
        el.src = api.adsVoiceUrl(trial.daily, vi ? 'vi' : 'en');
        el.onended = () => setTalking(false);
        setTalking(true); setVoiceLoading(true);
        el.onplaying = () => setVoiceLoading(false);
        await el.play();
        return;
      } catch { setVoiceLoading(false); setTalking(false); }
    }
    try {
      const s = window.speechSynthesis;
      const voice = s ? pickVoice(await loadVoices(), vi ? 'vi-VN' : 'en-US') : null;
      if (!s || !voice) { setVoiceMsg(T('Chưa đọc được lúc này, thử lại sau ít phút giúp em.', 'Could not read it right now — please try again in a few minutes.')); return; }
      const t = ready
        ? T(`${greet} ơi. Em đã chuẩn bị xong. Em đề nghị chạy đều mỗi ngày ${adsMoneySpoken(trial.daily, cur)}, khoảng ${adsMoneySpoken(perMonth, cur)} một tháng. Chạy đều thì quảng cáo càng lúc càng nhắm trúng, khách mới càng rẻ.`, `Everything is ready. We suggest ${money(trial.daily)} a day, every day — about ${money(perMonth)} a month.`)
        : T(`${greet} ơi. Chưa nên tốn tiền quảng cáo. Hai đến bốn tuần đầu em làm phần nền, rồi chạy đều mỗi ngày.`, 'Not yet the time for ads. Two to four weeks of groundwork first, then every day.');
      const u = new SpeechSynthesisUtterance(t);
      u.voice = voice; u.lang = voice.lang; u.rate = 0.9;
      u.onend = () => setTalking(false); u.onerror = () => setTalking(false);
      s.cancel(); s.speak(u); setTalking(true);
    } catch { setTalking(false); }
  };

  const status = d?.choice === 'approve'
    ? (d.plan === 'foundation' ? T(`Đã đồng ý làm nền · ${d.by}`, `Groundwork agreed · ${d.by}`) : T(`Đã đồng ý ${money(d.budget)}/ngày · ${d.by}`, `Agreed ${money(d.budget)}/day · ${d.by}`))
    : d?.choice === 'callback' ? T(`Chờ Lumio gọi lại · ${d.by}`, `Waiting for a call back · ${d.by}`)
      : T(`Chờ ${you} xem`, 'Waiting for you');

  const rule = (n: number, body: React.ReactNode) => (
    <div style={{ display: 'grid', gridTemplateColumns: '30px minmax(0, 1fr)', gap: 10, padding: '12px 0', borderBottom: `1px solid ${LINE}`, fontSize: 18, lineHeight: 1.5 }}>
      <b>{n}</b><span>{body}</span>
    </div>
  );

  const prep = p.prep ?? [];
  const mark = (st: 'ok' | 'fix' | 'unknown') => (
    <span aria-hidden="true" style={{ width: 24, height: 24, borderRadius: '50%', display: 'grid', placeItems: 'center', fontSize: 14, fontWeight: 700, color: '#fff', background: st === 'ok' ? GOOD : st === 'fix' ? WARN : '#9a9a94' }}>{st === 'ok' ? '✓' : st === 'fix' ? '!' : '?'}</span>
  );
  const line = (k: string, st: 'ok' | 'fix' | 'unknown', title: string, note: string) => (
    <div key={k} style={{ display: 'grid', gridTemplateColumns: '28px minmax(0, 1fr)', gap: 10, padding: '11px 0', borderBottom: `1px solid ${LINE}` }}>
      {mark(st)}
      <span style={{ minWidth: 0 }}>
        <b style={{ fontSize: 18, lineHeight: 1.4 }}>{title}</b>
        <span style={{ display: 'block', fontSize: 15, color: SOFT, lineHeight: 1.45, marginTop: 2 }}>{note}</span>
      </span>
    </div>
  );
  const group = (label: string) => <div style={{ fontSize: 13, fontWeight: 700, letterSpacing: '.05em', color: SOFT, marginTop: 16 }}>{label}</div>;
  const done = items.filter((i) => i.status === 'ok').length + prep.length;

  const where = (
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 22, fontWeight: 600, fontFamily: serif }}>{T(`${greet} ơi,`, `${greet},`)}</div>
      {ready ? (
        <>
          <p style={{ fontSize: 18, lineHeight: 1.5, margin: '6px 0 0' }}>{T('Em đã ', 'We have ')}<b>{T('tối ưu và chuẩn bị xong', 'set everything up')}</b>{T(`. ${shop.charAt(0).toUpperCase()}${shop.slice(1)} mình sẵn sàng chạy quảng cáo ra khách.`, '. Ready for ads that bring customers in.')}</p>
          <div style={{ fontSize: 20, fontWeight: 600, fontFamily: serif, marginTop: 22 }}>{T(`Đã sẵn sàng · ${done} việc đã xong`, `Ready · ${done} things done`)}</div>
        </>
      ) : (
        <>
          <p style={{ fontSize: 18, lineHeight: 1.5, margin: '6px 0 0' }}>{T(`Trước khi bỏ tiền quảng cáo, em xem ${shop} mình `, 'Before spending on ads, we check whether you are ')}<b>{T('đã sẵn sàng đón khách mới chưa', 'ready for new customers')}</b>.</p>
          <div style={{ fontSize: 20, fontWeight: 600, fontFamily: serif, marginTop: 22 }}>{T(`${shop.charAt(0).toUpperCase()}${shop.slice(1)} mình đang ở đâu`, 'Where things stand')}</div>
        </>
      )}
      <div style={{ marginTop: 8, borderTop: `2px solid ${INK}` }}>
        {group(T('TIỆM · SỐ THẬT CỦA TIỆM', 'THE SALON · ITS OWN NUMBERS'))}
        {items.map((i) => line(i.key, i.status, vi ? i.vi : i.en, vi ? i.noteVi : i.noteEn))}
        {prep.length > 0 && group(T('QUẢNG CÁO · EM ĐÃ CÀI ĐẶT', 'THE ADS · SET UP BY US'))}
        {prep.map((i) => line(i.key, 'ok', vi ? i.vi : i.en, vi ? i.noteVi : i.noteEn))}
      </div>
      <div style={{ marginTop: 14, padding: '12px 14px', fontSize: 18, fontWeight: 600, fontFamily: serif, background: ready ? D.goBg : D.warnBg }}>
        {ready ? (toFix > 0 ? T(`✓ Sẵn sàng chạy quảng cáo · em làm song song ${toFix} việc ở trên`, `✓ Ready for ads · ${toFix} thing(s) above done alongside`) : T('✓ Sẵn sàng chạy quảng cáo ra khách', '✓ Ready to bring customers in')) : T(`Cần làm ${toFix || 'vài'} việc trước khi chạy quảng cáo`, `${toFix || 'A few'} thing(s) to fix before ads`)}
      </div>
      {p.readiness?.from === 'team' && <div style={{ fontSize: 13, color: SOFT, marginTop: 6 }}>{T('Đội Lumio đã xem và đánh giá.', 'Reviewed by the Lumio team.')}</div>}
    </div>
  );

  const offer = (
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 13, fontWeight: 700, letterSpacing: '.05em', color: SOFT }}>{T('ĐỀ NGHỊ CỦA EM', 'OUR SUGGESTION')}</div>
      {ready ? (
        <>
          <div style={{ fontSize: 32, fontWeight: 600, fontFamily: serif, lineHeight: 1.2, marginTop: 6 }}>{T('Chạy đều mỗi ngày', 'Run every day')}</div>
          <div style={{ fontSize: 22, fontWeight: 600, fontFamily: serif, marginTop: 4 }}>{money(trial.daily)} {T('mỗi ngày', 'a day')} · <span style={{ background: D.warnBg, padding: '0 6px', whiteSpace: 'nowrap' }}>{T('khoảng', 'about')} {money(perMonth)}{T('/tháng', '/month')}</span></div>
          <div style={{ fontSize: 15, color: SOFT, marginTop: 4 }}>{T('Chia đều Google và Facebook/Instagram.', 'Split evenly between Google and Facebook/Instagram.')}</div>

          <div style={{ fontSize: 18, fontWeight: 600, fontFamily: serif, marginTop: 20 }}>{T('Vì sao phải chạy đều', 'Why steady wins')}</div>
          <div style={{ marginTop: 8, borderTop: `2px solid ${INK}` }}>
            {[
              [T('Tuần 1–2', 'Weeks 1–2'), food ? T('Google và Facebook học xem ai hay ghé quán. Khách mới còn ít là bình thường.', 'Google and Facebook learn who comes by. Few new customers is normal.') : T('Google và Facebook học xem ai hay đặt hẹn. Khách mới còn ít là bình thường.', 'Google and Facebook learn who books. Few new customers is normal.')],
              [T('Từ tuần 3', 'From week 3'), T('Quảng cáo nhắm trúng hơn, mỗi khách mới rẻ hơn.', 'The ads find the right people; each new customer costs less.')],
              [T('Tháng 2–3', 'Months 2–3'), T(`Khách mới thành khách quen. ${shop.charAt(0).toUpperCase()}${shop.slice(1)} có khách đều mỗi tuần.`, 'New customers become regulars. Steady customers every week.')],
            ].map(([when, what]) => (
              <div key={when} style={{ display: 'grid', gridTemplateColumns: '96px minmax(0, 1fr)', gap: 10, padding: '11px 0', borderBottom: `1px solid ${LINE}`, fontSize: 16, lineHeight: 1.5 }}>
                <b style={{ fontSize: 16 }}>{when}</b><span>{what}</span>
              </div>
            ))}
          </div>
          <div style={{ fontSize: 16, lineHeight: 1.5, marginTop: 12, padding: '10px 12px', background: D.soft }}>{T('Chạy rồi tắt thì quảng cáo ', 'Stop and start, and the ads ')}<b>{T('phải học lại từ đầu', 'learn again from zero')}</b>{T(', tốn lại tiền của 2 tuần đầu.', ', paying for the first two weeks again.')}</div>

          <div style={{ fontSize: 18, fontWeight: 600, fontFamily: serif, marginTop: 20 }}>{T('Em làm mỗi tuần', 'What we do every week')}</div>
          <div style={{ marginTop: 8, borderTop: `2px solid ${INK}` }}>
            {rule(1, <>{T('Thứ Hai gửi ', 'Monday: ')}<b>{food ? T('số thật từ quảng cáo', 'the real numbers from the ads') : T('số thật từ sổ hẹn', 'the real numbers from your bookings')}</b>{food ? T(': bao nhiêu người gọi, hỏi đường, nhắn tin — tốn bao nhiêu mỗi khách.', ': calls, directions, messages — and what each cost.') : T(': bao nhiêu khách mới, tốn bao nhiêu mỗi khách.', ': new customers and what each cost.')}</>)}
            {rule(2, <>{T('Tắt mẫu kém, ', 'Switch off weak ads, ')}<b>{T('đổi hình mới', 'add fresh ones')}</b>{T(`. Khi một khách mới tốn quá ${money(trial.stop)}, em chỉnh lại cho rẻ.`, `. When a new customer costs over ${money(trial.stop)}, we fix it.`)}</>)}
            {rule(3, <>{T('Tháng đầu dự tính ', 'First month: about ')}<b>{T(`${est.low}–${est.high} khách mới`, `${est.low}–${est.high} new customers`)}</b>{T(', các tháng sau tăng dần. Số dự tính, không phải lời hứa.', ', rising after. An estimate, not a promise.')}</>)}
          </div>
        </>
      ) : (
        <>
          <div style={{ fontSize: 32, fontWeight: 600, fontFamily: serif, lineHeight: 1.2, marginTop: 6 }}>{T('Chưa nên tốn tiền quảng cáo', 'Not the time for ads yet')}</div>
          <div style={{ fontSize: 18, lineHeight: 1.5, marginTop: 6 }}>{T('Chạy bây giờ thì mỗi khách mới có thể tốn gần gấp đôi. 2–4 tuần đầu em làm phần nền:', 'Running now, each new customer could cost nearly twice as much. 2–4 weeks of groundwork first:')}</div>
          <div style={{ marginTop: 12, borderTop: `2px solid ${INK}` }}>
            {rule(1, <><b>{T('Thêm review:', 'More reviews:')}</b> {food ? T('mời khách review khi tính tiền (mã QR trên bàn).', 'ask for a review at the counter (a QR on the table).') : T('nhắn khách xin review sau mỗi lần làm.', 'ask each customer for a review after the visit.')}</>)}
            {rule(2, <><b>Google Maps:</b> {food ? T('hình món, menu rõ giá, giờ mở cửa.', 'dish photos, a priced menu, opening hours.') : T('hình mới, giá, giờ mở cửa.', 'new photos, prices, opening hours.')}</>)}
            {food
              ? rule(3, <><b>{T('Trả lời tin nhắn nhanh', 'Quick replies')}</b> {T('trên Facebook, Zalo: hỏi menu, giá, chỗ ngồi.', 'on Facebook and messages: menu, prices, seats.')}</>)
              : rule(3, <><b>{T('Nút đặt hẹn online', 'Online booking')}</b> {T('trên Google, Facebook, website.', 'on Google, Facebook and the website.')}</>)}
            {rule(4, <><b>{T('Giữ khách:', 'Bring them back:')}</b> {food ? T('thẻ tích điểm, ưu đãi lần 2.', 'a loyalty card and a 2nd-visit offer.') : T('nhắc lịch, ưu đãi lần 2.', 'reminders and a 2nd-visit offer.')}</>)}
          </div>
          <div style={{ fontSize: 16, lineHeight: 1.5, marginTop: 12, padding: '10px 12px', background: D.soft }}>{food ? T('Khi đạt khoảng 4.5 sao và Google Maps đầy đủ, em đề nghị ', 'Once around 4.5 stars with a complete Maps listing, we suggest ') : T('Khi đạt khoảng 4.5 sao và có nút đặt online, em đề nghị ', 'Once around 4.5 stars with online booking, we suggest ')}<b>{T('chạy quảng cáo đều mỗi ngày', 'running ads every day')}</b>.</div>
        </>
      )}

      {msg && <div role="status" style={{ marginTop: 16, padding: '12px 14px', fontSize: 16, background: msg.ok ? D.goBg : D.badBg }}>{msg.text}</div>}
      <div style={{ display: 'grid', gap: 10, marginTop: 18 }}>
        <button type="button" disabled={busy} onClick={() => decide('approve')} style={{ minHeight: 58, border: 0, background: INK, color: PAPER, font: 'inherit', fontSize: 18, fontWeight: 600, fontFamily: serif, cursor: 'pointer' }}>
          {d?.choice === 'approve' ? T('✓ Đã đồng ý', '✓ Agreed') : ready ? T(`Đồng ý chạy đều ${money(trial.daily)}/ngày`, `Agree · ${money(trial.daily)} a day`) : T('Đồng ý làm phần nền trước', 'Agree to the groundwork first')}
        </button>
        <button type="button" disabled={busy} onClick={() => decide('callback')} style={{ minHeight: 46, border: 0, background: 'transparent', color: INK, font: 'inherit', fontSize: 18, fontWeight: 600, textDecoration: 'underline', cursor: 'pointer' }}>{T('Gọi lại cho tôi', 'Call me back')}</button>
      </div>
      <div style={{ fontSize: 16, lineHeight: 1.55, marginTop: 14, color: INK }}><b>{T('Muốn đổi mức tiền hay tạm ngưng:', 'To change the amount or pause:')}</b> {T('nhắn em, em chỉnh trong ngày.', 'message us and we adjust the same day.')}</div>
      {(p.staffName || p.staffPhone) && (
        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, marginTop: 16, flexWrap: 'wrap' }}>
          <div><div style={{ fontSize: 20, fontStyle: 'italic', fontWeight: 600 }}>{p.staffName}</div><div style={{ fontSize: 13, color: SOFT, marginTop: 2 }}>Lumio Agency</div></div>
          {p.staffPhone && <div style={{ fontSize: 16, fontWeight: 600, userSelect: 'all' }}>{p.staffPhone}</div>}
        </div>
      )}
    </div>
  );

  return (
    <section aria-labelledby="ads-proposal" style={{ maxWidth: wide ? 1200 : 640, margin: '0 auto 18px', background: PAPER, color: INK, border: `1px solid ${LINE}`, borderRadius: 3, textWrap: 'pretty' } as React.CSSProperties}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
        style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '14px 18px', border: 0, borderBottom: open ? `1px solid ${INK}` : 0, background: 'transparent', color: INK, font: 'inherit', textAlign: 'left', cursor: 'pointer', minHeight: 56 }}>
        <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0, marginRight: 'auto' }}>
          <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.04em', color: SOFT }}>LUMIO AGENCY · {T('QUẢNG CÁO', 'ADS')}</span>
          <span id="ads-proposal" style={{ fontSize: 22, fontWeight: 600, fontFamily: serif, marginTop: 2 }}>{p.title}</span>
        </span>
        <span style={{ fontSize: 13, fontWeight: 700, padding: '5px 10px', borderRadius: 2, background: d?.choice === 'approve' ? D.goBg : D.warnBg, color: INK, whiteSpace: 'nowrap' }}>{status}</span>
        <span aria-hidden="true" style={{ fontSize: 20 }}>{open ? '−' : '+'}</span>
      </button>
      {open && (
        <div style={{ padding: wide ? '6px 28px 30px' : '6px 18px 24px' }}>
          <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: 10 }}>
            <button type="button" onClick={() => void speak()} style={{ display: 'flex', alignItems: 'center', gap: 6, minHeight: 40, padding: '0 12px', border: `1px solid ${INK}`, background: PAPER, color: INK, font: 'inherit', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5z" /><path d="M15.5 8.5a5 5 0 0 1 0 7" /></svg>
              {voiceLoading ? T('Đang tải…', 'Loading…') : talking ? T('Dừng', 'Stop') : T('Nghe đọc', 'Listen')}
            </button>
          </div>
          {voiceMsg && <div role="status" style={{ marginTop: 8, marginLeft: 'auto', maxWidth: 420, padding: '8px 12px', fontSize: 14, background: D.soft, color: SOFT, textAlign: 'right' }}>{voiceMsg}</div>}
          <div style={{ display: 'grid', gridTemplateColumns: wide ? 'minmax(0, 1fr) minmax(0, 1fr)' : 'minmax(0, 1fr)', gap: wide ? 44 : 26, marginTop: 6 }}>
            {where}
            {offer}
          </div>
        </div>
      )}
    </section>
  );
}
