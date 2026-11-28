package com.exemplo.jogo3d;

import com.badlogic.gdx.graphics.g3d.ModelInstance;
import com.badlogic.gdx.graphics.g3d.model.Node;
import com.badlogic.gdx.math.MathUtils;
import com.badlogic.gdx.math.Matrix4;
import com.badlogic.gdx.math.Vector3;

/**
 * Emote BANDEIRÃO de um personagem (o do jogador ou um remoto): controla a pose, a bandeira presa nas costas, a
 * bandeira na mão e o instante em que ela é cravada no chão.
 *
 * Linha do tempo (s): 0 a 1,8 bandeira nas costas e preparo; 2,0 a mão pega o mastro; 2,4 a bandeira desdobra;
 * 4,6 cravada (o chamador coloca no mapa); 5,8 o personagem volta ao normal.
 *
 * A bandeira deste objeto segue o personagem enquanto estiver com ele. Depois de cravada, quem a mostra é o
 * estado da partida (servidor), para não existir duas cópias.
 */
final class BandeiraoEmote {
    /** Instante (s) em que a mão pega o mastro. */
    static final float MAO = 2.0f;
    /** Início do desdobramento do tecido (s), e duração dele. */
    static final float DESDOBRAR = 2.4f, DURACAO_DESDOBRAR = 1.2f;

    private float t = -1f;
    private boolean plantou;
    private BandeiraoModelo bandeira;
    private boolean mostrarBandeira;
    private final Matrix4 mundo = new Matrix4();

    /** O emote está em andamento. */
    boolean ativo() { return t >= 0f; }

    /** Tempo do emote (s), ou -1 se parado. */
    float tempo() { return t; }

    /** A bandeira deste personagem deve ser desenhada agora (presa às costas ou na mão). */
    BandeiraoModelo bandeiraVisivel() { return mostrarBandeira ? bandeira : null; }

    /** Começa o emote do zero. Não faz nada se já estiver em andamento (evita pedidos duplicados). */
    void iniciar() {
        if (ativo()) return;
        t = 0f;
        plantou = false;
        mostrarBandeira = true;
        if (bandeira == null) bandeira = new BandeiraoModelo();
    }

    /** Cancela o emote (morte, troca de arma, fim da partida): a bandeira some sem ser cravada. */
    void cancelar() {
        t = -1f;
        plantou = false;
        mostrarBandeira = false;
        liberarBandeira();
    }

    /** Libera a bandeira deste objeto (ao sair da partida ou ao descartar o personagem). */
    void dispose() {
        cancelar();
    }

    private void liberarBandeira() {
        if (bandeira != null) {
            bandeira.descartar();
            bandeira = null;
        }
    }

    /**
     * Avança o emote e aplica a pose e a bandeira ao modelo do personagem.
     *
     * @param corpo    instância do personagem (esqueleto do Jake)
     * @param mundoCorpo transformação do personagem no mundo (posição e rotação)
     * @param vento    intensidade do vento (0 a 1) para o tecido
     * @return true no quadro em que a bandeira é cravada (o chamador escolhe o ponto e registra no mapa)
     */
    boolean atualizar(float dt, ModelInstance corpo, Matrix4 mundoCorpo, float vento) {
        if (!ativo()) return false;
        t += dt;
        BandeiraoPose.aplicar(corpo, t);
        boolean cravar = !plantou && t >= BandeiraoPose.INSTANTE_FINCAR;
        if (cravar) plantou = true;
        if (bandeira != null) {
            if (t < MAO) {
                posicionarNas(corpo, mundoCorpo, "Hips", COSTAS, vento, 0f);
            } else if (!plantou) {
                float desdobrado = (t - DESDOBRAR) / DURACAO_DESDOBRAR;
                posicionarNaMao(corpo, mundoCorpo, vento, desdobrado);
            } else {
                mostrarBandeira = false;   // cravada: quem mostra é o mapa (estado da partida)
            }
        }
        if (t >= BandeiraoPose.DURACAO) {
            t = -1f;
            mostrarBandeira = false;
            liberarBandeira();
        }
        return cravar;
    }

    /** Compensa a escala 0,01 dos ossos do modelo (centímetros) para o deslocamento ficar em metros. */
    private static final Matrix4 ESCALA_OSSO = new Matrix4().scl(100f);

    /** Posição de descanso nas costas (base do mastro, em coordenadas do quadril): atrás e levemente inclinada. */
    static final Matrix4 COSTAS = new Matrix4();
    /** Posição na mão direita (base do mastro, em coordenadas do osso RightHand). */
    static final Matrix4 MAO_OFFSET = new Matrix4();

    static {
        // Calibrado nas renderizações do esqueleto (ver ferramenta de desenvolvimento). Ajustar com o celular.
        COSTAS.setToTranslation(0f, 0.12f, -0.2f).rotate(Vector3.X, -20f);
        MAO_OFFSET.setToTranslation(0f, -0.1f, 0f);
    }

    /**
     * Mastro na mão direita: a mão segura o mastro a 0,3 m da base, e o mastro fica vertical, de frente para
     * a direção em que o personagem olha. Não herda a rotação do osso (que gira com o braço).
     */
    private void posicionarNaMao(ModelInstance corpo, Matrix4 mundoCorpo, float vento, float desdobrado) {
        Node mao = corpo.getNode("RightHand");
        if (mao == null) return;
        Node peito = corpo.getNode("Spine2");
        if (peito == null) return;
        mundo.set(mundoCorpo).mul(mao.globalTransform);
        mundo.getTranslation(v);                       // altura da mão (pega o mastro)
        float alturaMao = v.y;
        frente.set(0f, 0f, 1f);
        mundoCorpo.getRotation(quat);
        quat.transform(frente);                        // direção para onde o personagem olha
        // mastro à frente do peito, no meio das duas mãos: as duas pegam nele
        mundo.set(mundoCorpo).mul(peito.globalTransform);
        mundo.getTranslation(v);
        v.x += frente.x * DISTANCIA_PEITO;
        v.z += frente.z * DISTANCIA_PEITO;
        v.y = alturaMao - ALTURA_NA_MAO;               // base do mastro, 0,3 m abaixo da pegada
        float yaw = MathUtils.atan2(frente.x, frente.z) * MathUtils.radiansToDegrees;
        mundo.setToTranslation(v).rotate(Vector3.Y, yaw);
        bandeira.posicionar(mundo);
        bandeira.atualizar(t, vento, MathUtils.clamp(desdobrado, 0f, 1f));
        mostrarBandeira = true;
    }

    /** Altura (m) da mão acima da base do mastro, na pegada. */
    static final float ALTURA_NA_MAO = 0.3f;
    /** Distância (m) do peito até o mastro, para as duas mãos segurarem nele. */
    static final float DISTANCIA_PEITO = 0.38f;
    private final Vector3 v = new Vector3(), frente = new Vector3();
    private final com.badlogic.gdx.math.Quaternion quat = new com.badlogic.gdx.math.Quaternion();

    private void posicionarNas(ModelInstance corpo, Matrix4 mundoCorpo, String osso, Matrix4 deslocamento,
                               float vento, float desdobrado) {
        Node n = corpo.getNode(osso);
        if (n == null) return;
        // mundo do osso = personagem * osso * compensação de escala * deslocamento da bandeira.
        // Os ossos do modelo carregam escala 0,01 (rig em centímetros); a compensação devolve metros.
        mundo.set(mundoCorpo).mul(n.globalTransform).mul(ESCALA_OSSO).mul(deslocamento);
        bandeira.posicionar(mundo);
        bandeira.atualizar(t, vento, MathUtils.clamp(desdobrado, 0f, 1f));
        mostrarBandeira = true;
    }
}
