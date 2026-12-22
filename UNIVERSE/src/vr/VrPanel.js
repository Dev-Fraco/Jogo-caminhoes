/**
 * Painel do modo VR: o HTML não aparece dentro do visor, então menu, destinos, estrelas e ORION são desenhados numa tela
 * que flutua diante do piloto. As opções disparam os mesmos comandos da interface comum.
 */
import * as THREE from 'three';
import { SUGGESTIONS } from '../orion/Orion.js';
import { formatDistance } from '../ui/format.js';
import { STAR_GROUPS, lightYears, starRows } from '../ui/StarsPanel.js';
import { GROUPS } from '../data/summaries.js';
import { REGIMES } from '../travel/regimes.js';

const W = 1024, H = 896, INK = '#e6ecee', DIM = '#a3afb4', SIGNAL = '#e8b765', PER_PAGE = 10;
const font = (px, bold = false) => `${bold ? '700 ' : ''}${px}px B612, sans-serif`;

export function surface(w, h, width) {
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h }), texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace; texture.generateMipmaps = true; texture.minFilter = THREE.LinearMipmapLinearFilter; texture.anisotropy = 4;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, (width * h) / w), new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false }));
  mesh.renderOrder = 50; mesh.visible = false; mesh.frustumCulled = false;
  return { mesh, texture, g: canvas.getContext('2d') };
}
export function wrap(g, text, width) {
  if (text.includes('\n')) return text.split('\n').flatMap((t) => wrap(g, t, width));
  const lines = []; let line = '';
  for (const word of text.split(/\s+/)) { const next = line ? `${line} ${word}` : word; if (line && g.measureText(next).width > width) { lines.push(line); line = word; } else line = next; }
  return line ? [...lines, line] : lines;
}

export class VrPanel {
  /** @param {import('../App.js').App} app @param {{exit:()=>void, recenter:()=>void}} session */
  constructor(app, session) {
    Object.assign(this, { app, session, page: 'menu', at: 0, hover: -1, answer: 'Pergunte algo, ou escolha aonde quer ir.' });
    Object.assign(this, surface(W, H, 0.92)); this.hits = [];
    app.bus.on('orion:say', ({ text }) => { this.answer = text; });
  }
  get open() { return this.mesh.visible; }
  toggle(on = !this.open) { this.mesh.visible = on; if (on) { this.page = 'menu'; this.at = 0; this.hover = -1; this.draw(); } }
  #go(page) { this.page = page; this.at = 0; this.hover = -1; }

  #content() {
    const { app } = this, { bus, flight, system, navigation } = app, send = (e, d) => () => bus.emit(e, d), target = navigation.targetId && system.place(navigation.targetId);
    if (this.page === 'destinos') {
      const t = app.clock.t, here = flight.universal(t), far = (p) => here.distanceTo(system.positionOf(p.id, t));
      return { title: 'Destinos', text: system.systemName(system.active), items: [...system.spots, ...system.bodies, ...system.wormholes].map((p) => ({ label: p.name, note: formatDistance(far(p)), on: p.id === navigation.targetId, act: () => { bus.emit('command:target-set', { id: p.id }); this.#go('menu'); } })) };
    }
    if (this.page === 'estrelas') return { title: 'Viajar para onde?', text: 'A boca estelar leva ao lugar escolhido aqui, em 15 segundos a 1 minuto.', items: STAR_GROUPS.map(([type, name]) => ({ label: name, note: `${starRows(system, app.journal).filter((r) => r.type === type).length} lugares`, act: () => this.#go(`estrelas/${type}`) })) };
    if (this.page.startsWith('estrelas/')) {
      const type = this.page.slice(9);
      return { title: STAR_GROUPS.find(([k]) => k === type)[1], text: 'Escolha, siga até a boca estelar e entre nela.', items: starRows(system, app.journal).filter((r) => r.type === type).map((r) => ({ label: r.name, note: `${lightYears(r.distance)}, ${Math.round(r.seconds)} s`, on: r.chosen,
        act: () => { bus.emit('command:gate-set', { system: r.id }); bus.emit('command:target-set', { id: system.gates[system.active].id }); this.#go('menu'); } })) };
    }
    if (this.page.startsWith('resumo')) {
      const S = app.summaries, [, group, id] = this.page.split('/'), link = (k) => ({ label: S.topic(k).title, act: () => this.#go(`resumo//${k}`) });
      if (id) {
        const t = S.topic(id), go = t.action ? { label: t.action[0], act: send(t.action[1]) } : t.target ? { label: 'Definir como destino', act: send('command:target-set', { id: t.target }), close: true } : t.gate ? { label: 'Apontar a boca estelar para lá', act: () => { bus.emit('command:gate-set', { system: t.gate }); bus.emit('command:target-set', { id: system.gates[system.active].id }); }, close: true } : null;
        return { title: t.title, long: true, text: [...t.text, t.facts.slice(0, 4).map(([k, x]) => `${k}: ${x}`).join('; '), t.note ?? ''].join(' '), items: [...(go ? [go] : []), { label: 'Mais resumos', act: () => this.#go('resumos') }] };
      }
      if (group) return { title: GROUPS.find(([k]) => k === group)[1], text: 'Escolha um resumo.', items: S.group(group).flatMap(([, ids]) => ids).map(link) };
      return { title: 'Resumos', text: 'Primeiro, os da situação de agora.', items: [...S.situation().slice(0, 5).map(link), ...GROUPS.map(([k, name]) => ({ label: name, act: () => this.#go(`resumo/${k}`) }))] };
    }
    if (this.page === 'orion') {
      return { title: 'ORION', text: this.answer, items: [...SUGGESTIONS, 'O que já visitamos?', 'O que há por perto?', 'Voltar ao Sistema Solar'].map((q) => ({ label: q, act: () => { this.answer = app.orion.ask(q); } })) };
    }
    if (this.page === 'ajuda') {
      return { title: 'Controles', long: true, room: 13, text: ['MÃO DIREITA', 'Manche: virar a nave. Gatilho: escolher no painel, ou fazer a ação mostrada.', 'A: alinhar ao destino. B: trocar o destino.', 'Botão lateral: descer. Apertar o manche: recentralizar a vista.',
        'MÃO ESQUERDA', 'Manche para a frente e para trás: potência. Para os lados: inclinar.', 'Gatilho: frear. Botão lateral: subir (segure para decolar).', 'X: abrir este painel. Y: liga e desliga a dobra.', 'Apertar o manche: levantar ou sentar.',
        'DE PÉ', 'Manche esquerdo: andar. Manche direito: girar.'].join('\n'), items: [{ label: 'Entendi', act: () => {}, close: true }] };
    }
    const walking = app.walker.active, state = app.snapshot?.state ?? '';
    const todo = app.action?.run ? [{ label: app.action.label, on: true, act: () => app.act(), close: true }] : [];
    return { title: target ? `Destino: ${target.name}` : 'Sem destino', text: `${state}. Regime ${REGIMES[flight.regime].name}.`, items: [...todo,
      flight.landed || app.launch.phase === 'contagem' ? { label: app.launch.phase === 'contagem' ? 'Cancelar contagem' : 'Decolar', act: send('command:launch'), close: true } : { label: 'Alinhar ao destino', on: app.aligning, act: send('command:align-target'), close: true },
      { label: 'Destinos', act: () => this.#go('destinos') }, { label: 'Viajar', act: () => this.#go('estrelas') }, { label: 'ORION', act: () => this.#go('orion') }, { label: 'Resumos', act: () => this.#go('resumos') }, { label: 'Missões', note: app.mission.line, act: () => this.#go('resumo/missoes') },
      ...[5, 50, 500].map((k, index) => ({ label: `Dobra ${k}× luz`, on: !!flight.warp && flight.warpLevel === index, act: send('command:warp-set', { index }) })), { label: walking ? 'Sentar' : 'Levantar', act: send('command:stand-toggle'), close: true },
      { label: 'Regime mais lento', act: send('command:regime', { delta: -1 }) }, { label: 'Regime mais rápido', act: send('command:regime', { delta: 1 }) },
      { label: 'Assistência', on: flight.assist, act: send('command:assist-toggle') }, { label: 'Potência zero', act: send('command:throttle-zero') },
      { label: 'Nomes', on: app.hud.showLabels, act: send('command:labels-toggle') }, { label: 'Som', on: !app.audio.muted, act: send('command:mute-toggle') },
      { label: 'Controles', act: () => this.#go('ajuda') }, { label: 'Recentralizar a vista', act: () => this.session.recenter(), close: true },
      { label: 'Voltar à plataforma', act: send('command:return-to-pad'), close: true }, { label: 'Sair do modo VR', act: () => this.session.exit() },
    ] };
  }

  draw() {
    const { g } = this, c = this.#content(), pages = Math.max(1, Math.ceil(c.items.length / PER_PAGE)); this.at = Math.min(this.at, pages - 1);
    this.hits = [];
    g.clearRect(0, 0, W, H); g.fillStyle = 'rgba(8, 14, 18, .94)'; g.beginPath(); g.roundRect(0, 0, W, H, 14); g.fill();
    g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    g.fillStyle = INK; g.font = font(44, true); g.fillText(c.title, 44, 74, W - 88);
    g.fillStyle = DIM; let size = 30, lines;
    const room = c.long ? c.room ?? 11 : c.items.length ? 4 : 14;
    do { g.font = font(size); lines = wrap(g, c.text, W - 88); size -= 2; } while (lines.length > room && size > 20);
    lines.slice(0, room + 1).forEach((l, i) => g.fillText(l, 44, 122 + i * (size + 10)));
    const top = c.long ? H - 228 : lines.length > 2 ? 278 : 190, cw = (W - 88 - 16) / 2, rh = lines.length > 2 ? 82 : 99;
    const button = (x, y, w, h, { label, note, on, act, close }) => {
      const i = this.hits.length, hot = i === this.hover; this.hits.push({ label, x, y, w, h, act, close });
      g.fillStyle = hot ? 'rgba(232, 183, 101, .34)' : 'rgba(214, 228, 233, .10)'; g.beginPath(); g.roundRect(x, y, w, h, 8); g.fill();
      g.fillStyle = on && !hot ? SIGNAL : INK; g.font = font(note ? 27 : 30, on);
      g.fillText(label, x + 20, y + (note ? h / 2 - 7 : h / 2 + 11), w - 40);
      if (note) { g.fillStyle = hot ? INK : DIM; g.font = font(22); g.fillText(note, x + 20, y + h / 2 + 23, w - 40); }
    };
    c.items.slice(this.at * PER_PAGE, (this.at + 1) * PER_PAGE).forEach((it, i) => button(44 + (i % 2) * (cw + 16), top + Math.floor(i / 2) * (rh + 12), cw, rh, it));
    const y = H - 112, third = (W - 88 - 32) / 3;
    button(44, y, third, 76, this.page === 'menu' ? { label: 'Fechar', act: () => {}, close: true } : { label: 'Voltar', act: () => this.#go('menu') });
    if (pages > 1) { button(60 + third, y, third, 76, { label: 'Anterior', act: () => { this.at = (this.at + pages - 1) % pages; } }); button(76 + 2 * third, y, third, 76, { label: `Próxima (${this.at + 1} de ${pages})`, act: () => { this.at = (this.at + 1) % pages; } }); }
    this.texture.needsUpdate = true; this.drawn = performance.now();
  }
  /** @param {{x:number,y:number}|null} uv ponto apontado @returns {boolean} mudou o botão sob o raio */
  point(uv) {
    const i = uv ? this.hits.findIndex((h) => uv.x * W >= h.x && uv.x * W <= h.x + h.w && (1 - uv.y) * H >= h.y && (1 - uv.y) * H <= h.y + h.h) : -1, changed = i !== this.hover;
    this.hover = i;
    if (changed || performance.now() - this.drawn > 1000) this.draw();
    return changed && i >= 0;
  }
  press() {
    const h = this.hits[this.hover]; if (!h) return false;
    h.act(); if (h.close) this.toggle(false); else if (this.open) this.draw();
    return true;
  }
}

/** Faixa de avisos e falas da ORION. */
export class VrMessages {
  constructor() { Object.assign(this, surface(1024, 256, 0.86)); this.until = 0; this.mesh.renderOrder = 49; }
  say(text, seconds = 3 + text.length * 0.055) {
    const { g } = this; g.clearRect(0, 0, 1024, 256); let size = 38, lines;
    do { g.font = font(size); lines = wrap(g, text, 960); size -= 2; } while (lines.length * (size + 12) > 230 && size > 20);
    const h = lines.length * (size + 12) + 28, y0 = 256 - h;
    g.fillStyle = 'rgba(8, 14, 18, .82)'; g.beginPath(); g.roundRect(0, y0, 1024, h, 10); g.fill();
    g.fillStyle = INK; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; lines.forEach((l, i) => g.fillText(l, 512, y0 + size + 14 + i * (size + 12)));
    this.texture.needsUpdate = true; this.until = performance.now() + seconds * 1000; this.fresh = true;
  }
  update() { this.mesh.visible = performance.now() < this.until; }
}

/** Placa pequena e fixa com a ação do momento: o gatilho direito a executa. */
export class VrPrompt {
  constructor() { Object.assign(this, surface(1024, 144, 0.62)); this.mesh.renderOrder = 48; this.key = ''; }
  update(action) {
    const key = action ? `${action.label}|${action.why ?? ''}` : ''; this.mesh.visible = !!action; if (key === this.key || !action) { this.key = key; return; }
    this.key = key; const { g } = this; g.clearRect(0, 0, 1024, 144); g.fillStyle = action.run ? 'rgba(232, 183, 101, .95)' : 'rgba(8, 14, 18, .82)'; g.beginPath(); g.roundRect(0, 0, 1024, 144, 12); g.fill();
    g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = action.run ? '#14100a' : INK; g.font = font(44, true); g.fillText(action.label, 512, 62, 980); g.font = font(32); g.fillText(action.run ? 'Gatilho direito' : action.why ?? '', 512, 114, 980); this.texture.needsUpdate = true;
  }
}
