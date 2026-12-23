import {
  BufferGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  LatheGeometry,
  Mesh,
  MeshStandardMaterial,
  RingGeometry,
  Shape,
  ExtrudeGeometry,
  Vector2,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeDrawing } from '../render/textures.js';

const RIM_RADIUS = 0.2286; // 18 polegadas de diâmetro

/** Perfil do pneu liso, do talão interno ao externo, com ombro arredondado e leve barriga na lateral. */
function tyreGeometry(radius, width, segments) {
  const h = width / 2;
  const shoulder = 0.034;
  const points = [new Vector2(RIM_RADIUS - 0.012, -h + 0.03), new Vector2(RIM_RADIUS + 0.004, -h + 0.012)];
  points.push(new Vector2(RIM_RADIUS + 0.03, -h + 0.002), new Vector2((RIM_RADIUS + radius) / 2, -h - 0.004));
  for (let i = 0; i <= 6; i += 1) {
    const a = (i / 6) * (Math.PI / 2);
    points.push(new Vector2(radius - shoulder + Math.sin(a) * shoulder, -h + shoulder - Math.cos(a) * shoulder));
  }
  const mirrored = points.map((p) => new Vector2(p.x, -p.y)).reverse();
  return new LatheGeometry([...points, ...mirrored], segments);
}

/** Aro: garganta, flanges e cubo num único perfil torneado. */
function barrelGeometry(width, segments) {
  const h = width / 2;
  const r = RIM_RADIUS;
  const profile = [
    [r - 0.006, -h + 0.03], [r + 0.012, -h + 0.018], [r + 0.012, -h + 0.008], [r - 0.004, -h + 0.006],
    [r - 0.022, -h + 0.04], [r - 0.03, 0], [r - 0.022, h - 0.04],
    [r - 0.004, h - 0.006], [r + 0.012, h - 0.008], [r + 0.012, h - 0.018], [r - 0.006, h - 0.03],
  ].map(([x, y]) => new Vector2(x, y));
  return new LatheGeometry(profile, segments);
}

/** Raios em "Y": 8 hastes que se abrem perto do aro, com chanfro para pegar luz. */
function spokesGeometry(faceY, bevelled) {
  const outer = RIM_RADIUS - 0.018;
  const shape = new Shape();
  shape.moveTo(-0.017, 0.045);
  shape.lineTo(-0.012, 0.125);
  shape.lineTo(-0.043, outer);
  shape.lineTo(-0.027, outer + 0.003);
  shape.lineTo(0, 0.15);
  shape.lineTo(0.027, outer + 0.003);
  shape.lineTo(0.043, outer);
  shape.lineTo(0.012, 0.125);
  shape.lineTo(0.017, 0.045);
  shape.closePath();
  const parts = [];
  for (let i = 0; i < 8; i += 1) {
    const g = new ExtrudeGeometry(shape, { depth: 0.02, bevelEnabled: bevelled, bevelSize: 0.003, bevelThickness: 0.004, bevelSegments: 2 });
    g.rotateX(-Math.PI / 2); // o desenho está em XY; o eixo da roda é Y
    g.rotateY((i / 8) * Math.PI * 2);
    g.translate(0, faceY, 0);
    parts.push(g);
  }
  return mergeGeometries(parts);
}

/** Anel da lateral com a inscrição; UV polar para o texto seguir a circunferência. */
function sidewallRing(inner, outer) {
  const ring = new RingGeometry(inner, outer, 96, 1);
  const pos = ring.getAttribute('position');
  const uv = [];
  for (let i = 0; i < pos.count; i += 1) {
    const r = Math.hypot(pos.getX(i), pos.getY(i));
    const row = i < 97 ? 0 : 1; // RingGeometry: primeiro o anel interno, depois o externo
    uv.push(1 - (i - row * 97) / 96, (r - inner) / (outer - inner));
  }
  ring.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  return ring;
}

/** Junta geometrias diferentes num só buffer, mantendo apenas posição e normal. */
function mergeSolid(parts) {
  return mergeGeometries(
    parts.map((p) => {
      const g = p.index ? p.toNonIndexed() : p;
      const clean = new BufferGeometry();
      clean.setAttribute('position', g.getAttribute('position'));
      clean.setAttribute('normal', g.getAttribute('normal'));
      return clean;
    }),
  );
}

/**
 * Cria rodas de monoposto (aro 18", pneu liso) com o eixo em +Y local, igual ao colisor.
 * Materiais e inscrição são compartilhados entre todas as rodas criadas pela mesma fábrica.
 */
export class WheelFactory {
  /** Partes de uma roda, para quem junta tudo numa malha só. */
  geometries(spec) {
    return this.#geometries(spec);
  }

  constructor({ accent = '#ffd200', detail = 1 } = {}) {
    this.segments = Math.round(32 + 40 * detail);
    this.bevelled = detail > 0.4;
    this.rubber = new MeshStandardMaterial({ color: 0x131313, roughness: 0.82, metalness: 0 });
    this.metal = new MeshStandardMaterial({ color: 0x34363a, roughness: 0.32, metalness: 0.9, envMapIntensity: 1.6 });
    this.nut = new MeshStandardMaterial({ color: 0xc4391d, roughness: 0.3, metalness: 0.75 });
    this.lettering = new MeshStandardMaterial({
      map: makeDrawing(2048, 96, (g, w, h) => {
        g.fillStyle = accent;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.font = `italic 900 ${h * 0.74}px "Arial Black", Arial, sans-serif`;
        for (let i = 0; i < 3; i += 1) {
          const x = w * (i / 3 + 1 / 6);
          g.fillText('ÁPICE', x - w * 0.055, h * 0.53);
          g.fillRect(x + w * 0.035, h * 0.36, w * 0.09, h * 0.12);
          g.fillRect(x + w * 0.035, h * 0.58, w * 0.09, h * 0.06);
        }
      }),
      transparent: true,
      roughness: 0.7,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    this.cache = new Map();
  }

  #geometries({ radius, width }) {
    const key = `${radius}:${width}`;
    if (!this.cache.has(key)) {
      const h = width / 2;
      const hub = new CylinderGeometry(0.056, 0.062, width * 0.72, 32);
      const outerRing = sidewallRing(RIM_RADIUS + 0.034, radius - 0.03);
      outerRing.rotateX(-Math.PI / 2);
      outerRing.translate(0, h + 0.0055, 0);
      const innerRing = outerRing.clone().rotateX(Math.PI);
      const nut = mergeSolid([
        new CylinderGeometry(0.036, 0.042, 0.035, 6).translate(0, h - 0.028, 0),
        new CylinderGeometry(0.02, 0.02, 0.05, 20).translate(0, h - 0.018, 0),
      ]);
      this.cache.set(key, {
        tyre: tyreGeometry(radius, width, this.segments),
        metal: mergeSolid([barrelGeometry(width, Math.round(this.segments * 0.85)), spokesGeometry(h - 0.07, this.bevelled), hub]),
        rings: mergeGeometries([outerRing, innerRing]),
        nut,
      });
    }
    return this.cache.get(key);
  }

  create(spec) {
    const g = this.#geometries(spec);
    const group = new Group();
    const parts = [
      new Mesh(g.tyre, this.rubber),
      new Mesh(g.metal, this.metal),
      new Mesh(g.rings, this.lettering),
      new Mesh(g.nut, this.nut),
    ];
    parts[1].material.side = 2; // o interior do aro é visível entre os raios
    parts[0].castShadow = parts[1].castShadow = true;
    parts[0].receiveShadow = parts[1].receiveShadow = true;
    group.add(...parts);
    return group;
  }

  dispose() {
    for (const set of this.cache.values()) for (const g of Object.values(set)) g.dispose();
    this.lettering.map.dispose();
    for (const m of [this.rubber, this.metal, this.nut, this.lettering]) m.dispose();
  }
}
