// Telhado de telha-canal visto por baixo, enegrecido de fumaça.
shader_type spatial;
#include "res://assets/shaders/ruido.gdshaderinc"

uniform vec3 cor : source_color = vec3(0.42, 0.20, 0.11);
varying vec3 wpos;

void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	float cx = wpos.x / 0.19;
	float id = floor(cx);
	float curva = abs(sin(3.14159 * cx));
	float fileira = fract(wpos.z / 0.42 + hash12(vec2(id, 1.0)) * 0.3);
	float sobrepoe = smoothstep(0.0, 0.08, fileira);
	vec3 col = cor * (0.55 + 0.45 * curva) * (0.5 + 0.5 * sobrepoe);
	col *= 0.6 + 0.6 * fbm3(wpos.xz * 3.0 + id);
	col *= 0.55 + 0.45 * hash12(vec2(id, floor(wpos.z / 0.42)));
	col *= mix(0.4, 1.0, smoothstep(0.0, 0.7, 4.0 - max(abs(wpos.x), abs(wpos.z))));
	ALBEDO = col;
	ROUGHNESS = 0.95;
	vec3 n = normalize(vec3(-cos(3.14159 * cx) * sign(sin(3.14159 * cx)) * 0.6, -1.0, 0.0));
	NORMAL = normal_de_mundo(VIEW_MATRIX, n);
}
