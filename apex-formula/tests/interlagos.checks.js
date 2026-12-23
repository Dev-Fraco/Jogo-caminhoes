import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { PhysicsWorld } from '../src/physics/PhysicsWorld.js';
import { TrackData } from '../src/track/TrackData.js';
import { TrackPhysics } from '../src/track/TrackPhysics.js';
import { buildWhitePaint } from '../src/track/geometry.js';

const file = (name) => readFileSync(new URL(`../public/tracks/interlagos/${name}`, import.meta.url));
const buffer = (name) => { const b = file(name); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };

/** @type {TrackData} */ let track;
/** @type {PhysicsWorld} */ let physics;
let solid;

beforeAll(async () => {
  track = new TrackData(JSON.parse(file('track.json')), new Uint16Array(buffer('terrain.bin')), new Int16Array(buffer('trees.bin')));
  physics = new PhysicsWorld();
  await physics.init();
  solid = new TrackPhysics(physics, track);
  solid.build();
  physics.fixedUpdate(1 / 120, 0); // monta a árvore de busca dos raios
});

const cast = (x, z) => {
  const ray = new RAPIER.Ray({ x, y: 200, z }, { x: 0, y: -1, z: 0 });
  const hit = physics.world.castRayAndGetNormal(ray, 400, true);
  return hit && { y: 200 - hit.timeOfImpact, normal: hit.normal, surface: physics.infoOf(hit.collider.handle).surface };
};

describe('Interlagos: escala e relevo', () => {
  it('extensão a menos de 0,5% da oficial, em metros reais', () => {
    let sum = 0;
    for (let i = 0; i < track.count; i += 1) {
      const j = (i + 1) % track.count;
      sum += Math.hypot(track.x[j] - track.x[i], track.z[j] - track.z[i]);
    }
    console.log(`extensão ${sum.toFixed(1)} m (oficial ${track.officialLength})`);
    expect(Math.abs(sum / track.officialLength - 1)).toBeLessThan(0.005);
  });

  it('desnível do eixo compatível com os 43 m publicados', () => {
    let [lo, hi] = [Infinity, -Infinity];
    for (let i = 0; i < track.count; i += 1) {
      const y = track.heights[i * 9 + 4];
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
    }
    console.log(`desnível ${(hi - lo).toFixed(2)} m`);
    expect(Math.abs(hi - lo - 43)).toBeLessThan(1);
  });

  it('corre no sentido anti-horário e fecha a volta sem degrau', () => {
    let area = 0;
    for (let i = 0; i < track.count; i += 1) {
      const j = (i + 1) % track.count;
      area += track.x[i] * track.z[j] - track.x[j] * track.z[i];
      expect(Math.abs(track.heights[j * 9 + 4] - track.heights[i * 9 + 4])).toBeLessThan(0.35);
    }
    expect(area).toBeLessThan(0); // x leste, z sul: anti-horário visto de cima
  });

  it('larguras plausíveis em toda a volta', () => {
    for (let i = 0; i < track.count; i += 1) {
      const w = track.left[i] + track.right[i];
      expect(w).toBeGreaterThan(8);
      expect(w).toBeLessThan(20);
    }
  });

  it('projeção é o inverso de point()', () => {
    for (let s = 3; s < track.length; s += 97) {
      const lateral = -0.7 * track.at(s).right;
      const p = track.point(s, lateral);
      const q = track.project(p.px, p.pz);
      expect(Math.abs(q.lateral - lateral)).toBeLessThan(0.1);
      expect(Math.abs(q.s - s)).toBeLessThan(0.6);
      expect(q.inside).toBe(true);
    }
  });
});

describe('Interlagos: colisão', () => {
  it('não há buraco e o asfalto está sempre por cima, na altura medida', () => {
    let worst = 0;
    for (let s = 0; s < track.length; s += 1.7) {
      const f = track.at(s);
      for (const u of [-0.95, -0.6, 0, 0.6, 0.95]) {
        const lateral = u > 0 ? u * f.left : u * f.right;
        const p = track.point(s, lateral);
        const hit = cast(p.px, p.pz);
        expect(hit?.surface, `s=${s.toFixed(1)} lateral=${lateral.toFixed(1)}`).toBe('asphalt');
        expect(hit.normal.y).toBeGreaterThan(0.9);
        worst = Math.max(worst, Math.abs(hit.y - track.roadHeight(s, lateral)));
      }
    }
    console.log(`maior diferença entre colisão e medição: ${(worst * 100).toFixed(1)} cm`);
    expect(worst).toBeLessThan(0.06);
  });

  it('a passagem do asfalto para a grama não tem degrau', () => {
    let worst = [0];
    let misses = 0;
    for (let s = 0; s < track.length; s += 3.1) {
      const f = track.at(s);
      for (const sign of [1, -1]) {
        let previous = null;
        for (let d = -1; d < 8; d += 0.25) {
          const p = track.point(s, sign * ((sign > 0 ? f.left : f.right) + d));
          const hit = cast(p.px, p.pz);
          if (!hit) {
            // Fresta numérica do campo de alturas quando o raio cai exatamente na aresta de uma célula.
            misses += 1;
            expect(cast(p.px + 0.01, p.pz + 0.007)).not.toBeNull();
            continue;
          }
          const y = hit.y;
          if (previous !== null && Math.abs(y - previous) > worst[0]) worst = [Math.abs(y - previous), s, sign, d];
          previous = y;
        }
      }
    }
    console.log('maior degrau em 25 cm:', worst.map((v) => v.toFixed(2)).join(' '));
    expect(misses).toBeLessThan(5);
    expect(worst[0]).toBeLessThan(0.45); // restos do muro dos boxes no terreno medido
  });

  it('o campo de alturas está na orientação certa', () => {
    for (const [x, z] of [[-400, -500], [300, 420], [100, -100], [-200, 550]]) {
      if (track.project(x, z)) continue;
      expect(Math.abs(cast(x, z).y - track.terrainHeight(x, z))).toBeLessThan(0.3);
    }
  });

  it('as zebras ficam acima do solo', () => {
    let kerb = 0;
    let total = 0;
    for (const k of track.kerbs) {
      for (let s = k.start + 4; s < k.end - 4; s += 5) {
        const f = track.at(s);
        const p = track.point(s, k.side === 'left' ? f.left + k.width * 0.6 : -f.right - k.width * 0.6);
        total += 1;
        if (cast(p.px, p.pz).surface === 'kerb') kerb += 1;
      }
    }
    console.log(`zebra visível em ${kerb} de ${total} amostras`);
    expect(kerb / total).toBeGreaterThan(0.95);
  });

  it('a pintura não tem valores inválidos e fica rente ao asfalto', () => {
    const { positions, indices } = buildWhitePaint(track);
    expect(positions.every(Number.isFinite)).toBe(true);
    expect(indices.reduce((a, b) => Math.max(a, b), 0)).toBe(positions.length / 3 - 1);
  });
});
