'use client';

/**
 * The office, as drawn in the approved mockup (Văn phòng AI › Bản đồ).
 *
 * The geometry is the mockup's own (scene.ts, ported line for line); this
 * file renders it and lays the live salon over it: each assistant's name and
 * job from the team endpoint, a red count when they did something today,
 * the brand sign with the salon's own name, and the two pins that matter —
 * how many things wait for the owner, how many supplies run low. Nothing on
 * the picture claims a number the salon's data does not hold.
 *
 * It is a fixed 960 × 712 stage, scaled to fit its box. With "reduce motion"
 * nothing walks, bobs or glows.
 */

import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { buildScene, css } from './scene';
import { ind, onUiIndustryChange, uiIndustry } from '../../lib/ui-industry';
import { roleLabel, type Agent, type AgentKey } from './OfficeKit';

const STAGE_W = 960;
const STAGE_H = 712;

const KEYFRAMES = `
@keyframes ofBob{50%{transform:translateY(-2px)}}
@keyframes ofRipple{0%{transform:scale(.5);opacity:.7}100%{transform:scale(2.4);opacity:0}}
@keyframes walkA{0%,14%{transform:translate(0,0)}40%,62%{transform:translate(-144px,58px)}88%,100%{transform:translate(0,0)}}
@keyframes walkB{0%{transform:translate(0,0);opacity:0}8%{opacity:1}40%,82%{transform:translate(-180px,-106px);opacity:1}94%,100%{transform:translate(-180px,-106px);opacity:0}}
@keyframes walkC{0%,18%{transform:translate(0,0)}42%,68%{transform:translate(58px,34px)}92%,100%{transform:translate(0,0)}}
@keyframes walkD{0%,15%{transform:translate(0,0)}40%,60%{transform:translate(-79px,-47px)}85%,100%{transform:translate(0,0)}}
@keyframes walkT{0%,18%{transform:translate(0,0)}36%,62%{transform:translate(114px,-55px)}80%,100%{transform:translate(0,0)}}
@keyframes walkM{0%,18%{transform:translate(0,0)}36%,62%{transform:translate(-40px,63px)}80%,100%{transform:translate(0,0)}}
@keyframes ofBubble{0%{opacity:0;transform:translateY(4px)}3%,22%{opacity:1;transform:translateY(0)}26%,100%{opacity:0;transform:translateY(-4px)}}
@keyframes docMO{0%,8%{transform:translate(0,0);opacity:0}14%{opacity:1}52%{transform:translate(-228px,126px);opacity:1}60%,100%{transform:translate(-228px,126px);opacity:0}}
@keyframes docLH{0%,8%{transform:translate(0,0);opacity:0}14%{opacity:1}52%{transform:translate(275px,-307px);opacity:1}60%,100%{transform:translate(275px,-307px);opacity:0}}
@keyframes ofPulse{0%,100%{box-shadow:0 0 0 0 rgba(217,119,6,.5)}50%{box-shadow:0 0 0 7px rgba(217,119,6,0)}}
@keyframes halo{50%{opacity:.45;transform:scale(1.15)}}
@keyframes ofBlink{50%{opacity:.45}}
@keyframes ofSun{50%{opacity:.55}}
@keyframes stepGlow{0%{opacity:0}1%,15%{opacity:1}17%,100%{opacity:0}}
@keyframes ofTask{0%{opacity:0;transform:translate(-50%,4px)}3%,31%{opacity:1;transform:translate(-50%,0)}35%,100%{opacity:0;transform:translate(-50%,-4px)}}
@keyframes ofArmL{0%{transform:rotate(10deg)}100%{transform:rotate(-16deg)}}
@keyframes ofArmR{0%{transform:rotate(-10deg)}100%{transform:rotate(16deg)}}
@keyframes ofRise{0%{opacity:0;transform:translateY(6px) scale(.7)}12%{opacity:1;transform:translateY(0) scale(1)}55%{opacity:1}80%,100%{opacity:0;transform:translateY(-26px) scale(.9)}}
@keyframes ofLook{0%,40%{transform:translateX(0)}50%,70%{transform:translateX(1.5px)}80%,100%{transform:translateX(0)}}
@keyframes stepCard{0%{background:#FFFFFF;border-color:#E5E7EB}1%,15%{background:#F1EDFF;border-color:#7A5AF8}17%,100%{background:#FFFFFF;border-color:#E5E7EB}}

.ofs *{box-sizing:content-box}
.ofs .ofs-person{pointer-events:auto;cursor:pointer}
.ofs .ofs-person:focus-visible{outline:2px solid #5B3FD9;outline-offset:4px;border-radius:8px}
@media (prefers-reduced-motion:reduce){.ofs *{animation:none!important}}
`;

/** The mockup's keyframe names, renamed where they would clash with the app's. */
const anim = (s: string) => s.replace(/\bbob\b/g, 'ofBob').replace(/\bpulse\b/g, 'ofPulse').replace(/\bblink\b/g, 'ofBlink').replace(/\bsun\b/g, 'ofSun').replace(/\bripple\b/g, 'ofRipple');

/**
 * What each assistant is busy with — two lines each, taking turns, so the
 * room always has several people visibly at work (rt341: "ngồi im" read as
 * idle). Words only, no numbers: the picture never claims a count.
 */
const WORK: Record<'salon' | 'restaurant', Record<string, [string, string]>> = {
  salon: {
    thu: ['Gom việc chờ duyệt', 'Soạn báo cáo 8h'], tu: ['Tổng hợp báo cáo tuần', 'Xem nguồn khách mới'], may: ['Viết bài tuần này', 'Lên lịch đăng bài'],
    ngoc: ['Dựng video từ clip', 'Ghép chữ lên ảnh'], khoa: ['Theo dõi quảng cáo', 'Soi chi phí mỗi khách'], ha: ['Trực tổng đài', 'Gọi lại khách nhỡ'],
    vy: ['Trả lời tin nhắn', 'Nhắc khách lịch hẹn'], lan: ['Đón khách, check-in', 'Thu tiền, in hoá đơn'], nam: ['Xếp lịch, chia tua', 'Báo thợ khách tới'], kim: ['Kiểm kho vật tư', 'Báo món sắp hết'],
  },
  restaurant: {
    thu: ['Gom việc chờ duyệt', 'Soạn báo cáo 8h'], tu: ['Tổng hợp báo cáo tuần', 'Xem nguồn khách mới'], may: ['Viết bài món mới', 'Lên lịch đăng bài'],
    ngoc: ['Dựng video món ăn', 'Ghép chữ lên ảnh'], khoa: ['Theo dõi quảng cáo', 'Soi chi phí mỗi khách'], ha: ['Trực tổng đài', 'Nhận đặt bàn qua điện thoại'],
    vy: ['Trả lời tin nhắn', 'Nhắc khách giờ đặt bàn'], lan: ['Xếp bàn cho khách', 'Thu tiền, in hoá đơn'], nam: ['Sắp xếp bàn', 'Báo bếp món mới'], kim: ['Kiểm nguyên liệu', 'Báo nguyên liệu sắp hết'],
  },
};
const WORK_EN: Record<'salon' | 'restaurant', Record<string, [string, string]>> = {
  salon: {
    thu: ['Gathering approvals', 'Writing the 8am report'], tu: ['Weekly report', 'Where new clients come from'], may: ['Writing this week\'s posts', 'Scheduling posts'],
    ngoc: ['Editing a video', 'Adding text to photos'], khoa: ['Watching the ads', 'Cost per client'], ha: ['On the phones', 'Calling back missed calls'],
    vy: ['Answering messages', 'Reminding clients'], lan: ['Checking clients in', 'Taking payment, receipts'], nam: ['Scheduling, turns', 'Telling techs who arrived'], kim: ['Counting supplies', 'Flagging what runs low'],
  },
  restaurant: {
    thu: ['Gathering approvals', 'Writing the 8am report'], tu: ['Weekly report', 'Where new guests come from'], may: ['Posting new dishes', 'Scheduling posts'],
    ngoc: ['Editing a food video', 'Adding text to photos'], khoa: ['Watching the ads', 'Cost per guest'], ha: ['On the phones', 'Taking table bookings'],
    vy: ['Answering messages', 'Reminding guests'], lan: ['Seating guests', 'Taking payment, receipts'], nam: ['Arranging tables', 'Sending orders to the kitchen'], kim: ['Checking ingredients', 'Flagging what runs low'],
  },
};
const GUEST_EN: Record<string, string> = { 'Khách mới': 'New client', 'Khách đặt bàn': 'Guest arriving' };
/**
 * rt343: who sits in which room. Bubbles take turns WITHIN a room, so every
 * room always shows one task and two bubbles never sit on each other.
 */
const ROOM_OF: Record<string, string> = { thu: 'owner', tu: 'meeting', may: 'mkt', ngoc: 'mkt', khoa: 'mkt', ha: 'phone', vy: 'phone', lan: 'front', nam: 'floor', kim: 'stock' };
const BUBBLE_CYCLE = 12;
/** Things handed from one desk to another, all day: a doc, a call, a clip, a note. */
const HANDOFFS: Array<{ from: string; to: string; icon: string; c: string; delay: number }> = [
  { from: 'ngoc', to: 'may', icon: '🎬', c: '#0EA5E9', delay: 0 },
  { from: 'vy', to: 'nam', icon: '📅', c: '#E07B39', delay: 2 },
  { from: 'ha', to: 'lan', icon: '📞', c: '#3B82F6', delay: 4 },
  { from: 'may', to: 'thu', icon: '✍️', c: '#D9467A', delay: 6 },
  { from: 'kim', to: 'thu', icon: '📦', c: '#10A37F', delay: 8 },
  { from: 'khoa', to: 'tu', icon: '📊', c: '#F59E0B', delay: 10 },
  { from: 'lan', to: 'nam', icon: '🧾', c: '#7A5AF8', delay: 12 },
];

/** rt348: the two task lines, in the viewer's language and the trade's words. */
function workLines(k: string, R: boolean, vi: boolean, trade: string, act: string): string[] {
  const set = (vi ? WORK : WORK_EN)[R ? 'restaurant' : 'salon'][k];
  if (!set) return [act, act];
  const turns = !R && k === 'nam' && trade !== 'NAIL';
  return set.map((t, i) => (turns && i === 0 ? (vi ? 'Xếp lịch hẹn' : 'Scheduling') : vi ? ind(t) : t));
}

/** A small sign of work rising from each desk now and then. */
const SPARK: Record<string, string> = { thu: '✅', tu: '📈', may: '✍️', ngoc: '🎬', khoa: '📣', ha: '📞', vy: '💬', lan: '🧾', nam: '📅', kim: '📦' };
/**
 * Short errands so the room moves: each assistant walks to a colleague (or the
 * floor) and back, on its own clock. World coordinates of the place visited;
 * Thư and Mây keep the mockup's own walks.
 */
const ERRANDS: Record<string, { to: [number, number]; dur: number; delay: number }> = {
  ngoc: { to: [470, 112], dur: 19, delay: 2 }, khoa: { to: [585, 98], dur: 21, delay: 7 }, ha: { to: [770, 172], dur: 23, delay: 11 },
  vy: { to: [722, 120], dur: 20, delay: 15 }, tu: { to: [330, 120], dur: 22, delay: 5 }, lan: { to: [170, 330], dur: 18, delay: 9 },
  nam: { to: [470, 330], dur: 17, delay: 3 }, kim: { to: [790, 350], dur: 19, delay: 13 },
};

export interface SceneLive {
  agents: Agent[];
  /** Things waiting for the owner (the tray's count). */
  waiting: number;
  /** Supplies at or under their alert line. */
  lowStock: number;
  /** Today's bookings, for the top-left line. */
  appointmentsToday: number;
  salonName: string;
  timeText: string;
}

export function OfficeScene({ industry, live, selected, onSelect, steps = true, vi = true, hideNumbers = false }: {
  industry: 'salon' | 'restaurant';
  live: SceneLive;
  selected?: AgentKey | null;
  onSelect?: (k: AgentKey) => void;
  steps?: boolean;
  vi?: boolean;
  /** Story mode: no counts, no pins — a picture to share, not a report. */
  hideNumbers?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    // Never 0: a 3D scene scaled to nothing (a box not laid out yet, a
    // collapsed column) has crashed the browser tab.
    const fit = () => { const w = el.clientWidth; if (w < 40) return; const next = Math.max(0.2, Math.min(1.25, w / STAGE_W)); setScale((cur) => (Math.abs(cur - next) < 0.002 ? cur : next)); };
    fit();
    setReady(true);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, []);

  const R = industry === 'restaurant';
  const [trade, setTrade] = useState(() => uiIndustry());
  useEffect(() => onUiIndustryChange(() => setTrade(uiIndustry())), []);
  const scene = useMemo(() => buildScene({ industry: R ? 'restaurant' : 'nail', trade }), [R, trade]);
  const F = scene.floor;
  const byKey = useMemo(() => new Map(live.agents.map((a) => [a.key, a])), [live.agents]);

  const people = useMemo(() => scene.people.map((p: Record<string, unknown>) => {
    const k = p.key as AgentKey | undefined;
    const a = k ? byKey.get(k) : undefined;
    if (!k) return { ...scene.fin({ ...p, tag: p.tag ? (vi ? ind(String(p.tag)) : (GUEST_EN[String(p.tag)] ?? String(p.tag))) : p.tag }), key: undefined as AgentKey | undefined, agent: undefined as Agent | undefined };
    const n = a?.today?.n ?? 0;
    // rt347: "chia tua" (turns) is the nail trade's word; other trades coordinate the schedule.
    const tag = a ? `${a.name} · ${roleLabel(a, vi, trade)}` : String(p.tag ?? '');
    const sleeping = !!a && (!a.on || a.status !== 'live');
    const ground = selected === k
      ? `position: absolute; left: -18px; top: -10px; width: 36px; height: 20px; box-sizing: border-box; border-radius: 50%; border: 3px solid ${p.body}; background: rgba(255,255,255,.6); box-shadow: 0 0 12px ${p.body}`
      : (p.ground as string);
    const act = (scene.acts as Record<string, string>)[k] ?? '';
    const q = scene.fin({ ...p, tag, ground, bubble: sleeping ? '' : act });
    const order = ['thu', 'ha', 'may', 'lan', 'vy', 'ngoc', 'nam', 'tu', 'kim', 'khoa'].indexOf(k);
    return {
      ...q,
      key: k,
      agent: a,
      count: n,
      tst: q.tst + (selected === k ? '; outline: 2px solid ' + p.body : '') + (sleeping ? '; opacity: .7' : ''),
      // What each one is busy with: two lines in turn, so about half the team shows a task at any moment.
      bst: q.bst + `; position: absolute; left: 50%; bottom: 0; transform: translateX(-50%); background: ${p.body}; color: #fff; opacity: 0`,
      lines: sleeping ? [] : workLines(k, R, vi, trade, act),
      order: Math.max(0, order),
      room: ROOM_OF[k] ?? k,
    };
  }), [scene, byKey, selected, R, trade, vi]);

  // Bubble slots per room: n assistants × 2 lines share one cycle.
  const slots = useMemo(() => {
    const byRoom = new Map<string, string[]>();
    for (const p of people as Array<Record<string, unknown>>) {
      const k = p.key as string | undefined;
      if (!k || !((p.lines as string[]) ?? []).length) continue;
      const r = String(p.room);
      byRoom.set(r, [...(byRoom.get(r) ?? []), k]);
    }
    const at: Record<string, { n: number; i: number; offset: number }> = {};
    const sizes = new Set<number>();
    let roomIdx = 0;
    for (const ks of byRoom.values()) {
      ks.forEach((k, i) => { at[k] = { n: ks.length, i, offset: roomIdx * 1.3 }; });
      sizes.add(ks.length);
      roomIdx += 1;
    }
    let kf = '';
    for (const n of sizes) {
      const f = 100 / (2 * n);
      kf += `@keyframes ofSlot${n}{0%{opacity:0;transform:translate(-50%,4px)}${(f * 0.12).toFixed(2)}%,${(f * 0.88).toFixed(2)}%{opacity:1;transform:translate(-50%,0)}${f.toFixed(2)}%,100%{opacity:0;transform:translate(-50%,-4px)}}`;
    }
    return { at, css: kf };
  }, [people]);

  // Hand-offs between desks, from the scene's own projection.
  const handoffs = useMemo(() => {
    const pos = new Map<string, { x: number; y: number }>();
    for (const p of scene.people as Array<Record<string, unknown>>) if (p.key) pos.set(p.key as string, { x: p.x as number, y: p.y as number });
    let kf = '';
    const list = HANDOFFS.filter((h) => pos.has(h.from) && pos.has(h.to)).map((h, i) => {
      const a = pos.get(h.from)!;
      const b = pos.get(h.to)!;
      const pa = scene.proj(a.x, a.y, 40);
      const pb = scene.proj(b.x, b.y, 40);
      const dx = pb.sx - pa.sx;
      const dy = pb.sy - pa.sy;
      kf += `@keyframes hand${i}{0%{transform:translate(0,0) scale(.6);opacity:0}6%{transform:translate(0,-10px) scale(1);opacity:1}38%{transform:translate(${dx}px,${dy - 10}px) scale(1);opacity:1}46%,100%{transform:translate(${dx}px,${dy}px) scale(.6);opacity:0}}`;
      return { ...h, i, from3: [a.x, a.y, 40] as [number, number, number] };
    });
    return { list, css: kf };
  }, [scene]);

  // Errand walks, from the scene's own projection.
  const errands = useMemo(() => {
    const out: Record<string, string> = {};
    let kf = '';
    for (const p of scene.people as Array<Record<string, unknown>>) {
      const k = p.key as string | undefined;
      const e = k ? ERRANDS[k] : undefined;
      if (!k || !e || (p.anim as string) !== 'none') continue;
      const a = scene.proj(p.x as number, p.y as number, 0);
      const b = scene.proj(e.to[0], e.to[1], 0);
      const dx = b.sx - a.sx;
      const dy = b.sy - a.sy;
      kf += `@keyframes err_${k}{0%,58%{transform:translate(0,0)}66%,80%{transform:translate(${dx}px,${dy}px)}88%,100%{transform:translate(0,0)}}`;
      out[k] = `err_${k} ${e.dur}s ${e.delay}s ease-in-out infinite`;
    }
    return { css: kf, by: out };
  }, [scene]);

  const pins = useMemo(() => {
    const pill = scene.pill;
    const out: { pos: string; text: string; st: string }[] = [];
    if (live.waiting > 0) out.push({ pos: scene.at(scene.pins.owner[0], scene.pins.owner[1], scene.pins.owner[2], ' z-index: 2000'), text: `${vi ? 'Chờ duyệt' : 'To approve'} · ${live.waiting}`, st: pill + ' background: #fff; color: #B45309; border: 1.5px solid #F59E0B; animation: ofPulse 2s infinite' });
    if (live.lowStock > 0) out.push({ pos: scene.at(scene.pins.stock[0], scene.pins.stock[1], scene.pins.stock[2], ' z-index: 2000'), text: R ? (vi ? `Sắp hết ${live.lowStock} nguyên liệu` : `${live.lowStock} running low`) : (vi ? `${live.lowStock} món sắp hết` : `${live.lowStock} running low`), st: pill + ' background: #FEF3C7; color: #92400E; animation: ofBlink 2s infinite' });
    return hideNumbers ? [] : out;
  }, [scene, live.waiting, live.lowStock, R, vi, hideNumbers]);

  const brand = (live.salonName || (R ? 'Lumio Bistro' : 'Lumio Nail Spa')).toUpperCase().slice(0, 22);
  const hud = hideNumbers ? (vi ? `Đội AI đang làm việc · ${live.timeText}` : `The AI team at work · ${live.timeText}`) : vi
    ? `Hôm nay · ${live.appointmentsToday} ${R ? 'bàn đặt' : 'lịch hẹn'} · ${live.timeText}`
    : `Today · ${live.appointmentsToday} ${R ? 'reservations' : 'bookings'} · ${live.timeText}`;

  return (
    // The box's height follows its width in CSS (aspect-ratio), so the scale below
    // never changes layout — a height set from the measured width would let a
    // scrollbar appearing and disappearing feed back into the measurement.
    <div ref={box} style={{ width: '100%', aspectRatio: `${STAGE_W} / ${STAGE_H}`, maxWidth: STAGE_W * 1.25, position: 'relative', overflow: 'hidden' }}>
      <style dangerouslySetInnerHTML={{ __html: KEYFRAMES + errands.css + slots.css + handoffs.css }} />
      {ready && <div className="ofs" style={{
        width: STAGE_W, height: STAGE_H, position: 'absolute', left: 0, top: 0, transform: `scale(${scale})`, transformOrigin: '0 0',
        overflow: 'hidden', borderRadius: 18, background: 'radial-gradient(ellipse at 50% 50%, #F8F9FB 0%, #ECEFF3 70%, #E1E5EB 100%)',
        fontFamily: "'Be Vietnam Pro', system-ui, sans-serif", color: '#1F2430',
      }}>
        <div style={css('position: absolute; left: 16px; top: 14px; display: flex; align-items: center; gap: 8px; padding: 7px 12px; border-radius: 10px; background: #FFFFFF; font-size: 12px; font-weight: 600; box-shadow: 0 1px 2px rgba(16,24,40,.06), 0 4px 12px rgba(16,24,40,.06); z-index: 3001')}>
          <span style={css('width: 8px; height: 8px; border-radius: 50%; background: #10A37F; animation: ofBlink 1.8s infinite')} />{hud}
        </div>
        <div style={css('position: absolute; left: 16px; top: 50px; display: flex; gap: 12px; padding: 5px 10px; border-radius: 10px; background: #FFFFFF; font-size: 11px; font-weight: 600; color: #4B5563; box-shadow: 0 1px 2px rgba(16,24,40,.06); z-index: 3001')}>
          <span style={css('display: flex; align-items: center; gap: 6px')}><span style={css('width: 12px; height: 12px; border-radius: 50%; border: 2px solid #7A5AF8; box-shadow: 0 0 6px rgba(122,90,248,.6)')} />{vi ? 'Nhân viên AI' : 'AI staff'}</span>
          <span style={css('display: flex; align-items: center; gap: 6px')}><span style={css('width: 10px; height: 10px; border-radius: 50%; background: #6B7280')} />{R ? (vi ? 'Nhân viên' : 'Staff') : (vi ? ind('Thợ') : ind('Techs'))}</span>
          <span style={css('display: flex; align-items: center; gap: 6px')}><span style={css('width: 10px; height: 10px; border-radius: 50%; background: #E3C3D0')} />{vi ? 'Khách' : 'Clients'}</span>
        </div>

        {/* the floor, in 3D */}
        <div style={css(`position: absolute; left: ${F.left}px; top: ${F.top}px; width: ${F.w}px; height: ${F.d}px; border-radius: 4px; background: #E6DED1; transform-style: preserve-3d; transform: scale(${F.k}) rotateX(54deg) rotateZ(-45deg)`)}>
          <div style={css(`position: absolute; left: 0; top: ${F.d}px; width: ${F.w}px; height: 16px; background: #CFC4B2; transform-origin: top; transform: rotateX(-90deg)`)} />
          <div style={css(`position: absolute; left: -16px; top: 0; width: 16px; height: ${F.d}px; background: #DDD3C3; transform-origin: right; transform: rotateY(-90deg)`)} />
          {scene.rooms.map((r: Record<string, string | number>, i: number) => (
            <Fragment key={`room-${i}`}>
              <div style={css(`position: absolute; left: ${r.x}px; top: ${r.y}px; width: ${r.w}px; height: ${r.h}px; box-sizing: border-box; border-radius: 6px; background-color: ${r.c}; background-image: ${r.pat}; background-size: ${r.size}; border: 3px solid ${r.k}55`)} />
              {steps && r.step && <div style={css(`position: absolute; left: ${r.x}px; top: ${r.y}px; width: ${r.w}px; height: ${r.h}px; box-sizing: border-box; border-radius: 6px; border: 3px solid ${r.k}; background: ${r.glow}; opacity: 0; animation: stepGlow 14s ${r.delay}s linear infinite both; filter: saturate(.8)`)} />}
            </Fragment>
          ))}
          {scene.rugs.map((g: Record<string, string | number>, i: number) => (
            <div key={`rug-${i}`} style={css(`position: absolute; left: ${g.x}px; top: ${g.y}px; width: ${g.w}px; height: ${g.h}px; border-radius: 8px; background: ${g.c}; box-shadow: inset 0 0 0 5px ${g.e}`)} />
          ))}
          {/* rt345: the front rooms' names, painted on the floor like wayfinding */}
          {scene.rooms.filter((r: Record<string, string | number>) => Number(r.y) > 0).map((r: Record<string, string | number>) => (
            <div key={`paint-${r.id}`} style={css(`position: absolute; left: ${r.x}px; top: ${Number(r.y) + Number(r.h) - 44}px; width: ${r.w}px; height: 34px; display: flex; align-items: center; justify-content: center; gap: 8px; pointer-events: none`)}>
              {!!r.n && <span style={css(`flex: none; width: 24px; height: 24px; border-radius: 50%; border: 2.5px solid ${r.k}; color: ${r.k}; font-size: 14px; font-weight: 900; display: flex; align-items: center; justify-content: center; opacity: .75`)}>{r.n}</span>}
              <span style={css(`font-size: ${String(vi ? r.t : r.te).length > 16 ? 13 : String(vi ? r.t : r.te).length > 10 ? 15 : 20}px; font-weight: 900; letter-spacing: .14em; color: ${r.k}; opacity: .72; white-space: nowrap`)}>{vi ? r.t : r.te}</span>
            </div>
          ))}
          <div style={css(`position: absolute; left: 0; top: 0; width: ${F.w}px; height: 20px; background: linear-gradient(rgba(40,30,20,.10), transparent)`)} />
          <div style={css(`position: absolute; left: ${F.w - 20}px; top: 0; width: 20px; height: ${F.d}px; background: linear-gradient(90deg, transparent, rgba(40,30,20,.08))`)} />
          {scene.windowsBack.map((x: number, i: number) => (
            <div key={`sun-${x}`} style={css(`position: absolute; left: ${x}px; top: 0; width: 60px; height: 120px; background: linear-gradient(rgba(255,248,225,.6), rgba(255,248,225,0)); animation: ofSun 7s ${i * 2}s ease-in-out infinite`)} />
          ))}

          {/* back walls, windows and the salon's own sign */}
          <div style={css(`position: absolute; left: 0; top: -${F.wall - 1}px; width: ${F.w}px; height: ${F.wall}px; box-sizing: border-box; background: linear-gradient(#FFFFFF, #F2F0EC); border-bottom: 6px solid #E0DAD0; transform-origin: bottom; transform: rotateX(-90deg)`)}>
            {/* rt345: each back room's name lettered on its own stretch of wall */}
            {scene.rooms.filter((r: Record<string, string | number>) => Number(r.y) === 0).map((r: Record<string, string | number>) => (
              <div key={`wall-${r.id}`} style={css(`position: absolute; left: ${Number(r.x) + 8}px; top: 9px; width: ${Number(r.w) - 16}px; height: 32px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px`)}>
                <span style={css(`display: flex; align-items: center; gap: 6px; font-size: ${String(vi ? r.t : r.te).length > 12 ? 12 : 14}px; font-weight: 900; letter-spacing: .16em; color: ${r.k}; white-space: nowrap`)}>
                  {!!r.n && <span style={css(`width: 15px; height: 15px; border-radius: 50%; background: ${r.k}; color: #FFFFFF; font-size: 9px; letter-spacing: 0; display: flex; align-items: center; justify-content: center`)}>{r.n}</span>}
                  {vi ? r.t : r.te}
                </span>
                <span style={css(`width: 46%; height: 3px; border-radius: 2px; background: ${r.k}; opacity: .55`)} />
              </div>
            ))}
          </div>
          <div style={css(`position: absolute; left: ${F.w - 1}px; top: 0; width: ${F.wall}px; height: ${F.d}px; box-sizing: border-box; background: linear-gradient(90deg, #EAE6DF, #F7F5F1); border-left: 6px solid #DCD5CA; transform-origin: left; transform: rotateY(-90deg)`)}>
            {/* rt345: the salon's own name, lettered big along the side wall */}
            <div style={css(`position: absolute; left: ${F.wall - 42}px; top: 250px; width: 34px; height: 300px; display: flex; align-items: center; justify-content: center; gap: 10px; writing-mode: vertical-rl; text-orientation: sideways; white-space: nowrap; overflow: hidden`)}>
              <span style={css('width: 26px; height: 26px; border-radius: 8px; background: linear-gradient(135deg, #5B3FD9, #7A5AF8); color: #FFFFFF; font-size: 15px; font-weight: 900; display: flex; align-items: center; justify-content: center; flex: none')}>{brand.slice(0, 1)}</span>
              <span style={css(`font-size: ${Math.max(14, Math.min(26, Math.floor(250 / Math.max(6, brand.length * 0.78))))}px; font-weight: 900; letter-spacing: .12em; color: #3B2A8F`)}>{brand}</span>
            </div>
            <div style={css('position: absolute; left: 22px; top: 70px; width: 40px; height: 110px; box-sizing: border-box; border: 3px solid #fff; outline: 1px solid #D5DBE3; border-radius: 3px; background: linear-gradient(90deg, #EEF6FC, #CFE4F5)')} />
          </div>
          <div style={css(`position: absolute; left: 0; top: -10px; width: ${F.w + 10}px; height: 10px; background: #FFFFFF; transform: translateZ(${F.wall}px); box-shadow: 0 0 0 1px #E0DAD0`)} />
          <div style={css(`position: absolute; left: ${F.w}px; top: -10px; width: 10px; height: ${F.d + 10}px; background: #FFFFFF; transform: translateZ(${F.wall}px); box-shadow: 0 0 0 1px #E0DAD0`)} />

          {(byKey.get('ha')?.today?.n ?? 0) > 0 && (
            <div style={css(`position: absolute; left: ${scene.pins.ha[0]}px; top: ${scene.pins.ha[1]}px; width: 1px; height: 1px`)}><div style={css('position: absolute; left: -22px; top: -22px; width: 44px; height: 44px; border-radius: 50%; border: 2px solid #3B82F6; box-sizing: border-box; animation: ofRipple 1.8s ease-out infinite')} /></div>
          )}

          {scene.boxes.map((b: Record<string, string | number>, i: number) => (
            <Fragment key={`box-${i}`}>
              <div style={css(`position: absolute; left: ${b.sx}px; top: ${b.sy}px; width: ${b.w}px; height: ${b.d}px; border-radius: 4px; background: rgba(30,25,20,${Number(b.so) * 0.7}); box-shadow: 0 0 6px 2px rgba(30,25,20,${Number(b.so) * 0.5})`)} />
              <div style={css(`position: absolute; left: ${b.x}px; top: ${b.y}px; width: ${b.w}px; height: ${b.d}px; background: ${b.t}; border-radius: ${b.r}px; transform-style: preserve-3d; transform: translateZ(${b.zt}px); box-shadow: inset 0 0 0 1px ${b.edge}`)}>
                <div style={css(`position: absolute; left: 0; top: 100%; width: 100%; height: ${b.h}px; background: ${b.f}; transform-origin: top; transform: rotateX(-90deg)`)} />
                <div style={css(`position: absolute; right: 100%; top: 0; width: ${b.h}px; height: 100%; background: ${b.s}; transform-origin: right; transform: rotateY(-90deg)`)} />
              </div>
            </Fragment>
          ))}

          {scene.plants.map((pl: { x: number; y: number }, i: number) => (
            <div key={`plant-${i}`} style={css(`position: absolute; left: ${pl.x}px; top: ${pl.y}px; transform-style: preserve-3d`)}>
              <div style={css('position: absolute; left: -30px; bottom: 0; width: 60px; display: flex; flex-direction: column; align-items: center; transform-origin: 50% 100%; transform: rotateZ(45deg) rotateX(-54deg)')}>
                <div style={css('position: relative; width: 28px; height: 28px')}>
                  <div style={css('position: absolute; left: 10%; top: 20%; width: 60%; height: 70%; border-radius: 50%; background: #5E9E6E')} />
                  <div style={css('position: absolute; right: 5%; top: 5%; width: 55%; height: 65%; border-radius: 50%; background: #74B383')} />
                  <div style={css('position: absolute; left: 25%; top: 0; width: 45%; height: 55%; border-radius: 50%; background: #8CC79A')} />
                </div>
                <div style={css('width: 20px; height: 18px; margin-top: -4px; border-radius: 3px 3px 6px 6px; background: linear-gradient(90deg, #E5E1DA, #FFFFFF)')} />
              </div>
            </div>
          ))}
        </div>

        {/* the day's flow, along the bottom */}
        {steps && (
          <div style={css('position: absolute; left: 12px; right: 12px; bottom: 10px; display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 6px; z-index: 3000')}>
            {scene.steps.map((st: Record<string, string | number>) => (
              <div key={st.n} style={css(`display: flex; gap: 7px; align-items: flex-start; padding: 7px 8px; border-radius: 10px; background: #FFFFFF; border: 1.5px solid #E5E7EB; box-shadow: 0 1px 2px rgba(16,24,40,.05); animation: stepCard 14s ${st.delay}s linear infinite both`)}>
                <span style={css(`flex: none; width: 18px; height: 18px; border-radius: 50%; background: ${st.c}; color: #fff; font-size: 10px; font-weight: 800; display: flex; align-items: center; justify-content: center`)}>{st.n}</span>
                <span style={css('min-width: 0; display: flex; flex-direction: column; gap: 1px')}>
                  <span style={css('font-size: 10.5px; font-weight: 800; color: #1F2430; line-height: 1.25')}>{ind(vi ? String(st.title) : String(st.titleEn))}</span>
                  <span style={css('font-size: 9.5px; color: #4B5563; line-height: 1.3')}>{ind(vi ? String(st.desc) : String(st.descEn))}</span>
                </span>
              </div>
            ))}
          </div>
        )}

        {/* signs, people and pins, in flat screen space over the floor */}
        <div style={css('position: absolute; left: 0; top: 0; width: 960px; height: 712px; pointer-events: none')}>
          {people.map((p: Record<string, unknown>, i: number) => {
            const k = p.key as AgentKey | undefined;
            const click = k && onSelect ? { role: 'button', tabIndex: 0, className: 'ofs-person', 'aria-label': String(p.tag), onClick: () => onSelect(k), onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(k); } } } : {};
            return (
              <div key={`p-${i}`} style={css(anim(String(p.pos)))}>
                <div style={{ position: 'absolute', left: 0, top: 0, ...(k && errands.by[k] ? { animation: errands.by[k] } : {}) }}>
                <div style={css(anim(String(p.ground)))} />
                <div style={css('position: absolute; left: -90px; bottom: 0; width: 180px; display: flex; flex-direction: column; align-items: center; gap: 3px')}>
                  {k ? (
                    <div style={{ position: 'relative', width: 180, height: 20 }}>
                      {((p.lines as string[]) ?? []).map((t, j) => (
                        (() => {
                          const sl = slots.at[k];
                          const n = sl?.n ?? 1;
                          const delay = ((j * n + (sl?.i ?? 0)) * BUBBLE_CYCLE) / (2 * n) + (sl?.offset ?? 0);
                          return <div key={j} style={{ ...css(String(p.bst)), animation: `ofSlot${n} ${BUBBLE_CYCLE}s ${delay.toFixed(2)}s linear infinite`, animationFillMode: 'backwards' }}>{t}</div>;
                        })()
                      ))}
                      {SPARK[k] && ((p.lines as string[]) ?? []).length > 0 && (
                        <span aria-hidden style={{ position: 'absolute', left: '50%', top: 30, marginLeft: 22, fontSize: 14, opacity: 0, animation: `ofRise 5s ${((p.order as number) * 0.9) % 5}s ease-out infinite` }}>{SPARK[k]}</span>
                      )}
                    </div>
                  ) : null}
                  <div {...click} style={{ ...css(String(p.tst)), position: 'relative' }}>
                    <span style={css(`width: 7px; height: 7px; border-radius: 50%; background: ${p.body}`)} />{String(p.tag ?? '')}
                    {(p.count as number) > 0 && !hideNumbers && (
                      <span style={css('position: absolute; right: -8px; top: -8px; min-width: 16px; height: 16px; padding: 0 4px; border-radius: 8px; background: #EF4444; color: #fff; font-size: 9.5px; font-weight: 800; display: flex; align-items: center; justify-content: center; box-sizing: border-box')}>{(p.count as number) > 99 ? '99+' : String(p.count)}</span>
                    )}
                  </div>
                  <div {...(k && onSelect ? { onClick: () => onSelect(k), className: 'ofs-person' } : {})} style={css(`display: flex; flex-direction: column; align-items: center; animation: ${anim(String(p.bob))}`)}>
                    <div style={css(`width: ${p.hs}px; height: ${p.hs}px; border-radius: 50%; background: ${p.headBg}; box-shadow: 0 1px 2px rgba(0,0,0,.18)`)} />
                    <div style={css(`width: 6px; height: 3px; background: ${p.skin}`)} />
                    <div style={css(`position: relative; width: ${p.bw}px; height: ${p.bh}px; border-radius: 12px 12px 6px 6px; background: linear-gradient(90deg, ${p.body}, ${p.body2}); box-shadow: inset -4px 0 0 rgba(0,0,0,.07)`)}>
                      {/* busy hands: typing, writing, handing things over */}
                      <div style={k || p.body === '#6B7280' ? { ...css(String(p.armL)), animation: `ofArmL ${0.32 + ((i * 7) % 5) * 0.05}s ${(i % 4) * 0.1}s ease-in-out infinite alternate` } : css(String(p.armL))} />
                      <div style={k || p.body === '#6B7280' ? { ...css(String(p.armR)), animation: `ofArmR ${0.36 + ((i * 3) % 5) * 0.05}s ${(i % 3) * 0.12}s ease-in-out infinite alternate` } : css(String(p.armR))} />
                      <div style={css(String(p.collar))} />
                    </div>
                    <div style={css(String(p.lapSt))} />
                    <div style={css(String(p.lst))}>
                      <div style={css(`width: ${p.legW}px; height: ${p.legH}px; border-radius: 0 0 3px 3px; background: ${p.pants}`)} />
                      <div style={css(`width: ${p.legW}px; height: ${p.legH}px; border-radius: 0 0 3px 3px; background: ${p.pants}`)} />
                    </div>
                  </div>
                </div>
                </div>
              </div>
            );
          })}
          {(scene.couriers as { from: number[]; key: string; icon: string; c: string; delay: number }[]).map((c) => (
            <div key={c.key} style={css(scene.at(c.from[0], c.from[1], c.from[2], ' z-index: 2600'))}>
              <div style={css(`position: absolute; left: -11px; top: -11px; width: 22px; height: 22px; border-radius: 7px; background: #fff; border: 1.5px solid ${c.c}; box-shadow: 0 4px 10px rgba(16,24,40,.18); display: flex; align-items: center; justify-content: center; opacity: 0; animation: ${c.key} 9s ${c.delay}s ease-in-out infinite`)}>
                <span style={css(`width: 10px; height: ${c.icon === 'doc' ? 12 : 8}px; border-radius: ${c.icon === 'doc' ? 2 : 4}px; background: ${c.c}`)} />
              </div>
            </div>
          ))}
          {handoffs.list.map((h) => (
            <div key={`hand-${h.i}`} style={css(scene.at(h.from3[0], h.from3[1], h.from3[2], ' z-index: 2700'))}>
              <div style={{ position: 'absolute', left: -13, top: -13, width: 26, height: 26, borderRadius: 8, background: '#FFFFFF', border: `2px solid ${h.c}`, boxShadow: '0 4px 10px rgba(16,24,40,.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, opacity: 0, animation: `hand${h.i} 14s ${h.delay}s ease-in-out infinite` }}>{h.icon}</div>
            </div>
          ))}
          {pins.map((o, i) => (
            <div key={`pin-${i}`} style={css(o.pos)}><div style={css('position: absolute; left: -80px; bottom: 0; width: 160px; display: flex; justify-content: center')}><div style={css(o.st)}>{o.text}</div></div></div>
          ))}
        </div>
      </div>}
    </div>
  );
}
