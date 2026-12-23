import { Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/** Opções de câmera desta etapa. As câmeras do carro (cockpit, capacete, T-cam...) entram na Etapa 4 por `register`. */
export const CAMERA_LABELS = Object.freeze({
  orbit: 'Livre',
  chase: 'Perseguição',
  trackside: 'Tripé',
  ground: 'Rente ao asfalto',
});

/** Aproximação exponencial independente do FPS; `rate` em 1/s. */
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);

/**
 * Gerencia a câmera ativa. Cada modo é { fov, enter?(camera), update(camera, dt), exit?() }.
 */
export class CameraRig {
  name = 'camera';
  #modes = new Map();

  constructor({ graphics, settings, bus, canvas }) {
    this.graphics = graphics;
    this.settings = settings;
    this.bus = bus;
    this.canvas = canvas;
    this.current = null;
    /** @type {() => Vector3} alvo seguido pelos modos que acompanham um objeto */
    this.getTarget = () => new Vector3();
  }

  register(id, mode) {
    this.#modes.set(id, mode);
  }

  init() {
    const { camera } = this.graphics;
    this.controls = new OrbitControls(camera, this.canvas);
    Object.assign(this.controls, {
      enableDamping: true,
      maxPolarAngle: Math.PI / 2 - 0.02,
      minDistance: 1.2,
      maxDistance: 140,
      enabled: false,
    });

    const look = new Vector3();
    this.register('orbit', {
      fov: 50,
      enter: () => {
        this.controls.enabled = true;
        // Em pé (retrato) o campo horizontal encolhe: afasta para a cena continuar cabendo.
        const back = Math.min(1.9, Math.max(1, 1.25 / camera.aspect));
        this.controls.target.set(-4.5, 0.8, -34);
        camera.position.set(-4.5 + 9 * back, 0.8 + 2.4 * back, -34 + 21 * back);
      },
      update: () => {
        this.controls.update();
        camera.position.y = Math.max(0.15, camera.position.y);
        look.copy(this.controls.target);
        this.graphics.focus.copy(look);
      },
      exit: () => { this.controls.enabled = false; },
    });
    this.register('chase', {
      fov: 60,
      enter: () => {
        look.copy(this.getTarget());
        camera.position.copy(look).add(new Vector3(0, 2.1, 7.5));
      },
      update: (dt) => {
        const t = this.getTarget();
        look.lerp(t, damp(18, dt));
        camera.position.x += (t.x - camera.position.x) * damp(4, dt);
        camera.position.y += (t.y + 1.9 - camera.position.y) * damp(4, dt);
        camera.position.z = look.z + 7.5;
        camera.lookAt(look.x, look.y + 0.5, look.z - 4);
        this.graphics.focus.copy(look);
      },
    });
    this.register('trackside', {
      fov: 34,
      enter: () => {
        look.copy(this.getTarget());
        camera.position.set(15, 1.75, -20);
      },
      update: (dt) => {
        look.lerp(this.getTarget(), damp(9, dt));
        camera.lookAt(look);
        this.graphics.focus.copy(look);
      },
    });
    this.register('ground', {
      fov: 62,
      enter: () => {
        look.copy(this.getTarget());
        camera.position.set(2.7, 0.28, -29);
      },
      update: (dt) => {
        look.lerp(this.getTarget(), damp(14, dt));
        camera.lookAt(look.x, look.y + 0.15, look.z);
        this.graphics.focus.copy(look);
      },
    });

    this.off = this.bus.on('settings:changed', ({ key, value }) => key === 'camera' && this.activate(value));
    this.activate(this.settings.get('camera'));
  }

  activate(id) {
    const mode = this.#modes.get(id);
    if (!mode) throw new Error(`Câmera desconhecida: ${id}`);
    this.current?.exit?.();
    this.current = mode;
    const { camera } = this.graphics;
    camera.fov = mode.fov;
    camera.updateProjectionMatrix();
    mode.enter?.();
  }

  update(dt) {
    this.current.update(dt);
  }

  dispose() {
    this.off?.();
    this.controls?.dispose();
  }
}
