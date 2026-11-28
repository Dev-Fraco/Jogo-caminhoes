package com.exemplo.jogo3d;

import java.util.ArrayList;
import java.util.List;

/**
 * Partida compartilhada, vista deste aparelho. Uma thread de fundo manda o próprio estado e recebe o dos
 * outros a cada {@link #INTERVALO_MS}; o jogo lê o último resultado e os danos pendentes a cada quadro.
 *
 * Os outros jogadores aparecem como inimigos remotos (sem IA): a posição e a vida vêm daqui. Quando o tiro
 * deste aparelho acerta um remoto, o dano é avisado ao dono dele com {@link #avisarDano}.
 */
final class PartidaOnline {
    static final long INTERVALO_MS = 100;

    final String codigo;
    final String nome;

    private volatile float x, z, yaw, vida = 100f;
    private volatile boolean vivo = true;
    /** Último emote deste jogador: o contador sobe a cada emote, para o outro aparelho saber que é novo. */
    private volatile int emoteSeq, emoteIdx = -1;
    private volatile List<SalaRede.Jogador> outros = new ArrayList<>();
    private volatile List<SalaRede.Bandeira> bandeiras = new ArrayList<>();
    private final List<float[]> pedidosBandeira = new ArrayList<>();   // {x, z, yaw} a cravar no servidor
    private final List<String[]> danosRecebidos = new ArrayList<>();   // fila lida pelo jogo
    private final List<String[]> danosParaEnviar = new ArrayList<>();  // {alvo, valor}
    private volatile String aviso = "";
    private volatile boolean ativa = true;

    PartidaOnline(String codigo, String nome) {
        this.codigo = codigo;
        this.nome = nome;
    }

    /** Chamado pelo jogo a cada quadro com o estado deste jogador. */
    void enviarEstado(float x, float z, float yaw, boolean vivo, float vida) {
        this.x = x;
        this.z = z;
        this.yaw = yaw;
        this.vivo = vivo;
        this.vida = vida;
    }

    /** Este jogador fez um emote (espaço {@code idx}); {@code seq} é o contador desse emote. */
    void enviarEmote(int seq, int idx) {
        this.emoteSeq = seq;
        this.emoteIdx = idx;
    }

    /** O tiro deste aparelho acertou o jogador {@code alvo} causando {@code valor} de dano. */
    void avisarDano(String alvo, float valor) {
        synchronized (danosParaEnviar) {
            danosParaEnviar.add(new String[]{alvo, String.valueOf(valor)});
        }
    }

    /** Último estado recebido dos outros jogadores. */
    List<SalaRede.Jogador> outros() { return outros; }

    /** Bandeirões que estão no mapa agora (última sincronização). */
    List<SalaRede.Bandeira> bandeiras() { return bandeiras; }

    /** Pede ao servidor para cravar o bandeirão deste jogador nesta posição (feito pela thread de rede). */
    void pedirBandeira(float x, float z, float yaw) {
        synchronized (pedidosBandeira) {
            pedidosBandeira.add(new float[]{x, z, yaw});
        }
    }

    /** Danos recebidos desde a última leitura: {de, valor}. Lidos pelo jogo. */
    List<String[]> danosRecebidos() {
        synchronized (danosRecebidos) {
            List<String[]> copia = new ArrayList<>(danosRecebidos);
            danosRecebidos.clear();
            return copia;
        }
    }

    String aviso() { return aviso; }

    /** Para a sincronização (a partida acabou ou o jogador saiu). */
    void parar() { ativa = false; }

    /** Inicia a thread de sincronização. */
    void iniciar() {
        Thread t = new Thread(() -> {
            while (ativa) {
                try {
                    List<String[]> enviar;
                    synchronized (danosParaEnviar) {
                        enviar = new ArrayList<>(danosParaEnviar);
                        danosParaEnviar.clear();
                    }
                    for (String[] d : enviar) SalaRede.dano(codigo, nome, d[0], Float.parseFloat(d[1]));
                    List<float[]> cravar;
                    synchronized (pedidosBandeira) {
                        cravar = new ArrayList<>(pedidosBandeira);
                        pedidosBandeira.clear();
                    }
                    for (float[] b : cravar) {   // uma recusa do servidor não pode derrubar a sincronização
                        try {
                            SalaRede.colocarBandeira(codigo, nome, b[0], b[1], b[2]);
                        } catch (SalaRede.Falha recusado) {
                            aviso = recusado.getMessage();
                        }
                    }
                    SalaRede.Sincronia s = SalaRede.sincronizar(codigo, nome, x, z, yaw, vivo, vida, emoteSeq, emoteIdx);
                    outros = s.outros;
                    bandeiras = s.bandeiras;
                    if (!s.danos.isEmpty()) {
                        synchronized (danosRecebidos) {
                            for (String[] d : s.danos) danosRecebidos.add(d);
                        }
                    }
                    aviso = "";
                } catch (SalaRede.Falha f) {
                    aviso = f.getMessage();
                } catch (RuntimeException ignorada) {
                    aviso = "Erro de rede";
                }
                try {
                    Thread.sleep(INTERVALO_MS);
                } catch (InterruptedException e) {
                    break;
                }
            }
        }, "partida-sync");
        t.setDaemon(true);
        t.start();
    }
}
