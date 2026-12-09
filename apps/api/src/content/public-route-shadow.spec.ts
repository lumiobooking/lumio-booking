import 'reflect-metadata';
import { PATH_METADATA, METHOD_METADATA } from '@nestjs/common/constants';
import { RequestMethod } from '@nestjs/common';
import { PublicReviewController } from './public-review.controller';
import { ReviewsController } from '../reviews/reviews.controller';

/**
 * rt372: the plan link's "Mẫu đang hot" never showed because
 * GET public/review/:token/samples has the same shape as the customer review
 * page's GET public/review/:slug/:staffId, registered first. Here every GET
 * of the plan-link controller is checked against every GET of the review
 * controller: two paths with the same number of segments, where each segment
 * is a parameter on either side or equal, are the same route to Express.
 */
function routes(ctrl: new (...a: never[]) => unknown): { method: number; path: string }[] {
  const base = String(Reflect.getMetadata(PATH_METADATA, ctrl) ?? '');
  const proto = ctrl.prototype as Record<string, unknown>;
  return Object.getOwnPropertyNames(proto).filter((k) => k !== 'constructor' && typeof proto[k] === 'function').flatMap((k) => {
    const fn = proto[k] as object;
    const p = Reflect.getMetadata(PATH_METADATA, fn);
    const m = Reflect.getMetadata(METHOD_METADATA, fn);
    if (p === undefined || m === undefined) return [];
    return [{ method: m as number, path: [base, String(p)].filter(Boolean).join('/').replace(/\/+/g, '/').replace(/^\//, '') }];
  });
}
const same = (a: string, b: string) => {
  const x = a.split('/'); const y = b.split('/');
  return x.length === y.length && x.every((s, i) => s === y[i] || s.startsWith(':') || y[i].startsWith(':'));
};

describe('rt372 public routes are not shadowed', () => {
  it('the plan link\'s samples list has a path of its own', () => {
    const mine = routes(PublicReviewController).filter((r) => r.method === RequestMethod.GET);
    const theirs = routes(ReviewsController).filter((r) => r.method === RequestMethod.GET);
    const list = mine.find((r) => r.path.endsWith('samples/all'));
    expect(list).toBeDefined();
    for (const t of theirs) expect({ path: list!.path, clashesWith: same(list!.path, t.path) ? t.path : null }).toEqual({ path: list!.path, clashesWith: null });
  });

  it('the ads proposal on the link has paths of their own too', () => {
    const mine = routes(PublicReviewController).filter((r) => r.method === RequestMethod.GET);
    const theirs = routes(ReviewsController).filter((r) => r.method === RequestMethod.GET);
    const view = mine.find((r) => r.path.endsWith('ads/view'));
    expect(view).toBeDefined();
    for (const t of theirs) expect(same(view!.path, t.path)).toBe(false);
  });

  it('knows the clash it fixes (the old two-segment path is shadowed)', () => {
    expect(same('public/review/:token/samples', 'public/review/:slug/:staffId')).toBe(true);
    expect(same('public/review/:token/samples/all', 'public/review/:slug/:staffId')).toBe(false);
  });
});
