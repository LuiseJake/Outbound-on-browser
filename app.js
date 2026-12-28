const status = document.getElementById('status');
const frame = document.getElementById('tela');

// Fundo preto e caixa de comandos oculta dentro do emulador.
function ajustarEmulador() {
  const doc = frame.contentDocument;
  if (!doc || !doc.head) return;
  let estilo = doc.getElementById('tema');
  if (!estilo) {
    estilo = doc.createElement('style');
    estilo.id = 'tema';
    doc.head.appendChild(estilo);
  }
  estilo.textContent = 'html,body,#app,#dropzone,.emscripten_border{background:#000!important;border-color:#000!important;color:#ddd}'
    + '#controls,#console,hr{display:none!important}';
}
frame.addEventListener('load', () => { ajustarEmulador(); controlarVolume(); });

// Volume geral: passa o áudio do emulador por um GainNode antes da saída.
const vol = document.getElementById('vol');
let ganhoJogo;
function controlarVolume() {
  const w = frame.contentWindow;
  if (!w || !w.AudioNode || w.volumeAjustado) return;
  w.volumeAjustado = true;
  const conectar = w.AudioNode.prototype.connect;
  let ganho;
  w.AudioNode.prototype.connect = function (destino, ...resto) {
    if (destino !== this.context.destination) return conectar.call(this, destino, ...resto);
    if (!ganho || ganho.context !== this.context) {
      ganho = ganhoJogo = this.context.createGain();
      ganho.gain.value = vol.value / 100;
      conectar.call(ganho, destino);
    }
    return conectar.call(this, ganho);
  };
}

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

// ---------- Música: o próprio jogo envia as notas MIDI, por meio do emulador ----------
const volm = document.getElementById('volm');
let audio, saida, ruido;
const programa = [], volCanal = [], ativas = new Map();

const volumeMusica = () => (vol.value / 100) * (volm.value / 100) * 0.5;
function ajustarVolumes() {
  if (ganhoJogo) ganhoJogo.gain.value = vol.value / 100;
  if (saida) saida.gain.value = volumeMusica();
}
vol.oninput = volm.oninput = ajustarVolumes;

function prepararAudio() {
  if (!audio) {
    audio = new AudioContext();
    saida = audio.createGain();
    saida.connect(audio.destination);
    ruido = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
    ruido.getChannelData(0).forEach((_, i, a) => { a[i] = Math.random() * 2 - 1; });
    ajustarVolumes();
  }
  audio.resume();
}
document.addEventListener('pointerdown', prepararAudio);

function soltar(chave) {
  const n = ativas.get(chave);
  if (!n) return;
  ativas.delete(chave);
  n.g.gain.setTargetAtTime(0, audio.currentTime, 0.03);
  n.fonte.stop(audio.currentTime + 0.2);
}

window.midiDoJogo = ([status, a = 0, b = 0]) => {
  const tipo = status >> 4, canal = status & 15, chave = canal * 128 + a;
  prepararAudio();
  if (tipo === 12) programa[canal] = a;
  else if (tipo === 11 && a === 7) volCanal[canal] = b / 127;
  else if (tipo === 11 && (a === 120 || a === 123)) [...ativas.keys()].filter(k => k >> 7 === canal).forEach(soltar);
  else if (tipo === 8 || (tipo === 9 && !b)) soltar(chave);
  else if (tipo === 9) { soltar(chave); ativas.set(chave, tocarNota(a, b / 127 * (volCanal[canal] ?? 0.8), canal, programa[canal] || 0)); }
};

// Sintetizador simples: as notas são as do jogo, o timbre é aproximado.
function tocarNota(nota, forca, canal, prog) {
  const g = audio.createGain(), t = audio.currentTime, bateria = canal === 9;
  let fonte;
  if (bateria && nota > 36) {
    fonte = audio.createBufferSource(); fonte.buffer = ruido;
  } else {
    fonte = audio.createOscillator();
    fonte.type = bateria ? 'sine' : prog >= 80 && prog < 88 ? 'square' : prog >= 40 && prog < 80 ? 'sawtooth' : 'triangle';
    fonte.frequency.value = bateria ? 60 : 440 * 2 ** ((nota - 69) / 12);
  }
  const pico = forca * (fonte.type === 'square' || fonte.type === 'sawtooth' ? 0.12 : 0.25);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(pico, t + 0.01);
  if (bateria) g.gain.linearRampToValueAtTime(0, t + 0.12);
  fonte.connect(g).connect(saida);
  fonte.start(t); fonte.stop(t + (bateria ? 0.13 : 8));
  return { fonte, g };
}

