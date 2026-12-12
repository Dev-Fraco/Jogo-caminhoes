// Noite do sertão vista pela janela: céu estrelado, lua, serra e mandacaru.
shader_type spatial;
render_mode unshaded, cull_back, shadows_disabled;
#include "res://assets/shaders/ruido.gdshaderinc"

uniform float horizonte = 0.36;
uniform float tarde = 0.0;      // 1 = fim de tarde (sol se pondo), 0 = noite
uniform float chuva = 0.0;      // nublado e escuro
uniform float relampago = 0.0;  // clarão

float caixa(vec2 p, vec2 a, vec2 b, float r) {
	vec2 c = (a + b) * 0.5;
	vec2 h = (b - a) * 0.5 - r;
	vec2 d = abs(p - c) - h;
	return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r;
}

void fragment() {
	vec2 uv = vec2(UV.x, 1.0 - UV.y);
	vec3 alto = vec3(0.010, 0.018, 0.055);
	vec3 baixo = vec3(0.16, 0.12, 0.22);
	vec3 col = mix(baixo, alto, smoothstep(horizonte, 1.0, uv.y));
	// estrelas
	vec2 g = uv * vec2(90.0, 75.0);
	vec2 gi = floor(g);
	float s = hash12(gi);
	vec2 sp = vec2(hash12(gi + 3.1), hash12(gi + 7.7));
	float d = length(fract(g) - sp);
	float brilho = step(0.965, s) * smoothstep(0.12, 0.0, d) * (0.6 + 0.4 * sin(TIME * (1.0 + s * 3.0) + s * 40.0));
	col += vec3(0.9, 0.92, 1.0) * brilho * smoothstep(horizonte, horizonte + 0.2, uv.y);
	// lua
	vec2 lua = vec2(0.72, 0.8);
	float dl = length((uv - lua) * vec2(1.2, 1.0));
	col += vec3(1.0, 0.95, 0.8) * smoothstep(0.052, 0.046, dl) * (0.85 + 0.15 * fbm3(uv * 40.0));
	col += vec3(0.25, 0.25, 0.35) * smoothstep(0.35, 0.0, dl) * 0.35;
	// fim de tarde: céu laranja e rosa, sol se pondo atrás da serra, sem estrelas
	vec3 c_tarde = mix(vec3(1.0, 0.52, 0.2), vec3(0.32, 0.36, 0.62), smoothstep(horizonte, 1.0, uv.y));
	c_tarde += vec3(1.0, 0.75, 0.35) * smoothstep(0.2, 0.0, length((uv - vec2(0.62, horizonte + 0.03)) * vec2(1.0, 1.8))) * 0.9;
	col = mix(col, c_tarde, tarde);
	// chuva: nuvem pesada, risquinhos de água e o clarão do relâmpago
	col = mix(col, vec3(0.05, 0.055, 0.07) + tarde * vec3(0.12, 0.1, 0.1), chuva * 0.85);
	float risco = step(0.93, hash12(floor(vec2(uv.x * 160.0, uv.y * 8.0 + TIME * 14.0 + uv.x * 3.0))));
	col += vec3(0.35, 0.38, 0.45) * risco * chuva * 0.25;
	col += vec3(0.75, 0.8, 1.0) * relampago;
	// serra ao longe e chão
	float serra = horizonte + 0.06 * fbm3(vec2(uv.x * 3.0, 1.0)) + 0.02 * vnoise(vec2(uv.x * 14.0, 2.0));
	vec3 terra = vec3(0.025, 0.025, 0.04);
	col = mix(col, terra * 1.5, step(uv.y, serra));
	col = mix(col, terra, step(uv.y, horizonte - 0.04 + 0.01 * vnoise(vec2(uv.x * 9.0, 4.0))));
	// mandacaru
	float m = caixa(uv, vec2(0.31, 0.2), vec2(0.345, 0.66), 0.017);
	m = min(m, caixa(uv, vec2(0.24, 0.42), vec2(0.33, 0.448), 0.012));
	m = min(m, caixa(uv, vec2(0.24, 0.42), vec2(0.266, 0.58), 0.013));
	m = min(m, caixa(uv, vec2(0.33, 0.37), vec2(0.42, 0.395), 0.011));
	m = min(m, caixa(uv, vec2(0.395, 0.37), vec2(0.42, 0.53), 0.012));
	col = mix(col, vec3(0.012, 0.018, 0.02), smoothstep(0.002, -0.002, m));
	// luz de uma casa lá longe
	col += vec3(1.0, 0.7, 0.35) * smoothstep(0.008, 0.0, length((uv - vec2(0.84, horizonte + 0.01)) * vec2(1.0, 1.6)));
	col += vec3(0.4, 0.42, 0.5) * relampago * step(uv.y, horizonte + 0.1);
	ALBEDO = col;
}
