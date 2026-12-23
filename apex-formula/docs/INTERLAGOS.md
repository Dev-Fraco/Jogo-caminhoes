# Interlagos: origem e precisão dos dados

## Fonte principal

LiDAR aéreo colorido da Prefeitura de São Paulo, publicado na AWS Open Data como `pmsp-lidar` (levantamento de 2017, SIRGAS 2000 / UTM 23S).
A área do autódromo tem 20,6 milhões de pontos. A precisão divulgada é da ordem de 10 cm.

O processamento está em `tools/interlagos/` e é reproduzível:

```
cd tools/interlagos
pip install -r requirements.txt
python fetch_lidar.py PASTA_DE_TRABALHO
python build.py PASTA_DE_TRABALHO ../../public/tracks/interlagos
```

## O que foi conferido

| Medida | Nosso valor | Referência |
| --- | --- | --- |
| Extensão do eixo | 4.296,4 m | 4.309 m oficiais (0,3% menor) |
| Desnível da pista | 43,0 m | 43 m (McLaren, Mercedes) |
| Largura (90% da volta) | 9,5 a 16,4 m | 12 a 15 m no documento do projeto |
| Diferença entre colisão e medição | até 1,7 cm | teste automático |

- **Desnível de 56 m:** o documento do projeto cita esse número, mas nem o LiDAR nem as publicações das equipes o confirmam para a pista. Vale o medido.
- **Largura:** é a distância entre as linhas brancas. Trechos como a Reta Oposta têm menos de 12 m medidos.
- **Extensão:** os 13 m de diferença vêm provavelmente da linha usada na medição oficial. Não esticamos a pista para coincidir.

## Medido, derivado ou estimado

| Item | Situação |
| --- | --- |
| Eixo, bordas, altitude, inclinação lateral | medido |
| Posição e largura das zebras | medido, com detecção automática pela cor |
| Tipos de solo e posição das árvores | derivado dos pontos |
| Linha de chegada (s = 0) e de largada (s = 30 m) | derivado: as linhas são visíveis; qual é qual foi interpretação nossa |
| Borda esquerda entre s = 838 e 1.014 m (saída dos boxes) | corrigida para 12 m de largura; a linha pintada real é desenhada à parte |
| Faixa de boxes: eixo, linhas brancas, altura, piso até as garagens | medido; diante das garagens as linhas são retas ajustadas, porque obra e caminhões cobriam parte delas |
| Muros, grades e barreiras: posição | medido, com guias escolhidas a olho e encaixe automático na estrutura (campo `seen` = fração confirmada) |
| Muros: altura e espessura | **limitadas a valores usuais** (muro 0,9–1,2 m, pneus 0,95–1,3 m, grade 3–4,5 m), porque o laser mistura muro e grade |
| Qual trecho é pneu, muro ou grade | derivado da largura e da altura vistas nas imagens |
| Arquibancadas cobertas: planta e telhado | medido; degraus, pilares e público são estimados |
| Arquibancada descoberta: frente, fundo e altura | medido a cada 4 m, suavizado; escadas estimadas |
| Prédio dos boxes: fachada, profundidade, altura do telhado | medido (em 2017 estava em obra); garagens, vidros e sacada são desenho nosso |
| 678 construções do entorno: contorno, altura e cor do telhado | medido e simplificado; fachadas genéricas |
| Passarela (8,3 a 11,4 m do asfalto) e pórtico (s = 66 m) | posição e altura medidas; desenho nosso |
| Linhas do limite de velocidade dos boxes | lidas na imagem aérea |
| Altura e perfil das zebras (5 cm) | **estimado** |
| Ondulações finas do asfalto | **não medidas**: o ruído do laser impede separar o que tem menos de poucos centímetros. As alturas são suavizadas em cerca de 12 m ao longo da pista |
| Posição do nome "Pinheirinho" | colocada pela ordem das curvas |

O levantamento é de 2017: obras, zebras e áreas de escape posteriores não aparecem.

**Correção feita na Etapa 3.** A primeira versão somava as faixas de voo do laser com um viés que criava degraus falsos de até 20 cm no asfalto; o carro os revelou. O cálculo foi refeito e agora coincide com a mediana dos pontos brutos dentro de cerca de 2 cm.

**Reta e boxes.** Os dois pisos ficam até 2,5 m um acima do outro, com cerca de 1,5 m entre eles. O terreno de 2 em 2 m não representa esse degrau, então entre os dois pisos medidos há um muro de arrimo vertical na linha medida do primeiro muro (`src/track/pitDivide.js`). A forma do arrimo é **estimada**.

Ficaram de fora duas tendas de evento encostadas na pista no dia do voo (s ≈ 1.780–1.850 e 3.070–3.125 m, lado direito).
O chão sob os muros é preenchido a partir dos vizinhos, para não virar lombada.

## Arquivos gerados — `public/tracks/interlagos/`

| Arquivo | Conteúdo |
| --- | --- |
| `track.json` | estações a cada 2 m: posição, larguras, 9 alturas por seção; zebras, trechos, grid, procedência |
| `terrain.bin` | 476 × 626 alturas (Uint16, cm + 100 m), grade de 2 m, de norte para sul |
| `scene.json` | faixa de boxes, muros, arquibancadas, prédio dos boxes, passarela, pórtico e construções |
| `photo.webp` | cor do solo vista de cima, 0,5 m por pixel, sem prédios e copas |
| `surface.png` | tipo de solo × 60: grama, asfalto, escape pintado, concreto |
| `trees.bin` | x, z, base e altura de cada árvore (Int16, dm) |

Outra pista só precisa gerar os mesmos arquivos em outra pasta.

## Licenças — conferir antes de publicar comercialmente

- **pmsp-lidar:** o registro da AWS indica GPL v3.0. Os arquivos acima derivam dele. É preciso confirmar o que isso exige de um jogo vendido em loja.
- **Poly Haven (CC0):** fotos de asfalto e grama e as imagens das árvores (`public/textures`), feitas dos modelos `jacaranda_tree` e `island_tree_02`. Posição e altura de cada árvore são medidas; a espécie não.
- **OpenStreetMap (nomes dos trechos):** ODbL, exige crédito, que já está nos Ajustes.
- **f1-circuits (traçado inicial, usado só para guiar a detecção):** MIT.

As marcas nos painéis (`src/config/sponsors.js`) são inventadas. Antes de publicar, convém pesquisar se algum nome já está registrado.

O nome do autódromo e as marcas do GP têm donos; o jogo não usa logotipos nem publicidade reais.

## Limitação conhecida

Um raio lançado exatamente sobre a aresta entre dois triângulos pode passar direto no Rapier (casos isolados em cerca de 100 mil raios; também ocorre no piso dos boxes).
A suspensão usa dois raios por roda, o que cobre esses casos. Outros sistemas podem recorrer a `track.roadHeight()`, `track.pit.height()` ou `track.terrainHeight()` quando isso ocorrer.

As malhas de piso usam `FIX_INTERNAL_EDGES`. Sem isso, um corpo deslizando a 250 km/h batia nas arestas entre triângulos e perdia 60% da velocidade em asfalto liso.
