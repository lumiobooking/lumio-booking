'use client';

/**
 * rt353: give the AI office a job by voice. The browser records what the
 * owner says (press, speak, press again — or it stops by itself after a
 * minute); the API turns it into words and, when the words open with an
 * assistant's name ("Mây ơi, …"), says who it is for. The words land in the
 * job box for the owner to read and send: nothing is assigned by the mic alone.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from '../../lib/api';

export type VoiceState = 'idle' | 'listening' | 'reading';
export const VOICE_MAX_SECONDS = 60;

/** The first recording format this browser can make (Chrome/Android: webm; Safari/iPhone: mp4). */
export function pickMime(isSupported: (t: string) => boolean): string {
  return ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/ogg'].find((t) => {
    try { return isSupported(t); } catch { return false; }
  }) ?? '';
}

export function canRecord(): boolean {
  return typeof window !== 'undefined' && typeof window.MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
}

const toBase64 = (b: Blob) => new Promise<string>((ok, bad) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result ?? '').replace(/^data:[^,]*,/, ''));
  r.onerror = () => bad(r.error);
  r.readAsDataURL(b);
});

export function useVoiceCommand(token: string | null, vi: boolean, onHeard: (text: string, agent: string | null) => void) {
  const [state, setState] = useState<VoiceState>('idle');
  const [secs, setSecs] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const tick = useRef<ReturnType<typeof setInterval> | null>(null);
  const heard = useRef(onHeard);
  heard.current = onHeard;
  const L = (v: string, e: string) => (vi ? v : e);

  const release = useCallback(() => {
    if (tick.current) { clearInterval(tick.current); tick.current = null; }
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  }, []);
  useEffect(() => () => { try { if (rec.current?.state === 'recording') rec.current.stop(); } catch { /* gone */ } release(); }, [release]);

  const stop = useCallback(() => {
    try { if (rec.current?.state === 'recording') rec.current.stop(); } catch { release(); setState('idle'); }
  }, [release]);

  const start = useCallback(async () => {
    if (state !== 'idle') return;
    setError(null);
    if (!canRecord()) { setError(L('Trình duyệt này chưa ghi âm được — mở bằng Chrome hoặc Safari mới.', 'This browser cannot record — use a recent Chrome or Safari.')); return; }
    let s: MediaStream;
    try { s = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch { setError(L('Chưa được dùng micro — bấm cho phép micro trên trình duyệt rồi thử lại.', 'No microphone access — allow the microphone and try again.')); return; }
    stream.current = s;
    const mime = pickMime((t) => MediaRecorder.isTypeSupported(t));
    const m = new MediaRecorder(s, mime ? { mimeType: mime } : undefined);
    const chunks: Blob[] = [];
    m.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    m.onstop = async () => {
      release();
      const blob = new Blob(chunks, { type: m.mimeType || mime || 'audio/webm' });
      if (blob.size < 1_500) { setState('idle'); setError(L('Chưa nghe thấy gì — bấm micro và nói lại nhé.', 'Nothing heard — tap the mic and speak again.')); return; }
      setState('reading');
      try {
        const r = await apiFetch<{ text: string | null; agent: string | null; reason: string | null }>('/ai-office/voice', { method: 'POST', token, body: { audio: await toBase64(blob), mime: blob.type, lang: vi ? 'vi' : 'en' } });
        if (r?.text) heard.current(r.text, r.agent);
        else setError(r?.reason === 'NO_SPEECH_ENGINE'
          ? L('Hệ thống chưa bật chép lời giọng nói — báo đội Lumio.', 'Speech-to-text is not switched on — tell the Lumio team.')
          : L('Chưa nghe rõ — nói chậm và gần máy hơn rồi thử lại.', 'Could not make it out — speak a little slower and closer.'));
      } catch {
        setError(L('Không gửi được bản ghi — kiểm tra mạng rồi thử lại.', 'Could not send the recording — check the connection.'));
      } finally { setState('idle'); }
    };
    rec.current = m;
    m.start();
    setSecs(0);
    setState('listening');
    tick.current = setInterval(() => {
      setSecs((n) => {
        if (n + 1 >= VOICE_MAX_SECONDS) { try { m.stop(); } catch { /* stopped */ } }
        return n + 1;
      });
    }, 1000);
  }, [state, token, vi, release]); // eslint-disable-line react-hooks/exhaustive-deps

  return { state, secs, error, start, stop, clearError: () => setError(null) };
}
