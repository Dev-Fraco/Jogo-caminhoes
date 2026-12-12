// Chama da lamparina: gota de fogo que tremula com o vento (sempre de pé, virada pra câmera).
shader_type spatial;
render_mode unshaded, blend_add, depth_draw_never, shadows_disabled, cull_disabled;

uniform float fase = 0.0;
uniform float forca = 1.0;

void vertex() {
	// gira só em volta do eixo vertical: a chama fica de pé
	vec3 pos = MODEL_MATRIX[3].xyz;
	vec3 cam = INV_VIEW_MATRIX[3].xyz;
	vec3 f = cam - pos;
	f.y = 0.0;
	f = length(f) > 0.0001 ? normalize(f) : vec3(0.0, 0.0, 1.0);
	vec3 x = normalize(cross(vec3(0.0, 1.0, 0.0), f));
	float sx = length(MODEL_MATRIX[0].xyz);
	float sy = length(MODEL_MATRIX[1].xyz);
	mat4 m = mat4(vec4(x * sx, 0.0), vec4(0.0, sy, 0.0, 0.0), vec4(f, 0.0), vec4(pos, 1.0));
	MODELVIEW_MATRIX = VIEW_MATRIX * m;
}

void fragment() {
	float t = TIME + fase;
	float y = 1.0 - UV.y;            // 0 embaixo, 1 em cima
	float x = UV.x * 2.0 - 1.0;
	// o vento entorta a ponta e a chama estica e encolhe
	float alt = 0.85 + 0.12 * sin(t * 9.1) * sin(t * 3.7 + 1.0);
	x -= (sin(t * 7.3 + y * 5.0) * 0.12 + sin(t * 13.0) * 0.05) * y * y;
	float yy = y / alt;
	float larg = 0.62 * pow(max(sin(clamp(yy, 0.0, 1.0) * 3.14159), 0.0), 0.75) * (1.0 - yy * 0.45);
	float d = abs(x) / max(larg, 0.001);
	float corpo = (1.0 - smoothstep(0.55, 1.0, d)) * step(0.0, yy) * (1.0 - smoothstep(0.82, 1.0, yy));
	float miolo = (1.0 - smoothstep(0.0, 0.55, d)) * (1.0 - smoothstep(0.2, 0.62, yy));
	vec3 laranja = vec3(1.0, 0.42, 0.08);
	vec3 amarelo = vec3(1.0, 0.82, 0.38);
	vec3 base_azul = vec3(0.15, 0.25, 0.9) * (1.0 - smoothstep(0.0, 0.14, yy)) * (1.0 - smoothstep(0.3, 0.8, d));
	vec3 c = mix(laranja, amarelo, miolo) * corpo + vec3(1.0, 0.97, 0.85) * miolo * 0.8 + base_azul * 0.6;
	// brilho em volta da chama
	float r = length(vec2(x * 0.8, (y - 0.32) * 1.1));
	c += vec3(1.0, 0.55, 0.2) * exp(-r * r * 6.0) * 0.12;
	ALBEDO = c * forca;
}
