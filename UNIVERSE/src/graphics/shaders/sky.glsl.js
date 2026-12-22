/** Pontos de luz: estrelas do catálogo e astros distantes. `position` é direção no ICRF. */
export const starVertex = /* glsl */`
attribute vec3 aColor;
attribute float aFlux;
uniform float uPx, uVisible;   // uVisible: adaptação do olho ao céu claro
varying vec3 vColor;
void main() {
  // Tamanho cresce devagar com o fluxo; a energia que não cabe no tamanho vai para o brilho.
  float size = clamp(1.5 + 1.15 * log2(1.0 + aFlux * 6.0), 1.5, 9.0) * uPx;
  vColor = aColor * min(6.0, 0.10 + aFlux * 2.6) * uVisible;
  gl_PointSize = max(size, 1.5);
  gl_Position = projectionMatrix * viewMatrix * vec4(position * 1000.0, 1.0);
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
uniform vec3 uTint;
uniform float uDisc, uGlare, uExtent;
void main() {
  float r = length(vP), aa = fwidth(r);
  float mu = sqrt(max(0.0, 1.0 - min(1.0, r * r)));
  float disc = (1.0 - smoothstep(1.0 - aa, 1.0 + aa, r)) * (1.0 - 0.6 * (1.0 - mu));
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
