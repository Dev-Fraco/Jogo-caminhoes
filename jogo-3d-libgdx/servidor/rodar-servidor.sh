#!/usr/bin/env bash
# Liga o servidor de salas (fase 1). Serve para o PC e para o Termux no celular.
# Uso: ./rodar-servidor.sh [porta]     (padrão: 7777)
# Compila só o necessário: as regras de sala do próprio jogo (Sala e SalaManager) e o servidor.
set -e
cd "$(dirname "$0")/.."
OUT="$HOME/servidor-salas-out"
mkdir -p "$OUT"
javac -encoding UTF-8 -d "$OUT" \
  core/src/main/java/com/exemplo/jogo3d/Sala.java \
  core/src/main/java/com/exemplo/jogo3d/SalaManager.java \
  servidor/com/exemplo/jogo3d/ServidorSalas.java
exec java -cp "$OUT" com.exemplo.jogo3d.ServidorSalas "${1:-7777}"
