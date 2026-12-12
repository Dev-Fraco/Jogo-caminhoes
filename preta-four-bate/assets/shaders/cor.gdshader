// Correção de cor de cinema (só no modo BONITO: lê a tela inteira).
shader_type canvas_item;
uniform sampler2D tela : hint_screen_texture, filter_linear;
uniform float saturacao = 0.95;
uniform vec3 tom : source_color = vec3(1.02, 1.0, 0.95);

void fragment() {
	vec3 c = texture(tela, SCREEN_UV).rgb;
	float l = dot(c, vec3(0.299, 0.587, 0.114));
	c = mix(vec3(l), c, saturacao);
	c = mix(c, c * c * (3.0 - 2.0 * c), 0.35);
	c *= tom;
	c = mix(c, c + vec3(0.0, 0.01, 0.03), 1.0 - smoothstep(0.0, 0.25, l));
	COLOR = vec4(c, 1.0);
}
