extends SceneTree
## Lista todas as falas que cada personagem pode dizer (em pedaços) e grava em
## tools/vozes/manifesto.json, pro sintetizar.py gerar os áudios com o Piper.
## Uso: godot --headless -s tools/vozes/gerar_falas.gd

func _initialize() -> void:
	var c := Conversa.new()
	var por := c.todas_falas()
	var lista := []
	var total := 0
	for quem in por:
		for t in por[quem]:
			lista.append({"q": quem, "t": t, "f": Conversa.arquivo(quem, t).replace("res://", "")})
		total += (por[quem] as Array).size()
		print(quem, ": ", (por[quem] as Array).size(), " pedaços")
	var f := FileAccess.open("res://tools/vozes/manifesto.json", FileAccess.WRITE)
	f.store_string(JSON.stringify(lista, "\t"))
	f.close()
	print("total: ", total)
	quit()
