// Sombra de contato suave (oclusão) debaixo dos móveis.
shader_type spatial;
render_mode unshaded, blend_mix, depth_draw_never, shadows_disabled, cull_disabled;

uniform float forca = 0.6;
uniform bool quadrada = false;
uniform float inicio = 0.25;

void fragment() {
	vec2 d = abs(UV - 0.5) * 2.0;
	float r = quadrada ? max(d.x, d.y) : length(d);
	ALBEDO = vec3(0.0);
	ALPHA = forca * (1.0 - smoothstep(inicio, 1.0, r));
}
