package com.exemplo.jogo3d;

import com.badlogic.gdx.Gdx;
import com.badlogic.gdx.Preferences;

/**
 * Personagens disponíveis para o jogador. A escolhida (principal) é guardada nas configurações e
 * entra na próxima partida; as outras ficam no painel de personagens do lobby, com o botão USAR.
 */
final class Personagens {
    /** Personagens do jogador. A base feminina é a principal; as outras opções antigas foram removidas. */
    static final String[] NOMES = {"SEM LIMITES (Skin Tática 01, padrão)"};   // corpo: manequim humano; roupa: skin tática
    static final String[] MODELOS = {"models/manequim_base/manequim_base.g3dj"};   // corpo base (manequim humano)
    static final String[] CAMADAS = {"models/skin_roupa/skin_roupa.g3dj"};        // roupa (skin tática) por cima do corpo
    static final String[] MINIATURAS = {"personagem_funcionaria"};   // miniatura do novo personagem: pendente
    static final int PADRAO = 0;

    private static final String PREFS = "configuracoes", CHAVE = "personagem";
    private static int atual = -1;

    private Personagens() {}

    /** Índice da personagem principal (lê das configurações na primeira vez). */
    static int atual() {
        if (atual < 0) {
            int v = PADRAO;
            try {
                Preferences p = Gdx.app.getPreferences(PREFS);
                v = p.getInteger(CHAVE, PADRAO);
            } catch (RuntimeException e) {
                // sem preferências: usa a padrão
            }
            atual = v >= 0 && v < MODELOS.length ? v : PADRAO;
        }
        return atual;
    }

    /** Caminho do modelo da personagem principal. */
    static String caminho() { return MODELOS[atual()]; }

    /** Caminho da camada de roupa da personagem principal (null se não tiver). */
    static String camada() { return CAMADAS[atual()]; }

    /** Torna principal a personagem de índice i (vale na próxima partida). */
    static void escolher(int i) {
        if (i < 0 || i >= MODELOS.length) return;
        atual = i;
        try {
            Preferences p = Gdx.app.getPreferences(PREFS);
            p.putInteger(CHAVE, i);
            p.flush();
        } catch (RuntimeException e) {
            // sem como salvar: vale só nesta sessão
        }
    }
}
