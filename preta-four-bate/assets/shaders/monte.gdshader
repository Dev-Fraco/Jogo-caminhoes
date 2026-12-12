// Lateral do monte de cartas: bordas de papel empilhadas.
shader_type spatial;
#include "res://assets/shaders/ruido.gdshaderinc"
varying vec3 lpos;
void vertex() {
	lpos = VERTEX;
}
void fragment() {
	float linhas = 0.5 + 0.5 * sin(lpos.y * 1500.0);
	float topo = step(0.99, abs(NORMAL.y));
	vec3 col = vec3(0.93, 0.91, 0.86) * mix(0.82 + 0.12 * linhas, 1.0, topo);
	col *= 0.95 + 0.05 * vnoise(lpos.xz * 300.0);
	ALBEDO = col;
	ROUGHNESS = 0.75;
}
