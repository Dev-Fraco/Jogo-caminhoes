// Carta da sua mão: sem luz, sempre legível.
shader_type spatial;
render_mode cull_back, unshaded;
#include "res://assets/shaders/carta.gdshaderinc"
void fragment() {
	ALBEDO = cor_carta(UV);
}
