package com.exemplo.jogo3d;

import com.badlogic.gdx.ApplicationAdapter;
import com.badlogic.gdx.Gdx;
import com.badlogic.gdx.backends.headless.HeadlessApplication;
import com.badlogic.gdx.backends.headless.HeadlessApplicationConfiguration;
import com.badlogic.gdx.graphics.GL20;
import com.badlogic.gdx.math.Vector3;

import java.lang.reflect.Proxy;

/**
 * Clipes de movimento do personagem (Idle, Walk, Run, Crouch), retargetados da Quaternius (CC0):
 * existem no modelo, tocam pelo código e a pose de mirar continua por cima deles.
 */
public class ClipesTests extends ApplicationAdapter {
    static int pass = 0, fail = 0;

    static void check(String name, boolean ok, String info) {
        System.out.println((ok ? "  OK   " : "  FALHA") + "  " + name + (info.isEmpty() ? "" : "  [" + info + "]"));
        if (ok) pass++; else fail++;
    }

    Character ch;
    Player pl;
    final Vector3 v = new Vector3();

    void passar(float segundos) {
        int n = Math.round(segundos * 60f);
        for (int i = 0; i < n; i++) ch.update(pl, 1f / 60f);
    }

    Vector3 no(String osso) {
        return ch.nodeWorld(osso, new Vector3());
    }

    /** Faixa (max - min) de uma coordenada de um osso, amostrada a cada 1/20 s durante "segundos". */
    float faixa(String osso, int eixo, float segundos) {
        float min = Float.MAX_VALUE, max = -Float.MAX_VALUE;
        int n = Math.round(segundos * 20f);
        for (int i = 0; i < n; i++) {
            passar(1f / 20f);
            Vector3 p = no(osso);
            float c = eixo == 0 ? p.x : eixo == 1 ? p.y : p.z;
            min = Math.min(min, c);
            max = Math.max(max, c);
        }
        return max - min;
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
        pl.speed = 0f;

        System.out.println("== Clipes no modelo ==");
        com.badlogic.gdx.graphics.g3d.Model m = ch.model();
        String[] clipes = {"Idle", "Walk", "Run", "Crouch"};
        for (String c : clipes) {
            float dur = ch.duracaoClipe(c);
            check("clipe " + c + " existe e tem duração", m.getAnimation(c) != null && dur > 0.5f,
                    m.getAnimation(c) == null ? "não existe" : String.format("%.2f s", dur));
        }

        System.out.println("== Parado: pés no chão e quadril na altura de pé ==");
        passar(1f);
        float faixaPe = faixa("LeftFoot", 1, 2f);
        float pe = no("LeftFoot").y;
        check("parado, o pé esquerdo fica no chão (altura entre 5 e 20 cm)", pe > 0.05f && pe < 0.20f, String.format("%.3f m", pe));
        check("parado, o pé não sobe nem desce (variação < 3 cm)", faixaPe < 0.03f, String.format("%.3f m", faixaPe));
        float emPe = no("Hips").y;

        System.out.println("== Agachado: clipe Crouch, quadril desce ==");
        ch.setAgachado(true);
        passar(2f);
        float agachado = no("Hips").y;
        check("agachado, o quadril desce pelo menos 30 cm", emPe - agachado > 0.30f,
                String.format("em pé %.3f, agachado %.3f", emPe, agachado));
        ch.setAgachado(false);
        passar(1f);

        System.out.println("== Andando: o clipe Walk move os braços ==");
        pl.speed = 3.6f;
        passar(0.3f);
        float bracoAndar = faixa("LeftHand", 2, 1.5f);
        check("andando, a mão esquerda balança pelo menos 10 cm", bracoAndar > 0.10f, String.format("%.3f m", bracoAndar));

        System.out.println("== Correndo: o clipe Run ==");
        pl.speed = 8f;
        passar(0.5f);
        float bracoCorrer = faixa("LeftHand", 2, 1f);
        check("correndo, a mão esquerda balança pelo menos 10 cm", bracoCorrer > 0.10f, String.format("%.3f m", bracoCorrer));

        System.out.println("== Mirar: a pose do braço vale por cima do clipe ==");
        pl.speed = 0f;
        passar(1f);
        ch.setArmPose(0f, 0f, 0f, 0f, 0f);
        passar(1f);
        float maoParada = no("RightHand").z;
        ch.setArmPose(1f, 0f, 0f, 0f, 0f);
        passar(1f);
        float maoMirando = no("RightHand").z;
        check("mirando, a mão direita vai para a frente do corpo (mais de 20 cm)", Math.abs(maoMirando - maoParada) > 0.20f,
                String.format("parado %.3f, mirando %.3f", maoParada, maoMirando));
        ch.setArmPose(0f, 0f, 0f, 0f, 0f);

        System.out.println("== Puxar a arma: volta a andar e correr depois do gesto ==");
        ch.puxaArma(false);
        passar(2f);   // o gesto "Draw" dura ~1 s
        check("depois de puxar a arma, o gesto termina sozinho", ch.onceFinished(), "");
        pl.speed = 3.6f;
        float pePassos = faixa("LeftFoot", 1, 1.5f);
        check("depois de puxar a arma, o boneco ainda anda (pés se mexem)", pePassos > 0.05f, String.format("%.3f m", pePassos));
        pl.speed = 8f;
        float peCorrer = faixa("LeftFoot", 1, 1f);
        check("depois de puxar a arma, o boneco ainda corre (pés se mexem)", peCorrer > 0.10f, String.format("%.3f m", peCorrer));
        pl.speed = 0f;
    }

    public static void main(String[] args) {
        new HeadlessApplication(new ClipesTests(), new HeadlessApplicationConfiguration());
    }
}
