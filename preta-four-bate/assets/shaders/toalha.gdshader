// Toalha da mesa: chita (flores grandes no vermelho) ou xadrez de piquenique.
shader_type spatial;
#include "res://assets/shaders/ruido.gdshaderinc"
uniform int tipo = 0; // 0 = chita, 1 = xadrez
varying vec3 wpos;
void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}
vec3 chita(vec2 p) {
	vec3 fundo = vec3(0.72, 0.08, 0.07);
	vec2 cel = floor(p * 7.0);
	vec2 f = fract(p * 7.0) - 0.5;
	float h = hash12(cel);
	f += (vec2(hash12(cel + 3.1), hash12(cel + 7.7)) - 0.5) * 0.3;
	float a = atan(f.y, f.x);
	float r = length(f);
	float petala = 0.28 + 0.08 * cos(a * 5.0 + h * 6.28);
	vec3 flor = h < 0.4 ? vec3(0.98, 0.82, 0.12) : (h < 0.75 ? vec3(0.95, 0.93, 0.85) : vec3(0.15, 0.42, 0.75));
	vec3 c = fundo;
	// folhas verdes entre as flores
	float folha = smoothstep(0.06, 0.0, abs(f.x * 0.7 + f.y - 0.35) - 0.03) * step(r, 0.48) * step(0.3, r);
	c = mix(c, vec3(0.1, 0.45, 0.18), folha);
	c = mix(c, flor, smoothstep(petala + 0.02, petala - 0.02, r));
	c = mix(c, vec3(0.9, 0.2, 0.08), smoothstep(0.09, 0.06, r));
	c = mix(c, vec3(0.15, 0.08, 0.02), smoothstep(0.035, 0.02, r));
	return c;
}
vec3 xadrez(vec2 p) {
	vec2 q = step(0.5, fract(p * 8.0));
	float n = q.x + q.y;
	vec3 branco = vec3(0.95, 0.93, 0.88);
	vec3 verm = vec3(0.75, 0.1, 0.1);
	return n < 0.5 ? branco : (n > 1.5 ? verm : mix(branco, verm, 0.5));
}
void fragment() {
	vec2 p = wpos.xz;
	if (abs(NORMAL.y) < 0.5) {
		p = vec2(wpos.x + wpos.z, wpos.y);
	}
	vec3 c = tipo == 0 ? chita(p) : xadrez(p);
	float trama = 0.5 + 0.25 * (sin(wpos.x * 1800.0) + sin(wpos.z * 1800.0));
	ALBEDO = c * (0.72 + 0.07 * trama);
	ROUGHNESS = 0.9;
}
