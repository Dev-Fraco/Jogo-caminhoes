export const TRANSMITTANCE_GLSL = /* glsl */`
uniform sampler2D uTrans;
uniform float uAtmH;
vec3 sunTransmittance(float hKm, float mu) {
  float x = clamp((mu + 0.25) / 1.25, 0.0, 1.0);
  float y = sqrt(clamp(hKm / uAtmH, 0.0, 1.0));
  // Centros dos texels: a tabela tem 128×32 amostras nas pontas do intervalo.
  return texture2D(uTrans, vec2((x * 127.0 + 0.5) / 128.0, (y * 31.0 + 0.5) / 32.0)).rgb;
}`;

/** Ruído de valor com malha periódica: sem emenda entre blocos vizinhos. */
export const NOISE_GLSL = /* glsl */`
float hash31(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float vnoise(vec3 p, float period) {
  vec3 i = floor(p), f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  vec3 a = mod(i, period), b = mod(i + 1.0, period);
  return mix(
    mix(mix(hash31(a), hash31(vec3(b.x, a.y, a.z)), f.x), mix(hash31(vec3(a.x, b.y, a.z)), hash31(vec3(b.x, b.y, a.z)), f.x), f.y),
    mix(mix(hash31(vec3(a.x, a.y, b.z)), hash31(vec3(b.x, a.y, b.z)), f.x), mix(hash31(vec3(a.x, b.y, b.z)), hash31(b), f.x), f.y), f.z);
}`;
