import { TEAMS } from '../../config/teams.js';
import { Showroom } from '../../render/Showroom.js';
import { pickSeat } from '../../world/drive/RaceDirector.js';

const $ = (id) => document.getElementById(id);
const SEATS = TEAMS.flatMap((t) => t.drivers.map((_, i) => `${t.id}:${i}`));

/** Menu inicial: o carro no centro, o que fazer de um lado e equipe e piloto do outro. A simulação fica parada atrás dele. */
export class MenuPanel {
  constructor({ scene, settings, graphics, race, garage }) {
    Object.assign(this, { scene, settings, graphics, race, garage });
  }

  get isOpen() {
    return document.body.hasAttribute('data-menu');
  }

  init(listen) {
    this.showroom = new Showroom({ graphics: this.graphics, canvas: this.graphics.canvas });
    this.showroom.attach(listen);
    listen($('menu-start'), 'click', () => this.race.open());
    listen($('menu-free'), 'click', () => this.close());
    listen($('menu-garage'), 'click', () => this.garage.open());
    listen($('menu-settings'), 'click', () => $('settings').showModal());
    listen($('seat-previous'), 'click', () => this.#seat(-2));
    listen($('seat-next'), 'click', () => this.#seat(2));
    listen($('seat-driver'), 'click', () => this.#swap());
    listen($('go-menu'), 'click', () => this.open());
    // O editor da tela precisa da pista e dos botões à vista.
    listen($('edit-hud'), 'click', () => this.close());
    listen(window, 'resize', () => this.#measure());
    this.open();
  }

  /** Volta ao menu; uma corrida em andamento termina aqui. */
  open() {
    if (this.isOpen) return;
    const { scene } = this;
    scene.endReplay();
    if (scene.race.active) this.race.quit();
    scene.autopilot = false;
    scene.input.release();
    scene.resting = true;
    scene.clock.paused = true;
    document.body.toggleAttribute('data-menu', true);
    $('main-menu').hidden = false;
    $('menu').hidden = true;
    this.showroom.show(scene.view);
    this.sync();
    this.#measure();
  }

  close() {
    if (!this.isOpen) return;
    const { scene } = this;
    this.showroom.hide();
    scene.resting = false;
    scene.clock.paused = false;
    document.body.toggleAttribute('data-menu', false);
    $('main-menu').hidden = true;
    // A câmera de dentro do carro esconde o capacete ao ser ligada.
    scene.bus.emit('camera:refresh', {});
  }

  /** Avança pela lista de carros; de dois em dois é outra equipe. */
  #seat(step) {
    const i = SEATS.indexOf(this.settings.get('raceSeat'));
    const n = SEATS.length;
    this.settings.set('raceSeat', SEATS[(i + step + n) % n]);
  }

  #swap() {
    const [team, index] = this.settings.get('raceSeat').split(':');
    this.settings.set('raceSeat', `${team}:${1 - Number(index)}`);
  }

  sync() {
    const { scene } = this;
    const seat = pickSeat(this.settings.get('raceSeat'));
    // Em corrida o carro já está na pista: a troca vale para a próxima.
    if (!scene.race.active && scene.seat?.driver !== seat.driver) {
      scene.setSeat(seat);
      if (this.isOpen) this.showroom.borrow(scene.view);
    }
    $('seat-team').textContent = seat.team.name;
    $('seat-name').textContent = seat.driver.name;
    $('seat-number').textContent = seat.driver.number;
    $('main-menu').style.setProperty('--team', seat.team.livery.base);
    $('main-menu').style.setProperty('--team-ink', seat.team.livery.accent);
  }

  /** Quanto da tela o menu ocupa, para o carro ficar no meio do que sobra. */
  #measure() {
    if (!this.isOpen) return;
    const [w, h] = [innerWidth, innerHeight];
    const actions = $('menu-actions').getBoundingClientRect();
    const seat = $('menu-seat').getBoundingClientRect();
    const title = $('menu-title').getBoundingClientRect();
    this.showroom.margins = w > h
      ? { left: actions.right / w, right: 0.02, top: 0.04, bottom: Math.max(0, (h - seat.top) / h - 0.06) }
      : { left: 0.02, right: 0.02, top: title.bottom / h, bottom: (h - seat.top) / h };
  }

  frame(dt) {
    this.showroom.update(dt);
  }
}
