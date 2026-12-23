# Apex Formula

Simulador de monopostos para navegador, com prioridade para Android. JavaScript (módulos ES), Three.js, Rapier e Vite.
Equipes, marcas e pinturas são fictícias.

Este projeto é independente do jogo que mora na raiz do repositório (Vida Real FC): tem dependências, testes e build próprios.

## Situação

**Etapa 2 (Interlagos) concluída.** O jogo abre numa volta de inspeção por Interlagos, com traçado, relevo, boxes, muros e arquibancadas posicionados por medição a laser. Ainda não existe carro.
O campo de provas da Etapa 1 está em Ajustes → Cenário. O que vem depois está em [docs/PLANO.md](docs/PLANO.md).

## Rodar

```
cd apex-formula
npm install
npm run dev           # http://localhost:5180 (o endereço de rede mostrado abre no celular, no mesmo Wi-Fi)
npm test              # núcleo e física, sem navegador
npm run test:browser  # abre a versão compilada em 3 tamanhos de tela (precisa do Playwright)
npm run bench         # custo da física com 22 corpos numa pista de 4.309 m
npm run build         # versão final em dist/
```

## Controles de Interlagos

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
