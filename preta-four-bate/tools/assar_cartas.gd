extends SceneTree
## Gera assets/models/baralho_cartas.res a partir de assets/models/card.fbx + atlas.
## Rodar de novo se trocar o FBX: godot --headless --path . -s tools/assar_cartas.gd

func _init() -> void:
	var err := CardModels.bake()
	print("baralho_cartas.res: ", "ok" if err == OK else "erro %d" % err, " (", CardModels.loaded_cards().size(), " cartas)")
	quit(0 if err == OK else 1)
