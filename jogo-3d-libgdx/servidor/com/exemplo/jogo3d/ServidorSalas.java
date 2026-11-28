package com.exemplo.jogo3d;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.io.Writer;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import com.sun.net.httpserver.HttpServer;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.Random;

/**
 * Servidor de salas (fase 1): salas personalizadas por código, entre aparelhos.
 *
 * Usa as MESMAS regras de {@link Sala} e {@link SalaManager} que o jogo já tem. Protocolo: uma linha por
 * pedido e uma linha por resposta, com campos separados por TAB (UTF-8). Cada conexão faz um pedido e fecha.
 *
 * Pedidos:
 *   CRIAR  tamA tamB mapa nome          → OK codigo | ERRO motivo
 *   ENTRAR codigo nome                  → OK equipe slot | ERRO motivo
 *   ESTADO codigo                       → OK lider iniciada tamA tamB slotsA slotsB | ERRO motivo
 *   PRONTO codigo nome 0|1              → OK | ERRO motivo
 *   TROCAR codigo nome equipe           → OK | ERRO motivo
 *   REMOVER codigo quem alvo            → OK | ERRO motivo
 *   SAIR   codigo nome                  → OK | ERRO motivo
 *   INICIAR codigo quem                 → OK | ERRO motivo
 *
 * Em ESTADO, cada slot é "nome:pronto" (1 ou 0) ou "-" se vazio; os slots são separados por "|".
 * Salas e jogadores ficam só na memória: ao desligar o servidor, as salas somem (esperado nos testes).
 */
public final class ServidorSalas {
    static final int PORTA_PADRAO = 7777;
    static final int NOME_MAX = 16;

    private final SalaManager salas = new SalaManager(new Random());
    /** Partida em andamento: último estado de cada jogador, por código de sala ("x;z;yaw;vivo;vida"). */
    private final java.util.Map<String, java.util.Map<String, String>> estados = new java.util.HashMap<>();
    /** Danos pendentes para cada jogador, por código e nome ("tipo;de;valor" — D = levou dano). */
    private final java.util.Map<String, java.util.List<String>> eventos = new java.util.HashMap<>();
    /** Bandeirões por sala: dono → "id;x;z;yaw;momento". Um por jogador. */
    private final java.util.Map<String, java.util.Map<String, String>> bandeiras = new java.util.HashMap<>();
    private long bandeiraSeq = 0;
    /** Tempo que o bandeirão fica no mapa (ms), pelo relógio do servidor. */
    static long DURACAO_BANDEIRA_MS = 30_000L;
    /** Limite do mapa para aceitar um bandeirão (m, a partir do centro). */
    static final float LIMITE_MAPA = 2000f;
    private ServerSocket servidor;
    private HttpServer http;

    /** Servidor TCP na porta (0 = qualquer porta livre, útil nos testes). */
    public ServidorSalas(int porta) throws IOException {
        servidor = new ServerSocket(porta);
    }

    public int porta() { return servidor != null ? servidor.getLocalPort() : http.getAddress().getPort(); }

    /**
     * Servidor HTTP (para hospedagem gratuita, como o Render). Cada pedido é um POST com a linha do pedido no
     * corpo; a resposta é a linha de resposta. GET / responde um texto de verificação.
     */
    public static ServidorSalas http(int porta) throws IOException {
        ServidorSalas s = new ServidorSalas();
        s.http = HttpServer.create(new InetSocketAddress("0.0.0.0", porta), 0);
        s.http.createContext("/", new HttpHandler() {
            @Override public void handle(HttpExchange ex) throws IOException {
                try (ex) {
                    byte[] resposta;
                    int codigo = 200;
                    if ("POST".equalsIgnoreCase(ex.getRequestMethod())) {
                        String linha = new String(lerTudo(ex.getRequestBody()), StandardCharsets.UTF_8).trim();
                        resposta = (s.tratar(linha) + "\n").getBytes(StandardCharsets.UTF_8);
                    } else {
                        resposta = "Servidor de salas do SEM LIMITES ativo.\n".getBytes(StandardCharsets.UTF_8);
                    }
                    ex.getResponseHeaders().add("Content-Type", "text/plain; charset=utf-8");
                    ex.sendResponseHeaders(codigo, resposta.length);
                    ex.getResponseBody().write(resposta);
                }
            }
        });
        s.http.setExecutor(java.util.concurrent.Executors.newCachedThreadPool());
        return s;
    }

    private ServidorSalas() {}

    private static byte[] lerTudo(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] b = new byte[1024];
        int n;
        while ((n = in.read(b)) > 0) out.write(b, 0, n);
        return out.toByteArray();
    }

    /** Começa a aceitar conexões em segundo plano (TCP, ou HTTP quando criado por {@link #http}). */
    public void iniciar() {
        if (http != null) {
            http.start();
            return;
        }
        Thread aceitar = new Thread(() -> {
            while (!servidor.isClosed()) {
                try {
                    Socket s = servidor.accept();
                    new Thread(() -> atender(s), "cliente-salas").start();
                } catch (IOException e) {
                    // servidor fechado: encerra o laço
                }
            }
        }, "servidor-salas");
        aceitar.setDaemon(true);
        aceitar.start();
    }

    public void fechar() throws IOException {
        if (http != null) http.stop(0);
        if (servidor != null) servidor.close();
    }

    private void atender(Socket s) {
        try (s; BufferedReader in = new BufferedReader(new InputStreamReader(s.getInputStream(), StandardCharsets.UTF_8));
             Writer out = new OutputStreamWriter(s.getOutputStream(), StandardCharsets.UTF_8)) {
            s.setSoTimeout(10_000);
            String linha = in.readLine();
            String resposta = linha == null ? "ERRO\tPEDIDO_VAZIO" : tratar(linha);
            out.write(resposta + "\n");
            out.flush();
        } catch (IOException e) {
            // conexão caiu no meio: nada a fazer
        }
    }

    /** Um pedido → uma resposta. Visível para os testes. */
    String tratar(String linha) {
        String[] p = linha.split("\t", -1);
        try {
            synchronized (salas) {
                switch (p[0]) {
                    case "CRIAR": return criar(p);
                    case "ENTRAR": return entrar(p);
                    case "ESTADO": return estado(p);
                    case "PRONTO": return pronto(p);
                    case "TROCAR": return trocar(p);
                    case "REMOVER": return remover(p);
                    case "SAIR": return sair(p);
                    case "INICIAR": return iniciar(p);
                    case "SYNC": return sync(p);
                    case "DANO": return dano(p);
                    case "BANDEIRA": return bandeira(p);
                    default: return "ERRO\tPEDIDO_DESCONHECIDO";
                }
            }
        } catch (ArrayIndexOutOfBoundsException | NumberFormatException e) {
            return "ERRO\tPEDIDO_INVALIDO";
        }
    }

    /** Nome válido: 1 a 16 caracteres, sem TAB, quebra de linha ou os separadores do protocolo. */
    static boolean nomeValido(String nome) {
        if (nome == null) return false;
        String n = nome.trim();
        return !n.isEmpty() && n.length() <= NOME_MAX && n.indexOf('\t') < 0 && n.indexOf('\n') < 0
                && n.indexOf('\r') < 0 && n.indexOf('|') < 0 && n.indexOf(':') < 0 && n.indexOf(';') < 0;
    }

    private String criar(String[] p) {
        if (p.length != 5) return "ERRO\tPEDIDO_INVALIDO";
        if (!nomeValido(p[4])) return "ERRO\tNOME_INVALIDO";
        Sala s = salas.criar(Integer.parseInt(p[1]), Integer.parseInt(p[2]), p[3], p[4].trim());
        return s == null ? "ERRO\tFORMATO_INVALIDO" : "OK\t" + s.codigo;
    }

    private String entrar(String[] p) {
        if (p.length != 3) return "ERRO\tPEDIDO_INVALIDO";
        if (!nomeValido(p[2])) return "ERRO\tNOME_INVALIDO";
        String nome = p[2].trim();
        Sala[] saida = new Sala[1];
        Sala.Erro e = salas.entrar(p[1], nome, saida);
        if (e != Sala.Erro.NENHUM) return "ERRO\t" + e.name();
        int equipe = saida[0].equipeDe(nome);
        return "OK\t" + equipe + "\t" + saida[0].slotDe(nome, equipe);
    }

    private String estado(String[] p) {
        Sala s = salas.buscar(p[1]);
        if (s == null) return "ERRO\tCODIGO_INVALIDO";
        return "OK\t" + s.lider() + "\t" + (s.iniciada() ? 1 : 0) + "\t" + s.tamanho[Sala.A] + "\t" + s.tamanho[Sala.B]
                + "\t" + slots(s, Sala.A) + "\t" + slots(s, Sala.B);
    }

    private static String slots(Sala s, int equipe) {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < s.tamanho[equipe]; i++) {
            if (i > 0) sb.append('|');
            String nome = s.nomes[equipe][i];
            sb.append(nome == null ? "-" : nome + ":" + (s.prontos[equipe][i] ? 1 : 0));
        }
        return sb.toString();
    }

    private String pronto(String[] p) {
        Sala s = salas.buscar(p[1]);
        if (s == null) return "ERRO\tCODIGO_INVALIDO";
        return resultado(s.marcarPronto(p[2], "1".equals(p[3])));
    }

    private String trocar(String[] p) {
        Sala s = salas.buscar(p[1]);
        if (s == null) return "ERRO\tCODIGO_INVALIDO";
        return resultado(s.trocarEquipe(p[2], Integer.parseInt(p[3])));
    }

    private String remover(String[] p) {
        Sala s = salas.buscar(p[1]);
        if (s == null) return "ERRO\tCODIGO_INVALIDO";
        return resultado(s.remover(p[2], p[3]));
    }

    private String sair(String[] p) {
        Sala s = salas.buscar(p[1]);
        if (s == null) return "ERRO\tCODIGO_INVALIDO";
        Sala.Erro e = s.sair(p[2]);
        java.util.Map<String, String> sala = estados.get(p[1]);
        if (sala != null) sala.remove(p[2]);
        java.util.Map<String, String> mapaBandeiras = bandeiras.get(p[1]);
        if (mapaBandeiras != null) mapaBandeiras.remove(p[2]);   // quem sai leva o bandeirão dele
        if (e == Sala.Erro.NENHUM && s.ocupados() == 0) {        // sala vazia: fecha
            salas.fechar(s.codigo);
            bandeiras.remove(s.codigo);
        }
        return resultado(e);
    }

    /**
     * SYNC codigo nome x z yaw vivo vida [emoteSeq emoteIdx]: guarda o estado de quem envia e responde com os
     * outros jogadores e com os danos pendentes para ele. Resposta: "OK\t<outros>\t<eventos>", com registros
     * separados por "|" e campos por ";". Outros = "nome;x;z;yaw;vivo;vida;emoteSeq;emoteIdx"; eventos =
     * "tipo;de;valor". Os dois últimos campos são opcionais (clientes antigos mandam só até vida).
     */
    private String sync(String[] p) {
        Sala s = salas.buscar(p[1]);
        if (s == null) return "ERRO\tCODIGO_INVALIDO";
        String nome = p[2];
        if (!nomeValido(nome)) return "ERRO\tNOME_INVALIDO";
        String codigo = p[1];
        String emote = inteiroOu(p, 8, 0) + ";" + inteiroOu(p, 9, -1);
        estados.computeIfAbsent(codigo, k -> new java.util.HashMap<>())
                .put(nome, p[3] + ";" + p[4] + ";" + p[5] + ";" + p[6] + ";" + p[7] + ";" + emote);
        StringBuilder outros = new StringBuilder();
        for (java.util.Map.Entry<String, String> e : estados.get(codigo).entrySet()) {
            if (e.getKey().equals(nome)) continue;
            if (outros.length() > 0) outros.append('|');
            outros.append(e.getKey()).append(';').append(e.getValue());
        }
        StringBuilder ev = new StringBuilder();
        java.util.List<String> fila = eventos.get(codigo + "|" + nome);
        if (fila != null) {
            for (String x : fila) {
                if (ev.length() > 0) ev.append('|');
                ev.append(x);
            }
            fila.clear();
        }
        return "OK\t" + outros + "\t" + ev + "\t" + bandeirasVivas(codigo);
    }

    /** Bandeirões ainda no mapa: "id;dono;x;z;yaw;restanteMs". Os vencidos saem do registro aqui. */
    private String bandeirasVivas(String codigo) {
        java.util.Map<String, String> mapa = bandeiras.get(codigo);
        StringBuilder fl = new StringBuilder();
        if (mapa == null) return "";
        long agora = System.currentTimeMillis();
        java.util.Iterator<java.util.Map.Entry<String, String>> it = mapa.entrySet().iterator();
        while (it.hasNext()) {
            java.util.Map.Entry<String, String> e = it.next();
            String[] c = e.getValue().split(";", -1);   // id, x, z, yaw, momento em que foi cravado
            long restante = DURACAO_BANDEIRA_MS - (agora - Long.parseLong(c[4]));
            if (restante <= 0) {
                it.remove();
                continue;
            }
            if (fl.length() > 0) fl.append('|');
            fl.append(c[0]).append(';').append(e.getKey()).append(';').append(c[1]).append(';').append(c[2])
                    .append(';').append(c[3]).append(';').append(restante);
        }
        return fl.toString();
    }

    /**
     * BANDEIRA codigo dono x z yaw: o jogador crava o bandeirão. Cada jogador tem um só: o novo substitui o anterior
     * dele, e os outros jogadores não são afetados. A contagem de {@link #DURACAO_BANDEIRA_MS} começa aqui, pelo
     * relógio do servidor. Resposta: "OK\tid".
     */
    private String bandeira(String[] p) {
        Sala s = salas.buscar(p[1]);
        if (s == null) return "ERRO\tCODIGO_INVALIDO";
        String dono = p[2];
        if (!nomeValido(dono)) return "ERRO\tNOME_INVALIDO";
        java.util.Map<String, String> sala = estados.get(p[1]);
        if (sala == null || !sala.containsKey(dono)) return "ERRO\tNAO_NA_PARTIDA";
        float x = Float.parseFloat(p[3]), z = Float.parseFloat(p[4]), yaw = Float.parseFloat(p[5]);
        if (!Float.isFinite(x) || !Float.isFinite(z) || !Float.isFinite(yaw)) return "ERRO\tDADOS_INVALIDOS";
        if (Math.abs(x) > LIMITE_MAPA || Math.abs(z) > LIMITE_MAPA) return "ERRO\tFORA_DO_MAPA";
        long id = ++bandeiraSeq;
        bandeiras.computeIfAbsent(p[1], k -> new java.util.HashMap<>())
                .put(dono, id + ";" + x + ";" + z + ";" + yaw + ";" + System.currentTimeMillis());
        return "OK\t" + id;
    }

    /** Campo inteiro opcional do pedido; qualquer valor que não seja inteiro vira o padrão (protege o formato). */
    private static String inteiroOu(String[] p, int i, int padrao) {
        if (p.length <= i) return String.valueOf(padrao);
        try {
            return String.valueOf(Integer.parseInt(p[i]));
        } catch (NumberFormatException e) {
            return String.valueOf(padrao);
        }
    }

    /** DANO codigo atacante alvo valor: o alvo recebe o aviso na próxima sincronização. */
    private String dano(String[] p) {
        Sala s = salas.buscar(p[1]);
        if (s == null) return "ERRO\tCODIGO_INVALIDO";
        if (!nomeValido(p[2]) || !nomeValido(p[3])) return "ERRO\tNOME_INVALIDO";
        eventos.computeIfAbsent(p[1] + "|" + p[3], k -> new java.util.ArrayList<>()).add("D;" + p[2] + ";" + p[4]);
        return "OK";
    }

    private String iniciar(String[] p) {
        Sala s = salas.buscar(p[1]);
        if (s == null) return "ERRO\tCODIGO_INVALIDO";
        return resultado(s.iniciar(p[2]));
    }

    private static String resultado(Sala.Erro e) {
        return e == Sala.Erro.NENHUM ? "OK" : "ERRO\t" + e.name();
    }

    public static void main(String[] args) throws IOException, InterruptedException {
        // Hospedagem (Render) define a variável PORT e usa HTTP. No celular/PC, TCP na porta do argumento.
        String portaAmbiente = System.getenv("PORT");
        ServidorSalas servidor;
        if (portaAmbiente != null && !portaAmbiente.isEmpty()) {
            servidor = http(Integer.parseInt(portaAmbiente));
        } else {
            int porta = args.length > 0 ? Integer.parseInt(args[0]) : PORTA_PADRAO;
            servidor = new ServidorSalas(porta);
        }
        servidor.iniciar();
        System.out.println("Servidor de salas na porta " + servidor.porta() + ". Ctrl+C para parar.");
        Thread.currentThread().join();   // fica no ar até ser interrompido
    }
}
