package com.exemplo.jogo3d;

import com.badlogic.gdx.ApplicationAdapter;
import com.badlogic.gdx.Gdx;
import com.badlogic.gdx.backends.headless.HeadlessApplication;
import com.badlogic.gdx.backends.headless.HeadlessApplicationConfiguration;
import com.badlogic.gdx.graphics.GL20;
import com.badlogic.gdx.math.MathUtils;

import java.lang.reflect.Proxy;

/**
 * Pulo com a câmera girando: no ar, sem analógico, o personagem segue o caminho que tinha ao pular
 * (girar a câmera não muda a direção). Só o analógico curva o caminho no ar.
 */
public class PuloTests extends ApplicationAdapter {
    static int pass = 0, fail = 0;

    static void check(String name, boolean ok, String info) {
        System.out.println((ok ? "  OK   " : "  FALHA") + "  " + name + (info.isEmpty() ? "" : "  [" + info + "]"));
        if (ok) pass++; else fail++;
    }

    static final float DT = 1f / 30f;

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

    /** Dá 'n' quadros com o analógico (inX, inY) e a câmera em camYaw. Pulo só no primeiro quadro, se 'pular'. */
    static void quadros(Player p, World w, int n, float inX, float inY, float camYaw, boolean pular) {
        for (int i = 0; i < n; i++) p.update(DT, inX, inY, camYaw, pular && i == 0, false, w);
    }

    void run() {
        World w = new World();
        w.create();

        System.out.println("== 1. Pulo andando, câmera gira 90° no ar sem analógico: o caminho não muda ==");
        Player p = new Player();
        p.spawn(0f, 0f, 0f);
        quadros(p, w, 30, 0f, 0f, 0f, false);             // assenta no chão
        quadros(p, w, 24, 0f, 1f, 0f, false);             // anda para frente (+z) por 0,8 s
        quadros(p, w, 1, 0f, 1f, 0f, true);               // pula enquanto anda
        check("saiu do chão", !p.grounded, "");
        float x0 = p.pos.x, z0 = p.pos.z;
        float dirX = 0f, dirZ = 0f;
        for (int i = 0; i < 6; i++) {                     // 0,2 s no ar, a câmera girando de 0 a 90°
            float cam = MathUtils.lerp(0f, MathUtils.PI / 2f, (i + 1) / 6f);
            float ox = p.pos.x, oz = p.pos.z;
            p.update(DT, 0f, 0f, cam, false, false, w);
            dirX = p.pos.x - ox;
            dirZ = p.pos.z - oz;
        }
        float n = (float) Math.sqrt(dirX * dirX + dirZ * dirZ);
        float alinhamento = n > 1e-5f ? dirZ / n : 0f;   // 1 = ainda indo para +z (o caminho do pulo)
        check("no ar, girar a câmera não muda o caminho (ainda vai para frente)", alinhamento > 0.98f,
                String.format("alinhamento %.3f, avançou %.2f m", alinhamento, Math.hypot(p.pos.x - x0, p.pos.z - z0)));
        check("e o personagem continua andando no ar", Math.hypot(p.pos.x - x0, p.pos.z - z0) > 0.5f, "");
        quadros(p, w, 60, 0f, 0f, MathUtils.PI / 2f, false);
        check("pousa depois do pulo", p.grounded, "");

        System.out.println("== 2. No ar, o analógico curva o caminho ==");
        Player q = new Player();
        q.spawn(0f, 0f, 0f);
        quadros(q, w, 30, 0f, 0f, 0f, false);
        quadros(q, w, 24, 0f, 1f, 0f, false);
        quadros(q, w, 1, 0f, 1f, 0f, true);
        quadros(q, w, 3, 0f, 0f, 0f, false);               // um pouco de ar sem analógico
        // analógico para a direita da câmera (câmera em 0 = direita é -x): o caminho vira para -x
        float ax = q.pos.x, az = q.pos.z;
        quadros(q, w, 6, 1f, 0f, 0f, false);
        float ddx = q.pos.x - ax, ddz = q.pos.z - az;
        float m = (float) Math.sqrt(ddx * ddx + ddz * ddz);
        float lado = m > 1e-5f ? -ddx / m : 0f;            // 1 = indo para a direita da câmera
        check("com analógico no ar, o personagem curva para a direita da câmera", lado > 0.9f, String.format("%.3f", lado));

        System.out.println("== 3. Pulo parado: não sai do lugar no ar ==");
        Player r = new Player();
        r.spawn(0f, 0f, 0f);
        quadros(r, w, 30, 0f, 0f, 0f, false);
        float rx = r.pos.x, rz = r.pos.z;
        quadros(r, w, 1, 0f, 0f, 0f, true);
        quadros(r, w, 12, 0f, 0f, MathUtils.PI, false);   // câmera gira enquanto sobe e desce
        check("pulo parado não anda", Math.hypot(r.pos.x - rx, r.pos.z - rz) < 0.01f,
                String.format("%.3f m", Math.hypot(r.pos.x - rx, r.pos.z - rz)));
    }

    public static void main(String[] args) {
        new HeadlessApplication(new PuloTests(), new HeadlessApplicationConfiguration());
    }
}
