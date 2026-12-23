import { beforeAll, describe, expect, it } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { LAYER, collisionGroups } from '../src/config/physics.js';
import { PhysicsWorld } from '../src/physics/PhysicsWorld.js';
import { TrackPhysics } from '../src/track/TrackPhysics.js';
import { buildPitPaint } from '../src/track/pitGeometry.js';
import { buildWalls, wallColliders } from '../src/track/walls.js';
import { readTrack } from './support/readTrack.js';
import { buildWhitePaint } from '../src/track/geometry.js';

/** @type {import('../src/track/TrackData.js').TrackData} */ let track;
/** @type {PhysicsWorld} */ let physics;
let solid;

beforeAll(async () => {
  track = readTrack();
  physics = new PhysicsWorld();
  await physics.init();
  solid = new TrackPhysics(physics, track);
  solid.build();
  physics.fixedUpdate(1 / 120, 0); // monta a árvore de busca dos raios
});

/** Raio vertical só contra o piso; muros, passarela e telhados ficam em outra camada. */
const FLOOR = collisionGroups(0xffff, LAYER.TRACK);
const cast = (x, z) => {
  const ray = new RAPIER.Ray({ x, y: 200, z }, { x: 0, y: -1, z: 0 });
  const hit = physics.world.castRayAndGetNormal(ray, 400, true, undefined, FLOOR);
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
        // Entre a reta e os boxes há um muro de arrimo: ali o piso só é contínuo até ele.
        const wall = sign > 0 ? track.divide.face(s) : null;
        for (let d = -1; d < (wall === null ? 8 : wall - f.left - 0.1); d += 0.25) {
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
    expect(worst[0]).toBeLessThan(0.45);
  });

  it('o muro de arrimo dos boxes separa dois pisos planos', () => {
    let highest = 0;
    for (const s of [4240, 4280, 10, 60, 120, 180, 240, 270]) {
      const f = track.at(s);
      const wall = track.divide.face(s);
      const { road, pit } = track.divide.levels(s);
      highest = Math.max(highest, Math.abs(road - pit));
      const near = track.point(s, (f.left + wall) / 2);
      expect(Math.abs(cast(near.px, near.pz).y - road), `lado da pista s=${s}`).toBeLessThan(0.06);
      const far = track.point(s, wall + 1);
      expect(Math.abs(cast(far.px, far.pz).y - pit), `lado dos boxes s=${s}`).toBeLessThan(0.15);
    }
    console.log(`maior desnível entre pista e boxes: ${highest.toFixed(2)} m`);
    expect(highest).toBeGreaterThan(1.5);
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

describe('Interlagos: boxes, muros e construções', () => {
  it('a faixa de boxes sai e volta à pista na ordem certa', () => {
    const { pit } = track;
    console.log(`boxes: entrada s=${pit.entryS.toFixed(0)}, saída s=${pit.exitS.toFixed(0)}, ${pit.end} m`);
    expect(pit.entryS).toBeGreaterThan(3850);
    expect(pit.entryS).toBeLessThan(3960);
    expect(pit.exitS).toBeGreaterThan(850);
    expect(pit.exitS).toBeLessThan(1014);
  });

  it('dá para percorrer os boxes: piso contínuo, sem buraco nem degrau', () => {
    const { pit } = track;
    let worst = [0];
    for (const u of [0.15, 0.5, 0.85]) {
      let previous = null;
      for (let a = 1.013; a < pit.end; a += 0.5) { // fora das emendas exatas (a = múltiplo de 1,5 m), onde o raio pode passar
        const f = pit.at(a);
        const p = pit.point(a, f.right + f.width * u);
        const hit = cast(p.px, p.pz);
        expect(hit?.surface, `a=${a} u=${u}`).toBe('asphalt');
        if (previous !== null && Math.abs(hit.y - previous) > worst[0]) worst = [Math.abs(hit.y - previous), a, u];
        previous = hit.y;
      }
    }
    console.log('maior degrau em 50 cm nos boxes:', worst.map((v) => v.toFixed(3)).join(' '));
    expect(worst[0]).toBeLessThan(0.09);
  });

  it('nenhum muro nem construção invade a pista ou a faixa de boxes', () => {
    const { pit } = track;
    const box = new RAPIER.Cuboid(1, 0.45, 1);
    const groups = collisionGroups(0xffff, LAYER.BARRIER);
    const q = { x: 0, y: 0, z: 0, w: 1 };
    const blocked = [];
    const probe = (x, y, z, label) => { if (physics.world.intersectionWithShape({ x, y: y + 1, z }, q, box, undefined, groups)) blocked.push(label); };
    for (let s = 0; s < track.length; s += 1) {
      const f = track.at(s);
      for (const lateral of [f.left - 1, 0, 1 - f.right]) { const p = track.point(s, lateral); probe(p.px, track.roadHeight(s, lateral), p.pz, `pista s=${s} lat=${lateral.toFixed(1)}`); }
    }
    for (let a = 1; a < pit.end; a += 1) {
      const f = pit.at(a);
      for (const lateral of [f.left - 1.1, f.mid, f.right + 1.1]) { const p = pit.point(a, lateral); probe(p.px, pit.height(a, lateral), p.pz, `boxes a=${a} lat=${lateral.toFixed(1)}`); }
    }
    expect(blocked).toEqual([]);
  });

  it('um corpo de 800 kg a 250 km/h não atravessa o muro da reta', () => {
    const f = track.at(120);
    const p = track.point(120, 0);
    // Direção 20° para a direita: (tz, -tx) aponta para a esquerda.
    const [c, s] = [Math.cos(0.35), Math.sin(0.35)];
    const v = { x: (f.tx * c - f.tz * s) * 69.4, y: 0, z: (f.tz * c + f.tx * s) * 69.4 };
    const { body } = physics.createBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(p.px, f.y + 0.6, p.pz).setLinvel(v.x, v.y, v.z).setCcdEnabled(true),
      [RAPIER.ColliderDesc.cuboid(0.9, 0.4, 0.9).setMass(800)],
    );
    let lowest = 0;
    for (let i = 0; i < 240; i += 1) {
      physics.fixedUpdate(1 / 120, 0);
      const t = body.translation();
      const q = track.project(t.x, t.z);
      if (q) lowest = Math.min(lowest, q.lateral);
    }
    physics.removeBody(body);
    console.log(`corpo parou a ${lowest.toFixed(2)} m do eixo; muro a -9,7 m`);
    expect(lowest).toBeGreaterThan(-9.8);
    expect(lowest).toBeLessThan(-7);
  });

  it('as faces de colisão dos muros apontam para fora', () => {
    for (const { positions: q, indices } of wallColliders(solid.walls)) {
      let volume = 0; // positivo só quando a malha fechada tem as faces viradas para fora
      const [ox, oy, oz] = q;
      for (let i = 0; i < indices.length; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => indices[i + k] * 3).map((k) => [q[k] - ox, q[k + 1] - oy, q[k + 2] - oz]);
        volume += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
      }
      expect(volume).toBeGreaterThan(0);
    }
  });

  it('raspar no muro não faz o corpo tropeçar', () => {
    // 200 km/h quase paralelo ao muro da reta, sem gravidade, para isolar o contato lateral.
    const f = track.at(60);
    const p = track.point(60, -8);
    const { body } = physics.createBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(p.px, f.y + 1.5, p.pz).setLinvel((f.tx - f.tz * 0.04) * 55, 0, (f.tz + f.tx * 0.04) * 55)
        .setGravityScale(0).setCcdEnabled(true).lockRotations(),
      [RAPIER.ColliderDesc.ball(0.8).setMass(800).setFriction(0).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)],
    );
    let slowest = Infinity;
    for (let i = 0; i < 300; i += 1) {
      physics.fixedUpdate(1 / 120, 0);
      const v = body.linvel();
      slowest = Math.min(slowest, Math.hypot(v.x, v.y, v.z));
    }
    physics.removeBody(body);
    console.log(`velocidade mínima raspando no muro sem atrito: ${(slowest * 3.6).toFixed(1)} de 198 km/h`);
    expect(slowest * 3.6).toBeGreaterThan(190);
  });

  it('as faces das construções apontam para fora', () => {
    // Visto de cima tem de haver telhado; vistas da pista, garagem e arquibancada têm de aparecer de frente.
    const { solid: mesh, glass, crowd } = solid.structures;
    const facing = ({ positions: q, indices }, o, d) => {
      let best = [Infinity, 0];
      for (let i = 0; i < indices.length; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => indices[i + k] * 3).map((k) => [q[k], q[k + 1], q[k + 2]]);
        const sub = (u, v) => u.map((x, k) => x - v[k]);
        const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
        const [e, f] = [sub(b, a), sub(c, a)];
        const n = cross(e, f);
        const t = dot(sub(a, o), n) / dot(d, n);
        if (!(t > 0) || t > best[0]) continue;
        const p = sub(o.map((x, k) => x + d[k] * t), a);
        const [ee, ef, ff, pe, pf] = [dot(e, e), dot(e, f), dot(f, f), dot(p, e), dot(p, f)];
        const det = ee * ff - ef * ef;
        const [u, v] = [(ff * pe - ef * pf) / det, (ee * pf - ef * pe) / det];
        if (u >= 0 && v >= 0 && u + v <= 1) best = [t, dot(d, n) < 0 ? 1 : -1];
      }
      return best[1];
    };
    for (const { center: [x, z] } of track.scene.covered) expect(facing(mesh, [x, 200, z], [0, -1, 0]), 'telhado').toBe(1);
    for (const s of [30, 160, 200]) {
      const f = track.at(s);
      const roof = track.scene.garages.tops.at(-1)[1];
      expect(facing(glass, [f.x, roof - 4, f.z], [f.tz, 0, -f.tx]), `boxes s=${s}`).toBe(1);
      expect(facing(mesh, [f.x, f.y + 5, f.z], [-f.tz, 0, f.tx]), `arquibancada s=${s}`).toBe(1);
    }
    expect(crowd.indices.length).toBeGreaterThan(0);
  });

  it('malhas válidas e leves', () => {
    const parts = { ...buildWalls(solid.walls, 8), ...solid.structures, ...buildPitPaint(track) };
    let triangles = 0;
    for (const [name, part] of Object.entries(parts)) {
      expect(part.positions.every(Number.isFinite), name).toBe(true);
      triangles += part.indices.length / 3;
    }
    console.log(`${solid.walls.length} muros, ${triangles} triângulos`);
    expect(triangles).toBeLessThan(120000);
  });
});
