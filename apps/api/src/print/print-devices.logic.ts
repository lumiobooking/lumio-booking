import { QR_LINE, qrMatrix } from '../common/vietqr';
import { createHash, randomBytes } from 'crypto';

/**
 * One-touch printer setup — the pure parts.
 *
 * A "print device" is a Windows PC at the shop that has the printers. The
 * owner (or Lumio support, from far away) clicks "Add a computer" and gets one
 * line to paste into Windows' Run box. That line downloads a small PowerShell
 * script carrying a one-time code (8 characters, 30 minutes); the script trades
 * the code for the device's own token, installs the agent, starts it with
 * Windows, and reports the printers it found. From then on everything — which
 * printer prints bills, which prints the kitchen tickets, test prints — is set
 * on the web. No Node.js, no config file, no API key to copy.
 *
 * Every device belongs to one tenant; its token is stored hashed and is
 * revocable. A device only ever sees its own tenant's jobs.
 */

export const ROUTE_ANY = '*';
/** `drawer`: a cash drawer is plugged into this printer (RJ11); a cash sale opens it. */
export interface Route { printer?: string; host?: string; port?: number; beep?: boolean; drawer?: boolean; paper?: 58 | 80 }
export type Routes = Record<string, Route>;

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_MINUTES = 30;

export function makeCode(): string {
  return [...randomBytes(8)].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}

export function cleanCode(raw: unknown): string | null {
  const c = String(raw ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return /^[A-Z0-9]{8}$/.test(c) ? c : null;
}

export const sha = (s: string): string => createHash('sha256').update(s).digest('hex');

export function makeToken(): string {
  return `lpd_${randomBytes(24).toString('base64url')}`;
}

export function tokenShapeOk(raw: unknown): raw is string {
  return typeof raw === 'string' && /^lpd_[A-Za-z0-9_-]{20,60}$/.test(raw);
}

const text = (v: unknown, n: number) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, n);

/** The printer names a PC reported: clean, unique, at most 40. */
export function cleanPrinters(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.map((x) => text(x, 120)).filter(Boolean))].slice(0, 40);
}

export function cleanName(raw: unknown): string {
  return text(raw, 60);
}

/** A route key: a station code (KITCHEN, BAR, COUNTER…) or "*" for everything else. */
export function cleanKey(raw: unknown): string | null {
  const k = String(raw ?? '').trim().toUpperCase();
  return k === ROUTE_ANY || /^[A-Z0-9_]{2,20}$/.test(k) ? k : null;
}

const HOST_RE = /^(?:\d{1,3}(?:\.\d{1,3}){3}|[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63})*)$/;

function hostOk(h: string): boolean {
  if (!HOST_RE.test(h)) return false;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return h.split('.').every((x) => Number(x) <= 255);
  return true;
}

/**
 * Which printer each kind of ticket goes to, on one computer:
 * { COUNTER: { printer: 'XP-80C' }, KITCHEN: { host: '192.168.1.50', port: 9100, beep: true }, '*': { printer: '' } }.
 * `printer: ''` is the computer's default printer. Anything else is dropped.
 */
export function cleanRoutes(raw: unknown): Routes {
  const o = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const out: Routes = {};
  for (const [k, v] of Object.entries(o).slice(0, 20)) {
    const key = cleanKey(k);
    if (!key || !v || typeof v !== 'object') continue;
    const r = v as Record<string, unknown>;
    const host = text(r.host, 120);
    if (host) {
      if (!hostOk(host)) continue;
      const port = Math.round(Number(r.port));
      out[key] = { host, port: port >= 1 && port <= 65535 ? port : 9100, ...(r.beep === true ? { beep: true } : {}), ...(r.drawer === true ? { drawer: true } : {}) };
    } else {
      out[key] = { printer: text(r.printer, 120), ...(r.drawer === true ? { drawer: true } : {}), ...(Number(r.paper) === 58 ? { paper: 58 as const } : {}) };
    }
  }
  return out;
}

export interface DeviceLike { id: string; routes: unknown; pairedAt: Date | null }

/**
 * Which computer prints a job, and on which printer. A test print names its
 * computer and route. Otherwise the first computer (oldest first) that routes
 * the job's station takes it; then the first one with an "everything else"
 * route. None → the job waits.
 */
export function routeFor(job: { station: string | null; route?: string | null; deviceId?: string | null }, devices: DeviceLike[]): { deviceId: string; key: string; route: Route } | null {
  const live = devices.filter((d) => d.pairedAt).sort((a, b) => a.pairedAt!.getTime() - b.pairedAt!.getTime());
  const key = cleanKey(job.route) ?? (job.station ? String(job.station).toUpperCase() : 'COUNTER');
  if (job.deviceId) {
    const d = live.find((x) => x.id === job.deviceId);
    if (!d) return null;
    const r = cleanRoutes(d.routes);
    return { deviceId: d.id, key, route: r[key] ?? r[ROUTE_ANY] ?? { printer: '' } };
  }
  for (const d of live) { const r = cleanRoutes(d.routes)[key]; if (r) return { deviceId: d.id, key, route: r }; }
  for (const d of live) { const r = cleanRoutes(d.routes)[ROUTE_ANY]; if (r) return { deviceId: d.id, key: ROUTE_ANY, route: r }; }
  return null;
}

/**
 * Where "open the cash drawer" goes when no ticket prints with it (the till's
 * "Mở két" button, a cash sale without a receipt): the printer the drawer is
 * plugged into — the counter's first, then "everything else", then any.
 */
export function drawerRoute(devices: DeviceLike[], deviceId?: string | null, key?: string | null): { deviceId: string; key: string; route: Route } | null {
  const live = devices.filter((d) => d.pairedAt).sort((a, b) => a.pairedAt!.getTime() - b.pairedAt!.getTime());
  if (deviceId) {
    const d = live.find((x) => x.id === deviceId);
    const k = cleanKey(key);
    const r = d && k ? cleanRoutes(d.routes)[k] : undefined;
    return d && k && r ? { deviceId: d.id, key: k, route: r } : null;
  }
  for (const pick of ['COUNTER', ROUTE_ANY, '']) {
    for (const d of live) {
      const routes = cleanRoutes(d.routes);
      const hit = pick ? (routes[pick]?.drawer ? pick : null) : Object.keys(routes).find((k) => routes[k].drawer) ?? null;
      if (hit) return { deviceId: d.id, key: hit, route: routes[hit] };
    }
  }
  return null;
}

/** ESC p — pulse both drawer pins (2 and 5); a pin with no drawer does nothing. */
export const DRAWER_KICK = Buffer.from([0x1b, 0x70, 0x00, 0x19, 0xfa, 0x1b, 0x70, 0x01, 0x19, 0xfa]);

// ------------------------------------------------------------ the ticket --

/**
 * One printed line and how to draw it: 'n' normal, 'b' bold, 't' a title (the
 * shop name, "HOÁ ĐƠN"), 'h' huge (the table on a kitchen ticket), 's' a
 * dashed rule. `c` centred. `a` the amount of a two-column line ("2x Phở ...
 * 170.000 đ"), drawn pinned to the right edge.
 */
export type Row = { r: 'n' | 'b' | 't' | 'h' | 's' | 'q'; t: string; a?: string; c?: true; m?: string[]; k?: string[]; x?: string[]; g?: string[]; z?: number };

/**
 * rt295: "[[HEAD:BÀN 3<TAB>PHIẾU TẠM TÍNH<TAB>Bill #128]]" — the table in a
 * box with the title beside it; "[[QRTEXT:a<TAB>b]]" right after a QR line —
 * the transfer details printed beside the code.
 */
export const HEAD_LINE = /^\[\[HEAD:(.*)\]\]$/;
export const QRTEXT_LINE = /^\[\[QRTEXT:(.*)\]\]$/;

/**
 * rt293: a bill line in columns, written into the ticket text as
 * "[[ROW:name<TAB>price<TAB>qty<TAB>amount]]" ("[[ROW!:" = bold). Two cells is
 * a label with its value on the right; four is a dish line. The printer draws
 * the columns; a monospace printer gets them padded (monoLines).
 */
export const ROW_LINE = /^\[\[ROW([!+]?):(.*)\]\]$/;

/**
 * rt352: a dish in a ruled table, "[[GRID:name<TAB>qty<TAB>unit<TAB>price<TAB>amount]]"
 * ("[[GRID!:" = the header row, bold). The agent draws every cell boxed, the
 * name wrapping (centred) inside its own cell; a monospace printer gets the
 * columns padded between bars (monoLines). "[[ROW+:" is a two-sided line
 * printed large (Tổng on the paid bill).
 */
export const GRID_LINE = /^\[\[GRID(!?):(.*)\]\]$/;

/** The text lines a monospace printer prints for a row, `cols` characters wide. */
export function monoLines(x: Row, cols: number): string[] {
  const pad = (l: string, r: string) => {
    const left = l.length > cols - r.length - 1 ? l.slice(0, Math.max(0, cols - r.length - 1)) : l;
    return left + ' '.repeat(Math.max(1, cols - left.length - r.length)) + r;
  };
  if (x.g) {
    const [q = '', u = '', p = '', a = ''] = x.g;
    const wide = cols >= 40;
    const ws = wide ? [3, 5, 8, 10] : [3, 0, 7, 8];
    const nameW = cols - ws.reduce((n, w) => n + (w ? w + 1 : 0), 0) - 2;
    const fit = (v: string, w: number, right: boolean) => (v.length > w ? v.slice(0, w) : right ? v.padStart(w) : v.padStart(Math.floor((w + v.length) / 2)).padEnd(w));
    const words = x.t.split(/\s+/).filter(Boolean);
    const names: string[] = [];
    let cur = '';
    for (const w of words) {
      if (!cur) cur = w.slice(0, nameW);
      else if (cur.length + 1 + w.length <= nameW) cur += ` ${w}`;
      else { names.push(cur); cur = w.slice(0, nameW); }
    }
    if (cur || !names.length) names.push(cur);
    const right = x.r !== 'b';
    const vals = [q, u, p, a].map((v, i) => (ws[i] ? fit(v, ws[i], right && i >= 2) : null)).filter((v): v is string => v !== null);
    const out = names.map((n, i) => `|${fit(n, nameW, false)}|${(i === 0 ? vals : vals.map((v) => ' '.repeat(v.length))).join('|')}|`);
    const bar = `+${'-'.repeat(nameW)}+${ws.filter(Boolean).map((w) => '-'.repeat(w)).join('+')}+`;
    return x.r === 'b' ? [bar, ...out, bar] : [...out, bar];
  }
  if (x.k?.length) {
    const [p = '', q = '', a = ''] = x.k;
    const nums = `${p.padStart(cols >= 40 ? 9 : 8)} ${q.padStart(3)} ${a.padStart(cols >= 40 ? 10 : 9)}`;
    const nameW = cols - nums.length - 1;
    const words = x.t.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let cur = '';
    const width = nameW >= 14 ? nameW : cols;
    for (const w of words) {
      if (!cur) cur = w.slice(0, width);
      else if (cur.length + 1 + w.length <= width) cur += ` ${w}`;
      else { lines.push(cur); cur = w.slice(0, width); }
    }
    if (cur || !lines.length) lines.push(cur);
    if (nameW >= 14) return lines.map((l, i) => (i === 0 ? l.padEnd(nameW) + ' ' + nums : l));
    return [...lines, nums.padStart(cols)];
  }
  if (x.a && !x.t.trimEnd().endsWith(x.a)) return [pad(x.t, x.a)];
  return [x.t];
}

/** A "[[QR:…]]" line as a QR row: the matrix as "0101…" strings the agent draws as squares. */
export function qrRow(line: string): Row | null {
  const q = QR_LINE.exec(line);
  if (!q) return null;
  try {
    return { r: 'q', t: '', c: true, m: qrMatrix(q[1]).map((row) => row.map((d) => (d ? '1' : '0')).join('')) };
  } catch { return null; }
}

const TWO_COL = /^(.*?\S)\s{2,}(\S(?:.*\S)?)$/;

/**
 * The printable width the driver may draw on, in 1/100 inch: 72 mm of an
 * 80 mm roll, 48 mm of a 58 mm one. Some drivers report the whole paper, and
 * the amounts at the right edge of the bill fell off it.
 */
export function printableWidth(route: Route): number {
  return route.paper === 58 ? 189 : 283;
}

/** The base font size (points) of a ticket on this paper: readable, like the bill designer's preview. */
export function baseFontSize(route: Route): number {
  return route.paper === 58 ? 8.5 : 10;
}

/**
 * How each line is drawn, read from the ticket text every screen already
 * makes (monospace, centred with spaces): the shop name and the title large,
 * rules as rules, centred lines centred, amounts pinned right, the total bold,
 * the table huge on a kitchen ticket. The agent then draws it in a normal
 * font, so the paper looks like the bill designer's preview.
 */
export function styleRows(textIn: string, station: string | null): Row[] {
  const lines = String(textIn ?? '').replace(/\r/g, '').split('\n').map((x) => x.replace(/\s+$/, ''));
  while (lines.length > 1 && !lines[lines.length - 1].trim()) lines.pop();
  const cols = Math.max(32, Math.min(48, lines.reduce((m, x) => (QR_LINE.test(x) || ROW_LINE.test(x) || GRID_LINE.test(x) || HEAD_LINE.test(x) || QRTEXT_LINE.test(x) ? m : Math.max(m, x.length)), 0)));
  const kitchen = !!station && String(station).toUpperCase() !== 'COUNTER';
  let seen = false;
  const QT = '\u0000QRTEXT';
  const mapped = lines.map((t, i) => {
    const qr = QR_LINE.test(t) ? qrRow(t) : null;
    if (qr) return qr;
    const qt = QRTEXT_LINE.exec(t);
    if (qt) return { r: 'n', t: QT, x: qt[1].split('\t') } as Row;
    const head = HEAD_LINE.exec(t);
    if (head) {
      seen = true;
      const [box, ...rest] = head[1].split('\t');
      return { r: 't', t: box ?? '', x: rest, c: true } as Row;
    }
    const gridRow = GRID_LINE.exec(t);
    if (gridRow) {
      seen = true;
      const [name = '', ...rest] = gridRow[2].split('\t');
      return { r: gridRow[1] ? 'b' : 'n', t: name, g: [0, 1, 2, 3].map((i) => rest[i] ?? '') } as Row;
    }
    const cellRow = ROW_LINE.exec(t);
    if (cellRow) {
      seen = true;
      const cells = cellRow[2].split('\t');
      const r: Row['r'] = cellRow[1] === '+' ? 't' : cellRow[1] ? 'b' : 'n';
      if (cells.length >= 3) return { r, t: cells[0], k: cells.slice(1, 4) } as Row;
      if (cells.length === 2) return { r, t: cells[0], a: cells[1] } as Row;
      return { r, t: cells[0] } as Row;
    }
    if (QR_LINE.test(t)) return { r: 'n', t: '' } as Row;
    if (/^\s*([-=_]{8,}|\.{8,})\s*$/.test(t)) return { r: 's', t } as Row;
    const body = t.trim();
    const lead = t.length - t.trimStart().length;
    // Centred for the ticket's widest line — or for the paper the builder wrote
    // it for (32 / 48 characters): a bill whose longest line is 44 characters
    // still has its shop name centred on 48 (rt352).
    const centred = !!body && lead >= 2 && [cols, 32, 48].some((w) => Math.abs(lead - (w - lead - body.length)) <= 2);
    let r: Row['r'] = 'n';
    let z: number | undefined;
    if (kitchen) {
      if (i === 0 && body) r = 'b';
      else if (i === 1 && body) r = 'h';
      else if (/^\d+\s*x\s/i.test(body) || /^\s+[-+]\s/.test(t)) r = 'b';
    } else if (!seen && body) r = 't';
    else if (centred && /^(HOÁ ĐƠN|HÓA ĐƠN|PHIẾU TÍNH TIỀN|PHIẾU TẠM TÍNH|TẠM TÍNH|PHIẾU THU|RECEIPT|SALES RECEIPT|GUEST CHECK|BÀN |TABLE |MANG VỀ)/i.test(body)) {
      r = 't';
      // rt352: titles under the shop name are a step smaller (HÓA ĐƠN 1.3x, the table 1.2x).
      z = /^(BÀN |TABLE |MANG VỀ)/i.test(body) ? 1.2 : 1.3;
    }
    else if (/^(TỔNG|TONG|TOTAL|PHẢI TRẢ|PHAI TRA|CHƯA PHẢI HOÁ ĐƠN|CHƯA PHẢI HÓA ĐƠN|NOT A RECEIPT|\*\*\* IN LẠI|\*\*\* REPRINT|KIỂM SOÁT|CONTROL)/i.test(body)) r = 'b';
    if (body) seen = true;
    const row: Row = { r, t };
    if (z) row.z = z;
    // rt352: titles under the shop name are a step smaller (HÓA ĐƠN 1.3x, the table 1.2x).
    if (centred || r === 'h') { row.c = true; return row; }
    const m = TWO_COL.exec(t);
    if (m && m[2].length <= 22 && /\d/.test(m[2]) && m[1].trim()) row.a = m[2];
    return row;
  });
  // rt295: the transfer details ride with the QR before them (printed beside it);
  // without a QR before them they print as ordinary centred lines.
  const out: Row[] = [];
  for (const r of mapped) {
    if (r.t !== QT) { out.push(r); continue; }
    const prev = out[out.length - 1];
    if (prev && prev.r === 'q') prev.x = r.x;
    else for (const l of r.x ?? []) out.push({ r: 'n', t: l, c: true });
  }
  return out;
}

/** Columns the ticket was laid out for (32 for kitchen tickets, up to 48 for receipts). */
export function columnsOf(rows: Row[]): number {
  const longest = rows.filter((x) => x.r !== 'h').reduce((m, x) => Math.max(m, x.t.replace(/\s+$/, '').length), 0);
  return Math.max(32, Math.min(48, longest));
}

/** "Phở bò tái" → "Pho bo tai": thermal printers rarely have a Vietnamese code page. */
export function plain(s: string): string {
  return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/…/g, '...').replace(/·/g, '-').replace(/′/g, "'")
    .replace(/[^\x0a\x20-\x7e]/g, '?');
}

/** Raw ESC/POS for a network printer: big table line, bold dishes, feed and cut (and the drawer). */
export function escposBytes(rows: Row[], route: Route, opts: { kick?: boolean; drawerOnly?: boolean } = {}): Buffer {
  const ESC = 0x1b; const GS = 0x1d;
  if (opts.drawerOnly) return Buffer.concat([Buffer.from([ESC, 0x40]), DRAWER_KICK]);
  // The drawer opens first: the cashier counts the change while the bill prints.
  const parts: Buffer[] = [Buffer.from([ESC, 0x40]), ...(opts.kick ? [DRAWER_KICK] : [])];
  if (route.beep) parts.push(Buffer.from([ESC, 0x42, 0x02, 0x02]));
  for (const x of rows) {
    if (x.r === 'q') {
      if (x.m?.length) parts.push(Buffer.from([ESC, 0x61, 0x01]), rasterQr(x.m, route), Buffer.from([0x0a]), Buffer.from((x.x ?? []).map((l) => plain(l) + '\n').join(''), 'latin1'), Buffer.from([ESC, 0x61, 0x00]));
      continue;
    }
    if (x.x?.length) {
      // rt295: the boxed table and the title: centred lines on a text printer.
      parts.push(Buffer.from([ESC, 0x61, 0x01, ESC, 0x45, 0x01, GS, 0x21, 0x11]), Buffer.from(`[ ${plain(x.t.trim())} ]`, 'latin1'), Buffer.from([0x0a, GS, 0x21, 0x00]));
      parts.push(Buffer.from(plain(x.x[0] ?? ''), 'latin1'), Buffer.from([0x0a, ESC, 0x45, 0x00]), Buffer.from(x.x.slice(1).map((l) => plain(l) + '\n').join(''), 'latin1'), Buffer.from([ESC, 0x61, 0x00]));
      continue;
    }
    if (x.g || x.k?.length || (x.a && !x.t.trimEnd().endsWith(x.a))) {
      const mono = monoLines(x, route.paper === 58 ? 32 : 48).map((l) => plain(l)).join('\n');
      const strong = x.r === 'b' || x.r === 't';
      parts.push(Buffer.from(strong ? [ESC, 0x45, 0x01, ...(x.r === 't' ? [GS, 0x21, 0x01] : [])] : []), Buffer.from(mono, 'latin1'), Buffer.from([0x0a, ...(strong ? [ESC, 0x45, 0x00, ...(x.r === 't' ? [GS, 0x21, 0x00] : [])] : [])]));
      continue;
    }
    const t = plain(x.t);
    const centre = x.c ? [ESC, 0x61, 0x01] : [];
    const back = x.c ? [ESC, 0x61, 0x00] : [];
    const body = x.c ? t.trim() : t;
    if (x.r === 'h') parts.push(Buffer.from([ESC, 0x61, 0x01, GS, 0x21, 0x11, ESC, 0x45, 0x01]), Buffer.from(t.trim(), 'latin1'), Buffer.from([0x0a, GS, 0x21, 0x00, ESC, 0x45, 0x00, ESC, 0x61, 0x00]));
    else if (x.r === 't' || x.r === 'b') parts.push(Buffer.from([...centre, ESC, 0x45, 0x01, GS, 0x21, 0x01]), Buffer.from(body, 'latin1'), Buffer.from([0x0a, GS, 0x21, 0x00, ESC, 0x45, 0x00, ...back]));
    else parts.push(Buffer.from(centre), Buffer.from(body, 'latin1'), Buffer.from([0x0a, ...back]));
  }
  parts.push(Buffer.from([0x0a, 0x0a, 0x0a, 0x0a, GS, 0x56, 0x42, 0x00]));
  return Buffer.concat(parts);
}

/**
 * A QR as an ESC/POS raster image (GS v 0): about 30 mm on a 58 mm roll and
 * 38 mm on an 80 mm one, a whole number of dots per module so it scans.
 */
export function rasterQr(m: string[], route: Route): Buffer {
  const n = m.length;
  const target = route.paper === 58 ? 240 : 300;
  const k = Math.max(2, Math.min(8, Math.floor(target / Math.max(1, n))));
  const px = n * k;
  const wb = Math.ceil(px / 8);
  const body = Buffer.alloc(wb * px);
  for (let y = 0; y < px; y++) {
    const row = m[Math.floor(y / k)];
    for (let x = 0; x < px; x++) {
      if (row[Math.floor(x / k)] === '1') body[y * wb + (x >> 3)] |= 0x80 >> (x & 7);
    }
  }
  return Buffer.concat([Buffer.from([0x1d, 0x76, 0x30, 0x00, wb & 0xff, wb >> 8, px & 0xff, px >> 8]), body]);
}

/**
 * JSON with every non-ASCII character escaped. Windows PowerShell 5.1 guesses
 * the text encoding of a response; plain ASCII cannot be guessed wrong, so
 * "Phở" reaches the printer as "Phở".
 */
export function asciiJson(value: unknown): string {
  return JSON.stringify(value).replace(/[\u007f-￿]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
}

/** The address the shop's PC reaches this API at, as the owner's browser did. */
export function publicApiBase(headers: Record<string, unknown>, fallbackProto = 'https'): string {
  const env = String(process.env.PRINT_AGENT_API_URL ?? '').trim().replace(/\/+$/, '');
  if (/^https?:\/\//.test(env)) return env;
  const proto = String(headers['x-forwarded-proto'] ?? fallbackProto).split(',')[0].trim() || 'https';
  const host = String(headers['x-forwarded-host'] ?? headers.host ?? '').split(',')[0].trim();
  return `${proto}://${host}/api`;
}

/**
 * The one line the shop pastes into Windows' Run box (Win + R). Under 260 characters.
 *
 * rt296: it never just flashes and closes. When the download fails (no
 * internet, an old Windows without TLS 1.2, an antivirus in the way) the
 * window stays open with the reason. WebClient instead of `irm`, which
 * PowerShell 2 (Windows 7) does not have.
 */
export function runLine(url: string): string {
  return `powershell -NoP -EP Bypass -C "try{[Net.ServicePointManager]::SecurityProtocol=3072;${psLine(url, false)}}catch{$_;Read-Host}"`;
}

/**
 * rt296: the same setup typed INTO an open PowerShell window. Some shops'
 * security software refuses to start powershell.exe from a script or from
 * PowerShell itself ("Program 'powershell.exe' failed to run: Access is
 * denied"); pasting this into the window already open needs no new program.
 */
export function psLine(url: string, withTls = true): string {
  return `${withTls ? '[Net.ServicePointManager]::SecurityProtocol=3072;' : ''}iex(New-Object Net.WebClient).DownloadString('${url}')`;
}

/**
 * rt296: the downloadable setup file (.bat). The window stays open: a title
 * line first, and when PowerShell is missing, blocked or fails, a plain
 * message and a pause instead of a flash.
 */
export function setupBat(url: string): string {
  return [
    '@echo off',
    'title Lumio Print - cai dat',
    'echo.',
    'echo   Lumio Print - dang tai bo cai dat, vui long doi...',
    'echo.',
    runLine(url).replace(/%/g, '%%'),
    'if errorlevel 1 (',
    '  echo.',
    '  echo   Khong cai duoc. Chup man hinh nay gui Lumio de duoc ho tro.',
    '  echo   Thu: tat tam phan mem diet virus, kiem tra mang, roi chay lai file nay.',
    '  pause',
    ')',
    '',
  ].join('\r\n');
}

export function testTicket(key: string, deviceName: string, at: string): string {
  const kitchen = key !== 'COUNTER' && key !== ROUTE_ANY;
  return [
    kitchen ? `      ${key} · IN THỬ` : '     LUMIO PRINT · IN THỬ',
    kitchen ? '        BÀN M3' : 'Phiếu in thử / Test page',
    `Máy tính: ${deviceName || '-'}`,
    at,
    '--------------------------------',
    '2 x Phở bò tái nạm',
    '    + Tô lớn',
    '    - Không hành',
    '1 x Cà phê sữa đá',
    '--------------------------------',
    kitchen ? '            3 món' : 'TỔNG CỘNG              150.000đ',
    '',
    'Có dấu tiếng Việt? In rõ? Tự cắt giấy?',
  ].join('\n');
}
