// Pele: cor com leve variação (poros, rubor) e luz que "vaza" nas bordas (orelhas, nariz).
shader_type spatial;
#include "res://assets/shaders/ruido.gdshaderinc"

uniform vec3 cor : source_color = vec3(0.8, 0.6, 0.48);
uniform float rubor = 0.0;
varying vec3 lpos;

void vertex() {
	lpos = VERTEX;
}

void fragment() {
	float n = vnoise(lpos.xy * 260.0 + lpos.z * 90.0);
	vec3 c = cor * (0.94 + 0.08 * n);
	c = mix(c, c * vec3(1.1, 0.82, 0.8), rubor);
	ALBEDO = c;
	ROUGHNESS = 0.58 - 0.1 * n;
	SPECULAR = 0.35;
	RIM = 0.15;
	RIM_TINT = 0.4;
	BACKLIGHT = cor * vec3(0.25, 0.1, 0.06);
}
