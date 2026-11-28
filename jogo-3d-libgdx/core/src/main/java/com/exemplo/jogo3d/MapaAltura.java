package com.exemplo.jogo3d;

import com.badlogic.gdx.Gdx;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;

/**
 * Relevo do mapa de battle royale, vindo do heightmap gerado no Blender (ferramentas/terreno).
 *
 * Formato do arquivo (little-endian): int32 N (lado em pixels), float32 PASSO (m por pixel), depois N×N float32
 * com linha = z e coluna = x. O mapa vai de -TAM/2 a +TAM/2 nos dois eixos, com TAM = (N - 1) × PASSO.
 */
final class MapaAltura {
    private final int n;
    private final float passo, tam;
    private final float[] h;

    private MapaAltura(int n, float passo, float[] h) {
        this.n = n;
        this.passo = passo;
        this.tam = (n - 1) * passo;
        this.h = h;
    }

    /** Lado do mapa (m). */
    float tamanho() { return tam; }

    /** Carrega o arquivo dos assets; devolve null se ele não existir ou estiver errado (o jogo usa o relevo antigo). */
    static MapaAltura carregar(String caminho) {
        try {
            byte[] bytes = Gdx.files.internal(caminho).readBytes();
            ByteBuffer bb = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN);
            int n = bb.getInt();
            float passo = bb.getFloat();
            if (n < 2 || bytes.length != 8 + 4 * n * n) return null;
            float[] h = new float[n * n];
            for (int i = 0; i < h.length; i++) h[i] = bb.getFloat();
            return new MapaAltura(n, passo, h);
        } catch (RuntimeException e) {
            return null;
        }
    }

    /** Altura do terreno em (x, z), interpolada entre os pixels; fora do mapa, usa a borda. */
    float em(float x, float z) {
        float fx = clampFrac((x + tam / 2f) / passo, n - 1);
        float fz = clampFrac((z + tam / 2f) / passo, n - 1);
        int i = (int) fx, j = (int) fz;
        float tx = fx - i, tz = fz - j;
        int i1 = Math.min(i + 1, n - 1), j1 = Math.min(j + 1, n - 1);
        float a = h[j * n + i], b = h[j * n + i1];
        float c = h[j1 * n + i], d = h[j1 * n + i1];
        return (a + (b - a) * tx) * (1f - tz) + (c + (d - c) * tx) * tz;
    }

    private static float clampFrac(float v, int max) {
        return v < 0f ? 0f : Math.min(v, max - 1e-3f);
    }
}
