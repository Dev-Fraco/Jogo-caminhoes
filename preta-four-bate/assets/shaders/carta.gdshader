// Carta do baralho (atlas). Pode trocar a cor das costas (enfeite comprado na loja).
shader_type spatial;
render_mode cull_back;
#include "res://assets/shaders/carta.gdshaderinc"
void fragment() {
	ALBEDO = cor_carta(UV);
	ROUGHNESS = 0.6;
}
