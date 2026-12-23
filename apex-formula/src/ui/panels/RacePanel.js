import { DIFFICULTY, LAP_OPTIONS, OPPONENT_OPTIONS, RACE } from '../../config/race.js';
import { DAMAGE_LEVELS } from '../../config/damage.js';
import { WEAR_OPTIONS } from '../../config/rules.js';
import { COMPOUNDS } from '../../config/tyres.js';
import { WEATHER_OPTIONS } from '../../config/weather.js';
import { SETTINGS_SCHEMA } from '../../config/settings.js';
import { TEAMS } from '../../config/teams.js';
import { formatLap } from '../../race/LapTimer.js';
import { number } from '../Hud.js';

const $ = (id) => document.getElementById(id);
const OPTIONS = {
  raceSession: { race: 'Só a corrida', weekend: 'Classificação e corrida' },
  raceLaps: Object.fromEntries(LAP_OPTIONS.map((n) => [n, n === 71 ? '71 (distância completa)' : String(n)])),
  raceDifficulty: Object.fromEntries(Object.entries(DIFFICULTY).map(([k, d]) => [k, d.label])),
  raceOpponents: Object.fromEntries(OPPONENT_OPTIONS.map((n) => [n, String(n)])),
  raceStart: { first: 'Primeiro', middle: 'No meio', last: 'Último' },
  weather: WEATHER_OPTIONS,
  tyreWear: WEAR_OPTIONS,
  damage: Object.fromEntries(Object.entries(DAMAGE_LEVELS).map(([k, d]) => [k, d.label])),
  tyreChoice: { auto: 'Automático', ...Object.fromEntries(Object.entries(COMPOUNDS).map(([k, c]) => [k, c.label])) },
  raceSeat: Object.fromEntries(TEAMS.flatMap((t) => t.drivers.map((d, i) => [`${t.id}:${i}`, `${t.short}, nº ${d.number} (${d.name})`]))),
};
/** O pneu também é escolhido na garagem, com outro seletor para a mesma opção. */
const selectOf = (key) => $(key === 'tyreChoice' ? 'set-raceTyre' : `set-${key}`);
const CHECKS = ['launchAssist', 'raceRules', 'fuelUse'];
const signed = (v) => `+${number(v, v < 10 ? 1 : 0)}`;

/** Total de corrida: 1:23:45,678 ou 23:45,678. */
export function formatRace(t) {
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = (t % 60).toFixed(3).padStart(6, '0').replace('.', ',');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** Tudo que aparece por causa da corrida: montagem, luzes, posições e resultado. */
export class RacePanel {
  constructor({ scene, settings, bus, toast }) {
    Object.assign(this, { scene, settings, bus, toast });
  }

  get weekend() {
    return this.scene.race.weekend;
  }

  init(listen) {
    for (const [key, labels] of Object.entries(OPTIONS)) {
      const select = selectOf(key);
      select.replaceChildren(...SETTINGS_SCHEMA[key].options.map((v) => new Option(labels[v], v)));
      listen(select, 'change', () => this.settings.set(key, SETTINGS_SCHEMA[key].options.find((v) => String(v) === select.value)));
    }
    for (const key of CHECKS) listen($(`set-${key}`), 'change', (e) => this.settings.set(key, e.target.checked));
    listen($('race'), 'click', () => this.open());
    listen($('race-go'), 'click', () => this.start());
    listen($('race-skip'), 'click', () => { $('race-setup').close(); this.weekend.finishQualifying(); });
    listen($('race-end'), 'click', () => { $('race-setup').close(); this.weekend.finishRace(); });
    listen($('race-quit'), 'click', () => { $('race-setup').close(); this.quit(); });
    listen($('again'), 'click', () => { $('race-results').close(); this.start(); });
    listen($('leave'), 'click', () => { $('race-results').close(); this.quit(); });
    this.lights = [...$('start-lights').children];
    this.off = [
      this.bus.on('race:light', ({ lit }) => this.#light(lit)),
      this.bus.on('race:notice', ({ text, state }) => this.toast(text, state, 4000)),
      this.bus.on('race:lap', ({ entrant, lap }) => { if (entrant.player && !entrant.finished) this.toast(`Volta: ${formatLap(lap)}`, lap <= entrant.bestLap ? 'best' : ''); }),
      this.bus.on('race:start', () => this.toast('Largou!')),
      this.bus.on('race:finish', ({ entrant }) => { if (entrant.player) this.toast(`Bandeirada: ${entrant.position}º lugar`, 'best', 5000); }),
      this.bus.on('race:phase', ({ phase, part }) => this.#phase(phase, part)),
    ];
    this.sync();
  }

  sync() {
    for (const key of Object.keys(OPTIONS)) selectOf(key).value = String(this.settings.get(key));
    for (const key of CHECKS) $(`set-${key}`).checked = this.settings.get(key);
    $('race-start-row').hidden = this.settings.get('raceSession') === 'weekend';
  }

  open() {
    const { phase } = this.weekend;
    if (phase === 'over') {
      $('race-results').showModal();
      return;
    }
    const running = phase !== 'idle';
    $('race-options').hidden = $('race-go').hidden = running;
    $('race-running').hidden = $('race-quit').hidden = !running;
    $('race-skip').hidden = phase !== 'qualifying';
    // Quem já recebeu a bandeirada não precisa esperar os outros.
    $('race-end').hidden = !this.scene.race.player?.finished;
    $('race-running').textContent = phase === 'qualifying'
      ? `Q${this.weekend.part} em andamento. Se encerrar agora, quem ainda não marcou tempo recebe um estimado pelo ritmo do carro e do piloto; você fica com a sua melhor volta.`
      : 'Corrida em andamento.';
    this.sync();
    $('race-setup').showModal();
  }

  start() {
    const get = (key) => this.settings.get(key);
    if ($('race-setup').open) $('race-setup').close();
    this.scene.input.used = true;
    this.scene.race.start({
      laps: get('raceLaps'), difficulty: get('raceDifficulty'), qualifying: get('raceSession') === 'weekend',
      start: get('raceStart'), opponents: get('raceOpponents'), seat: get('raceSeat'),
    });
    this.#buildDots();
  }

  quit() {
    this.scene.race.stop();
    this.scene.toGrid();
    this.#light(0);
    this.#buildDots();
  }

  #phase(phase, part) {
    $('hud').dataset.race = phase;
    if (phase === 'qualifying') this.toast(`Q${part}: faça uma volta rápida`, '', 3500);
    if (phase !== 'over') return;
    this.#results();
    if (!this.scene.replay) $('race-results').showModal();
  }

  #light(lit) {
    const box = $('start-lights');
    this.lights.forEach((e, i) => e.classList.toggle('on', i < lit));
    box.hidden = this.weekend.phase !== 'lights';
  }

  #buildDots() {
    const svg = $('rival-dots');
    svg.replaceChildren(...this.scene.race.rivals.map((e) => {
      const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      dot.setAttribute('r', 2.6);
      dot.setAttribute('fill', e.team.livery.base);
      return dot;
    }));
  }

  #results() {
    const { results } = this.weekend;
    const row = (cells, tag = 'td') => {
      const tr = document.createElement('tr');
      for (const text of cells) tr.append(Object.assign(document.createElement(tag), { textContent: text }));
      return tr;
    };
    $('results-body').replaceChildren(...results.map((r) => {
      const { entrant: e } = r;
      let time = '';
      if (r.retired) time = `Abandonou${e.retirement ? `: ${e.retirement}` : ''}`;
      else if (r.position === 1) time = formatRace(r.time);
      else if (r.gap !== null) time = `+${number(r.gap, 3)}`;
      else if (r.lapsDown > 0) time = `${r.lapsDown} volta${r.lapsDown > 1 ? 's' : ''} atrás`;
      else time = 'Sem bandeirada';
      const tr = row([r.position, `${e.driver.name}`, e.team.short, r.grid, `${time}${r.penalty ? ` (pena ${r.penalty} s)` : ''}`, formatLap(r.bestLap ?? undefined), r.points || '']);
      tr.classList.toggle('me', e.player);
      return tr;
    }));
    const me = results.find((r) => r.entrant.player);
    $('results-title').textContent = me ? `Você terminou em ${me.position}º` : 'Resultado';
  }

  /** Cinco vezes por segundo. */
  refresh(toMap) {
    const { race } = this.scene;
    const { weekend, player } = race;
    const { phase, order } = weekend;
    const racing = ['grid', 'lights', 'race', 'over'].includes(phase);
    const timed = phase === 'qualifying';
    $('race-info').hidden = !(racing || timed);
    $('race').textContent = timed ? `Q${weekend.part}` : phase === 'over' ? 'Resultado' : 'Corrida';
    if (!racing && !timed) return;
    const place = order.indexOf(player) + 1;
    $('race-place').textContent = `${place || '–'}º`;
    $('race-count').textContent = `de ${(timed ? weekend.pool : order).length}`;
    if (timed) {
      const left = Math.ceil(weekend.remaining);
      $('race-lap').textContent = left ? `Q${weekend.part} ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : player.done ? 'Volta marcada' : 'Última volta';
    } else $('race-lap').textContent = `Volta ${Math.min(weekend.format.laps, Math.max(1, player.laps + 1))}/${weekend.format.laps}`;
    // Quem está logo à frente e logo atrás.
    const [ahead, behind] = [order[place - 2], order[place]];
    const line = (e, value) => (e ? `${e.driver.code} ${value}` : '–');
    $('gap-ahead').textContent = timed ? line(ahead, formatLap(ahead?.quickLap ?? undefined)) : line(ahead, phase === 'race' ? signed(player.gap) : '');
    $('gap-behind').textContent = timed ? line(behind, formatLap(behind?.quickLap ?? undefined)) : line(behind, phase === 'race' ? signed(behind?.gap ?? 0) : '');
    this.#board(order, place, timed);
    [...$('rival-dots').children].forEach((dot, i) => {
      const e = race.rivals[i];
      const { state, hidden } = race.cars[i];
      dot.setAttribute('visibility', hidden || !e ? 'hidden' : 'visible');
      if (hidden) return;
      const [x, y] = toMap(state.position.x, state.position.z);
      dot.setAttribute('cx', x.toFixed(1));
      dot.setAttribute('cy', y.toFixed(1));
    });
  }

  /** Tabela com o líder e os carros em volta do jogador; só aparece em telas altas. */
  #board(order, place, timed) {
    const size = 9;
    const from = Math.max(1, Math.min(order.length - size + 1, place - 5));
    const shown = order.length <= size ? order : [order[0], ...order.slice(from, from + size - 1)];
    const cut = timed && survivors(this.weekend);
    $('board').replaceChildren(...shown.map((e) => {
      const li = document.createElement('li');
      const position = order.indexOf(e) + 1;
      li.className = e.player ? 'me' : cut && position > cut ? 'out' : '';
      li.style.setProperty('--team', e.team.livery.base);
      const value = timed ? formatLap(e.quickLap ?? undefined) : e.out && !e.finished ? 'fora' : position === 1 ? 'líder' : signed(e.gap);
      li.append(...[position, e.driver.code, value].map((t) => Object.assign(document.createElement('span'), { textContent: t })));
      return li;
    }));
  }
}

/** Quantos passam desta parte da classificação. */
const survivors = (w) => (w.part === 3 ? 0 : Math.round((RACE.cut[w.part - 1] / 22) * w.entrants.length));
