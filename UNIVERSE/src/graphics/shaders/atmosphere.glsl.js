import { SCATTER_GLSL } from './scatter.glsl.js';
/** Céu. Desenhado no plano distante, depois do solo: só os pixels sem terreno pagam o custo. */
export const atmosphereVertex = /* glsl */`
varying vec3 vRay;
void main() {
  vRay = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position.z = gl_Position.w * 0.9999999;
}`;
export const atmosphereFragment = /* glsl */`
precision highp float;
varying vec3 vRay;
uniform vec3 uSun;
uniform mat3 uToFixed;
uniform float uSunE;
${SCATTER_GLSL}
void main() {
  vec3 dir = normalize(normalize(uToFixed * vRay) * vec3(1.0, 1.0, uStretch));
  vec2 s = shell(dir);
  if (s.y <= s.x) discard;
  float b = dot(uCamKm, dir), rc = length(uCamKm), g = b * b - (rc - uRadiusKm) * (rc + uRadiusKm);
  float t1 = s.y;
  bool ground = g > 0.0 && b < 0.0;
  if (ground) t1 = min(t1, max(0.0, -b - sqrt(g)));
  vec3 L, T;
  scatter(dir, uSun, s.x, t1, uCamH < uAtmH ? 1.0 : 0.0, ign(gl_FragCoord.xy), L, T);
  gl_FragColor = vec4(L * uSunE, ground ? 0.0 : dot(T, vec3(0.3333)));
}`;
