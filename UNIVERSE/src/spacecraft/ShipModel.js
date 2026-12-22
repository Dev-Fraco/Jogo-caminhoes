/**
 * Nave: cabine em primeira pessoa, cômodos caminháveis (Quarters.js) e casco para a vista externa.
 * Eixos: −Z à frente, +Y acima, +X à direita; metros.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Quarters } from './Quarters.js';
import { WorkView } from './WorkView.js';
import { ROOMS, WINDOWS } from './interior.js';
import { makeMaterials } from './materials.js';

/** Olhos do piloto, a partir do centro da nave. */
export const PILOT_EYE = Object.freeze([0, 0.95, -6.6]);
/** Altura do centro da nave sobre o trem de pouso. */
export const GEAR_HEIGHT = 3.0;

const EZ = -6.6;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

/** Superfície entre dois contornos de mesmo tamanho. */
function loft(a, b) {
  const pos = [], uv = [];
  let d = 0;
  for (let i = 0; i + 1 < a.length; i++) {
    const w = a[i].distanceTo(a[i + 1]), h = a[i].distanceTo(b[i]);
    for (const [p, u, v] of [[a[i], d, 0], [b[i], d, h], [b[i + 1], d + w, h], [a[i], d, 0], [b[i + 1], d + w, h], [a[i + 1], d + w, 0]]) {
      pos.push(p.x, p.y, p.z); uv.push(u, v);
    }
    d += w;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}
function beam(a, b, w, h, material) {
  const len = a.distanceTo(b);
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, len + w * 0.6, 2, Math.min(w, h) * 0.3), material);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.up.set(0, 1, 0.01);
  m.lookAt(b);
  return m;
}
/** Contorno em arco ao redor do piloto; ângulo 0 = proa. */
function ring(y, rx, rz, dz, angles) {
  return angles.map((a) => V(Math.sin(a) * rx, y, EZ + dz - Math.cos(a) * rz));
}

const p0 = (throttle, thrusting) => Math.min(1, thrusting * (0.3 + 0.7 * throttle));

export class ShipModel {
  constructor() {
    this.materials = makeMaterials();
    this.scene = new THREE.Scene();
    this.interior = new THREE.Group();
    this.exterior = new THREE.Group();
    this.scene.add(this.interior, this.exterior);
    this.#buildInterior();
    this.quarters = new Quarters(this.materials, this.displayTexture);
    this.work = new WorkView(this.materials);
    this.interior.add(this.quarters.group, this.quarters.seat, this.work.group);
    this.#buildExterior();
    this.#buildLights();
    this.setView('cockpit');
  }

  #buildInterior() {
    const M = this.materials, g = this.interior;
    const add = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m; };
    // Montantes: a janela central é larga e sem montante no eixo de visão.
    const A = [-118, -76, -31, 31, 76, 118].map((d) => (d * Math.PI) / 180);
    const floor = ring(-0.35, 1.25, 1.45, 0, A), sill = ring(0.44, 1.62, 2.05, 0, A);
    const brow = ring(1.72, 1.12, 1.25, 0.12, A), cap = ring(1.98, 0.62, 0.6, 0.25, A);
    g.add(new THREE.Mesh(loft(floor, sill), M.shell), new THREE.Mesh(loft(brow, cap), M.lining));
    g.add(new THREE.Mesh(loft(cap, cap.map(() => V(0, 2.02, EZ + 0.35))), M.lining));
    g.add(new THREE.Mesh(loft(sill, brow), M.glass));
    for (let i = 0; i < A.length; i++) {
      g.add(beam(sill[i], brow[i], 0.075, 0.12, M.frame));
      if (i + 1 < A.length) g.add(beam(sill[i], sill[i + 1], 0.10, 0.09, M.frame), beam(brow[i], brow[i + 1], 0.085, 0.10, M.frame));
    }
    // Costados e anteparo de ré.
    const back = -3.9;
    for (const s of [-1, 1]) {
      const e = s < 0 ? 0 : A.length - 1;
      const front = [floor[e], sill[e], brow[e], cap[e]];
      const rear = [V(s * 1.45, -0.35, back), V(s * 1.62, 0.5, back), V(s * 1.3, 1.7, back), V(s * 0.6, 2.0, back)];
      g.add(new THREE.Mesh(loft(front, rear), M.lining));
      add(new RoundedBoxGeometry(0.42, 0.5, 1.5, 3, 0.05), M.dark, s * 1.28, -0.05, -5.15);
      add(new RoundedBoxGeometry(0.03, 0.02, 1.2, 1, 0.008), this.#strip(0xfff1da, 2.2), s * 0.86, 1.93, -5.0);
    }
    add(new THREE.BoxGeometry(3.4, 0.06, 5.2), M.rubber, 0, -0.38, -6.4);
    add(new THREE.BoxGeometry(1.4, 0.05, 2.8), M.lining, 0, 2.03, -5.2);

    // Painel: mesa inclinada com um único mostrador contínuo.
    const dash = new THREE.Group();
    dash.position.set(0, 0.30, EZ - 1.32);
    const board = new THREE.Mesh(new RoundedBoxGeometry(2.3, 0.10, 0.62, 3, 0.04), M.dark);
    board.rotation.x = 0.62;
    const hood = new THREE.Mesh(new RoundedBoxGeometry(2.5, 0.05, 0.34, 3, 0.02), M.shell);
    hood.position.set(0, 0.20, -0.32);
    dash.add(board, hood);
    this.displayCanvas = document.createElement('canvas');
    this.displayCanvas.width = 1536; this.displayCanvas.height = 384;
    this.displayTexture = new THREE.CanvasTexture(this.displayCanvas);
    this.displayTexture.colorSpace = THREE.SRGBColorSpace;
    this.displayTexture.anisotropy = 8;
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.475), new THREE.MeshBasicMaterial({ map: this.displayTexture, color: new THREE.Color(1.7, 1.7, 1.7) }));
    screen.rotation.x = 0.62 - Math.PI / 2;
    screen.position.set(0, 0.052 * Math.cos(0.62), 0.052 * Math.sin(0.62));
    dash.add(screen);
    g.add(dash);

    // Apoios de braço: alavanca de potência (esquerda) e manche (direita) acompanham os comandos.
    for (const s of [-1, 1]) add(new RoundedBoxGeometry(0.16, 0.07, 0.62, 3, 0.03), M.dark, s * 0.44, 0.22, EZ - 0.42);
    this.throttleLever = new THREE.Group();
    this.throttleLever.position.set(-0.44, 0.25, EZ - 0.62);
    this.stick = new THREE.Group();
    this.stick.position.set(0.44, 0.25, EZ - 0.62);
    const stem = (h) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.02, h, 16), M.frame); m.position.y = h / 2; return m; };
    const grip = new THREE.Mesh(new RoundedBoxGeometry(0.11, 0.045, 0.05, 3, 0.02), M.rubber); grip.position.y = 0.11;
    const mark = new THREE.Mesh(new THREE.BoxGeometry(0.112, 0.006, 0.02), M.accent); mark.position.y = 0.133;
    this.throttleLever.add(stem(0.1), grip, mark);
    const handle = new THREE.Mesh(new THREE.CapsuleGeometry(0.024, 0.09, 8, 16), M.rubber); handle.position.y = 0.11;
    this.stick.add(stem(0.07), handle);
    g.add(this.throttleLever, this.stick);
  }

  #strip(color, power) { return new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) }); }

  #buildExterior() {
    const M = this.materials, g = this.exterior;
    // Perfil do casco: raio por posição ao longo de Z. 24 m de comprimento.
    const P = [[0.02, -11.6], [0.55, -11.2], [1.15, -10.2], [1.7, -8.6], [2.05, -6.4], [2.2, -3.5], [2.2, 4.5], [2.05, 7.2], [1.75, 9.2], [1.55, 10.2], [0.02, 10.25]];
    const curve = new THREE.SplineCurve(P.map(([r, z]) => new THREE.Vector2(r, z)));
    const hull = new THREE.Mesh(new THREE.LatheGeometry(curve.getPoints(90).map((p) => new THREE.Vector2(Math.max(0.001, p.x), p.y)), 72), M.hull);
    hull.rotation.x = Math.PI / 2; hull.scale.set(1.12, 1, 0.92);
    g.add(hull);
    const belly = new THREE.Mesh(new THREE.LatheGeometry(curve.getPoints(90).filter((p) => p.x > 1.2 && p.y < 9.4).map((p) => new THREE.Vector2(p.x * 1.02, p.y)), 48, -1.05, 2.1), M.tiles);
    belly.rotation.x = Math.PI / 2; belly.scale.copy(hull.scale);
    g.add(belly);
    // Faixa de janelas da cabine.
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x0a1118, roughness: 0.08, metalness: 0.6 });
    for (const a of [-0.95, -0.32, 0.32, 0.95]) {
      const w = new THREE.Mesh(new RoundedBoxGeometry(0.95, 0.62, 0.08, 3, 0.06), glassMat);
      w.position.set(Math.sin(a) * 1.35, 1.05, -8.35 - Math.cos(a) * 0.75);
      w.lookAt(Math.sin(a) * 6, 4.2, -8.35 - Math.cos(a) * 7);
      g.add(w);
    }
    // Janelas dos cômodos.
    for (const [s, z0, z1] of WINDOWS) {
      const w = new THREE.Mesh(new RoundedBoxGeometry(z1 - z0, 0.86, 0.1, 3, 0.05), glassMat);
      w.position.set(s * 2.24, 0.86, (z0 + z1) / 2); w.rotation.set(-0.42, (s * Math.PI) / 2, 0, 'YXZ');
      g.add(w);
    }
    // Asas curtas e naceles.
    const shape = new THREE.Shape([[0, -1.5], [4.6, 2.6], [4.6, 4.4], [0, 5.2]].map(([x, y]) => new THREE.Vector2(x, y)));
    this.nozzles = [];
    this.glow = new THREE.MeshBasicMaterial({ color: 0x000000 });
    for (const s of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.07, bevelSegments: 4 }), M.hull);
      wing.rotation.x = Math.PI / 2; wing.position.set(s * 1.9, -0.35, 1.5); if (s < 0) wing.scale.x = -1;
      g.add(wing);
      const pod = new THREE.Mesh(new THREE.CapsuleGeometry(0.72, 5.2, 12, 40), M.hull);
      pod.rotation.x = Math.PI / 2; pod.position.set(s * 6.5, -0.42, 4.6);
      const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.88, 1.1, 40, 1, true), new THREE.MeshStandardMaterial({ color: 0x2a2b2e, roughness: 0.5, metalness: 0.9, side: THREE.DoubleSide }));
      bell.rotation.x = -Math.PI / 2; bell.position.set(s * 6.5, -0.42, 8.2);
      const core = new THREE.Mesh(new THREE.CircleGeometry(0.6, 40), this.glow);
      core.position.set(s * 6.5, -0.42, 7.9);
      g.add(pod, bell, core);
      for (const z of [-5, 5]) {
        const leg = beam(V(s * 1.3, -1.5, z), V(s * 2.0, -2.85, z), 0.16, 0.16, M.frame);
        const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.42, 0.14, 24), M.dark); foot.position.set(s * 2.0, -2.93, z);
        leg.userData.gear = foot.userData.gear = true;
        g.add(leg, foot);
      }
    }
    const plumeMat = new THREE.ShaderMaterial({
      uniforms: { uPower: { value: 0 }, uTime: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vUv; varying float vF; void main(){ vUv=uv; vec4 p=modelViewMatrix*vec4(position,1.0); vF=abs(dot(normalize(normalMatrix*normal),normalize(-p.xyz))); gl_Position=projectionMatrix*p; }',
      fragmentShader: 'varying vec2 vUv; varying float vF; uniform float uPower,uTime; void main(){ float a=pow(vUv.y,2.2)*pow(vF,1.6)*uPower; a*=0.9+0.1*sin(uTime*60.0+vUv.y*30.0); gl_FragColor=vec4(vec3(0.45,0.68,1.0)*a*5.0,1.0); }',
    });
    this.plume = plumeMat.uniforms;
    // Jatos de sustentação sob o casco.
    const liftMat = plumeMat.clone(); this.liftPlume = liftMat.uniforms;
    this.liftGlow = new THREE.MeshBasicMaterial({ color: 0x000000 });
    for (const x of [-1, 1]) for (const z of [-6.2, 3.4]) {
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.58, 0.45, 28, 1, true), M.dark); rim.position.set(x * 0.95, -1.95, z);
      const core = new THREE.Mesh(new THREE.CircleGeometry(0.46, 28), this.liftGlow); core.rotation.x = Math.PI / 2; core.position.set(x * 0.95, -1.98, z);
      const jet = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.2, 5, 24, 1, true), liftMat); jet.position.set(x * 0.95, -4.6, z);
      g.add(rim, core, jet);
    }
    for (const s of [-1, 1]) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.12, 9, 32, 1, true), plumeMat);
      c.rotation.x = -Math.PI / 2; c.position.set(s * 6.5, -0.42, 12.4);
      g.add(c);
    }
  }

  #buildLights() {
    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.012;
    this.sky = new THREE.HemisphereLight(0x8fb0d8, 0x40382c, 0);   // céu e solo/planeta
    this.cabin = new THREE.PointLight(0xffe2bd, 2.4, 7, 2);
    this.cabin.position.set(0, 1.8, -5.2);
    this.panel = new THREE.PointLight(0x9cc4dc, 0.35, 2.4, 2);
    this.panel.position.set(0, 0.62, EZ - 1.0);
    this.fill = new THREE.AmbientLight(0xa9b4c4, 0.10);
    // Duas luminárias seguem os dois cômodos mais próximos; mais luzes pesariam em todos os materiais.
    this.lamps = [0, 1].map(() => new THREE.PointLight(0xffe2bd, 0, 7, 2));
    this.scene.add(this.sun, this.sun.target, this.sky, this.cabin, ...this.lamps, this.panel, this.fill);
    this.scene.traverse((o) => {
      if (!o.isMesh) return;
      const m = o.material;
      o.castShadow = !m.transparent && !m.isMeshBasicMaterial;
      o.receiveShadow = !m.transparent;
    });
  }

  /** Reflexos: ambiente neutro pré-filtrado, com intensidade guiada pela luz externa. */
  setEnvironment(renderer) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
  }

  /** view: 'cockpit' (sentado), 'andando' ou 'externa'. */
  setView(view) {
    if (view === this.view) return;
    this.view = view;
    const inside = view !== 'externa', walking = view === 'andando';
    this.quarters.seat.visible = walking;
    this.interior.visible = inside; this.exterior.visible = !inside;
    this.cabin.visible = view === 'cockpit'; this.panel.visible = inside;
    for (const l of this.lamps) l.visible = walking;
    const s = this.sun.shadow.camera, r = walking ? 5.4 : inside ? 2.6 : 13;
    s.left = s.bottom = -r; s.right = s.top = r; s.near = 0.1; s.far = inside ? 12 : 60;
    s.updateProjectionMatrix();
  }

  /**
   * @param {object} s direções nos eixos da nave
   */
  update({ sunDirection, sunColor, upDirection, skyLight, throttle, input, landed, thrusting, lift, time, walker, work, mission }) {
    const inside = this.view !== 'externa', walking = this.view === 'andando';
    const focus = walking ? [0, 0.6, walker.z] : inside ? [0, 0.6, EZ] : [0, 0, 0], d = inside ? 6 : 30;
    this.sun.target.position.set(...focus);
    this.sun.position.set(...focus.map((f, i) => f + sunDirection[i] * d));
    const peak = Math.max(...sunColor, 1e-6);
    this.sun.color.setRGB(...sunColor.map((c) => c / peak));
    this.sun.intensity = 6 * peak;
    this.sky.position.set(...upDirection);
    // Por fora, o casco recebe a luz devolvida pelo solo ou pelo planeta logo abaixo.
    this.sky.intensity = skyLight * (walking ? 0.35 : inside ? 1 : 2.4);
    this.sky.groundColor.setHex(inside ? 0x40382c : 0x8a8272);
    this.scene.environmentIntensity = (inside ? 0.16 : 0.03) + (walking ? 0.08 : 0.22) * Math.min(1, skyLight) + 0.05 * peak;
    if (walking) {
      const near = ROOMS.map((r) => ({ r, d: Math.abs(r.lamp[2] - walker.z) })).sort((a, b) => a.d - b.d);
      this.lamps.forEach((l, i) => { const { r, d: far } = near[i]; l.position.set(...r.lamp); l.intensity = 5 * Math.max(0, Math.min(1, (near[2].d - far) / 1.5)); });
    }
    this.quarters.update({ doors: walker.doors, power: p0(throttle, thrusting), time });
    this.work.update(work, mission, walking, time, this.quarters.glow.color);
    this.throttleLever.rotation.x = 0.5 - throttle * 1.0;
    this.stick.rotation.set(input.pitch * 0.25, -input.yaw * 0.18, -input.roll * 0.3);
    const p = thrusting * (0.25 + 0.75 * throttle);
    this.glow.color.setRGB(p * 3, p * 5, p * 8);
    this.plume.uPower.value = p; this.plume.uTime.value = time % 100;
    this.liftGlow.color.setRGB(lift * 3, lift * 5, lift * 8);
    this.liftPlume.uPower.value = lift; this.liftPlume.uTime.value = time % 100;
    for (const o of this.exterior.children) if (o.userData.gear) o.visible = landed;
  }
}
