import { Color, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, PlaneGeometry, Raycaster, Vector3 } from 'three';
import { CAR } from '../config/car.js';
import { SPONSORS } from '../config/sponsors.js';
import { buildCarGeometry, buildSuspension, buildUpright } from '../geometry/car/carGeometry.js';
import { WheelFactory } from '../geometry/wheelMesh.js';
import { CockpitView } from './cockpit/CockpitView.js';
import { makeDrawing } from './textures.js';

/** Divisas da pintura: função de cor pela posição na carenagem (`vBody`). */
export const LIVERY_GLSL = /* glsl */ `
float band(float d) { return smoothstep(-fwidth(d), fwidth(d), d); }
vec3 livery(vec3 base, vec3 accent, vec3 dark) {
  vec3 p = vBody;
  float side = abs(p.x);
  // Faixa clara que nasce no bico, sobe pela lateral e termina na tampa do motor.
  float sweep = p.y - 0.36 - 0.2 * smoothstep(1.9, -1.4, p.z) - 0.05 * sin(p.z * 1.7);
  float stripe = band(sweep) * band(0.075 - sweep) * band(2.2 - p.z);
  float tail = band(-1.02 - p.z - (p.y - 0.4) * 0.9) * band(p.z + 1.9);
  float nose = band(p.z - 2.36 - side * 0.5) * band(0.2 - side);
  base = mix(base, accent, max(stripe, nose));
  // Parte de baixo e traseira escuras.
  float low = band(0.17 + 0.05 * smoothstep(0.6, -1.2, p.z) - p.y) * band(2.3 - p.z);
  base = mix(base, dark, max(low, tail));
  return base;
}`;

/**
 * Pintura calculada no próprio shader a partir da posição na carenagem: as divisas de cor ficam nítidas de qualquer
 * distância e não ocupam textura.
 */
function paintMaterial(livery, glossy) {
  const options = { color: livery.base, roughness: 0.34, metalness: 0.08, envMapIntensity: 1.5 };
  const material = glossy ? new MeshPhysicalMaterial({ ...options, clearcoat: 1, clearcoatRoughness: 0.06 }) : new MeshStandardMaterial(options);
  material.onBeforeCompile = (shader) => {
    shader.uniforms.accentColor = { value: new Color(livery.accent) };
    shader.uniforms.darkColor = { value: new Color(livery.dark) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBody;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBody = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vBody;
uniform vec3 accentColor, darkColor;
${LIVERY_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  diffuseColor.rgb = livery(diffuseColor.rgb, accentColor, darkColor);
}`);
  };
  return material;
}

/** Aplica um desenho sobre a carenagem, moldando uma grade de pontos à superfície por raios. */
export function decalGeometry(target, { center, width, height, axis, up }) {
  const geometry = new PlaneGeometry(width, height, 14, 5);
  const position = geometry.getAttribute('position');
  const out = new Vector3(...axis);
  const vertical = new Vector3(...up);
  const right = new Vector3().crossVectors(vertical, out).normalize();
  const caster = new Raycaster();
  const origin = new Vector3();
  let depth = 0;
  for (let i = 0; i < position.count; i += 1) {
    origin.set(...center).addScaledVector(right, position.getX(i)).addScaledVector(vertical, position.getY(i)).addScaledVector(out, 1);
    caster.set(origin, out.clone().negate());
    const hit = caster.intersectObject(target, false)[0];
    if (hit) depth = hit.distance;
    origin.addScaledVector(out, 0.004 - depth);
    position.setXYZ(i, origin.x, origin.y, origin.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** Lugar de cada desenho na carenagem; `what`: number, dark (número escuro no bico), brand0 ou brand1. */
export const DECALS = [
  { what: 'dark', center: [0, 0.3, 2.26], width: 0.15, height: 0.19, axis: [0, 1, 0], up: [0, 0, -1] },
  ...[1, -1].flatMap((s) => [
    { what: 'brand0', center: [0, 0.4, 0.02], width: 0.62, height: 0.17, axis: [s, 0, 0], up: [0, 1, 0] },
    { what: 'number', center: [0, 0.78, -0.82], width: 0.32, height: 0.13, axis: [s, 0, 0], up: [0, 1, 0] },
    { what: 'brand1', center: [0, 0.72, -2.17], width: 0.36, height: 0.12, axis: [s, 0, 0], up: [0, 1, 0] },
  ]),
];

function decal(target, spec, texture) {
  return new Mesh(decalGeometry(target, spec), new MeshStandardMaterial({ map: texture, transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
}

const text = (value, color, { italic = true } = {}) => makeDrawing(512, 160, (g, w, h) => {
  g.fillStyle = color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `${italic ? 'italic ' : ''}900 ${h * 0.82}px "Arial Black", Arial, sans-serif`;
  const scale = Math.min(1, (w * 0.94) / g.measureText(value).width);
  g.setTransform(scale, 0, 0, 1, w / 2, h / 2);
  g.fillText(value, 0, h * 0.05);
});

/** Medidas de cada canto do carro: cubo da roda, raiz dos braços e onde eles encontram a roda (`face`). */
export function cornerLayout(i) {
  const b = CAR.wheelbase * CAR.frontWeight;
  const front = i < 2;
  const side = i % 2 === 0 ? 1 : -1;
  const axle = front ? CAR.front : CAR.rear;
  const z = front ? CAR.wheelbase - b : -b;
  const hub = [(side * axle.track) / 2, axle.radius, z];
  const inner = [side * (front ? 0.2 : 0.14), front ? 0.36 : 0.35, z];
  return { front, side, axle, hub, inner, face: Math.abs(hub[0]) - axle.width / 2 + 0.02 };
}

/** Desenho do carro a partir de um estado (src/render/carState.js); não altera nada na física. */
export class CarView {
  constructor({ livery, quality, detail = 1, cockpit = false }) {
    this.object = new Group();
    this.livery = livery;
    const g = buildCarGeometry({ detail });
    const glossy = quality.shadowMap >= 2048;
    const std = (o) => new MeshStandardMaterial(o);
    this.materials = {
      paint: paintMaterial(livery, glossy),
      carbon: std({ color: 0x1a1b1e, roughness: 0.42, metalness: 0.25, side: DoubleSide, envMapIntensity: 1.2 }),
      dark: std({ color: 0x0c0c0e, roughness: 0.9, side: DoubleSide }),
      metal: std({ color: 0xc8ccd0, roughness: 0.08, metalness: 1, envMapIntensity: 2 }),
      halo: std({ color: livery.dark, roughness: 0.35, metalness: 0.3 }),
      suit: std({ color: 0xe9e6de, roughness: 0.85 }),
      helmet: std({ color: livery.helmet, roughness: 0.22, metalness: 0.1, envMapIntensity: 1.6 }),
      visor: std({ color: 0x0b0d14, roughness: 0.05, metalness: 0.9, envMapIntensity: 2.4, side: DoubleSide }),
      light: new MeshBasicMaterial({ color: 0x3a0505 }),
    };
    const add = (name, geometry = g[name], material = this.materials[name]) => {
      const mesh = new Mesh(geometry, material);
      mesh.castShadow = mesh.receiveShadow = true;
      this.object.add(mesh);
      return mesh;
    };
    const paint = add('paint');
    for (const name of ['carbon', 'dark', 'metal', 'halo', 'suit', 'light']) add(name);
    this.head = [add('helmet'), add('visor')];
    if (cockpit) {
      this.cockpit = new CockpitView({ at: g.steeringAt, livery });
      this.object.add(this.cockpit.object);
    } else {
      add('arms', g.arms, this.materials.suit);
      this.steering = add('steering', g.steering, this.materials.carbon);
      this.steering.position.set(...g.steeringAt);
      this.steering.rotation.set(0.35, 0, 0);
    }
    this.flap = add('flap', g.flap.translate(...g.flapPivot.map((v) => -v)), this.materials.paint);
    this.flap.position.set(...g.flapPivot);

    this.#decals(paint);
    this.#corners(detail);
    this.object.traverse((o) => { o.frustumCulled = false; });
  }

  #decals(paint) {
    const { livery } = this;
    paint.updateMatrixWorld();
    const brand = (i) => SPONSORS.find((x) => x.name === livery.sponsors[i])?.name ?? livery.sponsors[i];
    const draw = {
      dark: () => text(String(livery.number), livery.dark, { italic: false }),
      number: () => text(String(livery.number), livery.accent, { italic: false }),
      brand0: () => text(brand(0), livery.accent),
      brand1: () => text(brand(1), livery.accent),
    };
    for (const spec of DECALS) this.object.add(decal(paint, spec, draw[spec.what]()));
  }

  #corners(detail) {
    this.factory = new WheelFactory({ accent: this.livery.rim, detail });
    this.corners = [0, 1, 2, 3].map((i) => {
      const { front, side, axle, hub, inner, face } = cornerLayout(i);
      const arms = new Mesh(buildSuspension(front, side, { hub: [side * face], inner }), this.materials.carbon);
      arms.position.set(...inner);
      arms.castShadow = true;
      // A roda é modelada com o eixo em +Y e a face externa para cima: gira para apontar para fora.
      const upright = new Group();
      upright.position.set(...hub);
      const lay = new Group();
      lay.rotation.z = (-side * Math.PI) / 2;
      const wheel = this.factory.create({ radius: axle.radius, width: axle.width });
      const drum = new Mesh(buildUpright(axle.width), this.materials.carbon);
      lay.add(wheel, drum);
      upright.add(lay);
      this.object.add(arms, upright);
      return { side, arms, upright, wheel, reach: face - Math.abs(inner[0]), hubY: axle.radius };
    });
  }

  /** @param {ReturnType<import('./carState.js').createCarState>} state */
  sync(state) {
    this.object.position.copy(state.position);
    this.object.quaternion.copy(state.quaternion);
    state.wheels.forEach((w, i) => {
      const c = this.corners[i];
      const y = w.restY + w.travel;
      c.upright.position.y = y;
      c.upright.rotation.set(0, w.steer, -w.camber, 'YXZ');
      // O giro acontece em torno do eixo da própria roda; na direita o eixo aponta para o outro lado.
      c.wheel.rotation.y = c.side * w.angle;
      c.arms.rotation.z = c.side * Math.asin(Math.max(-0.5, Math.min(0.5, (y - c.hubY) / c.reach)));
    });
    if (this.steering) this.steering.rotation.z = -(state.steer / CAR.steering.maxAngle) * CAR.steering.wheelAngle;
    this.flap.rotation.x = -state.drs * 0.62;
    this.materials.light.color.setHex(state.shift || state.brake > 0.05 ? 0xff2010 : 0x3a0505);
  }

  /** Na câmera do capacete, a cabeça do piloto não pode tapar a vista. */
  setHelmetVisible(visible) {
    for (const mesh of this.head) mesh.visible = visible;
  }

  dispose() {
    this.cockpit?.dispose();
    this.object.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); });
    for (const m of Object.values(this.materials)) m.dispose();
    this.factory.dispose();
  }
}
