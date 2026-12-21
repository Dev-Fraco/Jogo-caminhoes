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
30 testes: lixo, cartas seguidas do mesmo naipe, trinca/sequência/for, cópias dos 2 baralhos, descartes, carta indisponível, 2/3/4 jogadores, quem bateu buscando o for, reembaralhar, desfazer/corrigir, recuperação após recarregar, adversários, estratégia, câmera→eventos, aprendizado e uma simulação aleatória que confere as contas a cada jogada.

## Reconhecimento das cartas
- `detector.worker.js`: roda o modelo de cartas (YOLO11n em ONNX, via onnxruntime-web da CDN jsDelivr) fora da tela principal. Usa WebGPU quando o navegador tem; senão, WebAssembly.
- `recognizer.js`: manda imagens da câmera para o modelo e só confirma uma carta vista em 3 das últimas 5 leituras (modo "Minha mão" ou "Lixo"). O que foi confirmado vai para `core/visao.js`, que transforma em compra/descarte pela vez de cada um.
- `model/cards-640.onnx`: o modelo. Origem: shrimantasatpati/yolov11_playing_cards_detection no Hugging Face (licença MIT), exportado para ONNX.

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
