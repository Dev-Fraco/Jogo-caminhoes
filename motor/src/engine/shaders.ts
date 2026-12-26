const HEAD = `#version 300 es
precision highp float;
precision highp int;
`;

/** Céu procedural, usado no fundo e também como luz ambiente e reflexo dos materiais. */
const SKY = `
uniform vec3 uZenith, uHorizon, uGround, uSunDir, uSunColor;
vec3 skyBase(vec3 d) {
  float up = clamp(d.y, 0.0, 1.0);
  vec3 c = mix(uHorizon, uZenith, 1.0 - pow(1.0 - up, 3.0));
  c = mix(c, uGround, smoothstep(0.0, -0.12, d.y));
  float s = max(dot(d, uSunDir), 0.0);
  return c + uSunColor * (0.06 * pow(s, 12.0) + 0.02 * pow(s, 3.0)) * smoothstep(-0.2, 0.1, d.y);
}
`;

export const MESH_VS = HEAD + `
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNor;
layout(location=2) in vec2 aUv;
layout(location=3) in mat4 iModel;
layout(location=7) in vec4 iColor;
layout(location=8) in vec4 iParams;
layout(location=9) in vec4 iEmit;
uniform mat4 uVP;
out vec3 vPos, vNor, vLocal, vLocalNor;
out vec2 vUv;
flat out vec4 vColor, vParams, vEmit;
void main() {
  vec4 w = iModel * vec4(aPos, 1.0);
  vPos = w.xyz;
  vec3 a = iModel[0].xyz, b = iModel[1].xyz, c = iModel[2].xyz;
  // Cofatores: normal correta mesmo com escala desigual
  vNor = cross(b, c) * aNor.x + cross(c, a) * aNor.y + cross(a, b) * aNor.z;
  vec3 s = vec3(length(a), length(b), length(c));
  vLocal = aPos * s;
  vLocalNor = aNor / max(s, 1e-4);
  vUv = aUv; vColor = iColor; vParams = iParams; vEmit = iEmit;
  gl_Position = uVP * w;
}`;

export const MESH_FS = HEAD + `
precision highp sampler2DShadow;
in vec3 vPos, vNor, vLocal, vLocalNor;
in vec2 vUv;
flat in vec4 vColor, vParams, vEmit;
uniform vec3 uCam;
uniform float uAmbient, uFog;
uniform sampler2D uTex;
uniform bool uHasTex;
uniform sampler2DShadow uShadow;
uniform mat4 uShadowVP[2];
uniform vec2 uShadowTexel; // tamanho do texel em mundo, por cascata
uniform float uShadowOn, uShadowPx;
uniform int uLightCount;
uniform vec4 uLightPos[8];   // xyz, alcance
uniform vec4 uLightColor[8]; // rgb, tipo (0 ponto, 1 holofote)
uniform vec4 uLightDir[8];   // xyz, cos do ângulo externo
out vec4 outColor;
${SKY}
vec4 sampleTex() {
  float t = vParams.z;
  if (vParams.w > 0.5) return texture(uTex, vUv * t);
  vec3 p = vLocal * t * 0.5, w = pow(abs(normalize(vLocalNor)), vec3(8.0));
  w /= w.x + w.y + w.z;
  return texture(uTex, p.zy) * w.x + texture(uTex, p.xz) * w.y + texture(uTex, p.xy) * w.z;
}
float shadowAt(int c, vec3 n) {
  float texel = c == 0 ? uShadowTexel.x : uShadowTexel.y;
  vec4 q = uShadowVP[c] * vec4(vPos + n * texel * 1.8, 1.0);
  vec3 p = q.xyz * 0.5 + 0.5;
  if (any(lessThan(p, vec3(0.01))) || any(greaterThan(p, vec3(0.99)))) return -1.0;
  p.x = (p.x + float(c)) * 0.5;
  float s = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++)
    s += texture(uShadow, vec3(p.xy + vec2(float(x) * 0.5, float(y)) * uShadowPx * 1.2, p.z - 0.0004));
  return s / 9.0;
}
float shadow(vec3 n) {
  if (uShadowOn < 0.5) return 1.0;
  float s = shadowAt(0, n);
  if (s < 0.0) s = shadowAt(1, n);
  return s < 0.0 ? 1.0 : s;
}
vec3 brdf(vec3 N, vec3 V, vec3 L, vec3 dif, vec3 f0, float a, out vec3 spec) {
  vec3 H = normalize(V + L);
  float nl = max(dot(N, L), 0.0), nv = max(dot(N, V), 1e-3), nh = max(dot(N, H), 0.0), vh = max(dot(V, H), 0.0);
  float a2 = a * a, d = nh * nh * (a2 - 1.0) + 1.0, D = a2 / (3.14159 * d * d), k = (a + 1.0) * (a + 1.0) / 8.0;
  float G = 1.0 / ((nl * (1.0 - k) + k) * (nv * (1.0 - k) + k) * 4.0);
  vec3 F = f0 + (1.0 - f0) * pow(1.0 - vh, 5.0);
  spec = F * min(D * G, 60.0) * nl;
  return dif * (1.0 - F) * nl / 3.14159;
}
void main() {
  vec3 N = normalize(gl_FrontFacing ? vNor : -vNor), V = normalize(uCam - vPos);
  if (dot(vNor, vNor) < 1e-12) N = V;
  float dist = length(uCam - vPos);
  vec3 base = vColor.rgb;
  float rough = vParams.y, metal = vParams.x;
  if (uHasTex) {
    vec4 t = sampleTex();
    // Recorte pela transparência da textura: cabelo, cílio, folha
    if (vParams.w > 1.5 && t.a < 0.4) discard;
    base *= pow(t.rgb, vec3(2.2));
    float bump = vEmit.w * 0.03 * clamp(1.0 - dist / 60.0, 0.0, 1.0);
    if (bump > 0.0) {
      vec3 px = dFdx(vPos), py = dFdy(vPos), r1 = cross(py, N), r2 = cross(N, px);
      float det = dot(px, r1);
      vec3 g = sign(det) * (dFdx(t.a) * r1 + dFdy(t.a) * r2);
      N = normalize(abs(det) * N - g * bump);
      rough = clamp(rough + (0.5 - t.a) * 0.15, 0.04, 1.0);
    }
  }
  vec3 f0 = mix(vec3(0.04), base, metal), dif = base * (1.0 - metal);
  float a = max(rough * rough, 0.003);
  vec3 cd = vec3(0.0), cs = vec3(0.0), sp;
  float nl = dot(N, uSunDir);
  if (nl > 0.0) {
    float sh = shadow(normalize(gl_FrontFacing ? vNor : -vNor));
    vec3 d = brdf(N, V, uSunDir, dif, f0, a, sp);
    cd += d * uSunColor * sh * 1.7; cs += sp * uSunColor * sh * 1.7;
  }
  for (int i = 0; i < uLightCount; i++) {
    vec3 D = uLightPos[i].xyz - vPos; float r = length(D); vec3 L = D / max(r, 1e-3);
    float w = clamp(1.0 - pow(r / uLightPos[i].w, 4.0), 0.0, 1.0), att = w * w / (r * r + 0.25);
    if (uLightColor[i].w > 0.5) att *= smoothstep(uLightDir[i].w, mix(uLightDir[i].w, 1.0, 0.35), dot(-L, uLightDir[i].xyz));
    if (att <= 0.0) continue;
    vec3 d = brdf(N, V, L, dif, f0, a, sp);
    cd += d * uLightColor[i].rgb * att; cs += sp * uLightColor[i].rgb * att;
  }
  // Ambiente: hemisfério para o difuso, céu borrado pela aspereza para o reflexo
  vec3 skyAvg = mix(uHorizon, uZenith, 0.5);
  vec3 hemi = mix(uGround * 0.55, skyAvg, N.y * 0.5 + 0.5) * uAmbient;
  cd += dif * hemi;
  vec3 R = reflect(-V, N);
  vec3 env = mix(skyBase(R), mix(uGround * 0.55, skyAvg, smoothstep(-0.6, 0.6, R.y)), smoothstep(0.1, 0.8, rough)) * uAmbient;
  float nv = max(dot(N, V), 0.0);
  vec4 r4 = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  float a004 = min(r4.x * r4.x, exp2(-9.28 * nv)) * r4.x + r4.y;
  vec2 ab = vec2(-1.04, 1.04) * a004 + r4.zw;
  cs += env * (f0 * ab.x + ab.y);
  float alpha = vColor.a;
  vec3 c = cd * alpha + cs + vEmit.rgb;
  float fog = 1.0 - exp(-pow(dist * uFog, 1.5));
  vec3 fc = skyBase(normalize(vec3(-V.x, max(-V.y, 0.02), -V.z)));
  c = mix(c, fc * alpha, fog);
  outColor = vec4(c, alpha);
}`;

/** Só profundidade (sombras) ou máscara branca (contorno da seleção). */
export const DEPTH_VS = HEAD + `
layout(location=0) in vec3 aPos;
layout(location=3) in mat4 iModel;
uniform mat4 uVP;
void main() { gl_Position = uVP * iModel * vec4(aPos, 1.0); }`;
export const DEPTH_FS = HEAD + `out vec4 o; void main() { o = vec4(1.0); }`;

export const FULL_VS = HEAD + `
out vec2 vUv;
void main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); vUv = p; gl_Position = vec4(p * 2.0 - 1.0, 1.0, 1.0); }`;

export const SKY_FS = HEAD + `
in vec2 vUv;
uniform mat4 uInvVP;
uniform vec3 uCam;
uniform float uClouds, uStars, uTime;
out vec4 o;
${SKY}
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * vn(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
void main() {
  vec4 f = uInvVP * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
  vec3 d = normalize(f.xyz / f.w - uCam), c = skyBase(d);
  float s = dot(d, uSunDir);
  if (uStars > 0.0 && d.y > 0.0) {
    vec2 g = d.xz / (d.y + 0.35) * 90.0; float r = h21(floor(g));
    c += uStars * step(0.985, r) * smoothstep(0.35, 0.0, length(fract(g) - 0.5)) * (r - 0.985) * 70.0 * smoothstep(0.0, 0.3, d.y);
  }
  c += uSunColor * smoothstep(0.99965, 0.9998, s) * 14.0 * smoothstep(-0.02, 0.02, d.y);
  if (uClouds > 0.0 && d.y > 0.01) {
    vec2 p = d.xz / (d.y + 0.12) * 1.3 + uTime * 0.004;
    float n = fbm(p), m = smoothstep(1.0 - uClouds, 1.35 - uClouds * 0.8, n + 0.2) * smoothstep(0.02, 0.25, d.y);
    float lit = clamp(0.75 + (n - fbm(p + uSunDir.xz * 0.12)) * 3.0, 0.35, 1.3);
    vec3 cc = (uHorizon * 0.7 + uSunColor * 0.13) * lit + uSunColor * 0.25 * pow(max(s, 0.0), 24.0);
    c = mix(c, cc, m * 0.88);
  }
  o = vec4(c, 1.0);
}`;

export const GRID_VS = HEAD + `
uniform mat4 uVP; uniform vec3 uCam; out vec3 vP;
void main() { vec2 p = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0; vP = vec3(uCam.x + p.x * 300.0, 0.0, uCam.z + p.y * 300.0); gl_Position = uVP * vec4(vP, 1.0); }`;
export const GRID_FS = HEAD + `
in vec3 vP; uniform vec3 uCam; out vec4 o;
float line(vec2 p) { vec2 w = fwidth(p), g = abs(fract(p - 0.5) - 0.5) / w; return (1.0 - min(min(g.x, g.y), 1.0)) * (1.0 - smoothstep(0.2, 0.7, max(w.x, w.y))); }
void main() {
  float d = distance(vP, uCam), a = max(line(vP.xz) * 0.22, line(vP.xz / 10.0) * 0.42);
  vec3 c = vec3(0.85);
  vec2 w = fwidth(vP.xz);
  if (abs(vP.z) < w.y * 1.2) { c = vec3(1.0, 0.15, 0.12); a = 0.8; }
  if (abs(vP.x) < w.x * 1.2) { c = vec3(0.12, 0.35, 1.0); a = 0.8; }
  a *= 1.0 - smoothstep(60.0, 280.0, d);
  o = vec4(c * a, a);
}`;

export const PARTICLE_VS = HEAD + `
layout(location=0) in vec4 iPos;   // xyz, tamanho
layout(location=1) in vec4 iColor; // rgb, alfa
layout(location=2) in vec2 iExtra; // rotação, brilho
uniform mat4 uVP; uniform vec3 uRight, uUp;
out vec2 vQ; out vec4 vC; flat out float vGlow;
void main() {
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0; vQ = q; vC = iColor; vGlow = iExtra.y;
  float c = cos(iExtra.x), s = sin(iExtra.x); q = mat2(c, s, -s, c) * q * iPos.w * 0.5;
  gl_Position = uVP * vec4(iPos.xyz + uRight * q.x + uUp * q.y, 1.0);
}`;
export const PARTICLE_FS = HEAD + `
in vec2 vQ; in vec4 vC; flat in float vGlow; uniform vec3 uLight; out vec4 o;
void main() { float a = smoothstep(1.0, 0.0, length(vQ)); a = a * a * vC.a; o = vGlow > 0.5 ? vec4(vC.rgb * a * 3.0, 0.0) : vec4(vC.rgb * uLight * a, a); }`;

export const DOWN_FS = HEAD + `
in vec2 vUv; uniform sampler2D uSrc; uniform vec2 uPx; uniform bool uFirst; out vec4 o;
vec3 s(vec2 d) { vec3 c = min(texture(uSrc, vUv + d * uPx).rgb, vec3(40.0)); if (uFirst) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(1.2, 3.0, l) / (1.0 + l * 0.08); } return c; }
void main() { o = vec4((s(vec2(-1, -1)) + s(vec2(1, -1)) + s(vec2(-1, 1)) + s(vec2(1, 1))) * 0.25, 1.0); }`;
export const UP_FS = HEAD + `
in vec2 vUv; uniform sampler2D uSrc; uniform vec2 uPx; out vec4 o;
void main() { vec3 c = texture(uSrc, vUv).rgb * 4.0;
  for (int i = -1; i <= 1; i += 2) { c += 2.0 * texture(uSrc, vUv + vec2(float(i), 0) * uPx).rgb + 2.0 * texture(uSrc, vUv + vec2(0, float(i)) * uPx).rgb; for (int j = -1; j <= 1; j += 2) c += texture(uSrc, vUv + vec2(float(i), float(j)) * uPx).rgb; }
  o = vec4(c / 16.0, 1.0); }`;

export const FINAL_FS = HEAD + `
in vec2 vUv; uniform sampler2D uSrc, uBloomTex, uMask; uniform float uBloom, uExposure; uniform vec2 uPx; uniform bool uOutline; out vec4 o;
vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
void main() {
  vec3 c = texture(uSrc, vUv).rgb + texture(uBloomTex, vUv).rgb * uBloom;
  vec2 q = vUv - 0.5; c *= 1.0 - dot(q, q) * 0.35;
  c = pow(aces(c * uExposure), vec3(1.0 / 2.2));
  if (uOutline) {
    float m = texture(uMask, vUv).r, e = 0.0;
    for (int i = 0; i < 12; i++) { float a = float(i) * 0.5236; e = max(e, texture(uMask, vUv + vec2(cos(a), sin(a)) * uPx * 2.2).r); }
    c = mix(c, vec3(1.0, 0.36, 0.2), clamp(e - m, 0.0, 1.0));
  }
  o = vec4(c, 1.0);
}`;
