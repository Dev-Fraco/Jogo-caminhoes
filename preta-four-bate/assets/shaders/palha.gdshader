// Palha trançada do chapéu.
shader_type spatial;
render_mode cull_disabled;
#include "res://assets/shaders/ruido.gdshaderinc"

uniform vec3 cor : source_color = vec3(0.82, 0.68, 0.4);
varying vec3 lpos;

void vertex() {
	lpos = VERTEX;
}

void fragment() {
	float a = atan(lpos.z, lpos.x);
	float r = length(lpos.xz);
	float t = step(0.5, fract(a * 24.0 + step(0.5, fract(r * 60.0 + lpos.y * 60.0)) * 0.5));
	vec3 c = cor * (0.78 + 0.22 * t) * (0.85 + 0.2 * vnoise(vec2(a * 40.0, r * 200.0)));
	ALBEDO = c;
	ROUGHNESS = 0.85;
	BACKLIGHT = cor * 0.25;
}
