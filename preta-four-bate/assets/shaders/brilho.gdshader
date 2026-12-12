// Halo em volta da lâmpada acesa (o "glow" que o olho vê numa luz forte).
shader_type spatial;
render_mode unshaded, blend_add, depth_draw_never, shadows_disabled, cull_disabled;

uniform vec3 cor : source_color = vec3(1.0, 0.8, 0.5);
uniform float forca = 0.6;

void vertex() {
	// sempre virado pra câmera
	MODELVIEW_MATRIX = VIEW_MATRIX * mat4(INV_VIEW_MATRIX[0], INV_VIEW_MATRIX[1], INV_VIEW_MATRIX[2], MODEL_MATRIX[3]);
}

void fragment() {
	float r = length(UV - 0.5) * 2.0;
	float g = exp(-r * r * 9.0) * 0.8 + exp(-r * 4.0) * 0.25;
	ALBEDO = cor * forca * g * (1.0 - smoothstep(0.8, 1.0, r));
}
