// Rede de dormir cearense: tecido listrado colorido com trama de algodão.
shader_type spatial;
render_mode cull_disabled;
#include "res://assets/shaders/ruido.gdshaderinc"

void fragment() {
	float v = UV.y;
	float faixa = floor(v * 14.0);
	vec3 cores[5] = vec3[](vec3(0.75, 0.12, 0.08), vec3(0.95, 0.72, 0.15), vec3(0.12, 0.42, 0.3),
			vec3(0.9, 0.85, 0.72), vec3(0.15, 0.25, 0.55));
	vec3 col = cores[int(mod(faixa * 3.0, 5.0))];
	float fio = 0.5 + 0.5 * sin(UV.x * 1800.0) * sin(v * 900.0);
	col *= 0.82 + 0.18 * fio;
	col *= 0.85 + 0.2 * vnoise(UV * vec2(40.0, 8.0));
	// varandas (franjas) nas bordas mais claras
	col = mix(col, vec3(0.92, 0.88, 0.78), step(0.94, abs(v - 0.5) * 2.0));
	ALBEDO = col;
	ROUGHNESS = 0.95;
	SPECULAR = 0.2;
	BACKLIGHT = col * 0.3;
}
