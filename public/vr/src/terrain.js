// Terreno do mundo aberto: floresta, montanha, planalto com cachoeira, lago, vale do parque e campo de pouso.
import { THREE, world, smooth, lerp, clamp } from './core.js';

export const WATER_Y = 0;          // nível do lago
export const SIZE = 760;           // lado do mapa (m)
export const HALF = SIZE / 2;
const SEG = 256;                    // resolução da malha (≈3 m)
const STEP = SIZE / SEG;

// lugares do mapa (usados pelo terreno, mapa do pulso, sons e etapas futuras)
export const POI = {
  clareira: { x: 0, z: 0, r: 16, nome: 'Clareira dos Vaga-lumes' },
  lago: { x: 140, z: -30, r: 72, nome: 'Lago' },
  planalto: { x: 150, z: -150, r: 46, h: 30, nome: 'Planalto da Cachoeira' },
  cachoeira: { x: 146, z: -112, nome: 'Cachoeira' },
  montanha: { x: -70, z: -270, nome: 'Montanha' },
  parque: { x: -175, z: 70, r: 62, nome: 'Vale do Parque' },
  campo: { x: 40, z: 225, w: 26, l: 150, nome: 'Campo de Pouso' },
  torre: { x: 48, z: -16, nome: 'Torre' },
  cabana: { x: -55, z: 48, nome: 'Cabana' },
  ruinas: { x: -35, z: -105, nome: 'Ruínas' },
  rampa: { ax: 52, az: -196, bx: 118, bz: -166, nome: 'Subida do Planalto' },
  pier: { x: 0, z: 0, rot: 0, nome: 'Píer' },          // calculado: margem oeste do lago, de frente para a torre
  mirante: { x: 0, z: 0, nome: 'Mirante' },            // calculado: beira do paredão, ao lado da cachoeira
};
// riacho que corre pelo topo do planalto e despenca na cachoeira
export const STREAM = [[168, -178], [161, -160], [153, -142], [148, -126], [146, -104]];
const FLATS = [[POI.cabana.x, POI.cabana.z, 10], [POI.ruinas.x, POI.ruinas.z, 9]];
function segDist(x, z, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  const t = clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1);
  return [Math.hypot(x - ax - dx * t, z - az - dz * t), t];
}
export function polyDist(x, z, pts) {
  let best = 1e9;
  for (let i = 0; i < pts.length - 1; i++) { const [d] = segDist(x, z, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]); if (d < best) best = d; }
  return best;
}

function hills(x, z) {
  return 2.4 * Math.sin(x * 0.029) * Math.cos(z * 0.025) + 1.3 * Math.sin(x * 0.067 + z * 0.051)
    + 0.55 * Math.sin(x * 0.16 - z * 0.13) + 0.25 * Math.sin(x * 0.41 + z * 0.37);
}

/** Altura "ideal" (contínua). O jogo usa heightAt, que segue exatamente a malha desenhada. */
export function rawHeight(x, z) {
  let h = 4.5 + hills(x, z);
  // montanha ao norte
  const mx = (x - POI.montanha.x) / 150, mz = (z - POI.montanha.z) / 85;
  h += 105 * Math.exp(-(mx * mx + mz * mz)) * (1 + 0.18 * Math.sin(x * 0.045) * Math.cos(z * 0.06));
  // planalto com paredão de pedra (a cachoeira cai dele no lago)
  const P = POI.planalto, pd = Math.hypot(x - P.x, (z - P.z) * 0.82) + 2.5 * Math.sin(Math.atan2(z - P.z, x - P.x) * 5);
  const onTop = 1 - smooth(P.r - 5, P.r + 1.5, pd);
  h += P.h * onTop + 0.15 * hills(x * 3, z * 3) * (1 - smooth(P.r - 5, P.r, pd));
  // leito do riacho no topo (abre um entalhe na beira, por onde a água despenca)
  const sd = polyDist(x, z, STREAM);
  h -= 1.4 * (1 - smooth(1.2, 4.5, sd)) * smooth(0.2, 0.6, onTop + (sd < 6 ? 0.3 : 0));
  // rampa de terra subindo a encosta oeste do planalto
  const RP = POI.rampa, [rd, rt] = segDist(x, z, RP.ax, RP.az, RP.bx, RP.bz);
  if (rd < 9) {
    const h0 = 4.5 + hills(RP.ax, RP.az), h1 = 4.5 + hills(RP.bx, RP.bz) + P.h;
    const rh = lerp(h0, h1, smooth(0, 1, rt) * 0.35 + rt * 0.65);
    h = lerp(rh, h, smooth(2.6, 8, rd));
  }
  // lago com margem irregular
  const L = POI.lago, la = Math.atan2(z - L.z, x - L.x);
  const lr = L.r * (1 + 0.11 * Math.sin(la * 3 + 1) + 0.05 * Math.sin(la * 7));
  const ld = Math.hypot(x - L.x, z - L.z) / lr;
  const bottom = WATER_Y - 6 + 5.2 * ld * ld;
  h = lerp(h, Math.min(h, bottom), 1 - smooth(0.82, 1.08, ld));
  // áreas planas: clareira, vale do parque, pista do campo de pouso
  const C = POI.clareira, cd = Math.hypot(x - C.x, z - C.z);
  h = lerp(4.5 + hills(x, z) * 0.15, h, smooth(6, 20, cd));
  const K = POI.parque, kd = Math.hypot(x - K.x, z - K.z);
  h = lerp(5 + hills(x, z) * 0.1, h, smooth(K.r - 10, K.r + 15, kd));
  for (const [fx, fz, fr] of FLATS) { const fd = Math.hypot(x - fx, z - fz); if (fd < fr + 12) h = lerp(4.5 + hills(fx, fz), h, smooth(fr, fr + 12, fd)); }
  const TW = POI.torre, td = Math.hypot(x - TW.x, z - TW.z);
  h = lerp(4.6 + hills(TW.x, TW.z) * 0.2, h, smooth(9, 22, td));
  const A = POI.campo, ax = Math.abs(x - A.x) - A.w / 2, az = Math.abs(z - A.z) - A.l / 2;
  h = lerp(5.5, h, smooth(0, 14, Math.max(ax, az)));
  // borda do mundo: morros que fecham o horizonte
  const r = Math.hypot(x, z);
  h += smooth(HALF - 60, HALF - 5, r) * 45;
  return h;
}

// grade de alturas (a mesma da malha)
const N = SEG + 1;
export const grid = new Float32Array(N * N);
for (let iz = 0; iz < N; iz++) for (let ix = 0; ix < N; ix++) grid[iz * N + ix] = rawHeight(ix * STEP - HALF, iz * STEP - HALF);

// onde o paredão do planalto encontra o lago: ali cai a cachoeira
{
  const W = POI.cachoeira;
  for (let z = POI.lago.z; z > POI.planalto.z; z -= 0.5) if (rawHeight(W.x, z) > WATER_Y + 10) { W.z = z + 0.5; break; }
  W.top = rawHeight(W.x, W.z - 7);
  // píer: da margem oeste do lago em direção ao meio
  const L = POI.lago, dx = POI.torre.x - L.x, dz = POI.torre.z - L.z, dl = Math.hypot(dx, dz), ux = dx / dl, uz = dz / dl;
  for (let r = 30; r < 120; r += 0.5) if (rawHeight(L.x + ux * r, L.z + uz * r) > WATER_Y + 0.25) { POI.pier.sx = L.x + ux * r; POI.pier.sz = L.z + uz * r; break; }
  POI.pier.x = POI.pier.sx - ux * 7; POI.pier.z = POI.pier.sz - uz * 7; POI.pier.rot = Math.atan2(-ux, -uz);
  POI.pier.ux = -ux; POI.pier.uz = -uz;
  // mirante: na beira do paredão, 11 m a oeste da queda
  const mx = W.x - 11; let mz = POI.planalto.z;
  for (let z = POI.planalto.z; z < W.z + 10; z += 0.25) if (rawHeight(mx, z) < W.top - 2) { mz = z; break; }
  POI.mirante.x = mx; POI.mirante.z = mz - 1; POI.mirante.y = rawHeight(mx, mz - 4) + 0.15;
}

// ---------------------------------------------------------------- trilhas de terra (pintadas num mapa: sem árvores, sem capim, passos na terra)
export const TRAILS = [
  [[0, 0], [18, -4], [34, -14], [43, -15]],
  [[54, -13], [64, -16], [POI.pier.sx, POI.pier.sz]],
  [[0, 0], [-6, -30], [-22, -62], [-30, -92], [-35, -105], [-48, -140], [-58, -170]],
  [[0, 0], [-18, 14], [-38, 34], [-55, 48], [-90, 60], [-125, 66], [-150, 70]],
  [[0, 0], [10, 30], [22, 70], [30, 110], [38, 150]],
  [[48, -9], [60, -60], [58, -110], [54, -160], [POI.rampa.ax, POI.rampa.az], [POI.rampa.bx, POI.rampa.bz], [150, -150], [POI.mirante.x, POI.mirante.z - 4]],
];
const TPX = 1024, trailData = new Uint8Array(TPX * TPX);
{
  const k = TPX / SIZE;
  for (const line of TRAILS) for (let i = 0; i < line.length - 1; i++) {
    const [ax, az] = line[i], [bx, bz] = line[i + 1];
    const x0 = Math.floor((Math.min(ax, bx) - 3 + HALF) * k), x1 = Math.ceil((Math.max(ax, bx) + 3 + HALF) * k);
    const z0 = Math.floor((Math.min(az, bz) - 3 + HALF) * k), z1 = Math.ceil((Math.max(az, bz) + 3 + HALF) * k);
    for (let j = Math.max(0, z0); j <= Math.min(TPX - 1, z1); j++) for (let ii = Math.max(0, x0); ii <= Math.min(TPX - 1, x1); ii++) {
      const x = ii / k - HALF, z = j / k - HALF, [d] = segDist(x, z, ax, az, bx, bz);
      const wob = 0.25 * Math.sin(x * 0.7 + z * 0.4) + 0.2 * Math.sin(x * 1.9 - z * 1.3);
      const v = Math.round(255 * (1 - smooth(0.55 + wob, 1.35 + wob, d)));
      if (v > trailData[j * TPX + ii]) trailData[j * TPX + ii] = v;
    }
  }
}
export const trailTex = new THREE.DataTexture(trailData, TPX, TPX, THREE.RedFormat);
trailTex.magFilter = trailTex.minFilter = THREE.LinearFilter; trailTex.needsUpdate = true;
/** 0 = mato, 1 = meio da trilha. */
export function trailAt(x, z) {
  const i = Math.floor((x + HALF) / SIZE * TPX), j = Math.floor((z + HALF) / SIZE * TPX);
  if (i < 0 || j < 0 || i >= TPX || j >= TPX) return 0;
  return trailData[j * TPX + i] / 255;
}

/** Altura exata do chão desenhado (interpola os mesmos triângulos da malha). */
export function heightAt(x, z) {
  const fx = clamp((x + HALF) / STEP, 0, SEG - 1e-4), fz = clamp((z + HALF) / STEP, 0, SEG - 1e-4);
  const ix = Math.floor(fx), iz = Math.floor(fz), u = fx - ix, v = fz - iz;
  const a = grid[iz * N + ix], d = grid[iz * N + ix + 1], b = grid[(iz + 1) * N + ix], c = grid[(iz + 1) * N + ix + 1];
  return u + v <= 1 ? a + (d - a) * u + (b - a) * v : c + (b - c) * (1 - u) + (d - c) * (1 - v);
}
export function slopeAt(x, z) {
  const e = 1.5;
  return Math.hypot(heightAt(x + e, z) - heightAt(x - e, z), heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
}
/** Tipo de chão para os passos: grama, terra, pedra, areia, água. */
export function surfaceAt(x, z) {
  const h = heightAt(x, z);
  if (h < WATER_Y - 0.15) return 'agua';
  if (h < WATER_Y + 1.0) return 'terra';
  if (trailAt(x, z) > 0.4) return 'terra';
  if (slopeAt(x, z) > 0.75) return 'pedra';
  const n = Math.sin(x * 0.21) * Math.cos(z * 0.17) + 0.5 * Math.sin(x * 0.53 + z * 0.41);
  return n > -0.1 || Math.hypot(x, z) < 18 ? 'grama' : 'terra';
}
export function regionAt(x, z) {
  if (Math.hypot(x - POI.lago.x, z - POI.lago.z) < POI.lago.r + 15) return 'lago';
  if (heightAt(x, z) > 24) return 'alto';
  if (Math.hypot(x - POI.parque.x, z - POI.parque.z) < POI.parque.r) return 'vale';
  return 'floresta';
}

// ---------------------------------------------------------------- malha e material
export function buildTerrain(T, canopy) {
  const pos = new Float32Array(N * N * 3), nor = new Float32Array(N * N * 3), uv = new Float32Array(N * N * 2);
  for (let iz = 0; iz < N; iz++) for (let ix = 0; ix < N; ix++) {
    const i = iz * N + ix, x = ix * STEP - HALF, z = iz * STEP - HALF;
    pos.set([x, grid[i], z], i * 3);
    const hl = grid[iz * N + Math.max(ix - 1, 0)], hr = grid[iz * N + Math.min(ix + 1, SEG)];
    const hd = grid[Math.max(iz - 1, 0) * N + ix], hu = grid[Math.min(iz + 1, SEG) * N + ix];
    const n = new THREE.Vector3(hl - hr, 2 * STEP, hd - hu).normalize();
    nor.set([n.x, n.y, n.z], i * 3);
    uv.set([x / 4.2, z / 4.2], i * 2);
  }
  const idx = new Uint32Array(SEG * SEG * 6); let k = 0;
  for (let iz = 0; iz < SEG; iz++) for (let ix = 0; ix < SEG; ix++) {
    const a = iz * N + ix, d = a + 1, b = a + N, c = b + 1;
    idx.set([a, b, d, b, c, d], k); k += 6;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeBoundingSphere();

  T.dirt.repeat.set(1, 1); T.dirtN.repeat.set(1, 1);
  const mat = new THREE.MeshPhongMaterial({ map: T.dirt, normalMap: T.dirtN, normalScale: new THREE.Vector2(1.2, 1.2), shininess: 3, specular: 0x111111 });
  if (T.rockMap) { T.rockMap.wrapS = T.rockMap.wrapT = THREE.RepeatWrapping; T.rockMap.needsUpdate = true; }
  const uniforms = { uGrass: { value: T.grass }, uWet: { value: 0 }, uCanopy: { value: canopy }, uRock: { value: T.rockMap || T.dirt }, uTrail: { value: trailTex }, uFallP: { value: new THREE.Vector3(POI.cachoeira.x, WATER_Y, POI.cachoeira.z) } };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = 'varying vec3 vWP; varying float vUp; varying vec3 vNw;\n' + sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n vWP = (modelMatrix*vec4(transformed,1.0)).xyz; vUp = normal.y; vNw = normal;');
    sh.fragmentShader = 'varying vec3 vWP; varying float vUp; varying vec3 vNw; uniform sampler2D uGrass, uCanopy, uRock, uTrail; uniform float uWet; uniform vec3 uFallP;\n' + sh.fragmentShader
      .replace('#include <map_fragment>', `
        vec2 wp = vWP.xz;
        float n = sin(wp.x*0.21)*cos(wp.y*0.17) + 0.5*sin(wp.x*0.53+wp.y*0.41) + 0.25*sin(wp.x*1.3-wp.y*1.1);
        float clearing = 1.0 - smoothstep(9.0, 20.0, length(wp));
        float g = clamp(smoothstep(-0.2, 0.6, n)*0.55 + clearing*0.6, 0.0, 1.0);
        vec3 grassC = texture2D(uGrass, vMapUv*1.3).rgb * 0.8;
        vec3 dirtC = texture2D(map, vMapUv).rgb * vec3(0.85, 0.82, 0.78);
        vec3 col = mix(dirtC, grassC, g);
        // pedra nas encostas íngremes (textura projetada na parede, sem esticar)
        float rock = 1.0 - smoothstep(0.62, 0.8, vUp);
        // rocha de verdade: textura fotográfica projetada nos três eixos (não estica na parede)
        vec3 bw = pow(abs(normalize(vNw)), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
        vec3 rk = texture2D(uRock, vWP.zy*0.09).rgb*bw.x + texture2D(uRock, vWP.xz*0.09).rgb*bw.y + texture2D(uRock, vWP.xy*0.09).rgb*bw.z;
        vec3 rk2 = texture2D(uRock, vec2(vWP.x*0.023 + vWP.z*0.017, vWP.y*0.031)).rgb; // manchas grandes
        float rl = dot(rk, vec3(0.33));
        float strata = 0.82 + 0.18*sin(vWP.y*1.9 + n*1.5) + 0.08*sin(vWP.y*5.3 + vWP.x*0.2);       // camadas da rocha
        float crack = smoothstep(0.92, 1.0, abs(sin((vWP.x + vWP.z)*0.7 + sin(vWP.y*0.35)*2.0 + n)));    // fendas verticais
        vec3 rockC = rk * (0.7 + 0.6*dot(rk2, vec3(0.33))) * strata * vec3(1.0, 0.97, 0.93) * 1.15;
        rockC *= 1.0 - crack*0.55;
        float ledge = smoothstep(0.35, 0.65, vUp) * smoothstep(0.1, 0.6, n + 0.4*sin(vWP.y*0.8));       // musgo nas saliências
        rockC = mix(rockC, vec3(0.11, 0.15, 0.07)*(0.7 + rl), ledge*0.75);
        float spray = 1.0 - smoothstep(6.0, 26.0, length(vWP.xz - uFallP.xz));                       // molhado perto da cachoeira
        rockC *= 1.0 - 0.35*spray; rockC = mix(rockC, vec3(0.08,0.13,0.07), spray*smoothstep(0.0, 0.3, n)*0.5);
        float trail = texture2D(uTrail, (vWP.xz + ${HALF.toFixed(1)}) / ${(HALF * 2).toFixed(1)}).r * (1.0 - rock);
        col = mix(col, dirtC * vec3(1.05, 0.95, 0.82) * (0.85 + 0.3*n), trail * 0.92);            // trilha de terra batida
        col = mix(col, rockC, rock);
        // areia e lama na beira do lago; fundo do lago escuro
        float shore = 1.0 - smoothstep(${(WATER_Y + 0.3).toFixed(2)}, ${(WATER_Y + 1.6).toFixed(2)}, vWP.y);
        col = mix(col, vec3(0.36, 0.32, 0.26)*(0.7+0.6*rl), shore*(1.0-rock));
        col *= mix(1.0, 0.45, 1.0 - smoothstep(${(WATER_Y - 4).toFixed(1)}, ${(WATER_Y).toFixed(1)}, vWP.y));
        col *= 1.0 - 0.35*uWet; // chão molhado fica mais escuro
        float cano = texture2D(uCanopy, (vWP.xz + ${HALF.toFixed(1)}) / ${(HALF * 2).toFixed(1)}).r;
        col *= 1.0 - 0.4*clamp(cano, 0.0, 1.0); // sombra das copas
        diffuseColor.rgb *= col;`)
      .replace('#include <specularmap_fragment>', '#include <specularmap_fragment>\n specularStrength = 0.2 + uWet*2.5 + (1.0 - smoothstep(6.0, 22.0, length(vWP.xz - uFallP.xz)))*(1.0 - smoothstep(0.62, 0.8, vUp))*1.5;');
  };
  const mesh = new THREE.Mesh(geo, mat); mesh.receiveShadow = true;
  world.add(mesh);
  return { mesh, uniforms };
}

// ---------------------------------------------------------------- imagem do mapa (para o mapa do pulso)
export function mapImage(px = 256) {
  const c = document.createElement('canvas'); c.width = c.height = px; const g = c.getContext('2d');
  const img = g.createImageData(px, px);
  for (let j = 0; j < px; j++) for (let i = 0; i < px; i++) {
    const x = (i / px) * SIZE - HALF, z = (j / px) * SIZE - HALF, h = heightAt(x, z);
    const s = clamp(slopeAt(x, z), 0, 1.5), shade = 0.75 + 0.25 * clamp((heightAt(x - 3, z - 3) - h) * 0.5, -1, 1);
    let r, gg, b;
    if (h < WATER_Y) { const d = clamp((WATER_Y - h) / 6, 0, 1); r = 40 - 20 * d; gg = 90 - 40 * d; b = 130 - 40 * d; }
    else if (s > 0.75) { r = gg = b = 120 + h; }
    else { const t = clamp(h / 90, 0, 1); r = 60 + 120 * t; gg = 95 + 80 * t; b = 55 + 120 * t; }
    const o = (j * px + i) * 4;
    img.data[o] = r * shade; img.data[o + 1] = gg * shade; img.data[o + 2] = b * shade; img.data[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}
export const toMap = (x, z, px) => [((x + HALF) / SIZE) * px, ((z + HALF) / SIZE) * px];
