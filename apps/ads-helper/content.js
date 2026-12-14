/**
 * Lumio Ads Helper — the part that lives in the Ads Manager tab.
 *
 * It does three things and nothing else:
 *   1. describes the screen to Lumio as a list of controls (labels, never
 *      passwords, never the whole page);
 *   2. performs the ONE action Lumio answers with — click, type, key, scroll —
 *      after checking it again against the same "never press" list Lumio uses;
 *   3. shows the owner what is happening, with Pause and Stop always there.
 *
 * It never presses Publish, never touches payment, and stops on any sign-in or
 * security screen. The campaign is left as a draft for the owner to publish.
 */
(() => {
  if (window.__lumioAdsHelper) return;
  const ext = typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage ? chrome : null;
  const send = (msg) => (window.__lumioTestSend ? window.__lumioTestSend(msg) : ext.runtime.sendMessage(msg));
  const store = {
    get: async () => (window.__lumioTestRun !== undefined ? window.__lumioTestRun : (await ext.storage.local.get('run')).run || null),
    set: async (run) => { if (window.__lumioTestRun !== undefined) window.__lumioTestRun = run; else await ext.storage.local.set({ run }); },
  };

  // The same rail as the server (ads-run.ts FORBIDDEN): defence in depth.
  const FORBIDDEN = /(?<![\p{L}\p{N}])(publish|đăng|xuất bản|phát hành|go live|boost|quảng cáo bài viết|pay now|pay|thanh toán|add (a )?payment|payment method|phương thức thanh toán|billing|add funds|nạp tiền|delete|xo[áa]|discard|hủy bản nháp|bỏ bản nháp|remove (account|page|people)|deactivate|close account|turn on campaign|bật chiến dịch|confirm purchase|place order|change password|đổi mật khẩu|add people|assign partner|share (ad )?account)(?![\p{L}\p{N}])/iu;
  const SELECTOR = 'button,[role="button"],a[href],input:not([type="hidden"]),textarea,select,[role="combobox"],[role="option"],[role="radio"],[role="checkbox"],[role="switch"],[role="tab"],[role="menuitem"],[role="menuitemradio"],[role="link"],[role="textbox"],[contenteditable="true"]';
  const MAX = 260;
  let els = [];

  const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  function visible(el) {
    if (el.closest('#lumio-ads-helper')) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05;
  }
  function labelOf(el) {
    const aria = el.getAttribute('aria-label');
    if (aria) return clean(aria);
    const by = el.getAttribute('aria-labelledby');
    if (by) { const t = by.split(/\s+/).map((id) => document.getElementById(id)?.textContent || '').join(' '); if (clean(t)) return clean(t); }
    if (el.id) { const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`); if (l && clean(l.textContent)) return clean(l.textContent); }
    const wrap = el.closest('label'); if (wrap && clean(wrap.textContent)) return clean(wrap.textContent);
    const own = clean(el.innerText || el.textContent);
    if (own) return own;
    return clean(el.getAttribute('placeholder') || el.getAttribute('title') || el.getAttribute('name') || '');
  }
  function roleOf(el) {
    const r = el.getAttribute('role'); if (r) return r;
    const t = el.tagName.toLowerCase();
    if (t === 'a') return 'link';
    if (t === 'input') { const ty = (el.getAttribute('type') || 'text').toLowerCase(); return ty === 'checkbox' || ty === 'radio' ? ty : ty === 'submit' || ty === 'button' ? 'button' : 'textbox'; }
    if (t === 'textarea' || el.isContentEditable) return 'textbox';
    return t;
  }
  /** The screen as Lumio sees it. A password box is never described. */
  function snapshot() {
    // When a dialog is open, only what is inside the top one can be used.
    const dialogs = [...document.querySelectorAll('[role="dialog"],[aria-modal="true"]')].filter(visible);
    const root = dialogs.length ? dialogs[dialogs.length - 1] : document;
    const all = [...root.querySelectorAll(SELECTOR)].filter(visible).filter((el) => (el.getAttribute('type') || '').toLowerCase() !== 'password');
    const inView = (el) => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; };
    const picked = [...all.filter(inView), ...all.filter((e) => !inView(e))].slice(0, MAX);
    els = picked;
    return picked.map((el, i) => {
      const role = roleOf(el);
      const o = { i, role, label: labelOf(el).slice(0, 90) };
      const val = 'value' in el && typeof el.value === 'string' ? el.value : el.isContentEditable ? el.innerText : '';
      if (clean(val) && role !== 'button') o.value = clean(val).slice(0, 120);
      const on = el.getAttribute('aria-checked') === 'true' || el.getAttribute('aria-selected') === 'true' || el.getAttribute('aria-pressed') === 'true' || el.checked === true;
      if (on) o.on = true;
      return o;
    });
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let ring = null, cursor = null;
  /** The AI's own pointer: it glides to the control, then the click shows as a ripple. */
  async function pointTo(el) {
    if (!cursor) {
      cursor = document.createElement('div');
      cursor.style.cssText = 'position:fixed;z-index:2147483646;pointer-events:none;left:60px;top:60px;transition:left .45s cubic-bezier(.2,.7,.2,1),top .45s cubic-bezier(.2,.7,.2,1);display:flex;align-items:flex-start;gap:4px';
      cursor.innerHTML = '<svg width="22" height="26" viewBox="0 0 22 26" aria-hidden="true"><path d="M2 2l17 9-7.5 2.2L8 21z" fill="#d23a17" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg><span style="margin-top:14px;padding:2px 8px;border-radius:99px;background:#1b1340;color:#fff;font:700 11px system-ui,sans-serif;white-space:nowrap">Lumio AI</span>';
      document.documentElement.appendChild(cursor);
    }
    const r = el.getBoundingClientRect();
    cursor.style.display = 'flex';
    cursor.style.left = Math.round(r.left + Math.min(r.width / 2, 120)) + 'px';
    cursor.style.top = Math.round(r.top + r.height / 2) + 'px';
    await sleep(500);
  }
  function ripple(el) {
    const r = el.getBoundingClientRect();
    const d = document.createElement('div');
    const x = r.left + Math.min(r.width / 2, 120), y = r.top + r.height / 2;
    d.style.cssText = `position:fixed;z-index:2147483646;pointer-events:none;left:${x - 6}px;top:${y - 6}px;width:12px;height:12px;border-radius:50%;background:rgba(210,58,23,.45);transition:all .45s ease-out`;
    document.documentElement.appendChild(d);
    requestAnimationFrame(() => { d.style.transform = 'scale(5)'; d.style.opacity = '0'; });
    setTimeout(() => d.remove(), 500);
  }
  /** Attach the plan's own image (fetched from Lumio by the background) to the page's file box. */
  async function attachImage() {
    const r = await send({ type: 'image' });
    if (!r || !r.ok || !r.data || !r.data.base64) return { ok: false, note: 'không lấy được ảnh của kế hoạch' };
    const dialogs = [...document.querySelectorAll('[role="dialog"]')].filter(visible);
    const scope = dialogs.length ? dialogs[dialogs.length - 1] : document;
    const boxes = [...scope.querySelectorAll('input[type="file"]'), ...document.querySelectorAll('input[type="file"]')].filter((i) => !i.accept || /image|\.jpe?g|\.png|\*/i.test(i.accept));
    const input = boxes[0];
    if (!input) return { ok: false, note: 'chưa thấy ô tải ảnh, cần mở hộp tải ảnh trước' };
    const bin = atob(r.data.base64); const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], r.data.name || 'lumio-ad.jpg', { type: r.data.mime || 'image/jpeg' }));
    input.files = dt.files;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return { ok: true };
  }
  function highlight(el) {
    if (!ring) { ring = document.createElement('div'); ring.style.cssText = 'position:fixed;z-index:2147483646;pointer-events:none;border:3px solid #d23a17;border-radius:8px;box-shadow:0 0 0 4px rgba(210,58,23,.25);transition:all .15s'; document.documentElement.appendChild(ring); }
    const r = el.getBoundingClientRect();
    Object.assign(ring.style, { display: 'block', left: r.left - 4 + 'px', top: r.top - 4 + 'px', width: r.width + 8 + 'px', height: r.height + 8 + 'px' });
    setTimeout(() => { if (ring) ring.style.display = 'none'; }, 1400);
  }
  function setValue(el, text) {
    el.focus();
    if (el.isContentEditable) {
      document.execCommand('selectAll', false);
      document.execCommand('insertText', false, text);
      return;
    }
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) setter.call(el, text); else el.value = text;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }
  /** Do the one action. Returns { ok, note }. */
  async function perform(act) {
    try {
      if (act.do === 'wait' || act.do === 'step_done' || act.do === 'need_human') return { ok: true };
      if (act.do === 'upload') return await attachImage();
      if (act.do === 'scroll') {
        const dialogs = [...document.querySelectorAll('[role="dialog"]')].filter(visible);
        const box = [...(dialogs.length ? dialogs[dialogs.length - 1] : document).querySelectorAll('*')].find((e) => e.scrollHeight > e.clientHeight + 40 && /(auto|scroll)/.test(getComputedStyle(e).overflowY)) || document.scrollingElement;
        box.scrollBy({ top: (act.dir === 'up' ? -1 : 1) * Math.round(innerHeight * 0.7), behavior: 'smooth' });
        return { ok: true };
      }
      if (act.do === 'key') {
        const t = document.activeElement || document.body;
        for (const type of ['keydown', 'keyup']) t.dispatchEvent(new KeyboardEvent(type, { key: act.key, code: act.key, bubbles: true, cancelable: true }));
        return { ok: true };
      }
      const el = els[act.i];
      if (!el || !el.isConnected) return { ok: false, note: 'nút không còn trên màn hình' };
      if (FORBIDDEN.test(labelOf(el))) return { ok: false, note: 'nút bị cấm' };
      el.scrollIntoView({ block: 'center', inline: 'nearest' });
      await sleep(250);
      await pointTo(el);
      highlight(el);
      await sleep(300);
      if (act.do === 'type') { if ((el.getAttribute('type') || '').toLowerCase() === 'password') return { ok: false, note: 'ô mật khẩu' }; setValue(el, String(act.text || '')); return { ok: true }; }
      if (act.do === 'click') {
        const r = el.getBoundingClientRect();
        const at = { bubbles: true, cancelable: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
        for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) el.dispatchEvent(new MouseEvent(type, at));
        ripple(el);
        el.click();
        return { ok: true };
      }
      return { ok: false, note: 'thao tác lạ' };
    } catch (e) { return { ok: false, note: String(e && e.message || e).slice(0, 100) }; }
  }

  // ------------------------------------------------------------ the panel
  let ui = null;
  function panel() {
    if (ui) return ui;
    const host = document.createElement('div');
    host.id = 'lumio-ads-helper';
    host.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483647;';
    const root = host.attachShadow({ mode: 'closed' });
    root.innerHTML = `
      <style>
        .box{width:340px;font:14px/1.45 system-ui,sans-serif;color:#1b1340;background:#fff;border-radius:16px;box-shadow:0 12px 40px rgba(27,19,64,.28);overflow:hidden;border:1px solid #dfe2ef}
        .top{background:#1b1340;color:#fff;padding:10px 14px;display:flex;align-items:center;gap:8px;font-weight:700}
        .dot{width:9px;height:9px;border-radius:50%;background:#3ddc97}
        .dot.wait{background:#ffd84d}.dot.end{background:#9aa0b8}
        .body{padding:12px 14px}
        .step{font-size:12px;font-weight:800;letter-spacing:.06em;color:#6c668f;text-transform:uppercase}
        .title{font-size:16px;font-weight:700;margin:2px 0 6px}
        .now{background:#f3f5fb;border-radius:10px;padding:8px 10px;min-height:20px}
        .bar{height:6px;background:#e6e8f2;border-radius:6px;margin:10px 0 0}.bar i{display:block;height:6px;border-radius:6px;background:#d23a17;width:0}
        .log{margin:8px 0 0;padding:0;list-style:none;max-height:96px;overflow:auto;font-size:13px;color:#4a4470}
        .log li{padding:2px 0}.log .bad{color:#a52c10}.log .ok{color:#0a7a5e}
        .btns{display:flex;gap:8px;padding:0 14px 12px}
        button{flex:1;min-height:38px;border-radius:10px;font:700 14px system-ui;cursor:pointer;border:1.5px solid #cfd3e6;background:#fff;color:#1b1340}
        button.go{background:#d23a17;border-color:#d23a17;color:#fff}
        .safe{padding:0 14px 12px;font-size:12px;color:#6c668f}
      </style>
      <div class="box" role="status" aria-live="polite">
        <div class="top"><span class="dot" id="dot"></span><span id="head">Lumio đang dựng quảng cáo</span></div>
        <div class="body">
          <div class="step" id="step"></div>
          <div class="title" id="title"></div>
          <div class="now" id="now">Đang bắt đầu…</div>
          <div class="bar"><i id="bar"></i></div>
          <ul class="log" id="log"></ul>
        </div>
        <div class="btns"><button id="pause" type="button">Tạm dừng</button><button id="stop" type="button">Dừng hẳn</button></div>
        <div class="safe">AI không bấm Đăng và không đụng tới thanh toán. Chiến dịch được lưu thành bản nháp.</div>
      </div>`;
    document.documentElement.appendChild(host);
    const $ = (id) => root.getElementById(id);
    ui = { host, $, lines: [] };
    $('pause').addEventListener('click', () => { paused = !paused; resume = !paused && waitingOwner; render(); });
    $('stop').addEventListener('click', async () => { stopped = true; await send({ type: 'forget' }); finish('Anh/chị đã dừng. Muốn chạy lại, tạo mã mới trong Lumio.'); });
    return ui;
  }
  function say(text, cls) {
    const u = panel();
    u.lines.push({ text, cls });
    u.lines = u.lines.slice(-30);
    u.$('log').innerHTML = '';
    for (const l of u.lines.slice(-6)) { const li = document.createElement('li'); li.textContent = l.text; if (l.cls) li.className = l.cls; u.$('log').appendChild(li); }
    u.$('log').scrollTop = 9e9;
  }
  let paused = false, stopped = false, waitingOwner = false, resume = false, pos = null, running = false;
  function render(now) {
    const u = panel();
    if (pos) { u.$('step').textContent = `Bước ${pos.n}/${pos.of}`; u.$('title').textContent = pos.title; u.$('bar').style.width = Math.round(((pos.n - 1) / pos.of) * 100) + '%'; }
    if (now) u.$('now').textContent = now;
    u.$('dot').className = 'dot' + (paused || waitingOwner ? ' wait' : '');
    u.$('pause').textContent = paused || waitingOwner ? 'Tiếp tục' : 'Tạm dừng';
    u.$('pause').className = paused || waitingOwner ? 'go' : '';
    u.$('head').textContent = waitingOwner ? 'Lumio đang chờ anh/chị' : paused ? 'Đang tạm dừng' : 'Lumio đang dựng quảng cáo';
  }
  function finish(text, good) {
    const u = panel();
    u.$('head').textContent = good ? 'Xong — bản nháp đã sẵn sàng' : 'Đã dừng';
    u.$('dot').className = 'dot end';
    u.$('now').textContent = text;
    u.$('bar').style.width = good ? '100%' : u.$('bar').style.width;
    u.$('pause').hidden = true; u.$('stop').textContent = 'Đóng';
    u.$('stop').onclick = () => { u.host.remove(); ui = null; };
    running = false; if (cursor) cursor.style.display = 'none';
  }

  // ------------------------------------------------------------- the loop
  async function loop() {
    let last = null;
    while (!stopped) {
      if (paused && !resume) { await sleep(600); continue; }
      const body = { url: location.href, text: clean(document.body.innerText).slice(0, 4000), snapshot: snapshot(), last, ...(resume ? { resume: true } : {}) };
      resume = false;
      const r = await send({ type: 'tick', body });
      if (!r || !r.ok) {
        if (r && r.status === 401) { finish('Phiên đã hết. Tạo mã mới trong Lumio để chạy lại.'); return; }
        render('Chưa nối được với Lumio, đang thử lại…'); await sleep(4000); continue;
      }
      const t = r.data;
      if (t.step) pos = t.step;
      if (t.state === 'end') { finish(t.note || 'Kết thúc.', t.status === 'passed'); return; }
      if (t.state === 'pause') {
        if (!waitingOwner) say(t.reason);
        waitingOwner = true; paused = true; render(t.reason);
        await sleep(800); continue;
      }
      waitingOwner = false; paused = false;
      render(t.act.why);
      if (t.act.do !== 'wait') say(t.act.why);
      last = await perform(t.act);
      if (last && last.ok === false) say('Không làm được: ' + (last.note || ''), 'bad');
      // A picture of the tab after each real action, so the run can be watched again in Lumio.
      if (['click', 'type', 'upload', 'key'].includes(t.act.do)) { await sleep(500); void Promise.resolve(send({ type: 'frame', note: t.act.why })).catch(() => undefined); }
      await sleep(t.act.do === 'click' ? 1800 : t.act.do === 'wait' ? 2200 : 1200);
    }
  }

  window.__lumioAdsHelper = { snapshot, perform };
  async function begin() {
    if (running) return;
    const run = await store.get();
    if (!run || !run.token) return;
    running = true; stopped = false; paused = false; waitingOwner = false; resume = false; pos = null;
    if (ui) { ui.host.remove(); ui = null; }
    panel(); render('Đang bắt đầu…');
    loop().finally(() => { running = false; });
  }
  (async () => {
    await begin();
    if (ext && ext.storage && ext.storage.onChanged) ext.storage.onChanged.addListener((c) => { if (c.run && c.run.newValue && c.run.newValue.token) void begin(); });
    // A linked computer asks Lumio, while this tab is in front, whether the owner just started a run.
    setInterval(async () => {
      if (running || document.hidden || window.__lumioTestRun !== undefined) return;
      try { const r = await send({ type: 'claim' }); if (r && r.ok && r.has) void begin(); } catch { /* next time */ }
    }, 6000);
  })();
})();
