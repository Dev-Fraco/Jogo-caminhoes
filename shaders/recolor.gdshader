// Recolore uma textura mantendo os detalhes (dobras do tecido, sombras da pele).
// A cor final = cor escolhida * (luminância do pixel / luminância média da textura).
shader_type spatial;
render_mode blend_mix, depth_draw_opaque, cull_back, diffuse_burley, specular_schlick_ggx;

uniform sampler2D albedo_tex : source_color, filter_linear_mipmap, repeat_enable;
uniform sampler2D normal_tex : hint_normal, filter_linear_mipmap, repeat_enable;
uniform bool use_normal = false;
uniform vec4 tint : source_color = vec4(1.0);
uniform float recolor : hint_range(0.0, 1.0) = 1.0;
uniform float roughness_value : hint_range(0.0, 1.0) = 0.85;
uniform float specular_value : hint_range(0.0, 1.0) = 0.35;

void fragment() {
	vec4 t = texture(albedo_tex, UV);
	vec3 avg = textureLod(albedo_tex, vec2(0.5), 10.0).rgb;
	float lum = dot(t.rgb, vec3(0.299, 0.587, 0.114));
	float avg_lum = max(dot(avg, vec3(0.299, 0.587, 0.114)), 0.06);
	vec3 recolored = tint.rgb * clamp(lum / avg_lum, 0.35, 1.6);
	ALBEDO = mix(t.rgb, recolored, recolor);
	ROUGHNESS = roughness_value;
	SPECULAR = specular_value;
	if (use_normal) {
		NORMAL_MAP = texture(normal_tex, UV).rgb;
	}
}
