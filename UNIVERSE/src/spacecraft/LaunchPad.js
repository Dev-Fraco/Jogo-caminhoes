/**
 * Plataforma provisória no local real de lançamento (coordenadas de data/launchSites.js).
 * A arquitetura é ilustrativa: não reproduz as instalações existentes.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { length, sub } from '../core/vec3.js';
import { ExhaustSmoke } from './ExhaustSmoke.js';

function concrete() {
  const c = document.createElement('canvas'); c.width = c.height = 1024;
  const g = c.getContext('2d');
  g.fillStyle = '#8b8982'; g.fillRect(0, 0, 1024, 1024);
  let s = 11; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 26000; i++) { const v = 95 + rnd() * 80; g.fillStyle = `rgba(${v},${v},${v * 0.96},.20)`; g.fillRect(rnd() * 1024, rnd() * 1024, 1 + rnd() * 5, 1 + rnd() * 5); }
  for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(40,38,35,${rnd() * 0.10})`; g.beginPath(); g.ellipse(rnd() * 1024, rnd() * 1024, 20 + rnd() * 90, 10 + rnd() * 50, rnd() * 3, 0, 7); g.fill(); }
  g.strokeStyle = 'rgba(40,40,38,.55)'; g.lineWidth = 2;
  for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(i * 128, 0); g.lineTo(i * 128, 1024); g.moveTo(0, i * 128); g.lineTo(1024, i * 128); g.stroke(); }
  g.strokeStyle = 'rgba(232,228,214,.85)'; g.lineWidth = 9;
  g.beginPath(); g.arc(512, 512, 300, 0, 7); g.stroke();
  g.strokeStyle = 'rgba(205,160,70,.85)'; g.lineWidth = 7;
  for (const a of [0, 1, 2, 3]) { g.save(); g.translate(512, 512); g.rotate((a * Math.PI) / 2); g.beginPath(); g.moveTo(0, -340); g.lineTo(0, -480); g.stroke(); g.restore(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/** Altura do piso da plataforma sobre o terreno (m). */
export const PAD_TOP = 1.2;

export class LaunchPad {
  constructor(site, shape, profile) {
    this.site = site;
    this.fixed = shape.surfaceVector(site.lat, site.lon, (site.elevation ?? 0) + PAD_TOP);
    this.scene = new THREE.Scene();
    this.root = new THREE.Group(); this.root.matrixAutoUpdate = false;
    this.scene.add(this.root);
    const std = (color, roughness, metalness, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
    const steel = std(0x6d7276, 0.6, 0.7), white = std(0xc9c8c2, 0.8, 0.05), grey = std(0x7c7b76, 0.95, 0), dark = std(0x2b2e31, 0.8, 0.3);
    const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); this.root.add(m); return m; };
    // Topo em y=0, no nível do trem de pouso.
    add(new THREE.CylinderGeometry(42, 47, 1.2, 96), grey, 0, -0.62, 0);
    const top = add(new THREE.CircleGeometry(42, 96), std(0xffffff, 0.95, 0, { map: concrete() }), 0, 0, 0); top.rotation.x = -Math.PI / 2;
    // Pista de acesso e edifícios baixos, fora do corredor de decolagem (−Z).
    const road = add(new THREE.PlaneGeometry(12, 400), std(0x4a4a48, 0.95, 0), 0, -0.55, 240); road.rotation.x = -Math.PI / 2;
    for (const [x, z, w, h, d, m] of [[-95, 60, 44, 16, 26, white], [-150, 30, 26, 9, 60, white], [110, 95, 60, 24, 34, white], [110, 60, 20, 7, 16, grey], [165, 40, 14, 11, 14, dark]]) {
      add(new RoundedBoxGeometry(w, h, d, 2, 0.4), m, x, h / 2 - 1.2, z);
      add(new RoundedBoxGeometry(w * 0.35, 1.6, d * 0.4, 2, 0.2), steel, x, h - 0.6, z);
    }
    // Torres de para-raios treliçadas.
    const bar = new THREE.CylinderGeometry(0.11, 0.11, 1, 6), bars = [];
    const seg = (a, b) => bars.push([a, b]);
    for (const [tx, tz] of [[-52, -30], [52, -30], [0, 66]]) {
      const H = 74, n = 15;
      for (let k = 0; k < n; k++) {
        const y0 = (H * k) / n, y1 = (H * (k + 1)) / n, w0 = 2.6 * (1 - k / n) + 0.35, w1 = 2.6 * (1 - (k + 1) / n) + 0.35;
        const q = (w, y, c) => new THREE.Vector3(tx + w * [1, -1, -1, 1][c], y, tz + w * [1, 1, -1, -1][c]);
        for (let c = 0; c < 4; c++) { seg(q(w0, y0, c), q(w1, y1, c)); seg(q(w0, y0, c), q(w1, y1, (c + 1) % 4)); seg(q(w1, y1, c), q(w1, y1, (c + 1) % 4)); }
      }
    }
    const lattice = new THREE.InstancedMesh(bar, steel, bars.length), o = new THREE.Object3D(), Y = new THREE.Vector3(0, 1, 0);
    bars.forEach(([a, b], i) => {
      o.position.copy(a).add(b).multiplyScalar(0.5); const d = b.clone().sub(a);
      o.scale.set(1, d.length(), 1); o.quaternion.setFromUnitVectors(Y, d.normalize()); o.updateMatrix(); lattice.setMatrixAt(i, o.matrix);
    });
    lattice.frustumCulled = false;
    this.root.add(lattice);
    this.#serviceTower(std, steel, white);
    this.lamp = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const lamps = new THREE.InstancedMesh(new THREE.SphereGeometry(0.22, 12, 8), this.lamp, 24);
    for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; o.position.set(Math.cos(a) * 41, 0.12, Math.sin(a) * 41); o.quaternion.identity(); o.scale.setScalar(1); o.updateMatrix(); lamps.setMatrixAt(i, o.matrix); }
    lamps.frustumCulled = false;
    this.root.add(lamps);
    this.sun = new THREE.DirectionalLight(0xffffff, 3); this.sun.position.set(0, 1, 0);
    this.sky = new THREE.HemisphereLight(0x9dbbe0, 0x6a6252, 1);
    this.scene.add(this.sun, this.sun.target, this.sky);
    this.smoke = new ExhaustSmoke(80);
    // Silhueta da nave: não aparece, só projeta sombra na plataforma.
    this.shipShadow = new THREE.Group(); this.shipShadow.matrixAutoUpdate = false;
    const ghost = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    const hull = new THREE.Mesh(new THREE.CapsuleGeometry(2.1, 18, 6, 20), ghost); hull.rotation.x = Math.PI / 2;
    const wing = new THREE.Mesh(new THREE.BoxGeometry(13, 0.3, 4.2), ghost); wing.position.set(0, -0.35, 4.2);
    this.shipShadow.add(hull, wing);
    for (const s of [-1, 1]) { const pod = new THREE.Mesh(new THREE.CapsuleGeometry(0.75, 5.2, 4, 14), ghost); pod.rotation.x = Math.PI / 2; pod.position.set(s * 6.5, -0.42, 4.6); this.shipShadow.add(pod); }
    this.scene.add(this.shipShadow);
    this.scene.traverse((m) => { if (m.isMesh) { m.castShadow = !m.material.isMeshBasicMaterial || m.material === ghost; m.receiveShadow = m.castShadow && m.material !== ghost; } });
    this.sun.castShadow = true; this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.08;
    const c = this.sun.shadow.camera; c.left = c.bottom = -95; c.right = c.top = 95; c.near = 1; c.far = 700;
    this.setProfile(profile);
  }

  setProfile(profile) {
    this.shadows = profile.shadows;
    this.sun.castShadow = profile.shadows;
    const size = profile.id === 'ultra' ? 4096 : 2048;
    if (this.sun.shadow.mapSize.x !== size) { this.sun.shadow.mapSize.set(size, size); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; }
    const count = { economico: 80, vr: 80, alto: 180, ultra: 320 }[profile.id];
    if (this.smoke.count !== count) { this.smoke.mesh.geometry.dispose(); this.smoke = new ExhaustSmoke(count); }
  }

  /** Torre de serviço com dois braços que recolhem antes da ignição. Arquitetura ilustrativa. */
  #serviceTower(std, steel, white) {
    const tower = new THREE.Group(); tower.position.set(-17, 0, 1.5);
    const box = (w, h, d, m, x, y, z, parent = tower) => { const b = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * 0.12), m); b.position.set(x, y, z); parent.add(b); return b; };
    const paint = std(0xb9b4a6, 0.7, 0.15), hose = std(0x24272a, 0.85, 0.1), orange = std(0xb2622c, 0.65, 0.2);
    for (const x of [-1.6, 1.6]) for (const z of [-1.6, 1.6]) box(0.28, 13, 0.28, steel, x, 6.5, z);
    for (let y = 2.4; y < 13; y += 2.6) {
      box(3.7, 0.14, 3.7, paint, 0, y, 0);
      for (const s of [-1, 1]) { box(3.7, 0.07, 0.07, steel, 0, y + 1.0, s * 1.75); box(0.07, 0.07, 3.7, steel, s * 1.75, y + 1.0, 0);
        const d = box(0.12, 4.1, 0.12, steel, 0, y - 1.3, s * 1.6); d.rotation.z = s * 0.9; }
    }
    box(2.2, 1.8, 2.2, white, 0, 13.8, 0);
    this.arms = [[4.2, -5.2], [2.1, 4.4]].map(([y, z], i) => {
      const arm = new THREE.Group(); arm.position.set(1.6, y, 0); tower.add(arm);
      const reach = i ? 6.4 : 13.0;
      box(reach, 0.34, 0.5, orange, reach / 2, 0, 0, arm); box(reach, 0.08, 0.08, steel, reach / 2, 0.75, 0.22, arm); box(reach, 0.08, 0.08, steel, reach / 2, 0.75, -0.22, arm);
      for (let x = 0.6; x < reach; x += 1.6) box(0.06, 0.7, 0.06, steel, x, 0.42, 0.22, arm);
      const line = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0.2, -0.3, 0], [reach * 0.35, -0.9, 0], [reach * 0.75, -0.8, 0], [reach, -0.3, 0]].map((p) => new THREE.Vector3(...p))), 24, 0.09, 8), hose);
      arm.add(line);
      arm.userData = { home: -Math.atan2(z, 13), away: (i ? -1 : 1) * 1.5 };
      return arm;
    });
    this.root.add(tower);
    this.retract(0);
  }
  /** 0 = ligados à nave; 1 = recolhidos. */
  retract(k) { for (const a of this.arms) a.rotation.y = a.userData.home + (a.userData.away - a.userData.home) * k; }

  /** Eixos da plataforma no ICRF. */
  basis(system, t) {
    const pos = system.fixedToInertial(this.site.bodyId, this.fixed, t);
    const { up, east, north } = system.localTriad(this.site.bodyId, pos, t);
    const h = (this.site.heading * Math.PI) / 180;
    const f = north.map((n, i) => n * Math.cos(h) + east[i] * Math.sin(h));
    const r = [f[1] * up[2] - f[2] * up[1], f[2] * up[0] - f[0] * up[2], f[0] * up[1] - f[1] * up[0]];
    return { pos, up, f, r };
  }

  /** @returns {boolean} visível? */
  update({ system, camOffset, t, sunDirection, sunColor, skyLight, ship, dt, lift }) {
    const { pos, up, f, r } = this.basis(system, t);
    const rel = sub(pos, camOffset), d = length(rel);
    if (d > 60_000) return false;
    this.root.matrix.set(r[0], up[0], -f[0], rel[0], r[1], up[1], -f[1], rel[1], r[2], up[2], -f[2], rel[2], 0, 0, 0, 1);
    this.root.matrixWorldNeedsUpdate = true;
    const peak = Math.max(...sunColor, 1e-6);
    this.sun.target.position.set(...rel); this.sun.position.set(...rel.map((c, i) => c + sunDirection[i] * 350)); this.sun.color.setRGB(...sunColor.map((c) => c / peak)); this.sun.intensity = 6 * peak;
    this.sky.position.set(...up); this.sky.intensity = skyLight * 1.4;
    this.lamp.color.setScalar(peak > 0.05 ? 0.9 : 3);
    this.distance = d;
    // Nave no referencial da plataforma: sombra e fumaça.
    const from = sub(ship.offset, pos), dotp = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], height = dotp(from, up);
    this.shipShadow.visible = height < 300 && d < 3000;
    this.sun.castShadow = this.shadows && d < 3000;
    const q = new THREE.Quaternion(...ship.orientation);
    this.shipShadow.matrix.compose(new THREE.Vector3(...sub(ship.offset, camOffset)), q, new THREE.Vector3(1, 1, 1));
    this.shipShadow.matrixWorldNeedsUpdate = true;
    this.smoke.update(Math.min(dt, 0.05), height < 200 ? lift : 0, Math.max(0, height - 3), [dotp(from, r), -dotp(from, f)], { sunDirection, sun: sunColor, sky: skyLight });
    this.smoke.mesh.matrix.copy(this.root.matrix); this.smoke.mesh.matrixWorldNeedsUpdate = true;
    return true;
  }
}
