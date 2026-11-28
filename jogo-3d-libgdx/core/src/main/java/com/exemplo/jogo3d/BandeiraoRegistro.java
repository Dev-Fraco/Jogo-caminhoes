package com.exemplo.jogo3d;

import com.badlogic.gdx.graphics.g3d.Environment;
import com.badlogic.gdx.graphics.g3d.ModelBatch;
import com.badlogic.gdx.math.Matrix4;
import com.badlogic.gdx.math.Vector3;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Bandeirões que estão no mapa, neste aparelho. A lista vem do servidor (ou, no modo solo, de uma lista local): a
 * cada atualização, cria os que chegaram, remove os que sumiram (vencidos ou substituídos) e mantém o tecido
 * ondulando. Não decide nada sozinho: quem manda é a lista.
 */
final class BandeiraoRegistro {
    /** Vento padrão das bandeiras (0 a 1). */
    static final float VENTO = 0.7f;
    /** Tempo que o bandeirão fica no mapa (ms), igual ao do servidor. */
    static final long DURACAO_MS = 30_000L;

    private static final class Item {
        final String dono;
        final BandeiraoModelo modelo;

        Item(String dono, BandeiraoModelo modelo) {
            this.dono = dono;
            this.modelo = modelo;
        }
    }

    private final Map<Long, Item> itens = new HashMap<>();
    private final Set<Long> presentes = new HashSet<>();
    private final Matrix4 pos = new Matrix4();
    private float tempo;

    /** Aplica a lista atual: cria os bandeirões novos e remove os que saíram (vencidos, substituídos ou do dono que saiu). */
    void sincronizar(List<SalaRede.Bandeira> lista, World mundo) {
        presentes.clear();
        for (SalaRede.Bandeira b : lista) {
            presentes.add(b.id);
            if (itens.containsKey(b.id)) continue;
            float y = mundo != null ? mundo.groundAt(b.x, b.z) : 0f;
            BandeiraoModelo m = new BandeiraoModelo();
            pos.setToTranslation(b.x, y, b.z).rotate(Vector3.Y, b.yaw * com.badlogic.gdx.math.MathUtils.radiansToDegrees);
            m.posicionar(pos);
            itens.put(b.id, new Item(b.dono, m));
        }
        Iterator<Map.Entry<Long, Item>> it = itens.entrySet().iterator();
        while (it.hasNext()) {
            Map.Entry<Long, Item> e = it.next();
            if (!presentes.contains(e.getKey())) {   // saiu da lista: vencido, substituído ou o dono saiu
                e.getValue().modelo.descartar();
                it.remove();
            }
        }
    }

    /** Ondula os tecidos. Chamar a cada quadro. */
    void atualizar(float dt) {
        tempo += dt;
        for (Item i : itens.values()) i.modelo.atualizar(tempo, VENTO, 1f);
    }

    /** Desenha as bandeiras (mastro e tecido). Deve estar dentro de batch.begin(). */
    void desenhar(ModelBatch batch, Environment env) {
        for (Item i : itens.values()) {
            batch.render(i.modelo.mastro, env);
            batch.render(i.modelo.tecido, env);
        }
    }

    /** Quantos bandeirões estão no mapa agora. */
    int quantos() { return itens.size(); }

    /** Remove tudo (fim da partida ou saída da sala). */
    void limpar() {
        for (Item i : itens.values()) i.modelo.descartar();
        itens.clear();
    }
}
