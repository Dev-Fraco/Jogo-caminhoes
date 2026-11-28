package com.exemplo.jogo3d;

import com.badlogic.gdx.ApplicationAdapter;
import com.badlogic.gdx.Gdx;
import com.badlogic.gdx.backends.headless.HeadlessApplication;
import com.badlogic.gdx.backends.headless.HeadlessApplicationConfiguration;
import com.badlogic.gdx.graphics.GL20;

import java.lang.reflect.Proxy;
import java.util.Random;

/** Zona segura do battle royale: fases, encolhimento, dano fora do círculo (sem backend gráfico). */
public class ZonaTests extends ApplicationAdapter {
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

    void run() {
        float meia = 570f;
        System.out.println("== Começo: cobre o mapa inteiro ==");
        ZonaSegura z = new ZonaSegura(meia, new Random(42), (x, y) -> 0f);
        check("raio inicial cobre os cantos", Math.abs(z.raio - meia * Math.sqrt(2)) < 1e-3f, String.format("%.1f m", z.raio));
        check("cantos do mapa estão dentro", z.dentro(meia, meia) && z.dentro(-meia, -meia), "");
        check("sem dano no começo", z.danoPorSegundo() == 0f, "");

        System.out.println("== Fases: espera, encolhe, raio final ==");
        float dt = 0.1f, tempo = 0f, raioAnterior = z.raio;
        boolean nuncaAumentou = true, centroDentroDoAnterior = true;
        float[] raioAposFase = new float[ZonaSegura.FASES.length];
        int ultimas = 0;
        while (!z.fechou() && tempo < 2000f) {
            float cxAntes = z.cx, czAntes = z.cz, raioAntes = z.raio;
            z.update(dt);
            tempo += dt;
            if (z.raio > raioAnterior + 1e-3f) nuncaAumentou = false;
            // o círculo novo continua dentro do que existia antes do quadro
            float d = (float) Math.sqrt((z.cx - cxAntes) * (z.cx - cxAntes) + (z.cz - czAntes) * (z.cz - czAntes));
            if (d + z.raio > raioAntes + 1e-2f) centroDentroDoAnterior = false;
            raioAnterior = z.raio;
            if (z.fasesConcluidas() > ultimas) {
                raioAposFase[z.fasesConcluidas() - 1] = z.raio;
                ultimas = z.fasesConcluidas();
            }
        }
        check("o círculo nunca cresce", nuncaAumentou, "");
        check("cada círculo fica dentro do anterior", centroDentroDoAnterior, "");
        check("todas as fases fecham", z.fechou(), String.format("%d fases em %.0f s", z.fasesConcluidas(), tempo));
        float finalEsperado = ZonaSegura.FASES[ZonaSegura.FASES.length - 1].raioFrac * meia;
        check("raio final da última fase", Math.abs(z.raio - finalEsperado) < 0.5f,
                String.format("%.1f m, esperado %.1f m", z.raio, finalEsperado));
        boolean fasesMenores = true;
        for (int i = 1; i < raioAposFase.length; i++) if (raioAposFase[i] >= raioAposFase[i - 1]) fasesMenores = false;
        check("cada fase deixa o círculo menor", fasesMenores, "");
        check("dano sobe a cada fase", ZonaSegura.FASES[4].dano > ZonaSegura.FASES[0].dano && z.danoPorSegundo() == ZonaSegura.FASES[4].dano,
                String.format("%.0f hp/s", z.danoPorSegundo()));

        System.out.println("== Dano: só fora do círculo ==");
        ZonaSegura y = new ZonaSegura(meia, new Random(7), (x, w) -> 0f);
        float ate = 0f;
        while (y.fasesConcluidas() == 0 && ate < 500f) { y.update(dt); ate += dt; }
        check("primeira fase fecha", y.fasesConcluidas() == 1, String.format("%.0f s", ate));
        check("dano da primeira fase", y.danoPorSegundo() == ZonaSegura.FASES[0].dano, String.format("%.1f", y.danoPorSegundo()));
        check("dentro do círculo: sem dano para quem fica lá", y.dentro(y.cx, y.cz), "");
        check("longe do círculo: fora", !y.dentro(y.cx + y.raio + 5f, y.cz), "");

        System.out.println("== Sorteio: seeds diferentes dão centros diferentes ==");
        ZonaSegura a = new ZonaSegura(meia, new Random(1), (x, w) -> 0f);
        ZonaSegura b = new ZonaSegura(meia, new Random(2), (x, w) -> 0f);
        float na = 0f, nb = 0f;
        for (int i = 0; i < 2000; i++) { a.update(0.05f); b.update(0.05f); }
        na = a.cx; nb = b.cx;
        check("centros finais diferem", Math.abs(na - nb) > 1f || Math.abs(a.cz - b.cz) > 1f, String.format("%.1f x %.1f", na, nb));
    }

    public static void main(String[] args) {
        new HeadlessApplication(new ZonaTests(), new HeadlessApplicationConfiguration());
    }
}
