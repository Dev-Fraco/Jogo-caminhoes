# Bate e For (Meta Quest 3)

Assistente em realidade mista para o jogo de cartas Bate e For, aberto direto no navegador do Quest 3 (WebXR + Three.js). Não precisa de PC.

Projeto separado do jogo de futebol deste repositório: tudo fica nesta pasta e não entra no build do app.

## Como funciona hoje
- Tela inicial com **Entrar** (realidade mista no Quest) e **Prévia na tela** (no PC ou celular, para ver como fica).
- Na realidade mista você vê 100% o passthrough. Painéis 3D flutuam na sua frente com os dados reais da partida (ver "Painéis").
- Aponte e aperte o gatilho (ou faça a pinça) para agarrar, mover e girar. Com as duas mãos no mesmo objeto, muda o tamanho. A alavanca do controle afasta ou aproxima o objeto agarrado. "Arrumar" no menu traz tudo de volta para a sua frente.
- Cada painel fecha no ✕ e volta pelo **Menu**. O lugar, o tamanho e quais estão abertos ficam salvos no aparelho.

## Arquitetura (pasta `core/`, sem tela e sem câmera, testada no Node)
| Módulo | Arquivo | O que faz |
|---|---|---|
| GameRulesEngine | `core/regras.js` | Regras oficiais (congeladas): jogos, for, vez, compra, descarte, bater, for, reembaralhar. Valida cada evento. |
| GameEventTracker | `core/eventos.js` | Histórico com id e hora; estado recalculado do zero; desfazer, corrigir (junto, sem quebrar nada), remover; não duplica leituras da câmera. |
| CardInventory | `core/inventario.js` | As 104 cartas: onde cada cópia conhecida está, quantas sobram, composição do monte depois de reembaralhar, conferência das contas. |
| PlayerMemory | `core/memoria.js` | Memória separada de cada jogador: compras do lixo/monte, descartes, cartas mostradas. |
| ProbabilityEngine | `core/probabilidade.js` | Só matemática exata: chance da próxima do monte, hipergeométrica, quanto falta para bater, cartas úteis, for, cartas raras/esgotadas, chance de um adversário ter uma carta. |
| OpponentAnalysisAI | `core/adversarios.js` | Separa **comprovada** (certeza), **possível** (dá para montar) e **provável** (sinal). Risco de o descarte ajudar o próximo jogador. |
| StrategyEngine | `core/estrategia.js` | Monte ou lixo, o que descartar (com motivo), bater, declarar o for, combinações sem saída. |
| AdaptiveLearningAI | `core/aprendizado.js` | Perfil de cada adversário entre partidas, com número de observações, intervalo de 95% e nível de confiança. Não mexe em regras. |
| GameDatabase | `core/banco.js` | localStorage do aparelho: partida atual, histórico, perfis, layout. Nenhuma imagem é guardada. |
| CardRecognitionEngine | `detector.worker.js`, `recognizer.js`, `core/visao.js` | Modelo de cartas → confirmação em várias leituras → evento do jogo conforme a vez. Compra do monte não vista = carta desconhecida. Leitura que não fecha com o jogo vira aviso. |
| MixedRealityInterface | `paineis.js`, `widgets.js`, `app.js` | Painéis 3D. |

Fachada: `core/partida.js` junta tudo para a interface.

## Memória de longo prazo (`core/acervo/`)
Pensada para anos de uso, sem limite artificial de partidas ou jogadores: cresce até o espaço que o navegador libera (IndexedDB; o app pede armazenamento persistente).

| Memória | Loja | Classe da informação |
|---|---|---|
| Partida atual | localStorage (`core/banco.js`), gravada a cada evento | fato observado |
| Histórico de todas as partidas | `indice` (resumo leve, índices por data e por jogador) + `partidas` (eventos) | fato observado |
| Estatística de comportamento | `observacoes` (1 jogador × 1 partida) | fato observado (contagens) |
| Perfil permanente de cada jogador | `jogadores` (cadastro + perfil = soma das observações) | padrão estatístico |
| Padrões de combinações | `padroes` (trincas × sequências, naipes, valores mostrados) | padrão estatístico |
| Estratégias e resultados | `estrategias` (recomendação, se foi seguida, previsão e o que aconteceu) + calibração | previsão |
| Regras e matemática | `conhecimento` (tipo `validado`, vem do código; suposições ficam como `hipotese`) | conhecimento validado |
| Mudanças de estilo, preferências | `conhecimento` (`hipotese` ou `padrao`, com origem, confiança e nº de observações) | hipótese / padrão |

- **Aprendizado progressivo:** só depois de cada partida (nunca a cada jogada). Antes de aprender, a partida é refeita e conferida (nenhum evento inválido, contas do baralho fechando, tamanho mínimo). Tudo de uma partida é gravado numa única transação. Aprender a mesma partida duas vezes não conta em dobro.
- **Proteção:** só jogadores cadastrados ganham perfil ("Jogador 2" não é estudado, para não misturar pessoas). O aprendizado não consegue gravar `validado` nem `fato`. Um padrão precisa de pelo menos 30 observações em pelo menos 5 partidas; uma mudança de estilo precisa de um teste estatístico (duas proporções, |z| ≥ 2,58) e de partidas antigas e recentes suficientes. Com menos evidência, fica como hipótese.
- **Velocidade:** durante a partida só se leem o perfil, os padrões e os conhecimentos dos adversários da mesa (teste: 2 jogadores, 300 partidas no histórico → no máximo 12 registros lidos).
- **Compactação:** partidas antigas viram uma lista curta + gzip. A volta é conferida antes de trocar.
- **Integridade:** todo registro tem selo SHA-256. Partidas também conferem o hash dos eventos. "Verificar integridade" aponta qualquer registro alterado.
- **Backup:** automático a cada N partidas (configurável; guarda os últimos), manual, exportar para arquivo e importar (com conferência). Restaurar backup.
- **Fechou de repente:** a partida atual volta do localStorage. Uma partida que terminou mas ainda não foi para o acervo fica "pendente" e é arquivada na próxima abertura.
- **Consultar sem alterar:** uma partida antiga é refeita numa cópia; o que está gravado não muda.
- **Excluir:** partida, jogador ou todo o histórico. Os perfis são refeitos exatamente a partir das observações que sobraram.

Tela "Memória e jogadores" (na tela inicial): cadastro, partidas, ver partida antiga, exportar, importar, backups, compactar, verificar, apagar.

### Suposições de regra ainda não confirmadas
- Quem ainda não bateu também pode fazer o for num jogo pronto da própria mão (mostrando o jogo).
- Quando o monte acaba, o lixo menos a carta de cima vira o monte novo.
- Ninguém começa com 10 cartas; a 1ª carta do lixo, se houver, é registrada como "1ª do lixo".

## Painéis
Inteligência estratégica · Minha mão · Chance do For · Adversários · Memória da partida · Registro manual (com correção) · Aprendizado · Partida (2–4 jogadores, sua posição, quem começa) · Leitura da câmera · Iluminação · Lixo · Menu.

## Câmera do Quest 3 (o que é real)
- Pelo navegador, a câmera do passthrough chega por `getUserMedia`, depois que você permite "câmeras do headset" para o site (Quest 3/3S, Horizon OS v74 ou mais novo). Só um site por vez acessa a câmera.
- A API nativa (Passthrough Camera API) dá 1280×960 (e resoluções maiores em versões novas), mas é para apps instalados, não para o navegador.
- O recurso WebXR `camera-access` dentro da sessão imersiva não é garantido no Quest Browser; por isso o app usa `getUserMedia`.
- Não supomos acesso a todas as câmeras: só a que o navegador entregar. O diagnóstico mostra qual câmera e qual resolução vieram.

## Privacidade
Todos na mesa precisam saber que a análise está ligada. Tudo roda no próprio Quest; nenhuma imagem é enviada nem gravada; não há áudio. Só ficam salvos os eventos de cartas da partida e os perfis estatísticos (apagáveis nos painéis Partida e Aprendizado).

## Testes
```
cd bate-e-for && node --test tests/*.test.mjs
```
Os testes do acervo rodam no motor em memória e, com `FAKE_IDB=<caminho do fake-indexeddb>/build/esm/index.js`, também num IndexedDB simulado.

Testes do núcleo: lixo, cartas seguidas do mesmo naipe, trinca/sequência/for, cópias dos 2 baralhos, descartes, carta indisponível, 2/3/4 jogadores, quem bateu buscando o for, reembaralhar, desfazer/corrigir, recuperação após recarregar, adversários, estratégia, câmera→eventos, aprendizado e uma simulação aleatória que confere as contas a cada jogada.

## Reconhecimento das cartas
- `detector.worker.js`: roda o modelo de cartas (YOLO11n em ONNX, via onnxruntime-web da CDN jsDelivr) fora da tela principal. Usa WebGPU quando o navegador tem; senão, WebAssembly.
- `recognizer.js`: manda imagens da câmera para o modelo e só confirma uma carta vista em 3 das últimas 5 leituras (modo "Minha mão" ou "Lixo"). O que foi confirmado vai para `core/visao.js`, que transforma em compra/descarte pela vez de cada um.
- `model/cards-960.onnx` e `model/cards-640.onnx`: o modelo, treinado para o baralho do usuário. Com WebGPU o leitor usa o de 960 px (as cartas da mão ficam pequenas na câmera); sem WebGPU, o de 640 px. Uma leitura só conta com nota ≥ 0,6, e a carta só é confirmada se aparecer em 3 das últimas 5 leituras.
  - Ponto de partida: shrimantasatpati/yolov11_playing_cards_detection (Hugging Face, licença MIT). Esse modelo acertava só 3% das cartas nos vídeos do usuário.
  - Ajuste: os 13 números e os 4 naipes foram recortados da foto do baralho do usuário. Com eles foram geradas 6.000 cenas sintéticas (leques, fileiras, versos, dedos por cima, borrão, pouca luz, compressão), sobre fundos tirados dos vídeos do usuário. O modelo foi retreinado nelas por 5 rodadas, só no processador.
  - Medição em 41 quadros reais (vídeos de celular e fotos do usuário, que não entraram no treino): acerto por carta visível de 3% (modelo antigo) para 31% (640 px) e 44% (960 px). Com a regra de 3 em 5 leituras, num trecho de 29 s do vídeo, 8 das 9 cartas da mão foram confirmadas. Os erros que sobraram: o 4♦ da mesa, de cabeça para baixo e de longe, lido como 2♦; e um K vermelho com o naipe tampado lido como K♦.
  - Ainda não foi medido com a câmera do Quest.

## Arquivos
- `index.html`: tela inicial.
- `app.js`: cena, realidade mista (WebXR), apontar e agarrar, prévia.
- `widgets.js`: base dos painéis 3D, cartas, Chance do For, Leitura, Luz, Lixo.
- `paineis.js`: painéis com os dados do núcleo e o Menu.
- `core/`: o núcleo (tabela acima). `tests/`: testes automáticos.
- `light.js`: câmera em segundo plano e medidor de iluminação.
- `rules.js`: versão antiga das regras, usada só pelo exemplo do painel do For.
- `lib/three.module.min.js` e `lib/RoomEnvironment.js`: Three.js 0.170.0, copiados do npm.
- `lib/fonts/`: fonte Plus Jakarta Sans (licença OFL), do pacote @fontsource no npm.

## Rodar localmente
```
cd bate-e-for && python3 -m http.server 8000
```
