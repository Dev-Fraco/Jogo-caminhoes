# Preta, Four e Bate (Godot 4 · 3D · primeira pessoa · mobile)

Jogo de baralho tradicional do Ceará. Você joga numa mesa de bar contra 3 robôs
(Chico, Zé Bigode e Raimundo). Ainda sem modelos de personagens: só a mesa, as cartas e o salão do bar.

## Abrir
1. Instale o **Godot 4.3** (ou mais novo).
2. No Godot: *Importar* → escolha `preta-four-bate/project.godot`.
3. F5 roda no PC (o mouse simula o dedo). Para celular: *Projeto → Exportar → Android*
   (precisa dos export templates e do Android SDK configurados no Godot).

Renderizador: *Compatibility* (OpenGL ES 3), o que roda na maior parte dos celulares. Tela em paisagem.

## Baralho 3D
As cartas usam o modelo `assets/models/card.fbx` com a textura `assets/cards/baralho_atlas.png`
(atlas 13 × 5: paus, ouros, copas, espadas e o verso; reduzido pra 4096 px de largura, limite
de muitos celulares). O FBX só traz 27 cartas com UVs diferentes (as outras apontam todas pro
A de paus), então `scripts/card_models.gd` usa uma carta do FBX como molde (mesma geometria
de bordas arredondadas) e gera as 52, colocando as UVs da frente na célula certa do atlas.
Cada carta tem valor e naipe de verdade (`Rules.rank` / `Rules.suit`); cartas que você não
pode ver (mão dos robôs, monte) usam a versão só com o verso.

## Gerar o APK
1. No Godot 4.3: *Editor → Gerenciar modelos de exportação* → baixar.
2. *Editor → Configurações do editor → Exportar → Android*: caminho do Android SDK e do Java (JDK 17+).
3. *Projeto → Exportar* → predefinição **Android** (já configurada em `export_presets.cfg`:
   pacote `com.flexonix.pretafourbate`, arm64-v8a + armeabi-v7a, paisagem) → *Exportar projeto*.
   Para versão de loja, use a sua chave de release (keystore) nas opções da predefinição.

As cartas vêm de `assets/models/baralho_cartas.res` (malhas prontas). Se trocar o `card.fbx`,
gere de novo com `godot --headless --path . -s tools/assar_cartas.gd`.

## Controles (só toque)
- No começo de cada rodada toque em **DISTRIBUIR** (ou no monte): 9 cartas pra cada um, no sentido horário.
- Toque no **monte** ou no **lixo** na mesa (ou nos botões COMPRAR / PEGAR LIXO) para comprar.
- Sua mão fica aberta em leque na sua frente, em primeira pessoa.
- Toque numa carta da mão para escolher; **DESCARTAR** joga ela no lixo. Ou arraste a carta
  pra cima, até a mesa, e solte.
- Arraste uma carta pro lado pra mudar de lugar no leque. **VIRAR** vira a carta escolhida.
- **BAIXAR JOGO** acende quando você tem um jogo armado: escolha qual baixar na mesa ou
  **DEIXAR ESCONDIDO** na mão. **VER MESA** dá zoom em primeira pessoa (você se inclina sobre a mesa): **+ / −** ou pinça pra aproximar, arraste pra olhar em volta, toque numa carta da mesa pra mirar e chegar perto; **VOLTAR** retorna.
- **◀ ▶** também mudam a carta escolhida de lugar, **ORGANIZAR** junta os jogos prontos.
- **PRETA!**, **FOUR!** e **BATI!** acendem e piscam quando você pode usar.
- Arraste o dedo na tela para olhar em volta. ☰ abre pausa, regras e nova partida.

## Regras implementadas
- 2 baralhos completos (104 cartas), 9 cartas para cada um.
- Jogo = 3 cartas: trinca do mesmo valor com naipes diferentes, ou sequência do mesmo naipe.
  J=11, Q=12, K=13, A=14 e também 1 (vale A23 e QKA; KA2 não vale).
- **Bate:** na sua vez você compra (fica com 10) e bate com 3 jogos de 3, descartando a que sobra,
  ou com um four + 2 trincas (usa as 10).
- **Avançar pra bater:** depois de cada descarte a carta fica um instante no lixo. Se você bate com ela,
  toque na carta do lixo: você avança fora da vez, pega a carta e bate. Não aparece botão nem aviso
  (a pausa é igual em todo descarte, pra não entregar nada). Os robôs também avançam, com tempo de
  reação sorteado: vale quem for mais rápido.
- **Caça ao four:** se alguém bate e o four ainda não saiu, quem bateu leva o pote do Bate e os outros
  continuam puxando e descartando até alguém fazer o four. Na caça o lixo não é reembaralhado: se o monte
  acabar, o pote do four fica pra próxima. Se quem bateu tinha um four no jogo, já leva o four também.
  Quem bateu também continua na roda: compra uma carta do monte e, se ela completar um jogo dele na mesa
  virando four (8 8 8 + 8, 7 8 9 + 10 do mesmo naipe), leva o four. Na caça, quem bateu não pega do lixo.
- **Four só com carta nova:** igual à preta, four com carta pega do lixo não vale.
- **Baralho de verdade:** as 104 cartas são sempre as mesmas (cada uma com seu número, 0 a 103). No fim da
  rodada quem vai dar as cartas recolhe a mesa do jeito que ficou (resto do monte embaixo, depois o lixo,
  os jogos e as mãos), traça e embaralha 7 vezes (`Rules.embaralhar_fisico`). A carta de cima do monte é
  sempre a próxima a sair: nada é sorteado na hora da compra. VER BARALHO refaz o embaralho a partir da
  pilha recolhida e mostra o mesmo código.
- **Baixar ou esconder:** jogo baixado fica na mesa, à vista de todos, e já conta pra bater;
  jogo escondido fica na mão sem ninguém saber. Baixar uma preta ou um four vale como mostrar a aposta.
  Os robôs também escolhem (Chico baixa muito, Zé Bigode quase sempre esconde).
- **Preta:** sequência toda de espadas ou toda de paus, só com cartas puxadas de dentro
  (distribuídas ou compradas do monte): carta pega do lixo não vale pra preta. Ganha quem mostrar primeiro. Se na hora de
  distribuir mais de um já vier com preta, ganha o jogo maior (preta de 4 > preta de 3, depois a carta
  mais alta); empate divide o pote meio a meio.
- **Four:** uma carta a mais (10 J Q K do mesmo naipe, ou 8 8 8 8 de naipes diferentes). Mesma regra da preta.
- Sentido horário. Começa quem está depois de quem ganhou a rodada anterior. Na primeira rodada cada um
  puxa uma carta: a mais alta é considerada a "ganhadora" e o próximo começa.
- **Milho:** as apostas são em grãos de milho. Toda rodada cada um põe 3 grãos no Bate e 1 no Four
  (sem ganhador, o pote acumula).
- **Preta casada:** antes de dar as cartas aparece "Apostar no jogo de preta?". Quem aposta casa 3 grãos;
  quem mostrar a preta primeiro leva todo o milho casado. Só quem casou pode ganhar a preta. Precisa de
  pelo menos 2 casando; se ninguém fizer a preta, o milho volta pra quem casou.
- **Quem dá as cartas:** quem ganhou a rodada recolhe, traça, embaralha e distribui uma por uma.
- **Jogo limpo:** o baralho é sorteado com Fisher-Yates (`Rules.new_deck`) e os robôs só veem as cartas
  deles. `tests/test_justica.gd` confere que nenhum lugar da mesa é favorecido e
  `tests/test_descarte.gd` confere que os descartes dos robôs não "entregam" cartas pra você.
- **Baralho conferível:** cada rodada tem uma semente; o código do baralho (SHA-256 da semente + ordem)
  aparece antes de dar as cartas, e no fim da rodada VER BARALHO mostra a semente, o código refeito e
  a ordem completa (mãos, 1ª do lixo e monte).

## Jogo online (Wi-Fi)
Começar Partida → **Online no Wi-Fi**. Todos os celulares precisam estar no mesmo Wi-Fi (ou no
ponto de acesso do celular de alguém).
- **Mesa pública:** aparece na lista "Mesas no Wi-Fi" de quem está na mesma rede.
- **Sala privada:** não aparece na lista; entra quem digitar o código de 5 números.
  O código é o final do endereço do celular do anfitrião, então também serve pra entrar numa mesa
  pública quando a lista não achar (alguns roteadores bloqueiam o aviso da mesa).
- Quem abre a mesa é o **anfitrião**: o celular dele embaralha, dá as cartas, joga pelos robôs e confere
  todas as jogadas. Cada convidado só recebe as próprias cartas (as dos outros chegam viradas).
- Lugar vazio vira robô. Se alguém sair no meio, um robô assume; quem demora 40 s tem a jogada feita
  automaticamente. Se o anfitrião sair, a mesa fecha.
- **Falar:** frases prontas que aparecem num balão em cima do jogador.
- O milho de cada um vem do próprio perfil e volta pra ele no fim de cada rodada; o ranking guarda
  também quem jogou com você.
- Teste: dois processos no mesmo computador (anfitrião + convidado em `127.0.0.1`).

## Estrutura
- `scripts/som.gd` — sons (autoload `Som`): cartas, embaralhar, milho, sanfoninha do bate. Os `.wav` de
  `assets/sons/` foram gerados por síntese (sem direitos de terceiros); dá pra desligar nas Configurações.
- `scripts/rede.gd` — rede local: abrir/achar/entrar em mesas (ENet + aviso por UDP), pedidos e eventos.
- `scripts/perfil.gd` — perfil salvo no aparelho (nickname, ID aleatório, partidas, milho).
- `scripts/loja.gd` — loja de milho (grátis por enquanto; pronta pra ligar o Google Play Billing).
- `scripts/menu_principal.gd` — menu principal: nickname na primeira vez, perfil, loja e jogar.
- `scripts/rules.gd` — regras puras (grupos, preta, four, bater) e a IA dos robôs.
- `scripts/game.gd` — cena 3D, câmera, fluxo das rodadas e dos turnos.
- `scripts/hud.gd` — HUD de toque.
- `scripts/card3d.gd` — carta 3D (usa as malhas de `card_models.gd`).
- `scripts/card_models.gd` — monta as 52 cartas + verso a partir do FBX (ou carrega o `.res` pronto).
- `assets/models/card.fbx`, `assets/cards/baralho_atlas.png` — baralho. Fonte do HUD: DejaVu Sans Bold.
  Ao importar, o Godot avisa que não achou "All the Cards Texture.png" ao lado do FBX: pode
  ignorar, o material é trocado pelo atlas no código.
- `tests/` — `godot --headless --path . -s tests/test_rules.gd` (regras) e `-s tests/test_autoplay.gd`
  (partida automática só com robôs).

## Cenário realista (v2.0)
O bar foi refeito com shaders próprios (`assets/shaders/`), todos procedurais (sem texturas baixadas):
- `piso` (lajota de barro com rejunte e desgaste), `parede` (reboco caiado com barra pintada descascando, umidade e fuligem), `telha` (telha-canal vista por baixo), `madeira` (veio, tábuas, verniz gasto: mesa, cadeiras, balcão, porta e janela);
- `vidro` (garrafas e copo), `ceu` (noite do sertão com lua, serra e mandacaru vista pela janela), `cone_luz` (facho da lâmpada) e poeira no ar, `sombra` (sombra de contato dos móveis), `monte` (bordas das cartas empilhadas);
- pós-processamento: `pos` (vinheta e grão, sempre) e `cor` (correção de cor, só em Gráficos BONITO).
- v2.1: relevo por derivadas de tela (madeira, sem custo de textura), cantos escurecidos (oclusão fingida), marcas de copo, arranhões e quinas gastas na mesa, sombra suave de cada carta na mesa (`card3d.gd`), halo nas lâmpadas (`brilho`), mariposas rodando a lâmpada, ventilador de teto girando, rede de dormir (`rede`), freezer, engradados e cartaz de forró.
- v2.2: pessoas sentadas jogando (`pessoa.gd`, shaders `pele`, `tecido`, `palha`), montadas com formas simples conforme o avatar de cada um e animadas por código: respiram, piscam, olham pra quem joga, seguram o leque com as duas mãos e esticam o braço (IK de dois ossos) pra comprar, descartar, baixar e distribuir; falam quando usam o FALAR, comemoram quando batem. O gesto também vai pro online (campo `g` do evento `fly`). Na rede, ao lado da parede, um morador deitado se balança empurrando o pé na parede.

## v2.3 — Milho na mesa e caça ao four sem fim de monte

- **Milho de verdade**: cada jogador tem seu montinho de grãos de milho no canto direito da mesa. Quando alguém aposta, o personagem pega os grãos e coloca no centro; aí o seu braço (primeira pessoa) recolhe o milho e põe dentro de um prato de ágata. Quem ganha a rodada pega os grãos do prato e leva pro seu monte.
- **Caça ao four**: se o monte acabar durante a caça, o lixo é embaralhado e vira monte de novo (limite de segurança de 8 vezes), e todo mundo continua pedindo carta atrás do four.
- Na caça, quem **não** bateu pode pegar do lixo e ir baixando jogos. Quem bateu só compra do monte. O four continua valendo só com cartas novas.

## v2.4 — Conversa por voz com o pessoal da mesa

- Toque no **microfone** e fale: Chico, Zé Bigode, Raimundo e o Tonho da rede **respondem em voz alta**, com balão e boca mexendo. Também dá pra digitar (botão ⌨).
- Tudo grátis e sem servidor:
  - **ouvir**: o reconhecimento de voz do próprio Android (`android_voz/src/.../Fala.java`), embutido no APK como `classes2.dex` e chamado pelo `JavaClassWrapper`;
  - **entender e responder**: `scripts/conversa.gd`, offline, por palavras-chave, com a personalidade e a história de cada um, e sabendo o que acontece na partida (placar, vez, cartas, regras e **dica de verdade** com a mesma conta dos robôs);
  - **falar**: o leitor de texto do celular (`scripts/voz.gd`), com tom e ritmo diferentes pra cada personagem.
- Os robôs também comentam sozinhos no fim da rodada e na caça ao four.
- Exportar o APK agora é pelo `android_voz/exportar.sh` (exporta pelo Godot, embute o dex e as `<queries>` do Android 11+ no manifesto, alinha e assina).

## v2.5 — Vozes neurais e conversa contínua

- **Conversa contínua**: toque uma vez no microfone e é só falar. Quando você termina, o pessoal responde e o microfone volta a ouvir sozinho (toque de novo pra desligar). O "bip" do reconhecimento é silenciado enquanto a conversa está ligada.
- **Sem legenda**: por padrão não aparece texto nenhum, só a voz e a boca mexendo (dá pra ligar em Configurações > Legendas da conversa).
- **Vozes neurais grátis (Piper, pt_BR)**, gravadas dentro do jogo (`assets/voz/`, funcionam sem internet), uma pra cada personagem: Chico (faber), Zé Bigode (cadu, mais grave e devagar), Raimundo (jeff, mais rápido) e Tonho (edresson, arrastado). A voz sai da cadeira de quem fala, com um eco curto de bar.
  - Números e cartas são emendados de pedaços gravados ("duzentos" + "e" + "oitenta e nove").
  - O nome do jogador não dá pra gravar antes: na fala, cada um te chama do seu jeito ("macho", "meu filho", "rapaz", "homem"). Só a resposta de "qual é o meu nome?" usa a voz do celular.
- Pra regravar as vozes depois de mudar as falas em `scripts/conversa.gd`:
  1. `godot --headless -s tools/vozes/gerar_falas.gd` (lista as falas em `tools/vozes/manifesto.json`);
  2. `python3 tools/vozes/sintetizar.py PASTA_DOS_MODELOS` (gera só o que mudou; precisa de `pip install piper-tts soundfile scipy` e das vozes `pt_BR-faber-medium`, `pt_BR-cadu-medium`, `pt_BR-jeff-medium` e `pt_BR-edresson-low` do rhasspy/piper-voices).

## v2.6 — Correção do four com jogo da mesa

- O four agora é procurado juntando as cartas novas da mão com as cartas novas de **qualquer** jogo baixado na mesa (antes só jogo de exatamente 3 cartas). Ex.: mesa 2♣ 3♣ 4♣ 5♣ (o 5♣ veio do lixo) + A♣ comprado = four A♣ 2♣ 3♣ 4♣. Vale pra você e pros robôs, na caça e fora dela.
- Se o four existe mas usa carta pega do lixo, o botão FOUR! acende (sem brilhar) e explica qual carta veio do lixo.
- Quando você compra a carta que fecha o four, aparece "Você tem o four! Toque em FOUR!".

## v2.7 — Regra do four com cartas do lixo

- O four pode ter **até 3 cartas pegas do lixo**, mas só é liberado se a **última carta puxada** pelo jogador veio do **monte**. Se você acabou de pegar do lixo, o four espera a próxima compra do monte. Four todo de cartas novas sempre vale; com as 4 cartas do lixo não vale.
- Vale pra você, pros robôs, pra baixar o four na mesa e na caça ao four. O botão FOUR! explica o motivo quando ainda não pode.

## v2.8 — ALL IN na preta

- Na pergunta "Apostar no jogo de preta?" tem o botão **ALL IN** (todo o seu milho).
- Se alguém for de all in, quem casou 3 grãos escolhe **PAGAR** (cobre o valor; se não tiver tudo, paga o que tem) ou **CORRER** (perde os 3 e sai da preta). Se todo mundo correr, quem foi de all in leva o milho casado na hora.
- Divisão como no pôquer: ninguém ganha de outro mais do que ele mesmo apostou; o resto volta pro dono. Se a preta não sair, devolve tudo.
- Robôs vão de all in de vez em quando (o Raimundo mais) e pagam ou correm cada um do seu jeito. Funciona também no online.
- Falas novas dos personagens quando vão de all in. Teste: `tests/test_allin.gd`.
- Regra do four ajustada: com carta do lixo, o four só vale quando a **carta que fecha o four** é comprada do **monte**. Ex.: 7♥ 7♠ 7♦ + 7♣ do lixo não vale; na outra vez veio outro 7 do monte: vale. Comprar outra carta qualquer do monte não libera.

## v2.9 — Plateia e o menino do pitaco

- Gente assistindo o jogo: três em pé atrás da mesa (perto do balcão) e dois sentados em tamboretes, conversando entre si (quem fala mexe a boca e a mão, os outros olham pra ele), olhando quem está jogando e vibrando no fim da rodada.
- Um menino do seu lado dá pitaco o tempo todo, com voz: "Ei macho, tu pega essa aí do lixo!", "Joga essa aqui, oh!", "Bate, macho!"... e **aponta com a mão** a carta do lixo, o monte ou a carta da sua mão que ele jogaria. Comemora quando você ganha e reclama quando perde. Opção "Menino dando pitaco" em Configurações.
- Regra do four: com carta do lixo, só vale quando a carta que fecha o four vem do monte.
- **Lamparinas** no lugar das lâmpadas: uma pendurada no arame em cima da mesa (é ela que clareia o jogo), uma em cima do balcão e duas nos pregos das paredes. A chama tremula e a luz pisca de leve com o fogo.
- **Radinho de pilha** em cima do balcão tocando a música do jogador sem parar (o som sai do rádio, com timbre de radinho). Abaixa sozinho quando o pessoal fala ou o microfone está ouvindo. Opção "Rádio tocando" em Configurações.
  - A música (`assets/musica/radio.mp3`) não vai pro repositório (está no `.gitignore`, é gravação de rádio com direitos autorais); ela entra só no APK. Pra gerar o APK em outra máquina, coloque o arquivo nesse caminho.
- Teste: `tests/test_menino.gd`.

## v3.0 — Junim Danado

- O menino agora se chama **Junim Danado**. A cada rodada ele fica do lado de um jogador diferente (anda em volta da mesa) e anuncia: "Essa rodada eu fico do lado do Chico!".
- Do seu lado: pitaco com voz e apontando a carta (como antes).
- Do lado de um robô: dá pitaco pra ele na vez dele ("Pega essa do lixo, Chico!", "Solta essa daqui, Seu Zé!") e, na sua vez, às vezes **entrega o jogo** do robô pra você: "Ó, o Raimundo tá quase batendo, viu!", "O Chico tá cheio de copas!", "O Seu Zé tem um par de rei, viu!" (é verdade: ele olhou as cartas).
- **Responder o Junim**: botão JUNIM (ao lado do microfone) ou falando no microfone:
  - "Vai pra lá, peste!", "Vai entregar o jogo de outro, abençoado!", "Sai daqui, xexelento!" → ele vai pro lado de outro jogador.
  - "Te aquieta, menino buliçoso!" → fica calado o resto da rodada.
  - "Ô menino danado da desgraça!", "Vai caçar o que fazer, pirralho!", "Valeu, Junim!" → ele responde.
- Opção "Junim Danado" em Configurações.
- **Sorteio na hora**: o monte não tem mais ordem pronta. Cada carta (na distribuição, na primeira do lixo e em cada compra) é sorteada no momento em que sai, entre as que ainda estão no monte, com os números aleatórios do sistema (`Crypto.generate_random_bytes`, sem viés). Ninguém sabe antes qual carta vem: nem o jogo, nem os robôs. Saiu o "Baralho nº" e a semente; no fim da rodada, VER CARTAS mostra as cartas na ordem em que saíram. Teste: `tests/test_sorteio.gd`.


## v3.1 — Bar vivo, personalidades, campeonato e enfeites

- **Bar vivo** (`scripts/bar_vida.gd`):
  - A tarde vira noite pela janela (céu com pôr do sol).
  - Chuva no telhado de vez em quando, com goteira no balde, relâmpago e trovão (o Tonho reclama).
  - Gato no balcão derrubando garrafa ("Sai daí, gato da peste!"), cachorro magro que levanta quando o milho cai e late quando alguém bate.
  - Dona Maria chama o Chico na porta e ele responde. Copos de café e cachaça na mesa, com os robôs bebendo.
  - Grilo, moto passando, ventilador rangendo.
  - Os sons são gerados por `tools/sons/sons_bar.py`.
- **Personalidade dos robôs:**
  - Zé Bigode é defensivo: segura a carta que o próximo quer, olhando o que ele pegou do lixo e o que baixou (`Rules.perigo_carta`).
  - Raimundo é arriscado: pega do lixo com qualquer melhora.
  - Chico é meio-termo.
- **Provocações** quando alguém pega o descarte de outro ("Tu tava esperando essa, né, cabra safado?").
- **Junim pede milho** quando você bate: botões DAR 2 GRÃOS / NÃO DOU ("Mão de vaca!").
- **Modo treino:** o Junim fica do seu lado a partida toda e explica num balão o motivo de cada jogada.
- **Campeonato do bar:**
  - 7 rodadas com tabela de pontos (bater 3, preta 2, four 2).
  - O campeão leva 100 grãos e a garrafa de ouro na prateleira.
  - O progresso fica salvo entre partidas.
- **Conquistas com enfeites no bar** (`scripts/enfeites_bar.gd`): bandeirinhas, chapéu de couro, quadro, galo de barro, sanfona, filtro de barro, placa do fiado, garrafa de ouro e pipa.
- **Loja de enfeites** (milho): costas das cartas (shader `carta.gdshader` troca a cor do verso no atlas), toalha de chita ou xadrez, cor do rádio, chapéu do Junim.
- **Estatísticas:** maior all-in, maior sequência, você contra cada robô, campeonatos e milho dado pro Junim.
- **Rádio com playlist:**
  - Toca todos os mp3/ogg de `assets/musica`; tocar no rádio troca a faixa.
  - As músicas não vão pro GitHub (`.gitignore`), só pro APK.

## v3.2 — Painel de volume

- Painel **Volume dos Sons** (Configurações → VOLUME DOS SONS, ou Pausa → VOLUME), com uma barrinha por canal de áudio: geral, efeitos, vozes, rádio, ambiente do bar e chuva/trovão (`Som.CANAIS`, `Hud.abrir_volumes`).
- Cada grupo de som toca no seu canal (bus). O volume fica salvo no perfil.
- A chuva e o trovão ficaram mais baixos por padrão (canal da chuva começa em 50%).


## v3.3 — Andar pelo bar

- Botão **ANDAR** no HUD: seu personagem se levanta da cadeira e anda pelo bar (`scripts/passeio.gd`).
- **Controles:**
  - Joystick na metade esquerda da tela; arrastar na direita gira a câmera.
  - No PC: WASD/setas para andar, E ou espaço para interagir.
  - Câmera em 3ª pessoa (atrás do corpo) ou **1ª PESSOA**.
- O corpo anda de verdade: pernas dão passos, braços balançam, e ele bate na mesa, no balcão, no povo e nas paredes.
- **Botão de interação** que muda conforme o que estiver perto:
  - trocar a música no rádio;
  - carinho no gato ou no cachorro;
  - pedir café ou cachaça no balcão (o personagem bebe);
  - olhar a rua;
  - conversar com os jogadores, o Junim e a plateia;
  - tocar a sanfona, beber água do filtro, olhar o quadro (se desbloqueados).
- **SENTAR**: o personagem volta andando até a cadeira.
- Quando é a sua vez aparece o aviso **SUA VEZ!**. No online ele senta sozinho depois de 15 s.
- O Junim também anda mexendo as pernas.

## v3.4 — Bonecos mais bonitos

Os corpos agora são gerados por `scripts/corpo_malha.gd`, com malhas suaves guardadas em cache:
- **Braços e pernas** afinam do ombro ao pulso e da coxa ao tornozelo, com músculo.
- **Tronco esculpido**: ombros, peito, cintura e barriga (o Zé, o Chico e os senhores têm barriguinha).
- **Calça e cinto**: quadril com cinto e fivela.
- **Roupa**: camisa de botão com gola; manga curta por cima do braço; vestido da Dona Maria.
- **Cabeça**: queixo, maçã do rosto, nariz com asas e orelhas com lóbulo.
- **Rosto**: olhos com íris, brilho e pálpebra; cílios nas mulheres; sobrancelhas arqueadas.
- **Boca** com lábios, que abre de verdade quando a pessoa fala.
- **Cabelos**: curto, cacheado, liso comprido, coque e careca com a franja dos lados. Todos com a linha do cabelo.
- **Mãos** com quatro dedos e polegar (inclusive o seu braço em 1ª pessoa) e **sapatos** de bico arredondado.
