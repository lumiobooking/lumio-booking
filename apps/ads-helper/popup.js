const $ = (id) => document.getElementById(id);
async function show() {
  const { run, link } = await chrome.storage.local.get(['run', 'link']);
  const on = !!(run && run.token) || !!(link && link.token);
  $('pairing').hidden = on;
  $('linked').hidden = !on;
  if (!on) return;
  const salon = (run && run.salon) || (link && link.salon) || 'tiệm của anh/chị';
  $('state').textContent = run && run.token
    ? 'Đang có một lần chạy cho ' + salon + '. Mở tab Trình quản lý quảng cáo để AI làm tiếp.'
    : 'Máy này đã kết nối với ' + salon + '. Khi anh/chị bấm trong Lumio, AI tự bắt đầu trên tab Trình quản lý quảng cáo.';
}
show();
$('go').addEventListener('click', async () => {
  $('msg').textContent = 'Đang kết nối…'; $('msg').className = '';
  const r = await chrome.runtime.sendMessage({ type: 'pair', code: $('code').value, remember: $('remember').checked });
  if (r && r.ok) { $('msg').textContent = 'Đã kết nối.'; $('msg').className = 'ok'; show(); }
  else { $('msg').textContent = (r && r.message) || 'Không kết nối được.'; $('msg').className = 'bad'; }
});
$('open').addEventListener('click', () => chrome.tabs.create({ url: 'https://adsmanager.facebook.com/adsmanager/manage/campaigns' }));
$('forget').addEventListener('click', async () => { await chrome.runtime.sendMessage({ type: 'unlink' }); $('msg').textContent = 'Đã ngắt. Muốn dùng lại, nhập mã mới từ Lumio.'; show(); });
