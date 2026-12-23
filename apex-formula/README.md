# Apex Formula

Simulador de monopostos para navegador, com prioridade para Android. JavaScript (módulos ES), Three.js, Rapier e Vite.
Equipes, marcas e pinturas são fictícias.

Este projeto é independente do jogo que mora na raiz do repositório (Vida Real FC): tem dependências, testes e build próprios.

## Situação

**Etapa 7 em andamento: menu inicial, classificação saindo dos boxes e pilotos que atacam e defendem.** Paradas durante a corrida e carreira ainda não existem. Pneus, combustível, bateria, DRS, vácuo, danos, clima, bandeiras e garagem de acertos. O botão Corrida monta uma prova contra até 21 adversários, com classificação Q1/Q2/Q3 opcional (todos começam nos boxes, e dá para pular o tempo de minuto em minuto), largada por luzes, posições e resultado. O jogo abre num menu com o carro em 3D, que gira com o dedo. Treino livre leva ao grid de Interlagos com um monoposto pilotável: motor, embreagem, câmbio de 8 marchas, diferencial, suspensão, pneus, aerodinâmica e freios simulados,
cockpit com volante funcional e mãos do piloto, nove câmeras, replay, giroscópio, volante USB e som.
A volta de inspeção da pista e o campo de provas estão em Ajustes → Cenário. O que vem depois está em [docs/PLANO.md](docs/PLANO.md).

## Rodar

```
cd apex-formula
npm install
npm run dev           # http://localhost:5180 (o endereço de rede mostrado abre no celular, no mesmo Wi-Fi)
npm test              # núcleo, física, carro e duas voltas em Interlagos, sem navegador
npm run test:browser  # abre a versão compilada em 3 tamanhos de tela (precisa do Playwright)
npm run bench         # custo da física com 22 corpos numa pista de 4.309 m
npm run build         # versão final em dist/
```

## Pilotar

| Ação | Teclado | Toque |
| --- | --- | --- |
| Virar | ← → ou A D | barra à esquerda: deslize para o lado da curva; há botões e giroscópio em Ajustes → Direção |
| Acelerar e frear | ↑ ↓ ou W S | barras à direita: quanto mais alto o dedo, mais pedal |
| Trocar marcha | E sobe, Q reduz | câmbio manual: setas grandes ao lado dos pedais (a de cima fica azul na hora de subir) |
| Câmbio automático ou manual | U | Mais |
| Montar corrida, voltar aos boxes, encerrar classificação, abandonar | G | botão Corrida, ou Iniciar partida no menu |
| Menu inicial | | Mais → Menu inicial |
| Voltar à pista | R | botão |
| Piloto automático | P | Mais |
| Câmera | C | botão |
| Menu | M | Mais |
| Replay | V | Mais |
| Escolher seletor do volante e mudar o valor | T, depois , (menos) e . (mais) | Mais, ou tocar no volante na câmera Cockpit |
| Garagem | J | Mais |
| Telemetria | L | Mais (tocar no painel fecha) |
| Modo da bateria | H | botão Bateria |
| DRS manual | B | botão DRS, se "Abrir o DRS sozinho" estiver desligado |
| Editar a tela (tamanho, lugar e transparência) | | Ajustes → Tela de pilotagem → Editar HUD |
| Neutro e página da tela do volante | N e F | tocar no volante |

**Giroscópio:** Ajustes → Direção → Giroscópio. Segure o celular como vai jogar e toque em Marcar centro. O freio passa para o polegar esquerdo e o acelerador fica no direito. Se o sensor não responder, a faixa de deslizar assume.
**Volante ou controle USB:** conecte, aperte um botão dele e abra Ajustes → Direção → Configurar; o assistente pede um comando de cada vez.

O câmbio começa automático. O anti-giro (ligado de fábrica, em Ajustes → Auxílios) traz o bico de volta quando o carro vai rodar; os adversários não o usam. Câmbio, controle de tração, ABS e controle de estabilidade são desligados em Ajustes → Auxílios. Para virar há botões, faixa de deslizar o dedo e giroscópio; o aplicativo do Claude não libera o sensor de movimento, então o giroscópio só funciona com a página aberta no navegador.
Botões de volume: o Chrome e os aplicativos que abrem páginas no Android não entregam essas teclas ao jogo. O código já as aceita para o futuro aplicativo próprio (Etapa 8), só no câmbio manual.
Ré: parado, reduza da 1ª até aparecer R. Os quadrados do painel mostram o uso de cada pneu: verde sobra, amarelo no limite, vermelho deslizando. O contorno mostra a temperatura: azul frio, vermelho quente ou furado.

## Controles da volta de inspeção

Espaço pausa a volta, setas ← → pulam 50 m, B liga a passagem pelos boxes, C troca a câmera. Tocar no perfil de altitude leva àquele ponto.

## Controles do campo de provas

| Ação | Tecla |
| --- | --- |
| Disparar trenó | T |
| Soltar rodas | R |
| Reiniciar | Backspace |
| Câmera lenta | L |
| Trocar câmera | C |

Na câmera livre: arrastar gira, pinça ou roda do mouse aproxima, dois dedos ou botão direito desloca.

## Documentação

- [Arquitetura](docs/ARQUITETURA.md)
- [Plano das etapas](docs/PLANO.md)
- [Interlagos: origem e precisão dos dados](docs/INTERLAGOS.md)
- [Parâmetros físicos e de configuração](docs/PARAMETROS.md)
