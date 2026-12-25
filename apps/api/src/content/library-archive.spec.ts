/**
 * rt658 — nobody makes a folder by hand: a file sent in through the software is filed in Lumio's Drive by the
 * machine, under the sending salon's own folder and the box it was put in. What must hold: the right folder and
 * name; one salon's files never go under another's; Drive being away never breaks the library.
 */
import { AutopilotService } from './autopilot.service';
import { BEFORE, LIBRARY_ROOT, UNSORTED, archiveFileName, archiveFolder } from './library-archive';

const NOW = new Date('2026-12-25T05:00:00Z');

describe('rt658 — where a file is filed', () => {
  it('goes in the box it was put in; no box means "Chưa phân loại"; a before photo has its own folder', () => {
    expect(archiveFolder('Thành phẩm', false, 'photo')).toBe('Thành phẩm');
    expect(archiveFolder('  Món ăn / tráng miệng ', false, 'video')).toBe('Món ăn tráng miệng');
    expect(archiveFolder(undefined, false, 'photo')).toBe(UNSORTED);
    expect(archiveFolder('', false, 'video')).toBe(UNSORTED);
    expect(archiveFolder('Thành phẩm', true, 'photo')).toBe(BEFORE);
    expect(archiveFolder('Thành phẩm', true, 'video')).toBe('Thành phẩm');
  });

  it('is named by day and id, with an extension Drive can play', () => {
    expect(archiveFileName({ id: 'ab12cd34-ef56', url: 'https://x.test/a/b.JPG', mediaType: 'photo' }, NOW)).toBe('2026-12-25_ab12cd34.jpg');
    expect(archiveFileName({ id: 'zz99', url: 'https://x.test/clip.mov?x=1', mediaType: 'video' }, NOW)).toBe('2026-12-25_zz99.mov');
    expect(archiveFileName({ id: 'q1', url: 'https://x.test/file.php', mediaType: 'video' }, NOW)).toBe('2026-12-25_q1.mp4');
  });
});

describe('rt658 — the copy', () => {
  const make = (o: { configured?: boolean; fail?: boolean } = {}) => {
    const drive = {
      configured: jest.fn(async () => o.configured !== false),
      libraryFolder: jest.fn(async (tenantId: string, root: string, box: string) => ({ folderId: `${tenantId}/${root}/${box}` })),
      mirrorFromUrl: jest.fn(async () => { if (o.fail) throw new Error('Drive 403'); return { id: 'd1', url: '', thumbUrl: '' }; }),
    };
    const svc = new AutopilotService({} as never, {} as never, {} as never, undefined, undefined, undefined, undefined, drive as never);
    return { svc, drive };
  };
  const files = [{ id: 'a1', url: 'https://x.test/1.jpg', mediaType: 'photo' }, { id: 'a2', url: 'https://x.test/2.mp4', mediaType: 'video' }];

  it('files each one under the sending salon and the box, making the folder once', async () => {
    const { svc, drive } = make();
    expect(await svc.archive('tenant-A', files, 'Thành phẩm', false)).toBe(2);
    expect(drive.libraryFolder).toHaveBeenCalledTimes(1);
    expect(drive.libraryFolder).toHaveBeenCalledWith('tenant-A', LIBRARY_ROOT, 'Thành phẩm');
    for (const c of drive.mirrorFromUrl.mock.calls as unknown as unknown[][]) {
      expect(c[0]).toBe('tenant-A');
      expect(c[4]).toBe(`tenant-A/${LIBRARY_ROOT}/Thành phẩm`);
    }
  });

  it('never files one salon\'s upload under another salon', async () => {
    const { svc, drive } = make();
    await svc.archive('tenant-A', [files[0]], 'Thành phẩm', false);
    await svc.archive('tenant-B', [files[1]], 'Thành phẩm', false);
    const calls = drive.mirrorFromUrl.mock.calls as unknown as unknown[][];
    expect(String(calls[0][4]).startsWith('tenant-A/')).toBe(true);
    expect(String(calls[1][4]).startsWith('tenant-B/')).toBe(true);
    expect(calls.every((c) => String(c[4]).startsWith(`${c[0]}/`))).toBe(true);
  });

  it('a before photo and a clip sent together go to their own folders', async () => {
    const { svc, drive } = make();
    await svc.archive('t1', files, 'Thành phẩm', true);
    expect((drive.libraryFolder.mock.calls as unknown as string[][]).map((c) => c[2])).toEqual([BEFORE, 'Thành phẩm']);
  });

  it('Drive not connected, or refusing: nothing is thrown, nothing is copied', async () => {
    const off = make({ configured: false });
    expect(await off.svc.archive('t1', files, 'Thành phẩm', false)).toBe(0);
    expect(off.drive.mirrorFromUrl).not.toHaveBeenCalled();
    const bad = make({ fail: true });
    expect(await bad.svc.archive('t1', files, 'Thành phẩm', false)).toBe(0);
  });
});
