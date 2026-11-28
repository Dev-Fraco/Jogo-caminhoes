# Servidor de salas do SEM LIMITES, para hospedagem (Render). Compila só o necessário e liga na porta PORT.
FROM eclipse-temurin:17-jdk
WORKDIR /app
COPY jogo-3d-libgdx/core/src/main/java/com/exemplo/jogo3d/Sala.java \
     jogo-3d-libgdx/core/src/main/java/com/exemplo/jogo3d/SalaManager.java \
     jogo-3d-libgdx/servidor/com/exemplo/jogo3d/ServidorSalas.java \
     ./src/
RUN mkdir -p out && javac -encoding UTF-8 -d out src/*.java
CMD ["java", "-cp", "out", "com.exemplo.jogo3d.ServidorSalas"]
