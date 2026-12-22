import { TRANSMITTANCE_GLSL } from './common.glsl.js';
/**
 * Espalhamento simples de Rayleigh/Mie com ozônio, mais múltiplo aproximado, ao longo de um segmento.
 * Usado pelo céu, pelo solo e pelas nuvens, então a névoa sobre uma montanha é a mesma do horizonte.
 * Espaço: eixos do corpo com Z esticado por a/b — nele o elipsoide é uma esfera de raio uRadiusKm.
 */
export const SCATTER_GLSL = /* glsl */`
${TRANSMITTANCE_GLSL}
uniform vec3 uCamKm, uRayleigh, uOzone;
uniform float uCamH, uGroundKm, uRadiusKm, uShellKm, uStretch, uRayH, uMieS, uMieE, uMieH, uMieG, uOzC, uOzW;
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

/** Entrada e saída da casca de ar a partir da câmera; y < x = não cruza. */
vec2 shell(vec3 dir) {
  float b = dot(uCamKm, dir), c = (length(uCamKm) - uShellKm) * (length(uCamKm) + uShellKm), d = b * b - c;
  if (d <= 0.0) return vec2(1.0, 0.0);
  float s = sqrt(d);
  return vec2(max(0.0, -b - s), -b + s);
}
/**
 * bias > 0: amostras densas no começo (câmera no ar); < 0: no fim (olhando do espaço para o solo).
 */
void scatter(vec3 dir, vec3 sun, float t0, float t1, float bias, float jitter, out vec3 L, out vec3 T) {
  float len = max(0.0, t1 - t0), prev = 0.0, cosT = dot(dir, sun), g = uMieG;
  float pR = 0.0596831 * (1.0 + cosT * cosT);
  float pM = 0.1193662 * (1.0 - g * g) * (1.0 + cosT * cosT) / ((2.0 + g * g) * pow(max(1e-4, 1.0 + g * g - 2.0 * g * cosT), 1.5));
  vec3 tau = vec3(0.0), start = uCamKm + dir * t0;
  L = vec3(0.0);
  for (int i = 0; i < SCATTER_STEPS; i++) {
    float x = float(i + 1) / float(SCATTER_STEPS);
    if (bias > 0.0) x = x * x; else if (bias < 0.0) x = 1.0 - (1.0 - x) * (1.0 - x);
    float ds = (x - prev) * len, t = (prev + (x - prev) * (0.25 + 0.5 * jitter)) * len;
    prev = x;
    vec3 p = start + dir * t;
    float r = length(p), h = max(0.0, r - uRadiusKm);
    float dR = exp(-h / uRayH), dM = exp(-h / uMieH), dO = max(0.0, 1.0 - abs(h - uOzC) / uOzW);
    vec3 ext = uRayleigh * dR + uMieE * dM + uOzone * dO;
    vec3 Tr = exp(-(tau + ext * ds * 0.5));
    float mu = dot(p, sun) / r;
    vec3 sunT = sunTransmittance(h, mu);
    vec3 single = sunT * (uRayleigh * dR * pR + vec3(uMieS * dM * pM));
    vec3 multi = (uRayleigh * dR + vec3(uMieS * dM)) * 0.024 * smoothstep(-0.18, 0.35, mu);
    L += Tr * (single + multi) * ds;
    tau += ext * ds;
  }
  T = exp(-tau);
}
/** Perspectiva aérea até um ponto a dist km na direção d (eixos do corpo, sem esticar). */
void aerial(vec3 d, vec3 sun, float dist, float hEnd, float jitter, out vec3 L, out vec3 T) {
  vec3 dir = d * vec3(1.0, 1.0, uStretch);
  float k = length(dir); dir /= k;
  vec2 s = shell(dir);
  float t1 = min(s.y, dist * k);
  // De longe, o meio de cada triângulo fica abaixo da esfera; sem este corte o ar somaria brilho a mais ali.
  if (uCamH > 10.0) {
    float b = dot(uCamKm, dir), r = length(uCamKm), q = b * b - (r - uRadiusKm) * (r + uRadiusKm);
    if (q > 0.0 && b < 0.0) t1 = min(t1, -b - sqrt(q));
  }
  L = vec3(0.0); T = vec3(1.0);
  if (t1 > s.x) scatter(dir, sun, s.x, t1, uCamH < hEnd + 3.0 ? 1.0 : -1.0, jitter, L, T);
}`;
