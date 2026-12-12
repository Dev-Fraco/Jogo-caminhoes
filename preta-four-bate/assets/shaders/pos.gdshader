// Vinheta e granulação leve de filme por cima da cena 3D (barato: não lê a tela).
shader_type canvas_item;
#include "res://assets/shaders/ruido.gdshaderinc"

uniform float vinheta = 0.6;
uniform float grao = 0.03;

void fragment() {
	vec2 d = UV - 0.5;
	d.x *= 1.25;
	float v = smoothstep(0.3, 0.9, length(d)) * vinheta;
	float n = hash12(FRAGCOORD.xy + floor(fract(TIME * 0.37) * 97.0) * 13.0);
	float a = v + grao;
	COLOR = vec4(vec3(n) * (grao / max(a, 0.001)), a);
}
