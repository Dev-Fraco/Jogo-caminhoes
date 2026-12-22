/** HUD em HTML. Recebe um retrato do voo e só escreve no DOM o que mudou. */
import { AU } from '../core/constants.js';
import { LEVEL_INFO } from '../core/ReferenceFrames.js';
import { CATEGORY_LABEL } from '../data/categories.js';
import { formatDistance, formatDuration, formatLatLon, formatNumber, formatSpeed } from './format.js';

const $ = (id) => document.getElementById(id);

export class Hud {
  constructor(bus, system) {
    this.bus = bus; this.system = system;
    this.root = $('hud'); this.cache = new Map(); this.last = -1;
    for (const b of document.querySelectorAll('[data-command]')) {
      b.addEventListener('click', () => { bus.emit(b.dataset.command, b.dataset.arg ? JSON.parse(b.dataset.arg) : undefined); b.blur(); });
    }
    this.targetMarker = $('marker-target'); this.progradeMarker = $('marker-prograde');
    const list = $('targets');
    for (const b of system.bodies) {
      const el = document.createElement('button');
      el.type = 'button'; el.textContent = b.name; el.dataset.id = b.id;
      el.addEventListener('click', () => { bus.emit('command:target-set', { id: b.id }); list.hidden = true; });
      list.append(el);
    }
    $('target-open').addEventListener('click', () => { list.hidden = !list.hidden; });
    const say = (text) => this.notice(text), name = (id) => system.body(id).name;
    bus.on('flight:liftoff', () => say('Decolagem'));
    bus.on('launch:phase', ({ phase }) => { if (phase === 'concluida') say('Os comandos são seus'); if (phase === 'interrompida') say('Contagem interrompida'); });
    bus.on('audio:changed', ({ muted }) => { $('mute').setAttribute('aria-pressed', String(muted)); $('mute').textContent = muted ? 'Sem som' : 'Som'; });
    bus.on('flight:frame-changed', ({ to }) => say(`Referencial: ${name(to)}`));
    bus.on('flight:floor-contact', ({ bodyId }) => say(`Altitude mínima de voo: ${name(bodyId)}`));
    bus.on('flight:regime-changed', ({ regime }) => say(`Regime ${regime.name}`));
    bus.on('flight:assist-changed', ({ enabled }) => say(enabled ? 'Assistência ligada: a alavanca define a velocidade' : 'Voo inercial: a alavanca define o empuxo'));
    bus.on('scale:level-changed', ({ to }) => say(`Escala: ${LEVEL_INFO[to].name}`));
    bus.on('quality:changed', ({ profile, reason }) => say(`Gráficos: ${profile}${reason ? ` (${reason})` : ''}`));
    bus.on('stream:error', ({ id }) => say(`Falha ao carregar ${id}; nova tentativa em instantes`));
  }
  show(on) { this.root.hidden = !on; }
  notice(text) {
    const n = $('notice'); n.textContent = text; n.classList.add('on');
    clearTimeout(this.timer); this.timer = setTimeout(() => n.classList.remove('on'), 3200);
  }
  #set(id, text) { if (this.cache.get(id) !== text) { this.cache.set(id, text); $(id).textContent = text; } }

  /** Marcadores: todo quadro. `p` = {x, y, visible, angle} em fração da tela. */
  markers({ target, prograde, stick }) {
    this.#place(this.targetMarker, target, true);
    this.#place(this.progradeMarker, prograde, false);
    const s = $('stick-dot');
    s.style.transform = `translate(${stick[0] * 60}px, ${-stick[1] * 60}px)`; s.style.opacity = Math.hypot(...stick) > 0.05 ? 1 : 0;
  }
  #place(el, p, edge) {
    if (!p || (!p.visible && !edge)) { el.hidden = true; return; }
    el.hidden = false;
    let { x, y } = p;
    el.classList.toggle('edge', !p.visible);
    if (!p.visible) { x = 0.5 + Math.cos(p.angle) * 0.36; y = 0.5 - Math.sin(p.angle) * 0.22; el.style.setProperty('--turn', `${-p.angle}rad`); }
    el.style.transform = `translate(${x * innerWidth}px, ${y * innerHeight}px)`;
  }

  #launch({ launch, landed, cinema }) {
    const counting = launch.phase === 'contagem', climbing = launch.phase === 'subida';
    $('launch').hidden = !(counting || climbing || landed);
    this.root.classList.toggle('cinema', cinema);
    const before = launch.T < 0, T = Math.floor(Math.abs(launch.T) + (before ? 0.999 : 0));
    this.#set('launch-time', counting || climbing ? `T${before ? '−' : '+'}${String(T).padStart(2, '0')}` : '');
    $('launch-button').hidden = climbing;
    this.#set('launch-button', counting ? 'Interromper contagem' : 'Iniciar contagem regressiva');
  }

  update(now, s) {
    if (now - this.last < 0.1) return;
    this.last = now;
    this.#set('speed', formatSpeed(s.speed));
    this.#set('speed-note', s.gamma > 1.0005 ? `dilatação do tempo ×${formatNumber(s.gamma, 3)}` : s.mach > 0.3 ? `Mach ${formatNumber(s.mach, 1)}` : s.nearGround ? 'em relação ao solo' : `em relação a: ${s.bodyName}`);
    this.#set('altitude', formatDistance(s.altitude));
    this.#set('altitude-label', `Altitude · ${s.bodyName}`);
    this.#set('ground', s.ground !== null && s.ground < 60_000 && !s.landed ? `solo a ${formatDistance(Math.max(0, s.ground))}` : '');
    this.#launch(s);
    this.#set('regime', s.regime);
    this.#set('power', `${Math.round(s.throttle * 100)}%`);
    $('power-bar').style.transform = `scaleX(${s.throttle})`;
    this.#set('assist', s.assist ? 'Assistido' : 'Inercial');
    this.#set('state', s.state);
    this.#set('level', LEVEL_INFO[s.level].name);
    this.#set('position', s.latLon && s.level === 1 ? formatLatLon(s.latLon) : `${s.ecliptic.map((c) => formatNumber(c / AU, 4)).join('  ')} UA`);
    this.#set('clock', s.date.toISOString().slice(0, 19).replace('T', '  ') + ' UTC');
    this.#set('heading', s.nearGround || s.level === 1 ? `${String(Math.round(s.heading) % 360).padStart(3, '0')}°` : '—');
    this.#set('orbit', s.orbit);
    const t = s.target;
    this.#set('target-name', t ? t.name : 'Escolher destino');
    this.#set('target-distance', t ? formatDistance(t.surfaceDistance) : '—');
    this.#set('target-eta', t ? (Number.isFinite(t.eta) ? formatDuration(t.eta) : t.closing < -1 ? 'afastando' : '—') : '—');
    this.#set('target-light', t ? formatDuration(t.lightTime) : '—');
    if (t) {
      const b = this.system.body(t.id);
      this.#set('target-info', `${b.kind[0].toUpperCase() + b.kind.slice(1)} · raio ${formatDistance(b.radius)} · gravidade ${formatNumber(b.gm / b.radius ** 2, 2)} m/s²`);
      this.#set('target-category', CATEGORY_LABEL[b.category] + (b.detail === 'ponto' ? ' · por ora visível só como ponto de luz; a superfície chega na etapa 3' : ''));
    } else { this.#set('target-info', ''); this.#set('target-category', ''); }
    this.#set('marker-target-label', t ? `${t.name}  ${formatDistance(t.surfaceDistance)}` : '');
    if (s.perf !== undefined) this.#set('perf', s.perf);
  }
}
