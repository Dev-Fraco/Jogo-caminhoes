package com.exemplo.jogo3d;

import com.badlogic.gdx.math.Vector3;

/**
 * Decide se o bandeirão pode ser cravado num ponto do terreno: chão com inclinação aceitável e fora de casas.
 * Usa a mesma altura do terreno que o resto do jogo ({@link World#groundAt}), então o mastro encosta no chão
 * que o jogador vê.
 */
final class BandeiraoColocacao {
    private BandeiraoColocacao() {}

    /** Raio (m) da base do mastro: a inclinação é medida nesse círculo. */
    static final float RAIO_BASE = 0.4f;
    /** Diferença máxima de altura (m) entre o centro e a borda da base. Acima disso, o mastro ficaria no ar. */
    static final float DESNIVEL_MAX = 0.12f;

    /** Verdadeiro se o bandeirão pode ser cravado em (x, z). */
    static boolean valido(World w, float x, float z) {
        float centro = w.groundAt(x, z);
        float[][] direcoes = {{1f, 0f}, {-1f, 0f}, {0f, 1f}, {0f, -1f}};
        for (float[] d : direcoes) {
            float borda = w.groundAt(x + d[0] * RAIO_BASE, z + d[1] * RAIO_BASE);
            if (Math.abs(borda - centro) > DESNIVEL_MAX) return false;   // mastro ficaria no ar ou afundaria
            if (!w.podeAndar(x, z, x + d[0] * RAIO_BASE, z + d[1] * RAIO_BASE)) return false;   // paredão ou degrau
        }
        return !w.insideHouse(new Vector3(x, centro, z));   // dentro de casa, não
    }
}
