/** Nomes dos astros, marca do destino e mira do nariz, no espaço: cada um na direção do que indica, à distância do infinito. */
import * as THREE from 'three';
import { formatDistance } from '../ui/format.js';

const FAR = 100, HEIGHT = 0.034 * FAR;             // ~2° de altura
export class VrLabels {
  constructor(count = 14) {
    this.scene = new THREE.Scene(); this.gain = 1;
    this.slots = Array.from({ length: count }, () => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 768, height: 64 }), texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
      const mesh = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false })); mesh.center.set(0.02, 0.5);
      mesh.scale.set(HEIGHT * 12, HEIGHT, 1); mesh.visible = false; this.scene.add(mesh);
      return { mesh, texture, g: canvas.getContext('2d'), id: null, text: '', at: 0 };
    });
    const ring = (points, color) => { const l = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points.map(([x, y]) => new THREE.Vector3(x, y, 0))), new THREE.LineBasicMaterial({ color, depthTest: false, depthWrite: false })); l.frustumCulled = false; this.scene.add(l); return l; };
    this.nose = ring([[-1.6, 0], [-0.5, 0], [0.5, 0], [1.6, 0], [0, 0.5], [0, 1.6], [0, -0.5], [0, -1.6]], 0xe6ecee);
    this.target = ring([[-2.4, 0], [0, 2.4], [0, 2.4], [2.4, 0], [2.4, 0], [0, -2.4], [0, -2.4], [-2.4, 0]], 0xe8b765);
  }
  #aim(mesh, dir, up) { mesh.position.set(...dir).multiplyScalar(FAR); mesh.up.set(...up); mesh.lookAt(0, 0, 0); }
  /** @param {{id,name,distance,direction,note?}[]} names @param {null|{name,direction,distance}} target @param {number[]|null} nose */
  update(names, target, nose, up, exposure) {
    // Nomes a menos de ~2,5° de outro mais próximo da nave viram "+N" no nome dele.
    const kept = [], near = (a, b) => a.direction[0] * b.direction[0] + a.direction[1] * b.direction[1] + a.direction[2] * b.direction[2] > 0.99905;
    const ids = new Set(names.map((n) => n.id)), moon = (n) => (ids.has(n.near) ? 1 : 0);      // o planeta dá nome ao grupo das luas dele
    for (const n of [...names].sort((a, b) => moon(a) - moon(b) || a.distance - b.distance)) { const host = (target && near(n, target) && target) || kept.find((k) => near(n, k)); if (host) host.more = (host.more ?? 0) + 1; else kept.push({ ...n, more: 0 }); }
    names = kept;
    const now = performance.now(), list = [...(target ? [{ ...target, id: '@', strong: true }] : []), ...names].slice(0, this.slots.length);
    this.gain = 1.1 / exposure;
    for (const s of this.slots) if (s.id && !list.some((l) => l.id === s.id)) { s.id = null; s.mesh.visible = false; }
    for (const l of list) {
      const s = this.slots.find((x) => x.id === l.id) ?? this.slots.find((x) => !x.id); if (!s) break;
      const text = `${l.name}  ${l.far ?? formatDistance(l.distance)}${l.note ?? ''}${l.more ? `  +${l.more}` : ''}`;
      // O texto muda no máximo a cada meio segundo: enviar textura custa.
      if (s.id !== l.id || (s.text !== text && now > s.at + 500)) {
        const { g } = s; g.clearRect(0, 0, 768, 64); g.font = `${l.strong ? '700 ' : ''}34px B612, sans-serif`; g.textBaseline = 'middle'; g.lineWidth = 7; g.strokeStyle = 'rgba(0,0,0,.75)'; g.lineJoin = 'round';
        const x = l.strong ? 62 : 40; g.strokeText(text, x, 33, 700); g.fillStyle = l.strong ? '#e8b765' : l.hole ? '#8fd0ff' : '#e6ecee'; g.fillText(text, x, 33, 700);
        if (!l.strong) { g.beginPath(); g.arc(16, 32, 7, 0, 7); g.lineWidth = 3; g.strokeStyle = g.fillStyle; g.stroke(); }
        s.texture.needsUpdate = true; Object.assign(s, { id: l.id, text, at: now });
      }
      s.mesh.position.set(...l.direction).multiplyScalar(FAR); s.mesh.material.color.setScalar(this.gain); s.mesh.visible = true;
    }
    this.nose.visible = !!nose; if (nose) this.#aim(this.nose, nose, up);
    this.target.visible = !!target; if (target) this.#aim(this.target, target.direction, up);
  }
}
