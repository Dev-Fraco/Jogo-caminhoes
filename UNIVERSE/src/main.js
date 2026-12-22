/** Ponto de entrada: verifica recursos, cria o App e liga a tela inicial. */
import { App } from './App.js';
import { VrSession } from './vr/VrSession.js';
import { bindReport } from './vr/VrReport.js';
import { probeCapabilities } from './graphics/capabilities.js';
import { LAUNCH_SITES } from './data/launchSites.js';

const $ = (id) => document.getElementById(id);
/** Navegador de um visor autônomo: começa já no perfil do modo VR, para não recarregar texturas ao entrar. */
const HEADSET = /OculusBrowser|Quest \d/i.test(navigator.userAgent);
const params = new URLSearchParams(location.search);

/** Hoje, às 10h locais de Alcântara (13h UTC): céu real da data, com luz do dia. `?utc=` muda. */
function initialEpoch() {
  const asked = Date.parse(params.get('utc') ?? '');
  if (Number.isFinite(asked)) return asked;
  const n = new Date();
  return Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate(), 13);
}
function fail(message) {
  $('intro').hidden = false; $('intro').classList.remove('gone');
  $('intro-status').textContent = message;
  $('start').disabled = true;
}
function markQuality(id) {
  for (const b of document.querySelectorAll('[data-quality]')) b.setAttribute('aria-pressed', String(b.dataset.quality === id));
}

/** O modo VR só é oferecido onde o navegador confirma um visor. */
async function vrButtons(app, begin) {
  const enter = () => app.vr.enter().catch((e) => { console.warn(e.message); app.hud.notice('O visor não abriu o modo VR'); $('vr-note').textContent = 'O visor não abriu o modo VR. Tente de novo.'; $('vr-note').hidden = false; });
  app.bus.on('command:vr', enter);
  if (!(await VrSession.supported())) {
    if (HEADSET) { $('vr-note').textContent = 'O modo VR não está liberado nesta página. Ela precisa estar aberta em uma aba própria, com endereço https.'; $('vr-note').hidden = false; }
    return;
  }
  bindReport(); if (app.vr.safe) { $('start-vr').textContent = 'Jogar em VR (modo compatível)'; }
  $('start-vr').hidden = $('vr-open').hidden = false; $('start-vr').disabled = false;
  $('start-vr').addEventListener('click', () => { enter(); if (!app.playing) begin(); });
}

async function boot() {
  const caps = probeCapabilities();
  if (!caps.webgl2) { fail('Este navegador não oferece WebGL 2. Atualize o navegador ou o driver de vídeo para jogar.'); return; }
  if (!caps.hdr) { fail('A placa de vídeo não aceita renderização HDR (EXT_color_buffer_float), necessária para a luz do jogo.'); return; }
  const canvas = $('view');
  const app = new App(canvas, caps, { epochMs: initialEpoch(), quality: params.get('q') ?? (HEADSET && navigator.xr ? (params.get('vr') === 'compativel' ? 'vr-compativel' : 'vr') : null), site: LAUNCH_SITES[params.get('local')], perf: params.has('perf') });
  window.__universe = app;                    // acesso para os testes automatizados
  $('intro-site').textContent = app.site.name;
  markQuality(app.profile.id);
  for (const b of document.querySelectorAll('[data-quality]')) {
    b.addEventListener('click', () => { app.bus.emit('command:quality', { profile: b.dataset.quality }); markQuality(b.dataset.quality); });
  }
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); app.vr.contextLost(); fail('O sistema retirou a placa de vídeo do jogo. Recarregue a página para continuar.'); });
  const help = $('help');
  app.bus.on('command:help-toggle', () => { if (help.open) help.close(); else { document.exitPointerLock?.(); help.showModal(); } });
  $('help-pad').addEventListener('click', () => { help.close(); app.bus.emit('command:return-to-pad'); });
  $('volume').value = String(app.audio.volume);
  $('volume').addEventListener('input', (e) => app.bus.emit('command:volume', { value: Number(e.target.value) }));
  $('help-close').addEventListener('click', () => help.close());

  await app.prepare((s) => { $('intro-status').textContent = s; });
  $('intro-status').textContent = 'Pronta para decolar';
  $('start').disabled = false;
  const begin = () => {
    $('intro').classList.add('gone');
    setTimeout(() => { $('intro').hidden = true; }, 900);
    app.start();
    app.hud.notice(caps.touch ? 'Inicie a contagem, ou segure Subir para decolar' : 'G inicia a contagem · R decola direto · H mostra os controles');
  };
  $('start').addEventListener('click', begin, { once: true });
  await vrButtons(app, begin);
  app.run();
}
boot().catch((e) => { console.error(e); fail(`Falha ao iniciar: ${e.message}`); });
