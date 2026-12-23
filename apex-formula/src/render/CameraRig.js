import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/**
 * Gerencia a câmera ativa. Cada modo é { fov, enter?(), update(dt), exit?() }.
 */
export class CameraRig {
  name = 'camera';
  #modes = new Map();

  /**
   * @param {{ settingKey: string, registerModes: (rig: CameraRig) => void }} options
   *   settingKey: ajuste que guarda a câmera escolhida; registerModes: o cenário registra aqui as suas câmeras
   */
  constructor({ graphics, settings, bus, canvas, settingKey, registerModes }) {
    this.settingKey = settingKey;
    this.registerModes = registerModes;
    this.graphics = graphics;
    this.settings = settings;
    this.bus = bus;
    this.canvas = canvas;
    this.current = null;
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

    this.registerModes(this);

    const offs = [
      this.bus.on('settings:changed', ({ key, value }) => key === this.settingKey && this.activate(value)),
      this.bus.on('camera:refresh', () => this.activate(this.settings.get(this.settingKey))),
    ];
    this.off = () => offs.forEach((off) => off());
    this.activate(this.settings.get(this.settingKey));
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
