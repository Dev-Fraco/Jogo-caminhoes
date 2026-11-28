package com.exemplo.jogo3d;

import com.badlogic.gdx.graphics.g3d.ModelInstance;
import com.badlogic.gdx.graphics.g3d.model.Node;
import com.badlogic.gdx.math.MathUtils;
import com.badlogic.gdx.math.Quaternion;
import com.badlogic.gdx.math.Vector3;

/**
 * Pose do emote BANDEIRÃO no esqueleto do jogo (o mesmo do Jake, usado por todos os personagens).
 *
 * Os ossos recebem ângulos (graus) por instantes-chave e a pose é interpolada suavemente entre eles. Os valores
 * foram calibrados olhando as poses renderizadas (ferramenta de desenvolvimento), comparadas com as fases da
 * referência: preparo, retirada das costas, erguer, fincar e soltar.
 *
 * A pose é aplicada depois da animação de base de cada quadro; por isso sobrescreve os ossos que o emote usa.
 */
final class BandeiraoPose {
    private BandeiraoPose() {}

    /**
     * Ossos controlados pelo emote, na ordem dos valores de cada instante-chave. Convenção (eixo X):
     * braço e coxa positivos vão para trás e negativos vão para a frente; tronco positivo inclina para a frente;
     * joelho negativo dobra a perna.
     */
    static final String[] OSSOS = {
            "Spine1", "Spine2",
            "RightUpperArm", "RightForeArm",
            "LeftArm", "LeftForeArm",
            "RightUpperLeg", "RightLowerLeg",
            "LeftUpperLeg", "LeftLowerLeg"
    };

    /** Instantes-chave (s) e valores (graus, eixo X de cada osso) na ordem de OSSOS. */
    static final float[] TEMPO = {0f, 0.8f, 2.2f, 3.8f, 4.6f, 5.8f};
    static final float[][] VALOR = {
            // 0 neutro
            {0, 0, 0, 0, 0, 0, 0, 0, 0, 0},
            // 1 preparo: tronco se inclina um pouco, braço direito vai levemente para trás
            {8, 0, 20, 25, 15, 25, 0, 0, 0, 0},
            // 2 retirada: braço direito alcança as costas, a mão esquerda ajuda
            {-6, 0, 75, 60, -20, -40, 0, 0, 0, 0},
            // 3 erguer: braços à frente, na altura do peito, segurando o mastro
            {0, 0, -70, -60, -70, -60, 0, 0, 0, 0},
            // 4 fincar: tronco e coxas para a frente, joelhos dobrados, mastro descendo até o chão
            {25, 10, -55, -35, -55, -35, 35, -60, 35, -60},
            // 5 soltar: volta à postura normal
            {0, 0, 0, 0, 0, 0, 0, 0, 0, 0}
    };

    /** Instante (s) em que o bandeirão encosta no chão (fim da fase de fincar). */
    static final float INSTANTE_FINCAR = 4.6f;
    /** Duração total do emote (s). */
    static final float DURACAO = 5.8f;

    private static final Quaternion FLEXAO = new Quaternion(), ROT = new Quaternion();
    private static final Vector3 POS = new Vector3(), ESC = new Vector3();

    /** Aplica a pose do instante {@code t} (s, de 0 a DURACAO) ao modelo. */
    static void aplicar(ModelInstance corpo, float t) {
        int k = 0;
        while (k < TEMPO.length - 2 && t >= TEMPO[k + 1]) k++;
        float a = TEMPO[k], b = TEMPO[k + 1];
        float f = MathUtils.clamp((t - a) / (b - a), 0f, 1f);
        f = f * f * (3f - 2f * f);   // suaviza: começa e termina devagar
        for (int i = 0; i < OSSOS.length; i++) {
            Node n = corpo.getNode(OSSOS[i]);
            if (n == null) continue;
            float graus = VALOR[k][i] + (VALOR[k + 1][i] - VALOR[k][i]) * f;
            // o ângulo vem depois da orientação de repouso do osso (que o modelo traz de fábrica)
            Node modelo = corpo.model.getNode(OSSOS[i]);
            Quaternion repouso = modelo != null ? modelo.rotation : new Quaternion();
            // Ossos animados (todo osso coberto por um clipe) ignoram node.rotation: a transformação local é que
            // vale. Por isso a rotação final é escrita na localTransform, mantendo a translação e a escala que
            // vêm da animação.
            n.localTransform.getTranslation(POS);
            n.localTransform.getScale(ESC);
            ROT.set(repouso).mul(FLEXAO.setEulerAngles(0f, graus, 0f));   // X: flexão do osso
            n.localTransform.set(POS, ROT, ESC);
            n.isAnimated = true;   // senão calculateTransforms recalcula o osso a partir de node.rotation e apaga a pose
        }
        corpo.calculateTransforms();
    }
}
