// Facho da lâmpada no ar empoeirado (luz "volumétrica" fingida).
shader_type spatial;
render_mode unshaded, blend_add, cull_disabled, depth_draw_never, shadows_disabled;

uniform vec3 cor : source_color = vec3(1.0, 0.78, 0.48);
uniform float forca = 0.09;
uniform float altura = 0.7;
varying float t;

void vertex() {
	t = 0.5 - VERTEX.y / altura;  // 0 em cima, 1 embaixo
}

void fragment() {
	float f = abs(dot(normalize(NORMAL), normalize(VIEW)));
	float a = pow(f, 2.0) * (1.0 - t) * smoothstep(0.0, 0.1, t);
	ALBEDO = cor * forca * a;
}
