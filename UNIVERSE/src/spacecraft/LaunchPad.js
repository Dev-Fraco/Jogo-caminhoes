/**
 * Plataforma provisória no local real de lançamento (coordenadas de data/launchSites.js).
 * A arquitetura é ilustrativa: não reproduz as instalações existentes.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { CelestialSystem } from '../celestial/CelestialSystem.js';
import { length, sub } from '../core/vec3.js';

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

export class LaunchPad {
  constructor(site, radius) {
    this.site = site;
    this.fixed = CelestialSystem.surfaceVector(site.lat, site.lon, radius);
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
    this.lamp = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const lamps = new THREE.InstancedMesh(new THREE.SphereGeometry(0.22, 12, 8), this.lamp, 24);
    for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; o.position.set(Math.cos(a) * 41, 0.12, Math.sin(a) * 41); o.quaternion.identity(); o.scale.setScalar(1); o.updateMatrix(); lamps.setMatrixAt(i, o.matrix); }
    lamps.frustumCulled = false;
    this.root.add(lamps);
    this.sun = new THREE.DirectionalLight(0xffffff, 3); this.sun.position.set(0, 1, 0);
    this.sky = new THREE.HemisphereLight(0x9dbbe0, 0x6a6252, 1);
    this.scene.add(this.sun, this.sun.target, this.sky);
  }

  /** @returns {boolean} visível? */
  update({ system, camOffset, t, sunDirection, sunColor, skyLight }) {
    const pos = system.fixedToInertial(this.site.bodyId, this.fixed, t);
    const rel = sub(pos, camOffset), d = length(rel);
    if (d > 60_000) return false;
    const { up, east, north } = system.localTriad(this.site.bodyId, pos, t);
    const h = (this.site.heading * Math.PI) / 180;
    const f = north.map((n, i) => n * Math.cos(h) + east[i] * Math.sin(h));
    const r = [f[1] * up[2] - f[2] * up[1], f[2] * up[0] - f[0] * up[2], f[0] * up[1] - f[1] * up[0]];
    this.root.matrix.set(r[0], up[0], -f[0], rel[0], r[1], up[1], -f[1], rel[1], r[2], up[2], -f[2], rel[2], 0, 0, 0, 1);
    this.root.matrixWorldNeedsUpdate = true;
    const peak = Math.max(...sunColor, 1e-6);
    this.sun.position.set(...sunDirection); this.sun.color.setRGB(...sunColor.map((c) => c / peak)); this.sun.intensity = 6 * peak;
    this.sky.position.set(...up); this.sky.intensity = skyLight * 1.4;
    this.lamp.color.setScalar(peak > 0.05 ? 0.9 : 3);
    this.distance = d;
    return true;
  }
}
