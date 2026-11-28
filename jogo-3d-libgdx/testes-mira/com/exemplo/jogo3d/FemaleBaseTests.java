package com.exemplo.jogo3d;

import com.badlogic.gdx.ApplicationAdapter;
import com.badlogic.gdx.Gdx;
import com.badlogic.gdx.backends.headless.HeadlessApplication;
import com.badlogic.gdx.backends.headless.HeadlessApplicationConfiguration;
import com.badlogic.gdx.graphics.GL20;
import com.badlogic.gdx.graphics.VertexAttribute;
import com.badlogic.gdx.graphics.g3d.Model;
import com.badlogic.gdx.graphics.g3d.model.Animation;
import com.badlogic.gdx.graphics.g3d.model.data.ModelData;
import com.badlogic.gdx.graphics.g3d.model.data.ModelMesh;
import com.badlogic.gdx.graphics.g3d.model.data.ModelMeshPart;

import java.lang.reflect.Proxy;

/**
 * Base feminina no jogo: o modelo carrega, tem os ossos que os tiros e as animações usam, tem as animações
 * do Jake, e a malha tem a altura de uma pessoa (1,73 m) sem partes perdidas.
 */
public class FemaleBaseTests extends ApplicationAdapter {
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
        System.out.println("== Carrega como o jogo carrega ==");
        Model m = ModelIO.load("models/female/female.g3dj");
        check("o modelo carrega", m != null && m.meshes.size > 0, m == null ? "nulo" : m.meshes.size + " malhas");

        System.out.println("== Ossos que o jogo usa (tiros, área de acerto, animações) ==");
        String[] ossos = {"Hips", "Spine", "Spine1", "Spine2", "Neck", "Neck1", "Head", "LeftShoulder", "LeftArm",
                "LeftForeArm", "LeftHand", "RightUpperArm", "RightForeArm", "RightHand", "LeftUpperLeg", "LeftLowerLeg",
                "LeftFoot", "RightUpperLeg", "RightLowerLeg", "RightFoot", "LeftHandIndex1", "RightHandThumb1"};
        int faltando = 0;
        StringBuilder falta = new StringBuilder();
        for (String o : ossos) if (m.getNode(o) == null) { faltando++; falta.append(o).append(' '); }
        check("todos os ossos do Jake existem no modelo", faltando == 0, "faltando: " + falta);

        System.out.println("== Animações do Jake ==");
        String[] anims = {"Idle", "Walk", "Run", "Jump", "Mirar", "Agachar", "Falling", "Dying"};
        int sem = 0;
        for (String a : anims) {
            Animation an = m.getAnimation(a);
            if (an == null) sem++;
        }
        check("as animações de movimento e combate existem", sem == 0, "faltando " + sem);

        System.out.println("== Malha (altura e partes) ==");
        ModelData d = ModelIO.read(Gdx.files.internal("models/female/female.mdl"));
        float minY = Float.MAX_VALUE, maxY = -Float.MAX_VALUE;
        int vertices = 0, nonFinite = 0, triangulos = 0;
        for (ModelMesh mesh : d.meshes) {
            for (ModelMeshPart part : mesh.parts) triangulos += part.indices.length / 3;
            int stride = 0, posOff = -1, off = 0;
            for (VertexAttribute a : mesh.attributes) {
                if (a.usage == com.badlogic.gdx.graphics.VertexAttributes.Usage.Position) posOff = off;
                off += a.getSizeInBytes() / 4;
            }
            stride = off;
            float[] vs = mesh.vertices;
            for (int i = 0; i + stride <= vs.length; i += stride) {
                vertices++;
                float x = vs[i + posOff], y = vs[i + posOff + 1], z = vs[i + posOff + 2];
                if (!Float.isFinite(x) || !Float.isFinite(y) || !Float.isFinite(z)) nonFinite++;
                minY = Math.min(minY, y);
                maxY = Math.max(maxY, y);
            }
        }
        float altura = maxY - minY;
        check("a malha tem vértices válidos", vertices > 10000 && nonFinite == 0, vertices + " vértices, " + nonFinite + " inválidos");
        check("triângulos dentro do orçamento para celular (até 40 mil)", triangulos <= 40000, triangulos + " triângulos");
        check("altura da malha 1,73 m (tolerância de 2 cm)", altura > 1.71f && altura < 1.75f, String.format("%.3f m", altura));
    }

    public static void main(String[] args) {
        new HeadlessApplication(new FemaleBaseTests(), new HeadlessApplicationConfiguration());
    }
}
