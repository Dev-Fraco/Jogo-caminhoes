package com.exemplo.jogo3d;

import com.badlogic.gdx.ApplicationAdapter;
import com.badlogic.gdx.Gdx;
import com.badlogic.gdx.backends.headless.HeadlessApplication;
import com.badlogic.gdx.backends.headless.HeadlessApplicationConfiguration;
import com.badlogic.gdx.graphics.GL20;

import java.lang.reflect.Proxy;

/** Cada personagem carrega, tem as animações do Jake e troca de modelo sem sobrar instância. */
public class PersonagensTests extends ApplicationAdapter {
    private static int ok = 0, falhas = 0;

    static void check(String nome, boolean cond, String info) {
        if (cond) { ok++; System.out.println("  OK     " + nome + (info.isEmpty() ? "" : "  [" + info + "]")); }
        else { falhas++; System.out.println("  FALHA  " + nome + "  [" + info + "]"); }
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
            falhas++;
        }
        System.out.println("\nRESULTADO: " + ok + " ok, " + falhas + " falhas");
        System.exit(falhas == 0 ? 0 : 1);
    }

    private void run() {
        System.out.println("== Personagens ==");
        Character c = new Character();
        c.create();
        String[] anims = {"Idle", "Walk", "Run", "Jump", "LieDown", "Mirar", "GetUp", "Dying", "IdleKneel", "StandToSit"};
        for (int i = 0; i < Personagens.NOMES.length; i++) {
            Personagens.escolher(i);
            c.trocarModelo();
            boolean nos = c.instance().getNode("Hips") != null && c.instance().getNode("RightUpperArm") != null;
            // o corpo tem os clipes de movimento (Idle, Walk, Run, Crouch) retargetados da biblioteca CC0
            boolean clipes = c.model().getAnimation("Idle") != null && c.model().getAnimation("Walk") != null
                    && c.model().getAnimation("Run") != null && c.model().getAnimation("Crouch") != null;
            check(Personagens.NOMES[i] + " tem os ossos e os clipes Idle, Walk, Run e Crouch", nos && clipes,
                    "animações: " + c.model().animations.size);
            check(Personagens.NOMES[i] + ": na cena com corpo e roupa (2 camadas)", c.instances.size == 2, "" + c.instances.size);
            // a roupa acompanha o corpo: depois de mirar, as juntas da roupa são as mesmas do corpo
            com.exemplo.jogo3d.Player pl = new com.exemplo.jogo3d.Player();
            pl.spawn(0f, 0f, 0f);
            c.setArmPose(1f, 0f, 0f, 0f, 0f);
            for (int f = 0; f < 30; f++) c.update(pl, 1f / 30f);
            boolean igual = true; int comparados = 0;
            com.badlogic.gdx.graphics.g3d.ModelInstance corpo = c.instance(), roupa = c.instances.get(1);
            java.util.ArrayDeque<com.badlogic.gdx.graphics.g3d.model.Node> pilha = new java.util.ArrayDeque<>();
            for (com.badlogic.gdx.graphics.g3d.model.Node r : roupa.nodes) pilha.push(r);
            while (!pilha.isEmpty()) {
                com.badlogic.gdx.graphics.g3d.model.Node n = pilha.pop();
                for (com.badlogic.gdx.graphics.g3d.model.Node f : n.getChildren()) pilha.push(f);
                com.badlogic.gdx.graphics.g3d.model.Node o = corpo.getNode(n.id);
                if (o == null) continue;
                comparados++;
                if (n.translation.dst(o.translation) > 1e-5f || Math.abs(n.rotation.dot(o.rotation)) < 0.99999f) igual = false;
            }
            check(Personagens.NOMES[i] + ": a roupa segue as juntas do corpo ao mirar", igual && comparados > 15, comparados + " juntas comparadas");
        }
        Personagens.escolher(Personagens.PADRAO);
        check("a personagem padrão é a funcionária", Personagens.atual() == Personagens.PADRAO, Personagens.NOMES[Personagens.atual()]);
        System.out.println("\n" + (falhas == 0 ? "Todos os testes de personagens passaram." : "Há falhas."));
    }

    public static void main(String[] args) {
        new HeadlessApplication(new PersonagensTests(), new HeadlessApplicationConfiguration());
    }
}
