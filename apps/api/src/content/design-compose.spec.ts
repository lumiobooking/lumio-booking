/**
 * rt592 — which compositions a trade's photo post is drawn in.
 */
import { COMPOSE_NAMES, composesFor, styleFor } from './design-style';
import { designSpecFor, withCompose } from './autopilot';
import { dayIndex } from './plan-draft.service';

describe('rt592 compositions by trade', () => {
  it('leads with the trade\'s own layout', () => {
    expect(composesFor('NAIL', 4)[0]).toBe('swatch');
    expect(composesFor('RESTAURANT', 1)[0]).toBe('ticket');
    expect(composesFor('CAFE', 1)[0]).toBe('label');
    expect(composesFor('SPA', 1)[0]).toBe('ritual');
    expect(composesFor('DENTAL', 1)[0]).toBe('smile');
  });
  it('gives up to three, all different, each with a name the team can read', () => {
    for (const k of ['NAIL', 'LASH', 'HAIR', 'SPA', 'MASSAGE', 'DENTAL', 'RESTAURANT', 'FAST_FOOD', 'CAFE', 'REAL_ESTATE', 'SERVICE']) {
      const c = composesFor(k, 4);
      expect(c.length).toBe(3);
      expect(new Set(c).size).toBe(3);
      for (const x of c) expect(COMPOSE_NAMES[x]).toBeTruthy();
    }
  });
  it('leaves out the photo grid when the post has one photo', () => {
    expect(composesFor('NAIL', 1)).toEqual(['swatch', 'poster']);
    expect(composesFor('DENTAL', 1)).not.toContain('grid');
  });
  it('turns from post to post so a feed does not repeat one layout', () => {
    const a = composesFor('RESTAURANT', 3, 0)[0]; const b = composesFor('RESTAURANT', 3, 1)[0]; const c = composesFor('RESTAURANT', 3, 2)[0];
    expect(new Set([a, b, c]).size).toBe(3);
    expect(composesFor('RESTAURANT', 3, 3)[0]).toBe(a);
  });
  it('an unknown trade gets the layouts that suit any trade', () => {
    expect(composesFor('SOMETHING_ELSE', 2)[0]).toBe('poster');
    expect(composesFor(null, 1)).toEqual(['poster', 'smile']);
  });
  it('the day of the plan turns the layouts', () => {
    expect(dayIndex('2026-12-24')).toBe(24);
    expect(dayIndex(undefined)).toBe(0);
  });
  it('the autopilot\'s photo spec carries a composition; a reel does not', () => {
    const o = { headline: 'Phở bò', lang: 'vi' as const, accent: '', salon: 'Phở Anh Vũ', link: 'x', style: styleFor('RESTAURANT'), framing: null };
    const photo = designSpecFor({ kind: 'photo', assetIds: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] }, 0, o);
    expect(photo.compose).toBe('ticket');
    expect(photo.assetIds).toHaveLength(6); // rt720: a post shows up to six
    expect(designSpecFor({ kind: 'video', assetIds: ['a'] }, 0, o).compose).toBeUndefined();
    // an older caller with no trade style still gets the plain spec
    expect(designSpecFor({ kind: 'photo', assetIds: ['a'] }, 0, { ...o, style: undefined }).compose).toBeUndefined();
  });
  it('rt593: a photo post queued before the compositions existed gets its trade\'s layout when handed to the renderer', () => {
    const old = { kind: 'photo', industry: 'NAIL', headline: 'Winter Sparkle Set', assetIds: ['a', 'b', 'c'] };
    const out = withCompose(old, 'post-1');
    expect(['swatch', 'grid', 'poster']).toContain(out.compose);
    expect(old).not.toHaveProperty('compose'); // the stored spec is not touched
    expect(withCompose(old, 'post-1').compose).toBe(out.compose); // the same post always gets the same layout
  });
  it('rt593: leaves reels, chosen compositions, option sets, templates and trade-less specs alone', () => {
    expect(withCompose({ kind: 'reel', industry: 'NAIL', assetIds: ['a'] }, 'x')).not.toHaveProperty('compose');
    expect(withCompose({ kind: 'photo', industry: 'NAIL', compose: 'grid', assetIds: ['a', 'b'] }, 'x').compose).toBe('grid');
    expect(withCompose({ kind: 'photo', industry: 'NAIL', options: [{ template: {} }], assetIds: ['a'] }, 'x')).not.toHaveProperty('compose');
    expect(withCompose({ kind: 'photo', industry: 'NAIL', template: { id: 't' }, assetIds: ['a'] }, 'x')).not.toHaveProperty('compose');
    expect(withCompose({ kind: 'photo', assetIds: ['a'] }, 'x')).not.toHaveProperty('compose');
  });
  it('rt593: one photo never gets the grid', () => {
    for (const id of ['a', 'b', 'c', 'd', 'e', 'f']) expect(withCompose({ kind: 'photo', industry: 'NAIL', assetIds: ['only'] }, id).compose).not.toBe('grid');
  });
});
