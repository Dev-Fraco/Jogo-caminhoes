/** HUD em HTML. Recebe um retrato do voo e só escreve no DOM o que mudou. */
import { AU } from '../core/constants.js';
import { LEVEL_INFO } from '../core/ReferenceFrames.js';
import { describe } from '../data/describe.js';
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
    this.labels = new Map(); this.showLabels = true; this.untilMeasure = 0;
    this.#build();
    bus.on('system:changed', () => this.#build()); bus.on('gate:changed', () => this.#build());
    bus.on('command:labels-toggle', () => { this.showLabels = !this.showLabels; $('names').setAttribute('aria-pressed', String(this.showLabels)); });
    bus.on('flight:warp-changed', ({ active, reason }) => {
      this.warpOn = active; this.#warpButtons();
      if (reason !== 'travessia') this.notice({ ligada: `Dobra ligada: até ${this.warpFactor} vezes a velocidade da luz`, desligada: 'Dobra desligada', chegada: 'Dobra encerrada: destino à frente' }[reason]);
    });
    this.warpFactor = 5; bus.on('flight:warp-level', ({ factor }) => { this.warpFactor = factor; if (this.warpOn) this.notice(`Dobra: até ${factor} vezes a velocidade da luz`); this.#warpButtons(); });
    bus.on('flight:wormhole', ({ duration }) => this.notice(`Travessia iniciada: ${Math.round(duration)} segundos`));
    bus.on('flight:wormhole-exit', ({ to }) => { const { anchor } = system.place(to), home = system.systemOf(anchor); this.notice(home === 'sol' ? `Você está perto de ${system.body(anchor).name}` : `Você chegou a ${system.systemName(home)}`); });
    bus.on('action:changed', ({ label, why, ready }) => { const el = $('action'); el.hidden = !label; el.classList.toggle('waiting', !ready); this.#set('action-label', label ?? ''); this.#set('action-why', why ?? ''); });
    $('mission-open').addEventListener('click', () => bus.emit('command:summary', { id: 'missao:jezero' }));
    const list = $('targets');
    $('target-open').addEventListener('click', () => { list.hidden = !list.hidden; });
    const say = (text) => this.notice(text), name = (id) => system.body(id).name;
    bus.on('flight:liftoff', () => say('Decolagem'));
    bus.on('launch:phase', ({ phase }) => { if (phase === 'concluida') say('Os comandos são seus'); if (phase === 'interrompida') say('Contagem interrompida'); });
    bus.on('audio:changed', ({ muted }) => { $('mute').setAttribute('aria-pressed', String(muted)); $('mute').textContent = muted ? 'Sem som' : 'Som'; });
    bus.on('walk:changed', ({ active }) => say(active ? 'De pé: a nave mantém o rumo' : 'De volta aos comandos'));
    bus.on('walk:room', (r) => say(r.name));
    bus.on('flight:frame-changed', ({ to }) => system.body(to).system || say(`Referencial: ${name(to)}`));
    bus.on('flight:floor-contact', ({ bodyId }) => say(`Altitude mínima de voo: ${name(bodyId)}`));
    bus.on('flight:regime-changed', ({ regime }) => say(`Regime ${regime.name}`));
    bus.on('flight:assist-changed', ({ enabled }) => say(enabled ? 'Assistência ligada: a alavanca define a velocidade' : 'Voo inercial: a alavanca define o empuxo'));
    bus.on('scale:level-changed', ({ to }) => say(`Escala: ${to === 2 && system.active !== 'sol' ? 'Sistema estelar' : LEVEL_INFO[to].name}`));
    bus.on('quality:changed', ({ profile, reason }) => say(`Gráficos: ${profile}${reason ? ` (${reason})` : ''}`));
    bus.on('stream:error', ({ id }) => say(`Falha ao carregar ${id}; nova tentativa em instantes`));
  }
  /** Etiqueta de um astro, boca ou objeto do céu, criada na primeira vez que aparece. */
  #label(b) {
    const old = this.labels.get(b.id); if (old) return old;
    const { system, bus } = this, aim = (id) => bus.emit('command:target-set', { id });
    const tag = document.createElement('button'), label = document.createElement('span');
    tag.type = 'button'; tag.className = b.twin ? 'tag hole' : b.deep ? 'tag deep' : 'tag'; tag.hidden = true; tag.tabIndex = -1;
    tag.setAttribute('aria-label', b.deep ? `Resumo: ${b.name}` : b.id === 'sol' ? 'Voltar ao Sistema Solar' : `Definir destino: ${b.name}`);
    tag.append(document.createElement('i'), label);
    // O Sol visto de outra estrela: tocar nele aponta a boca estelar para casa.
    tag.addEventListener('click', () => { tag.blur(); if (b.deep) { bus.emit('command:summary', { id: `foto:${b.id.slice(4)}` }); return; } if (b.id === 'sol') bus.emit('command:gate-set', { system: 'sol' }); aim(b.id === 'sol' ? system.gates[system.active].id : b.id); });
    $('labels').append(tag);
    const entry = { tag, label, text: '' }; this.labels.set(b.id, entry); return entry;
  }
  /** Etiquetas e lista de destinos do sistema em que a nave está. */
  #build() {
    const { system, bus } = this, list = $('targets'), aim = (id) => bus.emit('command:target-set', { id });
    for (const { tag } of this.labels.values()) tag.remove();
    this.labels.clear();
    const home = system.active === 'sol' ? [] : [{ id: 'sol', name: 'Sol', twin: true }];
    for (const b of [...system.bodies, ...system.wormholes, ...system.spots, ...home]) this.#label(b);
    // Cada lua logo depois do seu planeta.
    const top = system.star.id, listed = [...system.bodies.filter((b) => !b.parent || b.parent === top).flatMap((b) => [b, ...system.bodies.filter((m) => b.id !== top && m.parent === b.id)]), ...system.wormholes];
    const stars = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Outra estrela, buraco negro ou galáxia…', className: 'wide' });
    stars.addEventListener('click', () => { list.hidden = true; bus.emit('command:stars-toggle'); });
    list.replaceChildren(stars, ...[...system.spots, ...listed].map((b) => {
      const el = document.createElement('button');
      el.type = 'button'; el.textContent = b.name; el.dataset.id = b.id; if (b.kind === 'satélite natural') el.className = 'moon'; if (b.gate || b.spot) el.className = 'wide';
      el.addEventListener('click', () => { aim(b.id); list.hidden = true; });
      return el;
    }));
  }
  show(on) { this.root.hidden = !on; }
  notice(text) {
    this.onNotice?.(text);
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

  /**
   * Nomes na tela, todo quadro. `list` = [{id, name, distance, x, y, behind}] só com o que está no campo de visão,
   * do mais importante para o menos; nomes que se cobririam descem uma linha.
   */
  #warpButtons() { for (const w of document.querySelectorAll('.warp')) w.setAttribute('aria-pressed', String(!!this.warpOn && w.dataset.arg === `{"index":${[5, 50, 500].indexOf(this.warpFactor)}}`)); }
  names(all) {
    // De longe, a lua e a boca que acompanham um planeta caem no mesmo ponto: viram um nome só.
    const list = [], at = new Map(all.map((p) => [p.id, p]));
    for (const p of all) {
      const host = at.get(p.near);
      if (host && host.id !== this.system.star.id && Math.hypot((p.x - host.x) * innerWidth, (p.y - host.y) * innerHeight) < 14) { if (p.hole) host.note = '  + buraco de minhoca'; } else list.push(p);
    }
    // Áreas ocupadas por painéis e botões: ali a etiqueta não aparece. Medidas de vez em quando, porque ler o layout custa.
    if (--this.untilMeasure <= 0) {
      this.untilMeasure = 30;
      const rects = (q) => [...document.querySelectorAll(q)].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0);
      this.busy = rects('.place, .target, .power, .tools button, .regimes button, #launch-button, #touch > *, #orion');
      this.readouts = rects('.flight > :nth-child(1), .flight > :nth-child(2)');
    }
    const seen = new Set(), used = this.readouts.flatMap((r) => { const rows = []; for (let y = r.top + 8; y < r.bottom + 8; y += 16) rows.push({ x: r.left, y, width: r.width }); return rows; });
    if (!this.targetMarker.hidden) { const r = $('marker-target-label').getBoundingClientRect(); used.push({ x: r.left, y: r.top + 9, width: r.width }); }
    if (this.showLabels) for (const p of list) {
      const l = this.#label(p), text = `${p.name}  ${p.far ?? formatDistance(p.distance)}${p.note ?? ''}`;
      const x = p.x * innerWidth, y = p.y * innerHeight, width = text.length * 7 + 18;
      if (this.busy.some((r) => x + 60 > r.left && x < r.right && y + 10 > r.top && y - 10 < r.bottom)) continue;
      // Procura uma linha livre perto do ponto, abaixo e acima; sem lugar, fica só o ponto.
      const dy = [0, 17, -17, 34, -34, 51, -51, 68, -68].find((o) => !used.some((u) => Math.abs(u.y - y - o) < 16 && x < u.x + u.width && u.x < x + width));
      l.label.hidden = dy === undefined;
      if (dy !== undefined) used.push({ x, y: y + dy, width });
      if (l.text !== text) { l.text = text; l.label.textContent = text; }
      l.tag.style.transform = `translate(${x}px, ${y}px)`; l.label.style.top = `${(dy ?? 0) - 10}px`;
      l.tag.style.setProperty('--from', `${Math.min(0, dy ?? 0)}px`); l.tag.style.setProperty('--long', `${Math.abs(dy ?? 0)}px`);
      l.tag.classList.toggle('behind', p.behind); l.tag.hidden = false;
      seen.add(p.id);
    }
    for (const [id, l] of this.labels) if (!seen.has(id) && !l.tag.hidden) l.tag.hidden = true;
  }

  /** Quem anda vê só o cômodo e, perto da poltrona, o botão de sentar. */
  walk(w) {
    this.root.classList.toggle('walking', !!w);
    if ($('walk').hidden === !!w) $('walk').hidden = !w;
    if (w) { this.#set('walk-room', w.room); if ($('walk-sit').hidden === w.canSit) $('walk-sit').hidden = !w.canSit; }
    this.#set('stand', w ? 'Sentar' : 'Levantar');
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
    this.#set('speed-note', s.transit ? 'buraco de minhoca · ficção' : s.warp ? 'dobra · motor fictício' : s.gamma > 1.0005 ? `dilatação do tempo ×${formatNumber(s.gamma, 3)}` : s.mach > 0.3 ? `Mach ${formatNumber(s.mach, 1)}` : s.nearGround ? 'em relação ao solo' : `em relação a: ${s.bodyName}`);
    this.#set('altitude', formatDistance(s.altitude));
    this.#set('altitude-label', `Altitude · ${s.bodyName}`);
    this.#set('ground', s.ground !== null && s.ground < 60_000 && !s.landed ? `solo a ${formatDistance(Math.max(0, s.ground))}` : '');
    this.#launch(s);
    this.#set('regime', s.warp ? `Dobra ${this.warpFactor}×` : s.regime);
    this.#set('power', `${Math.round(s.throttle * 100)}%`);
    $('power-bar').style.transform = `scaleX(${s.throttle})`;
    this.#set('assist', s.assist ? 'Assistido' : 'Inercial');
    this.#set('state', s.state);
    this.#set('mission-open', s.mission); $('mission-open').hidden = !s.mission;
    this.#set('level', s.system && s.level < 3 ? s.system.name : LEVEL_INFO[s.level].name);
    this.#set('position', s.latLon && s.level === 1 ? formatLatLon(s.latLon) : `${s.ecliptic.map((c) => formatNumber(c / AU, 4)).join('  ')} UA`);
    this.#set('clock', s.date.toISOString().slice(0, 19).replace('T', '  ') + ' UTC');
    this.#set('from-sun', s.system ? `A ${formatDistance(s.system.distance)} do Sol` : '');
    this.#set('heading', s.nearGround || s.level === 1 ? `${String(Math.round(s.heading) % 360).padStart(3, '0')}°` : '—');
    this.#set('orbit', s.orbit);
    const t = s.target;
    this.#set('target-name', t ? t.name : 'Escolher destino');
    this.#set('target-distance', t ? formatDistance(t.surfaceDistance) : '—');
    this.#set('target-eta', t ? (Number.isFinite(t.eta) ? formatDuration(t.eta) : t.closing < -1 ? 'afastando' : '—') : '—');
    this.#set('target-light', t ? formatDuration(t.lightTime) : '—');
    if (t) {
      const b = this.system.place(t.id);
      this.#set('target-info', b.spot ? b.info : b.twin ? `Saída perto de ${this.system.body(this.system.place(b.twin).anchor).name}. Travessia de ${Math.round(this.system.crossingTime(b))} s. Voe para dentro da esfera.` : b.measured ? describe(b)[0] : b.system ? describe(b)[0] : `${b.kind[0].toUpperCase() + b.kind.slice(1)} · raio ${formatDistance(b.radius)} · gravidade ${formatNumber(b.gm / b.radius ** 2, 2)} m/s²`);
      this.#set('target-category', b.spot ? b.note : CATEGORY_LABEL[b.category] + (b.surface ? ` · ${b.surface}` : ''));
    } else { this.#set('target-info', ''); this.#set('target-category', ''); }
    this.#set('marker-target-label', t ? `${t.name}  ${formatDistance(t.surfaceDistance)}` : '');
    if (s.perf !== undefined) this.#set('perf', s.perf);
  }
}
