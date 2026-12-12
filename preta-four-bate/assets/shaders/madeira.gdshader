// Madeira com veio, tábuas, desgaste e verniz gasto. Coordenadas do próprio objeto.
shader_type spatial;
#include "res://assets/shaders/ruido.gdshaderinc"

uniform vec3 cor_clara : source_color = vec3(0.52, 0.32, 0.17);
uniform vec3 cor_escura : source_color = vec3(0.26, 0.14, 0.06);
uniform int eixo = 0;          // direção do veio: 0 = x, 1 = y, 2 = z
uniform float tabua = 0.0;     // largura das tábuas (0 = peça inteira)
uniform float verniz = 0.4;    // aspereza base
uniform float semente = 0.0;

varying vec3 lpos;

void vertex() {
	lpos = VERTEX;
}

void fragment() {
	vec3 p = lpos + vec3(semente * 3.7);
	float a;
	vec2 c;
	if (eixo == 0) { a = p.x; c = p.zy; }
	else if (eixo == 1) { a = p.y; c = p.xz; }
	else { a = p.z; c = p.xy; }
	float id = 0.0;
	float fresta = 1.0;
	if (tabua > 0.0) {
		float k = (c.x - semente * 3.7) / tabua;
		id = floor(k);
		float e = min(fract(k), 1.0 - fract(k)) * tabua;
		fresta = smoothstep(0.0008, 0.003, e);
	}
	float h = hash12(vec2(id, 3.7 + semente));
	float w = fbm(vec2(a * 0.7, c.x * 5.0 + id * 11.0));
	float an = fract(c.x * 42.0 + c.y * 9.0 + w * 7.0 + h * 10.0);
	float anel = smoothstep(0.0, 0.25, an) * (1.0 - smoothstep(0.45, 1.0, an));
	float fibra = vnoise(vec2(a * 2.5, c.x * 240.0 + id * 50.0));
	float faixa = vnoise(vec2(a * 0.35, c.x * 55.0 + id * 9.0));
	float v = 0.2 + anel * 0.3 + fibra * 0.25 + faixa * 0.3 + (h - 0.5) * 0.3;
	vec3 col = mix(cor_escura, cor_clara, clamp(v, 0.0, 1.0));
	float uso = fbm3(vec2(a * 1.6 + id, c.x * 2.2 + c.y));
	col *= 0.82 + 0.3 * uso;
	col *= mix(0.2, 1.0, fresta);
	ALBEDO = col;
	ROUGHNESS = clamp(verniz + (1.0 - uso) * 0.35 + fibra * 0.12, 0.0, 1.0);
	SPECULAR = 0.5;
}
