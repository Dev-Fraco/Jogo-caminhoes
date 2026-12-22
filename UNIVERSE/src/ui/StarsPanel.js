/** Estrelas alcançáveis: distância, tempo de travessia e o que há lá. Escolher uma aponta a boca estelar para ela. */
import { STAR_SYSTEMS } from '../data/starSystems.js';
import { crossingSeconds } from '../travel/crossing.js';
import { formatLightYears } from './format.js';

const $ = (id) => document.getElementById(id), el = (tag, className, textContent = '') => Object.assign(document.createElement(tag), { className, textContent });
/** Linhas da lista, da mais próxima à mais distante do sistema em que se está. Também usada no painel do modo VR. */
export function starRows(system, journal) {
  return [{ id: 'sol', name: 'Sistema Solar', type: 'estrela', planets: 8 }, ...STAR_SYSTEMS].filter((s) => s.id !== system.active).map((s) => {
    const distance = system.systemDistance(system.active, s.id);
    return { id: s.id, name: s.name, type: s.type, distance, seconds: crossingSeconds(distance), planets: s.planets, visited: journal.systems.has(s.id), chosen: system.destinations[system.active] === s.id };
  }).sort((a, b) => a.distance - b.distance);
}
export const STAR_GROUPS = Object.freeze([['estrela', 'Estrelas'], ['buraco negro', 'Buracos negros'], ['nebulosa', 'Nebulosas'], ['galaxia', 'Galáxias']]);
export const starNote = (r) => (r.type === 'estrela' ? (r.planets ? `${r.planets} ${r.planets > 1 ? 'planetas' : 'planeta'}` : 'sem planeta confirmado') : { 'buraco negro': 'buraco negro', nebulosa: 'nebulosa', galaxia: 'galáxia' }[r.type]);
export const lightYears = formatLightYears;

export class StarsPanel {
  constructor(bus, system, journal) {
    Object.assign(this, { bus, system, journal }); this.root = $('stars');
    bus.on('command:stars-toggle', () => this.toggle());
    $('stars-close').addEventListener('click', () => this.toggle(false));
    $('stars-map').addEventListener('click', () => { this.toggle(false); bus.emit('command:map-toggle'); });
    addEventListener('keydown', (e) => { if (e.code === 'Escape' && !this.root.hidden && document.getElementById('summary').hidden) this.toggle(false); });
    for (const e of ['gate:changed', 'system:changed', 'journal:changed']) bus.on(e, () => { if (!this.root.hidden) this.#list(); });
  }
  toggle(on = this.root.hidden) {
    this.root.hidden = !on; document.documentElement.classList.toggle('map-open', on);
    if (on) { document.exitPointerLock?.(); this.#list(); $('stars-list').querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'center' }); }
  }
  #list() {
    const { system, journal } = this, s = journal.summary();
    $('stars-here').textContent = `Você está em: ${system.systemName(system.active)}. Diário: ${s.systems} de ${s.totalSystems} sistemas visitados.`;
    const rows = starRows(system, journal), draw = (r) => {
      const b = el('button', 'star'); b.type = 'button'; b.dataset.system = r.id; b.setAttribute('aria-pressed', String(r.chosen));
      const planets = starNote(r);
      b.append(el('span', 'strong', r.name), el('span', 'num', lightYears(r.distance)), el('span', 'num', `${Math.round(r.seconds)} s de travessia`), el('span', 'dim', r.visited ? `${planets}, já visitado` : planets));
      b.addEventListener('click', () => { this.bus.emit('command:gate-set', { system: r.id }); this.bus.emit('command:target-set', { id: system.gates[system.active].id }); this.toggle(false); });
      const row = el('div', 'star-row'), more = el('button', 'star-more', 'Resumos'); more.type = 'button'; more.setAttribute('aria-label', `Resumo: ${r.name}`);
      more.addEventListener('click', () => this.bus.emit('command:summary', { id: r.id === 'sol' ? 'astro:sun' : `sistema:${r.id}` }));
      row.append(b, more); return row;
    };
    $('stars-list').replaceChildren(...STAR_GROUPS.flatMap(([type, name]) => [Object.assign(el('h3', 'dim', name), { id: `stars-${type.replace(' ', '-')}` }), ...rows.filter((r) => r.type === type).map(draw)]));
    $('stars-jump').replaceChildren(...STAR_GROUPS.map(([type, name]) => { const b = el('button', '', name); b.type = 'button'; b.addEventListener('click', () => $(`stars-${type.replace(' ', '-')}`).scrollIntoView({ block: 'start' })); return b; }));
  }
}
