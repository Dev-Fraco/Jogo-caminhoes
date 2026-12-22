import { NOISE_GLSL, TRANSMITTANCE_GLSL } from './common.glsl.js';

export const surfaceVertex = /* glsl */`
attribute vec3 aDetail;
varying vec3 vDir, vDetail, vToCam;
void main() {
  vDir = normal;
  vDetail = aDetail;
  vToCam = -(modelMatrix * vec4(position, 1.0)).xyz;   // a câmera é sempre a origem
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

/**
 * Superfície sólida. O mapa é dado real; abaixo da resolução dele (≈10 km/pixel) o detalhe é
 * RUÍDO PROCEDURAL que só varia tom e relevo aparente — não é geografia (docs/DADOS.md).
 * Tudo nos eixos ICRF, exceto vDir (fixo ao corpo), usado para longitude/latitude.
 */
export const surfaceFragment = /* glsl */`
precision highp float;
varying vec3 vDir, vDetail, vToCam;
uniform sampler2D uDay, uNight, uMasks, uClouds;
uniform vec3 uSun;            // direção do Sol, eixos do corpo
uniform mat3 uToFixed;        // ICRF → corpo
uniform float uSunE;
uniform float uRadiusM;
${NOISE_GLSL}
#ifdef HAS_ATMOSPHERE
${TRANSMITTANCE_GLSL}
#endif

/** Coordenadas equirretangulares com derivadas corretas na emenda de ±180°. */
vec4 sampleMap(sampler2D map, vec3 d) {
  float lon = atan(d.y, d.x), lat = asin(clamp(d.z, -1.0, 1.0));
  vec2 uv = vec2(lon * 0.15915494 + 0.5, lat * 0.31830989 + 0.5);
  vec2 a = vec2(uv.x, fract(uv.x + 0.5));
  vec2 dx = vec2(abs(dFdx(a.x)) < abs(dFdx(a.y)) ? dFdx(a.x) : dFdx(a.y), dFdx(uv.y));
  vec2 dy = vec2(abs(dFdy(a.x)) < abs(dFdy(a.y)) ? dFdy(a.x) : dFdy(a.y), dFdy(uv.y));
  return textureGrad(map, uv, dx, dy);
}

/** Soma de oitavas; cada uma some quando fica menor que o pixel. */
float detailNoise(float footprint, out float amount) {
  float sum = 0.0; amount = 0.0;
  float cell = 1024.0, period = 4.0, amp = 1.0;
  for (int i = 0; i < NOISE_OCTAVES; i++) {
    float w = amp * (1.0 - smoothstep(0.25, 0.8, footprint / cell));
    if (w > 0.001) { sum += w * (vnoise(vDetail / cell, period) - 0.5); amount += w; }
    cell *= 0.25; period *= 4.0; amp *= 0.72;
  }
  return sum;
}
float wideNoise(vec3 d, float footprint) {
  float a = (vnoise(d * uRadiusM / 24000.0, 100000.0) - 0.5) * (1.0 - smoothstep(6000.0, 20000.0, footprint));
  float b = (vnoise(d * uRadiusM / 5200.0, 100000.0) - 0.5) * (1.0 - smoothstep(1300.0, 4200.0, footprint));
  return a + b * 0.8;
}
/** Relevo aparente a partir de uma altura escalar, pelas derivadas na tela. */
vec3 bump(vec3 n, vec3 pos, float h) {
  vec3 dx = dFdx(pos), dy = dFdy(pos);
  vec3 r1 = cross(dy, n), r2 = cross(n, dx);
  float det = dot(dx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  return normalize(abs(det) * n - g);
}

void main() {
  vec3 up = normalize(vDir);
  vec3 V = normalize(uToFixed * vToCam);
  vec3 posF = uToFixed * -vToCam;
  float footprint = max(length(dFdx(posF)), length(dFdy(posF)));
  float amount, fine = detailNoise(footprint, amount), wide = wideNoise(up, footprint);
  vec3 albedo = sampleMap(uDay, up).rgb;
  vec3 N = up;
  float muSun = dot(up, uSun);

#ifdef HAS_ATMOSPHERE
  vec4 masks = sampleMap(uMasks, up);
  // Costa: o ruído quebra a borda borrada da máscara em vez de deixar um degradê de 20 km.
  float water = smoothstep(0.42, 0.58, masks.r + wide * 0.35 * (1.0 - abs(masks.r * 2.0 - 1.0)));
  float land = 1.0 - water;
  N = bump(up, posF, land * (fine * 9.0 + wide * 130.0) + water * fine * 0.35);
  float relief = masks.g;
  N = normalize(mix(N, bump(up, posF, relief * 9000.0), land * smoothstep(800.0, 6000.0, footprint) * 0.8));
  albedo *= 1.0 + land * (fine * 0.55 + wide * 0.45) + water * wide * 0.10;
  vec3 T = sunTransmittance(0.0, muSun);
  float cloud = 0.0;
  #ifdef CLOUD_SHADOWS
  cloud = sampleMap(uClouds, normalize(up + uSun * (7000.0 / uRadiusM) / max(0.15, muSun))).r;
  #endif
  vec3 sun = uSunE * T * (1.0 - 0.72 * cloud);
  float day = smoothstep(-0.10, 0.25, muSun);
  vec3 sky = uSunE * vec3(0.040, 0.062, 0.100) * day;
  float ndl = max(0.0, dot(N, uSun));
  vec3 color = albedo * (sun * ndl * 0.3183 + sky * 0.5);
  // Oceano: Fresnel de Schlick com reflexo do céu e brilho solar GGX.
  float fres = 0.02 + 0.98 * pow(1.0 - max(0.0, dot(up, V)), 5.0);
  vec3 H = normalize(V + uSun);
  float a2 = 0.0144, nh = max(0.0, dot(N, H)), dd = nh * nh * (a2 - 1.0) + 1.0;
  float spec = a2 / (3.14159 * dd * dd) * (0.02 + 0.98 * pow(1.0 - max(0.0, dot(H, V)), 5.0)) * 0.25;
  color += water * (sun * spec * step(0.0, muSun) + sky * fres * 1.2);
  // Luzes noturnas: só onde o Sol já se pôs.
  float night = sampleMap(uNight, up).r;
  color += vec3(1.0, 0.72, 0.42) * night * night * 2.6 * (1.0 - smoothstep(-0.12, 0.02, muSun)) * (1.0 + fine);
#else
  float craters = fine * 14.0 + wide * 420.0;
  N = bump(up, posF, craters);
  albedo *= 1.0 + fine * 0.35 + wide * 0.22;
  // Lommel–Seeliger: poeira escura sem escurecimento de borda, como a Lua cheia real.
  float mu0 = max(0.0, dot(N, uSun)), mu = max(0.0, dot(N, V));
  float sunlit = smoothstep(-0.004, 0.012, muSun);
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
uniform float uSunE, uRadiusM, uBelow;
${NOISE_GLSL}
${TRANSMITTANCE_GLSL}
void main() {
  vec3 up = normalize(vDir);
  float lon = atan(up.y, up.x), lat = asin(clamp(up.z, -1.0, 1.0));
  vec2 uv = vec2(lon * 0.15915494 + 0.5, lat * 0.31830989 + 0.5);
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
  vec3 sun = uSunE * sunTransmittance(7.0, mu);
  float day = smoothstep(-0.12, 0.25, mu);
  float lit = mix(0.85, 0.42, uBelow * density);
  vec3 col = sun * lit * 0.165 * smoothstep(-0.05, 0.35, mu + 0.12) + uSunE * vec3(0.030, 0.042, 0.062) * day;
  // Some ao atravessar a camada, para a passagem ser gradual.
  float fade = smoothstep(150.0, 2500.0, dist);
  gl_FragColor = vec4(col, density * 0.93 * fade);
}`;
