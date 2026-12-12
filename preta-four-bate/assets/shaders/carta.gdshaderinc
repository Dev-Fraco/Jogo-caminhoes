// Parte comum das cartas (com luz e sem luz).
uniform sampler2D atlas : source_color, filter_linear_mipmap_anisotropic;
uniform vec3 verso_cor = vec3(0.04, 0.24, 0.45);
uniform float trocar = 0.0;
const vec4 VERSO_UV = vec4(0.135, 0.78, 0.25, 1.0);
vec3 cor_carta(vec2 uv) {
	vec4 c = texture(atlas, uv);
	if (trocar > 0.5 && uv.x > VERSO_UV.x && uv.x < VERSO_UV.z && uv.y > VERSO_UV.y) {
		float azul = c.b - max(c.r, c.g);
		float k = smoothstep(0.08, 0.2, azul);
		float l = dot(c.rgb, vec3(0.3, 0.59, 0.11));
		c.rgb = mix(c.rgb, clamp(verso_cor * (l / 0.21), 0.0, 1.0), k);
	}
	return c.rgb;
}
