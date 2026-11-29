package com.exemplo.jogo3d;

import com.badlogic.gdx.ApplicationAdapter;
import com.badlogic.gdx.Gdx;
import com.badlogic.gdx.backends.headless.HeadlessApplication;
import com.badlogic.gdx.backends.headless.HeadlessApplicationConfiguration;
import com.badlogic.gdx.graphics.GL20;
import com.badlogic.gdx.graphics.PerspectiveCamera;

import java.lang.reflect.Proxy;

/** Rota do avião: reta de A até B, na altura de voo, e some ao passar de B (sem backend gráfico). */
public class AviaoTests extends ApplicationAdapter {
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
        System.out.println("== Rota reta de A até B ==");
        float ax = -1200f, az = 300f, bx = 1000f, bz = 300f;   // trajeto no sentido +x, à altura z = 300
        Airplane a = new Airplane(ax, az, bx, bz);
        PerspectiveCamera cam = new PerspectiveCamera(67f, 1f, 1f);
        check("começa ativo, em A", a.ativo() && Math.abs(a.pos.x - ax) < 1e-3f && Math.abs(a.pos.z - az) < 1e-3f,
                String.format("%.1f, %.1f", a.pos.x, a.pos.z));
        check("aponta para B", Math.abs(a.heading() - (float) (Math.PI / 2)) < 1e-4f,
                String.format("%.4f rad", a.heading()));

        float dt = 1f / 60f, tempo = 0f, maiorDesvio = 0f, xAnterior = a.pos.x;
        float ejecaoEm = -1f;
        boolean andouParaFrente = true;
        while (a.ativo() && tempo < 300f) {
            a.update(dt, cam);
            tempo += dt;
            maiorDesvio = Math.max(maiorDesvio, Math.abs(a.pos.z - az));
            if (ejecaoEm < 0f && a.metrosAteOFim() <= Airplane.EJECAO_M) ejecaoEm = a.metrosAteOFim();
            if (a.pos.x < xAnterior - 1e-4f) andouParaFrente = false;
            xAnterior = a.pos.x;
        }
        check("voa sempre para frente", andouParaFrente, "");
        check("não sai da reta (sem curvas)", maiorDesvio < 0.01f, String.format("%.4f m", maiorDesvio));
        check("some ao chegar em B (fim da rota)", !a.ativo(), String.format("%.1f s", tempo));
        float esperado = (bx - ax) / Airplane.SPEED;
        check("duração = distância / velocidade", Math.abs(tempo - esperado) < 1.0f,
                String.format("%.1f s, esperado %.1f s", tempo, esperado));
        check("ejeção quando faltam 30 m, antes de sumir", ejecaoEm >= 0f && ejecaoEm <= Airplane.EJECAO_M && ejecaoEm > 0f,
                String.format("faltavam %.1f m", ejecaoEm));
        check("ao sumir, já passou de B", a.pos.x >= bx, String.format("x = %.1f", a.pos.x));
        float x = a.pos.x;
        a.update(dt, cam);
        check("depois de sumir, o voo não avança mais", a.pos.x == x, "");

        System.out.println("== Terreno montado aos poucos (mapa grande) ==");
        World inteiro = new World(false, false);
        inteiro.create();
        int pedacos = inteiro.instances.size;
        World aos = new World(false, false);
        aos.terrenoAdiado = true;
        aos.create();
        int quadros = 0;
        check("com montagem adiada, o terreno começa incompleto", !aos.terrenoPronto(), "");
        while (!aos.terrenoPronto() && quadros < 1000) { aos.construirTerreno(2); quadros++; }
        check("a montagem em partes termina", aos.terrenoPronto(), quadros + " quadros");
        check("mesmo número de peças de terreno que a montagem de uma vez", aos.instances.size == pedacos,
                aos.instances.size + " x " + pedacos);
    }

    public static void main(String[] args) {
        new HeadlessApplication(new AviaoTests(), new HeadlessApplicationConfiguration());
    }
}
