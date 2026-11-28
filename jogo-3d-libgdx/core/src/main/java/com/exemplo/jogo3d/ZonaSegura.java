package com.exemplo.jogo3d;

import com.badlogic.gdx.graphics.GL20;
import com.badlogic.gdx.graphics.Mesh;
import com.badlogic.gdx.graphics.VertexAttribute;
import com.badlogic.gdx.graphics.VertexAttributes;
import com.badlogic.gdx.graphics.g3d.Material;
import com.badlogic.gdx.graphics.g3d.Model;
import com.badlogic.gdx.graphics.g3d.ModelInstance;
import com.badlogic.gdx.graphics.g3d.attributes.BlendingAttribute;
import com.badlogic.gdx.graphics.g3d.attributes.DepthTestAttribute;
import com.badlogic.gdx.graphics.g3d.model.Node;
import com.badlogic.gdx.graphics.g3d.model.NodePart;
import com.badlogic.gdx.graphics.g3d.model.MeshPart;
import com.badlogic.gdx.graphics.glutils.ShaderProgram;

import java.util.Random;

/**
 * Zona segura do battle royale, como a do Free Fire: um círculo que começa cobrindo o mapa inteiro e vai
 * encolhendo em fases. Cada fase espera um tempo parado e depois fecha até um raio final (fração da metade
 * do mapa). O novo centro é sorteado dentro do círculo atual, então cada círculo fica dentro do anterior.
 * Fora do círculo o jogador perde vida, e o dano por segundo sobe a cada fase.
 *
 * A parede azul translúcida é desenhada em volta do círculo, colada ao chão.
 */
final class ZonaSegura {
    /** Uma fase: espera parada (s), tempo fechando (s), raio final (fração da metade do mapa), dano por s fora. */
    static final class Fase {
        final float espera, encolhe, raioFrac, dano;

        Fase(float espera, float encolhe, float raioFrac, float dano) {
            this.espera = espera;
            this.encolhe = encolhe;
            this.raioFrac = raioFrac;
            this.dano = dano;
        }
    }

    /** Fases do encolhimento: a última deixa um círculo pequeno no fim da partida. */
    static final Fase[] FASES = {
            new Fase(90f, 60f, 0.62f, 1f),
            new Fase(60f, 45f, 0.36f, 2f),
            new Fase(45f, 35f, 0.20f, 4f),
            new Fase(35f, 25f, 0.09f, 8f),
            new Fase(30f, 20f, 0.03f, 12f)
    };

    /** Altura da parede (m) e segmentos do anel. */
    static final float ALTURA_PAREDE = 60f;
    private static final int SEG = 160;

    /** Altura do terreno em (x, z), para a parede ficar colada ao chão. */
    interface Altura {
        float em(float x, float z);
    }

    private final float meia;
    private final Random rnd;
    private final Altura altura;

    // Círculo atual
    float cx, cz, raio;
    private float cxI, czI, raioI, cxF, czF, raioF;
    private int concluidas = 0;     // quantas fases já fecharam
    private float t;                // tempo na espera ou no fechamento atual
    private boolean fechando = false;

    // Parede (malha transparente refeita a cada quadro)
    private final float[] verts = new float[2 * SEG * 7];
    private final Mesh malha;
    private final Model modelo;
    private final ModelInstance inst;

    /**
     * @param meia metade do lado do mapa (m)
     * @param rnd  sorteio dos centros (injetado para os testes)
     * @param altura altura do terreno, para colar a parede no chão
     */
    ZonaSegura(float meia, Random rnd, Altura altura) {
        this.meia = meia;
        this.rnd = rnd;
        this.altura = altura;
        raio = meia * (float) Math.sqrt(2.0);   // cobre o mapa inteiro, até os cantos

        short[] idx = new short[6 * SEG];
        for (int s = 0; s < SEG; s++) {
            int a = 2 * s, b = 2 * s + 1, c = 2 * ((s + 1) % SEG), d = c + 1;
            idx[s * 6] = (short) a; idx[s * 6 + 1] = (short) c; idx[s * 6 + 2] = (short) b;
            idx[s * 6 + 3] = (short) b; idx[s * 6 + 4] = (short) c; idx[s * 6 + 5] = (short) d;
        }
        malha = new Mesh(false, 2 * SEG, 6 * SEG,
                new VertexAttribute(VertexAttributes.Usage.Position, 3, ShaderProgram.POSITION_ATTRIBUTE),
                new VertexAttribute(VertexAttributes.Usage.ColorUnpacked, 4, ShaderProgram.COLOR_ATTRIBUTE));
        malha.setIndices(idx);
        modelo = new Model();
        modelo.meshes.add(malha);
        MeshPart parte = new MeshPart("zona", malha, 0, 6 * SEG, GL20.GL_TRIANGLES);
        modelo.meshParts.add(parte);
        Material mat = new Material(new BlendingAttribute(GL20.GL_SRC_ALPHA, GL20.GL_ONE_MINUS_SRC_ALPHA),
                new DepthTestAttribute(GL20.GL_LEQUAL, false));
        modelo.materials.add(mat);
        Node node = new Node();
        node.id = "zona";
        NodePart np = new NodePart();
        np.meshPart = parte;
        np.material = mat;
        node.parts.add(np);
        modelo.nodes.add(node);
        inst = new ModelInstance(modelo);
        atualizarVisual();
    }

    /** Ponto dentro do círculo atual? */
    boolean dentro(float x, float z) {
        float dx = x - cx, dz = z - cz;
        return dx * dx + dz * dz <= raio * raio;
    }

    /** Dano por segundo para quem está fora: zero até a primeira fase fechar, depois o da fase mais recente. */
    float danoPorSegundo() {
        return concluidas == 0 ? 0f : FASES[Math.min(concluidas, FASES.length) - 1].dano;
    }

    /** Número de fases já fechadas (0 a FASES.length). */
    int fasesConcluidas() { return concluidas; }

    /** Verdadeiro enquanto o círculo está encolhendo. */
    boolean fechando() { return fechando; }

    /** Verdadeiro quando a última fase terminou: o círculo não muda mais. */
    boolean fechou() { return concluidas >= FASES.length; }

    /** Avança o tempo: espera a fase, depois encolhe até o raio dela. */
    void update(float dt) {
        if (fechou()) return;
        t += dt;
        Fase f = FASES[concluidas];
        if (!fechando) {
            if (t < f.espera) return;
            // começa a fechar: o novo centro sorteado fica dentro do círculo atual
            fechando = true;
            t -= f.espera;
            cxI = cx; czI = cz; raioI = raio;
            raioF = f.raioFrac * meia;
            double ang = rnd.nextDouble() * Math.PI * 2.0;
            double d = Math.sqrt(rnd.nextDouble()) * 0.9 * Math.max(0f, raioI - raioF);
            cxF = cxI + (float) (d * Math.cos(ang));
            czF = czI + (float) (d * Math.sin(ang));
        }
        float k = Math.min(1f, t / f.encolhe);
        float e = k * k * (3f - 2f * k);
        raio = raioI + (raioF - raioI) * e;
        cx = cxI + (cxF - cxI) * e;
        cz = czI + (czF - czI) * e;
        if (k >= 1f) {
            fechando = false;
            concluidas++;
            t = 0f;
        }
    }

    /** Modelo da parede, para o desenho. */
    ModelInstance instance() { return inst; }

    /** Refaz a parede em volta do círculo atual, colada ao terreno. */
    void atualizarVisual() {
        int k = 0;
        for (int s = 0; s < SEG; s++) {
            double a = Math.PI * 2.0 * s / SEG;
            float x = cx + raio * (float) Math.cos(a), z = cz + raio * (float) Math.sin(a);
            float y = altura.em(x, z);
            // base: azul forte; topo: some
            k = put(k, x, y, z, 0.25f, 0.55f, 1f, 0.45f);
            k = put(k, x, y + ALTURA_PAREDE, z, 0.25f, 0.55f, 1f, 0f);
        }
        malha.setVertices(verts);
    }

    private int put(int v, float x, float y, float z, float r, float g, float b, float a) {
        verts[v++] = x; verts[v++] = y; verts[v++] = z;
        verts[v++] = r; verts[v++] = g; verts[v++] = b; verts[v++] = a;
        return v;
    }

    void dispose() {
        modelo.dispose();
    }
}
