# Bate e For (Meta Quest 3)

Assistente em realidade mista para o jogo de cartas Bate e For, aberto direto no navegador do Quest 3 (WebXR + Three.js). Não precisa de PC.

Projeto separado do jogo de futebol deste repositório: tudo fica nesta pasta e não entra no build do app.

## Etapa 1: teste da câmera
- `index.html` + `app.js`: liga a câmera do passthrough (getUserMedia), mede a iluminação (brilho, contraste, reflexo, nitidez) e mostra um indicador verde/amarelo/vermelho.
- Botão "Entrar na realidade mista": painel flutuante com a imagem da câmera e o indicador. Gatilho do controle ou pinça com a mão traz o painel para a frente.
- "Copiar relatório": diagnóstico para enviar de volta.
- `lib/three.module.min.js`: Three.js 0.170.0, copiado do npm.

## Rodar localmente
```
cd bate-e-for && python3 -m http.server 8000
```
