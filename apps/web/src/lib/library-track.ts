/**
 * rt706 — THE TRACK THE QUEUE CHOSE, FETCHED. One place for the three pages that draw a video. A track that ships with
 * the app (id lumio-…) is a file of this site; one the team added comes from the API. Not found → null: the video keeps
 * the machine-made music.
 */
import { apiBlob } from './api';

export async function trackBlob(track: { id: string } | null | undefined, token: string | null): Promise<Blob | null> {
  if (!track?.id) return null;
  try {
    if (/^lumio-[a-z]+-\d{2}$/.test(track.id)) { const r = await fetch(`/music/${track.id}.mp3`); return r.ok ? await r.blob() : null; }
    return token ? await apiBlob(`/music/${encodeURIComponent(track.id)}/bytes`, token, 120_000) : null;
  } catch { return null; }
}
