import { NOISE_GLSL } from './common.glsl.js';
import { SCATTER_GLSL } from './scatter.glsl.js';

export const surfaceVertex = /* glsl */`
attribute vec3 aDetail, aGradient;
varying vec3 vDir, vDetail, vToCam, vGrad;
varying vec2 vUv;
void main() {
  vDir = normal;                                       // direção geocêntrica
  vDetail = aDetail;
  vGrad = aGradient;
  vUv = uv;
  vToCam = -(modelMatrix * vec4(position, 1.0)).xyz;   // a câmera é sempre a origem
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

/**
 * Superfície sólida. Cor, inclinação e sombra vêm dos blocos de dados reais; abaixo da resolução deles o
 * detalhe é PROCEDURAL e só continua a textura (docs/DADOS.md).
 */
export const surfaceFragment = /* glsl */`
precision highp float;
varying vec3 vDir, vDetail, vToCam, vGrad;
varying vec2 vUv;
uniform sampler2D uNight, uClouds, uColor, uRelief;
uniform vec4 uColorUV, uReliefUV;     // xy = canto do bloco de malha no bloco de dados; z = escala
uniform mat3 uFace;                   // colunas: normal, u e v da face do cubo
uniform vec3 uSun;                    // direção do Sol, eixos do corpo
uniform mat3 uToFixed;                // ICRF → corpo
uniform vec3 uSkyTint;                // luz difusa do céu, sem oceano
uniform float uSunE, uTone, uRadiusM, uFlat, uCloudShift; // uFlat = 1/(1−f)²
${NOISE_GLSL}
#ifdef HAS_ATMOSPHERE
${SCATTER_GLSL}
#endif

/** Coordenadas equirretangulares (latitude geodésica) com derivadas corretas na emenda de ±180°. */
vec4 sampleMap(sampler2D map, vec3 d, float shift) {
  float lon = atan(d.y, d.x), lat = atan(d.z * uFlat, length(d.xy));
  vec2 uv = vec2(lon * 0.15915494 + 0.5 + shift, lat * 0.31830989 + 0.5);
  vec2 a = vec2(uv.x, fract(uv.x + 0.5));
  vec2 dx = vec2(abs(dFdx(a.x)) < abs(dFdx(a.y)) ? dFdx(a.x) : dFdx(a.y), dFdx(uv.y));
  vec2 dy = vec2(abs(dFdy(a.x)) < abs(dFdy(a.y)) ? dFdy(a.x) : dFdy(a.y), dFdy(uv.y));
  return textureGrad(map, uv, dx, dy);
}
vec2 tileUV(vec4 t) { return ((t.xy + vUv * t.z) * 504.0 + 4.0) / 512.0; }

/** Soma de oitavas; cada uma some quando fica menor que o pixel. */
float detailNoise(float footprint) {
  float sum = 0.0, cell = 256.0, period = 16.0, amp = 1.0;
  for (int i = 0; i < NOISE_OCTAVES; i++) {
    float w = amp * (1.0 - smoothstep(0.25, 0.8, footprint / cell));
    if (w > 0.001) sum += w * (vnoise(vDetail / cell, period) - 0.5);
    cell *= 0.25; period *= 4.0; amp *= 0.62;
  }
  return sum;
}
/** Relevo aparente a partir de uma altura escalar, pelas derivadas na tela. */
vec3 bump(vec3 n, vec3 pos, float h) {
  vec3 dx = dFdx(pos), dy = dFdy(pos);
  vec3 r1 = cross(dy, n), r2 = cross(n, dx);
  float det = dot(dx, r1);
  if (abs(det) < 1e-20) return n;
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  return normalize(abs(det) * n - g);
}
/** Inclinação medida: (dh/du, dh/dv)/R na face → gradiente no espaço. */
vec3 reliefGradient(vec2 e, vec3 d) {
  vec2 s = e * 2.0 - 1.0; s = sign(s) * s * s * 1.5;
  float q = 1.0 / dot(d, uFace[0]), u = dot(d, uFace[1]) * q, v = dot(d, uFace[2]) * q;
  return q * (uFace[1] * s.x + uFace[2] * s.y - uFace[0] * (u * s.x + v * s.y));
}

#ifdef HAS_SOIL
uniform sampler2D uSoil, uWide, uRock;
/**
 * Chão de perto: fotos de solo da Terra (CC0), repetidas no plano da face. A cor continua a do mapa: a foto só dá grão e relevo.
 * Cada camada aparece em duas escalas giradas entre si, para a repetição não saltar aos olhos. xy = inclinação; z = brilho relativo.
 */
vec3 ground(float bright, float slope) {
  vec2 p = vec2(dot(vDetail, uFace[1]), dot(vDetail, uFace[2])), q = vec2(3.0 * p.x + 4.0 * p.y, 3.0 * p.y - 4.0 * p.x);
  vec3 fine = texture2D(uSoil, p / 8.0).rgb - 0.5, mid = texture2D(uSoil, q / 128.0).rgb - 0.5, wide = texture2D(uWide, q / 512.0).rgb - 0.5;
  vec3 slab = texture2D(uRock, p / 16.0).rgb - 0.5, slab2 = texture2D(uRock, q / 256.0).rgb - 0.5;
  // Lajes de rocha onde o mapa é claro, nas encostas e em manchas.
  float patchy = vnoise(vDetail / 64.0, 64.0) * 0.6 + vnoise(vDetail / 16.0, 256.0) * 0.4;
  float rock = smoothstep(0.52, 0.66, patchy * 0.75 + bright * 0.35 + slope * 0.9 + slab.z * 0.25);
  vec3 sand = fine * vec3(1.0, 1.0, 1.0) + mid * 0.8 + wide * vec3(0.8, 0.8, 1.2);
  return mix(sand, slab * 1.5 + slab2 * 0.9 + vec3(0.0, 0.0, 0.03), rock);
}
#endif
void main() {
  vec3 dir = normalize(vDir), up = normalize(dir * vec3(1.0, 1.0, uFlat));
  vec3 posF = uToFixed * -vToCam;
  float distM = length(posF);
  vec3 V = -posF / distM;
  float footprint = max(length(dFdx(posF)), length(dFdy(posF)));
  // Saias e paredes quase verticais não recebem relevo aparente (surgiriam como fios escuros entre blocos).
  vec3 flatN = cross(dFdx(posF), dFdy(posF));
  float wall = 1.0 - smoothstep(0.03, 0.12, abs(dot(flatN, up)) / max(1e-12, length(flatN)));
  float fine = detailNoise(footprint) * (1.0 - wall);
  vec4 relief = texture2D(uRelief, tileUV(uReliefUV));
  vec4 tex = texture2D(uColor, tileUV(uColorUV));
  vec3 albedo = tex.rgb;
  vec3 grad = reliefGradient(relief.rg, dir) + vGrad;
  float slope = length(grad), shadow = relief.b;
  vec3 N = normalize(up - grad);
  float muSun = dot(up, uSun);

  albedo *= uTone;
#ifdef HAS_OCEAN
  // Quanto do bloco de cor cabe num pixel: longe da resolução do dado, o ruído quebra a borda da costa.
  float water = smoothstep(0.30, 0.70, (1.0 - tex.a) * 1.457 + fine * 0.25);
  float land = 1.0 - water;
  N = normalize(mix(N, up, water));
  N = bump(N, posF, land * fine * (1.2 + 10.0 * min(slope, 0.6)) + water * fine * 0.22);
  albedo *= 1.0 + land * fine * 0.34 + water * fine * 0.06;
  vec3 P = uCamKm + posF * 0.001 * vec3(1.0, 1.0, uStretch);
  float hKm = max(0.0, length(P) - uRadiusKm);
  vec3 T = sunTransmittance(hKm, muSun);
  float cloud = 0.0;
  #ifdef CLOUD_SHADOWS
  cloud = sampleMap(uClouds, normalize(dir + uSun * (3500.0 / uRadiusM) / max(0.15, muSun)), uCloudShift).r;
  #endif
  vec3 sun = uSunE * T * (1.0 - 0.72 * cloud) * mix(shadow, 1.0, water);
  float day = smoothstep(-0.10, 0.25, muSun);
  vec3 sky = uSunE * vec3(0.040, 0.062, 0.100) * day * (0.55 + 0.45 * dot(N, up));
  float ndl = max(0.0, dot(N, uSun));
  vec3 color = albedo * (sun * ndl * 0.3183 + sky * 0.5);
  // Oceano: Fresnel de Schlick com reflexo do céu e brilho solar GGX.
  float fres = 0.02 + 0.98 * pow(1.0 - max(0.0, dot(up, V)), 5.0);
  vec3 H = normalize(V + uSun);
  float a2 = 0.0144, nh = max(0.0, dot(N, H)), dd = nh * nh * (a2 - 1.0) + 1.0;
  float spec = a2 / (3.14159 * dd * dd) * (0.02 + 0.98 * pow(1.0 - max(0.0, dot(H, V)), 5.0)) * 0.25;
  color += water * (sun * spec * step(0.0, muSun) + sky * fres * 1.2);
  // Luzes noturnas: só onde o Sol já se pôs.
  // O mapa noturno inclui o solo ao luar; só o que passa dele é luz de cidade.
  float night = max(0.0, sampleMap(uNight, dir, 0.0).r - 0.26) * 1.9;
  color += vec3(1.0, 0.72, 0.42) * night * night * 2.6 * (1.0 - smoothstep(-0.12, 0.02, muSun)) * (1.0 + fine);
  vec3 L, Tr;
  aerial(-V, uSun, distM * 0.001, hKm, mix(0.5, ign(gl_FragCoord.xy), 0.15), L, Tr);
  color = color * Tr + L * uSunE;
#elif defined(HAS_ATMOSPHERE)
  // Atmosfera rala sobre solo seco: Marte.
  N = bump(N, posF, fine * (1.8 + 7.0 * min(slope, 0.6)));
  albedo *= 1.0 + fine * 0.26;
#ifdef HAS_SOIL
  float close = (1.0 - smoothstep(0.6, 6.0, footprint)) * (1.0 - wall);
  vec3 g = ground(clamp(dot(albedo, vec3(1.6)), 0.0, 1.0), slope) * close;
  N = normalize(N + (uFace[1] * g.x + uFace[2] * g.y) * 1.15);
  albedo *= clamp(1.0 + g.z * 1.7, 0.25, 2.4);
#endif
  vec3 P = uCamKm + posF * 0.001 * vec3(1.0, 1.0, uStretch);
  float hKm = max(0.0, length(P) - uRadiusKm);
  float day = smoothstep(-0.12, 0.25, muSun);
  vec3 color = albedo * uSunE * (sunTransmittance(hKm, muSun) * shadow * max(0.0, dot(N, uSun)) * 0.3183 + uSkyTint * day * (0.6 + 0.4 * dot(N, up)) * 0.5);
  vec3 L, Tr;
  aerial(-V, uSun, distM * 0.001, hKm, mix(0.5, ign(gl_FragCoord.xy), 0.15), L, Tr);
  color = color * Tr + L * uSunE;
#else
  N = bump(N, posF, fine * (2.2 + 6.0 * min(slope, 0.6)));
  // uTone: o mapa do CGI Moon Kit tem o contraste esticado (média linear 0,30); a Lua real reflete ~12%.
  albedo *= 1.0 + fine * 0.22;
  // Lommel–Seeliger: poeira escura sem escurecimento de borda, como a Lua cheia real.
  float mu0 = max(0.0, dot(N, uSun)), mu = max(0.0, dot(N, V));
  float sunlit = shadow * smoothstep(-0.03, 0.004, muSun);
  vec3 color = albedo * uSunE * 0.3183 * sunlit * 1.6 * mu0 / max(0.05, mu0 + mu);
#endif
  gl_FragColor = vec4(color, 1.0);
}`;

export const cloudVertex = /* glsl */`
varying vec3 vDir, vToCam;
void main() {
  vDir = normalize(position);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vToCam = -w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
export const cloudFragment = /* glsl */`
precision highp float;
varying vec3 vDir, vToCam;
uniform sampler2D uClouds;
uniform vec3 uSun;
uniform mat3 uToFixed;
uniform float uSunE, uRadiusM, uBelow, uNear, uNearRange, uCloudShift;  // uNear: presença das nuvens volumétricas
${NOISE_GLSL}
${SCATTER_GLSL}
void main() {
  vec3 up = normalize(vDir);
  float lon = atan(up.y, up.x), lat = asin(clamp(up.z, -1.0, 1.0));
  vec2 uv = vec2(lon * 0.15915494 + 0.5 + uCloudShift, lat * 0.31830989 + 0.5);
  vec2 a = vec2(uv.x, fract(uv.x + 0.5));
  vec2 dx = vec2(abs(dFdx(a.x)) < abs(dFdx(a.y)) ? dFdx(a.x) : dFdx(a.y), dFdx(uv.y));
  vec2 dy = vec2(abs(dFdy(a.x)) < abs(dFdy(a.y)) ? dFdy(a.x) : dFdy(a.y), dFdy(uv.y));
  float c = textureGrad(uClouds, uv, dx, dy).r;
  float dist = length(vToCam), foot = max(length(dFdx(vToCam)), length(dFdy(vToCam)));
  float n = 0.0;
  n += (vnoise(up * uRadiusM / 16000.0, 100000.0) - 0.5) * (1.0 - smoothstep(4000.0, 14000.0, foot));
  n += (vnoise(up * uRadiusM / 4300.0, 100000.0) - 0.5) * 0.6 * (1.0 - smoothstep(1000.0, 3600.0, foot));
  n += (vnoise(up * uRadiusM / 1200.0, 100000.0) - 0.5) * 0.35 * (1.0 - smoothstep(300.0, 1000.0, foot));
  float density = smoothstep(0.06, 0.85, c + n * 0.75 * smoothstep(0.02, 0.3, c));
  float mu = dot(up, uSun);
  vec3 sun = uSunE * sunTransmittance(5.0, mu);
  float day = smoothstep(-0.12, 0.25, mu);
  float lit = mix(0.85, 0.42, uBelow * density);
  vec3 col = sun * lit * 0.165 * smoothstep(-0.05, 0.35, mu + 0.12) + uSunE * vec3(0.030, 0.042, 0.062) * day;
  // Some ao atravessar a camada, para a passagem ser gradual.
  float fade = smoothstep(150.0, 2500.0, dist) * mix(1.0, smoothstep(uNearRange * 550.0, uNearRange * 950.0, dist), uNear);
  vec3 L, Tr;
  aerial(normalize(uToFixed * -vToCam), uSun, dist * 0.001, 3.5, mix(0.5, ign(gl_FragCoord.xy), 0.15), L, Tr);
  gl_FragColor = vec4(col * Tr + L * uSunE, density * 0.93 * fade);
}`;
