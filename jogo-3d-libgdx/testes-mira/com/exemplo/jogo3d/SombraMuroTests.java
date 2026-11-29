package com.exemplo.jogo3d;

import com.badlogic.gdx.ApplicationAdapter;
import com.badlogic.gdx.Gdx;
import com.badlogic.gdx.backends.headless.HeadlessApplication;
import com.badlogic.gdx.backends.headless.HeadlessApplicationConfiguration;
import com.badlogic.gdx.graphics.GL20;
import com.badlogic.gdx.math.MathUtils;
import com.badlogic.gdx.math.Vector3;

import java.lang.reflect.Proxy;

/**
 * Sombra da parede de proteção: aparece ao apertar e segue a mira. Mirando mais para o chão, ela fica
 * perto; mirando mais para frente, ela vai para longe. Olhando para o céu, vai para o máximo.
 */
public class SombraMuroTests extends ApplicationAdapter {
    static int pass = 0, fail = 0;

    static void check(String name, boolean ok, String info) {
        System.out.println((ok ? "  OK   " : "  FALHA") + "  " + name + (info.isEmpty() ? "" : "  [" + info + "]"));
        if (ok) pass++; else fail++;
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

    /** Câmera atrás do jogador (em z = -3, 2,5 m acima do chão), olhando para frente com a inclinação 'pitch' (rad, + = para baixo). */
    static Vector3 dirDe(float pitchBaixo) {
        return new Vector3(0f, -MathUtils.sin(pitchBaixo), MathUtils.cos(pitchBaixo)).nor();
    }

    void run() {
        World w = new World();
        w.create();
        // câmera 2,5 m acima do terreno real, atrás do jogador (na origem)
        Vector3 cam = new Vector3(0f, w.heightAt(0f, -3f) + 2.5f, -3f);

        System.out.println("== Sombra segue a mira ==");
        float perto = w.distanciaMuro(cam, dirDe(0.9f), 0f, 0f, 0f);     // mira bem para o chão
        float longe = w.distanciaMuro(cam, dirDe(0.25f), 0f, 0f, 0f);    // mira quase para frente
        check("mirando mais para o chão, a sombra fica mais perto", perto < longe, String.format("%.2f m < %.2f m", perto, longe));
        check("a sombra fica dentro do alcance (1,5 a 10 m)", perto >= World.WALL_DIST_MIN - 1e-4f && longe <= World.WALL_DIST_MAX + 1e-4f,
                String.format("%.2f e %.2f", perto, longe));

        System.out.println("== Céu: vai para o máximo ==");
        float ceu = w.distanciaMuro(cam, new Vector3(0f, 0.5f, 1f).nor(), 0f, 0f, 0f);
        check("olhando para o céu, a sombra vai para o alcance máximo", ceu == World.WALL_DIST_MAX, String.format("%.2f", ceu));

    }

    public static void main(String[] args) {
        new HeadlessApplication(new SombraMuroTests(), new HeadlessApplicationConfiguration());
    }
}
