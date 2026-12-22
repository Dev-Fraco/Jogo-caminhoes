/**
 * Mapa do sistema em que a nave está: posições e órbitas, vistas de cima. No Sistema Solar, do norte da eclíptica;
 * nos outros, de cima do plano da órbita do primeiro planeta (ou do par de estrelas).
 * Arrastar desloca, roda ou pinça aproxima, tocar num astro abre a ficha. O voo continua por baixo.
 */
import { AU, DAY } from '../core/constants.js';
import { ICRF_TO_ECLIPTIC } from '../core/astroFrames.js';
import { SimulationClock } from '../core/SimulationClock.js';
import { clamp, cross, length, mulMV, normalize, sub } from '../core/vec3.js';
import { describe } from '../data/describe.js';
import { formatDistance, formatDuration } from './format.js';

const $ = (id) => document.getElementById(id);
const INK = '#e6ecee', DIM = '#8d9aa0', SIGNAL = '#e8b765', HOLE = '#8fd6ff';
const COLOR = { sun: '#ffe9b8', mercury: '#b7aea4', venus: '#f2e3bd', earth: '#7fb2ea', moon: '#cfcac2', mars: '#e08a55', jupiter: '#e2c29a', saturn: '#ead9a6', uranus: '#a5dbe0', neptune: '#7fa8e6', pluto: '#d9c0a4', io: '#e6cf6a', titan: '#e0a13f' };
const PERIOD = { mercury: 87.97, venus: 224.7, earth: 365.26, mars: 686.98, jupiter: 4332.6, saturn: 10759, uranus: 30685, neptune: 60190, pluto: 90560, ceres: 1680, vesta: 1326, moon: 27.32 };

export class SolarMap {
  constructor(bus, system, state) {
    Object.assign(this, { bus, system, state });      // state(): { t, epochMs, ship, forward, target }
    this.root = $('map'); this.canvas = $('map-canvas'); this.g = this.canvas.getContext('2d');
    this.open = false; this.centre = [0, 0]; this.metersPerPixel = AU / 200; this.follow = 'sun'; this.selected = null;
    this.paths = new Map(); this.hits = []; this.asteroids = null;
    bus.on('command:map-toggle', () => this.toggle());
    bus.on('system:changed', () => { this.follow = system.star.id; this.selected = null; this.shown = false; this.paths.clear(); this.basis = null; for (const b of this.root.querySelectorAll('[data-map=internos], [data-map=cinturao]')) b.hidden = system.active !== 'sol'; if (this.open) this.toggle(true); });
    $('map-summary').addEventListener('click', () => bus.emit('command:summary', { id: this.system.places[this.selected] ? this.system.places[this.selected].summary : this.system.holes[this.selected] ? `buraco:${this.selected}` : this.system.body(this.selected).shines && this.selected !== 'sun' ? `sistema:${this.system.active}` : `astro:${this.selected}` }));
    $('map-stars').addEventListener('click', () => { this.toggle(false); bus.emit('command:stars-toggle'); });
    $('map-close').addEventListener('click', () => this.toggle(false));
    $('map-target').addEventListener('click', () => { if (this.selected) { bus.emit('command:target-set', { id: this.selected }); this.#card(); } });
    for (const b of this.root.querySelectorAll('[data-map]')) b.addEventListener('click', () => { this.show(b.dataset.map); b.blur(); });
    this.#pointer();
    addEventListener('keydown', (e) => { if (e.code === 'Escape' && this.open) this.toggle(false); });
  }
  toggle(on = !this.open) {
    this.open = on; this.root.hidden = !on;
    document.documentElement.classList.toggle('map-open', on);
    if (on) { document.exitPointerLock?.(); if (!this.shown) { this.shown = true; this.show('sistema'); } this.#card(); this.draw(true); }
  }
  /** Enquadramentos prontos, ou o sistema de um astro. */
  show(what) {
    const half = Math.min(innerWidth, innerHeight) * 0.42;
    const fit = { sistema: [this.system.star.id, this.#reach()], internos: ['sun', 1.75 * AU], cinturao: ['sun', 3.6 * AU] }[what];
    if (what === 'nave') { this.follow = 'ship'; this.metersPerPixel = Math.max(5e4, this.#shipScale() / half); }
    else if (fit) { this.follow = fit[0]; this.metersPerPixel = fit[1] / half; }
    else {
      const moons = this.system.bodies.filter((b) => b.parent === what && what !== this.system.star.id), here = this.system.state(what, this.state().t).position;
      const reach = moons.length ? Math.max(...moons.map((m) => length(this.system.state(m.id, this.state().t).position.minus(here)))) : this.system.place(what).radius * 8;
      this.follow = what; this.metersPerPixel = (reach * 1.15) / half;
    }
    this.pan = [0, 0]; this.draw(true);
  }
  /** Raio que mostra o sistema todo. */
  #reach() {
    const { system } = this; if (system.active === 'sol') return 32 * AU;
    const { t } = this.state(), centre = system.origins[system.active];
    return 1.15 * Math.max(...system.bodies.map((b) => (b.orbit ? b.orbit.a * (1 + b.orbit.e) : length(system.state(b.id, t).position.minus(centre)))), length(system.wormholes[0].offset));
  }
  #shipScale() {
    const s = this.state(), near = this.system.bodies.map((b) => length(s.ship.minus(this.system.state(b.id, s.t).position)));
    return Math.min(...near) * 2.5;
  }

  /** ICRF em metros, a partir do centro → plano do mapa (x para a direita, y para cima). */
  #plane(v) {
    if (this.system.active === 'sol') { const [x, y] = mulMV(ICRF_TO_ECLIPTIC, v); return [x, y]; }
    if (!this.basis) {
      const { system } = this, { t } = this.state(), b = system.bodies.find((o) => o.parent) ?? null;
      const host = b && system.state(b.parent, t), own = b && system.state(b.id, t), pole = b ? normalize(cross(own.position.minus(host.position), sub(own.velocity, host.velocity))) : [0, 0, 1];
      const x = normalize(cross(Math.abs(pole[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], pole)); this.basis = [x, cross(pole, x), pole];
    }
    const [x, y] = mulMV(this.basis, v); return [x, y];
  }
  #period(b) { return PERIOD[b.id] ?? b.orbit?.period ?? 2 * Math.PI * Math.sqrt(this.#axis(b) ** 3 / (this.system.body(b.parent).gm + b.gm)) / DAY; }

  /** Órbita: planetas a partir do Sol, luas a partir do planeta. Calculada uma vez, em blocos pequenos para não travar o voo. */
  #path(b) {
    let p = this.paths.get(b.id);
    if (p?.done) return p.points;
    if (!p) {
      const o = this.system.ephemeris, period = this.#period(b);
      this.paths.set(b.id, p = { points: [], period, o, t: this.state().t });
    }
    const N = 240;
    for (let i = 0; i < 24 && p.points.length < N; i++) {
      const t = p.t + (p.points.length / N) * p.period * DAY;
      p.points.push(this.#plane(b.orbit?.barycentric ? p.o.sample(b.id, t).p : sub(p.o.sample(b.id, t).p, p.o.sample(b.parent, t).p)));
    }
    p.done = p.points.length >= N;
    return p.points;
  }
  #axis(b) {
    // Semieixo pela energia da órbita (vis-viva), com o estado de agora.
    const { t } = this.state(), a = this.system.state(b.id, t), h = this.system.state(b.parent, t), r = length(a.position.minus(h.position)), v = length(sub(a.velocity, h.velocity));
    return 1 / (2 / r - (v * v) / (this.system.body(b.parent).gm + b.gm));
  }

  draw(force = false) {
    if (!this.open) return;
    const now = performance.now();
    if (!force && now - (this.last ?? 0) < 60) return;
    this.last = now;
    const { canvas, g, system } = this, s = this.state(), { t } = s, dpr = Math.min(2, devicePixelRatio || 1), W = innerWidth, H = innerHeight;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#04070a'; g.fillRect(0, 0, W, H);
    const top = system.star.id, sun = system.active === 'sol' ? system.state('sun', t).position : system.origins[system.active], at = new Map(system.bodies.map((b) => [b.id, this.#plane(system.state(b.id, t).position.minus(sun))]));
    for (const w of system.wormholes) at.set(w.id, this.#plane(system.wormholePosition(w.id, t).minus(sun)));
    at.set('ship', this.#plane(s.ship.minus(sun)));
    this.pan ??= [0, 0];
    const mpp = this.metersPerPixel, c = at.get(this.follow), cx = c[0] - this.pan[0] * mpp, cy = c[1] + this.pan[1] * mpp;
    const X = (p) => W / 2 + (p[0] - cx) / mpp, Y = (p) => H / 2 - (p[1] - cy) / mpp;

    // Asteroides e transnetunianos: um ponto por objeto real.
    if (this.asteroids && mpp > 2e8 && system.active === 'sol') {
      this.asteroids.update(SimulationClock.daysJ2000(s.epochMs, t));
      const P = this.asteroids.position, m = ICRF_TO_ECLIPTIC; g.fillStyle = 'rgba(190,176,150,.5)';
      for (let k = 0; k < P.length; k += 3) {
        const x = W / 2 + (m[0][0] * P[k] + m[0][1] * P[k + 1] + m[0][2] * P[k + 2] - cx) / mpp, y = H / 2 - (m[1][0] * P[k] + m[1][1] * P[k + 1] + m[1][2] * P[k + 2] - cy) / mpp;
        if (x > 0 && x < W && y > 0 && y < H) g.fillRect(x, y, 1.2, 1.2);
      }
    }
    const spread = (b) => { const h = at.get(b.parent); return Math.hypot(at.get(b.id)[0] - h[0], at.get(b.id)[1] - h[1]) / mpp; };
    const shown = system.bodies.filter((b) => !b.parent || b.parent === top || spread(b) > 14);
    g.lineWidth = 1;
    for (const b of shown) {
      if (!b.parent) continue;
      const r = spread(b);
      if (r > 60_000) continue;                         // tão de perto que a órbita seria uma reta fora de escala
      const host = b.orbit?.barycentric ? [0, 0] : at.get(b.parent), pts = this.#path(b);
      g.strokeStyle = b.id === this.selected ? SIGNAL : 'rgba(150,172,182,.34)'; g.beginPath();
      pts.forEach((p, i) => { const q = [p[0] + host[0], p[1] + host[1]]; if (i) g.lineTo(X(q), Y(q)); else g.moveTo(X(q), Y(q)); });
      if (this.paths.get(b.id).done) g.closePath();
      g.stroke();
    }
    this.hits = []; const used = [];
    const label = (id, name, x, y, r, color, always) => {
      if (x < -200 || x > W + 200 || y < -200 || y > H + 200) return;
      this.hits.push({ id, x, y, r: Math.max(20, r + 6) });
      g.font = '13px B612, sans-serif'; const w = g.measureText(name).width;
      const spot = [[r + 7, 4], [-r - 7 - w, 4], [-w / 2, -r - 8], [-w / 2, r + 18]].find(([dx, dy]) => !used.some((u) => x + dx < u[0] + u[2] && u[0] < x + dx + w && Math.abs(u[1] - y - dy) < 15));
      if (!spot && !always) return;
      const [dx, dy] = spot ?? [r + 7, 4];
      used.push([x + dx, y + dy, w]); g.fillStyle = id === this.selected ? SIGNAL : color; g.fillText(name, x + dx, y + dy);
    };
    const order = [...shown].sort((a, b) => (b.id === this.selected) - (a.id === this.selected) || (a.parent === top ? 0 : 1) - (b.parent === top ? 0 : 1) || b.radius - a.radius);
    for (const b of order) {
      const p = at.get(b.id), x = X(p), y = Y(p), r = Math.max(b.shines ? 5 : b.parent === top ? 3.2 : 2.2, b.radius / mpp);
      g.fillStyle = COLOR[b.id] ?? (b.shines ? (b.temperature < 4200 ? '#ffb27a' : b.temperature > 7000 ? '#cfe0ff' : '#ffe9b8') : '#b9bdbe'); g.beginPath(); g.arc(x, y, Math.min(r, 4000), 0, 7); g.fill();
      if (b.id === s.target) { g.strokeStyle = SIGNAL; g.beginPath(); g.arc(x, y, r + 5, 0, 7); g.stroke(); }
      label(b.id, b.name, x, y, Math.min(r, 400), INK);
    }
    for (const w of system.wormholes) {
      const a = at.get(w.anchor), p = at.get(w.id);
      if (Math.hypot(p[0] - a[0], p[1] - a[1]) / mpp < 14) continue;
      const x = X(p), y = Y(p); g.strokeStyle = HOLE; g.lineWidth = 2; g.beginPath(); g.arc(x, y, Math.max(5, w.radius / mpp), 0, 7); g.stroke(); g.lineWidth = 1;
      label(w.id, w.name, x, y, 5, HOLE);
    }
    // Nave: seta no rumo do nariz.
    const p = at.get('ship'), x = X(p), y = Y(p), f = this.#plane(s.forward), a = Math.atan2(-f[1], f[0]);
    g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = SIGNAL; g.beginPath(); g.moveTo(11, 0); g.lineTo(-7, 6); g.lineTo(-4, 0); g.lineTo(-7, -6); g.closePath(); g.fill(); g.restore();
    label('ship', 'Nave', x, y, 10, SIGNAL, true);
    this.#scaleBar(g, W, H, mpp);
    if (now - (this.cardAt ?? 0) > 500) this.#card();
  }
  #scaleBar(g, W, H, mpp) {
    const max = 150 * mpp; let unit = 10 ** Math.floor(Math.log10(max));
    if (max > 0.1 * AU) unit = AU * 10 ** Math.floor(Math.log10(max / AU));
    const size = [5, 2, 1].map((k) => k * unit).find((v) => v <= max), w = size / mpp, y = 84;
    g.strokeStyle = DIM; g.fillStyle = DIM; g.beginPath(); g.moveTo(20, y - 5); g.lineTo(20, y); g.lineTo(20 + w, y); g.lineTo(20 + w, y - 5); g.stroke();
    g.font = '12px B612, sans-serif'; g.fillText(size >= 0.01 * AU ? `${(size / AU).toLocaleString('pt-BR')} UA` : formatDistance(size), 20, y + 16);
  }

  #card() {
    this.cardAt = performance.now();
    const id = this.selected, card = $('map-card');
    if (!id || id === 'ship') { card.hidden = true; return; }
    const { system } = this, b = system.place(id), s = this.state(), pos = system.positionOf(id, s.t), d = s.ship.distanceTo(pos);
    card.hidden = false;
    $('map-name').textContent = b.name;
    $('map-kind').textContent = b.twin ? 'Fenômeno fictício' : b.kind[0].toUpperCase() + b.kind.slice(1);
    const lines = [`A ${formatDistance(Math.max(0, d - b.radius))} da nave; a luz leva ${formatDuration(d / 299_792_458)}`];
    if (b.system) lines.push(...describe(b), b.surface);
    else if (b.spot) lines.push(b.info, b.note);
    else if (!b.twin) {
      lines.push(`Raio de ${formatDistance(b.radius)}`);
      if (b.parent) { const T = this.#period(b); lines.push(`Volta em torno ${b.parent === 'sun' ? 'do Sol' : `de ${system.body(b.parent).name}`}: ${formatDuration(T * DAY)}`); }
      if (b.surface) lines.push(b.surface);
    } else lines.push(`Sai perto de ${system.body(system.place(b.twin).anchor).name}`, `Travessia de ${Math.round(system.crossingTime(b))} segundos`);
    $('map-info').replaceChildren(...lines.map((l) => Object.assign(document.createElement('p'), { textContent: l })));
    $('map-target').textContent = s.target === id ? 'Destino definido' : 'Definir destino'; $('map-target').disabled = s.target === id;
  }

  #zoom(k, x, y) {
    const old = this.metersPerPixel, next = clamp(old * k, 2e3, 120 * AU / 200), r = old / next, dx = x - innerWidth / 2, dy = y - innerHeight / 2;
    this.pan = [dx - (dx - this.pan[0]) * r, dy - (dy - this.pan[1]) * r]; this.metersPerPixel = next; this.draw(true);
  }
  #pointer() {
    const c = this.canvas, live = new Map(); let moved = 0, gap = 0;
    c.addEventListener('wheel', (e) => { e.preventDefault(); this.#zoom(Math.exp(clamp(e.deltaY, -120, 120) * 0.0022), e.clientX, e.clientY); }, { passive: false });
    c.addEventListener('pointerdown', (e) => { live.set(e.pointerId, [e.clientX, e.clientY]); c.setPointerCapture(e.pointerId); if (live.size === 1) moved = 0; gap = 0; });
    c.addEventListener('pointermove', (e) => {
      const p = live.get(e.pointerId); if (!p) return;
      const dx = e.clientX - p[0], dy = e.clientY - p[1]; live.set(e.pointerId, [e.clientX, e.clientY]); moved += Math.abs(dx) + Math.abs(dy);
      if (live.size === 1) { this.pan = [this.pan[0] + dx, this.pan[1] + dy]; this.draw(true); return; }
      const [a, b] = [...live.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (gap) this.#zoom(gap / d, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      gap = d;
    });
    const up = (e) => {
      if (!live.delete(e.pointerId)) return;
      gap = 0;
      if (moved > 8 || e.type !== 'pointerup') return;
      const hit = this.hits.map((h) => ({ ...h, d: Math.hypot(h.x - e.clientX, h.y - e.clientY) })).filter((h) => h.d < h.r).sort((a, b) => a.d - b.d)[0];
      const id = hit && hit.id !== 'ship' ? hit.id : null;
      if (id && id === this.selected && !this.system.place(id).twin) this.show(id); else { this.selected = id; this.#card(); this.draw(true); }
    };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
  }
}
