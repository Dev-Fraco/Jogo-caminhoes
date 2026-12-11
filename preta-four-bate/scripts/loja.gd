class_name Loja
extends RefCounted
## Loja de grãos de milho.
## Por enquanto tudo é GRÁTIS: comprar() só credita o milho.
## Pra cobrar em dinheiro real (R$) no Android: instalar o plugin Google Play Billing
## (GodotGooglePlayBilling), cadastrar os produtos com os mesmos ids de PACOTES no
## Google Play Console e, em comprar(), iniciar a compra e só creditar no callback de
## compra confirmada (purchase acknowledged).

const GRATIS := true

const PACOTES := [
	{"id": "milho_25", "qtd": 25, "preco": "R$ 1,99", "nome": "Punhado"},
	{"id": "milho_60", "qtd": 60, "preco": "R$ 3,99", "nome": "Cuia"},
	{"id": "milho_150", "qtd": 150, "preco": "R$ 7,99", "nome": "Saco"},
	{"id": "milho_400", "qtd": 400, "preco": "R$ 17,99", "nome": "Paiol"},
]


static func pacote(id: String) -> Dictionary:
	for p in PACOTES:
		if p.id == id:
			return p
	return {}


## Retorna quantos grãos entraram (0 se não deu).
static func comprar(id: String, perfil: Perfil) -> int:
	var p := pacote(id)
	if p.is_empty():
		return 0
	if GRATIS:
		perfil.milho += int(p.qtd)
		perfil.salvar()
		return int(p.qtd)
	return 0  # TODO: pagamento real via Google Play Billing
