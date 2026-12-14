/**
 * Lumio Ads Helper — background.
 *
 * The only place that talks to Lumio. It holds:
 *   - `run`:  the token of ONE run in progress (bought with the owner's code, or
 *             claimed by a linked computer);
 *   - `link`: this computer's link to ONE salon, so the next run the owner
 *             starts in Lumio is picked up without typing a code. A link can
 *             only claim a run the owner started; it starts nothing.
 * It reads nothing from the page itself and stores no page content.
 */
const API = 'https://api.lumiobooking.com/api';

async function call(path, body, token) {
  let res;
  try {
    res = await fetch(API + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
      body: JSON.stringify(body || {}),
    });
  } catch { return { ok: false, status: 0, message: 'Không nối được với Lumio.' }; }
  let data = null;
  try { data = await res.json(); } catch { data = null; }
  if (!res.ok) return { ok: false, status: res.status, message: (data && data.message) || 'Lumio không trả lời (' + res.status + ').' };
  return { ok: true, data };
}

function machineLabel() {
  const ua = navigator.userAgent || '';
  const os = /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'Mac' : /CrOS/.test(ua) ? 'Chromebook' : /Linux/.test(ua) ? 'Linux' : 'máy tính';
  return 'Chrome trên ' + os;
}

/** A small JPEG of the visible tab (about 960 px wide), or null when Chrome will not give one. */
async function shot(windowId) {
  try {
    const url = await chrome.tabs.captureVisibleTab(windowId, { format: 'jpeg', quality: 60 });
    const bmp = await createImageBitmap(await (await fetch(url)).blob());
    const w = Math.min(960, bmp.width), h = Math.round(bmp.height * (w / bmp.width));
    const c = new OffscreenCanvas(w, h);
    c.getContext('2d').drawImage(bmp, 0, 0, w, h);
    const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.5 });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  } catch { return null; }
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  (async () => {
    const type = msg && msg.type;
    if (type === 'pair') {
      const r = await call('/ads-helper/pair', { code: String(msg.code || ''), label: machineLabel(), remember: msg.remember !== false });
      if (r.ok) {
        await chrome.storage.local.set({ run: { token: r.data.token, salon: r.data.salon, steps: r.data.steps, at: Date.now() } });
        if (r.data.link) await chrome.storage.local.set({ link: { token: r.data.link, salon: r.data.salon, at: Date.now() } });
      }
      reply(r.ok ? { ok: true, salon: r.data.salon, linked: !!r.data.link } : r);
      return;
    }
    if (type === 'claim') {
      const { link, run } = await chrome.storage.local.get(['link', 'run']);
      if (run && run.token) { reply({ ok: true, has: true }); return; }
      if (!link || !link.token) { reply({ ok: false, status: 0 }); return; }
      const r = await call('/ads-helper/claim', {}, link.token);
      if (!r.ok && r.status === 401) { await chrome.storage.local.remove('link'); reply(r); return; }
      if (r.ok && r.data.run) { await chrome.storage.local.set({ run: { token: r.data.run.token, salon: r.data.run.salon, steps: r.data.run.steps, at: Date.now() } }); reply({ ok: true, has: true }); return; }
      reply({ ok: true, has: false });
      return;
    }
    if (type === 'tick') {
      const { run } = await chrome.storage.local.get('run');
      if (!run || !run.token) { reply({ ok: false, status: 401, message: 'Chưa kết nối.' }); return; }
      const r = await call('/ads-helper/tick', msg.body, run.token);
      // The run is over, or Lumio no longer knows this token: forget it.
      if ((r.ok && r.data.state === 'end') || (!r.ok && r.status === 401)) await chrome.storage.local.remove('run');
      reply(r);
      return;
    }
    if (type === 'frame') {
      const { run } = await chrome.storage.local.get('run');
      if (!run || !run.token || !sender.tab) { reply({ ok: false }); return; }
      const jpeg = await shot(sender.tab.windowId);
      if (!jpeg) { reply({ ok: false }); return; }
      reply(await call('/ads-helper/frame', { jpeg, note: String(msg.note || '').slice(0, 160) }, run.token));
      return;
    }
    if (type === 'image') {
      const { run } = await chrome.storage.local.get('run');
      if (!run || !run.token) { reply({ ok: false }); return; }
      reply(await call('/ads-helper/image', {}, run.token));
      return;
    }
    if (type === 'forget') { await chrome.storage.local.remove('run'); reply({ ok: true }); return; }
    if (type === 'unlink') { await chrome.storage.local.remove(['run', 'link']); reply({ ok: true }); return; }
    reply({ ok: false, message: 'unknown' });
  })();
  return true; // async reply
});
