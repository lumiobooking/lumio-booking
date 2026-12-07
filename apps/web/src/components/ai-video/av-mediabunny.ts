/**
 * Mediabunny (MPL-2.0, v1.66.0) — reads footage and writes the MP4 in the
 * browser. Vendored as one file under /public/vendor and loaded only when a
 * video is exported, so no new npm dependency and no cost to any other page.
 */
const URL_ = '/vendor/mediabunny-1.66.0.min.mjs';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Mb = any;
let loading: Promise<Mb> | null = null;
export function loadMediabunny(): Promise<Mb> {
  if (!loading) {
    const load = new Function('u', 'return import(u)') as (u: string) => Promise<Mb>;
    loading = load(URL_).catch((e) => { loading = null; throw e; });
  }
  return loading;
}
