/**
 * Orçamento de física: 22 massas de carro sobre uma malha do tamanho de Interlagos (4.309 m), com 4 raios de suspensão por carro.
 * É um ensaio de custo, não de pilotagem: a pista é um anel sintético e a "suspensão" é uma mola-amortecedor simples.
 * Uso: npm run bench
 */
import RAPIER from '@dimforge/rapier3d-compat';

const CARS = 22;
const LENGTH = 4309;
const WIDTH = 60; // pista + áreas de escape
const HZ = 120;

await RAPIER.init();

function ringMesh(stepAlong, stepAcross) {
  const n = Math.round(LENGTH / stepAlong);
  const m = Math.round(WIDTH / stepAcross);
  const R = LENGTH / (2 * Math.PI);
  const positions = new Float32Array(n * (m + 1) * 3);
  const indices = new Uint32Array(n * m * 6);
  let k = 0;
  for (let i = 0; i < n; i += 1) {
    const a = (i / n) * 2 * Math.PI;
    for (let j = 0; j <= m; j += 1) {
      const r = R - WIDTH / 2 + j * stepAcross;
      positions.set([Math.cos(a) * r, 28 * Math.sin(a) , Math.sin(a) * r], (i * (m + 1) + j) * 3);
      if (j === m) continue;
      const p = i * (m + 1) + j;
      const q = ((i + 1) % n) * (m + 1) + j;
      indices.set([p, p + 1, q, p + 1, q + 1, q], k);
      k += 6;
    }
  }
  return { positions, indices, R };
}

for (const [along, across] of [[4, 4], [2, 2], [1, 2]]) {
  const { positions, indices, R } = ringMesh(along, across);
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / HZ;
  const t0 = performance.now();
  world.createCollider(RAPIER.ColliderDesc.trimesh(positions, indices));
  const buildMs = performance.now() - t0;

  const cars = Array.from({ length: CARS }, (_, i) => {
    const a = (i * 8) / R;
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(Math.cos(a) * R, 28 * Math.sin(a) + 0.6, Math.sin(a) * R)
        .setRotation({ x: 0, y: Math.sin(-a / 2), z: 0, w: Math.cos(-a / 2) })
        .setCcdEnabled(true),
    );
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.9, 0.25, 2.6).setMass(800), body);
    return body;
  });

  const ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  const corners = [[-0.8, 1.8], [0.8, 1.8], [-0.8, -1.8], [0.8, -1.8]];
  const samples = [];
  let hits = 0;
  const steps = HZ * 10;
  for (let s = 0; s < steps; s += 1) {
    const t = performance.now();
    for (const body of cars) {
      const p = body.translation();
      const q = body.rotation();
      const cos = 1 - 2 * q.y * q.y;
      const sin = 2 * q.w * q.y;
      body.resetForces(false);
      body.resetTorques(false);
      for (const [cx, cz] of corners) {
        ray.origin = { x: p.x + cx * cos + cz * sin, y: p.y + 0.3, z: p.z - cx * sin + cz * cos };
        const hit = world.castRayAndGetNormal(ray, 1.5, true, undefined, undefined, undefined, body);
        if (!hit) continue;
        hits += 1;
        const point = { x: ray.origin.x, y: ray.origin.y - hit.timeOfImpact, z: ray.origin.z };
        const v = body.velocityAtPoint(point);
        const f = Math.max(0, (0.9 - hit.timeOfImpact) * 60000 - v.y * 4000);
        body.addForceAtPoint({ x: 0, y: f, z: 0 }, point, true);
      }
    }
    world.step();
    samples.push(performance.now() - t);
  }
  samples.splice(0, HZ); // descarta o aquecimento do JIT
  samples.sort((x, y) => x - y);
  const mean = samples.reduce((x, y) => x + y, 0) / samples.length;
  const p99 = samples[Math.floor(samples.length * 0.99)];
  console.log(
    `malha ${along}x${across} m | ${(indices.length / 3).toLocaleString('pt-BR')} triângulos | montagem ${buildMs.toFixed(0)} ms | ` +
      `média ${mean.toFixed(3)} ms/passo | p99 ${p99.toFixed(3)} ms | ${((mean * HZ) / 10).toFixed(1)}% de um núcleo a ${HZ} Hz | ` +
      `raios com contato ${((hits / (steps * CARS * 4)) * 100).toFixed(0)}%`,
  );
  world.free();
}
