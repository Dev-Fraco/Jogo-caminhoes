// Piso de lajota de barro cozido, gasta, com rejunte encardido.
shader_type spatial;
#include "res://assets/shaders/ruido.gdshaderinc"

uniform float lajota = 0.33;
uniform vec3 cor_a : source_color = vec3(0.47, 0.19, 0.10);
uniform vec3 cor_b : source_color = vec3(0.62, 0.29, 0.15);
uniform vec3 cor_rejunte : source_color = vec3(0.20, 0.17, 0.14);

varying vec3 wpos;

void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	vec2 p = wpos.xz / lajota;
	vec2 id = floor(p);
	vec2 f = fract(p);
	float tv = hash12(id);
	vec3 base = mix(cor_a, cor_b, tv);
	// manchas do barro e desgaste
	float m = fbm(wpos.xz * 5.0 + id * 3.1);
	base *= 0.78 + 0.4 * m;
	float queima = vnoise(wpos.xz * 1.7 + id);
	base = mix(base, base * vec3(0.75, 0.68, 0.62), smoothstep(0.55, 0.85, queima));
	// rejunte
	vec2 e = min(f, 1.0 - f) * lajota;
	float g = smoothstep(0.003, 0.008, min(e.x, e.y));
	// sujeira acumulada perto das paredes, piso mais limpo/encerado no meio
	float centro = smoothstep(3.6, 1.5, max(abs(wpos.x), abs(wpos.z)));
	float suj = fbm3(wpos.xz * 1.2);
	vec3 col = mix(cor_rejunte, base, g);
	col *= mix(0.6, 1.0, centro) * (0.85 + 0.25 * suj);
	// cantos escuros perto das paredes
	float dp = 4.0 - max(abs(wpos.x), abs(wpos.z));
	col *= mix(0.35, 1.0, smoothstep(0.0, 0.45, dp));
	ALBEDO = col;
	float cera = smoothstep(0.35, 0.75, fbm3(wpos.xz * 2.3 + 5.0)) * centro;
	ROUGHNESS = mix(0.95, 0.38, g * cera);
	SPECULAR = 0.45;
	// rejunte afundado: bisel da lajota
	float b = 0.03;
	float sx = (1.0 - smoothstep(0.0, b, f.x)) - (1.0 - smoothstep(0.0, b, 1.0 - f.x));
	float sz = (1.0 - smoothstep(0.0, b, f.y)) - (1.0 - smoothstep(0.0, b, 1.0 - f.y));
	vec2 irr = vec2(vnoise(wpos.xz * 30.0), vnoise(wpos.xz * 30.0 + 7.0)) - 0.5;
	vec3 n = normalize(vec3(-sx * 0.6 + irr.x * 0.12, 1.0, -sz * 0.6 + irr.y * 0.12));
	NORMAL = normal_de_mundo(VIEW_MATRIX, n);
}
