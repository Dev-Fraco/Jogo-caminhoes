/** Estação Espacial Internacional (modelo da NASA), desenhada na mesma escala e com paralaxe entre os olhos no modo VR. */
import * as THREE from 'three';
import { STATION } from '../data/places.js';
import { loadModel } from './models.js';

export class StationView {
  constructor() {
    this.scene = new THREE.Scene(); this.root = new THREE.Group(); this.root.matrixAutoUpdate = false; this.scene.add(this.root);
    this.sun = new THREE.DirectionalLight(0xffffff, 1); this.glow = new THREE.HemisphereLight(0x0a0c10, 0xbcd2ff, 1); this.scene.add(this.sun, this.sun.target, this.glow);
    // Anel de luz da porta e corredor de aproximação: guia do visor, não existe na estação real.
    this.guide = new THREE.Group(); this.guide.position.set(...STATION.port); this.root.add(this.guide);
    for (let i = 0; i < 6; i++) { const r = new THREE.Mesh(new THREE.TorusGeometry(1.5 + i * 0.35, 0.03 + i * 0.008, 8, 48), new THREE.MeshBasicMaterial({ color: 0xffb84d, transparent: true, opacity: 0.75 - i * 0.09, depthWrite: false })); r.position.z = 1.2 + i * 12; this.guide.add(r); }
  }
  setEnvironment(texture) { this.scene.environment = texture; this.scene.environmentIntensity = 0.12; }
  /** @param {{rel:number[], frame, sunDirection:number[], light, guide:boolean}} s `rel`: câmera → centro da estação (m, ICRF) */
  update({ rel, frame: { x, y, z }, sunDirection, light, guide }) {
    if (!this.asked) { this.asked = true; loadModel('station').then((m) => { this.root.add(m); this.ready = true; }, (e) => console.warn('Estação indisponível:', e.message)); }
    this.root.matrix.set(x[0], y[0], z[0], rel[0], x[1], y[1], z[1], rel[1], x[2], y[2], z[2], rel[2], 0, 0, 0, 1); this.root.matrixWorldNeedsUpdate = true;
    const peak = Math.max(...light.sun, 1e-6); this.sun.color.setRGB(...light.sun.map((c) => c / peak)); this.sun.intensity = 7 * peak; this.sun.position.set(...sunDirection.map((c) => c * 100));
    this.glow.position.set(...y); this.glow.intensity = 0.25 + 1.6 * light.sky; this.guide.visible = guide;
    this.distance = Math.hypot(...rel); return this.ready;
  }
  depthRange() { return [Math.max(0.3, (this.distance - 80) * 0.8), this.distance + 160]; }
}
