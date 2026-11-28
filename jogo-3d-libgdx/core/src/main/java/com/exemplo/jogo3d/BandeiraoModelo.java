package com.exemplo.jogo3d;

import com.badlogic.gdx.Gdx;
import com.badlogic.gdx.graphics.GL20;
import com.badlogic.gdx.graphics.Mesh;
import com.badlogic.gdx.graphics.Texture;
import com.badlogic.gdx.graphics.VertexAttributes;
import com.badlogic.gdx.graphics.g3d.Material;
import com.badlogic.gdx.graphics.g3d.Model;
import com.badlogic.gdx.graphics.g3d.ModelInstance;
import com.badlogic.gdx.graphics.g3d.attributes.ColorAttribute;
import com.badlogic.gdx.graphics.g3d.attributes.FloatAttribute;
import com.badlogic.gdx.graphics.g3d.attributes.TextureAttribute;
import com.badlogic.gdx.graphics.g3d.utils.MeshPartBuilder;
import com.badlogic.gdx.graphics.g3d.utils.ModelBuilder;
import com.badlogic.gdx.graphics.g3d.utils.MeshPartBuilder.VertexInfo;
import com.badlogic.gdx.graphics.g3d.utils.shapebuilders.BoxShapeBuilder;
import com.badlogic.gdx.graphics.g3d.utils.shapebuilders.ConeShapeBuilder;
import com.badlogic.gdx.graphics.g3d.utils.shapebuilders.CylinderShapeBuilder;
import com.badlogic.gdx.math.Matrix4;
import com.badlogic.gdx.math.MathUtils;
import com.badlogic.gdx.math.Vector3;

/**
 * Bandeirão SEM LIMITES em 3D. Duas partes:
 *
 * - Mastro (estático, compartilhado por todos os bandeirões): haste preta metálica, anéis vermelhos, base,
 *   coroa prateada e o emblema SL no topo. Montado em código a partir de formas simples, nas cores da referência.
 * - Tecido (um por bandeirão): malha retangular de duas faces, com a arte do logotipo (assets/bandeirao/tecido.png,
 *   recortada da referência). Os vértices são recalculados a cada quadro no mesmo array, sem alocar nada por
 *   quadro: a parte presa ao mastro fica fixa e a ponta ondula mais.
 *
 * Origem: base do mastro, eixo Y para cima, tecido estendendo-se no eixo +X a partir do mastro.
 */
final class BandeiraoModelo {
    /** Altura do mastro (m), da base até a ponta da coroa. */
    static final float COMPRIMENTO = 2.3f;
    /** Tecido: 1,44 m x 1,0 m (proporção da arte da referência). */
    static final float LARGURA = 1.44f, ALTURA = 1.0f;
    /** Ponto em que o tecido começa, logo abaixo da coroa. */
    static final float TOPO_TECIDO = 2.12f;
    static final int COLUNAS = 16, LINHAS = 10;
    private static final int PASSO = 8;   // floats por vértice: posição (3), normal (3), uv (2)

    private static Model mastroModel;
    private static Texture arteTecido;
    private static Material matPreto, matVermelho, matPrata, matTecido, matEmblema;

    /** Mastro (compartilhado: as instâncias usam a mesma malha). */
    final ModelInstance mastro;
    /** Tecido (próprio deste bandeirão). */
    final ModelInstance tecido;
    private final Model tecidoModel;
    private final Mesh malha;
    private final float[] baseV = new float[2 * COLUNAS * LINHAS * PASSO];
    private final float[] workV = new float[2 * COLUNAS * LINHAS * PASSO];
    private final float[] zs = new float[COLUNAS * LINHAS];
    private final float[] xs = new float[COLUNAS * LINHAS];
    private final float[] ys = new float[COLUNAS * LINHAS];
    private boolean descartado;

    BandeiraoModelo() {
        criarCompartilhados();
        mastro = new ModelInstance(mastroModel);
        tecidoModel = criarTecido();
        tecido = new ModelInstance(tecidoModel);
        malha = tecidoModel.meshes.get(0);
        montarBase();
        atualizar(0f, 0f, 1f);
    }

    /** Recursos que não mudam entre bandeirões (carregados uma vez). */
    private static synchronized void criarCompartilhados() {
        if (mastroModel != null) return;
        matPreto = new Material(ColorAttribute.createDiffuse(0.07f, 0.07f, 0.08f, 1f),
                ColorAttribute.createSpecular(0.6f, 0.6f, 0.65f, 1f), FloatAttribute.createShininess(24f));
        matVermelho = new Material(ColorAttribute.createDiffuse(0.78f, 0.05f, 0.05f, 1f),
                ColorAttribute.createSpecular(0.4f, 0.2f, 0.2f, 1f), FloatAttribute.createShininess(16f));
        matPrata = new Material(ColorAttribute.createDiffuse(0.72f, 0.74f, 0.78f, 1f),
                ColorAttribute.createSpecular(1f, 1f, 1f, 1f), FloatAttribute.createShininess(48f));
        arteTecido = new Texture(Gdx.files.internal("bandeirao/tecido.png"));
        arteTecido.setFilter(Texture.TextureFilter.Linear, Texture.TextureFilter.Linear);
        Texture emblema = new Texture(Gdx.files.internal("bandeirao/emblema_sl.png"));
        emblema.setFilter(Texture.TextureFilter.Linear, Texture.TextureFilter.Linear);
        matEmblema = new Material(TextureAttribute.createDiffuse(emblema),
                ColorAttribute.createSpecular(0.5f, 0.5f, 0.5f, 1f), FloatAttribute.createShininess(32f));
        matTecido = new Material(TextureAttribute.createDiffuse(arteTecido),
                ColorAttribute.createSpecular(0.15f, 0.15f, 0.15f, 1f), FloatAttribute.createShininess(8f));

        ModelBuilder mb = new ModelBuilder();
        mb.begin();
        long attrs = VertexAttributes.Usage.Position | VertexAttributes.Usage.Normal;
        Matrix4 t = new Matrix4();
        // haste principal
        MeshPartBuilder p = mb.part("haste", GL20.GL_TRIANGLES, attrs, matPreto);
        t.setToTranslation(0f, COMPRIMENTO / 2f, 0f);
        p.setVertexTransform(t);
        CylinderShapeBuilder.build(p, 0.07f, COMPRIMENTO, 0.07f, 14);
        // anéis vermelhos de reforço
        p = mb.part("aneis", GL20.GL_TRIANGLES, attrs, matVermelho);
        float[] aneis = {0.34f, 0.92f, 1.5f, 2.02f};
        for (float y : aneis) {
            t.setToTranslation(0f, y, 0f);
            p.setVertexTransform(t);
            CylinderShapeBuilder.build(p, 0.092f, 0.05f, 0.092f, 14);
        }
        // base: disco largo e placa de fixação
        p = mb.part("base", GL20.GL_TRIANGLES, attrs, matPrata);
        t.setToTranslation(0f, 0.06f, 0f);
        p.setVertexTransform(t);
        CylinderShapeBuilder.build(p, 0.26f, 0.12f, 0.26f, 14);
        t.setToTranslation(0f, 0.0f, 0f);
        p.setVertexTransform(t);
        BoxShapeBuilder.build(p, 0.36f, 0.03f, 0.36f);
        // coroa metálica no topo: cone principal e quatro pontas
        p = mb.part("coroa", GL20.GL_TRIANGLES, attrs, matPrata);
        t.setToTranslation(0f, COMPRIMENTO + 0.12f, 0f);
        p.setVertexTransform(t);
        ConeShapeBuilder.build(p, 0.22f, 0.24f, 0.22f, 12);
        for (int k = 0; k < 4; k++) {
            float ang = k * MathUtils.PI2 / 4f;
            t.setToTranslation(MathUtils.cos(ang) * 0.1f, COMPRIMENTO + 0.22f, MathUtils.sin(ang) * 0.1f);
            p.setVertexTransform(t);
            ConeShapeBuilder.build(p, 0.05f, 0.14f, 0.05f, 6);
        }
        // emblema SL: placa com a arte do emblema (recorte da referência), na frente e no verso da coroa
        p = mb.part("emblema", GL20.GL_TRIANGLES, VertexAttributes.Usage.Position | VertexAttributes.Usage.Normal
                | VertexAttributes.Usage.TextureCoordinates, matEmblema);
        t.setToTranslation(0f, COMPRIMENTO + 0.13f, 0.16f);
        p.setVertexTransform(t);
        VertexInfo a = new VertexInfo().setPos(-0.13f, -0.1f, 0f).setNor(0f, 0f, 1f).setUV(0f, 1f);
        VertexInfo b = new VertexInfo().setPos(0.13f, -0.1f, 0f).setNor(0f, 0f, 1f).setUV(1f, 1f);
        VertexInfo c = new VertexInfo().setPos(0.13f, 0.1f, 0f).setNor(0f, 0f, 1f).setUV(1f, 0f);
        VertexInfo d = new VertexInfo().setPos(-0.13f, 0.1f, 0f).setNor(0f, 0f, 1f).setUV(0f, 0f);
        p.rect(a, b, c, d);
        p.rect(new VertexInfo().setPos(-0.13f, 0.1f, 0f).setNor(0f, 0f, -1f).setUV(0f, 0f),
                new VertexInfo().setPos(0.13f, 0.1f, 0f).setNor(0f, 0f, -1f).setUV(1f, 0f),
                new VertexInfo().setPos(0.13f, -0.1f, 0f).setNor(0f, 0f, -1f).setUV(1f, 1f),
                new VertexInfo().setPos(-0.13f, -0.1f, 0f).setNor(0f, 0f, -1f).setUV(0f, 1f));
        mastroModel = mb.end();
    }

    /** Malha do tecido: duas faces (frente e verso) com as mesmas posições iniciais. */
    private static Model criarTecido() {
        ModelBuilder mb = new ModelBuilder();
        mb.begin();
        MeshPartBuilder p = mb.part("tecido", GL20.GL_TRIANGLES,
                VertexAttributes.Usage.Position | VertexAttributes.Usage.Normal | VertexAttributes.Usage.TextureCoordinates,
                matTecido);
        VertexInfo vi = new VertexInfo();
        // frente: uma linha de vértices por vez; o verso repete a grade com a normal invertida
        for (int lado = 0; lado < 2; lado++) {
            for (int r = 0; r < LINHAS; r++) {
                for (int c = 0; c < COLUNAS; c++) {
                    float u = c / (float) (COLUNAS - 1), v = r / (float) (LINHAS - 1);
                    vi.setPos(u * LARGURA, TOPO_TECIDO - v * ALTURA, 0f).setNor(0f, 0f, lado == 0 ? 1f : -1f).setUV(u, v);
                    p.vertex(vi);
                }
            }
        }
        int n = COLUNAS * LINHAS;
        for (int lado = 0; lado < 2; lado++) {
            int base = lado * n;
            for (int r = 0; r < LINHAS - 1; r++) {
                for (int c = 0; c < COLUNAS - 1; c++) {
                    short a = (short) (base + r * COLUNAS + c), b = (short) (a + 1);
                    short d = (short) (a + COLUNAS), e = (short) (d + 1);
                    if (lado == 0) {
                        p.triangle(a, d, b);
                        p.triangle(b, d, e);
                    } else {
                        p.triangle(a, b, d);
                        p.triangle(b, e, d);
                    }
                }
            }
        }
        return mb.end();
    }

    /** Guarda a pose inicial dos vértices (grade plana, sem ondas). */
    private void montarBase() {
        int n = COLUNAS * LINHAS;
        for (int lado = 0; lado < 2; lado++) {
            for (int r = 0; r < LINHAS; r++) {
                for (int c = 0; c < COLUNAS; c++) {
                    int i = (lado * n + r * COLUNAS + c) * PASSO;
                    float u = c / (float) (COLUNAS - 1), v = r / (float) (LINHAS - 1);
                    baseV[i] = u * LARGURA;
                    baseV[i + 1] = TOPO_TECIDO - v * ALTURA;
                    baseV[i + 2] = 0f;
                    baseV[i + 3] = 0f;
                    baseV[i + 4] = 0f;
                    baseV[i + 5] = lado == 0 ? 1f : -1f;
                    baseV[i + 6] = u;
                    baseV[i + 7] = v;
                }
            }
        }
    }

    /**
     * Ondula o tecido. {@code t} é o tempo (s) do vento; {@code vento} é a intensidade (0 a 1);
     * {@code desdobrado} vai de 0 (enrolado junto ao mastro) a 1 (aberto).
     * Não aloca nada: reaproveita os arrays da instância.
     */
    void atualizar(float t, float vento, float desdobrado) {
        if (descartado) return;
        float abertura = MathUtils.clamp(desdobrado, 0.02f, 1f);
        float amp = 0.07f + 0.13f * MathUtils.clamp(vento, 0f, 1f);
        float dx = LARGURA / (COLUNAS - 1);
        // posições da grade (uma passada) e depois as normais pelas diferenças vizinhas
        for (int r = 0; r < LINHAS; r++) {
            float v = r / (float) (LINHAS - 1);
            for (int c = 0; c < COLUNAS; c++) {
                float u = c / (float) (COLUNAS - 1);
                int k = r * COLUNAS + c;
                // o ponto preso ao mastro (u = 0) não se mexe; a ponta se mexe mais
                float fixo = (float) Math.pow(u, 1.4);
                float ondaA = MathUtils.sin(MathUtils.PI2 * (1.1f * u - 1.6f * t) + 1.3f * v);
                float ondaB = MathUtils.sin(MathUtils.PI2 * (2.7f * u - 2.3f * t) + 2.1f * v + 0.7f);
                zs[k] = amp * fixo * (ondaA + 0.45f * ondaB);
                xs[k] = u * LARGURA * abertura;
                ys[k] = TOPO_TECIDO - v * ALTURA - 0.05f * u * u * (1f + 0.5f * MathUtils.sin(MathUtils.PI2 * (1.5f * u - 1.1f * t)));
            }
        }
        int n = COLUNAS * LINHAS;
        for (int r = 0; r < LINHAS; r++) {
            for (int c = 0; c < COLUNAS; c++) {
                int k = r * COLUNAS + c;
                int cl = Math.max(c - 1, 0), cr = Math.min(c + 1, COLUNAS - 1);
                float span = (cr - cl) * dx;
                float dzdx = span > 0f ? (zs[r * COLUNAS + cr] - zs[r * COLUNAS + cl]) / span : 0f;
                float nx = -dzdx, nz = 1f;
                float inv = 1f / (float) Math.sqrt(nx * nx + nz * nz);
                nx *= inv;
                nz *= inv;
                for (int lado = 0; lado < 2; lado++) {
                    int i = (lado * n + k) * PASSO;
                    float sn = lado == 0 ? 1f : -1f;
                    workV[i] = xs[k];
                    workV[i + 1] = ys[k];
                    workV[i + 2] = zs[k];
                    workV[i + 3] = nx * sn;
                    workV[i + 4] = 0f;
                    workV[i + 5] = nz * sn;
                    workV[i + 6] = baseV[i + 6];
                    workV[i + 7] = baseV[i + 7];
                }
            }
        }
        malha.setVertices(workV);
    }

    /** Libera a malha própria do tecido (o mastro é compartilhado e fica na memória). */
    void descartar() {
        if (descartado) return;
        descartado = true;
        tecidoModel.dispose();
    }

    boolean descartado() { return descartado; }

    /** Posiciona as duas partes juntas (origem = base do mastro). */
    void posicionar(Matrix4 transformacao) {
        mastro.transform.set(transformacao);
        tecido.transform.set(transformacao);
    }

    /** Vetor de referência para testes: posição de um vértice do tecido em espaço local. */
    Vector3 pontoLocal(int lado, int r, int c, Vector3 out) {
        int i = (lado * COLUNAS * LINHAS + r * COLUNAS + c) * PASSO;
        return out.set(workV[i], workV[i + 1], workV[i + 2]);
    }
}
