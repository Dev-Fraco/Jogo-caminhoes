import { NOISE_GLSL } from './common.glsl.js';
/**
 * Pontos de luz: estrelas do catálogo e astros distantes. `position` é a direção no ICRF vista do Sol.
 * Com CATALOG, cada estrela tem distância (aNear = 1/pc) e o observador, posição: longe do Sol o céu muda de forma e de brilho.
 * Perto da velocidade da luz, as direções se fecham para a frente (aberração) e a luz muda de cor e força (Doppler).
 */
export const starVertex = /* glsl */`
attribute vec3 aColor;
attribute float aFlux;
uniform float uPx, uVisible;   // uVisible: adaptação do olho ao céu claro
varying vec3 vColor;
#ifdef CATALOG
attribute float aNear;
uniform vec3 uObserver, uBeta;  // pc a partir do Sol; velocidade em unidades de c
#endif
void main() {
  vec3 n = position, tone = aColor;
  float flux = aFlux;
#ifdef CATALOG
  vec3 v = position - uObserver * aNear;
  float d2 = dot(v, v);
  n = v / sqrt(max(d2, 1e-12)); flux = min(40.0, aFlux / max(d2, 1e-6));
  float b2 = dot(uBeta, uBeta);
  if (b2 > 1e-7) {
    float g = inversesqrt(max(1e-9, 1.0 - b2)), bn = dot(uBeta, n), D = g * (1.0 + bn);
    n = normalize(n / g + uBeta * (1.0 + g / (g + 1.0) * bn));
    flux = min(40.0, flux * clamp(D * D * D, 1e-4, 50.0));
    tone *= vec3(clamp(pow(D, -0.7), 0.25, 2.0), 1.0, clamp(pow(D, 0.7), 0.15, 2.0));
  }
  if (flux < 0.0004) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 1.0; vColor = vec3(0.0); return; }
#endif
  // Tamanho cresce devagar com o fluxo; a energia que não cabe no tamanho vai para o brilho.
  float size = clamp(1.5 + 1.15 * log2(1.0 + flux * 6.0), 1.5, 9.0) * uPx;
  vColor = tone * min(6.0, 0.10 * min(1.0, pow(flux / 0.0055, 0.72)) + flux * 2.6) * uVisible;
  gl_PointSize = max(size, 1.5);
  gl_Position = projectionMatrix * viewMatrix * vec4(n * 1000.0, 1.0);
}`;
export const starFragment = /* glsl */`
precision highp float;
varying vec3 vColor;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float a = exp(-r * r * 4.5) * smoothstep(1.0, 0.7, r);
  gl_FragColor = vec4(vColor * a, 1.0);
}`;

/** Disco solar com escurecimento de limbo (lei linear, u = 0,6 no visível) e brilho óptico da lente. */
export const sunVertex = /* glsl */`
varying vec2 vP;
uniform float uExtent;
void main() { vP = position.xy * uExtent; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
export const sunFragment = /* glsl */`
precision highp float;
varying vec2 vP;                 // em raios solares aparentes
uniform vec3 uTint, uRight, uUp, uBack;   // eixos do quadro no ICRF: a granulação fica presa à estrela
uniform float uDisc, uGlare, uExtent, uGrain, uTime;
${NOISE_GLSL}
void main() {
  float r = length(vP), aa = fwidth(r);
  float mu = sqrt(max(0.0, 1.0 - min(1.0, r * r)));
  float disc = (1.0 - smoothstep(1.0 - aa, 1.0 + aa, r)) * (1.0 - 0.6 * (1.0 - mu));
  if (uGrain > 0.0 && r < 1.0) {   // granulação e manchas, procedurais
    vec3 p = uRight * vP.x + uUp * vP.y + uBack * mu;
    float g = vnoise(p * 42.0 + uTime * 0.05, 4096.0) * 0.5 + vnoise(p * 97.0 - uTime * 0.07, 4096.0) * 0.3 + vnoise(p * 230.0, 4096.0) * 0.2;
    float big = vnoise(p * 3.1 + 7.0, 4096.0) * 0.6 + vnoise(p * 7.3, 4096.0) * 0.4, spot = smoothstep(0.76, 0.84, vnoise(p * 9.0 + 3.0, 4096.0)) * smoothstep(0.55, 0.35, abs(p.z));
    disc *= 1.0 + uGrain * ((g - 0.5) * 0.9 + (big - 0.5) * 0.5 - spot * 0.75);
  }
  float edge = 1.0 - smoothstep(0.6, 1.0, r / uExtent);
  float glare = uGlare * edge * (0.35 / (1.0 + r * r * 0.22) + 0.02 / (1.0 + r * 0.25));
  gl_FragColor = vec4(uTint * (disc * uDisc + glare), 1.0);
}`;

export const finalVertex = /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
export const finalFragment = /* glsl */`
precision highp float;
#include <common>
varying vec2 vUv;
uniform sampler2D tDiffuse;
#include <tonemapping_pars_fragment>
void main() {
  vec3 c = ACESFilmicToneMapping(max(vec3(0.0), texture2D(tDiffuse, vUv).rgb));
  c = sRGBTransferOETF(vec4(c, 1.0)).rgb;
  // Pontilhado de ±½ nível: elimina faixas no degradê do céu em 8 bits.
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  gl_FragColor = vec4(c + (n - 0.5) / 255.0, 1.0);
}`;

/** Brilho do ar comprimido na reentrada: intensidade segue o fluxo de calor (App). */
export const heatFragment = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform float uHeat, uTime;
uniform vec2 uFlow;
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec2 p = vUv - uFlow; float r = length(p), a = atan(p.y, p.x);
  // Dois ângulos deslocados evitam a emenda de ±π no ruído.
  float s = mix(n(vec2(a * 7.0, r * 5.0 - uTime * 9.0)), n(vec2((a < 0.0 ? a + 6.2832 : a) * 7.0, r * 5.0 - uTime * 9.0)), smoothstep(1.2, 1.9, abs(a)));
  float g = (0.35 + 0.65 * smoothstep(0.05, 0.75, r)) * (0.55 + 0.75 * s);
  gl_FragColor = vec4(mix(vec3(1.0, 0.32, 0.10), vec3(1.0, 0.62, 0.42), uHeat) * g * uHeat * 2.6, 1.0);
}`;

/** Dobra (ficção): riscos de luz que partem do rumo da nave. */
export const warpFragment = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform float uStreak, uFlash, uTime, uAspect;
uniform vec2 uFlow;
float h(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main() {
  vec2 p = (vUv - uFlow) * vec2(uAspect, 1.0); float r = length(p), a = atan(p.y, p.x) / 6.28318 + 0.5, sum = 0.0;
  for (int i = 0; i < 3; i++) {
    float n = 70.0 + 50.0 * float(i), lane = floor(a * n), k = h(vec2(lane, float(i) + 1.0));
    float across = abs(fract(a * n) - 0.5) * 6.28318 * r / n;
    float along = fract(0.35 * log(max(r, 1e-3)) - uTime * (0.35 + 0.5 * k) + k * 9.0);
    sum += step(0.55, k) * smoothstep(0.0022, 0.0, across) * smoothstep(0.0, 0.5, along) * smoothstep(1.0, 0.93, along);
  }
  vec3 c = vec3(0.72, 0.86, 1.0) * sum * uStreak * smoothstep(0.03, 0.45, r) * 0.8;
  gl_FragColor = vec4(c + vec3(0.75, 0.88, 1.0) * uFlash * 5.0, 1.0);
}`;
