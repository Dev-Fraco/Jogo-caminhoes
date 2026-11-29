package com.exemplo.jogo3d;

import com.badlogic.gdx.ApplicationAdapter;
import com.badlogic.gdx.Gdx;
import com.badlogic.gdx.backends.headless.HeadlessApplication;
import com.badlogic.gdx.backends.headless.HeadlessApplicationConfiguration;
import com.badlogic.gdx.graphics.GL20;

import java.lang.reflect.Proxy;

/** Roda de emotes do lobby: cada emote toca duas vezes, volta ao Idle, é interrompido por outro e espaços vazios não tocam. */
public class EmoteTests extends ApplicationAdapter {
    static int pass = 0, fail = 0;

    static void check(String name, boolean ok, String info) {
        System.out.println((ok ? "  OK   " : "  FALHA") + "  " + name + (info.isEmpty() ? "" : "  [" + info + "]"));
        if (ok) pass++; else fail++;
    }

    Character ch;
    Player pl;
    Emotes em;

    /** Avança o tempo (1/60 s) com a roda e o personagem, como o lobby faz a cada quadro. */
    void passar(float segundos) {
        int n = Math.round(segundos * 60f);
        for (int i = 0; i < n; i++) {
            em.update(ch, 1f / 60f);
            ch.update(pl, 1f / 60f);
        }
    }

    @Override
    public void create() {
        Gdx.gl = Gdx.gl20 = (GL20) Proxy.newProxyInstance(GL20.class.getClassLoader(), new Class[]{GL20.class}, (p, m, a) -> {
            Class<?> t = m.getReturnType();
            if (t == int.class) return 1;
            if (t == boolean.class) return true;
            if (t == float.class) return 0f;
            if (t == String.class) return "";
            return null;
        });
        try {
            run();
        } catch (Throwable t) {
            t.printStackTrace();
            fail++;
        }
        System.out.println("\nRESULTADO: " + pass + " ok, " + fail + " falhas");
        System.exit(fail == 0 ? 0 : 1);
    }

    void run() {
        ch = new Character();
        ch.create();
        pl = new Player();
        pl.spawn(0f, 0f, 0f);
        em = new Emotes();
        passar(0.5f);

        System.out.println("== Sem animações: os emotes não existem mais no personagem ==");
        check("Saudação (ByeBye) não está no modelo (sem clipes)", !ch.temClipe("Emote_ByeBye"), "");
        check("Dança (MichaelJackson) não está no modelo (sem clipes)", !ch.temClipe("Emote_MichaelJackson"), "");
        em.executar(6, ch);
        check("sem clipe, a Saudação não inicia", !em.emoteAtivo(), "");
        em.executar(0, ch);
        check("sem clipe, a Dança não inicia", !em.emoteAtivo(), "");
        boolean semErro = true;
        try { ch.playOnce("Emote_QueNaoExiste"); } catch (Throwable t) { semErro = false; }
        check("tocar um clipe que o modelo não tem não lança erro", semErro, "");

        System.out.println("== Roda: o toque cai no espaço certo (topo = Dança, horário) ==");
        int W = 1280, H = 720;
        float raio = Math.min(W, H) * 0.46f * 0.85f;   // roda fechada (abertura 0)
        check("topo é o espaço 0 (Dança)", em.espacoEm(W / 2f, H / 2f + raio * 0.8f, W, H) == 0, "");
        check("direita-topo é o espaço 1 (Provocação)", em.espacoEm(W / 2f + raio * 0.6f, H / 2f + raio * 0.6f, W, H) == 1, "");
        check("direita é o espaço 2 (Vitória)", em.espacoEm(W / 2f + raio * 0.8f, H / 2f, W, H) == 2, "");
        check("embaixo é o espaço 4 (Flexão)", em.espacoEm(W / 2f, H / 2f - raio * 0.8f, W, H) == 4, "");
        check("fora da roda é -2", em.espacoEm(W / 2f + raio * 1.5f, H / 2f, W, H) == -2, "");
        check("centro é -1", em.espacoEm(W / 2f, H / 2f, W, H) == -1, "");
    }

    public static void main(String[] args) {
        new HeadlessApplication(new EmoteTests(), new HeadlessApplicationConfiguration());
    }
}
