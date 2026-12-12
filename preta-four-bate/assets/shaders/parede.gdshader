// Parede de reboco caiado com barra pintada embaixo (descascando), umidade e fuligem.
shader_type spatial;
#include "res://assets/shaders/ruido.gdshaderinc"

uniform vec3 cor_cal : source_color = vec3(0.80, 0.77, 0.68);
uniform vec3 cor_barra : source_color = vec3(0.13, 0.38, 0.37);
uniform float altura_barra = 1.05;
uniform float teto = 2.85;

varying vec3 wpos;

float relevo(vec2 q) {
	return vnoise(q * 22.0) * 0.6 + vnoise(q * 5.0) * 0.4;
}

void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	vec3 nw = normalize((INV_VIEW_MATRIX * vec4(NORMAL, 0.0)).xyz);
	float u = abs(nw.x) > 0.5 ? wpos.z : wpos.x;
	vec2 q = vec2(u, wpos.y);
	float m = fbm(q * 2.5);
	vec3 cal = cor_cal * (0.84 + 0.22 * m + 0.05 * vnoise(q * 45.0));
	// escorridos de chuva/infiltração
	float esc = vnoise(vec2(u * 11.0, wpos.y * 0.5));
	cal *= 1.0 - 0.14 * smoothstep(0.6, 0.95, esc) * smoothstep(teto, teto - 1.2, wpos.y);
	// barra pintada
	float borda = altura_barra + (vnoise(vec2(u * 4.0, 0.0)) - 0.5) * 0.012;
	float na_barra = 1.0 - smoothstep(borda - 0.002, borda + 0.002, wpos.y);
	float lasca = smoothstep(0.69, 0.71, fbm(q * 6.0 + 7.0) + 0.12 * (1.0 - smoothstep(0.0, 0.5, wpos.y)));
	vec3 barra = cor_barra * (0.8 + 0.3 * m);
	vec3 col = mix(cal, mix(barra, cal * 0.82, lasca), na_barra);
	// filete escuro em cima da barra
	float filete = step(borda, wpos.y) * (1.0 - step(borda + 0.025, wpos.y));
	col = mix(col, cor_barra * 0.45, filete * 0.9);
	// umidade no rodapé e fuligem perto do teto
	float umid = smoothstep(0.5, 0.0, wpos.y + (fbm3(q * 2.0) - 0.5) * 0.35);
	col *= 1.0 - 0.38 * umid;
	col *= 1.0 - 0.35 * smoothstep(teto - 0.7, teto, wpos.y);
	// cantos escuros (luz não chega direito): rodapé, teto e quinas do salão
	float canto = 4.0 - abs(u);
	float ao = smoothstep(0.0, 0.45, wpos.y) * smoothstep(0.0, 0.5, teto - wpos.y) * smoothstep(0.0, 0.6, canto);
	col *= mix(0.4, 1.0, ao);
	ALBEDO = col;
	ROUGHNESS = mix(0.95, mix(0.5, 0.95, lasca), na_barra);
	SPECULAR = 0.35;
	// reboco irregular
	float e = 0.004;
	float h0 = relevo(q);
	float dx = relevo(q + vec2(e, 0.0)) - h0;
	float dy = relevo(q + vec2(0.0, e)) - h0;
	vec3 t = normalize(cross(vec3(0.0, 1.0, 0.0), nw));
	vec3 n = normalize(nw - (t * dx + vec3(0.0, 1.0, 0.0) * dy) * 3.0);
	NORMAL = normal_de_mundo(VIEW_MATRIX, n);
}
