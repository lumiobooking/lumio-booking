'use client';

/**
 * rt470 — the agency playbook inside the growth report (api: growth/playbook.ts).
 *  · Funnel + Leaks: where clients are being lost, and what to check first.
 *  · Situations: each moment a client with a need could be lost, and what caught it.
 *  · TradeChannels: the channels that matter for this trade, and the gaps.
 *  · AdPlan: how a budget is split, where the salon is, the Meta formats.
 * Same look as the rest of the report: white cards, the report's palette.
 */
import { gMoney } from '../../lib/growth-money';
import type { CSSProperties } from 'react';
import { D, docBox, serif } from './doc-style';

const C = D;
const box: CSSProperties = docBox;
const th: CSSProperties = { fontSize: 13, fontWeight: 600, color: C.mute, padding: '8px 12px', borderBottom: `1px solid ${C.ink}`, textAlign: 'left', whiteSpace: 'nowrap' };
const td: CSSProperties = { padding: '9px 12px', borderBottom: `1px solid ${C.line}`, verticalAlign: 'top' };
// rt548: everything this file prices is ad spend (× 100 even in đồng)
const money = (c: number | null | undefined) => gMoney(c, 'ads');
const pill = (t: string, c: string, bg: string) => <span style={{ fontSize: 12, fontWeight: 600, color: c, background: bg, borderRadius: 2, padding: '2px 8px', whiteSpace: 'nowrap' }}>{t}</span>;

// ------------------------------------------------------------------ leaks

export type LeakView = {
  steps: { key: string; label: string; value: number | null; note: string }[];
  leaks: { key: string; symptom: string; sign: string; state: 'warn' | 'ok' | 'unknown'; check: string; lumio: string }[];
  worst: string | null;
};
export type SituationRow = { key: string; situation: string; solution: string; state: 'on' | 'off' | 'partial'; result: string };

const leakChip = (s: 'warn' | 'ok' | 'unknown') => (s === 'warn' ? pill('Đang mất khách', C.bad, C.badBg) : s === 'ok' ? pill('Ổn', C.go, C.goBg) : pill('Chưa đo được', C.faint, C.soft));

export function Leaks({ v, phone, brief }: { v: LeakView; phone: boolean; /** rt483: the client's copy — the path and the conclusion, not the analyst's table */ brief?: boolean }) {
  const worst = v.leaks.find((l) => l.key === v.worst);
  const open = v.leaks.filter((l) => l.state === 'warn').length;
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {/* the path, left to right */}
      <div style={{ display: 'grid', gridTemplateColumns: phone ? '1fr 1fr' : `repeat(${v.steps.length}, minmax(0,1fr))`, gap: 8 }}>
        {v.steps.map((s, i) => {
          const prev = i > 0 ? v.steps[i - 1].value : null;
          const rate = prev && s.value != null && prev > 0 ? Math.round((s.value / prev) * 100) : null;
          return (
            <div key={s.key} style={{ ...box, padding: '12px 14px', display: 'grid', gap: 2, alignContent: 'start', position: 'relative' }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: C.faint }}>Bước {i + 1}</span>
              <span style={{ fontSize: 13, color: C.mute }}>{s.label}</span>
              <span style={{ fontSize: 26, fontWeight: 600, fontFamily: serif, lineHeight: 1.15, fontVariantNumeric: 'tabular-nums', color: s.value == null ? C.faint : C.ink }}>{s.value == null ? '—' : s.value.toLocaleString('en-US')}</span>
              {rate !== null && <span style={{ fontSize: 12, fontWeight: 600, color: C.blue }}>{rate > 100 ? 'nhiều hơn bước trước (đếm từ nhiều nguồn)' : `${rate}% của bước trước`}</span>}
              <span style={{ fontSize: 12, color: C.faint }}>{s.note}</span>
            </div>
          );
        })}
      </div>

      {worst ? (
        <div style={{ ...box, padding: '12px 14px', borderColor: '#f3c2bd', background: C.badBg, display: 'grid', gap: 2 }}>
          <b style={{ color: C.bad }}>Chỗ cần sửa trước: {worst.symptom.toLowerCase()}</b>
          <span style={{ fontSize: 14 }}>{worst.sign}. Kiểm tra: {worst.check.toLowerCase()}.</span>
          <span style={{ fontSize: 14, color: C.mute }}>Lumio làm: {worst.lumio}.</span>
        </div>
      ) : (
        <div style={{ ...box, padding: '12px 14px', background: C.goBg, color: C.go, fontWeight: 600 }}>Chưa thấy bước nào đang mất khách rõ rệt trong tháng này.</div>
      )}

      {brief ? null : phone ? (
        <div style={{ display: 'grid', gap: 8 }}>
          {v.leaks.map((l) => (
            <div key={l.key} style={{ ...box, padding: '12px 14px', display: 'grid', gap: 4 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}><b style={{ fontSize: 15 }}>{l.symptom}</b>{leakChip(l.state)}</div>
              <span style={{ fontSize: 14 }}>{l.sign}</span>
              <span style={{ fontSize: 13, color: C.mute }}>Kiểm tra: {l.check}</span>
            </div>
          ))}
        </div>
      ) : (
        <div style={{ ...box, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
            <thead><tr><th style={th}>Hiện tượng</th><th style={th}>Số của tiệm tháng này</th><th style={th}>Tình trạng</th><th style={th}>Vấn đề cần kiểm tra</th></tr></thead>
            <tbody>{v.leaks.map((l) => (
              <tr key={l.key} style={{ background: l.key === v.worst ? '#fffafa' : undefined }}>
                <td style={{ ...td, fontWeight: 600 }}>{l.symptom}</td>
                <td style={{ ...td, color: l.state === 'unknown' ? C.faint : C.ink }}>{l.sign}</td>
                <td style={td}>{leakChip(l.state)}</td>
                <td style={{ ...td, color: C.mute }}>{l.check}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {!brief && (
      <p style={{ margin: 0, fontSize: 13, color: C.faint }}>
        {open ? `${open} chỗ đang mất khách. ` : ''}Đây là bảng nhân viên Ads và Account kiểm tra trước khi tăng ngân sách: sửa chỗ khách đang rơi trước, rồi mới đưa thêm người vào.
      </p>
      )}
    </div>
  );
}

export function Situations({ rows, phone }: { rows: SituationRow[]; phone: boolean }) {
  const chip = (s: 'on' | 'off' | 'partial') => (s === 'on' ? pill('Đang chạy', C.go, C.goBg) : s === 'partial' ? pill('Một phần', C.warn, C.warnBg) : pill('Chưa bật', C.faint, C.soft));
  return phone ? (
    <div style={{ display: 'grid', gap: 8 }}>
      {rows.map((r) => (
        <div key={r.key} style={{ ...box, padding: '12px 14px', display: 'grid', gap: 4 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}><b style={{ fontSize: 15 }}>{r.situation}</b>{chip(r.state)}</div>
          <span style={{ fontSize: 13, color: C.mute }}>→ {r.solution}</span>
          <span style={{ fontSize: 14, color: r.state === 'off' ? C.faint : C.ink }}>{r.result}</span>
        </div>
      ))}
    </div>
  ) : (
    <div style={{ ...box, overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
        <thead><tr><th style={th}>Tình huống</th><th style={th}>Giải pháp Lumio</th><th style={th}>Tình trạng</th><th style={th}>Kết quả tháng này</th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.key}>
            <td style={{ ...td, fontWeight: 600 }}>{r.situation}</td>
            <td style={{ ...td, color: C.mute }}>{r.solution}</td>
            <td style={td}>{chip(r.state)}</td>
            <td style={{ ...td, color: r.state === 'off' ? C.faint : C.ink }}>{r.result}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

// --------------------------------------------------------- trade channels

export type TradeView = { group: string; rows: { key: string; name: string; priority: string; why: string; has: boolean | null; gap: boolean }[] };

export function TradeChannels({ v, phone }: { v: TradeView; phone: boolean }) {
  const prio = (p: string) => {
    const [c, bg] = p === 'Rất cao' ? [C.bad, C.badBg] : p.startsWith('Cao') ? [C.warn, C.warnBg] : [C.mute, C.soft];
    return pill(p, c, bg);
  };
  const has = (r: TradeView['rows'][number]) => (r.has === null ? <span style={{ color: C.faint }}>Tuỳ tiệm</span> : r.has ? <span style={{ color: C.go, fontWeight: 600 }}>✓ Đã có</span> : <span style={{ color: r.gap ? C.bad : C.faint, fontWeight: r.gap ? 700 : 400 }}>{r.gap ? 'Chưa có · nên làm' : 'Chưa có'}</span>);
  const gaps = v.rows.filter((r) => r.gap);
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      {gaps.length > 0 && (
        <div style={{ fontSize: 15 }}>Kênh quan trọng với {v.group.toLowerCase()} mà tiệm chưa có: <b>{gaps.map((g) => g.name).join(', ')}</b>.</div>
      )}
      {phone ? (
        <div style={{ display: 'grid', gap: 8 }}>
          {v.rows.map((r) => (
            <div key={r.key} style={{ ...box, padding: '12px 14px', display: 'grid', gap: 4 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}><b style={{ fontSize: 15 }}>{r.name}</b>{prio(r.priority)}</div>
              <span style={{ fontSize: 13, color: C.mute }}>{r.why}</span>
              <span style={{ fontSize: 14 }}>{has(r)}</span>
            </div>
          ))}
        </div>
      ) : (
        <div style={{ ...box, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
            <thead><tr><th style={th}>Kênh</th><th style={th}>Mức quan trọng với {v.group}</th><th style={th}>Vì sao</th><th style={th}>Tiệm</th></tr></thead>
            <tbody>{v.rows.map((r) => (
              <tr key={r.key}>
                <td style={{ ...td, fontWeight: 600, whiteSpace: 'nowrap' }}>{r.name}</td>
                <td style={td}>{prio(r.priority)}</td>
                <td style={{ ...td, color: C.mute }}>{r.why}</td>
                <td style={{ ...td, whiteSpace: 'nowrap' }}>{has(r)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ ad plan

export type AdPlanView = {
  tiers: { budget: string; google: string; meta: string; aim: string }[]; current: number | null;
  spend: { metaCents: number; googleCents: number; totalCents: number } | null;
  bookings: { meta: number; google: number }; perBooking: { meta: number | null; google: number | null };
  formats: { name: string; aim: string }[]; note: string;
  walkin?: { contacts: number | null; perContact: number | null; note: string };
};

export function AdPlan({ v, phone }: { v: AdPlanView; phone: boolean }) {
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      {/* where the salon is this month */}
      <div style={{ display: 'grid', gridTemplateColumns: phone ? '1fr' : 'repeat(3, minmax(0,1fr))', gap: 8 }}>
        {(v.walkin ? [
          { l: 'Đã chi tháng này', v: v.spend ? money(v.spend.totalCents) : 'Chưa nhập', s: v.spend ? `Google ${money(v.spend.googleCents)} · Meta ${money(v.spend.metaCents)}` : 'Chuyên viên nhập ở mục 6 câu hỏi' },
          { l: 'Gọi và chỉ đường trên Google', v: v.walkin.contacts === null ? '—' : `${v.walkin.contacts} lượt`, s: v.walkin.contacts === null ? 'Chưa nối hồ sơ Google' : 'cả tháng, mọi nguồn' },
          { l: 'Tiền quảng cáo mỗi lượt', v: v.walkin.perContact != null ? money(v.walkin.perContact) : '—', s: v.walkin.perContact != null ? 'tiền quảng cáo ÷ lượt gọi và chỉ đường' : 'Cần tiền quảng cáo và số của Google' },
        ] : [
          { l: 'Đã chi tháng này', v: v.spend ? money(v.spend.totalCents) : 'Chưa nhập', s: v.spend ? `Google ${money(v.spend.googleCents)} · Meta ${money(v.spend.metaCents)}` : 'Chuyên viên nhập ở mục 6 câu hỏi' },
          { l: 'Google Ads', v: `${v.bookings.google} lịch hẹn`, s: v.perBooking.google != null ? `${money(v.perBooking.google)} mỗi lịch hẹn` : 'Chưa tính được giá mỗi lịch' },
          { l: 'Facebook & Instagram', v: `${v.bookings.meta} lịch hẹn`, s: v.perBooking.meta != null ? `${money(v.perBooking.meta)} mỗi lịch hẹn` : 'Chưa tính được giá mỗi lịch' },
        ]).map((x) => (
          <div key={x.l} style={{ ...box, padding: '12px 14px', display: 'grid', gap: 2 }}>
            <span style={{ fontSize: 13, color: C.mute }}>{x.l}</span>
            <span style={{ fontSize: 24, fontWeight: 600, fontFamily: serif, fontVariantNumeric: 'tabular-nums' }}>{x.v}</span>
            <span style={{ fontSize: 12, color: C.faint }}>{x.s}</span>
          </div>
        ))}
      </div>

      {v.walkin && <span style={{ fontSize: 13, color: C.mute }}>{v.walkin.note}</span>}
      <div style={{ display: 'grid', gap: 6 }}>
        <b style={{ fontFamily: serif, fontSize: 18, fontWeight: 600 }}>Phân bổ ngân sách theo mức</b>
        <span style={{ fontSize: 13, color: C.mute }}>Ngân sách thử nghiệm đề xuất, không phải mức đảm bảo có khách.{v.current != null ? ' Dòng tô màu là mức tiệm đang chạy.' : ''}</span>
        {phone ? (
          <div style={{ ...box, overflow: 'hidden' }}>
            {v.tiers.map((t, i) => {
              const on = i === v.current;
              return (
                <div key={t.budget} style={{ padding: '10px 12px', borderTop: i ? `1px solid ${C.line}` : 0, background: on ? C.blueBg : undefined, display: 'grid', gap: 2 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <b style={{ fontVariantNumeric: 'tabular-nums' }}>{t.budget}{on ? ' · tiệm đang ở mức này' : ''}</b>
                    <span style={{ fontSize: 13, color: C.mute, textAlign: 'right' }}>Google {t.google} · Meta {t.meta}</span>
                  </div>
                  <span style={{ fontSize: 13, color: C.mute }}>{t.aim}</span>
                </div>
              );
            })}
          </div>
        ) : (
        <div style={{ ...box, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, fontVariantNumeric: 'tabular-nums' }}>
            <thead><tr><th style={{ ...th, textAlign: 'right' }}>Ngân sách/tháng</th><th style={{ ...th, textAlign: 'right' }}>Google Ads</th><th style={{ ...th, textAlign: 'right' }}>Meta Ads</th><th style={th}>Định hướng</th></tr></thead>
            <tbody>{v.tiers.map((t, i) => {
              const on = i === v.current;
              return (
                <tr key={t.budget} style={{ background: on ? C.blueBg : undefined }}>
                  <td style={{ ...td, textAlign: 'right', fontWeight: on ? 700 : 600 }}>{t.budget}{on ? ' ←' : ''}</td>
                  <td style={{ ...td, textAlign: 'right' }}>{t.google}</td>
                  <td style={{ ...td, textAlign: 'right' }}>{t.meta}</td>
                  <td style={{ ...td, color: C.mute }}>{t.aim}</td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
        )}
        <span style={{ fontSize: 13, color: C.mute }}>{v.note}</span>
      </div>

      <div style={{ display: 'grid', gap: 6 }}>
        <b style={{ fontFamily: serif, fontSize: 18, fontWeight: 600 }}>Mẫu quảng cáo Meta nên chạy</b>
        <span style={{ fontSize: 13, color: C.mute }}>Bắt đầu với vài mẫu, ưu tiên video và ảnh thật của tiệm, không mở quá nhiều chiến dịch.</span>
        <div style={{ display: 'grid', gridTemplateColumns: phone ? '1fr 1fr' : 'repeat(4, minmax(0,1fr))', gap: 8 }}>
          {v.formats.map((f, i) => (
            <div key={f.name} style={{ ...box, padding: '12px 14px', display: 'grid', gap: 2 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: C.faint }}>{i + 1}</span>
              <b style={{ fontSize: 14 }}>{f.name}</b>
              <span style={{ fontSize: 13, color: C.blue, fontWeight: 600 }}>{f.aim}</span>
            </div>
          ))}
        </div>
        <span style={{ fontSize: 13, color: C.mute }}>Khách nhắn tin nhiều nhưng không đến tiệm thì kiểm tra hội thoại và tỷ lệ đặt lịch (mục “Khách đang mất ở bước nào”) trước khi tăng ngân sách.</span>
      </div>
    </div>
  );
}
