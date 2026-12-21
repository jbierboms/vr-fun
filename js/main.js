const menu = document.getElementById('menu');
const hud = document.getElementById('hud');
const status = document.getElementById('menuStatus');
const codeInput = document.getElementById('codeInput');

// Code aus URL vorbelegen (?code=ABCD)
const urlCode = new URLSearchParams(location.search).get('code');
if (urlCode) codeInput.value = urlCode.toUpperCase();

function start() {
  menu.hidden = true;
  hud.hidden = false;
}

document.getElementById('btnHost').onclick = async () => {
  status.textContent = 'Lade…';
  const { startHost } = await import('./host.js');
  start();
  startHost(hud);
};

document.getElementById('btnVR').onclick = async () => {
  const code = codeInput.value.trim().toUpperCase();
  if (code.length !== 4) { status.textContent = 'Bitte 4-stelligen Code eingeben.'; return; }
  status.textContent = 'Lade…';
  const { startVR } = await import('./vr.js');
  start();
  startVR(hud, code);
};
