import { CanvasTexture, CircleGeometry, Color, DirectionalLight, Fog, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, Scene } from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createCarState } from './carState.js';

const FLOOR = 0x23272c;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Mancha escura e macia sob o carro: dá peso a ele mesmo com as sombras desligadas. */
function contactShadow() {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [128, 256];
  const g = canvas.getContext('2d');
  g.filter = 'blur(12px)';
  g.fillStyle = '#000';
  g.fillRect(34, 30, 60, 196);
  g.fillRect(24, 40, 80, 36);
  g.fillRect(24, 178, 80, 40);
  const mesh = new Mesh(new PlaneGeometry(2.9, 6.6), new MeshBasicMaterial({ map: new CanvasTexture(canvas), transparent: true, opacity: 0.85, depthWrite: false }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(0, 0.006, 0.1);
  return mesh;
}

/**
 * Salão do menu: o carro do jogador, parado, girado com o dedo ou com o mouse. É uma cena à parte, desenhada no lugar
 * da pista; o carro é o mesmo da corrida, emprestado enquanto o menu está aberto.
 */
export class Showroom {
  constructor({ graphics, canvas }) {
    Object.assign(this, { graphics, canvas });
    this.scene = new Scene();
    this.scene.background = new Color(0x14171a);
    this.scene.fog = new Fog(0x14171a, 9, 22);
    this.camera = new PerspectiveCamera(30, 1, 0.1, 60);
    const floor = new Mesh(new CircleGeometry(24, 48), new MeshStandardMaterial({ color: FLOOR, roughness: 0.62, metalness: 0.2 }));
    floor.rotation.x = -Math.PI / 2;
    const key = new DirectionalLight(0xffffff, 2.6);
    key.position.set(4, 7, 5);
    const rim = new DirectionalLight(0xffc7a8, 1.6);
    rim.position.set(-6, 3, -5);
    this.scene.add(floor, contactShadow(), key, rim);
    this.state = createCarState();
    this.angle = 0.75;
    this.tilt = 0.2;
    this.spin = 0;
    this.zoom = 1;
    /** Parte da tela livre para o carro, em frações: { left, right, top, bottom } ocupados pelo menu. */
    this.margins = { left: 0, right: 0, top: 0, bottom: 0 };
    this.touches = new Map();
  }

  /** @param {(target: EventTarget, type: string, handler: Function) => void} listen */
  attach(listen) {
    const { canvas, touches } = this;
    listen(canvas, 'pointerdown', (e) => {
      if (!this.open) return;
      canvas.setPointerCapture?.(e.pointerId);
      touches.set(e.pointerId, [e.clientX, e.clientY]);
      this.touched = true;
      this.spin = 0;
    });
    listen(canvas, 'pointermove', (e) => {
      const last = touches.get(e.pointerId);
      if (!last || !this.open) return;
      const [dx, dy] = [e.clientX - last[0], e.clientY - last[1]];
      if (touches.size === 2) {
        // Dois dedos: aproxima e afasta.
        const other = [...touches].find(([id]) => id !== e.pointerId)[1];
        const before = Math.hypot(last[0] - other[0], last[1] - other[1]);
        this.zoom = clamp(this.zoom * (Math.hypot(e.clientX - other[0], e.clientY - other[1]) / Math.max(20, before)), 0.8, 2.2);
      } else {
        const turn = (dx / Math.max(320, Math.min(innerWidth, 900))) * 4.2;
        this.angle -= turn;
        this.spin = this.spin * 0.5 - turn * 30;
        this.tilt = clamp(this.tilt + dy * 0.004, 0.02, 1.35);
      }
      touches.set(e.pointerId, [e.clientX, e.clientY]);
    });
    for (const type of ['pointerup', 'pointercancel']) listen(canvas, type, (e) => touches.delete(e.pointerId));
    listen(canvas, 'wheel', (e) => { if (this.open) this.zoom = clamp(this.zoom * Math.exp(-e.deltaY * 0.001), 0.8, 2.2); });
  }

  show(view) {
    this.open = true;
    this.touched = false;
    this.graphics.stage = this;
    if (!this.lit) {
      this.lit = true;
      const environment = this.graphics.reflectionsOf(new RoomEnvironment());
      // Sem reflexos nesta placa de vídeo, as luzes diretas compensam.
      if (environment) this.scene.environment = environment.texture;
      else for (const o of this.scene.children) if (o.isLight) o.intensity *= 2.4;
      this.scene.environmentIntensity = 0.75;
    }
    this.borrow(view);
  }

  borrow(view) {
    this.view = view;
    view.setHelmetVisible(true);
    this.scene.add(view.object);
  }

  hide() {
    this.open = false;
    this.touches.clear();
    this.graphics.stage = null;
    if (this.view) this.graphics.scene.add(this.view.object);
    this.view = null;
  }

  update(dt) {
    if (!this.open) return;
    const { camera, margins: m, state, view } = this;
    view.sync(state);
    // Até alguém tocar, gira devagar sozinho; depois continua com o embalo do dedo.
    if (!this.touched) this.angle += dt * 0.16;
    else if (!this.touches.size) {
      this.angle += this.spin * dt;
      this.spin *= Math.exp(-dt * 3);
    }
    const aspect = innerWidth / Math.max(1, innerHeight);
    const [w, h] = [1 - m.left - m.right, 1 - m.top - m.bottom];
    const half = Math.tan((camera.fov * Math.PI) / 360);
    // De longe o bastante para 6 m de largura e 2,4 m de altura caberem no espaço livre.
    const distance = Math.max(3 / (half * aspect * w), 1.35 / (half * h)) / this.zoom;
    const flat = Math.cos(this.tilt) * distance;
    camera.position.set(Math.sin(this.angle) * flat, 0.45 + Math.sin(this.tilt) * distance, Math.cos(this.angle) * flat + 0.1);
    camera.lookAt(0, 0.42, 0.1);
    camera.aspect = aspect;
    camera.setViewOffset(innerWidth, innerHeight, ((m.right - m.left) / 2) * innerWidth, ((m.bottom - m.top) / 2) * innerHeight, innerWidth, innerHeight);
    this.scene.fog.near = distance + 3;
    this.scene.fog.far = distance + 16;
  }

  dispose() {
    this.scene.traverse((o) => { if (o.parent === this.scene) { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); } });
    this.scene.environment?.dispose();
  }
}
