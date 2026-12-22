/** O que há no chão de Marte além do relevo: pedras e o depósito de Jezero. Fica no grupo do planeta, na mesma profundidade do solo. */
import * as THREE from 'three';
import { DEPOT } from '../data/places.js';
import { add, cross, dot, length, normalize, scale, sub } from '../core/vec3.js';
import { DepotView } from './DepotView.js';
import { RockField } from './RockField.js';

export class MarsSurface {
  /** @param {import('./PlanetView.js').PlanetView} view */
  constructor(view, profile, environment) {
    this.view = view; this.group = new THREE.Group(); view.group.add(this.group);
    this.rocks = new RockField(profile); this.depot = new DepotView(true); this.sun = new THREE.DirectionalLight(0xffffff, 1); this.sky = new THREE.HemisphereLight(0xd8c4a8, 0x7a4e30, 1);
    this.group.add(this.rocks.group, this.depot.root, this.sun, this.sun.target, this.sky);
    this.depot.root.traverse((o) => { for (const m of [o.material].flat()) if (m?.isMeshStandardMaterial) { m.envMap = environment; m.envMapIntensity = 0.3; } });
    const { shape } = view.field, fixed = shape.surfaceVector(DEPOT.lat, DEPOT.lon), up = normalize(fixed), east = normalize(cross([0, 0, 1], up)); this.base = { fixed, up, east, north: cross(up, east) }; this.environment = environment;
  }
  /** Altura do chão no ponto (x leste, z sul), em relação ao centro do depósito (m). */
  #height(x, z) {
    const { field } = this.view, { fixed, east, north } = this.base, d = normalize(add(fixed, add(scale(east, x), scale(north, -z))));
    return field.height(d, 4);
  }
  /** @param {{light, sunE:number, height:number, ship:number[], mission, time:number, renderer}} s `ship`: centro da nave em relação ao centro de Marte, nos eixos dele */
  update({ light, height, ship, mission, time, renderer, irradiance }) {
    const { view, base } = this, { camera: cam, sun } = view; this.group.visible = height < 2e4; if (!this.group.visible) return;
    const peak = Math.max(...light.sun, 1e-6); this.sun.color.setRGB(...light.sun.map((c) => c / peak)); this.sun.intensity = peak * irradiance; this.sun.position.set(...scale(sun, 1000)); this.sky.position.set(...base.up); this.sky.intensity = 2.6 * light.sky * peak + 0.03;
    this.rocks.update(view.field, cam, sun, height);
    const level = view.field.height(base.up, 4), origin = add(base.fixed, scale(base.up, level)), pos = sub(origin, cam), local = (v) => [dot(v, base.east), dot(v, base.up), -dot(v, base.north)], range = length(pos);
    this.depot.update({ mission, range, time, renderer, frame: { pos, x: base.east, y: base.up, z: scale(base.north, -1) }, ground: (x, z) => this.#height(x, z) - level, ship: ship ? local(sub(ship, origin)) : null, sun: local(sun) });
  }
  dispose() { this.view.group.remove(this.group); this.rocks.dispose(); this.depot.dispose(); }
}
