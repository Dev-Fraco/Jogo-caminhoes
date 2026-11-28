package com.exemplo.jogo3d;

import com.badlogic.gdx.ApplicationAdapter;
import com.badlogic.gdx.Gdx;
import com.badlogic.gdx.backends.headless.HeadlessApplication;
import com.badlogic.gdx.backends.headless.HeadlessApplicationConfiguration;
import com.badlogic.gdx.graphics.GL20;
import com.badlogic.gdx.graphics.g3d.Model;
import com.badlogic.gdx.graphics.g3d.ModelInstance;
import com.badlogic.gdx.graphics.g3d.model.Node;
import com.badlogic.gdx.math.Matrix4;
import com.badlogic.gdx.math.Quaternion;
import com.badlogic.gdx.math.Vector3;

import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.List;

/**
 * BANDEIRÃO SEM LIMITES, sem rede: tecido (fixo no mastro, ponta solta), pose no esqueleto do jogo, linha do tempo
 * do emote (cravar uma vez, ao fim, cancelar) e o registro dos bandeirões no mapa.
 */
public class BandeiraoTests extends ApplicationAdapter {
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

    /** Vértice (lado 0 = frente), linha r e coluna c, em espaço local do tecido. */
    static Vector3 vertice(BandeiraoModelo b, int r, int c) {
        return b.pontoLocal(0, r, c, new Vector3());
    }

    void run() {
        System.out.println("== Tecido: preso ao mastro, ponta solta ==");
        BandeiraoModelo b = new BandeiraoModelo();
        int vertices = b.tecido.model.meshes.get(0).getNumVertices();
        check("malha de duas faces com a grade completa", vertices == 2 * BandeiraoModelo.COLUNAS * BandeiraoModelo.LINHAS,
                vertices + " vértices");
        b.atualizar(0f, 0.7f, 1f);
        Vector3 presoA = vertice(b, 3, 0).cpy();
        b.atualizar(1.3f, 0.7f, 1f);
        Vector3 presoB = vertice(b, 3, 0).cpy();
        check("a borda presa ao mastro não se mexe com o vento",
                presoA.dst(presoB) < 1e-4f, String.format("%.5f m", presoA.dst(presoB)));
        b.atualizar(0f, 0.7f, 1f);
        Vector3 pontaA = vertice(b, 3, BandeiraoModelo.COLUNAS - 1).cpy();
        b.atualizar(1.3f, 0.7f, 1f);
        Vector3 pontaB = vertice(b, 3, BandeiraoModelo.COLUNAS - 1).cpy();
        check("a ponta livre se mexe (ondula)", pontaA.dst(pontaB) > 0.02f, String.format("%.3f m", pontaA.dst(pontaB)));
        b.atualizar(0f, 0.7f, 0.02f);
        float xMax = 0f;
        for (int r = 0; r < BandeiraoModelo.LINHAS; r++) xMax = Math.max(xMax, vertice(b, r, BandeiraoModelo.COLUNAS - 1).x);
        check("enrolado (desdobrado 0) fica junto ao mastro", xMax < 0.05f, String.format("%.3f m", xMax));
        b.atualizar(0f, 0.7f, 1f);
        xMax = 0f;
        for (int r = 0; r < BandeiraoModelo.LINHAS; r++) xMax = Math.max(xMax, vertice(b, r, BandeiraoModelo.COLUNAS - 1).x);
        check("aberto (desdobrado 1) estende a largura da bandeira",
                Math.abs(xMax - BandeiraoModelo.LARGURA) < 0.01f, String.format("%.3f m", xMax));
        b.descartar();
        b.atualizar(1f, 0.7f, 1f);   // depois de descartada, atualizar não faz nada e não quebra
        check("descartar libera o tecido e atualizar depois é seguro", b.descartado(), "");

        System.out.println("== Pose no esqueleto do jogo ==");
        Model modelo = ModelIO.load("models/female/female.g3dj");
        ModelInstance corpo = new ModelInstance(modelo);
        float repouso = angulo(corpo, "RightUpperArm");
        BandeiraoPose.aplicar(corpo, 0f);
        check("instante 0 deixa o braço no repouso", Math.abs(angulo(corpo, "RightUpperArm") - repouso) < 0.5f,
                String.format("%.2f° x %.2f°", angulo(corpo, "RightUpperArm"), repouso));
        BandeiraoPose.aplicar(corpo, 2.2f);
        check("retirada: o braço direito muda bem de posição",
                Math.abs(angulo(corpo, "RightUpperArm") - repouso) > 40f,
                String.format("%.1f° de diferença", Math.abs(angulo(corpo, "RightUpperArm") - repouso)));
        check("todos os ossos do emote existem no modelo", ossosFaltando(corpo).isEmpty(), ossosFaltando(corpo).toString());

        System.out.println("== Pose com animação tocando (o caso do jogo) ==");
        ModelInstance animado = new ModelInstance(modelo);
        com.badlogic.gdx.graphics.g3d.utils.AnimationController ac = new com.badlogic.gdx.graphics.g3d.utils.AnimationController(animado);
        ac.animate("Idle", -1, 1f, null, 0f);
        ac.update(0.3f);
        animado.calculateTransforms();
        Quaternion semPose = new Quaternion();
        animado.getNode("RightUpperArm").localTransform.getRotation(semPose);
        BandeiraoPose.aplicar(animado, 2.2f);
        Quaternion comPose = new Quaternion();
        animado.getNode("RightUpperArm").localTransform.getRotation(comPose);
        float difAnimado = (float) Math.toDegrees(2 * Math.acos(Math.min(1f, Math.abs(semPose.dot(comPose)))));
        check("com o clipe Idle tocando, a pose do emote ainda aparece no braço", difAnimado > 40f,
                String.format("%.1f° de diferença", difAnimado));

        System.out.println("== Linha do tempo do emote ==");
        BandeiraoEmote e = new BandeiraoEmote();
        check("parado no início", !e.ativo() && e.bandeiraVisivel() == null, "");
        e.iniciar();
        check("iniciar liga o emote e mostra a bandeira", e.ativo() && e.bandeiraVisivel() != null, "");
        e.iniciar();
        check("pedido repetido não reinicia o emote", e.tempo() == 0f, String.valueOf(e.tempo()));
        int cravadas = 0;
        float instanteCravada = -1f;
        float dt = 1f / 60f;
        for (int i = 0; i < 60 * 8 && e.ativo(); i++) {
            float antes = e.tempo();
            if (e.atualizar(dt, corpo, new Matrix4(), 0.7f)) {
                cravadas++;
                instanteCravada = antes + dt;
            }
        }
        check("crava exatamente uma vez", cravadas == 1, "vezes: " + cravadas);
        check("crava no instante do fincar", Math.abs(instanteCravada - BandeiraoPose.INSTANTE_FINCAR) < 0.05f,
                String.format("%.2f s", instanteCravada));
        check("o emote termina ao fim da sequência", !e.ativo(), "");
        check("a bandeira some da mão ao terminar", e.bandeiraVisivel() == null, "");

        e.iniciar();
        for (int i = 0; i < 60 * 3; i++) e.atualizar(dt, corpo, new Matrix4(), 0.7f);
        e.cancelar();
        check("cancelar (morte, por exemplo) para o emote na hora", !e.ativo() && e.bandeiraVisivel() == null, "");
        e.dispose();

        testesDeTerreno();

        System.out.println("== Registro dos bandeirões no mapa ==");
        BandeiraoRegistro reg = new BandeiraoRegistro();
        List<SalaRede.Bandeira> lista = new ArrayList<>();
        lista.add(new SalaRede.Bandeira(1L, "Ana", 1f, 2f, 0.5f, 30000L));
        lista.add(new SalaRede.Bandeira(2L, "Bia", -3f, 4f, 0f, 20000L));
        reg.sincronizar(lista, null);
        check("dois jogadores, dois bandeirões", reg.quantos() == 2, String.valueOf(reg.quantos()));
        reg.atualizar(0.5f);
        lista.remove(0);
        reg.sincronizar(lista, null);
        check("o bandeirão que saiu da lista é removido", reg.quantos() == 1, String.valueOf(reg.quantos()));
        reg.sincronizar(new ArrayList<>(), null);
        check("lista vazia limpa o mapa", reg.quantos() == 0, "");
        reg.sincronizar(lista, null);
        reg.limpar();
        check("limpar remove tudo", reg.quantos() == 0, "");
    }

    static void testesDeTerreno() {
        System.out.println("== Colocação no terreno (mapa real) ==");
        World w = new World();
        int bons = 0, recusados = 0;
        // área grande: o centro do mapa novo é um patamar plano, e as encostas é que recusam pontos
        for (float x = -300f; x <= 300f; x += 6f) {
            for (float z = -300f; z <= 300f; z += 6f) {
                if (BandeiraoColocacao.valido(w, x, z)) bons++;
                else recusados++;
            }
        }
        check("há chão válido para cravar no mapa", bons > 0, bons + " pontos válidos");
        check("há pontos recusados (inclinação ou casa)", recusados > 0, recusados + " recusados");
        // um ponto válido: o mastro fica com a base no chão (mesma altura usada no mapa)
        float xb = Float.NaN, zb = Float.NaN;
        outer:
        for (float x = -300f; x <= 300f; x += 6f) {
            for (float z = -300f; z <= 300f; z += 6f) {
                if (BandeiraoColocacao.valido(w, x, z)) { xb = x; zb = z; break outer; }
            }
        }
        if (!Float.isNaN(xb)) {
            float alturaCentro = w.groundAt(xb, zb);
            float maiorDesnivel = 0f;
            for (float[] d : new float[][]{{1, 0}, {-1, 0}, {0, 1}, {0, -1}}) {
                maiorDesnivel = Math.max(maiorDesnivel,
                        Math.abs(w.groundAt(xb + d[0] * BandeiraoColocacao.RAIO_BASE, zb + d[1] * BandeiraoColocacao.RAIO_BASE) - alturaCentro));
            }
            check("ponto aceito tem desnível da base dentro do limite", maiorDesnivel <= BandeiraoColocacao.DESNIVEL_MAX + 1e-4f,
                    String.format("%.3f m", maiorDesnivel));
        }
    }

    static float angulo(ModelInstance corpo, String osso) {
        Node n = corpo.getNode(osso);
        if (n == null) return 0f;
        Quaternion q = new Quaternion();
        n.localTransform.getRotation(q);   // a pose vale na transformação local (ossos animados ignoram node.rotation)
        return (float) Math.toDegrees(2 * Math.acos(Math.min(1f, Math.abs(q.w))));
    }

    static List<String> ossosFaltando(ModelInstance corpo) {
        List<String> falta = new ArrayList<>();
        for (String n : BandeiraoPose.OSSOS) if (corpo.getNode(n) == null) falta.add(n);
        return falta;
    }

    public static void main(String[] args) {
        new HeadlessApplication(new BandeiraoTests(), new HeadlessApplicationConfiguration());
    }
}
