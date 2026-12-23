import {
  BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial,
  Quaternion, Vector3, Euler, DynamicDrawUsage,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CAR } from '../config/car.js';
import { buildCarGeometry, buildSuspension, buildUpright } from '../geometry/car/carGeometry.js';
import { WheelFactory } from '../geometry/wheelMesh.js';
import { DECALS, LIVERY_GLSL, cornerLayout, decalGeometry } from './CarView.js';
import { makeDrawing } from './textures.js';

/** De onde vem a cor de cada peça. As de cor fixa levam a cor no próprio vértice. */
const KIND = { fixed: 0, paint: 1, dark: 2, helmet: 3, light: 4, rim: 5 };
const NEAR = 55; // m: até aqui o carro tem rodas girando e inscrições
const FAR = 1500;

/** Marca uma geometria com cor, origem da cor, rugosidade e metal, e descarta o que não será usado. */
function tag(geometry, { color = 0xffffff, kind = 'fixed', rough = 0.5, metal = 0 }) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  const n = g.getAttribute('position').count;
  const out = new BufferGeometry();
  out.setAttribute('position', g.getAttribute('position'));
  out.setAttribute('normal', g.getAttribute('normal'));
  const c = new Color(color);
  const tone = new Float32Array(n * 4);
  const surf = new Float32Array(n * 2);
  for (let i = 0; i < n; i += 1) {
    tone.set([c.r, c.g, c.b, KIND[kind]], i * 4);
    surf.set([rough, metal], i * 2);
  }
  out.setAttribute('tone', new BufferAttribute(tone, 4));
  out.setAttribute('surf', new BufferAttribute(surf, 2));
  return out;
}

const RUBBER = { color: 0x131313, rough: 0.82 };
const RIM = { color: 0x34363a, rough: 0.35, metal: 0.8 };
const CARBON = { color: 0x1a1b1e, rough: 0.42, metal: 0.25 };

/** Carro inteiro, menos rodas giratórias, numa malha só. `wheels`: inclui rodas paradas (versão de longe). */
function bodyGeometry(detail, wheels) {
  const g = buildCarGeometry({ detail });
  const parts = [
    tag(g.paint, { kind: 'paint', rough: 0.34, metal: 0.08 }), tag(g.flap, { kind: 'paint', rough: 0.34, metal: 0.08 }),
    tag(g.carbon, CARBON), tag(g.dark, { color: 0x0c0c0e, rough: 0.9 }), tag(g.metal, { color: 0xc8ccd0, rough: 0.08, metal: 1 }),
    tag(g.halo, { kind: 'dark', rough: 0.35, metal: 0.3 }), tag(g.suit, { color: 0xe9e6de, rough: 0.85 }), tag(g.arms, { color: 0xe9e6de, rough: 0.85 }),
    tag(g.helmet, { kind: 'helmet', rough: 0.22, metal: 0.1 }), tag(g.visor, { color: 0x0b0d14, rough: 0.05, metal: 0.9 }),
    tag(g.light, { kind: 'light', rough: 0.6 }), tag(g.steering.rotateX(0.35).translate(...g.steeringAt), CARBON),
  ];
  for (let i = 0; i < 4; i += 1) {
    const { front, side, axle, hub, inner, face } = cornerLayout(i);
    parts.push(tag(buildSuspension(front, side, { hub: [side * face], inner }).translate(...inner), CARBON));
    parts.push(tag(buildUpright(axle.width).rotateZ((-side * Math.PI) / 2).translate(...hub), CARBON));
    if (!wheels) continue;
    const lay = (geometry) => geometry.rotateZ((-side * Math.PI) / 2).translate(...hub);
    parts.push(tag(lay(new CylinderGeometry(axle.radius, axle.radius, axle.width, 18)), RUBBER));
    parts.push(tag(lay(new CylinderGeometry(0.21, 0.21, axle.width + 0.012, 12)), RIM));
  }
  return { geometry: mergeGeometries(parts), paint: g.paint };
}

function wheelGeometry() {
  const factory = new WheelFactory({ detail: -0.2 });
  const { radius, width } = CAR.front;
  const g = factory.geometries({ radius, width });
  const out = mergeGeometries([
    tag(g.tyre, RUBBER), tag(g.metal, RIM), tag(g.nut, { color: 0xc4391d, rough: 0.3, metal: 0.75 }),
    // A inscrição vira um filete na cor do aro: a esta distância não se lê.
    tag(new CylinderGeometry(radius - 0.05, radius - 0.05, width + 0.012, 28, 1, true), { kind: 'rim', rough: 0.7 }),
  ]);
  factory.dispose();
  return out;
}

/** Um material para tudo: a cor sai do vértice ou da pintura de cada carro, conforme a peça. */
function fieldMaterial() {
  const material = new MeshStandardMaterial({ roughness: 1, metalness: 1, side: DoubleSide, envMapIntensity: 1.4 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 tone;
attribute vec2 surf;
attribute vec3 iBase, iAccent, iDark, iHelmet;
attribute float iBrake;
varying vec3 vBody, vTone, vAccent, vDark;
varying vec3 vSurf;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vBody = position;
float kind = tone.w;
vTone = kind < 0.5 ? tone.rgb : kind < 1.5 ? iBase : kind < 2.5 ? iDark : kind < 3.5 ? iHelmet : kind < 4.5 ? mix(vec3(0.04, 0.002, 0.002), vec3(1.0, 0.02, 0.01), iBrake) : iBase;
vAccent = iAccent;
vDark = iDark;
vSurf = vec3(surf, kind);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vBody, vTone, vAccent, vDark;
varying vec3 vSurf;
${LIVERY_GLSL}`)
      .replace('#include <color_fragment>', `vec3 painted = livery(vTone, vAccent, vDark);
diffuseColor.rgb = vSurf.z > 0.5 && vSurf.z < 1.5 ? painted : vTone;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurf.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.y;')
      .replace('#include <emissivemap_fragment>', 'if (vSurf.z > 3.5 && vSurf.z < 4.5) totalEmissiveRadiance += vTone * 1.5;');
  };
  return material;
}

/** Números e patrocinadores de todos os carros numa textura: uma linha por carro, quatro colunas. */
const COLUMNS = { number: [0, 128], dark: [128, 128], brand0: [256, 384], brand1: [640, 384] };
function decalAtlas(liveries) {
  const row = 64;
  return makeDrawing(1024, row * liveries.length, (g) => {
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    liveries.forEach((livery, i) => {
      const words = { number: String(livery.number), dark: String(livery.number), brand0: livery.sponsors[0], brand1: livery.sponsors[1] };
      for (const [what, [x, width]] of Object.entries(COLUMNS)) {
        g.fillStyle = what === 'dark' ? livery.dark : livery.accent;
        g.font = `${what.startsWith('brand') ? 'italic ' : ''}900 ${row * 0.74}px "Arial Black", Arial, sans-serif`;
        g.fillText(words[what], x + width / 2, row * (i + 0.54), width * 0.88);
      }
    });
  });
}

function decalMesh(paint, liveries, count) {
  const target = new Mesh(paint, new MeshStandardMaterial({ side: DoubleSide }));
  const parts = DECALS.map((spec) => {
    const g = decalGeometry(target, spec);
    const uv = g.getAttribute('uv');
    const [x, width] = COLUMNS[spec.what];
    for (let i = 0; i < uv.count; i += 1) uv.setX(i, (x + uv.getX(i) * width) / 1024);
    return g;
  });
  target.material.dispose();
  const rows = liveries.length;
  const material = new MeshStandardMaterial({ map: decalAtlas(liveries), transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float iRow;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>\nvMapUv = vec2(uv.x, 1.0 - (iRow + 1.0 - uv.y) / ${rows.toFixed(1)});`);
  };
  const mesh = new InstancedMesh(mergeGeometries(parts), material, count);
  mesh.geometry.setAttribute('iRow', new InstancedBufferAttribute(new Float32Array(count), 1));
  return mesh;
}

const [wheelMatrix, carMatrix, away, ahead, position] = [new Matrix4(), new Matrix4(), new Vector3(), new Vector3(), new Vector3()];
const [spin, turn] = [new Quaternion(), new Quaternion()];
const [euler, scale, one] = [new Euler(), new Vector3(), new Vector3(1, 1, 1)];
const AXLE = new Vector3(0, 1, 0);

/** Todos os adversários em quatro chamadas de desenho: carros de perto, rodas, inscrições e carros de longe. */
export class FieldView {
  /** @param {object[]} liveries pintura de cada carro, na ordem em que `sync` recebe os estados */
  constructor({ liveries, quality }) {
    this.object = new Group();
    this.object.name = 'adversários';
    this.liveries = liveries.map((l) => ({ ...l, colors: [l.base, l.accent, l.dark, l.helmet].map((c) => new Color(c)), rimColor: new Color(l.rim) }));
    const count = liveries.length;
    const near = bodyGeometry(quality.shadowMap >= 2048 ? 0.3 : 0.1, false);
    const far = bodyGeometry(0, true);
    this.material = fieldMaterial();
    const make = (geometry, size, painted) => {
      const mesh = new InstancedMesh(geometry, this.material, size);
      for (const name of painted ? ['iBase', 'iAccent', 'iDark', 'iHelmet'] : ['iBase']) geometry.setAttribute(name, new InstancedBufferAttribute(new Float32Array(size * 3), 3));
      if (painted) geometry.setAttribute('iBrake', new InstancedBufferAttribute(new Float32Array(size), 1));
      mesh.castShadow = mesh.receiveShadow = true;
      return mesh;
    };
    this.near = make(near.geometry, count, true);
    this.far = make(far.geometry, count, true);
    this.far.castShadow = false;
    this.wheels = make(wheelGeometry(), count * 4, false);
    this.decals = decalMesh(near.paint, liveries, count);
    near.paint.dispose();
    for (const mesh of [this.near, this.far, this.wheels, this.decals]) {
      mesh.frustumCulled = false; // cada carro é descartado em `sync`
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.count = 0;
      this.object.add(mesh);
    }
    this.corners = [0, 1, 2, 3].map(cornerLayout);
  }

  #paint(mesh, slot, livery, brake) {
    const { attributes } = mesh.geometry;
    ['iBase', 'iAccent', 'iDark', 'iHelmet'].forEach((name, i) => { livery.colors[i].toArray(attributes[name].array, slot * 3); });
    attributes.iBrake.array[slot] = brake;
  }

  /** @param {{ state: ReturnType<import('./carState.js').createCarState>, hidden: boolean }[]} cars */
  sync(cars, camera) {
    let [near, far] = [0, 0];
    camera.getWorldDirection(ahead);
    const zoom = 58 / camera.fov; // teleobjetiva aproxima: o carro longe ocupa mais tela
    cars.forEach(({ state, hidden }, index) => {
      if (hidden) return;
      const livery = this.liveries[index];
      away.subVectors(state.position, camera.position);
      const distance = away.length();
      if (distance > FAR || (distance > 12 && away.dot(ahead) < -6)) return;
      carMatrix.compose(state.position, state.quaternion, one);
      const brake = state.brake > 0.05 ? 1 : 0;
      if (distance > NEAR * zoom) {
        this.far.setMatrixAt(far, carMatrix);
        this.#paint(this.far, far, livery, brake);
        far += 1;
        return;
      }
      this.near.setMatrixAt(near, carMatrix);
      this.#paint(this.near, near, livery, brake);
      this.decals.setMatrixAt(near, carMatrix);
      this.decals.geometry.attributes.iRow.array[near] = index;
      this.corners.forEach(({ side, axle, hub }, i) => {
        const w = state.wheels[i];
        const slot = near * 4 + i;
        euler.set(0, w.steer, -w.camber, 'YXZ');
        turn.setFromEuler(euler);
        spin.setFromEuler(euler.set(0, 0, (-side * Math.PI) / 2, 'XYZ'));
        turn.multiply(spin).multiply(spin.setFromAxisAngle(AXLE, side * w.angle));
        wheelMatrix.compose(position.set(hub[0], w.restY + w.travel, hub[2]), turn, scale.set(axle.radius / CAR.front.radius, axle.width / CAR.front.width, axle.radius / CAR.front.radius));
        this.wheels.setMatrixAt(slot, wheelMatrix.premultiply(carMatrix));
        livery.rimColor.toArray(this.wheels.geometry.attributes.iBase.array, slot * 3);
      });
      near += 1;
    });
    this.near.count = this.decals.count = near;
    this.wheels.count = near * 4;
    this.far.count = far;
    for (const mesh of [this.near, this.far, this.wheels, this.decals]) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.needsUpdate = true;
      for (const [name, attribute] of Object.entries(mesh.geometry.attributes)) if (name[0] === 'i') attribute.needsUpdate = true;
    }
  }

  dispose() {
    this.object.removeFromParent();
    for (const mesh of [this.near, this.far, this.wheels, this.decals]) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
    this.decals.material.map.dispose();
    this.decals.material.dispose();
    this.material.dispose();
  }
}
