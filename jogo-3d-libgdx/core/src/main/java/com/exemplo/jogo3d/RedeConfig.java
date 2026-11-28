package com.exemplo.jogo3d;

import com.badlogic.gdx.Gdx;
import com.badlogic.gdx.Preferences;
import java.util.Random;

/**
 * Configuração da rede no aparelho: endereço do servidor de salas e o nome deste jogador nas salas online.
 * Fica nas preferências do app. O endereço começa vazio (é preciso configurar, ex.: o IP do ZeroTier).
 */
final class RedeConfig {
    static final String PREFS = "rede_v1";
    /**
     * Endereço do servidor de salas que vem no APK (ex.: https://sem-limites-salas.onrender.com).
     * Vazio até o servidor existir. Quem tiver outro servidor pode trocar pelo botão SERVIDOR do menu.
     */
    static final String ENDERECO_PADRAO = "https://sem-limites-salas.onrender.com";

    private static boolean carregado;
    private static String host = "";
    private static String nome;

    private RedeConfig() {}

    private static void carregar() {
        if (carregado) return;
        carregado = true;
        try {
            Preferences p = Gdx.app.getPreferences(PREFS);
            host = p.getString("host", "");
            nome = p.getString("nome", null);
        } catch (Throwable t) {
            // sem preferências (ex.: testes): valores padrão
        }
    }

    /** Endereço do servidor (o configurado no menu, ou o padrão do APK; vazio = não configurado). */
    static String host() {
        carregar();
        return host == null || host.isEmpty() ? ENDERECO_PADRAO : host;
    }

    static void setHost(String novo) {
        carregar();
        host = novo == null ? "" : novo.trim();
        try {
            Preferences p = Gdx.app.getPreferences(PREFS);
            p.putString("host", host);
            p.flush();
        } catch (Throwable t) {
            // não salvou: vale até fechar o jogo
        }
    }

    /** Nome deste jogador nas salas online. Gerado na primeira vez: "Jogador" + 4 dígitos. */
    static String nome() {
        carregar();
        if (nome == null || nome.isEmpty()) {
            nome = "Jogador" + (1000 + new Random().nextInt(9000));
            try {
                Preferences p = Gdx.app.getPreferences(PREFS);
                p.putString("nome", nome);
                p.flush();
            } catch (Throwable t) {
                // não salvou: vale até fechar o jogo
            }
        }
        return nome;
    }
}
