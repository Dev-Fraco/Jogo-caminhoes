# Apex Formula

Simulador de monopostos para navegador, com prioridade para Android. JavaScript (módulos ES), Three.js, Rapier e Vite.
Equipes, marcas e pinturas são fictícias.

Este projeto é independente do jogo que mora na raiz do repositório (Vida Real FC): tem dependências, testes e build próprios.

## Situação

**Etapa 1 (Fundação) concluída.** Ainda não existe carro nem Interlagos. O que roda hoje é um campo de provas com dois ensaios de física.
O que vem depois está em [docs/PLANO.md](docs/PLANO.md).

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
- [Parâmetros físicos e de configuração](docs/PARAMETROS.md)
