import { number } from '../Hud.js';

const $ = (id) => document.getElementById(id);

/** Mapa, perfil de altitude e medidas do ponto atual da volta de inspeção. */
export class TrackPanel {
  constructor({ scene }) {
    this.scene = scene;
    this.keys = {
      Space: () => this.togglePlay(),
      KeyB: () => this.togglePit(),
      ArrowRight: () => this.scene.inspector.jump(this.scene.inspector.s + 50),
      ArrowLeft: () => this.scene.inspector.jump(this.scene.inspector.s - 50),
    };
  }

  init(listen) {
    const { track, inspector } = this.scene;
    listen($('play'), 'click', () => this.togglePlay());
    listen($('pit'), 'click', () => this.togglePit());
    for (const input of document.querySelectorAll('input[name=lap-speed]')) {
      listen(input, 'change', () => { inspector.speed = Number(input.value) / 3.6; });
    }
    $('section').replaceChildren(new Option('Ir para…', ''), ...track.sections.map((x) => new Option(x.name, x.at)));
    listen($('section'), 'change', (e) => {
      if (e.target.value === '') return;
      // Chega um pouco antes, para ver o trecho inteiro.
      inspector.jump(Number(e.target.value) - 120);
      e.target.value = '';
      e.target.blur();
    });
    listen($('profile'), 'pointerdown', (e) => {
      const box = e.currentTarget.getBoundingClientRect();
      inspector.jump(((e.clientX - box.left) / box.width) * track.length);
    });
    this.#drawBase();
  }

  togglePlay() {
    const { inspector } = this.scene;
    inspector.playing = !inspector.playing;
    $('play').textContent = inspector.playing ? 'Pausar' : 'Continuar';
  }

  /** Liga a passagem pelos boxes e já leva o ponto para antes da entrada, para não esperar a volta. */
  togglePit() {
    const { inspector, track } = this.scene;
    inspector.usePit = !inspector.usePit;
    $('pit').setAttribute('aria-pressed', String(inspector.usePit));
    if (inspector.usePit && !inspector.inPit) inspector.jump(track.pit.entryS - 90);
  }

  /** Mapa e perfil são desenhados uma vez; depois só o marcador se move. */
  #drawBase() {
    const { track } = this.scene;
    const n = track.count;
    const [w, h] = [150, 190];
    const minX = Math.min(...track.x);
    const minZ = Math.min(...track.z);
    const scale = Math.min((w - 12) / (Math.max(...track.x) - minX), (h - 12) / (Math.max(...track.z) - minZ));
    this.toMap = (x, z) => [6 + (x - minX) * scale, 6 + (z - minZ) * scale];
    const path = [];
    for (let i = 0; i < n; i += 4) path.push(this.toMap(track.x[i], track.z[i]).map((v) => v.toFixed(1)).join());
    $('map-line').setAttribute('points', `${path.join(' ')} ${path[0]}`);

    const { pit } = track;
    const lane = [];
    for (let i = 0; i * pit.step < pit.end; i += 4) lane.push(this.toMap(pit.x[i], pit.z[i]).map((v) => v.toFixed(1)).join());
    $('map-pit').setAttribute('points', lane.join(' '));

    let [lo, hi] = [Infinity, -Infinity];
    for (let i = 0; i < n; i += 1) {
      const y = track.heights[i * 9 + 4];
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
    }
    this.toProfile = (s, y) => [(s / track.length) * 300, 44 - ((y - lo) / (hi - lo)) * 38];
    const line = [];
    for (let i = 0; i <= n; i += 6) line.push(this.toProfile(Math.min(i, n) * track.step, track.heights[(i % n) * 9 + 4]).map((v) => v.toFixed(1)).join());
    $('profile-area').setAttribute('points', `0,50 ${line.join(' ')} 300,50`);
    $('range').textContent = `Desnível medido: ${number(hi - lo)} m`;
  }

  refresh() {
    const { track, inspector } = this.scene;
    const f = inspector.frame;
    $('place').textContent = inspector.inPit ? 'Boxes' : track.sectionAt(inspector.shown).name;
    $('distance').textContent = `${number(inspector.shown)} m`;
    $('altitude').textContent = `${number(track.baseAltitude + f.y, 1)} m`;
    $('slope').textContent = `${number(f.slope * 100, 1)}%`;
    const camber = (Math.abs(f.camber) * 180) / Math.PI;
    $('camber').textContent = `${number(camber, 1)}°${camber < 0.05 ? '' : f.camber > 0 ? ' à esquerda' : ' à direita'}`;
    $('width').textContent = `${number(f.width, 1)} m`;
    const [mx, my] = this.toMap(f.x, f.z);
    $('map-dot').setAttribute('cx', mx);
    $('map-dot').setAttribute('cy', my);
    const [px, py] = this.toProfile(inspector.shown, f.y);
    $('profile-dot').setAttribute('cx', px);
    $('profile-dot').setAttribute('cy', py);
  }
}
