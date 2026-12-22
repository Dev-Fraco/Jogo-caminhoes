import { SCATTER_GLSL } from './scatter.glsl.js';

export const volumeVertex = /* glsl */`
out vec2 vNdc;
void main() { vNdc = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/**
 * Nuvens volumétricas: marcha de raio entre base e topo da camada. A cobertura vem do mapa global de
 * nuvens; a forma de cada nuvem é procedural (docs/DADOS.md).
 */
export const volumeFragment = /* glsl */`
precision highp float;
precision highp sampler3D;
in vec2 vNdc;
layout(location = 0) out vec4 oColor;      // luz pré-multiplicada, opacidade
layout(location = 1) out vec4 oDist;       // distância média (km)
#define texture2D texture
uniform sampler3D uNoise;
uniform sampler2D uClouds;
uniform vec3 uSun, uCamMod;                // uCamMod: câmera módulo o período do ruído (km)
uniform mat3 uRay;                         // colunas: direita, cima e frente da câmera nos eixos do corpo, com o campo de visão
uniform float uSunE, uFade, uCloudShift;
${SCATTER_GLSL}
const float BASE = 1.3, TOP = 7.2, PERIOD = 9.0;

vec2 mapUV(vec3 p) { return vec2(atan(p.y, p.x) * 0.15915494 + 0.5 + uCloudShift, atan(p.z, length(p.xy)) * 0.31830989 + 0.5); }
/** Distância até a esfera de raio R+h: x = entrada, y = saída; y < 0 = não cruza. */
vec2 sphere(vec3 d, float h) {
  float rc = length(uCamKm), r = uRadiusKm + h, b = dot(uCamKm, d), q = b * b - (rc - r) * (rc + r);
  if (q < 0.0) return vec2(1.0, -1.0);
  q = sqrt(q); return vec2(-b - q, -b + q);
}
float shape(vec3 q, float h, float cover, bool fine) {
  float top = BASE + 0.7 + (TOP - BASE - 0.7) * cover * cover;
  float x = (h - BASE) / (top - BASE);
  if (x <= 0.0 || x >= 1.0) return 0.0;
  float profile = smoothstep(0.0, 0.10, x) * smoothstep(1.0, 0.35, x);
  vec2 n = textureLod(uNoise, q / PERIOD, 0.0).rg;
  float d = n.r * profile - (1.0 - cover) * 0.92 + 0.10;
  if (d <= 0.0) return 0.0;
  if (fine) d -= (1.0 - textureLod(uNoise, q * (5.0 / PERIOD), 0.0).g) * 0.20 * (1.0 - min(1.0, d * 1.6));
  return clamp(d * 3.2, 0.0, 1.0);
}
void main() {
  oColor = vec4(0.0); oDist = vec4(1e6);
  vec3 dir = normalize(uRay * vec3(vNdc, 1.0) * vec3(1.0, 1.0, uStretch));
  float hc = length(uCamKm) - uRadiusKm;
  vec2 lo = sphere(dir, BASE), hi = sphere(dir, TOP), gr = sphere(dir, -0.6);
  if (hi.y <= 0.0) return;
  bool hits = gr.y > 0.0 && gr.x > 0.0;
  float t0, t1;
  if (hc < BASE) { if (hits) return; t0 = lo.y; t1 = hi.y; }
  else { t0 = max(0.0, hi.x); t1 = lo.y > 0.0 && lo.x > 0.0 ? lo.x : hi.y; }
  t1 = min(t1, CLOUD_RANGE);
  if (t1 <= t0) return;
  // Cobertura interpolada entre as pontas do trecho (o mapa tem ~10 km/pixel).
  vec3 pa = uCamKm + dir * t0, pb = uCamKm + dir * t1;
  vec2 ua = mapUV(pa), ub = mapUV(pb);
  ub.x = ua.x + fract(ub.x - ua.x + 0.5) - 0.5;
  float jitter = ign(gl_FragCoord.xy), len = t1 - t0, even = len / float(CLOUD_STEPS), at = t0;
  float cosT = dot(dir, uSun);
  // Duas lobas: brilho de borda contra o Sol e retorno difuso.
  float g1 = 0.72, g2 = -0.18;
  float phase = 0.0796 * (0.62 * (1.0 - g1 * g1) / pow(1.0 + g1 * g1 - 2.0 * g1 * cosT, 1.5) + 0.38 * (1.0 - g2 * g2) / pow(1.0 + g2 * g2 - 2.0 * g2 * cosT, 1.5));
  vec3 up0 = normalize(pa);
  float muSun = dot(up0, uSun);
  vec3 sunT = uSunE * sunTransmittance(4.0, muSun);
  float day = smoothstep(-0.12, 0.25, muSun);
  float T = 1.0, wsum = 0.0, dsum = 0.0;
  vec3 L = vec3(0.0);
  for (int i = 0; i < CLOUD_STEPS; i++) {
    if (at >= t1) break;
    // Passo cresce com a distância; se o trecho é curto, divide por igual.
    float ds = min(0.14 + CLOUD_GROWTH * at, even), t = at + ds * jitter, f = (t - t0) / len;
    at += ds;
    vec3 p = uCamKm + dir * t;
    float h = length(p) - uRadiusKm;
    float cover = smoothstep(0.10, 0.80, textureLod(uClouds, mix(ua, ub, f), 0.0).r);
    if (cover < 0.02) continue;
    vec3 q = uCamMod + dir * t;
    float d = shape(q, h, cover, true);
    if (d <= 0.0) continue;
    float sigma = d * 9.0;                                       // extinção, 1/km
    float od = 0.0, l = 0.16;
    for (int k = 0; k < LIGHT_STEPS; k++) {
      vec3 s = uSun * l;
      od += shape(q + s, h + dot(up0, s), cover, false) * l * 5.0;
      l *= 2.1;
    }
    float sun = exp(-od) + 0.22 * exp(-od * 0.22);                // o segundo termo imita o espalhamento múltiplo
    float x2 = clamp((h - BASE) / (TOP - BASE), 0.0, 1.0);
    vec3 amb = uSunE * vec3(0.026, 0.034, 0.048) * day * (0.55 + 0.75 * x2);
    vec3 src = sunT * sun * (phase * 0.85 + 0.022) + amb;
    float a = 1.0 - exp(-sigma * ds);
    L += T * a * src; wsum += T * a; dsum += T * a * t;
    T *= 1.0 - a;
    if (T < 0.02) { T = 0.0; break; }
  }
  if (wsum < 0.003) return;
  float dist = dsum / wsum, alpha = 1.0 - T;
  // Longe, a camada plana assume; muito perto dos limites a nuvem se dissolve sem corte.
  float k = uFade * (1.0 - smoothstep(CLOUD_RANGE * 0.55, CLOUD_RANGE * 0.95, dist));
  vec3 Lair, Tair;
  scatter(dir, uSun, 0.0, dist, 1.0, jitter, Lair, Tair);
  oColor = vec4((L * Tair + Lair * uSunE * alpha) * k, alpha * k);
  oDist = vec4(dist);
}`;

export const compositeFragment = /* glsl */`
precision highp float;
varying vec2 vNdc;
uniform sampler2D tColor, tDist;
uniform vec2 uClip;                        // near, far (m)
uniform vec3 uViewZ;
float distance_(vec2 uv) {                 // a menor distância válida ao redor: nuvem na frente do solo
  vec2 p = 1.0 / vec2(textureSize(tDist, 0));
  return min(min(texture2D(tDist, uv).r, texture2D(tDist, uv + p).r), min(texture2D(tDist, uv - p).r, min(texture2D(tDist, uv + vec2(p.x, -p.y)).r, texture2D(tDist, uv + vec2(-p.x, p.y)).r)));
}
//                       // tangentes do campo de visão, para distância → profundidade
void main() {
  vec2 uv = vNdc * 0.5 + 0.5;
  // Filtro em tenda: dissolve o pontilhado da marcha em meia resolução.
  vec2 px = 1.25 / vec2(textureSize(tColor, 0));
  vec4 c = texture2D(tColor, uv) * 0.28 + 0.18 * (texture2D(tColor, uv + vec2(px.x, 0.4 * px.y)) + texture2D(tColor, uv + vec2(-0.4 * px.x, px.y))
    + texture2D(tColor, uv - vec2(px.x, 0.4 * px.y)) + texture2D(tColor, uv + vec2(0.4 * px.x, -px.y)));
  if (c.a < 0.002) discard;
  float z = max(uClip.x * 1.001, distance_(uv) * 1000.0 / length(vec3(vNdc * uViewZ.xy, 1.0)));
  gl_FragDepth = clamp(uClip.y * (z - uClip.x) / (z * (uClip.y - uClip.x)), 0.0, 1.0);
  gl_FragColor = c;
}`;
