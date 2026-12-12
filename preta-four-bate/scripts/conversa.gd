class_name Conversa
extends RefCounted
## O "cérebro" da conversa com o pessoal da mesa. Funciona sem internet:
## entende a frase por palavras-chave (sem acento, sem pontuação), descobre com
## quem você está falando e responde com o jeito de cada um, sabendo o que está
## acontecendo na partida (quem está ganhando, de quem é a vez, suas cartas...).

## Quem pode responder. "lugar" é a cadeira do bot (ou -1 pro Tonho da rede).
const PERSONAGENS := {
	"chico": {"nome": "Chico", "apelidos": ["chico", "seu chico", "chicao", "dono do bar"],
		"tom": 0.9, "ritmo": 1.0},
	"ze": {"nome": "Zé Bigode", "apelidos": ["ze bigode", "seu ze", "ze", "bigode", "zezinho", "velho"],
		"tom": 0.72, "ritmo": 0.88},
	"raimundo": {"nome": "Raimundo", "apelidos": ["raimundo", "mundinho", "mundim", "raimundinho"],
		"tom": 1.05, "ritmo": 1.12},
	"tonho": {"nome": "Tonho", "apelidos": ["tonho", "da rede", "na rede", "rede", "antonio", "tonhao"],
		"tom": 0.85, "ritmo": 0.8},
}

## Intenções: nome -> palavras-chave (regex sobre o texto já normalizado).
## A ordem importa no empate: as primeiras ganham.
const INTENCOES := [
	["meu_nome_e", ["\\bmeu nome (e|eh) (\\w+)", "\\bpode me chamar de (\\w+)", "\\bme chamo (\\w+)"]],
	["qual_meu_nome", ["\\bqual (e |eh )?(o )?meu nome", "\\bsabe meu nome", "\\bcomo eu me chamo"]],
	["dica", ["\\bdica", "\\bme ajud", "\\bajuda\\b", "\\bo que (eu )?(jogo|descarto|faco|faço)", "\\bqual carta",
		"\\bque carta", "\\bconselho", "\\bdescarto (o|a|qual)", "\\bpego (o )?lixo", "\\bcompro\\b"]],
	["placar", ["\\bquem (ta|esta|tá) (ganhando|na frente|perdendo)", "\\bplacar", "\\bquanto (de )?milho (voce|vc|tu)",
		"\\bquantos graos", "\\bganhando\\b", "\\bperdendo\\b", "\\bquem (e|eh) o (pato|lider)"]],
	["meu_milho", ["\\bquanto (de milho )?(eu )?tenho", "\\bquanto (de )?milho (eu )?tenho", "\\bquantos graos (eu )?tenho", "\\bmeu milho", "\\bmeus graos", "\\beu to (ganhando|perdendo)"]],
	["cartas", ["\\bquantas cartas", "\\bperto de bater", "\\bvai bater", "\\bfalta quanto", "\\b(ta|esta) armad",
		"\\btua mao", "\\bsua mao", "\\bmao boa", "\\bmao ruim", "\\bblef"]],
	["vez", ["\\bvez de quem", "\\bde quem (e|eh) a vez", "\\bminha vez", "\\banda logo", "\\bjoga logo", "\\bdemora",
		"\\bvai logo", "\\bande\\b", "\\bbora jogar", "\\bacorda pra jogar", "\\bse avexe"]],
	["regra_preta", ["\\b(o que|que) (e|eh) (a |uma )?preta", "\\bcomo (e|faz) (a |uma )?preta", "\\bregra da preta", "\\bpreta\\b.*\\b(como|que|o que)\\b|\\b(como|que)\\b.*\\bpreta\\b"]],
	["regra_four", ["\\b(o que|que) (e|eh) (o |um )?four", "\\bcomo (e|faz) (o |um )?four", "\\bregra do four", "\\bcaca ao four", "\\bfour\\b"]],
	["regras", ["\\bcomo (se )?(joga|bate|ganha)", "\\bregra", "\\bcomo funciona", "\\btrinca", "\\bsequencia",
		"\\bensina", "\\bnao sei jogar", "\\bquantas cartas (precisa|pra bater)"]],
	["aposta", ["\\bapost", "\\bvale quanto", "\\bpote", "\\bcacife"]],
	["robo", ["\\brobo\\b", "\\binteligencia artificial", "\\bvoce (e|eh) (um )?(bot|maquina|computador|programa)",
		"\\b(e|eh) de verdade", "\\bvoce existe"]],
	["xingar", ["\\bidiota", "\\bburro", "\\bbesta\\b", "\\bimbecil", "\\botario", "\\bcala a boca", "\\bchato\\b", "\\bmerda"]],
	["provocar", ["\\b(vou|vamo|vamos) (te )?(ganhar|lascar|quebrar|vencer|depenar|limpar)", "\\b(voce|vc|tu) (e|eh|ta|esta|joga) (ruim|fraco|mal)",
		"\\bperdedor", "\\bpatinho", "\\bnao sabe jogar", "\\bse prepara", "\\btreme\\b", "\\bchora\\b", "\\bpato\\b"]],
	["elogio", ["\\b(voce|vc|tu) (e|eh|joga|jogou) (bom|bem|demais|fera|muito)", "\\bboa jogada", "\\bparabens",
		"\\bmandou bem", "\\barrasou", "\\bcraque", "\\bgente boa", "\\blegal\\b", "\\bsimpatic"]],
	["piada", ["\\bpiada", "\\banedota", "\\bme faz rir", "\\bengracad", "\\bconta (uma|outra) (piada|boa)", "\\boutra piada"]],
	["causo", ["\\bcauso", "\\bhistoria", "\\bconta (uma|outra|ai|algo|alguma)", "\\bse lembra", "\\bno seu tempo", "\\bantigamente"]],
	["bebida", ["\\bcachaca", "\\bcerveja", "\\bbebida", "\\bbeber", "\\bpinga", "\\bdose\\b", "\\bcajuina", "\\bcafe\\b",
		"\\bagua\\b", "\\brefrigerante", "\\bgelada", "\\bsede\\b", "\\bbrinde", "\\bsaude\\b"]],
	["comida", ["\\bcomida", "\\bfome", "\\bcomer\\b", "\\btapioca", "\\bbuchada", "\\bpanelada", "\\bcarne de sol",
		"\\bcuscuz", "\\btira.?gosto", "\\bpetisco", "\\bbaiao de dois", "\\bjantar", "\\balmoco"]],
	["futebol", ["\\bfutebol", "\\bceara\\b", "\\bfortaleza\\b", "\\bvozao", "\\bleao\\b", "\\bseu time", "\\btime\\b",
		"\\bjogo de bola", "\\bclassico", "\\bcopa\\b", "\\bselecao"]],
	["musica", ["\\bmusica", "\\bforro", "\\bgonzaga", "\\bsanfona", "\\bcanta", "\\bxote\\b", "\\bxaxado", "\\bdanca",
		"\\bvaquejada", "\\bradio\\b"]],
	["tempo", ["\\bchuva", "\\bchover", "\\bcalor", "\\bquente", "\\bsol\\b", "\\binverno", "\\bseca\\b", "\\bo tempo",
		"\\bfrio\\b", "\\bventilador", "\\bmuriçoca|\\bmuricoca|\\bmariposa|\\binseto"]],
	["rede", ["\\bquem (e|eh|ta) (aquele|esse|ali) na rede", "\\bacorda", "\\bdormindo", "\\bcochil", "\\bpreguic",
		"\\bvem jogar", "\\bse balanc"]],
	["bar", ["\\bbar\\b", "\\besse lugar", "\\bdono", "\\bfreezer", "\\bbodega", "\\bsinuca", "\\bquadro|\\bcartaz"]],
	["familia", ["\\bmulher\\b", "\\besposa", "\\bcasad", "\\bfilho", "\\bfamilia", "\\bnamorad", "\\bneto", "\\bsolteir"]],
	["idade", ["\\bquantos anos", "\\bsua idade", "\\bidade\\b", "\\b(tu|voce|vc) (e|eh) (velho|novo)"]],
	["origem", ["\\bde onde", "\\bonde (voce|vc|tu) mora", "\\bonde nasceu", "\\bsua terra", "\\bmora onde"]],
	["trabalho", ["\\btrabalh", "\\bprofissao", "\\bemprego", "\\bfaz da vida", "\\bganha a vida", "\\bservico"]],
	["nome", ["\\b(qual|como) (e |eh )?(o )?(seu|teu) nome", "\\bquem (e|eh) (voce|vc|tu)", "\\bcomo (te|se|tu te) chama",
		"\\bteu nome", "\\bseu nome"]],
	["sorte", ["\\bsorte", "\\bazar", "\\breza", "\\bsanto\\b", "\\bpadim|\\bpadre cicero", "\\bamuleto", "\\bmandinga"]],
	["horas", ["\\bque horas", "\\bhoras sao", "\\btarde\\b.*\\bembora"]],
	["tudo_bem", ["\\btudo bem", "\\btudo bom", "\\bcomo (vai|vao|ta|tá|esta|estao|voce ta|tu ta)", "\\bbeleza\\b",
		"\\btudo certo", "\\bcomo e que ta", "\\bse sentindo", "\\bcomo anda"]],
	["obrigado", ["\\bobrigad", "\\bvaleu", "\\bbrigad", "\\bagradec", "\\bdeus lhe pague"]],
	["tchau", ["\\btchau", "\\bate (mais|logo|amanha)", "\\bvou (embora|nessa|dormir)", "\\bfui\\b", "\\bfalou\\b"]],
	["rindo", ["\\b(k{3,}|(ha){2,}|(rs){2,}|(he){2,}|(hu){2,})", "\\bque engracado", "\\bmorri de rir"]],
	["sim", ["^(sim|quero|claro|pode|bora|vamos|vamo|aceito|manda|uhum|isso|com certeza|opa quero|pode ser|ok|beleza)\\b"]],
	["nao", ["^(nao|não|agora nao|deixa|depois|obrigado nao|dispenso|nem|nunca)\\b"]],
	["saudacao", ["^(oi|ola|opa|eai|e ai|fala|salve|eae|ei|hey|boa|bom dia|boa tarde|boa noite)\\b", "\\bbom dia", "\\bboa tarde",
		"\\bboa noite", "\\bboas"]],
	["repete", ["\\brepete", "\\bo que (voce|vc|tu) (disse|falou)", "\\bnao entendi", "\\bfala de novo", "\\bcomo e que e"]],
]

## Respostas por intenção e personagem. "*" serve pra qualquer um.
## Marcas trocadas na hora: {eu} seu nome, {quem} quem fala, {lider}, {lider_milho},
## {meu_milho}, {milho} milho de quem fala, {cartas}, {vez}, {pato}.
const R := {
	"saudacao": {
		"chico": ["Opa, {eu}! Seja bem-vindo ao meu bar.", "Eita, {eu}! Chegue, chegue, a mesa é sua.", "Boa noite, {eu}! Quer uma cajuína geladinha?"],
		"ze": ["Boa noite, meu filho.", "Hum. Oi, {eu}. Senta direito nessa cadeira.", "Oi, oi. Fala baixo que eu tô contando as cartas."],
		"raimundo": ["E aí, {eu}! Bora perder milho hoje?", "Fala, {eu}! Chegou o pato da noite, foi?", "Oxe, {eu}! Tava com saudade de ganhar de tu."],
		"tonho": ["Hmm... oi... quem me acordou?", "Ôpa... boa noite... vou só fechar o olho de novo."],
	},
	"tudo_bem": {
		"chico": ["Tudo na paz, graças a Deus. O bar cheio e o freezer gelando!", "Tô bem, macho! Melhor ainda se tu perder um milhinho pra mim.", "Rapaz, tô arretado de bem. E tu?"],
		"ze": ["Do jeito que Deus quer. A coluna dói, mas a mão ainda é boa.", "Vivendo, meu filho. Com setenta e quatro anos, acordar já é lucro.", "Tô bem. Melhor quando ninguém demora pra jogar."],
		"raimundo": ["Tô ótimo! E vou ficar melhor quando bater essa rodada.", "De boa, visse! Só a moto que tá dando trabalho.", "Tô na melhor fase da vida, rapaz. Sente o cheiro da vitória?"],
		"tonho": ["Tô bem... a rede tá boa... o vento tá bom...", "Cansado... balançar cansa, sabia?"],
	},
	"nome": {
		"chico": ["Eu sou o Chico, o dono desse bar aqui. Francisco de Assis, mas ninguém me chama assim.", "Chico, macho! Tá escrito lá na placa: Bar do Chico."],
		"ze": ["José Bigode da Silva. Mas pode chamar de Zé Bigode, que é como o povo conhece.", "Zé Bigode, meu filho. Esse bigode tem mais história que tu."],
		"raimundo": ["Raimundo Nonato, mas os amigos chamam de Mundinho. Os inimigos também.", "Sou o Raimundo, o mototáxi mais rápido do bairro!"],
		"tonho": ["Tonho... Antônio... sei lá, chama de Tonho.", "Me chamam de Tonho da Rede. Adivinha por quê."],
	},
	"idade": {
		"chico": ["Tenho cinquenta e dois, mas o coração é de vinte!", "Cinquenta e dois anos, trinta deles atrás desse balcão."],
		"ze": ["Setenta e quatro anos, meu filho. Já jogava preta quando teu avô usava fralda.", "Setenta e quatro. E ainda ganho de muito menino novo aqui."],
		"raimundo": ["Trinta e um, no auge! Jovem, bonito e bom de carta.", "Tenho trinta e um, mas jogo como quem tem cem de experiência."],
		"tonho": ["Sei não... uns quarenta? Perdi a conta cochilando."],
	},
	"origem": {
		"chico": ["Sou de Quixadá, terra das pedras bonitas. Vim pra cá novinho e abri o bar.", "Quixadá, macho! Lá onde as pedras parecem gente."],
		"ze": ["Nasci em Juazeiro do Norte, terra do meu Padim. Fui vaqueiro no sertão a vida toda.", "Juazeiro, meu filho. Vim pra cá quando a seca de oitenta e três apertou."],
		"raimundo": ["Sou daqui mesmo, nascido e criado no bairro. Conheço cada buraco dessas ruas.", "Daqui, rapaz! Nunca saí nem quero sair."],
		"tonho": ["Do sertão... lá onde a rede é mais fresca."],
	},
	"trabalho": {
		"chico": ["Eu cuido do bar, ora! Sirvo cachaça, conto causo e ganho no baralho.", "Sou comerciante. Esse bar é minha vida e meu sustento."],
		"ze": ["Fui vaqueiro quarenta anos. Hoje sou aposentado e professor de baralho de graça.", "Aposentado, meu filho. Trabalhei muito pra hoje só jogar."],
		"raimundo": ["Sou mototaxista! Se precisar de corrida, é só chamar. Pago a gasolina com teu milho.", "Piloto a moto o dia todo e de noite piloto o baralho."],
		"tonho": ["Trabalho? Hmm... eu testo a qualidade das redes.", "Já trabalhei muito... semana passada... acho."],
	},
	"familia": {
		"chico": ["Sou casado com a Dona Socorro faz vinte e cinco anos. Ela que faz o tira-gosto.", "Tenho três filhos, todos crescidos. Nenhum quis cuidar do bar."],
		"ze": ["Fiquei viúvo faz dez anos. Tenho seis filhos e catorze netos.", "Minha véia, que Deus a tenha, era a melhor jogadora de preta do Cariri."],
		"raimundo": ["Solteiro e disponível! Mas só caso com quem ganhar de mim no baralho.", "Tenho uma namorada, mas ela diz que eu gosto mais do baralho que dela."],
		"tonho": ["A rede é minha companheira fiel."],
	},
	"placar": {
		"*": ["Quem tá na frente é {lider}, com {lider_milho} grãos.", "Agora quem manda é {lider}, com {lider_milho} de milho. E o pato da mesa é {pato}."],
		"chico": ["Olha ali, {lider} tá com {lider_milho} grãos. Mas a noite é longa, macho!"],
		"ze": ["{lider} tá na frente com {lider_milho}. Mas quem ri por último ri melhor."],
		"raimundo": ["{lider} tá com {lider_milho}. Por enquanto, né?"],
	},
	"meu_milho": {
		"*": ["Tu tem {meu_milho} grãos de milho, {eu}.", "Teu monte tá com {meu_milho} grãos."],
		"raimundo": ["Tu tem {meu_milho} grãos. Daqui a pouco vem tudo pra mim!"],
		"ze": ["Tu tá com {meu_milho}. Cuida bem deles, que milho não nasce em mesa."],
	},
	"cartas": {
		"chico": ["Tô com {cartas} cartas, mas minha cara não entrega nada, macho!", "Hum, tá querendo saber demais, né? Olha teu jogo!"],
		"ze": ["Meu filho, quem pergunta das cartas dos outros é porque não sabe das suas.", "Tô com {cartas} na mão. Mais que isso, só Deus sabe."],
		"raimundo": ["Tô armadinho, visse? Daqui a pouco eu bato!", "Minha mão tá linda, rapaz. Vai se preparando."],
		"tonho": ["Eu nem tô jogando, homem... deixa eu dormir."],
	},
	"vez": {
		"*": ["Quem joga agora é {vez}.", "Agora é {vez}."],
		"ze": ["Calma, menino! A pressa é inimiga da preta. Quem joga agora é {vez}.", "Agora é {vez}. E ninguém apressa um velho, viu?"],
		"raimundo": ["Agora é {vez}! Anda logo que eu tenho corrida amanhã cedo!"],
	},
	"regra_preta": {
		"*": ["Preta é uma sequência só de cartas pretas, de espadas ou de paus. Quando alguém tem preta na mão e aposta, ganha milho de todo mundo!"],
		"ze": ["A preta, meu filho, é uma sequência toda preta, de espadas ou de paus. É o jogo mais bonito que tem. Quem tem, aposta e cobra da mesa."],
	},
	"regra_four": {
		"*": ["Four é quando alguém bate e aí todo mundo vai atrás de uma carta a mais pra fechar quatro de um jogo. Quem fizer o four primeiro leva o pote do four!"],
		"ze": ["O four vem depois que alguém bate: a turma continua comprando do monte pra completar um jogo de quatro. Pode ter até três cartas do lixo, mas a carta que fecha o four tem que vir do monte, viu?"],
	},
	"regras": {
		"*": ["É simples: cada um tem nove cartas e precisa formar três jogos. Jogo é trinca, três cartas do mesmo valor, ou sequência do mesmo naipe. Fechou os três, bate!"],
		"ze": ["Escuta o velho: nove cartas na mão, três jogos de três. Trinca é tudo igual, tipo três reis. Sequência é tudo do mesmo naipe em ordem. Compra uma, descarta uma, até bater."],
		"raimundo": ["Monta três jogos com as nove cartas: trinca ou sequência do mesmo naipe. Fácil! Difícil é ganhar de mim."],
	},
	"aposta": {
		"chico": ["Aqui a gente aposta em milho, que é pra ninguém sair liso de verdade!", "Aposta de preta e de four, macho. Quem tem jogo bom, aposta!"],
		"ze": ["Aposta com a cabeça, não com o coração. Já vi muito homem perder a colheita assim."],
		"raimundo": ["Eu aposto tudo! Quem não arrisca não petisca."],
	},
	"dica": {
		"*": ["{dica}"],
	},
	"provocar": {
		"chico": ["Ganhar de mim? No meu próprio bar? Só se for em sonho, macho!", "Rapaz, conversa é bom, mas carta na mesa é melhor."],
		"ze": ["Meu filho, eu jogo isso faz sessenta anos. Já ganhei de gente muito mais braba que tu.", "Fala muito e joga pouco. Conheço teu tipo."],
		"raimundo": ["Oxe, tá se achando, é? Vamo ver no fim da rodada quem chora!", "Ganhar de mim? Te conheço, tu treme quando pega carta boa!", "Tô morrendo de medo. Olha eu tremendo aqui. Kkkk."],
		"tonho": ["Briga não... deixa o povo dormir."],
	},
	"elogio": {
		"chico": ["Obrigado, macho! Volte sempre ao Bar do Chico.", "Assim tu me deixa encabulado!"],
		"ze": ["Hum. Obrigado, meu filho. Tu também não é dos piores.", "É experiência, meu filho. Muitos anos de mesa."],
		"raimundo": ["Eu sei, eu sei! Sou bom mesmo.", "Valeu! Mas não vou pegar leve contigo por causa disso, não!"],
		"tonho": ["Obrigado... acho... o que foi que eu fiz?"],
	},
	"xingar": {
		"chico": ["Ei, ei, aqui é bar de família! Respeito na mesa, macho.", "Calma, rapaz. Toma uma água e esfria a cabeça."],
		"ze": ["Mais respeito com os mais velhos, menino!", "No meu tempo, quem falasse assim levava um puxão de orelha."],
		"raimundo": ["Oxe, tá nervoso porque tá perdendo, é?", "Pode xingar, que milho no meu monte não sai por causa disso."],
		"tonho": ["Shhh... grito não..."],
	},
	"robo": {
		"chico": ["Robô? Eu? Rapaz, eu sou feito de cachaça e café!", "Se eu fosse robô, já tinha consertado esse ventilador velho."],
		"ze": ["Robô é esse celular que tu não larga. Eu sou é gente."],
		"raimundo": ["Robô nada, rapaz! Robô não erra, e eu erro de vez em quando. Só de vez em quando."],
		"tonho": ["Robô cochila? Então não sou."],
	},
	"piada": {
		"chico": [
			"O cearense chegou no médico e disse: doutor, eu tô com uma dor aqui, outra ali, outra acolá. O médico disse: macho, tu tá é com o dedo quebrado!",
			"Sabe por que o baralho nunca vai pra praia? Porque tem medo de perder o naipe de copas no mar!",
			"Um bebo entrou aqui e pediu: Chico, me dá uma que não faz mal. Eu dei um copo d'água. Ele nunca mais voltou!",
		],
		"ze": [
			"No meu tempo o jumento era o carro da gente. Um dia o meu empacou e eu disse: anda, desgraçado! E ele: anda tu, que eu tô de folga!",
			"O sujeito perguntou: Zé, qual o segredo pra viver muito? Eu disse: não morrer, meu filho. Só isso.",
		],
		"raimundo": [
			"O passageiro subiu na minha moto e disse: vai devagar que eu tenho medo. Eu disse: e eu, que tenho que pagar a prestação?",
			"Sabe qual a diferença entre tu e um pato? O pato pelo menos sabe nadar! Kkkk.",
			"Um cara disse que ia me ganhar no baralho. Até hoje tá procurando o milho dele.",
		],
		"tonho": ["Sabe o que o preguiçoso falou pra rede? Nada... ele tava com preguiça de falar."],
	},
	"causo": {
		"chico": [
			"Uma vez entrou aqui um homem dizendo que era o melhor jogador do Ceará. Perdeu até o chapéu! Tá ali pendurado até hoje.",
			"Teve uma noite que faltou luz e a gente jogou preta na luz de vela até de manhã. Foi a melhor noite do bar.",
		],
		"ze": [
			"Quando eu era vaqueiro, passei três dias atrás de uma vaca fujona no meio da caatinga. Quando achei, ela tava na porta da minha casa me esperando.",
			"Em sessenta e oito ganhei um jumento numa partida de preta. O bicho era mais esperto que o dono antigo.",
			"Meu pai me ensinou esse jogo debaixo de um pé de juazeiro. Dizia: quem tem paciência, bate.",
		],
		"raimundo": [
			"Semana passada levei uma senhora com duas galinhas na garupa. No meio do caminho, uma fugiu e eu passei meia hora correndo atrás da galinha!",
			"Uma vez fiz preta, four e bati na mesma rodada. Ninguém acredita, mas o Chico viu!",
		],
		"tonho": ["Uma vez dormi tanto nessa rede que acordei na festa de São João... do ano seguinte."],
	},
	"bebida": {
		"chico": ["Tem cajuína, cerveja gelada e uma cachacinha de Viçosa que é uma beleza. Quer uma?", "Pra quem tá ganhando, a primeira é por conta da casa! Quer?"],
		"ze": ["Eu fico no meu cafezinho. Cachaça a essa hora me derruba.", "Uma dose de cachaça antes do jantar abre o apetite. Mas só uma!"],
		"raimundo": ["Eu não bebo, que amanhã tem corrida cedo. Mas uma cajuína eu aceito!", "Chico, desce uma gelada aí pra comemorar minha vitória!"],
		"tonho": ["Traz uma água de coco aqui pra rede, alguém..."],
	},
	"comida": {
		"chico": ["A Dona Socorro fez uma panelada hoje que tá de lamber os dedos.", "Tem tira-gosto de carne de sol com macaxeira. Bora?"],
		"ze": ["Bom mesmo é um baião de dois com queijo coalho. Isso é comida de gente.", "Cuscuz com leite de manhã e buchada no domingo. É assim que se vive muito."],
		"raimundo": ["Tô com uma fome... Chico, tem tapioca aí?", "Depois daqui vou comer um espetinho na praça. Quem perder paga!"],
		"tonho": ["Comer dá sono... quer dizer, mais sono..."],
	},
	"futebol": {
		"chico": ["Aqui é Vozão, macho! Ceará até morrer!", "O Ceará vai ganhar o clássico, pode escrever. O Raimundo que se prepare."],
		"ze": ["No meu tempo o futebol era raiz. Hoje é tudo cheio de frescura.", "Eu torço pro Ceará desde mil novecentos e sessenta. Já sofri muito."],
		"raimundo": ["Aqui é Leão do Pici! Fortaleza é o maior do Nordeste!", "O Chico torce pro Ceará, coitado. Sofre no bar e sofre no estádio."],
		"tonho": ["Futebol eu assisto... de olho fechado."],
	},
	"musica": {
		"chico": ["Aqui no bar só toca forró pé de serra! Sanfona, zabumba e triângulo.", "Quando a mesa termina, a gente bota um xote e dança até cansar."],
		"ze": ["Luiz Gonzaga é o rei, meu filho. O resto é imitação.", "Asa Branca me faz chorar até hoje. Lembra minha terra."],
		"raimundo": ["Eu curto um forró das antigas, mas também gosto de um piseiro.", "Já fui em vaquejada só pra ver o forró depois."],
		"tonho": ["Uma musiquinha de ninar agora ia bem..."],
	},
	"tempo": {
		"chico": ["Esse calor tá de lascar! Por isso que eu liguei o ventilador.", "Se chover esse ano, eu faço festa no bar de graça!"],
		"ze": ["Quando a formiga sobe na parede, é chuva certa. Aprendi no sertão.", "Já vi seca de três anos. Calor desse aqui é brincadeira."],
		"raimundo": ["Calor bom pra tomar uma cajuína gelada!", "Andar de moto nesse sol é sofrimento, rapaz."],
		"tonho": ["O ventinho da rede resolve qualquer calor."],
	},
	"rede": {
		"chico": ["Aquele ali é o Tonho. Vem todo dia, não joga e não consome. Só balança!", "O Tonho? Deixa ele. A rede é dele mais que minha."],
		"ze": ["Esse Tonho é o homem mais preguiçoso do Ceará. E olha que a concorrência é grande."],
		"raimundo": ["Ô Tonho, acorda! Vem perder milho com a gente!", "O Tonho só levanta dessa rede quando o Chico serve comida de graça."],
		"tonho": ["Tô acordado... só tô descansando os olhos.", "Vou jogar não... a rede tá balançando sozinha, é só empurrar o pé na parede."],
	},
	"bar": {
		"chico": ["Esse bar tem trinta anos, macho. Já passou muita gente boa por aqui.", "Bar do Chico: cachaça boa, baralho honesto e causo de graça!"],
		"ze": ["Venho nesse bar desde que o Chico era magro. Faz tempo."],
		"raimundo": ["Melhor bar do bairro! O Chico só é ruim de baralho."],
		"tonho": ["Melhor rede da cidade fica nesse bar."],
	},
	"sorte": {
		"chico": ["Sorte no jogo, azar no amor! Por isso que eu tô sempre perdendo.", "Eu tenho uma ferradura atrás da porta. Funciona às vezes."],
		"ze": ["Meu Padim Ciço me protege. Mas carta boa ele não manda, não.", "Sorte é pra quem não sabe jogar, meu filho."],
		"raimundo": ["Eu não preciso de sorte, eu tenho talento!", "Beijei a carta antes de pegar. Agora vai!"],
		"tonho": ["Sorte é ter uma rede boa..."],
	},
	"horas": {
		"*": ["Agora são {horas}.", "Olha lá no relógio: {horas}."],
		"chico": ["São {horas}. O bar só fecha quando o último sair!"],
		"ze": ["{horas}. Hora de velho tá dormindo, mas eu tô aqui ganhando."],
	},
	"obrigado": {
		"chico": ["Por nada, macho! Aqui é tudo família.", "Disponha!"],
		"ze": ["Não tem de quê, meu filho."],
		"raimundo": ["De nada! Mas não espera ajuda na rodada."],
		"tonho": ["Hmm... de nada..."],
	},
	"tchau": {
		"chico": ["Já vai? Volte sempre ao Bar do Chico!", "Vá com Deus, macho! Amanhã tem mais."],
		"ze": ["Vá com Deus, meu filho. E treina mais!"],
		"raimundo": ["Vai fugir com medo de perder, é? Kkkk. Até mais!"],
		"tonho": ["Tchau... fecha a porta devagar..."],
	},
	"rindo": {
		"chico": ["Kkkk, tu é danado!", "Rapaz, tu ri à toa!"],
		"ze": ["Hum. Ri não, que a rodada tá séria.", "Hehe. Tu me lembra meu neto."],
		"raimundo": ["Kkkk, essa foi boa!", "Ri agora, que depois tu chora!"],
		"tonho": ["Hehe... zzz..."],
	},
	"meu_nome_e": {
		"*": ["Prazer! Agora não esqueço mais teu nome.", "Nome bonito! Tá bom, vou lembrar."],
		"ze": ["Prazer, meu filho. Na minha idade eu esqueço, mas vou tentar lembrar."],
	},
	"qual_meu_nome": {
		"*": ["Tu é {eu_x}, ora!", "{eu_x}, claro! Acha que eu esqueço?"],
		"ze": ["Hum... {eu_x}! Viu? A cabeça ainda funciona."],
	},
	"repete": {
		"*": ["Eu disse: {ultima}"],
	},
	"desconhecido": {
		"chico": ["Hein? Fala de novo, macho, que o ventilador tá barulhento.", "Rapaz, não entendi foi nada. Mas joga aí!", "Hum, interessante. Mas vamos focar no jogo?", "Pergunta isso pro Zé, que ele sabe de tudo."],
		"ze": ["Hein? Fala mais alto, meu filho, que eu já tô meio surdo.", "Não entendi nada. A juventude de hoje fala tudo enrolado.", "Isso aí eu não sei, não. Pergunta outra coisa."],
		"raimundo": ["Oxe, que conversa é essa? Joga aí!", "Não entendi, mas concordo! Kkkk.", "Fala direito, homem, que eu não tô entendendo nada."],
		"tonho": ["Hmm? Hã? O quê?", "Zzz... hum... depois tu me conta."],
	},
}

## Ofertas que esperam um sim ou não.
const OFERTAS := {
	"bebida_chico": {"sim": ["Saindo uma cajuína geladinha! Por conta da casa.", "Boa! Uma cachacinha pra esquentar o jogo!"],
		"nao": ["Tá bom, mas se mudar de ideia é só falar."]},
	"piada": {"sim": [], "nao": ["Tá bom, então vamos jogar."]},
	"comida_chico": {"sim": ["Vou pedir pra Dona Socorro caprichar no tira-gosto!"], "nao": ["Então depois tu prova."]},
}

const FIM_PERGUNTA := {
	"chico": {"bebida": "bebida_chico", "comida": "comida_chico"},
}

## Comentários espontâneos durante o jogo.
const COMENTARIOS := {
	"ganhei": {
		"chico": ["Bati, macho! Passa o milho!", "Eita que essa foi bonita!", "Na minha casa é assim!"],
		"ze": ["Isso é experiência, meu filho.", "O velho ainda tem lenha pra queimar!", "Bati. Aprendam."],
		"raimundo": ["Bati, bati, bati! Chora não!", "Falei que ia ganhar! Falei!", "Mais uma pro Mundinho!"],
	},
	"perdi": {
		"chico": ["Eita, lascou!", "Rapaz, que mão ruim.", "Na próxima eu pego vocês."],
		"ze": ["No meu tempo isso não acontecia.", "Hum. Sorte de principiante.", "Tá bom, tá bom."],
		"raimundo": ["Oxe! Roubaram!", "Não acredito, tava quase!", "Essa não valeu, vamo de novo!"],
	},
	"voce_ganhou": {
		"chico": ["Parabéns, {eu}! Tu tá com tudo hoje.", "Rapaz, tu tá impossível hoje!"],
		"ze": ["Bem jogado, {eu}. Tô de olho em tu.", "Essa foi bonita, meu filho."],
		"raimundo": ["Sorte, isso foi sorte!", "Tá bom, {eu}, essa foi tua. A próxima é minha!"],
	},
	"caca": {
		"chico": ["Bora atrás do four!", "Agora é caça ao four, macho!"],
		"ze": ["Calma que o four vem.", "Caça ao four, todo mundo atento!"],
		"raimundo": ["O four é meu, ninguém pega!", "Bora, bora, quero esse four!"],
	},
	"chuva": {
		"chico": ["Lá vem a goteira de novo! Cadê o balde?", "Eita, chuva boa! O sertão agradece!"],
		"ze": ["Chuva assim no meu tempo era festa.", "Hum, chuva. Amanhã o feijão agradece."],
		"raimundo": ["Oxe, que toró! Ninguém sai daqui agora!", "Chuva no sertão, macho! Bora comemorar!"],
		"tonho": ["Eita, chuva! Vou molhar minha rede!", "Fecha essa janela, que a chuva tá entrando na rede!"],
	},
	"maria": {
		"chico": ["Já vou, mulher! É só essa rodada!", "Tô indo, Maria! Deixa eu bater primeiro!", "Guarda o meu prato, que eu já vou!"],
	},
	"pegou_teu": {
		"chico": ["Tu tava esperando essa, né? Pois agora é minha!", "Obrigado pela carta, viu! Era o que eu queria.", "Valeu, parceiro! Me ajudou foi muito."],
		"ze": ["Hum. Obrigado, meu filho. Essa servia.", "Soltou a carta errada. Aprende.", "Essa aqui era minha faz tempo."],
		"raimundo": ["Tu tava esperando essa, né, cabra safado? Pois é minha!", "Rá! Me deu de presente!", "Brigado, macho! Continua soltando assim!"],
	},
	"pegou_lixo": {
		"chico": ["Essa me serve, obrigado!", "Vem cá, belezinha."],
		"ze": ["Essa eu quero.", "Obrigado, compadre."],
		"raimundo": ["Essa é minha, sai da frente!", "Tava doidinho por essa!"],
	},
	"levou_meu": {
		"chico": ["Eita, era essa que tu queria, é?", "Rapaz, soltei foi o que não devia."],
		"ze": ["Hum. Vou ficar de olho em tu.", "Levou minha carta, né? Tá anotado."],
		"raimundo": ["Oxe, tu tava de tocaia nessa, foi?", "Ah, não! Dei de bandeja!", "Pega, pega, que eu não queria mesmo!"],
	},
	"gato": {
		"chico": ["Sai daí, gato da peste!", "Eita, gato desgraçado, quebrou minha garrafa!"],
	},
	"allin": {
		"chico": ["Vou com tudo, macho! Paga quem for homem!", "É tudo ou nada, bora ver!"],
		"ze": ["Hoje eu boto tudo na mesa. Quero ver quem paga.", "O velho vai com tudo, meu filho."],
		"raimundo": ["All in! Todo o milho! Quem tem coragem?", "Tudo na preta! Corre não, corre não!"],
	},
}

## Outro personagem se metendo na conversa ({n} = quem falou antes).
const APARTES := {
	"piada": {"chico": ["Kkkk, essa é velha, {n}!", "Rapaz, essa foi boa!"], "ze": ["Hum. Já ouvi melhores.", "Essa eu contava em mil novecentos e setenta."],
		"raimundo": ["Kkkkkk, essa foi demais!", "Que piada ruim, {n}! Kkkk."]},
	"causo": {"chico": ["É verdade, eu tava lá!", "Esse causo cresce toda vez que conta, {n}."], "ze": ["Mentira tem perna curta, {n}.", "Hum, quando eu contei esse era diferente."],
		"raimundo": ["De novo esse causo, {n}?", "Essa eu vi, é verdade!"]},
	"provocar": {"chico": ["Ih, o clima esquentou na mesa!"], "ze": ["Deixa de conversa e joga, menino."], "raimundo": ["Bota pra ele, {n}!", "Ui, essa doeu!"]},
	"futebol": {"chico": ["Vozão! Vozão!", "Ceará é o maior, {n} que não entende!"], "ze": ["Futebol de hoje é tudo comprado."], "raimundo": ["Leão! Fortaleza é o maior do Nordeste!", "Coitado do {n}, não sabe nada de bola."]},
	"robo": {"chico": ["Robô aqui só o ventilador."], "ze": ["Robô? Esse menino assiste muito filme."], "raimundo": ["Se fosse robô, ganhava sempre. Não é o caso do {n}!"]},
	"elogio": {"chico": ["Eita, tá puxando o saco!"], "ze": ["Elogio não ganha rodada."], "raimundo": ["E eu? Ninguém me elogia?"]},
}

var nome_jogador := "Você"
var apelido := ""  # nome que o jogador disse na conversa ("meu nome é...")
var _recentes := {}  # personagem -> últimas frases ditas (pra não repetir)
var _ultima := {}  # personagem -> última frase
var _oferta := {}  # {"quem": id, "tipo": chave em OFERTAS, "ate": tempo}
var _ultimo_quem := ""
var _ultimo_tempo := -100.0


## Tira acentos, pontuação e espaços repetidos.
static func normalizar(t: String) -> String:
	t = t.to_lower()
	var de := "áàâãäéèêëíìîïóòôõöúùûüçñ"
	var para := "aaaaaeeeeiiiiooooouuuucn"
	var out := ""
	for ch in t:
		var i := de.find(ch)
		if i >= 0:
			out += para[i]
		elif (ch >= "a" and ch <= "z") or (ch >= "0" and ch <= "9") or ch == " ":
			out += ch
		else:
			out += " "
	var r := RegEx.new()
	r.compile(" +")
	return r.sub(out, " ", true).strip_edges()


## Pra quem a frase foi dita. Devolve os ids citados pelo nome (pode ser vários).
static func destinatarios(norm: String, presentes: Array) -> Array:
	var achados := []
	var t := " " + norm + " "
	for id in presentes:
		for ap in PERSONAGENS[id].apelidos:
			if t.find(" " + ap + " ") >= 0:
				achados.append(id)
				break
	if achados.is_empty():
		for todos in ["pessoal", "galera", "todo mundo", "voces", "vcs", "turma", "povo"]:
			if t.find(" " + todos + " ") >= 0:
				return presentes.filter(func(x): return x != "tonho")
	return achados


static func intencao(norm: String) -> Dictionary:
	var melhor := {"nome": "desconhecido", "pontos": 0, "match": null}
	var r := RegEx.new()
	for par in INTENCOES:
		var pontos := 0
		var m: RegExMatch = null
		for padrao in par[1]:
			r.compile(padrao)
			var mm := r.search(norm)
			if mm:
				pontos += 1
				if m == null:
					m = mm
		if pontos > melhor.pontos:
			melhor = {"nome": par[0], "pontos": pontos, "match": m}
	return melhor


## Conversa principal. ctx traz o estado do jogo (veja game._contexto_conversa).
## Devolve a lista de respostas: [{"quem": id, "texto": String}].
func responder(frase: String, ctx: Dictionary) -> Array:
	var norm := normalizar(frase)
	if norm == "":
		return []
	var presentes: Array = ctx.get("presentes", ["chico", "ze", "raimundo", "tonho"])
	var agora: float = ctx.get("tempo", 0.0)
	var alvos := destinatarios(norm, presentes)
	var it := intencao(norm)
	var nome: String = it.nome

	# sim/não respondendo uma oferta
	if (nome == "sim" or nome == "nao") and not _oferta.is_empty() and agora < float(_oferta.ate):
		var o: Dictionary = OFERTAS[_oferta.tipo]
		var quem: String = _oferta.quem
		_oferta = {}
		var lista: Array = o[nome]
		var m := _montar(_escolher(quem, R.piada), quem, ctx) if lista.is_empty() else _montar(lista[randi() % lista.size()], quem, ctx)
		_ultima[quem] = m
		return [fala(quem, m)]
	if nome == "sim" or nome == "nao":
		nome = "desconhecido" if nome == "nao" else "rindo"

	if nome == "meu_nome_e" and it.match:
		var m: RegExMatch = it.match
		var n := m.get_string(m.get_group_count())
		if n != "":
			apelido = n.capitalize()
			nome_jogador = apelido
			ctx["eu"] = apelido

	# quem responde
	if alvos.is_empty():
		if nome == "rede":
			alvos = ["tonho"] if "tonho" in presentes else []
		if alvos.is_empty() and _ultimo_quem in presentes and agora - _ultimo_tempo < 12.0:
			alvos = [_ultimo_quem]  # continua a conversa com quem falou por último
		if alvos.is_empty() and ctx.has("olhando") and str(ctx.olhando) in presentes:
			alvos = [str(ctx.olhando)]
		if alvos.is_empty():
			var bots := presentes.filter(func(x): return x != "tonho")
			if bots.is_empty():
				bots = presentes
			if bots.is_empty():
				return []
			alvos = [bots[randi() % bots.size()]]
	if alvos.size() > 2:
		alvos.shuffle()
		alvos = alvos.slice(0, 2)

	var out := []
	for quem in alvos:
		var tabela: Dictionary = R.get(nome, R.desconhecido)
		var texto := _montar(_escolher(quem, tabela), quem, ctx)
		if nome == "repete":
			texto = _ultima.get(quem, "Eu não disse nada ainda!")
		out.append({"quem": quem, "texto": texto})
		_ultima[quem] = texto
		# ofertas que esperam resposta
		if FIM_PERGUNTA.has(quem) and FIM_PERGUNTA[quem].has(nome) and texto.ends_with("?"):
			_oferta = {"quem": quem, "tipo": FIM_PERGUNTA[quem][nome], "ate": agora + 15.0}
		elif nome == "piada":
			_oferta = {"quem": quem, "tipo": "piada", "ate": agora + 10.0}
	# de vez em quando outro personagem se mete na conversa
	if out.size() == 1 and nome in ["piada", "causo", "provocar", "futebol", "robo", "elogio"] and randf() < 0.45:
		var outros := presentes.filter(func(x): return x != out[0].quem and x != "tonho")
		if not outros.is_empty():
			var o: String = outros[randi() % outros.size()]
			var extra := _aparte(nome, o, out[0].quem)
			if extra != "":
				out.append({"quem": o, "texto": extra})
	_ultimo_quem = out[-1].quem if out.size() == 1 else out[0].quem
	_ultimo_tempo = agora
	return out.map(func(x): return fala(x.quem, x.texto))


## Comentário espontâneo: {"quem", "texto", "partes"} (vazio se não tiver).
func comentario(evento: String, quem: String, ctx: Dictionary) -> Dictionary:
	if not COMENTARIOS.has(evento) or not COMENTARIOS[evento].has(quem):
		return {}
	return fala(quem, _montar(_escolher(quem, COMENTARIOS[evento]), quem, ctx))


func _aparte(nome: String, quem: String, de: String) -> String:
	var n: String = PERSONAGENS[de].nome
	if not APARTES.has(nome) or not APARTES[nome].has(quem):
		return ""
	var l: Array = APARTES[nome][quem]
	return str(l[randi() % l.size()]).replace("{n}", n)


func _escolher(quem: String, tabela: Dictionary) -> String:
	var lista: Array = []
	if tabela.has(quem):
		lista.append_array(tabela[quem])
	if tabela.has("*"):
		lista.append_array(tabela["*"])
	if lista.is_empty():
		lista = R.desconhecido.get(quem, R.desconhecido.chico)
	var rec: Array = _recentes.get(quem, [])
	var opcoes := lista.filter(func(x): return not x in rec)
	if opcoes.is_empty():
		opcoes = lista
	var f: String = opcoes[randi() % opcoes.size()]
	rec.append(f)
	if rec.size() > 6:
		rec.pop_front()
	_recentes[quem] = rec
	return f


## Monta a frase "marcada": números, cartas e nomes do jogador ficam entre ⟦ ⟧
## pra virar texto na tela (visivel) e pedaços de áudio gravados (partes).
func _montar(t: String, quem: String, ctx: Dictionary) -> String:
	var t_h := str(ctx.get("horas", "0:0")).split(":")
	var subs := {
		"{eu_x}": "⟦x:%s⟧" % str(ctx.get("eu", nome_jogador)),
		"{eu}": "⟦v:%s⟧" % str(ctx.get("eu", nome_jogador)),
		"{quem}": str(PERSONAGENS.get(quem, {"nome": quem}).nome),
		"{lider}": str(ctx.get("lider", "ninguém")),
		"{lider_milho}": "⟦n:%d⟧" % int(ctx.get("lider_milho", 0)),
		"{pato}": str(ctx.get("pato", "ninguém")),
		"{meu_milho}": "⟦n:%d⟧" % int(ctx.get("meu_milho", 0)),
		"{milho}": "⟦n:%d⟧" % int(ctx.get("milho", {}).get(quem, 0)),
		"{cartas}": "⟦n:%d⟧" % int(ctx.get("cartas", {}).get(quem, 9)),
		"{vez}": str(ctx.get("vez", "ninguém")),
		"{dica}": str(ctx.get("dica", DICA.calma)),
		"{horas}": "⟦n:%d⟧ e ⟦n:%d⟧" % [int(t_h[0]), int(t_h[1]) if t_h.size() > 1 else 0],
		"{ultima}": str(_ultima.get(quem, "nada")),
	}
	if quem == "tonho" and t.find("{cartas}") >= 0:
		t = "Eu nem tô jogando, homem."
	for k in subs:
		t = t.replace(k, subs[k])
	return t


# ------------------------------------------------------------------ voz gravada

## Como cada um chama o jogador na fala gravada (o nome dele não dá pra gravar antes).
const VOCATIVO := {"chico": "macho", "ze": "meu filho", "raimundo": "rapaz", "tonho": "homem", "menino": "macho", "maria": "homem"}

## O menino do lado do jogador dando pitaco ({carta} = a carta que ele aponta).
const PITACOS := {
	"lixo": ["Ei ⟦v:macho⟧, tu pega essa aí do lixo!", "Pega o {carta} do lixo, ⟦v:macho⟧!", "Essa do lixo serve, pega ela, oh!",
		"Pega essa aí, pega! Encaixa no teu jogo!"],
	"monte": ["Essa do lixo não presta não, compra do monte!", "Puxa do monte, ⟦v:macho⟧!", "Deixa essa do lixo, vai no monte!",
		"Compra do monte que vem coisa boa!"],
	"joga": ["Joga essa aqui, oh!", "Joga o {carta}, ⟦v:macho⟧, esse aí não serve pra nada!", "Essa aqui, oh, joga fora essa!",
		"Solta o {carta}!", "Joga essa daqui, oh, essa aqui!"],
	"bate": ["Bate, ⟦v:macho⟧! Bate logo!", "Tu já pode bater! Aperta aí, aperta!", "Eita, bate, bate!"],
	"preta": ["Tu tem a preta! Mostra a preta, ⟦v:macho⟧!", "Olha a preta aí! Aperta na preta!"],
	"four": ["Olha o four! Aperta no four, ⟦v:macho⟧!", "Tu tem o four, mostra logo!"],
	"ganhou": ["Eita, ganhamo! Eu te falei!", "Kkkk, tá vendo? Fui eu que ensinei!", "Ganhamo, ⟦v:macho⟧! Bora de novo!"],
	"perdeu": ["Ah, perdemo, ⟦v:macho⟧. Na próxima tu me escuta!", "Eu falei pra jogar a outra!", "Oxe, perdemo! Tu não me escuta!"],
	"vez": ["Agora é tu, ⟦v:macho⟧!", "Tua vez, bora!"],
}
const NOMES_FALA := ["você", "Chico", "Zé Bigode", "Raimundo", "ninguém"]
const DICA := {
	"calma": "Joga com calma e presta atenção no lixo.",
	"menu": "Começa a partida primeiro, que aí eu te ajudo.",
	"espera": "Agora é a vez de {vez}. Fica de olho no lixo pra ver se alguém joga carta que te serve.",
	"bateu": "Tu já bateu! Agora compra do monte e torce pra sair o four.",
	"descartar": "Eu descartava o {carta}.",
	"lixo": "Pega o {carta} do lixo, que ele encaixa no teu jogo.",
	"monte": "Compra do monte, que o lixo não te serve agora.",
	"base": " Tu já tem {cobre} cartas formando jogo.",
}
const VALOR_FALA := {1: "ás", 11: "valete", 12: "dama", 13: "rei", 14: "ás", 2: "dois", 3: "três", 4: "quatro",
	5: "cinco", 6: "seis", 7: "sete", 8: "oito", 9: "nove", 10: "dez"}
const NAIPE_FALA := ["espadas", "copas", "ouros", "paus"]
const UNIDADES := ["zero", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze",
	"doze", "treze", "quatorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove"]
const DEZENAS := ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"]
const CENTENAS := ["", "cento", "duzentos", "trezentos", "quatrocentos", "quinhentos", "seiscentos", "setecentos",
	"oitocentos", "novecentos"]


static func montar_dica(tipo: String, vez := "", carta := -1, cobre := 0) -> String:
	var t: String = DICA.get(tipo, DICA.calma)
	if cobre >= 3:
		t += DICA.base
	return t.replace("{vez}", vez).replace("{carta}", "⟦c:%d⟧" % carta).replace("{cobre}", "⟦n:%d⟧" % cobre)


static func carta_texto(c: int) -> String:
	return "%s de %s" % [VALOR_FALA.get(Rules.rank(c), str(Rules.rank(c))), NAIPE_FALA[Rules.suit(c)]]


static func _ate_99(n: int) -> String:
	if n < 20:
		return UNIDADES[n]
	return DEZENAS[n / 10] + ("" if n % 10 == 0 else " e " + UNIDADES[n % 10])


## Número falado em pedaços que a gente grava: 289 -> ["duzentos", "e", "oitenta e nove"].
static func numero_palavras(n: int) -> Array:
	n = clampi(n, 0, 9999)
	if n < 100:
		return [_ate_99(n)]
	if n < 1000:
		if n == 100:
			return ["cem"]
		var r := n % 100
		var h: String = CENTENAS[n / 100]
		return [h] if r == 0 else [h, "e", _ate_99(r)]
	var mil: Array = [] if n / 1000 == 1 else numero_palavras(n / 1000)
	mil.append("mil")
	var resto := n % 1000
	if resto == 0:
		return mil
	if resto < 100 or resto % 100 == 0:
		mil.append("e")
	mil.append_array(numero_palavras(resto))
	return mil


static func visivel(m: String) -> String:
	var r := RegEx.new()
	r.compile("⟦(\\w):([^⟧]*)⟧")
	var out := m
	for mm in r.search_all(m):
		var v := mm.get_string(2)
		if mm.get_string(1) == "c":
			v = carta_texto(int(v))
		out = out.replace(mm.get_string(0), v)
	return out


## Pedaços de áudio da frase (cada um é um arquivo gravado). Vazio = usar a voz do celular.
static func partes(m: String, quem: String) -> Array:
	if m.find("⟦x:") >= 0:
		return []
	var r := RegEx.new()
	r.compile("⟦v:[^⟧]*⟧")
	m = r.sub(m, VOCATIVO.get(quem, "macho"), true)
	r.compile("⟦(n|c):([^⟧]*)⟧")
	var out := []
	var pos := 0
	for mm in r.search_all(m):
		_juntar(out, m.substr(pos, mm.get_start() - pos))
		if mm.get_string(1) == "n":
			out.append_array(numero_palavras(int(mm.get_string(2))))
		else:
			out.append(carta_texto(int(mm.get_string(2))))
		pos = mm.get_end()
	_juntar(out, m.substr(pos))
	return out


static func _juntar(out: Array, t: String) -> void:
	t = t.strip_edges()
	while t != "" and t[0] in ",.;:!?":
		t = t.substr(1).strip_edges()
	var r := RegEx.new()
	r.compile("[A-Za-zÀ-ú]")
	if r.search(t):
		out.append(t)


static func arquivo(quem: String, parte: String) -> String:
	return "res://assets/voz/%s/%s.ogg" % [quem, parte.md5_text().substr(0, 16)]


func fala(quem: String, m: String) -> Dictionary:
	return {"quem": quem, "texto": visivel(m), "partes": partes(m, quem)}


## Dona Maria, mulher do Chico, chamando ele na porta.
const MARIA_CHAMA := ["Chico, vem jantar, homem!", "Chico! A janta tá esfriando!", "Chico, larga esse baralho e vem comer!",
	"Ô Chico, já é tarde, vem pra casa!"]


## Junim Danado com os outros: nome curto, "o Fulano", "do Fulano".
const JUNIM_NOMES := {"Chico": ["Chico", "o Chico", "do Chico"], "Zé Bigode": ["Seu Zé", "o Seu Zé", "do Seu Zé"],
	"Raimundo": ["Raimundo", "o Raimundo", "do Raimundo"]}
## Falas do Junim ({nome}, {o_nome}, {O_nome}, {do_nome} = de quem ele fala; {naipe}, {valor}).
const JUNIM := {
	# do lado de um robô, na vez dele
	"bot_lixo": ["Pega essa do lixo, {nome}!", "{nome}, essa do lixo serve pra tu, pega!"],
	"bot_monte": ["Compra do monte, {nome}!", "Vai no monte, {nome}, essa do lixo não presta!"],
	"bot_joga": ["Joga essa aí, {nome}, oh!", "Solta essa daqui, {nome}!"],
	# entregando o jogo dos outros pra você
	"quase": ["Ó, {o_nome} tá quase batendo, viu!", "Cuidado que {o_nome} tá quase batendo!"],
	"naipe": ["{O_nome} tá cheio de {naipe}!", "Psiu, {o_nome} tá juntando {naipe}!"],
	"par": ["{O_nome} tem um par de {valor}, viu!"],
	# começo da rodada: de que lado ele fica
	"chega": ["Agora eu vou ajudar {o_nome}!", "Essa rodada eu fico do lado {do_nome}!"],
	"chega_voce": ["Essa rodada eu fico contigo, ⟦v:macho⟧!", "Cheguei, ⟦v:macho⟧! Bora ganhar essa!"],
	# quando você bate, ele pede um agrado
	"pede_milho": ["Ei, ⟦v:macho⟧, me dá dois grãozinho de milho? Fui eu que te ajudei!", "Bateu, foi? Me dá um agradinho aí, dois grão de milho!", "Ô ⟦v:macho⟧, solta dois milho pro Junim, solta!"],
	"ganhou_milho": ["Eita, valeu! Tu é gente boa demais!", "Oba! Vou comprar um rolete de cana!", "Brigado! Na próxima eu te ajudo de novo!"],
	"mao_de_vaca": ["Mão de vaca! Unha de fome!", "Égua, que pão-duro! Nem dois grãozinho!", "Mão de vaca da peste! Vou ajudar os outros!"],
	# respostas quando você fala com ele
	"r_peste": ["Oxe, tô indo, tô indo! Vou ajudar {o_nome} então!", "Égua, que ignorância! Vou pro lado {do_nome}!"],
	"r_entrega": ["Vou mesmo, kkkk! Agora eu vou ajudar {o_nome}!", "Eu? Entregar? Tá bom, vou pro lado {do_nome}!"],
	"r_xexelento": ["Xexelento é tu! Vou pro lado {do_nome}!", "Oxe, tá aperreado, é? Vou ajudar {o_nome}!"],
	"r_desgraca": ["Kkkk, danado é tu, ⟦v:macho⟧!", "Oxe, eu sou é sabido! Tu que não me escuta!", "Desgraça é essa tua mão, kkkk!"],
	"r_aquieta": ["Tá bom, tá bom... fico calado.", "Vixe, pronto! Não digo mais nada essa rodada."],
	"r_cacar": ["Eu tô fazendo: tô te ensinando a jogar!", "O que fazer eu já tenho: te ajudar, kkkk!"],
	"r_valeu": ["Eita, é nós, ⟦v:macho⟧! Tô contigo!", "Tu é o cara também! Agora bora ganhar!"],
	"r_sai_sem_nome": ["Tô indo, tô indo! Que aperreio!"],
}
## O que dá pra dizer pro Junim: [id, texto do botão, palavras que ele reconhece na voz, o que ele faz].
const JUNIM_RESPOSTAS := [
	["peste", "Vai pra lá, peste!", "vai (pra|para) (la|ali)|\\bpeste\\b", "sai"],
	["entrega", "Vai entregar o jogo de outro, abençoado!", "entreg|abencoad", "sai"],
	["desgraca", "Ô menino danado da desgraça!", "danado|desgraca|diacho|cao chupando manga", "fica"],
	["xexelento", "Sai daqui, xexelento!", "xexelento|sai daqui|arreda|some daqui|chispa", "sai"],
	["aquieta", "Te aquieta, menino buliçoso!", "aquieta|bulicoso|cala a boca|fica quieto|fica calado|sossega", "cala"],
	["cacar", "Vai caçar o que fazer, pirralho!", "cacar o que fazer|pirralho|moleque|fedelho|catota", "fica"],
	["valeu", "Valeu, Junim! Tu é o cara!", "valeu|obrigad|brigad|tu e o cara|tu e bom", "fica"],
]


## Quem fala com o Junim: devolve o id da resposta ("" se a frase não é pra ele).
static func junim_resposta(frase: String) -> String:
	var t := " " + normalizar(frase) + " "
	var r := RegEx.new()
	for item in JUNIM_RESPOSTAS:
		r.compile(str(item[2]))
		if r.search(t):
			return item[0]
	if t.find("junim") >= 0 or t.find("junin") >= 0 or t.find("juninho") >= 0:
		return "desgraca"
	return ""


static func _junim_subs(nome: String) -> Dictionary:
	var n: Array = JUNIM_NOMES.get(nome, [])
	if n.is_empty():
		return {}
	var o := str(n[1])
	return {"{nome}": n[0], "{o_nome}": o, "{O_nome}": o.substr(0, 1).to_upper() + o.substr(1), "{do_nome}": n[2]}


## Uma fala do Junim. nome = de quem ele fala (nome do jogador); extra: {"naipe": i, "valor": rank}.
func junim(tipo: String, nome := "", extra := {}) -> Dictionary:
	var lista: Array = JUNIM.get(tipo, [])
	var subs := _junim_subs(nome)
	if subs.is_empty():
		lista = lista.filter(func(l): return str(l).find("nome}") < 0)
	if lista.is_empty():
		return {}
	var l := _escolher("menino", {"menino": lista})
	for k in subs:
		l = l.replace(k, subs[k])
	if extra.has("naipe"):
		l = l.replace("{naipe}", NAIPE_FALA[int(extra.naipe)])
	if extra.has("valor"):
		l = l.replace("{valor}", VALOR_FALA.get(int(extra.valor), str(extra.valor)))
	return fala("menino", _montar(l, "menino", {}))


## Todas as variações das falas do Junim (pra gravar as vozes).
static func _junim_todas() -> Array:
	var out: Array = []
	for tipo in JUNIM:
		for l0 in JUNIM[tipo]:
			var ls: Array = [str(l0)]
			if str(l0).find("nome}") >= 0:
				ls = []
				for nome in JUNIM_NOMES:
					var x := str(l0)
					var subs := _junim_subs(nome)
					for k in subs:
						x = x.replace(k, subs[k])
					ls.append(x)
			for l in ls:
				if l.find("{naipe}") >= 0:
					for n in NAIPE_FALA:
						out.append(l.replace("{naipe}", n))
				elif l.find("{valor}") >= 0:
					for v in range(2, 15):
						out.append(l.replace("{valor}", VALOR_FALA[v]))
				else:
					out.append(l)
	return out


## Pitaco do menino: tipo em PITACOS; carta = a carta que ele aponta (-1 se nenhuma).
func pitaco(tipo: String, carta := -1, ctx := {}) -> Dictionary:
	var lista: Array = PITACOS.get(tipo, [])
	if carta < 0:
		lista = lista.filter(func(l): return str(l).find("{carta}") < 0)
	if lista.is_empty():
		return {}
	var l := _escolher("menino", {"menino": lista}).replace("{carta}", "⟦c:%d⟧" % carta)
	return fala("menino", _montar(l, "menino", ctx))


## Tudo que cada personagem pode falar, em pedaços (pra gerar as vozes: tools/gerar_falas.gd).
func todas_falas() -> Dictionary:
	var por := {}
	var pm := {}
	for tipo in PITACOS:
		for l in PITACOS[tipo]:
			for p in partes(_montar(str(l).replace("{carta}", "⟦c:0⟧"), "menino", {}), "menino"):
				pm[p] = true
	for l in _junim_todas():
		for p in partes(_montar(l, "menino", {}), "menino"):
			pm[p] = true
	for c in 52:
		pm[carta_texto(c)] = true
	por["menino"] = pm.keys()
	var pmar := {}
	for l in MARIA_CHAMA:
		for p in partes(l, "maria"):
			pmar[p] = true
	por["maria"] = pmar.keys()
	for quem in PERSONAGENS:
		var linhas := []
		for it in R:
			var tab: Dictionary = R[it]
			linhas.append_array(tab.get(quem, []))
			linhas.append_array(tab.get("*", []))
		for ev in COMENTARIOS:
			linhas.append_array(COMENTARIOS[ev].get(quem, []))
		for o in OFERTAS:
			linhas.append_array(OFERTAS[o].sim)
			linhas.append_array(OFERTAS[o].nao)
		for it in APARTES:
			for l in APARTES[it].get(quem, []):
				for outro in PERSONAGENS:
					if outro != quem:
						linhas.append(str(l).replace("{n}", PERSONAGENS[outro].nome))
		linhas.append_array(["Eu não disse nada ainda!", "Eu nem tô jogando, homem."])
		var pedacos := {}
		for l in linhas:
			if l.find("{ultima}") >= 0 or l.find("{dica}") >= 0:
				continue
			for ctx in _combinacoes(l):
				for p in partes(_montar(l, quem, ctx), quem):
					pedacos[p] = true
		for tipo in DICA:
			if tipo == "base":
				continue
			for nome in NOMES_FALA:
				for cobre in [0, 3]:
					for p in partes(montar_dica(tipo, nome, 2, cobre), quem):
						pedacos[p] = true
		# vocabulário: números e cartas
		for n in range(0, 100):
			pedacos[_ate_99(n)] = true
		for w in CENTENAS + ["cem", "mil", "e"]:
			if w != "":
				pedacos[w] = true
		for c in 52:
			pedacos[carta_texto(c)] = true
		por[quem] = pedacos.keys()
	return por


func _combinacoes(l: String) -> Array:
	var slots := []
	for k in ["lider", "pato", "vez"]:
		if l.find("{%s}" % k) >= 0:
			slots.append(k)
	var lista := [{"horas": "1:1"}]
	for k in slots:
		var nova := []
		for c in lista:
			for nome in NOMES_FALA:
				var d: Dictionary = c.duplicate()
				d[k] = nome
				nova.append(d)
		lista = nova
	return lista
