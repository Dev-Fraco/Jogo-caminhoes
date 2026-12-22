import { NOISE_GLSL } from './common.glsl.js';
/**
 * Astro inteiro num quadro voltado para a câmera, por interseção exata de raio com o elipsoide.
 * Espaço: eixos do corpo em raios equatoriais, com Z esticado por a/b (ali o elipsoide é uma esfera unitária).
 */
export const ballVertex = /* glsl */`
varying vec3 vRay;
void main() {
  vRay = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(vRay, 1.0);
}`;
export const ballFragment = /* glsl */`
precision highp float;
varying vec3 vRay;
uniform sampler2D uMap, uRing;
uniform mat3 uToFixed;
uniform vec3 uCam, uSun, uHaze;        // uCam em raios, sem esticar; uSun = direção do Sol
uniform float uC, uStretch, uFlat, uSunE, uTone, uRadiusM, uTexel, uHazeH, uTime, uGlossy;
uniform vec2 uRingR;                   // raio interno e externo dos anéis, em raios
uniform vec3 uRingTone;
uniform vec4 uShade[SHADERS];          // astros que podem fazer sombra: xyz em raios, w = raio
uniform float uSunR;                   // raio aparente da estrela (rad)
uniform vec3 uSunTint;                 // cor da luz da estrela, relativa à do Sol
${NOISE_GLSL}
#ifdef PROCEDURAL
// Exoplanetas: ninguém viu a superfície de nenhum. Cor e desenho são inventados a partir do tamanho e da temperatura.
uniform vec3 uDark, uMid, uLight;
uniform float uSeed, uGlow;
float fbm(vec3 q, float foot) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 6; i++) { s += a * (1.0 - smoothstep(0.35, 1.0, foot)) * (vnoise(q, 4096.0) - 0.5); q = q * 2.07 + 13.7; foot *= 2.07; a *= 0.52; }
  return s + 0.5;
}
/** Cor em torno de 1 e brilho próprio (rocha derretida, gás quente). */
vec3 invent(vec3 p, float foot, out vec3 glow) {
  vec3 q = p * 2.2 + uSeed * 57.0 + 20.0; float f = foot * 2.2;
  glow = vec3(0.0);
#ifdef CLOUDY
  float drift = fbm(q * vec3(1.0, 1.0, 2.0), f) - 0.5;
  float band = vnoise(vec3(p.z * (5.0 + 6.0 * uSeed) + drift * 1.6 + 40.0, uSeed * 90.0, 3.5), 4096.0), fine = vnoise(vec3(p.z * 21.0 + drift * 3.0 + 80.0, uSeed * 33.0, 8.5), 4096.0);
  glow = vec3(1.0, 0.22, 0.05) * uGlow * (0.6 + 0.8 * band);
  return mix(mix(uDark, uMid, smoothstep(0.2, 0.6, band)), uLight, smoothstep(0.55, 0.95, band * 0.8 + fine * 0.3)) * (0.94 + 0.24 * drift);
#else
  float land = fbm(q, f), low = fbm(q * 0.6 + 31.0, f * 0.6), fine = fbm(q * 5.0, f * 5.0);
  vec3 c = mix(uDark, uMid, smoothstep(0.38, 0.55, low * 0.7 + land * 0.3));
  c = mix(c, uLight, smoothstep(0.55, 0.68, land)) * (0.72 + 0.56 * fine);
  float crack = 1.0 - smoothstep(0.0, 0.045 + f * 0.05, abs(fbm(q * 2.6 + 5.0, f * 2.6) - 0.5)), sea = smoothstep(0.47, 0.40, low);
  glow = vec3(1.0, 0.20, 0.025) * uGlow * (crack * 1.2 + sea * (0.7 + 1.4 * fine));
  return c;
#endif
}
#endif

vec4 sampleMap(vec2 uv) {
  vec2 a = vec2(uv.x, fract(uv.x + 0.5));
  vec2 dx = vec2(abs(dFdx(a.x)) < abs(dFdx(a.y)) ? dFdx(a.x) : dFdx(a.y), dFdx(uv.y));
  vec2 dy = vec2(abs(dFdy(a.x)) < abs(dFdy(a.y)) ? dFdy(a.x) : dFdy(a.y), dFdy(uv.y));
  return textureGrad(uMap, uv, dx, dy);
}
/** Fração do Sol visível a partir de p, com penumbra. */
float eclipse(vec3 p) {
  float lit = 1.0;
  for (int i = 0; i < SHADERS; i++) {
    vec4 s = uShade[i];
    if (s.w <= 0.0) continue;
    vec3 to = s.xyz - p;
    float along = dot(to, uSun);
    if (along <= 0.0) continue;
    float off = length(to - uSun * along), pen = max(1e-6, along * uSunR);
    lit *= mix(1.0, smoothstep(s.w - pen, s.w + pen, off), min(1.0, (s.w * s.w) / (pen * pen)));
  }
  return lit;
}
vec3 bump(vec3 n, vec3 pos, float h) {
  vec3 dx = dFdx(pos), dy = dFdy(pos), r1 = cross(dy, n), r2 = cross(n, dx);
  float det = dot(dx, r1);
  if (abs(det) < 1e-30) return n;
  return normalize(abs(det) * n - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2));
}
/** Crateras em malha 3D: uma por célula, folgada para não cruzar a borda. Procedural. */
float crater(vec3 q) {
  vec3 i = floor(q), f = q - i;
  float k = hash31(i + 7.3), R = 0.12 + 0.12 * hash31(i + 21.7);
  if (k < 0.45) return 0.0;
  float d = length(f - vec3(0.5) - 0.18 * (vec3(k, hash31(i + 3.1), hash31(i + 11.9)) - 0.5)) / R;
  return R * (smoothstep(1.7, 1.0, d) * 0.10 - smoothstep(1.05, 0.35, d) * 0.19);
}
#ifdef HAS_RINGS
vec4 ringAt(float r, float width) {
  float x = (r - uRingR.x) / (uRingR.y - uRingR.x);
  if (x < 0.0 || x > 1.0) return vec4(0.0);
  float g = width / (uRingR.y - uRingR.x);
  vec4 c = textureGrad(uRing, vec2(x, 0.5), vec2(g, 0.0), vec2(0.0));
  // Abaixo da resolução do perfil medido, ondulações procedurais.
  float fine = 0.0, cell = 3.0e-4;
  for (int i = 0; i < 4; i++) { fine += (vnoise(vec3(r / cell, 4.5, 9.5), 1048576.0) - 0.5) * (1.0 - smoothstep(0.3, 1.0, width / cell)); cell *= 0.3; }
  c.a = clamp(c.a * (1.0 + 0.45 * fine), 0.0, 1.0);
  return c;
}
#endif

void main() {
  vec3 ray = normalize(uToFixed * vRay);
  vec3 S = vec3(1.0, 1.0, uStretch), o = uCam * S, dir = ray * S;
  float k = length(dir); dir /= k;
  float b = dot(o, dir);
  vec3 L = o - dir * b;                         // ponto do raio mais próximo do centro
  float q = length(L), disc = uC > 8.0 ? 1.0 - q * q : b * b - uC;
  float aa = max(1e-7, length(vec2(dFdx(q), dFdy(q))));
  float cover = b < 0.0 || uC < 0.0 ? clamp((1.0 - q) / aa + 0.5, 0.0, 1.0) : 0.0;
  float t = uC / (-b + sqrt(max(0.0, disc)));
  vec3 e = normalize(o + dir * t), p = e / S;   // ponto na superfície
  vec3 up = normalize(e * S), V = -ray;
  vec3 pos = p * uRadiusM;
  float foot = max(length(dFdx(p)), length(dFdy(p))) * uRadiusM;
  float muSun = dot(up, uSun), mu = max(0.0, dot(up, V)), mu0 = max(0.0, muSun);
  vec2 uv = vec2(atan(p.y, p.x) * 0.15915494 + 0.5, atan(up.z, length(up.xy)) * 0.31830989 + 0.5);
  float shade = eclipse(p);

#ifdef CLOUDY
  // Topo de nuvens. Abaixo da resolução do mapa, faixas e redemoinhos procedurais arrastados pelo vento zonal.
  float amp = 1.0 - smoothstep(uTexel * 0.15, uTexel * 1.1, foot);
  vec3 swirl = vec3(0.0);
  if (amp > 0.0) {
    float c0 = uRadiusM / 55.0;
    vec3 n1 = vec3(vnoise(pos / c0 * vec3(1.0, 1.0, 2.6), 100000.0), vnoise(pos / c0 * vec3(1.0, 1.0, 2.6) + 31.7, 100000.0), 0.0) - vec3(0.5, 0.5, 0.0);
    vec3 warp = pos + (n1.x * cross(up, vec3(0.0, 0.0, 1.0)) + n1.y * up.zxy * 0.4) * c0 * 1.1;
    float sum = 0.0, w = 1.0, cell = c0 * 0.55;
    for (int i = 0; i < OCTAVES; i++) {
      float vis = 1.0 - smoothstep(0.25, 0.9, foot / cell);
      sum += w * vis * (vnoise(warp / cell * vec3(1.0, 1.0, 3.2), 100000.0) - 0.5);
      warp += (sum * cell * 0.7) * up.yzx; cell *= 0.46; w *= 0.66;
    }
    swirl = vec3(sum) * amp;
    uv.y += swirl.x * 0.0022; uv.x += n1.x * amp * 0.0012;
  }
#ifdef PROCEDURAL
  vec3 glow, albedo = invent(normalize(p + swirl.x * 0.004), foot / uRadiusM, glow) * uTone * (1.0 + swirl.x * 0.34);
#else
  vec3 albedo = sampleMap(uv).rgb * uTone * (1.0 + swirl.x * 0.34);
#endif
  // Minnaert: escurecimento de borda de atmosferas espessas.
  float wrap = smoothstep(-0.04, 0.10, muSun + 0.02);
  vec3 color = albedo * uSunE * 0.3183 * pow(max(1e-4, mu0), 0.92) * pow(max(0.04, mu), -0.08) * wrap * 1.15;
  color = mix(color, uHaze * uSunE * 0.3183 * uTone * 0.5 * mu0, pow(1.0 - mu, 5.0) * 0.55);
#else
#ifdef PROCEDURAL
  vec3 glow, albedo = invent(p, foot / uRadiusM, glow) * uTone;
#else
  vec3 albedo = sampleMap(uv).rgb * uTone;
#endif
  vec3 N = up;
  float cell = uTexel * 14.0, h = 0.0, amp = 1.0;
  for (int i = 0; i < OCTAVES; i++) {
    float vis = 1.0 - smoothstep(0.05, 0.22, foot / cell);
    if (vis > 0.0) {
      vec3 c = pos / cell;
      h += vis * cell * (crater(c) * uGlossy + (vnoise(c * 2.3, 65536.0) - 0.5) * 0.045 + (vnoise(c * 5.1, 65536.0) - 0.5) * 0.02);
    }
    cell *= 0.41;
  }
  N = bump(N, ray * (t / k) * uRadiusM, h);
  albedo *= 1.0 + clamp(h / (uTexel * 6.0), -0.12, 0.12);
  float nl = max(0.0, dot(N, uSun)), nv = max(0.0, dot(N, V));
  // Entre poeira escura (Lommel–Seeliger) e gelo claro (Lambert), conforme o albedo.
  float ice = smoothstep(0.35, 0.9, uTone * 0.25 + (1.0 - uGlossy) * 0.4);
  float refl = mix(1.6 * nl / max(0.05, nl + nv), 1.25 * nl, ice);
  vec3 color = albedo * uSunE * 0.3183 * refl * smoothstep(-0.02, 0.01, muSun);
#endif
  color *= shade * uSunTint;
#ifdef PROCEDURAL
  color += glow * (0.45 + 0.55 * smoothstep(-0.2, 0.7, muSun)) * (0.4 + 0.6 * mu);
#endif
  vec4 outC = vec4(color, 1.0) * cover;

  // Névoa do limbo, por fora do disco.
  if (uHazeH > 0.0 && b < 0.0) {
    vec3 g = normalize(L), gu = normalize(g * S);
    float lit = smoothstep(-0.10, 0.25, dot(gu, uSun)) * eclipse(g / S);
    float fwd = 1.0 + 2.0 * pow(max(0.0, dot(ray, uSun)), 6.0);
    float f = exp(-max(0.0, q - 1.0) / uHazeH) * smoothstep(uHazeH * 6.0, uHazeH * 4.0, q - 1.0);
    vec4 hz = vec4(uHaze * uSunTint * uSunE * 0.10 * lit * fwd, 0.55) * f * (1.0 - cover);
    outC += hz * vec4(1.0);
  }
#ifdef HAS_RINGS
  float tr = -uCam.z / ray.z;
  vec3 pr = uCam + ray * tr;
  float rr = length(pr.xy);
  float wr = max(1e-9, length(vec2(dFdx(rr), dFdy(rr))));
  if (cover > 0.0) {      // sombra dos anéis no planeta
    float ts = -p.z / uSun.z;
    if (ts > 0.0) outC.rgb *= 1.0 - 0.92 * ringAt(length((p + uSun * ts).xy), max(wr, 2e-4)).a;
  }
  if (tr > 0.0 && rr > uRingR.x && rr < uRingR.y) {
    vec4 ring = ringAt(rr, wr);
    bool front = cover <= 0.0 || tr < t / k;
    // Sombra do planeta sobre os anéis.
    vec3 po = pr * S, sd = uSun * S; float sk = length(sd); sd /= sk;
    float sb = dot(po, sd), sq = length(po - sd * sb);
    float dark = sb < 0.0 ? smoothstep(0.997, 1.003, sq) : 1.0;
    bool same = uCam.z * uSun.z > 0.0;          // face iluminada ou a luz que atravessa
    float el = abs(uSun.z), phase = 0.75 + 0.25 * dot(V, uSun);
    float gleam = same ? 0.62 + 0.38 * min(1.0, el * 6.0) : 0.16 + 0.34 * (1.0 - ring.a);
    vec3 rc = ring.rgb * uRingTone * uSunE * 0.3183 * gleam * phase * dark * eclipse(pr);
    float slant = 1.0 - pow(1.0 - min(0.995, ring.a), 1.0 / max(0.12, abs(ray.z)) * 0.6);
    slant = mix(ring.a, slant, 0.6);
    if (front) outC = vec4(rc * slant, slant) + outC * (1.0 - slant);
    else outC += vec4(rc * slant, slant) * (1.0 - outC.a);
  }
#endif
  if (outC.a <= 0.0005) discard;
  gl_FragColor = outC;
}`;
