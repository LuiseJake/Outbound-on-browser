const status = document.getElementById('status');
const frame = document.getElementById('tela');

// Fundo preto e caixa de comandos oculta dentro do emulador.
const comandos = document.getElementById('comandos');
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
    + (comandos.checked ? '' : '#controls,#console,hr{display:none!important}');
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
comandos.addEventListener('change', ajustarEmulador);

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
    carregarMusicas(file).catch(err => console.warn('Música:', err));
    status.textContent = 'Carregando. Na primeira vez são cerca de 100 MB. Clique no jogo para ativar teclado e som.';
  } catch (err) {
    status.textContent = 'Erro: ' + err.message;
  }
};

// ---------- Música: lida do zip da própria pessoa, só na memória do navegador ----------
const faixa = document.getElementById('faixa');
const volm = document.getElementById('volm');
let musicas = [], audio, saida, ruido, timer, vozes = [];

const volumeMusica = () => (vol.value / 100) * (volm.value / 100) * 0.5;
function ajustarVolumes() {
  if (ganhoJogo) ganhoJogo.gain.value = vol.value / 100;
  if (saida) saida.gain.value = volumeMusica();
}
vol.oninput = volm.oninput = ajustarVolumes;

async function lerDoZip(file, nome) {
  const b = new Uint8Array(await file.arrayBuffer());
  const v = new DataView(b.buffer);
  let fim = b.length - 22;
  while (fim >= 0 && v.getUint32(fim, true) !== 0x06054b50) fim--;
  let p = v.getUint32(fim + 16, true);
  for (let i = v.getUint16(fim + 10, true); i > 0; i--) {
    const metodo = v.getUint16(p + 10, true), tam = v.getUint32(p + 20, true);
    const n = v.getUint16(p + 28, true), local = v.getUint32(p + 42, true);
    if (new TextDecoder().decode(b.subarray(p + 46, p + 46 + n)).toLowerCase() === nome) {
      const ini = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      const dados = b.subarray(ini, ini + tam);
      if (metodo === 0) return dados;
      const fluxo = new Blob([dados]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Uint8Array(await new Response(fluxo).arrayBuffer());
    }
    p += 46 + n + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  throw new Error(nome + ' não está no zip');
}

// Compressão da Clickteam: parecida com deflate, com outro cabeçalho de bloco.
function descompactar(d) {
  let pos = 0;
  const out = [];
  const bits = n => { let x = 0; for (let i = 0; i < n; i++, pos++) x |= ((d[pos >> 3] >> (pos & 7)) & 1) << i; return x; };
  const tabela = comps => {
    const t = new Map(); let codigo = 0;
    for (let l = 1; l <= 15; l++, codigo <<= 1) comps.forEach((c, s) => { if (c === l) t.set(l * 65536 + codigo++, s); });
    return t;
  };
  const simbolo = t => {
    for (let l = 1, c = 0; l <= 15; l++) { c = (c << 1) | bits(1); const s = t.get(l * 65536 + c); if (s !== undefined) return s; }
    throw new Error('dados inválidos');
  };
  const base = (n, passo, ini) => { const b = [], e = []; for (let i = 0, v = ini; i < n; i++) { const x = Math.max(0, Math.floor(i / passo) - 1); b.push(v); e.push(x); v += 1 << x; } return [b, e]; };
  const [lb, le] = base(28, 4, 3); lb.push(258); le.push(0);
  const [db, de] = base(30, 2, 1);
  for (let ultimo = 0; !ultimo;) {
    const tipo = bits(3); ultimo = bits(1);
    if (pos > d.length * 8) throw new Error('dados truncados');
    if (tipo === 7) { pos = (pos + 7) & ~7; for (let n = bits(16); n > 0; n--) out.push(bits(8)); continue; }
    let lit, dist;
    if (tipo === 5) {
      lit = Array.from({ length: 288 }, (_, i) => i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8);
      dist = Array(32).fill(5);
    } else if (tipo === 6) {
      const nl = bits(5) + 257, nd = bits(5) + 1, nc = bits(4) + 4;
      const ordem = [18, 17, 16, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
      const cc = Array(19).fill(0);
      for (let i = 0; i < nc; i++) cc[ordem[i]] = bits(3);
      const tc = tabela(cc), todos = [];
      while (todos.length < nl + nd) {
        const s = simbolo(tc);
        if (s < 16) todos.push(s);
        else { const val = s === 16 ? todos[todos.length - 1] : 0; for (let n = s === 16 ? bits(2) + 3 : s === 17 ? bits(3) + 3 : bits(7) + 11; n > 0; n--) todos.push(val); }
      }
      lit = todos.slice(0, nl); dist = todos.slice(nl);
    } else throw new Error('bloco desconhecido ' + tipo);
    const tl = tabela(lit), td = tabela(dist);
    for (let s; (s = simbolo(tl)) !== 256;) {
      if (s < 256) { out.push(s); continue; }
      const tam = lb[s - 257] + bits(le[s - 257]);
      const k = simbolo(td), recuo = db[k] + bits(de[k]);
      for (let i = 0; i < tam; i++) out.push(out[out.length - recuo]);
    }
  }
  return { dados: new Uint8Array(out), usados: (pos + 7) >> 3 };
}

function lerBanco(exe) {
  const v = new DataView(exe.buffer, exe.byteOffset, exe.byteLength);
  let p = 0;
  while (p < exe.length - 16 && !(v.getUint32(p, true) === 0x454d4150 && v.getUint32(p + 4, true) === 0x300)) p++; // cabeçalho "PAME"
  for (p += 16; p + 8 <= exe.length; p += 8 + v.getUint32(p + 4, true)) {
    if (v.getUint16(p, true) !== 0x6669) continue;
    let bloco = exe.subarray(p + 8, p + 8 + v.getUint32(p + 4, true));
    if (v.getUint16(p + 2, true) === 1) bloco = descompactar(bloco.subarray(4)).dados;
    const b = new DataView(bloco.buffer, bloco.byteOffset);
    const lista = [];
    for (let i = b.getUint32(0, true), q = 4; i > 0; i--) {
      const { dados, usados } = descompactar(bloco.subarray(q + 8));
      lista.push(dados); q += 8 + usados;
    }
    return lista;
  }
  return [];
}

function lerMidi(d) {
  let ini = 0;
  while (ini < d.length - 4 && !(d[ini] === 77 && d[ini + 1] === 84 && d[ini + 2] === 104 && d[ini + 3] === 100)) ini++;
  const v = new DataView(d.buffer, d.byteOffset);
  const trilhas = v.getUint16(ini + 10), divisao = v.getUint16(ini + 12), ev = [];
  let p = ini + 8 + v.getUint32(ini + 4);
  for (let t = 0; t < trilhas && p + 8 <= d.length; t++) {
    const fim = Math.min(d.length, p + 8 + v.getUint32(p + 4));
    let tick = 0, status = 0;
    const num = () => { let x = 0, c; do { c = d[p++]; x = x * 128 + (c & 127); } while (c & 128); return x; };
    for (p += 8; p < fim;) {
      tick += num();
      if (d[p] === 255) { const tipo = d[p + 1]; p += 2; const n = num(); if (tipo === 81) ev.push({ tick, tempo: d[p] * 65536 + d[p + 1] * 256 + d[p + 2] }); p += n; continue; }
      if (d[p] === 240 || d[p] === 247) { p++; const n = num(); p += n; continue; }
      if (d[p] & 128) status = d[p++];
      const tipo = status >> 4, a = d[p++], b = tipo === 12 || tipo === 13 ? 0 : d[p++];
      ev.push({ tick, tipo, canal: status & 15, a, b });
    }
    p = fim;
  }
  ev.sort((x, y) => x.tick - y.tick);
  let tempo = 500000, tick = 0, s = 0;
  const notas = [], abertas = new Map(), programa = [];
  for (const e of ev) {
    s += (e.tick - tick) * tempo / divisao / 1e6; tick = e.tick;
    if (e.tempo) tempo = e.tempo;
    else if (e.tipo === 12) programa[e.canal] = e.a;
    else if (e.tipo === 9 || e.tipo === 8) {
      const k = e.canal * 128 + e.a, n = abertas.get(k);
      if (n) { n.dur = s - n.t; abertas.delete(k); }
      if (e.tipo === 9 && e.b) { const nova = { t: s, dur: 0.2, nota: e.a, forca: e.b / 127, canal: e.canal, prog: programa[e.canal] || 0 }; notas.push(nova); abertas.set(k, nova); }
    }
  }
  return { notas, total: s + 0.5 };
}

// Sintetizador simples: não reproduz o timbre original dos instrumentos MIDI.
function tocarNota(n, quando) {
  const g = audio.createGain();
  const bateria = n.canal === 9;
  const dur = bateria ? 0.12 : Math.max(0.05, Math.min(n.dur, 4));
  let fonte;
  if (bateria && n.nota > 36) {
    fonte = audio.createBufferSource(); fonte.buffer = ruido;
  } else {
    fonte = audio.createOscillator();
    fonte.type = bateria ? 'sine' : n.prog >= 32 && n.prog < 40 ? 'triangle' : n.prog >= 80 && n.prog < 88 ? 'square' : n.prog >= 40 ? 'sawtooth' : 'triangle';
    fonte.frequency.value = bateria ? 60 : 440 * 2 ** ((n.nota - 69) / 12);
  }
  const pico = n.forca * (fonte.type === 'square' || fonte.type === 'sawtooth' ? 0.12 : 0.25);
  g.gain.setValueAtTime(0, quando);
  g.gain.linearRampToValueAtTime(pico, quando + 0.01);
  g.gain.setValueAtTime(pico, quando + dur * 0.7);
  g.gain.linearRampToValueAtTime(0, quando + dur);
  fonte.connect(g).connect(saida);
  fonte.start(quando); fonte.stop(quando + dur);
  vozes.push(fonte);
  fonte.onended = () => vozes.splice(vozes.indexOf(fonte), 1);
}

function tocar(indice) {
  clearInterval(timer);
  [...vozes].forEach(f => f.stop());
  if (indice < 0) return;
  const { notas, total } = musicas[indice];
  if (!notas.length) return;
  if (!audio) {
    audio = new AudioContext();
    saida = audio.createGain();
    saida.connect(audio.destination);
    ruido = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
    ruido.getChannelData(0).forEach((_, i, a) => { a[i] = Math.random() * 2 - 1; });
  }
  audio.resume(); ajustarVolumes();
  let i = 0, inicio = audio.currentTime + 0.1;
  timer = setInterval(() => {
    while (inicio + notas[i].t < audio.currentTime + 1.5) {
      tocarNota(notas[i], Math.max(audio.currentTime, inicio + notas[i].t));
      if (++i === notas.length) { i = 0; inicio += total; }
    }
  }, 200);
}
faixa.onchange = () => tocar(Number(faixa.value));

async function carregarMusicas(file) {
  tocar(-1);
  musicas = lerBanco(await lerDoZip(file, 'outbound.exe')).map(lerMidi);
  faixa.length = 1;
  musicas.forEach((m, i) => faixa.add(new Option(`faixa ${i + 1} (${Math.round(m.total)} s)`, i)));
  faixa.disabled = !musicas.length;
}
