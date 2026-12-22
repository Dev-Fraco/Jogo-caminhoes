/**
 * Depósito Three Forks: robô Perseverance (modelo da NASA), dez tubos, drone de coleta e cabo de içamento.
 * Tubos, drone e cabo são modelos próprios; o drone e o cabo são ficção. Eixos locais: X leste, Y para cima, Z sul.
 */
import * as THREE from 'three';
import { DEPOT } from '../data/places.js';
import { loadModel } from './models.js';

const std = (color, roughness = 0.6, metalness = 0.3) => new THREE.MeshStandardMaterial({ color, roughness, metalness });

function tubeModel() {
  const g = new THREE.Group(), body = new THREE.Mesh(new THREE.CylinderGeometry(0.0115, 0.0115, 0.165, 16), std(0xcfd2d2, 0.35, 0.9)), cap = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.022, 16), std(0xb98f45, 0.4, 0.9)), band = new THREE.Mesh(new THREE.CylinderGeometry(0.0118, 0.0118, 0.05, 16), std(0xf1efe8, 0.8, 0));
  cap.position.y = 0.09; band.position.y = -0.02; g.add(body, cap, band); return g;
}
function droneModel() {
  const g = new THREE.Group(), white = std(0xdadcda, 0.5, 0.25), dark = std(0x22262a, 0.7, 0.4), gold = std(0xc9a25a, 0.4, 0.7);
  const add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); g.add(o); return o; };
  add(new THREE.CapsuleGeometry(0.26, 0.5, 6, 20).rotateX(Math.PI / 2), white, 0, 0, 0); add(new THREE.SphereGeometry(0.13, 20, 14), dark, 0, -0.05, -0.5); add(new THREE.BoxGeometry(0.34, 0.08, 0.5), gold, 0, 0.26, 0.05);
  g.jets = [];
  for (const [x, z] of [[-0.62, -0.42], [0.62, -0.42], [-0.62, 0.42], [0.62, 0.42]]) {
    add(new THREE.BoxGeometry(0.5, 0.05, 0.09), dark, x * 0.55, 0.05, z * 0.8); add(new THREE.CylinderGeometry(0.1, 0.13, 0.3, 20), white, x, 0.02, z);
    const jet = add(new THREE.ConeGeometry(0.075, 0.9, 16, 1, true).rotateX(Math.PI).translate(0, -0.6, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 2.2, 4), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), x, 0, z); g.jets.push(jet);
  }
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.03, 0.34, 0.05), dark, s * 0.09, -0.36, 0).rotation.z = s * 0.18;
  return g;
}
/** Marca no chão, como as do visor: não existe na paisagem. */
function ringModel() {
  const m = new THREE.Mesh(new THREE.RingGeometry(1.7, 1.95, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffb84d, transparent: true, opacity: 0.8, depthWrite: false, depthTest: false, side: THREE.DoubleSide })); m.renderOrder = 5; return m;
}

export class DepotView {
  constructor(shadows = true) {
    this.root = new THREE.Group(); this.root.matrixAutoUpdate = false; this.root.visible = false;
    this.tubes = DEPOT.tubes.map(() => { const t = tubeModel(); t.rotation.set(Math.PI / 2, 0, 0.5); this.root.add(t); return t; });
    this.rings = DEPOT.tubes.map(() => { const r = ringModel(); this.root.add(r); return r; });
    this.mark = ringModel(); this.mark.scale.setScalar(2); this.root.add(this.mark);
    this.drone = droneModel(); this.cargo = tubeModel(); this.cargo.position.y = -0.5; this.cargo.rotation.z = Math.PI / 2; this.drone.add(this.cargo); this.root.add(this.drone);
    this.cable = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1, 8), std(0x2a2d30, 0.7, 0.5)); this.root.add(this.cable);
    this.hook = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 0.3, 24), std(0xc9a25a, 0.4, 0.7)); this.root.add(this.hook);
    this.rover = new THREE.Group(); this.rover.rotation.y = (-DEPOT.rover.heading * Math.PI) / 180 + Math.PI; this.root.add(this.rover);
    this.wantShadow = shadows; this.sunAt = null;
  }
  #load() {
    if (this.asked) return; this.asked = true;
    loadModel('perseverance').then((m) => { if (this.gone) return; this.rover.add(m); this.model = m; }, (e) => console.warn('Robô indisponível:', e.message));
  }

  /** Silhueta do robô projetada no chão pelo Sol, desenhada numa textura e refeita quando o Sol anda. */
  #shadow(renderer, sun, ground) {
    if (!this.wantShadow || !this.model || sun.y < 0.05) { if (this.shade) this.shade.visible = false; return; }
    if (this.shade) this.shade.visible = true;
    if (this.sunAt && this.sunAt.dot(sun) > 0.9995) return; this.sunAt = sun.clone();
    const SIZE = 16;
    if (!this.target) {
      this.target = new THREE.WebGLRenderTarget(512, 512, { samples: 4 });
      const g = new THREE.PlaneGeometry(SIZE, SIZE, 24, 24).rotateX(-Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, ground(p.getX(i), p.getZ(i)) + 0.05);
      this.shade = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, uniforms: { uMask: { value: this.target.texture } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform sampler2D uMask; varying vec2 vUv; void main() { float s = 0.0; for (int i = 0; i < 9; i++) s += texture2D(uMask, vUv + vec2(float(i % 3 - 1), float(i / 3 - 1)) * 0.004).r; gl_FragColor = vec4(0.04, 0.025, 0.015, s / 9.0 * 0.62); }' }));
      this.shade.renderOrder = 0.6; this.root.add(this.shade);
      this.flat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uSun: { value: new THREE.Vector3() }, uFrame: { value: new THREE.Matrix4() } },
        vertexShader: `uniform vec3 uSun; uniform mat4 uFrame; void main() { vec4 p = uFrame * modelMatrix * vec4(position, 1.0); p.xz -= uSun.xz * max(0.0, p.y) / uSun.y; gl_Position = vec4(p.x / ${(SIZE / 2).toFixed(1)}, -p.z / ${(SIZE / 2).toFixed(1)}, 0.0, 1.0); }`, fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }' });
    }
    this.flat.uniforms.uSun.value.copy(sun); const at = this.rover.position.clone(); this.rover.position.set(0, 0, 0); this.rover.updateMatrixWorld(true); this.flat.uniforms.uFrame.value.copy(this.root.matrixWorld).invert();
    const before = renderer.getRenderTarget(), scene = this.stage ??= new THREE.Scene(), parent = this.rover.parent, clear = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
    scene.add(this.rover); this.flat.uniforms.uFrame.value.identity(); scene.overrideMaterial = this.flat;
    renderer.setRenderTarget(this.target); renderer.setClearColor(0, 1); renderer.clear(); renderer.render(scene, this.eye ??= new THREE.Camera()); renderer.setRenderTarget(before); renderer.setClearColor(clear, alpha);
    parent.add(this.rover); this.rover.position.copy(at);
  }

  /**
   * @param {{mission, frame:{pos:number[], x:number[], y:number[], z:number[]}, ground:(x:number,z:number)=>number, ship:number[]|null, sun:number[], time:number, renderer, range:number}} s
   * `frame`: depósito em relação à câmera, nos eixos de quem contém a vista; `ship` e `sun`: nos eixos locais
   */
  update({ mission, frame, ground, ship, sun, time, renderer, range }) {
    this.root.visible = range < 9000; if (!this.root.visible) return; this.#load();
    const { pos: p, x, y, z } = frame; this.root.matrix.set(x[0], y[0], z[0], p[0], x[1], y[1], z[1], p[1], x[2], y[2], z[2], p[2], 0, 0, 0, 1); this.root.matrixWorldNeedsUpdate = true;
    const pose = mission.pose(), next = mission.stage === 'tubos' && ship ? mission.next([ship[0], ship[1], -ship[2]])?.index : -1, blink = 0.55 + 0.35 * Math.sin(time * 3), size = Math.max(1, Math.min(6, range / 220));
    DEPOT.tubes.forEach((t, i) => {
      const [e, n] = t.at, h = ground(e, -n), here = !mission.tubes.has(i), picked = pose?.kind === 'tubo' && pose.index === i;
      this.tubes[i].position.set(e, h + 0.03, -n); this.tubes[i].visible = here && !(picked && pose.holding);
      const r = this.rings[i]; r.visible = here && !picked; r.position.set(e, h + 0.25, -n); r.scale.setScalar((i === next ? 1.25 : 0.8) * size); r.material.opacity = i === next ? blink : 0.28;
    });
    const [e, n] = DEPOT.rover.at, floor = ground(e, -n), lifting = pose?.kind === 'robo';
    this.rover.visible = !mission.rover; this.mark.visible = mission.stage === 'robo' && !lifting; this.mark.position.set(e, floor + 0.3, -n); this.mark.material.opacity = blink; this.mark.scale.setScalar(2 * size);
    const bay = ship ? [ship[0], ship[1] - 1.8, ship[2]] : [e, floor + 60, -n];
    this.rover.position.set(e, floor, -n); this.cable.visible = this.hook.visible = lifting;
    if (lifting) {
      const top = floor + 2.3, k = pose.lift, x0 = e + (bay[0] - e) * k, z0 = -n + (bay[2] + n) * k, y0 = top + (bay[1] - 1.2 - top) * k, tip = k > 0 ? [x0, y0, z0] : [bay[0] + (e - bay[0]) * pose.reach, bay[1] + (top - bay[1]) * pose.reach, bay[2] + (-n - bay[2]) * pose.reach];
      if (k > 0) { this.rover.position.set(x0, y0 - 2.3, z0); this.rover.position.x += 0.25 * k * (1 - k) * Math.sin(time * 1.1); }
      this.hook.position.set(...tip); const a = new THREE.Vector3(...bay), b = new THREE.Vector3(...tip), d = Math.max(0.01, a.distanceTo(b));
      this.cable.position.copy(a).add(b).multiplyScalar(0.5); this.cable.scale.y = d; this.cable.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), a.clone().sub(b).divideScalar(d));
    }
    this.drone.visible = pose?.kind === 'tubo';
    if (this.drone.visible) {
      const [te, tn] = DEPOT.tubes[pose.index].at, end = [te, ground(te, -tn) + 0.62, -tn], k = pose.reach, side = Math.sin(k * Math.PI), at = bay.map((c, i) => c + (end[i] - c) * k); at[1] += side * 1.5;
      this.drone.position.set(...at); this.drone.rotation.y = Math.atan2(bay[0] - end[0], bay[2] - end[2]); this.drone.rotation.x = 0.22 * side * (pose.holding ? -1 : 1); this.cargo.visible = pose.holding;
      for (const j of this.drone.jets) j.scale.set(1, 0.8 + 0.25 * Math.random(), 1);
    }
    if (this.shade) this.shade.position.set(e, floor - ground(0, 0), -n);
    this.#shadow(renderer, new THREE.Vector3(...sun), ground); if (this.shade && (lifting && pose.lift > 0.02 || mission.rover)) this.shade.visible = false;
  }
  dispose() { this.gone = true; this.target?.dispose(); this.root.traverse((o) => { o.geometry?.dispose(); for (const m of [o.material].flat()) { m?.map?.dispose(); m?.dispose(); } }); }
}
