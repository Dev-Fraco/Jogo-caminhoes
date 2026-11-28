package com.exemplo.jogo3d;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.io.Writer;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;

/**
 * Cliente das salas online (fase 1). Fala com {@link ServidorSalas}: cada chamada abre uma conexão, envia um
 * pedido e lê a resposta. Não usa libGDX, então também roda nos testes do PC.
 *
 * O endereço do servidor é {@link #host} e {@link #porta}. Falhas de rede e respostas de erro viram
 * {@link Falha} com o motivo (o mesmo nome de {@link Sala.Erro}, ou um código de conexão).
 */
final class SalaRede {
    private SalaRede() {}

    /** Endereço do servidor de salas. Padrão: o próprio aparelho/PC (127.0.0.1). Troque pela configuração. */
    static String host = "127.0.0.1";
    static int porta = 7777;
    static int tempoLimiteMs = 4000;

    /** Erro de uma operação: {@link #getMessage()} traz o motivo (ex.: CODIGO_INVALIDO, SEM_CONEXAO). */
    static final class Falha extends RuntimeException {
        Falha(String motivo) { super(motivo); }
    }

    /** Estado de uma sala como o servidor informa. */
    static final class Estado {
        final String lider;
        final boolean iniciada;
        final int[] tamanho = new int[2];
        /** Por equipe, por slot: nome ou null. */
        final String[][] nomes = new String[2][];
        /** Por equipe, por slot: se está pronto. */
        final boolean[][] prontos = new boolean[2][];

        Estado(String lider, boolean iniciada, int tamA, int tamB) {
            this.lider = lider;
            this.iniciada = iniciada;
            this.tamanho[Sala.A] = tamA;
            this.tamanho[Sala.B] = tamB;
            nomes[Sala.A] = new String[tamA];
            nomes[Sala.B] = new String[tamB];
            prontos[Sala.A] = new boolean[tamA];
            prontos[Sala.B] = new boolean[tamB];
        }
    }

    /** Cria uma sala e devolve o código de 6 dígitos. */
    static String criar(int tamanhoA, int tamanhoB, String mapa, String nome) {
        return ok(pedir("CRIAR", String.valueOf(tamanhoA), String.valueOf(tamanhoB), mapa, nome)).get(0);
    }

    /** Entra numa sala. Devolve {equipe, slot}. */
    static int[] entrar(String codigo, String nome) {
        java.util.List<String> r = ok(pedir("ENTRAR", codigo, nome));
        return new int[]{Integer.parseInt(r.get(0)), Integer.parseInt(r.get(1))};
    }

    /** Lê o estado atual da sala (para atualizar a tela). */
    static Estado estado(String codigo) {
        java.util.List<String> r = ok(pedir("ESTADO", codigo));
        int tamA = Integer.parseInt(r.get(2)), tamB = Integer.parseInt(r.get(3));
        Estado e = new Estado(r.get(0), "1".equals(r.get(1)), tamA, tamB);
        lerSlots(r.get(4), e, Sala.A);
        lerSlots(r.get(5), e, Sala.B);
        return e;
    }

    static void pronto(String codigo, String nome, boolean pronto) {
        ok(pedir("PRONTO", codigo, nome, pronto ? "1" : "0"));
    }

    static void trocarEquipe(String codigo, String nome, int equipe) {
        ok(pedir("TROCAR", codigo, nome, String.valueOf(equipe)));
    }

    static void remover(String codigo, String quem, String alvo) {
        ok(pedir("REMOVER", codigo, quem, alvo));
    }

    static void sair(String codigo, String nome) {
        ok(pedir("SAIR", codigo, nome));
    }

    static void iniciar(String codigo, String quem) {
        ok(pedir("INICIAR", codigo, quem));
    }

    /** Um bandeirão cravado, como o servidor informa: id, dono, posição, orientação e tempo que ainda falta (ms). */
    static final class Bandeira {
        final long id;
        final String dono;
        final float x, z, yaw;
        final long restanteMs;

        Bandeira(long id, String dono, float x, float z, float yaw, long restanteMs) {
            this.id = id;
            this.dono = dono;
            this.x = x;
            this.z = z;
            this.yaw = yaw;
            this.restanteMs = restanteMs;
        }
    }

    /**
     * Crava o bandeirão deste jogador no servidor. Devolve o id; o servidor substitui o bandeirão anterior
     * dele e conta os 30 segundos pelo próprio relógio.
     */
    static long colocarBandeira(String codigo, String nome, float x, float z, float yaw) {
        return Long.parseLong(ok(pedir("BANDEIRA", codigo, nome, String.valueOf(x), String.valueOf(z),
                String.valueOf(yaw))).get(0));
    }

    /** Um jogador como vem na sincronização: nome, posição, orientação, se está vivo e a vida. */
    static final class Jogador {
        final String nome;
        final float x, z, yaw, vida;
        final boolean vivo;
        /** Emote: contador que sobe a cada emote (quem vê compara com o último visto) e o espaço (-1 = nenhum). */
        final int emoteSeq, emoteIdx;

        Jogador(String nome, float x, float z, float yaw, boolean vivo, float vida) {
            this(nome, x, z, yaw, vivo, vida, 0, -1);
        }

        Jogador(String nome, float x, float z, float yaw, boolean vivo, float vida, int emoteSeq, int emoteIdx) {
            this.nome = nome;
            this.x = x;
            this.z = z;
            this.yaw = yaw;
            this.vivo = vivo;
            this.vida = vida;
            this.emoteSeq = emoteSeq;
            this.emoteIdx = emoteIdx;
        }
    }

    /** Resposta da sincronização: os outros jogadores e os danos que chegaram para este jogador. */
    static final class Sincronia {
        final java.util.List<Jogador> outros = new java.util.ArrayList<>();
        final java.util.List<String[]> danos = new java.util.ArrayList<>();   // {de, valor}
        /** Bandeirões ainda no mapa (todos da sala, inclusive os deste jogador). */
        final java.util.List<Bandeira> bandeiras = new java.util.ArrayList<>();
    }

    /** Envia o próprio estado e recebe o dos outros jogadores e os danos pendentes. */
    static Sincronia sincronizar(String codigo, String nome, float x, float z, float yaw, boolean vivo, float vida) {
        return sincronizar(codigo, nome, x, z, yaw, vivo, vida, 0, -1);
    }

    /** Como {@link #sincronizar(String, String, float, float, float, boolean, float)}, mais o último emote deste jogador. */
    static Sincronia sincronizar(String codigo, String nome, float x, float z, float yaw, boolean vivo, float vida,
                                 int emoteSeq, int emoteIdx) {
        java.util.List<String> r = ok(pedir("SYNC", codigo, nome, String.valueOf(x), String.valueOf(z), String.valueOf(yaw),
                vivo ? "1" : "0", String.valueOf(vida), String.valueOf(emoteSeq), String.valueOf(emoteIdx)));
        Sincronia s = new Sincronia();
        String outros = r.size() > 0 ? r.get(0) : "";
        if (!outros.isEmpty()) {
            for (String reg : outros.split("\\|")) {
                String[] c = reg.split(";", -1);
                // emotes são opcionais: servidor antigo manda só os 6 primeiros campos
                int seq = c.length > 6 ? inteiro(c[6], 0) : 0;
                int idx = c.length > 7 ? inteiro(c[7], -1) : -1;
                s.outros.add(new Jogador(c[0], Float.parseFloat(c[1]), Float.parseFloat(c[2]), Float.parseFloat(c[3]),
                        "1".equals(c[4]), Float.parseFloat(c[5]), seq, idx));
            }
        }
        String ev = r.size() > 1 ? r.get(1) : "";
        if (!ev.isEmpty()) {
            for (String reg : ev.split("\\|")) {
                String[] c = reg.split(";", -1);
                if ("D".equals(c[0])) s.danos.add(new String[]{c[1], c[2]});
            }
        }
        String bands = r.size() > 2 ? r.get(2) : "";   // servidor antigo não manda este campo
        if (!bands.isEmpty()) {
            for (String reg : bands.split("\\|")) {
                String[] c = reg.split(";", -1);
                s.bandeiras.add(new Bandeira(Long.parseLong(c[0]), c[1], Float.parseFloat(c[2]), Float.parseFloat(c[3]),
                        Float.parseFloat(c[4]), Long.parseLong(c[5])));
            }
        }
        return s;
    }

    private static int inteiro(String texto, int padrao) {
        try {
            return Integer.parseInt(texto);
        } catch (NumberFormatException e) {
            return padrao;
        }
    }

    /** Avisa que {@code alvo} levou {@code valor} de dano de {@code atacante}. */
    static void dano(String codigo, String atacante, String alvo, float valor) {
        ok(pedir("DANO", codigo, atacante, alvo, String.valueOf(valor)));
    }

    /** Slots "nome:1|-|Bob:0" → nomes e prontos da equipe. */
    private static void lerSlots(String texto, Estado e, int equipe) {
        String[] slots = texto.split("\\|", -1);
        for (int i = 0; i < slots.length && i < e.nomes[equipe].length; i++) {
            if ("-".equals(slots[i])) continue;
            int dois = slots[i].lastIndexOf(':');
            e.nomes[equipe][i] = slots[i].substring(0, dois);
            e.prontos[equipe][i] = "1".equals(slots[i].substring(dois + 1));
        }
    }

    /** Resposta "OK\t..." → campos depois do OK. "ERRO\tmotivo" vira Falha. */
    private static java.util.List<String> ok(String resposta) {
        String[] p = resposta.split("\t", -1);
        if (!"OK".equals(p[0])) throw new Falha(p.length > 1 ? p[1] : "RESPOSTA_INVALIDA");
        java.util.List<String> campos = new java.util.ArrayList<>();
        for (int i = 1; i < p.length; i++) campos.add(p[i]);
        return campos;
    }

    /** Pedido por HTTP (POST com a linha no corpo). O endereço é o que está em {@link #host}. */
    private static String pedirHttp(String linha) {
        try {
            java.net.HttpURLConnection c = (java.net.HttpURLConnection) new java.net.URL(host).openConnection();
            c.setRequestMethod("POST");
            c.setConnectTimeout(tempoLimiteMs);
            c.setReadTimeout(tempoLimiteMs * 3);   // a hospedagem gratuita pode demorar a acordar
            c.setDoOutput(true);
            c.setRequestProperty("Content-Type", "text/plain; charset=utf-8");
            try (Writer out = new OutputStreamWriter(c.getOutputStream(), StandardCharsets.UTF_8)) {
                out.write(linha);
            }
            // lê a resposta toda e NÃO desconecta: a conexão HTTPS fica aberta para o próximo pedido (sem novo
            // handshake a cada sincronização, que era o que deixava o ping alto)
            try (BufferedReader in = new BufferedReader(new InputStreamReader(c.getInputStream(), StandardCharsets.UTF_8))) {
                String resposta = in.readLine();
                if (resposta == null) throw new Falha("SEM_RESPOSTA");
                while (in.readLine() != null) { /* corpo de uma linha só: consome para liberar a conexão */ }
                return resposta;
            }
        } catch (IOException e) {
            throw new Falha("SEM_CONEXAO");
        }
    }

    /** Envia um pedido e lê a linha de resposta. */
    static String pedir(String... campos) {
        // Um campo com TAB ou quebra de linha partiria o pedido em outros campos: recusa antes de enviar
        for (String c : campos) {
            if (c != null && (c.indexOf('\t') >= 0 || c.indexOf('\n') >= 0 || c.indexOf('\r') >= 0)) {
                throw new Falha("NOME_INVALIDO");
            }
        }
        String linha = String.join("\t", campos);
        if (host.startsWith("http")) return pedirHttp(linha);   // hospedagem (ex.: Render): endereço com http(s)://
        try (Socket s = new Socket()) {
            s.connect(new InetSocketAddress(host, porta), tempoLimiteMs);
            s.setSoTimeout(tempoLimiteMs);
            try (Writer out = new OutputStreamWriter(s.getOutputStream(), StandardCharsets.UTF_8);
                 BufferedReader in = new BufferedReader(new InputStreamReader(s.getInputStream(), StandardCharsets.UTF_8))) {
                out.write(linha + "\n");
                out.flush();
                String resposta = in.readLine();
                if (resposta == null) throw new Falha("SEM_RESPOSTA");
                return resposta;
            }
        } catch (IOException e) {
            throw new Falha("SEM_CONEXAO");
        }
    }
}
