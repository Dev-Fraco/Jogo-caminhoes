// Vidro de garrafa/copo: transparente no meio, mais opaco e brilhante na borda.
shader_type spatial;
render_mode blend_mix, cull_back, depth_draw_opaque;

uniform vec4 cor : source_color = vec4(0.35, 0.16, 0.03, 1.0);
uniform float opaco_min = 0.35;

void fragment() {
	float fr = 1.0 - abs(dot(normalize(NORMAL), normalize(VIEW)));
	float f = pow(fr, 2.0);
	ALBEDO = cor.rgb * (0.6 + 0.4 * f);
	ALPHA = clamp(mix(opaco_min, 0.95, f) * cor.a, 0.0, 1.0);
	ROUGHNESS = 0.06;
	SPECULAR = 0.9;
	RIM = 0.4;
	RIM_TINT = 0.6;
}
