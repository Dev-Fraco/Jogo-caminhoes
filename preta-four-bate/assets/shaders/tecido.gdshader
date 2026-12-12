// Tecido de roupa: trama fina e dobras suaves.
shader_type spatial;
#include "res://assets/shaders/ruido.gdshaderinc"

uniform vec3 cor : source_color = vec3(0.3, 0.45, 0.7);
uniform float trama = 900.0;
uniform float listras = 0.0;   // > 0: camisa listrada/xadrez
varying vec3 lpos;

void vertex() {
	lpos = VERTEX;
}

void fragment() {
	float w = 0.5 + 0.25 * (sin(lpos.x * trama) + sin(lpos.y * trama));
	float dobra = fbm3(lpos.xy * 14.0 + lpos.z * 7.0);
	vec3 c = cor * (0.86 + 0.1 * w) * (0.8 + 0.35 * dobra);
	if (listras > 0.0) {
		float l = step(0.5, fract(lpos.x * listras)) * 0.5 + step(0.5, fract(lpos.y * listras)) * 0.5;
		c *= 0.8 + 0.25 * l;
	}
	ALBEDO = c;
	ROUGHNESS = 0.92;
	SPECULAR = 0.25;
	NORMAL = relevo_tela(VERTEX, NORMAL, dobra * 0.004 + w * 0.0002, 1.0);
}
