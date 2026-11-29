package com.exemplo.jogo3d;

import com.badlogic.gdx.ApplicationAdapter;
import com.badlogic.gdx.Gdx;
import com.badlogic.gdx.backends.headless.HeadlessApplication;
import com.badlogic.gdx.backends.headless.HeadlessApplicationConfiguration;
import com.badlogic.gdx.graphics.GL20;
import com.badlogic.gdx.graphics.g3d.ModelInstance;
import com.badlogic.gdx.graphics.g3d.attributes.BlendingAttribute;
import com.badlogic.gdx.graphics.g3d.attributes.ColorAttribute;
import com.badlogic.gdx.graphics.g3d.Material;
import com.badlogic.gdx.graphics.g3d.model.Node;

import java.lang.reflect.Proxy;

/**
 * A sombra da parede (verde ou vermelha, meio transparente) não pode mudar a parede já colocada:
 * o modelo da sombra tem de ter materiais próprios, não os do modelo da parede.
 */
public class SombraIsoladaTests extends ApplicationAdapter {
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
        World w = new World();
        w.create();
        System.out.println("== Sombra não altera a parede colocada ==");
        // uma parede colocada: instância do mesmo modelo (como StoneWall)
        com.badlogic.gdx.graphics.g3d.Model modelo = ModelIO.load("models/parede_taipa.g3dj");
        ModelInstance parede = new ModelInstance(modelo);
        Material antes = new Material(parede.materials.get(0));
        ModelInstance sombra = World.sombraDe(modelo);
        w.tintWallGhost(sombra, false);   // vermelha
        Material depois = parede.materials.get(0);
        check("a parede colocada não ganha transparência da sombra", !depois.has(BlendingAttribute.Type), "");
        ColorAttribute cor = (ColorAttribute) depois.get(ColorAttribute.Diffuse);
        ColorAttribute corAntes = (ColorAttribute) antes.get(ColorAttribute.Diffuse);
        check("a parede colocada mantém a cor original",
                cor == null ? corAntes == null : corAntes != null && cor.color.equals(corAntes.color),
                cor == null ? "sem cor" : cor.color.toString());
        check("a sombra tem transparência e tinta própria",
                sombra.materials.get(0).has(BlendingAttribute.Type), "");
    }

    public static void main(String[] args) {
        new HeadlessApplication(new SombraIsoladaTests(), new HeadlessApplicationConfiguration());
    }
}
