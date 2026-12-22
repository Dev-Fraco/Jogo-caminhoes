/** Aparelhos de ShipWork.js na nave: luzes de estado, filtro, tela do telescópio e estante de amostras. */
import * as THREE from 'three';
import { DEEP_SKY } from '../data/deepsky.js';
import { DEPOT } from '../data/places.js';
import { DESKS, JOBS } from './ShipWork.js';

const W = 1024, H = 704;
export class WorkView {
  constructor(M) {
    this.group = new THREE.Group(); this.lights = {};
    const box = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); this.group.add(o); return o; };
    const light = (id, x, y, z) => { this.lights[id] = box(0.05, 0.05, 0.05, new THREE.MeshBasicMaterial(), x, y, z); };
    // Filtro: caixa com grade no anteparo de ré da sala.
    const [fx, fz] = JOBS[0].at; box(0.62, 0.5, 0.1, M.shell, fx, 0.72, fz + 0.02);
    this.filter = new THREE.Group(); this.group.add(this.filter);
    for (let i = 0; i < 9; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.016, 0.05), M.frame); s.position.set(fx, 0.54 + i * 0.043, fz - 0.045); this.filter.add(s); }
    light('filtro', fx + 0.26, 0.93, fz - 0.03);
    light('computador', JOBS[1].at[0] - 0.02, 1.1, JOBS[1].at[1]); light('reator', 0.3, 1.3, JOBS[2].at[1] + 0.06);
    // Telescópio: tela na parede do laboratório.
    const [tx, tz] = DESKS.telescopio; box(1.02, 0.74, 0.05, M.dark, tx, 0.86, tz + 0.01);
    const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H }); this.g = canvas.getContext('2d'); this.texture = new THREE.CanvasTexture(canvas); this.texture.colorSpace = THREE.SRGBColorSpace; this.texture.anisotropy = 4;
    this.screen = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.66), new THREE.MeshBasicMaterial({ map: this.texture })); this.screen.position.set(tx, 0.86, tz + 0.04); this.group.add(this.screen);
    // Estante: dez vagas com o nome de cada tubo.
    const [ax, az] = DESKS.amostras; box(1.02, 0.7, 0.05, M.shell, ax, 0.86, tz + 0.01);
    const metal = new THREE.MeshStandardMaterial({ color: 0xcfd2d2, roughness: 0.3, metalness: 0.9 }), gold = new THREE.MeshStandardMaterial({ color: 0xb98f45, roughness: 0.4, metalness: 0.9 });
    const plate = Object.assign(document.createElement('canvas'), { width: 1024, height: 704 }), p = plate.getContext('2d'); p.fillStyle = '#20262a'; p.fillRect(0, 0, 1024, 704); p.fillStyle = '#e6ecee'; p.font = '700 40px B612, sans-serif'; p.fillText('Amostras de Jezero, Marte', 36, 62); p.font = '25px B612, sans-serif'; p.textAlign = 'center'; p.fillStyle = '#a3afb4';
    this.slots = DEPOT.tubes.map((t, i) => {
      const c = i % 5, r = Math.floor(i / 5), x = ax - 0.38 + c * 0.19, y = 0.98 - r * 0.29, g = new THREE.Group(); p.fillText(t.name, ((x - ax) / 0.96 + 0.5) * 1024, (0.5 - (y - 0.86 - 0.125) / 0.66) * 704, 170);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.0125, 0.0125, 0.165, 16), metal), cap = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.022, 16), gold); cap.position.y = 0.09; g.add(body, cap); g.position.set(x, y, az + 0.075); this.group.add(g);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.019, 0.005, 8, 20).rotateX(Math.PI / 2), M.frame); ring.position.set(x, y - 0.05, az + 0.075); this.group.add(ring); return g;
    });
    const label = new THREE.CanvasTexture(plate); label.colorSpace = THREE.SRGBColorSpace; label.anisotropy = 4;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.66), new THREE.MeshBasicMaterial({ map: label })); face.position.set(ax, 0.86, az + 0.04); this.group.add(face);
    this.shown = -1; this.#caption(null);
  }
  #caption(d, image) {
    const { g } = this; g.fillStyle = '#05080a'; g.fillRect(0, 0, W, H);
    if (image) { const k = Math.min(W / image.width, (H - 120) / image.height), w = image.width * k, h = image.height * k; g.drawImage(image, (W - w) / 2, (H - 120 - h) / 2, w, h); }
    g.fillStyle = 'rgba(8,14,18,.92)'; g.fillRect(0, H - 120, W, 120); g.fillStyle = '#e6ecee'; g.font = '700 38px B612, sans-serif'; g.fillText(d?.name ?? 'Telescópio de bordo', 30, H - 68, W - 60);
    g.fillStyle = '#a3afb4'; g.font = '25px B612, sans-serif'; g.fillText(d ? `Foto do ${d.scope}. ${d.credit}` : 'Fotos do Hubble e do James Webb', 30, H - 26, W - 60); this.texture.needsUpdate = true;
  }
  async #photo(i) {
    this.shown = i; const d = DEEP_SKY[i];
    try { const image = Object.assign(new Image(), { src: new URL(`sky/${d.key}.jpg`, document.baseURI).href }); await image.decode(); if (this.shown === i) this.#caption(d, image); } catch { if (this.shown === i) this.#caption(d); }
  }
  /** @param {import('./ShipWork.js').ShipWork} work */
  update(work, mission, walking, time, glow) {
    this.group.visible = walking; if (!walking) return;
    for (const j of JOBS) { const m = this.lights[j.id].material.color, busy = work.busy?.job === j; if (busy) m.setRGB(0.4, 0.9, 2).multiplyScalar(0.6 + 0.5 * Math.sin(time * 9)); else if (work.due(j.id)) m.setRGB(2.2, 1.0, 0.15).multiplyScalar(0.55 + 0.45 * Math.sin(time * 4)); else m.setRGB(0.15, 1.3, 0.4); }
    const k = work.busy?.job.id === 'filtro' ? work.busy.t / work.busy.job.seconds : 0; this.filter.position.z = -0.28 * Math.sin(Math.PI * k); this.filter.position.y = -0.1 * Math.sin(Math.PI * k);
    if (work.busy?.job.tune) { const n = work.needle, hot = work.centred ? 1 : 0; glow.setRGB(hot ? 2.6 : 0.5 + 1.6 * Math.max(0, n), hot ? 2.6 : 0.5, hot ? 2.7 : 0.6 + 1.8 * Math.max(0, -n)); }
    this.slots.forEach((s, i) => { s.visible = mission.tubes.has(i) && !mission.delivered; });
    if (this.shown !== work.photo) this.#photo(work.photo);
  }
}
