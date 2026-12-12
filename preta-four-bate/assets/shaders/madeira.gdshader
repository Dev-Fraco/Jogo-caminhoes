// Madeira com veio em relevo, tábuas, desgaste, verniz gasto, marcas de copo e arranhões.
// Coordenadas do próprio objeto (a madeira acompanha a peça).
shader_type spatial;
#include "res://assets/shaders/ruido.gdshaderinc"

uniform vec3 cor_clara : source_color = vec3(0.52, 0.32, 0.17);
uniform vec3 cor_escura : source_color = vec3(0.26, 0.14, 0.06);
uniform int eixo = 0;          // direção do veio: 0 = x, 1 = y, 2 = z
uniform float tabua = 0.0;     // largura das tábuas (0 = peça inteira)
uniform float verniz = 0.4;    // aspereza base
uniform float semente = 0.0;
uniform vec2 meia = vec2(0.0); // meia largura/fundura do tampo (x, z) p/ gastar as quinas; 0 = não
uniform bool marcas = false;   // marcas de copo e arranhões (tampo da mesa)
uniform float relevo = 1.0;

varying vec3 lpos;

void vertex() {
	lpos = VERTEX;
}

float anel_copo(vec2 p, vec2 c, float r, float s) {
	vec2 d = p - c;
	float a = atan(d.y, d.x);
	float falha = smoothstep(0.2, 0.6, vnoise(vec2(a * 2.0 + s, s)));
	return smoothstep(0.0025, 0.0, abs(length(d) - r)) * falha;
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
	float rough = verniz + (1.0 - uso) * 0.35 + fibra * 0.12;
	// nó da madeira de vez em quando
	vec2 no_c = vec2(hash12(vec2(id, 9.1)) * 0.6 - 0.3, 0.0);
	float dn = length(vec2((a - no_c.x) * 0.5, fract((c.x - semente * 3.7) / max(tabua, 0.15)) - 0.5) * vec2(1.0, max(tabua, 0.15)));
	float no = step(0.6, hash12(vec2(id, 4.4))) * smoothstep(0.012, 0.004, dn);
	col = mix(col, cor_escura * 0.5, no);
	// quinas gastas pelo uso (fica mais clara e fosca)
	if (meia.x > 0.0) {
		float borda = min(meia.x - abs(lpos.x), meia.y - abs(lpos.z));
		float gasto = smoothstep(0.035, 0.0, borda) * (0.5 + 0.5 * fbm3(lpos.xz * 30.0));
		col = mix(col, cor_clara * 1.15, gasto * 0.5);
		rough = mix(rough, 0.85, gasto);
	}
	float risco = 0.0;
	if (marcas) {
		vec2 q = lpos.xz;
		float copo = anel_copo(q, vec2(0.31, -0.27), 0.031, 1.0) + anel_copo(q, vec2(-0.33, 0.12), 0.034, 5.0)
				+ anel_copo(q, vec2(0.18, 0.33), 0.028, 9.0) * 0.6;
		col = mix(col, cor_escura * 0.55, clamp(copo, 0.0, 1.0) * 0.6);
		// arranhões finos em várias direções
		for (int i = 0; i < 3; i++) {
			float ang = float(i) * 2.1 + 0.4;
			vec2 dir = vec2(cos(ang), sin(ang));
			float t = dot(q, dir) * 90.0 + float(i) * 3.3;
			float linha = smoothstep(0.04, 0.0, abs(fract(t) - 0.5));
			float trecho = step(0.8, vnoise(vec2(dot(q, vec2(-dir.y, dir.x)) * 9.0, floor(t) * 1.7)));
			risco = max(risco, linha * trecho);
		}
		col = mix(col, cor_clara * 1.2, risco * 0.25);
		rough = mix(rough, 0.8, risco);
		// mancha mais escura no meio (mãos, cerveja derramada)
		col *= 1.0 - 0.18 * smoothstep(0.5, 0.8, fbm3(q * 4.0 + 3.0));
	}
	col *= mix(0.2, 1.0, fresta);
	ALBEDO = col;
	ROUGHNESS = clamp(rough, 0.0, 1.0);
	SPECULAR = 0.5;
	float alt = (anel * 0.4 + fibra * 0.6) * 0.0006 + (1.0 - fresta) * -0.002 - risco * 0.0003;
	NORMAL = relevo_tela(VERTEX, NORMAL, alt * relevo, 1.0);
}
