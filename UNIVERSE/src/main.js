/** Ponto de entrada: verifica recursos, cria o App e liga a tela inicial. */
import { App } from './App.js';
import { probeCapabilities } from './graphics/capabilities.js';
import { LAUNCH_SITES } from './data/launchSites.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);

/** Hoje, às 10h locais de Alcântara (13h UTC): céu real da data, com luz do dia. `?utc=` muda. */
function initialEpoch() {
  const asked = Date.parse(params.get('utc') ?? '');
  if (Number.isFinite(asked)) return asked;
  const n = new Date();
  return Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate(), 13);
}
function fail(message) {
  $('intro').classList.remove('gone');
  $('intro-status').textContent = message;
  $('start').disabled = true;
}
function markQuality(id) {
  for (const b of document.querySelectorAll('[data-quality]')) b.setAttribute('aria-pressed', String(b.dataset.quality === id));
}

async function boot() {
  const caps = probeCapabilities();
  if (!caps.webgl2) { fail('Este navegador não oferece WebGL 2. Atualize o navegador ou o driver de vídeo para jogar.'); return; }
  if (!caps.hdr) { fail('A placa de vídeo não aceita renderização HDR (EXT_color_buffer_float), necessária para a luz do jogo.'); return; }
  const canvas = $('view');
  const app = new App(canvas, caps, { epochMs: initialEpoch(), quality: params.get('q'), site: LAUNCH_SITES[params.get('local')], perf: params.has('perf') });
  window.__universe = app;                    // acesso para os testes automatizados
  $('intro-site').textContent = app.site.name;
  markQuality(app.profile.id);
  for (const b of document.querySelectorAll('[data-quality]')) {
    b.addEventListener('click', () => { app.bus.emit('command:quality', { profile: b.dataset.quality }); markQuality(b.dataset.quality); });
  }
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); fail('O sistema retirou a placa de vídeo do jogo. Recarregue a página para continuar.'); });
  const help = $('help');
  app.bus.on('command:help-toggle', () => { if (help.open) help.close(); else { document.exitPointerLock?.(); help.showModal(); } });
  $('help-pad').addEventListener('click', () => { help.close(); app.bus.emit('command:return-to-pad'); });
  $('volume').value = String(app.audio.volume);
  $('volume').addEventListener('input', (e) => app.bus.emit('command:volume', { value: Number(e.target.value) }));
  $('help-close').addEventListener('click', () => help.close());

  await app.prepare((s) => { $('intro-status').textContent = s; });
  $('intro-status').textContent = 'Pronta para decolar';
  $('start').disabled = false;
  $('start').addEventListener('click', () => {
    $('intro').classList.add('gone');
    setTimeout(() => { $('intro').hidden = true; }, 900);
    app.start();
    app.hud.notice(caps.touch ? 'Inicie a contagem, ou segure Subir para decolar' : 'G inicia a contagem · R decola direto · H mostra os controles');
  }, { once: true });
  app.run();
}
boot().catch((e) => { console.error(e); fail(`Falha ao iniciar: ${e.message}`); });
