import { TRANSMITTANCE_GLSL } from './common.glsl.js';

/** Casca que só gera fragmentos onde há atmosfera; a profundidade é neutralizada. */
export const atmosphereVertex = /* glsl */`
varying vec3 vRay;
uniform vec3 uCamKm;
uniform float uShellKm;
void main() {
  vRay = position * uShellKm - uCamKm;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position.z = gl_Position.w * 0.99999;
}`;

/**
 * Espalhamento simples de Rayleigh + Mie com absorção de ozônio, integrado ao longo da visada.
 * O espalhamento múltiplo é APROXIMADO por um termo isotrópico (uMs).
 * Saída: rgb = luz espalhada; a = transmitância média, usada para escurecer o que está atrás.
 */
export const atmosphereFragment = /* glsl */`
precision highp float;
varying vec3 vRay;
uniform vec3 uCamKm, uSun, uRayleigh, uOzone;
uniform float uCamH, uRadiusKm, uSunE, uRayH, uMieS, uMieE, uMieH, uMieG, uOzC, uOzW;
${TRANSMITTANCE_GLSL}
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

void main() {
  vec3 dir = normalize(vRay);
  float R = uRadiusKm, b = dot(uCamKm, dir), dT, dG;
  if (uCamH < R) {
    // Forma fatorada: preserva precisão com a câmera a metros do solo.
    dT = b * b - (uCamH - uAtmH) * (2.0 * R + uCamH + uAtmH);
    dG = b * b - uCamH * (2.0 * R + uCamH);
  } else {
    vec3 c = cross(uCamKm, dir); float p2 = dot(c, c);
    dT = (R + uAtmH) * (R + uAtmH) - p2;
    dG = R * R - p2;
  }
  if (dT <= 0.0) discard;
  float s = sqrt(dT), t0 = max(0.0, -b - s), t1 = -b + s;
  if (t1 <= 0.0) discard;
  if (dG > 0.0 && b < 0.0) t1 = min(t1, max(0.0, -b - sqrt(dG)));
  float len = t1 - t0;
  if (len <= 0.0) discard;

  bool inside = uCamH < uAtmH;
  float jitter = ign(gl_FragCoord.xy), prev = 0.0;
  vec3 tau = vec3(0.0), L = vec3(0.0);
  float cosT = dot(dir, uSun), g = uMieG;
  float pR = 0.0596831 * (1.0 + cosT * cosT);
  float pM = 0.1193662 * (1.0 - g * g) * (1.0 + cosT * cosT) / ((2.0 + g * g) * pow(max(1e-4, 1.0 + g * g - 2.0 * g * cosT), 1.5));
  vec3 start = uCamKm + dir * t0;
  for (int i = 0; i < STEPS; i++) {
    float x = float(i + 1) / float(STEPS);
    if (inside) x = x * x;                       // mais amostras perto da câmera
    float ds = (x - prev) * len, t = (prev + (x - prev) * (0.25 + 0.5 * jitter)) * len;
    prev = x;
    vec3 p = start + dir * t;
    float r = length(p), h = max(0.0, r - R);
    float dR = exp(-h / uRayH), dM = exp(-h / uMieH), dO = max(0.0, 1.0 - abs(h - uOzC) / uOzW);
    vec3 ext = uRayleigh * dR + uMieE * dM + uOzone * dO;
    vec3 T = exp(-(tau + ext * ds * 0.5));
    float mu = dot(p, uSun) / r;
    vec3 sunT = sunTransmittance(h, mu);
    vec3 single = sunT * (uRayleigh * dR * pR + vec3(uMieS * dM * pM));
    vec3 multi = (uRayleigh * dR + vec3(uMieS * dM)) * 0.024 * smoothstep(-0.18, 0.35, mu);
    L += T * (single + multi) * ds;
    tau += ext * ds;
  }
  gl_FragColor = vec4(L * uSunE, dot(exp(-tau), vec3(0.3333)));
}`;
