const $ = (id) => document.getElementById(id);
function show(run) {
  $('pairing').hidden = !!run;
  $('linked').hidden = !run;
  if (run) $('salon').textContent = run.salon || 'tiệm của anh/chị';
}
chrome.storage.local.get('run').then(({ run }) => show(run && run.token ? run : null));
$('go').addEventListener('click', async () => {
  $('msg').textContent = 'Đang kết nối…'; $('msg').className = '';
  const r = await chrome.runtime.sendMessage({ type: 'pair', code: $('code').value });
  if (r && r.ok) { $('msg').textContent = 'Đã kết nối.'; $('msg').className = 'ok'; show({ token: 1, salon: r.salon }); }
  else { $('msg').textContent = (r && r.message) || 'Không kết nối được.'; $('msg').className = 'bad'; }
});
$('open').addEventListener('click', () => chrome.tabs.create({ url: 'https://adsmanager.facebook.com/adsmanager/manage/campaigns' }));
$('forget').addEventListener('click', async () => { await chrome.runtime.sendMessage({ type: 'forget' }); show(null); $('msg').textContent = 'Đã ngắt.'; });
