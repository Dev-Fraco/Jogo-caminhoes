# Entregador BR

Jogo 3D de entregas em uma cidade brasileira fictícia, feito com **Godot 4.8 (C#/.NET)** para **Android**.
Projeto de aprendizagem.

## Como baixar o APK (pelo celular)

1. Abra a aba **Releases** do repositório no GitHub (ou em **Actions → Android APK → artefatos**).
2. Baixe o arquivo `EntregadorBR.apk` da release mais nova (`apk-N`).
3. Abra o arquivo no celular e permita "instalar apps de fontes desconhecidas".

Um novo APK é gerado automaticamente a cada push (workflow `.github/workflows/android.yml`).
Também dá para gerar manualmente em **Actions → Android APK (Godot C#) → Run workflow**.

> Requisitos: Android 64 bits (arm64) com suporte a Vulkan (a maioria dos celulares desde 2018).

## O que tem no jogo

- **App de entregas no celular** (Entrega Já): fique online, receba pedidos, aceite ou recuse.
  Ao aceitar, setas mostram a rota até o restaurante e depois até o cliente.
  Pagamento por distância, **gorjeta** maior quando a entrega é rápida, e **avaliação** de 1 a 5 estrelas.
- **Criação de personagem**: nome, tom de pele, cores de camisa, calça e sapatos, boné ou chapéu, barba, cor da bag e altura.
  Dá para trocar a roupa depois, em casa.
- **Lojas**: Pedal Brasil (bicicleta e bicicleta elétrica) e Moto Center (moto 125 e moto 160).
  As motos exigem **CNH**, que se tira na Autoescola (prova teórica).
  A Oficina do Zé conserta os veículos e recarrega a bateria da bike elétrica.
- **Cidade viva**: carros com IA que seguem as faixas, param no vermelho e saem no verde,
  pedestres andando nas calçadas e atravessando na faixa, semáforos funcionando e viaturas da polícia.
- **Física e quedas**: batidas fortes derrubam o personagem (ragdoll) e danificam o veículo.
  Atropelar pedestres ou furar o sinal vermelho só dá multa se a polícia vir.
- **Câmera** em 3ª e 1ª pessoa.
- **Salvamento automático** (a cada 30 s e ao sair do app).

## Controles

- Joystick à esquerda: andar / acelerar e virar.
- Arrastar na tela: girar a câmera.
- Botões: Celular, Montar/Descer, Correr/Freio, Entrar (lojas e casa), 1ª/3ª pessoa.
- No PC (para testes): WASD, Shift, Espaço, F, E, C e Tab.
- Botão "voltar" do Android: abre e fecha o celular.

## Estrutura

- `scripts/core`: estado do jogo, dados, save e cena principal.
- `scripts/characters`: humanoide (animações, ragdoll), jogador e câmera.
- `scripts/vehicles`: física das bikes e motos do jogador.
- `scripts/world`: cidade procedural, malha viária, semáforos, carros e pedestres.
- `scripts/gameplay`: entregas, rota e polícia.
- `scripts/ui`: HUD, celular, lojas, menu e criação de personagem.
- `scripts/dev`: cenas de teste com screenshots automáticos (não vão para o APK).

O tamanho da cidade fica em `GameData.CityBlocks` (atualmente 4x4 quarteirões). Aumente para crescer a cidade.

## Rodar no PC

Instale o Godot 4.8 .NET e o .NET SDK 10, abra o `project.godot` e aperte F5.

## Assinatura do APK

O APK é assinado com `android_keystore/entregadorbr.keystore` (senha `entregador123`).
Essa chave fica pública no repositório e serve apenas para aprendizagem. Não use para publicar na Play Store.

## Créditos

Veja [CREDITS.md](CREDITS.md).
