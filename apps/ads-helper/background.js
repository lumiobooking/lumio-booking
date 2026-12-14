/**
 * Lumio Ads Helper — background.
 *
 * The only place that talks to Lumio. It holds the token of ONE run (bought
 * with the code the owner typed) and forwards the page's "here is the screen"
 * to Lumio. It reads nothing from the page itself and stores no page content.
 */
const API = 'https://api.lumiobooking.com/api';

async function call(path, body, token) {
  const res = await fetch(API + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(body || {}),
  });
  let data = null;
  try { data = await res.json(); } catch { data = null; }
  if (!res.ok) return { ok: false, status: res.status, message: (data && data.message) || 'Lumio không trả lời (' + res.status + ').' };
  return { ok: true, data };
}

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  (async () => {
    if (msg && msg.type === 'pair') {
      const r = await call('/ads-helper/pair', { code: String(msg.code || '') });
      if (r.ok) await chrome.storage.local.set({ run: { token: r.data.token, salon: r.data.salon, steps: r.data.steps, paused: false, at: Date.now() } });
      reply(r.ok ? { ok: true, salon: r.data.salon } : r);
      return;
    }
    if (msg && msg.type === 'tick') {
      const { run } = await chrome.storage.local.get('run');
      if (!run || !run.token) { reply({ ok: false, status: 0, message: 'Chưa kết nối.' }); return; }
      const r = await call('/ads-helper/tick', msg.body, run.token);
      // The run is over, or Lumio no longer knows this token: forget it.
      if ((r.ok && r.data.state === 'end') || (!r.ok && r.status === 401)) await chrome.storage.local.remove('run');
      reply(r);
      return;
    }
    if (msg && msg.type === 'forget') { await chrome.storage.local.remove('run'); reply({ ok: true }); return; }
    reply({ ok: false, message: 'unknown' });
  })();
  return true; // async reply
});
