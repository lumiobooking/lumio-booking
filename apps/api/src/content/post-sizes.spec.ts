import { mediaForChannel, sizedUrl, sizedUrls, sizesWanted, slidesWanted, withSized, withSlide } from './post-sizes';
import { AutopilotService } from './autopilot.service';
import { UserRole } from '@prisma/client';

const A = 'https://media.x/a/cover.jpg'; const A2 = 'https://media.x/a/cover-2.jpg';
const W = 'https://media.x/a/wide.jpg'; const W2 = 'https://media.x/a/wide-2.jpg';
const raw = (n: number) => `https://media.x/a/raw-${n}.jpg`;

describe('rt596 — which shapes a post needs', () => {
  it('a photo post going to Google needs the wide cover; one that does not, needs none', () => {
    expect(sizesWanted(['facebook', 'google'], 'photo')).toEqual(['wide']);
    expect(sizesWanted(['facebook', 'instagram'], 'photo')).toEqual([]);
  });
  it('a reel needs none (TikTok and reels are already 9:16), nor does a broken channel list', () => {
    expect(sizesWanted(['google', 'tiktok'], 'reel')).toEqual([]);
    expect(sizesWanted(null, 'photo')).toEqual([]);
  });
});

describe('rt596 — the album is cut to the cover', () => {
  const assets = [{ id: 'p1', url: raw(1) }, { id: 'p2', url: raw(2), focus: [0.3, 0.6] as [number, number] }, { id: 'p3', url: raw(3) }];
  it('every picture after the cover that is still an original is wanted, with where its subject is', () => {
    const media = [{ url: raw(1), kind: 'image' }, { url: raw(2), kind: 'image' }, { url: raw(3), kind: 'image' }];
    expect(slidesWanted(media, assets)).toEqual([{ at: 1, asset: 'p2', focus: [0.3, 0.6] }, { at: 2, asset: 'p3' }]);
  });
  it('one already cut, a video, or a picture the team added by hand is left alone', () => {
    const media = [{ url: A, kind: 'image' }, { url: 'https://media.x/a/slide-2.jpg', kind: 'image' }, { url: raw(3), kind: 'video' }, { url: 'https://else.where/x.jpg', kind: 'image' }];
    expect(slidesWanted(media, assets)).toEqual([]);
  });
  it('a cut picture replaces only its own place, and never the cover or a video', () => {
    const media = [{ url: A, kind: 'image' }, { url: raw(2), kind: 'image' }, { url: raw(3), kind: 'video' }];
    expect(withSlide(media, 1, 'https://media.x/a/s2.jpg')).toEqual([{ url: A, kind: 'image' }, { url: 'https://media.x/a/s2.jpg', kind: 'image' }, { url: raw(3), kind: 'video' }]);
    expect(withSlide(media, 0, 'https://media.x/a/s.jpg')).toBeNull();
    expect(withSlide(media, 2, 'https://media.x/a/s.jpg')).toBeNull();
    expect(withSlide(media, 9, 'https://media.x/a/s.jpg')).toBeNull();
    expect(withSlide(media, 1, 'javascript:alert(1)')).toBeNull();
  });
});

describe('rt596 — Google is sent the wide cover, the others the 4:5', () => {
  const single = { ...withSized({ kind: 'photo' } as Record<string, unknown>, 'wide', 0, W), cover: A };
  const media = [{ url: A, kind: 'image' }, { url: raw(2), kind: 'image' }];
  it('a single design: Google gets the wide file in the cover’s place, the album after it unchanged', () => {
    expect(mediaForChannel('google', media, single)).toEqual([{ url: W, kind: 'image' }, { url: raw(2), kind: 'image' }]);
  });
  it('Facebook, Instagram and TikTok get the post’s own media', () => {
    for (const c of ['facebook', 'instagram', 'tiktok']) expect(mediaForChannel(c, media, single)).toEqual(media);
  });
  it('a cover the team replaced no longer matches: Google gets the post’s picture as it is', () => {
    const swapped = [{ url: 'https://media.x/a/new.jpg', kind: 'image' }];
    expect(mediaForChannel('google', swapped, single)).toEqual(swapped);
  });
  it('with options, the wide file follows the option the team chose', () => {
    let spec: Record<string, unknown> = { kind: 'photo', rendered: [A, A2] };
    spec = withSized(spec, 'wide', 0, W); spec = withSized(spec, 'wide', 1, W2);
    expect(sizedUrl(spec, A, 'wide')).toBe(W);
    expect(sizedUrl(spec, A2, 'wide')).toBe(W2);
    expect(sizedUrl({ ...spec, sized: { wide: [W] } }, A2, 'wide')).toBeNull();   // that option's wide was never drawn
  });
  it('a video post, an old post with no record, and junk are untouched', () => {
    const v = [{ url: 'https://media.x/a/r.mp4', kind: 'video' }];
    expect(mediaForChannel('google', v, single)).toEqual(v);
    expect(mediaForChannel('google', media, null)).toEqual(media);
    expect(mediaForChannel('google', media, { sized: 'x', cover: A })).toEqual(media);
    expect(mediaForChannel('google', [], single)).toEqual([]);
  });
  it('only an https file is ever recorded or sent', () => {
    const bad = { ...withSized({} as Record<string, unknown>, 'wide', 0, 'http://plain/x.jpg'), cover: A };
    expect(sizedUrl(bad, A, 'wide')).toBeNull();
    expect(sizedUrls(bad)).toEqual([]);
  });
  it('the clean-up sees every extra file on the post', () => {
    let spec: Record<string, unknown> = {};
    spec = withSized(spec, 'wide', 0, W); spec = withSized(spec, 'wide', 2, W2);
    expect(sizedUrls(spec).sort()).toEqual([W, W2].sort());
    expect(sizedUrls(null)).toEqual([]);
  });
});

/**
 * The designer's uploads change a post only inside the salon it belongs to.
 * A tiny in-memory table that honours `where` stands in for the database.
 */
describe('rt596 — a design part is saved to its own salon’s post only (tenant isolation)', () => {
  function make() {
    const posts = [
      { id: 'post-a', tenantId: 'tenant-a', designState: 'todo', status: 'draft', channels: ['facebook', 'google'], designSpec: { kind: 'photo' }, media: [{ url: raw(1), kind: 'image' }, { url: raw(2), kind: 'image' }] },
      { id: 'post-b', tenantId: 'tenant-b', designState: 'todo', status: 'draft', channels: ['facebook', 'google'], designSpec: { kind: 'photo' }, media: [{ url: 'https://media.x/b/1.jpg', kind: 'image' }, { url: 'https://media.x/b/2.jpg', kind: 'image' }] },
    ] as Record<string, unknown>[];
    const hit = (w: Record<string, unknown>) => (p: Record<string, unknown>) => Object.entries(w).every(([k, v]) => (v && typeof v === 'object' && 'in' in (v as object) ? ((v as { in: unknown[] }).in).includes(p[k]) : p[k] === v));
    const db = {
      scheduledPost: {
        findFirst: async ({ where }: { where: Record<string, unknown> }) => posts.find(hit(where)) ?? null,
        updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => { const rows = posts.filter(hit(where)); rows.forEach((r) => Object.assign(r, data)); return { count: rows.length }; },
      },
    };
    const audit = { log: jest.fn(async () => undefined) };
    const svc = new AutopilotService(db as never, audit as never, {} as never);
    const user = (tenantId: string) => ({ userId: 'u', role: UserRole.SALON_ADMIN, tenantId } as never);
    return { svc, posts, user, audit };
  }

  it('salon A’s page records an album cut and a wide cover on its own post, and the post is still waiting for its cover', async () => {
    const { svc, posts, user } = make();
    await svc.designDone(user('tenant-a'), 'post-a', { url: 'https://media.x/a/s2.jpg', slide: 1 });
    await svc.designDone(user('tenant-a'), 'post-a', { url: W, size: 'wide' });
    expect(posts[0].media).toEqual([{ url: raw(1), kind: 'image' }, { url: 'https://media.x/a/s2.jpg', kind: 'image' }]);
    expect(posts[0].designState).toBe('todo');
    await svc.designDone(user('tenant-a'), 'post-a', { url: A });
    expect(posts[0].designState).toBe('done');
    expect(mediaForChannel('google', posts[0].media as never, posts[0].designSpec)[0].url).toBe(W);
    expect(mediaForChannel('facebook', posts[0].media as never, posts[0].designSpec)[0].url).toBe(A);
  });

  it('salon A cannot put a cover, an album cut or a wide cover on salon B’s post', async () => {
    const { svc, posts, user } = make();
    const before = JSON.stringify(posts[1]);
    await expect(svc.designDone(user('tenant-a'), 'post-b', { url: A })).rejects.toThrow();
    await expect(svc.designDone(user('tenant-a'), 'post-b', { url: A, slide: 1 })).rejects.toThrow();
    await expect(svc.designDone(user('tenant-a'), 'post-b', { url: W, size: 'wide' })).rejects.toThrow();
    expect(JSON.stringify(posts[1])).toBe(before);
  });

  it('a cut aimed at the cover or outside the album is refused, and an unknown size is treated as the cover', async () => {
    const { svc, posts, user } = make();
    await expect(svc.designDone(user('tenant-a'), 'post-a', { url: A, slide: 0 })).rejects.toThrow();
    await expect(svc.designDone(user('tenant-a'), 'post-a', { url: A, slide: 7 })).rejects.toThrow();
    expect(posts[0].designState).toBe('todo');
    await svc.designDone(user('tenant-a'), 'post-a', { url: A, size: 'huge' });
    expect(posts[0].designState).toBe('done');
    expect((posts[0].media as { url: string }[])[0].url).toBe(A);
  });
});

import { designOptionsOf } from './post-sizes';
describe('rt606 — the design options shown where the post is looked at', () => {
  const spec = { options: [{ compose: 'poster', name: 'Áp phích' }, { compose: 'swatch', name: 'Bảng màu' }, { template: { name: 'Mẫu của Hà' } }], rendered: ['https://m/1.jpg', null, 'https://m/3.jpg'] };
  it('each drawn option has its name, picture and number; the one on the post is marked; one not drawn yet is left out', () => {
    expect(designOptionsOf(spec, 'https://m/3.jpg')).toEqual([
      { opt: 0, name: 'Áp phích', url: 'https://m/1.jpg', on: false },
      { opt: 2, name: 'Mẫu của Hà', url: 'https://m/3.jpg', on: true },
    ]);
  });
  it('a post with a single design, or none, offers nothing to choose', () => {
    expect(designOptionsOf({ compose: 'poster' }, 'https://m/1.jpg')).toEqual([]);
    expect(designOptionsOf(null, null)).toEqual([]);
  });
});

import { slidesToOriginals } from './post-sizes';
describe('rt615 before a redesign the album goes back to its originals', () => {
  const media = [{ url: 'https://m/cover.jpg', kind: 'image' }, { url: 'https://m/cut2.jpg', kind: 'image' }, { url: 'https://m/cut3.jpg', kind: 'image' }];
  it('the cover is left; each album picture becomes its original', () => {
    expect(slidesToOriginals(media, ['https://m/a1.jpg', 'https://m/a2.jpg', 'https://m/a3.jpg'])).toEqual([{ url: 'https://m/cover.jpg', kind: 'image' }, { url: 'https://m/a2.jpg', kind: 'image' }, { url: 'https://m/a3.jpg', kind: 'image' }]);
  });
  it('nothing is touched when the album does not line up with the photos, has one picture, or is already the originals', () => {
    expect(slidesToOriginals(media, ['https://m/a1.jpg', 'https://m/a2.jpg'])).toBeNull();
    expect(slidesToOriginals([media[0]], ['https://m/a1.jpg'])).toBeNull();
    expect(slidesToOriginals([media[0], { url: 'https://m/a2.jpg', kind: 'image' }], ['https://m/a1.jpg', 'https://m/a2.jpg'])).toBeNull();
    expect(slidesToOriginals(null, [])).toBeNull();
  });
  it('a clip in the album and a missing original are left as they are', () => {
    const withClip = [media[0], { url: 'https://m/v.mp4', kind: 'video' }, media[2]];
    expect(slidesToOriginals(withClip, ['https://m/a1.jpg', null, 'https://m/a3.jpg'])).toEqual([media[0], { url: 'https://m/v.mp4', kind: 'video' }, { url: 'https://m/a3.jpg', kind: 'image' }]);
  });
});
