import { createSign } from 'crypto';
import { readFileSync } from 'fs';

/**
 * rt364 — read a salon's shared Google Drive folder with Lumio's own service
 * account. The salon shares its folder with the account's e-mail (Viewer);
 * no OAuth screen, no restricted scope review — the account only ever sees
 * folders people chose to share with it.
 *
 * Credentials come from the environment only (GOOGLE_SA_JSON = the key file's
 * JSON, set on Render). Nothing here is ever returned to a browser except the
 * account's e-mail, which salons need to share with.
 */

interface Sa { client_email: string; private_key: string; token_uri?: string }

export function saCreds(env: Record<string, string | undefined> = process.env): Sa | null {
  return readSa(env).sa;
}

/**
 * rt367: the key as people actually paste it into Render — the JSON itself,
 * the JSON wrapped in quotes, the JSON base64-encoded, or a private key whose
 * line breaks came through as the two characters "\n". `state` says which
 * of missing / unreadable / ready it is, so the screen can say what to fix.
 */
export type SaProblem = 'not_json' | 'not_a_key_file' | 'bad_private_key' | null;

/** Where a Render "Secret File" named google-sa.json lands — an alternative to pasting the key into a variable. */
export const SA_SECRET_FILE = '/etc/secrets/google-sa.json';

export function readSa(env: Record<string, string | undefined> = process.env, file: () => string = () => readFileSync(SA_SECRET_FILE, 'utf8')): { sa: Sa | null; state: 'missing' | 'invalid' | 'ok'; problem?: SaProblem; length?: number } {
  let raw = String(env.GOOGLE_SA_JSON ?? '').trim();
  if (!raw) { try { raw = String(file() ?? '').trim(); } catch { raw = ''; } }
  if (!raw) return { sa: null, state: 'missing' };
  const length = raw.length;
  if ((raw.startsWith("'") && raw.endsWith("'")) || (raw.startsWith('"') && raw.endsWith('"') && !raw.startsWith('"{'))) raw = raw.slice(1, -1).trim();
  if (!raw.startsWith('{')) {
    try { const d = Buffer.from(raw, 'base64').toString('utf8').trim(); if (d.startsWith('{')) raw = d; } catch { /* not base64 */ }
  }
  let j: Sa | string;
  try {
    j = JSON.parse(raw) as Sa | string;
    if (typeof j === 'string') j = JSON.parse(j) as Sa;
  } catch {
    // a pasted file whose line breaks were turned into literal newlines inside the key: repair and retry
    try { j = JSON.parse(raw.replace(/\r?\n/g, '\\n').replace(/\{\\n/g, '{').replace(/,\\n\s*"/g, ', "').replace(/\\n\s*}/g, '}')) as Sa; } catch { return { sa: null, state: 'invalid', problem: 'not_json', length }; }
  }
  if (!j?.client_email || !j?.private_key) return { sa: null, state: 'invalid', problem: 'not_a_key_file', length };
  const key = j.private_key.includes('\\n') ? j.private_key.replace(/\\n/g, '\n') : j.private_key;
  if (!/BEGIN (RSA )?PRIVATE KEY/.test(key)) return { sa: null, state: 'invalid', problem: 'bad_private_key', length };
  return { sa: { ...j, private_key: key }, state: 'ok', length };
}

export function saEmail(): string | null { return saCreds()?.client_email ?? null; }

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.readonly';
const cachedBy = new Map<string, { token: string; until: number }>();

const b64 = (s: string | Buffer) => Buffer.from(s).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

/** rt416: the same service account, for another read-only Google API (Search Console, Analytics) the salon shared with it. */
export async function saToken(scope: string): Promise<string> { return token(scope); }

async function token(scope: string = DRIVE_SCOPE): Promise<string> {
  const cached = cachedBy.get(scope);
  if (cached && cached.until > Date.now() + 60_000) return cached.token;
  const sa = saCreds();
  if (!sa) throw new Error('Lumio chưa cài tài khoản Google đọc Drive (GOOGLE_SA_JSON).');
  const now = Math.floor(Date.now() / 1000);
  const head = b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const body = b64(JSON.stringify({ iss: sa.client_email, scope, aud: sa.token_uri || 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  const sig = b64(createSign('RSA-SHA256').update(`${head}.${body}`).sign(sa.private_key));
  const res = await fetch(sa.token_uri || 'https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${body}.${sig}` }),
    signal: AbortSignal.timeout(20_000),
  });
  const j = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error_description?: string };
  if (!res.ok || !j.access_token) throw new Error(`Google từ chối: ${j.error_description ?? res.status}`);
  cachedBy.set(scope, { token: j.access_token, until: Date.now() + (j.expires_in ?? 3600) * 1000 });
  return j.access_token;
}

export interface DriveFile {
  id: string; name: string; mimeType: string; size?: string; modifiedTime?: string; thumbnailLink?: string;
  videoMediaMetadata?: { durationMillis?: string; width?: number; height?: number };
  imageMediaMetadata?: { width?: number; height?: number };
  /** rt594: the sub-folder it sits in ('' = the shared folder itself) */
  folder?: string;
}

async function query(t: string, q: string, fields: string, max: number): Promise<DriveFile[]> {
  const res = await fetch(`https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=${encodeURIComponent(fields)}&orderBy=modifiedTime desc&pageSize=${Math.min(200, max)}&supportsAllDrives=true&includeItemsFromAllDrives=true`, {
    headers: { Authorization: `Bearer ${t}` }, signal: AbortSignal.timeout(20_000),
  });
  const j = (await res.json().catch(() => ({}))) as { files?: DriveFile[]; error?: { message?: string; code?: number } };
  if (!res.ok) throw new Error(driveError(res.status, j.error?.message));
  return j.files ?? [];
}

/** Google's answer in words the owner can act on. Pure. */
export function driveError(status: number, message?: string): string {
  const m = String(message ?? '');
  if (/has not been used|is disabled|accessNotConfigured/i.test(m)) return 'Google Drive API chưa bật trong project Google Cloud của Lumio (APIs & Services › Library › Google Drive API › Enable).';
  if (status === 404) return `Lumio chưa thấy thư mục này — thư mục chưa được chia sẻ cho email của Lumio (${saEmail() ?? 'tài khoản đọc Drive'}), quyền Người xem, hoặc link sai.`;
  if (status === 403) return `Google không cho đọc thư mục (${m.slice(0, 120) || 403}) — kiểm tra đã chia sẻ cho email của Lumio.`;
  return `Drive báo lỗi: ${m.slice(0, 160) || status}`;
}

/**
 * rt371: is the folder there for us? A query on a folder nobody shared with
 * us quietly returns nothing, so the folder itself is looked up first — a 404
 * here means "not shared" (or a wrong link), said in so many words.
 */
export async function folderInfo(folderId: string): Promise<{ name: string }> {
  const t = await token();
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(folderId)}?fields=id,name,mimeType&supportsAllDrives=true`, { headers: { Authorization: `Bearer ${t}` }, signal: AbortSignal.timeout(20_000) });
  const j = (await res.json().catch(() => ({}))) as { name?: string; mimeType?: string; error?: { message?: string } };
  if (!res.ok) throw new Error(driveError(res.status, j.error?.message));
  if (j.mimeType && j.mimeType !== 'application/vnd.google-apps.folder') throw new Error('Link này là một file, không phải thư mục — dán link của thư mục.');
  return { name: String(j.name ?? '') };
}

/**
 * Photos and clips in the folder, newest first — and, since people sort
 * pictures into sub-folders ("Tháng 12", "Móng gel"), one level below as well.
 */
export async function listFolder(folderId: string, max = 100): Promise<DriveFile[]> {
  const t = await token();
  const id = folderId.replace(/'/g, '');
  const media = "(mimeType contains 'image/' or mimeType contains 'video/')";
  const fields = 'files(id,name,mimeType,size,modifiedTime,thumbnailLink,videoMediaMetadata(durationMillis,width,height),imageMediaMetadata(width,height))';
  const out = await query(t, `'${id}' in parents and trashed = false and ${media}`, fields, max);
  const subs = await query(t, `'${id}' in parents and trashed = false and mimeType = 'application/vnd.google-apps.folder'`, 'files(id,name)', 20).catch(() => []);
  for (const f of subs) {
    if (out.length >= max) break;
    out.push(...(await query(t, `'${f.id.replace(/'/g, '')}' in parents and trashed = false and ${media}`, fields, max - out.length).catch(() => [])).map((x) => ({ ...x, folder: f.name })));
  }
  return out;
}

/** A file's bytes. */
export async function download(fileId: string): Promise<Buffer> {
  const t = await token();
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`, { headers: { Authorization: `Bearer ${t}` }, signal: AbortSignal.timeout(180_000) });
  if (!res.ok) throw new Error(`Không tải được file từ Drive (${res.status}).`);
  return Buffer.from(await res.arrayBuffer());
}

/** Drive's own still of a file (a clip's frame), at about 800 px. */
export async function thumbnail(link: string, size = 800): Promise<Buffer | null> {
  if (!/^https:\/\//.test(link)) return null;
  const t = await token();
  const res = await fetch(link.replace(/=s\d+$/, `=s${size}`), { headers: { Authorization: `Bearer ${t}` }, signal: AbortSignal.timeout(30_000) }).catch(() => null);
  if (!res || !res.ok) return null;
  return Buffer.from(await res.arrayBuffer());
}

/**
 * rt373: a Drive file kept where it is (a long 4K clip is too big to copy into
 * Lumio's media host): its address here is the API's, and reading it needs
 * Lumio's token, so only the server streams it — to the design step.
 */
export const DRIVE_REF = 'https://www.googleapis.com/drive/v3/files/';
export function driveRef(fileId: string): string { return `${DRIVE_REF}${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`; }
export function isDriveRef(url: string | null | undefined): boolean { return String(url ?? '').startsWith(DRIVE_REF); }

/** Stream a referenced Drive file (never held whole in memory). */
export async function streamRef(url: string): Promise<Response> {
  if (!isDriveRef(url)) throw new Error('not a Drive file');
  const t = await token();
  const res = await fetch(url, { headers: { Authorization: `Bearer ${t}` }, signal: AbortSignal.timeout(300_000) });
  if (!res.ok || !res.body) throw new Error(`Không tải được file từ Drive (${res.status}).`);
  return res;
}
