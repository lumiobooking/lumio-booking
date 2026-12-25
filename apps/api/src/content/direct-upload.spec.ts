/**
 * rt661 — a clip goes from the phone straight to Drive. What must hold: no Drive → the phone is told to use the old
 * door; only clips, within the size bound; the upload is opened in the CALLER's own folder; and a file id handed back
 * is believed only when it sits in that folder — the agency's Drive holds every shop's files.
 */
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { DIRECT_VIDEO_MAX, DirectUploadService, directName } from './direct-upload.service';
import { LIBRARY_ROOT } from './library-archive';

const make = (o: { configured?: boolean; parents?: Record<string, string[]> } = {}) => {
  const drive = {
    configured: jest.fn(async () => o.configured !== false),
    libraryFolder: jest.fn(async (tenantId: string, root: string, box: string) => ({ folderId: `${tenantId}/${root}/${box}` })),
    uploadSession: jest.fn(async () => 'https://www.googleapis.com/upload/drive/v3/files?upload_id=abc'),
    parentsOf: jest.fn(async (id: string) => o.parents?.[id] ?? []),
  };
  const uploads = {
    importFromDrive: jest.fn(async () => ({ jobId: 'job-1' })),
    importStatus: jest.fn((tenantId: string, jobId: string) => ({ id: jobId, state: 'running', url: null, tenantId })),
  };
  return { svc: new DirectUploadService(drive as never, uploads as never), drive, uploads };
};
const clip = { mime: 'video/mp4', size: 40 * 1048576, folder: 'Quá trình' };
const FILE = 'fileid_0123456789';

describe('rt661 — a clip straight to Drive', () => {
  it('no Drive: the phone is told so and nothing is opened', async () => {
    const { svc, drive } = make({ configured: false });
    expect(await svc.session('t1', clip, 'https://lumiobooking.com')).toEqual({ direct: false });
    expect(drive.uploadSession).not.toHaveBeenCalled();
    expect(await new DirectUploadService().session('t1', clip, '')).toEqual({ direct: false });
  });

  it('opens the upload in the caller\'s own folder, under the box that was tapped, with a name of ours', async () => {
    const { svc, drive } = make();
    const r = await svc.session('tenant-A', clip, 'https://lumiobooking.com');
    expect(r).toEqual({ direct: true, sessionUrl: expect.stringContaining('upload_id=') });
    expect(drive.libraryFolder).toHaveBeenCalledWith('tenant-A', LIBRARY_ROOT, 'Quá trình');
    const [folderId, name, mime, size, origin] = (drive.uploadSession.mock.calls as unknown as [string, string, string, number, string][])[0];
    expect(folderId).toBe(`tenant-A/${LIBRARY_ROOT}/Quá trình`);
    expect(name).toMatch(/^\d{4}-\d{2}-\d{2}_[A-Za-z0-9]{1,8}\.mp4$/);
    expect([mime, size, origin]).toEqual(['video/mp4', clip.size, 'https://lumiobooking.com']);
  });

  it('only clips, and not past the bound; a strange origin is not passed on', async () => {
    const { svc, drive } = make();
    await expect(svc.session('t1', { ...clip, mime: 'image/jpeg' }, '')).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.session('t1', { ...clip, mime: 'application/zip' }, '')).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.session('t1', { ...clip, size: DIRECT_VIDEO_MAX + 1 }, '')).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.session('t1', { ...clip, size: 0 }, '')).rejects.toBeInstanceOf(BadRequestException);
    await svc.session('t1', clip, 'javascript:alert(1)');
    expect((drive.uploadSession.mock.calls as unknown as unknown[][])[0][4]).toBe('');
  });

  it('a file is moved on only when it sits in THIS shop\'s folder', async () => {
    const mine = `tenant-A/${LIBRARY_ROOT}/Quá trình`;
    const { svc, uploads } = make({ parents: { [FILE]: [mine] } });
    expect(await svc.import('tenant-A', { fileId: FILE, folder: 'Quá trình' })).toEqual({ jobId: 'job-1' });
    const [tenantId, url] = (uploads.importFromDrive.mock.calls as unknown as [string, string][])[0];
    expect(tenantId).toBe('tenant-A');
    expect(url).toContain(FILE);
  });

  it('another shop\'s file id, a file elsewhere in the Drive, or a made-up id is refused', async () => {
    const theirs = `tenant-B/${LIBRARY_ROOT}/Quá trình`;
    const { svc, uploads } = make({ parents: { [FILE]: [theirs], other_file_0123456: ['some-other-folder'] } });
    await expect(svc.import('tenant-A', { fileId: FILE, folder: 'Quá trình' })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.import('tenant-A', { fileId: 'other_file_0123456', folder: 'Quá trình' })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.import('tenant-A', { fileId: 'unknown_file_01234', folder: 'Quá trình' })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.import('tenant-A', { fileId: '../x' })).rejects.toBeInstanceOf(BadRequestException);
    expect(uploads.importFromDrive).not.toHaveBeenCalled();
  });

  it('the status is asked with the caller\'s tenant', () => {
    const { svc, uploads } = make();
    svc.status('tenant-A', 'job-1');
    expect(uploads.importStatus).toHaveBeenCalledWith('tenant-A', 'job-1');
  });

  it('names: the day, a short id, the extension from the type', () => {
    const d = new Date('2026-12-25T06:00:00Z');
    expect(directName(d, 'ab12cd34ef', 'video/quicktime')).toBe('2026-12-25_ab12cd34.mov');
    expect(directName(d, 'x/../y', 'video/webm')).toBe('2026-12-25_xy.webm');
  });
});
