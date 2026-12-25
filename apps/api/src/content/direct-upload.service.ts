import { BadRequestException, ForbiddenException, Injectable, Optional } from '@nestjs/common';
import { GoogleDriveService } from '../uploads/google-drive.service';
import { UploadsService } from '../uploads/uploads.service';
import { LIBRARY_ROOT, archiveFolder } from './library-archive';

/**
 * rt661 — A SHOP SENDS MANY CLIPS AT ONCE, AT DRIVE'S SPEED.
 *
 * Before: every clip went phone → this server (held whole in memory) → the media host. One at a time, through a
 * server in one region. Now a clip goes phone → Google Drive directly, into the shop's own library folder:
 *   1. `session`  the server opens an upload for ONE file in the shop's folder and returns its address;
 *   2. the phone sends the bytes to Google (not to us);
 *   3. `import`   the server checks the file really sits in THIS shop's folder, then moves a copy to the media
 *                 host as a stream, in the background (posts are published from there);
 *   4. `status`   the phone asks until the copy is there, and the file is put in the library.
 * Drive not connected → `session` says so and the phone uses the old door. Nothing here trusts the phone for the
 * tenant: it comes from the caller (a login or the plan link's token), and step 3 refuses a file id that is not in
 * the caller's own folder — the agency's Drive holds every shop's files.
 */
export const DIRECT_VIDEO_MAX = 300 * 1048576;
const VIDEO = /^video\/(mp4|quicktime|webm|x-m4v)$/i;

export function directName(now: Date, rand: string, mime: string): string {
  const ext = /quicktime/i.test(mime) ? 'mov' : /webm/i.test(mime) ? 'webm' : /m4v/i.test(mime) ? 'm4v' : 'mp4';
  return `${now.toISOString().slice(0, 10)}_${rand.replace(/[^A-Za-z0-9]/g, '').slice(0, 8)}.${ext}`;
}

@Injectable()
export class DirectUploadService {
  constructor(@Optional() private readonly drive?: GoogleDriveService, @Optional() private readonly uploads?: UploadsService) {}

  private async folderId(tenantId: string, box: unknown, before: boolean): Promise<string> {
    return (await this.drive!.libraryFolder(tenantId, LIBRARY_ROOT, archiveFolder(box, before, 'video'))).folderId;
  }

  async session(tenantId: string, body: { mime?: unknown; size?: unknown; folder?: unknown }, origin: string): Promise<{ direct: false } | { direct: true; sessionUrl: string }> {
    if (!this.drive || !this.uploads || !(await this.drive.configured().catch(() => false))) return { direct: false };
    const mime = String(body?.mime ?? '').toLowerCase().split(';')[0].trim();
    const size = Math.round(Number(body?.size));
    if (!VIDEO.test(mime)) throw new BadRequestException('Chỉ nhận video (MP4/MOV/WebM).');
    if (!Number.isFinite(size) || size <= 0) throw new BadRequestException('File rỗng.');
    if (size > DIRECT_VIDEO_MAX) throw new BadRequestException(`Clip nặng ${Math.round(size / 1048576)} MB (tối đa ${DIRECT_VIDEO_MAX / 1048576} MB). Quay ngắn lại giúp em.`);
    const rand = Math.random().toString(36).slice(2) + Date.now().toString(36);
    const sessionUrl = await this.drive.uploadSession(await this.folderId(tenantId, body?.folder, false), directName(new Date(), rand, mime), mime, size, /^https?:\/\/[^\s/]+$/i.test(origin) ? origin : '');
    return { direct: true, sessionUrl };
  }

  /** The phone says "it is in Drive, file <id>". Believed only when that file sits in this shop's own folder. */
  async import(tenantId: string, body: { fileId?: unknown; folder?: unknown }): Promise<{ jobId: string }> {
    if (!this.drive || !this.uploads) throw new BadRequestException('Google Drive chưa kết nối.');
    const fileId = String(body?.fileId ?? '').replace(/[^A-Za-z0-9_-]/g, '');
    if (fileId.length < 10) throw new BadRequestException('File không hợp lệ.');
    const [parents, mine] = await Promise.all([this.drive.parentsOf(fileId), this.folderId(tenantId, body?.folder, false)]);
    if (!parents.includes(mine)) throw new ForbiddenException('File này không thuộc kho của tiệm.');
    return this.uploads.importFromDrive(tenantId, `https://drive.google.com/file/d/${fileId}/view`, { userId: null, staff: false, phash: null });
  }

  status(tenantId: string, jobId: string) {
    if (!this.uploads) throw new BadRequestException('Không tìm thấy tiến trình này.');
    return this.uploads.importStatus(tenantId, String(jobId ?? ''));
  }
}

