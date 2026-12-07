/* eslint-disable */
// @ts-nocheck
/**
 * The office scene's geometry (rt333). Started as a line-for-line port of the
 * approved mockup (Office.dc.html); re-laid out after the owner's review —
 * "less cluttered, smaller people and furniture, don't fill every inch, and
 * add the missing meeting room":
 *
 *   - a larger floor plan (840 × 560), drawn to fill the stage edge to edge
 *     (K = 0.95; rt334, "the office floats in too much empty space"), so there is
 *     floor between the furniture;
 *   - seven rooms: owner · MEETING ROOM (new) · marketing · phones, then
 *     front desk · service floor · stock;
 *   - fewer, smaller pieces per room; people about 20% smaller; nobody walks
 *     around except a client coming in.
 *
 * Pure: no React, no data. The live parts are applied in OfficeScene.tsx.
 */

export interface SceneOpts { industry: 'nail' | 'restaurant'; /** rt347: the salon's own trade, for the service-area furniture (NAIL, HAIR, SPA, …). */ trade?: string }

export function buildScene(opts: SceneOpts) {
  const R = opts.industry === 'restaurant';
  const FW = 840, FD = 560, K = 0.9, WALL = 96, CYS = 360;
  const CX = FW / 2, CY = FD / 2;
  const sh = (hex, k) => { if (hex[0] !== '#') return hex; const n = parseInt(hex.slice(1), 16); const c = (v) => Math.max(0, Math.min(255, Math.round(v * k))); return 'rgb(' + c(n >> 16) + ',' + c((n >> 8) & 255) + ',' + c(n & 255) + ')'; };
  const B = (x, y, w, d, h, c, o) => { o = o || {}; const z = o.z || 0; return { x, y, w, d, h, zt: z + h, t: o.t || c, f: o.f || sh(c, .8), s: o.s || sh(c, .9), r: o.r == null ? 2 : o.r, sx: x + 4, sy: y + 6, so: o.so == null ? (z ? 0 : .10) : o.so, edge: o.edge || sh(c, .86) }; };
  const glass = (x, y, w, d) => ({ x, y, w, d, h: 30, zt: 30, t: '#FFFFFF', f: 'rgba(214,230,242,.40)', s: 'rgba(226,238,247,.44)', r: 1, sx: x, sy: y, so: 0, edge: '#D5DEE8' });
  const W = '#FAFAF8', OAK = '#D2A679', CH = '#3B3F4A', SAGE = '#8FAE9B', LAV = '#B7A8D9', METAL = '#9CA3AF', WOOD2 = '#B88A5C';
  const SCREEN = 'linear-gradient(160deg, #6D9BF1, #2C3E73)';
  const grid = 'linear-gradient(rgba(0,0,0,.03) 1px, transparent 1px), linear-gradient(90deg, rgba(0,0,0,.03) 1px, transparent 1px)';
  const plank = 'repeating-linear-gradient(0deg, rgba(120,84,40,.08) 0 1px, transparent 1px 18px)';

  // ------------------------------------------------------------ rooms
  const rooms = [
    { id: 'owner', x: 0, y: 0, w: 200, h: 250, c: '#EEE6D8', b: '#E0D3BE', pat: plank, t: 'PHÒNG CEO', te: 'CEO OFFICE', k: '#C08A4E', n: 6 },
    { id: 'meeting', x: 208, y: 0, w: 190, h: 250, c: '#E6F1F3', b: '#C8DEE3', pat: 'none', t: 'PHÒNG HỌP', te: 'MEETING ROOM', k: '#0E7490', n: 0 },
    { id: 'marketing', x: 406, y: 0, w: 250, h: 250, c: '#F5EBF0', b: '#E8D2DD', pat: 'none', t: 'PHÒNG MARKETING', te: 'MARKETING', k: '#D9467A', n: 1 },
    { id: 'phone', x: 664, y: 0, w: 176, h: 250, c: '#E9EFF7', b: '#D2DDEC', pat: 'none', t: 'PHÒNG CSKH', te: 'CUSTOMER CARE', k: '#3B82F6', n: 2 },
    { id: 'front', x: 0, y: 258, w: 220, h: 302, c: '#F5F2ED', b: '#E4DDD2', pat: grid, t: R ? 'QUẦY THU NGÂN' : 'QUẦY TIẾP ĐÓN', te: R ? 'HOST & CASHIER' : 'RECEPTION', k: '#7A5AF8', n: 3 },
    { id: 'floor', x: 228, y: 258, w: 380, h: 302, c: R ? '#F3ECE2' : '#F2F0F6', b: R ? '#E3D5C2' : '#DFD9EA', pat: R ? plank : grid, t: R ? 'KHU BÀN ĂN' : 'KHU DỊCH VỤ', te: R ? 'DINING AREA' : 'SERVICE AREA', k: R ? '#B7791F' : '#9B7FE0', n: 4 },
    { id: 'stock', x: 616, y: 258, w: 224, h: 302, c: R ? '#E9ECEF' : '#E8EBEF', b: '#D5DAE1', pat: grid, t: R ? 'BẾP · NGUYÊN LIỆU' : 'PHÒNG VẬT TƯ', te: R ? 'KITCHEN & PANTRY' : 'SUPPLY ROOM', k: '#10A37F', n: 5 },
  ];
  const hexA = (h, a) => { const n = parseInt(h.slice(1), 16); return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')'; };
  rooms.forEach((r) => { r.size = r.pat === grid ? '30px 30px' : 'auto'; r.delay = r.n ? (r.n - 1) * (14 / 6) : 0; r.glow = hexA(r.k, .16); r.step = r.n > 0; });
  // rt346: [vi title, vi line, en title, en line]
  const STEPTXT = {
    1: ['Kéo khách mới', 'Mây viết bài, Ngọc dựng video, Khoa chạy quảng cáo', 'New clients in', 'Mây writes, Ngọc makes video, Khoa runs ads'],
    2: [R ? 'AI nhận đặt bàn' : 'AI nhận lịch', 'Hà, Vy trả lời chat, nghe gọi 24/7', R ? 'AI takes tables' : 'AI takes bookings', 'Hà and Vy answer chats and calls 24/7'],
    3: ['Tiếp đón', R ? 'Lan xếp bàn, thu tiền' : 'Lan check-in, thu tiền', 'Welcome', R ? 'Lan seats guests, takes payment' : 'Lan checks in, takes payment'],
    4: [R ? 'Phục vụ món' : 'Làm dịch vụ', R ? 'Nhân viên phục vụ tại bàn' : 'Thợ làm dịch vụ cho khách', R ? 'Serve' : 'Service', R ? 'Staff serve at the table' : 'Techs look after clients'],
    5: [R ? 'Bếp, nguyên liệu' : 'Vật tư tự trừ', R ? 'Báo nguyên liệu sắp hết' : 'Trừ vật tư, báo sắp hết', R ? 'Kitchen stock' : 'Supplies', R ? 'Flags what runs low' : 'Counts down, flags what runs low'],
    6: ['CEO duyệt', 'Duyệt việc, báo cáo 8h sáng', 'CEO signs off', 'Approvals, 8am report'],
  };
  const steps = [1, 2, 3, 4, 5, 6].map((n) => { const r = rooms.find((x) => x.n === n); return { n, c: r.k, delay: r.delay, title: STEPTXT[n][0], desc: STEPTXT[n][1], titleEn: STEPTXT[n][2], descEn: STEPTXT[n][3] }; });
  const rugs = [
    { x: 30, y: 150, w: 140, h: 60, c: '#D8BE97', e: '#E3CDAA' },
    { x: 226, y: 60, w: 154, h: 130, c: '#CFE3E8', e: '#DDECEF' },
  ];

  // ------------------------------------------------------------ furniture (sparse)
  const legs = (x, y, w, d, h, c) => [B(x + 2, y + 2, 3, 3, h, c, { so: 0 }), B(x + w - 5, y + 2, 3, 3, h, c, { so: 0 }), B(x + 2, y + d - 5, 3, 3, h, c, { so: 0 }), B(x + w - 5, y + d - 5, 3, 3, h, c, { so: 0 })];
  const desk = (x, y, w, d, top) => [...legs(x, y, w, d, 20, METAL), B(x, y, w, d, 3, top || W, { z: 20, so: .12, r: 2 })];
  const monitor = (x, y, scr) => [B(x + 13, y + 3, 4, 3, 6, METAL, { z: 23 }), B(x, y, 30, 3, 18, '#1F2430', { z: 28, f: scr || SCREEN, r: 1 })];
  const chair = (cx, cy, c) => [B(cx - 2, cy - 2, 4, 4, 10, METAL, { so: 0 }), B(cx - 9, cy - 9, 18, 18, 3, c, { z: 10, r: 6 }), B(cx - 9, cy + 7, 18, 3, 16, c, { z: 13, r: 3 })];
  const sofa = (x, y, w, c, cu) => [B(x, y + 10, w, 34, 9, c, { r: 5 }), B(x + 5, y + 12, w - 10, 30, 5, cu, { z: 9, r: 7 }), B(x, y, w, 10, 30, c, { r: 5 }), B(x - 7, y + 4, 7, 40, 20, c, { r: 4 }), B(x + w, y + 4, 7, 40, 20, c, { r: 4 })];
  const boxes = [
    // glass partitions with doorways
    glass(10, 251, 110, 4), glass(160, 251, 40, 4), glass(240, 251, 120, 4), glass(420, 251, 150, 4), glass(640, 251, 70, 4), glass(760, 251, 70, 4),
    glass(202, 12, 4, 140), glass(400, 12, 4, 140), glass(658, 12, 4, 140), glass(222, 300, 4, 200), glass(610, 300, 4, 200),
    // owner: desk, laptop, chair, bookshelf
    ...desk(40, 52, 112, 46, OAK), B(80, 60, 30, 20, 2, '#C9CDD4', { z: 23, r: 2 }), B(80, 58, 30, 2, 16, '#C9CDD4', { z: 25, f: SCREEN, r: 1 }),
    ...chair(96, 120, CH),
    B(150, 4, 44, 18, 62, WOOD2, { so: .08 }), ...[0, 22, 44].map((z) => B(150, 4, 44, 18, 2, sh(WOOD2, .9), { z, so: 0 })),
    ...[2, 24].flatMap((z, j) => ['#C0504D', '#4F81BD', '#9BBB59', '#F2C14E'].map((c, i) => B(154 + i * 9, 8, 7, 12, 14 - ((i + j) % 2) * 3, c, { z, so: 0, r: 1 }))),
    // meeting room: one long table, six chairs, a screen on the wall
    B(262, 92, 80, 64, 3, '#FFFFFF', { z: 20, so: .12, r: 14 }), B(296, 118, 12, 12, 20, METAL, { so: .08 }),
    ...[268, 302, 336].map((x) => B(x - 8, 70, 16, 14, 14, '#64748B', { r: 5 })),
    ...[268, 302, 336].map((x) => B(x - 8, 164, 16, 14, 14, '#64748B', { r: 5 })),
    B(262, 4, 80, 3, 38, '#1F2430', { z: 16, f: 'linear-gradient(160deg, #0E7490, #164E63)', r: 1 }),
    // marketing: three desks set on a diagonal, so the three name tags never sit on each other
    ...[[410, 34], [552, 4], [530, 148]].flatMap(([x, y], i) => [...desk(x, y, 60, 34), ...monitor(x + 15, y + 4, i === 1 ? 'linear-gradient(#2B2F3A 0 30%, #0EA5E9 30% 42%, #2B2F3A 42% 50%, #F472B6 50% 62%, #2B2F3A 62%)' : undefined), ...chair(x + 30, y + 56, ['#D9467A', '#0EA5E9', '#F59E0B'][i])]),
    // phones: two desks, also stepped
    ...[[672, 30], [762, 120]].flatMap(([x, y]) => [...desk(x, y, 62, 36), ...monitor(x + 16, y + 4), ...chair(x + 31, y + 56, '#3B82F6')]),
    // front desk: counter, sofa for waiting clients
    B(30, 330, 160, 28, 26, W, { f: 'repeating-linear-gradient(90deg, #CFA373 0 7px, #B98B5E 7px 9px)', s: 'repeating-linear-gradient(0deg, #D8AE80 0 7px, #C29567 7px 9px)' }), B(26, 326, 168, 36, 3, '#2F3440', { z: 26, r: 3 }),
    B(140, 334, 22, 14, 3, '#3B3F4A', { z: 29, r: 2 }), B(140, 334, 22, 2, 12, '#1F2430', { z: 29, f: SCREEN }),
    ...sofa(36, 470, 120, SAGE, '#A9C4B2'),
  ];
  if (R) {
    [[262, 300], [372, 300], [482, 300], [302, 430], [432, 430]].forEach(([x, y]) => {
      boxes.push(B(x + 22, y + 17, 6, 6, 20, '#3F4552'), B(x, y, 50, 40, 3, OAK, { z: 20, so: .12, r: 8 }), B(x + 20, y + 4, 4, 4, 8, '#9BC5E8', { z: 23, r: 2 }));
      [[x - 18], [x + 52]].forEach(([cx]) => boxes.push(B(cx, y + 10, 16, 18, 3, CH, { z: 12, r: 3 }), B(cx + 6, y + 16, 4, 4, 12, '#3F4552', { so: .06 })));
    });
    boxes.push(B(800, 290, 30, 180, 30, '#B4BCC6', { f: 'linear-gradient(90deg, #9AA3AF, #B4BCC6)' }), B(640, 290, 40, 44, 74, '#E5E7EB'), B(650, 480, 36, 36, 22, '#D7B98A'));
  } else {
    const T = String(opts.trade || 'NAIL').toUpperCase();
    const MIRROR = 'linear-gradient(160deg, #E6F0F8, #B9CCDD 55%, #E9F1F7)';
    if (T === 'HAIR') {
      // three styling stations (counter, mirror, chair), two backwash basins, a product wall
      [252, 362, 472].forEach((x) => {
        boxes.push(B(x + 4, 290, 58, 12, 22, W, { r: 2 }), B(x + 14, 290, 38, 3, 44, '#CBD5E1', { z: 22, f: MIRROR, r: 2 }),
          B(x + 8, 292, 6, 6, 5, '#E06D94', { z: 22, r: 2 }), B(x + 50, 292, 6, 6, 7, '#8B6CF0', { z: 22, r: 2 }),
          B(x + 29, 334, 8, 8, 8, METAL, { so: .08 }), B(x + 21, 324, 24, 24, 6, CH, { z: 8, r: 9 }), B(x + 21, 346, 24, 5, 20, CH, { z: 12, r: 4 }));
      });
      [292, 412].forEach((x) => { boxes.push(B(x + 10, 446, 36, 20, 24, '#F3F4F6', { r: 4 }), B(x + 15, 448, 26, 14, 3, '#94A3B8', { z: 24, r: 7 }), B(x + 4, 468, 48, 30, 12, CH, { r: 6 }), B(x + 4, 492, 48, 6, 24, CH, { r: 4 })); });
      boxes.push(B(560, 430, 34, 70, 50, '#F5F0E8', { r: 3, s: 'repeating-linear-gradient(0deg, #2F3440 0 10px, #F5F0E8 10px 13px, #C08A4E 13px 23px, #F5F0E8 23px 26px)' }));
    } else if (T === 'SPA' || T === 'MASSAGE' || T === 'LASH') {
      // three treatment beds with pillow and towel, two loungers, a towel cabinet (lash: a lamp by each bed)
      const SHEET = T === 'LASH' ? '#FCE7F3' : '#FFFFFF';
      [252, 362, 472].forEach((x) => {
        boxes.push(B(x - 2, 296, 70, 34, 20, SHEET, { r: 6, f: 'linear-gradient(#E5E7EB, #CBD5E1)', s: 'linear-gradient(90deg, #CBD5E1, #E5E7EB)' }),
          B(x + 2, 300, 14, 26, 6, '#F1F5F9', { z: 20, r: 6 }), B(x + 40, 298, 24, 30, 3, T === 'MASSAGE' ? '#A7C4B5' : '#C7D2FE', { z: 20, r: 3 }));
        if (T === 'LASH') boxes.push(B(x + 4, 340, 3, 3, 48, METAL, { so: .06 }), B(x - 2, 334, 16, 16, 3, '#F9FAFB', { z: 48, r: 8 }));
        else boxes.push(B(x + 66, 302, 14, 14, 18, OAK, { r: 3 }), B(x + 69, 305, 6, 6, 6, '#F2C14E', { z: 18, r: 3 }));
      });
      [292, 412].forEach((x) => { boxes.push(B(x, 456, 56, 32, 12, SAGE, { r: 8 }), B(x + 4, 458, 48, 28, 5, '#A9C4B2', { z: 12, r: 10 }), B(x, 456, 12, 32, 26, SAGE, { r: 6 })); });
      boxes.push(B(560, 430, 34, 70, 50, '#F8F5EF', { r: 3, s: 'repeating-linear-gradient(0deg, #FFFFFF 0 7px, #E9E1D4 7px 9px, #D8C7AE 9px 16px, #E9E1D4 16px 18px)' }));
    } else if (T === 'DENTAL') {
      // three dental chairs with a lamp each, a waiting bench, a supply cabinet
      [252, 362, 472].forEach((x) => {
        boxes.push(B(x + 22, 306, 22, 22, 10, METAL, { so: .1 }), B(x + 2, 306, 62, 24, 8, '#7DD3FC', { z: 10, r: 8 }), B(x + 2, 306, 14, 24, 14, '#38BDF8', { z: 12, r: 6 }),
          B(x + 66, 296, 3, 3, 50, METAL, { so: 0 }), B(x + 40, 294, 26, 10, 4, '#F8FAFC', { z: 50, r: 4 }),
          B(x + 52, 336, 18, 12, 3, '#E5E7EB', { z: 22, r: 2 }), B(x + 58, 340, 4, 4, 22, METAL, { so: 0 }));
      });
      [292, 412].forEach((x) => { boxes.push(B(x, 460, 60, 24, 12, '#94A3B8', { r: 6 }), B(x, 478, 60, 6, 24, '#94A3B8', { r: 4 })); });
      boxes.push(B(560, 430, 34, 70, 50, '#FFFFFF', { r: 3, s: 'repeating-linear-gradient(0deg, #FFFFFF 0 14px, #BAE6FD 14px 16px)' }));
    } else if (T === 'REAL_ESTATE' || T === 'SERVICE') {
      // three consult desks with two chairs each, two sofas, a brochure rack
      [252, 362, 472].forEach((x) => {
        boxes.push(...desk(x, 296, 64, 34), B(x + 18, 300, 30, 20, 2, '#C9CDD4', { z: 23, r: 2 }), B(x + 18, 298, 30, 2, 16, '#C9CDD4', { z: 25, f: SCREEN, r: 1 }),
          ...chair(x + 20, 350, LAV), ...chair(x + 46, 350, LAV));
      });
      [292, 412].forEach((x) => { boxes.push(...sofa(x, 450, 56, SAGE, '#A9C4B2')); });
      boxes.push(B(560, 430, 34, 70, 50, '#F1F5F9', { r: 3, s: 'repeating-linear-gradient(0deg, #F1F5F9 0 8px, #7DA7F0 8px 18px, #F1F5F9 18px 22px, #F2C14E 22px 32px)' }));
    } else {
      // three manicure tables, two pedicure chairs, a polish wall — with floor left between them
      [252, 362, 472].forEach((x) => {
        boxes.push(...legs(x, 300, 64, 34, 20, METAL), B(x, 300, 64, 34, 3, '#FFFFFF', { z: 20, so: .12, r: 3 }),
          B(x + 6, 305, 4, 4, 7, '#E06D94', { z: 23, r: 2 }), B(x + 12, 305, 4, 4, 7, '#8B6CF0', { z: 23, r: 2 }),
          B(x + 24, 279, 16, 16, 3, CH, { z: 9, r: 8 }), B(x + 30, 285, 4, 4, 9, METAL, { so: 0 }),
          B(x + 18, 346, 30, 24, 12, LAV, { r: 6 }), B(x + 18, 366, 30, 6, 26, sh(LAV, .94), { r: 4 }));
      });
      [292, 412].forEach((x) => { boxes.push(B(x, 450, 56, 46, 14, '#A39DB8', { r: 6 }), B(x + 5, 458, 46, 36, 10, LAV, { z: 14, r: 8 }), B(x + 5, 450, 46, 8, 36, LAV, { z: 14, r: 6 }), B(x + 12, 502, 30, 14, 7, '#FFFFFF', { r: 7, t: 'radial-gradient(ellipse at 50% 50%, #BFE3F0 0 60%, #FFFFFF 62%)' })); });
      boxes.push(B(560, 430, 34, 70, 50, '#F6E9F0', { r: 3, s: 'repeating-linear-gradient(0deg, #E06D94 0 6px, #F6E9F0 6px 10px, #8B6CF0 10px 16px, #F6E9F0 16px 20px, #E8A33D 20px 26px, #F6E9F0 26px 32px)' }));
    }
    // stock: one shelf, one cabinet, a few boxes
    const COLS = ['#E06D94', '#7DA7F0', '#F2C14E', '#9BC98A'];
    boxes.push(...[[800, 290], [826, 290], [800, 470], [826, 470]].map(([x, y]) => B(x, y, 3, 3, 64, METAL, { so: 0 })), ...[2, 30, 58].map((z) => B(800, 290, 30, 184, 2, '#CDD2DA', { z, so: z ? 0 : .10 })));
    [4, 32].forEach((z, j) => [300, 344, 388, 432].forEach((y, i) => { if ((i + j) % 3 !== 2) boxes.push(B(804, y, 22, 26, 14, COLS[(i + j) % 4], { z, so: 0, r: 2 })); }));
    boxes.push(B(640, 290, 40, 36, 36, '#4A4F5C', { r: 3 }), B(650, 486, 38, 34, 22, '#D7B98A'), B(656, 492, 26, 22, 12, '#E2C79E', { z: 22 }));
  }
  const plants = [{ x: 16, y: 236 }, { x: 822, y: 236 }, { x: 214, y: 540 }];

  // ------------------------------------------------------------ projection
  const proj = (x, y, z) => { const X = x - CX, Y = y - CY; const x1 = .70711 * (X + Y), y1 = .70711 * (Y - X); return { sx: Math.round(480 + K * x1), sy: Math.round(CYS + K * (y1 * .58779 - (z || 0) * .80902)) }; };
  const at = (x, y, z, extra) => { const q = proj(x, y, z); return 'position: absolute; left: ' + q.sx + 'px; top: ' + q.sy + 'px; z-index: ' + Math.round(x + y + (z || 0)) + ';' + (extra || ''); };
  const signs = rooms.map((r) => ({ n: r.n || '', t: r.t, c: r.k, pos: at(r.x + r.w / 2, r.y + r.h - 14, 0, ' z-index: 1500') }));

  // ------------------------------------------------------------ people (smaller)
  const bub = 'border-radius: 8px; padding: 3px 7px; font-size: 10px; font-weight: 600; white-space: nowrap; box-shadow: 0 2px 8px rgba(16,24,40,.16);';
  const ai = (o) => ({ ai: true, z: 0, anim: 'none', bob: 'bob 2.6s ease-in-out infinite', hs: 19, hairW: 7, bw: 23, bh: 19, skin: '#F2CBA8', legs: true, bubble: '', bst: bub + ' background: #fff; color: #1F2430', ground: 'position: absolute; left: -13px; top: -7px; width: 26px; height: 14px; box-sizing: border-box; border-radius: 50%; border: 2px solid ' + o.body + '; background: rgba(255,255,255,.35); box-shadow: 0 0 6px ' + o.body + '; animation: halo 2.6s ease-in-out infinite', collar: 'position: absolute; left: 50%; top: 0; width: 7px; height: 4px; margin-left: -3.5px; border-radius: 0 0 5px 5px; background: rgba(255,255,255,.85)', ...o });
  const hu = (o) => ai({ ai: false, bob: 'bob 3.4s ease-in-out infinite', hs: 14, hairW: 5, bw: 18, bh: 14, skin: '#EBC3A0', hair: '#3A2A22', legs: false, ground: 'position: absolute; left: -8px; top: -4px; width: 16px; height: 8px; border-radius: 50%; background: rgba(30,25,20,.14)', collar: 'display: none', ...o });
  const fin = (p) => { const seated = !p.ai && p.z > 0; const b2 = p.body2 || sh(p.body, .86); const pants = p.pants || '#3F4552'; const arm = (side) => 'position: absolute; ' + side + ': -3px; top: 3px; width: 4px; height: ' + Math.max(8, p.bh - 4) + 'px; border-radius: 3px; background: linear-gradient(' + b2 + ' 0 68%, ' + p.skin + ' 68%); transform-origin: top; transform: rotate(' + (side === 'left' ? (seated ? 28 : 8) : (seated ? -28 : -8)) + 'deg)';
    return { ...p, body2: b2, pants, headBg: 'radial-gradient(circle at 50% 115%, ' + p.skin + ' 0 57%, ' + p.hair + ' 58%)', armL: arm('left'), armR: arm('right'), lapSt: seated ? 'width: ' + (p.bw + 3) + 'px; height: 5px; margin-top: -2px; border-radius: 3px; background: ' + pants : 'display: none', legW: seated ? 4 : (p.ai ? 6 : 5), legH: seated ? 5 : 7, pos: at(p.x, p.y, p.z, p.anim !== 'none' ? ' animation: ' + p.anim : ''), bst: p.bst + '; display: ' + (p.bubble ? 'block' : 'none'), tst: 'display: ' + (p.tag ? 'flex' : 'none') + '; align-items: center; gap: 4px; font-size: 9px; font-weight: 700; background: rgba(255,255,255,.95); color: #1F2430; padding: 2px 6px 2px 4px; border-radius: 7px; white-space: nowrap; box-shadow: 0 1px 2px rgba(16,24,40,.14), 0 2px 8px rgba(16,24,40,.08)', lst: 'display: ' + ((p.legs || seated) ? 'flex' : 'none') + '; gap: ' + (seated ? 3 : 4) + 'px' + (seated ? '; transform: translateX(-3px)' : '') }; };
  const STAFF = '#6B7280';
  const people = [
    ai({ x: 96, y: 134, body: '#2A9D8F', hair: '#3A2418', key: 'thu', tag: 'Thư · Trợ lý CEO', anim: 'walkT 16s ease-in-out infinite' }),
    ai({ x: 236, y: 132, body: '#64748B', hair: '#3A2418', key: 'tu', tag: 'Tú · Báo cáo' }),
    ai({ x: 440, y: 100, body: '#D9467A', hair: '#6B3A26', key: 'may', tag: 'Mây · Viết bài', anim: 'walkM 16s 8s ease-in-out infinite' }),
    ai({ x: 582, y: 70, body: '#0EA5E9', hair: '#2B1E1A', key: 'ngoc', tag: 'Ngọc · Ảnh, video' }),
    ai({ x: 560, y: 214, body: '#F59E0B', hair: '#4A2C1F', key: 'khoa', tag: 'Khoa · Quảng cáo' }),
    ai({ x: 703, y: 98, body: '#3B82F6', hair: '#4A2C1F', key: 'ha', tag: 'Hà · Tổng đài' }),
    ai({ x: 793, y: 188, body: '#E07B39', hair: '#5A3524', key: 'vy', tag: 'Vy · CSKH' }),
    ai({ x: 110, y: 282, body: '#7A5AF8', hair: '#2B1E1A', key: 'lan', tag: R ? 'Lan · Đặt bàn' : 'Lan · Tiếp đón', legs: false }),
    ai({ x: 560, y: 380, body: '#4F46E5', hair: '#2B1E1A', key: 'nam', tag: R ? 'Nam · Xếp bàn' : 'Nam · Lịch, chia tua' }),
    ai({ x: 720, y: 400, body: '#10A37F', hair: '#2E2A26', key: 'kim', tag: R ? 'Kim · Bếp, nguyên liệu' : 'Kim · Vật tư' }),
    hu({ x: 70, y: 486, z: 14, body: '#E3C3D0' }),
    hu({ x: 190, y: 600, body: '#AEB6C4', legs: true, tag: R ? 'Khách đặt bàn' : 'Khách mới', anim: 'walkB 9s ease-in-out infinite', bob: 'bob .45s ease-in-out infinite' }),
  ];
  if (R) {
    people.push(hu({ x: 252, y: 324, z: 12, body: '#E3C3D0' }), hu({ x: 422, y: 324, z: 12, body: '#C6D3E6' }), hu({ x: 422, y: 454, z: 12, body: '#E6D7AE', hair: '#8A5A3B' }), hu({ x: 520, y: 330, body: STAFF, legs: true }));
  } else {
    const T = String(opts.trade || 'NAIL').toUpperCase();
    if (T === 'HAIR') {
      // a stylist behind each chair, two clients in chairs, one at the basin
      [252, 362, 472].forEach((x, i) => people.push(hu({ x: x + 52, y: 340, body: STAFF, legs: true, hair: i === 1 ? '#6B3A26' : '#3A2A22' })));
      [252, 472].forEach((x, i) => people.push(hu({ x: x + 33, y: 336, z: 14, body: ['#E3C3D0', '#E6D7AE'][i] })));
      people.push(hu({ x: 320, y: 480, z: 12, body: '#CBE0D2' }));
    } else if (T === 'SPA' || T === 'MASSAGE' || T === 'LASH' || T === 'DENTAL') {
      // one therapist / doctor beside each bed or chair, two clients resting
      [252, 362, 472].forEach((x, i) => people.push(hu({ x: x + 32, y: 346, body: T === 'DENTAL' ? '#60A5FA' : STAFF, legs: true, hair: i === 1 ? '#6B3A26' : '#3A2A22' })));
      [252, 472].forEach((x, i) => people.push(hu({ x: x + 22, y: 314, z: T === 'DENTAL' ? 18 : 20, body: ['#E3C3D0', '#E6D7AE'][i] })));
      people.push(hu({ x: 320, y: 470, z: T === 'DENTAL' ? 12 : 14, body: '#CBE0D2' }));
    } else if (T === 'REAL_ESTATE' || T === 'SERVICE') {
      [252, 362, 472].forEach((x, i) => people.push(hu({ x: x + 32, y: 287, body: STAFF, hair: i === 1 ? '#6B3A26' : '#3A2A22' })));
      [252, 472].forEach((x, i) => people.push(hu({ x: x + 20, y: 350, z: 13, body: ['#E3C3D0', '#E6D7AE'][i] })));
      people.push(hu({ x: 320, y: 470, z: 14, body: '#CBE0D2' }));
    } else {
      [252, 362, 472].forEach((x, i) => people.push(hu({ x: x + 32, y: 287, body: STAFF, hair: i === 1 ? '#6B3A26' : '#3A2A22' })));
      [252, 472].forEach((x, i) => people.push(hu({ x: x + 33, y: 356, z: 14, body: ['#E3C3D0', '#E6D7AE'][i] })));
      people.push(hu({ x: 320, y: 470, z: 22, body: '#CBE0D2' }));
    }
  }
  const acts = {
    thu: 'Gom việc chờ duyệt', tu: 'Tổng hợp báo cáo tuần', may: 'Viết bài tuần này', ngoc: 'Dựng video từ ảnh tiệm',
    khoa: 'Theo dõi quảng cáo', ha: 'Trực tổng đài', vy: 'Trả lời tin nhắn', lan: R ? 'Xếp bàn cho khách' : 'Đón khách, thu tiền',
    nam: R ? 'Sắp xếp bàn' : 'Xếp lịch, chia tua', kim: R ? 'Kiểm nguyên liệu' : 'Kiểm kho vật tư',
  };
  // a document carried from marketing to the owner's desk, and a call from the front desk to the phones
  const couriers = [
    { from: [440, 100, 40], key: 'docMO', icon: 'doc', c: '#D9467A', delay: 0 },
    { from: [110, 282, 40], key: 'docLH', icon: 'chat', c: '#3B82F6', delay: 3 },
  ];
  // the meeting room's wall screen
  const screen = proj(302, 6, 46);
  return {
    acts, couriers, screen,
    R, rooms, rugs, boxes, plants, steps, signs, people, fin, proj, at, bub,
    pill: 'padding: 2px 8px; border-radius: 7px; font-size: 9px; font-weight: 700; white-space: nowrap;',
    floor: { w: FW, d: FD, left: 480 - CX, top: CYS - CY, k: K, wall: WALL },
    windowsBack: [], windowsSide: [60], sign: { x: 230, w: 200 },
    pins: { owner: [40, 40, 30], stock: [740, 470, 40], ha: [703, 98] },
  };
}



/** "a: b; c: d" → a React style object (the mockup writes its styles as strings). */
export function css(s: string): Record<string, string> {
  const out: Record<string, string> = {};
  let depth = 0, cur = '';
  const parts: string[] = [];
  for (const ch of String(s || '')) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ';' && depth === 0) { parts.push(cur); cur = ''; } else cur += ch;
  }
  parts.push(cur);
  for (const p of parts) {
    const i = p.indexOf(':');
    if (i < 0) continue;
    const k = p.slice(0, i).trim();
    const v = p.slice(i + 1).trim();
    if (!k) continue;
    const key = k.startsWith('--') ? k : k.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    out[key] = v;
  }
  return out;
}
