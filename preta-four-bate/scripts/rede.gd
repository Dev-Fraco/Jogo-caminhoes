class_name Rede
extends Node
## Jogo online na rede local (mesmo Wi-Fi): um celular abre a mesa (anfitrião) e
## os outros entram. Quem abre a mesa é o "servidor": embaralha, dá as cartas, joga
## pelos robôs e manda pra cada celular só o que aquele jogador pode ver.
##
## Mesa pública: aparece na lista de quem está no mesmo Wi-Fi.
## Sala privada: só entra quem digitar o código (o código é o endereço do celular
## do anfitrião na rede, então funciona mesmo se a lista não achar a mesa).

signal sala_mudou
signal mesas_mudaram
signal conectado
signal falhou(motivo: String)
signal caiu(motivo: String)
signal evento(d: Dictionary)
signal pedido_recebido(cadeira: int, acao: String, arg: Variant)
signal saiu(cadeira: int)

const PORTA := 47810
const PORTA_BUSCA := 47811
const VERSAO_REDE := 2
const ORDEM_CADEIRAS := [2, 1, 3]  # o 1º convidado senta na frente do anfitrião

var ativo := false
var anfitriao := false
var publica := true
var codigo := ""
var ip := ""
var sala: Array = [null, null, null, null]  # {nick, avatar, id, peer, milho} por cadeira
var minha_cadeira := 0
var partida_comecou := false
var mesas := {}  # ip -> {nome, codigo, vagas, visto}
var perfil: Perfil
var _peer: ENetMultiplayerPeer
var _udp: PacketPeerUDP
var _busca: PacketPeerUDP
var _beacon_t := 0.0
var _conectando_t := -1.0


func _ready() -> void:
	multiplayer.peer_connected.connect(_on_peer_entrou)
	multiplayer.peer_disconnected.connect(_on_peer_saiu)
	multiplayer.connected_to_server.connect(_on_conectou)
	multiplayer.connection_failed.connect(func(): _falha("Não deu pra conectar na mesa."))
	multiplayer.server_disconnected.connect(_on_servidor_caiu)


# ------------------------------------------------------------------ endereço e código

## IPv4 deste aparelho na rede local (Wi-Fi ou roteador do celular).
static func ip_local() -> String:
	var melhor := ""
	for a in IP.get_local_addresses():
		if a.contains(":"):
			continue
		if a.begins_with("192.168.") or a.begins_with("10.") or _is_172(a):
			if melhor == "" or a.begins_with("192.168."):
				melhor = a
	return melhor


static func _is_172(a: String) -> bool:
	if not a.begins_with("172."):
		return false
	var b := int(a.split(".")[1])
	return b >= 16 and b <= 31


## Código de 5 números = os dois últimos pedaços do endereço (ex.: 192.168.0.23 -> 00023).
static func codigo_de(ip_txt: String) -> String:
	var p := ip_txt.split(".")
	if p.size() != 4:
		return ""
	return "%05d" % (int(p[2]) * 256 + int(p[3]))


static func ip_do_codigo(cod: String) -> String:
	cod = cod.strip_edges().replace("-", "").replace(" ", "")
	if not cod.is_valid_int():
		return ""
	var n := int(cod)
	if n < 0 or n > 65535:
		return ""
	var meu := ip_local()
	var base := meu.split(".")
	if base.size() != 4:
		base = PackedStringArray(["192", "168", "0", "0"])
	return "%s.%s.%d.%d" % [base[0], base[1], n / 256, n % 256]


# ------------------------------------------------------------------ anfitrião

func criar(pub: bool) -> String:
	sair()
	_peer = ENetMultiplayerPeer.new()
	var err := _peer.create_server(PORTA, 3)
	if err != OK:
		_peer = null
		return "Não deu pra abrir a mesa (porta ocupada?)."
	multiplayer.multiplayer_peer = _peer
	ativo = true
	anfitriao = true
	publica = pub
	partida_comecou = false
	minha_cadeira = 0
	ip = ip_local()
	codigo = codigo_de(ip) if ip != "" else "-----"
	sala = [_eu(0), null, null, null]
	_udp = PacketPeerUDP.new()
	_udp.set_broadcast_enabled(true)
	sala_mudou.emit()
	return ""


func _eu(peer: int) -> Dictionary:
	return {"nick": perfil.nick, "avatar": perfil.avatar, "id": perfil.id, "peer": peer, "milho": perfil.milho}


func vagas() -> int:
	var n := 0
	for s in sala:
		if s == null:
			n += 1
	return n


func cadeira_do_peer(peer: int) -> int:
	for i in 4:
		if sala[i] != null and int(sala[i].peer) == peer:
			return i
	return -1


func _on_peer_entrou(_id: int) -> void:
	pass  # espera o "ola" com os dados do jogador


func _on_peer_saiu(id: int) -> void:
	if not anfitriao:
		return
	var c := cadeira_do_peer(id)
	if c < 0:
		return
	sala[c] = null
	_mandar_sala()
	saiu.emit(c)


@rpc("any_peer", "reliable")
func _ola(d: Dictionary) -> void:
	if not anfitriao:
		return
	var peer := multiplayer.get_remote_sender_id()
	if int(d.get("v", 0)) != VERSAO_REDE:
		_recusa.rpc_id(peer, "Versão diferente do jogo. Atualizem os dois celulares.")
		return
	if partida_comecou:
		_recusa.rpc_id(peer, "A partida dessa mesa já começou.")
		return
	var cad := -1
	for c in ORDEM_CADEIRAS:
		if sala[c] == null:
			cad = c
			break
	if cad < 0:
		_recusa.rpc_id(peer, "A mesa está cheia.")
		return
	sala[cad] = {"nick": str(d.get("nick", "Jogador")).left(16), "avatar": int(d.get("avatar", 0)),
		"id": str(d.get("id", "")), "peer": peer, "milho": maxi(0, int(d.get("milho", 0)))}
	_bem_vindo.rpc_id(peer, cad, codigo, publica)
	_mandar_sala()


func _mandar_sala() -> void:
	if anfitriao:
		_sala.rpc(sala)
	sala_mudou.emit()


## Anfitrião manda um evento pra quem está na cadeira c.
func enviar(c: int, d: Dictionary) -> void:
	if not anfitriao or sala[c] == null or int(sala[c].peer) == 0:
		return
	_ev.rpc_id(int(sala[c].peer), d)


func peers_na_sala() -> Array:
	var out: Array = []
	for i in 4:
		if sala[i] != null and int(sala[i].peer) != 0:
			out.append(i)
	return out


func fechar_entrada() -> void:
	partida_comecou = true


# ------------------------------------------------------------------ convidado

func procurar() -> void:
	if _busca != null:
		return
	_busca = PacketPeerUDP.new()
	if _busca.bind(PORTA_BUSCA) != OK:
		_busca = null


func parar_busca() -> void:
	if _busca != null:
		_busca.close()
		_busca = null
	mesas.clear()


func entrar(ip_alvo: String) -> void:
	sair()
	_peer = ENetMultiplayerPeer.new()
	var err := _peer.create_client(ip_alvo, PORTA)
	if err != OK:
		_peer = null
		falhou.emit("Endereço inválido.")
		return
	multiplayer.multiplayer_peer = _peer
	ativo = true
	anfitriao = false
	ip = ip_alvo
	_conectando_t = 7.0


func entrar_codigo(cod: String) -> void:
	var alvo := ip_do_codigo(cod)
	if alvo == "":
		falhou.emit("Código inválido: são 5 números.")
		return
	entrar(alvo)


func _on_conectou() -> void:
	_ola.rpc_id(1, {"v": VERSAO_REDE, "nick": perfil.nick, "avatar": perfil.avatar, "id": perfil.id, "milho": perfil.milho})


@rpc("authority", "reliable")
func _bem_vindo(cad: int, cod: String, pub: bool) -> void:
	_conectando_t = -1.0
	minha_cadeira = cad
	codigo = cod
	publica = pub
	conectado.emit()


@rpc("authority", "reliable")
func _recusa(motivo: String) -> void:
	_falha(motivo)


@rpc("authority", "reliable")
func _sala(l: Array) -> void:
	sala = l
	sala_mudou.emit()


@rpc("authority", "reliable")
func _ev(d: Dictionary) -> void:
	evento.emit(d)


## Convidado pede uma jogada pro anfitrião.
func pedir(acao: String, arg: Variant = null) -> void:
	if ativo and not anfitriao:
		_pedido.rpc_id(1, acao, arg)


@rpc("any_peer", "reliable")
func _pedido(acao: String, arg: Variant) -> void:
	if not anfitriao:
		return
	var c := cadeira_do_peer(multiplayer.get_remote_sender_id())
	if c > 0:
		pedido_recebido.emit(c, acao, arg)


func _on_servidor_caiu() -> void:
	var era := ativo
	sair()
	if era:
		caiu.emit("O anfitrião fechou a mesa.")


func _falha(m: String) -> void:
	_conectando_t = -1.0
	sair()
	falhou.emit(m)


func sair() -> void:
	_conectando_t = -1.0
	if _peer != null:
		_peer.close()
		_peer = null
	multiplayer.multiplayer_peer = OfflineMultiplayerPeer.new()
	if _udp != null:
		_udp.close()
		_udp = null
	ativo = false
	anfitriao = false
	partida_comecou = false
	sala = [null, null, null, null]


# ------------------------------------------------------------------ loop

func _process(delta: float) -> void:
	if _conectando_t > 0.0:
		_conectando_t -= delta
		if _conectando_t <= 0.0:
			_falha("A mesa não respondeu. Confira o código e se estão no mesmo Wi-Fi.")
	# Anfitrião de mesa pública avisa a rede que a mesa existe
	if anfitriao and publica and not partida_comecou and _udp != null:
		_beacon_t -= delta
		if _beacon_t <= 0.0:
			_beacon_t = 1.0
			var msg := JSON.stringify({"jogo": "pfb", "v": VERSAO_REDE, "nome": perfil.nick,
				"codigo": codigo, "vagas": vagas(), "avatar": perfil.avatar}).to_utf8_buffer()
			var alvos := ["255.255.255.255"]
			var p := ip.split(".")
			if p.size() == 4:
				alvos.append("%s.%s.%s.255" % [p[0], p[1], p[2]])
			for a in alvos:
				_udp.set_dest_address(a, PORTA_BUSCA)
				_udp.put_packet(msg)
	# Quem está procurando escuta os avisos
	if _busca != null:
		var mudou := false
		while _busca.get_available_packet_count() > 0:
			var pk := _busca.get_packet()
			var de := _busca.get_packet_ip()
			var d = JSON.parse_string(pk.get_string_from_utf8())
			if d is Dictionary and d.get("jogo", "") == "pfb":
				var novo := not mesas.has(de)
				mesas[de] = {"nome": str(d.get("nome", "?")), "codigo": str(d.get("codigo", "")),
					"vagas": int(d.get("vagas", 0)), "avatar": int(d.get("avatar", 0)),
					"v": int(d.get("v", 0)), "visto": Time.get_ticks_msec()}
				mudou = mudou or novo
		var agora := Time.get_ticks_msec()
		for k in mesas.keys():
			if agora - int(mesas[k].visto) > 4000:
				mesas.erase(k)
				mudou = true
		if mudou:
			mesas_mudaram.emit()
