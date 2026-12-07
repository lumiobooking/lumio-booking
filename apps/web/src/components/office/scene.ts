/* eslint-disable */
// @ts-nocheck
/**
 * The office scene's geometry, ported line for line from the approved mockup
 * (Văn phòng AI › Bản đồ, Office.dc.html, 2026-12-07) so the live screen and
 * the mockup are the same picture. Pure: no React, no data fetching. The
 * live parts (who is where, tags, counts) are applied in OfficeScene.tsx.
 *
 * Coordinates are the mockup's floor plan (720 × 520) and its projection to
 * the 960 × 712 stage; see proj().
 */

export interface SceneOpts { industry: 'nail' | 'restaurant' }

export function buildScene(opts: SceneOpts) {
    const ind = opts.industry === 'restaurant' ? 'restaurant' : 'nail';
    const R = ind === 'restaurant';
    const sh = (hex, k) => { if (hex[0] !== '#') return hex; const n = parseInt(hex.slice(1), 16); const c = (v) => Math.max(0, Math.min(255, Math.round(v * k))); return 'rgb(' + c(n >> 16) + ',' + c((n >> 8) & 255) + ',' + c(n & 255) + ')'; };
    const B = (x, y, w, d, h, c, o) => { o = o || {}; const z = o.z || 0; return { x, y, w, d, h, zt: z + h, t: o.t || c, f: o.f || sh(c, .8), s: o.s || sh(c, .9), r: o.r == null ? 2 : o.r, sx: x + 4, sy: y + 6, so: o.so == null ? (z ? 0 : .13) : o.so, edge: o.edge || sh(c, .86) }; };
    const bx = (x, y, w, d, h, c, z, r, side) => B(x, y, w, d, h, c, { z, r, s: side });
    const glass = (x, y, w, d) => ({ x, y, w, d, h: 34, zt: 34, t: '#FFFFFF', f: 'rgba(214,230,242,.42)', s: 'rgba(226,238,247,.46)', r: 1, sx: x, sy: y, so: 0, edge: '#D5DEE8' });
    const W = '#FAFAF8', OAK = '#D2A679', CH = '#3B3F4A', SAGE = '#8FAE9B', LAV = '#B7A8D9', DARK = '#2B2F3A';
    const grid = 'linear-gradient(rgba(0,0,0,.035) 1px, transparent 1px), linear-gradient(90deg, rgba(0,0,0,.035) 1px, transparent 1px)';
    const plank = 'repeating-linear-gradient(0deg, rgba(120,84,40,.09) 0 1px, transparent 1px 18px)';
    const rooms = [
      { x: 0, y: 0, w: 232, h: 240, c: '#EFE2CC', b: '#E2CFB0', pat: plank, t: 'PHÒNG CHỦ', k: '#C08A4E' },
      { x: 240, y: 0, w: 242, h: 240, c: '#F8E6EE', b: '#EBCAD8', pat: 'none', t: 'MARKETING', k: '#D9467A' },
      { x: 490, y: 0, w: 230, h: 240, c: '#E4EDF9', b: '#C9DAF1', pat: 'none', t: 'TỔNG ĐÀI · CSKH', k: '#3B82F6' },
      { x: 0, y: 250, w: 232, h: 270, c: '#F5F2ED', b: '#E4DDD2', pat: grid, t: R ? 'ĐÓN KHÁCH · THU NGÂN' : 'LỄ TÂN', k: '#7A5AF8' },
      { x: 240, y: 250, w: 322, h: 270, c: R ? '#F4ECE1' : '#F4F0F8', b: R ? '#E6D6C0' : '#E1D8EE', pat: R ? plank : grid, t: R ? 'PHÒNG ĂN' : 'KHU LÀM MÓNG', k: R ? '#B7791F' : '#9B7FE0' },
      { x: 570, y: 250, w: 150, h: 270, c: R ? '#E9ECEF' : '#E8EBEF', b: '#D5DAE1', pat: grid, t: R ? 'BẾP · KHO' : 'KHO', k: '#10A37F' }
    ].map(r => ({ ...r, pat: r.pat === 'none' ? 'none' : r.pat }));
    rooms.forEach(r => { r.size = r.pat === grid ? '30px 30px' : 'auto'; });
    const ORDER = [6, 1, 2, 3, 4, 5];
    const hexA = (h, a) => { const n = parseInt(h.slice(1), 16); return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')'; };
    rooms.forEach((r, i) => { r.n = ORDER[i]; r.delay = (r.n - 1) * (14 / 6); r.glow = hexA(r.k, .16); });
    const STEPTXT = {
      1: ['Kéo khách mới', 'Mây viết bài, Ngọc dựng video, Khoa chạy quảng cáo'],
      2: [R ? 'AI nhận đặt bàn' : 'AI nhận lịch', 'Hà, Vy trả lời chat, nghe gọi 24/7'],
      3: ['Đón khách', R ? 'Lan xếp bàn, thu tiền' : 'Lan check-in, thu tiền'],
      4: [R ? 'Phục vụ món' : 'Làm dịch vụ', R ? 'Nhân viên phục vụ tại bàn' : 'Thợ làm móng cho khách'],
      5: [R ? 'Bếp và kho' : 'Kho tự trừ', R ? 'Báo nguyên liệu sắp hết' : 'Trừ vật tư, báo sắp hết'],
      6: ['Chủ duyệt', 'Duyệt việc, báo cáo 8h sáng']
    };
    const steps = [1, 2, 3, 4, 5, 6].map(n => { const r = rooms.find(x => x.n === n); return { n, c: r.k, delay: r.delay, title: STEPTXT[n][0], desc: STEPTXT[n][1] }; });
    const rugs = [ { x: 30, y: 150, w: 170, h: 70, c: '#D8BE97', e: '#E3CDAA' }, { x: 260, y: 150, w: 200, h: 70, c: '#EDCFDC', e: '#F2DBE5' } ];
    const METAL = '#9CA3AF', WOOD2 = '#B88A5C', SCREEN = 'linear-gradient(160deg, #6D9BF1, #2C3E73)';
    const legs = (x, y, w, d, h, c) => [B(x + 2, y + 2, 4, 4, h, c, { so: 0 }), B(x + w - 6, y + 2, 4, 4, h, c, { so: 0 }), B(x + 2, y + d - 6, 4, 4, h, c, { so: 0 }), B(x + w - 6, y + d - 6, 4, 4, h, c, { so: 0 })];
    const desk = (x, y, w, d, top) => [...legs(x, y, w, d, 22, METAL), B(x + w - 32, y + 4, 28, d - 8, 22, '#E9E6E0', { so: 0 }), B(x, y, w, d, 3, top || W, { z: 22, so: .15, r: 2 })];
    const monitor = (x, y, scr) => [B(x + 17, y + 3, 6, 4, 8, METAL, { z: 25 }), B(x + 10, y + 5, 20, 8, 1, METAL, { z: 25 }), B(x, y, 40, 3, 24, '#1F2430', { z: 31, f: scr || SCREEN, r: 1 }), B(x + 6, y + 16, 28, 9, 1, '#E5E7EB', { z: 25, r: 2 })];
    const chair = (cx, cy, c) => [B(cx - 9, cy - 9, 18, 18, 2, '#2B2F3A', { r: 9 }), B(cx - 2, cy - 2, 4, 4, 11, METAL, { so: 0 }), B(cx - 11, cy - 11, 22, 22, 4, c, { z: 11, r: 6 }), B(cx - 11, cy + 9, 22, 4, 20, c, { z: 15, r: 3 })];
    const sofa = (x, y, w, c, cu) => [B(x, y + 12, w, 42, 10, c, { r: 5 }), B(x + 6, y + 14, w / 2 - 8, 38, 6, cu, { z: 10, r: 7 }), B(x + w / 2 + 2, y + 14, w / 2 - 8, 38, 6, cu, { z: 10, r: 7 }), B(x, y, w, 12, 38, c, { r: 5 }), B(x - 8, y + 4, 8, 50, 24, c, { r: 4 }), B(x + w, y + 4, 8, 50, 24, c, { r: 4 })];
    const boxes = [
      glass(10, 243, 140, 4), glass(190, 243, 210, 4), glass(440, 243, 120, 4), glass(600, 243, 110, 4),
      glass(234, 10, 4, 150), glass(484, 10, 4, 150), glass(234, 330, 4, 180), glass(564, 330, 4, 180),
      B(44, 50, 34, 48, 22, WOOD2, { so: 0 }), B(152, 50, 34, 48, 22, WOOD2, { so: 0 }), B(78, 52, 74, 4, 18, WOOD2, { z: 4, so: 0 }), B(40, 46, 150, 56, 4, OAK, { z: 22, so: .16, r: 2 }),
      B(60, 56, 34, 24, 5, '#F59E0B', { z: 26, r: 2 }), B(128, 66, 32, 20, 2, '#C9CDD4', { z: 26, r: 2 }), B(128, 64, 32, 2, 18, '#C9CDD4', { z: 28, f: SCREEN, r: 1 }),
      ...chair(115, 124, CH),
      B(176, 4, 4, 22, 72, WOOD2, { so: .1 }), B(222, 4, 4, 22, 72, WOOD2, { so: 0 }), ...[0, 24, 48, 70].map(z => B(176, 4, 50, 22, 2, WOOD2, { z, so: 0 })),
      ...[2, 26, 50].flatMap((z, j) => ['#C0504D', '#4F81BD', '#9BBB59', '#F2C14E', '#8064A2'].slice(j, j + 4).map((c, i) => B(182 + i * 9, 8, 7, 14, 16 - (i % 2) * 3, c, { z, so: 0, r: 1 }))),
      ...desk(256, 40, 68, 48), ...monitor(270, 44), ...chair(290, 114, '#D9467A'),
      ...desk(332, 40, 70, 48), ...monitor(346, 44, 'linear-gradient(#2B2F3A 0 30%, #0EA5E9 30% 42%, #2B2F3A 42% 50%, #F472B6 50% 62%, #2B2F3A 62% 70%, #FBBF24 70% 82%, #2B2F3A 82%)'), ...chair(367, 114, '#0EA5E9'),
      ...desk(410, 40, 66, 48), ...monitor(422, 44, 'linear-gradient(90deg, #1F2430 0 12%, #10A37F 12% 22%, #1F2430 22% 34%, #10A37F 34% 44%, #1F2430 44% 56%, #34D399 56% 70%, #1F2430 70% 80%, #34D399 80% 92%, #1F2430 92%)'), ...chair(443, 114, '#F59E0B'),
      B(452, 176, 16, 16, 2, '#374151', { r: 8 }), B(458, 182, 3, 3, 52, '#4B5563', { so: 0 }), B(452, 178, 14, 8, 8, '#1F2430', { z: 52, r: 2 }),
      ...desk(510, 44, 96, 50), ...desk(616, 44, 96, 50), ...monitor(538, 48), ...monitor(644, 48), ...chair(559, 118, '#3B82F6'), ...chair(663, 118, '#3B82F6'),
      B(26, 286, 180, 38, 31, W, { f: 'repeating-linear-gradient(90deg, #CFA373 0 7px, #B98B5E 7px 9px)', s: 'repeating-linear-gradient(0deg, #D8AE80 0 7px, #C29567 7px 9px)' }), B(22, 282, 188, 46, 3, '#2F3440', { z: 31, r: 3 }),
      B(150, 290, 26, 18, 4, '#3B3F4A', { z: 34, r: 2 }), B(150, 290, 26, 2, 14, '#1F2430', { z: 34, f: SCREEN }),
      ...sofa(26, 424, 140, SAGE, '#A9C4B2')
    ];
    if (R) {
      [[270, 290], [380, 290], [490, 290], [270, 410], [380, 410]].forEach(([x, y]) => {
        boxes.push(B(x + 26, y + 21, 8, 8, 22, '#3F4552'), B(x + 18, y + 13, 24, 24, 2, '#3F4552', { r: 12 }), B(x, y, 60, 50, 3, OAK, { z: 22, so: .15, r: 8 }),
          B(x + 8, y + 10, 14, 14, 1, '#FFFFFF', { z: 25, r: 7 }), B(x + 38, y + 26, 14, 14, 1, '#FFFFFF', { z: 25, r: 7 }), B(x + 27, y + 4, 4, 4, 9, '#9BC5E8', { z: 25, r: 2 }));
        [[x - 22, 'l'], [x + 64, 'r']].forEach(([cx, sd]) => { boxes.push(B(cx + 8, y + 18, 4, 4, 13, '#3F4552', { so: .1 }), B(cx, y + 12, 18, 20, 3, CH, { z: 13, r: 3 }), B(sd === 'l' ? cx : cx + 15, y + 12, 3, 20, 20, CH, { z: 16, r: 2 })); });
      });
      boxes.push(B(586, 270, 34, 200, 34, '#B4BCC6', { f: 'linear-gradient(90deg, #9AA3AF, #B4BCC6)' }), B(586, 300, 34, 40, 1, '#1F2430', { z: 34, t: 'radial-gradient(circle at 30% 30%, #4B5563 0 5px, transparent 6px), radial-gradient(circle at 70% 70%, #4B5563 0 5px, transparent 6px), #1F2430' }),
        B(586, 360, 34, 40, 1, '#1F2430', { z: 34, t: 'radial-gradient(circle at 30% 30%, #4B5563 0 5px, transparent 6px), radial-gradient(circle at 70% 70%, #4B5563 0 5px, transparent 6px), #1F2430' }), B(588, 420, 30, 30, 10, '#E5E7EB', { z: 34, r: 2 }),
        B(670, 268, 44, 48, 86, '#E5E7EB', { f: 'linear-gradient(90deg, #E5E7EB 0 48%, #B9BEC6 48% 52%, #E5E7EB 52%)' }), B(670, 440, 40, 40, 26, '#D7B98A'), B(676, 446, 28, 28, 14, '#E2C79E', { z: 26 }));
    } else {
      [270, 370, 470].forEach(x => {
        boxes.push(...legs(x, 292, 50, 40, 22, METAL), B(x + 50, 295, 24, 34, 22, '#EDE7F3', { so: 0 }), B(x, 292, 76, 40, 3, '#FFFFFF', { z: 22, so: .15, r: 3 }),
          B(x + 6, 298, 5, 5, 8, '#E06D94', { z: 25, r: 2 }), B(x + 13, 298, 5, 5, 8, '#8B6CF0', { z: 25, r: 2 }), B(x + 20, 298, 5, 5, 8, '#E8A33D', { z: 25, r: 2 }), B(x + 28, 312, 18, 12, 4, '#D9CFE8', { z: 25, r: 5 }),
          B(x + 29, 269, 18, 18, 2, '#2B2F3A', { r: 9 }), B(x + 36, 276, 4, 4, 10, METAL, { so: 0 }), B(x + 28, 268, 20, 18, 4, CH, { z: 10, r: 9 }),
          B(x + 20, 346, 38, 30, 15, LAV, { r: 6 }), B(x + 20, 372, 38, 8, 32, sh(LAV, .94), { r: 4 }), B(x + 15, 350, 5, 28, 22, LAV, { r: 3 }), B(x + 58, 350, 5, 28, 22, LAV, { r: 3 }));
      });
      [272, 372].forEach(x => { boxes.push(B(x, 428, 66, 54, 16, '#A39DB8', { r: 6 }), B(x + 6, 438, 54, 42, 12, LAV, { z: 16, r: 8 }), B(x + 6, 428, 54, 10, 44, LAV, { z: 16, r: 6 }), B(x, 432, 6, 46, 26, '#8F88A8', { z: 16, r: 3 }), B(x + 60, 432, 6, 46, 26, '#8F88A8', { z: 16, r: 3 }), B(x + 14, 486, 38, 18, 9, '#FFFFFF', { r: 9, t: 'radial-gradient(ellipse at 50% 50%, #BFE3F0 0 60%, #FFFFFF 62%)' })); });
      boxes.push(B(488, 420, 40, 80, 58, '#F6E9F0', { r: 3, s: 'repeating-linear-gradient(0deg, #E06D94 0 6px, #F6E9F0 6px 10px, #8B6CF0 10px 16px, #F6E9F0 16px 20px, #E8A33D 20px 26px, #F6E9F0 26px 32px)' }));
      const COLS = ['#E06D94', '#7DA7F0', '#F2C14E', '#9BC98A', '#C9A36B'];
      boxes.push(...[[586, 270], [615, 270], [586, 457], [615, 457]].map(([x, y]) => B(x, y, 3, 3, 74, METAL, { so: 0 })), ...[2, 26, 50, 72].map(z => B(586, 270, 32, 190, 2, '#CDD2DA', { z, so: z ? 0 : .12 })));
      [4, 28, 52].forEach((z, j) => [276, 312, 348, 384, 420].forEach((y, i) => { if ((i + j) % 4 !== 3) boxes.push(B(590, y, 24, 28, 16 - ((i + j) % 2) * 4, COLS[(i + j) % 5], { z, so: 0, r: 2 })); }));
      boxes.push(B(660, 300, 44, 40, 40, '#4A4F5C', { r: 3, f: 'radial-gradient(circle at 50% 45%, #C9A64B 0 5px, #3E4250 6px)' }), B(650, 440, 44, 40, 26, '#D7B98A'), B(656, 446, 32, 28, 14, '#E2C79E', { z: 26 }));
    }
    const plants = [ { x: 18, y: 222 }, { x: 702, y: 222 } ];
    const proj = (x, y, z) => { const X = x - 360, Y = y - 260; const x1 = .70711 * (X + Y), y1 = .70711 * (Y - X); return { sx: Math.round(480 + 1.02 * x1), sy: Math.round(380 + 1.02 * (y1 * .58779 - (z || 0) * .80902)) }; };
    const at = (x, y, z, extra) => { const q = proj(x, y, z); return 'position: absolute; left: ' + q.sx + 'px; top: ' + q.sy + 'px; z-index: ' + Math.round(x + y + (z || 0)) + ';' + (extra || ''); };
    const spots = [[115, 228], [380, 228], [610, 228], [110, 510], [430, 512], [645, 510]];
    const signs = rooms.map((r, i) => ({ n: r.n, t: r.t, c: r.k, pos: at(spots[i][0], spots[i][1], 0, ' z-index: 1500') }));
    const bub = 'border-radius: 8px; padding: 3px 7px; font-size: 10px; font-weight: 600; white-space: nowrap; box-shadow: 0 2px 8px rgba(16,24,40,.16);';
    const eyesBig = 'position: absolute; left: 50%; top: 9px; width: 12px; margin-left: -6px; height: 3px; background: radial-gradient(circle at 1.5px 1.5px, #2B1E1A 1.5px, transparent 2px), radial-gradient(circle at 10.5px 1.5px, #2B1E1A 1.5px, transparent 2px)';
    const eyesSm = 'position: absolute; left: 50%; top: 5px; width: 10px; margin-left: -5px; height: 3px; background: radial-gradient(circle at 1.5px 1.5px, #2B1E1A 1.3px, transparent 1.8px), radial-gradient(circle at 8.5px 1.5px, #2B1E1A 1.3px, transparent 1.8px)';
    const ai = (o) => ({ ai: true, z: 0, anim: 'none', bob: 'bob 2.2s ease-in-out infinite', hs: 22, hairW: 8, bw: 27, bh: 22, skin: '#F2CBA8', legs: true, bubble: '', eyes: 'display: none', bst: bub + ' background: #fff; color: #1F2430', ground: 'position: absolute; left: -16px; top: -9px; width: 32px; height: 18px; box-sizing: border-box; border-radius: 50%; border: 2px solid ' + o.body + '; background: rgba(255,255,255,.35); box-shadow: 0 0 8px ' + o.body + '; animation: halo 2.6s ease-in-out infinite', collar: 'position: absolute; left: 50%; top: 0; width: 9px; height: 5px; margin-left: -4.5px; border-radius: 0 0 6px 6px; background: rgba(255,255,255,.85)', ...o });
    const hu = (o) => ai({ ai: false, bob: 'bob 3.2s ease-in-out infinite', hs: 16, hairW: 6, bw: 20, bh: 16, skin: '#EBC3A0', hair: '#3A2A22', legs: false, eyes: 'display: none', ground: 'position: absolute; left: -10px; top: -5px; width: 20px; height: 10px; border-radius: 50%; background: rgba(30,25,20,.16)', collar: 'display: none', ...o });
    const fin = (p) => { const seated = !p.ai && p.z > 0; const b2 = p.body2 || sh(p.body, .86); const pants = p.pants || '#3F4552'; const arm = (side) => 'position: absolute; ' + side + ': -4px; top: 3px; width: 5px; height: ' + Math.max(10, p.bh - 4) + 'px; border-radius: 4px; background: linear-gradient(' + b2 + ' 0 68%, ' + p.skin + ' 68%); transform-origin: top; transform: rotate(' + (side === 'left' ? (seated ? 28 : 8) : (seated ? -28 : -8)) + 'deg)';
      return { ...p, body2: b2, pants, headBg: 'radial-gradient(circle at 50% 115%, ' + p.skin + ' 0 57%, ' + p.hair + ' 58%)', armL: arm('left'), armR: arm('right'), lapSt: seated ? 'width: ' + (p.bw + 4) + 'px; height: 6px; margin-top: -2px; border-radius: 4px; background: ' + pants : 'display: none', legW: seated ? 5 : (p.ai ? 7 : 6), legH: seated ? 6 : 9,  pos: at(p.x, p.y, p.z, p.anim !== 'none' ? ' animation: ' + p.anim : ''), bst: p.bst + '; display: ' + (p.bubble ? 'block' : 'none'), tst: 'display: ' + (p.tag ? 'flex' : 'none') + '; align-items: center; gap: 4px; font-size: 9.5px; font-weight: 700; background: rgba(255,255,255,.95); color: #1F2430; padding: 2px 6px 2px 4px; border-radius: 7px; white-space: nowrap; box-shadow: 0 1px 2px rgba(16,24,40,.14), 0 2px 8px rgba(16,24,40,.08)', lst: 'display: ' + ((p.legs || seated) ? 'flex' : 'none') + '; gap: ' + (seated ? 3 : 5) + 'px' + (seated ? '; transform: translateX(-3px)' : '') }; };
    const STAFF = '#6B7280';
    const people = [
      ai({ x: 70, y: 178, body: '#2A9D8F', hair: '#3A2418', key: 'thu', tag: 'Thư · Trợ lý chủ' }),
      ai({ x: 300, y: 150, body: '#D9467A', hair: '#6B3A26', key: 'may', tag: 'Mây · Viết bài', bubble: '', anim: 'walkA 12s ease-in-out infinite', bob: 'bob .5s ease-in-out infinite' }),
      ai({ x: 365, y: 140, body: '#0EA5E9', hair: '#2B1E1A', key: 'ngoc', tag: 'Ngọc · Ảnh, video' }),
      ai({ x: 455, y: 165, body: '#F59E0B', hair: '#4A2C1F', key: 'khoa', tag: 'Khoa · Quảng cáo' }),
      ai({ x: 268, y: 214, body: '#64748B', hair: '#3A2418', key: 'tu', tag: 'Tú · Báo cáo' }),
      ai({ x: 552, y: 395, body: '#4F46E5', hair: '#2B1E1A', key: 'nam', tag: R ? 'Nam · Xếp bàn' : 'Nam · Lịch, chia tua' }),
      ai({ x: 560, y: 150, body: '#3B82F6', hair: '#4A2C1F', key: 'ha', tag: 'Hà · Tổng đài' }),
      ai({ x: 665, y: 150, body: '#E07B39', hair: '#5A3524', key: 'vy', tag: 'Vy · CSKH' }),
      ai({ x: 218, y: 300, body: '#7A5AF8', hair: '#2B1E1A', key: 'lan', tag: R ? 'Lan · Đặt bàn' : 'Lan · Lễ tân', legs: false }),
      ai({ x: 640, y: 350, body: '#10A37F', hair: '#2E2A26', key: 'kim', tag: 'Kim · Kho', anim: 'walkC 10s ease-in-out infinite', bob: 'bob .9s ease-in-out infinite' }),
      hu({ x: 60, y: 460, z: 16, body: '#E3C3D0' }),
      hu({ x: 150, y: 640, body: '#AEB6C4', legs: true, tag: R ? 'Khách đặt bàn' : 'Khách mới', anim: 'walkB 9s ease-in-out infinite', bob: 'bob .45s ease-in-out infinite' })
    ];
    if (R) {
      people.push(
        hu({ x: 262, y: 326, z: 15, body: '#E3C3D0' }), hu({ x: 342, y: 326, z: 15, body: '#C6D3E6' }),
        hu({ x: 372, y: 326, z: 15, body: '#E6D7AE', hair: '#8A5A3B' }), hu({ x: 452, y: 326, z: 15, body: '#CBE0D2' }),
        hu({ x: 262, y: 446, z: 15, body: '#D9CCEB' }), hu({ x: 342, y: 446, z: 15, body: '#F1D0BE' }),
        hu({ x: 470, y: 400, body: STAFF, legs: true, tag: '', anim: 'walkD 8s ease-in-out infinite', bob: 'bob .5s ease-in-out infinite' }),
        hu({ x: 640, y: 420, body: '#F3F4F6', hair: '#FFFFFF' })
      );
    } else {
      [308, 408, 508].forEach((x, i) => people.push(hu({ x, y: 278, body: STAFF, hair: i === 1 ? '#6B3A26' : '#3A2A22' }), hu({ x: x + 2, y: 362, z: 17, body: ['#E3C3D0', '#C6D3E6', '#E6D7AE'][i], bubble: '' })));
      people.push(hu({ x: 305, y: 456, z: 28, body: '#CBE0D2' }));
    }
    return { R, rooms, rugs, boxes, plants, steps, signs, people, fin, proj, at, pill: 'padding: 2px 8px; border-radius: 7px; font-size: 9.5px; font-weight: 700; white-space: nowrap;', bub };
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
