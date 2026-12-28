const status = document.getElementById('status');
const frame = document.getElementById('tela');

document.getElementById('full').onclick = () => frame.requestFullscreen();

document.getElementById('zip').onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    await navigator.serviceWorker.register('sw.js');
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise(r => navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }));
    }
    const cache = await caches.open('jogo');
    await cache.put(new URL('data/outbound.zip', location.href), new Response(file));
    const q = new URLSearchParams({
      root: 'TinyCore15Wine11.0-web.zip', rootBase: '../data/',
      app: 'outbound.zip', appBase: '../data/',
      p: 'Outbound.exe', auto: 'true', 'wine-override': 'nomono'
    });
    frame.src = `${document.getElementById('build').value}/boxedwine.html?${q}`;
    status.textContent = 'Carregando. Na primeira vez são cerca de 100 MB. Clique no jogo para ativar teclado e som.';
  } catch (err) {
    status.textContent = 'Erro: ' + err.message;
  }
};
